    // ─────────────────────────────────────────────────────────────────────
    // CONFIG
    // ─────────────────────────────────────────────────────────────────────
    const TYPE_DEFS = [
      { key: 'wordbanks', labelKey: 'mdbTypeWordBanks', icon: 'book.svg', target: 'customWordbanks', defaultView: 'table' },
      { key: 'quotebanks', labelKey: 'mdbTypeQuotes', icon: 'quote.svg', target: 'customQuotes', defaultView: 'table' },
      { key: 'dictations', labelKey: 'mdbTypeDictations', icon: 'mic.svg', target: 'customDictations', defaultView: 'table' },
      { key: 'gapfillbanks', labelKey: 'mdbTypeGapFill', icon: 'gapfill.svg', target: 'customGapfillbanks', defaultView: 'table' },
      { key: 'errorbanks', labelKey: 'mdbTypeErrorBanks', icon: 'error.svg', target: 'customErrorbanks', defaultView: 'table' },
      { key: 'sentencebanks', labelKey: 'mdbTypeSentences', icon: 'sentence.svg', target: 'customSentences', defaultView: 'table' },
      { key: 'storybanks', labelKey: 'mdbTypeStories', icon: 'book.svg', target: 'customStorybanks', defaultView: 'table' },
      { key: 'quizzes', labelKey: 'mdbTypeQuizzes', icon: 'quiz.svg', target: 'customQuizzes', defaultView: 'table' },
      { key: 'references', labelKey: 'mdbTypeReferences', icon: 'reference-builder.svg', target: 'referenceManuals', defaultView: 'table' },
      { key: 'books', labelKey: 'mdbTypeBooks', icon: 'library.svg', target: 'customBooks', defaultView: 'books', isFileLibrary: true },
      { key: 'testbanks', labelKey: 'mdbTypeTestBanks', icon: 'award.svg', target: 'customExercises', defaultView: 'table' },
      { key: 'competences', labelKey: 'mdbTypeCompetences', icon: 'file-text.svg', target: 'customCompetences', defaultView: 'table' },
      { key: 'phases', labelKey: 'mdbTypePhases', icon: 'zap.svg', target: 'customPhases', defaultView: 'table' },
      { key: 'criteria', labelKey: 'mdbTypeCriteria', icon: 'check.svg', target: 'customCriteria', defaultView: 'table' },
      { key: 'scales', labelKey: 'mdbTypeScales', icon: 'award.svg', target: 'customScales', defaultView: 'table' },
      { key: 'chips', labelKey: 'mdbTypePersonalisedChips', icon: 'speech-bubbles.svg', target: 'customChips', defaultView: 'table' },
      { key: 'badgebanks', labelKey: 'mdbTypeBadges', icon: 'award.svg', target: 'customBadges', defaultView: 'table' },
      { key: 'modebanks', labelKey: 'mdbTypeModes', icon: 'theater.svg', target: 'customModes', defaultView: 'table' },
      { key: 'rolebanks', labelKey: 'mdbTypeRoles', icon: 'user-check.svg', target: 'customRoles', defaultView: 'table' },
      { key: 'reporttemplates', labelKey: 'mdbTypeReportTemplates', icon: 'file-text.svg', target: 'customReportTemplates', defaultView: 'table' },
    ];

    const DATABASE_SECTIONS = [
      {
        id: 'learningContent',
        labelKey: 'mdbSectionLearningContent',
        types: ['wordbanks', 'quotebanks', 'dictations', 'gapfillbanks', 'errorbanks', 'sentencebanks', 'storybanks', 'quizzes', 'references', 'books']
      },
      {
        id: 'assessmentCurriculum',
        labelKey: 'mdbSectionAssessmentCurriculum',
        types: ['testbanks', 'competences', 'phases', 'criteria', 'scales', 'chips', 'badgebanks', 'modebanks', 'rolebanks', 'reporttemplates']
      }
    ];

    const VAR_NAME_DEFAULTS = {
      wordbanks: 'customVocabBank', quotebanks: 'customQuoteBank',
      dictations: 'customDictationBank',
      gapfillbanks: 'customGapFillBank', errorbanks: 'customErrorBank',
      sentencebanks: 'customSentenceBank', storybanks: 'customStoryBank',
      quizzes: 'customQuizBank', references: 'customReferenceBank', testbanks: 'customExerciseBank',
      competences: 'customCompetenceBank', descriptors: 'customCompetenceBank',
      phases: 'customPhaseBank', criteria: 'XLSM_CRITERIA',
      scales: 'XLSM_SCALE_MODELS', chips: 'OBSERVATION_CHECKLIST_GROUPS',
      badgebanks: 'customBadgeBank', modebanks: 'customModeBank', rolebanks: 'customRoleBank',
      reporttemplates: 'customReportTemplateBank'
    };

    // ─────────────────────────────────────────────────────────────────────
    // SESSION CACHE (loaded file data, keyed by typeKey)
    // ─────────────────────────────────────────────────────────────────────
    const typeCache = {};

    // ─────────────────────────────────────────────────────────────────────
    // STATE
    // ─────────────────────────────────────────────────────────────────────
    const S = {
      typeKey: null,
      files: [], // [{name, varName, records:[]}]
      folders: [], // ['B2', 'B2/Travel', ...]
      counts: {}, // {typeKey: fileCount}
      schema: [], // [{key, type, isLong, longArray, uniqueVals, useSelect}]
      sortField: null,
      sortDir: 'asc',
      filters: {}, // {fieldKey: value} — '_srcMulti' (Set) for source multi-select
      freqFilter: (function () {
        var def = { active: false, mode: 'smart', topN: 25, minScore: 0, minCount: 1, hideBasicGrammar: true, includeMetadataBoost: true, focusKeyword: '', focusOnly: false, popoverOpen: false };
        try {
          var saved = JSON.parse(localStorage.getItem('mdb_freq_filter_opts') || '{}');
          if (saved && typeof saved === 'object') {
            if (saved.mode === 'smart' || saved.mode === 'general_only' || saved.mode === 'metadata') def.mode = saved.mode;
            if (Number.isFinite(Number(saved.topN)) && Number(saved.topN) >= 0) def.topN = Math.round(Number(saved.topN));
            if (Number.isFinite(Number(saved.minScore)) && Number(saved.minScore) >= 0) def.minScore = Math.round(Number(saved.minScore));
            if (Number.isFinite(Number(saved.minCount)) && Number(saved.minCount) >= 1) def.minCount = Math.round(Number(saved.minCount));
            if (typeof saved.hideBasicGrammar === 'boolean') def.hideBasicGrammar = saved.hideBasicGrammar;
            if (typeof saved.includeMetadataBoost === 'boolean') def.includeMetadataBoost = saved.includeMetadataBoost;
            if (typeof saved.focusKeyword === 'string') def.focusKeyword = saved.focusKeyword;
            if (typeof saved.focusOnly === 'boolean') def.focusOnly = saved.focusOnly;
          }
        } catch (_) {}
        return def;
      })(),
      viewMode: 'table', // 'table' | 'chips'
      editMode: null, // 'add' | 'edit'
      editFI: null,
      editRI: null,
      delFI: null,
      delRI: null,
      page: 0,
      pageSize: (function () {
        try {
          const saved = localStorage.getItem('mdb_page_size');
          if (saved !== null) return Number(saved) || Infinity;
        } catch (_) {}
        return 100;
      })(),
      batchSel: new Set(),
      _lastTheadSignature: null,
      rowDensity: (function () {
        try {
          const saved = localStorage.getItem('mdb_row_density');
          if (saved === 'compact' || saved === 'comfortable' || saved === 'full') return saved;
        } catch (_) {}
        return 'compact';
      })(),
    };
    window.S = S;

    // ─────────────────────────────────────────────────────────────────────
    // UTILITIES
    // ─────────────────────────────────────────────────────────────────────
    const $ = id => document.getElementById(id);

    function esc(v) {
      return String(v ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;')
        .replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }
    function escHtml(v) {
      return String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }
    function cap(key) {
      return String(key).replace(/([A-Z])/g, ' $1').replace(/_/g, ' ')
        .replace(/^./, s => s.toUpperCase()).trim();
    }
    function getTypeDef(key) { return TYPE_DEFS.find(d => d.key === key); }
    function isStructuredObjectField(typeKey, key) {
      return (typeKey === 'criteria' && (key === 'comments' || key === 'colors')) ||
             (typeKey === 'scales' && (key === 'colors' || key === 'thresholds'));
    }

    // ─────────────────────────────────────────────────────────────────────
    // COLOR HELPERS & UNIVERSAL PICKERS
    // ─────────────────────────────────────────────────────────────────────
    function isValidHexColor(str) {
      if (typeof str !== 'string') return false;
      return /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(str.trim());
    }

    function isColorField(field, val) {
      if (!field) return false;
      if (field.type === 'color') return true;
      const k = String(field.key || '').toLowerCase();
      if (k === 'colors') return false; // Structured multi-grade object
      if (k === 'color' || k === 'colour' || k.endsWith('color') || k.endsWith('colour') ||
          k.includes('textcolor') || k.includes('bgcolor') || k.includes('backgroundcolor') ||
          k.includes('accentcolor') || k.includes('badgecolor') || k.includes('bordercolor')) {
        return true;
      }
      if (typeof val === 'string' && isValidHexColor(val)) {
        return true;
      }
      return false;
    }

    const MDB_COLOR_PRESETS = [
      { color: '#16a34a', label: 'Emerald / Strengths' },
      { color: '#dc2626', label: 'Rose / To remedy' },
      { color: '#d97706', label: 'Amber / Action plan' },
      { color: '#0284c7', label: 'Sky / General' },
      { color: '#7c3aed', label: 'Purple / Focus' },
      { color: '#475569', label: 'Slate / Neutral' },
      { color: '#111111', label: 'Charcoal / Dark' },
      { color: '#ffffff', label: 'White / Light' }
    ];

    function buildSingleColorFieldHtml(id, val) {
      const curVal = String(val ?? '').trim();
      const pickerVal = isValidHexColor(curVal)
        ? (curVal.length === 4 ? `#${curVal[1]}${curVal[1]}${curVal[2]}${curVal[2]}${curVal[3]}${curVal[3]}` : curVal)
        : '#16a34a';
      const hasColorCss = curVal && ((window.UnifiedColorPicker && window.UnifiedColorPicker.isValidColor(curVal)) || isValidHexColor(curVal));
      return `<div class="mdb-color-field-wrap">
        <input type="color" id="${id}_picker" value="${esc(pickerVal)}"${hasColorCss ? ` data-color-css="${esc(curVal)}"` : ''} title="${t('mdbColorPickerTooltip', 'Pick color')}" class="mdb-color-input-picker" data-mdb-input="color-picker" data-mdb-id="${esc(id)}">
        <input type="text" id="${id}" value="${esc(curVal)}" placeholder="#16a34a" class="mdb-color-input-text" data-mdb-input="color-text" data-mdb-id="${esc(id)}">
        <div class="mdb-color-swatches">
          ${MDB_COLOR_PRESETS.map(sw => `<button type="button" class="mdb-color-swatch-btn" data-mdb-action="apply-swatch" data-mdb-id="${esc(id)}" data-mdb-color="${esc(sw.color)}" title="${esc(sw.label)}" style="background:${sw.color};"></button>`).join('')}
        </div>
      </div>`;
    }

    function mdbOnColorPickerInput(id, color) {
      const picker = document.getElementById(id + '_picker');
      const resolved = (picker && window.UnifiedColorPicker)
        ? window.UnifiedColorPicker.getValue(picker)
        : color;
      const txt = document.getElementById(id);
      if (txt) {
        txt.value = resolved;
        txt.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
    window.mdbOnColorPickerInput = mdbOnColorPickerInput;

    function mdbOnColorTextInput(id, text) {
      const picker = document.getElementById(id + '_picker');
      if (picker && window.UnifiedColorPicker && window.UnifiedColorPicker.isValidColor(text)) {
        window.UnifiedColorPicker.setValue(picker, text.trim());
      } else if (picker && isValidHexColor(text)) {
        const norm = text.trim();
        picker.value = norm.length === 4 ? `#${norm[1]}${norm[1]}${norm[2]}${norm[2]}${norm[3]}${norm[3]}` : norm;
      }
    }
    window.mdbOnColorTextInput = mdbOnColorTextInput;

    function mdbApplySwatch(id, color) {
      const txt = document.getElementById(id);
      const picker = document.getElementById(id + '_picker');
      if (txt) {
        txt.value = color;
        txt.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (picker) {
        if (window.UnifiedColorPicker) window.UnifiedColorPicker.setValue(picker, color);
        else picker.value = color;
      }
    }
    window.mdbApplySwatch = mdbApplySwatch;

    function buildGradeColorsHelperHtml(id, val, rec) {
      return `<div id="${id}_grade_panel" class="mdb-grade-colors-panel">
        <div class="mdb-grade-colors-header">
          <span class="mdb-grade-colors-title">
            <img src="../assets/icons/award.svg" class="btn-icon btn-icon-xs" alt="" />
            <span data-i18n="mdbInteractiveColorsHelper">${t('mdbInteractiveColorsHelper', 'Interactive Grade Color Pickers')}</span>
          </span>
          <button type="button" class="btn btn-secondary btn-sm" data-mdb-action="traffic-light" data-mdb-id="${esc(id)}" style="font-size:0.72rem;padding:2px 7px;">
            <img src="../assets/icons/sparkles.svg" class="btn-icon btn-icon-xs" alt="" />
            <span data-i18n="mdbBtnApplyColorGradient">${t('mdbBtnApplyColorGradient', 'Traffic Light Gradient')}</span>
          </button>
        </div>
        <div id="${id}_grade_list" class="mdb-grade-colors-list">
          <!-- Populated by mdbSyncGradeColorsFromText -->
        </div>
      </div>`;
    }

    function mdbSyncGradeColorsFromText(id) {
      const ta = document.getElementById(id);
      const listEl = document.getElementById(id + '_grade_list');
      if (!ta || !listEl) return;
      const text = ta.value;
      const lines = text.split('\n');
      const items = [];
      for (const line of lines) {
        const tr = line.trim();
        if (!tr) continue;
        const colonIdx = tr.indexOf(':');
        if (colonIdx > 0) {
          const grade = tr.substring(0, colonIdx).trim();
          const color = tr.substring(colonIdx + 1).trim();
          if (grade) items.push({ grade, color });
        }
      }
      if (!items.length) {
        listEl.innerHTML = '<span style="font-size:0.75rem;color:#888;font-style:italic;">No grade lines entered yet (e.g. 6: #166534).</span>';
        return;
      }
      listEl.innerHTML = items.map(item => {
        const pickerVal = isValidHexColor(item.color)
          ? (item.color.length === 4 ? `#${item.color[1]}${item.color[1]}${item.color[2]}${item.color[2]}${item.color[3]}${item.color[3]}` : item.color)
          : '#166534';
        return `<div class="mdb-grade-color-row" data-grade="${esc(item.grade)}">
          <span class="mdb-grade-badge">${esc(item.grade)}</span>
          <input type="color" class="mdb-grade-color-picker" value="${esc(pickerVal)}" title="${t('mdbColorPickerTooltip', 'Pick color')}" data-mdb-input="grade-color" data-mdb-id="${esc(id)}" data-mdb-grade="${esc(item.grade)}">
          <span class="mdb-grade-color-val">${esc(item.color || '—')}</span>
        </div>`;
      }).join('');
    }
    window.mdbSyncGradeColorsFromText = mdbSyncGradeColorsFromText;

    function mdbOnGradePickerChange(id, gradeKey, newColor) {
      const ta = document.getElementById(id);
      if (!ta) return;
      const lines = ta.value.split('\n');
      let found = false;
      const newLines = lines.map(line => {
        const tr = line.trim();
        const colonIdx = tr.indexOf(':');
        if (colonIdx > 0) {
          const g = tr.substring(0, colonIdx).trim();
          if (g.toLowerCase() === gradeKey.toLowerCase()) {
            found = true;
            return `${g}: ${newColor}`;
          }
        }
        return line;
      });
      if (!found) {
        newLines.push(`${gradeKey}: ${newColor}`);
      }
      ta.value = newLines.join('\n');
      const listEl = document.getElementById(id + '_grade_list');
      if (listEl) {
        const rows = listEl.querySelectorAll('.mdb-grade-color-row');
        rows.forEach(r => {
          if (r.dataset.grade === gradeKey) {
            const valSpan = r.querySelector('.mdb-grade-color-val');
            if (valSpan) valSpan.textContent = newColor;
            const picker = r.querySelector('.mdb-grade-color-picker');
            if (picker && picker.value !== newColor) picker.value = newColor;
          }
        });
      }
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    }
    window.mdbOnGradePickerChange = mdbOnGradePickerChange;

    function mdbApplyTrafficLightGradient(id) {
      const ta = document.getElementById(id);
      if (!ta) return;
      const lines = ta.value.split('\n');
      const grades = [];
      for (const line of lines) {
        const tr = line.trim();
        const colonIdx = tr.indexOf(':');
        if (colonIdx > 0) {
          const g = tr.substring(0, colonIdx).trim();
          if (g) grades.push(g);
        }
      }
      if (!grades.length) return;
      const count = grades.length;
      const hexLerp = (c1, c2, t) => {
        const r1 = parseInt(c1.slice(1, 3), 16), g1 = parseInt(c1.slice(3, 5), 16), b1 = parseInt(c1.slice(5, 7), 16);
        const r2 = parseInt(c2.slice(1, 3), 16), g2 = parseInt(c2.slice(3, 5), 16), b2 = parseInt(c2.slice(5, 7), 16);
        const r = Math.round(r1 + (r2 - r1) * t).toString(16).padStart(2, '0');
        const g = Math.round(g1 + (g2 - g1) * t).toString(16).padStart(2, '0');
        const b = Math.round(b1 + (b2 - b1) * t).toString(16).padStart(2, '0');
        return `#${r}${g}${b}`;
      };
      const green = '#16a34a', yellow = '#eab308', red = '#dc2626';
      const newLines = grades.map((g, i) => {
        let col = green;
        if (count > 1) {
          const t = i / (count - 1);
          if (t < 0.5) {
            col = hexLerp(green, yellow, t * 2);
          } else {
            col = hexLerp(yellow, red, (t - 0.5) * 2);
          }
        }
        return `${g}: ${col}`;
      });
      ta.value = newLines.join('\n');
      mdbSyncGradeColorsFromText(id);
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    }
    window.mdbApplyTrafficLightGradient = mdbApplyTrafficLightGradient;

    // ─────────────────────────────────────────────────────────────────────
    // MARKDOWN EDITOR WIDGET
    // ─────────────────────────────────────────────────────────────────────
    function buildMdEditorWidget(id, value, placeholder, rows) {
      rows = rows || 3;
      const wrap = document.createElement('div');
      wrap.className = 'md-field-wrap';

      const toggleRow = document.createElement('div');
      toggleRow.className = 'md-toggle-row';

      const writeBtn = document.createElement('button');
      writeBtn.type = 'button';
      writeBtn.className = 'md-toggle-btn active';
      writeBtn.textContent = t('mdbMdWrite', 'Write');

      const previewBtn = document.createElement('button');
      previewBtn.type = 'button';
      previewBtn.className = 'md-toggle-btn';
      previewBtn.textContent = t('mdbMdPreview', 'Preview');

      toggleRow.appendChild(writeBtn);
      toggleRow.appendChild(previewBtn);

      const ta = document.createElement('textarea');
      ta.id = id;
      ta.className = 'md-textarea';
      ta.value = value || '';
      ta.rows = rows;
      if (placeholder) ta.placeholder = placeholder;

      const preview = document.createElement('div');
      preview.className = 'md-preview-pane hidden';

      writeBtn.addEventListener('click', function() {
        writeBtn.classList.add('active');
        previewBtn.classList.remove('active');
        ta.classList.remove('hidden');
        preview.classList.add('hidden');
        ta.focus();
      });

      previewBtn.addEventListener('click', function() {
        previewBtn.classList.add('active');
        writeBtn.classList.remove('active');
        var raw = (window.marked && typeof marked.parse === 'function')
          ? marked.parse(ta.value || '')
          : escHtml(ta.value || '');
        preview.innerHTML = raw.replace(new RegExp('<script[^>]*>[\\s\\S]*?<\\/script>', 'gi'), '');
        ta.classList.add('hidden');
        preview.classList.remove('hidden');
      });

      wrap.appendChild(toggleRow);
      wrap.appendChild(ta);
      wrap.appendChild(preview);
      return wrap;
    }

    function upgradeMdTextareas(container) {
      (container || document).querySelectorAll('textarea[data-md-upgrade]').forEach(function(ta) {
        var widget = buildMdEditorWidget(ta.id, ta.value, ta.placeholder, ta.rows || 3);
        ta.replaceWith(widget);
      });
    }
    function detectVarName(text) {
      // Prefer a variable whose right-hand side is an array literal
      const mArr = String(text).match(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*[\r\n\s]*\[/m);
      if (mArr) return mArr[1];
      const m = String(text).match(/(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/);
      return m ? m[1] : null;
    }
    function serializeDatabaseRecords(data) {
      return JSON.stringify(data, (key, value) => {
        if (key === '_fi' || key === '_ri' || key === '_src' || key === '_fKey' || key === '_fSearch') {
          return undefined;
        }
        return value;
      }, 2);
    }
    function _extractLastModifiedMs(content) {
      if (!content || typeof content !== 'string') return 0;
      const m = content.match(/^\/\/\s*lastModified:\s*([^\r\n]+)/m);
      if (!m) return 0;
      const parsed = Date.parse(m[1].trim());
      return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    }
    function formatFileMtime(ms) {
      const n = Number(ms);
      if (!Number.isFinite(n) || n <= 0) return '';
      try {
        const d = new Date(n);
        const now = new Date();
        const sameYear = d.getFullYear() === now.getFullYear();
        return d.toLocaleDateString(undefined, sameYear
          ? { day: '2-digit', month: 'short' }
          : { day: '2-digit', month: 'short', year: '2-digit' });
      } catch (_) {
        return '';
      }
    }
    function formatFileMtimeFull(ms) {
      const n = Number(ms);
      if (!Number.isFinite(n) || n <= 0) return '';
      try {
        return new Date(n).toLocaleString();
      } catch (_) {
        return '';
      }
    }
    function buildJsContent(varName, data, typeKey = S.typeKey, modifiedMs = Date.now()) {
      let outData = data;
      if (typeKey === 'wordbanks' && typeof WordbankSchema !== 'undefined' && Array.isArray(data)) {
        outData = WordbankSchema.compactWordbankArray(data);
      }
      const iso = new Date(Number.isFinite(Number(modifiedMs)) && Number(modifiedMs) > 0 ? Number(modifiedMs) : Date.now()).toISOString();
      return `// ${varName}\n// lastModified: ${iso}\nconst ${varName} = ${serializeDatabaseRecords(outData)};\n`;
    }
    function foldString(val) {
      return String(val == null ? '' : val)
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
    }
    const RECORD_ID_PREFIXES = {
      wordbanks: 'wb_',
      dictations: 'dic_',
      storybanks: 'story_',
      references: 'ref_',
      testbanks: 'test_',
      competences: 'comp_',
      phases: 'phase-',
      reporttemplates: 'rtpl_'
    };
    function supportsRecordId(typeKey) {
      return Boolean(typeKey && Object.prototype.hasOwnProperty.call(RECORD_ID_PREFIXES, typeKey));
    }
    function generateRecordId(typeKey, usedIds) {
      const prefix = RECORD_ID_PREFIXES[typeKey] || ((typeKey ? String(typeKey).slice(0, 6) : 'rec') + '_');
      let candidate = '';
      do {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
          candidate = prefix + crypto.randomUUID();
        } else {
          candidate = prefix + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
        }
      } while (usedIds && usedIds.has(candidate));
      if (usedIds) usedIds.add(candidate);
      return candidate;
    }
    function ensureRecordId(typeKey, rec, prevRec, usedIds) {
      if (!rec || typeof rec !== 'object') return rec;
      const existing = String(rec.id || (prevRec && prevRec.id) || '').trim();
      if (existing) {
        rec.id = existing;
        if (usedIds) usedIds.add(existing);
        return rec;
      }
      rec.id = generateRecordId(typeKey, usedIds);
      return rec;
    }
    function ensureWordbankRecordId(rec, prevRec) {
      return ensureRecordId('wordbanks', rec, prevRec);
    }

    function resolveSourceRecordLanguage(srcFile, srcRec) {
      const fileName = (srcFile && srcFile.name) ? srcFile.name : '';
      if (window.MdbCatalogMeta && typeof window.MdbCatalogMeta.resolveRecordLanguage === 'function') {
        return window.MdbCatalogMeta.resolveRecordLanguage('wordbanks', fileName, srcRec || null, '');
      }
      const direct = srcRec && (srcRec.sourceLanguage || srcRec.language || srcRec.lang);
      return direct ? String(direct).trim().toLowerCase() : '';
    }

    function stripIpa(val) {
      if (typeof val !== 'string') return val;
      if (typeof WordbankSchema !== 'undefined' && typeof WordbankSchema.stripIpaSlashes === 'function') {
        return WordbankSchema.stripIpaSlashes(val);
      }
      return val.replace(/\//g, '').trim();
    }
    function indexRecord(rec) {
      if (!rec || typeof rec !== 'object') return;
      const primary = rec.word || rec.term || rec.sentence || rec.quote || rec.correct || rec.title || rec.category || rec.name || '';
      rec._fKey = foldString(primary);

      const tokens = [];
      for (const [k, v] of Object.entries(rec)) {
        if (k.startsWith('_')) continue;
        if (typeof v === 'string') {
          if (!v.startsWith('data:image/')) tokens.push(v);
        }
        else if (Array.isArray(v)) tokens.push(v.join(' '));
        else if (v && typeof v === 'object') tokens.push(Object.values(v).join(' '));
        else if (v !== null && v !== undefined) tokens.push(String(v));
      }
      rec._fSearch = foldString(tokens.join(' '));
    }
    function indexRecords(records) {
      if (!records || !Array.isArray(records)) return;
      for (let i = 0; i < records.length; i++) {
        indexRecord(records[i]);
      }
    }
    function getAllRecords() {
      return S.files.filter(f => f.status === 'loaded').flatMap(f => f.records);
    }

    // ─────────────────────────────────────────────────────────────────────
    // CUSTOM COLUMNS & COLUMN WIDTHS STORAGE
    // ─────────────────────────────────────────────────────────────────────
    function getCustomColumns(typeKey) {
      if (!typeKey) return [];
      try {
        const raw = localStorage.getItem('mdb_custom_columns.v1');
        const map = raw ? JSON.parse(raw) : {};
        return Array.isArray(map[typeKey]) ? map[typeKey] : [];
      } catch (_) {
        return [];
      }
    }

    function saveCustomColumns(typeKey, cols) {
      if (!typeKey) return;
      try {
        const raw = localStorage.getItem('mdb_custom_columns.v1');
        const map = raw ? JSON.parse(raw) : {};
        map[typeKey] = cols;
        localStorage.setItem('mdb_custom_columns.v1', JSON.stringify(map));
      } catch (_) {}
    }

    function getColumnWidths(typeKey) {
      if (!typeKey) return {};
      try {
        const raw = localStorage.getItem(`mdb_col_widths_v1_${typeKey}`);
        return raw ? JSON.parse(raw) : {};
      } catch (_) {
        return {};
      }
    }

    function saveColumnWidth(typeKey, colKey, width) {
      if (!typeKey || !colKey) return;
      try {
        const widths = getColumnWidths(typeKey);
        if (width > 0) {
          widths[colKey] = Math.round(width);
        } else {
          delete widths[colKey];
        }
        localStorage.setItem(`mdb_col_widths_v1_${typeKey}`, JSON.stringify(widths));
      } catch (_) {}
    }

    function resetColumnWidth(typeKey, colKey) {
      if (!typeKey || !colKey) return;
      try {
        const widths = getColumnWidths(typeKey);
        delete widths[colKey];
        localStorage.setItem(`mdb_col_widths_v1_${typeKey}`, JSON.stringify(widths));
      } catch (_) {}
      renderTable();
    }

    function resetAllColumnWidths(typeKey) {
      if (!typeKey) return;
      try {
        localStorage.removeItem(`mdb_col_widths_v1_${typeKey}`);
      } catch (_) {}
      renderTable();
    }

    // ─────────────────────────────────────────────────────────────────────
    // GLOBAL SEARCH CACHE (populated lazily in the background)
    // _gsc[typeKey] is undefined until that type is fully scanned;
    // after scanning it is set to { filename: { records[], varName } }.
    // ─────────────────────────────────────────────────────────────────────
    const _gsc = {};
    window._gsc = _gsc;
    const _gscLoadPromises = {};

    function _normalizeDbRelPath(fi) {
      const raw = typeof fi === 'string' ? fi : ((fi && (fi.relativePath || fi.filename)) || '');
      return String(raw).replace(/\\/g, '/').replace(/^\/+/, '');
    }

    async function ensureAutofillCacheLoaded(typeKey = S.typeKey) {
      if (!typeKey) return null;
      if (_gsc[typeKey] !== undefined) return _gsc[typeKey];
      if (!window.Desktop || typeof Desktop.isElectron !== 'function' || !Desktop.isElectron()) {
        return null;
      }
      if (_gscLoadPromises[typeKey]) {
        return _gscLoadPromises[typeKey];
      }
      const def = typeof getTypeDef === 'function' ? getTypeDef(typeKey) : TYPE_DEFS.find(d => d.key === typeKey);
      if (!def || def.isFileLibrary) return null;

      _gscLoadPromises[typeKey] = (async () => {
        try {
          const list = await Desktop.listFiles(def.target, { extensions: ['.js'] });
          const fileEntries = _normalizeFileList(list);
          if (!fileEntries.length) {
            _gsc[typeKey] = {};
            return _gsc[typeKey];
          }
          const typeFiles = {};
          // Preserve object references for files already loaded in S.files so self-match filtering stays exact
          if (S.typeKey === typeKey && Array.isArray(S.files)) {
            for (const f of S.files) {
              if (f && f.status === 'loaded' && Array.isArray(f.records)) {
                const normName = String(f.name || '').replace(/\\/g, '/');
                if (normName) {
                  typeFiles[normName] = { records: f.records, varName: f.varName, mtimeMs: f.mtimeMs || 0 };
                }
              }
            }
          }
          const pendingNames = fileEntries
            .map(_normalizeDbRelPath)
            .filter(fn => fn && !typeFiles[fn]);
          const LOAD_CONCURRENCY = 4;
          for (let i = 0; i < pendingNames.length; i += LOAD_CONCURRENCY) {
            const chunk = pendingNames.slice(i, i + LOAD_CONCURRENCY);
            await Promise.all(chunk.map(async (filename) => {
              try {
                const result = await readRecords(def.target, filename, def.key);
                if (result) typeFiles[filename] = result;
              } catch (_) {}
            }));
            if (i + LOAD_CONCURRENCY < pendingNames.length) {
              await new Promise(r => setTimeout(r, 0));
            }
          }
          _gsc[typeKey] = typeFiles;
          return typeFiles;
        } catch (_) {
          return _gsc[typeKey] || null;
        } finally {
          delete _gscLoadPromises[typeKey];
        }
      })();

      return _gscLoadPromises[typeKey];
    }
    window.ensureAutofillCacheLoaded = ensureAutofillCacheLoaded;

    function _normalizeFileList(res) {
      if (Array.isArray(res)) return res;
      if (res && Array.isArray(res.files)) return res.files;
      return [];
    }

    const DEFAULT_OBSERVATION_CHIP_GROUPS = [
      { section: "Good points", color: "#16a34a", type: "Participation", items: ["Active contributor", "Needs encouragement", "Asks relevant questions", "Attentive listener"] },
      { section: "Good points", color: "#16a34a", type: "Collaboration", items: ["Team player", "Helps peers", "Prefers working alone", "Leadership skills"] },
      { section: "Good points", color: "#16a34a", type: "Language & Oral", items: ["Expressive", "Fluent", "Grammar accuracy", "Pronunciation effort"] },
      { section: "To improve", color: "#dc2626", type: "Work Habits", items: ["Needs reminders", "Time management", "Follows instructions", "Self-directed"] },
      { section: "To improve", color: "#dc2626", type: "Language & Oral", items: ["Grammar accuracy", "Pronunciation effort"] },
      { section: "Action Plan", color: "#d97706", type: "Next Steps", items: ["Review unit vocabulary daily", "Practice oral fluency", "Complete homework on time"] }
    ];

    function isLikelyCriteriaRecord(rec) {
      if (!rec || typeof rec !== 'object') return false;
      return 'pointCoefficient' in rec || 'grades' in rec || 'comments' in rec || 'minPoints' in rec || 'maxPoints' in rec;
    }

    function _parseRecords(content, typeKey = null) {
      if (!content || typeof content !== 'string') return null;
      const trimmed = content.trim();

      if (typeKey === 'chips') {
        try {
          const fn = new Function(content + '\n;try{return typeof OBSERVATION_CHECKLIST_GROUPS !== "undefined" ? OBSERVATION_CHECKLIST_GROUPS : (typeof customChips !== "undefined" ? customChips : null);}catch(e){return null;}');
          const cRes = fn();
          if (Array.isArray(cRes) && cRes.length > 0 && cRes.every(r => !isLikelyCriteriaRecord(r))) return cRes;
          if (cRes && typeof cRes === 'object' && !Array.isArray(cRes)) {
            const arr = Object.entries(cRes).map(([type, items]) => ({ type, items: Array.isArray(items) ? items : [] }));
            if (arr.length > 0) return arr;
          }
        } catch (_) {}
      } else if (typeKey === 'scales') {
        try {
          const fn = new Function(content + '\n;try{return typeof XLSM_SCALE_MODELS !== "undefined" ? XLSM_SCALE_MODELS : (typeof customScaleModels !== "undefined" ? customScaleModels : null);}catch(e){return null;}');
          const sRes = fn();
          if (Array.isArray(sRes) && sRes.length > 0) return sRes;
        } catch (_) {}
      } else if (typeKey === 'criteria') {
        try {
          const fn = new Function(content + '\n;try{return typeof XLSM_CRITERIA !== "undefined" ? XLSM_CRITERIA : (typeof customCriteria !== "undefined" ? customCriteria : null);}catch(e){return null;}');
          const critRes = fn();
          if (Array.isArray(critRes) && critRes.length > 0) return critRes;
        } catch (_) {}
      } else if (typeKey === 'badgebanks') {
        try {
          if (typeof BadgeSets !== 'undefined' && typeof BadgeSets.parseFileContent === 'function') {
            const bRes = BadgeSets.parseFileContent(content);
            if (Array.isArray(bRes) && bRes.length > 0) return bRes;
          }
        } catch (_) {}
      } else if (typeKey === 'modebanks') {
        try {
          if (typeof ModeSets !== 'undefined' && typeof ModeSets.parseFileContent === 'function') {
            const mRes = ModeSets.parseFileContent(content);
            if (Array.isArray(mRes) && mRes.length > 0) return mRes;
          }
        } catch (_) {}
      } else if (typeKey === 'rolebanks') {
        try {
          if (typeof RoleSets !== 'undefined' && typeof RoleSets.parseFileContent === 'function') {
            const rRes = RoleSets.parseFileContent(content);
            if (Array.isArray(rRes) && rRes.length > 0) return rRes;
          }
        } catch (_) {}
      }

      if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
        try {
          const parsed = JSON.parse(trimmed);
          if (Array.isArray(parsed)) {
            if (typeKey === 'chips' && parsed.some(isLikelyCriteriaRecord)) {
              // skip criteria array
            } else {
              return parsed;
            }
          }
        } catch (_) {}
      }
      if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
        try {
          const obj = JSON.parse(trimmed);
          if (typeKey === 'chips') {
            if (Array.isArray(obj.chips)) return obj.chips;
            if (Array.isArray(obj.personalisedChips)) return obj.personalisedChips;
            if (Array.isArray(obj.observationChips)) return obj.observationChips;
            if (Array.isArray(obj.OBSERVATION_CHECKLIST_GROUPS)) return obj.OBSERVATION_CHECKLIST_GROUPS;
            if (Array.isArray(obj.groups)) return obj.groups;
            if (Array.isArray(obj.records) && obj.records.every(r => !isLikelyCriteriaRecord(r))) return obj.records;
          } else if (typeKey === 'scales') {
            if (Array.isArray(obj.scales)) return obj.scales;
            if (Array.isArray(obj.scaleModels)) return obj.scaleModels;
            if (Array.isArray(obj.XLSM_SCALE_MODELS)) return obj.XLSM_SCALE_MODELS;
            if (Array.isArray(obj.records)) return obj.records;
          } else {
            if (Array.isArray(obj.competences)) return obj.competences;
            if (Array.isArray(obj.descriptors)) return obj.descriptors;
            if (Array.isArray(obj.exercises)) return obj.exercises;
            if (Array.isArray(obj.testbanks)) return obj.testbanks;
            if (Array.isArray(obj.customExerciseBank)) return obj.customExerciseBank;
            if (Array.isArray(obj.customTestBank)) return obj.customTestBank;
            if (Array.isArray(obj.records)) return obj.records;
            if (Array.isArray(obj.phases)) return obj.phases;
            if (Array.isArray(obj.activities)) return obj.activities;
            if (Array.isArray(obj.customCompetenceBank)) return obj.customCompetenceBank;
            if (Array.isArray(obj.customDescriptorBank)) return obj.customDescriptorBank;
            if (Array.isArray(obj.customPhaseBank)) return obj.customPhaseBank;
            if (Array.isArray(obj.scaleModels)) return obj.scaleModels;
            if (Array.isArray(obj.scales)) return obj.scales;
            if (Array.isArray(obj.groups)) return obj.groups;
            if (Array.isArray(obj.chips)) return obj.chips;
            if (Array.isArray(obj.personalisedChips)) return obj.personalisedChips;
            if (Array.isArray(obj.observationChips)) return obj.observationChips;
          }
        } catch (_) {}
      }

      // Variable regex match
      if (typeKey === 'chips') {
        const chipVarMatch = content.match(/(?:(?:const|let|var)\s+(\w*(?:chip|obs|checklist|group)\w*)\s*=|window\.(\w*(?:chip|obs|checklist|group)\w*)\s*=)\s*\[/i);
        if (chipVarMatch) {
          const varName = chipVarMatch[1] || chipVarMatch[2];
          try {
            const fn = new Function(content + `\n;try{return ${varName};}catch(e){return [];}`);
            const data = fn();
            if (Array.isArray(data) && data.length > 0 && data.every(r => !isLikelyCriteriaRecord(r))) return data;
          } catch (e) { }
        }
      }

      const varMatch = content.match(/(?:(?:const|let|var)\s+(\w+)\s*=|window\.([A-Za-z0-9_$]+)\s*=)\s*\[/);
      if (varMatch) {
        const varName = varMatch[1] || varMatch[2];
        if (typeKey === 'chips' && varName.toLowerCase().includes('criteria')) {
          // Do not parse criteria variable as chips
        } else {
          try {
            const fn = new Function(content + `\n;try{return ${varName};}catch(e){return [];}`);
            const data = fn();
            if (Array.isArray(data)) return data;
          } catch (e) { }
        }
      }

      if (typeKey !== 'chips') {
        try {
          const firstBracket = trimmed.indexOf('[');
          const lastBracket = trimmed.lastIndexOf(']');
          if (firstBracket !== -1 && lastBracket > firstBracket) {
            const slice = trimmed.slice(firstBracket, lastBracket + 1);
            const fn2 = new Function('return ' + slice + ';');
            const res2 = fn2();
            if (Array.isArray(res2)) return res2;
          }
        } catch (_) {}
      }
      return null;
    }

    // Unified file reader: tries fast JSON parse first, falls back to JS eval via _parseRecords.
    // Handles both clean JSON-style files and JS files with unquoted keys or template literals.
    async function readRecords(target, filename, typeKey) {
      let actualTarget = target;
      if (typeKey === 'criteria' && filename === 'correction-criteria.js') {
        actualTarget = 'user';
      } else if (typeKey === 'scales' && filename === 'grade-scale-models.js') {
        actualTarget = 'user';
      } else if (typeKey === 'chips' && filename === 'correction-criteria.js') {
        actualTarget = 'user';
      }
      const [jsonResult, rawResult] = await Promise.all([
        Desktop.readJson(actualTarget, filename),
        Desktop.readText(actualTarget, filename),
      ]);
      const content = rawResult?.ok ? rawResult.content : null;
      let varName = VAR_NAME_DEFAULTS[typeKey] || 'customData';

      let records = null;

      if (typeKey === 'chips') {
        varName = 'OBSERVATION_CHECKLIST_GROUPS';
        if (content) {
          records = _parseRecords(content, 'chips');
          if (records && records.some(isLikelyCriteriaRecord)) records = null;
        }
        if (!records && jsonResult?.ok && Array.isArray(jsonResult.data)) {
          if (filename !== 'correction-criteria.js' && jsonResult.data.every(r => !isLikelyCriteriaRecord(r))) {
            records = jsonResult.data;
          }
        }
        if (!records && filename === 'correction-criteria.js') {
          try {
            const ls = localStorage.getItem('gradeSheetPersonalisedChips.v1');
            if (ls) {
              const parsed = JSON.parse(ls);
              if (Array.isArray(parsed) && parsed.length > 0) records = parsed;
            }
          } catch (_) {}
          if (!records && typeof window.OBSERVATION_CHECKLIST_GROUPS !== 'undefined' && Array.isArray(window.OBSERVATION_CHECKLIST_GROUPS) && window.OBSERVATION_CHECKLIST_GROUPS.length > 0) {
            records = JSON.parse(JSON.stringify(window.OBSERVATION_CHECKLIST_GROUPS));
          }
          if (!records) {
            records = JSON.parse(JSON.stringify(DEFAULT_OBSERVATION_CHIP_GROUPS));
          }
        }
      } else if (typeKey === 'references') {
        varName = 'customReferenceBank';
        try {
          let parsed = (jsonResult && jsonResult.ok && jsonResult.data) ? jsonResult.data : null;
          if (!parsed && content) {
            const cleaned = String(content).replace(/^\uFEFF/, '').trim();
            try {
              parsed = JSON.parse(cleaned);
            } catch (_) {
              const firstObj = cleaned.indexOf('{');
              const firstArr = cleaned.indexOf('[');
              let start = -1, end = -1;
              if (firstObj !== -1 && (firstArr === -1 || firstObj < firstArr)) {
                start = firstObj;
                end = cleaned.lastIndexOf('}');
              } else if (firstArr !== -1) {
                start = firstArr;
                end = cleaned.lastIndexOf(']');
              }
              if (start !== -1 && end > start) {
                parsed = JSON.parse(cleaned.slice(start, end + 1));
              }
            }
          }
          const sections = parsed && (Array.isArray(parsed.units) ? parsed.units : (Array.isArray(parsed.chapters) ? parsed.chapters : null));
          if (parsed && sections) {
            const flat = [];
            sections.forEach((ch) => {
              const mods = Array.isArray(ch.items) ? ch.items : (Array.isArray(ch.modules) ? ch.modules : []);
              if (!mods.length) {
                flat.push({
                  id: ch.id || parsed.id,
                  manualTitle: parsed.title || '',
                  topic: ch.title || '',
                  moduleTitle: '',
                  typeId: '',
                  level: ch.level || parsed.level || '',
                  year: ch.year || parsed.year || '',
                  subDiscipline: ch.subDiscipline || parsed.subDiscipline || '',
                  content: ch.summary || ''
                });
              } else {
                mods.forEach((mod) => {
                  const d = mod.data || {};
                  const text = d.body || d.term || d.caption || (Array.isArray(d.steps) ? d.steps.join('; ') : '') || (Array.isArray(d.bullets) ? d.bullets.join('; ') : '') || '';
                  flat.push({
                    id: mod.id || ch.id,
                    manualTitle: parsed.title || '',
                    topic: ch.title || '',
                    moduleTitle: mod.title || '',
                    typeId: mod.typeId || '',
                    level: ch.level || parsed.level || '',
                    year: ch.year || parsed.year || '',
                    subDiscipline: ch.subDiscipline || parsed.subDiscipline || '',
                    content: String(text)
                  });
                });
              }
            });
            records = flat;
          } else if (Array.isArray(parsed)) {
            records = parsed;
          }
        } catch (_) {}
      } else if (typeKey === 'scales') {
        varName = 'XLSM_SCALE_MODELS';
        if (content) {
          records = _parseRecords(content, 'scales');
        }
        if (!records && jsonResult?.ok && Array.isArray(jsonResult.data)) {
          records = jsonResult.data;
        }
        if (!records && filename === 'grade-scale-models.js') {
          try {
            const ls = localStorage.getItem('gradeSheetScaleModels.v1');
            if (ls) records = JSON.parse(ls);
          } catch (_) {}
        }
      } else if (typeKey === 'criteria') {
        varName = 'XLSM_CRITERIA';
        if (content) {
          records = _parseRecords(content, 'criteria');
        }
        if (!records && jsonResult?.ok && Array.isArray(jsonResult.data)) {
          records = jsonResult.data;
        }
        if (!records && filename === 'correction-criteria.js') {
          try {
            const ls = localStorage.getItem('gradeSheetReferenceCriteria.v1');
            if (ls) records = JSON.parse(ls);
          } catch (_) {}
        }
        if (records && Array.isArray(records)) {
          let decs = null;
          if (content) {
            try {
              const fn = new Function(content + '\n;try{return (typeof SCORING_DECISIONS !== "undefined" && Array.isArray(SCORING_DECISIONS)) ? SCORING_DECISIONS : [];}catch(e){return [];}');
              decs = fn();
            } catch (_) {}
          }
          if ((!decs || !decs.length) && filename === 'correction-criteria.js') {
            try {
              const ls = localStorage.getItem('gradeSheetReferenceScoringDecisions.v1');
              if (ls) decs = JSON.parse(ls);
            } catch (_) {}
          }
          if (Array.isArray(decs) && decs.length) {
            for (const crit of records) {
              if (!crit || !crit.name) continue;
              if (!Array.isArray(crit.scoringDecisions) || crit.scoringDecisions.length === 0) {
                const critDecs = [];
                for (const testEntry of decs) {
                  if (!testEntry || !testEntry.criteriaDecisions) continue;
                  const rules = testEntry.criteriaDecisions[crit.name];
                  if (Array.isArray(rules)) {
                    const active = rules.filter(r => String(r || '').trim().length > 0);
                    if (active.length > 0) {
                      critDecs.push({
                        classTitle: testEntry.classTitle || '',
                        testName: testEntry.testName || '',
                        year: testEntry.year || '',
                        semester: testEntry.semester || '',
                        testDate: testEntry.testDate || '',
                        rules: active
                      });
                    }
                  }
                }
                crit.scoringDecisions = critDecs;
              }
            }
          }
        }
      } else {
        if (content) {
          varName = detectVarName(content) || varName;
        }
        if (jsonResult?.ok && Array.isArray(jsonResult.data)) {
          records = jsonResult.data;
        } else if (content) {
          records = _parseRecords(content, typeKey);
        }
      }

      if (records) {
        normalizeRecords(records, typeKey);
        const mtimeMs = _extractLastModifiedMs(content) || Number(rawResult?.mtimeMs) || 0;
        return { records, varName, mtimeMs };
      }
      return null;
    }

    const _INTERNAL_IGNORED_JSON_FILES = new Set([
      'custom-words-backup.json',
      'deleted-words-backup.json',
      'competence-links.json'
    ]);
    const _jsonPromptedTypes = new Set();

    function _isIgnoredJsonFile(relPath) {
      const leaf = String(relPath || '').replace(/\\/g, '/').split('/').pop().toLowerCase();
      return _INTERNAL_IGNORED_JSON_FILES.has(leaf);
    }

    function _parseJsonDatabaseRecords(rawText, typeKey = null) {
      const cleaned = String(rawText || '').replace(/^\uFEFF/, '');
      try {
        const parsed = JSON.parse(cleaned);
        if (Array.isArray(parsed)) return parsed;
        if (parsed && typeof parsed === 'object') {
          // Preserve nested Reference Builder manuals & saved-units-bank objects intact
          if (typeKey === 'references' && (Array.isArray(parsed.units) || Array.isArray(parsed.chapters))) {
            return parsed;
          }
          if (Array.isArray(parsed.records)) return parsed.records;
          if (Array.isArray(parsed.items)) return parsed.items;
          if (Array.isArray(parsed.data)) return parsed.data;
          if (Array.isArray(parsed.words)) return parsed.words;
          if (Array.isArray(parsed.entries)) return parsed.entries;
        }
      } catch (_) {
        // Fallback: file may have been previously saved with JS wrapper syntax (const xxx = [...];)
        const parsedJs = _parseRecords(cleaned, typeKey);
        if (Array.isArray(parsedJs)) return parsedJs;
      }
      return null;
    }

    async function _detectAndOfferJsonConversion(def) {
      if (!def || def.isFileLibrary || !window.Desktop || !Desktop.isElectron()) return false;
      if (_jsonPromptedTypes.has(def.key)) return false;
      let jsonRes;
      try {
        jsonRes = await Desktop.listFiles(def.target, { extensions: ['.json'] });
      } catch (_) {
        return false;
      }
      const jsonEntries = _normalizeFileList(jsonRes)
        .map(fi => String(typeof fi === 'string' ? fi : (fi.relativePath || fi.filename || '')).replace(/\\/g, '/'))
        .filter(fn => fn && /\.json$/i.test(fn) && !_isIgnoredJsonFile(fn));
      if (!jsonEntries.length) return false;

      _jsonPromptedTypes.add(def.key);
      const previewList = jsonEntries.slice(0, 5).join(', ') + (jsonEntries.length > 5 ? ', …' : '');
      const confirmMsg = tFmt('mdbConfirmConvertJsonToJs', {
        count: jsonEntries.length,
        files: previewList
      });
      if (!await showConfirm(confirmMsg)) return false;

      let existingJsSet = new Set();
      try {
        const jsRes = await Desktop.listFiles(def.target, { extensions: ['.js'] });
        _normalizeFileList(jsRes).forEach(fi => {
          const fn = String(typeof fi === 'string' ? fi : (fi.relativePath || fi.filename || '')).replace(/\\/g, '/').toLowerCase();
          if (fn) existingJsSet.add(fn);
        });
      } catch (_) {}

      const varName = VAR_NAME_DEFAULTS[def.key] || 'customData';
      let converted = 0;
      let skipped = 0;
      let failed = 0;

      for (const relPath of jsonEntries) {
        const jsName = relPath.replace(/\.json$/i, '.js');
        if (existingJsSet.has(jsName.toLowerCase())) {
          skipped++;
          continue;
        }
        try {
          let raw = await Desktop.readText(def.target, relPath);
          if ((!raw || !raw.ok || !raw.content) && typeof Desktop.readByPath === 'function') {
            raw = await Desktop.readByPath(def.target, relPath);
          }
          if (!raw || !raw.ok || !raw.content) {
            console.warn('JSON->JS convert: failed to read', relPath, raw);
            failed++;
            continue;
          }
          const records = _parseJsonDatabaseRecords(raw.content, def.key);
          const isRefObj = def.key === 'references' && records && typeof records === 'object' && !Array.isArray(records);
          if (!Array.isArray(records) && !isRefObj) {
            console.warn('JSON->JS convert: unsupported structure in', relPath);
            failed++;
            continue;
          }
          const detectedVar = detectVarName(raw.content) || varName;
          if (Array.isArray(records)) normalizeRecords(records, def.key);
          const content = isRefObj
            ? `// ${detectedVar}\n// lastModified: ${new Date().toISOString()}\nconst ${detectedVar} = ${JSON.stringify(records, null, 2)};\n`
            : buildJsContent(detectedVar, records, def.key);
          const saveRes = await Desktop.saveText(def.target, jsName, content);
          if (!saveRes || !saveRes.ok) {
            console.warn('JSON->JS convert: failed to save', jsName, saveRes);
            failed++;
            continue;
          }
          if (typeof Desktop.deleteFile === 'function') {
            await Desktop.deleteFile(def.target, relPath);
          }
          existingJsSet.add(jsName.toLowerCase());
          converted++;
        } catch (err) {
          console.warn('Failed to convert JSON database file:', relPath, err);
          failed++;
        }
      }

      if (converted > 0) {
        delete _gsc[def.key];
        showToast(tFmt('mdbJsonConvertDone', { count: converted }));
      }
      if (skipped > 0) {
        showToast(tFmt('mdbJsonConvertSkipped', { count: skipped }), true);
      }
      if (failed > 0) {
        showToast(tFmt('mdbJsonConvertFailed', { count: failed }), true);
      }
      return converted > 0;
    }

    async function startBackgroundLoad() {
      if (!window.Desktop || !Desktop.isElectron()) return;
      const pendingLists = {};

      // Pass 1: Quick directory scan to display counts and badges immediately
      for (const def of TYPE_DEFS) {
        try {
          if (def.isFileLibrary) {
            if (def.key === 'books' && window.MdbBooksManager && typeof window.MdbBooksManager.countBooks === 'function') {
              S.counts[def.key] = await window.MdbBooksManager.countBooks();
            } else {
              S.counts[def.key] = 0;
            }
            updateSidebarCount(def.key);
            pendingLists[def.key] = [];
            continue;
          }
          const list = await Desktop.listFiles(def.target, { extensions: ['.js'] });
          let fileEntries = _normalizeFileList(list);
          if (def.key === 'criteria' || def.key === 'chips') {
            const rootCheck = await Desktop.readText('user', 'correction-criteria.js');
            const hasRoot = fileEntries.some(f => (typeof f === 'string' ? f : f.filename) === 'correction-criteria.js');
            if (!hasRoot) {
              fileEntries.unshift({ filename: 'correction-criteria.js', size: (rootCheck && rootCheck.ok && rootCheck.content) ? rootCheck.content.length : 0 });
            }
          } else if (def.key === 'scales') {
            const rootCheck = await Desktop.readText('user', 'grade-scale-models.js');
            const hasRoot = fileEntries.some(f => (typeof f === 'string' ? f : f.filename) === 'grade-scale-models.js');
            if (!hasRoot) {
              fileEntries.unshift({ filename: 'grade-scale-models.js', size: (rootCheck && rootCheck.ok && rootCheck.content) ? rootCheck.content.length : 0 });
            }
          }
          S.counts[def.key] = fileEntries.length;
          updateSidebarCount(def.key);
          pendingLists[def.key] = fileEntries;
          if (!fileEntries.length) _gsc[def.key] = {};
        } catch (e) {
          _gsc[def.key] = {};
        }
      }

      // Pass 2: Cooperative cache warming in small concurrent chunks with yields between batches so UI thread stays 60fps responsive
      const WARM_CONCURRENCY = 4;
      for (const def of TYPE_DEFS) {
        if (def.isFileLibrary) continue;
        if (_gsc[def.key] !== undefined) continue;
        const fileEntries = pendingLists[def.key] || [];
        if (!fileEntries.length) continue;
        const typeFiles = {};
        if (S.typeKey === def.key && Array.isArray(S.files)) {
          for (const f of S.files) {
            if (f && f.status === 'loaded' && Array.isArray(f.records)) {
              const normName = String(f.name || '').replace(/\\/g, '/');
              if (normName) {
                typeFiles[normName] = { records: f.records, varName: f.varName, mtimeMs: f.mtimeMs || 0 };
              }
            }
          }
        }
        const pendingNames = fileEntries
          .map(_normalizeDbRelPath)
          .filter(fn => fn && !typeFiles[fn]);
        for (let i = 0; i < pendingNames.length; i += WARM_CONCURRENCY) {
          if (_gsc[def.key] !== undefined) break;
          const chunk = pendingNames.slice(i, i + WARM_CONCURRENCY);
          await Promise.all(chunk.map(async (filename) => {
            try {
              const result = await readRecords(def.target, filename, def.key);
              if (result) typeFiles[filename] = result;
            } catch (e) { }
          }));
          // Yield to browser event loop between chunks
          await new Promise(r => setTimeout(r, 30));
        }
        if (_gsc[def.key] === undefined) {
          _gsc[def.key] = typeFiles;
        }
      }
    }

    // ─────────────────────────────────────────────────────────────────────
    // INIT
    // ─────────────────────────────────────────────────────────────────────
    function init() {
      initHamburger();
      initRowContextMenu();
      initFilePillContextMenu();
      if (window.MdbCatalogMeta && typeof window.MdbCatalogMeta.load === 'function') {
        window.MdbCatalogMeta.load().then(() => { if (S.typeKey) renderFilePills(); }).catch(() => {});
      }
      if (window.MdbFoldersUI && typeof window.MdbFoldersUI.registerContext === 'function') {
        window.MdbFoldersUI.registerContext(() => {
          const def = S.typeKey ? getTypeDef(S.typeKey) : null;
          return {
            typeKey: S.typeKey,
            target: def ? def.target : null,
            isFileLibrary: Boolean(def && def.isFileLibrary),
            files: S.files,
            folders: S.folders,
            srcSet: (S.filters['_srcMulti'] instanceof Set) ? S.filters['_srcMulti'] : null,
            formatFileMtime,
            formatFileMtimeFull,
            renderFilePills,
            onFileMoved: (oldRel, newRel) => {
              const idx = S.files.findIndex(f => f.name === oldRel);
              if (idx !== -1) S.files[idx].name = newRel;
              delete typeCache[S.typeKey];
              if (_gsc[S.typeKey] && Object.prototype.hasOwnProperty.call(_gsc[S.typeKey], oldRel)) {
                _gsc[S.typeKey][newRel] = _gsc[S.typeKey][oldRel];
                delete _gsc[S.typeKey][oldRel];
              }
              if (S.filters['_srcMulti'] instanceof Set && S.filters['_srcMulti'].has(oldRel)) {
                S.filters['_srcMulti'].delete(oldRel);
                S.filters['_srcMulti'].add(newRel);
              }
              renderFilterBar();
              renderTable();
              broadcastDatabaseChange(S.typeKey, newRel, 'rename');
            },
            onFolderRenamed: (oldFolder, newFolder) => {
              const oldPrefix = oldFolder + '/';
              S.folders = (S.folders || []).map(f => f === oldFolder ? newFolder : (f.startsWith(oldPrefix) ? newFolder + f.slice(oldFolder.length) : f));
              S.files.forEach(f => {
                if (f.name.startsWith(oldPrefix)) {
                  const oldRel = f.name;
                  const newRel = newFolder + oldRel.slice(oldFolder.length);
                  f.name = newRel;
                  if (_gsc[S.typeKey] && Object.prototype.hasOwnProperty.call(_gsc[S.typeKey], oldRel)) {
                    _gsc[S.typeKey][newRel] = _gsc[S.typeKey][oldRel];
                    delete _gsc[S.typeKey][oldRel];
                  }
                  if (S.filters['_srcMulti'] instanceof Set && S.filters['_srcMulti'].has(oldRel)) {
                    S.filters['_srcMulti'].delete(oldRel);
                    S.filters['_srcMulti'].add(newRel);
                  }
                }
              });
              delete typeCache[S.typeKey];
              renderFilterBar();
              renderTable();
              broadcastDatabaseChange(S.typeKey, newFolder, 'rename');
            },
            onFolderDeleted: (deletedFolder) => {
              const delPrefix = deletedFolder + '/';
              S.folders = (S.folders || []).filter(f => f !== deletedFolder && !f.startsWith(delPrefix));
              const keepFiles = [];
              S.files.forEach((f, idx) => {
                if (f.name.startsWith(delPrefix)) {
                  if (_gsc[S.typeKey]) delete _gsc[S.typeKey][f.name];
                  if (S.filters['_srcMulti'] instanceof Set) S.filters['_srcMulti'].delete(f.name);
                  S.batchSel = new Set([...S.batchSel].filter(k => !k.startsWith(`${idx}:`)));
                } else {
                  keepFiles.push(f);
                }
              });
              S.files = keepFiles;
              delete typeCache[S.typeKey];
              S.counts[S.typeKey] = S.files.length;
              updateSidebarCount(S.typeKey);
              S.schema = buildSchema(getAllRecords());
              renderAll();
              broadcastDatabaseChange(S.typeKey, deletedFolder, 'delete');
            }
          };
        });
        if (typeof window.MdbFoldersUI.initGlobalEvents === 'function') {
          window.MdbFoldersUI.initGlobalEvents();
        }
      }
      initDataChangedSync();
      if (window.applyTranslations) applyTranslations();
      renderSidebar();
      const pgSel = $('page-size-sel');
      if (pgSel) {
        pgSel.value = isFinite(S.pageSize) ? String(S.pageSize) : '0';
      }
      setTimeout(startBackgroundLoad, 0);

      var params = new URLSearchParams(window.location.search);
      if (params.get('embed') === '1') {
        document.body.classList.add('mdb-embed');
      }
      var initialType = params.get('type');
      var initialWord = params.get('word');
      var initialFile = params.get('file');
      var initialRecord = params.get('record') || params.get('recordId') || params.get('rec');
      var initialAction = params.get('action');
      var initialLevel = params.get('level') || '';
      var initialTheme = params.get('theme') || '';
      var initialClassId = params.get('classId') || '';
      var initialPlannerId = params.get('plannerEntryId') || params.get('entryId') || '';
      if (!initialType && (initialAction === 'new' || initialAction === 'add' || initialWord)) {
        initialType = 'wordbanks';
      }
      if (initialType === 'descriptors') initialType = 'competences';
      if (initialType && TYPE_DEFS.some(d => d.key === initialType)) {
        selectType(initialType).then(async () => {
          const def = getTypeDef(initialType);
          if (initialFile) {
            let fi = S.files.findIndex(f => f.name.toLowerCase() === initialFile.toLowerCase());
            if (fi !== -1) {
              if (S.files[fi].status === 'pending') {
                await loadFileContent(fi, def);
                S.schema = buildSchema(getAllRecords());
              }
              if (!S.filters['_srcMulti']) S.filters['_srcMulti'] = new Set();
              S.filters['_srcMulti'].add(S.files[fi].name);
              renderFilePills();
              renderTable();

              if (initialRecord) {
                const targetRec = String(initialRecord).trim().toLowerCase();
                const ri = S.files[fi].records.findIndex((r, idx) => {
                  if (!r) return false;
                  if (String(idx) === targetRec || String(idx + 1) === targetRec) return true;
                  const idVal = String(r.id || r.key || r.code || r.word || r.title || r.name || '').trim().toLowerCase();
                  return idVal === targetRec || idVal.includes(targetRec);
                });
                if (ri !== -1) {
                  openEdit(fi, ri);
                }
              }
            }
          } else if (initialWord && initialType === 'wordbanks' && initialAction !== 'new' && initialAction !== 'add') {
            const targetWord = initialWord.trim().toLowerCase();
            let found = false;
            for (let fi = 0; fi < S.files.length; fi++) {
              if (S.files[fi].status === 'pending') {
                await loadFileContent(fi, def);
              }
              const ri = S.files[fi].records.findIndex(r => r && r.word && String(r.word).trim().toLowerCase() === targetWord);
              if (ri !== -1) {
                if (!S.filters['_srcMulti']) S.filters['_srcMulti'] = new Set();
                S.filters['_srcMulti'].add(S.files[fi].name);
                renderFilePills();
                renderTable();
                openEdit(fi, ri);
                found = true;
                break;
              }
            }
            if (!found) {
              S.filters['q'] = initialWord;
              const searchInp = $('search-input');
              if (searchInp) searchInp.value = initialWord;
              renderTable();
            }
          }

          if (initialAction !== 'new' && initialAction !== 'add') {
            let appliedFilter = false;
            if (initialLevel && S.schema.some(f => f.key === 'level')) {
              S.filters['level'] = new Set([initialLevel]);
              appliedFilter = true;
            }
            if (initialTheme && S.schema.some(f => f.key === 'theme')) {
              S.filters['theme'] = new Set([initialTheme]);
              appliedFilter = true;
            }
            if (appliedFilter) {
              renderFilterBar();
              renderTable();
            }
          } else {
            if (S.files.length > 0 && S.files[0].status === 'pending') {
              await loadFileContent(0, def);
              S.schema = buildSchema(getAllRecords());
            }
            const targetUrn = initialPlannerId
              ? ('cmt:planner:' + initialPlannerId)
              : (initialClassId ? ('cmt:class:' + initialClassId) : '');
            S._incomingLinkContext = targetUrn ? { targetUrn, classId: initialClassId, plannerEntryId: initialPlannerId } : null;
            openAdd();
            if (initialWord && $('ff-word')) $('ff-word').value = initialWord;
            if (initialLevel && $('ff-level')) $('ff-level').value = initialLevel;
            if (initialTheme && $('ff-theme')) $('ff-theme').value = initialTheme;
          }
        });
      }
    }

    // ─────────────────────────────────────────────────────────────────────
    // SIDEBAR & SECTIONS
    // ─────────────────────────────────────────────────────────────────────
    function getSectionForType(typeKey) {
      return DATABASE_SECTIONS.find(sec => sec.types.includes(typeKey));
    }

    function getAccordionState() {
      try {
        const raw = localStorage.getItem('mdb_accordion_state.v1');
        if (raw) return JSON.parse(raw);
      } catch (_) {}
      return { learningContent: false, assessmentCurriculum: false };
    }

    function saveAccordionState(state) {
      try {
        localStorage.setItem('mdb_accordion_state.v1', JSON.stringify(state));
      } catch (_) {}
    }

    function toggleSection(secId) {
      const state = getAccordionState();
      state[secId] = !state[secId];
      saveAccordionState(state);
      const secEl = $(`sec-${secId}`);
      if (secEl) {
        secEl.classList.toggle('collapsed', state[secId]);
      }
    }

    function ensureSectionExpanded(secId) {
      const state = getAccordionState();
      if (state[secId]) {
        state[secId] = false;
        saveAccordionState(state);
        const secEl = $(`sec-${secId}`);
        if (secEl) {
          secEl.classList.remove('collapsed');
        }
      }
    }

    function renderSidebar() {
      const state = getAccordionState();
      $('type-list').innerHTML = DATABASE_SECTIONS.map(sec => {
        const isCollapsed = Boolean(state[sec.id]);
        const itemsHtml = sec.types.map(key => {
          const d = getTypeDef(key);
          if (!d) return '';
          return `
      <div class="type-item" id="type-${d.key}" data-mdb-action="select-type" data-mdb-key="${esc(d.key)}">
        <img src="../assets/icons/${d.icon}" class="sidebar-icon" alt="" />
        <span class="type-label" data-i18n="${d.labelKey}">${t(d.labelKey)}</span>
        <span class="type-count" id="tc-${d.key}"><span class="ld ld-sm"></span></span>
      </div>`;
        }).join('');

        return `
    <div class="sb-section${isCollapsed ? ' collapsed' : ''}" id="sec-${sec.id}">
      <div class="sb-section-hd" data-mdb-action="toggle-section" data-mdb-id="${esc(sec.id)}">
        <img src="../assets/icons/chevron-down.svg" class="sb-section-chevron" alt="" />
        <span class="sb-section-title" data-i18n="${sec.labelKey}">${t(sec.labelKey)}</span>
        <span class="sb-section-count" id="sc-${sec.id}">–</span>
      </div>
      <div class="sb-section-items">
        ${itemsHtml}
      </div>
    </div>`;
      }).join('');
      updateAllSectionCounts();
    }

    function updateSidebarCount(key) {
      const el = $(`tc-${key}`);
      if (el) el.textContent = S.counts[key] ?? '–';
      const sec = getSectionForType(key);
      if (sec) updateSectionCount(sec.id);
    }
    window.updateSidebarCount = updateSidebarCount;

    function updateSectionCount(secId) {
      const sec = DATABASE_SECTIONS.find(s => s.id === secId);
      if (!sec) return;
      const el = $(`sc-${secId}`);
      if (!el) return;
      let total = 0;
      let allLoaded = true;
      for (const tKey of sec.types) {
        if (S.counts[tKey] === undefined) {
          allLoaded = false;
        } else {
          total += (Number(S.counts[tKey]) || 0);
        }
      }
      el.textContent = allLoaded ? total : '–';
    }

    function updateAllSectionCounts() {
      for (const sec of DATABASE_SECTIONS) {
        updateSectionCount(sec.id);
      }
    }

    function setSidebarActive(key) {
      document.querySelectorAll('.type-item').forEach(el =>
        el.classList.toggle('active', el.id === `type-${key}`));
    }

    // ─────────────────────────────────────────────────────────────────────
    // SELECT TYPE
    // ─────────────────────────────────────────────────────────────────────
    async function selectType(key) {
      if (S.typeKey === key) return;
      if (S.typeKey) typeCache[S.typeKey] = S.files.slice();
      S.typeKey = key;
      S.files = [];
      S.schema = [];
      S.sortField = null;
      S.sortDir = 'asc';
      S.filters = {};
      S.page = 0;
      S._lastTheadSignature = null;
      S.viewMode = getTypeDef(key).defaultView || 'table';
      S.batchSel = new Set();
      closeBatchPanel();
      updateBatchUI();

      const sec = getSectionForType(key);
      if (sec) ensureSectionExpanded(sec.id);

      setSidebarActive(key);
      $('empty-state').classList.add('hidden');
      $('type-content').classList.remove('hidden');
      if ($('actions-row')) $('actions-row').classList.remove('hidden');
      if ($('app-nav')) $('app-nav').classList.add('mdb-has-type');
      $('type-title').textContent = t(getTypeDef(key).labelKey);
      $('pills-row').innerHTML = `<span class="ld-inline"><span class="ld"></span>${t('mdbLoading')}</span>`;
      $('t-head').innerHTML = '';
      $('t-body').innerHTML = '';
      $('data-table').classList.add('hidden');
      $('empty-rows').classList.add('hidden');
      $('rec-count').textContent = '';
      renderFilterBar();

      if (typeof Desktop === 'undefined' || !Desktop.isElectron()) {
        $('pills-row').innerHTML = `<span style="color:#c0392b;font-size:0.82rem">${t('mdbRequiresElectron')}</span>`;
        return;
      }

      const aiBtn = $('ai-prompt-btn');
      if (aiBtn) aiBtn.style.display = AI_PROMPTS[key] ? '' : 'none';
      const aiStudioBtn = $('ai-studio-btn');
      if (aiStudioBtn) aiStudioBtn.style.display = '';

      const def = getTypeDef(key);
      if (def && def.isFileLibrary && key === 'books') {
        if (window.MdbBooksManager && typeof window.MdbBooksManager.open === 'function') {
          await window.MdbBooksManager.open();
        }
        return;
      }
      if (window.MdbBooksManager && typeof window.MdbBooksManager.hide === 'function') {
        window.MdbBooksManager.hide();
      }
      if (key === 'criteria') {
        loadAllAvailableCompetences().catch(() => {});
      }

      const prevLoaded = typeCache[key] || [];
      S.folders = [];
      if (typeof Desktop.listByPath === 'function') {
        try {
          const dirRes = await Desktop.listByPath(def.target, '', { extensions: ['.js'], recursive: true, includeDirectories: true });
          if (dirRes && dirRes.ok && Array.isArray(dirRes.files)) {
            S.folders = dirRes.files
              .filter(entry => entry && entry.isDirectory)
              .map(entry => String(entry.relativePath || entry.filename || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, ''))
              .filter(Boolean);
          }
        } catch (_) {}
      }
      if (_gsc[key] !== undefined) {
        // Cache has the file list — skip listFiles IPC entirely.
        // Files stay pending so the user still picks which ones to view,
        // but loadFileContent will satisfy them from cache with no IPC.
        S.files = Object.keys(_gsc[key]).map(name => {
          const prev = prevLoaded.find(f => f.name === name && f.status === 'loaded');
          const cached = _gsc[key][name];
          return prev || { name, varName: null, records: [], status: 'pending', size: 0, mtimeMs: Number(cached?.mtimeMs) || 0 };
        });
      } else {
        // Cache not yet warm — fall back to listFiles IPC (now recursive for DB targets)
        const listResult = await Desktop.listFiles(def.target, { extensions: ['.js'] });
        let listEntries = _normalizeFileList(listResult);
        if (key === 'criteria') {
          const rootCheck = await Desktop.readText('user', 'correction-criteria.js');
          const hasRoot = listEntries.some(f => (typeof f === 'string' ? f : f.filename) === 'correction-criteria.js');
          if (!hasRoot) {
            listEntries.unshift({ filename: 'correction-criteria.js', size: (rootCheck && rootCheck.ok && rootCheck.content) ? rootCheck.content.length : 0 });
          }
        } else if (key === 'scales') {
          const rootCheck = await Desktop.readText('user', 'grade-scale-models.js');
          const hasRoot = listEntries.some(f => (typeof f === 'string' ? f : f.filename) === 'grade-scale-models.js');
          if (!hasRoot) {
            listEntries.unshift({ filename: 'grade-scale-models.js', size: (rootCheck && rootCheck.ok && rootCheck.content) ? rootCheck.content.length : 0 });
          }
        } else if (key === 'chips') {
          const rootCheck = await Desktop.readText('user', 'correction-criteria.js');
          const hasRoot = listEntries.some(f => (typeof f === 'string' ? f : f.filename) === 'correction-criteria.js');
          if (!hasRoot) {
            listEntries.unshift({ filename: 'correction-criteria.js', size: (rootCheck && rootCheck.ok && rootCheck.content) ? rootCheck.content.length : 0 });
          }
        }
        const freshFiles = listEntries.map(fi => {
          const name = String(typeof fi === 'string' ? fi : (fi.relativePath || fi.filename)).replace(/\\/g, '/');
          const size = (typeof fi === 'object' && fi) ? (fi.size || 0) : 0;
          const mtimeMs = (typeof fi === 'object' && fi) ? (Number(fi.mtimeMs) || 0) : 0;
          return { name, varName: null, records: [], status: 'pending', size, mtimeMs };
        });
        S.files = freshFiles.map(ff => prevLoaded.find(cf => cf.name === ff.name && cf.status === 'loaded') || ff);
      }

      if (S.files.length === 1 && S.files[0].status === 'pending') {
        if (!S.filters['_srcMulti']) S.filters['_srcMulti'] = new Set();
        S.filters['_srcMulti'].add(S.files[0].name);
        await loadFileContent(0, def);
      }
      S.schema = buildSchema(getAllRecords());
      if (!S.schema.length) S.schema = getDefaultSchema(key);
      S.counts[key] = S.files.length;
      updateSidebarCount(key);
      renderFilePills();
      renderFilterBar();
      renderTable();
      _detectAndOfferJsonConversion(def).then(didConvert => {
        if (didConvert && S.typeKey === key) selectType(key);
      }).catch(() => {});
    }

    // ─────────────────────────────────────────────────────────────────────
    // FILE LOADING
    // ─────────────────────────────────────────────────────────────────────
    async function loadFileContent(fi, def) {
      const file = S.files[fi];
      if (file.status !== 'pending') return;

      // Serve from background cache instantly — no IPC needed
      const gscEntry = _gsc[S.typeKey]?.[file.name];
      if (gscEntry) {
        file.varName = gscEntry.varName;
        file.records = gscEntry.records;
        if (gscEntry.mtimeMs) file.mtimeMs = gscEntry.mtimeMs;
        file.status = 'loaded';
        return;
      }

      file.status = 'loading';
      renderFilePills();
      try {
        const result = await readRecords(def.target, file.name, S.typeKey);
        if (!result) throw new Error('Could not parse file');
        file.varName = result.varName;
        file.records = result.records;
        if (result.mtimeMs) file.mtimeMs = result.mtimeMs;
        file.status = 'loaded';
        if (!_gsc[S.typeKey]) _gsc[S.typeKey] = {};
        _gsc[S.typeKey][file.name] = { records: file.records, varName: file.varName, mtimeMs: file.mtimeMs || 0 };
      } catch (err) {
        file.status = 'error';
        console.warn('Failed to load', file.name, err);
      }
    }

    // ─────────────────────────────────────────────────────────────────────
    // SCHEMA DETECTION
    // ─────────────────────────────────────────────────────────────────────
    function buildSchema(records) {
      const customCols = getCustomColumns(S.typeKey);
      const defaultSchema = getDefaultSchema(S.typeKey);
      const defaultByKey = new Map(defaultSchema.map(f => [f.key, f]));
      if (!records || !records.length) {
        return defaultSchema;
      }
      const keyOrder = [];
      const keySet = new Set();
      for (const f of defaultSchema) {
        if (!keySet.has(f.key)) {
          keySet.add(f.key);
          keyOrder.push(f.key);
        }
      }
      for (const rec of records) {
        if (!rec || typeof rec !== 'object') continue;
        for (const k of Object.keys(rec)) {
          if (!keySet.has(k) && !k.startsWith('_')) {
            keySet.add(k);
            keyOrder.push(k);
          }
        }
      }
      for (const c of customCols) {
        if (!keySet.has(c.key)) {
          keySet.add(c.key);
          keyOrder.push(c.key);
        }
      }

      const ALWAYS_LONG_ARRAYS = ['definition', 'exampleSentence', 'commonMistakes'];

      return keyOrder.map(key => {
        const defaultDef = defaultByKey.get(key);
        const customDef = customCols.find(c => c.key === key);
        if (isStructuredObjectField(S.typeKey, key)) {
          return {
            key,
            type: 'object',
            isLong: true,
            longArray: false,
            uniqueVals: [],
            useSelect: false,
            isCustom: Boolean(customDef),
            customLabel: customDef?.label || cap(key)
          };
        }
        // Fast sample for type and length detection (up to 300 non-empty values)
        const vals = [];
        for (let i = 0; i < records.length; i++) {
          const v = records[i]?.[key];
          if (v !== undefined && v !== null && v !== '') {
            vals.push(v);
            if (vals.length >= 300) break;
          }
        }

        if (!vals.length && customDef) {
          return {
            key,
            type: customDef.type || 'string',
            isLong: Boolean(customDef.isLong),
            longArray: Boolean(customDef.longArray),
            uniqueVals: [],
            useSelect: false,
            isCustom: true,
            customLabel: customDef.label || cap(key)
          };
        }
        if (!vals.length && defaultDef) {
          return {
            ...defaultDef,
            uniqueVals: Array.isArray(defaultDef.uniqueVals) ? defaultDef.uniqueVals.slice() : [],
            isCustom: Boolean(customDef),
            customLabel: customDef?.label || defaultDef.customLabel
          };
        }
        if (!vals.length) return { key, type: 'string', isLong: (S.typeKey === 'wordbanks' && (key === 'etymology' || key === 'teachingNotes')), longArray: false, uniqueVals: [], useSelect: false, isCustom: Boolean(customDef), customLabel: customDef?.label };
        if (ALWAYS_LONG_ARRAYS.includes(key)) return { key, type: 'array', isLong: false, longArray: true, uniqueVals: [], useSelect: false, isCustom: Boolean(customDef), customLabel: customDef?.label };

        let type = customDef ? customDef.type : 'string';
        if (!customDef) {
          if (vals.every(v => typeof v === 'boolean')) type = 'boolean';
          else if (vals.every(v => Array.isArray(v))) type = 'array';
          else if (vals.every(v => v !== null && typeof v === 'object' && !Array.isArray(v))) type = 'object';
          else if (vals.every(v => typeof v === 'number')) type = 'number';
        }

        const isWordbankPicField = (S.typeKey === 'wordbanks' && key === 'picture');
        const isWordbankLongField = (S.typeKey === 'wordbanks' && (key === 'etymology' || key === 'teachingNotes'));
        const isWordbankIdField = (S.typeKey === 'wordbanks' && key === 'id');
        const isLong = isWordbankPicField ? false : (isWordbankLongField ? true : (customDef ? Boolean(customDef.isLong) : (type === 'string' && (Boolean(defaultDef?.isLong) || vals.some(v => String(v).length > 65)))));
        let longArray = false;
        if (type === 'array') {
          if (customDef && customDef.longArray !== undefined) {
            longArray = Boolean(customDef.longArray);
          } else if (defaultDef && defaultDef.longArray) {
            longArray = true;
          } else {
            const flat = vals.flatMap(v => v);
            const avgLen = flat.length ? flat.reduce((s, el) => s + String(el).length, 0) / flat.length : 0;
            longArray = avgLen > 35;
          }
        }

        // Capped unique value check: we only use uniqueVals if uniqueVals.length <= 25 for select dropdowns
        let uniqueVals = [];
        let useSelect = false;
        const isBadgeTextField = (S.typeKey === 'badgebanks' && ['icon', 'label', 'meaning', 'coefficient'].includes(key));
        const isModeTextField = (S.typeKey === 'modebanks' && ['icon', 'name', 'shortcutKey', 'title', 'subtitle', 'pictureSrc', 'soundFile', 'soundVol'].includes(key));
        const isRoleTextField = (S.typeKey === 'rolebanks' && ['role', 'explanation'].includes(key));
        const isCriteriaType = (S.typeKey === 'criteria');
        if (!isWordbankPicField && !isWordbankLongField && !isWordbankIdField && !isBadgeTextField && !isModeTextField && !isRoleTextField && !isCriteriaType && (type === 'string' || type === 'number')) {
          const valSet = new Set();
          for (let i = 0; i < records.length; i++) {
            const v = records[i]?.[key];
            if (v !== undefined && v !== null && v !== '') {
              valSet.add(String(v));
              if (valSet.size > 26) break; // Exceeds dropdown limit
            }
          }
          if (valSet.size >= 1 && valSet.size <= 25) {
            useSelect = true;
            uniqueVals = Array.from(valSet).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
          }
        }

        return { key, type, isLong, longArray, uniqueVals, useSelect, isCustom: Boolean(customDef), customLabel: customDef?.label };
      });
    }

    function getDefaultSchema(typeKey) {
      const schema = [];
      const addStr = (key, extra = {}) => schema.push({ key, type: 'string', isLong: false, longArray: false, uniqueVals: [], useSelect: false, ...extra });
      const addNum = (key, extra = {}) => schema.push({ key, type: 'number', isLong: false, longArray: false, uniqueVals: [], useSelect: false, ...extra });
      const addBool = (key, extra = {}) => schema.push({ key, type: 'boolean', isLong: false, longArray: false, uniqueVals: [], useSelect: false, ...extra });
      const addArr = (key, extra = {}) => schema.push({ key, type: 'array', isLong: false, longArray: false, uniqueVals: [], useSelect: false, ...extra });
      const addObj = (key, extra = {}) => schema.push({ key, type: 'object', isLong: false, longArray: false, uniqueVals: [], useSelect: false, ...extra });

      if (typeKey === 'wordbanks') {
        addStr('word');
        addStr('partOfSpeech');
        addStr('ipa');
        addArr('definition', { longArray: true });
        addArr('exampleSentence', { longArray: true });
        addArr('synonyms');
        addArr('antonyms');
        addStr('english');
        addStr('french');
        addStr('german');
        addStr('italian');
        addArr('otherForms');
        addStr('sense');
        addStr('root');
        addArr('collocations');
        addArr('hypernym');
        addArr('hyponym');
        addArr('falseFriends');
        addArr('commonMistakes', { longArray: true });
        addStr('etymology', { isLong: true });
        addStr('level');
        addStr('theme');
        addStr('register');
        addStr('region');
        addStr('domain');
        addStr('sourceLanguage');
        addStr('teachingNotes', { isLong: true });
        addArr('keywords');
        addStr('picture');
        addNum('occurrences');
        addNum('percentage');
        addNum('percentile');
        addStr('id');
      } else if (typeKey === 'quotebanks') {
        addStr('quote', { isLong: true });
        addStr('author');
        addStr('theme');
        addStr('explanation', { isLong: true });
        addArr('keywords');
        addStr('sourceLanguage');
      } else if (typeKey === 'dictations') {
        addStr('id');
        addStr('title');
        addStr('level');
        addStr('theme');
        addStr('text', { isLong: true });
        addStr('sourceLanguage');
      } else if (typeKey === 'gapfillbanks') {
        addStr('sentence', { isLong: true });
        addStr('removedWord');
        addArr('acceptedAnswers');
        addStr('infinitive');
        addStr('grammarType');
        addStr('level');
        addStr('sourceLanguage');
      } else if (typeKey === 'errorbanks') {
        addStr('correct', { isLong: true });
        addStr('erroneous', { isLong: true });
        addStr('explanation', { isLong: true });
        addStr('category');
        addStr('sourceLanguage');
      } else if (typeKey === 'sentencebanks') {
        addStr('title');
        addStr('part1');
        addStr('part2');
        addStr('part3');
        addStr('part4');
        addStr('part5');
        addStr('part6');
        addStr('part7');
        addStr('part8');
        addStr('sourceLanguage');
      } else if (typeKey === 'storybanks') {
        addStr('id');
        addStr('title');
        addStr('theme');
        addStr('level');
        addStr('coverEmoji');
        addStr('synopsis', { isLong: true });
        addObj('stages');
        addStr('sourceLanguage');
      } else if (typeKey === 'quizzes') {
        addStr('question', { isLong: true });
        addStr('answer 1');
        addStr('answer 2');
        addStr('answer 3');
        addStr('answer 4');
        addStr('correctAnswer');
        addStr('theme');
        addStr('keyword');
        addStr('sourceLanguage');
      } else if (typeKey === 'competences' || typeKey === 'descriptors') {
        addStr('id');
        addStr('code');
        addStr('title');
        addStr('subjectId');
        addStr('category');
        addStr('subCategory');
        addStr('yearLevel');
        addStr('semester');
        addStr('level');
        addStr('description', { isLong: true });
        addArr('detailedDescription', { longArray: true });
        addArr('tags');
        addArr('linkedCompetenceIds');
        addStr('comments', { isLong: true });
        addStr('sampleTasks', { isLong: true });
      } else if (typeKey === 'phases') {
        addStr('id');
        addStr('title');
        addNum('duration');
        addStr('activityTypeId');
        addStr('interactionTypeId');
        addStr('category');
        addStr('objective', { isLong: true });
        addStr('teacherAction', { isLong: true });
        addStr('studentAction', { isLong: true });
        addStr('resources');
        addArr('tags');
      } else if (typeKey === 'criteria') {
        addStr('name');
        addNum('minPoints');
        addNum('maxPoints');
        addNum('interval');
        addNum('pointCoefficient');
        addArr('competenceIds');
        addArr('grades');
        addObj('comments', { isLong: true });
        addObj('colors', { isLong: true });
        addArr('scoringDecisions', { isLong: true });
      } else if (typeKey === 'scales') {
        addStr('key');
        addStr('label');
        addNum('minGrade');
        addNum('maxGrade');
        addNum('interval');
        addObj('thresholds', { isLong: true });
        addObj('colors', { isLong: true });
      } else if (typeKey === 'chips') {
        addStr('section');
        addStr('color');
        addStr('type');
        addArr('items', { longArray: true });
      } else if (typeKey === 'reporttemplates') {
        addStr('id');
        addStr('name');
        addStr('appliesTo', { useSelect: true, uniqueVals: ['all', 'test', 'semester', 'year'] });
        addStr('htmlBody', { isLong: true });
        addStr('customCss', { isLong: true });
      } else if (typeKey === 'badgebanks') {
        addStr('icon');
        addStr('label');
        addStr('tone', { useSelect: true, uniqueVals: ['positive', 'negative'] });
        addStr('meaning');
        addNum('coefficient');
        addStr('scope', { useSelect: true, uniqueVals: ['individual', 'team', 'both'] });
        addBool('inlineInRoster');
        addBool('strikeOnAward');
        addBool('hidden');
      } else if (typeKey === 'modebanks') {
        addStr('icon');
        addStr('name');
        addStr('shortcutKey');
        addStr('title');
        addStr('subtitle');
        addStr('textSize', { useSelect: true, uniqueVals: ['normal', 'medium', 'large', 'xlarge'] });
        addStr('textColor');
        addStr('pictureType', { useSelect: true, uniqueVals: ['emoji', 'speech_bubbles', 'group_icons', 'custom_url', 'custom_file'] });
        addStr('pictureSrc');
        addStr('pictureAnim', { useSelect: true, uniqueVals: [
          'none', 'pulse', 'float', 'bounce', 'rotate', 'shush', 'bubbles',
          'gradient-shift', 'shimmer-dots', 'aurora-waves', 'floating-shapes',
          'breathing-halo', 'ripple-rings', 'starfield-twinkle', 'lava-blobs',
          'confetti-drift', 'horizon-glow',
          'falling-leaves', 'falling-snow', 'spring-prairie', 'summer-flower-field', 'water-pebbles'
        ] });
        addStr('pictureFit', { useSelect: true, uniqueVals: ['fit', 'stretch', 'clip', 'cover', 'contain'] });
        addStr('soundType', { useSelect: true, uniqueVals: ['none', 'white', 'pink', 'brown', 'file', 'whitenoise', 'binaural', 'custom_audio'] });
        addStr('soundFile');
        addNum('soundVol');
        addBool('soundChime');
      } else if (typeKey === 'rolebanks') {
        addStr('role');
        addStr('explanation', { isLong: true });
      } else if (typeKey === 'references') {
        addStr('id');
        addStr('manualTitle');
        addStr('topic');
        addStr('moduleTitle');
        addStr('typeId');
        addStr('level');
        addStr('year');
        addStr('subDiscipline');
        addStr('content', { isLong: true });
      } else if (typeKey === 'testbanks') {
        addStr('id');
        addStr('title');
        addStr('type');
        addStr('subject');
        addStr('instructions', { isLong: true });
        addNum('points');
        addNum('pointsPerItem');
        addObj('content', { isLong: true });
        addArr('markingRubric', { longArray: true });
        addStr('answerKey', { isLong: true });
        addArr('tags');
      }

      const customCols = getCustomColumns(typeKey);
      for (const c of customCols) {
        if (!schema.some(f => f.key === c.key)) {
          schema.push({
            key: c.key,
            type: c.type || 'string',
            isLong: Boolean(c.isLong),
            longArray: Boolean(c.longArray),
            uniqueVals: [],
            useSelect: false,
            isCustom: true,
            customLabel: c.label || cap(c.key)
          });
        }
      }

      return schema;
    }

    function normalizeRecords(records, typeKey) {
      if (!records || !Array.isArray(records)) return records;
      if (typeKey === 'wordbanks') {
        if (typeof WordbankSchema !== 'undefined') {
          WordbankSchema.normalizeWordbankArray(records, { inPlace: true });
        }
      } else if (typeKey === 'competences' || typeKey === 'descriptors') {
        for (const rec of records) {
          if (rec && typeof rec === 'object') {
            if (typeof rec.tags === 'string') {
              rec.tags = rec.tags.split(',').map(s => s.trim()).filter(Boolean);
            } else if (!Array.isArray(rec.tags)) {
              rec.tags = [];
            }
            if (typeof rec.detailedDescription === 'string') {
              rec.detailedDescription = rec.detailedDescription.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
            }
            if (typeof rec.linkedCompetenceIds === 'string') {
              rec.linkedCompetenceIds = rec.linkedCompetenceIds.split(',').map(s => s.trim()).filter(Boolean);
            } else if (!Array.isArray(rec.linkedCompetenceIds)) {
              rec.linkedCompetenceIds = [];
            }
          }
        }
      } else if (typeKey === 'phases') {
        for (const rec of records) {
          if (rec && typeof rec === 'object') {
            if (!rec.id) rec.id = 'phase-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
            if (rec.duration !== undefined && rec.duration !== null) rec.duration = Number(rec.duration) || 0;
            else rec.duration = 10;
            if (typeof rec.tags === 'string') {
              rec.tags = rec.tags.split(',').map(s => s.trim()).filter(Boolean);
            } else if (!Array.isArray(rec.tags)) {
              rec.tags = [];
            }
          }
        }
      } else if (typeKey === 'criteria') {
        for (const rec of records) {
          if (rec && typeof rec === 'object') {
            if (rec.minPoints === undefined || rec.minPoints === null) rec.minPoints = 0;
            if (rec.maxPoints === undefined || rec.maxPoints === null) rec.maxPoints = 1;
            if (rec.pointCoefficient === undefined || rec.pointCoefficient === null) rec.pointCoefficient = 1;
            if (typeof rec.competenceIds === 'string') {
              rec.competenceIds = rec.competenceIds.split(',').map(s => s.trim()).filter(Boolean);
            } else if (!Array.isArray(rec.competenceIds)) {
              rec.competenceIds = [];
            }
            function cleanObj(raw) {
              if (typeof raw === 'string') {
                const tr = raw.trim();
                if (tr === '[object Object]' || tr.toLowerCase().includes('object object')) return {};
                if (tr.startsWith('{') && tr.endsWith('}')) {
                  try {
                    const p = JSON.parse(tr);
                    return (p && typeof p === 'object' && !Array.isArray(p)) ? p : {};
                  } catch (_) { return {}; }
                }
                return {};
              }
              if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
                for (const [k, v] of Object.entries(raw)) {
                  if (typeof v === 'string' && (v.trim() === '[object Object]' || v.trim().toLowerCase().includes('object object'))) {
                    delete raw[k];
                  }
                }
                return raw;
              }
              return {};
            }
            rec.comments = cleanObj(rec.comments);
            rec.colors = cleanObj(rec.colors);
            if (typeof rec.scoringDecisions === 'string') {
              const tr = rec.scoringDecisions.trim();
              if (tr === '[object Object]' || tr.toLowerCase().includes('object object')) {
                rec.scoringDecisions = [];
              } else if (tr.startsWith('[') || tr.startsWith('{')) {
                try {
                  const p = JSON.parse(tr);
                  rec.scoringDecisions = Array.isArray(p) ? p : [p];
                } catch (_) {
                  rec.scoringDecisions = [];
                }
              } else {
                rec.scoringDecisions = [];
              }
            }
            if (Array.isArray(rec.scoringDecisions)) {
              rec.scoringDecisions = rec.scoringDecisions.filter(d => d && typeof d === 'object' && !(typeof d === 'string'));
            } else {
              rec.scoringDecisions = [];
            }
          }
        }
      } else if (typeKey === 'scales') {
        for (const rec of records) {
          if (rec && typeof rec === 'object') {
            if (!rec.key) rec.key = 'custom' + Math.floor(Math.random() * 1000);
            if (!rec.label) rec.label = rec.key;
            if (rec.minGrade === undefined || rec.minGrade === null) rec.minGrade = 1;
            if (rec.maxGrade === undefined || rec.maxGrade === null) rec.maxGrade = 6;
            if (rec.interval === undefined || rec.interval === null) rec.interval = 0.5;
            function cleanScaleObj(raw) {
              if (typeof raw === 'string') {
                const tr = raw.trim();
                if (tr === '[object Object]' || tr.toLowerCase().includes('object object')) return {};
                if (tr.startsWith('{') && tr.endsWith('}')) {
                  try {
                    const p = JSON.parse(tr);
                    return (p && typeof p === 'object' && !Array.isArray(p)) ? p : {};
                  } catch (_) { return {}; }
                }
                return {};
              }
              if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
                for (const [k, v] of Object.entries(raw)) {
                  if (typeof v === 'string' && (v.trim() === '[object Object]' || v.trim().toLowerCase().includes('object object'))) {
                    delete raw[k];
                  }
                }
                return raw;
              }
              return {};
            }
            rec.thresholds = cleanScaleObj(rec.thresholds);
            rec.colors = cleanScaleObj(rec.colors);
          }
        }
      } else if (typeKey === 'chips') {
        for (let i = 0; i < records.length; i++) {
          const rec = records[i];
          if (rec && typeof rec === 'object') {
            if (!rec.section) rec.section = 'General Observations';
            if (rec.color === undefined || rec.color === null) rec.color = '';
            if (!rec.type) rec.type = rec.category || rec.name || `Category ${i + 1}`;
            if (typeof rec.items === 'string') {
              rec.items = rec.items.split(/[,\n]/).map(s => s.trim()).filter(Boolean);
            } else if (!Array.isArray(rec.items)) {
              rec.items = [];
            }
            delete rec.grades;
            delete rec.comments;
            delete rec.minPoints;
            delete rec.maxPoints;
            delete rec.pointCoefficient;
            delete rec.competenceIds;
            delete rec.isBonus;
            delete rec.showComment;
          }
        }
      } else if (typeKey === 'badgebanks') {
        if (typeof BadgeSets !== 'undefined' && typeof BadgeSets.normalizeDefs === 'function') {
          const norm = BadgeSets.normalizeDefs(records).filter(b => !b.isBuiltin);
          records.length = 0;
          records.push(...norm);
        }
      } else if (typeKey === 'modebanks') {
        if (typeof ModeSets !== 'undefined' && typeof ModeSets.normalizeDefs === 'function') {
          const norm = ModeSets.normalizeDefs(records);
          records.length = 0;
          records.push(...norm);
        }
      } else if (typeKey === 'rolebanks') {
        if (typeof RoleSets !== 'undefined' && typeof RoleSets.normalizeDefs === 'function') {
          const norm = RoleSets.normalizeDefs(records);
          records.length = 0;
          records.push(...norm);
        }
      } else if (typeKey === 'wordbanks') {
        for (const rec of records) {
          if (rec && typeof rec === 'object') {
            let kws = [];
            if (Array.isArray(rec.keywords)) {
              kws = [...rec.keywords];
            } else if (typeof rec.keywords === 'string') {
              kws = rec.keywords.split(',').map(s => s.trim()).filter(Boolean);
            }

            if (typeof rec.keyword === 'string' && rec.keyword.trim()) {
              const extraKws = rec.keyword.split(',').map(s => s.trim()).filter(Boolean);
              for (const ek of extraKws) {
                if (!kws.includes(ek)) kws.push(ek);
              }
            } else if (Array.isArray(rec.keyword)) {
              for (const ek of rec.keyword) {
                if (ek && typeof ek === 'string' && !kws.includes(ek)) kws.push(ek);
              }
            }

            if (rec.keyword !== undefined) {
              delete rec.keyword;
            }
            rec.keywords = kws;
          }
        }
      }
      indexRecords(records);
      return records;
    }

    // ─────────────────────────────────────────────────────────────────────
    // FILTERED / SORTED RECORDS
    // ─────────────────────────────────────────────────────────────────────
    function getDisplayRecords() {
      let rows = [];
      for (let fi = 0; fi < S.files.length; fi++) {
        const file = S.files[fi];
        if (file.status !== 'loaded' || !Array.isArray(file.records)) continue;
        for (let ri = 0; ri < file.records.length; ri++) {
          const rec = file.records[ri];
          if (rec) {
            rec._fi = fi;
            rec._ri = ri;
            rec._src = file.name;
            if (!rec._fSearch) indexRecord(rec);
            rows.push(rec);
          }
        }
      }

      const srcSet = S.filters['_srcMulti'];
      if (srcSet instanceof Set && srcSet.size > 0) {
        rows = rows.filter(r => srcSet.has(r._src));
      }
      for (const [key, val] of Object.entries(S.filters)) {
        if (!val) continue;
        if (key === '_src' || key === '_srcMulti' || key === '_scope') continue;
        if (key === '_starred') { rows = rows.filter(r => r.starred === true); continue; }
        if (key === '_flaggedOnly') { rows = rows.filter(r => S.aiSpellIssues && S.aiSpellIssues[`${r._fi}:${r._ri}`]); continue; }
        if (key === '_all') {
          const fQuery = foldString(val).trim();
          if (!fQuery) continue;
          const isPrimaryOnly = S.filters['_scope'] === 'primary';
          rows = rows.filter(r => {
            if (!r._fSearch) indexRecord(r);
            return isPrimaryOnly
              ? (r._fKey && r._fKey.includes(fQuery))
              : (r._fSearch && r._fSearch.includes(fQuery));
          });
          continue;
        }
        const field = S.schema.find(f => f.key === key);
        if (!field) continue;
        if (Array.isArray(val) || val instanceof Set) {
          const selectedVals = Array.from(val).map(v => String(v).trim().toLowerCase()).filter(v => v && v !== 'all');
          if (!selectedVals.length) continue;
          rows = rows.filter(r => {
            const v = r[key];
            if (v === undefined || v === null || v === '') return false;
            if (field.type === 'array') {
              if (!Array.isArray(v)) return false;
              return v.some(el => {
                const elStr = String(el).trim().toLowerCase();
                return selectedVals.includes(elStr) || selectedVals.some(target => elStr.includes(target));
              });
            }
            if (v && typeof v === 'object' && !Array.isArray(v)) {
              const fullStr = Object.entries(v).map(([gk, gv]) => `${gk} ${gv}`).join(' ').toLowerCase();
              return selectedVals.some(target => fullStr.includes(target));
            }
            const rawStr = String(v).trim().toLowerCase();
            if (selectedVals.includes(rawStr)) return true;
            if (rawStr.includes(',')) {
              const tokens = rawStr.split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
              if (tokens.some(tok => selectedVals.includes(tok))) return true;
            }
            return selectedVals.some(target => rawStr.includes(target));
          });
          continue;
        }
        const fQuery = foldString(val).trim();
        if (!fQuery) continue;
        rows = rows.filter(r => {
          const v = r[key];
          if (v === undefined || v === null || v === '') return false;
          if (field.type === 'array') return Array.isArray(v) && v.some(el => foldString(el).includes(fQuery));
          if (v && typeof v === 'object' && !Array.isArray(v)) {
            return Object.entries(v).some(([gk, gv]) => foldString(`${gk} ${gv}`).includes(fQuery));
          }
          return foldString(v).includes(fQuery);
        });
      }

      let _freqScores = null;
      if (S.typeKey === 'wordbanks' && S.freqFilter && S.freqFilter.active && window.MdbWordFrequency) {
        const freqRes = window.MdbWordFrequency.scoreGeneralFrequency(rows, {
          mode: S.freqFilter.mode,
          topN: S.freqFilter.topN,
          minScore: S.freqFilter.minScore,
          minCount: S.freqFilter.minCount,
          hideBasicGrammar: S.freqFilter.hideBasicGrammar,
          includeMetadataBoost: S.freqFilter.includeMetadataBoost,
          focusKeyword: S.freqFilter.focusKeyword || '',
          focusOnly: Boolean(S.freqFilter.focusOnly),
          aiRatings: window._mdbFreqAiRatings instanceof Map ? window._mdbFreqAiRatings : null
        });
        const allow = new Set(freqRes.matchedKeys);
        _freqScores = freqRes.scoreByKey;
        rows = rows.filter(r => allow.has(r._fi + ':' + r._ri));
      }

      if (S.sortField) {
        const sf = S.sortField;
        const field = sf === '_src' ? { type: 'string' } : S.schema.find(f => f.key === sf);
        rows = [...rows].sort((a, b) => {
          let va = a[sf], vb = b[sf];
          if (field?.type === 'array') {
            const toArraySortStr = v => {
              if (Array.isArray(v)) return v.join('');
              if (v && typeof v === 'object') return Object.entries(v).map(([k, val]) => `${k} ${val}`).join(' ');
              return String(v ?? '');
            };
            va = toArraySortStr(va).toLowerCase();
            vb = toArraySortStr(vb).toLowerCase();
          }
          else if (field?.type === 'number') { va = Number(va) || 0; vb = Number(vb) || 0; }
          else if (typeof va === 'object' || typeof vb === 'object') {
            va = (typeof va === 'object' && va) ? Object.entries(va).map(([k, v]) => `${k} ${v}`).join(' ') : String(va ?? '');
            vb = (typeof vb === 'object' && vb) ? Object.entries(vb).map(([k, v]) => `${k} ${v}`).join(' ') : String(vb ?? '');
            va = va.toLowerCase(); vb = vb.toLowerCase();
          }
          else { va = String(va ?? '').toLowerCase(); vb = String(vb ?? '').toLowerCase(); }
          const c = va < vb ? -1 : va > vb ? 1 : 0;
          return S.sortDir === 'asc' ? c : -c;
        });
      } else if (_freqScores) {
        rows = [...rows].sort((a, b) => {
          const sa = _freqScores.get(a._fi + ':' + a._ri) || 0;
          const sb = _freqScores.get(b._fi + ':' + b._ri) || 0;
          return sb - sa;
        });
      }

      return rows;
    }

    // ─────────────────────────────────────────────────────────────────────
    // RENDER
    // ─────────────────────────────────────────────────────────────────────
    function renderAll() {
      renderFilePills();
      renderFilterBar();
      renderTable();
      updateBatchUI();
      if (typeof updateFileLinksBadge === 'function') updateFileLinksBadge();
    }

    function renderFilePills() {
      const row = $('pills-row');
      const bar = $('mdb-catalog-bar');
      const def = S.typeKey ? getTypeDef(S.typeKey) : null;
      if (window.MdbFoldersUI && typeof window.MdbFoldersUI.renderCatalogBar === 'function' && def && !def.isFileLibrary) {
        const ctx = {
          typeKey: S.typeKey,
          target: def.target,
          isFileLibrary: Boolean(def.isFileLibrary),
          files: S.files,
          folders: S.folders,
          srcSet: (S.filters['_srcMulti'] instanceof Set) ? S.filters['_srcMulti'] : null,
          formatFileMtime,
          formatFileMtimeFull
        };
        window.MdbFoldersUI.renderCatalogBar(bar, ctx);
        window.MdbFoldersUI.renderSubfolderAndFilePills(row, ctx);
        return;
      }
      if (bar) bar.classList.add('hidden');
      if (!S.files.length) {
        row.innerHTML = `<span style="color:#bbb;font-size:0.82rem">${t('mdbNoFilesFound')}</span>`;
        return;
      }
      const srcSet = (S.filters['_srcMulti'] instanceof Set) ? S.filters['_srcMulti'] : null;

      let pills = S.files.map((f, fi) => {
        const isActive = srcSet ? srcSet.has(f.name) : false;
        const statusBadge = f.status === 'loading' ? '<span class="ld ld-sm"></span>'
          : f.status === 'error' ? '<span class="pill-err" title="Failed to load">✕</span>'
            : f.status === 'pending' ? '<span class="pill-pending">…</span>'
              : `<span class="pill-cnt">${f.records.length}</span>`;
        const canDl = f.status === 'loaded';
        const canDel = f.status !== 'loading';
        const mtimeShort = formatFileMtime(f.mtimeMs);
        const mtimeFull = formatFileMtimeFull(f.mtimeMs);
        const mtimeLabel = mtimeFull ? `${t('mdbLastModified', 'Last modified')}: ${mtimeFull}` : '';
        return `<div class="file-pill${isActive ? ' pill-active' : ''}${f.status === 'loading' ? ' pill-loading' : ''}" data-mdb-action="toggle-source" data-mdb-name="${esc(f.name)}" data-mdb-fi="${fi}"${mtimeLabel ? ` title="${esc(mtimeLabel)}"` : ''}>
      <span class="pill-nm">${esc(f.name)}</span>
      ${statusBadge}
      ${mtimeShort ? `<span class="pill-mtime">${esc(mtimeShort)}</span>` : ''}
      ${canDl ? `<button class="pill-dl" data-mdb-action="download-file" data-mdb-fi="${fi}" title="${t('mdbTitleDownload')}"><img src="../assets/icons/download.svg" class="btn-icon btn-icon-xs" alt="" /></button>` : ''}
      ${canDel ? `<button class="pill-del" data-mdb-action="delete-file" data-mdb-fi="${fi}" title="${t('mdbTitleDeleteFile')}"><img src="../assets/icons/delete.svg" class="btn-icon btn-icon-xs" alt="" /></button>` : ''}
    </div>`;
      }).join('');

      if (S.files.length > 1) {
        const anySelected = srcSet && srcSet.size > 0;
        const label = anySelected ? tFmt('mdbClearSrc', { n: srcSet.size, total: S.files.length }) : t('mdbSelectAllSrc');
        const btnStyle = anySelected
          ? 'padding:3px 10px;border-radius:20px;border:1.5px solid #111;background:#111;color:#fff;font-size:0.78rem;cursor:pointer;font-family:inherit;white-space:nowrap;'
          : 'padding:3px 10px;border-radius:20px;border:1.5px dashed #bbb;background:#fff;color:#888;font-size:0.78rem;cursor:pointer;font-family:inherit;white-space:nowrap;';
        pills = `<button style="${btnStyle}" data-mdb-action="toggle-all-sources">${label}</button>` + pills;
      }

      row.innerHTML = pills;
    }

    async function toggleSource(filename) {
      const fi = S.files.findIndex(f => f.name === filename);
      if (!S.filters['_srcMulti']) S.filters['_srcMulti'] = new Set();
      const set = S.filters['_srcMulti'];
      if (fi !== -1 && S.files[fi].status === 'pending') {
        set.add(filename);
        S.page = 0;
        const def = getTypeDef(S.typeKey);
        await loadFileContent(fi, def);
        S.schema = buildSchema(getAllRecords());
        renderFilePills();
        renderFilterBar();
        renderTable();
        return;
      }
      if (set.has(filename)) set.delete(filename); else set.add(filename);
      S.page = 0;
      renderFilePills();
      renderTable();
    }

    async function toggleAllSources() {
      if (!S.filters['_srcMulti']) S.filters['_srcMulti'] = new Set();
      const set = S.filters['_srcMulti'];
      if (set.size > 0) {
        set.clear();
        S.page = 0;
        renderFilePills();
        renderTable();
        return;
      }
      const def = getTypeDef(S.typeKey);
      const pending = S.files.filter(f => f.status === 'pending');
      S.files.forEach(f => set.add(f.name));
      renderFilePills();
      if (pending.length) {
        await Promise.all(pending.map((f) => loadFileContent(S.files.indexOf(f), def)));
        S.schema = buildSchema(getAllRecords());
        renderFilePills();
        renderFilterBar();
      }
      S.page = 0;
      renderTable();
    }

    function renderFilterBar(preserveFocus = false) {
      const bar = $('filter-bar');
      if (!S.typeKey) { bar.innerHTML = ''; return; }

      let activeKey = null;
      let selStart = null;
      let selEnd = null;
      if (preserveFocus && document.activeElement) {
        if (document.activeElement.classList.contains('mdb-all-search')) {
          activeKey = '_all';
          selStart = document.activeElement.selectionStart;
          selEnd = document.activeElement.selectionEnd;
        } else if (document.activeElement.dataset?.filterKey) {
          activeKey = document.activeElement.dataset.filterKey;
          selStart = document.activeElement.selectionStart;
          selEnd = document.activeElement.selectionEnd;
        }
      }

      const allVal = S.filters['_all'] || '';
      const curScope = S.filters['_scope'] || 'all';
      let html = `<div class="fc" style="display:flex;align-items:flex-end;gap:6px;">
    <div>
      <span class="fl">${t('mdbFilterAllFields')}</span>
      <input type="text" class="mdb-all-search" value="${esc(allVal)}" placeholder="${t('mdbFilterSearchAll')}" data-mdb-input="all-search" style="min-width:140px">
    </div>
    <select id="mdb-scope-select" data-mdb-change="search-scope" style="padding:5px 8px;border:1.5px solid #333;border-radius:6px;font-family:inherit;font-size:0.78rem;background:#fff;cursor:pointer;margin-bottom:1px;" title="${t('mdbScopeTooltip', 'Search scope')}">
      <option value="all"${curScope === 'all' ? ' selected' : ''}>${t('mdbScopeAll', 'All fields')}</option>
      <option value="primary"${curScope === 'primary' ? ' selected' : ''}>${t('mdbScopePrimary', 'Primary term only (fastest)')}</option>
    </select>
  </div>`;

      if (S.schema.length) {
        const filterFields = S.schema.filter(f => (f.type !== 'object' || isStructuredObjectField(S.typeKey, f.key)) && f.type !== 'boolean' && !(S.typeKey === 'wordbanks' && f.key === 'picture'));
        const selectFields = filterFields.filter(f => f.useSelect && !f.isLong)
          .sort((a, b) => a.uniqueVals.length - b.uniqueVals.length);
        const textFields = filterFields.filter(f => !f.useSelect || f.isLong);
        const MAX_FILTERS = 6;
        const shown = [
          ...selectFields.slice(0, MAX_FILTERS),
          ...textFields.slice(0, Math.max(0, MAX_FILTERS - selectFields.length))
        ];

        for (const field of shown) {
          const curVal = S.filters[field.key];
          if (field.useSelect && !field.isLong) {
            const selectedVals = Array.isArray(curVal) ? curVal.filter(Boolean) : (curVal ? [String(curVal)] : []);
            const count = selectedVals.length;
            let labelSummary = t('mdbFilterAll');
            if (count === 1) {
              labelSummary = selectedVals[0];
            } else if (count === 2) {
              labelSummary = `${selectedVals[0]}, ${selectedVals[1]}`;
            } else if (count > 2) {
              labelSummary = `${selectedVals[0]}, ${selectedVals[1]}…`;
            }
            const badgeHtml = count > 1 ? `<span class="mdb-ms-badge">${count}</span>` : '';
            const tooltip = count > 0 ? selectedVals.join(', ') : t('mdbFilterAll');

            html += `<div class="fc mdb-ms-wrap" id="ms-wrap-${field.key}">
          <span class="fl">${esc(cap(field.key))}</span>
          <button type="button" class="mdb-ms-btn ${count > 0 ? 'active' : ''}" id="ms-btn-${field.key}" data-mdb-action="toggle-dropdown" data-mdb-key="${esc(field.key)}" title="${esc(tooltip)}">
            <span class="mdb-ms-label" id="ms-label-${field.key}">${esc(labelSummary)}</span>
            ${badgeHtml}
            <img src="../assets/icons/arrow-down.svg" class="btn-icon btn-icon-xs mdb-ms-arrow" alt="" />
          </button>
          <div class="mdb-ms-menu" id="ms-menu-${field.key}">
            <div class="mdb-ms-header">
              <button type="button" class="mdb-ms-action-btn" data-mdb-action="ms-select-all" data-mdb-key="${esc(field.key)}">${t('mdbBtnSelectAll')}</button>
              <button type="button" class="mdb-ms-action-btn" data-mdb-action="ms-clear" data-mdb-key="${esc(field.key)}">${t('mdbBtnClear')}</button>
            </div>
            ${field.uniqueVals.length > 6 ? `
            <div class="mdb-ms-search-wrap">
              <input type="text" class="mdb-ms-search" placeholder="${t('mdbFilterPlaceholder')}" data-mdb-input="ms-filter">
            </div>` : ''}
            <div class="mdb-ms-list">
              ${field.uniqueVals.map(v => {
                const isChecked = selectedVals.includes(v);
                return `<label class="mdb-ms-item ${isChecked ? 'selected' : ''}">
                  <input type="checkbox" class="mdb-ms-cb" value="${esc(v)}" ${isChecked ? 'checked' : ''} data-mdb-change="ms-toggle" data-mdb-key="${esc(field.key)}">
                  <span class="mdb-ms-text" title="${esc(v)}">${esc(v) || '(empty)'}</span>
                </label>`;
              }).join('')}
            </div>
          </div>
        </div>`;
          } else {
            const val = typeof curVal === 'string' ? curVal : '';
            html += `<div class="fc">
          <span class="fl">${esc(cap(field.key))}</span>
          <input type="text" class="mdb-col-search" data-filter-key="${esc(field.key)}" value="${esc(val)}" placeholder="${t('mdbFilterPlaceholder')}" data-mdb-input="col-filter">
          </div>`;
          }
        }
      }

      const hasStarredField = S.schema.some(f => f.key === 'starred' && f.type === 'boolean');
      if (hasStarredField) {
        const starredActive = !!S.filters['_starred'];
        html += `<div class="fc"><label style="display:inline-flex;align-items:center;gap:5px;cursor:pointer;white-space:nowrap;font-size:0.82rem;">
      <input type="checkbox" ${starredActive ? 'checked' : ''} data-mdb-change="starred-filter"> ${t('mdbStarredOnly')}
    </label></div>`;
      }

      const flaggedCount = (S.typeKey === 'wordbanks' && S.aiSpellIssues) ? Object.keys(S.aiSpellIssues).length : 0;
      if (flaggedCount > 0) {
        const flaggedActive = !!S.filters['_flaggedOnly'];
        html += `<div class="fc" style="align-self:flex-end">
      <button type="button" class="btn btn-sm ${flaggedActive ? 'btn-primary' : 'btn-secondary'}" data-mdb-action="toggle-flagged-only">${esc(t('mdbFlaggedOnlyBtn', 'Flagged only'))} (${flaggedCount})</button></div>`;
      }

      if (S.typeKey === 'wordbanks' && window.MdbWordFrequency) {
        const ff = S.freqFilter || {};
        const ffActive = !!ff.active;
        const ffOpen = !!ff.popoverOpen;
        const ffBadge = ffActive ? ` (${ff.topN > 0 ? ff.topN : 'All'})` : '';
        html += `<div class="fc mdb-freq-wrap" style="align-self:flex-end;position:relative;">
          <button type="button" class="btn btn-sm ${ffActive ? 'btn-primary' : 'btn-secondary'}" data-mdb-action="toggle-freq-popover" aria-expanded="${ffOpen ? 'true' : 'false'}">
            <img src="../assets/icons/filter.svg" class="btn-icon" alt="" /> ${esc(t('mdbFreqBtnLabel', 'Most Frequent'))}${esc(ffBadge)}
          </button>
          <div id="mdb-freq-popover" class="mdb-freq-popover${ffOpen ? '' : ' hidden'}">
            <div class="mdb-freq-row">
              <label class="mdb-freq-lbl" for="mdb-freq-mode">${esc(t('mdbFreqModeLabel', 'Priority Signal'))}</label>
              <select id="mdb-freq-mode" class="mdb-freq-input">
                <option value="smart"${ff.mode === 'smart' ? ' selected' : ''}>${esc(t('mdbFreqModeSmart', 'General + Signals (Smart)'))}</option>
                <option value="general_only"${ff.mode === 'general_only' ? ' selected' : ''}>${esc(t('mdbFreqModeGeneral', 'General language only'))}</option>
                <option value="metadata"${ff.mode === 'metadata' ? ' selected' : ''}>${esc(t('mdbFreqModeMeta', 'Document occurrences'))}</option>
              </select>
            </div>
            <div class="mdb-freq-row">
              <span class="mdb-freq-lbl">${esc(t('mdbFreqTopNLabel', 'Top N Words'))}</span>
              <div class="mdb-freq-presets">
                ${[10, 25, 50, 100].map(n => `<button type="button" class="mdb-freq-preset-btn${ff.topN === n ? ' active' : ''}" data-mdb-action="set-freq-topn" data-topn="${n}">${n}</button>`).join('')}
                <input type="number" id="mdb-freq-topn" class="mdb-freq-input mdb-freq-num" min="0" max="5000" value="${Number(ff.topN) >= 0 ? Number(ff.topN) : 25}" title="0 = all" />
              </div>
            </div>
            <div class="mdb-freq-grid">
              <div class="mdb-freq-row">
                <label class="mdb-freq-lbl" for="mdb-freq-min-score">${esc(t('mdbFreqMinTierLabel', 'Min Tier'))}</label>
                <select id="mdb-freq-min-score" class="mdb-freq-input">
                  <option value="0"${(ff.minScore || 0) === 0 ? ' selected' : ''}>${esc(t('mdbFreqTierAll', 'All'))}</option>
                  <option value="40"${ff.minScore === 40 ? ' selected' : ''}>${esc(t('mdbFreqTierUseful', 'Useful+'))}</option>
                  <option value="60"${ff.minScore === 60 ? ' selected' : ''}>${esc(t('mdbFreqTierEveryday', 'Everyday+'))}</option>
                  <option value="80"${ff.minScore === 80 ? ' selected' : ''}>${esc(t('mdbFreqTierCore', 'Core only'))}</option>
                </select>
              </div>
              <div class="mdb-freq-row">
                <label class="mdb-freq-lbl" for="mdb-freq-min-count">${esc(t('mdbFreqMinOccLabel', 'Min Occ.'))}</label>
                <input type="number" id="mdb-freq-min-count" class="mdb-freq-input mdb-freq-num" min="1" value="${Math.max(1, Number(ff.minCount) || 1)}" />
              </div>
            </div>
            <div class="mdb-freq-row">
              <label class="mdb-freq-lbl" for="mdb-freq-focus">${esc(t('mdbFreqFocusLabel', 'Focus Keyword(s)'))}</label>
              <input type="text" id="mdb-freq-focus" class="mdb-freq-input" value="${esc(ff.focusKeyword || '')}" placeholder="${esc(t('mdbFreqFocusPlaceholder', 'e.g. travel, essay, speaking…'))}" />
            </div>
            <label class="mdb-freq-chk">
              <input type="checkbox" id="mdb-freq-focus-only"${ff.focusOnly ? ' checked' : ''} />
              <span>${esc(t('mdbFreqFocusOnly', 'Show matching words only'))}</span>
            </label>
            <label class="mdb-freq-chk">
              <input type="checkbox" id="mdb-freq-hide-basic"${ff.hideBasicGrammar !== false ? ' checked' : ''} />
              <span>${esc(t('mdbFreqHideBasic', 'Hide basic grammar words'))}</span>
            </label>
            <div class="mdb-freq-actions">
              <button type="button" class="btn btn-secondary btn-sm" data-mdb-action="clear-freq-filter">${esc(t('mdbFreqClearBtn', 'Clear'))}</button>
              <button type="button" class="btn btn-primary btn-sm" data-mdb-action="apply-freq-filter">${esc(t('mdbFreqApplyBtn', 'Apply'))}</button>
            </div>
          </div>
        </div>`;
      }

      html += `<div class="fc" style="align-self:flex-end">
    <button class="btn btn-secondary btn-sm" data-mdb-action="reset-filters"><img src="../assets/icons/refresh.svg" class="btn-icon" alt="" /> ${t('mdbFilterReset')}</button></div>`;

      bar.innerHTML = html;

      if (activeKey) {
        let inputToFocus = null;
        if (activeKey === '_all') {
          inputToFocus = bar.querySelector('.mdb-all-search');
        } else {
          inputToFocus = bar.querySelector(`.mdb-col-search[data-filter-key="${activeKey}"]`);
        }
        if (inputToFocus) {
          inputToFocus.focus();
          if (selStart !== null && selEnd !== null) {
            try { inputToFocus.setSelectionRange(selStart, selEnd); } catch (_) {}
          }
        }
      }
    }

    function toggleMdbDropdown(key, e) {
      if (e) e.stopPropagation();
      const wrap = $(`ms-wrap-${key}`);
      if (!wrap) return;
      const wasOpen = wrap.classList.contains('open');
      closeAllMdbDropdowns();
      if (!wasOpen) {
        wrap.classList.add('open');
        const menu = wrap.querySelector('.mdb-ms-menu');
        if (menu) {
          menu.style.left = '0';
          menu.style.right = 'auto';
          const rect = menu.getBoundingClientRect();
          if (rect.right > window.innerWidth - 10) {
            menu.style.left = 'auto';
            menu.style.right = '0';
          }
        }
        const search = wrap.querySelector('.mdb-ms-search');
        if (search) {
          search.value = '';
          mdbMsFilterList(search);
          setTimeout(() => search.focus(), 50);
        }
      }
    }

    function closeAllMdbDropdowns() {
      document.querySelectorAll('.mdb-ms-wrap.open').forEach(w => w.classList.remove('open'));
    }

    function mdbMsToggle(key, val, isChecked) {
      let cur = S.filters[key];
      if (!Array.isArray(cur)) {
        cur = cur ? [String(cur)] : [];
      }
      cur = [...cur];
      if (isChecked) {
        if (!cur.includes(val)) cur.push(val);
      } else {
        cur = cur.filter(v => v !== val);
      }
      S.filters[key] = cur;
      updateMdbMsBtn(key);
      const wrap = $(`ms-wrap-${key}`);
      if (wrap) {
        const item = Array.from(wrap.querySelectorAll('.mdb-ms-cb')).find(c => c.value === val)?.closest('.mdb-ms-item');
        if (item) item.classList.toggle('selected', isChecked);
      }
      S.page = 0;
      renderTable();
    }

    function mdbMsSelectAll(key, e) {
      if (e) e.stopPropagation();
      const wrap = $(`ms-wrap-${key}`);
      if (!wrap) return;
      const visibleCbs = Array.from(wrap.querySelectorAll('.mdb-ms-item:not([style*="display: none"]) .mdb-ms-cb'));
      const valsToAdd = visibleCbs.map(cb => cb.value);
      let cur = Array.isArray(S.filters[key]) ? [...S.filters[key]] : [];
      valsToAdd.forEach(v => {
        if (!cur.includes(v)) cur.push(v);
      });
      S.filters[key] = cur;
      visibleCbs.forEach(cb => {
        cb.checked = true;
        cb.closest('.mdb-ms-item')?.classList.add('selected');
      });
      updateMdbMsBtn(key);
      S.page = 0;
      renderTable();
    }

    function mdbMsClear(key, e) {
      if (e) e.stopPropagation();
      S.filters[key] = [];
      const wrap = $(`ms-wrap-${key}`);
      if (wrap) {
        wrap.querySelectorAll('.mdb-ms-cb').forEach(cb => {
          cb.checked = false;
          cb.closest('.mdb-ms-item')?.classList.remove('selected');
        });
      }
      updateMdbMsBtn(key);
      S.page = 0;
      renderTable();
    }

    function mdbMsFilterList(input) {
      const q = input.value.trim().toLowerCase();
      const wrap = input.closest('.mdb-ms-wrap');
      if (!wrap) return;
      wrap.querySelectorAll('.mdb-ms-item').forEach(item => {
        const txt = item.querySelector('.mdb-ms-text')?.textContent.toLowerCase() || '';
        item.style.display = (!q || txt.includes(q)) ? 'flex' : 'none';
      });
    }

    function updateMdbMsBtn(key) {
      const btn = $(`ms-btn-${key}`);
      const labelEl = $(`ms-label-${key}`);
      if (!btn || !labelEl) return;
      const cur = S.filters[key];
      const selected = Array.isArray(cur) ? cur.filter(Boolean) : (cur ? [String(cur)] : []);
      const count = selected.length;

      btn.classList.toggle('active', count > 0);

      let labelText = t('mdbFilterAll');
      if (count === 1) {
        labelText = selected[0];
      } else if (count === 2) {
        labelText = `${selected[0]}, ${selected[1]}`;
      } else if (count > 2) {
        labelText = `${selected[0]}, ${selected[1]}…`;
      }
      labelEl.textContent = labelText;
      btn.title = count > 0 ? selected.join(', ') : t('mdbFilterAll');

      let badge = btn.querySelector('.mdb-ms-badge');
      if (count > 1) {
        if (!badge) {
          badge = document.createElement('span');
          badge.className = 'mdb-ms-badge';
          const arrow = btn.querySelector('.mdb-ms-arrow');
          if (arrow) btn.insertBefore(badge, arrow);
          else btn.appendChild(badge);
        }
        badge.textContent = count;
      } else if (badge) {
        badge.remove();
      }
    }

    let _mdbAllFilterTimer = null;
    function setAllFieldsFilterDebounced(val) {
      clearTimeout(_mdbAllFilterTimer);
      _mdbAllFilterTimer = setTimeout(() => {
        setAllFieldsFilter(val);
      }, 75);
    }

    let _mdbColFilterTimer = null;
    function setFilterDebounced(key, val) {
      clearTimeout(_mdbColFilterTimer);
      _mdbColFilterTimer = setTimeout(() => {
        setFilter(key, val);
      }, 75);
    }

    function setSearchScope(scope) {
      S.filters['_scope'] = scope;
      S.page = 0;
      renderTable();
    }

    function setFilter(key, val) {
      S.filters[key] = val;
      S.page = 0;
      renderTable();
    }

    async function setAllFieldsFilter(val) {
      S.filters['_all'] = val;
      S.page = 0;
      if (val.trim() && S.typeKey) {
        const def = getTypeDef(S.typeKey);
        const hasPending = S.files.some(f => f.status === 'pending');
        if (hasPending) {
          await Promise.all(S.files.map((f, fi) =>
            f.status === 'pending' ? loadFileContent(fi, def) : Promise.resolve()
          ));
          S.schema = buildSchema(getAllRecords());
          renderFilePills();
          renderFilterBar(true);
        }
      }
      renderTable();
    }

    function resetFilters() {
      S.filters = {};
      if (S.freqFilter) {
        S.freqFilter.active = false;
        S.freqFilter.popoverOpen = false;
      }
      renderAll();
    }

    function _saveFreqFilterOpts() {
      if (!S.freqFilter) return;
      try {
        localStorage.setItem('mdb_freq_filter_opts', JSON.stringify({
          mode: S.freqFilter.mode,
          topN: S.freqFilter.topN,
          minScore: S.freqFilter.minScore,
          minCount: S.freqFilter.minCount,
          hideBasicGrammar: S.freqFilter.hideBasicGrammar,
          includeMetadataBoost: S.freqFilter.includeMetadataBoost,
          focusKeyword: S.freqFilter.focusKeyword || '',
          focusOnly: Boolean(S.freqFilter.focusOnly)
        }));
      } catch (_) {}
    }

    function applyFrequencyFilter(opts) {
      if (!S.freqFilter) S.freqFilter = { active: false, mode: 'smart', topN: 25, minScore: 0, minCount: 1, hideBasicGrammar: true, includeMetadataBoost: true, popoverOpen: false };
      if (opts && typeof opts === 'object') {
        if (opts.mode === 'smart' || opts.mode === 'general_only' || opts.mode === 'metadata') S.freqFilter.mode = opts.mode;
        if (opts.topN !== undefined) S.freqFilter.topN = Math.max(0, parseInt(opts.topN, 10) || 0);
        if (opts.minScore !== undefined) S.freqFilter.minScore = Math.max(0, Math.min(100, parseInt(opts.minScore, 10) || 0));
        if (opts.minCount !== undefined) S.freqFilter.minCount = Math.max(1, parseInt(opts.minCount, 10) || 1);
        if (typeof opts.hideBasicGrammar === 'boolean') S.freqFilter.hideBasicGrammar = opts.hideBasicGrammar;
        if (typeof opts.includeMetadataBoost === 'boolean') S.freqFilter.includeMetadataBoost = opts.includeMetadataBoost;
        if (typeof opts.focusKeyword === 'string') S.freqFilter.focusKeyword = opts.focusKeyword.trim();
        if (typeof opts.focusOnly === 'boolean') S.freqFilter.focusOnly = opts.focusOnly;
      }
      S.freqFilter.active = true;
      S.freqFilter.popoverOpen = false;
      S.sortField = null;
      _saveFreqFilterOpts();
      renderAll();
    }
    window.mdbApplyFreqFilter = applyFrequencyFilter;

    function clearFrequencyFilter() {
      if (!S.freqFilter) return;
      S.freqFilter.active = false;
      S.freqFilter.popoverOpen = false;
      renderAll();
    }
    window.mdbClearFreqFilter = clearFrequencyFilter;

    let _wordDbIndex = new Map();
    let _lexicalGraphCache = null;

    function getLexicalGraph(forceRebuild) {
      if (!window.LexicalGraph) return null;
      if (_lexicalGraphCache && !forceRebuild) return _lexicalGraphCache;
      const sources = [];
      const seenFiles = new Set();
      (S.files || []).forEach((f, fi) => {
        if (f && f.status === 'loaded' && Array.isArray(f.records)) {
          seenFiles.add(f.name);
          sources.push({ fileName: f.name, fi, records: f.records });
        }
      });
      const cached = _gsc && _gsc['wordbanks'];
      if (cached && typeof cached === 'object') {
        Object.keys(cached).forEach(fn => {
          if (seenFiles.has(fn)) return;
          const entry = cached[fn];
          if (entry && Array.isArray(entry.records)) {
            sources.push({ fileName: fn, fi: -1, records: entry.records });
          }
        });
      }
      _lexicalGraphCache = window.LexicalGraph.buildLexicalGraph(sources);
      return _lexicalGraphCache;
    }

    function buildWordDbIndex(typeKey) {
      _lexicalGraphCache = null;
      const map = new Map();
      if (typeKey !== 'wordbanks') return map;
      const seenFiles = new Set();
      const addFileRecords = (fileName, records) => {
        if (!fileName || !Array.isArray(records)) return;
        for (let i = 0; i < records.length; i++) {
          const rec = records[i];
          if (!rec || !rec.word) continue;
          const norm = String(rec.word).trim().toLowerCase();
          if (!norm) continue;
          let set = map.get(norm);
          if (!set) {
            set = new Set();
            map.set(norm, set);
          }
          set.add(fileName);
        }
      };

      (S.files || []).forEach(f => {
        if (f && f.status === 'loaded' && Array.isArray(f.records)) {
          seenFiles.add(f.name);
          addFileRecords(f.name, f.records);
        }
      });

      const cached = _gsc && _gsc[typeKey];
      if (cached && typeof cached === 'object') {
        Object.keys(cached).forEach(fn => {
          if (seenFiles.has(fn)) return;
          const entry = cached[fn];
          if (entry && Array.isArray(entry.records)) {
            addFileRecords(fn, entry.records);
          }
        });
      }

      const sortedMap = new Map();
      map.forEach((set, norm) => {
        sortedMap.set(norm, Array.from(set).sort((a, b) => a.localeCompare(b)));
      });
      return sortedMap;
    }

    function findWordMatchesAcrossWordbanks(word) {
      const norm = String(word || '').trim().toLowerCase();
      const matches = [];
      if (!norm) return matches;
      const seen = new Set();

      (S.files || []).forEach((f, fi) => {
        if (!f || f.status !== 'loaded' || !Array.isArray(f.records)) return;
        f.records.forEach((rec, ri) => {
          if (!rec || !rec.word) return;
          if (String(rec.word).trim().toLowerCase() === norm) {
            seen.add(`${f.name}::${ri}`);
            matches.push({ fi, ri, fileName: f.name, rec });
          }
        });
      });

      const cached = _gsc && _gsc['wordbanks'];
      if (cached && typeof cached === 'object') {
        Object.keys(cached).forEach(fn => {
          const entry = cached[fn];
          if (!entry || !Array.isArray(entry.records)) return;
          const fi = (S.files || []).findIndex(f => f && f.name === fn);
          entry.records.forEach((rec, ri) => {
            if (!rec || !rec.word) return;
            if (String(rec.word).trim().toLowerCase() === norm && !seen.has(`${fn}::${ri}`)) {
              seen.add(`${fn}::${ri}`);
              matches.push({ fi, ri, fileName: fn, rec });
            }
          });
        });
      }
      return matches;
    }

    let _wordDbsPopoverEl = null;

    function closeWordDatabasesPopover() {
      if (_wordDbsPopoverEl) {
        _wordDbsPopoverEl.remove();
        _wordDbsPopoverEl = null;
      }
    }

    function showWordDatabasesPopover(anchorEl, word, currentFile) {
      closeWordDatabasesPopover();
      const norm = String(word || '').trim().toLowerCase();
      if (!norm) return;
      _wordDbIndex = buildWordDbIndex(S.typeKey);
      const dbs = _wordDbIndex.get(norm) || [];
      if (!dbs.length) return;

      const pop = document.createElement('div');
      pop.className = 'mdb-word-dbs-popover';
      pop.setAttribute('role', 'dialog');

      const title = tFmt('mdbWordDbsPopoverTitle', { word: word.trim() }) || `Databases containing "${word.trim()}"`;
      const curLabel = t('mdbWordDbsCurrentBadge', 'current') || 'current';
      const itemsHtml = dbs.map(fn => {
        const isCurrent = currentFile && fn === currentFile;
        return `<button type="button" class="mdb-word-dbs-item${isCurrent ? ' is-current' : ''}" data-mdb-action="jump-word-db" data-mdb-name="${esc(fn)}">
          <img src="../assets/icons/file-text.svg" class="btn-icon btn-icon-xs" alt="" />
          <span class="mdb-word-dbs-name">${esc(fn)}</span>
          ${isCurrent ? `<span class="mdb-word-dbs-cur">${esc(curLabel)}</span>` : ''}
        </button>`;
      }).join('');

      pop.innerHTML = `
        <div class="mdb-word-dbs-hd">
          <span>${esc(title)}</span>
          <button type="button" class="mdb-word-dbs-close" aria-label="Close"><img src="../assets/icons/close.svg" class="btn-icon btn-icon-xs" alt="" /></button>
        </div>
        <div class="mdb-word-dbs-list">${itemsHtml}</div>
      `;
      document.body.appendChild(pop);
      _wordDbsPopoverEl = pop;

      const rect = anchorEl.getBoundingClientRect();
      const pw = pop.offsetWidth || 250;
      const ph = pop.offsetHeight || 160;
      let left = rect.left;
      let top = rect.bottom + 6;
      if (left + pw > window.innerWidth - 10) left = Math.max(10, window.innerWidth - pw - 10);
      if (top + ph > window.innerHeight - 10) top = Math.max(10, rect.top - ph - 6);
      pop.style.left = `${Math.round(left)}px`;
      pop.style.top = `${Math.round(top)}px`;

      pop.querySelector('.mdb-word-dbs-close')?.addEventListener('click', (ev) => {
        ev.stopPropagation();
        closeWordDatabasesPopover();
      });
      pop.addEventListener('click', async (ev) => {
        const btn = ev.target.closest('[data-mdb-action="jump-word-db"]');
        if (!btn) return;
        ev.stopPropagation();
        const targetName = btn.getAttribute('data-mdb-name');
        closeWordDatabasesPopover();
        if (targetName) {
          if (!(S.filters['_srcMulti'] instanceof Set)) S.filters['_srcMulti'] = new Set();
          S.filters['_srcMulti'].clear();
          await toggleSource(targetName);
        }
      });
    }
    window.showWordDatabasesPopover = showWordDatabasesPopover;

    document.addEventListener('click', (e) => {
      if (_wordDbsPopoverEl && !_wordDbsPopoverEl.contains(e.target) && !e.target.closest('.mdb-word-multidb-btn, .mdb-rel-chip, .mdb-ai-spell-badge')) {
        closeWordDatabasesPopover();
      }
    });
    window.addEventListener('scroll', (e) => {
      if (!_wordDbsPopoverEl) return;
      if (e.target instanceof Node && (_wordDbsPopoverEl === e.target || _wordDbsPopoverEl.contains(e.target))) return;
      closeWordDatabasesPopover();
    }, true);
    window.addEventListener('resize', closeWordDatabasesPopover);

    async function showRelationalWordPopover(anchorEl, word, relField, srcFile, sourceFi, sourceRi) {
      closeWordDatabasesPopover();
      const cleanWord = String(word || '').trim();
      if (!cleanWord) return;
      _wordDbIndex = buildWordDbIndex(S.typeKey);
      const matches = findWordMatchesAcrossWordbanks(cleanWord);

      const pop = document.createElement('div');
      pop.className = 'mdb-word-dbs-popover mdb-rel-popover';
      pop.setAttribute('role', 'dialog');

      const title = tFmt('mdbRelPopoverTitle', { word: cleanWord }) || `Related word: "${cleanWord}"`;
      let bodyHtml = '';

      if (matches.length > 0) {
        bodyHtml = matches.map((m, idx) => {
          const r = m.rec || {};
          const pos = Array.isArray(r.partOfSpeech) ? r.partOfSpeech.join(', ') : (r.partOfSpeech || r.pos || '');
          const lvl = r.level || r.lvl || '';
          const ipa = r.ipa ? `[${r.ipa}]` : '';
          const metaParts = [pos, lvl, ipa].filter(Boolean).join(' · ');
          const def = Array.isArray(r.definition) ? r.definition[0] : (r.definition || '');
          const tr = [r.english, r.french, r.german, r.italian].find(v => v && String(v).trim());
          const snippet = def || (Array.isArray(tr) ? tr[0] : tr) || '';
          return `<button type="button" class="mdb-word-dbs-item mdb-rel-match-item" data-mdb-action="rel-jump" data-mdb-idx="${idx}">
            <div class="mdb-rel-match-top">
              <span class="mdb-rel-match-file">${esc(m.fileName)}</span>
              ${metaParts ? `<span class="mdb-rel-match-meta">${esc(metaParts)}</span>` : ''}
            </div>
            ${snippet ? `<div class="mdb-rel-match-snippet">${esc(String(snippet).slice(0, 110))}</div>` : ''}
          </button>`;
        }).join('');
        bodyHtml += `<button type="button" class="mdb-word-dbs-item mdb-rel-filter-btn" data-mdb-action="rel-filter-word">
          <img src="../assets/icons/search.svg" class="btn-icon btn-icon-xs" alt="" />
          <span>${esc(t('mdbRelFilterTable', 'Filter table for this word'))}</span>
        </button>`;
      } else {
        bodyHtml = `
          <div class="mdb-rel-empty-msg">${esc(t('mdbRelNotFound', 'Not in any loaded wordbank yet.'))}</div>
          <button type="button" class="mdb-word-dbs-item mdb-rel-stub-btn" data-mdb-action="create-word-stub">
            <img src="../assets/icons/plus.svg" class="btn-icon btn-icon-xs" alt="" />
            <span>${esc(tFmt('mdbRelCreateStub', { word: cleanWord }) || `Create stub for "${cleanWord}"`)}</span>
          </button>
        `;
      }

      const lexGraph = getLexicalGraph();
      const hood = (lexGraph && window.LexicalGraph) ? window.LexicalGraph.getNeighborhood(lexGraph, cleanWord, { maxTwoHop: 10 }) : null;
      if (hood) {
        const revEntries = [];
        ['synonyms', 'antonyms', 'hypernym', 'hyponym', 'otherForms', 'root'].forEach(rKey => {
          (hood.reverse[rKey] || []).forEach(w => revEntries.push({ word: w, rel: rKey }));
        });
        if (revEntries.length > 0) {
          const revChips = revEntries.slice(0, 10).map(item =>
            `<button type="button" class="mdb-rel-mini-chip" data-mdb-action="rel-jump-word" data-mdb-word="${esc(item.word)}" title="${esc(item.rel)}">${esc(item.word)} <span class="mdb-rel-mini-tag">${esc(item.rel)}</span></button>`
          ).join('');
          bodyHtml += `
            <div class="mdb-rel-section">
              <div class="mdb-rel-section-hd">${esc(t('mdbRelMentionedBy', 'Mentioned by (reverse links)'))}</div>
              <div class="mdb-rel-mini-wrap">${revChips}</div>
            </div>
          `;
        }
        if (hood.twoHopSynonyms && hood.twoHopSynonyms.length > 0) {
          const hop2Chips = hood.twoHopSynonyms.map(item => {
            const viaLabel = tFmt('mdbRelViaBridge', { via: item.via.slice(0, 2).join(', ') }) || `via ${item.via.slice(0, 2).join(', ')}`;
            return `<button type="button" class="mdb-rel-mini-chip is-hop2" data-mdb-action="rel-jump-word" data-mdb-word="${esc(item.word)}" title="${esc(viaLabel)}">${esc(item.word)} <span class="mdb-rel-mini-tag">${esc(viaLabel)}</span></button>`;
          }).join('');
          bodyHtml += `
            <div class="mdb-rel-section">
              <div class="mdb-rel-section-hd">${esc(t('mdbRelTwoHopSynonyms', 'Indirectly related (2-hop synonyms)'))}</div>
              <div class="mdb-rel-mini-wrap">${hop2Chips}</div>
            </div>
          `;
        }
        if (matches.length > 0 && (revEntries.length > 0 || (hood.twoHopSynonyms && hood.twoHopSynonyms.length > 0) || (hood.directForward.synonyms && hood.directForward.synonyms.length > 0))) {
          bodyHtml += `
            <button type="button" class="mdb-word-dbs-item mdb-rel-board-btn" data-mdb-action="rel-send-cluster">
              <img src="../assets/icons/board.svg" class="btn-icon btn-icon-xs" alt="" />
              <span>${esc(t('mdbRelSendClusterBoard', 'Send 2-hop cluster to Board'))}</span>
            </button>
          `;
        }
      }

      pop.innerHTML = `
        <div class="mdb-word-dbs-hd">
          <span>${esc(title)}</span>
          <button type="button" class="mdb-word-dbs-close" aria-label="Close"><img src="../assets/icons/close.svg" class="btn-icon btn-icon-xs" alt="" /></button>
        </div>
        <div class="mdb-word-dbs-list">${bodyHtml}</div>
      `;
      document.body.appendChild(pop);
      _wordDbsPopoverEl = pop;

      const rect = anchorEl.getBoundingClientRect();
      const pw = pop.offsetWidth || 270;
      const ph = pop.offsetHeight || 170;
      let left = rect.left;
      let top = rect.bottom + 6;
      if (left + pw > window.innerWidth - 10) left = Math.max(10, window.innerWidth - pw - 10);
      if (top + ph > window.innerHeight - 10) top = Math.max(10, rect.top - ph - 6);
      pop.style.left = `${Math.round(left)}px`;
      pop.style.top = `${Math.round(top)}px`;

      pop.querySelector('.mdb-word-dbs-close')?.addEventListener('click', (ev) => {
        ev.stopPropagation();
        closeWordDatabasesPopover();
      });

      pop.addEventListener('click', async (ev) => {
        const jumpBtn = ev.target.closest('[data-mdb-action="rel-jump"]');
        if (jumpBtn) {
          ev.stopPropagation();
          const m = matches[Number(jumpBtn.getAttribute('data-mdb-idx'))];
          closeWordDatabasesPopover();
          if (!m) return;
          let targetFi = m.fi;
          if (targetFi === -1) {
            targetFi = (S.files || []).findIndex(f => f && f.name === m.fileName);
          }
          if (targetFi !== -1) {
            if (S.files[targetFi].status === 'pending') {
              await loadFileContent(targetFi, getTypeDef('wordbanks'));
              S.schema = buildSchema(getAllRecords());
            }
            if (!(S.filters['_srcMulti'] instanceof Set)) S.filters['_srcMulti'] = new Set();
            S.filters['_srcMulti'].add(S.files[targetFi].name);
            renderFilePills();
            renderTable();
            if (m.ri >= 0 && m.ri < S.files[targetFi].records.length) {
              openEdit(targetFi, m.ri);
            }
          }
          return;
        }

        const filterBtn = ev.target.closest('[data-mdb-action="rel-filter-word"]');
        if (filterBtn) {
          ev.stopPropagation();
          closeWordDatabasesPopover();
          S.filters['q'] = cleanWord;
          const searchInp = $('search-input');
          if (searchInp) searchInp.value = cleanWord;
          renderTable();
          return;
        }

        const stubBtn = ev.target.closest('[data-mdb-action="create-word-stub"]');
        if (stubBtn) {
          ev.stopPropagation();
          closeWordDatabasesPopover();
          const origFi = (sourceFi !== '' && sourceFi !== null && sourceFi !== undefined && !Number.isNaN(Number(sourceFi)))
            ? Number(sourceFi)
            : (S.files || []).findIndex(f => f && f.name === srcFile);
          let targetFi = origFi;
          if (targetFi < 0 || !S.files[targetFi] || S.files[targetFi].status !== 'loaded') {
            targetFi = (S.files || []).findIndex(f => f && f.status === 'loaded');
          }
          if (targetFi < 0) {
            showToast(t('mdbNoLoadedFileForStub', 'Load a wordbank file first to create a stub.'), true);
            return;
          }
          const origFile = (origFi >= 0 && S.files[origFi]) ? S.files[origFi] : null;
          const srcRec = (origFile && sourceRi !== '' && sourceRi !== null && sourceRi !== undefined && !Number.isNaN(Number(sourceRi)))
            ? origFile.records?.[Number(sourceRi)]
            : null;
          const srcLang = resolveSourceRecordLanguage(origFile || S.files[targetFi], srcRec);
          const langCodeMap = { french: 'fr', english: 'en', german: 'de', italian: 'it' };
          const codeToFieldMap = { fr: 'french', en: 'english', de: 'german', it: 'italian' };
          const newRec = ensureWordbankRecordId({ word: cleanWord });
          if (relField === 'root') {
            newRec.root = cleanWord;
            if (srcLang) newRec.sourceLanguage = srcLang;
            if (srcRec) {
              if (srcRec.level) newRec.level = srcRec.level;
              if (srcRec.theme) newRec.theme = srcRec.theme;
            }
          } else if (langCodeMap[relField]) {
            newRec.sourceLanguage = langCodeMap[relField];
            if (srcRec) {
              if (srcRec.level) newRec.level = srcRec.level;
              if (srcRec.theme) newRec.theme = srcRec.theme;
              const reverseField = codeToFieldMap[srcLang];
              if (reverseField && srcLang !== newRec.sourceLanguage && srcRec.word) {
                newRec[reverseField] = String(srcRec.word).trim();
              }
            }
          } else if (relField === 'falseFriends') {
            if (srcRec) {
              if (srcRec.level) newRec.level = srcRec.level;
              if (srcRec.theme) newRec.theme = srcRec.theme;
            }
          } else {
            if (srcLang) newRec.sourceLanguage = srcLang;
            if (srcRec) {
              if (srcRec.root) newRec.root = srcRec.root;
              if (srcRec.level) newRec.level = srcRec.level;
              if (srcRec.theme) newRec.theme = srcRec.theme;
            }
          }
          indexRecord(newRec);
          S.files[targetFi].records.push(newRec);
          const newRi = S.files[targetFi].records.length - 1;
          if (!await saveFile(targetFi)) {
            S.files[targetFi].records.pop();
            return;
          }
          _wordDbIndex = buildWordDbIndex('wordbanks');
          S.schema = buildSchema(getAllRecords());
          renderAll();
          showToast(tFmt('mdbRelStubCreated', { word: cleanWord }) || `Created stub for "${cleanWord}"`);
          openEdit(targetFi, newRi);
          return;
        }

        const jumpWordBtn = ev.target.closest('[data-mdb-action="rel-jump-word"]');
        if (jumpWordBtn) {
          ev.stopPropagation();
          const targetWord = jumpWordBtn.getAttribute('data-mdb-word') || '';
          closeWordDatabasesPopover();
          if (!targetWord) return;
          const targetMatches = findWordMatchesAcrossWordbanks(targetWord);
          if (targetMatches.length > 0) {
            const tm = targetMatches[0];
            let targetFi = tm.fi;
            if (targetFi === -1) targetFi = (S.files || []).findIndex(f => f && f.name === tm.fileName);
            if (targetFi !== -1) {
              if (S.files[targetFi].status === 'pending') {
                await loadFileContent(targetFi, getTypeDef('wordbanks'));
                S.schema = buildSchema(getAllRecords());
              }
              if (!(S.filters['_srcMulti'] instanceof Set)) S.filters['_srcMulti'] = new Set();
              S.filters['_srcMulti'].add(S.files[targetFi].name);
              renderFilePills();
              renderTable();
              if (tm.ri >= 0 && tm.ri < S.files[targetFi].records.length) openEdit(targetFi, tm.ri);
              return;
            }
          }
          S.filters['q'] = targetWord;
          const searchInp = $('search-input');
          if (searchInp) searchInp.value = targetWord;
          renderTable();
          return;
        }

        const clusterBtn = ev.target.closest('[data-mdb-action="rel-send-cluster"]');
        if (clusterBtn) {
          ev.stopPropagation();
          closeWordDatabasesPopover();
          if (matches.length > 0) {
            sendWordbankSelectionToBoard(2, [matches[0].rec]);
          }
        }
      });
    }
    window.showRelationalWordPopover = showRelationalWordPopover;

    function renderTable() {
      const allRows = getDisplayRecords();
      const table = $('data-table');
      const thead = $('t-head');
      const tbody = $('t-body');
      const emptyRows = $('empty-rows');
      const pg = $('pagination');

      updateCount(allRows.length);

      const noSel = $('no-selection');
      const anyLoaded = S.files.some(f => f.status === 'loaded');
      const loadedCount = S.files.filter(f => f.status === 'loaded').length;
      $('dedup-btn').style.display = anyLoaded ? '' : 'none';
      const assignIdsBtn = $('assign-ids-btn');
      if (assignIdsBtn) assignIdsBtn.style.display = (anyLoaded && supportsRecordId(S.typeKey)) ? '' : 'none';
      const rootFamBtn = $('root-families-btn');
      if (rootFamBtn) rootFamBtn.style.display = (anyLoaded && S.typeKey === 'wordbanks') ? '' : 'none';
      const lexScanBtn = $('lex-graph-scanner-btn');
      if (lexScanBtn) lexScanBtn.style.display = (anyLoaded && S.typeKey === 'wordbanks') ? '' : 'none';
      const conDbBtn = $('consolidate-db-btn');
      if (conDbBtn) conDbBtn.style.display = (anyLoaded && S.typeKey === 'wordbanks') ? '' : 'none';
      const conDbDataBtn = $('consolidate-db-data-btn');
      if (conDbDataBtn) conDbDataBtn.style.display = (anyLoaded && S.typeKey === 'wordbanks') ? '' : 'none';
      const aiSortBtn = $('ai-word-sort-btn');
      if (aiSortBtn) {
        const aiSortEnabled = !window.DevFeatures || typeof window.DevFeatures.isEnabled !== 'function' || window.DevFeatures.isEnabled('aiWordSorting');
        aiSortBtn.style.display = (anyLoaded && S.typeKey === 'wordbanks' && aiSortEnabled) ? '' : 'none';
      }
      const qwlBtn = $('quick-word-list-btn');
      if (qwlBtn) qwlBtn.classList.toggle('hidden', S.typeKey !== 'wordbanks');
      $('merge-btn').style.display = loadedCount > 1 ? '' : 'none';
      const expDropdown = $('export-dropdown');
      if (expDropdown) expDropdown.style.display = anyLoaded ? 'inline-block' : 'none';
      updateBatchUI();

      if (!anyLoaded) {
        table.classList.add('hidden');
        $('chips-container').classList.add('hidden');
        emptyRows.classList.add('hidden');
        pg.classList.add('hidden');
        updateViewToggleBtn();
        applyRowDensityClass();
        if (noSel) noSel.classList.remove('hidden');
        return;
      }
      if (noSel) noSel.classList.add('hidden');

      if (!allRows.length) {
        table.classList.add('hidden');
        $('chips-container').classList.add('hidden');
        emptyRows.classList.remove('hidden');
        pg.classList.add('hidden');
        updateViewToggleBtn();
        applyRowDensityClass();
        return;
      }
      table.classList.add('hidden');
      $('chips-container').classList.add('hidden');
      emptyRows.classList.add('hidden');
      updateViewToggleBtn();

      const isAll = !isFinite(S.pageSize);
      const effectiveSize = isAll ? allRows.length : S.pageSize;
      const totalPages = Math.ceil(allRows.length / effectiveSize) || 1;
      S.page = Math.max(0, Math.min(S.page, totalPages - 1));
      const start = S.page * effectiveSize;
      const rows = allRows.slice(start, start + effectiveSize);

      // Always show pagination bar (per-page selector should always be accessible)
      pg.classList.remove('hidden');
      if (!isAll && totalPages > 1) {
        const end = Math.min(start + effectiveSize, allRows.length);
        $('pg-info').textContent = tFmt('mdbShowing', { start: start + 1, end, total: allRows.length });
      } else {
        $('pg-info').textContent = allRows.length === 1 ? t('mdbRecord1') : tFmt('mdbRecordN', { n: allRows.length });
      }
      $('pg-prev').disabled = isAll || S.page === 0;
      $('pg-next').disabled = isAll || S.page >= totalPages - 1;

      if (S.viewMode === 'chips') {
        $('chips-container').classList.remove('hidden');
        applyRowDensityClass();
        renderChips(rows);
        return;
      }

      table.classList.remove('hidden');
      applyRowDensityClass();
      _wordDbIndex = buildWordDbIndex(S.typeKey);
      const tableCols = S.schema.filter(f => f.type !== 'object' || isStructuredObjectField(S.typeKey, f.key));
      const multiFile = S.files.length > 1;
      const isBatchMode = isBatchSupported();
      const allPageSelected = rows.length > 0 && rows.every(r => S.batchSel.has(batchKey(r._fi, r._ri)));
      const colWidths = getColumnWidths(S.typeKey);

      const theadSig = `${S.typeKey}_${tableCols.map(f => f.key).join(',')}_${multiFile}_${isBatchMode}`;
      if (S._lastTheadSignature !== theadSig) {
        S._lastTheadSignature = theadSig;
        thead.innerHTML = `<tr>
    ${isBatchMode ? `<th class="th-act" style="width:32px;min-width:32px;padding:8px 4px 8px 11px;"><input type="checkbox" id="batch-check-all" ${allPageSelected ? 'checked' : ''} data-mdb-change="batch-check-all" title="${t('mdbTitleSelectAllPage')}"></th>` : ''}
    ${tableCols.map(f => {
        const cls = S.sortField === f.key ? (S.sortDir === 'asc' ? 'sort-asc' : 'sort-desc') : '';
        const w = colWidths[f.key];
        const wStyle = w ? `style="width:${w}px;min-width:${w}px;max-width:${w}px;"` : '';
        const displayLabel = esc(f.customLabel || (f.key === 'scoringDecisions' ? t('mdbColScoringDecisions') : (f.key === 'detailedDescription' ? t('mdbColDetailedDescription', 'Detailed Description') : ((S.typeKey === 'wordbanks' && f.key === 'picture') ? t('mdbColPicture', 'Picture') : cap(f.key)))));
        const badge = f.isCustom ? `<span class="th-custom-badge">custom</span>` : '';
        return `<th class="${cls}" data-col="${esc(f.key)}" ${wStyle} data-mdb-action="set-sort" data-mdb-key="${esc(f.key)}">
          <span class="th-label">${displayLabel}</span>${badge}
          <button type="button" class="th-col-menu-btn" data-mdb-action="open-col-menu" data-mdb-key="${esc(f.key)}" data-mdb-custom="${Boolean(f.isCustom)}" title="Column options">⋮</button>
          <div class="col-resizer" data-col="${esc(f.key)}" title="Drag to resize, double-click to auto-fit"></div>
        </th>`;
      }).join('')}
    <th class="th-add-col" title="${t('mdbBtnAddColumn')}"><button type="button" class="btn-add-col-th" data-mdb-action="open-add-col" title="${t('mdbBtnAddColumn')}">+</button></th>
    ${multiFile ? `<th class="${S.sortField === '_src' ? (S.sortDir === 'asc' ? 'sort-asc' : 'sort-desc') : ''}" data-mdb-action="set-sort" data-mdb-key="_src">${t('mdbColSource')}</th>` : ''}
  </tr>`;
        initColResizers();
      } else {
        const batchAll = thead.querySelector('#batch-check-all');
        if (batchAll) batchAll.checked = allPageSelected;
        thead.querySelectorAll('th[data-col]').forEach(th => {
          const col = th.dataset.col;
          th.classList.toggle('sort-asc', S.sortField === col && S.sortDir === 'asc');
          th.classList.toggle('sort-desc', S.sortField === col && S.sortDir === 'desc');
        });
        const srcTh = thead.querySelector('th[onclick*="_src"]');
        if (srcTh) {
          srcTh.classList.toggle('sort-asc', S.sortField === '_src' && S.sortDir === 'asc');
          srcTh.classList.toggle('sort-desc', S.sortField === '_src' && S.sortDir === 'desc');
        }
      }

      tbody.innerHTML = rows.map(row => {
        const bk = batchKey(row._fi, row._ri);
        const isSel = S.batchSel.has(bk);
        return `<tr${isSel ? ' class="row-selected"' : ''} data-batch-row="${esc(bk)}" data-fi="${row._fi}" data-ri="${row._ri}">
      ${isBatchMode ? `<td style="width:32px;padding:7px 4px 7px 11px;"><input type="checkbox" class="batch-cb" ${isSel ? 'checked' : ''} data-mdb-change="batch-select" data-mdb-fi="${row._fi}" data-mdb-ri="${row._ri}"></td>` : ''}
      ${tableCols.map(f => {
        const isEditable = (f.type !== 'object' || isStructuredObjectField(S.typeKey, f.key)) && f.key !== '_src';
        const w = colWidths[f.key];
        const wStyle = w ? `style="width:${w}px;min-width:${w}px;max-width:${w}px;"` : '';
        if (isEditable) {
          return `<td class="cell-editable" tabindex="0" data-fi="${row._fi}" data-ri="${row._ri}" data-key="${esc(f.key)}" data-type="${f.type}" data-long="${f.isLong || f.longArray ? '1' : '0'}" ${wStyle} title="${t('mdbCellEditHint')}">${renderCell(row[f.key], f, row)}</td>`;
        }
        return `<td ${wStyle}>${renderCell(row[f.key], f, row)}</td>`;
      }).join('')}
      <td class="th-add-col-cell" style="width:44px;min-width:44px;"></td>
      ${multiFile ? `<td class="src-cell" title="${esc(row._src)}">${esc(row._src)}</td>` : ''}
    </tr>`;
      }).join('');

      initColResizers();
      initCellEditListeners();
    }

    function applyRowDensityClass() {
      const table = $('data-table');
      const toggle = $('mdb-density-toggle');
      const mode = (S.rowDensity === 'compact' || S.rowDensity === 'comfortable' || S.rowDensity === 'full') ? S.rowDensity : 'compact';
      if (table) {
        table.classList.remove('mdb-density-compact', 'mdb-density-comfortable', 'mdb-density-full');
        table.classList.add(`mdb-density-${mode}`);
      }
      if (toggle) {
        const showToggle = Boolean(table && !table.classList.contains('hidden') && S.viewMode !== 'chips');
        toggle.classList.toggle('hidden', !showToggle);
        toggle.querySelectorAll('.mdb-density-btn').forEach(btn => {
          btn.classList.toggle('active', btn.dataset.mdbDensity === mode);
        });
      }
    }

    function setRowDensity(mode) {
      if (mode !== 'compact' && mode !== 'comfortable' && mode !== 'full') return;
      S.rowDensity = mode;
      try { localStorage.setItem('mdb_row_density', mode); } catch (_) {}
      applyRowDensityClass();
    }

    function toggleRowExpand(btnEl) {
      const tr = btnEl?.closest('tr');
      if (!tr) return;
      const expanded = tr.classList.toggle('row-expanded');
      btnEl.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      btnEl.title = expanded ? t('mdbBtnCollapseRow') : t('mdbBtnExpandRow');
    }

    function hasExpandableContent(row, tableCols) {
      for (let i = 0; i < tableCols.length; i++) {
        const f = tableCols[i];
        const v = row[f.key];
        if (v === undefined || v === null || v === '') continue;
        if (Array.isArray(v) && v.length > 0) return true;
        if (typeof v === 'object' && Object.keys(v).length > 0) return true;
        const s = String(v);
        if (f.isLong || s.length > 40 || s.includes('\n')) return true;
      }
      return false;
    }

    function renderThemeChipsHtml(itemsArr) {
      const activeSet = S.filters['theme'] instanceof Set ? S.filters['theme'] : new Set();
      const items = itemsArr.slice(0, 4).map(tVal => {
        const themeStr = String(tVal).trim();
        if (!themeStr) return '';
        const isActive = activeSet.has(themeStr);
        const tip = tFmt('mdbThemeChipFilterHelp', { theme: themeStr }) || `Click to filter by theme "${themeStr}"`;
        return `<button type="button" class="tag mdb-theme-chip${isActive ? ' is-active' : ''}" data-mdb-action="filter-theme-chip" data-mdb-theme="${esc(themeStr)}" title="${esc(tip)}">${esc(themeStr)}</button>`;
      }).filter(Boolean).join('');
      const more = itemsArr.length > 4 ? `<span class="tag-more">+${itemsArr.length - 4}</span>` : '';
      return items ? `<span class="tags">${items}${more}</span>` : '<span class="cell-empty">—</span>';
    }

    function renderWordbankRelChipsHtml(arr, fieldKey, row) {
      const srcName = row && row._src ? row._src : '';
      const rowFi = row && row._fi !== undefined ? row._fi : '';
      const rowRi = row && row._ri !== undefined ? row._ri : '';
      const items = arr.slice(0, 4).map(tVal => {
        const itemStr = String(tVal).trim();
        if (!itemStr) return '';
        const norm = itemStr.toLowerCase();
        const exists = _wordDbIndex.has(norm);
        const tip = exists
          ? (tFmt('mdbRelChipFoundHelp', { word: itemStr }) || `Click to preview or jump to "${itemStr}"`)
          : (tFmt('mdbRelChipMissingHelp', { word: itemStr }) || `"${itemStr}" not in loaded banks — click to create stub`);
        return `<button type="button" class="tag mdb-rel-chip ${exists ? 'is-found' : 'is-missing'}" data-mdb-action="rel-chip" data-mdb-word="${esc(itemStr)}" data-mdb-rel="${esc(fieldKey)}" data-mdb-src="${esc(srcName)}" data-mdb-fi="${esc(rowFi)}" data-mdb-ri="${esc(rowRi)}" title="${esc(tip)}">${esc(itemStr)}</button>`;
      }).filter(Boolean).join('');
      const more = arr.length > 4 ? `<span class="tag-more">+${arr.length - 4}</span>` : '';
      return items ? `<span class="tags">${items}${more}</span>` : '<span class="cell-empty">—</span>';
    }

    function renderCell(val, field, row) {
      if (field.key === 'starred') return val ? '⭐' : '';
      if (val === undefined || val === null || val === '') return '<span class="cell-empty">—</span>';
      if (S.typeKey === 'wordbanks' && field.key === 'ipa') {
        const cleanedIpa = stripIpa(String(val));
        return cleanedIpa ? esc(cleanedIpa) : '<span class="cell-empty">—</span>';
      }
      if (S.typeKey === 'wordbanks' && field.key === 'word') {
        const wordStr = String(val);
        const norm = wordStr.trim().toLowerCase();
        const dbs = norm ? _wordDbIndex.get(norm) : null;
        const issueKey = (row && row._fi !== undefined && row._ri !== undefined) ? `${row._fi}:${row._ri}` : '';
        const spellIssue = (issueKey && S.aiSpellIssues) ? S.aiSpellIssues[issueKey] : null;
        const spellBadge = spellIssue
          ? `<button type="button" class="mdb-ai-spell-badge" data-mdb-action="ai-spell-pop" data-mdb-fi="${esc(row._fi)}" data-mdb-ri="${esc(row._ri)}" title="${esc(spellIssue.reason || t('docWbAiSpellDefaultReason', 'Possible misspelling'))}">${esc(t('docWbAiSpellFlag', 'Fix?'))}</button>`
          : '';
        const rowLinksCount = (row && row._fi !== undefined && row._ri !== undefined) ? getRowLinksAndTagsCount(row._fi, row._ri) : 0;
        const linksPill = rowLinksCount > 0
          ? `<button type="button" class="mdb-row-links-pill" data-mdb-action="open-tag-link" data-mdb-fi="${esc(row._fi)}" data-mdb-ri="${esc(row._ri)}" title="${esc(tFmt('mdbRowLinksHelp', { n: rowLinksCount }) || `${rowLinksCount} link(s) & tag(s)`)}"><img src="../assets/icons/links.svg" class="btn-icon btn-icon-xs" alt="" /><span>${rowLinksCount}</span></button>`
          : '';
        const multiBtn = (dbs && dbs.length > 1)
          ? (() => {
              const tip = tFmt('mdbWordInMultipleDbsHelp', { n: dbs.length }) || `This word appears in ${dbs.length} databases. Click to see which ones.`;
              const srcName = row && row._src ? row._src : '';
              return `<button type="button" class="mdb-word-multidb-btn" data-mdb-action="show-word-dbs" data-mdb-word="${esc(wordStr)}" data-mdb-src="${esc(srcName)}" data-hover-help="${esc(tip)}" aria-label="${esc(tip)}"><img src="../assets/icons/book.svg" class="btn-icon btn-icon-xs" alt="" /><span>${dbs.length}</span></button>`;
            })()
          : '';
        if (spellBadge || linksPill || multiBtn) {
          return `<span class="mdb-word-cell-wrap"><span class="mdb-word-cell-text">${esc(wordStr)}</span>${spellBadge}${linksPill}${multiBtn}</span>`;
        }
        return esc(wordStr);
      }
      if (S.typeKey === 'wordbanks' && field.key === 'picture') {
        const picSrc = String(val).trim();
        if (!picSrc) return '<span class="cell-empty">—</span>';
        return `<div class="mdb-cell-pic-wrap"><img src="${esc(picSrc)}" class="mdb-cell-pic-thumb" alt="" loading="lazy" data-mdb-action="pic-lightbox" /><span class="mdb-cell-pic-err" style="display:none;">[!]</span></div>`;
      }
      if (field.type === 'boolean') return val ? '' : '';
      if (field.type === 'number') return String(val);
      if (field.type === 'array') {
        const arr = Array.isArray(val) ? val : [val];
        if (!arr.length) return '<span class="cell-empty">—</span>';
        if (field.key === 'scoringDecisions' || field.key === 'markingDecisions') {
          const items = arr.slice(0, 3).map(entry => {
            if (!entry || typeof entry !== 'object') return '';
            const cls = entry.classTitle || '';
            const tst = entry.testName || '';
            const numRules = Array.isArray(entry.rules) ? entry.rules.length : 0;
            const fullRules = Array.isArray(entry.rules) ? entry.rules.map((r, i) => `${i + 1}. ${r}`).join('\n') : '';
            const yr = entry.year ? ` • ${entry.year}` : '';
            const sm = entry.semester ? ` • ${entry.semester}` : '';
            const dt = entry.testDate ? ` • ${entry.testDate}` : '';
            const tip = `${cls} • ${tst}${yr}${sm}${dt}\n${fullRules}`;
            return `<span class="tag" style="background:#fef3c7;color:#92400e;border:1.5px solid #b45309;font-weight:700;" title="${esc(tip)}">⚖ ${esc(cls)}: ${esc(tst)} (${numRules})</span>`;
          }).filter(Boolean).join(' ');
          const more = arr.length > 3 ? ` <span class="tag-more">+${arr.length - 3}</span>` : '';
          return items ? `<span class="tags">${items}${more}</span>` : '<span class="cell-empty">—</span>';
        }
        if (field.key === 'competenceIds' || field.key === 'linkedCompetenceIds' || (S.typeKey === 'criteria' && field.key === 'competenceIds')) {
          const items = arr.slice(0, 4).map(t => {
            const cid = String(t).trim();
            const comp = findAvailableCompetence(cid);
            const code = comp?.code || cid;
            const dbText = comp?._sourceDb ? ` [${comp._sourceDb}]` : '';
            const title = comp?.title ? `${comp.code ? comp.code + ': ' : ''}${comp.title}${dbText}` : (comp?.code || cid);
            return `<span class="tag" style="background:#eff6ff;color:#1d4ed8;border:1px solid #bfdbfe;font-weight:700;" title="${esc(title)}">${esc(code)}</span>`;
          }).join('');
          const more = arr.length > 4 ? `<span class="tag-more">+${arr.length - 4}</span>` : '';
          return `<span class="tags">${items}${more}</span>`;
        }
        if (field.key === 'detailedDescription') {
          const lines = arr.map(l => String(l).trim()).filter(Boolean);
          if (!lines.length) return '<span class="cell-empty">—</span>';
          return '<ul class="desc-bullet-list">' + lines.map(l => '<li>' + esc(l.replace(/^[-*•]\s*/, '')) + '</li>').join('') + '</ul>';
        }
        if (field.key === 'theme') {
          return renderThemeChipsHtml(arr);
        }
        if (S.typeKey === 'wordbanks' && (field.key === 'synonyms' || field.key === 'antonyms' || field.key === 'hypernym' || field.key === 'hyponym' || field.key === 'otherForms' || field.key === 'falseFriends' || field.key === 'french' || field.key === 'english' || field.key === 'german' || field.key === 'italian')) {
          return renderWordbankRelChipsHtml(arr, field.key, row);
        }
        const items = arr.slice(0, 4).map(t => `<span class="tag" title="${esc(String(t))}">${esc(String(t))}</span>`).join('');
        const more = arr.length > 4 ? `<span class="tag-more">+${arr.length - 4}</span>` : '';
        return `<span class="tags">${items}${more}</span>`;
      }
      if (field.key === 'comments' || (typeof val === 'object' && val !== null)) {
        if (typeof val === 'object' && val !== null) {
          const entries = Object.entries(val).filter(([k, v]) => v !== undefined && v !== null && String(v).trim() !== '' && !String(v).toLowerCase().includes('object object'));
          if (!entries.length) return '<span class="cell-empty">—</span>';
          if (field.key === 'theme') {
            const objVals = [];
            entries.forEach(([, v]) => {
              if (Array.isArray(v)) objVals.push(...v);
              else objVals.push(v);
            });
            return renderThemeChipsHtml(objVals);
          }
          if (S.typeKey === 'wordbanks' && (field.key === 'synonyms' || field.key === 'antonyms' || field.key === 'hypernym' || field.key === 'hyponym' || field.key === 'otherForms' || field.key === 'falseFriends' || field.key === 'french' || field.key === 'english' || field.key === 'german' || field.key === 'italian')) {
            const objVals = [];
            entries.forEach(([, v]) => {
              if (Array.isArray(v)) objVals.push(...v);
              else objVals.push(v);
            });
            return renderWordbankRelChipsHtml(objVals, field.key, row);
          }
          const fullText = entries.map(([k, v]) => `${k}: ${String(v).trim()}`).join('\n');

          if (field.key === 'colors') {
            const items = entries.slice(0, 4).map(([k, v]) => {
              const colorStr = String(v).trim();
              return `<span class="tag" style="display:inline-flex;align-items:center;gap:5px;background:#f8fafc;color:#1e293b;border:1.5px solid #cbd5e1;font-weight:700;"><span style="display:inline-block;width:11px;height:11px;border-radius:2px;border:1px solid #111;background:${esc(colorStr)};flex-shrink:0;"></span>${esc(k)}</span>`;
            }).join(' ');
            const more = entries.length > 4 ? ` <span class="tag-more">+${entries.length - 4}</span>` : '';
            return `<span class="crit-comments-wrap" title="${esc(fullText)}">${items}${more}</span>`;
          }

          if (field.key === 'thresholds') {
            const items = entries.slice(0, 4).map(([k, v]) => {
              return `<span class="tag" style="background:#f8fafc;color:#0f172a;border:1.5px solid #94a3b8;font-weight:700;">${esc(k)}</span> <span style="font-size:0.78rem;color:#475569;font-weight:600;">≥ ${esc(String(v))}%</span>`;
            }).join(' <span style="color:#94a3b8;font-weight:bold;">•</span> ');
            const more = entries.length > 4 ? ` <span class="tag-more">+${entries.length - 4}</span>` : '';
            return `<span class="crit-comments-wrap" title="${esc(fullText)}">${items}${more}</span>`;
          }

          const items = entries.slice(0, 3).map(([k, v]) => {
            const s = String(v).trim();
            const trunc = s.length > 30 ? s.slice(0, 30) + '…' : s;
            return `<span class="tag" style="background:#f1f5f9;color:#1e293b;border:1.5px solid #cbd5e1;font-weight:700;">${esc(k)}</span> <span style="font-size:0.8rem;color:#334155;">${esc(trunc)}</span>`;
          }).join(' <span style="color:#94a3b8;font-weight:bold;">•</span> ');
          const more = entries.length > 3 ? ` <span class="tag-more">+${entries.length - 3}</span>` : '';
          return `<span class="crit-comments-wrap" title="${esc(fullText)}">${items}${more}</span>`;
        }
        const strVal = String(val).trim();
        if (strVal === '[object Object]' || strVal.toLowerCase() === 'object object' || strVal.toLowerCase().includes('object object')) {
          return '<span class="cell-empty">—</span>';
        }
      }
      const str = String(val);
      if (str === '[object Object]' || str.toLowerCase() === 'object object' || str.toLowerCase().includes('object object')) return '<span class="cell-empty">—</span>';
      if (field.key === 'theme') {
        const parts = str.split(/[;,]/).map(s => s.trim()).filter(Boolean);
        return parts.length ? renderThemeChipsHtml(parts) : '<span class="cell-empty">—</span>';
      }
      if (S.typeKey === 'wordbanks' && (field.key === 'french' || field.key === 'english' || field.key === 'german' || field.key === 'italian' || field.key === 'falseFriends')) {
        const parts = str.split(/[;,]/).map(s => s.trim()).filter(Boolean);
        return parts.length ? renderWordbankRelChipsHtml(parts, field.key, row) : '<span class="cell-empty">—</span>';
      }
      if (S.typeKey === 'wordbanks' && field.key === 'root') {
        const rootStr = str.trim();
        if (!rootStr) return '<span class="cell-empty">—</span>';
        const srcName = row && row._src ? row._src : '';
        const rowFi = row && row._fi !== undefined ? row._fi : '';
        const rowRi = row && row._ri !== undefined ? row._ri : '';
        const exists = _wordDbIndex.has(rootStr.toLowerCase());
        const tip = exists
          ? (tFmt('mdbRelChipFoundHelp', { word: rootStr }) || `Click to preview or jump to "${rootStr}"`)
          : (tFmt('mdbRelChipMissingHelp', { word: rootStr }) || `"${rootStr}" not in loaded banks — click to create stub`);
        return `<button type="button" class="tag mdb-rel-chip mdb-rel-root ${exists ? 'is-found' : 'is-missing'}" data-mdb-action="rel-chip" data-mdb-word="${esc(rootStr)}" data-mdb-rel="root" data-mdb-src="${esc(srcName)}" data-mdb-fi="${esc(rowFi)}" data-mdb-ri="${esc(rowRi)}" title="${esc(tip)}">${esc(rootStr)}</button>`;
      }
      if (isColorField(field, val) || isValidHexColor(str)) {
        const isCssColor = str.trim() && ((window.UnifiedColorPicker && window.UnifiedColorPicker.isValidColor(str)) || isValidHexColor(str));
        const dotColor = isCssColor ? str.trim() : '#16a34a';
        return `<span class="color-badge"><span class="color-dot" style="background:${esc(dotColor)};"></span>${esc(str)}</span>`;
      }
      if (field.isLong || str.length > 40 || str.includes('\n')) {
        return `<span class="mdb-cell-clamp" title="${esc(str)}">${esc(str)}</span>`;
      }
      return esc(str);
    }

    // ─────────────────────────────────────────────────────────────────────
    // COLUMN RESIZING & AUTO-FIT
    // ─────────────────────────────────────────────────────────────────────
    function initColResizers() {
      document.querySelectorAll('.col-resizer').forEach(initColResizer);
    }

    function initColResizer(resizerEl) {
      if (!resizerEl || resizerEl._initDone) return;
      resizerEl._initDone = true;

      resizerEl.addEventListener('mousedown', function (e) {
        e.preventDefault();
        e.stopPropagation();

        const colKey = resizerEl.dataset.col;
        const th = resizerEl.closest('th');
        if (!th || !colKey) return;

        const startX = e.clientX;
        const startWidth = th.offsetWidth;
        const minWidth = 45;

        document.body.classList.add('col-resizing');

        let currentWidth = startWidth;
        let rafId = null;

        function onMouseMove(moveEvent) {
          const deltaX = moveEvent.clientX - startX;
          currentWidth = Math.max(minWidth, startWidth + deltaX);

          if (!rafId) {
            rafId = requestAnimationFrame(() => {
              th.style.width = `${currentWidth}px`;
              th.style.minWidth = `${currentWidth}px`;
              th.style.maxWidth = `${currentWidth}px`;
              const thIndex = Array.from(th.parentNode.children).indexOf(th);
              if (thIndex !== -1) {
                const cells = document.querySelectorAll(`tbody tr td:nth-child(${thIndex + 1})`);
                cells.forEach(c => {
                  c.style.width = `${currentWidth}px`;
                  c.style.minWidth = `${currentWidth}px`;
                  c.style.maxWidth = `${currentWidth}px`;
                });
              }
              rafId = null;
            });
          }
        }

        function onMouseUp() {
          document.body.classList.remove('col-resizing');
          document.removeEventListener('mousemove', onMouseMove);
          document.removeEventListener('mouseup', onMouseUp);
          if (rafId) {
            cancelAnimationFrame(rafId);
            rafId = null;
          }
          saveColumnWidth(S.typeKey, colKey, currentWidth);
        }

        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
      });

      resizerEl.addEventListener('dblclick', function (e) {
        e.preventDefault();
        e.stopPropagation();
        autoFitColumn(resizerEl.dataset.col);
      });
    }

    function autoFitColumn(colKey) {
      const th = document.querySelector(`thead th[data-col="${colKey}"]`);
      if (!th) return;
      const thIndex = Array.from(th.parentNode.children).indexOf(th);
      if (thIndex === -1) return;

      let maxW = Math.max(60, (th.querySelector('.th-label')?.scrollWidth || 50) + 40);
      const cells = document.querySelectorAll(`tbody tr td:nth-child(${thIndex + 1})`);
      cells.forEach(td => {
        maxW = Math.max(maxW, td.scrollWidth + 24);
      });
      maxW = Math.min(650, Math.max(50, maxW));

      th.style.width = `${maxW}px`;
      th.style.minWidth = `${maxW}px`;
      th.style.maxWidth = `${maxW}px`;
      saveColumnWidth(S.typeKey, colKey, maxW);
      renderTable();
    }

    function openColMenu(e, colKey, isCustom) {
      e.stopPropagation();
      closeAllColMenus();

      const triggerEl = (e.currentTarget && typeof e.currentTarget.closest === 'function')
        ? e.currentTarget
        : e.target;
      const th = triggerEl && typeof triggerEl.closest === 'function' ? triggerEl.closest('th') : null;
      if (!th) return;

      const menu = document.createElement('div');
      menu.className = 'col-menu-dropdown';
      menu.id = 'active-col-menu';

      let menuHtml = `
        <div class="col-menu-item" data-mdb-action="col-autofit" data-mdb-key="${esc(colKey)}">
          <img src="../assets/icons/table.svg" class="btn-icon btn-icon-xs" alt="" />
          <span>Auto-fit Width</span>
        </div>
        <div class="col-menu-item" data-mdb-action="col-reset-w" data-mdb-key="${esc(colKey)}">
          <img src="../assets/icons/refresh.svg" class="btn-icon btn-icon-xs" alt="" />
          <span>${t('mdbResetColWidth')}</span>
        </div>
        <div class="col-menu-item" data-mdb-action="col-reset-all-w">
          <img src="../assets/icons/clear.svg" class="btn-icon btn-icon-xs" alt="" />
          <span>${t('mdbResetAllColWidths')}</span>
        </div>
        <div style="border-top:1px solid #eee;margin:3px 0;"></div>
        <div class="col-menu-item" data-mdb-action="col-rename" data-mdb-key="${esc(colKey)}">
          <img src="../assets/icons/edit.svg" class="btn-icon btn-icon-xs" alt="" />
          <span>${t('mdbRenameColumn')}</span>
        </div>
      `;

      if (isCustom) {
        menuHtml += `
          <div class="col-menu-item danger" data-mdb-action="col-delete" data-mdb-key="${esc(colKey)}">
            <img src="../assets/icons/delete.svg" class="btn-icon btn-icon-xs" alt="" />
            <span>${t('mdbDeleteColumn')}</span>
          </div>
        `;
      }

      menu.innerHTML = menuHtml;
      th.appendChild(menu);
    }

    function closeAllColMenus() {
      document.querySelectorAll('.col-menu-dropdown').forEach(m => m.remove());
    }

    document.addEventListener('click', function (e) {
      if (!e.target.closest('.col-menu-dropdown') && !e.target.closest('.th-col-menu-btn')) {
        closeAllColMenus();
      }
    });

    // ─────────────────────────────────────────────────────────────────────
    // DIRECT IN-CELL SPREADSHEET EDITING
    // ─────────────────────────────────────────────────────────────────────
    let _activeEditingTd = null;

    function initCellEditListeners() {
      const tbody = $('t-body');
      if (!tbody || tbody._cellEditInitialized) return;
      tbody._cellEditInitialized = true;

      tbody.addEventListener('click', handleCellClick);
      tbody.addEventListener('dblclick', handleCellDblClick);
      tbody.addEventListener('keydown', handleCellKeyDown);
    }

    function findAdjacentEditableCell(td, direction) {
      if (!td) return null;
      const tbody = td.closest('tbody') || $('t-body');
      if (!tbody) return null;

      if (direction === 'right' || direction === 'left') {
        const allCells = Array.from(tbody.querySelectorAll('td.cell-editable')).filter(c => {
          const row = c.closest('tr');
          return !row || row.style.display !== 'none';
        });
        const idx = allCells.indexOf(td);
        if (idx === -1) return null;
        const nextIdx = direction === 'left' ? idx - 1 : idx + 1;
        return (nextIdx >= 0 && nextIdx < allCells.length) ? allCells[nextIdx] : null;
      }

      if (direction === 'down' || direction === 'up') {
        const tr = td.closest('tr');
        if (!tr) return null;
        const rows = Array.from(tbody.querySelectorAll('tr')).filter(r =>
          r.style.display !== 'none' && r.querySelector('td.cell-editable')
        );
        const rowIdx = rows.indexOf(tr);
        if (rowIdx === -1) return null;
        const nextRowIdx = direction === 'up' ? rowIdx - 1 : rowIdx + 1;
        if (nextRowIdx < 0 || nextRowIdx >= rows.length) return null;
        const targetRow = rows[nextRowIdx];
        const key = td.dataset.key;
        if (key) {
          const byKey = targetRow.querySelector(`td.cell-editable[data-key="${CSS.escape(key)}"]`);
          if (byKey) return byKey;
        }
        const byCol = targetRow.cells[td.cellIndex];
        return (byCol && byCol.classList.contains('cell-editable')) ? byCol : targetRow.querySelector('td.cell-editable');
      }
      return null;
    }

    function focusEditableCell(td) {
      if (!td) return;
      td.focus();
      if (typeof td.scrollIntoView === 'function') {
        td.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    }

    function handleCellKeyDown(e) {
      const td = e.target && e.target.closest ? e.target.closest('td.cell-editable') : null;
      if (!td || td.classList.contains('cell-editing')) return;
      if (e.target && e.target.closest && e.target.closest('input, textarea, select, button')) return;

      let dir = null;
      if (e.key === 'Enter') {
        dir = e.shiftKey ? 'up' : 'down';
      } else if (e.key === 'Tab') {
        dir = e.shiftKey ? 'left' : 'right';
      } else if (e.key === 'ArrowDown') {
        dir = 'down';
      } else if (e.key === 'ArrowUp') {
        dir = 'up';
      } else if (e.key === 'ArrowRight') {
        dir = 'right';
      } else if (e.key === 'ArrowLeft') {
        dir = 'left';
      } else if (e.key === 'F2') {
        if (td.dataset.type !== 'boolean') {
          e.preventDefault();
          e.stopPropagation();
          startCellEdit(td);
        }
        return;
      }

      if (dir) {
        const nextTd = findAdjacentEditableCell(td, dir);
        if (nextTd) {
          e.preventDefault();
          e.stopPropagation();
          focusEditableCell(nextTd);
        }
      }
    }

    async function handleCellClick(e) {
      const td = e.target.closest('td.cell-editable');
      if (!td || td.classList.contains('cell-editing')) return;
      if (td.dataset.type !== 'boolean') {
        if (!e.target.closest('button, a, input, select, textarea') && typeof td.focus === 'function') {
          td.focus();
        }
        return;
      }
      if (td.dataset.type === 'boolean') {
        e.stopPropagation();
        const fi = Number(td.dataset.fi);
        const ri = Number(td.dataset.ri);
        const key = td.dataset.key;
        const rec = S.files[fi]?.records[ri];
        if (!rec) return;

        const currentVal = Boolean(rec[key]);
        const newVal = !currentVal;
        rec[key] = newVal;
        if (S.typeKey === 'modebanks') {
          syncModeRecordField(rec, key, newVal, ri);
        }

        const field = S.schema.find(f => f.key === key) || { key, type: 'boolean' };
        td.innerHTML = renderCell(newVal, field);
        td.classList.add('cell-saved-flash');
        setTimeout(() => td.classList.remove('cell-saved-flash'), 500);

        await saveFile(fi);
        if (_gsc[S.typeKey]?.[S.files[fi]?.name]) {
          _gsc[S.typeKey][S.files[fi].name].records = S.files[fi].records;
        }
      }
    }

    function syncModeRecordField(rec, key, val, ri) {
      if (!rec || typeof rec !== 'object') return;
      if (key === 'title' || key === 'subtitle' || key === 'textColor' || key === 'textSize') {
        if (!rec.text || typeof rec.text !== 'object') rec.text = {};
        const nestedKey = key === 'textColor' ? 'color' : (key === 'textSize' ? 'size' : key);
        rec.text[nestedKey] = val;
      } else if (key === 'pictureType' || key === 'pictureSrc' || key === 'pictureAnim' || key === 'pictureFit') {
        if (!rec.picture || typeof rec.picture !== 'object') rec.picture = {};
        const nestedKey = key === 'pictureType' ? 'type' : (key === 'pictureSrc' ? 'src' : (key === 'pictureAnim' ? 'animation' : 'fit'));
        rec.picture[nestedKey] = val;
      } else if (key === 'soundType' || key === 'soundFile' || key === 'soundVol' || key === 'soundChime') {
        if (!rec.sound || typeof rec.sound !== 'object') rec.sound = {};
        const nestedKey = key === 'soundType' ? 'type' : (key === 'soundFile' ? 'file' : (key === 'soundVol' ? 'volume' : 'chime'));
        rec.sound[nestedKey] = val;
      }
      if (typeof ModeSets !== 'undefined' && typeof ModeSets.normalizeMode === 'function') {
        const normalized = ModeSets.normalizeMode(rec, ri);
        if (normalized) Object.assign(rec, normalized);
      }
    }

    function handleCellDblClick(e) {
      if (e.target && e.target.closest && e.target.closest('.mdb-word-multidb-btn')) return;
      const td = e.target.closest('td.cell-editable');
      if (!td || td.classList.contains('cell-editing')) return;
      if (td.dataset.type === 'boolean') return;
      startCellEdit(td);
    }

    function startCellEdit(td) {
      if (!td) return;
      if (_activeEditingTd && _activeEditingTd !== td) {
        commitCellEdit(_activeEditingTd);
      }

      const fi = Number(td.dataset.fi);
      const ri = Number(td.dataset.ri);
      const key = td.dataset.key;
      const type = td.dataset.type;
      const isLong = td.dataset.long === '1';

      if (S.typeKey === 'wordbanks' && key === 'picture') {
        openEdit(fi, ri);
        return;
      }

      const rec = S.files[fi]?.records[ri];
      if (!rec) return;

      const currentVal = rec[key];
      td._originalVal = currentVal;
      _activeEditingTd = td;

      td.classList.add('cell-editing');

      const isStructuredKeyValue = isStructuredObjectField(S.typeKey, key) || (key === 'comments' && (typeof currentVal === 'object' || (rec && Array.isArray(rec.grades))));
      let strVal = '';
      if (isStructuredKeyValue) {
        if (currentVal && typeof currentVal === 'object' && !Array.isArray(currentVal)) {
          const entries = Object.entries(currentVal);
          if (entries.length > 0) {
            strVal = entries.map(([k, v]) => `${k}: ${v ?? ''}`).join('\n');
          } else if (S.typeKey === 'criteria' && Array.isArray(rec?.grades) && rec.grades.length > 0) {
            strVal = rec.grades.map(g => `${g}: `).join('\n');
          } else if (S.typeKey === 'scales' && rec && rec.minGrade !== undefined && rec.maxGrade !== undefined && rec.interval) {
            const min = Number(rec.minGrade) || 1;
            const max = Number(rec.maxGrade) || 6;
            const step = Number(rec.interval) || 0.5;
            const grades = [];
            for (let g = max; g >= min - 0.001; g -= step) {
              grades.push(Math.round(g * 100) / 100);
            }
            strVal = grades.map(g => `${g}: `).join('\n');
          } else {
            strVal = '';
          }
        } else if (typeof currentVal === 'string') {
          const trimmed = currentVal.trim();
          if (trimmed === '[object Object]' || trimmed.toLowerCase() === 'object object' || trimmed.toLowerCase().includes('object object')) {
            strVal = (Array.isArray(rec?.grades) && rec.grades.length > 0) ? rec.grades.map(g => `${g}: `).join('\n') : '';
          } else {
            strVal = trimmed;
          }
        }
      } else if (key === 'scoringDecisions' || key === 'markingDecisions') {
        try {
          if (currentVal && Array.isArray(currentVal) && currentVal.length) {
            strVal = JSON.stringify(currentVal, null, 2);
          } else if (currentVal && typeof currentVal === 'object' && !Array.isArray(currentVal)) {
            strVal = JSON.stringify([currentVal], null, 2);
          } else if (typeof currentVal === 'string') {
            const tr = currentVal.trim();
            if (tr && tr !== '[object Object]' && !tr.toLowerCase().includes('object object')) {
              strVal = tr;
            } else {
              strVal = '';
            }
          } else {
            strVal = '';
          }
        } catch (_) { strVal = ''; }
      } else if (Array.isArray(currentVal)) {
        strVal = isLong ? currentVal.join('\n') : currentVal.join(', ');
      } else if (currentVal !== undefined && currentVal !== null) {
        if (typeof currentVal === 'object') {
          strVal = JSON.stringify(currentVal, null, 2);
        } else {
          strVal = String(currentVal);
          if (strVal === '[object Object]' || strVal.toLowerCase() === 'object object' || strVal.toLowerCase().includes('object object')) strVal = '';
        }
      }

      let placeholder = '';
      if (key === 'comments') placeholder = '6: Excellent\n5: Good\n4: Satisfactory';
      else if (key === 'colors') placeholder = '6: #166534\n5: #22c55e\n4: #eab308';
      else if (key === 'thresholds') placeholder = '6: 90\n5.5: 80\n5: 70';
      else if (key === 'scoringDecisions' || key === 'markingDecisions') placeholder = '[\n {\n "classTitle": "6A",\n "testName": "Test 1",\n "rules": ["Rule 1", "Rule 2"]\n }\n]';

      let inputHtml = '';
      if (isLong || isStructuredKeyValue || key === 'scoringDecisions' || key === 'markingDecisions') {
        inputHtml = `<textarea class="cell-inline-textarea" rows="4" placeholder="${esc(placeholder)}">${escHtml(strVal)}</textarea>`;
      } else if (type === 'number') {
        inputHtml = `<input type="number" class="cell-inline-input" value="${esc(strVal)}" />`;
      } else if (isColorField({ key, type }, strVal)) {
        const pickerHex = isValidHexColor(strVal) ? (strVal.trim().length === 4 ? `#${strVal.trim()[1]}${strVal.trim()[1]}${strVal.trim()[2]}${strVal.trim()[2]}${strVal.trim()[3]}${strVal.trim()[3]}` : strVal.trim()) : '#16a34a';
        const hasColorCss = strVal.trim() && ((window.UnifiedColorPicker && window.UnifiedColorPicker.isValidColor(strVal)) || isValidHexColor(strVal));
        inputHtml = `<div class="cell-inline-color-wrap">
          <input type="color" class="cell-inline-color-picker" value="${esc(pickerHex)}"${hasColorCss ? ` data-color-css="${esc(strVal.trim())}"` : ''} data-mdb-input="inline-color-picker" title="Pick color" />
          <input type="text" class="cell-inline-input" value="${esc(strVal)}" data-mdb-input="inline-color-text" />
        </div>`;
      } else {
        inputHtml = `<input type="text" class="cell-inline-input" value="${esc(strVal)}" />`;
      }

      td.innerHTML = inputHtml;
      const input = td.querySelector('.cell-inline-input, textarea') || td.querySelector('input, textarea');
      if (!input) return;

      input.focus();
      if (typeof input.select === 'function') {
        input.select();
      }

      input.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
          e.stopPropagation();
          e.preventDefault();
          cancelCellEdit(td);
        } else if (e.key === 'Enter') {
          if (isStructuredKeyValue) {
            if (e.ctrlKey || e.metaKey) {
              e.stopPropagation();
              e.preventDefault();
              commitCellEdit(td);
            }
            return;
          }
          if (isLong && e.shiftKey) return;
          e.stopPropagation();
          e.preventDefault();
          commitCellEdit(td, e.shiftKey ? 'up' : 'down');
        } else if (e.key === 'Tab') {
          e.stopPropagation();
          e.preventDefault();
          commitCellEdit(td, e.shiftKey ? 'left' : 'right');
        }
      });

      input.addEventListener('blur', function () {
        setTimeout(() => {
          if (_activeEditingTd === td) {
            if (td.contains(document.activeElement)) return;
            const cpPop = document.querySelector('.cmt-cp-popover');
            if (cpPop && cpPop.style.display !== 'none') return;
            commitCellEdit(td);
          }
        }, 120);
      });
    }

    function cancelCellEdit(td) {
      if (!td || !td.classList.contains('cell-editing')) return;
      const key = td.dataset.key;
      const field = S.schema.find(f => f.key === key) || { key, type: td.dataset.type };
      td.classList.remove('cell-editing');
      td.innerHTML = renderCell(td._originalVal, field);
      if (_activeEditingTd === td) _activeEditingTd = null;
    }

    async function commitCellEdit(td, advance = false, shift = false) {
      if (!td || !td.classList.contains('cell-editing')) return;
      const input = td.querySelector('.cell-inline-input, textarea') || td.querySelector('input, textarea');
      if (!input) {
        td.classList.remove('cell-editing');
        if (_activeEditingTd === td) _activeEditingTd = null;
        return;
      }

      const fi = Number(td.dataset.fi);
      const ri = Number(td.dataset.ri);
      const key = td.dataset.key;
      const type = td.dataset.type;
      const isLong = td.dataset.long === '1';

      if (S.typeKey === 'wordbanks' && key === 'picture') {
        openEdit(fi, ri);
        return;
      }
      const rec = S.files[fi]?.records[ri];

      const rawVal = input.value;
      let newVal;

      const isStructuredKeyValue = isStructuredObjectField(S.typeKey, key) || (key === 'comments' && (typeof rec?.comments === 'object' || (td._originalVal && typeof td._originalVal === 'object')));

      if (isStructuredKeyValue) {
        const trimmed = rawVal.trim();
        if (!trimmed || trimmed === '[object Object]' || trimmed.toLowerCase() === 'object object' || trimmed.toLowerCase().includes('object object')) {
          newVal = {};
        } else if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
          try {
            const parsed = JSON.parse(trimmed);
            newVal = (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) ? parsed : {};
          } catch (_) {
            newVal = {};
          }
        } else {
          const lines = rawVal.split('\n');
          const obj = {};
          let hasColonPairs = false;
          for (const line of lines) {
            const tr = line.trim();
            if (!tr) continue;
            const colonIdx = tr.indexOf(':');
            if (colonIdx > 0) {
              const k = tr.slice(0, colonIdx).trim();
              const v = tr.slice(colonIdx + 1).trim();
              if (v === '[object Object]' || v.toLowerCase().includes('object object')) continue;
              if (key === 'thresholds') {
                const num = Number(v);
                obj[k] = isNaN(num) ? v : num;
              } else {
                obj[k] = v;
              }
              hasColonPairs = true;
            }
          }
          if (hasColonPairs) {
            newVal = obj;
          } else {
            newVal = {};
          }
        }
      } else if (type === 'number') {
        newVal = rawVal.trim() === '' ? null : Number(rawVal.trim());
      } else if (key === 'scoringDecisions' || key === 'markingDecisions') {
        const trimmed = rawVal.trim();
        if (!trimmed) {
          newVal = [];
        } else if (trimmed.startsWith('[')) {
          try {
            const parsed = JSON.parse(trimmed);
            newVal = Array.isArray(parsed) ? parsed : [];
          } catch (_) {
            newVal = Array.isArray(td._originalVal) ? td._originalVal : [];
          }
        } else {
          const lines = rawVal.split('\n').map(s => s.trim()).filter(Boolean);
          if (lines.length) {
            newVal = [{ classTitle: 'All', testName: 'General', rules: lines }];
          } else {
            newVal = [];
          }
        }
      } else if (type === 'array') {
        const sep = isLong ? '\n' : ',';
        newVal = rawVal.split(sep).map(s => s.trim()).filter(Boolean);
      } else {
        if (typeof rawVal === 'string' && (rawVal.trim() === '[object Object]' || rawVal.trim().toLowerCase() === 'object object')) {
          newVal = '';
        } else {
          newVal = rawVal;
        }
      }

      if (S.typeKey === 'wordbanks' && key === 'ipa' && typeof newVal === 'string') {
        newVal = stripIpa(newVal);
      }

      td.classList.remove('cell-editing');
      if (_activeEditingTd === td) _activeEditingTd = null;

      if (rec) {
        const origJson = JSON.stringify(td._originalVal ?? '');
        const newJson = JSON.stringify(newVal ?? '');
        if (origJson !== newJson) {
          rec[key] = newVal;
          if (S.typeKey === 'modebanks') {
            syncModeRecordField(rec, key, newVal, ri);
          }
          indexRecord(rec);
          td.classList.add('cell-saved-flash');
          setTimeout(() => td.classList.remove('cell-saved-flash'), 500);
          await saveFile(fi);
          if (_gsc[S.typeKey]?.[S.files[fi]?.name]) {
            _gsc[S.typeKey][S.files[fi].name].records = S.files[fi].records;
          }
        }
      }

      if (S.typeKey === 'wordbanks' && key === 'word') {
        _wordDbIndex = buildWordDbIndex('wordbanks');
      }
      const field = S.schema.find(f => f.key === key) || { key, type, isLong };
      const srcName = S.files[fi]?.name || '';
      td.innerHTML = renderCell(newVal, field, { _src: srcName });

      if (advance) {
        const dir = typeof advance === 'string' ? advance : (shift ? 'left' : 'right');
        const nextTd = findAdjacentEditableCell(td, dir);
        if (nextTd) {
          startCellEdit(nextTd);
        }
      }
    }

    document.addEventListener('mousedown', function (e) {
      if (_activeEditingTd && !_activeEditingTd.contains(e.target)) {
        if (e.target && e.target.closest && e.target.closest('.cmt-cp-popover')) return;
        commitCellEdit(_activeEditingTd);
      }
    });

    async function mdbApplyCellAiValue(fi, ri, key, newVal, td) {
      const rec = S.files[fi]?.records?.[ri];
      if (!rec) return;

      const shouldAppend = Boolean(
        typeof MdbAi !== 'undefined' &&
        typeof MdbAi.shouldAppendArrayField === 'function' &&
        MdbAi.shouldAppendArrayField(S.typeKey, key)
      );
      if (shouldAppend) {
        const existingArr = Array.isArray(rec[key]) ? rec[key] : (rec[key] ? String(rec[key]).split(/\r?\n|,\s*/).map(s => s.trim()).filter(Boolean) : []);
        const addArr = Array.isArray(newVal) ? newVal : (newVal ? String(newVal).split(/\r?\n|,\s*/).map(s => s.trim()).filter(Boolean) : []);
        newVal = (typeof MdbAi.mergeUniqueStrings === 'function')
          ? MdbAi.mergeUniqueStrings(existingArr, addArr)
          : Array.from(new Set([...existingArr, ...addArr]));
      }

      rec[key] = newVal;
      if (S.typeKey === 'modebanks') {
        syncModeRecordField(rec, key, newVal, ri);
      }
      indexRecord(rec);

      const cellEl = (td && document.body.contains(td))
        ? td
        : document.querySelector(`td.cell-editable[data-fi="${fi}"][data-ri="${ri}"][data-key="${CSS.escape ? CSS.escape(key) : key}"]`);

      if (cellEl) {
        const field = S.schema.find(f => f.key === key) || { key, type: cellEl.dataset.type, isLong: cellEl.dataset.long === '1' };
        const srcName = S.files[fi]?.name || '';
        cellEl.innerHTML = renderCell(newVal, field, Object.assign({}, rec, { _src: srcName }));
        cellEl.classList.add('cell-saved-flash');
        setTimeout(() => cellEl.classList.remove('cell-saved-flash'), 500);
      }

      await saveFile(fi);
      if (_gsc[S.typeKey]?.[S.files[fi]?.name]) {
        _gsc[S.typeKey][S.files[fi].name].records = S.files[fi].records;
      }
      if (S.typeKey === 'wordbanks' && key === 'word') {
        _wordDbIndex = buildWordDbIndex('wordbanks');
      }
    }
    window.mdbApplyCellAiValue = mdbApplyCellAiValue;

    // ─────────────────────────────────────────────────────────────────────
    // ROW CONTEXT MENU (Right Click)
    // ─────────────────────────────────────────────────────────────────────
    let _rcmTarget = null; // { fi, ri, fieldKey?, td? }

    function openRowContextMenu(x, y, fi, ri, cellInfo = null) {
      const menu = $('row-context-menu');
      if (!menu) return;
      const numFi = Number(fi);
      const numRi = Number(ri);
      const fieldKey = (cellInfo && cellInfo.fieldKey) ? String(cellInfo.fieldKey) : '';
      const cellTd = (cellInfo && cellInfo.td) ? cellInfo.td : null;
      _rcmTarget = { fi: numFi, ri: numRi, fieldKey, td: cellTd };

      const rec = S.files[numFi]?.records?.[numRi];
      const tableCols = S.schema.filter(f => f.type !== 'object' || isStructuredObjectField(S.typeKey, f.key));
      const usageItem = $('rcm-word-usage');
      if (usageItem) usageItem.style.display = S.typeKey === 'wordbanks' ? '' : 'none';

      const aiCellItem = $('rcm-ai-autofill-cell');
      if (aiCellItem) {
        const canAiCell = Boolean(
          fieldKey
          && rec
          && !(S.typeKey === 'wordbanks' && fieldKey === 'picture')
          && (!cellTd || cellTd.dataset.type !== 'boolean')
        );
        aiCellItem.classList.toggle('hidden', !canAiCell);
        if (canAiCell) {
          const fieldDef = S.schema.find(f => f.key === fieldKey);
          const fieldLabel = fieldDef ? (fieldDef.customLabel || fieldDef.label || cap(fieldKey)) : cap(fieldKey);
          const lbl = aiCellItem.querySelector('span');
          if (lbl) lbl.textContent = tFmt('mdbCtxAiAutofillCellName', { field: fieldLabel }) || `AI Autofill "${fieldLabel}"`;
        }
      }
      const expandItem = $('rcm-toggle-expand');
      if (expandItem) {
        const canExpand = rec ? hasExpandableContent(rec, tableCols) : false;
        expandItem.style.display = canExpand ? '' : 'none';
        const rowEl = document.querySelector(`tr[data-fi="${Number(fi)}"][data-ri="${Number(ri)}"]`);
        const isExpanded = rowEl ? rowEl.classList.contains('row-expanded') : false;
        const lbl = expandItem.querySelector('span');
        if (lbl) lbl.textContent = isExpanded ? (t('mdbBtnCollapseRow') || 'Collapse Row') : (t('mdbBtnExpandRow') || 'Expand Row');
      }

      menu.classList.remove('hidden');
      menu.style.visibility = 'hidden';
      menu.style.left = '0px';
      menu.style.top = '0px';

      const menuWidth = menu.offsetWidth || 185;
      const menuHeight = menu.offsetHeight || 145;

      const pad = 10;
      let posX = x;
      let posY = y;

      if (posX + menuWidth > window.innerWidth - pad) {
        posX = Math.max(pad, window.innerWidth - menuWidth - pad);
      }
      if (posY + menuHeight > window.innerHeight - pad) {
        posY = Math.max(pad, window.innerHeight - menuHeight - pad);
      }

      menu.style.left = `${posX}px`;
      menu.style.top = `${posY}px`;
      menu.style.visibility = 'visible';
    }

    function closeRowContextMenu() {
      const menu = $('row-context-menu');
      if (menu) {
        menu.classList.add('hidden');
        menu.style.visibility = 'hidden';
      }
      _rcmTarget = null;
    }

    function initRowContextMenu() {
      const menu = $('row-context-menu');
      if (!menu || menu._initDone) return;
      menu._initDone = true;

      $('rcm-edit')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (_rcmTarget) {
          const { fi, ri } = _rcmTarget;
          closeRowContextMenu();
          openEdit(fi, ri);
        }
      });

      $('rcm-speak')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (_rcmTarget) {
          const { fi, ri } = _rcmTarget;
          closeRowContextMenu();
          mdbSpeakRow(fi, ri);
        }
      });

      $('rcm-translate')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (!_rcmTarget || !window.TranslateModal || typeof window.TranslateModal.open !== 'function') return;
        const { fi, ri, fieldKey } = _rcmTarget;
        closeRowContextMenu();
        const file = S.files && S.files[fi];
        const rec = file && file.records && file.records[ri];
        if (!rec) return;
        const primaryKeys = [fieldKey, 'word', 'term', 'sentence', 'question', 'title', 'name', 'english', 'french'].filter(Boolean);
        let targetKey = primaryKeys.find((k) => rec[k] !== undefined && rec[k] !== null && String(rec[k]).trim() !== '');
        if (!targetKey) targetKey = Object.keys(rec).find((k) => typeof rec[k] === 'string' && rec[k].trim() !== '' && k !== 'id' && k !== 'uuid');
        const text = targetKey ? String(rec[targetKey]).trim() : '';
        const _t = (k, fb) => (window.i18n && typeof window.i18n.t === 'function' && window.i18n.t(k) !== k) ? window.i18n.t(k) : fb;
        window.TranslateModal.open({
          text,
          title: _t('trBtnLabel', 'Translate'),
          actions: [
            {
              id: 'mdb-replace-field',
              label: _t('trReplaceField', 'Replace Field'),
              icon: '../assets/icons/edit-word.svg',
              onClick: async function (translated, _meta, closeFn) {
                if (targetKey) {
                  rec[targetKey] = translated;
                  await saveFile(fi);
                  if (typeof renderAll === 'function') renderAll();
                }
                if (typeof closeFn === 'function') closeFn();
              }
            },
            {
              id: 'mdb-duplicate-row',
              label: _t('trDuplicateRow', 'Duplicate Row'),
              icon: '../assets/icons/duplicate.svg',
              className: 'cmt-tr-btn-green',
              onClick: async function (translated, _meta, closeFn) {
                const clone = Object.assign({}, rec);
                delete clone.id;
                delete clone.uuid;
                if (targetKey) clone[targetKey] = translated;
                if (typeof ensureRecordId === 'function') ensureRecordId(S.typeKey, clone, null);
                file.records.splice(ri + 1, 0, clone);
                await saveFile(fi);
                if (typeof renderAll === 'function') renderAll();
                if (typeof closeFn === 'function') closeFn();
              }
            }
          ]
        });
      });

      $('rcm-toggle-expand')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (_rcmTarget) {
          const { fi, ri } = _rcmTarget;
          closeRowContextMenu();
          const rowEl = document.querySelector(`tr[data-fi="${fi}"][data-ri="${ri}"]`);
          if (rowEl) rowEl.classList.toggle('row-expanded');
        }
      });

      $('rcm-word-usage')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (_rcmTarget) {
          const { fi, ri } = _rcmTarget;
          closeRowContextMenu();
          openWordReverseLookup(fi, ri);
        }
      });

      $('rcm-link')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (_rcmTarget) {
          const { fi, ri } = _rcmTarget;
          closeRowContextMenu();
          openRecordTagLinkModal(fi, ri);
        }
      });

      $('rcm-autofill-db')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (_rcmTarget) {
          const { fi, ri } = _rcmTarget;
          closeRowContextMenu();
          triggerRecordAutofillDb(fi, ri);
        }
      });

      $('rcm-autofill')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (_rcmTarget) {
          const { fi, ri } = _rcmTarget;
          closeRowContextMenu();
          triggerRecordAutofill(fi, ri);
        }
      });

      $('rcm-ai-autofill-cell')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (_rcmTarget && _rcmTarget.fieldKey) {
          const { fi, ri, fieldKey, td } = _rcmTarget;
          closeRowContextMenu();
          if (window.MdbAi && typeof window.MdbAi.triggerCellAiAutofill === 'function') {
            window.MdbAi.triggerCellAiAutofill(fi, ri, fieldKey, td);
          }
        }
      });

      $('rcm-copy')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (_rcmTarget) {
          const { fi, ri } = _rcmTarget;
          closeRowContextMenu();
          openCopyToModal(fi, ri);
        }
      });

      $('rcm-duplicate')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (_rcmTarget) {
          const { fi, ri } = _rcmTarget;
          closeRowContextMenu();
          duplicateRecord(fi, ri);
        }
      });

      $('rcm-delete')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (_rcmTarget) {
          const { fi, ri } = _rcmTarget;
          closeRowContextMenu();
          confirmDel(fi, ri);
        }
      });

      document.addEventListener('contextmenu', (e) => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') {
          closeRowContextMenu();
          closeFilePillContextMenu();
          return;
        }

        const pillEl = e.target.closest('.file-pill[data-mdb-fi]');
        if (pillEl && pillEl.dataset.mdbFi !== undefined) {
          e.preventDefault();
          e.stopPropagation();
          closeRowContextMenu();
          openFilePillContextMenu(e.clientX, e.clientY, pillEl.dataset.mdbFi);
          return;
        }
        closeFilePillContextMenu();

        const rowEl = e.target.closest('tr[data-fi], .chip[data-fi]');
        if (rowEl && rowEl.dataset.fi !== undefined && rowEl.dataset.ri !== undefined) {
          e.preventDefault();
          e.stopPropagation();
          const cellEl = e.target.closest('td.cell-editable');
          const cellInfo = (cellEl && rowEl.contains(cellEl) && cellEl.dataset.key)
            ? { fieldKey: cellEl.dataset.key, td: cellEl }
            : null;
          openRowContextMenu(e.clientX, e.clientY, rowEl.dataset.fi, rowEl.dataset.ri, cellInfo);
        } else {
          closeRowContextMenu();
        }
      });

      document.addEventListener('click', (e) => {
        if (!menu.contains(e.target)) {
          closeRowContextMenu();
        }
      });

      window.addEventListener('scroll', closeRowContextMenu, true);
      window.addEventListener('resize', closeRowContextMenu);
    }

    let _fpcmTargetFi = null;

    async function selectAllRecordsInFile(fi) {
      const file = S.files[fi];
      if (!file || file.status === 'error') return false;
      if (file.status === 'pending') {
        const def = getTypeDef(S.typeKey);
        await loadFileContent(fi, def);
        S.schema = buildSchema(getAllRecords());
      }
      if (!S.filters['_srcMulti']) S.filters['_srcMulti'] = new Set();
      if (S.filters['_srcMulti'].size > 0 && !S.filters['_srcMulti'].has(file.name)) {
        S.filters['_srcMulti'].add(file.name);
      }
      S.batchSel.clear();
      (file.records || []).forEach((_, ri) => S.batchSel.add(batchKey(fi, ri)));
      renderFilePills();
      renderFilterBar();
      updateBatchUI();
      renderTable();
      return (file.records && file.records.length > 0);
    }

    function openFilePillContextMenu(x, y, fi) {
      const menu = $('file-pill-context-menu');
      if (!menu) return;
      const idx = Number(fi);
      const file = S.files[idx];
      if (!file) return;
      _fpcmTargetFi = idx;

      const isLoaded = file.status === 'loaded';
      const anyLoaded = S.files.some(f => f.status === 'loaded');
      const canBatch = typeof isBatchSupported === 'function' && isBatchSupported() && file.status !== 'error';
      const isWordbanks = S.typeKey === 'wordbanks';
      const hasSel = S.batchSel && S.batchSel.size > 0;
      const autofillEnabled = !(window.DevFeatures && typeof window.DevFeatures.isEnabled === 'function') || window.DevFeatures.isEnabled('aiBatchAutofill');

      const setVis = (id, show) => {
        const el = $(id);
        if (el) el.style.display = show ? '' : 'none';
      };

      setVis('fpcm-download', isLoaded);
      setVis('fpcm-delete', file.status !== 'loading');

      setVis('fpcm-batch-sep', canBatch);
      setVis('fpcm-batch-hd', canBatch);
      setVis('fpcm-batch-select', canBatch);
      setVis('fpcm-batch-clear', canBatch && hasSel);
      setVis('fpcm-batch-edit', canBatch);
      setVis('fpcm-batch-copy', canBatch);
      setVis('fpcm-batch-autofill', canBatch && autofillEnabled);

      setVis('fpcm-data-sep', true);
      setVis('fpcm-data-hd', true);
      setVis('fpcm-add-col', true);
      setVis('fpcm-verify', true);
      setVis('fpcm-dedup', anyLoaded);
      setVis('fpcm-assign-ids', anyLoaded && typeof supportsRecordId === 'function' && supportsRecordId(S.typeKey));
      setVis('fpcm-root-families', anyLoaded && isWordbanks);
      setVis('fpcm-consolidate', anyLoaded && isWordbanks);
      setVis('fpcm-lex-scan', anyLoaded && isWordbanks);

      const pinLbl = $('fpcm-pin-label');
      if (pinLbl && window.MdbCatalogMeta && S.typeKey) {
        const fm = window.MdbCatalogMeta.getFileMeta(S.typeKey, file.name);
        pinLbl.textContent = fm.pinned ? (t('mdbCtxUnpin') || 'Unpin') : (t('mdbCtxPin') || 'Pin');
      }

      menu.classList.remove('hidden');
      menu.style.visibility = 'hidden';
      menu.style.left = '0px';
      menu.style.top = '0px';

      const menuWidth = menu.offsetWidth || 195;
      const menuHeight = menu.offsetHeight || 220;
      const pad = 10;
      let posX = x;
      let posY = y;
      if (posX + menuWidth > window.innerWidth - pad) posX = Math.max(pad, window.innerWidth - menuWidth - pad);
      if (posY + menuHeight > window.innerHeight - pad) posY = Math.max(pad, window.innerHeight - menuHeight - pad);

      menu.style.left = `${posX}px`;
      menu.style.top = `${posY}px`;
      menu.style.visibility = 'visible';
    }

    function closeFilePillContextMenu() {
      const menu = $('file-pill-context-menu');
      if (menu) {
        menu.classList.add('hidden');
        menu.style.visibility = 'hidden';
      }
      _fpcmTargetFi = null;
    }

    function initFilePillContextMenu() {
      const menu = $('file-pill-context-menu');
      if (!menu || menu._initDone) return;
      menu._initDone = true;

      $('fpcm-meta')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (_fpcmTargetFi !== null) {
          const fi = _fpcmTargetFi;
          closeFilePillContextMenu();
          if (window.MdbFoldersUI && typeof window.MdbFoldersUI.openFileMetaModal === 'function') {
            window.MdbFoldersUI.openFileMetaModal(fi);
          }
        }
      });

      $('fpcm-pin')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (_fpcmTargetFi !== null) {
          const fi = _fpcmTargetFi;
          closeFilePillContextMenu();
          if (window.MdbFoldersUI && typeof window.MdbFoldersUI.togglePin === 'function') {
            window.MdbFoldersUI.togglePin(fi);
          }
        }
      });

      $('fpcm-rename')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (_fpcmTargetFi !== null) {
          const fi = _fpcmTargetFi;
          closeFilePillContextMenu();
          renameDBFile(fi);
        }
      });

      $('fpcm-download')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (_fpcmTargetFi !== null) {
          const fi = _fpcmTargetFi;
          closeFilePillContextMenu();
          downloadFile(fi);
        }
      });

      $('fpcm-batch-select')?.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (_fpcmTargetFi !== null) {
          const fi = _fpcmTargetFi;
          closeFilePillContextMenu();
          await selectAllRecordsInFile(fi);
        }
      });

      $('fpcm-batch-clear')?.addEventListener('click', (e) => {
        e.stopPropagation();
        closeFilePillContextMenu();
        batchClearSelection();
      });

      $('fpcm-batch-edit')?.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (_fpcmTargetFi !== null) {
          const fi = _fpcmTargetFi;
          closeFilePillContextMenu();
          const hasRecords = await selectAllRecordsInFile(fi);
          if (hasRecords) {
            const bg = $('batch-edit-bg');
            if (bg && bg.classList.contains('hidden')) toggleBatchPanel();
          }
        }
      });

      $('fpcm-batch-copy')?.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (_fpcmTargetFi !== null) {
          const fi = _fpcmTargetFi;
          closeFilePillContextMenu();
          const hasRecords = await selectAllRecordsInFile(fi);
          if (hasRecords) openBatchCopyToModal();
        }
      });

      $('fpcm-batch-autofill')?.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (_fpcmTargetFi !== null) {
          const fi = _fpcmTargetFi;
          closeFilePillContextMenu();
          const hasRecords = await selectAllRecordsInFile(fi);
          if (hasRecords && typeof openBatchAutofillModal === 'function') openBatchAutofillModal();
        }
      });

      $('fpcm-add-col')?.addEventListener('click', (e) => {
        e.stopPropagation();
        closeFilePillContextMenu();
        if (typeof openAddColumnModal === 'function') openAddColumnModal();
      });

      $('fpcm-verify')?.addEventListener('click', (e) => {
        e.stopPropagation();
        closeFilePillContextMenu();
        if (typeof window.openDatabaseVerifierModal === 'function') window.openDatabaseVerifierModal('issues');
        else if (typeof window.openSchemaVerifierModal === 'function') window.openSchemaVerifierModal('loaded');
      });

      $('fpcm-dedup')?.addEventListener('click', (e) => {
        e.stopPropagation();
        closeFilePillContextMenu();
        if (typeof deduplicateRecords === 'function') deduplicateRecords();
      });

      $('fpcm-assign-ids')?.addEventListener('click', (e) => {
        e.stopPropagation();
        closeFilePillContextMenu();
        if (typeof window.assignMissingIds === 'function') window.assignMissingIds();
      });

      $('fpcm-root-families')?.addEventListener('click', (e) => {
        e.stopPropagation();
        closeFilePillContextMenu();
        if (window.MdbRootMerge && typeof window.MdbRootMerge.openRootFamilyScanner === 'function') {
          window.MdbRootMerge.openRootFamilyScanner();
        }
      });

      $('fpcm-consolidate')?.addEventListener('click', (e) => {
        e.stopPropagation();
        closeFilePillContextMenu();
        if (window.MdbConsolidateModal && typeof window.MdbConsolidateModal.open === 'function') {
          window.MdbConsolidateModal.open();
        }
      });

      $('fpcm-lex-scan')?.addEventListener('click', (e) => {
        e.stopPropagation();
        closeFilePillContextMenu();
        if (window.MdbLexicalGraph && typeof window.MdbLexicalGraph.openModal === 'function') {
          window.MdbLexicalGraph.openModal();
        }
      });

      $('fpcm-delete')?.addEventListener('click', (e) => {
        e.stopPropagation();
        if (_fpcmTargetFi !== null) {
          const fi = _fpcmTargetFi;
          closeFilePillContextMenu();
          deleteDBFile(fi);
        }
      });

      document.addEventListener('click', (e) => {
        if (!menu.contains(e.target)) closeFilePillContextMenu();
      });
      window.addEventListener('scroll', closeFilePillContextMenu, true);
      window.addEventListener('resize', closeFilePillContextMenu);
    }

    function updateCount(shown) {
      const total = getAllRecords().length;
      const pending = S.files.filter(f => f.status === 'pending' || f.status === 'loading').length;
      const el = $('rec-count');
      const suffix = pending ? tFmt('mdbLoadingCount', { n: pending }) : '';
      const countText = shown === total
        ? (total === 1 ? t('mdbRecord1') : tFmt('mdbRecordN', { n: total }))
        : tFmt('mdbShowingFiltered', { shown, total });
      el.textContent = countText + suffix;
    }

    function toggleViewMode() {
      S.viewMode = S.viewMode === 'chips' ? 'table' : 'chips';
      S.page = 0;
      renderTable();
    }

    function updateViewToggleBtn() {
      const btn = $('view-toggle-btn');
      if (!btn) return;
      if (!S.typeKey) { btn.style.display = 'none'; return; }
      btn.style.display = '';
      const iconName = S.viewMode === 'chips' ? 'table.svg' : 'compact.svg';
      const label = S.viewMode === 'chips' ? t('mdbViewTable') : t('mdbViewChips');
      btn.innerHTML = `<img src="../assets/icons/${iconName}" class="btn-icon" alt="" /> ${label}`;
    }

    async function duplicateRecord(fi, ri) {
      const file = S.files[fi];
      if (!file || !file.records[ri]) return;
      const original = file.records[ri];
      const clone = JSON.parse(JSON.stringify(original));
      if (clone.id) {
        clone.id = 'phase-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
      }
      if (clone.title) {
        clone.title = clone.title + ' (Copy)';
      } else if (clone.word) {
        clone.word = clone.word + ' (copy)';
      } else if (clone.name) {
        clone.name = clone.name + ' (Copy)';
      } else if (clone.label) {
        clone.label = clone.label + ' (Copy)';
        if (clone.key) clone.key = clone.key + '-copy';
      } else if (clone.type) {
        clone.type = clone.type + ' (Copy)';
      }
      file.records.splice(ri + 1, 0, clone);
      await saveFile(fi);
      renderTable();
      if (typeof showToast === 'function') showToast(t('mdbRecordDuplicated') || 'Record duplicated');
    }

    // ─────────────────────────────────────────────────────────────────────
    // COPY TO FILE
    // ─────────────────────────────────────────────────────────────────────
    let _copyModalCtx = null;

    function getEntryDisplayLabel(rec) {
      if (!rec) return '';
      if (rec.word) return rec.word;
      if (rec.title) return rec.title;
      if (rec.name) return rec.name;
      if (rec.label) return rec.label;
      if (rec.type) return rec.type;
      if (rec.term) return rec.term;
      if (rec.question) return rec.question;
      if (rec.code) return rec.code + (rec.title ? ` - ${rec.title}` : '');
      const firstVal = Object.values(rec).find(v => typeof v === 'string' && v.trim());
      return firstVal || 'Record';
    }

    function openCopyToModal(fi, ri) {
      const sourceFile = S.files[fi];
      if (!sourceFile || !sourceFile.records[ri]) return;
      const rec = sourceFile.records[ri];
      _copyModalCtx = {
        mode: 'single',
        fi,
        ri,
        rec,
        records: [rec],
        sourceName: sourceFile.name
      };

      const titleEl = $('copy-modal-title');
      if (titleEl) titleEl.textContent = t('mdbCopyModalTitle');

      const previewEl = $('copy-entry-preview');
      if (previewEl) {
        const lbl = getEntryDisplayLabel(rec);
        previewEl.innerHTML = `<div style="font-weight:700;font-size:0.9rem;">${esc(lbl)}</div><div style="font-size:0.75rem;color:#64748b;margin-top:2px;">${t('mdbColSource')}: <code>${esc(sourceFile.name)}</code></div>`;
      }

      populateCopyTargetOptions(fi);
      $('copy-move-check').checked = false;
      $('copy-modal-bg').classList.remove('hidden');
    }

    function openBatchCopyToModal() {
      const selectedKeys = [...S.batchSel];
      if (!selectedKeys.length) return;

      const items = [];
      for (const bk of selectedKeys) {
        const [fi, ri] = bk.split(':').map(Number);
        if (S.files[fi] && S.files[fi].records[ri]) {
          items.push({ fi, ri, rec: S.files[fi].records[ri], file: S.files[fi] });
        }
      }
      if (!items.length) return;

      _copyModalCtx = {
        mode: 'batch',
        items,
        records: items.map(i => i.rec),
        sourceName: items.length === 1 ? items[0].file.name : `${items.length} items`
      };

      const titleEl = $('copy-modal-title');
      if (titleEl) titleEl.textContent = t('mdbCopyModalTitle');

      const previewEl = $('copy-entry-preview');
      if (previewEl) {
        previewEl.innerHTML = `<div style="font-weight:700;font-size:0.9rem;">${tFmt('mdbNSelected', { n: items.length })}</div>`;
      }

      populateCopyTargetOptions(-1);
      $('copy-move-check').checked = false;
      $('copy-modal-bg').classList.remove('hidden');
    }

    function openCopyToModalFromEdit() {
      if (S.editFI != null && S.editRI != null) {
        openCopyToModal(S.editFI, S.editRI);
      }
    }

    function populateCopyTargetOptions(excludeFi) {
      const select = $('copy-target-select');
      select.innerHTML = '';

      const otherFiles = S.files.filter((f, idx) => idx !== excludeFi);
      otherFiles.forEach(f => {
        const opt = document.createElement('option');
        opt.value = f.name;
        opt.textContent = f.name + (f.status === 'loaded' ? ` (${f.records.length} records)` : ` (${t('mdbStatusPending') || 'pending'})`);
        select.appendChild(opt);
      });

      const newOpt = document.createElement('option');
      newOpt.value = '__new__';
      newOpt.textContent = t('mdbCopyCreateNewFile');
      select.appendChild(newOpt);

      if (otherFiles.length > 0) {
        select.value = otherFiles[0].name;
        $('copy-new-file-group').classList.add('hidden');
      } else {
        select.value = '__new__';
        $('copy-new-file-group').classList.remove('hidden');
        $('copy-new-file-input').value = '';
      }
    }

    function handleCopyTargetChange() {
      const select = $('copy-target-select');
      const isNew = select.value === '__new__';
      const newGroup = $('copy-new-file-group');
      if (isNew) {
        newGroup.classList.remove('hidden');
        const input = $('copy-new-file-input');
        if (!input.value) {
          input.value = `custom-${S.typeKey}-${Date.now().toString(36)}.js`;
        }
        input.focus();
      } else {
        newGroup.classList.add('hidden');
      }
    }

    function closeCopyModal() {
      $('copy-modal-bg').classList.add('hidden');
      _copyModalCtx = null;
    }

    async function submitCopyModal() {
      if (!_copyModalCtx) return;
      const targetVal = $('copy-target-select').value;
      const isMove = $('copy-move-check').checked;
      const def = getTypeDef(S.typeKey);

      let targetFile = null;
      let targetFi = -1;

      if (targetVal === '__new__') {
        let rawName = $('copy-new-file-input').value.trim();
        if (!rawName) {
          showToast('Please enter a new file name', true);
          return;
        }
        rawName = rawName.replace(/\.json$/i, '');
        if (!rawName.endsWith('.js')) {
          rawName += '.js';
        }
        const exists = S.files.find(f => f.name.toLowerCase() === rawName.toLowerCase());
        if (exists) {
          showToast('A file with this name already exists', true);
          return;
        }
        targetFile = {
          name: rawName,
          varName: VAR_NAME_DEFAULTS[S.typeKey] || 'DATA',
          records: [],
          status: 'loaded',
          size: 0
        };
        S.files.push(targetFile);
        targetFi = S.files.length - 1;
      } else {
        targetFi = S.files.findIndex(f => f.name === targetVal);
        if (targetFi === -1) {
          showToast('Target file not found', true);
          return;
        }
        targetFile = S.files[targetFi];
        if (targetFile.status === 'pending') {
          await loadFileContent(targetFi, def);
        }
      }

      const recordsToCopy = _copyModalCtx.records || [];
      if (!recordsToCopy.length) {
        closeCopyModal();
        return;
      }

      // Clone records and ensure unique IDs if needed
      const clonedList = recordsToCopy.map(original => {
        const clone = JSON.parse(JSON.stringify(original));
        delete clone._fi;
        delete clone._ri;
        delete clone._src;

        if (clone.id) {
          const existsId = targetFile.records.some(r => r.id === clone.id);
          if (existsId) {
            clone.id = S.typeKey + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
          }
        }
        return clone;
      });

      targetFile.records.push(...clonedList);
      const savedOk = await saveFile(targetFi);
      if (!savedOk) {
        // Rollback targetFile addition if save failed
        targetFile.records.splice(targetFile.records.length - clonedList.length, clonedList.length);
        return;
      }

      // If Move was requested, remove from source file(s)
      if (isMove) {
        if (_copyModalCtx.mode === 'single') {
          const srcFi = _copyModalCtx.fi;
          const srcRi = _copyModalCtx.ri;
          if (S.files[srcFi] && S.files[srcFi].records[srcRi]) {
            S.files[srcFi].records.splice(srcRi, 1);
            await saveFile(srcFi);
          }
        } else if (_copyModalCtx.mode === 'batch') {
          const byFi = new Map();
          _copyModalCtx.items.forEach(item => {
            if (!byFi.has(item.fi)) byFi.set(item.fi, []);
            byFi.get(item.fi).push(item.ri);
          });
          for (const [srcFi, riList] of byFi.entries()) {
            if (!S.files[srcFi]) continue;
            riList.sort((a, b) => b - a);
            riList.forEach(idx => {
              S.files[srcFi].records.splice(idx, 1);
            });
            await saveFile(srcFi);
          }
          S.batchSel.clear();
          closeBatchPanel();
        }
      }

      closeCopyModal();

      if (S.editMode === 'edit') {
        closeEdit({ skipFlush: true });
      }

      const toastKey = isMove
        ? (_copyModalCtx.mode === 'batch' ? 'mdbBatchMoveSuccess' : 'mdbMoveSuccess')
        : (_copyModalCtx.mode === 'batch' ? 'mdbBatchCopySuccess' : 'mdbCopySuccess');

      const msg = tFmt(toastKey, { file: targetFile.name, count: clonedList.length });
      showToast(msg);

      renderFilePills();
      renderTable();
    }

    async function deduplicateRecords() {
      const loaded = S.files.filter(f => f.status === 'loaded');
      if (!loaded.length) { showToast(t('mdbAlertNoFilesLoaded')); return; }

      let totalRemoved = 0;
      const toSave = [];
      for (const [fi, file] of S.files.entries()) {
        if (file.status !== 'loaded') continue;
        const seen = new Set();
        const deduped = [];
        for (const rec of file.records) {
          const key = JSON.stringify(
            Object.keys(rec).sort().reduce((o, k) => { o[k] = rec[k]; return o; }, {})
          );
          if (!seen.has(key)) { seen.add(key); deduped.push(rec); }
        }
        const removed = file.records.length - deduped.length;
        if (removed > 0) { totalRemoved += removed; toSave.push({ fi, file, deduped }); }
      }

      if (!totalRemoved) { showToast(t('mdbAlertNoDupes')); return; }

      const dedupMsg = tFmt('mdbConfirmDedup', {
        n: totalRemoved,
        entry: totalRemoved === 1 ? t('mdbEntry') : t('mdbEntries'),
        m: toSave.length,
        file: toSave.length === 1 ? t('mdbDupeFile') : t('mdbDupeFiles'),
      });
      if (!await showConfirm(dedupMsg)) return;

      for (const { fi, file, deduped } of toSave) {
        file.records = deduped;
        if (!await saveFile(fi)) return;
      }
      S.schema = buildSchema(getAllRecords());
      renderAll();
    }

    async function assignMissingIds() {
      if (!supportsRecordId(S.typeKey)) {
        showToast(t('mdbAssignIdsUnsupported', 'This database type does not use record IDs.'), true);
        return;
      }
      const loadedFiles = S.files
        .map((file, fi) => ({ file, fi }))
        .filter(({ file }) => file && file.status === 'loaded' && Array.isArray(file.records));
      if (!loadedFiles.length) return;

      const usedIds = new Set();
      let totalMissing = 0;
      const toSave = [];

      for (const { file, fi } of loadedFiles) {
        let missingInFile = 0;
        for (let ri = 0; ri < file.records.length; ri++) {
          const rec = file.records[ri];
          if (!rec || typeof rec !== 'object') continue;
          const existing = String(rec.id || '').trim();
          if (existing) {
            usedIds.add(existing);
          } else {
            missingInFile++;
          }
        }
        if (missingInFile > 0) {
          totalMissing += missingInFile;
          toSave.push({ file, fi, missingInFile });
        }
      }

      if (!totalMissing) {
        showToast(t('mdbAssignIdsNone', 'All records in the loaded files already have IDs.'));
        return;
      }

      const confirmMsg = tFmt('mdbAssignIdsConfirm', {
        n: totalMissing,
        entry: totalMissing === 1 ? t('mdbEntry') : t('mdbEntries'),
        m: toSave.length,
        file: toSave.length === 1 ? t('mdbDupeFile') : t('mdbDupeFiles'),
      });
      if (!await showConfirm(confirmMsg)) return;

      let assignedCount = 0;
      for (const { file, fi } of toSave) {
        for (let ri = 0; ri < file.records.length; ri++) {
          const rec = file.records[ri];
          if (!rec || typeof rec !== 'object') continue;
          if (!String(rec.id || '').trim()) {
            ensureRecordId(S.typeKey, rec, null, usedIds);
            indexRecord(rec);
            assignedCount++;
          }
        }
        if (!await saveFile(fi)) return;
      }

      S.schema = buildSchema(getAllRecords());
      renderAll();
      showToast(tFmt('mdbAssignIdsDone', {
        n: assignedCount,
        m: toSave.length,
      }));
    }
    window.assignMissingIds = assignMissingIds;

    function getChipFields() {
      const strFields = S.schema.filter(f => f.type === 'string' || f.type === 'number');
      const PRIMARY = ['word', 'term', 'expression', 'sentence', 'english', 'target', 'question', 'type', 'label'];
      const SECONDARY = ['translation', 'meaning', 'answer', 'french', 'german', 'italian', 'native', 'definition', 'l1', 'key'];
      const primary = strFields.find(f => PRIMARY.includes(f.key.toLowerCase())) || strFields[0];
      const secondary = strFields.find(f => f !== primary && SECONDARY.includes(f.key.toLowerCase()))
        || strFields.find(f => f !== primary);
      return { primary, secondary };
    }

    function renderChips(rows) {
      const container = $('chips-container');
      if (S.typeKey === 'chips') {
        const sectionsMap = new Map();
        rows.forEach(row => {
          const secName = String(row.section || t('gsSectionGeneral', 'General Observations')).trim() || t('gsSectionGeneral', 'General Observations');
          if (!sectionsMap.has(secName)) {
            sectionsMap.set(secName, []);
          }
          sectionsMap.get(secName).push(row);
        });

        const htmlSections = [];
        sectionsMap.forEach((secRows, secName) => {
          const firstWithColor = secRows.find(r => r.color);
          const secLower = secName.toLowerCase();
          let secColor = firstWithColor?.color || '';
          if (!secColor) {
            if (secLower.includes('good') || secLower.includes('fort') || secLower.includes('strength')) secColor = '#16a34a';
            else if (secLower.includes('remedy') || secLower.includes('improv') || secLower.includes('faible')) secColor = '#dc2626';
            else if (secLower.includes('action') || secLower.includes('plan') || secLower.includes('next')) secColor = '#d97706';
            else secColor = '#0284c7';
          }
          const totalChips = secRows.reduce((acc, r) => acc + (Array.isArray(r.items) ? r.items.length : 0), 0);

          const cardsHtml = secRows.map(row => {
            const catName = row.type || 'Category';
            const items = Array.isArray(row.items) ? row.items : [];
            const bk = batchKey(row._fi, row._ri);
            const isSel = S.batchSel.has(bk);
            const itemTags = items.map(it => {
              const rawStr = String(it || '').trim();
              const m = rawStr.match(/^(.*?)\s*\[([^\[\]]+)\]\s*$/);
              const label = (m && m[1].trim())
                ? `${esc(m[1].trim())} <span style="opacity:0.65;font-weight:700;">[${esc(m[2].trim())}]</span>`
                : esc(rawStr);
              return `<span class="tag" style="background:#f8fafc;color:#1e293b;border:1.5px solid ${secColor}40;font-size:0.75rem;padding:2px 7px;border-radius:12px;margin:2px;">${label}</span>`;
            }).join('');
            return `<div class="chip${isSel ? ' chip-selected' : ''}" data-fi="${row._fi}" data-ri="${row._ri}" style="width:100%;flex-direction:column;align-items:flex-start;padding:12px 14px;gap:8px;border:2px solid #333;box-shadow:2px 2px 0 #555;border-radius:8px;">
              <div style="display:flex;align-items:center;width:100%;justify-content:space-between;gap:8px;">
                <div style="display:flex;align-items:center;gap:8px;">
                  <label class="chip-check" data-mdb-stop="1"><input type="checkbox" data-batch-key="${esc(bk)}" ${isSel ? 'checked' : ''} data-mdb-change="batch-select" data-mdb-fi="${row._fi}" data-mdb-ri="${row._ri}"></label>
                  <div class="chip-body" data-mdb-action="open-edit" data-mdb-fi="${row._fi}" data-mdb-ri="${row._ri}" style="display:flex;align-items:center;gap:8px;cursor:pointer;padding:0;">
                    <span style="font-weight:800;font-size:0.95rem;color:#0f172a;">${esc(catName)}</span>
                    <span class="tag-more" style="background:${secColor}15;color:${secColor};border:1px solid ${secColor}40;font-weight:700;">${items.length} ${items.length === 1 ? 'chip' : 'chips'}</span>
                  </div>
                </div>
                <div style="display:flex;gap:4px;margin-left:auto;">
                  <button class="chip-del" data-mdb-action="open-tag-link" data-mdb-fi="${row._fi}" data-mdb-ri="${row._ri}" title="Links &amp; Tags"><img src="../assets/icons/links.svg" class="btn-icon btn-icon-xs" alt="" /></button>
                  <button class="chip-del" data-mdb-action="copy-to" data-mdb-fi="${row._fi}" data-mdb-ri="${row._ri}" title="${t('mdbBtnCopyToFile')}"><img src="../assets/icons/copy.svg" class="btn-icon btn-icon-xs" alt="" /></button>
                  <button class="chip-del" data-mdb-action="confirm-del" data-mdb-fi="${row._fi}" data-mdb-ri="${row._ri}" title="${t('mdbTitleDelete')}"><img src="../assets/icons/close.svg" class="btn-icon btn-icon-xs" alt="" /></button>
                </div>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:4px;width:100%;cursor:pointer;" data-mdb-action="open-edit" data-mdb-fi="${row._fi}" data-mdb-ri="${row._ri}">
                ${itemTags || '<span style="color:#94a3b8;font-size:0.78rem;font-style:italic;">No chips in this category yet. Click to add.</span>'}
              </div>
            </div>`;
          }).join('');

          htmlSections.push(`<div class="mdb-chip-section-block" style="border-left:5px solid ${secColor};">
            <div class="mdb-chip-section-header">
              <div class="mdb-chip-section-title-wrap">
                <span class="mdb-chip-section-dot" style="background:${secColor};"></span>
                <span class="mdb-chip-section-title">${esc(secName)}</span>
                <span class="mdb-chip-section-badge">${secRows.length} ${secRows.length === 1 ? 'category' : 'categories'} • ${totalChips} ${totalChips === 1 ? 'chip' : 'chips'}</span>
              </div>
            </div>
            <div class="mdb-chip-cards-grid">
              ${cardsHtml}
            </div>
          </div>`);
        });

        container.innerHTML = htmlSections.join('');
        return;
      }
      const { primary, secondary } = getChipFields();
      if (!primary) {
        container.innerHTML = '<div style="padding:20px;color:#bbb;font-size:0.85rem">No displayable fields detected.</div>';
        return;
      }
      const isBatchMode = isBatchSupported();
      container.innerHTML = rows.map(row => {
        const main = String(row[primary.key] ?? '');
        const sub = secondary ? String(row[secondary.key] ?? '') : '';
        const chipPic = (S.typeKey === 'wordbanks' && row.picture) ? String(row.picture).trim() : '';
        const bk = batchKey(row._fi, row._ri);
        const isSel = S.batchSel.has(bk);
        return `<div class="chip${isSel ? ' chip-selected' : ''}" data-fi="${row._fi}" data-ri="${row._ri}">
      ${isBatchMode ? `<label class="chip-check" data-mdb-stop="1"><input type="checkbox" data-batch-key="${esc(bk)}" ${isSel ? 'checked' : ''} data-mdb-change="batch-select" data-mdb-fi="${row._fi}" data-mdb-ri="${row._ri}"></label>` : ''}
      <div class="chip-body" data-mdb-action="open-edit" data-mdb-fi="${row._fi}" data-mdb-ri="${row._ri}">
        ${chipPic ? `<img src="${esc(chipPic)}" class="mdb-chip-pic-thumb" alt="" loading="lazy" />` : ''}
        <span class="chip-main">${esc(main) || '<span style="color:#bbb">—</span>'}</span>
        ${sub ? `<span class="chip-sep">·</span><span class="chip-sub" title="${esc(sub)}">${esc(sub)}</span>` : ''}
      </div>
      <button class="chip-del" data-mdb-action="open-tag-link" data-mdb-fi="${row._fi}" data-mdb-ri="${row._ri}" title="Links &amp; Tags"><img src="../assets/icons/links.svg" class="btn-icon btn-icon-xs" alt="" /></button>
      <button class="chip-del" data-mdb-action="copy-to" data-mdb-fi="${row._fi}" data-mdb-ri="${row._ri}" title="${t('mdbBtnCopyToFile')}"><img src="../assets/icons/copy.svg" class="btn-icon btn-icon-xs" alt="" /></button>
      <button class="chip-del" data-mdb-action="confirm-del" data-mdb-fi="${row._fi}" data-mdb-ri="${row._ri}" title="${t('mdbTitleDelete')}"><img src="../assets/icons/close.svg" class="btn-icon btn-icon-xs" alt="" /></button>
    </div>`;
      }).join('');
    }

    function setSort(field) {
      S.sortField === field ? (S.sortDir = S.sortDir === 'asc' ? 'desc' : 'asc') : (S.sortField = field, S.sortDir = 'asc');
      S.page = 0;
      renderTable();
    }

    function changePage(delta) {
      const rows = getDisplayRecords();
      const effectiveSize = isFinite(S.pageSize) ? S.pageSize : rows.length;
      const totalPages = Math.ceil(rows.length / effectiveSize) || 1;
      S.page = Math.max(0, Math.min(S.page + delta, totalPages - 1));
      renderTable();
      $('table-wrap').scrollTop = 0;
    }

    function setPageSize(val) {
      S.pageSize = Number(val) || Infinity;
      try { localStorage.setItem('mdb_page_size', String(val)); } catch (_) {}
      S.page = 0;
      renderTable();
      $('table-wrap').scrollTop = 0;
    }

    // ─────────────────────────────────────────────────────────────────────
    // EDIT / ADD MODAL
    // ─────────────────────────────────────────────────────────────────────
    let _mdbEditAutosave = null;
    let _mdbEditClosing = false;

    function _cloneEditRecord(val) {
      try { return JSON.parse(JSON.stringify(val)); } catch (_) { return val; }
    }

    function _setEditModalAutosaveUi(isEdit) {
      const pill = $('mdb-edit-autosave-status');
      const revBtn = $('mdb-edit-revert-btn');
      const cancelBtn = $('edit-cancel-btn');
      const saveBtn = $('edit-save-btn');
      if (pill) pill.classList.toggle('hidden', !isEdit);
      if (revBtn) {
        revBtn.classList.toggle('hidden', !isEdit);
        if (!isEdit) revBtn.disabled = true;
      }
      if (cancelBtn) {
        cancelBtn.textContent = isEdit
          ? (t('ptRulesBtnClose', 'Close') || 'Close')
          : (t('mdbBtnCancel', 'Cancel') || 'Cancel');
      }
      if (saveBtn) saveBtn.classList.toggle('hidden', !!isEdit);
    }

    function _syncEditFooterForAddTab(tab) {
      const isAi = S.editMode === 'add' && tab === 'ai';
      const speakBtn = $('edit-speak-btn');
      if (speakBtn) speakBtn.classList.toggle('hidden', isAi);

      const saveBtn = $('edit-save-btn');
      if (!saveBtn) return;
      if (isAi) {
        const label = t('mdbAiBtnInsert', 'Insert Records into File');
        saveBtn.setAttribute('data-i18n', 'mdbAiBtnInsert');
        saveBtn.innerHTML = `<img src="../assets/icons/save.svg" class="btn-icon" alt="" /> ${esc(label)}`;
        const count = (window.MdbAi && typeof window.MdbAi.getAddModalSelectedCount === 'function')
          ? window.MdbAi.getAddModalSelectedCount()
          : 0;
        saveBtn.disabled = count === 0;
      } else {
        const label = t('mdbBtnSave', 'Save');
        saveBtn.setAttribute('data-i18n', 'mdbBtnSave');
        saveBtn.innerHTML = `<img src="../assets/icons/save.svg" class="btn-icon" alt="" /> ${esc(label)}`;
        saveBtn.disabled = false;
      }
    }

    function _canAutosaveCurrentEdit() {
      if (S.editMode !== 'edit' || S.editFI === null || S.editRI === null) return false;
      const file = S.files[S.editFI];
      if (!file || !file.records || !file.records[S.editRI]) return false;
      const rawEl = $('ff-_raw');
      if (rawEl) {
        try {
          const parsed = JSON.parse(rawEl.value);
          return !!(parsed && typeof parsed === 'object' && !Array.isArray(parsed));
        } catch (_) {
          return false;
        }
      }
      const schema = _activeFormSchema || getMergedFormSchema(file.records[S.editRI]);
      const values = readFormValues(schema);
      if (S.typeKey === 'badgebanks') {
        const icon = String(values.icon || '').trim();
        const label = String(values.label || '').trim();
        if (!icon || icon.length > 8 || !label) return false;
        const key = `${icon}|${label}`.toLowerCase();
        if (file.records.some((r, idx) => idx !== S.editRI && `${r.icon}|${r.label}`.toLowerCase() === key)) return false;
      } else if (S.typeKey === 'modebanks') {
        const name = String(values.name || '').trim();
        const icon = String(values.icon || '').trim();
        if (!name || !icon) return false;
        if (file.records.some((r, idx) => idx !== S.editRI && String(r.name || '').trim().toLowerCase() === name.toLowerCase())) return false;
      } else if (S.typeKey === 'rolebanks') {
        const role = String(values.role || '').trim();
        if (!role) return false;
        if (file.records.some((r, idx) => idx !== S.editRI && String(r.role || '').trim().toLowerCase() === role.toLowerCase())) return false;
      }
      return true;
    }

    function _hydrateEditModalFromRecord(rec, fi) {
      $('edit-body').innerHTML = buildForm(rec, S.schema, fi, false);
      upgradeMdTextareas($('edit-body'));
      if ($('ff-colors')) mdbSyncGradeColorsFromText('ff-colors');
      if (S.typeKey === 'criteria') {
        initCriteriaCompField(rec, 'competenceIds');
      } else if (S.typeKey === 'competences' || S.typeKey === 'descriptors') {
        initCriteriaCompField(rec, 'linkedCompetenceIds');
      }
    }

    function _getMdbEditAutosave() {
      if (_mdbEditAutosave || !window.ModalAutosave) return _mdbEditAutosave;
      _mdbEditAutosave = window.ModalAutosave.create({
        modalEl: 'edit-bg',
        statusEl: 'mdb-edit-autosave-status',
        revertBtn: 'mdb-edit-revert-btn',
        debounceMs: 450,
        isActive: function () {
          const bg = $('edit-bg');
          return !!(bg && !bg.classList.contains('hidden') && S.editMode === 'edit');
        },
        validateFn: _canAutosaveCurrentEdit,
        getSnapshot: function () {
          if (S.editMode !== 'edit' || S.editFI === null || S.editRI === null) return null;
          const file = S.files[S.editFI];
          const rec = file && file.records ? file.records[S.editRI] : null;
          const rawEl = $('ff-_raw');
          const formVal = rawEl ? { __raw: rawEl.value } : readFormValues(_activeFormSchema || getMergedFormSchema(rec || {}));
          return {
            record: _cloneEditRecord(rec),
            form: _cloneEditRecord(formVal),
            compDraft: _cloneEditRecord(_activeFormCompDraft)
          };
        },
        restoreSnapshot: function (snap) {
          if (!snap || S.editMode !== 'edit' || S.editFI === null || S.editRI === null) return;
          const file = S.files[S.editFI];
          if (!file || !file.records) return;
          if (snap.record !== undefined && snap.record !== null) {
            file.records[S.editRI] = _cloneEditRecord(snap.record);
          }
          _activeFormCompDraft = Array.isArray(snap.compDraft) ? _cloneEditRecord(snap.compDraft) : [];
          _hydrateEditModalFromRecord(file.records[S.editRI], S.editFI);
        },
        saveFn: async function (ctx) {
          if (S.editMode !== 'edit' || S.editFI === null || S.editRI === null) return false;
          if (ctx && ctx.isRevert) {
            const fi = S.editFI;
            const ri = S.editRI;
            const file = S.files[fi];
            if (!file || !file.records || !file.records[ri]) return false;
            indexRecord(file.records[ri]);
            if (!await saveFile(fi)) return false;
            if (S.typeKey === 'wordbanks') {
              try {
                const _chan = new BroadcastChannel('cmt_data_sync');
                _chan.postMessage({ file: 'vocab.json', type: 'vocab', action: 'updated', word: file.records[ri]?.word });
              } catch (_) {}
            }
            S.schema = buildSchema(getAllRecords());
            renderTable();
            return true;
          }
          return await submitEdit({ keepOpen: true, silent: true });
        }
      });
      return _mdbEditAutosave;
    }

    function openEdit(fi, ri) {
      S.editMode = 'edit';
      S.editFI = fi;
      S.editRI = ri;
      const rec = S.files[fi].records[ri];
      $('edit-title').textContent = tFmt('mdbEditRecord', { filename: S.files[fi].name });
      const autosave = _getMdbEditAutosave();
      _setEditModalAutosaveUi(true);
      _syncEditFooterForAddTab('edit');
      const copyBtn = $('edit-copy-to-btn');
      if (copyBtn) copyBtn.style.display = '';
      const rootMergeBtn = $('edit-root-merge-btn');
      if (rootMergeBtn) rootMergeBtn.style.display = (S.typeKey === 'wordbanks') ? '' : 'none';
      const linksBtn = $('edit-links-btn');
      if (linksBtn) {
        linksBtn.style.display = '';
        updateEditModalLinksBadge(fi, ri);
      }
      if (autosave) {
        autosave.beginSession({
          isCreate: false,
          hydrate: function () {
            _hydrateEditModalFromRecord(rec, fi);
          }
        });
      } else {
        _hydrateEditModalFromRecord(rec, fi);
      }
      $('edit-bg').classList.remove('hidden');
    }

    function mdbSpeakText(text) {
      if (!window.TtsService) return;
      if (window.TtsService.isSpeaking()) {
        window.TtsService.stop();
        return;
      }
      const clean = String(text || '').trim();
      if (!clean) return;
      window.TtsService.speak(clean).then(function (res) {
        if (res && !res.ok && res.error && typeof showToast === 'function') {
          showToast(res.error, true);
        }
      });
    }

    function mdbSpeakRecord(rec) {
      if (!rec) return;
      const primary = rec.word || rec.term || rec.sentence || rec.question || rec.title || rec.name || rec.english || rec.french || '';
      const secondary = rec.example || rec.context || rec.definition || '';
      const parts = [primary, secondary].map(v => String(v || '').trim()).filter(Boolean);
      if (parts.length) mdbSpeakText(parts.join('. '));
    }

    function mdbSpeakRow(fi, ri) {
      const file = S.files && S.files[fi];
      const rec = file && file.records && file.records[ri];
      mdbSpeakRecord(rec);
    }

    function mdbSpeakEditModal() {
      const body = $('edit-body');
      if (!body) return;
      const getVal = (keys) => {
        for (const k of keys) {
          const el = body.querySelector(`[data-field="${k}"], [name="${k}"], #ff-${k}`);
          if (el && el.value && el.value.trim()) return el.value.trim();
        }
        return '';
      };
      const primary = getVal(['word', 'term', 'sentence', 'question', 'title', 'name', 'english', 'french']);
      const secondary = getVal(['example', 'context', 'definition']);
      const parts = [primary, secondary].filter(Boolean);
      if (parts.length) {
        mdbSpeakText(parts.join('. '));
      } else if (S.editMode === 'edit' && S.editFI !== null && S.editRI !== null) {
        mdbSpeakRow(S.editFI, S.editRI);
      }
    }

    function openAdd() {
      if (!S.files.length) { openNewFile(); return; }
      S.editMode = 'add';
      S.editFI = null;
      S.editRI = null;

      // Automatically identify active/selected database
      let defaultTargetFi = 0;
      const srcSet = (S.filters['_srcMulti'] instanceof Set) ? S.filters['_srcMulti'] : null;
      if (srcSet && srcSet.size > 0) {
        const foundIdx = S.files.findIndex(f => srcSet.has(f.name));
        if (foundIdx !== -1) defaultTargetFi = foundIdx;
      } else {
        const firstLoadedIdx = S.files.findIndex(f => f.status === 'loaded');
        if (firstLoadedIdx !== -1) defaultTargetFi = firstLoadedIdx;
      }

      $('edit-title').textContent = t('mdbAddRecord');
      $('edit-body').innerHTML = buildForm({}, S.schema, null, true, defaultTargetFi);
      upgradeMdTextareas($('edit-body'));
      if ($('ff-colors')) mdbSyncGradeColorsFromText('ff-colors');
      if (S.typeKey === 'criteria') {
        initCriteriaCompField({}, 'competenceIds');
      } else if (S.typeKey === 'competences' || S.typeKey === 'descriptors') {
        initCriteriaCompField({}, 'linkedCompetenceIds');
      }
      const copyBtn = $('edit-copy-to-btn');
      if (copyBtn) copyBtn.style.display = 'none';
      const rootMergeBtn = $('edit-root-merge-btn');
      if (rootMergeBtn) rootMergeBtn.style.display = 'none';
      const linksBtn = $('edit-links-btn');
      if (linksBtn) linksBtn.style.display = 'none';
      _setEditModalAutosaveUi(false);
      _syncEditFooterForAddTab('single');
      $('edit-bg').classList.remove('hidden');

      // Visual feedback: blink highlight the selected active database
      const targetSelect = $('ff-_target');
      if (targetSelect) {
        targetSelect.classList.remove('mdb-target-blink');
        void targetSelect.offsetWidth; // trigger reflow
        targetSelect.classList.add('mdb-target-blink');
      }
    }

    function buildFieldInputHtml(field, rec) {
      const id = `ff-${field.key}`;
      const val = rec[field.key];
      const helpKey = `mdbHelp_${S.typeKey}_${field.key.replace(/\s+/g, '_')}`;
      const helpText = t(helpKey);
      let hasHelp = helpText !== helpKey;
      let effectiveHelp = hasHelp ? helpText : '';
      if (!effectiveHelp && S.typeKey === 'wordbanks') {
        const typeLabel = field.type === 'array'
          ? t('mdbTypeListFormat', 'comma-separated list')
          : (field.type === 'number'
            ? t('mdbTypeNumberFormat', 'numeric value')
            : (field.isLong ? t('mdbTypeMultilineFormat', 'multiline text') : t('mdbTypeTextFormat', 'plain text')));
        effectiveHelp = tFmt('mdbHelp_wordbanks_generic', { field: cap(field.key), format: typeLabel })
          || `${cap(field.key)} field (${typeLabel}).`;
      }

      let typeBadge = '';
      if (S.typeKey === 'competences' || S.typeKey === 'descriptors' || S.typeKey === 'phases') {
        if (field.type === 'array') typeBadge = `<span style="font-size:0.68rem;font-weight:700;color:#2563eb;background:#eff6ff;border:1px solid #bfdbfe;padding:1px 5px;border-radius:3px;margin-left:6px;">Array</span>`;
        else if (field.isLong) typeBadge = `<span style="font-size:0.68rem;font-weight:700;color:#059669;background:#ecfdf5;border:1px solid #a7f3d0;padding:1px 5px;border-radius:3px;margin-left:6px;">Multiline</span>`;
        else if (field.type === 'number') typeBadge = `<span style="font-size:0.68rem;font-weight:700;color:#d97706;background:#fffbeb;border:1px solid #fde68a;padding:1px 5px;border-radius:3px;margin-left:6px;">Number</span>`;
        else typeBadge = `<span style="font-size:0.68rem;font-weight:600;color:#6b7280;background:#f3f4f6;border:1px solid #e5e7eb;padding:1px 5px;border-radius:3px;margin-left:6px;">Text</span>`;
      } else if (field.type === 'color' || isColorField(field, val)) {
        typeBadge = `<span style="font-size:0.68rem;font-weight:700;color:#0f766e;background:#ccfbf1;border:1px solid #99f6e4;padding:1px 5px;border-radius:3px;margin-left:6px;">Color</span>`;
      }

      let input = '';
      if (S.typeKey === 'phases' && field.key === 'activityTypeId') {
        const actOpts = [
          { val: '', lbl: '— None / Custom —' },
          { val: 'warm_up', lbl: 'Warm-up / Bell Ringer' },
          { val: 'direct_instruction', lbl: 'Direct Instruction / Mini-Lesson' },
          { val: 'guided_practice', lbl: 'Guided Practice' },
          { val: 'independent_work', lbl: 'Independent Practice' },
          { val: 'group_activity', lbl: 'Group Task / Cooperative Task' },
          { val: 'discussion', lbl: 'Class Discussion / Socratic' },
          { val: 'assessment', lbl: 'Formative Check / Quiz' },
          { val: 'plenary', lbl: 'Plenary / Exit Ticket' }
        ];
        input = `<select id="${id}">${actOpts.map(o => `<option value="${o.val}"${val === o.val ? ' selected' : ''}>${esc(o.lbl)}</option>`).join('')}</select>`;
      } else if (S.typeKey === 'phases' && field.key === 'interactionTypeId') {
        const modeOpts = [
          { val: '', lbl: '— None / Custom —' },
          { val: 'whole_class', lbl: 'Whole Class' },
          { val: 'teacher_led', lbl: 'Teacher-Led' },
          { val: 'individual', lbl: 'Individual (Solo)' },
          { val: 'pairs', lbl: 'Pair Work (Turn & Talk)' },
          { val: 'small_groups', lbl: 'Small Groups (3-4)' },
          { val: 'stations', lbl: 'Stations / Carousel' }
        ];
        input = `<select id="${id}">${modeOpts.map(o => `<option value="${o.val}"${val === o.val ? ' selected' : ''}>${esc(o.lbl)}</option>`).join('')}</select>`;
      } else if (S.typeKey === 'badgebanks' && field.key === 'tone') {
        const curTone = String(val || 'positive').toLowerCase() === 'negative' ? 'negative' : 'positive';
        input = `<select id="${id}">
          <option value="positive"${curTone === 'positive' ? ' selected' : ''}>Positive</option>
          <option value="negative"${curTone === 'negative' ? ' selected' : ''}>Negative</option>
        </select>`;
      } else if (S.typeKey === 'badgebanks' && field.key === 'scope') {
        const curScope = String(val || 'individual').toLowerCase();
        input = `<select id="${id}">
          <option value="individual"${curScope === 'individual' ? ' selected' : ''}>Individual</option>
          <option value="team"${curScope === 'team' ? ' selected' : ''}>Team</option>
          <option value="both"${curScope === 'both' ? ' selected' : ''}>Both</option>
        </select>`;
      } else if (S.typeKey === 'badgebanks' && (field.key === 'icon' || field.key === 'label' || field.key === 'meaning' || field.key === 'coefficient')) {
        let ph = '';
        if (field.key === 'icon') ph = 'e.g. ⭐, , A+ (max 8 chars)';
        else if (field.key === 'label') ph = 'e.g. Active Participation';
        else if (field.key === 'meaning') ph = 'e.g. Solid work, focus and perseverance';
        else if (field.key === 'coefficient') ph = 'e.g. 1, -1, 2';
        const maxLenAttr = field.key === 'icon' ? ' maxlength="8"' : '';
        const defVal = (field.key === 'coefficient' && (val === undefined || val === null || val === '')) ? '1' : String(val ?? '');
        input = `<input type="text" id="${id}" value="${esc(defVal)}"${maxLenAttr} placeholder="${esc(ph)}">`;
      } else if (S.typeKey === 'modebanks' && field.key === 'pictureType') {
        const curPicType = String(val || 'emoji').toLowerCase();
        const picOpts = [
          { val: 'emoji', lbl: 'Emoji / Character' },
          { val: 'speech_bubbles', lbl: 'Speech Bubbles' },
          { val: 'group_icons', lbl: 'Group Icons' },
          { val: 'custom_url', lbl: 'Custom Image URL' },
          { val: 'custom_file', lbl: 'Custom Image File' }
        ];
        input = `<select id="${id}">${picOpts.map(o => `<option value="${o.val}"${curPicType === o.val ? ' selected' : ''}>${esc(o.lbl)}</option>`).join('')}</select>`;
      } else if (S.typeKey === 'modebanks' && field.key === 'pictureAnim') {
        const curAnim = String(val || 'none').toLowerCase();
        const animOpts = [
          { val: 'none', lbl: 'None' },
          { val: 'pulse', lbl: 'Pulse / Glow' },
          { val: 'float', lbl: 'Float / Drift' },
          { val: 'bounce', lbl: 'Bounce' },
          { val: 'rotate', lbl: 'Rotate / Spin' },
          { val: 'shush', lbl: 'Shush Particles' },
          { val: 'bubbles', lbl: 'Speech Bubbles' },
          { val: 'gradient-shift', lbl: 'Slow Gradient Shift' },
          { val: 'shimmer-dots', lbl: 'Shimmering Dots' },
          { val: 'aurora-waves', lbl: 'Aurora Waves (Dark)' },
          { val: 'floating-shapes', lbl: 'Floating Geometric Shapes' },
          { val: 'breathing-halo', lbl: 'Breathing Halo' },
          { val: 'ripple-rings', lbl: 'Water Ripples' },
          { val: 'starfield-twinkle', lbl: 'Starfield Twinkle (Dark)' },
          { val: 'lava-blobs', lbl: 'Soft Lava Blobs' },
          { val: 'confetti-drift', lbl: 'Gentle Confetti Drift' },
          { val: 'horizon-glow', lbl: 'Warm Horizon Glow' },
          { val: 'falling-leaves', lbl: 'Falling Leaves' },
          { val: 'falling-snow', lbl: 'Falling Snow (Dark)' },
          { val: 'spring-prairie', lbl: 'Spring Prairie' },
          { val: 'summer-flower-field', lbl: 'Summer Flower Field' },
          { val: 'water-pebbles', lbl: 'Water Flowing Through Pebbles' }
        ];
        input = `<select id="${id}">${animOpts.map(o => `<option value="${o.val}"${curAnim === o.val ? ' selected' : ''}>${esc(o.lbl)}</option>`).join('')}</select>`;
      } else if (S.typeKey === 'modebanks' && field.key === 'pictureFit') {
        const curFit = String(val || 'fit').toLowerCase();
        const fitOpts = [
          { val: 'fit', lbl: 'Fit' },
          { val: 'stretch', lbl: 'Stretch' },
          { val: 'clip', lbl: 'Clip / Cover' },
          { val: 'cover', lbl: 'Cover' },
          { val: 'contain', lbl: 'Contain' }
        ];
        input = `<select id="${id}">${fitOpts.map(o => `<option value="${o.val}"${curFit === o.val ? ' selected' : ''}>${esc(o.lbl)}</option>`).join('')}</select>`;
      } else if (S.typeKey === 'modebanks' && field.key === 'soundType') {
        const curSound = String(val || 'none').toLowerCase();
        const soundOpts = [
          { val: 'none', lbl: 'None' },
          { val: 'white', lbl: 'White Noise' },
          { val: 'pink', lbl: 'Pink Noise' },
          { val: 'brown', lbl: 'Brown Noise' },
          { val: 'file', lbl: 'Audio File' },
          { val: 'binaural', lbl: 'Binaural Beats' }
        ];
        input = `<select id="${id}">${soundOpts.map(o => `<option value="${o.val}"${curSound === o.val ? ' selected' : ''}>${esc(o.lbl)}</option>`).join('')}</select>`;
      } else if (S.typeKey === 'modebanks' && field.key === 'textSize') {
        const curSize = String(val || 'large').toLowerCase();
        const sizeOpts = [
          { val: 'normal', lbl: 'Normal' },
          { val: 'medium', lbl: 'Medium' },
          { val: 'large', lbl: 'Large' },
          { val: 'xlarge', lbl: 'Extra Large' }
        ];
        input = `<select id="${id}">${sizeOpts.map(o => `<option value="${o.val}"${curSize === o.val ? ' selected' : ''}>${esc(o.lbl)}</option>`).join('')}</select>`;
      } else if (S.typeKey === 'modebanks' && (field.key === 'icon' || field.key === 'name' || field.key === 'shortcutKey' || field.key === 'title' || field.key === 'subtitle' || field.key === 'pictureSrc' || field.key === 'soundFile' || field.key === 'soundVol')) {
        let ph = '';
        if (field.key === 'icon') ph = 'e.g. , , , (emoji or icon name)';
        else if (field.key === 'name') ph = 'e.g. Quiet, Talk, Group, Debate';
        else if (field.key === 'shortcutKey') ph = 'e.g. 1, 2, 3 (1-9)';
        else if (field.key === 'title') ph = 'e.g. Quiet Work';
        else if (field.key === 'subtitle') ph = 'e.g. Work independently on your tasks';
        else if (field.key === 'pictureSrc') ph = 'e.g. or image URL / path';
        else if (field.key === 'soundFile') ph = 'e.g. focus-bell.mp3 (optional audio file)';
        else if (field.key === 'soundVol') ph = 'e.g. 20 (volume 0-100)';
        const maxLenAttr = field.key === 'shortcutKey' ? ' maxlength="2"' : (field.key === 'icon' ? ' maxlength="16"' : '');
        const defVal = (field.key === 'soundVol' && (val === undefined || val === null || val === '')) ? '20' : String(val ?? '');
        input = `<input type="${field.key === 'soundVol' ? 'number' : 'text'}" id="${id}" value="${esc(defVal)}"${maxLenAttr} placeholder="${esc(ph)}"${field.key === 'soundVol' ? ' min="0" max="100"' : ''}>`;
      } else if (S.typeKey !== 'criteria' && field.useSelect && Array.isArray(field.uniqueVals) && (field.type === 'string' || field.type === 'number')) {
        // Free-text entry (all data types) with existing values as suggestions, instead of a dropdown
        const listId = `${id}-suggestions`;
        const suggestions = Array.isArray(field.uniqueVals) ? field.uniqueVals : [];
        input = `<input type="${field.type === 'number' ? 'number' : 'text'}"${field.type === 'number' ? ' step="any"' : ''} id="${id}" value="${esc(String(val ?? ''))}" list="${listId}" autocomplete="off">` +
          (suggestions.length ? `<datalist id="${listId}">${suggestions.map(o => `<option value="${esc(String(o))}"></option>`).join('')}</datalist>` : '');
      } else if (S.typeKey !== 'criteria' && field.useSelect && Array.isArray(field.uniqueVals) && field.uniqueVals.length > 0) {
        input = `<select id="${id}">${field.uniqueVals.map(opt => `<option value="${esc(opt)}"${val === opt ? ' selected' : ''}>${esc(opt)}</option>`).join('')}</select>`;
      } else if (field.type === 'boolean') {
        input = `<input type="checkbox" id="${id}"${val ? ' checked' : ''} style="width:auto">`;
      } else if (field.type === 'number') {
        let ph = '';
        if (S.typeKey === 'criteria') {
          if (field.key === 'minPoints') ph = 'e.g. 0';
          else if (field.key === 'maxPoints') ph = 'e.g. 10';
          else if (field.key === 'interval') ph = 'e.g. 0.5 or 1';
          else if (field.key === 'pointCoefficient') ph = 'e.g. 1';
        }
        input = `<input type="number" step="any" id="${id}" value="${esc(String(val ?? ''))}"${ph ? ` placeholder="${esc(ph)}"` : ''}>`;
      } else if (field.key === 'scoringDecisions' || field.key === 'markingDecisions') {
        let sv = '';
        if (Array.isArray(val) && val.length > 0) {
          try {
            sv = JSON.stringify(val, null, 2);
          } catch (_) {
            sv = '';
          }
        } else if (val && typeof val === 'object' && !Array.isArray(val)) {
          try {
            sv = JSON.stringify([val], null, 2);
          } catch (_) {
            sv = '';
          }
        } else if (typeof val === 'string') {
          const tr = val.trim();
          if (tr && tr !== '[object Object]' && !tr.toLowerCase().includes('object object')) {
            try {
              const parsed = JSON.parse(tr);
              sv = JSON.stringify(Array.isArray(parsed) ? parsed : [parsed], null, 2);
            } catch (_) {
              sv = tr;
            }
          }
        }
        const placeholder = '[\n {\n "classTitle": "6A",\n "testName": "Test 1",\n "rules": ["Rule 1", "Rule 2"]\n }\n]';
        input = `<textarea id="${id}" rows="6" style="font-family:monospace;font-size:0.8rem;" placeholder="${esc(placeholder)}">${escHtml(sv)}</textarea>
             <div class="form-hint" data-i18n="mdbHintScoringDecisions">${t('mdbHintScoringDecisions', 'Test scoring rules and decisions per class')}</div>`;
      } else if (field.type === 'array') {
        if ((S.typeKey === 'criteria' && field.key === 'competenceIds') || ((S.typeKey === 'competences' || S.typeKey === 'descriptors') && field.key === 'linkedCompetenceIds')) {
          const arrVal = Array.isArray(val) ? val : (typeof val === 'string' ? val.split(',').map(s => s.trim()).filter(Boolean) : []);
          const wrapId = field.key === 'linkedCompetenceIds' ? 'mdb-comp-linked-chips-wrap' : 'mdb-crit-comp-chips-wrap';
          input = `<div id="${wrapId}" style="display:flex;flex-wrap:wrap;gap:5px;align-items:center;min-height:36px;padding:6px 8px;border:2px solid #111;border-radius:5px;background:#fafafa;"></div>
               <input type="hidden" id="${id}" value="${esc(arrVal.join(', '))}">`;
        } else if (field.longArray) {
          const sv = Array.isArray(val) ? val.join('\n') : String(val ?? '');
          const isChipsItems = S.typeKey === 'chips' && field.key === 'items';
          const ph = isChipsItems ? 'Active contributor [AC]\nNeeds encouragement [NE]\nGrammar accuracy' : 'item 1\nitem 2\nitem 3';
          const hint = isChipsItems
            ? t('mdbHintChipItemsAbbr', 'One per line. Add an optional abbreviation in square brackets: Active contributor [AC]')
            : t('mdbHintOnePerLine');
          input = `<textarea id="${id}" rows="4" placeholder="${esc(ph)}">${escHtml(sv)}</textarea>
               <div class="form-hint">${hint}</div>`;
        } else {
          const sv = Array.isArray(val) ? val.join(', ') : String(val ?? '');
          input = `<input type="text" id="${id}" value="${esc(sv)}" placeholder="tag1, tag2, tag3">
               <div class="form-hint">${t('mdbHintCommaSep')}</div>`;
        }
      } else if (field.type === 'object') {
        if (isStructuredObjectField(S.typeKey, field.key)) {
          let lines = [];
          if (val && typeof val === 'object' && !Array.isArray(val)) {
            for (const [k, v] of Object.entries(val)) {
              if (v !== undefined && v !== null && String(v).trim() && !String(v).toLowerCase().includes('object object')) {
                lines.push(`${k}: ${v}`);
              }
            }
          }
          if (lines.length === 0) {
            if (S.typeKey === 'criteria' && rec && Array.isArray(rec.grades) && rec.grades.length > 0) {
              lines = rec.grades.map(g => `${g}: `);
            } else if (S.typeKey === 'scales' && rec && rec.minGrade !== undefined && rec.maxGrade !== undefined && rec.interval) {
              const min = Number(rec.minGrade) || 1;
              const max = Number(rec.maxGrade) || 6;
              const step = Number(rec.interval) || 0.5;
              const grades = [];
              for (let g = max; g >= min - 0.001; g -= step) {
                grades.push(Math.round(g * 100) / 100);
              }
              lines = grades.map(g => `${g}: `);
            }
          }
          const sv = lines.join('\n');
          let placeholder = '';
          let hintKey = '';
          let hintDefault = '';
          if (field.key === 'comments') {
            placeholder = '6: Excellent\n5: Good\n4: Satisfactory';
            hintKey = 'mdbHintCriteriaComments';
            hintDefault = 'One per line: grade: comment (e.g. 6: Excellent)';
          } else if (field.key === 'colors') {
            placeholder = '6: #166534\n5: #22c55e\n4: #eab308';
            hintKey = 'mdbHintGradeColors';
            hintDefault = 'One per line: grade: #color (e.g. 6: #166534)';
          } else if (field.key === 'thresholds') {
            placeholder = '6: 90\n5.5: 80\n5: 70';
            hintKey = 'mdbHintScaleThresholds';
            hintDefault = 'One per line: grade: threshold percentage (e.g. 6: 90)';
          }
          const gradeHelper = (field.key === 'colors') ? buildGradeColorsHelperHtml(id, val, rec) : '';
          input = `<textarea id="${id}" rows="5" placeholder="${esc(placeholder)}"${field.key === 'colors' ? ` data-mdb-input="sync-grade-colors" data-mdb-id="${esc(id)}"` : ''}>${escHtml(sv)}</textarea>
               <div class="form-hint" data-i18n="${hintKey}">${t(hintKey, hintDefault)}</div>
               ${gradeHelper}`;
        } else {
          const sv = val !== undefined ? JSON.stringify(val, null, 2) : '';
          input = `<textarea id="${id}" rows="5">${escHtml(sv)}</textarea>
               <div class="form-hint">${t('mdbHintJsonFormat')}</div>`;
        }
      } else if (field.isLong) {
        input = `<textarea id="${id}" rows="3" placeholder="${t('mdbPlaceholderDetails', 'Enter details...')}" data-md-upgrade="1">${escHtml(String(val ?? ''))}</textarea>`;
      } else if (S.typeKey === 'chips' && field.key === 'section') {
        const allLoaded = getAllRecords();
        const existingSections = Array.from(new Set([
          t('gsSectionGoodPoints', 'Good points'),
          t('gsSectionToImprove', 'To improve'),
          t('gsSectionActionPlan', 'Action Plan'),
          t('gsSectionGeneral', 'General Observations'),
          ...allLoaded.map(r => r.section).filter(Boolean)
        ]));
        input = `<input type="text" id="${id}" list="mdb-chip-sections-list" value="${esc(String(val ?? ''))}" placeholder="${esc(t('mdbColSectionPlaceholder', 'e.g. Good points, To improve, Action Plan'))}">
        <datalist id="mdb-chip-sections-list">
          ${existingSections.map(s => `<option value="${esc(s)}"></option>`).join('')}
        </datalist>`;
      } else if (S.typeKey === 'wordbanks' && field.key === 'picture') {
        input = buildWordPictureFieldHtml(id, val);
      } else if (isColorField(field, val)) {
        input = buildSingleColorFieldHtml(id, val);
      } else {
        const placeholder = (S.typeKey === 'chips' && field.key === 'type') ? 'e.g. Oral Fluency, Work Habits'
          : (S.typeKey === 'scales' && field.key === 'key') ? 'e.g. standard-1-6, custom-scale'
          : (S.typeKey === 'scales' && field.key === 'label') ? 'e.g. Standard (1 to 6)'
          : (S.typeKey === 'criteria' && field.key === 'name') ? 'e.g. Grammar, Fluency, Vocabulary'
          : (S.typeKey === 'criteria' && field.key === 'id') ? 'e.g. CRIT-01'
          : '';
        input = `<input type="text" id="${id}" value="${esc(String(val ?? ''))}" ${placeholder ? `placeholder="${esc(placeholder)}"` : ''}>`;
      }

      const helpDescription = (!effectiveHelp && hasHelp)
        ? `<div class="form-hint" style="color:#4b5563;margin-top:3px;font-size:0.75rem;line-height:1.35;">${escHtml(helpText)}</div>`
        : '';

      const isWordField = field.key === 'word' || (field.key === 'english' && (S.typeKey === 'wordbanks' || !rec.word))
        || (typeof MdbAi !== 'undefined' && field.key === MdbAi.getPrimaryFieldKey(S.typeKey));
      const isCompCriteriaField = S.typeKey === 'criteria' && field.key === 'competenceIds';
      const isCompLinkedField = (S.typeKey === 'competences' || S.typeKey === 'descriptors') && field.key === 'linkedCompetenceIds';
      const isWordbankPicField = S.typeKey === 'wordbanks' && field.key === 'picture';
      const canAiField = !isWordField && !isCompCriteriaField && !isCompLinkedField && !isWordbankPicField
        && !field.key.startsWith('_') && field.key !== 'id'
        && (field.type === 'string' || field.type === 'array' || field.type === 'number' || field.isLong);
      const actionBtn = isWordField
        ? `<div style="display:inline-flex;align-items:center;gap:4px;margin-left:auto;">
            ${(S.typeKey === 'wordbanks' && field.key === 'word') ? `<button type="button" class="btn btn-secondary btn-sm" id="btn-form-ai-infinitive" data-mdb-action="form-ai-infinitive" style="padding:2px 8px;font-size:0.75rem;border-radius:4px;cursor:pointer;" title="${t('mdbBtnAiInfinitiveTip', 'Convert word to infinitive using local AI')}"><img src="../assets/icons/sparkles.svg" class="btn-icon btn-icon-xs" alt="" /> <span data-i18n="mdbBtnToInfinitive">${t('mdbBtnToInfinitive', 'Infinitive')}</span></button>` : ''}
            <button type="button" class="btn btn-secondary btn-sm" data-mdb-action="form-db-autofill" style="padding:2px 8px;font-size:0.75rem;border-radius:4px;cursor:pointer;" title="${t('mdbBtnDbAutofill', 'Check Database')}"><img src="../assets/icons/search.svg" class="btn-icon btn-icon-xs" alt="" /> <span data-i18n="mdbBtnDbAutofill">${t('mdbBtnDbAutofill', 'Check Database')}</span></button>
            <button type="button" class="btn btn-secondary btn-sm" data-mdb-action="form-ai-autofill" style="padding:2px 8px;font-size:0.75rem;border-radius:4px;cursor:pointer;" data-i18n="mdbBtnAutofill"><img src="../assets/icons/sparkles.svg" class="btn-icon btn-icon-xs" alt="" /> Autofill</button>
          </div>`
        : (isCompCriteriaField
          ? `<button type="button" class="btn btn-secondary btn-sm" data-mdb-action="comp-picker" data-mdb-key="competenceIds" style="padding:2px 8px;font-size:0.75rem;margin-left:auto;border-radius:4px;cursor:pointer;"><img src="../assets/icons/plus.svg" class="btn-icon btn-icon-xs" alt="" /> <span data-i18n="mdbPickCompetences">${t('mdbPickCompetences')}</span></button>`
          : (isCompLinkedField
            ? `<button type="button" class="btn btn-secondary btn-sm" data-mdb-action="comp-picker" data-mdb-key="linkedCompetenceIds" style="padding:2px 8px;font-size:0.75rem;margin-left:auto;border-radius:4px;cursor:pointer;"><img src="../assets/icons/plus.svg" class="btn-icon btn-icon-xs" alt="" /> <span data-i18n="mdbLinkCompetence">${t('mdbLinkCompetence', 'Link Competence')}</span></button>`
            : (canAiField
              ? `<div class="btn-field-actions">
                  <button type="button" class="btn-field-db" data-mdb-action="field-db-autofill" data-mdb-key="${esc(field.key)}" title="${t('mdbBtnDbAutofill', 'Check Database')}"><img src="../assets/icons/search.svg" style="width:10px;height:10px;" alt="" /> <span data-i18n="mdbBtnDbAutofill">${t('mdbBtnDbAutofill', 'Check Database')}</span></button>
                  <button type="button" class="btn-field-ai" data-mdb-action="field-ai-autofill" data-mdb-key="${esc(field.key)}" title="${t('mdbAiFieldFill', 'AI Suggest')}"><img src="../assets/icons/sparkles.svg" style="width:10px;height:10px;" alt="" /> AI</button>
                </div>`
              : '')));

      if (isCompCriteriaField || isCompLinkedField) {
        typeBadge = `<span style="font-size:0.68rem;font-weight:700;color:#2563eb;background:#eff6ff;border:1px solid #bfdbfe;padding:1px 5px;border-radius:3px;margin-left:6px;">Competences</span>`;
      }

      let fieldLabel = esc(cap(field.key));
      if (isWordbankPicField) fieldLabel = t('mdbColPicture', 'Picture');
      else if (field.key === 'detailedDescription' && (S.typeKey === 'competences' || S.typeKey === 'descriptors')) fieldLabel = t('mdbColDetailedDescription', 'Detailed Description');
      else if (isCompCriteriaField) fieldLabel = t('mdbLinkedCompetences');
      else if (isCompLinkedField) fieldLabel = t('mdbLinkedCompetencesField', 'Linked Competences (Cross-Database)');
      else if (field.key === 'scoringDecisions' || field.key === 'markingDecisions') fieldLabel = t('mdbColScoringDecisions', 'Marking Decisions');
      else if (S.typeKey === 'chips' && field.key === 'section') fieldLabel = t('mdbColSection', 'Section');
      else if (S.typeKey === 'chips' && field.key === 'color') fieldLabel = t('mdbColColor', 'Section Color');
      else if (S.typeKey === 'chips' && field.key === 'type') fieldLabel = t('mdbColCategory', 'Category / Subcategory');
      else if (S.typeKey === 'chips' && field.key === 'items') fieldLabel = t('mdbColItems', 'Observation Chips');
      else if (S.typeKey === 'scales' && field.key === 'key') fieldLabel = 'Scale Identifier (Key)';
      else if (S.typeKey === 'scales' && field.key === 'label') fieldLabel = 'Scale Display Name';
      else if (S.typeKey === 'badgebanks' && field.key === 'inlineInRoster') fieldLabel = 'Inline in Roster';
      else if (S.typeKey === 'badgebanks' && field.key === 'strikeOnAward') fieldLabel = 'Strike on Award';
      else if (S.typeKey === 'modebanks' && field.key === 'shortcutKey') fieldLabel = t('mdbColShortcutKey', 'Shortcut Key (1-9)');
      else if (S.typeKey === 'modebanks' && field.key === 'pictureType') fieldLabel = t('mdbColPictureType', 'Picture Type');
      else if (S.typeKey === 'modebanks' && field.key === 'pictureSrc') fieldLabel = t('mdbColPictureSrc', 'Picture Source (Emoji / URL)');
      else if (S.typeKey === 'modebanks' && field.key === 'pictureAnim') fieldLabel = t('mdbColPictureAnim', 'Visual Animation');
      else if (S.typeKey === 'modebanks' && field.key === 'pictureFit') fieldLabel = t('mdbColPictureFit', 'Picture Fitting');
      else if (S.typeKey === 'modebanks' && field.key === 'soundType') fieldLabel = t('mdbColSoundType', 'Sound Type');
      else if (S.typeKey === 'modebanks' && field.key === 'soundFile') fieldLabel = t('mdbColSoundFile', 'Audio File');
      else if (S.typeKey === 'modebanks' && field.key === 'soundVol') fieldLabel = t('mdbColSoundVol', 'Audio Volume (%)');
      else if (S.typeKey === 'modebanks' && field.key === 'soundChime') fieldLabel = t('mdbColSoundChime', 'Chime on Start');
      else if (S.typeKey === 'rolebanks' && field.key === 'role') fieldLabel = t('mdbColRoleTitle', 'Role Title');
      else if (S.typeKey === 'rolebanks' && field.key === 'explanation') fieldLabel = t('mdbColRoleExplanation', 'Explanation / Expectations');

      const hoverAttrs = effectiveHelp
        ? ` data-hover-help="${esc(effectiveHelp)}"`
        : '';
      const helpBadge = effectiveHelp
        ? `<span class="mdb-lbl-help-dot"${hoverAttrs}>?</span>`
        : '';

      return `<div class="form-field" style="margin-bottom:12px;">
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:4px;">
      <label class="form-lbl${effectiveHelp ? ' has-hover-help' : ''}" for="${id}" style="margin-bottom:0;display:flex;align-items:center;"${hoverAttrs}>
        <span>${fieldLabel}</span>${typeBadge}${helpBadge}
      </label>
      ${actionBtn}
    </div>
    ${input}
    ${helpDescription}
  </div>`;
    }

    var _activeFormSchema = null;

    function getMergedFormSchema(rec = {}) {
      const defaultFields = getDefaultSchema(S.typeKey);
      const currentSchema = S.schema || [];
      const map = new Map();

      for (const f of defaultFields) {
        map.set(f.key, { ...f });
      }

      for (const f of currentSchema) {
        if (!map.has(f.key)) {
          map.set(f.key, { ...f });
        } else {
          const existing = map.get(f.key);
          if (f.uniqueVals && f.uniqueVals.length) existing.uniqueVals = f.uniqueVals;
          if (f.useSelect) existing.useSelect = f.useSelect;
        }
      }

      if (S.typeKey === 'badgebanks') {
        ['icon', 'label', 'meaning', 'coefficient'].forEach(k => {
          if (map.has(k)) {
            const item = map.get(k);
            item.useSelect = false;
            item.uniqueVals = [];
            if (k === 'meaning') item.isLong = false;
          }
        });
      }

      if (S.typeKey === 'modebanks') {
        ['text', 'picture', 'sound', 'id', 'isBuiltIn'].forEach(k => map.delete(k));
        ['icon', 'name', 'shortcutKey', 'title', 'subtitle', 'pictureSrc', 'soundFile', 'soundVol'].forEach(k => {
          if (map.has(k)) {
            const item = map.get(k);
            item.useSelect = false;
            item.uniqueVals = [];
          }
        });
      }

      if (S.typeKey === 'rolebanks') {
        ['role', 'explanation'].forEach(k => {
          if (map.has(k)) {
            const item = map.get(k);
            item.useSelect = false;
            item.uniqueVals = [];
            item.isLong = (k === 'explanation');
          }
        });
      }

      if (S.typeKey === 'wordbanks' && map.has('picture')) {
        const picItem = map.get('picture');
        picItem.type = 'string';
        picItem.isLong = false;
        picItem.useSelect = false;
        picItem.uniqueVals = [];
      }

      if (S.typeKey === 'criteria') {
        for (const item of map.values()) {
          item.useSelect = false;
          item.uniqueVals = [];
        }
      }

      if (rec && typeof rec === 'object') {
        for (const key of Object.keys(rec)) {
          if (key.startsWith('_')) continue;
          if (!map.has(key)) {
            const val = rec[key];
            const isArr = Array.isArray(val);
            const isObj = val !== null && typeof val === 'object' && !isArr;
            const isNum = typeof val === 'number';
            const isBool = typeof val === 'boolean';
            const isCol = typeof val === 'string' && (key.toLowerCase().includes('color') || key.toLowerCase().includes('colour') || isValidHexColor(val));
            const type = isArr ? 'array' : isObj ? 'object' : isNum ? 'number' : isBool ? 'boolean' : (isCol ? 'color' : 'string');
            map.set(key, { key, type, isLong: false, longArray: isArr, uniqueVals: [], useSelect: false });
          }
        }
      }

      return Array.from(map.values());
    }

    function buildWordPictureFieldHtml(id, val) {
      const strVal = String(val ?? '').trim();
      const hasPic = Boolean(strVal);
      return `<div class="mdb-pic-field-wrap" id="${id}-wrap">
        <div class="mdb-pic-controls">
          <input type="text" id="${id}" value="${esc(strVal)}" placeholder="${esc(t('mdbPictureUrlPlaceholder', 'Paste image URL or upload a file...'))}" data-mdb-input="word-pic" data-mdb-id="${esc(id)}">
          <input type="file" id="${id}-file" accept="image/*" style="display:none" data-mdb-change="word-pic-file" data-mdb-id="${esc(id)}">
          <button type="button" class="btn btn-secondary btn-sm" data-mdb-action="pic-choose" data-mdb-id="${esc(id)}">
            <img src="../assets/icons/upload.svg" class="btn-icon btn-icon-xs" alt="" />
            <span data-i18n="mdbBtnChooseImage">${t('mdbBtnChooseImage', 'Choose Image')}</span>
          </button>
          <button type="button" class="btn btn-danger btn-sm" id="${id}-clear" data-mdb-action="pic-clear" data-mdb-id="${esc(id)}" style="${hasPic ? '' : 'display:none;'}">
            <img src="../assets/icons/trash.svg" class="btn-icon btn-icon-xs" alt="" />
            <span data-i18n="mdbBtnRemoveImage">${t('mdbBtnRemoveImage', 'Remove')}</span>
          </button>
        </div>
        <div class="mdb-pic-dropzone" id="${id}-dropzone" tabindex="0" data-mdb-dropzone-id="${esc(id)}">
          <img id="${id}-preview" class="mdb-pic-preview-img" src="${hasPic ? esc(strVal) : ''}" alt="" style="${hasPic ? '' : 'display:none;'}" data-mdb-action="pic-lightbox" />
          <div id="${id}-empty" class="mdb-pic-empty" style="${hasPic ? 'display:none;' : ''}">
            <img src="../assets/icons/media.svg" alt="" />
            <span data-i18n="mdbPictureDropHint">${t('mdbPictureDropHint', 'Drop an image here, paste (Ctrl+V), or click Choose Image')}</span>
          </div>
        </div>
      </div>`;
    }

    function mdbProcessWordPictureFile(id, file) {
      if (!file || !file.type || !file.type.startsWith('image/')) {
        showToast(t('mdbErrInvalidImage', 'Could not read the selected image file.'), true);
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => showToast(t('mdbErrInvalidImage', 'Could not read the selected image file.'), true);
      reader.onload = (ev) => {
        const rawDataUrl = String(ev?.target?.result || '');
        if (!rawDataUrl) return;
        if (file.type === 'image/svg+xml' || rawDataUrl.length < 180000) {
          const inputEl = $(id);
          if (inputEl) inputEl.value = rawDataUrl;
          mdbSyncWordPicturePreview(id);
          return;
        }
        const img = new Image();
        img.onload = () => {
          try {
            const maxDim = 640;
            let w = img.naturalWidth || img.width;
            let h = img.naturalHeight || img.height;
            if (w > maxDim || h > maxDim) {
              if (w >= h) { h = Math.round((h * maxDim) / w); w = maxDim; }
              else { w = Math.round((w * maxDim) / h); h = maxDim; }
            }
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, w);
            canvas.height = Math.max(1, h);
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const outUrl = canvas.toDataURL('image/webp', 0.84) || rawDataUrl;
            const inputEl = $(id);
            if (inputEl) inputEl.value = outUrl;
            mdbSyncWordPicturePreview(id);
          } catch (_) {
            const inputEl = $(id);
            if (inputEl) inputEl.value = rawDataUrl;
            mdbSyncWordPicturePreview(id);
          }
        };
        img.onerror = () => {
          const inputEl = $(id);
          if (inputEl) inputEl.value = rawDataUrl;
          mdbSyncWordPicturePreview(id);
        };
        img.src = rawDataUrl;
      };
      reader.readAsDataURL(file);
    }

    function mdbHandleWordPictureFile(id, fileInput) {
      const file = fileInput?.files?.[0];
      if (!file) return;
      mdbProcessWordPictureFile(id, file);
      fileInput.value = '';
    }

    function mdbOnWordPictureDrop(event, id) {
      event.preventDefault();
      event.currentTarget?.classList.remove('drag-over');
      const file = event.dataTransfer?.files?.[0];
      if (file) {
        mdbProcessWordPictureFile(id, file);
        return;
      }
      const url = event.dataTransfer?.getData('text/uri-list') || event.dataTransfer?.getData('text/plain');
      if (url && url.trim()) {
        const inputEl = $(id);
        if (inputEl) inputEl.value = url.trim();
        mdbSyncWordPicturePreview(id);
      }
    }

    function mdbOnWordPicturePaste(event, id) {
      const items = event.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type && item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            event.preventDefault();
            mdbProcessWordPictureFile(id, file);
            return;
          }
        }
      }
    }

    function mdbOnWordPictureInput(id) {
      mdbSyncWordPicturePreview(id);
    }

    function mdbClearWordPicture(id) {
      const inputEl = $(id);
      if (inputEl) inputEl.value = '';
      mdbSyncWordPicturePreview(id);
    }

    function mdbSyncWordPicturePreview(id) {
      const inputEl = $(id);
      const previewEl = $(`${id}-preview`);
      const emptyEl = $(`${id}-empty`);
      const clearBtn = $(`${id}-clear`);
      const val = String(inputEl?.value || '').trim();
      const hasPic = Boolean(val);
      if (previewEl) {
        if (hasPic) {
          previewEl.src = val;
          previewEl.style.display = '';
        } else {
          previewEl.removeAttribute('src');
          previewEl.style.display = 'none';
        }
      }
      if (emptyEl) emptyEl.style.display = hasPic ? 'none' : '';
      if (clearBtn) clearBtn.style.display = hasPic ? '' : 'none';
    }

    function mdbOpenPictureLightbox(src) {
      if (!src) return;
      mdbClosePictureLightbox();
      const backdrop = document.createElement('div');
      backdrop.id = 'mdb-pic-lightbox';
      backdrop.className = 'mdb-pic-lightbox-backdrop';
      backdrop.onclick = (e) => {
        if (e.target === backdrop) mdbClosePictureLightbox();
      };
      backdrop.innerHTML = `<div class="mdb-pic-lightbox-card">
        <div style="display:flex;align-items:center;justify-content:space-between;width:100%;gap:12px;">
          <strong style="font-size:0.9rem;color:#111;">${esc(t('mdbPicturePreviewTitle', 'Picture Preview'))}</strong>
          <button type="button" class="modal-x" data-mdb-action="close-lightbox"><img src="../assets/icons/close.svg" class="btn-icon btn-icon-xs" alt="" /></button>
        </div>
        <img src="${esc(src)}" class="mdb-pic-lightbox-img" alt="" />
      </div>`;
      document.body.appendChild(backdrop);
      const onKey = (e) => {
        if (e.key === 'Escape') {
          mdbClosePictureLightbox();
          document.removeEventListener('keydown', onKey);
        }
      };
      document.addEventListener('keydown', onKey);
    }

    function mdbClosePictureLightbox() {
      document.getElementById('mdb-pic-lightbox')?.remove();
    }

    function buildAiAutofillBannerHtml() {
      return `<div class="mdb-ai-autofill-banner" style="background:#f5f5f0;border:2px solid #333;border-radius:8px;box-shadow:3px 3px 0 #555;padding:8px 12px;margin-bottom:14px;display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <div style="display:flex;align-items:center;gap:8px;">
          <span style="display:inline-flex;align-items:center;justify-content:center;width:24px;height:24px;background:#e2c96e;border:1.5px solid #333;border-radius:4px;box-shadow:1.5px 1.5px 0 #333;">
            <img src="../assets/icons/sparkles.svg" style="width:14px;height:14px;" alt="" />
          </span>
          <div>
            <div style="font-weight:800;font-size:0.82rem;color:#1e1e1e;">${t('mdbAiAutofillBannerTitle', 'AI Autofill Empty Fields')}</div>
            <div style="font-size:0.7rem;color:#555;font-weight:600;">${t('mdbAiAutofillBannerSub', 'Use local SLM AI to complete definitions, CEFR, examples, and translations')}</div>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:6px;">
          <button type="button" class="btn btn-secondary" style="font-size:0.74rem;padding:4px 8px;" data-mdb-action="open-slm-manager" title="${t('slmManageModelsTitle', 'Offline Language Models')}">
            <img src="../assets/icons/brain.svg" class="btn-icon btn-icon-xs" alt="" />
          </button>
          <button type="button" class="btn btn-secondary" id="mdb-db-autofill-btn" style="font-size:0.76rem;padding:5px 10px;font-weight:700;" data-mdb-action="form-db-autofill">
            <img src="../assets/icons/search.svg" class="btn-icon btn-icon-xs" alt="" />
            <span>${t('mdbBtnDbAutofill', 'Check Database')}</span>
          </button>
          <button type="button" class="btn btn-primary" id="mdb-ai-autofill-btn" style="font-size:0.76rem;padding:5px 10px;background:#e2c96e;font-weight:800;" data-mdb-action="form-ai-autofill">
            <img src="../assets/icons/sparkles.svg" class="btn-icon btn-icon-xs" alt="" />
            <span>${t('mdbBtnAutofill', 'Autofill')}</span>
          </button>
        </div>
      </div>`;
    }

    function buildForm(rec, schema, fi, isAdd, targetFi = 0) {
      let html = '';
      const activeSchema = getMergedFormSchema(rec);
      _activeFormSchema = activeSchema;

      let infoBanner = '';
      if (S.typeKey === 'competences' || S.typeKey === 'descriptors') {
        infoBanner = `<div style="background:#f8fafc;border:1.5px solid #cbd5e1;border-radius:6px;padding:10px 12px;margin-bottom:14px;font-size:0.78rem;color:#334155;line-height:1.45;">
          <div style="font-weight:700;color:#0f172a;margin-bottom:2px;display:flex;align-items:center;justify-content:space-between;">
            <span>Curriculum Competences Guide</span>
            <span style="font-size:0.7rem;background:#e2e8f0;padding:2px 6px;border-radius:4px;color:#475569;">Schema Info</span>
          </div>
          <div>Standards link directly to <strong>Lesson Creator</strong> phases and coverage analytics. Use <strong>code</strong> and <strong>title</strong> for compact tags, <strong>description</strong> for the full standard syllabus statement, and <strong>tags</strong> (comma-separated array) for cross-subject searching.</div>
        </div>`;
      } else if (S.typeKey === 'phases') {
        infoBanner = `<div style="background:#f0fdf4;border:1.5px solid #bbf7d0;border-radius:6px;padding:10px 12px;margin-bottom:14px;font-size:0.78rem;color:#166534;line-height:1.45;">
          <div style="font-weight:700;color:#14532d;margin-bottom:2px;display:flex;align-items:center;justify-content:space-between;">
            <span>Lesson Phases &amp; Activity Bank Guide</span>
            <span style="font-size:0.7rem;background:#dcfce7;padding:2px 6px;border-radius:4px;color:#15803d;">Schema Info</span>
          </div>
          <div>Phases configured here appear directly in <strong>Lesson Creator's Activity Bank</strong>. Teachers can insert them into any lesson timeline with a single click or drag-and-drop.</div>
        </div>`;
      } else if (S.typeKey === 'criteria') {
        infoBanner = `<div style="background:#f8fafc;border:1.5px solid #cbd5e1;border-radius:6px;padding:10px 12px;margin-bottom:14px;font-size:0.78rem;color:#334155;line-height:1.45;">
          <div style="font-weight:700;color:#0f172a;margin-bottom:2px;display:flex;align-items:center;justify-content:space-between;">
            <span>Evaluation Criteria Guide</span>
            <span style="font-size:0.7rem;background:#e2e8f0;padding:2px 6px;border-radius:4px;color:#475569;">Grade Sheet Criteria</span>
          </div>
          <div>Used in <strong>Grade Sheet</strong> test presets and reference data. Define <strong>name</strong>, points range (<strong>minPoints</strong>, <strong>maxPoints</strong>), <strong>interval</strong>, and link to curriculum <strong>competenceIds</strong> (comma-separated codes/IDs).</div>
        </div>`;
      } else if (S.typeKey === 'scales') {
        infoBanner = `<div style="background:#f8fafc;border:1.5px solid #cbd5e1;border-radius:6px;padding:10px 12px;margin-bottom:14px;font-size:0.78rem;color:#334155;line-height:1.45;">
          <div style="font-weight:700;color:#0f172a;margin-bottom:2px;display:flex;align-items:center;justify-content:space-between;">
            <span>Grading Scale Models Guide</span>
            <span style="font-size:0.7rem;background:#e2e8f0;padding:2px 6px;border-radius:4px;color:#475569;">Grade Sheet Scales</span>
          </div>
          <div>Used in <strong>Grade Sheet</strong> to calculate student grades from test percentages. Define <strong>key</strong>, <strong>label</strong>, grade range (<strong>minGrade</strong>, <strong>maxGrade</strong>, <strong>interval</strong>), and percentage <strong>thresholds</strong> for each grade step.</div>
        </div>`;
      } else if (S.typeKey === 'chips') {
        infoBanner = `<div style="background:#f8fafc;border:1.5px solid #cbd5e1;border-radius:6px;padding:10px 12px;margin-bottom:14px;font-size:0.78rem;color:#334155;line-height:1.45;">
          <div style="font-weight:700;color:#0f172a;margin-bottom:2px;display:flex;align-items:center;justify-content:space-between;">
            <span>Personalised Observation Chips Guide</span>
            <span style="font-size:0.7rem;background:#e2e8f0;padding:2px 6px;border-radius:4px;color:#475569;">Grade Sheet Observations</span>
          </div>
          <div>Configures the checklist chip categories shown in the <strong>Teacher Observations</strong> section of Grade Sheet. Specify the category <strong>type</strong> (e.g. Effort, Oral Skills) and individual observation phrase <strong>items</strong>.</div>
        </div>`;
      } else if (S.typeKey === 'badgebanks') {
        infoBanner = `<div style="background:#f8fafc;border:1.5px solid #cbd5e1;border-radius:6px;padding:10px 12px;margin-bottom:14px;font-size:0.78rem;color:#334155;line-height:1.45;">
          <div style="font-weight:700;color:#0f172a;margin-bottom:2px;display:flex;align-items:center;justify-content:space-between;">
            <span>Custom Badges Database Guide</span>
            <span style="font-size:0.7rem;background:#e2e8f0;padding:2px 6px;border-radius:4px;color:#475569;">Class Management Badges</span>
          </div>
          <div>Manage custom badge sets that can be assigned per class in <strong>Class Management</strong>. Define <strong>icon</strong> (emoji or short text, max 8 chars), <strong>label</strong>, <strong>tone</strong> (positive/negative), <strong>meaning</strong>, <strong>coefficient</strong>, <strong>scope</strong> (individual/team/both), and behavior flags.</div>
        </div>`;
      } else if (S.typeKey === 'modebanks') {
        infoBanner = `<div style="background:#f8fafc;border:1.5px solid #cbd5e1;border-radius:6px;padding:10px 12px;margin-bottom:14px;font-size:0.78rem;color:#334155;line-height:1.45;">
          <div style="font-weight:700;color:#0f172a;margin-bottom:2px;display:flex;align-items:center;justify-content:space-between;">
            <span>Class Working Modes Guide</span>
            <span style="font-size:0.7rem;background:#e2e8f0;padding:2px 6px;border-radius:4px;color:#475569;">Class Management Presentation</span>
          </div>
          <div>Configure full-screen classroom working modes for <strong>Class Management</strong>. Define mode <strong>icon</strong>, <strong>name</strong>, keyboard <strong>shortcut</strong> (1–9), display <strong>title</strong>, visual <strong>animation</strong>, background <strong>sound</strong>, and volume. Modes project onto the presentation screen overlay.</div>
        </div>`;
      } else if (S.typeKey === 'rolebanks') {
        infoBanner = `<div style="background:#f8fafc;border:1.5px solid #cbd5e1;border-radius:6px;padding:10px 12px;margin-bottom:14px;font-size:0.78rem;color:#334155;line-height:1.45;">
          <div style="font-weight:700;color:#0f172a;margin-bottom:2px;display:flex;align-items:center;justify-content:space-between;">
            <span>Custom Roles Database Guide</span>
            <span style="font-size:0.7rem;background:#e2e8f0;padding:2px 6px;border-radius:4px;color:#475569;">Class Management Roles</span>
          </div>
          <div>Manage custom classroom role sets that can be assigned per class in <strong>Class Management</strong>. Define each role's <strong>role</strong> title and <strong>explanation</strong> / expectations for students.</div>
        </div>`;
      }

      if (isAdd) {
        const isWordbanks = S.typeKey === 'wordbanks';
        // Tab bar
        html += `<div style="display:flex;margin-bottom:14px;border:1.5px solid #bbb;border-radius:5px;overflow:hidden;">
      <button id="tab-btn-single" data-mdb-action="switch-add-tab" data-mdb-tab="single" style="flex:1;padding:6px 12px;font-size:0.82rem;font-weight:700;border:none;background:#111;color:#fff;cursor:pointer;"><img src="../assets/icons/file-text.svg" class="btn-icon" alt="" style="filter:brightness(0) invert(1);" /> ${t('mdbTabSingle')}</button>
      ${isWordbanks ? `<button id="tab-btn-lines" data-mdb-action="switch-add-tab" data-mdb-tab="lines" style="flex:1;padding:6px 12px;font-size:0.82rem;font-weight:700;border:none;background:#fff;color:#111;border-left:1.5px solid #bbb;cursor:pointer;"><img src="../assets/icons/word-card.svg" class="btn-icon" alt="" /> ${t('mdbTabWordLines', 'Words (Lines)')}</button>` : ''}
      <button id="tab-btn-bulk" data-mdb-action="switch-add-tab" data-mdb-tab="bulk" style="flex:1;padding:6px 12px;font-size:0.82rem;font-weight:700;border:none;background:#fff;color:#111;border-left:1.5px solid #bbb;cursor:pointer;"><img src="../assets/icons/table.svg" class="btn-icon" alt="" /> ${t('mdbTabBulkJson')}</button>
      <button id="tab-btn-ai" data-mdb-action="switch-add-tab" data-mdb-tab="ai" style="flex:1;padding:6px 12px;font-size:0.82rem;font-weight:700;border:none;background:#fff;color:#111;border-left:1.5px solid #bbb;cursor:pointer;"><img src="../assets/icons/sparkles.svg" class="btn-icon btn-icon-xs" alt="" /> ${t('mdbTabAiGenerate', 'Generate with AI')}</button>
    </div>`;

        html += infoBanner;

        // File selector (shared)
        if (S.files.length > 0) {
          html += `<div class="form-field">
        <label class="form-lbl">${t('mdbAddToFile')}</label>
        <select id="ff-_target">${S.files.map((f, i) => `<option value="${i}" ${i === targetFi ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}</select>
      </div>`;
        }

        // Single tab
        html += `<div id="tab-single-content">`;
        html += buildAiAutofillBannerHtml();
        if (!activeSchema.length) {
          html += `<div class="form-field">
        <label class="form-lbl">${t('mdbRecordJson')}</label>
        <textarea id="ff-_raw" rows="8">${escHtml('{}')}</textarea>
        <div class="form-hint">${t('mdbHintValidJson')}</div>
      </div>`;
        } else {
          for (const field of activeSchema) html += buildFieldInputHtml(field, {});
        }
        html += `</div>`;

        // Wordbank multi-line / separated tab (hidden by default, wordbanks only)
        if (isWordbanks) {
          const sepOptionsHtml = (window.MdbWordListParser && typeof window.MdbWordListParser.buildSeparatorOptionsHtml === 'function')
            ? window.MdbWordListParser.buildSeparatorOptionsHtml('auto', t)
            : `<option value="auto" selected>${esc(t('mdbSepAuto', 'Auto (lines, commas, ;)'))}</option>
               <option value="newline">${esc(t('mdbSepNewline', 'New line'))}</option>
               <option value="comma">${esc(t('mdbSepComma', 'Comma (,)'))}</option>
               <option value="semicolon">${esc(t('mdbSepSemicolon', 'Semicolon (;)'))}</option>
               <option value="space">${esc(t('mdbSepSpace', 'Space'))}</option>
               <option value="all">${esc(t('mdbSepAll', 'All (lines, , ; space)'))}</option>
               <option value="custom">${esc(t('mdbSepCustom', 'Custom...'))}</option>`;
          html += `<div id="tab-lines-content" class="hidden">
      <div class="form-field">
        <div class="mdb-word-lines-hd">
          <label class="form-lbl" for="ff-_wordLines">${t('mdbWordLinesLabel', 'Words (one per line, comma, semicolon, or space-separated)')}</label>
          <span id="word-lines-count" class="mdb-word-lines-count">${t('mdbWordLinesCount', '{count} words').replace('{count}', '0')}</span>
        </div>
        <div class="mdb-wl-toolbar">
          <div class="mdb-wl-sep-row">
            <label class="mdb-wl-inline-lbl" for="ff-_wordLinesSep">${esc(t('mdbSepLabel', 'Separator'))}</label>
            <select id="ff-_wordLinesSep" class="mdb-wl-sep-select" data-mdb-change="word-lines-sep">${sepOptionsHtml}</select>
            <input type="text" id="ff-_wordLinesCustomSep" class="mdb-wl-custom-sep hidden" data-mdb-input="word-lines-custom-sep" placeholder="${esc(t('mdbSepCustomPlaceholder', 'e.g. |'))}" maxlength="12" />
          </div>
          <div class="mdb-wl-url-row">
            <input type="url" id="ff-_wordLinesUrl" class="mdb-wl-url-input" placeholder="${esc(t('mdbUrlPlaceholder', 'https://example.com/article'))}" />
            <button type="button" id="ff-_wordLinesFetchBtn" class="btn btn-secondary btn-sm mdb-wl-fetch-btn" data-mdb-action="word-lines-fetch-url">
              <img src="../assets/icons/globe.svg" class="btn-icon btn-icon-xs" alt="" />
              <span>${esc(t('mdbUrlFetchBtn', 'Read URL'))}</span>
            </button>
          </div>
          <div id="ff-_wordLinesUrlStatus" class="mdb-wl-url-status hidden"></div>
        </div>
        <textarea id="ff-_wordLines" rows="10" data-mdb-input="word-lines" placeholder="${esc(t('mdbWordLinesPlaceholder', 'apple\nbanana\ncherry\n\nor: apple, banana, cherry\nor: apple banana cherry'))}"></textarea>
        <div class="form-hint">${t('mdbHintWordLines', 'Choose a separator above (including space or custom) or read words from a website URL. Empty entries are ignored and whitespace is trimmed.')}</div>
      </div>
      <label class="mdb-word-lines-dedup">
        <input type="checkbox" id="ff-_wordLinesSkipDup" checked />
        <span>${t('mdbWordLinesSkipDup', 'Skip words that already exist in the target file')}</span>
      </label>
      <div id="word-lines-err" class="form-err"></div>
    </div>`;
        }

        // Bulk tab (hidden by default)
        html += `<div id="tab-bulk-content" class="hidden">
      <div class="form-field">
        <label class="form-lbl">${t('mdbJsonArray')}</label>
        <textarea id="ff-_bulk" rows="13" placeholder='[\n {"field": "value"},\n {"field": "value"}\n]' style="font-family:monospace;font-size:0.8rem"></textarea>
        <div class="form-hint">${t('mdbHintBulkAdd')}</div>
        <div id="bulk-err" class="form-err"></div>
      </div>
    </div>`;

        // AI tab (hidden by default)
        html += `<div id="tab-ai-content" class="hidden"></div>`;

        return html;
      }

      // Edit mode
      if (fi !== null) {
        html += `<div class="form-source">${t('mdbFilePrefix')}<strong>${esc(S.files[fi].name)}</strong></div>`;
      }
      html += infoBanner;
      html += buildAiAutofillBannerHtml();
      if (!activeSchema.length) {
        html += `<div class="form-field">
      <label class="form-lbl">${t('mdbRecordJson')}</label>
      <textarea id="ff-_raw" rows="8">${escHtml(JSON.stringify(rec, null, 2) || '{}')}</textarea>
      <div class="form-hint">${t('mdbHintValidJson')}</div>
    </div>`;
        return html;
      }
      for (const field of activeSchema) html += buildFieldInputHtml(field, rec);
      return html;
    }

    function getWordLinesSeparatorOptions() {
      const sepEl = $('ff-_wordLinesSep');
      const customEl = $('ff-_wordLinesCustomSep');
      return {
        separator: sepEl ? sepEl.value : 'auto',
        customSeparator: customEl ? customEl.value : ''
      };
    }

    function syncWordLinesCustomSepUi() {
      const sepEl = $('ff-_wordLinesSep');
      const customEl = $('ff-_wordLinesCustomSep');
      if (customEl) customEl.classList.toggle('hidden', !sepEl || sepEl.value !== 'custom');
    }

    function parseWordLinesInput(rawText) {
      const sepOpts = getWordLinesSeparatorOptions();
      if (window.MdbWordListParser && typeof window.MdbWordListParser.parseWords === 'function') {
        return window.MdbWordListParser.parseWords(rawText, sepOpts);
      }
      const text = String(rawText || '');
      const hasNewline = /\r?\n/.test(text);
      const hasComma = text.includes(',');
      const mode = hasComma && hasNewline ? 'mixed' : hasComma ? 'comma' : 'line';
      const words = text.split(/[\r\n,]+/).map(s => s.trim()).filter(Boolean);
      return { words, mode };
    }

    async function fetchWordLinesFromUrl() {
      const parser = window.MdbWordListParser;
      const urlInput = $('ff-_wordLinesUrl');
      const fetchBtn = $('ff-_wordLinesFetchBtn');
      const statusEl = $('ff-_wordLinesUrlStatus');
      const linesEl = $('ff-_wordLines');
      if (!parser || !urlInput || !linesEl) return;

      const setStatus = (msg, isErr) => {
        if (!statusEl) return;
        if (!msg) {
          statusEl.textContent = '';
          statusEl.classList.add('hidden');
          statusEl.classList.remove('is-err');
          return;
        }
        statusEl.textContent = msg;
        statusEl.classList.remove('hidden');
        statusEl.classList.toggle('is-err', Boolean(isErr));
      };

      const rawUrl = urlInput.value.trim();
      if (!rawUrl) {
        setStatus(t('mdbUrlErrEmpty', 'Please enter a website URL.'), true);
        urlInput.focus();
        return;
      }

      if (fetchBtn) fetchBtn.disabled = true;
      setStatus(t('mdbUrlFetching', 'Reading website HTML...'), false);
      try {
        const res = await parser.fetchWebsiteWords(rawUrl, { minLength: 2, dedupe: true });
        if (!res || !res.ok) {
          const msg = (res && res.errorKey) ? t(res.errorKey, res.error) : ((res && res.error) || t('mdbUrlErrFetch', 'Failed to read website.'));
          setStatus(msg, true);
          return;
        }
        const sepOpts = getWordLinesSeparatorOptions();
        const joined = parser.joinWords(res.words, sepOpts.separator, sepOpts.customSeparator);
        const existing = linesEl.value.trim();
        const glue = sepOpts.separator === 'space' ? ' '
          : sepOpts.separator === 'comma' ? ', '
            : sepOpts.separator === 'semicolon' ? '; '
              : (sepOpts.separator === 'custom' && sepOpts.customSeparator) ? sepOpts.customSeparator
                : '\n';
        linesEl.value = existing ? (existing + glue + joined) : joined;
        updateWordLinesCount();
        let statusMsg = t('mdbUrlFetchedOk', 'Extracted {n} unique word(s) from page.').replace('{n}', String(res.uniqueCount));
        if (res.title) statusMsg += ` (${res.title})`;
        setStatus(statusMsg, false);
      } catch (err) {
        setStatus((err && err.message) ? err.message : String(err), true);
      } finally {
        if (fetchBtn) fetchBtn.disabled = false;
      }
    }

    function updateWordLinesCount() {
      const el = $('ff-_wordLines');
      const countEl = $('word-lines-count');
      if (!el || !countEl) return;
      const { words, mode } = parseWordLinesInput(el.value);
      const count = words.length;
      const tpl = count === 1
        ? t('mdbWordLinesCountSingular', '{count} word')
        : t('mdbWordLinesCount', '{count} words');
      let label = tpl.replace('{count}', String(count));
      if (count > 0) {
        const modeLabel = mode === 'comma'
          ? t('mdbWordLinesModeComma', 'comma-separated')
          : mode === 'semicolon'
            ? t('mdbWordLinesModeSemicolon', 'semicolon-separated')
            : mode === 'space'
              ? t('mdbWordLinesModeSpace', 'space-separated')
              : mode === 'custom'
                ? t('mdbWordLinesModeCustom', 'custom separator')
                : mode === 'mixed'
                  ? t('mdbWordLinesModeMixed', 'mixed separators')
                  : t('mdbWordLinesModeLine', 'per line');
        label += ` (${modeLabel})`;
      }
      countEl.textContent = label;
      const errEl = $('word-lines-err');
      if (errEl && count > 0) errEl.textContent = '';
    }

    function switchAddTab(tab) {
      const isBulk = tab === 'bulk';
      const isAi = tab === 'ai';
      const isLines = tab === 'lines';
      const isSingle = !isBulk && !isAi && !isLines;

      $('tab-single-content')?.classList.toggle('hidden', !isSingle);
      $('tab-lines-content')?.classList.toggle('hidden', !isLines);
      $('tab-bulk-content')?.classList.toggle('hidden', !isBulk);
      $('tab-ai-content')?.classList.toggle('hidden', !isAi);

      const tabs = [
        [isSingle, $('tab-btn-single')],
        [isLines, $('tab-btn-lines')],
        [isBulk, $('tab-btn-bulk')],
        [isAi, $('tab-btn-ai')]
      ];
      for (const [active, btn] of tabs) {
        if (!btn) continue;
        btn.style.background = active ? '#111' : '#fff';
        btn.style.color = active ? '#fff' : '#111';
        const img = btn.querySelector('.btn-icon');
        if (img) img.style.filter = active ? 'brightness(0) invert(1)' : 'none';
      }

      if (isLines) {
        updateWordLinesCount();
        $('ff-_wordLines')?.focus();
      } else if (isAi && window.MdbAi && typeof window.MdbAi.renderAddAiTabContent === 'function') {
        const aiWrap = $('tab-ai-content');
        if (aiWrap && !aiWrap.hasChildNodes()) {
          window.MdbAi.renderAddAiTabContent(aiWrap);
        }
      }

      _syncEditFooterForAddTab(isAi ? 'ai' : isLines ? 'lines' : isBulk ? 'bulk' : 'single');
    }

    async function submitEdit(opts) {
      const keepOpen = !!(opts && opts.keepOpen);
      const silent = !!(opts && opts.silent);
      const fail = (msg) => {
        if (!silent && msg) showToast(msg, true);
        return false;
      };
      const schema = _activeFormSchema || getMergedFormSchema(S.editFI !== null && S.files[S.editFI] ? S.files[S.editFI].records[S.editRI] : {});
      if (S.editMode === 'add') {
        const aiTabEl = $('tab-ai-content');
        if (aiTabEl && !aiTabEl.classList.contains('hidden')) {
          if (window.MdbAi && typeof window.MdbAi.insertAddModalAiRecords === 'function') {
            await window.MdbAi.insertAddModalAiRecords();
          }
          return;
        }

        const bulkEl = $('ff-_bulk');
        const isBulk = bulkEl && !$('tab-bulk-content').classList.contains('hidden');

        const targetEl = $('ff-_target');
        const fi = targetEl ? Number(targetEl.value) : 0;

        // Load the target file first if it hasn't been read yet — ensures varName is set
        // and existing records are not overwritten.
        if (S.files[fi].status === 'pending') {
          await loadFileContent(fi, getTypeDef(S.typeKey));
          if (S.files[fi].status !== 'loaded') {
            showToast(t('mdbAlertLoadTargetFailed'), true);
            return;
          }
        }

        const linesEl = $('ff-_wordLines');
        const isLines = linesEl && !$('tab-lines-content')?.classList.contains('hidden');
        if (isLines) {
          const errEl = $('word-lines-err');
          if (errEl) errEl.textContent = '';
          const { words: rawWords } = parseWordLinesInput(linesEl.value);
          if (!rawWords.length) {
            if (errEl) errEl.textContent = t('mdbErrWordLinesEmpty', 'Enter at least one word (per line or comma-separated).');
            return;
          }
          const skipDup = Boolean($('ff-_wordLinesSkipDup')?.checked);
          const seen = new Set();
          if (skipDup) {
            for (const rec of S.files[fi].records) {
              const existing = String(rec?.word || rec?.w || '').trim().toLowerCase();
              if (existing) seen.add(existing);
            }
          }
          const fileLang = resolveSourceRecordLanguage(S.files[fi], null);
          const newRecords = [];
          let skipped = 0;
          for (const w of rawWords) {
            const norm = w.toLowerCase();
            if (skipDup && seen.has(norm)) {
              skipped++;
              continue;
            }
            if (skipDup) seen.add(norm);
            const draft = { word: w };
            if (fileLang) draft.sourceLanguage = fileLang;
            const rec = ensureWordbankRecordId(draft);
            indexRecord(rec);
            newRecords.push(rec);
          }
          if (!newRecords.length) {
            if (errEl) errEl.textContent = t('mdbErrWordLinesAllDup', 'All entered words already exist in the target file.');
            return;
          }
          S.files[fi].records.push(...newRecords);
          if (!await saveFile(fi)) {
            S.files[fi].records.splice(-newRecords.length, newRecords.length);
            return;
          }
          try {
            const _chan = new BroadcastChannel('cmt_data_sync');
            _chan.postMessage({ file: 'vocab.json', type: 'vocab', action: 'updated', count: newRecords.length });
          } catch (_) {}
          const toastMsg = skipped > 0
            ? t('mdbToastWordLinesAddedSkipped', 'Added {count} word(s) ({skipped} duplicate(s) skipped).')
                .replace('{count}', String(newRecords.length))
                .replace('{skipped}', String(skipped))
            : t('mdbToastWordLinesAdded', 'Added {count} word(s).')
                .replace('{count}', String(newRecords.length));
          showToast(toastMsg);
          closeEdit();
          S.schema = buildSchema(getAllRecords());
          renderAll();
          return;
        }

        if (isBulk) {
          let records;
          try {
            records = JSON.parse(bulkEl.value);
            if (!Array.isArray(records)) throw new Error('Must be a JSON array');
            if (!records.length) throw new Error('Array is empty');
            if (!records.every(r => r && typeof r === 'object' && !Array.isArray(r))) throw new Error('All items must be objects');
          } catch (e) {
            $('bulk-err').textContent = e.message;
            return;
          }
          normalizeRecords(records, S.typeKey);
          if (S.typeKey === 'wordbanks') records.forEach(r => ensureWordbankRecordId(r));
          S.files[fi].records.push(...records);
          if (!await saveFile(fi)) { S.files[fi].records.splice(-records.length, records.length); return; }
          closeEdit();
          S.schema = buildSchema(getAllRecords());
          renderAll();
          return;
        }

        const rawEl = $('ff-_raw');
        let values;
        if (rawEl) {
          try { values = JSON.parse(rawEl.value); }
          catch { showToast(t('mdbAlertInvalidJson'), true); return; }
        } else {
          values = readFormValues(schema);
        }

        if (S.typeKey === 'badgebanks') {
          const icon = String(values.icon || '').trim();
          const label = String(values.label || '').trim();
          if (!icon) { showToast(t('mdbErrBadgeIconReq', 'Badge icon is required (emoji or text max 8 chars).'), true); return; }
          if (icon.length > 8) { showToast(t('mdbErrBadgeIconTooLong', 'Badge icon must be at most 8 characters.'), true); return; }
          if (!label) { showToast(t('mdbErrBadgeLabelReq', 'Badge label is required.'), true); return; }
          const key = `${icon}|${label}`.toLowerCase();
          const exists = S.files[fi].records.some(r => `${r.icon}|${r.label}`.toLowerCase() === key);
          if (exists) { showToast(t('mdbErrBadgeDuplicate', 'A badge with this icon and label already exists in this file.'), true); return; }
          if (values.coefficient !== undefined && values.coefficient !== null && values.coefficient !== '') {
            const num = Number(values.coefficient);
            values.coefficient = Number.isFinite(num) ? num : 1;
          } else {
            values.coefficient = 1;
          }
        } else if (S.typeKey === 'modebanks') {
          const name = String(values.name || '').trim();
          const icon = String(values.icon || '').trim();
          if (!name) { showToast(t('mdbErrModeNameReq', 'Mode name is required.'), true); return; }
          if (!icon) { showToast(t('mdbErrModeIconReq', 'Mode icon is required.'), true); return; }
          const exists = S.files[fi].records.some(r => String(r.name || '').trim().toLowerCase() === name.toLowerCase());
          if (exists) { showToast(t('mdbErrModeDuplicate', 'A mode with this name already exists in this file.'), true); return; }
          if (typeof ModeSets !== 'undefined' && typeof ModeSets.normalizeMode === 'function') {
            values = ModeSets.normalizeMode(values, S.files[fi].records.length);
          }
        } else if (S.typeKey === 'rolebanks') {
          const role = String(values.role || '').trim();
          if (!role) { showToast(t('mdbErrRoleTitleReq', 'Role title is required.'), true); return; }
          const exists = S.files[fi].records.some(r => String(r.role || '').trim().toLowerCase() === role.toLowerCase());
          if (exists) { showToast(t('mdbErrRoleDuplicate', 'A role with this title already exists in this file.'), true); return; }
          if (typeof RoleSets !== 'undefined' && typeof RoleSets.normalizeRole === 'function') {
            values = RoleSets.normalizeRole(values) || { role, explanation: String(values.explanation || '').trim() };
          }
        }

        if (S.typeKey === 'wordbanks') {
          if (typeof values.ipa === 'string') values.ipa = stripIpa(values.ipa);
          ensureWordbankRecordId(values);
        }
        indexRecord(values);
        S.files[fi].records.push(values);
        if (!await saveFile(fi)) return;
        if (window.MdbDatabaseVerifier && typeof window.MdbDatabaseVerifier.verifySingleRecord === 'function') {
          const newIdx = S.files[fi].records.length - 1;
          window.MdbDatabaseVerifier.verifySingleRecord(values, S.typeKey, S.files[fi].name, {
            existingRecords: S.files[fi].records,
            recordIndex: newIdx,
            source: 'create'
          }).then(function (vres) {
            if (vres && vres.added > 0) {
              showToast(t('mdbDbvFoundOnSave', 'Recorded {n} verification issue(s).').replace('{n}', String(vres.added)), true);
            }
          }).catch(() => {});
        }
      } else {
        const rawEl = $('ff-_raw');
        let values;
        if (rawEl) {
          try { values = JSON.parse(rawEl.value); }
          catch { return fail(t('mdbAlertInvalidJson')); }
        } else {
          values = readFormValues(schema);
        }
        const { editFI: fi, editRI: ri } = S;

        if (S.typeKey === 'badgebanks') {
          const icon = String(values.icon || '').trim();
          const label = String(values.label || '').trim();
          if (!icon) return fail(t('mdbErrBadgeIconReq', 'Badge icon is required (emoji or text max 8 chars).'));
          if (icon.length > 8) return fail(t('mdbErrBadgeIconTooLong', 'Badge icon must be at most 8 characters.'));
          if (!label) return fail(t('mdbErrBadgeLabelReq', 'Badge label is required.'));
          const key = `${icon}|${label}`.toLowerCase();
          const exists = S.files[fi].records.some((r, idx) => idx !== ri && `${r.icon}|${r.label}`.toLowerCase() === key);
          if (exists) return fail(t('mdbErrBadgeDuplicate', 'A badge with this icon and label already exists in this file.'));
          if (values.coefficient !== undefined && values.coefficient !== null && values.coefficient !== '') {
            const num = Number(values.coefficient);
            values.coefficient = Number.isFinite(num) ? num : 1;
          } else {
            values.coefficient = 1;
          }
        } else if (S.typeKey === 'modebanks') {
          const name = String(values.name || '').trim();
          const icon = String(values.icon || '').trim();
          if (!name) return fail(t('mdbErrModeNameReq', 'Mode name is required.'));
          if (!icon) return fail(t('mdbErrModeIconReq', 'Mode icon is required.'));
          const exists = S.files[fi].records.some((r, idx) => idx !== ri && String(r.name || '').trim().toLowerCase() === name.toLowerCase());
          if (exists) return fail(t('mdbErrModeDuplicate', 'A mode with this name already exists in this file.'));
          const existing = S.files[fi].records[ri] || {};
          if (!rawEl) {
            delete values.text;
            delete values.picture;
            delete values.sound;
          }
          if (typeof ModeSets !== 'undefined' && typeof ModeSets.normalizeMode === 'function') {
            values = ModeSets.normalizeMode({
              id: existing.id,
              isBuiltIn: existing.isBuiltIn,
              ...values
            }, ri);
          }
        } else if (S.typeKey === 'rolebanks') {
          const role = String(values.role || '').trim();
          if (!role) return fail(t('mdbErrRoleTitleReq', 'Role title is required.'));
          const exists = S.files[fi].records.some((r, idx) => idx !== ri && String(r.role || '').trim().toLowerCase() === role.toLowerCase());
          if (exists) return fail(t('mdbErrRoleDuplicate', 'A role with this title already exists in this file.'));
          if (typeof RoleSets !== 'undefined' && typeof RoleSets.normalizeRole === 'function') {
            values = RoleSets.normalizeRole(values) || { role, explanation: String(values.explanation || '').trim() };
          }
        }

        if (S.typeKey === 'wordbanks') {
          if (typeof values.ipa === 'string') values.ipa = stripIpa(values.ipa);
          ensureWordbankRecordId(values, S.files[fi].records[ri]);
        }
        S.files[fi].records[ri] = { ...S.files[fi].records[ri], ...values };
        if (window.MdbDatabaseVerifier && typeof window.MdbDatabaseVerifier.verifySingleRecord === 'function') {
          const updatedRec = S.files[fi].records[ri];
          window.MdbDatabaseVerifier.verifySingleRecord(updatedRec, S.typeKey, S.files[fi].name, {
            existingRecords: S.files[fi].records,
            recordIndex: ri,
            source: 'edit'
          }).catch(() => {});
        }
        indexRecord(S.files[fi].records[ri]);
        if (!await saveFile(fi)) return false;
      }

      // Synchronize competence links if saving a competence record
      if (S.typeKey === 'competences' || S.typeKey === 'descriptors') {
        if (typeof CompetenceAggregatorService !== 'undefined') {
          try {
            const fi = S.editMode === 'add' ? (Number($('ff-_target')?.value) || 0) : S.editFI;
            const savedRec = S.editMode === 'add'
              ? S.files[fi].records[S.files[fi].records.length - 1]
              : S.files[fi].records[S.editRI];
            if (savedRec) {
              const currentFileName = S.files[fi]?.name || '';
              const myKey = currentFileName ? `${currentFileName}::${savedRec.id}` : savedRec.id;
              const targetIds = Array.isArray(savedRec.linkedCompetenceIds) ? savedRec.linkedCompetenceIds : [];
              const links = await CompetenceAggregatorService.loadCompetenceLinks(true);
              const filteredLinks = links.filter(l => {
                const s = String(l.source || '').trim();
                const t = String(l.target || '').trim();
                return !(s === myKey || s === savedRec.id || t === myKey || t === savedRec.id);
              });
              targetIds.forEach(tid => {
                filteredLinks.push({
                  source: myKey,
                  target: tid,
                  relation: 'related'
                });
              });
              await CompetenceAggregatorService.saveCompetenceLinks(filteredLinks);
            }
          } catch (e) {
            console.warn('Failed to sync competence links:', e);
          }
        }
      }

      // Synchronize criterion competence links in LinksService
      if (S.typeKey === 'criteria') {
        try {
          const fi = S.editMode === 'add' ? (Number($('ff-_target')?.value) || 0) : S.editFI;
          const savedRec = S.editMode === 'add'
            ? S.files[fi].records[S.files[fi].records.length - 1]
            : S.files[fi].records[S.editRI];
          if (savedRec && typeof LinksService !== 'undefined') {
            const critId = String(savedRec.id || savedRec.name || '').trim();
            if (critId) {
              const critUrn = 'cmt:criterion:' + critId;
              const targetCompIds = Array.isArray(savedRec.competenceIds) ? savedRec.competenceIds : [];
              for (const cid of targetCompIds) {
                await LinksService.addLink(critUrn, 'cmt:competence:' + cid, { label: savedRec.name || critId });
              }
            }
          }
        } catch (errCrit) {
          console.warn('Failed to link criterion to competence:', errCrit);
        }
      }

      // Broadcast changes & register entity links for saved record
      try {
        const fi = S.editMode === 'add' ? (Number($('ff-_target')?.value) || 0) : S.editFI;
        const ri = S.editMode === 'add' ? (S.files[fi]?.records?.length - 1) : S.editRI;
        const savedRec = (fi !== null && ri !== null && ri >= 0) ? S.files[fi]?.records?.[ri] : null;
        if (savedRec && typeof LinksService !== 'undefined') {
          const meta = getRecordUrnAndMeta(fi, ri);
          if (meta && meta.urn) {
            if (typeof LinksService.registerEntity === 'function') {
              await LinksService.registerEntity(meta.urn, {
                title: meta.title,
                label: meta.title,
                subtitle: meta.subtitle,
                type: meta.type,
                classId: savedRec.classId,
                level: savedRec.level,
                theme: savedRec.theme
              });
            }
            if (S._incomingLinkContext && S._incomingLinkContext.targetUrn && typeof LinksService.addLink === 'function') {
              await LinksService.addLink(meta.urn, S._incomingLinkContext.targetUrn, { label: meta.title });
              S._incomingLinkContext = null;
            }
          }
        }
        if (S.typeKey === 'wordbanks') {
          const _chan = new BroadcastChannel('cmt_data_sync');
          _chan.postMessage({ file: 'vocab.json', type: 'vocab', action: 'updated', word: savedRec?.word });
        }
      } catch (_) {}

      if (keepOpen) {
        S.schema = buildSchema(getAllRecords());
        renderTable();
        return true;
      }
      closeEdit({ skipFlush: true });
      S.schema = buildSchema(getAllRecords());
      renderAll();
      return true;
    }

    function readFormValues(schema) {
      const result = {};
      const fields = schema || [];
      const keysProcessed = new Set();

      for (const field of fields) {
        const el = $(`ff-${field.key}`);
        if (!el) continue;
        keysProcessed.add(field.key);
        if (field.type === 'boolean') result[field.key] = el.checked;
        else if (field.type === 'number') result[field.key] = el.value === '' ? null : Number(el.value);
        else if (field.key === 'scoringDecisions' || field.key === 'markingDecisions') {
          const trimmed = el.value.trim();
          if (!trimmed || trimmed === '[]' || trimmed === '[object Object]' || trimmed.toLowerCase().includes('object object')) {
            result[field.key] = [];
          } else if (trimmed.startsWith('[')) {
            try {
              const parsed = JSON.parse(trimmed);
              result[field.key] = Array.isArray(parsed) ? parsed : [];
            } catch (_) {
              result[field.key] = [];
            }
          } else if (trimmed.startsWith('{')) {
            try {
              const parsed = JSON.parse(trimmed);
              result[field.key] = parsed ? [parsed] : [];
            } catch (_) {
              result[field.key] = [];
            }
          } else {
            const lines = trimmed.split('\n').map(s => s.trim()).filter(Boolean);
            result[field.key] = lines.length ? [{ classTitle: 'All', testName: 'General', rules: lines }] : [];
          }
        } else if (field.type === 'array') {
          const sep = field.longArray ? '\n' : ',';
          const s = el.value.trim();
          result[field.key] = s ? s.split(sep).map(x => x.trim()).filter(Boolean) : [];
        } else if (field.type === 'object') {
          if (isStructuredObjectField(S.typeKey, field.key)) {
            const rawVal = el.value.trim();
            const obj = {};
            if (rawVal.startsWith('{') && rawVal.endsWith('}')) {
              try {
                const parsed = JSON.parse(rawVal);
                if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                  for (const [k, v] of Object.entries(parsed)) {
                    if (v !== undefined && v !== null && String(v).trim() && !String(v).toLowerCase().includes('object object')) {
                      if (field.key === 'thresholds') {
                        const num = Number(v);
                        obj[k] = isNaN(num) ? v : num;
                      } else {
                        obj[k] = String(v).trim();
                      }
                    }
                  }
                }
              } catch (_) {}
            } else if (rawVal) {
              const lines = rawVal.split('\n');
              for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed) continue;
                const colonIdx = trimmed.indexOf(':');
                if (colonIdx > 0) {
                  const gradeKey = trimmed.substring(0, colonIdx).trim();
                  const valStr = trimmed.substring(colonIdx + 1).trim();
                  if (gradeKey && valStr && !valStr.toLowerCase().includes('object object')) {
                    if (field.key === 'thresholds') {
                      const num = Number(valStr);
                      obj[gradeKey] = isNaN(num) ? valStr : num;
                    } else {
                      obj[gradeKey] = valStr;
                    }
                  }
                }
              }
            }
            result[field.key] = obj;
          } else {
            try { result[field.key] = JSON.parse(el.value); }
            catch { result[field.key] = el.value; }
          }
        } else {
          result[field.key] = el.value;
        }
      }

      document.querySelectorAll('[id^="ff-"]').forEach(el => {
        const key = el.id.replace('ff-', '');
        if (key.startsWith('_') || keysProcessed.has(key)) return;
        if (key === 'scoringDecisions' || key === 'markingDecisions') {
          const trimmed = el.value.trim();
          if (!trimmed || trimmed === '[]' || trimmed === '[object Object]' || trimmed.toLowerCase().includes('object object')) {
            result[key] = [];
          } else if (trimmed.startsWith('[')) {
            try {
              const parsed = JSON.parse(trimmed);
              result[key] = Array.isArray(parsed) ? parsed : [];
            } catch (_) {
              result[key] = [];
            }
          } else if (trimmed.startsWith('{')) {
            try {
              const parsed = JSON.parse(trimmed);
              result[key] = parsed ? [parsed] : [];
            } catch (_) {
              result[key] = [];
            }
          } else {
            const lines = trimmed.split('\n').map(s => s.trim()).filter(Boolean);
            result[key] = lines.length ? [{ classTitle: 'All', testName: 'General', rules: lines }] : [];
          }
          return;
        }
        result[key] = el.value;
      });

      return result;
    }

    function _finalizeCloseEdit() {
      $('edit-bg').classList.add('hidden');
      S.editMode = S.editFI = S.editRI = null;
      _activeFormSchema = null;
      _activeFormCompDraft = [];
      _setEditModalAutosaveUi(false);
      _syncEditFooterForAddTab('single');
      if (window.MdbAi && typeof window.MdbAi.resetAddModalState === 'function') {
        window.MdbAi.resetAddModalState();
      }
    }

    function closeEdit(opts) {
      const shouldFlush = !(opts && opts.skipFlush) && S.editMode === 'edit' && _mdbEditAutosave;
      if (shouldFlush && !_mdbEditClosing && _mdbEditAutosave.isDirty()) {
        _mdbEditClosing = true;
        Promise.resolve(_mdbEditAutosave.flush('close')).finally(() => {
          _mdbEditClosing = false;
          _finalizeCloseEdit();
        });
        return;
      }
      _finalizeCloseEdit();
    }

    // ─────────────────────────────────────────────────────────────────────
    // CRITERIA COMPETENCE LINKER & PICKER
    // ─────────────────────────────────────────────────────────────────────
    let _allAvailableCompetences = [];
    let _loadingAvailableCompetences = false;
    let _activeFormCompDraft = [];
    let _compPickerDraftSelected = new Set();
    let _compPickerFilters = {
      search: '',
      category: 'all',
      level: 'all',
      year: 'all',
      selectedOnly: false
    };

    async function loadAllAvailableCompetences() {
      if (_allAvailableCompetences.length && !_loadingAvailableCompetences) return _allAvailableCompetences;
      _loadingAvailableCompetences = true;
      const compMap = new Map();

      function addOrUpdateComp(item) {
        if (!item || typeof item !== 'object') return;
        const id = String(item.id || item.code || item.title || '').trim();
        if (!id) return;
        const year = String(item.yearLevel || item.year || item.grade || '').trim();
        const category = String(item.category || item.domain || item.competence || item.subject || '').trim();
        const level = String(item.level || '').trim();
        const subject = String(item.subjectId || item.subject || '').trim();
        const title = String(item.title || item.name || '').trim();
        const code = String(item.code || '').trim();
        const description = String(item.description || '').trim();

        if (!compMap.has(id)) {
          compMap.set(id, {
            id,
            code,
            title: title || code || id,
            description,
            level,
            year,
            category,
            subject
          });
        } else {
          const existing = compMap.get(id);
          if (!existing.code && code) existing.code = code;
          if (!existing.title && title) existing.title = title;
          if (!existing.description && description) existing.description = description;
          if (!existing.category && category) existing.category = category;
          if (!existing.level && level) existing.level = level;
          if (!existing.year && year) existing.year = year;
        }
      }

      // 1. From typeCache / _gsc if already loaded
      if (typeCache['competences']) {
        for (const f of typeCache['competences']) {
          if (Array.isArray(f.records)) f.records.forEach(addOrUpdateComp);
        }
      }
      if (_gsc['competences']) {
        for (const fn of Object.keys(_gsc['competences'])) {
          const entry = _gsc['competences'][fn];
          if (entry && Array.isArray(entry.records)) entry.records.forEach(addOrUpdateComp);
        }
      }

      // 2. From localStorage
      try {
        const stored = localStorage.getItem('cmt-lesson-competences') || localStorage.getItem('cmt-lesson-descriptors');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (Array.isArray(parsed)) parsed.forEach(addOrUpdateComp);
        }
      } catch (_) {}

      // 3. User root files & customCompetences directory via Desktop
      if (window.Desktop && typeof Desktop.readText === 'function') {
        try {
          let res = await Desktop.readText('user', 'lesson-competences.json');
          if (!res || !res.ok) res = await Desktop.readText('user', 'lesson-descriptors.json');
          if (res && res.ok && res.content) {
            const list = _parseRecords(res.content);
            if (Array.isArray(list)) list.forEach(addOrUpdateComp);
          }
        } catch (_) {}

        try {
          if (typeof Desktop.listFiles === 'function') {
            const filesRes = await Desktop.listFiles('customCompetences', { extensions: ['.js'] });
            let flist = _normalizeFileList(filesRes);
            if (!flist.length) {
              const legacyRes = await Desktop.listFiles('customDescriptors', { extensions: ['.js'] });
              flist = _normalizeFileList(legacyRes);
            }
            const compContents = await Promise.all(flist.map(async (item) => {
              const fn = typeof item === 'string' ? item : item.filename;
              if (!fn) return null;
              let raw = await Desktop.readText('customCompetences', fn);
              if (!raw || !raw.ok) raw = await Desktop.readText('customDescriptors', fn);
              return (raw && raw.ok && raw.content) ? raw.content : null;
            }));
            for (const content of compContents) {
              if (!content) continue;
              const recs = _parseRecords(content);
              if (Array.isArray(recs)) recs.forEach(addOrUpdateComp);
            }
          }
        } catch (_) {}
      }

      _allAvailableCompetences = Array.from(compMap.values());
      _loadingAvailableCompetences = false;
      return _allAvailableCompetences;
    }

    function findAvailableCompetence(idOrCode) {
      if (!idOrCode) return null;
      const q = String(idOrCode).trim().toLowerCase();
      return _allAvailableCompetences.find(c =>
        (c.id && String(c.id).toLowerCase() === q) ||
        (c.code && String(c.code).toLowerCase() === q)
      ) || null;
    }

    let _activeCompFieldKey = 'competenceIds';
    let _currentEditingCompId = null;

    function initCriteriaCompField(rec, fieldKey = 'competenceIds') {
      _activeCompFieldKey = fieldKey;
      _currentEditingCompId = (fieldKey === 'linkedCompetenceIds' && rec) ? (rec.id || rec.code || null) : null;
      const raw = rec ? rec[fieldKey] : null;
      _activeFormCompDraft = Array.isArray(raw)
        ? [...raw]
        : (typeof raw === 'string' ? raw.split(',').map(s => s.trim()).filter(Boolean) : []);
      renderFormCompChips();
      loadAllAvailableCompetences().then(() => {
        renderFormCompChips();
      });
    }

    function renderFormCompChips() {
      const wrapId = _activeCompFieldKey === 'linkedCompetenceIds' ? 'mdb-comp-linked-chips-wrap' : 'mdb-crit-comp-chips-wrap';
      const inputId = `ff-${_activeCompFieldKey}`;
      const wrap = $(wrapId);
      const input = $(inputId);
      if (!wrap) return;
      if (input) input.value = _activeFormCompDraft.join(', ');

      if (!_activeFormCompDraft.length) {
        wrap.innerHTML = `<span style="font-size:0.8rem;color:#94a3b8;font-style:italic;" data-i18n="mdbNoCompetencesLinked">${t('mdbNoCompetencesLinked')}</span>`;
        return;
      }

      wrap.innerHTML = _activeFormCompDraft.map(cid => {
        const comp = findAvailableCompetence(cid);
        const code = comp?.code || cid;
        const dbText = comp?._sourceDb ? ` [${comp._sourceDb}]` : '';
        const title = comp?.title ? `${comp.code ? comp.code + ': ' : ''}${comp.title}${dbText}` : (comp?.code || cid);
        return `<span class="crit-comp-chip" style="display:inline-flex;align-items:center;gap:5px;background:#eff6ff;border:1.5px solid #bfdbfe;border-radius:4px;padding:3px 8px;font-size:0.78rem;color:#1e40af;max-width:100%;" title="${esc(title)}">
          <strong style="color:#1d4ed8;">${esc(code)}</strong>
          ${comp?._sourceDb ? `<span style="font-size:0.7rem;background:#dbeafe;color:#1e3a8a;border-radius:3px;padding:0 4px;">${esc(comp._sourceDb)}</span>` : ''}
          ${comp?.title && comp.title !== code ? `<span style="color:#334155;max-width:160px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(comp.title)}</span>` : ''}
          <button type="button" data-mdb-action="remove-comp-chip" data-mdb-cid="${esc(cid)}" style="border:none;background:none;color:#94a3b8;font-weight:700;font-size:0.85rem;cursor:pointer;padding:0 2px;line-height:1;margin-left:2px;" title="Remove"><img src="../assets/icons/close.svg" class="btn-icon" alt="" style="width:12px;height:12px;" /></button>
        </span>`;
      }).join('');
    }

    function removeFormCompChip(cid) {
      _activeFormCompDraft = _activeFormCompDraft.filter(id => id !== cid);
      renderFormCompChips();
    }

    async function openMdbCompetencePicker(targetField = 'competenceIds') {
      _activeCompFieldKey = targetField;
      const input = $(`ff-${targetField}`);
      if (input && input.value) {
        _activeFormCompDraft = input.value.split(',').map(s => s.trim()).filter(Boolean);
      }
      await loadAllAvailableCompetences();
      _compPickerDraftSelected = new Set(_activeFormCompDraft);
      _compPickerFilters = {
        search: '',
        category: 'all',
        level: 'all',
        year: 'all',
        selectedOnly: false
      };

      const catSel = $('mdb-comp-filter-category');
      const lvlSel = $('mdb-comp-filter-level');
      const yrSel = $('mdb-comp-filter-year');
      const searchInput = $('mdb-comp-picker-search');
      if (searchInput) searchInput.value = '';

      if (catSel) {
        const cats = new Set();
        _allAvailableCompetences.forEach(c => { if (c.category) cats.add(c.category); });
        catSel.innerHTML = `<option value="all" data-i18n="gsCompFilterAllDomains">${t('gsCompFilterAllDomains')}</option>` +
          Array.from(cats).sort().map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
        catSel.value = 'all';
      }

      if (lvlSel) {
        const lvls = new Set();
        _allAvailableCompetences.forEach(c => { if (c.level) lvls.add(c.level); });
        lvlSel.innerHTML = `<option value="all" data-i18n="gsCompFilterAllLevels">${t('gsCompFilterAllLevels')}</option>` +
          Array.from(lvls).sort().map(l => `<option value="${esc(l)}">${esc(l)}</option>`).join('');
        lvlSel.value = 'all';
      }

      if (yrSel) {
        const yrs = new Set();
        _allAvailableCompetences.forEach(c => {
          const y = c.yearLevel || c.year;
          if (y && y !== 'all') yrs.add(y);
        });
        yrSel.innerHTML = `<option value="all" data-i18n="gsCompFilterAllYears">${t('gsCompFilterAllYears')}</option>` +
          Array.from(yrs).sort((a, b) => String(a).localeCompare(String(b), undefined, { numeric: true })).map(y => `<option value="${esc(y)}">${esc(y)}</option>`).join('');
        yrSel.value = 'all';
      }

      // Pre-populate year/level filters if active DB file is linked to a class or level
      try {
        const fileUrn = typeof getActiveFileUrn === 'function' ? getActiveFileUrn() : '';
        if (fileUrn && typeof LinksService !== 'undefined') {
          const links = LinksService.getLinksForSync ? LinksService.getLinksForSync(fileUrn) : await LinksService.getLinksFor(fileUrn);
          const clsLink = (links || []).find(l => l.otherUrn && l.otherUrn.startsWith('cmt:class:'));
          const lvlLink = (links || []).find(l => l.otherUrn && l.otherUrn.startsWith('cmt:level:'));
          let targetLvl = lvlLink ? lvlLink.otherUrn.slice('cmt:level:'.length) : '';
          if (clsLink && typeof CompetenceAggregatorService !== 'undefined') {
            const cid = clsLink.otherUrn.slice('cmt:class:'.length);
            const meta = await CompetenceAggregatorService.getGroupMetadata(cid);
            if (meta && (meta.level || meta.yearLevel || meta.year)) {
              targetLvl = meta.level || meta.yearLevel || meta.year;
            }
          }
          if (targetLvl) {
            const tLow = String(targetLvl).toLowerCase().trim();
            if (yrSel) {
              let matchedY = false;
              for (let i = 0; i < yrSel.options.length; i++) {
                const v = (yrSel.options[i].value || '').toLowerCase().trim();
                if (v !== 'all' && v !== '' && v === tLow) {
                  yrSel.selectedIndex = i;
                  _compPickerFilters.year = yrSel.value;
                  matchedY = true;
                  break;
                }
              }
              if (!matchedY) {
                const nm = tLow.match(/(?:^|\D)([1-6])(?:\D|$)/);
                if (nm) {
                  const re = new RegExp('(?:^|\\D)' + nm[1] + '(?:[eè]me?|e|th)?(?:\\D|$)', 'i');
                  for (let i = 0; i < yrSel.options.length; i++) {
                    const v = (yrSel.options[i].value || '').toLowerCase().trim();
                    if (v !== 'all' && v !== '' && re.test(v)) {
                      yrSel.selectedIndex = i;
                      _compPickerFilters.year = yrSel.value;
                      break;
                    }
                  }
                }
              }
            }
            if (lvlSel) {
              for (let i = 0; i < lvlSel.options.length; i++) {
                const v = (lvlSel.options[i].value || '').toLowerCase().trim();
                if (v !== 'all' && v !== '' && (v === tLow || (tLow.length >= 2 && (v.includes(tLow) || tLow.includes(v))))) {
                  lvlSel.selectedIndex = i;
                  _compPickerFilters.level = lvlSel.value;
                  break;
                }
              }
            }
          }
        }
      } catch (_) {}

      const showSelBtn = $('mdb-comp-filter-show-selected');
      if (showSelBtn) {
        showSelBtn.style.background = '#fff';
        showSelBtn.style.color = '#111';
      }

      renderMdbCompPickerList();
      $('mdb-comp-picker-bg').classList.remove('hidden');
      if (searchInput) searchInput.focus();
    }

    function getFilteredMdbCompetences() {
      const q = String(_compPickerFilters.search || '').toLowerCase().trim();
      const fc = _compPickerFilters.category;
      const fl = _compPickerFilters.level;
      const fy = _compPickerFilters.year;
      const fSelected = _compPickerFilters.selectedOnly;

      return _allAvailableCompetences.filter(c => {
        if (_currentEditingCompId && (c.id === _currentEditingCompId || c.code === _currentEditingCompId || c.qualifiedId === _currentEditingCompId)) {
          return false;
        }
        if (fSelected && !_compPickerDraftSelected.has(c.id)) return false;
        if (fc !== 'all' && c.category !== fc) return false;
        if (fl !== 'all' && c.level !== fl) return false;
        if (fy !== 'all' && (c.yearLevel || c.year) !== fy) return false;
        if (!q) return true;
        return (c.code && c.code.toLowerCase().includes(q)) ||
               (c.title && c.title.toLowerCase().includes(q)) ||
               (c.description && c.description.toLowerCase().includes(q)) ||
               (c._sourceDb && c._sourceDb.toLowerCase().includes(q)) ||
               (c.category && c.category.toLowerCase().includes(q)) ||
               (c.level && c.level.toLowerCase().includes(q)) ||
               (c.year && c.year.toLowerCase().includes(q));
      });
    }

    function renderMdbCompPickerList() {
      const listEl = $('mdb-comp-picker-list');
      const countEl = $('mdb-comp-picker-count');
      if (!listEl) return;

      const filtered = getFilteredMdbCompetences();

      if (countEl) {
        countEl.textContent = tFmt('mdbSelectedCount', { n: _compPickerDraftSelected.size }) + ` (${filtered.length} visible)`;
      }

      if (!filtered.length) {
        listEl.innerHTML = '';
        const empty = document.createElement('div');
        empty.style.cssText = 'padding:20px;text-align:center;color:#64748b;font-size:0.85rem;';
        empty.textContent = _allAvailableCompetences.length === 0
          ? (t('gsNoCompetencesFound') || 'No competences found in database.')
          : (t('gsNoMatchingCompetences') || 'No matching competences.');
        listEl.appendChild(empty);
        return;
      }

      function createMdbCompRow(comp) {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:flex-start;gap:10px;padding:8px 10px;border-radius:6px;cursor:pointer;background:#fff;border:1px solid #e2e8f0;transition:background 0.1s ease;';

        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.style.marginTop = '3px';
        chk.style.cursor = 'pointer';

        const info = document.createElement('div');
        info.style.cssText = 'flex:1;min-width:0;';

        const topRow = document.createElement('div');
        topRow.style.cssText = 'display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-bottom:2px;';
        if (comp.code) {
          const badge = document.createElement('span');
          badge.style.cssText = 'background:#1d4ed8;color:#fff;font-weight:800;font-size:0.75rem;padding:1px 6px;border-radius:3px;';
          badge.textContent = comp.code;
          topRow.appendChild(badge);
        }
        if (comp.level || comp.category) {
          const tag = document.createElement('span');
          tag.style.cssText = 'background:#f1f5f9;border:1px solid #cbd5e1;color:#475569;font-size:0.7rem;font-weight:600;padding:1px 5px;border-radius:3px;';
          tag.textContent = comp.level ? `${comp.level}${comp.category ? ' · ' + comp.category : ''}` : comp.category;
          topRow.appendChild(tag);
        }

        const titleEl = document.createElement('div');
        titleEl.style.cssText = 'font-weight:700;font-size:0.85rem;color:#0f172a;line-height:1.3;';
        titleEl.textContent = comp.title || comp.code || comp.id;
        info.appendChild(topRow);
        info.appendChild(titleEl);

        if (comp.description && comp.description !== comp.title) {
          const descEl = document.createElement('div');
          descEl.style.cssText = 'font-size:0.75rem;color:#64748b;margin-top:2px;line-height:1.35;max-height:2.7em;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;';
          descEl.textContent = comp.description;
          info.appendChild(descEl);
        }

        row.appendChild(chk);
        row.appendChild(info);

        const toggle = () => {
          if (_compPickerDraftSelected.has(comp.id)) {
            _compPickerDraftSelected.delete(comp.id);
            row.style.background = '#fff';
            row.style.borderColor = '#e2e8f0';
            chk.checked = false;
          } else {
            _compPickerDraftSelected.add(comp.id);
            row.style.background = '#eff6ff';
            row.style.borderColor = '#93c5fd';
            chk.checked = true;
          }
          if (countEl) {
            countEl.textContent = tFmt('mdbSelectedCount', { n: _compPickerDraftSelected.size }) + ` (${getFilteredMdbCompetences().length} visible)`;
          }
        };

        row.onclick = (e) => {
          if (e.target !== chk) toggle();
        };
        chk.onchange = toggle;
        return row;
      }

      function updateMdbCompRow(row, comp) {
        const isChecked = _compPickerDraftSelected.has(comp.id);
        const chk = row.querySelector('input[type="checkbox"]');
        if (chk && chk.checked !== isChecked) chk.checked = isChecked;
        row.style.background = isChecked ? '#eff6ff' : '#fff';
        row.style.borderColor = isChecked ? '#93c5fd' : '#e2e8f0';
      }

      if (window.DomSync && typeof window.DomSync.patchListByKey === 'function') {
        window.DomSync.patchListByKey(listEl, filtered, comp => comp.id, createMdbCompRow, updateMdbCompRow);
        return;
      }

      listEl.innerHTML = '';
      filtered.forEach(comp => {
        const row = createMdbCompRow(comp);
        updateMdbCompRow(row, comp);
        listEl.appendChild(row);
      });
    }

    function filterMdbCompPicker() {
      const searchInput = $('mdb-comp-picker-search');
      const catSel = $('mdb-comp-filter-category');
      const lvlSel = $('mdb-comp-filter-level');
      const yrSel = $('mdb-comp-filter-year');

      _compPickerFilters.search = searchInput ? searchInput.value : '';
      _compPickerFilters.category = catSel ? catSel.value : 'all';
      _compPickerFilters.level = lvlSel ? lvlSel.value : 'all';
      _compPickerFilters.year = yrSel ? yrSel.value : 'all';
      renderMdbCompPickerList();
    }

    function toggleMdbCompShowSelected(btn) {
      _compPickerFilters.selectedOnly = !_compPickerFilters.selectedOnly;
      if (btn) {
        btn.style.background = _compPickerFilters.selectedOnly ? '#111' : '#fff';
        btn.style.color = _compPickerFilters.selectedOnly ? '#fff' : '#111';
      }
      renderMdbCompPickerList();
    }

    function selectMdbCompVisible(selectAll) {
      const filtered = getFilteredMdbCompetences();
      filtered.forEach(c => {
        if (selectAll) _compPickerDraftSelected.add(c.id);
        else _compPickerDraftSelected.delete(c.id);
      });
      renderMdbCompPickerList();
    }

    function closeMdbCompPicker() {
      $('mdb-comp-picker-bg').classList.add('hidden');
    }

    function applyMdbCompPicker() {
      _activeFormCompDraft = Array.from(_compPickerDraftSelected);
      renderFormCompChips();
      closeMdbCompPicker();
      if (S.editMode === 'edit' && _mdbEditAutosave) {
        _mdbEditAutosave.schedule('comp-picker');
      }
    }

    // ─────────────────────────────────────────────────────────────────────
    // UNIVERSAL DATABASE LINKING & TAGGING (FILES & RECORDS)
    // ─────────────────────────────────────────────────────────────────────
    function getActiveFile() {
      if (!S.files || !S.files.length) return null;
      if (S.filters['_srcMulti'] instanceof Set && S.filters['_srcMulti'].size === 1) {
        const singleName = Array.from(S.filters['_srcMulti'])[0];
        const f = S.files.find(x => x.name === singleName);
        if (f) return f;
      }
      return S.files[0];
    }

    function getActiveFileUrn() {
      const file = getActiveFile();
      if (!file || !S.typeKey) return null;
      const typeDef = getTypeDef(S.typeKey) || { key: S.typeKey };
      if (typeof LinksService !== 'undefined' && typeof LinksService.canonicalizeUrn === 'function') {
        return LinksService.canonicalizeUrn(`cmt:${typeDef.key}:${file.name}`);
      }
      return `cmt:${typeDef.key}:${file.name}`;
    }

    window.openActiveFileLinksModal = function () {
      if (typeof TagLinkModal === 'undefined') return;
      const file = getActiveFile();
      if (!file) {
        if (typeof showToast === 'function') showToast(t('mdbNoSelection', 'Select a file first'), true);
        return;
      }
      const typeDef = getTypeDef(S.typeKey) || { key: S.typeKey };
      const fileUrn = getActiveFileUrn();
      const typeLabel = typeDef.labelKey ? t(typeDef.labelKey) : S.typeKey;

      TagLinkModal.open({
        urn: fileUrn,
        sourceUrn: fileUrn,
        title: file.name,
        label: file.name,
        subtitle: `${typeLabel} File • ${file.records ? file.records.length : 0} records`,
        type: typeDef.key,
        sourceMeta: {
          title: file.name,
          type: typeDef.key,
          filename: file.name
        },
        onUpdate: () => {
          updateFileLinksBadge();
        },
        onLinksChanged: () => {
          updateFileLinksBadge();
        }
      });
    };

    window.updateFileLinksBadge = async function () {
      const btn = $('file-links-btn');
      const textSpan = $('file-links-btn-text');
      if (!btn || !textSpan) return;
      if (!S.typeKey || !S.files || !S.files.length) {
        btn.style.display = 'none';
        return;
      }
      btn.style.display = 'inline-flex';
      const fileUrn = getActiveFileUrn();
      if (!fileUrn || typeof LinksService === 'undefined') {
        textSpan.textContent = `Links & Tags`;
        return;
      }
      try {
        const links = LinksService.getLinksForSync ? LinksService.getLinksForSync(fileUrn) : await LinksService.getLinksFor(fileUrn);
        const tags = LinksService.getTagsForSync ? LinksService.getTagsForSync(fileUrn) : await LinksService.getTagsFor(fileUrn);
        textSpan.textContent = `File Links: ${links.length} | Tags: ${tags.length}`;
      } catch (_) {
        textSpan.textContent = `Links & Tags`;
      }
    };

    function getRecordUrnAndMeta(fi, ri) {
      const file = S.files[fi];
      const rec = file?.records[ri];
      if (!file || !rec) return null;
      const typeDef = getTypeDef(S.typeKey) || { key: S.typeKey };
      const filename = file.name;

      let urn = '';
      let conceptUrn = '';
      let title = '';
      let type = typeDef.key;

      if (S.typeKey === 'wordbanks') {
        const w = (rec.word || rec.english || rec.term || '').trim();
        conceptUrn = w ? ('cmt:vocab:' + encodeURIComponent(w.toLowerCase())) : '';
        if (rec.id && typeof LinksService !== 'undefined' && typeof LinksService.makeUrn === 'function') {
          urn = LinksService.makeUrn('wordbank', filename, String(rec.id).trim());
        } else {
          urn = conceptUrn || (`cmt:wordbank:${filename}#rec_${ri}`);
        }
        title = w || 'Vocabulary';
        type = 'wordbank';
      } else if (S.typeKey === 'criteria') {
        const critId = String(rec.id || rec.name || ('crit_' + ri)).trim();
        urn = 'cmt:criterion:' + encodeURIComponent(critId);
        title = rec.name || critId;
        type = 'criterion';
      } else if (S.typeKey === 'competences' || S.typeKey === 'descriptors') {
        const compCode = String(rec.code || rec.id || ('comp_' + ri)).trim();
        urn = 'cmt:competence:' + encodeURIComponent(compCode);
        title = rec.title || rec.name || compCode;
        type = 'competence';
      } else {
        const recId = String(rec.id || rec.key || rec.name || rec.word || rec.question || ('rec_' + ri)).trim();
        urn = typeof LinksService !== 'undefined' && LinksService.makeUrn
          ? LinksService.makeUrn(typeDef.key, filename, recId)
          : `cmt:${typeDef.key}:${filename}#${encodeURIComponent(recId)}`;
        title = rec.title || rec.name || rec.word || rec.term || rec.question || rec.quote || rec.code || (`Record #${ri + 1}`);
      }

      const typeLabel = typeDef.labelKey ? t(typeDef.labelKey) : S.typeKey;
      const subtitle = `${typeLabel} • ${filename}`;

      return { urn, conceptUrn, title, subtitle, type, filename, fi, ri, rec };
    }

    function getRowLinksAndTagsCount(fi, ri) {
      if (typeof LinksService === 'undefined') return 0;
      const meta = getRecordUrnAndMeta(fi, ri);
      if (!meta || !meta.urn) return 0;
      try {
        const seenLinks = new Set();
        const seenTags = new Set();
        const urns = [meta.urn];
        if (meta.conceptUrn && meta.conceptUrn !== meta.urn) urns.push(meta.conceptUrn);
        urns.forEach(u => {
          const ls = LinksService.getLinksForSync ? LinksService.getLinksForSync(u) : [];
          const ts = LinksService.getTagsForSync ? LinksService.getTagsForSync(u) : [];
          if (Array.isArray(ls)) ls.forEach(l => { if (l && l.otherUrn) seenLinks.add(l.otherUrn); });
          if (Array.isArray(ts)) ts.forEach(tg => {
            const s = typeof tg === 'string' ? tg : (tg && (tg.label || tg.tag || tg.name));
            if (s) seenTags.add(s);
          });
        });
        return seenLinks.size + seenTags.size;
      } catch (_) {
        return 0;
      }
    }

    window.mdbGetActiveCandidates = function () {
      if (!S || !Array.isArray(S.files)) return [];
      const cands = [];
      const maxPerFile = 300;
      S.files.forEach(file => {
        if (!file || !Array.isArray(file.records)) return;
        const isWb = S.typeKey === 'wordbanks';
        const limit = Math.min(file.records.length, maxPerFile);
        for (let i = 0; i < limit; i++) {
          const rec = file.records[i];
          if (!rec) continue;
          if (isWb) {
            const w = (rec.word || rec.english || rec.term || '').trim();
            if (!w) continue;
            cands.push({
              urn: 'cmt:vocab:' + encodeURIComponent(w.toLowerCase()),
              type: 'wordbank',
              badge: '[WORD]',
              title: w,
              subtitle: (file.name || 'Wordbank') + (rec.partOfSpeech ? ' • ' + rec.partOfSpeech : '') + (rec.definition ? ' • ' + rec.definition : '')
            });
          }
        }
      });
      return cands;
    };

    window.openRecordTagLinkModal = function (fi, ri) {
      if (typeof TagLinkModal === 'undefined') return;
      const meta = getRecordUrnAndMeta(fi, ri);
      if (!meta) return;

      TagLinkModal.open({
        urn: meta.urn,
        sourceUrn: meta.urn,
        title: meta.title,
        label: meta.title,
        subtitle: meta.subtitle,
        type: meta.type,
        sourceMeta: {
          title: meta.title,
          type: meta.type,
          filename: meta.filename,
          recordIndex: ri
        },
        onUpdate: async () => {
          updateFileLinksBadge();
          if (S.editMode === 'edit' && S.editFI === fi && S.editRI === ri) {
            updateEditModalLinksBadge(fi, ri);
          }
          if (S.typeKey === 'criteria' && typeof LinksService !== 'undefined') {
            try {
              const links = await LinksService.getLinksFor(meta.urn);
              const linkedCompCodes = [];
              links.forEach(l => {
                const p = LinksService.parseUrn(l.otherUrn);
                if (p && p.type === 'competence') linkedCompCodes.push(p.id);
              });
              if (linkedCompCodes.length > 0) {
                const existing = Array.isArray(meta.rec.competenceIds) ? meta.rec.competenceIds : [];
                meta.rec.competenceIds = Array.from(new Set([...existing, ...linkedCompCodes]));
                await saveFile(fi);
                renderTable();
              }
            } catch (_) {}
          }
        },
        onLinksChanged: () => {
          updateFileLinksBadge();
          if (S.editMode === 'edit' && S.editFI === fi && S.editRI === ri) {
            updateEditModalLinksBadge(fi, ri);
          }
        }
      });
    };

    window.openRecordTagLinkModalFromEdit = function () {
      if (S.editFI !== null && S.editRI !== null) {
        openRecordTagLinkModal(S.editFI, S.editRI);
      }
    };

    async function updateEditModalLinksBadge(fi, ri) {
      const btn = $('edit-links-btn');
      const textSpan = $('edit-links-btn-text');
      if (!btn || !textSpan || typeof LinksService === 'undefined') return;
      const meta = getRecordUrnAndMeta(fi, ri);
      if (!meta) return;
      try {
        const links = LinksService.getLinksForSync ? LinksService.getLinksForSync(meta.urn) : await LinksService.getLinksFor(meta.urn);
        const tags = LinksService.getTagsForSync ? LinksService.getTagsForSync(meta.urn) : await LinksService.getTagsFor(meta.urn);
        textSpan.textContent = `Links: ${links.length} | Tags: ${tags.length}`;
      } catch (_) {
        textSpan.textContent = `Links & Tags`;
      }
    }

    // Backwards compatibility
    window.openCriteriaLinksModal = function (fi, ri) {
      return openRecordTagLinkModal(fi, ri);
    };

    function containsWholeWord(haystack, needle) {
      if (!haystack || !needle) return false;
      const escaped = String(needle).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (!escaped) return false;
      try {
        const re = new RegExp('(?:^|[^\\p{L}\\p{N}_])' + escaped + '(?:$|[^\\p{L}\\p{N}_])', 'iu');
        return re.test(String(haystack));
      } catch (_) {
        const reFallback = new RegExp('(?:^|\\W)' + escaped + '(?:$|\\W)', 'i');
        return reFallback.test(String(haystack));
      }
    }

    window.openWordReverseLookup = async function (fi, ri) {
      const rec = S.files[fi]?.records[ri];
      if (!rec) return;
      const word = (rec.word || rec.term || rec.lemma || '').trim();
      if (!word) return;

      const modal = document.getElementById('word-usage-modal');
      const titleEl = document.getElementById('word-usage-title');
      const bodyEl = document.getElementById('word-usage-body');
      if (!modal || !titleEl || !bodyEl) return;

      titleEl.innerHTML = `<img src="../assets/icons/links.svg" class="btn-icon" alt="" style="width:18px;height:18px;vertical-align:-3px;margin-right:6px;" /> ${escHtml(t('mdbUsageModalTitle', 'Cross-Suite Usage'))}: &ldquo;${escHtml(word.toUpperCase())}&rdquo;`;
      modal.classList.remove('hidden');
      bodyEl.innerHTML = `
        <div style="padding:24px;text-align:center;color:#555555;font-weight:700;">
          <div style="font-size:1.05rem;margin-bottom:8px;">${escHtml(t('mdbUsageScanning', 'Scanning Class Management Tools suite...'))}</div>
          <div style="font-size:0.85rem;">${escHtml(tFmt('mdbUsageScanningSub', { word }) || `Searching Links, Mindmaps, Tests, Lessons, Documents, and Banks for "${word}"`)}</div>
        </div>
      `;

      const wordLower = word.toLowerCase();
      const fileName = S.files[fi]?.name || '';
      const results = {
        directLinks: [],
        directTags: [],
        mindmaps: [],
        tests: [],
        lessons: [],
        documents: [],
        otherBanks: []
      };

      // 1. Direct LinksService query (word-level + file/record-level URNs)
      if (typeof LinksService !== 'undefined') {
        try {
          const urnsToQuery = new Set(['cmt:vocab:' + encodeURIComponent(wordLower)]);
          if (LinksService.canonicalizeUrn) {
            urnsToQuery.add(LinksService.canonicalizeUrn('cmt:vocab:' + encodeURIComponent(wordLower)));
          }
          if (fileName) {
            const recId = String(rec.id || wordLower).trim();
            const fileUrn = LinksService.makeUrn
              ? LinksService.makeUrn('wordbank', fileName, recId)
              : `cmt:wordbank:${fileName}#${encodeURIComponent(recId)}`;
            urnsToQuery.add(fileUrn);
            if (LinksService.canonicalizeUrn) urnsToQuery.add(LinksService.canonicalizeUrn(fileUrn));
          }
          const seenLinks = new Set();
          const seenTags = new Set();
          for (const u of urnsToQuery) {
            const links = await LinksService.getLinksFor(u);
            const tags = await LinksService.getTagsFor(u);
            (Array.isArray(links) ? links : []).forEach(l => {
              if (l && l.otherUrn && !seenLinks.has(l.otherUrn)) {
                seenLinks.add(l.otherUrn);
                results.directLinks.push(l);
              }
            });
            (Array.isArray(tags) ? tags : []).forEach(tg => {
              const tagStr = typeof tg === 'string' ? tg : (tg && (tg.label || tg.tag || tg.name));
              if (tagStr && !seenTags.has(tagStr)) {
                seenTags.add(tagStr);
                results.directTags.push(tagStr);
              }
            });
          }
        } catch (_) {}
      }

      // 2. Scan Mindmaps
      if (window.Desktop && (typeof Desktop.listByPath === 'function' || typeof Desktop.listFiles === 'function')) {
        try {
          const res = typeof Desktop.listByPath === 'function'
            ? await Desktop.listByPath('mindmaps', '', {
                extensions: ['.cstz', '.json'],
                recursive: true,
                excludeDirs: ['archived', 'history', 'pics', 'sounds', 'videos', 'pdf', 'templates']
              })
            : await Desktop.listFiles('mindmaps', { extensions: ['.cstz', '.json'] });
          const flist = Array.isArray(res) ? res : ((res && Array.isArray(res.files)) ? res.files : []);
          for (const item of flist) {
            const fn = typeof item === 'string' ? item : (item && (item.relativePath || item.filename || item.name));
            if (!fn) continue;
            const normFn = String(fn).replace(/\\/g, '/');
            if (normFn.includes('-Autosave') || normFn.includes('.bak') || normFn.includes('/history/') || normFn.startsWith('history/')) continue;
            let b = null;
            if (fn.endsWith('.cstz') || fn.endsWith('.zip')) {
              if (typeof Desktop.readBoardArchive === 'function') {
                const arch = await Desktop.readBoardArchive('mindmaps', fn);
                if (arch && arch.ok && arch.boardData) b = arch.boardData;
              }
            } else if (fn.endsWith('.json')) {
              const r = await Desktop.readText('mindmaps', fn);
              if (r && r.ok && r.content) {
                try { b = JSON.parse(r.content); } catch (_) {}
              }
            }
            if (!b) continue;
            let matchCount = 0;
            let firstNodeId = null;
            const checkNode = (n) => {
              if (!n) return;
              const base = String(n.baseWord || '').trim().toLowerCase();
              const txt = String(n.text || '').trim();
              if (base === wordLower || containsWholeWord(txt, word)) {
                matchCount++;
                if (!firstNodeId && n.id) firstNodeId = n.id;
              }
            };
            if (Array.isArray(b.nodes)) b.nodes.forEach(checkNode);
            if (Array.isArray(b.pages)) {
              b.pages.forEach(p => {
                if (Array.isArray(p.nodes)) p.nodes.forEach(checkNode);
              });
            }
            if (matchCount > 0) {
              results.mindmaps.push({
                filename: fn,
                title: b.title || fn.replace(/\.(cstz|json|zip)$/i, ''),
                count: matchCount,
                nodeId: firstNodeId
              });
            }
          }
        } catch (_) {}
      }

      // 3. Scan Tests (whole-word matching)
      if (window.Desktop && typeof Desktop.listFiles === 'function') {
        try {
          const res = await Desktop.listFiles('tests', { extensions: ['.json'] });
          const flist = Array.isArray(res) ? res : ((res && Array.isArray(res.files)) ? res.files : []);
          const testMatches = await Promise.all(flist.map(async (item) => {
            const fn = typeof item === 'string' ? item : (item && (item.filename || item.name));
            if (!fn) return null;
            try {
              const r = await Desktop.readText('tests', fn);
              if (!r || !r.ok || !r.content) return null;
              const tData = JSON.parse(r.content);
              if (!tData || !Array.isArray(tData.exercises)) return null;
              const matchingExs = [];
              tData.exercises.forEach((ex, idx) => {
                if (containsWholeWord(JSON.stringify(ex), word)) {
                  matchingExs.push(idx + 1);
                }
              });
              if (matchingExs.length > 0) {
                return {
                  filename: fn,
                  title: tData.title || fn.replace(/\.json$/i, ''),
                  exerciseIndices: matchingExs
                };
              }
            } catch (_) {}
            return null;
          }));
          testMatches.forEach(m => { if (m) results.tests.push(m); });
        } catch (_) {}
      }

      // 4. Scan Lessons (whole-word matching)
      if (window.Desktop && typeof Desktop.listFiles === 'function') {
        try {
          const res = await Desktop.listFiles('lessons', { extensions: ['.json'] });
          const flist = Array.isArray(res) ? res : ((res && Array.isArray(res.files)) ? res.files : []);
          const lessonMatches = await Promise.all(flist.map(async (item) => {
            const fn = typeof item === 'string' ? item : (item && (item.filename || item.name));
            if (!fn) return null;
            try {
              const r = await Desktop.readText('lessons', fn);
              if (!r || !r.ok || !r.content) return null;
              const lData = JSON.parse(r.content);
              if (!lData) return null;
              if (containsWholeWord(JSON.stringify(lData), word)) {
                return {
                  filename: fn,
                  title: lData.title || fn.replace(/\.json$/i, ''),
                  date: lData.date || ''
                };
              }
            } catch (_) {}
            return null;
          }));
          lessonMatches.forEach(m => { if (m) results.lessons.push(m); });
        } catch (_) {}
      }

      // 5. Scan Document Editor files (docEditorDocs)
      if (window.Desktop && (typeof Desktop.listByPath === 'function' || typeof Desktop.listFiles === 'function')) {
        try {
          const res = typeof Desktop.listByPath === 'function'
            ? await Desktop.listByPath('docEditorDocs', '', {
                extensions: ['.md', '.txt', '.html', '.json'],
                recursive: true,
                excludeDirs: ['history', 'archived', '.git']
              })
            : await Desktop.listFiles('docEditorDocs', { extensions: ['.md', '.txt', '.html', '.json'] });
          const flist = Array.isArray(res) ? res : ((res && Array.isArray(res.files)) ? res.files : []);
          for (const item of flist.slice(0, 120)) {
            const fn = typeof item === 'string' ? item : (item && (item.relativePath || item.filename || item.name));
            if (!fn) continue;
            const r = typeof Desktop.readByPath === 'function'
              ? await Desktop.readByPath('docEditorDocs', fn)
              : await Desktop.readText('docEditorDocs', fn);
            if (!r || !r.ok || !r.content) continue;
            if (containsWholeWord(r.content, word)) {
              results.documents.push({
                relPath: String(fn).replace(/\\/g, '/'),
                title: String(fn).replace(/\\/g, '/').split('/').pop()
              });
            }
          }
        } catch (_) {}
      }

      // 6. Scan Other Cached Database Types (quotebanks, storybanks, dictations, gapfillbanks, errorbanks, sentencebanks, quizzes)
      const crossBankTypes = ['quotebanks', 'storybanks', 'dictations', 'gapfillbanks', 'errorbanks', 'sentencebanks', 'quizzes'];
      for (const bType of crossBankTypes) {
        const cachedFiles = _gsc && _gsc[bType] ? _gsc[bType] : null;
        if (!cachedFiles || typeof cachedFiles !== 'object') continue;
        const typeDef = getTypeDef(bType);
        const typeLabel = typeDef && typeDef.labelKey ? t(typeDef.labelKey) : bType;
        for (const [bFile, entry] of Object.entries(cachedFiles)) {
          const recs = entry && Array.isArray(entry.records) ? entry.records : [];
          for (let idx = 0; idx < recs.length; idx++) {
            const r = recs[idx];
            if (!r || typeof r !== 'object') continue;
            if (containsWholeWord(JSON.stringify(r), word)) {
              const snippet = r.quote || r.sentence || r.title || r.topic || r.correct || r.question || r.text || (`#${idx + 1}`);
              results.otherBanks.push({
                typeKey: bType,
                typeLabel,
                file: bFile,
                recordIndex: idx,
                snippet: String(snippet).slice(0, 90)
              });
              if (results.otherBanks.length >= 25) break;
            }
          }
          if (results.otherBanks.length >= 25) break;
        }
      }

      // Render Results
      const totalMatches = results.directLinks.length + results.mindmaps.length + results.tests.length + results.lessons.length + results.documents.length + results.otherBanks.length;
      const posVal = rec.partOfSpeech || rec.pos || '';
      const defVal = Array.isArray(rec.definition) ? rec.definition[0] : (rec.definition || '');
      let outHtml = `
        <div style="background:#f5f5f0;border:2px solid #333333;border-radius:8px;padding:12px 14px;box-shadow:3px 3px 0 #555555;margin-bottom:16px;">
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;">
            <div>
              <div style="font-weight:900;font-size:1.1rem;color:#222222;">${escHtml(word)}${rec.sense ? ` <span style="font-weight:600;font-size:0.85rem;color:#555555;">(${escHtml(rec.sense)})</span>` : ''}</div>
              <div style="font-size:0.8rem;color:#555555;margin-top:2px;">
                ${posVal ? `<strong>${escHtml(Array.isArray(posVal) ? posVal.join(', ') : posVal)}</strong> · ` : ''}
                ${rec.ipa ? `[${escHtml(rec.ipa)}] · ` : ''}
                ${escHtml(tFmt('mdbUsageTotalCount', { count: totalMatches }) || `Found in ${totalMatches} suite item${totalMatches === 1 ? '' : 's'}`)}
              </div>
            </div>
            <button type="button" class="btn btn-secondary btn-sm" data-mdb-action="word-tag-link" data-mdb-word="${escHtml(word)}" style="display:inline-flex;align-items:center;gap:6px;">
              <img src="../assets/icons/links.svg" class="btn-icon btn-icon-xs" alt="" />
              <span>${escHtml(t('mdbManageLinksTags', 'Manage Links & Tags'))}</span>
            </button>
          </div>
          ${defVal ? `<div style="font-size:0.82rem;color:#333333;margin-top:8px;line-height:1.4;border-top:1px dashed #888888;padding-top:6px;"><strong>${escHtml(t('mdbFieldDefinition', 'Definition'))}:</strong> ${escHtml(defVal)}</div>` : ''}
          ${results.directTags.length > 0 ? `<div style="display:flex;flex-wrap:wrap;gap:5px;margin-top:8px;">${results.directTags.map(tg => `<span class="tag">${escHtml(tg)}</span>`).join('')}</div>` : ''}
        </div>
      `;

      if (totalMatches === 0 && results.directTags.length === 0) {
        outHtml += `
          <div style="text-align:center;padding:32px 16px;color:#555555;font-weight:700;">
            <div style="font-size:1rem;margin-bottom:6px;">${escHtml(t('mdbUsageNoneFound', 'No occurrences found yet across the suite.'))}</div>
            <div style="font-size:0.82rem;color:#666666;">${escHtml(t('mdbUsageNoneHint', 'Connect this word to any class, lesson, or resource using Manage Links & Tags.'))}</div>
          </div>
        `;
      } else {
        // Direct LinksService Links
        if (results.directLinks.length > 0) {
          outHtml += `
            <div class="usage-section-hd"><img src="../assets/icons/links.svg" class="btn-icon btn-icon-xs" alt="" /> ${escHtml(t('mdbUsageDirectLinks', 'DIRECT SUITE LINKS'))} (${results.directLinks.length})</div>
            <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px;">
              ${results.directLinks.map(l => {
                const parsed = (typeof LinksService !== 'undefined' && LinksService.parseUrn) ? LinksService.parseUrn(l.otherUrn) : null;
                const label = l.title || l.label || (parsed ? `${parsed.type}: ${decodeURIComponent(parsed.id || '')}` : l.otherUrn);
                const sub = l.subtitle || (parsed ? parsed.type.toUpperCase() : l.otherUrn);
                return `
                  <div class="usage-card-item">
                    <div>
                      <div style="font-weight:800;font-size:0.9rem;">${escHtml(label)}</div>
                      <div style="font-size:0.75rem;color:#555555;">${escHtml(sub)}</div>
                    </div>
                    <button type="button" class="btn btn-primary btn-sm" data-mdb-action="jump-urn" data-mdb-urn="${escHtml(l.otherUrn)}" style="display:inline-flex;align-items:center;gap:4px;">
                      <img src="../assets/icons/external-link.svg" class="btn-icon btn-icon-xs" alt="" />
                      <span>${escHtml(t('mdbBtnOpen', 'Open'))}</span>
                    </button>
                  </div>
                `;
              }).join('')}
            </div>
          `;
        }

        // Mindmaps
        if (results.mindmaps.length > 0) {
          outHtml += `
            <div class="usage-section-hd"><img src="../assets/icons/board.svg" class="btn-icon btn-icon-xs" alt="" /> ${escHtml(t('mdbUsageMindmaps', 'MINDMAPS & BOARDS'))} (${results.mindmaps.length})</div>
            <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px;">
              ${results.mindmaps.map(m => `
                <div class="usage-card-item">
                  <div>
                    <div style="font-weight:800;font-size:0.9rem;">${escHtml(m.title)}</div>
                    <div style="font-size:0.75rem;color:#555555;">${escHtml(tFmt('mdbUsageBoardNodes', { count: m.count, file: m.filename }) || `Appears on ${m.count} node(s) · ${m.filename}`)}</div>
                  </div>
                  <button type="button" class="btn btn-primary btn-sm" data-mdb-action="jump-board" data-mdb-file="${escHtml(m.filename)}" data-mdb-node="${escHtml(m.nodeId || '')}" style="display:inline-flex;align-items:center;gap:4px;">
                    <img src="../assets/icons/board.svg" class="btn-icon btn-icon-xs" alt="" />
                    <span>${escHtml(t('mdbUsageOpenBoard', 'Open Board'))}</span>
                  </button>
                </div>
              `).join('')}
            </div>
          `;
        }

        // Tests
        if (results.tests.length > 0) {
          outHtml += `
            <div class="usage-section-hd"><img src="../assets/icons/test-creator.svg" class="btn-icon btn-icon-xs" alt="" /> ${escHtml(t('mdbUsageTests', 'TEST CREATOR ASSESSMENTS'))} (${results.tests.length})</div>
            <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px;">
              ${results.tests.map(tItem => `
                <div class="usage-card-item">
                  <div>
                    <div style="font-weight:800;font-size:0.9rem;">${escHtml(tItem.title)}</div>
                    <div style="font-size:0.75rem;color:#555555;">${escHtml(t('mdbUsageTestExercises', 'Exercises'))}: <strong>${tItem.exerciseIndices.map(i => '#' + i).join(', ')}</strong></div>
                  </div>
                  <button type="button" class="btn btn-primary btn-sm" data-mdb-action="jump-test" data-mdb-file="${escHtml(tItem.filename)}" data-mdb-ex="${tItem.exerciseIndices[0]}" style="display:inline-flex;align-items:center;gap:4px;">
                    <img src="../assets/icons/test-creator.svg" class="btn-icon btn-icon-xs" alt="" />
                    <span>${escHtml(tFmt('mdbUsageOpenTestEx', { num: tItem.exerciseIndices[0] }) || `Open Ex #${tItem.exerciseIndices[0]}`)}</span>
                  </button>
                </div>
              `).join('')}
            </div>
          `;
        }

        // Lessons
        if (results.lessons.length > 0) {
          outHtml += `
            <div class="usage-section-hd"><img src="../assets/icons/lesson-creator.svg" class="btn-icon btn-icon-xs" alt="" /> ${escHtml(t('mdbUsageLessons', 'LESSON PLANS'))} (${results.lessons.length})</div>
            <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px;">
              ${results.lessons.map(l => `
                <div class="usage-card-item">
                  <div>
                    <div style="font-weight:800;font-size:0.9rem;">${escHtml(l.title)}</div>
                    <div style="font-size:0.75rem;color:#555555;">${l.date ? `${escHtml(l.date)} · ` : ''}${escHtml(l.filename)}</div>
                  </div>
                  <button type="button" class="btn btn-primary btn-sm" data-mdb-action="jump-lesson" data-mdb-file="${escHtml(l.filename)}" style="display:inline-flex;align-items:center;gap:4px;">
                    <img src="../assets/icons/lesson-creator.svg" class="btn-icon btn-icon-xs" alt="" />
                    <span>${escHtml(t('mdbUsageOpenLesson', 'Open Lesson'))}</span>
                  </button>
                </div>
              `).join('')}
            </div>
          `;
        }

        // Documents
        if (results.documents.length > 0) {
          outHtml += `
            <div class="usage-section-hd"><img src="../assets/icons/document-editor.svg" class="btn-icon btn-icon-xs" alt="" /> ${escHtml(t('mdbUsageDocuments', 'DOCUMENTS'))} (${results.documents.length})</div>
            <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px;">
              ${results.documents.map(doc => `
                <div class="usage-card-item">
                  <div>
                    <div style="font-weight:800;font-size:0.9rem;">${escHtml(doc.title)}</div>
                    <div style="font-size:0.75rem;color:#555555;">${escHtml(doc.relPath)}</div>
                  </div>
                  <button type="button" class="btn btn-primary btn-sm" data-mdb-action="jump-doc" data-mdb-file="${escHtml(doc.relPath)}" style="display:inline-flex;align-items:center;gap:4px;">
                    <img src="../assets/icons/document-editor.svg" class="btn-icon btn-icon-xs" alt="" />
                    <span>${escHtml(t('mdbUsageOpenDocument', 'Open Document'))}</span>
                  </button>
                </div>
              `).join('')}
            </div>
          `;
        }

        // Other Databases
        if (results.otherBanks.length > 0) {
          outHtml += `
            <div class="usage-section-hd"><img src="../assets/icons/book.svg" class="btn-icon btn-icon-xs" alt="" /> ${escHtml(t('mdbUsageOtherBanks', 'OTHER DATABASES'))} (${results.otherBanks.length})</div>
            <div style="display:flex;flex-direction:column;gap:8px;">
              ${results.otherBanks.map(ob => `
                <div class="usage-card-item">
                  <div>
                    <div style="font-weight:800;font-size:0.9rem;">${escHtml(ob.typeLabel)} · ${escHtml(ob.file)}</div>
                    <div style="font-size:0.75rem;color:#555555;">${escHtml(ob.snippet)}</div>
                  </div>
                  <button type="button" class="btn btn-primary btn-sm" data-mdb-action="jump-bank-rec" data-mdb-type="${escHtml(ob.typeKey)}" data-mdb-file="${escHtml(ob.file)}" data-mdb-ri="${ob.recordIndex}" style="display:inline-flex;align-items:center;gap:4px;">
                    <img src="../assets/icons/external-link.svg" class="btn-icon btn-icon-xs" alt="" />
                    <span>${escHtml(t('mdbUsageOpenRecord', 'Open Record'))}</span>
                  </button>
                </div>
              `).join('')}
            </div>
          `;
        }
      }

      bodyEl.innerHTML = outHtml;
    };

    window.jumpToLinkedUrn = function (urn) {
      if (!urn) return;
      if (typeof LinksService !== 'undefined' && typeof LinksService.openUrn === 'function') {
        LinksService.openUrn(urn);
      }
    };

    window.jumpToDocumentWord = function (relPath) {
      if (!relPath) return;
      if (window.Desktop && typeof Desktop.openTool === 'function') {
        Desktop.openTool('document-editor.html', { query: { editTarget: 'docEditorDocs', editRelPath: relPath } });
      } else {
        window.open(`document-editor.html?editTarget=docEditorDocs&editRelPath=${encodeURIComponent(relPath)}`, '_blank');
      }
    };

    window.jumpToDatabaseRecord = async function (typeKey, fileName, recordIdx) {
      if (!typeKey) return;
      closeWordUsageModal();
      await selectType(typeKey);
      if (fileName) {
        const fi = S.files.findIndex(f => f.name === fileName);
        if (fi !== -1) {
          if (S.files[fi].status === 'pending') {
            await loadFileContent(fi, getTypeDef(typeKey));
            S.schema = buildSchema(getAllRecords());
          }
          S.filters['_srcMulti'] = new Set([S.files[fi].name]);
          renderFilePills();
          renderTable();
          const ri = Number(recordIdx);
          if (Number.isInteger(ri) && ri >= 0 && ri < S.files[fi].records.length) {
            openEdit(fi, ri);
          }
        }
      }
    };

    window.closeWordUsageModal = function () {
      const modal = document.getElementById('word-usage-modal');
      if (modal) modal.classList.add('hidden');
    };

    window.jumpToBoardWord = function (filename, nodeId) {
      if (window.Desktop && typeof Desktop.openTool === 'function') {
        Desktop.openTool('board.html', { query: { openSession: '1', openFilename: filename, openTarget: 'mindmaps', nodeId: nodeId } });
      } else {
        window.open(`board.html?openSession=1&openFilename=${encodeURIComponent(filename)}&nodeId=${encodeURIComponent(nodeId)}`, '_blank');
      }
    };

    window.jumpToTestExercise = function (filename, exIndex) {
      if (window.Desktop && typeof Desktop.openTool === 'function') {
        Desktop.openTool('test-creator.html', { query: { file: filename, ex: exIndex } });
      } else {
        window.open(`test-creator.html?file=${encodeURIComponent(filename)}&ex=${encodeURIComponent(exIndex)}`, '_blank');
      }
    };

    window.jumpToLessonPlan = function (filename) {
      if (window.Desktop && typeof Desktop.openTool === 'function') {
        Desktop.openTool('lesson-creator.html', { query: { planId: filename } });
      } else {
        window.open(`lesson-creator.html?planId=${encodeURIComponent(filename)}`, '_blank');
      }
    };

    window.openWordTagLinkModal = function (word) {
      if (typeof TagLinkModal === 'undefined') return;
      TagLinkModal.open({
        urn: 'cmt:vocab:' + encodeURIComponent(word.toLowerCase()),
        title: word,
        label: word,
        subtitle: 'Vocabulary Entry • Cross-App Links',
        type: 'vocab'
      });
    };

    // ─────────────────────────────────────────────────────────────────────
    // AUTOFILL
    // ─────────────────────────────────────────────────────────────────────
    var _autofillPendingSuggestions = null;
    var _autofillContext = null; // { mode: 'form' | 'record', fi, ri, rec }

    function getRecordSearchTerm(rec) {
      if (!rec || typeof rec !== 'object') return '';
      const prioritized = [
        rec.word, rec.english, rec.term, rec.target, rec.sentence, rec.title,
        rec.name, rec.code, rec.expression, rec.question, rec.quote, rec.label,
        rec.type, rec.author, rec.french, rec.german, rec.italian
      ];
      for (const v of prioritized) {
        if (typeof v === 'string' && v.trim()) return v.trim();
      }
      const anyStr = Object.entries(rec).find(([k, v]) => !k.startsWith('_') && typeof v === 'string' && v.trim());
      return anyStr ? anyStr[1].trim() : '';
    }

    function isRecordMatch(candidateRec, targetWordLower) {
      if (!candidateRec || typeof candidateRec !== 'object') return false;
      const matchFields = [
        candidateRec.word, candidateRec.english, candidateRec.term, candidateRec.target,
        candidateRec.sentence, candidateRec.title, candidateRec.name, candidateRec.code,
        candidateRec.expression, candidateRec.question, candidateRec.quote, candidateRec.label,
        candidateRec.french, candidateRec.german, candidateRec.italian
      ];
      for (const v of matchFields) {
        if (typeof v === 'string' && v.trim().toLowerCase() === targetWordLower) return true;
      }
      return false;
    }

    function findAutofillHits(targetWord, restrictTypeKey = S.typeKey) {
      const targetWordLower = String(targetWord || '').trim().toLowerCase();
      if (!targetWordLower) return [];
      const hits = [];

      for (const [typeKey, typeFiles] of Object.entries(_gsc)) {
        if (restrictTypeKey && typeKey !== restrictTypeKey) continue;
        if (!typeFiles) continue;
        for (const [filename, fileData] of Object.entries(typeFiles)) {
          if (!fileData || !Array.isArray(fileData.records)) continue;
          const normFilename = String(filename || '').replace(/\\/g, '/');
          for (const rec of fileData.records) {
            if (isRecordMatch(rec, targetWordLower)) {
              hits.push({ typeKey, filename: normFilename, rec });
            }
          }
        }
      }

      if (!restrictTypeKey || restrictTypeKey === S.typeKey) {
        for (const f of S.files) {
          if (f.status === 'loaded' && Array.isArray(f.records)) {
            const normName = String(f.name || '').replace(/\\/g, '/');
            for (const rec of f.records) {
              if (isRecordMatch(rec, targetWordLower)) {
                if (!hits.some(h => h.filename === normName && h.rec === rec)) {
                  hits.push({ typeKey: S.typeKey, filename: normName, rec });
                }
              }
            }
          }
        }
      }

      return hits;
    }

    function formatAutofillCandidateVal(val, fieldKey) {
      if (val === undefined || val === null) return '';
      const shouldAppend = Boolean(
        typeof MdbAi !== 'undefined' &&
        typeof MdbAi.shouldAppendArrayField === 'function' &&
        MdbAi.shouldAppendArrayField(S.typeKey, fieldKey)
      );
      if (Array.isArray(val)) return shouldAppend ? val.join('\n') : val.join(', ');
      if (typeof val === 'object') {
        try { return JSON.stringify(val); } catch (_) { return String(val); }
      }
      return String(val);
    }

    function parseEditedAutofillVal(rawText, originalVal, fieldKey) {
      const text = String(rawText == null ? '' : rawText);
      const schema = _activeFormSchema || (S.schema.length ? S.schema : getDefaultSchema(S.typeKey));
      const fieldDef = schema.find(f => f && f.key === fieldKey);
      const shouldAppend = Boolean(
        typeof MdbAi !== 'undefined' &&
        typeof MdbAi.shouldAppendArrayField === 'function' &&
        MdbAi.shouldAppendArrayField(S.typeKey, fieldKey)
      );
      if (Array.isArray(originalVal) || (fieldDef && fieldDef.type === 'array')) {
        if (shouldAppend || (fieldDef && fieldDef.longArray)) {
          return text.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
        }
        return text.split(/\r?\n|,/).map(s => s.trim()).filter(Boolean);
      }
      if (typeof originalVal === 'number' || (fieldDef && fieldDef.type === 'number')) {
        const num = Number(text.trim());
        return Number.isFinite(num) ? num : text.trim();
      }
      if (typeof originalVal === 'boolean' || (fieldDef && fieldDef.type === 'boolean')) {
        const low = text.trim().toLowerCase();
        return low === 'true' || low === '1' || low === 'yes';
      }
      if ((originalVal && typeof originalVal === 'object') || (fieldDef && fieldDef.type === 'object')) {
        try { return JSON.parse(text); } catch (_) { return text.trim(); }
      }
      return text.trim();
    }

    function buildAutofillSourceBadgeHtml(cand) {
      const isAi = Boolean(cand && cand.isAi);
      if (isAi) {
        return `<span class="mdb-af-src-badge mdb-af-src-ai"><img src="../assets/icons/sparkles.svg" alt="" />AI</span>`;
      }
      const fn = (cand && cand.filename) ? cand.filename : 'local';
      return `<span class="mdb-af-src-badge mdb-af-src-db" title="${esc(fn)}">DB: ${esc(fn)}</span>`;
    }

    function syncAutofillHeaderCheck() {
      const body = $('autofill-body');
      if (!body) return;
      const headCb = body.querySelector('#af-check-all');
      const rowCbs = Array.from(body.querySelectorAll('.af-field-cb'));
      if (!headCb) return;
      const checkedCount = rowCbs.filter(cb => cb.checked).length;
      headCb.checked = rowCbs.length > 0 && checkedCount === rowCbs.length;
      headCb.indeterminate = checkedCount > 0 && checkedCount < rowCbs.length;
    }

    function bindAutofillTableEvents(body, fieldSuggestions) {
      if (!body || body.__mdbAfBound) return;
      body.__mdbAfBound = true;

      body.addEventListener('click', (ev) => {
        const btn = ev.target.closest('[data-af-sel]');
        if (!btn) return;
        const mode = btn.getAttribute('data-af-sel');
        body.querySelectorAll('.af-field-cb').forEach(cb => {
          if (mode === 'all') cb.checked = true;
          else if (mode === 'none') cb.checked = false;
          else if (mode === 'empty') cb.checked = cb.getAttribute('data-empty') === '1';
        });
        syncAutofillHeaderCheck();
      });

      body.addEventListener('change', (ev) => {
        if (ev.target && ev.target.id === 'af-check-all') {
          const checked = ev.target.checked;
          body.querySelectorAll('.af-field-cb').forEach(cb => { cb.checked = checked; });
          return;
        }
        if (ev.target && ev.target.classList.contains('af-field-cb')) {
          syncAutofillHeaderCheck();
          return;
        }
        const altSel = ev.target.closest('.mdb-af-alt-select');
        if (altSel) {
          const fieldKey = altSel.getAttribute('data-af-alt');
          const idx = parseInt(altSel.value, 10) || 0;
          const activeSug = _autofillPendingSuggestions || fieldSuggestions;
          const list = activeSug && activeSug[fieldKey];
          const cand = list && list[idx];
          if (!cand) return;
          const tr = altSel.closest('tr');
          if (!tr) return;
          const ta = tr.querySelector('.mdb-af-sug-input');
          if (ta) {
            ta.value = formatAutofillCandidateVal(cand.val, fieldKey);
            ta.dataset.altIdx = String(idx);
            ta.dataset.edited = '0';
          }
          const srcCell = tr.querySelector('.mdb-af-src-cell');
          if (srcCell) srcCell.innerHTML = buildAutofillSourceBadgeHtml(cand);
          const cb = tr.querySelector('.af-field-cb');
          if (cb) {
            cb.checked = true;
            syncAutofillHeaderCheck();
          }
        }
      });

      body.addEventListener('input', (ev) => {
        const ta = ev.target.closest('.mdb-af-sug-input');
        if (!ta) return;
        ta.dataset.edited = '1';
        const tr = ta.closest('tr');
        const cb = tr && tr.querySelector('.af-field-cb');
        if (cb && ta.value.trim()) {
          cb.checked = true;
          syncAutofillHeaderCheck();
        }
      });
    }

    function renderAutofillModalUi(hits, sources, fieldSuggestions, rec) {
      const body = $('autofill-body');
      if (!body) return;
      const entries = Object.entries(fieldSuggestions || {});
      const sourcesArr = Array.from(sources || []);
      const hitCount = Array.isArray(hits) ? hits.length : 0;
      const defaultCheckAll = sourcesArr.some(s => String(s).toLowerCase().includes('ai'));

      let html = `<div class="mdb-af-toolbar">`;
      html += `<div class="mdb-af-meta">`;
      if (hitCount > 0) {
        html += `<div class="mdb-af-meta-main">${tFmt('mdbAutofillFoundN', { n: hitCount })}</div>`;
      } else {
        html += `<div class="mdb-af-meta-main">${esc(t('mdbAutofillSelectFields'))}</div>`;
      }
      if (sourcesArr.length > 0) {
        html += `<div class="mdb-af-meta-src">${esc(t('mdbAutofillSourceLabel'))} ${esc(sourcesArr.join(', '))}</div>`;
      }
      html += `</div>`;
      html += `<div class="mdb-af-actions">`;
      html += `<button type="button" class="btn btn-secondary btn-sm" data-af-sel="empty">${esc(t('mdbAiPickEmpty', 'Empty only'))}</button>`;
      html += `<button type="button" class="btn btn-secondary btn-sm" data-af-sel="all">${esc(t('mdbBtnAll', 'All'))}</button>`;
      html += `<button type="button" class="btn btn-secondary btn-sm" data-af-sel="none">${esc(t('mdbAiDiffSelectNone', 'Clear Selection'))}</button>`;
      html += `</div></div>`;

      html += `<div class="mdb-af-table-wrap"><table class="mdb-af-table">`;
      html += `<thead><tr>`;
      html += `<th class="mdb-af-col-chk"><input type="checkbox" id="af-check-all" aria-label="${esc(t('mdbBtnAll', 'All'))}" /></th>`;
      html += `<th class="mdb-af-col-field">${esc(t('mdbAutofillColField', 'Field'))}</th>`;
      html += `<th class="mdb-af-col-status">${esc(t('mdbAutofillColStatus', 'Status'))}</th>`;
      html += `<th class="mdb-af-col-cur">${esc(t('mdbAiDiffCurrent', 'Current'))}</th>`;
      html += `<th class="mdb-af-col-sug">${esc(t('mdbAiDiffSuggested', 'Suggested (editable)'))}</th>`;
      html += `<th class="mdb-af-col-src">${esc(t('mdbAutofillColSource', 'Source'))}</th>`;
      html += `<th class="mdb-af-col-alt">${esc(t('mdbAutofillColAlts', 'Alternatives'))}</th>`;
      html += `</tr></thead><tbody>`;

      for (const [fieldKey, candidateList] of entries) {
        if (!Array.isArray(candidateList) || !candidateList.length) continue;
        let currentVal = '';
        let isCurrentEmpty = true;
        if (rec) {
          const v = rec[fieldKey];
          isCurrentEmpty = v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
          if (!isCurrentEmpty) currentVal = formatAutofillCandidateVal(v, fieldKey);
        } else {
          const el = $(`ff-${fieldKey}`);
          if (el) {
            currentVal = el.type === 'checkbox' ? (el.checked ? 'true' : 'false') : String(el.value || '').trim();
            isCurrentEmpty = !currentVal;
          }
        }

        const primaryCand = candidateList[0];
        const displayVal = formatAutofillCandidateVal(primaryCand.val, fieldKey);
        const shouldAppend = Boolean(
          typeof MdbAi !== 'undefined' &&
          typeof MdbAi.shouldAppendArrayField === 'function' &&
          MdbAi.shouldAppendArrayField(S.typeKey, fieldKey)
        );
        const checked = (isCurrentEmpty || (defaultCheckAll && primaryCand.isAi)) ? ' checked' : '';
        const statusHtml = isCurrentEmpty
          ? `<span class="mdb-af-pill mdb-af-pill-empty">${esc(t('mdbAutofillStatusEmpty', 'Empty'))}</span>`
          : `<span class="mdb-af-pill mdb-af-pill-existing">${esc(t('mdbAutofillStatusExisting', 'Existing'))}</span>`;
        const appendHtml = shouldAppend
          ? `<span class="mdb-af-pill mdb-af-pill-append">+ APPEND</span>`
          : '';
        const rowsCount = displayVal.includes('\n') || displayVal.length > 70 ? 3 : 2;
        const altHtml = candidateList.length > 1
          ? `<select class="mdb-af-alt-select" data-af-alt="${esc(fieldKey)}">` +
            candidateList.map((c, idx) => {
              const preview = formatAutofillCandidateVal(c.val, fieldKey).replace(/\s+/g, ' ').trim();
              const shortPreview = preview.length > 36 ? preview.slice(0, 35) + '...' : preview;
              const srcTag = c.isAi ? 'AI' : (c.filename || 'DB');
              return `<option value="${idx}">[${esc(srcTag)}] ${esc(shortPreview)}</option>`;
            }).join('') +
            `</select>`
          : `<span class="mdb-af-muted">-</span>`;

        html += `<tr data-af-field="${esc(fieldKey)}">`;
        html += `<td class="mdb-af-col-chk"><input type="checkbox" class="af-field-cb" data-field="${esc(fieldKey)}" data-empty="${isCurrentEmpty ? '1' : '0'}"${checked} /></td>`;
        html += `<td class="mdb-af-col-field"><strong>${esc(cap(fieldKey))}</strong><div class="mdb-af-field-key">${esc(fieldKey)}</div></td>`;
        html += `<td class="mdb-af-col-status">${statusHtml}${appendHtml}</td>`;
        html += `<td class="mdb-af-col-cur">${isCurrentEmpty ? `<em class="mdb-af-muted">${esc(t('mdbAiDiffBlank', '(empty)'))}</em>` : `<div class="mdb-af-cur-val">${esc(currentVal)}</div>`}</td>`;
        html += `<td class="mdb-af-col-sug"><textarea class="mdb-af-sug-input" rows="${rowsCount}" data-af-edit="${esc(fieldKey)}" data-alt-idx="0" data-edited="0">${esc(displayVal)}</textarea></td>`;
        html += `<td class="mdb-af-col-src mdb-af-src-cell">${buildAutofillSourceBadgeHtml(primaryCand)}</td>`;
        html += `<td class="mdb-af-col-alt">${altHtml}</td>`;
        html += `</tr>`;
      }

      html += `</tbody></table></div>`;

      body.innerHTML = html;
      bindAutofillTableEvents(body, fieldSuggestions);
      syncAutofillHeaderCheck();
      $('autofill-bg').classList.remove('hidden');
    }
    window.renderAutofillModalUi = renderAutofillModalUi;

    async function triggerRecordAutofill(fi, ri) {
      if (window.MdbAi && typeof window.MdbAi.triggerRecordAutofill === 'function') {
        return window.MdbAi.triggerRecordAutofill(fi, ri);
      }
      return triggerRecordAutofillDb(fi, ri);
    }

    async function triggerRecordAutofillDb(fi, ri) {
      const file = S.files[fi];
      if (!file || !file.records[ri]) return;
      const rec = file.records[ri];
      const targetWord = getRecordSearchTerm(rec);

      if (!targetWord) {
        showToast(t('mdbAutofillNoWord'), true);
        return;
      }

      await ensureAutofillCacheLoaded(S.typeKey);
      const normFileName = String(file.name || '').replace(/\\/g, '/');
      const hits = findAutofillHits(targetWord);
      const relevantHits = hits.filter(h => !(h.filename === normFileName && h.rec === rec));

      if (!relevantHits.length) {
        showToast(t('mdbAutofillNoMatches'), true);
        return;
      }

      const fieldSuggestions = {};
      const sources = new Set();

      for (const hit of relevantHits) {
        sources.add(hit.filename);
        const r = hit.rec;
        for (const [key, val] of Object.entries(r)) {
          if (key.startsWith('_')) continue;
          if (val === undefined || val === null || val === '') continue;
          if (Array.isArray(val) && val.length === 0) continue;

          if (!fieldSuggestions[key]) {
            fieldSuggestions[key] = [];
          }

          const valStr = JSON.stringify(val);
          if (!fieldSuggestions[key].some(existing => JSON.stringify(existing.val) === valStr)) {
            fieldSuggestions[key].push({ val, filename: hit.filename });
          }
        }
      }

      if (Object.keys(fieldSuggestions).length === 0) {
        showToast(t('mdbAutofillNoMatches'), true);
        return;
      }

      _autofillPendingSuggestions = fieldSuggestions;
      _autofillContext = { mode: 'record', fi, ri, rec };

      renderAutofillModalUi(relevantHits, sources, fieldSuggestions, rec);
    }

    function applyFieldValueToInput(el, fieldKey, val, schema) {
      if (!el) return;
      const activeSchema = schema || _activeFormSchema || (S.schema.length ? S.schema : getDefaultSchema(S.typeKey));
      const fieldDef = activeSchema.find(f => f && f.key === fieldKey);

      if (el.type === 'checkbox' || (fieldDef && fieldDef.type === 'boolean')) {
        el.checked = Boolean(val);
      } else if (el.tagName === 'SELECT') {
        const selStr = Array.isArray(val) ? val.join(', ') : String(val);
        const matchedOpt = Array.from(el.options).find(o => o.value.toLowerCase() === selStr.toLowerCase());
        if (matchedOpt) {
          el.value = matchedOpt.value;
        } else if (selStr) {
          const newOpt = document.createElement('option');
          newOpt.value = selStr;
          newOpt.textContent = selStr;
          el.appendChild(newOpt);
          el.value = selStr;
        }
      } else if (fieldDef && fieldDef.type === 'array') {
        const sep = fieldDef.longArray ? '\n' : ', ';
        const shouldAppend = Boolean(
          typeof MdbAi !== 'undefined' &&
          typeof MdbAi.shouldAppendArrayField === 'function' &&
          MdbAi.shouldAppendArrayField(S.typeKey, fieldKey)
        );
        if (shouldAppend) {
          const existingArr = (typeof MdbAi.parseChipPhraseList === 'function')
            ? MdbAi.parseChipPhraseList(el.value)
            : String(el.value || '').split(/\r?\n|,\s*/).map(s => s.trim()).filter(Boolean);
          const addArr = Array.isArray(val)
            ? val
            : ((typeof MdbAi.parseChipPhraseList === 'function') ? MdbAi.parseChipPhraseList(val) : String(val || '').split(/\r?\n|,\s*/).map(s => s.trim()).filter(Boolean));
          const merged = (typeof MdbAi.mergeUniqueStrings === 'function')
            ? MdbAi.mergeUniqueStrings(existingArr, addArr)
            : Array.from(new Set([...existingArr, ...addArr]));
          el.value = merged.join(sep);
        } else {
          el.value = Array.isArray(val) ? val.join(sep) : String(val);
        }
      } else if (fieldDef && fieldDef.type === 'object') {
        el.value = typeof val === 'object' ? JSON.stringify(val, null, 2) : String(val);
      } else {
        el.value = Array.isArray(val) ? val.join(', ') : String(val);
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }

    async function triggerFieldDbAutofill(fieldKey) {
      const el = $(`ff-${fieldKey}`);
      if (!el || !fieldKey) return;

      const primaryKey = (typeof MdbAi !== 'undefined' && typeof MdbAi.getPrimaryFieldKey === 'function')
        ? MdbAi.getPrimaryFieldKey(S.typeKey)
        : 'word';
      const primaryEl = $(`ff-${primaryKey}`)
        || $('ff-word')
        || $('ff-english')
        || $('ff-title')
        || $('ff-name')
        || $('ff-sentence')
        || $('ff-quote')
        || $('ff-rule')
        || $('ff-question')
        || document.querySelector('#edit-body input[type="text"]');

      const targetWord = (primaryEl ? primaryEl.value : '').trim();
      if (!targetWord) {
        showToast(t('mdbAutofillNoWord'), true);
        if (primaryEl) primaryEl.focus();
        return;
      }

      const editingRec = (S.editMode === 'edit' && S.files[S.editFI] && S.files[S.editFI].records)
        ? S.files[S.editFI].records[S.editRI]
        : null;
      const editingFilename = (S.editMode === 'edit' && S.files[S.editFI]) ? String(S.files[S.editFI].name || '').replace(/\\/g, '/') : null;

      await ensureAutofillCacheLoaded(S.typeKey);
      const hits = findAutofillHits(targetWord).filter(h => !(editingRec && h.filename === editingFilename && h.rec === editingRec));
      if (!hits.length) {
        showToast(t('mdbAutofillNoMatches'), true);
        return;
      }

      const candidates = [];
      for (const hit of hits) {
        const val = hit.rec ? hit.rec[fieldKey] : undefined;
        if (val === undefined || val === null || val === '') continue;
        if (Array.isArray(val) && val.length === 0) continue;
        const valStr = JSON.stringify(val);
        if (!candidates.some(c => JSON.stringify(c.val) === valStr)) {
          candidates.push({ val, filename: hit.filename });
        }
      }

      if (!candidates.length) {
        showToast(t('mdbAutofillNoMatches'), true);
        return;
      }

      applyFieldValueToInput(el, fieldKey, candidates[0].val);
      el.classList.add('ai-pulsing-input');
      setTimeout(() => el.classList.remove('ai-pulsing-input'), 1400);
      showToast(t('mdbAutofillApplied'));
    }

    async function triggerWordAutofill() {
      if (typeof mdbTriggerFormAiAutofill === 'function') {
        return mdbTriggerFormAiAutofill();
      }
      return triggerWordAutofillDb();
    }

    async function triggerWordAutofillDb() {
      const primaryKey = (typeof MdbAi !== 'undefined' && typeof MdbAi.getPrimaryFieldKey === 'function')
        ? MdbAi.getPrimaryFieldKey(S.typeKey)
        : 'word';
      const wordEl = $(`ff-${primaryKey}`)
        || $('ff-word')
        || $('ff-english')
        || $('ff-title')
        || $('ff-name')
        || $('ff-sentence')
        || $('ff-quote')
        || $('ff-rule')
        || $('ff-question')
        || document.querySelector('#edit-body input[type="text"]');
      const targetWord = (wordEl ? wordEl.value : '').trim();

      if (!targetWord) {
        showToast(t('mdbAutofillNoWord'), true);
        return;
      }

      const editingRec = (S.editMode === 'edit' && S.files[S.editFI] && S.files[S.editFI].records)
        ? S.files[S.editFI].records[S.editRI]
        : null;
      const editingFilename = (S.editMode === 'edit' && S.files[S.editFI]) ? String(S.files[S.editFI].name || '').replace(/\\/g, '/') : null;

      await ensureAutofillCacheLoaded(S.typeKey);
      const hits = findAutofillHits(targetWord).filter(h => !(editingRec && h.filename === editingFilename && h.rec === editingRec));
      if (!hits.length) {
        showToast(t('mdbAutofillNoMatches'), true);
        return;
      }

      const fieldSuggestions = {};
      const sources = new Set();

      for (const hit of hits) {
        sources.add(hit.filename);
        const r = hit.rec;
        for (const [key, val] of Object.entries(r)) {
          if (key.startsWith('_') || key === primaryKey) continue;
          if (val === undefined || val === null || val === '') continue;
          if (Array.isArray(val) && val.length === 0) continue;

          if (!fieldSuggestions[key]) {
            fieldSuggestions[key] = [];
          }

          const valStr = JSON.stringify(val);
          if (!fieldSuggestions[key].some(existing => JSON.stringify(existing.val) === valStr)) {
            fieldSuggestions[key].push({ val, filename: hit.filename });
          }
        }
      }

      if (Object.keys(fieldSuggestions).length === 0) {
        showToast(t('mdbAutofillNoMatches'), true);
        return;
      }

      _autofillPendingSuggestions = fieldSuggestions;
      _autofillContext = { mode: 'form' };

      renderAutofillModalUi(hits, sources, fieldSuggestions, null);
    }

    function closeAutofill() {
      $('autofill-bg').classList.add('hidden');
      _autofillPendingSuggestions = null;
      _autofillContext = null;
    }

    async function applyAutofillSuggestions() {
      if (!_autofillPendingSuggestions) return;
      const checkboxes = document.querySelectorAll('.af-field-cb:checked');
      if (!checkboxes.length) {
        closeAutofill();
        return;
      }

      function resolveSelectedAutofillVal(cb, fieldKey, candidates) {
        const tr = cb && cb.closest ? cb.closest('tr') : null;
        const ta = tr ? tr.querySelector('.mdb-af-sug-input') : document.querySelector(`.mdb-af-sug-input[data-af-edit="${fieldKey}"]`);
        const altIdx = ta ? (parseInt(ta.dataset.altIdx, 10) || 0) : 0;
        const baseCand = candidates[altIdx] || candidates[0];
        if (ta && ta.dataset.edited === '1') {
          return parseEditedAutofillVal(ta.value, baseCand.val, fieldKey);
        }
        return baseCand.val;
      }

      if (_autofillContext && _autofillContext.mode === 'record') {
        const { fi, ri, rec } = _autofillContext;
        const file = S.files[fi];
        if (file && rec) {
          let updatedCount = 0;
          checkboxes.forEach(cb => {
            const fieldKey = cb.dataset.field;
            const candidates = _autofillPendingSuggestions[fieldKey];
            if (!candidates || !candidates.length) return;
            const val = resolveSelectedAutofillVal(cb, fieldKey, candidates);
            const shouldAppend = Boolean(
              typeof MdbAi !== 'undefined' &&
              typeof MdbAi.shouldAppendArrayField === 'function' &&
              MdbAi.shouldAppendArrayField(S.typeKey, fieldKey)
            );
            if (shouldAppend) {
              const existingArr = Array.isArray(rec[fieldKey]) ? rec[fieldKey] : (rec[fieldKey] ? String(rec[fieldKey]).split(/\r?\n|,\s*/).map(s => s.trim()).filter(Boolean) : []);
              const addArr = Array.isArray(val) ? val : (val ? String(val).split(/\r?\n|,\s*/).map(s => s.trim()).filter(Boolean) : []);
              rec[fieldKey] = (typeof MdbAi.mergeUniqueStrings === 'function')
                ? MdbAi.mergeUniqueStrings(existingArr, addArr)
                : Array.from(new Set([...existingArr, ...addArr]));
            } else {
              rec[fieldKey] = Array.isArray(val) ? [...val] : (val && typeof val === 'object' ? JSON.parse(JSON.stringify(val)) : val);
            }
            updatedCount++;
          });

          if (updatedCount > 0) {
            await saveFile(fi);
            if (_gsc[S.typeKey]?.[file.name]) {
              _gsc[S.typeKey][file.name].records = file.records;
            }
            S.schema = buildSchema(getAllRecords());
            renderTable();
            showToast(t('mdbAutofillApplied'));
          }
        }
        closeAutofill();
        return;
      }

      checkboxes.forEach(cb => {
        const fieldKey = cb.dataset.field;
        const candidates = _autofillPendingSuggestions[fieldKey];
        if (!candidates || !candidates.length) return;

        const val = resolveSelectedAutofillVal(cb, fieldKey, candidates);
        let el = $(`ff-${fieldKey}`);

        if (!el) {
          const isArr = Array.isArray(val);
          const isObj = val !== null && typeof val === 'object' && !isArr;
          const isNum = typeof val === 'number';
          const isBool = typeof val === 'boolean';
          const type = isArr ? 'array' : isObj ? 'object' : isNum ? 'number' : isBool ? 'boolean' : 'string';
          
          const newFieldDef = { key: fieldKey, type, isLong: false, longArray: isArr, uniqueVals: [], useSelect: false };
          if (_activeFormSchema && !_activeFormSchema.some(f => f.key === fieldKey)) {
            _activeFormSchema.push(newFieldDef);
          }

          const container = $('tab-single-content') || $('edit-body');
          if (container) {
            const tempDiv = document.createElement('div');
            tempDiv.innerHTML = buildFieldInputHtml(newFieldDef, {});
            container.appendChild(tempDiv.firstElementChild);
            el = $(`ff-${fieldKey}`);
          }
        }

        if (!el) return;

        const schema = _activeFormSchema || (S.schema.length ? S.schema : getDefaultSchema(S.typeKey));
        applyFieldValueToInput(el, fieldKey, val, schema);
      });

      closeAutofill();
      showToast(t('mdbAutofillApplied'));
    }

    // ─────────────────────────────────────────────────────────────────────
    // BATCH AUTOFILL
    // ─────────────────────────────────────────────────────────────────────
    function scoreCandidateRecord(candRec, requestedFields) {
      if (!candRec || typeof candRec !== 'object') return 0;
      let score = 0;
      for (const fieldKey of requestedFields) {
        const v = candRec[fieldKey];
        if (v !== undefined && v !== null && v !== '') {
          if (Array.isArray(v)) {
            if (v.length > 0) score += 2 + Math.min(v.length, 4);
          } else if (typeof v === 'object') {
            score += 2 + Math.min(Object.keys(v).length, 4);
          } else {
            score += 2;
          }
        }
      }
      return score;
    }

    function getBatchAutofillTargetRecords(scope) {
      const items = [];
      if (scope === 'selected') {
        for (const bk of S.batchSel) {
          const [fi, ri] = bk.split(':').map(Number);
          if (S.files[fi] && S.files[fi].records[ri]) {
            items.push({ fi, ri, rec: S.files[fi].records[ri], file: S.files[fi] });
          }
        }
      } else {
        const displayRows = getDisplayRecords();
        for (const r of displayRows) {
          const fi = r._fi;
          const ri = r._ri;
          if (S.files[fi] && S.files[fi].records[ri]) {
            items.push({ fi, ri, rec: S.files[fi].records[ri], file: S.files[fi] });
          }
        }
      }
      return items;
    }

    const BAF_SP_APP_ID = 'manage-database-batch-autofill';
    const BAF_SP_PANEL_ID = 'batch-autofill';

    function _bafEl(id) {
      if (window.SidePanelController && typeof window.SidePanelController.getEl === 'function') {
        return window.SidePanelController.getEl(id);
      }
      return document.getElementById(id);
    }

    function _bafRoot() {
      return _bafEl('batch-autofill-body') || _bafEl('batch-autofill-bg') || document;
    }

    function _isBatchAutofillDetached() {
      return Boolean(
        window.SidePanelController &&
        typeof window.SidePanelController.isDetached === 'function' &&
        window.SidePanelController.isDetached(BAF_SP_APP_ID + ':' + BAF_SP_PANEL_ID)
      );
    }

    let _batchAutofillMinimized = false;

    function _setBatchAutofillRestoreBtnVisible(visible) {
      const btn = $('mdb-ai-pop-restore-batch-btn');
      if (btn) btn.classList.toggle('hidden', !visible);
    }

    function minimizeBatchAutofillModal() {
      if (_isBatchAutofillDetached()) {
        window.SidePanelController.reattach(BAF_SP_APP_ID, BAF_SP_PANEL_ID, true);
      }
      const bg = $('batch-autofill-bg');
      if (!bg) return;
      _batchAutofillMinimized = true;
      bg.classList.add('hidden');
      const isRunning = (typeof MdbAi !== 'undefined' && typeof MdbAi.isBatchRunning === 'function' && MdbAi.isBatchRunning());
      _setBatchAutofillRestoreBtnVisible(isRunning);
      if (isRunning) {
        const pop = $('mdb-ai-progress-popover');
        if (pop) pop.classList.remove('hidden');
      }
    }

    function restoreBatchAutofillModal() {
      if (_isBatchAutofillDetached()) {
        _batchAutofillMinimized = false;
        _setBatchAutofillRestoreBtnVisible(false);
        window.SidePanelController.detach(BAF_SP_APP_ID, BAF_SP_PANEL_ID);
        return;
      }
      const bg = $('batch-autofill-bg');
      if (!bg) return;
      _batchAutofillMinimized = false;
      _setBatchAutofillRestoreBtnVisible(false);
      bg.classList.remove('hidden');
    }

    function renderBafResumeBanner(jobState) {
      const banner = _bafEl('baf-resume-banner');
      if (!banner) return;
      if (!jobState || jobState.status !== 'paused' || !Array.isArray(jobState.items) || !jobState.items.length) {
        banner.classList.add('hidden');
        return;
      }
      const total = jobState.items.length;
      const done = Math.max(0, Math.min(total, Number(jobState.nextIndex) || 0));
      const metaEl = _bafEl('baf-resume-meta');
      if (metaEl) {
        metaEl.textContent = tFmt('mdbBatchAutofillResumeMeta', {
          type: jobState.typeKey || '',
          done: done,
          total: total,
          n: Number(jobState.updatedCount) || 0
        });
      }
      banner.classList.remove('hidden');
    }

    function pauseBatchAutofillFromUi() {
      if (typeof MdbAi !== 'undefined' && typeof MdbAi.pauseBatchAutofill === 'function' && MdbAi.isBatchRunning()) {
        MdbAi.pauseBatchAutofill();
        const pauseBtn = _bafEl('baf-pause-btn');
        if (pauseBtn) pauseBtn.disabled = true;
        showToast(t('mdbAiPopPausing') || 'Pausing...');
      }
    }

    async function resumeSavedBatchAutofill() {
      if (typeof MdbAi !== 'undefined' && typeof MdbAi.isBatchRunning === 'function' && MdbAi.isBatchRunning()) {
        restoreBatchAutofillModal();
        return;
      }
      const store = window.MdbBatchAutofillStore;
      if (!store || typeof store.load !== 'function') return;
      const job = await store.load();
      if (!job || job.status !== 'paused') {
        renderBafResumeBanner(null);
        return;
      }
      await executeBatchAutofill(job);
    }

    async function discardSavedBatchAutofill() {
      const store = window.MdbBatchAutofillStore;
      if (store && typeof store.clear === 'function') {
        await store.clear();
      }
      renderBafResumeBanner(null);
      if (typeof MdbAi !== 'undefined' && typeof MdbAi.closeProgressPopover === 'function') {
        MdbAi.closeProgressPopover();
      }
      showToast(t('mdbBatchAutofillDiscarded') || 'Paused batch autofill discarded.');
    }

    window.minimizeBatchAutofillModal = minimizeBatchAutofillModal;
    window.restoreBatchAutofillModal = restoreBatchAutofillModal;
    window.pauseBatchAutofillFromUi = pauseBatchAutofillFromUi;
    window.resumeSavedBatchAutofill = resumeSavedBatchAutofill;
    window.discardSavedBatchAutofill = discardSavedBatchAutofill;

    function openBatchAutofillModal() {
      if (window.DevFeatures && typeof window.DevFeatures.isEnabled === 'function' && !window.DevFeatures.isEnabled('aiBatchAutofill')) {
        return;
      }
      if (typeof MdbAi !== 'undefined' && typeof MdbAi.isBatchRunning === 'function' && MdbAi.isBatchRunning()) {
        restoreBatchAutofillModal();
        return;
      }
      _batchAutofillMinimized = false;
      _setBatchAutofillRestoreBtnVisible(false);
      const selCount = S.batchSel.size;
      const allRows = getDisplayRecords();
      const allCount = allRows.length;

      if (selCount === 0 && allCount === 0) {
        showToast(t('mdbAlertNoRecords') || 'No records available to autofill.', true);
        return;
      }

      const savedBaf = (window.MdbAiPrefs && typeof window.MdbAiPrefs.getBatchAutofillOptions === 'function')
        ? window.MdbAiPrefs.getBatchAutofillOptions()
        : null;
      const bafRoot = _bafRoot();

      if (savedBaf) {
        const engRadio = bafRoot.querySelector(`input[name="baf-engine"][value="${savedBaf.engine}"]`);
        if (engRadio) engRadio.checked = true;
        const ovRadio = bafRoot.querySelector(`input[name="baf-overwrite"][value="${savedBaf.overwrite}"]`);
        if (ovRadio) ovRadio.checked = true;
        const arrSel = _bafEl('baf-array-strategy');
        if (arrSel) arrSel.value = savedBaf.arrayStrategy;
      }

      const bafModelSel = _bafEl('baf-ai-model-select');
      if (bafModelSel && window.MdbAiPrefs && typeof window.MdbAiPrefs.populateModelSelect === 'function') {
        window.MdbAiPrefs.populateModelSelect(bafModelSel, 'autofill');
      }

      const radioSelected = _bafEl('baf-scope-selected');
      const radioAll = _bafEl('baf-scope-all');
      if (radioSelected && radioAll) {
        if (selCount > 0) {
          radioSelected.disabled = false;
          if (savedBaf && savedBaf.scope === 'all') {
            radioAll.checked = true;
          } else {
            radioSelected.checked = true;
          }
        } else {
          radioAll.checked = true;
          radioSelected.disabled = true;
        }
      }

      const selLbl = _bafEl('baf-scope-selected-lbl');
      if (selLbl) selLbl.textContent = tFmt('mdbBatchAutofillScopeSelected', { n: selCount });
      const allLbl = _bafEl('baf-scope-all-lbl');
      if (allLbl) allLbl.textContent = tFmt('mdbBatchAutofillScopeAll', { n: allCount });

      // Populate field checkboxes
      const listEl = _bafEl('baf-fields-list');
      if (listEl) {
        const schema = S.schema.length ? S.schema : getDefaultSchema(S.typeKey);
        const eligibleFields = schema.filter(f => {
          if (!f || !f.key) return false;
          if (window.MdbAiPrefs && typeof window.MdbAiPrefs.isFieldExcludedFromAutofill === 'function') {
            return !window.MdbAiPrefs.isFieldExcludedFromAutofill(S.typeKey, f.key);
          }
          if (f.key.startsWith('_')) return false;
          if (S.typeKey === 'wordbanks' && f.key === 'word') return false;
          return true;
        });

        const nonFormatKeys = new Set(['level', 'cefr', 'sourceLanguage']);
        const lblString = t('mdbBafFormatString') || 'String';
        const lblArray = t('mdbBafFormatArray') || 'Array';
        const lblFmtTip = t('mdbBafFormatTooltip') || 'Choose whether AI outputs an array or a single string for this field';

        const savedFieldsForType = (savedBaf && savedBaf.fieldsByType && Array.isArray(savedBaf.fieldsByType[S.typeKey]))
          ? new Set(savedBaf.fieldsByType[S.typeKey])
          : null;
        const defaultFieldsForType = (!savedFieldsForType && window.MdbAiPrefs && typeof window.MdbAiPrefs.getDefaultAutofillFields === 'function')
          ? new Set(window.MdbAiPrefs.getDefaultAutofillFields(S.typeKey, eligibleFields.map(f => f.key)))
          : null;
        const savedFormatsForType = (savedBaf && savedBaf.fieldFormatsByType && savedBaf.fieldFormatsByType[S.typeKey]) || {};

        listEl.innerHTML = eligibleFields.map(f => {
          const label = f.customLabel || cap(f.key);
          const fType = f.type || 'string';
          const canToggleFormat = (fType === 'string' || fType === 'array') && !nonFormatKeys.has(f.key);
          const savedFmt = savedFormatsForType[f.key];
          const defaultFmt = (savedFmt === 'array' || savedFmt === 'string') ? savedFmt : (fType === 'array' ? 'array' : 'string');
          const isChecked = savedFieldsForType
            ? savedFieldsForType.has(f.key)
            : (defaultFieldsForType ? defaultFieldsForType.has(f.key) : true);
          const fmtHtml = canToggleFormat
            ? `<select class="baf-field-format-select${defaultFmt === 'array' ? ' is-array' : ''}" data-field="${esc(f.key)}" data-mdb-change="baf-field-format" title="${esc(lblFmtTip)}" aria-label="${esc(label)}: ${esc(lblFmtTip)}">
                <option value="string"${defaultFmt === 'string' ? ' selected' : ''}>${esc(lblString)}</option>
                <option value="array"${defaultFmt === 'array' ? ' selected' : ''}>${esc(lblArray)}</option>
              </select>`
            : '';
          return `<div class="baf-field-item">
            <label class="baf-field-label">
              <input type="checkbox" class="baf-field-cb" value="${esc(f.key)}"${isChecked ? ' checked' : ''} data-mdb-change="baf-preview">
              <span class="baf-field-name" title="${esc(label)}">${esc(label)}</span>
            </label>
            ${fmtHtml}
          </div>`;
        }).join('');
      }

      const savedPausedJob = (window.MdbBatchAutofillStore && typeof window.MdbBatchAutofillStore.getCached === 'function')
        ? window.MdbBatchAutofillStore.getCached()
        : null;
      renderBafResumeBanner(savedPausedJob);

      if (_isBatchAutofillDetached()) {
        updateBatchAutofillPreview();
        window.SidePanelController.detach(BAF_SP_APP_ID, BAF_SP_PANEL_ID);
        return;
      }

      $('batch-autofill-bg').classList.remove('hidden');
      updateBatchAutofillPreview();
    }

    function closeBatchAutofillModal() {
      if (typeof MdbAi !== 'undefined' && typeof MdbAi.isBatchRunning === 'function' && MdbAi.isBatchRunning()) {
        MdbAi.cancelBatchAutofill();
      }
      _batchAutofillMinimized = false;
      _setBatchAutofillRestoreBtnVisible(false);
      if (_isBatchAutofillDetached()) {
        window.SidePanelController.reattach(BAF_SP_APP_ID, BAF_SP_PANEL_ID, true);
        return;
      }
      $('batch-autofill-bg').classList.add('hidden');
    }

    function batchAutofillSelectAllFields(selectState) {
      _bafRoot().querySelectorAll('.baf-field-cb').forEach(cb => {
        cb.checked = selectState;
      });
      updateBatchAutofillPreview();
    }

    function updateBatchAutofillPreview() {
      const bafRoot = _bafRoot();
      const scope = bafRoot.querySelector('input[name="baf-scope"]:checked')?.value || 'selected';
      const overwriteMode = bafRoot.querySelector('input[name="baf-overwrite"]:checked')?.value || 'empty';
      const arrayStrategy = _bafEl('baf-array-strategy')?.value || 'merge';
      const selectedFieldCbs = bafRoot.querySelectorAll('.baf-field-cb:checked');
      const requestedFields = Array.from(selectedFieldCbs).map(cb => cb.value);
      const fieldFormatModes = {};
      bafRoot.querySelectorAll('.baf-field-format-select').forEach(sel => {
        const fKey = sel.getAttribute('data-field');
        if (fKey) fieldFormatModes[fKey] = sel.value === 'array' ? 'array' : 'string';
      });

      const previewText = _bafEl('baf-preview-text');
      const applyBtn = _bafEl('baf-apply-btn');
      if (!previewText) return;

      if (!requestedFields.length) {
        previewText.textContent = t('mdbAlertSelectColumn') || 'Please select at least one field to fill.';
        if (applyBtn) applyBtn.disabled = true;
        return;
      }

      const targetItems = getBatchAutofillTargetRecords(scope);
      if (!targetItems.length) {
        previewText.textContent = t('mdbAlertNoRecords') || 'No records in target scope.';
        if (applyBtn) applyBtn.disabled = true;
        return;
      }

      const engineMode = bafRoot.querySelector('input[name="baf-engine"]:checked')?.value || 'hybrid';
      const bafModelWrap = _bafEl('baf-ai-model-wrap');
      if (bafModelWrap) bafModelWrap.classList.toggle('hidden', engineMode === 'local');
      if (window.MdbAiPrefs && typeof window.MdbAiPrefs.saveBatchAutofillOptions === 'function') {
        window.MdbAiPrefs.saveBatchAutofillOptions({
          engine: engineMode,
          scope,
          overwrite: overwriteMode,
          arrayStrategy,
          typeKey: S.typeKey,
          fields: requestedFields,
          fieldFormats: fieldFormatModes
        });
      }
      if (engineMode === 'hybrid' || engineMode === 'ai_only') {
        let recordsToFill = 0;
        let fieldsToFill = 0;
        for (const item of targetItems) {
          let recNeedsFill = false;
          for (const fKey of requestedFields) {
            const curVal = item.rec[fKey];
            const isCurEmpty = curVal === undefined || curVal === null || curVal === '' || (Array.isArray(curVal) && curVal.length === 0);
            if (isCurEmpty || overwriteMode === 'all' || (Array.isArray(curVal) && arrayStrategy === 'merge' && engineMode === 'hybrid')) {
              if (!(Array.isArray(curVal) && !isCurEmpty && arrayStrategy === 'empty_only')) {
                recNeedsFill = true;
                fieldsToFill++;
              }
            }
          }
          if (recNeedsFill) recordsToFill++;
        }
        if (recordsToFill === 0) {
          previewText.textContent = t('mdbBatchAutofillPreviewNone') || 'All selected fields are already filled in the target records.';
          if (applyBtn) applyBtn.disabled = true;
          return;
        }
        const engineLabel = engineMode === 'hybrid' ? 'Local DB + AI Fallback' : 'AI Generate All Missing';
        previewText.textContent = `Ready to autofill ${recordsToFill} / ${targetItems.length} records (${fieldsToFill} field slots) using ${engineLabel}.`;
        if (applyBtn) applyBtn.disabled = false;
        return;
      }

      let matchCount = 0;
      let totalFillableFields = 0;

      if (_gsc[S.typeKey] === undefined && window.Desktop && typeof Desktop.isElectron === 'function' && Desktop.isElectron()) {
        previewText.textContent = t('mdbLoading', 'Loading...') || 'Loading databases...';
        if (applyBtn) applyBtn.disabled = true;
        ensureAutofillCacheLoaded(S.typeKey).then(() => {
          const modalBg = $('batch-autofill-bg');
          const curEngine = _bafRoot().querySelector('input[name="baf-engine"]:checked')?.value || 'hybrid';
          if ((_isBatchAutofillDetached() || (modalBg && !modalBg.classList.contains('hidden'))) && curEngine === 'local') {
            updateBatchAutofillPreview();
          }
        }).catch(() => {});
        return;
      }

      for (const item of targetItems) {
        const targetWord = getRecordSearchTerm(item.rec);
        if (!targetWord) continue;
        const normItemFile = String(item.file.name || '').replace(/\\/g, '/');
        const hits = findAutofillHits(targetWord);
        const relevantHits = hits.filter(h => !(h.filename === normItemFile && h.rec === item.rec));
        if (!relevantHits.length) continue;

        // Rank candidates by completeness
        let bestCand = null;
        let bestScore = -1;
        for (const hit of relevantHits) {
          const score = scoreCandidateRecord(hit.rec, requestedFields);
          if (score > bestScore) {
            bestScore = score;
            bestCand = hit.rec;
          }
        }

        if (!bestCand) continue;

        let recordHasFill = false;
        for (const fKey of requestedFields) {
          const candVal = bestCand[fKey];
          if (candVal === undefined || candVal === null || candVal === '') continue;
          if (Array.isArray(candVal) && candVal.length === 0) continue;

          const curVal = item.rec[fKey];
          const isCurEmpty = curVal === undefined || curVal === null || curVal === '' || (Array.isArray(curVal) && curVal.length === 0);

          if (isCurEmpty) {
            recordHasFill = true;
            totalFillableFields++;
          } else if (overwriteMode === 'all') {
            recordHasFill = true;
            totalFillableFields++;
          } else if (Array.isArray(curVal) && Array.isArray(candVal) && arrayStrategy === 'merge') {
            const hasNew = candVal.some(valItem => !curVal.map(x => String(x).toLowerCase()).includes(String(valItem).toLowerCase()));
            if (hasNew) {
              recordHasFill = true;
              totalFillableFields++;
            }
          }
        }

        if (recordHasFill) {
          matchCount++;
        }
      }

      if (matchCount > 0) {
        previewText.textContent = tFmt('mdbBatchAutofillPreview', { matches: matchCount, total: targetItems.length, fields: totalFillableFields });
        if (applyBtn) applyBtn.disabled = false;
      } else {
        previewText.textContent = t('mdbBatchAutofillPreviewNone');
        if (applyBtn) applyBtn.disabled = true;
      }
    }

    async function executeBatchAutofill(resumeJob) {
      if (typeof MdbAi !== 'undefined' && typeof MdbAi.isBatchRunning === 'function' && MdbAi.isBatchRunning()) {
        MdbAi.cancelBatchAutofill();
        showToast('Cancelling batch autofill...');
        return;
      }

      const isResume = Boolean(resumeJob && resumeJob.status === 'paused' && Array.isArray(resumeJob.items));
      let scope;
      let overwriteMode;
      let arrayStrategy;
      let requestedFields;
      let fieldFormatModes;
      let targetItems;
      let engineMode;
      let bafModelId;

      if (isResume) {
        if (resumeJob.typeKey && S.typeKey !== resumeJob.typeKey) {
          await selectType(resumeJob.typeKey);
        }
        const def = getTypeDef(S.typeKey);
        const neededFileNames = new Set(
          resumeJob.items
            .map(it => it && it.fileName ? String(it.fileName).replace(/\\/g, '/') : '')
            .filter(Boolean)
        );
        let loadedAnyPending = false;
        for (let fi = 0; fi < S.files.length; fi++) {
          const f = S.files[fi];
          if (!f || !f.name) continue;
          const normName = String(f.name).replace(/\\/g, '/');
          if (neededFileNames.has(normName) && f.status === 'pending') {
            await loadFileContent(fi, def);
            loadedAnyPending = true;
          }
        }
        if (loadedAnyPending) {
          S.schema = buildSchema(getAllRecords());
          renderFilePills();
          renderTable();
        }
        scope = resumeJob.scope || 'selected';
        overwriteMode = resumeJob.overwriteMode || 'empty';
        arrayStrategy = resumeJob.arrayStrategy || 'merge';
        requestedFields = resumeJob.requestedFields.slice();
        fieldFormatModes = resumeJob.fieldFormatModes || {};
        engineMode = resumeJob.engineMode || 'hybrid';
        bafModelId = resumeJob.modelId || '';
        const primaryKey = (def && def.primaryKey) ? def.primaryKey : null;
        const resolved = window.MdbBatchAutofillStore.resolveTargetItems(resumeJob.items, S.files, primaryKey);
        targetItems = resolved.items;
        if (!targetItems.some(Boolean)) {
          await window.MdbBatchAutofillStore.clear();
          renderBafResumeBanner(null);
          if (typeof MdbAi !== 'undefined' && typeof MdbAi.closeProgressPopover === 'function') MdbAi.closeProgressPopover();
          showToast(t('mdbBatchAutofillNoResumeRecords') || 'No matching records remain for this paused batch.', true);
          return;
        }
      } else {
        const bafRoot = _bafRoot();
        scope = bafRoot.querySelector('input[name="baf-scope"]:checked')?.value || 'selected';
        overwriteMode = bafRoot.querySelector('input[name="baf-overwrite"]:checked')?.value || 'empty';
        arrayStrategy = _bafEl('baf-array-strategy')?.value || 'merge';
        const selectedFieldCbs = bafRoot.querySelectorAll('.baf-field-cb:checked');
        requestedFields = Array.from(selectedFieldCbs).map(cb => cb.value);
        fieldFormatModes = {};
        bafRoot.querySelectorAll('.baf-field-format-select').forEach(sel => {
          const fKey = sel.getAttribute('data-field');
          if (fKey) fieldFormatModes[fKey] = sel.value === 'array' ? 'array' : 'string';
        });

        if (!requestedFields.length) {
          showToast(t('mdbAlertSelectColumn') || 'Please select at least one field.', true);
          return;
        }

        targetItems = getBatchAutofillTargetRecords(scope);
        if (!targetItems.length) {
          showToast(t('mdbAlertNoRecords'), true);
          return;
        }

        engineMode = bafRoot.querySelector('input[name="baf-engine"]:checked')?.value || 'hybrid';
        bafModelId = (_bafEl('baf-ai-model-select') && _bafEl('baf-ai-model-select').value)
          || (window.MdbAiPrefs ? window.MdbAiPrefs.getModel('autofill') : '')
          || '';
        if (window.MdbAiPrefs && typeof window.MdbAiPrefs.saveBatchAutofillOptions === 'function') {
          window.MdbAiPrefs.saveBatchAutofillOptions({
            engine: engineMode,
            scope,
            overwrite: overwriteMode,
            arrayStrategy,
            typeKey: S.typeKey,
            fields: requestedFields,
            fieldFormats: fieldFormatModes
          });
        }
      }

      if (engineMode === 'hybrid' || engineMode === 'ai_only') {
        const previewText = _bafEl('baf-preview-text');
        const applyBtn = _bafEl('baf-apply-btn');
        const pauseBtn = _bafEl('baf-pause-btn');
        const originalHtml = applyBtn ? applyBtn.innerHTML : '';

        renderBafResumeBanner(null);
        if (applyBtn) {
          applyBtn.textContent = (t('btnCancel') || 'Cancel');
        }
        if (pauseBtn) {
          pauseBtn.classList.remove('hidden');
          pauseBtn.disabled = false;
        }

        try {
          const result = await MdbAi.runBatchAutofill(targetItems, requestedFields, engineMode, {
            typeKey: isResume ? resumeJob.typeKey : S.typeKey,
            scope,
            overwriteMode,
            arrayStrategy,
            fieldFormatModes,
            modelId: bafModelId || undefined,
            startIndex: isResume ? resumeJob.nextIndex : 0,
            initialUpdatedCount: isResume ? resumeJob.updatedCount : 0,
            initialSkippedCount: isResume ? resumeJob.skippedCount : 0,
            initialFailedCount: isResume ? resumeJob.failedCount : 0,
            initialElapsedMs: isResume ? resumeJob.elapsedMs : 0,
            createdAt: isResume ? resumeJob.createdAt : undefined,
            serializedItems: isResume ? resumeJob.items : undefined,
            onProgress: function (prog) {
              if (previewText) {
                previewText.textContent = `[${prog.current} / ${prog.total}] ${prog.percent}% — ${prog.status}`;
              }
            }
          });

          if (!result || result.alreadyRunning) return;

          S.schema = buildSchema(getAllRecords());
          renderFilePills();
          renderTable();

          if (result.paused) {
            renderBafResumeBanner(result.jobState || null);
            showToast(tFmt('mdbBatchAutofillPausedToast', {
              done: result.nextIndex,
              total: result.total,
              n: result.updatedCount
            }));
            return;
          }

          renderBafResumeBanner(null);
          closeBatchAutofillModal();
          if (result.cancelled) {
            showToast(`Batch autofill cancelled. Saved ${result.updatedCount} updated record(s).`);
          } else if (result.updatedCount === 0) {
            showToast(t('mdbBatchAutofillNoMatches') || 'No records were updated.', true);
          } else {
            const failNote = result.failedCount > 0 ? ` (${result.failedCount} failed)` : '';
            showToast(`Batch autofill complete: updated ${result.updatedCount} record(s)${failNote}.`);
          }
        } catch (err) {
          showToast('Batch autofill: ' + (err && err.message ? err.message : String(err)), true);
        } finally {
          _setBatchAutofillRestoreBtnVisible(false);
          if (pauseBtn) {
            pauseBtn.classList.add('hidden');
            pauseBtn.disabled = false;
          }
          if (applyBtn) {
            applyBtn.innerHTML = originalHtml;
          }
        }
        return;
      }

      await ensureAutofillCacheLoaded(S.typeKey);

      const affectedFis = new Set();
      let updatedRecordsCount = 0;
      let updatedFieldsCount = 0;

      for (const item of targetItems) {
        const targetWord = getRecordSearchTerm(item.rec);
        if (!targetWord) continue;
        const normItemFile = String(item.file.name || '').replace(/\\/g, '/');
        const hits = findAutofillHits(targetWord);
        const relevantHits = hits.filter(h => !(h.filename === normItemFile && h.rec === item.rec));
        if (!relevantHits.length) continue;

        // Find best matching candidate
        let bestCand = null;
        let bestScore = -1;
        for (const hit of relevantHits) {
          const score = scoreCandidateRecord(hit.rec, requestedFields);
          if (score > bestScore) {
            bestScore = score;
            bestCand = hit.rec;
          }
        }

        if (!bestCand) continue;

        let recordMutated = false;
        for (const fKey of requestedFields) {
          const candVal = bestCand[fKey];
          if (candVal === undefined || candVal === null || candVal === '') continue;
          if (Array.isArray(candVal) && candVal.length === 0) continue;

          const curVal = item.rec[fKey];
          const isCurEmpty = curVal === undefined || curVal === null || curVal === '' || (Array.isArray(curVal) && curVal.length === 0);

          if (isCurEmpty) {
            item.rec[fKey] = Array.isArray(candVal) ? [...candVal] : (candVal && typeof candVal === 'object' ? JSON.parse(JSON.stringify(candVal)) : candVal);
            recordMutated = true;
            updatedFieldsCount++;
          } else if (overwriteMode === 'all') {
            item.rec[fKey] = Array.isArray(candVal) ? [...candVal] : (candVal && typeof candVal === 'object' ? JSON.parse(JSON.stringify(candVal)) : candVal);
            recordMutated = true;
            updatedFieldsCount++;
          } else if (Array.isArray(curVal) && Array.isArray(candVal)) {
            if (arrayStrategy === 'merge') {
              const prevLen = curVal.length;
              const merged = mergeTagList(curVal, candVal);
              if (merged.length > prevLen) {
                item.rec[fKey] = merged;
                recordMutated = true;
                updatedFieldsCount++;
              }
            } else if (arrayStrategy === 'replace' && overwriteMode === 'all') {
              item.rec[fKey] = [...candVal];
              recordMutated = true;
              updatedFieldsCount++;
            }
          }
        }

        if (recordMutated) {
          affectedFis.add(item.fi);
          updatedRecordsCount++;
        }
      }

      if (updatedRecordsCount === 0) {
        showToast(t('mdbBatchAutofillNoMatches'), true);
        closeBatchAutofillModal();
        return;
      }

      // Save all affected files
      for (const fi of affectedFis) {
        await saveFile(fi);
        const file = S.files[fi];
        if (file && _gsc[S.typeKey]?.[file.name]) {
          _gsc[S.typeKey][file.name].records = file.records;
        }
      }

      closeBatchAutofillModal();
      S.schema = buildSchema(getAllRecords());
      renderFilePills();
      renderTable();

      const successMsg = tFmt('mdbBatchAutofillSuccess', {
        updated: updatedRecordsCount,
        fields: updatedFieldsCount,
        files: affectedFis.size
      });
      showToast(successMsg);
    }

    // ─────────────────────────────────────────────────────────────────────
    // DELETE
    // ─────────────────────────────────────────────────────────────────────
    function confirmDel(fi, ri) {
      S.delFI = fi;
      S.delRI = ri;
      $('del-bg').classList.remove('hidden');
    }
    async function doDel() {
      const { delFI: fi, delRI: ri } = S;
      if (fi === null || ri === null) return;
      const meta = getRecordUrnAndMeta(fi, ri);
      const removed = S.files[fi].records.splice(ri, 1);
      if (!await saveFile(fi)) { S.files[fi].records.splice(ri, 0, ...(removed.length ? removed : [{}])); return; }
      if (meta && meta.urn && typeof LinksService !== 'undefined' && typeof LinksService.removeLinksFor === 'function') {
        try { await LinksService.removeLinksFor(meta.urn); } catch (_) {}
      }
      closeDel();
      S.schema = buildSchema(getAllRecords());
      renderAll();
    }
    function closeDel() {
      $('del-bg').classList.add('hidden');
      S.delFI = S.delRI = null;
    }

    // ─────────────────────────────────────────────────────────────────────
    // NEW FILE
    // ─────────────────────────────────────────────────────────────────────
    function openNewFile() {
      $('nf-name').value = '';
      $('nf-err').textContent = '';
      const nfFolder = $('nf-folder');
      if (nfFolder && window.MdbFoldersUI && typeof window.MdbFoldersUI.populateFolderSelect === 'function') {
        const activeFolder = window.MdbFoldersUI.getActiveFolder(S.typeKey);
        window.MdbFoldersUI.populateFolderSelect(nfFolder, S.folders, S.files, activeFolder);
      }
      const seedWrap = $('nf-badges-seed-wrap');
      if (seedWrap) {
        if (S.typeKey === 'badgebanks') {
          seedWrap.classList.remove('hidden');
          const seedCb = $('nf-seed-default-badges');
          if (seedCb) seedCb.checked = true;
        } else {
          seedWrap.classList.add('hidden');
        }
      }
      const modesSeedWrap = $('nf-modes-seed-wrap');
      if (modesSeedWrap) {
        if (S.typeKey === 'modebanks') {
          modesSeedWrap.classList.remove('hidden');
          const seedCb = $('nf-seed-default-modes');
          if (seedCb) seedCb.checked = true;
        } else {
          modesSeedWrap.classList.add('hidden');
        }
      }
      const rolesSeedWrap = $('nf-roles-seed-wrap');
      if (rolesSeedWrap) {
        if (S.typeKey === 'rolebanks') {
          rolesSeedWrap.classList.remove('hidden');
          const seedCb = $('nf-seed-default-roles');
          if (seedCb) seedCb.checked = true;
        } else {
          rolesSeedWrap.classList.add('hidden');
        }
      }
      $('nf-bg').classList.remove('hidden');
      setTimeout(() => $('nf-name').focus(), 80);
    }
    function closeNF() { $('nf-bg').classList.add('hidden'); }

    async function doCreateFile() {
      let name = $('nf-name').value.trim();
      if (!name) { $('nf-err').textContent = t('mdbErrEnterFileName'); return; }
      if (!name.endsWith('.js')) name += '.js';
      const selectedFolder = String(($('nf-folder') && $('nf-folder').value) || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
      if (selectedFolder && !name.includes('/') && !name.includes('\\')) {
        name = `${selectedFolder}/${name}`;
      }
      name = name.replace(/\\/g, '/');
      const def = getTypeDef(S.typeKey);
      const varName = VAR_NAME_DEFAULTS[S.typeKey] || 'customData';

      let initialRecords = [];
      if (S.typeKey === 'badgebanks') {
        const seedCb = $('nf-seed-default-badges');
        if (seedCb && seedCb.checked && typeof BadgeSets !== 'undefined' && typeof BadgeSets.getDefaultDefs === 'function') {
          initialRecords = BadgeSets.getDefaultDefs(true); // exclude built-ins (+ and -)
        }
      } else if (S.typeKey === 'modebanks') {
        const seedCb = $('nf-seed-default-modes');
        if (seedCb && seedCb.checked) {
          const cfgModes = (typeof window !== 'undefined' && window.CLASS_MANAGEMENT_CONFIG && Array.isArray(window.CLASS_MANAGEMENT_CONFIG.classModes) && window.CLASS_MANAGEMENT_CONFIG.classModes.length > 0)
            ? window.CLASS_MANAGEMENT_CONFIG.classModes
            : null;
          if (cfgModes && typeof ModeSets !== 'undefined' && typeof ModeSets.normalizeDefs === 'function') {
            initialRecords = ModeSets.normalizeDefs(cfgModes);
          } else if (typeof ModeSets !== 'undefined' && typeof ModeSets.getDefaultDefs === 'function') {
            initialRecords = ModeSets.getDefaultDefs();
          }
        }
      } else if (S.typeKey === 'rolebanks') {
        const seedCb = $('nf-seed-default-roles');
        if (seedCb && seedCb.checked) {
          const cfgRoles = (typeof window !== 'undefined' && window.CLASS_MANAGEMENT_CONFIG && Array.isArray(window.CLASS_MANAGEMENT_CONFIG.roleDefinitions) && window.CLASS_MANAGEMENT_CONFIG.roleDefinitions.length > 0)
            ? window.CLASS_MANAGEMENT_CONFIG.roleDefinitions
            : (typeof window !== 'undefined' && Array.isArray(window.ROLE_DEFINITIONS) && window.ROLE_DEFINITIONS.length > 0 ? window.ROLE_DEFINITIONS : null);
          if (cfgRoles && typeof RoleSets !== 'undefined' && typeof RoleSets.normalizeDefs === 'function') {
            initialRecords = RoleSets.normalizeDefs(cfgRoles);
          } else if (typeof RoleSets !== 'undefined' && typeof RoleSets.getDefaultDefs === 'function') {
            initialRecords = RoleSets.getDefaultDefs();
          }
        }
      }

      const result = await Desktop.saveText(def.target, name, buildJsContent(varName, initialRecords, S.typeKey));
      if (!result?.ok) { $('nf-err').textContent = result?.error || t('mdbErrFailedCreate'); return; }
      S.files.push({ name, varName, records: initialRecords, status: 'loaded', size: 0 });
      if (_gsc[S.typeKey]) _gsc[S.typeKey][name] = { records: initialRecords, varName };
      S.counts[S.typeKey] = S.files.length;
      updateSidebarCount(S.typeKey);
      closeNF();
      renderAll();

      broadcastDatabaseChange(S.typeKey, name, 'create');
    }

    // ─────────────────────────────────────────────────────────────────────
    // ADD & DELETE CUSTOM COLUMNS
    // ─────────────────────────────────────────────────────────────────────
    function openAddColumnModal() {
      if (!S.typeKey) {
        showToast(t('mdbSelectType'), true);
        return;
      }
      $('add-col-key').value = '';
      $('add-col-label').value = '';
      $('add-col-type').value = 'string';
      $('add-col-default').value = '';
      $('add-col-err').textContent = '';
      handleAddColTypeChange();
      $('add-col-bg').classList.remove('hidden');
      setTimeout(() => $('add-col-key').focus(), 80);
    }

    function closeAddColumnModal() {
      $('add-col-bg').classList.add('hidden');
    }

    function handleAddColTypeChange() {
      const type = $('add-col-type').value;
      const defInput = $('add-col-default');
      if (type === 'boolean') {
        defInput.placeholder = 'true or false';
      } else if (type === 'number') {
        defInput.placeholder = 'e.g. 0 or 1';
      } else if (type === 'array') {
        defInput.placeholder = 'tag1, tag2';
      } else if (type === 'color') {
        defInput.placeholder = 'e.g. #16a34a';
      } else {
        defInput.placeholder = 'Optional default value';
      }
    }

    async function submitAddColumn() {
      let rawKey = $('add-col-key').value.trim();
      let label = $('add-col-label').value.trim();
      const typeVal = $('add-col-type').value;
      const defValRaw = $('add-col-default').value.trim();
      const scope = $('add-col-scope').value;
      const errEl = $('add-col-err');

      if (!rawKey) {
        errEl.textContent = t('mdbErrColKeyInvalid');
        return;
      }

      // Convert to valid JS property key
      const cleanKey = rawKey.replace(/[\s-]+/g, '_').replace(/[^\w$]/g, '');
      if (!cleanKey || cleanKey.startsWith('_')) {
        errEl.textContent = t('mdbErrColKeyInvalid');
        return;
      }

      if (S.schema.some(f => f.key.toLowerCase() === cleanKey.toLowerCase())) {
        errEl.textContent = t('mdbErrColKeyExists');
        return;
      }

      const isLong = typeVal === 'isLong';
      const isColor = typeVal === 'color';
      const type = isLong ? 'string' : (isColor ? 'color' : typeVal);
      const longArray = type === 'array';

      let defaultValue = '';
      if (type === 'number') {
        defaultValue = defValRaw !== '' ? (Number(defValRaw) || 0) : null;
      } else if (type === 'boolean') {
        defaultValue = defValRaw.toLowerCase() === 'true' || defValRaw === '1';
      } else if (type === 'array') {
        defaultValue = defValRaw ? defValRaw.split(',').map(s => s.trim()).filter(Boolean) : [];
      } else if (type === 'color') {
        defaultValue = isValidHexColor(defValRaw) ? defValRaw : (defValRaw || '#16a34a');
      } else {
        defaultValue = defValRaw || '';
      }

      // 1. Save to custom column definitions in localStorage
      const customCols = getCustomColumns(S.typeKey);
      customCols.push({
        key: cleanKey,
        label: label || cap(cleanKey),
        type,
        isLong,
        longArray,
        defaultValue,
        isCustom: true
      });
      saveCustomColumns(S.typeKey, customCols);

      // 2. Update files and save to disk
      const srcMulti = S.filters['_srcMulti'];
      const filesToUpdate = scope === 'current' && srcMulti instanceof Set && srcMulti.size > 0
        ? S.files.filter(f => srcMulti.has(f.name) && f.status === 'loaded')
        : S.files.filter(f => f.status === 'loaded');

      for (const file of filesToUpdate) {
        for (const rec of file.records) {
          if (rec && typeof rec === 'object' && !(cleanKey in rec)) {
            rec[cleanKey] = Array.isArray(defaultValue) ? [...defaultValue] : defaultValue;
          }
        }
        const fi = S.files.indexOf(file);
        if (fi !== -1) {
          await saveFile(fi);
        }
      }

      closeAddColumnModal();
      showToast(tFmt('mdbColAddedSuccess', { name: label || cleanKey }));

      // 3. Refresh schema and re-render
      S.schema = buildSchema(getAllRecords());
      renderAll();
    }

    async function deleteCustomColumn(key) {
      const msg = tFmt('mdbConfirmDeleteColumn', { key });
      if (!await showConfirm(msg)) return;

      // 1. Remove from localStorage
      let customCols = getCustomColumns(S.typeKey);
      customCols = customCols.filter(c => c.key !== key);
      saveCustomColumns(S.typeKey, customCols);

      // 2. Remove from column widths
      resetColumnWidth(S.typeKey, key);

      // 3. Remove from records and save
      const loadedFiles = S.files.filter(f => f.status === 'loaded');
      for (const file of loadedFiles) {
        let touched = false;
        for (const rec of file.records) {
          if (rec && typeof rec === 'object' && key in rec) {
            delete rec[key];
            touched = true;
          }
        }
        if (touched) {
          const fi = S.files.indexOf(file);
          if (fi !== -1) {
            await saveFile(fi);
          }
        }
      }

      showToast(tFmt('mdbColumnDeletedSuccess', { key }));
      S.schema = buildSchema(getAllRecords());
      renderAll();
    }

    async function renameColumn(oldKey) {
      if (!S.typeKey || !oldKey) return;
      const customCols = getCustomColumns(S.typeKey);
      const customDef = customCols.find(c => c.key === oldKey);
      const rawInput = await showPrompt(tFmt('mdbPromptRenameColumn', { key: oldKey }), oldKey);
      if (rawInput === null) return;
      const trimmed = String(rawInput).trim();
      if (!trimmed) {
        showToast(t('mdbErrColKeyInvalid'), true);
        return;
      }

      const cleanKey = trimmed.replace(/[\s-]+/g, '_').replace(/[^\w$]/g, '');
      if (!cleanKey || cleanKey.startsWith('_')) {
        showToast(t('mdbErrColKeyInvalid'), true);
        return;
      }

      if (cleanKey === oldKey) {
        if (customDef && trimmed !== (customDef.label || '')) {
          customDef.label = trimmed;
          saveCustomColumns(S.typeKey, customCols);
          S._lastTheadSignature = '';
          S.schema = buildSchema(getAllRecords());
          renderAll();
          showToast(tFmt('mdbColumnRenamedSuccess', { oldKey, newKey: trimmed }));
        }
        return;
      }

      if (S.schema.some(f => f.key.toLowerCase() === cleanKey.toLowerCase())) {
        showToast(t('mdbErrColKeyExists'), true);
        return;
      }

      // 1. Update custom column metadata if present
      if (customDef) {
        customDef.key = cleanKey;
        customDef.label = trimmed !== cleanKey ? trimmed : cap(cleanKey);
        saveCustomColumns(S.typeKey, customCols);
      }

      // 2. Migrate column width preference
      const widths = getColumnWidths(S.typeKey);
      if (widths[oldKey] !== undefined) {
        widths[cleanKey] = widths[oldKey];
        delete widths[oldKey];
        try {
          localStorage.setItem(`mdb_col_widths_v1_${S.typeKey}`, JSON.stringify(widths));
        } catch (_) {}
      }

      // 3. Migrate active sort & filter state
      if (S.sortField === oldKey) S.sortField = cleanKey;
      if (S.filters && Object.prototype.hasOwnProperty.call(S.filters, oldKey)) {
        S.filters[cleanKey] = S.filters[oldKey];
        delete S.filters[oldKey];
      }

      // 4. Rename key in all loaded records (preserving key order) and save to disk
      const loadedFiles = S.files.filter(f => f.status === 'loaded');
      for (const file of loadedFiles) {
        let touched = false;
        for (const rec of file.records) {
          if (rec && typeof rec === 'object' && Object.prototype.hasOwnProperty.call(rec, oldKey)) {
            const entries = Object.entries(rec);
            for (const k of Object.keys(rec)) delete rec[k];
            for (const [k, v] of entries) {
              rec[k === oldKey ? cleanKey : k] = v;
            }
            touched = true;
          }
        }
        if (touched) {
          const fi = S.files.indexOf(file);
          if (fi !== -1) {
            await saveFile(fi);
          }
        }
      }

      showToast(tFmt('mdbColumnRenamedSuccess', { oldKey, newKey: cleanKey }));
      S._lastTheadSignature = '';
      S.schema = buildSchema(getAllRecords());
      renderAll();
    }

    // ─────────────────────────────────────────────────────────────────────
    // DOWNLOAD
    // ─────────────────────────────────────────────────────────────────────
    async function downloadFile(fi) {
      const file = S.files[fi];
      const content = buildJsContent(file.varName, file.records, S.typeKey);
      if (typeof Desktop !== 'undefined' && Desktop.isElectron()) {
        try {
          const res = await Desktop.saveToDisk({
            title: (t('mdbTitleDownload') || 'Export') + ' ' + file.name,
            defaultPath: file.name,
            filters: [
              { name: 'JavaScript Files', extensions: ['js'] },
              { name: 'All Files', extensions: ['*'] }
            ],
            content: content,
            encoding: 'utf8'
          });
          if (res && res.ok) {
            showToast(t('mdbDownloadSuccess') || 'Database file exported successfully.');
            if (window.showExportSuccessPopup && res.path) {
              showExportSuccessPopup(res.path, res.name || file.name);
            }
          } else if (res && !res.ok && !res.canceled) {
            showToast(' ' + (t('mdbErrSaveFailed') || 'Could not save file: ') + (res.error || 'unknown error'), true);
          }
        } catch (err) {
          showToast(' ' + (t('mdbErrSaveFailed') || 'Could not save file: ') + (err && err.message ? err.message : String(err)), true);
        }
      } else {
        const blob = new Blob([content], { type: 'text/javascript' });
        const url = URL.createObjectURL(blob);
        const a = Object.assign(document.createElement('a'), { href: url, download: file.name });
        a.click();
        URL.revokeObjectURL(url);
        showToast(t('mdbDownloadSuccess') || 'Database file exported successfully.');
      }
    }

    // ─────────────────────────────────────────────────────────────────────
    // DELETE DATABASE FILE
    // ─────────────────────────────────────────────────────────────────────
    async function deleteDBFile(fi) {
      const file = S.files[fi];
      if (!file) return;
      if (S.typeKey === 'criteria' && file.name === 'correction-criteria.js') {
        showToast('Default correction-criteria.js cannot be deleted.', true);
        return;
      }
      if (S.typeKey === 'scales' && file.name === 'grade-scale-models.js') {
        showToast('Default grade-scale-models.js cannot be deleted.', true);
        return;
      }
      if (S.typeKey === 'chips' && file.name === 'correction-criteria.js') {
        showToast('Default correction-criteria.js cannot be deleted.', true);
        return;
      }
      if (!await showConfirm(tFmt('mdbConfirmDeleteFile', { name: file.name }))) return;

      if (typeof Desktop !== 'undefined' && Desktop.isElectron()) {
        const def = getTypeDef(S.typeKey);
        const result = await Desktop.deleteFile(def.target, file.name);
        if (!result?.ok) { showToast(t('mdbErrDeleteFailed') + (result?.error || ''), true); return; }
      }

      // Remove from session state and caches
      if (window.MdbCatalogMeta) window.MdbCatalogMeta.deleteFileMeta(S.typeKey, file.name);
      S.files.splice(fi, 1);
      delete typeCache[S.typeKey];
      if (_gsc[S.typeKey]) delete _gsc[S.typeKey][file.name];
      if (S.filters['_srcMulti'] instanceof Set) S.filters['_srcMulti'].delete(file.name);
      S.batchSel = new Set([...S.batchSel].filter(k => !k.startsWith(`${fi}:`)));
      S.counts[S.typeKey] = S.files.length;
      updateSidebarCount(S.typeKey);
      S.schema = buildSchema(getAllRecords());
      renderAll();

      broadcastDatabaseChange(S.typeKey, file.name, 'delete');
    }

    // ─────────────────────────────────────────────────────────────────────
    // RENAME DATABASE FILE
    // ─────────────────────────────────────────────────────────────────────
    async function renameDBFile(fi) {
      const file = S.files[fi];
      if (!file) return;
      if (S.typeKey === 'criteria' && file.name === 'correction-criteria.js') {
        showToast(t('mdbErrDefaultCannotRename') || 'Default correction-criteria.js cannot be renamed.', true);
        return;
      }
      if (S.typeKey === 'scales' && file.name === 'grade-scale-models.js') {
        showToast(t('mdbErrDefaultCannotRename') || 'Default grade-scale-models.js cannot be renamed.', true);
        return;
      }
      if (S.typeKey === 'chips' && file.name === 'correction-criteria.js') {
        showToast(t('mdbErrDefaultCannotRename') || 'Default correction-criteria.js cannot be renamed.', true);
        return;
      }

      const slashIdx = file.name.lastIndexOf('/');
      const parentDir = slashIdx !== -1 ? file.name.slice(0, slashIdx) : '';
      const oldBaseName = slashIdx !== -1 ? file.name.slice(slashIdx + 1) : file.name;

      const rawInput = await showPrompt(
        tFmt('mdbPromptRenameFile', { name: oldBaseName }) || `Rename "${oldBaseName}" to:`,
        oldBaseName
      );
      if (rawInput === null) return;
      let newBase = String(rawInput).trim().replace(/[\\/]/g, '-');
      if (!newBase) return;

      const oldExtMatch = oldBaseName.match(/\.(js|json)$/i);
      if (oldExtMatch && !/\.(js|json)$/i.test(newBase)) {
        newBase += oldExtMatch[0].toLowerCase();
      }
      let newName = parentDir ? `${parentDir}/${newBase}` : newBase;
      if (newName === file.name) return;

      const conflict = S.files.some((f, idx) => idx !== fi && f.name.toLowerCase() === newName.toLowerCase());
      if (conflict) {
        showToast(t('mdbErrRenameExists') || 'A file with that name already exists.', true);
        return;
      }

      const oldName = file.name;
      if (typeof Desktop !== 'undefined' && Desktop.isElectron() && typeof Desktop.renameFile === 'function') {
        try {
          const def = getTypeDef(S.typeKey);
          const result = await Desktop.renameFile(def.target, oldName, newName);
          if (result && result.ok === false) {
            showToast((t('mdbErrRenameFailed') || 'Rename failed: ') + (result.error || ''), true);
            return;
          }
          if (result && result.filename) newName = result.filename;
        } catch (err) {
          showToast((t('mdbErrRenameFailed') || 'Rename failed: ') + (err && err.message ? err.message : String(err)), true);
          return;
        }
      }

      file.name = newName;
      if (window.MdbCatalogMeta) window.MdbCatalogMeta.renameFileMeta(S.typeKey, oldName, newName);
      delete typeCache[S.typeKey];
      if (_gsc[S.typeKey] && Object.prototype.hasOwnProperty.call(_gsc[S.typeKey], oldName)) {
        _gsc[S.typeKey][newName] = _gsc[S.typeKey][oldName];
        delete _gsc[S.typeKey][oldName];
      }
      if (S.filters['_srcMulti'] instanceof Set && S.filters['_srcMulti'].has(oldName)) {
        S.filters['_srcMulti'].delete(oldName);
        S.filters['_srcMulti'].add(newName);
      }
      if (S.activeFile === oldName) S.activeFile = newName;

      renderFilePills();
      renderFilterBar();
      renderTable();

      broadcastDatabaseChange(S.typeKey, newName, 'rename');
      showToast(tFmt('mdbToastRenamedFile', { name: newName }) || `Renamed to ${newName}`);
    }

    // ─────────────────────────────────────────────────────────────────────
    // LIVE REFRESH / EXTERNAL DATA SYNC
    // ─────────────────────────────────────────────────────────────────────
    async function mdbRefreshDatabaseType(typeKey, opts = {}) {
      const def = getTypeDef(typeKey);
      if (!def) return;
      delete typeCache[typeKey];
      delete _gsc[typeKey];

      if (typeof Desktop === 'undefined' || !Desktop.isElectron()) return;

      if (S.typeKey !== typeKey) {
        if (opts.switchToType) {
          await selectType(typeKey);
          if (opts.activateFilename && S.files.some(f => f.name === opts.activateFilename)) {
            await toggleSource(opts.activateFilename);
          }
          return;
        }
        try {
          const listResult = await Desktop.listFiles(def.target, { extensions: ['.js'] });
          const listEntries = _normalizeFileList(listResult);
          S.counts[typeKey] = listEntries.length;
          updateSidebarCount(typeKey);
        } catch (_) {}
        return;
      }

      const prevSelected = (S.filters['_srcMulti'] instanceof Set)
        ? new Set(S.filters['_srcMulti'])
        : new Set();
      if (opts.activateFilename) {
        prevSelected.add(opts.activateFilename);
      }

      const listResult = await Desktop.listFiles(def.target, { extensions: ['.js'] });
      const listEntries = _normalizeFileList(listResult);
      S.files = listEntries.map(fi => {
        const name = typeof fi === 'string' ? fi : fi.filename;
        const size = (typeof fi === 'object' && fi) ? (fi.size || 0) : 0;
        return { name, varName: null, records: [], status: 'pending', size };
      });
      S.counts[typeKey] = S.files.length;
      updateSidebarCount(typeKey);

      const nextSelected = new Set();
      prevSelected.forEach(name => {
        if (S.files.some(f => f.name === name)) nextSelected.add(name);
      });
      S.filters['_srcMulti'] = nextSelected;

      const toLoad = [];
      S.files.forEach((f, idx) => {
        if (nextSelected.has(f.name)) toLoad.push(loadFileContent(idx, def));
      });
      if (toLoad.length) await Promise.all(toLoad);

      S.schema = buildSchema(getAllRecords());
      renderFilePills();
      renderFilterBar();
      renderTable();
      updateCount(getDisplayRecords().length);
    }
    window.mdbRefreshDatabaseType = mdbRefreshDatabaseType;

    function initDataChangedSync() {
      if (window._mdbDataSyncInit) return;
      window._mdbDataSyncInit = true;
      if (typeof Desktop === 'undefined' || typeof Desktop.onDataChanged !== 'function') return;
      const timers = {};
      Desktop.onDataChanged((payload) => {
        if (!payload || !payload.target) return;
        const def = TYPE_DEFS.find(d => d.target === payload.target);
        if (!def) return;
        if (timers[def.key]) clearTimeout(timers[def.key]);
        timers[def.key] = setTimeout(() => {
          delete timers[def.key];
          const shouldActivate = S.typeKey === def.key && payload.filename && payload.action !== 'delete-file';
          mdbRefreshDatabaseType(def.key, {
            switchToType: false,
            activateFilename: shouldActivate ? payload.filename : undefined
          }).catch(() => {});
        }, 180);
      });
    }

    // ─────────────────────────────────────────────────────────────────────
    // MERGE FILES (delegates to MdbListMergeModal + MdbListMergeAnalyzer)
    // ─────────────────────────────────────────────────────────────────────
    function openMerge() {
      if (window.MdbListMergeModal && typeof window.MdbListMergeModal.open === 'function') {
        window.MdbListMergeModal.open();
      }
    }

    function closeMerge() {
      if (window.MdbListMergeModal && typeof window.MdbListMergeModal.close === 'function') {
        window.MdbListMergeModal.close();
      } else {
        $('merge-bg').classList.add('hidden');
      }
    }

    async function commitMergeResult(payload) {
      const { isNew, targetFi, targetName, targetVarName, combined, loadedFiles, deleteSourceFiles } = payload || {};
      const def = getTypeDef(S.typeKey);

      if (typeof Desktop !== 'undefined' && Desktop.isElectron()) {
        const saveResult = await Desktop.saveText(def.target, targetName, buildJsContent(targetVarName, combined, S.typeKey));
        if (!saveResult?.ok) {
          return { ok: false, error: t('mdbErrMergeSaveFailed') + (saveResult?.error || '') };
        }

        if (deleteSourceFiles) {
          const toDelete = isNew ? loadedFiles : loadedFiles.filter(f => S.files.indexOf(f) !== targetFi);
          for (const f of toDelete) {
            await Desktop.deleteFile(def.target, f.name);
          }
        }
      }

      const mergedFile = { name: targetName, varName: targetVarName, records: combined, status: 'loaded' };
      if (deleteSourceFiles) {
        const surviving = S.files.filter(f => !loadedFiles.includes(f) || (f === S.files[targetFi] && !isNew));
        S.files = [mergedFile, ...surviving.filter(f => f !== S.files[targetFi])];
      } else if (isNew) {
        S.files = [mergedFile, ...S.files];
      } else if (S.files[targetFi]) {
        S.files[targetFi] = mergedFile;
      }

      if (S.filters['_srcMulti'] instanceof Set) S.filters['_srcMulti'].clear();
      S.batchSel = new Set();
      S.schema = buildSchema(getAllRecords());
      S.counts[S.typeKey] = S.files.length;
      updateSidebarCount(S.typeKey);
      delete typeCache[S.typeKey];
      delete _gsc[S.typeKey];
      renderAll();
      broadcastDatabaseChange(S.typeKey, targetName, 'merge');
      return { ok: true };
    }

    function broadcastDatabaseChange(typeKey, filename, action) {
      if ((action === 'create' || action === 'merge') && window.MdbDatabaseVerifier && typeof window.MdbDatabaseVerifier.verifyFileImport === 'function') {
        const fObj = Array.isArray(S.files) ? S.files.find(f => f && f.name === filename) : null;
        if (fObj && Array.isArray(fObj.records) && fObj.records.length) {
          window.MdbDatabaseVerifier.verifyFileImport(fObj.records, typeKey, filename, {
            varName: fObj.varName || null,
            source: 'import'
          }).then(function (vres) {
            if (vres && vres.added > 0) {
              showToast(t('mdbDbvFoundOnImport', 'Import check recorded {n} issue(s).').replace('{n}', String(vres.added)), true);
            }
          }).catch(() => {});
        }
      }
      if (typeof BroadcastChannel === 'undefined') return;
      const ts = Date.now();
      const post = (channelName, payload) => {
        try {
          const ch = new BroadcastChannel(channelName);
          ch.postMessage(payload);
          ch.close();
        } catch (_) {}
      };
      if (typeKey === 'competences' || typeKey === 'descriptors') {
        post('cmt-competences', { type: 'competences-updated', filename, action, timestamp: ts });
      } else if (typeKey === 'phases') {
        post('cmt-phases', { type: 'phases-updated', filename, action, timestamp: ts });
      } else if (typeKey === 'criteria') {
        post('cmt-criteria', { type: 'criteria-updated', filename, action, timestamp: ts });
      } else if (typeKey === 'scales') {
        post('cmt-scales', { type: 'scales-updated', filename, action, timestamp: ts });
        post('cmt-criteria', { type: 'scales-updated', filename, action, timestamp: ts });
      } else if (typeKey === 'chips') {
        post('cmt-chips', { type: 'chips-updated', filename, action, timestamp: ts });
        post('cmt-criteria', { type: 'chips-updated', filename, action, timestamp: ts });
      } else if (typeKey === 'badgebanks') {
        if (typeof BadgeSets !== 'undefined' && typeof BadgeSets.clearCache === 'function' && filename) {
          BadgeSets.clearCache(filename.replace(/\.(js|json)$/i, ''));
        }
        post('cmt-badgebanks', { type: 'badgebanks-updated', filename, action, timestamp: ts });
      } else if (typeKey === 'modebanks') {
        if (typeof ModeSets !== 'undefined' && typeof ModeSets.clearCache === 'function' && filename) {
          ModeSets.clearCache(filename.replace(/\.(js|json)$/i, ''));
        }
        post('cmt-modebanks', { type: 'modebanks-updated', filename, action, timestamp: ts });
      } else if (typeKey === 'rolebanks') {
        if (typeof RoleSets !== 'undefined' && typeof RoleSets.clearCache === 'function' && filename) {
          RoleSets.clearCache(filename.replace(/\.(js|json)$/i, ''));
        }
        post('cmt-rolebanks', { type: 'rolebanks-updated', filename, action, timestamp: ts });
      } else if (typeKey === 'wordbanks') {
        post('cmt-wordbanks', { type: 'wordbanks-updated', filename, action, timestamp: ts });
      }
      post('cmt-databases', { type: 'database-updated', typeKey, filename, action, timestamp: ts });
    }

    // ─────────────────────────────────────────────────────────────────────
    // PERSIST
    // ─────────────────────────────────────────────────────────────────────
    async function saveFile(fi) {
      const file = S.files[fi];
      const def = getTypeDef(S.typeKey);
      const savedAt = Date.now();
      let result = null;

      if (S.typeKey === 'criteria' && file.name === 'correction-criteria.js') {
        let chips = [];
        let scoringDecisions = [];
        try {
          const rawRes = await Desktop.readText('user', 'correction-criteria.js');
          if (rawRes && rawRes.ok) {
            const fnChips = new Function(rawRes.content + '\n;try{return typeof OBSERVATION_CHECKLIST_GROUPS !== "undefined" ? OBSERVATION_CHECKLIST_GROUPS : [];}catch(e){return [];}');
            chips = fnChips() || [];
            const fnDecs = new Function(rawRes.content + '\n;try{return (typeof SCORING_DECISIONS !== "undefined" && Array.isArray(SCORING_DECISIONS)) ? SCORING_DECISIONS : [];}catch(e){return [];}');
            scoringDecisions = fnDecs() || [];
          }
        } catch (_) {}
        if (!chips.length) {
          try {
            const ls = localStorage.getItem('gradeSheetPersonalisedChips.v1');
            if (ls) chips = JSON.parse(ls);
          } catch (_) {}
        }
        if (!scoringDecisions.length) {
          try {
            const ls = localStorage.getItem('gradeSheetReferenceScoringDecisions.v1');
            if (ls) scoringDecisions = JSON.parse(ls);
          } catch (_) {}
        }
        if (Array.isArray(file.records)) {
          for (const crit of file.records) {
            if (crit && crit.name && Array.isArray(crit.scoringDecisions)) {
              for (const dec of crit.scoringDecisions) {
                let entry = scoringDecisions.find(e => 
                  String(e.classTitle || '').trim().toLowerCase() === String(dec.classTitle || '').trim().toLowerCase() &&
                  String(e.testName || '').trim().toLowerCase() === String(dec.testName || '').trim().toLowerCase()
                );
                if (!entry) {
                  entry = {
                    classTitle: dec.classTitle || '',
                    testName: dec.testName || '',
                    year: dec.year || '',
                    semester: dec.semester || '',
                    testDate: dec.testDate || '',
                    criteriaDecisions: {}
                  };
                  scoringDecisions.push(entry);
                }
                if (!entry.criteriaDecisions) entry.criteriaDecisions = {};
                if (Array.isArray(dec.rules)) {
                  entry.criteriaDecisions[crit.name] = [...dec.rules];
                }
              }
            }
          }
        }
        const content = `const XLSM_CRITERIA = ${serializeDatabaseRecords(file.records)};\n` +
          `const OBSERVATION_CHECKLIST_GROUPS = ${serializeDatabaseRecords(chips)};\n` +
          `const SCORING_DECISIONS = ${serializeDatabaseRecords(scoringDecisions)};\n`;
        result = await Desktop.saveText('user', 'correction-criteria.js', content);
        try {
          localStorage.setItem('gradeSheetReferenceCriteria.v1', serializeDatabaseRecords(file.records));
          localStorage.setItem('gradeSheetReferenceScoringDecisions.v1', serializeDatabaseRecords(scoringDecisions));
        } catch (_) {}
      } else if (S.typeKey === 'scales' && file.name === 'grade-scale-models.js') {
        const content = `// XLSM_SCALE_MODELS\nconst XLSM_SCALE_MODELS = ${serializeDatabaseRecords(file.records)};\n`;
        result = await Desktop.saveText('user', 'grade-scale-models.js', content);
        try {
          localStorage.setItem('gradeSheetScaleModels.v1', serializeDatabaseRecords(file.records));
        } catch (_) {}
      } else if (S.typeKey === 'chips' && file.name === 'correction-criteria.js') {
        let criteria = [];
        let scoringDecisions = [];
        try {
          const rawRes = await Desktop.readText('user', 'correction-criteria.js');
          if (rawRes && rawRes.ok) {
            const fnCrit = new Function(rawRes.content + '\n;try{return typeof XLSM_CRITERIA !== "undefined" ? XLSM_CRITERIA : [];}catch(e){return [];}');
            criteria = fnCrit() || [];
            const fnDecs = new Function(rawRes.content + '\n;try{return (typeof SCORING_DECISIONS !== "undefined" && Array.isArray(SCORING_DECISIONS)) ? SCORING_DECISIONS : [];}catch(e){return [];}');
            scoringDecisions = fnDecs() || [];
          }
        } catch (_) {}
        if (!criteria.length) {
          try {
            const ls = localStorage.getItem('gradeSheetReferenceCriteria.v1');
            if (ls) criteria = JSON.parse(ls);
          } catch (_) {}
        }
        if (!scoringDecisions.length) {
          try {
            const ls = localStorage.getItem('gradeSheetReferenceScoringDecisions.v1');
            if (ls) scoringDecisions = JSON.parse(ls);
          } catch (_) {}
        }
        const content = `const XLSM_CRITERIA = ${serializeDatabaseRecords(criteria)};\n` +
          `const OBSERVATION_CHECKLIST_GROUPS = ${serializeDatabaseRecords(file.records)};\n` +
          `const SCORING_DECISIONS = ${serializeDatabaseRecords(scoringDecisions)};\n`;
        result = await Desktop.saveText('user', 'correction-criteria.js', content);
        try {
          localStorage.setItem('gradeSheetPersonalisedChips.v1', serializeDatabaseRecords(file.records));
          localStorage.setItem('gradeSheetReferenceScoringDecisions.v1', serializeDatabaseRecords(scoringDecisions));
        } catch (_) {}
      } else {
        result = await Desktop.saveText(def.target, file.name, buildJsContent(file.varName, file.records, S.typeKey, savedAt));
      }

      if (!result?.ok) { showToast(t('mdbErrSaveFailed') + (result?.error || ''), true); return false; }
      file.mtimeMs = Number(result.mtimeMs) || savedAt;
      if (_gsc[S.typeKey]) _gsc[S.typeKey][file.name] = { records: file.records.slice(), varName: file.varName, mtimeMs: file.mtimeMs };
      try {
        const pillEl = document.querySelector(`.file-pill[data-mdb-fi="${fi}"]`);
        if (pillEl) {
          const full = formatFileMtimeFull(file.mtimeMs);
          if (full) pillEl.setAttribute('title', `${t('mdbLastModified', 'Last modified')}: ${full}`);
          const shortTxt = formatFileMtime(file.mtimeMs);
          let mtEl = pillEl.querySelector('.pill-mtime');
          if (!mtEl && shortTxt) {
            mtEl = document.createElement('span');
            mtEl.className = 'pill-mtime';
            const cntEl = pillEl.querySelector('.pill-cnt');
            if (cntEl && cntEl.nextSibling) pillEl.insertBefore(mtEl, cntEl.nextSibling);
            else pillEl.appendChild(mtEl);
          }
          if (mtEl) mtEl.textContent = shortTxt;
        }
      } catch (_) {}

      if (S.typeKey === 'competences' || S.typeKey === 'descriptors') {
        try {
          localStorage.setItem('cmt-lesson-competences', JSON.stringify(file.records));
          localStorage.setItem('cmt-lesson-descriptors', JSON.stringify(file.records));
          if (window.Desktop && Desktop.isElectron() && typeof Desktop.saveText === 'function') {
            await Desktop.saveText('user', 'lesson-competences.json', JSON.stringify(file.records, null, 2));
          }
        } catch (_) {}
      } else if (S.typeKey === 'phases') {
        try {
          localStorage.setItem('cmt-lesson-phases', JSON.stringify(file.records));
          if (window.Desktop && Desktop.isElectron() && typeof Desktop.saveText === 'function') {
            await Desktop.saveText('user', 'lesson-phases.json', JSON.stringify(file.records, null, 2));
          }
        } catch (_) {}
      }
      broadcastDatabaseChange(S.typeKey, file.name, 'save');
      return true;
    }

    // ─────────────────────────────────────────────────────────────────────
    // AI PROMPT
    // ─────────────────────────────────────────────────────────────────────
    const AI_PROMPTS = {
      wordbanks: `Generate a JSON array of vocabulary entries for: [PASTE WORDS HERE].
Return ONLY a valid JSON array (no markdown, no extra text).

Format:
[
  {
    "w": "resilient",
    "ipa": "rɪˈzɪl.i.ənt",
    "pos": "adjective",
    "lvl": "B2",
    "thm": "Character",
    "en": "resilient",
    "fr": "résilient",
    "de": "belastbar",
    "it": "resiliente",
    "def": "Able to recover quickly from difficulties.",
    "ex": "After every setback, she bounced back stronger than before.",
    "ety": "From Latin resilire (to rebound).",
    "syn": ["tough", "adaptable"],
    "ant": ["fragile"],
    "frm": ["resilience", "resiliently"],
    "hyper": ["trait", "quality"],
    "hypo": [],
    "kw": ["character", "psychology"]
  }
]

Rules:
- British spelling.
- "lvl": A1, A2, B1, B2, C1, or C2.
- "pos": lowercase (noun, verb, adjective, adverb, etc.).
- "ex": one natural context sentence using the target word.
- "hyper": broader categories; "hypo": narrower examples.
- Omit unknown/empty fields or use "" / [].`,

      quotebanks: `Generate JSON for literary quote entries.
Return ONLY valid JSON (array of objects), no markdown.

Format:
[
  {
    "quote": "The only way to do great work is to love what you do.",
    "author": "Steve Jobs",
    "theme": "Passion",
    "explanation": "Great outcomes usually come from meaningful effort.",
    "keywords": ["work", "passion", "motivation"]
  }
]

Rules:
- "quote" and "author" are required.
- "keywords" must be an array of short strings.
- No extra keys unless clearly useful.
- No markdown or commentary.`,

      dictations: `Generate JSON for dictation entries.
Return ONLY valid JSON (array of objects), no markdown.

Format:
[
  {
    "id": "d11",
    "title": "Sample dictation",
    "level": "B1",
    "theme": "History",
    "text": "Long dictation paragraph..."
  }
]

Rules:
- "title" and "text" are required.
- Keep "id" unique.
- No markdown or commentary.`,

      gapfillbanks: `Generate JSON for gap-fill exercises.
Return ONLY valid JSON (array of objects), no markdown.

Format:
[
  {
    "sentence": "She has been working here since 2019.",
    "removedWord": "has been working",
    "acceptedAnswers": ["has worked"],
    "infinitive": "work",
    "grammarType": "Present Perfect Continuous",
    "level": "b2"
  }
]

Rules:
- "sentence" and "removedWord" are required.
- "removedWord" must appear exactly in the sentence.
- "acceptedAnswers" is an optional array of other valid answers for the same gap.
- "level" should be lowercase: a1, a2, b1, b2, c1, c2.
- No markdown or explanation text.`,

      errorbanks: `Generate JSON for grammar error pairs.
Return ONLY valid JSON (array of objects), no markdown.

Format:
[
  {
    "correct": "She goes to school every day.",
    "erroneous": "She go to school every day.",
    "explanation": "Third-person singular needs goes.",
    "category": "Common Mistake"
  }
]

Rules:
- "correct", "erroneous", and "explanation" are required.
- Keep explanations concise and pedagogical.
- "category" is optional but recommended.
- No markdown or commentary.`,

      sentencebanks: `Generate JSON for order-sentences entries.
Return ONLY valid JSON (array of objects), no markdown.

Format:
[
  {
    "title": "title9",
    "part1": "First part",
    "part2": "Second part",
    "part3": "Third part",
    "part4": null,
    "part5": null,
    "part6": null,
    "part7": null,
    "part8": null
  }
]

Rules:
- "title" required.
- At least part1 and part2 should be present.
- No markdown or commentary.`,

      storybanks: `Generate JSON for choose-your-story entries.
Return ONLY valid JSON (array of objects), no markdown.

Format:
[
  {
    "id": "story-example",
    "title": "Example Story",
    "theme": "Work",
    "level": "B2",
    "coverEmoji": "",
    "synopsis": "...",
    "stages": {
      "start": {
        "id": "start",
        "passage": "...",
        "choices": [{ "text": "Next", "next": "end" }]
      },
      "end": {
        "id": "end",
        "passage": "...",
        "choices": [],
        "isEnding": true
      }
    }
  }
]

Rules:
- "title" and "stages" are required.
- Stages must be an object keyed by stage id.
- No markdown or explanation text.`,

      quizzes: `Generate JSON for quiz items.
Return ONLY valid JSON (array of objects), no markdown.

Format:
[
  {
    "question": "Which sentence is correct?",
    "answer 1": "She go to school every day.",
    "answer 2": "She goes to school every day.",
    "answer 3": "She going to school every day.",
    "answer 4": "She gone to school every day.",
    "correctAnswer": "She goes to school every day.",
    "theme": "Grammar",
    "keyword": "present simple"
  }
]

Rules:
- Include all keys exactly as shown.
- "correctAnswer" must match one of the 4 answer strings exactly.
- Include "theme" and "keyword" whenever they are known; use an empty string if not.
- No markdown or explanation text.`,

      phases: `Generate JSON for pedagogical lesson phases and learning activities.
Return ONLY valid JSON (array of objects), no markdown.

Format:
[
  {
    "id": "phase-think-pair-share",
    "title": "Think-Pair-Share Discussion",
    "duration": 10,
    "activityTypeId": "discussion",
    "interactionTypeId": "pairs",
    "category": "Collaborative",
    "objective": "Articulate and refine thoughts with a partner before sharing with the class.",
    "teacherAction": "Pose thought-provoking open question; time the 1-minute silent think, 3-minute pair exchange, then facilitate debrief.",
    "studentAction": "Think independently and jot notes, then turn to partner to compare views and synthesize conclusions.",
    "resources": "Whiteboard or prompt slide",
    "tags": ["discussion", "peer-learning", "formative"]
  }
]

Rules:
- "title", "duration" (number in minutes), "activityTypeId", and "interactionTypeId" are recommended.
- "activityTypeId" should be one of: warm_up, direct_instruction, guided_practice, independent_work, group_activity, discussion, assessment, plenary.
- "interactionTypeId" should be one of: whole_class, teacher_led, individual, pairs, small_groups, stations.
- "tags" must be an array of short strings.
- No markdown or explanation text.`,

      scales: `Generate JSON for grading scale model entries.
Return ONLY valid JSON (array of objects), no markdown.

Format:
[
  {
    "key": "standard-1-6",
    "label": "Standard (1 to 6)",
    "minGrade": 1,
    "maxGrade": 6,
    "interval": 0.5,
    "thresholds": {
      "6": 90,
      "5.5": 80,
      "5": 70,
      "4.5": 60,
      "4": 50,
      "3.5": 40,
      "3": 30,
      "2.5": 20,
      "2": 10,
      "1.5": 5,
      "1": 0
    },
    "colors": {
      "6": "#166534",
      "5.5": "#15803d",
      "5": "#22c55e",
      "4.5": "#84cc16",
      "4": "#eab308",
      "3.5": "#f97316",
      "3": "#ef4444",
      "2.5": "#dc2626",
      "2": "#b91c1c",
      "1.5": "#991b1b",
      "1": "#7f1d1d"
    }
  }
]

Rules:
- "key", "label", "minGrade", "maxGrade", "interval", and "thresholds" object with percentage numbers (0 to 100) are required.
- No markdown or explanation text.`,

      chips: `Generate JSON for observation chip categories and tags.
Return ONLY valid JSON (array of objects), no markdown.

Format:
[
  {
    "section": "General Observations",
    "color": "#5b8fcc",
    "type": "Oral Fluency & Participation",
    "items": [
      "Speaks clearly with good volume",
      "Actively contributes to discussions",
      "Uses accurate target vocabulary",
      "Hesitant; needs encouraging prompts",
      "Interrupts peers during speaking turns"
    ]
  },
  {
    "section": "General Observations",
    "color": "#6abf8e",
    "type": "Work Habits & Effort",
    "items": [
      "Stays focused throughout individual tasks",
      "Consistently submits high-quality work",
      "Easily distracted by surroundings",
      "Collaborates effectively in small groups"
    ]
  }
]

Rules:
- Each item must have "section" (string, e.g. "General Observations"), "color" (hex string or ""), "type" (string, category name), and "items" (array of short observation phrases).
- No markdown or explanation text.`,

      criteria: `Generate JSON for assessment criteria and grading rubric descriptors.
Return ONLY valid JSON (array of objects), no markdown.

Format:
[
  {
    "name": "Grammar & Accuracy",
    "minPoints": 0,
    "maxPoints": 6,
    "interval": 0.5,
    "pointCoefficient": 1,
    "grades": ["6", "5.5", "5", "4.5", "4", "3.5", "3", "2.5", "2", "1.5", "1"],
    "comments": {
      "6": "Consistently accurate grammatical structures; errors are extremely rare and non-systematic.",
      "5.5": "High level of grammatical accuracy with only occasional minor slips.",
      "5": "Good grammatical control; errors occur in more complex sentences but do not impede meaning.",
      "4.5": "Generally accurate in standard structures; some noticeable errors in advanced forms.",
      "4": "Sufficient control for basic communication; frequent errors in complex patterns.",
      "3.5": "Noticeable and repetitive errors that occasionally obscure clarity.",
      "3": "Limited grammatical range; basic structural errors regularly impede comprehension.",
      "2.5": "Frequent and severe errors throughout; meaning is frequently obscured.",
      "2": "Pervasive grammatical breakdowns; very little structural control.",
      "1.5": "Isolated words or phrases only; no structural coherence.",
      "1": "No demonstrable grammatical ability."
    },
    "colors": {
      "6": "#166534",
      "5.5": "#15803d",
      "5": "#22c55e",
      "4.5": "#84cc16",
      "4": "#eab308",
      "3.5": "#f97316",
      "3": "#ef4444",
      "2.5": "#dc2626",
      "2": "#b91c1c",
      "1.5": "#991b1b",
      "1": "#7f1d1d"
    },
    "competenceIds": [],
    "scoringDecisions": []
  }
]

Rules:
- "name" is required (string, e.g. "Task Achievement", "Grammar & Accuracy", "Vocabulary & Expression", "Pronunciation & Fluency").
- "minPoints" (number, default 0), "maxPoints" (number, default 6), "interval" (number, default 0.5), and "pointCoefficient" (number, default 1).
- "grades" must be an array of strings listing grade levels in descending order.
- "comments" must map each grade in "grades" to a clear qualitative performance descriptor.
- "colors" must map each grade in "grades" to a hex color code.
- "competenceIds" is an array of linked curriculum competence IDs (e.g. ["LAN-01"]) or empty array [].
- "scoringDecisions" is an array of guidelines or empty array [].
- No markdown or explanation text.`,

      references: `Generate JSON for reference manual entries.
Return ONLY valid JSON (array of objects), no markdown.

Format:
[
  {
    "id": "ref-passive-voice",
    "manualTitle": "English Grammar Reference",
    "topic": "Passive Voice",
    "moduleTitle": "Formation and Usage",
    "typeId": "rule",
    "level": "B1",
    "year": "2026",
    "subDiscipline": "Grammar",
    "content": "Use be + past participle when the focus is on the action rather than the agent."
  }
]

Rules:
- "topic", "moduleTitle", and "content" are required.
- "level" should be a CEFR level (A1-C2) or "".
- No markdown or explanation text.`,

      testbanks: `Generate JSON for test and exercise bank entries.
Return ONLY valid JSON (array of objects), no markdown.

Format:
[
  {
    "id": "ex-reading-1",
    "title": "Renewable Energy Reading Comprehension",
    "type": "reading",
    "subject": "English",
    "instructions": "Read the passage carefully and answer the questions in complete sentences.",
    "points": 10,
    "pointsPerItem": 2,
    "content": {
      "passage": "Solar and wind power have grown rapidly over the past decade...",
      "questions": [
        { "prompt": "What are two advantages mentioned in paragraph 1?", "points": 2 }
      ]
    },
    "markingRubric": [
      "2 pts: Accurate answer in own words",
      "1 pt: Partially accurate or copied verbatim"
    ],
    "answerKey": "1. Lower emissions and decreasing installation costs.",
    "tags": ["reading", "environment", "B1"]
  }
]

Rules:
- "title", "type", "instructions", and "points" are required.
- "type" should be one of: cloze, mcq, reading, writing, speaking, listening, matching, grammar.
- "tags" and "markingRubric" must be arrays.
- No markdown or explanation text.`,

      competences: `Generate JSON for curriculum competence and descriptor entries.
Return ONLY valid JSON (array of objects), no markdown.

Format:
[
  {
    "id": "comp-oc-01",
    "code": "OC.1",
    "title": "Sustained Spoken Interaction",
    "subjectId": "english",
    "category": "Oral Communication",
    "subCategory": "Interaction",
    "yearLevel": "Grade 10",
    "semester": "S1",
    "level": "B1",
    "description": "Can enter unprepared into conversation on topics that are familiar or of personal interest.",
    "detailedDescription": [
      "Maintains interaction with natural turn-taking.",
      "Asks follow-up questions to clarify meaning."
    ],
    "tags": ["speaking", "interaction", "cefr-b1"],
    "linkedCompetenceIds": [],
    "comments": "Assess during pair dialogues and class debates.",
    "sampleTasks": "Role-play a travel booking or debate a school policy."
  }
]

Rules:
- "code", "title", and "description" are required.
- "detailedDescription", "tags", and "linkedCompetenceIds" must be arrays of strings.
- No markdown or explanation text.`,

      badgebanks: `Generate JSON for custom classroom reward/feedback badges.
Return ONLY valid JSON (array of objects), no markdown.

Format:
[
  {
    "icon": "STAR",
    "label": "Great Idea",
    "tone": "positive",
    "meaning": "Shared an insightful contribution during class discussion.",
    "coefficient": 1,
    "scope": "individual",
    "inlineInRoster": false,
    "strikeOnAward": false,
    "hidden": false
  }
]

Rules:
- "icon" (short text/code, max 8 chars), "label", "tone" ("positive" or "negative"), "meaning", "coefficient" (number), and "scope" ("individual", "team", or "both") are required.
- "inlineInRoster", "strikeOnAward", and "hidden" must be booleans.
- No markdown or explanation text.`,

      modebanks: `Generate JSON for classroom working modes.
Return ONLY valid JSON (array of objects), no markdown.

Format:
[
  {
    "icon": "Q",
    "name": "Silent Reading",
    "shortcutKey": "4",
    "title": "Silent Reading",
    "subtitle": "Read independently without talking",
    "textSize": "large",
    "textColor": "#222222",
    "pictureType": "speech_bubbles",
    "pictureSrc": "",
    "pictureAnim": "pulse",
    "pictureFit": "fit",
    "soundType": "whitenoise",
    "soundFile": "",
    "soundVol": 15,
    "soundChime": true
  }
]

Rules:
- "name", "title", "pictureType", "pictureAnim", "soundType", and "soundVol" (0-100) are required.
- "textSize": normal, medium, large, xlarge.
- "pictureType": emoji, speech_bubbles, group_icons, custom_url, custom_file.
- "pictureAnim": none, pulse, float, bounce, rotate, shush, bubbles, gradient-shift, shimmer-dots, aurora-waves, floating-shapes, breathing-halo, ripple-rings, starfield-twinkle, lava-blobs, confetti-drift, horizon-glow, falling-leaves, falling-snow, spring-prairie, summer-flower-field, water-pebbles.
- "soundType": none, white, pink, brown, file, whitenoise, binaural, custom_audio.
- No markdown or explanation text.`,

      rolebanks: `Generate JSON for classroom student/team roles.
Return ONLY valid JSON (array of objects), no markdown.

Format:
[
  {
    "role": "Timekeeper",
    "explanation": "Tracks remaining time and keeps the group on schedule."
  }
]

Rules:
- "role" (string) is required.
- "explanation" (string) describes the student's responsibilities.
- No markdown or explanation text.`,

      reporttemplates: `Generate JSON for Grade Sheet report templates.
Return ONLY valid JSON (array of objects), no markdown.

Format:
[
  {
    "id": "tpl-semester-summary",
    "name": "Semester Progress Report",
    "appliesTo": "semester",
    "htmlBody": "<section class=\"report-card\"><h2>{{studentName}}</h2><p class=\"report-meta\">{{className}} - {{termLabel}}</p><div class=\"report-grade\">{{finalGrade}}</div><p class=\"report-comment\">{{teacherComment}}</p></section>",
    "customCss": ".report-card { border: 2px solid #333333; border-radius: 10px; padding: 16px; background: #ffffff; } .report-meta { color: #555555; font-size: 0.9rem; } .report-grade { font-size: 1.5rem; font-weight: 700; margin: 8px 0; }"
  }
]

Rules:
- "id", "name", "appliesTo", "htmlBody", and "customCss" are required.
- "appliesTo" must be one of: "all", "test", "semester", "year".
- "htmlBody" must use semantic HTML with CSS classes (avoid inline styles).
- No markdown or explanation text.`,
    };
    window.AI_PROMPTS = AI_PROMPTS;

    function copyAIPrompt(btn) {
      const template = AI_PROMPTS[S.typeKey];
      if (!template) return;
      const markCopied = () => {
        const origHTML = btn.innerHTML;
        btn.innerHTML = `<img src="../assets/icons/check.svg" class="btn-icon" alt="" /> ${t('mdbAiCopied')}`;
        setTimeout(() => { btn.innerHTML = origHTML; }, 1800);
      };
      const fallbackCopy = () => {
        const ta = document.createElement('textarea');
        ta.value = template;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        ta.style.top = '-9999px';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        let ok = false;
        try { ok = document.execCommand('copy'); } catch (_) { ok = false; }
        if (ta.parentNode) ta.parentNode.removeChild(ta);
        return ok;
      };

      const writeClipboard = async () => {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          try {
            await navigator.clipboard.writeText(template);
            return true;
          } catch (_) { }
        }
        return fallbackCopy();
      };

      writeClipboard().then(ok => {
        if (ok) markCopied();
        else showToast(t('mdbErrClipboardUnavailable') || 'Clipboard unavailable.', true);
      });
    }

    // ─────────────────────────────────────────────────────────────────────
    // EXPORT — CSV + PDF
    // ─────────────────────────────────────────────────────────────────────
    function exportTimestamp() {
      const d = new Date();
      return d.getFullYear()
        + '-' + String(d.getMonth() + 1).padStart(2, '0')
        + '-' + String(d.getDate()).padStart(2, '0');
    }

    function exportCellValue(val, field) {
      if (val === undefined || val === null) return '';
      if (typeof val === 'string' && (val.trim() === '[object Object]' || val.trim().toLowerCase().includes('object object'))) return '';
      if (field.type === 'boolean') return val ? 'true' : 'false';
      if (field.type === 'array') return Array.isArray(val) ? val.join('; ') : String(val);
      if (field.type === 'object') {
        if (isStructuredObjectField(S.typeKey, field.key)) {
          if (val && typeof val === 'object' && !Array.isArray(val)) {
            return Object.entries(val)
              .filter(([_, v]) => v !== undefined && v !== null && String(v).trim() && !String(v).toLowerCase().includes('object object'))
              .map(([k, v]) => `${k}: ${v}`)
              .join('; ');
          }
          return '';
        }
        return JSON.stringify(val);
      }
      return String(val);
    }

    function downloadExportFile(filename, content, mimeType) {
      const bom = mimeType.includes('csv') ? new Uint8Array([0xEF, 0xBB, 0xBF]) : new Uint8Array();
      const blob = new Blob([bom, content], { type: mimeType + ';charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
      URL.revokeObjectURL(a.href);
    }

    // ── Column picker ─────────────────────────────────────────────────────
    let _colPickerCallback = null;

    function openColPicker(mode) {
      const rows = getDisplayRecords();
      if (!rows.length) { showToast(t('mdbAlertNoRecords')); return; }

      const isPdfOrDocxOrHtml = mode === 'pdf' || mode === 'docx' || mode === 'html' || mode === 'html-filter' || mode === 'md';
      const cols = isPdfOrDocxOrHtml ? S.schema.filter(f => f.type !== 'object' || isStructuredObjectField(S.typeKey, f.key)) : S.schema;
      const multiFile = S.files.filter(f => f.status === 'loaded').length > 1;

      // Card Title Element Selection (for Interactive HTML / card-based formats)
      const titleSection = document.getElementById('col-picker-title-section');
      const titleSelect = document.getElementById('col-picker-title-select');
      if (titleSection && titleSelect) {
        titleSection.style.display = (mode === 'html-filter' || mode === 'html') ? 'block' : 'none';
        titleSelect.innerHTML = '';
        
        // Check if schema has an explicit 'title' field
        const hasExplicitTitle = cols.find(f => f.key.toLowerCase() === 'title');
        const priorityKeys = ['title', 'term', 'word', 'name', 'label', 'sentence', 'quote', 'correct', 'category', 'topic', 'theme'];
        let defaultKey = hasExplicitTitle ? hasExplicitTitle.key : null;
        if (!defaultKey) {
          for (const pk of priorityKeys) {
            const match = cols.find(f => f.key.toLowerCase() === pk);
            if (match) { defaultKey = match.key; break; }
          }
        }
        if (!defaultKey && cols.length > 0) defaultKey = cols[0].key;

        cols.forEach(f => {
          const opt = document.createElement('option');
          opt.value = f.key;
          opt.textContent = cap(f.key) + (f.key.toLowerCase() === 'title' ? ' (Default)' : '');
          if (f.key === defaultKey) opt.selected = true;
          titleSelect.appendChild(opt);
        });
      }

      const list = document.getElementById('col-picker-list');
      list.innerHTML = '';
      cols.forEach(f => {
        const lbl = document.createElement('label');
        lbl.style.cssText = 'display:flex;align-items:center;gap:8px;cursor:pointer;font-size:0.88rem;';
        lbl.innerHTML = `<input type="checkbox" value="${escHtml(f.key)}" checked
        style="width:15px;height:15px;accent-color:#111;cursor:pointer;flex-shrink:0;">
      <span>${escHtml(cap(f.key))}</span>`;
        list.appendChild(lbl);
      });

      if (multiFile) {
        const lbl = document.createElement('label');
        lbl.style.cssText = 'display:flex;align-items:center;gap:8px;cursor:pointer;font-size:0.88rem;color:#888;';
        lbl.innerHTML = `<input type="checkbox" value="_src" checked
        style="width:15px;height:15px;accent-color:#111;cursor:pointer;flex-shrink:0;">
      <span>${t('mdbSourceFileLabel') || 'Source File'}</span>`;
        list.appendChild(lbl);
      }

      let title = 'Export';
      let confirmText = 'Export';
      if (mode === 'csv') {
        title = t('mdbColPickerCsvTitle') || 'Export CSV — select columns';
        confirmText = t('mdbBtnExportCsvConfirm') || 'Export CSV';
      } else if (mode === 'pdf') {
        title = t('mdbColPickerPdfTitle') || 'Print PDF — select columns';
        confirmText = t('mdbBtnPrintPdfConfirm') || 'Print PDF';
      } else if (mode === 'html') {
        title = t('mdbColPickerHtmlTitle') || 'Export HTML — select columns';
        confirmText = t('mdbBtnExportHtmlConfirm') || 'Export HTML';
      } else if (mode === 'html-filter') {
        title = t('mdbColPickerFilterHtmlTitle') || 'Export Interactive HTML — select columns';
        confirmText = t('mdbBtnExportFilterHtmlConfirm') || 'Export Interactive HTML';
      } else if (mode === 'md') {
        title = t('mdbColPickerMdTitle') || 'Export Markdown — select columns';
        confirmText = t('mdbBtnExportMdConfirm') || 'Export Markdown';
      } else if (mode === 'xlsx') {
        title = t('mdbColPickerXlsxTitle') || 'Export XLSX — select columns';
        confirmText = t('mdbBtnExportXlsxConfirm') || 'Export XLSX';
      } else if (mode === 'ods') {
        title = 'Export LibreOffice Calc (.ods) — select columns';
        confirmText = 'Export ODS';
      } else if (mode === 'docx') {
        title = t('mdbColPickerDocxTitle') || 'Export DOCX — select columns';
        confirmText = t('mdbBtnExportDocxConfirm') || 'Export DOCX';
      }

      document.getElementById('col-picker-title').textContent = title;
      document.getElementById('col-picker-confirm').textContent = confirmText;

      _colPickerCallback = async function (selectedKeys, titleKey) {
        const run = async () => {
          if (mode === 'pdf') await doExportPDF(rows, selectedKeys);
          else if (mode === 'csv') await doExportCSV(rows, selectedKeys);
          else if (mode === 'html') await doExportHTML(rows, selectedKeys);
          else if (mode === 'html-filter') await doExportFilterableHTML(rows, selectedKeys, titleKey);
          else if (mode === 'md') await doExportMarkdown(rows, selectedKeys);
          else if (mode === 'xlsx' || mode === 'ods') await doExportXLSX(rows, selectedKeys, mode);
          else if (mode === 'docx') await doExportDocx(rows, selectedKeys);
        };
        if (window.ExportLangService) await ExportLangService.withExportLang('manageDatabase', run);
        else await run();
      };

      const colBg = document.getElementById('col-picker-bg');
      let langWrap = document.getElementById('mdb-col-picker-lang-wrap');
      if (!langWrap && colBg) {
        const confirmBtn = document.getElementById('col-picker-confirm');
        if (confirmBtn && confirmBtn.parentElement) {
          langWrap = document.createElement('div');
          langWrap.id = 'mdb-col-picker-lang-wrap';
          langWrap.style.cssText = 'margin: 8px 0 10px;';
          confirmBtn.parentElement.parentElement.insertBefore(langWrap, confirmBtn.parentElement);
        }
      }
      if (langWrap && window.ExportLangService) {
        ExportLangService.renderLangSelector(langWrap, { toolKey: 'manageDatabase' });
      }
      colBg.classList.remove('hidden');
    }

    function closeColPicker() {
      document.getElementById('col-picker-bg').classList.add('hidden');
      _colPickerCallback = null;
    }

    function colPickerToggleAll(checked) {
      document.querySelectorAll('#col-picker-list input[type="checkbox"]').forEach(cb => { cb.checked = checked; });
    }

    function colPickerConfirm() {
      const keys = [...document.querySelectorAll('#col-picker-list input[type="checkbox"]:checked')].map(cb => cb.value);
      if (!keys.length) { showToast(t('mdbAlertSelectColumn')); return; }
      const titleSelect = document.getElementById('col-picker-title-select');
      const titleKey = (titleSelect && titleSelect.value) ? titleSelect.value : null;
      const cb = _colPickerCallback;
      closeColPicker();
      if (cb) cb(keys, titleKey);
    }

    function exportCSV() { openColPicker('csv'); }
    function exportPDF() { openColPicker('pdf'); }

    function getAllLoadedRecords() {
      const rows = [];
      for (let fi = 0; fi < S.files.length; fi++) {
        const file = S.files[fi];
        if (file.status !== 'loaded' || !Array.isArray(file.records)) continue;
        for (let ri = 0; ri < file.records.length; ri++) {
          const rec = file.records[ri];
          if (rec) {
            rec._fi = fi;
            rec._ri = ri;
            rec._src = file.name;
            rows.push(rec);
          }
        }
      }
      return rows;
    }

    function openLegacyExportMenu(event) {
      if (event) event.stopPropagation();
      const menu = document.getElementById('export-menu');
      if (menu) {
        const willOpen = !menu.classList.contains('is-open');
        if (willOpen) {
          document.querySelectorAll('#app-nav .nav-group.open, #app-nav .nav-group.is-open').forEach(function (g) {
            g.classList.remove('open', 'is-open');
            var btn = g.querySelector(':scope > .nav-btn');
            if (btn) btn.setAttribute('aria-expanded', 'false');
          });
          document.querySelectorAll('#app-nav .nav-group-popup.open, #app-nav .nav-group-popup.is-open').forEach(function (p) {
            if (p !== menu) p.classList.remove('open', 'is-open');
          });
          document.querySelectorAll('.hm-wrap.open').forEach(function (w) { w.classList.remove('open'); });
        }
        menu.classList.remove('hidden');
        menu.classList.toggle('is-open', willOpen);
      }
    }

    function toggleExportMenu(event) {
      if (event) event.stopPropagation();
      openLegacyExportMenu(event);
    }

    function openMdbExportWizard(triggerEvent) {
      const filteredRows = getDisplayRecords();
      const allRows = getAllLoadedRecords();
      if (!allRows.length) { showToast(t('mdbAlertNoRecords')); return; }

      const priorityKeys = ['title', 'term', 'word', 'name', 'label', 'sentence', 'quote', 'correct', 'translation', 'definition', 'meaning', 'example', 'category', 'topic', 'theme', 'level'];
      const schemaCols = S.schema.filter(f => f.type !== 'object' || isStructuredObjectField(S.typeKey, f.key));
      const essentialCols = schemaCols.filter(f => priorityKeys.includes(f.key.toLowerCase())).slice(0, 5);
      const defaultEssential = essentialCols.length ? essentialCols.map(f => f.key) : schemaCols.slice(0, 4).map(f => f.key);
      const allColKeys = schemaCols.map(f => f.key);

      let defaultTitleKey = (schemaCols.find(f => f.key.toLowerCase() === 'title') || {}).key;
      if (!defaultTitleKey) {
        for (const pk of priorityKeys) {
          const match = schemaCols.find(f => f.key.toLowerCase() === pk);
          if (match) { defaultTitleKey = match.key; break; }
        }
      }
      if (!defaultTitleKey && schemaCols.length) defaultTitleKey = schemaCols[0].key;

      const hasActiveFilters = filteredRows.length !== allRows.length;

      CmtWizard.open({
        id: 'mdb-export-wizard',
        title: t('mdbExportWizTitle') || 'Export Database',
        icon: 'export.svg',
        width: '720px',
        initialState: {
          goal: 'handout',
          format: 'pdf',
          scope: hasActiveFilters ? 'filtered' : 'all',
          colPreset: 'essential',
          selectedKeys: defaultEssential.slice(),
          titleKey: defaultTitleKey || ''
        },
        quickModeToggle: {
          label: t('wizQuickAdvanced') || 'Quick / Advanced Formats',
          icon: 'settings.svg',
          onClick: function (wiz) {
            wiz.close();
            const menu = document.getElementById('export-menu');
            if (menu) {
              menu.classList.remove('hidden');
              menu.classList.add('is-open');
            }
          }
        },
        steps: [
          {
            id: 'goal',
            label: t('mdbWizStepGoal') || '1. Format',
            render: function (container, st, ctx) {
              container.innerHTML =
                '<h3 class="cmt-wiz-step-heading">' + ctx.escHtml(t('mdbWizGoalHeading') || 'What do you want to create?') + '</h3>' +
                '<p class="cmt-wiz-step-sub">' + ctx.escHtml(t('mdbWizGoalSub') || 'Pick a goal below, or use Quick / Advanced Formats for direct one-click options.') + '</p>';
              const goals = [
                { id: 'handout', icon: 'printer.svg', badge: 'PDF / DOCX', title: t('mdbWizGoalHandout') || 'Printable Handout', desc: t('mdbWizGoalHandoutDesc') || 'Clean table ready to print (PDF) or edit in Word (.docx).' },
                { id: 'cards', icon: 'search.svg', badge: 'HTML', title: t('mdbWizGoalCards') || 'Interactive Study Cards', desc: t('mdbWizGoalCardsDesc') || 'Self-contained webpage where students can search and filter cards.' },
                { id: 'spreadsheet', icon: 'table.svg', badge: 'XLSX / ODS / CSV', title: t('mdbWizGoalSheet') || 'Spreadsheet', desc: t('mdbWizGoalSheetDesc') || 'Open in Excel, LibreOffice Calc, or import into other apps.' },
                { id: 'document', icon: 'document-editor.svg', badge: 'HTML / MD', title: t('mdbWizGoalDoc') || 'Editable Document', desc: t('mdbWizGoalDocDesc') || 'Open in Document Editor for custom styling or Markdown editing.' }
              ];
              const subWrap = document.createElement('div');
              subWrap.className = 'cmt-wiz-section';
              subWrap.style.marginTop = '12px';

              function renderSubFormat() {
                const map = {
                  handout: [
                    { id: 'pdf', label: t('mdbWizFmtPdf') || 'PDF (Print Ready)' },
                    { id: 'docx', label: t('mdbWizFmtDocx') || 'Word Document (.docx)' }
                  ],
                  cards: [
                    { id: 'html-filter', label: t('mdbWizFmtHtmlFilter') || 'Interactive & Filterable Webpage (.html)' }
                  ],
                  spreadsheet: [
                    { id: 'xlsx', label: t('mdbWizFmtXlsx') || 'Microsoft Excel (.xlsx)' },
                    { id: 'ods', label: t('mdbWizFmtOds') || 'LibreOffice Calc (.ods)' },
                    { id: 'csv', label: t('mdbWizFmtCsv') || 'Universal CSV (.csv)' }
                  ],
                  document: [
                    { id: 'html', label: t('mdbWizFmtHtmlEdit') || 'Editable Webpage (.html)' },
                    { id: 'md', label: t('mdbWizFmtMd') || 'Markdown Text (.md)' }
                  ]
                };
                const opts = map[st.goal] || map.handout;
                if (!opts.some(o => o.id === st.format)) st.format = opts[0].id;
                subWrap.innerHTML = '<label class="cmt-wiz-label">' + ctx.escHtml(t('mdbWizFileTypeLabel') || 'File Type') + '</label>';
                const sel = document.createElement('select');
                sel.className = 'cmt-wiz-select';
                sel.setAttribute('data-hover-help', t('hhMdbWizFileType') || 'Choose the exact file format for your exported database.');
                opts.forEach(o => {
                  const opt = document.createElement('option');
                  opt.value = o.id;
                  opt.textContent = o.label;
                  if (o.id === st.format) opt.selected = true;
                  sel.appendChild(opt);
                });
                sel.addEventListener('change', () => { st.format = sel.value; });
                subWrap.appendChild(sel);
              }

              ctx.renderCards(container, goals, st.goal, function (item) {
                st.goal = item.id;
                renderSubFormat();
              });
              renderSubFormat();
              container.appendChild(subWrap);
            }
          },
          {
            id: 'records',
            label: t('mdbWizStepRecords') || '2. Records',
            render: function (container, st, ctx) {
              container.innerHTML =
                '<h3 class="cmt-wiz-step-heading">' + ctx.escHtml(t('mdbWizRecordsHeading') || 'Which records should be exported?') + '</h3>' +
                '<p class="cmt-wiz-step-sub">' + ctx.escHtml(t('mdbWizRecordsSub') || 'Choose between your currently filtered view or every loaded record.') + '</p>';
              const choices = [
                {
                  id: 'filtered',
                  icon: 'search.svg',
                  badge: filteredRows.length + ' ' + (t('mdbWizItems') || 'items'),
                  title: t('mdbWizScopeFiltered') || 'Currently Filtered Records',
                  desc: hasActiveFilters
                    ? (t('mdbWizScopeFilteredDesc') || 'Exports only the records matching your active search or filters.')
                    : (t('mdbWizScopeAllSameDesc') || 'All loaded records are currently visible.')
                },
                {
                  id: 'all',
                  icon: 'manage-database.svg',
                  badge: allRows.length + ' ' + (t('mdbWizItems') || 'items'),
                  title: t('mdbWizScopeAll') || 'All Loaded Records',
                  desc: t('mdbWizScopeAllDesc') || 'Includes every record from all loaded files, ignoring active filters.'
                }
              ];
              ctx.renderCards(container, choices, st.scope, function (item) {
                st.scope = item.id;
              });
            },
            validate: function (st) {
              const target = st.scope === 'filtered' ? filteredRows : allRows;
              if (!target.length) return t('mdbAlertNoRecords') || 'No records available in this selection.';
              return true;
            }
          },
          {
            id: 'columns',
            label: t('mdbWizStepColumns') || '3. Columns',
            render: function (container, st, ctx) {
              container.innerHTML =
                '<h3 class="cmt-wiz-step-heading">' + ctx.escHtml(t('mdbWizColsHeading') || 'Which columns do you want to include?') + '</h3>' +
                '<p class="cmt-wiz-step-sub">' + ctx.escHtml(t('mdbWizColsSub') || 'Pick a preset for a clean layout, or customize individual fields.') + '</p>';

              const presets = [
                { id: 'essential', icon: 'sparkles.svg', badge: defaultEssential.length + ' cols', title: t('mdbWizPresetEssential') || 'Essential Fields', desc: t('mdbWizPresetEssentialDesc') || 'Keeps the handout clean by selecting only key fields.' },
                { id: 'all', icon: 'check-circle.svg', badge: allColKeys.length + ' cols', title: t('mdbWizPresetAll') || 'All Fields', desc: t('mdbWizPresetAllDesc') || 'Includes every column in this database.' },
                { id: 'custom', icon: 'edit.svg', badge: st.selectedKeys.length + ' cols', title: t('mdbWizPresetCustom') || 'Custom Selection', desc: t('mdbWizPresetCustomDesc') || 'Pick exact columns manually.' }
              ];

              const box = document.createElement('div');
              box.className = 'cmt-wiz-section';
              box.style.marginTop = '12px';
              box.style.display = 'grid';
              box.style.gridTemplateColumns = 'repeat(auto-fill, minmax(170px, 1fr))';
              box.style.gap = '8px';

              const isSpreadsheet = st.format === 'csv' || st.format === 'xlsx' || st.format === 'ods';
              const availCols = isSpreadsheet ? S.schema : schemaCols;
              const multiFile = S.files.filter(f => f.status === 'loaded').length > 1;

              function renderCheckboxes() {
                box.innerHTML = '';
                availCols.forEach(f => {
                  const lbl = document.createElement('label');
                  lbl.style.cssText = 'display:flex;align-items:center;gap:7px;font-size:0.84rem;font-weight:600;cursor:pointer;';
                  lbl.setAttribute('data-hover-help', t('hhMdbWizColToggle') || 'Include or exclude this column in the exported file.');
                  const cb = document.createElement('input');
                  cb.type = 'checkbox';
                  cb.value = f.key;
                  cb.checked = st.selectedKeys.includes(f.key);
                  cb.style.cssText = 'width:15px;height:15px;accent-color:#222;cursor:pointer;';
                  cb.addEventListener('change', () => {
                    st.colPreset = 'custom';
                    if (cb.checked && !st.selectedKeys.includes(f.key)) st.selectedKeys.push(f.key);
                    else if (!cb.checked) st.selectedKeys = st.selectedKeys.filter(k => k !== f.key);
                  });
                  lbl.appendChild(cb);
                  const sp = document.createElement('span');
                  sp.textContent = cap(f.key);
                  lbl.appendChild(sp);
                  box.appendChild(lbl);
                });
                if (multiFile) {
                  const lbl = document.createElement('label');
                  lbl.style.cssText = 'display:flex;align-items:center;gap:7px;font-size:0.84rem;font-weight:600;cursor:pointer;color:#475569;';
                  lbl.setAttribute('data-hover-help', t('hhMdbWizSourceFileToggle') || 'Include a column showing which source file each record came from.');
                  const cb = document.createElement('input');
                  cb.type = 'checkbox';
                  cb.value = '_src';
                  cb.checked = st.selectedKeys.includes('_src');
                  cb.style.cssText = 'width:15px;height:15px;accent-color:#222;cursor:pointer;';
                  cb.addEventListener('change', () => {
                    if (cb.checked && !st.selectedKeys.includes('_src')) st.selectedKeys.push('_src');
                    else if (!cb.checked) st.selectedKeys = st.selectedKeys.filter(k => k !== '_src');
                  });
                  lbl.appendChild(cb);
                  const sp = document.createElement('span');
                  sp.textContent = t('mdbSourceFileLabel') || 'Source File';
                  lbl.appendChild(sp);
                  box.appendChild(lbl);
                }
              }

              ctx.renderCards(container, presets, st.colPreset, function (item) {
                st.colPreset = item.id;
                if (item.id === 'essential') st.selectedKeys = defaultEssential.slice();
                else if (item.id === 'all') st.selectedKeys = availCols.map(f => f.key);
                renderCheckboxes();
              });
              renderCheckboxes();
              container.appendChild(box);

              if (st.format === 'html-filter' || st.format === 'html') {
                const titleBox = document.createElement('div');
                titleBox.className = 'cmt-wiz-section';
                titleBox.innerHTML = '<label class="cmt-wiz-label">' + ctx.escHtml(t('mdbWizCardHeadingLabel') || 'Main Heading on Each Card') + '</label>';
                const sel = document.createElement('select');
                sel.className = 'cmt-wiz-select';
                sel.setAttribute('data-hover-help', t('hhMdbWizCardHeading') || 'Choose which field is displayed as the main heading on each exported card.');
                availCols.forEach(f => {
                  const opt = document.createElement('option');
                  opt.value = f.key;
                  opt.textContent = cap(f.key);
                  if (f.key === st.titleKey) opt.selected = true;
                  sel.appendChild(opt);
                });
                sel.addEventListener('change', () => { st.titleKey = sel.value; });
                titleBox.appendChild(sel);
                container.appendChild(titleBox);
              }
            },
            validate: function (st) {
              if (!st.selectedKeys || !st.selectedKeys.length) {
                return t('mdbAlertSelectColumn') || 'Please select at least one column.';
              }
              return true;
            }
          },
          {
            id: 'confirm',
            label: t('mdbWizStepConfirm') || '4. Export',
            render: function (container, st, ctx) {
              const targetRows = st.scope === 'filtered' ? filteredRows : allRows;
              container.innerHTML =
                '<h3 class="cmt-wiz-step-heading">' + ctx.escHtml(t('mdbWizConfirmHeading') || 'Ready to export') + '</h3>' +
                '<p class="cmt-wiz-step-sub">' + ctx.escHtml(t('mdbWizConfirmSub') || 'Review your choices and click Export to save or print.') + '</p>' +
                '<div class="cmt-wiz-summary-box">' +
                  '<div><strong>' + ctx.escHtml(t('mdbWizSummaryFormat') || 'Format:') + '</strong> ' + ctx.escHtml(st.format.toUpperCase()) + '</div>' +
                  '<div><strong>' + ctx.escHtml(t('mdbWizSummaryRecords') || 'Records:') + '</strong> ' + targetRows.length + '</div>' +
                  '<div><strong>' + ctx.escHtml(t('mdbWizSummaryCols') || 'Columns:') + '</strong> ' + ctx.escHtml(st.selectedKeys.map(k => k === '_src' ? (t('mdbSourceFileLabel') || 'Source File') : cap(k)).join(', ')) + '</div>' +
                '</div>' +
                '<div id="mdb-wiz-lang-selector-wrap" style="margin-top:12px;"></div>';
              if (window.ExportLangService) {
                ExportLangService.renderLangSelector(container.querySelector('#mdb-wiz-lang-selector-wrap'), {
                  toolKey: 'manageDatabase'
                });
              }
            }
          }
        ],
        finishLabel: t('mdbBtnExport') || 'Export',
        finishIcon: 'export.svg',
        onFinish: async function (st) {
          const targetRows = st.scope === 'filtered' ? filteredRows : allRows;
          const keys = st.selectedKeys.slice();
          const run = async () => {
            if (st.format === 'pdf') await doExportPDF(targetRows, keys);
            else if (st.format === 'csv') await doExportCSV(targetRows, keys);
            else if (st.format === 'html') await doExportHTML(targetRows, keys);
            else if (st.format === 'html-filter') await doExportFilterableHTML(targetRows, keys, st.titleKey);
            else if (st.format === 'md') await doExportMarkdown(targetRows, keys);
            else if (st.format === 'xlsx' || st.format === 'ods') await doExportXLSX(targetRows, keys, st.format);
            else if (st.format === 'docx') await doExportDocx(targetRows, keys);
          };
          if (window.ExportLangService) await ExportLangService.withExportLang('manageDatabase', run);
          else await run();
        }
      });
    }

    function handleExportClick(mode) {
      const menu = document.getElementById('export-menu');
      if (menu) menu.classList.remove('is-open');
      openColPicker(mode);
    }

    document.addEventListener('click', function (e) {
      const menu = document.getElementById('export-menu');
      const btn = document.getElementById('export-btn');
      if (menu && menu.classList.contains('is-open') && (!btn || (e.target !== btn && !btn.contains(e.target))) && !menu.contains(e.target)) {
        menu.classList.remove('is-open');
      }
    });

    function renderMdbMarkdown(text) {
      if (!text || !window.marked || typeof marked.parse !== 'function') return escHtml(String(text || ''));
      return marked.parse(String(text)).replace(new RegExp('<script[^>]*>[\\s\\S]*?<\\/script>', 'gi'), '');
    }

    function getScoreLevelColor(lvl) {
      const str = String(lvl ?? '').trim().toLowerCase();
      const num = parseFloat(str);
      if (!isNaN(num)) {
        if (num >= 5.5) return { bg: '#bbf7d0', fg: '#000000' };
        if (num >= 4.5) return { bg: '#d9f99d', fg: '#000000' };
        if (num >= 3.5) return { bg: '#fef08a', fg: '#000000' };
        if (num >= 2.5) return { bg: '#fed7aa', fg: '#000000' };
        if (num >= 1.5) return { bg: '#fecdd3', fg: '#000000' };
        return { bg: '#fca5a5', fg: '#000000' };
      }
      if (str.startsWith('a') || str.includes('excel') || str.includes('high')) return { bg: '#bbf7d0', fg: '#000000' };
      if (str.startsWith('b') || str.includes('good')) return { bg: '#bae6fd', fg: '#000000' };
      if (str.startsWith('c') || str.includes('adeq') || str.includes('pass')) return { bg: '#fef08a', fg: '#000000' };
      if (str.startsWith('d') || str.includes('limit')) return { bg: '#fed7aa', fg: '#000000' };
      if (str.startsWith('e') || str.startsWith('f') || str.includes('insuff')) return { bg: '#fecdd3', fg: '#000000' };
      return { bg: '#e2e8f0', fg: '#000000' };
    }

    function formatExportCellHtml(row, field) {
      const val = row[field.key];
      if (val === undefined || val === null || val === '') return '';

      // Structured criteria comments
      if (field.key === 'comments' && typeof val === 'object' && val !== null) {
        const entries = Object.entries(val).filter(([k, v]) => v !== undefined && v !== null && String(v).trim() && !String(v).toLowerCase().includes('object object'));
        if (!entries.length) return '';
        entries.sort((a, b) => {
          const numA = parseFloat(a[0]);
          const numB = parseFloat(b[0]);
          if (!isNaN(numA) && !isNaN(numB)) return numB - numA;
          return a[0].localeCompare(b[0]);
        });
        return '<div class="crit-comments-table-cell">' + entries.map(([lvl, desc]) => {
          const color = (row.colors && row.colors[lvl]) ? row.colors[lvl] : getScoreLevelColor(lvl).bg;
          return '<div class="crit-comment-row">' +
            '<span class="lvl-badge" style="background:' + escHtml(color) + ';">' + escHtml(lvl) + '</span> ' +
            '<span class="lvl-text">' + escHtml(desc) + '</span>' +
          '</div>';
        }).join('') + '</div>';
      }

      // Structured scale thresholds
      if (field.key === 'thresholds' && typeof val === 'object' && val !== null) {
        const entries = Object.entries(val).filter(([k, v]) => v !== undefined && v !== null && String(v).trim());
        entries.sort((a, b) => (parseFloat(b[0]) || 0) - (parseFloat(a[0]) || 0));
        return '<div class="thresholds-cell">' + entries.map(([lvl, pct]) => {
          const color = (row.colors && row.colors[lvl]) ? row.colors[lvl] : getScoreLevelColor(lvl).bg;
          return '<span class="threshold-tag" style="background:' + escHtml(color) + ';"><strong>' + escHtml(lvl) + '</strong> &ge; ' + escHtml(pct) + '%</span>';
        }).join(' ') + '</div>';
      }

      // Structured colors
      if (field.key === 'colors' && typeof val === 'object' && val !== null) {
        const entries = Object.entries(val).filter(([k, v]) => v !== undefined && v !== null && String(v).trim());
        return '<div class="colors-cell">' + entries.map(([lvl, color]) => {
          return '<span class="color-pill"><span class="color-dot" style="background:' + escHtml(color) + ';"></span> ' + escHtml(lvl) + '</span>';
        }).join(' ') + '</div>';
      }

      // Competences array
      if (field.key === 'competenceIds' || field.key === 'linkedCompetenceIds') {
        const arr = Array.isArray(val) ? val : String(val).split(';').map(s => s.trim()).filter(Boolean);
        return '<div class="tags-cell">' + arr.map(code => '<span class="badge-tag">' + escHtml(code) + '</span>').join(' ') + '</div>';
      }

      // Wordbank picture
      if (S.typeKey === 'wordbanks' && field.key === 'picture') {
        return `<img src="${escHtml(String(val))}" class="mdb-export-pic" alt="" />`;
      }

      // Long markdown fields
      if (field.isLong) {
        return renderMdbMarkdown(exportCellValue(val, field));
      }

      return escHtml(exportCellValue(val, field));
    }

    function formatExportCellMarkdown(row, field) {
      const val = row[field.key];
      if (val === undefined || val === null || val === '') return '';

      if (field.key === 'comments' && typeof val === 'object' && val !== null) {
        const entries = Object.entries(val).filter(([k, v]) => v !== undefined && v !== null && String(v).trim());
        entries.sort((a, b) => {
          const numA = parseFloat(a[0]);
          const numB = parseFloat(b[0]);
          if (!isNaN(numA) && !isNaN(numB)) return numB - numA;
          return a[0].localeCompare(b[0]);
        });
        return entries.map(([lvl, desc]) => `**${lvl}:** ${String(desc).replace(/\|/g, '\\|')}`).join(' <br> ');
      }

      if (field.key === 'thresholds' && typeof val === 'object' && val !== null) {
        const entries = Object.entries(val).filter(([k, v]) => v !== undefined && v !== null && String(v).trim());
        entries.sort((a, b) => (parseFloat(b[0]) || 0) - (parseFloat(a[0]) || 0));
        return entries.map(([lvl, pct]) => `**${lvl}:** &ge; ${pct}%`).join(' · ');
      }

      if (field.key === 'colors' && typeof val === 'object' && val !== null) {
        const entries = Object.entries(val).filter(([k, v]) => v !== undefined && v !== null && String(v).trim());
        return entries.map(([lvl, c]) => `${lvl}: ${c}`).join(' · ');
      }

      const raw = exportCellValue(val, field);
      return String(raw).replace(/\|/g, '\\|').replace(/\r?\n/g, ' <br> ');
    }

    function doExportHTML(rows, selectedKeys, dest = 'to-print') {
      const typeDef = getTypeDef(S.typeKey);
      const label = typeDef ? t(typeDef.labelKey) : S.typeKey;
      const ts = exportTimestamp();
      const multiFile = S.files.filter(f => f.status === 'loaded').length > 1;
      const inclSrc = multiFile && selectedKeys.includes('_src');
      const cols = S.schema.filter(f => (f.type !== 'object' || isStructuredObjectField(S.typeKey, f.key)) && selectedKeys.includes(f.key));

      let colIdx = 0;
      const hdrCells = cols.map(f => {
        const currentIdx = colIdx++;
        return `<th>${escHtml(cap(f.key))}<button class="remove-col-btn" data-exp-rm-col="${currentIdx}" title="Remove column">×</button></th>`;
      });
      if (inclSrc) {
        const currentIdx = colIdx++;
        hdrCells.push(`<th>Source<button class="remove-col-btn" data-exp-rm-col="${currentIdx}" title="Remove column">×</button></th>`);
      }
      const hdr = hdrCells.join('');

      const body = rows.map(row => {
        const cells = cols.map(f => {
          const htmlVal = formatExportCellHtml(row, f);
          if (f.isLong) return `<td class="cell-md" contenteditable="true">${htmlVal}</td>`;
          return `<td contenteditable="true">${htmlVal}</td>`;
        }).join('');
        const srcCell = inclSrc ? `<td contenteditable="true" class="source-cell">${escHtml(row._src || '')}</td>` : '';
        return `<tr>${cells}${srcCell}</tr>`;
      }).join('');

      const filterDesc = Object.entries(S.filters)
        .filter(([, v]) => {
          if (!v) return false;
          if (Array.isArray(v)) return v.length > 0;
          if (v instanceof Set) return v.size > 0;
          return true;
        })
        .map(([k, v]) => {
          const disp = Array.isArray(v) ? v.join(', ') : (v instanceof Set ? Array.from(v).join(', ') : v);
          return `<strong>${escHtml(k === '_all' ? 'Search' : k === '_src' ? 'File' : cap(k))}:</strong> ${escHtml(disp)}`;
        })
        .join(' &nbsp;·&nbsp; ');
      const filterLine = filterDesc ? `<p class="filters">Filters: ${filterDesc}</p>` : '';

      const safeLabel = label.toLowerCase().replace(/\s+/g, '_').replace(/[\\/:*?"<>|]/g, '_');

      const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>${escHtml(label)} - Editable Export</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: 'Lexend', system-ui, -apple-system, sans-serif; font-size: 13px; color: #1e293b; background: #f5f5f0; padding: 16mm 14mm; line-height: 1.4; }
  h1 { font-size: 20px; font-weight: 800; color: #1e293b; border-bottom: 2px solid #333333; padding-bottom: 6px; margin-bottom: 12px; text-transform: uppercase; letter-spacing: -0.01em; }
  .meta-box { display: flex; flex-wrap: wrap; gap: 8px 24px; font-size: 12px; color: #1e293b; background: #ffffff; border: 2px solid #333333; border-radius: 10px; padding: 10px 14px; margin-bottom: 16px; box-shadow: 3px 3px 0 #555555; }
  .meta-item { display: flex; gap: 6px; align-items: center; }
  .meta-label { font-weight: 800; color: #64748b; text-transform: uppercase; font-size: 11px; letter-spacing: 0.03em; }
  .meta-val { font-weight: 600; color: #1e293b; }
  .toolbar { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; margin-bottom: 16px; }
  .search-box { padding: 8px 12px; border: 2px solid #333333; border-radius: 6px; font-size: 12px; font-weight: 600; width: 260px; font-family: inherit; box-shadow: 2px 2px 0 #555555; outline: none; background: #ffffff; color: #1e293b; }
  .search-box:focus { background: #fffbeb; }
  .btn { padding: 8px 14px; background: #ffffff; color: #1e293b; border: 2px solid #333333; border-radius: 6px; font-size: 12px; font-weight: 800; cursor: pointer; font-family: inherit; box-shadow: 2px 2px 0 #555555; transition: transform 0.1s, box-shadow 0.1s; }
  .btn:hover { background: #f0f0eb; transform: translate(-1px, -1px); box-shadow: 3px 3px 0 #555555; }
  .btn:active { transform: translate(1px, 1px); box-shadow: 1px 1px 0 #555555; }
  p.filters { background: #fef3c7; color: #92400e; border: 2px solid #333333; padding: 8px 12px; border-radius: 6px; margin-bottom: 16px; font-size: 11px; font-weight: 700; box-shadow: 2px 2px 0 #555555; }
  .table-wrap { overflow-x: auto; margin-top: 4px; }
  table { width: 100%; border-collapse: collapse; border: 2px solid #333333; background: #ffffff; border-radius: 6px; }
  th, td { border: 1.5px solid #333333; padding: 8px 10px; font-size: 11px; color: #1e293b; vertical-align: middle; overflow-wrap: break-word; }
  th { background: #f0f0eb; font-weight: 800; color: #1e293b; text-align: left; text-transform: uppercase; font-size: 11px; letter-spacing: 0.05em; position: sticky; top: 0; white-space: nowrap; }
  tr:nth-child(even) td { background: #fafafa; }
  td[contenteditable="true"]:focus { outline: 2px solid #333333; background: #fffbeb; }
  td.source-cell { color: #64748b; }
  .crit-comments-table-cell { display: flex; flex-direction: column; gap: 4px; }
  .crit-comment-row { display: flex; gap: 6px; align-items: baseline; font-size: 11px; line-height: 1.35; }
  .lvl-badge { display: inline-flex; align-items: center; justify-content: center; min-width: 20px; padding: 1px 5px; font-weight: 800; font-size: 10px; border-radius: 4px; border: 1.5px solid #333333; color: #1e293b; flex-shrink: 0; }
  .lvl-text { color: #1e293b; }
  .thresholds-cell, .colors-cell, .tags-cell { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
  .threshold-tag, .badge-tag { display: inline-flex; align-items: center; gap: 3px; padding: 2px 6px; border: 1.5px solid #333333; border-radius: 4px; font-size: 10px; font-weight: 700; background: #f4f4f5; box-shadow: 1px 1px 0 #555555; }
  .color-pill { display: inline-flex; align-items: center; gap: 4px; padding: 2px 6px; border: 1.5px solid #333333; border-radius: 4px; font-size: 10px; font-weight: 700; background: #f8fafc; box-shadow: 1px 1px 0 #555555; }
  .color-dot { width: 9px; height: 9px; border: 1px solid #333333; border-radius: 2px; display: inline-block; }
  .mdb-export-pic { width: 44px; height: 44px; object-fit: cover; border-radius: 6px; border: 1.5px solid #333333; box-shadow: 2px 2px 0 #555555; background: #ffffff; display: block; }
  .remove-col-btn { background: #fee2e2; border: 1.5px solid #333333; color: #991b1b; font-size: 12px; cursor: pointer; padding: 1px 5px; margin-left: 6px; font-weight: 800; border-radius: 4px; vertical-align: middle; box-shadow: 1px 1px 0 #555555; }
  .remove-col-btn:hover { background: #fca5a5; }
  .toast { position: fixed; bottom: 20px; right: 20px; background: #333333; color: #ffffff; padding: 10px 16px; border-radius: 6px; font-size: 12px; font-weight: 800; opacity: 0; transition: opacity 0.3s; z-index: 1000; border: 2px solid #333333; box-shadow: 3px 3px 0 #555555; }
  .col-hidden { display: none !important; }
  @page {
    margin: 12mm 10mm;
    size: auto;
  }
  @media print {
    *, *:before, *:after {
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .toolbar, .remove-col-btn, .toast { display: none !important; }
    body { padding: 0 !important; background: #ffffff !important; font-size: 10pt !important; }
    .meta-box, .btn, .search-box, p.filters { box-shadow: none !important; }
    .table-wrap { overflow: visible !important; margin-top: 0 !important; }
    table { width: 100% !important; border-collapse: collapse !important; page-break-inside: auto !important; break-inside: auto !important; }
    thead { display: table-header-group !important; }
    tr { page-break-inside: avoid !important; break-inside: avoid !important; }
    th, td { border: 1.5px solid #333333 !important; padding: 6px 8px !important; }
    th[style*="display: none"], td[style*="display: none"], .col-hidden {
      display: none !important;
    }
  }
</style>
</head>
<body>
  <h1>${escHtml(label)}</h1>
  <div class="meta-box">
    <div class="meta-item"><span class="meta-label">Records:</span> <span class="meta-val">${rows.length}</span></div>
    <div class="meta-item"><span class="meta-label">Exported:</span> <span class="meta-val">${ts}</span></div>
    <div class="meta-item"><span class="meta-label">Mode:</span> <span class="meta-val">Editable Mode</span></div>
  </div>
  ${filterLine}
  <div class="toolbar">
    <input type="text" class="search-box" id="search-input" placeholder="Search rows...">
    <button class="btn" id="btn-download-edited">Download Edited HTML</button>
    <button class="btn" id="btn-print-page">Print Page</button>
  </div>
  <div class="table-wrap">
    <table id="data-table">
      <thead><tr>${hdr}</tr></thead>
      <tbody>${body}</tbody>
    </table>
  </div>
  <div class="toast" id="toast-msg"></div>
  ${'<script>' + `
    function filterTable() {
      const q = document.getElementById('search-input').value.toLowerCase();
      const rows = document.querySelectorAll('tbody tr');
      rows.forEach(tr => {
        let text = '';
        tr.querySelectorAll('td').forEach(td => {
          if (td.style.display !== 'none' && !td.classList.contains('col-hidden')) {
            text += td.textContent.toLowerCase() + ' ';
          }
        });
        tr.style.display = text.includes(q) ? '' : 'none';
      });
    }

    function removeColumn(index) {
      const table = document.getElementById('data-table');
      const headers = table.querySelectorAll('thead th');
      if (headers[index]) {
        headers[index].style.display = 'none';
        headers[index].classList.add('col-hidden');
      }
      const rows = table.querySelectorAll('tbody tr');
      rows.forEach(tr => {
        const cells = tr.querySelectorAll('td');
        if (cells[index]) {
          cells[index].style.display = 'none';
          cells[index].classList.add('col-hidden');
        }
      });
      showToast('Column removed');
    }

    function showToast(msg) {
      const t = document.getElementById('toast-msg');
      t.textContent = msg;
      t.style.opacity = 1;
      setTimeout(() => t.style.opacity = 0, 2000);
    }

    function downloadEditedHTML() {
      const docStr = '<!DOCTYPE html>\\n' + document.documentElement.outerHTML;
      const blob = new Blob([docStr], { type: 'text/html;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = "${safeLabel}_edited_${ts}.html";
      a.click();
      URL.revokeObjectURL(a.href);
      showToast('Downloaded edited HTML successfully!');
    }

    document.getElementById('search-input')?.addEventListener('input', filterTable);
    document.getElementById('btn-download-edited')?.addEventListener('click', downloadEditedHTML);
    document.getElementById('btn-print-page')?.addEventListener('click', function () { window.print(); });
    document.getElementById('data-table')?.addEventListener('click', function (e) {
      const btn = e.target.closest('button[data-exp-rm-col]');
      if (!btn) return;
      removeColumn(parseInt(btn.getAttribute('data-exp-rm-col'), 10));
    });
  ` + '</' + 'script>'}
</body>
</html>`;

      const filename = `${safeLabel}_${ts}.html`;
      if (window.saveExportWithDestination) {
        window.saveExportWithDestination({
          filename: filename,
          content: html,
          mimeType: 'text/html;charset=utf-8',
          modalTitle: t('mdbColPickerHtmlTitle') || 'Export HTML',
          allowDocEditor: true,
          filters: [
            { name: 'HTML Document', extensions: ['html', 'htm'] },
            { name: 'All Files', extensions: ['*'] }
          ]
        });
      } else {
        downloadExportFile(filename, html, 'text/html');
        showToast(t('mdbExportSuccessHtml') || 'HTML exported successfully.');
      }
    }

    function doExportFilterableHTML(rows, selectedKeys, titleKey) {
      const typeDef = getTypeDef(S.typeKey);
      const label = typeDef ? t(typeDef.labelKey) : S.typeKey;
      const ts = exportTimestamp();
      const multiFile = S.files.filter(f => f.status === 'loaded').length > 1;
      const inclSrc = multiFile && selectedKeys.includes('_src');
      const cols = S.schema.filter(f => (f.type !== 'object' || isStructuredObjectField(S.typeKey, f.key)) && selectedKeys.includes(f.key));

      // Determine primary title key for card heading and comparison grouping
      let primaryCol = (titleKey && cols.some(f => f.key === titleKey)) ? titleKey : '';
      if (!primaryCol) {
        const hasExplicitTitle = cols.find(f => f.key.toLowerCase() === 'title');
        if (hasExplicitTitle) {
          primaryCol = hasExplicitTitle.key;
        } else {
          const priorityKeys = ['title', 'term', 'word', 'name', 'label', 'sentence', 'quote', 'correct', 'category', 'topic', 'theme'];
          for (const pk of priorityKeys) {
            const match = cols.find(f => f.key.toLowerCase() === pk);
            if (match) { primaryCol = match.key; break; }
          }
          if (!primaryCol && cols.length > 0) primaryCol = cols[0].key;
        }
      }

      // Prepare dataset rows keeping structured data intact
      const datasetRows = rows.map(r => {
        const item = {};
        cols.forEach(f => {
          item[f.key] = r[f.key];
        });
        if (inclSrc) item['_src'] = r._src || '';
        return item;
      });

      const colsMeta = cols.map(f => ({
        key: f.key,
        label: cap(f.key),
        type: f.type,
        isLong: Boolean(f.isLong || f.longArray),
        isStructured: isStructuredObjectField(S.typeKey, f.key)
      }));
      if (inclSrc) {
        colsMeta.push({
          key: '_src',
          label: 'Source',
          type: 'string',
          isLong: false,
          isStructured: false
        });
      }

      // Collect unique values per column for multi-selects
      const columnUniqueMap = {};
      colsMeta.forEach(col => {
        const valSet = new Set();
        datasetRows.forEach(r => {
          const raw = r[col.key];
          if (raw === undefined || raw === null) return;
          if (typeof raw === 'object' && !Array.isArray(raw)) {
            Object.keys(raw).forEach(k => valSet.add(k));
          } else if (col.type === 'array' || Array.isArray(raw)) {
            (Array.isArray(raw) ? raw : [raw]).forEach(p => { if (p) valSet.add(String(p).trim()); });
          } else if (typeof raw === 'string' && raw.includes('; ')) {
            const parts = String(raw).split(';').map(s => s.trim()).filter(Boolean);
            parts.forEach(p => valSet.add(p));
          } else {
            valSet.add(String(raw).trim());
          }
        });
        columnUniqueMap[col.key] = Array.from(valSet).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      });

      const safeLabel = label.toLowerCase().replace(/\s+/g, '_').replace(/[\\/:*?"<>|]/g, '_');
      const filename = `${safeLabel}_interactive_${ts}.html`;

      const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escHtml(label)} - Interactive Explorer</title>
  <style>
    :root {
      --bg: #f5f5f0;
      --panel: #ffffff;
      --text: #1e293b;
      --text-muted: #64748b;
      --border: #333333;
      --shadow: 4px 4px 0 #555555;
      --shadow-sm: 2px 2px 0 #555555;
      --shadow-hover: 5px 5px 0 #555555;
      --accent: #5b8fcc;
      --badge-yellow: #e2c96e;
      --badge-mint: #6abf8e;
      --badge-sky: #5b8fcc;
      --badge-lavender: #8b7cc2;
      --badge-peach: #d4895a;
      --badge-pink: #c96b6b;
    }
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Lexend', system-ui, -apple-system, sans-serif;
      font-size: 14px;
      line-height: 1.5;
      background: var(--bg);
      color: var(--text);
      padding: 24px max(20px, calc((100% - 1360px) / 2));
    }
    header {
      background: var(--panel);
      border: 2px solid var(--border);
      border-radius: 10px;
      padding: 20px 24px;
      margin-bottom: 20px;
      box-shadow: var(--shadow);
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    header h1 {
      font-size: 24px;
      font-weight: 800;
      letter-spacing: -0.02em;
      display: flex;
      align-items: center;
      gap: 10px;
    }
    header .header-badge {
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      padding: 3px 8px;
      background: var(--badge-yellow);
      border: 1.5px solid var(--border);
      border-radius: 4px;
      box-shadow: var(--shadow-sm);
    }
    header p {
      color: var(--text-muted);
      font-size: 13px;
      font-weight: 600;
      width: 100%;
    }
    .panel {
      background: var(--panel);
      border: 2px solid var(--border);
      border-radius: 10px;
      padding: 20px;
      margin-bottom: 20px;
      box-shadow: var(--shadow);
    }
    .search-row {
      margin-bottom: 16px;
    }
    .search-input {
      width: 100%;
      font-size: 15px;
      font-weight: 700;
      padding: 10px 14px;
      border: 2px solid var(--border);
      border-radius: 6px;
      outline: none;
      box-shadow: var(--shadow-sm);
      font-family: inherit;
      background: #ffffff;
      color: var(--text);
    }
    .search-input:focus {
      background: #fffbeb;
      border-color: var(--accent);
    }
    .filter-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 14px;
      margin-bottom: 16px;
    }
    .filter-field {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }
    .filter-lbl {
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--text);
    }
    .filter-select {
      width: 100%;
      height: 125px;
      border: 2px solid var(--border);
      border-radius: 6px;
      padding: 6px;
      font-family: inherit;
      font-size: 12px;
      font-weight: 600;
      background: #fff;
      outline: none;
      box-shadow: var(--shadow-sm);
    }
    .filter-select option {
      padding: 4px 6px;
      border-radius: 3px;
      margin-bottom: 1px;
      font-weight: 600;
    }
    .filter-select option:checked {
      background: #333333;
      color: #ffffff;
      font-weight: 800;
    }
    .filter-select option[hidden] {
      display: none;
    }
    .filter-select option:disabled {
      color: #a1a1aa;
      font-style: italic;
      background: #f4f4f5;
    }
    .filter-hint {
      font-size: 11px;
      font-weight: 700;
      color: var(--text-muted);
    }
    .action-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
      border-top: 2px dashed #e4e4e7;
      padding-top: 14px;
    }
    .btn {
      padding: 8px 14px;
      border: 2px solid var(--border);
      border-radius: 6px;
      font-weight: 800;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      cursor: pointer;
      font-family: inherit;
      box-shadow: var(--shadow-sm);
      transition: transform 0.08s ease, box-shadow 0.08s ease;
      background: #ffffff;
      color: var(--text);
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .btn:hover { transform: translate(-1px, -1px); box-shadow: 3px 3px 0 var(--border); background: #f0f0eb; }
    .btn:active { transform: translate(1px, 1px); box-shadow: 1px 1px 0 var(--border); }
    .btn-primary {
      background: var(--badge-yellow);
      color: var(--text);
    }
    .btn-secondary {
      background: #ffffff;
      color: var(--text);
    }
    .view-switch {
      display: inline-flex;
      border: 2px solid var(--border);
      border-radius: 6px;
      box-shadow: var(--shadow-sm);
      overflow: hidden;
      background: #ffffff;
    }
    .btn-view {
      border: none;
      border-right: 1.5px solid var(--border);
      border-radius: 0;
      padding: 8px 14px;
      font-weight: 800;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      cursor: pointer;
      font-family: inherit;
      background: #ffffff;
      color: var(--text);
      transition: background 0.1s ease;
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .btn-view:last-child {
      border-right: none;
    }
    .btn-view:hover {
      background: #f0f0eb;
    }
    .btn-view.active {
      background: var(--badge-yellow);
      color: #000000;
    }
    .status-summary {
      display: flex;
      justify-content: space-between;
      align-items: center;
      flex-wrap: wrap;
      gap: 10px;
      margin: 16px 0 14px;
      font-size: 13px;
    }
    .status-summary strong {
      font-weight: 800;
      font-size: 15px;
      letter-spacing: -0.01em;
    }
    .status-badge {
      font-size: 12px;
      font-weight: 800;
      padding: 3px 8px;
      border: 1.5px solid var(--border);
      border-radius: 4px;
      background: #ffffff;
      box-shadow: 1.5px 1.5px 0 var(--border);
    }
    .results-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(360px, 1fr));
      gap: 16px;
    }
    .results-grid.mode-tables {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .rec-card {
      background: var(--panel);
      border: 2px solid var(--border);
      border-radius: 10px;
      padding: 16px 18px;
      box-shadow: var(--shadow);
      display: flex;
      flex-direction: column;
      gap: 10px;
      transition: transform 0.12s ease, box-shadow 0.12s ease;
      contain: content;
    }
    .rec-card:hover {
      transform: translate(-2px, -2px);
      box-shadow: var(--shadow-hover);
    }
    .rec-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
      border-bottom: 1.5px solid var(--border);
      padding-bottom: 10px;
    }
    .rec-title-wrap {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .rec-title {
      font-size: 17px;
      font-weight: 800;
      color: var(--text);
      line-height: 1.25;
      word-break: break-word;
    }
    .rec-badges {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      justify-content: flex-end;
    }
    .badge {
      display: inline-flex;
      align-items: center;
      font-size: 11px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      padding: 2px 7px;
      border-radius: 4px;
      border: 1.5px solid var(--border);
      background: #e2e8f0;
      color: var(--text);
      box-shadow: 1.5px 1.5px 0 var(--border);
    }
    .badge-pos { background: var(--badge-lavender); }
    .badge-level { background: var(--badge-mint); }
    .badge-theme { background: var(--badge-sky); }
    .badge-category { background: var(--badge-peach); }
    .badge-src { background: var(--badge-yellow); }
    .badge-comp { background: var(--badge-mint); font-size: 10px; }
    .badge-error { background: #fee2e2; color: #991b1b; }
    .badge-correct { background: #dcfce7; color: #166534; }
    .badge-c1 { background: var(--badge-pink); }
    .badge-c2 { background: #e0e7ff; }
    .badge-c3 { background: #fef3c7; }

    .rec-body-content {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }
    .rec-desc {
      font-size: 13px;
      line-height: 1.6;
      white-space: pre-line;
      color: var(--text);
      background: #fdfdfa;
      border-left: 3.5px solid var(--border);
      padding: 8px 12px;
      border-radius: 0 4px 4px 0;
      word-break: break-word;
    }
    .desc-label {
      font-weight: 800;
      text-transform: uppercase;
      font-size: 10.5px;
      letter-spacing: 0.4px;
      color: var(--text-muted);
    }

    /* Structured Criteria Comments Box */
    .crit-comments-container {
      display: flex;
      flex-direction: column;
      gap: 6px;
      background: #ffffff;
      border: 2px solid var(--border);
      border-radius: 8px;
      padding: 10px;
      box-shadow: 2px 2px 0 var(--border);
    }
    .crit-comments-header {
      font-size: 10.5px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: var(--text-muted);
      border-bottom: 1.5px dashed #e4e4e7;
      padding-bottom: 4px;
      margin-bottom: 2px;
    }
    .crit-level-card {
      display: flex;
      gap: 10px;
      align-items: flex-start;
      background: #fdfdfa;
      border: 1.5px solid var(--border);
      border-radius: 6px;
      padding: 6px 10px;
      box-shadow: 1.5px 1.5px 0 var(--border);
    }
    .crit-level-badge-wrap {
      flex-shrink: 0;
    }
    .crit-level-badge {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 28px;
      padding: 2px 6px;
      font-weight: 800;
      font-size: 11px;
      border: 1.5px solid var(--border);
      border-radius: 4px;
      box-shadow: 1px 1px 0 var(--border);
      text-align: center;
    }
    .crit-level-body {
      font-size: 12px;
      line-height: 1.45;
      color: var(--text);
      font-weight: 600;
      white-space: pre-line;
      word-break: break-word;
    }

    /* Quiz, Phase, and Action Boxes */
    .quiz-options-block {
      display: flex;
      flex-direction: column;
      gap: 4px;
      margin-top: 4px;
    }
    .quiz-option {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 10px;
      background: #f8fafc;
      border: 1.5px solid var(--border);
      border-radius: 6px;
      font-size: 12px;
      font-weight: 600;
    }
    .quiz-correct {
      background: #dcfce7;
      border-color: #166534;
      font-weight: 800;
      color: #14532d;
    }
    .action-box {
      border: 1.5px solid var(--border);
      border-radius: 6px;
      padding: 8px 10px;
      font-size: 12px;
      box-shadow: 1.5px 1.5px 0 var(--border);
    }
    .action-box-title {
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      margin-bottom: 2px;
    }
    .quote-box {
      font-size: 14px;
      font-style: italic;
      font-weight: 600;
      padding: 10px 14px;
      background: #f8fafc;
      border-left: 4px solid var(--border);
      border-radius: 0 6px 6px 0;
    }

    .rec-fields {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
      gap: 6px 10px;
      font-size: 12px;
      margin-top: auto;
    }
    .field-pill {
      background: #f4f4f5;
      border: 1.5px solid var(--border);
      border-radius: 4px;
      padding: 4px 8px;
      box-shadow: 1.5px 1.5px 0 var(--border);
      display: flex;
      flex-direction: column;
      gap: 1px;
      overflow: hidden;
    }
    .field-pill.full-width {
      grid-column: 1 / -1;
    }
    .field-key {
      font-size: 9.5px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      color: var(--text-muted);
    }
    .field-val {
      font-weight: 700;
      color: var(--text);
      word-break: break-word;
    }
    .thresholds-wrap, .swatches-wrap, .comp-wrap, .thresholds-cell, .colors-cell, .tags-cell {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
      align-items: center;
      margin-top: 2px;
    }
    .threshold-pill, .threshold-tag, .badge-tag {
      display: inline-flex;
      align-items: center;
      padding: 2px 6px;
      border-radius: 4px;
      font-size: 11px;
      font-weight: 700;
      color: #000;
      border: 1.5px solid var(--border);
      box-shadow: 1px 1px 0 var(--border);
      background: #f4f4f5;
    }
    .color-badge, .color-pill {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 2px 6px;
      border: 1.5px solid var(--border);
      border-radius: 4px;
      background: #fff;
      font-size: 10.5px;
      font-weight: 700;
      box-shadow: 1px 1px 0 var(--border);
    }
    .color-dot {
      width: 9px;
      height: 9px;
      border-radius: 2px;
      border: 1px solid #000;
      display: inline-block;
    }
    .empty-state {
      grid-column: 1 / -1;
      background: #ffffff;
      border: 3px dashed var(--border);
      border-radius: 8px;
      padding: 48px 20px;
      text-align: center;
      color: var(--text-muted);
      font-weight: 800;
      font-size: 15px;
      box-shadow: var(--shadow);
    }

    /* Comparison Sections for Identical Titles (Cards View) */
    .rec-group-section {
      grid-column: 1 / -1;
      background: #ffffff;
      border: 3px solid var(--border);
      border-radius: 8px;
      box-shadow: var(--shadow);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      margin-bottom: 8px;
    }
    .rec-group-header {
      background: var(--badge-yellow);
      border-bottom: 2.5px solid var(--border);
      padding: 12px 18px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px;
    }
    .rec-group-title-wrap {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .rec-group-title-label {
      font-size: 10px;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: 0.6px;
      color: #854d0e;
    }
    .rec-group-title {
      font-size: 18px;
      font-weight: 900;
      color: #000;
      letter-spacing: -0.01em;
    }
    .rec-group-count-badge {
      font-size: 11px;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      background: #000;
      color: #fff;
      padding: 4px 10px;
      border-radius: 4px;
      box-shadow: 1.5px 1.5px 0 var(--border);
    }
    .rec-comparison-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(320px, 1fr));
      gap: 14px;
      padding: 16px;
      background: #f8fafc;
    }
    .rec-comparison-card {
      background: #ffffff;
      border: 2px solid var(--border);
      border-radius: 6px;
      padding: 14px;
      box-shadow: var(--shadow-sm);
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .rec-comparison-card-hd {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      border-bottom: 1.5px dashed #cbd5e1;
      padding-bottom: 6px;
    }
    .rec-variant-badge {
      font-size: 10px;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      background: #e0e7ff;
      color: #3730a3;
      padding: 2px 7px;
      border-radius: 3px;
      border: 1px solid #000;
    }

    /* Table Sections for Tables View */
    .rec-table-section {
      width: 100%;
      background: #ffffff;
      border: 2px solid var(--border);
      border-radius: 10px;
      box-shadow: var(--shadow);
      overflow: hidden;
      margin-bottom: 8px;
    }
    .rec-table-header {
      background: var(--badge-yellow);
      border-bottom: 2px solid var(--border);
      padding: 12px 18px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px;
    }
    .rec-table-title-wrap {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .rec-table-title-label {
      font-size: 10px;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: 0.6px;
      color: #854d0e;
    }
    .rec-table-title {
      font-size: 17px;
      font-weight: 900;
      color: #000000;
      letter-spacing: -0.01em;
    }
    .rec-table-wrap {
      overflow-x: auto;
      width: 100%;
      background: #ffffff;
    }
    .rec-table {
      width: 100%;
      border-collapse: collapse;
      text-align: left;
      font-size: 12.5px;
    }
    .rec-table th {
      background: #f0f0eb;
      color: var(--text);
      font-weight: 800;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      border-bottom: 2px solid var(--border);
      border-right: 1.5px solid #e2e8f0;
      padding: 10px 12px;
      white-space: nowrap;
      user-select: none;
    }
    .rec-table th:last-child {
      border-right: none;
    }
    .sortable-th {
      cursor: pointer;
      transition: background 0.1s ease, color 0.1s ease;
    }
    .sortable-th:hover {
      background: #fffbeb;
    }
    .sortable-th.active-sort {
      background: #e2c96e;
      color: #000000;
    }
    .sort-arrow {
      margin-left: 6px;
      font-size: 10px;
      opacity: 0.6;
      font-weight: 900;
    }
    .sortable-th.active-sort .sort-arrow {
      opacity: 1;
    }
    .rec-table td {
      border-bottom: 1.5px solid #e2e8f0;
      border-right: 1.5px solid #e2e8f0;
      padding: 10px 12px;
      vertical-align: middle;
      color: var(--text);
    }
    .rec-table td:last-child {
      border-right: none;
    }
    .rec-table tr:last-child td {
      border-bottom: none;
    }
    .rec-table tr:nth-child(even) td {
      background: #fafaf8;
    }
    .rec-table tr:hover td {
      background: #fefce8;
    }
    .table-crit-comments {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .table-crit-row {
      display: flex;
      gap: 6px;
      align-items: baseline;
      font-size: 11.5px;
      line-height: 1.35;
    }
    .table-options-list {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
    }
    .table-option-item {
      display: inline-flex;
      align-items: center;
      padding: 2px 7px;
      border-radius: 4px;
      border: 1.5px solid var(--border);
      background: #f8fafc;
      font-size: 11px;
      font-weight: 600;
      box-shadow: 1px 1px 0 var(--border);
    }
    .table-option-item.opt-correct {
      background: #dcfce7;
      border-color: #166534;
      color: #14532d;
      font-weight: 800;
    }
    .table-cell-text {
      display: block;
      word-break: break-word;
    }
    .table-cell-text.long-text {
      max-width: 420px;
      white-space: pre-line;
      line-height: 1.45;
    }
    .desc-bullet-list {
      margin: 4px 0 2px 18px;
      padding: 0;
      list-style-type: disc;
    }
    .desc-bullet-list li {
      margin-bottom: 3px;
      line-height: 1.45;
      font-size: 12.5px;
      color: var(--text);
    }
    .desc-bullet-list li:last-child {
      margin-bottom: 0;
    }

    /* Settings Modal / Menu */
    .settings-backdrop {
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.45);
      backdrop-filter: blur(2px);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 2000;
      padding: 20px;
    }
    .settings-backdrop.hidden {
      display: none !important;
    }
    .settings-modal {
      background: var(--panel);
      border: 3px solid var(--border);
      border-radius: 10px;
      box-shadow: 6px 6px 0 #555555;
      max-width: 680px;
      width: 100%;
      max-height: 85vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      animation: popIn 0.15s ease-out;
    }
    @keyframes popIn {
      from { transform: scale(0.96); opacity: 0; }
      to { transform: scale(1); opacity: 1; }
    }
    .settings-modal-header {
      background: var(--badge-yellow);
      border-bottom: 2.5px solid var(--border);
      padding: 12px 18px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .settings-modal-title {
      font-size: 16px;
      font-weight: 900;
      letter-spacing: -0.01em;
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .btn-close-modal {
      background: #fee2e2;
      color: #991b1b;
      border: 2px solid var(--border);
      border-radius: 6px;
      width: 28px;
      height: 28px;
      font-weight: 900;
      font-size: 16px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      box-shadow: 1.5px 1.5px 0 var(--border);
      transition: transform 0.08s ease;
    }
    .btn-close-modal:hover {
      background: #fca5a5;
      transform: translate(-1px, -1px);
    }
    .settings-modal-body {
      padding: 16px 18px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .settings-section {
      background: #fdfdfa;
      border: 2px solid var(--border);
      border-radius: 8px;
      padding: 12px 14px;
      box-shadow: 2px 2px 0 var(--border);
    }
    .settings-section-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 4px;
      flex-wrap: wrap;
      gap: 8px;
    }
    .settings-section-header h4 {
      font-size: 13px;
      font-weight: 900;
      text-transform: uppercase;
      letter-spacing: 0.5px;
    }
    .settings-section-desc {
      font-size: 11.5px;
      color: var(--text-muted);
      font-weight: 600;
      margin-bottom: 10px;
    }
    .settings-quick-actions {
      display: flex;
      gap: 6px;
    }
    .btn-quick {
      background: #ffffff;
      border: 1.5px solid var(--border);
      border-radius: 4px;
      padding: 2px 8px;
      font-size: 10.5px;
      font-weight: 800;
      cursor: pointer;
      text-transform: uppercase;
      box-shadow: 1px 1px 0 var(--border);
      font-family: inherit;
    }
    .btn-quick:hover {
      background: #f0f0eb;
      transform: translate(-0.5px, -0.5px);
    }
    .settings-checkbox-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
      gap: 8px;
    }
    .setting-check-item {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 10px;
      background: #ffffff;
      border: 1.5px solid var(--border);
      border-radius: 6px;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
      user-select: none;
      box-shadow: 1px 1px 0 var(--border);
      transition: background 0.1s ease;
    }
    .setting-check-item:hover {
      background: #fffbeb;
    }
    .setting-check-item input[type="checkbox"] {
      width: 15px;
      height: 15px;
      accent-color: #333333;
      cursor: pointer;
    }
    .settings-modal-footer {
      border-top: 2px solid var(--border);
      padding: 12px 18px;
      background: #fafaf8;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 10px;
    }

    @media (max-width: 650px) {
      body { padding: 12px; }
      .filter-grid { grid-template-columns: 1fr; }
      .results-grid { grid-template-columns: 1fr; }
    }
    .col-hidden { display: none !important; }
    @page {
      margin: 12mm 10mm;
      size: auto;
    }
    @media print {
      *, *:before, *:after {
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      body {
        background: #ffffff !important;
        padding: 0 !important;
        font-size: 10pt !important;
        color: #1e293b !important;
      }
      .panel, .action-bar, header p, .header-badge, .settings-backdrop, .toast, .btn-view, .btn-quick, .search-row, .filter-grid, #view-switch, #status-summary, .filter-hint, .btn-close-modal, .pagination-controls {
        display: none !important;
      }
      header {
        margin-bottom: 12px !important;
        border-bottom: 2px solid #333333 !important;
        padding-bottom: 6px !important;
      }
      header h1 {
        font-size: 18pt !important;
        color: #1e293b !important;
      }
      .results-grid {
        display: block !important;
        gap: 0 !important;
      }
      .rec-card {
        box-shadow: none !important;
        border: 1.5px solid #333333 !important;
        break-inside: avoid !important;
        page-break-inside: avoid !important;
        margin-bottom: 12px !important;
        background: #ffffff !important;
      }
      .rec-group-section {
        box-shadow: none !important;
        border: 1.5px solid #333333 !important;
        break-inside: avoid !important;
        page-break-inside: avoid !important;
        margin-bottom: 14px !important;
      }
      .rec-comparison-card {
        box-shadow: none !important;
        border: 1.5px solid #333333 !important;
        break-inside: avoid !important;
        page-break-inside: avoid !important;
        margin-bottom: 8px !important;
      }
      .rec-table-section {
        box-shadow: none !important;
        border: 1.5px solid #333333 !important;
        break-inside: auto !important;
        page-break-inside: auto !important;
        margin-bottom: 14px !important;
        background: #ffffff !important;
      }
      .rec-table-header {
        border-bottom: 1.5px solid #333333 !important;
      }
      .rec-table-wrap {
        overflow: visible !important;
      }
      .rec-table {
        width: 100% !important;
        border-collapse: collapse !important;
        page-break-inside: auto !important;
        break-inside: auto !important;
      }
      .rec-table thead {
        display: table-header-group !important;
      }
      .rec-table tr {
        break-inside: avoid !important;
        page-break-inside: avoid !important;
      }
      .rec-table th, .rec-table td {
        border: 1.5px solid #333333 !important;
        padding: 6px 8px !important;
        font-size: 9.5pt !important;
      }
      .sort-arrow {
        display: none !important;
      }
      th[style*="display: none"], td[style*="display: none"], .col-hidden {
        display: none !important;
      }
      .desc-bullet-list {
        margin: 2px 0 2px 0 !important;
        padding-left: 16px !important;
      }
      .desc-bullet-item {
        margin-bottom: 2px !important;
      }
    }
  </style>
</head>
<body>
  <header>
    <h1>
      <span>${escHtml(label)}</span>
      <span class="header-badge">Interactive Explorer</span>
    </h1>
    <p>Offline interactive database &amp; cascaded faceted search · Exported from Class Management Tools</p>
  </header>

  <section class="panel">
    <div class="search-row" id="search-row">
      <input type="search" id="search-box" class="search-input" placeholder="Search keywords, details, descriptors across all columns…">
    </div>

    <div class="filter-grid" id="filters-container">
      ${colsMeta.map(col => {
        const uniqueVals = columnUniqueMap[col.key] || [];
        return `<div class="filter-field" data-filter-col="${escHtml(col.key)}">
          <label class="filter-lbl" for="filter-${escHtml(col.key)}">${escHtml(col.label)}</label>
          <select id="filter-${escHtml(col.key)}" class="filter-select" data-col="${escHtml(col.key)}" multiple>
            ${uniqueVals.map(v => `<option value="${escHtml(v)}">${escHtml(v)}</option>`).join('')}
          </select>
          <div class="filter-hint" id="hint-${escHtml(col.key)}">${uniqueVals.length} available</div>
        </div>`;
      }).join('')}
    </div>

    <div class="action-bar">
      <button type="button" class="btn btn-secondary" id="btn-reset">Reset Filters</button>
      <button type="button" class="btn btn-primary" id="btn-csv">Download Filtered CSV</button>
      <button type="button" class="btn btn-secondary" id="btn-print-export">Print</button>
      <button type="button" class="btn btn-secondary" id="btn-settings">⚙ Display Settings</button>
      <div class="view-switch" id="view-switch">
        <button type="button" class="btn-view active" id="btn-view-cards"> Cards</button>
        <button type="button" class="btn-view" id="btn-view-tables"> Tables</button>
      </div>
      <span class="filter-hint" style="margin-left:auto;">Hold Ctrl/Cmd to multi-select. No selection = all included.</span>
    </div>
  </section>

  <div class="status-summary" id="status-summary">
    <strong id="match-count">0 records matching</strong>
    <span class="status-badge" id="filter-state">No filters active</span>
  </div>

  <section class="results-grid mode-cards" id="results-grid"></section>

  <!-- Display & Visibility Settings Modal -->
  <div id="settings-backdrop" class="settings-backdrop hidden">
    <div class="settings-modal" id="settings-modal">
      <div class="settings-modal-header">
        <div class="settings-modal-title">
          <span>⚙</span> <span>Display &amp; Visibility Settings</span>
        </div>
        <button type="button" class="btn-close-modal" id="btn-settings-close" title="Close Settings">×</button>
      </div>
      <div class="settings-modal-body">
        
        <div class="settings-section">
          <div class="settings-section-header">
            <h4>Visible Columns &amp; Fields</h4>
            <div class="settings-quick-actions">
              <button type="button" class="btn-quick" id="btn-cols-show-all">Show All</button>
              <button type="button" class="btn-quick" id="btn-cols-hide-all">Hide All</button>
            </div>
          </div>
          <p class="settings-section-desc">Toggle which fields and columns appear in Cards and Tables views.</p>
          <div class="settings-checkbox-grid" id="settings-col-list"></div>
        </div>

        <div class="settings-section">
          <div class="settings-section-header">
            <h4>UI Sections &amp; Elements</h4>
            <div class="settings-quick-actions">
              <button type="button" class="btn-quick" id="btn-elems-show-all">Show All</button>
              <button type="button" class="btn-quick" id="btn-elems-hide-all">Hide All</button>
            </div>
          </div>
          <p class="settings-section-desc">Show or hide major interactive panels and visual elements.</p>
          <div class="settings-checkbox-grid" id="settings-element-list"></div>
        </div>

      </div>
      <div class="settings-modal-footer">
        <button type="button" class="btn btn-secondary" id="btn-settings-reset">Restore Defaults</button>
        <button type="button" class="btn btn-primary" id="btn-settings-done">Done</button>
      </div>
    </div>
  </div>

  <script>
    const ROWS = ${JSON.stringify(datasetRows).replace(/<\/script/gi, '<\\/script')};
    const COLS = ${JSON.stringify(colsMeta).replace(/<\/script/gi, '<\\/script')};
    const ALL_UNIQUE_VALUES = ${JSON.stringify(columnUniqueMap).replace(/<\/script/gi, '<\\/script')};
    const TITLE_COL = ${JSON.stringify(primaryCol).replace(/<\/script/gi, '<\\/script')};

    const UI_ELEMENTS_CONFIG = [
      { key: 'search', label: 'Search Bar' },
      { key: 'filters', label: 'Filter Dropdowns Grid' },
      { key: 'filterHints', label: 'Filter Counts & Hints' },
      { key: 'status', label: 'Summary & Filter Status' },
      { key: 'badges', label: 'Card Badges' },
      { key: 'fields', label: 'Card Attribute Pills' },
      { key: 'body', label: 'Descriptions & Criteria' },
      { key: 'bulletOnLinebreaks', label: 'Bullet Points on Linebreaks' },
      { key: 'rowNumbers', label: 'Table Row Numbers (#)' },
      { key: 'hideFilterIfColHidden', label: 'Hide Filter if Column Hidden' }
    ];

    let currentViewMode = 'cards';
    let sortColumnKey = '';
    let sortDirection = 'asc';
    let hiddenCols = new Set();
    let hiddenElements = new Set();

    const $ = id => document.getElementById(id);
    const searchInput = $('search-box');
    const filtersContainer = $('filters-container');
    const resultsGrid = $('results-grid');
    const matchCount = $('match-count');
    const filterState = $('filter-state');
    const resetBtn = $('btn-reset');
    const csvBtn = $('btn-csv');

    function esc(s) {
      return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function getStorageKey() {
      return 'cmt_interactive_export_' + (location.pathname || '') + '_' + encodeURIComponent(document.title || 'db');
    }

    function saveSettings() {
      try {
        const state = {
          hiddenCols: Array.from(hiddenCols),
          hiddenElements: Array.from(hiddenElements),
          currentViewMode
        };
        localStorage.setItem(getStorageKey(), JSON.stringify(state));
      } catch (err) {}
    }

    function loadSettings() {
      try {
        const saved = localStorage.getItem(getStorageKey());
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed.hiddenCols)) hiddenCols = new Set(parsed.hiddenCols);
          if (Array.isArray(parsed.hiddenElements)) hiddenElements = new Set(parsed.hiddenElements);
          if (parsed.currentViewMode && (parsed.currentViewMode === 'cards' || parsed.currentViewMode === 'tables')) {
            currentViewMode = parsed.currentViewMode;
          }
        }
      } catch (err) {}
    }

    function setViewMode(mode) {
      currentViewMode = mode;
      saveSettings();
      const btnCards = $('btn-view-cards');
      const btnTables = $('btn-view-tables');
      if (btnCards) btnCards.classList.toggle('active', mode === 'cards');
      if (btnTables) btnTables.classList.toggle('active', mode === 'tables');
      resultsGrid.classList.toggle('mode-cards', mode === 'cards');
      resultsGrid.classList.toggle('mode-tables', mode === 'tables');
      render();
    }
    window.setViewMode = setViewMode;

    function handleTableSort(colKey) {
      if (sortColumnKey === colKey) {
        sortDirection = (sortDirection === 'asc') ? 'desc' : 'asc';
      } else {
        sortColumnKey = colKey;
        sortDirection = 'asc';
      }
      render();
    }
    window.handleTableSort = handleTableSort;

    function openSettingsMenu(e) {
      if (e) e.stopPropagation();
      buildSettingsForm();
      const bd = $('settings-backdrop');
      if (bd) bd.classList.remove('hidden');
    }
    window.openSettingsMenu = openSettingsMenu;

    function closeSettingsMenu(e) {
      if (e && e.target !== $('settings-backdrop') && !e.target.classList.contains('btn-close-modal') && !e.target.closest('.btn-close-modal') && e.target.id !== 'btn-settings-done') {
        return;
      }
      const bd = $('settings-backdrop');
      if (bd) bd.classList.add('hidden');
    }
    window.closeSettingsMenu = closeSettingsMenu;

    function buildSettingsForm() {
      const colContainer = $('settings-col-list');
      const elemContainer = $('settings-element-list');

      if (colContainer) {
        colContainer.innerHTML = COLS.map(col => {
          const isVisible = !hiddenCols.has(col.key);
          return '<label class="setting-check-item">' +
            '<input type="checkbox" data-settings-col="' + esc(col.key) + '" ' + (isVisible ? 'checked' : '') + '>' +
            '<span>' + esc(col.label) + '</span>' +
          '</label>';
        }).join('');
      }

      if (elemContainer) {
        elemContainer.innerHTML = UI_ELEMENTS_CONFIG.map(elem => {
          const isVisible = !hiddenElements.has(elem.key);
          return '<label class="setting-check-item">' +
            '<input type="checkbox" data-settings-elem="' + esc(elem.key) + '" ' + (isVisible ? 'checked' : '') + '>' +
            '<span>' + esc(elem.label) + '</span>' +
          '</label>';
        }).join('');
      }
    }

    function toggleColVisibility(colKey, isVisible) {
      if (isVisible) {
        hiddenCols.delete(colKey);
      } else {
        hiddenCols.add(colKey);
      }
      saveSettings();
      applyVisibility();
      render();
    }
    window.toggleColVisibility = toggleColVisibility;

    function toggleElementVisibility(elemKey, isVisible) {
      if (isVisible) {
        hiddenElements.delete(elemKey);
      } else {
        hiddenElements.add(elemKey);
      }
      saveSettings();
      applyVisibility();
      render();
    }
    window.toggleElementVisibility = toggleElementVisibility;

    function setAllColumnsVisible(visible) {
      if (visible) {
        hiddenCols.clear();
      } else {
        COLS.forEach(c => hiddenCols.add(c.key));
      }
      saveSettings();
      buildSettingsForm();
      applyVisibility();
      render();
    }
    window.setAllColumnsVisible = setAllColumnsVisible;

    function setAllElementsVisible(visible) {
      if (visible) {
        hiddenElements.clear();
      } else {
        UI_ELEMENTS_CONFIG.forEach(e => {
          if (e.key !== 'hideFilterIfColHidden') hiddenElements.add(e.key);
        });
      }
      saveSettings();
      buildSettingsForm();
      applyVisibility();
      render();
    }
    window.setAllElementsVisible = setAllElementsVisible;

    function resetSettingsDefaults() {
      hiddenCols.clear();
      hiddenElements.clear();
      saveSettings();
      buildSettingsForm();
      applyVisibility();
      render();
    }
    window.resetSettingsDefaults = resetSettingsDefaults;

    function applyVisibility() {
      const searchRow = $('search-row');
      const filtersGrid = $('filters-container');
      const statusSummary = $('status-summary');
      
      if (searchRow) searchRow.style.display = hiddenElements.has('search') ? 'none' : '';
      if (filtersGrid) filtersGrid.style.display = hiddenElements.has('filters') ? 'none' : '';
      if (statusSummary) statusSummary.style.display = hiddenElements.has('status') ? 'none' : '';

      const hideFilterIfHidden = hiddenElements.has('hideFilterIfColHidden');
      COLS.forEach(col => {
        const fieldEl = document.querySelector('.filter-field[data-filter-col="' + col.key + '"]');
        if (fieldEl) {
          if (hideFilterIfHidden && hiddenCols.has(col.key)) {
            fieldEl.style.display = 'none';
          } else {
            fieldEl.style.display = '';
          }
        }
      });

      const hideHints = hiddenElements.has('filterHints');
      document.querySelectorAll('.filter-hint').forEach(el => {
        el.style.display = hideHints ? 'none' : '';
      });
    }

    function getActiveFilters() {
      const active = {};
      filtersContainer.querySelectorAll('select[data-col]').forEach(sel => {
        const col = sel.dataset.col;
        const selected = Array.from(sel.selectedOptions).map(o => o.value);
        if (selected.length > 0) active[col] = new Set(selected);
      });
      return active;
    }

    function matchesFilters(row, active, excludeColKey) {
      for (const [col, selSet] of Object.entries(active)) {
        if (excludeColKey && col === excludeColKey) continue;
        const raw = row[col];
        if (raw === undefined || raw === null) return false;
        if (typeof raw === 'object' && !Array.isArray(raw)) {
          const keys = Object.keys(raw);
          const hasAny = Array.from(selSet).some(v => keys.some(k => k.toLowerCase() === v.toLowerCase()));
          if (!hasAny) return false;
        } else if (Array.isArray(raw)) {
          const hasAny = Array.from(selSet).some(v => raw.some(item => String(item).trim().toLowerCase() === v.toLowerCase()));
          if (!hasAny) return false;
        } else {
          const str = String(raw).trim();
          if (!str) return false;
          if (str.includes(';')) {
            const parts = str.split(';').map(s => s.trim().toLowerCase());
            const hasAny = Array.from(selSet).some(v => parts.includes(v.toLowerCase()));
            if (!hasAny) return false;
          } else {
            const lowerRaw = str.toLowerCase();
            const hasMatch = Array.from(selSet).some(v => v.toLowerCase() === lowerRaw);
            if (!hasMatch) return false;
          }
        }
      }
      return true;
    }

    function getCandidateRows(excludeColKey) {
      const q = (searchInput.value || '').trim().toLowerCase();
      const active = getActiveFilters();
      return ROWS.filter(row => {
        if (!matchesFilters(row, active, excludeColKey)) return false;
        if (!q) return true;
        return Object.values(row).some(v => {
          if (v === undefined || v === null) return false;
          if (typeof v === 'object') {
            return JSON.stringify(v).toLowerCase().includes(q);
          }
          return String(v).toLowerCase().includes(q);
        });
      });
    }

    function getComparableValue(row, colKey) {
      if (!colKey) return '';
      const raw = row[colKey];
      if (raw === undefined || raw === null) return '';
      if (typeof raw === 'object' && !Array.isArray(raw)) {
        return Object.keys(raw).join(' ');
      }
      if (Array.isArray(raw)) {
        return raw.join(' ');
      }
      return String(raw).trim();
    }

    function compareRows(a, b, colKey, dir) {
      const valA = getComparableValue(a, colKey);
      const valB = getComparableValue(b, colKey);
      const numA = parseFloat(valA);
      const numB = parseFloat(valB);
      let res = 0;
      if (!isNaN(numA) && !isNaN(numB) && String(numA) === valA.trim() && String(numB) === valB.trim()) {
        res = numA - numB;
      } else {
        res = valA.localeCompare(valB, undefined, { numeric: true, sensitivity: 'base' });
      }
      return dir === 'desc' ? -res : res;
    }

    function getScoreLevelColor(lvl) {
      const str = String(lvl ?? '').trim().toLowerCase();
      const num = parseFloat(str);
      if (!isNaN(num)) {
        if (num >= 5.5) return { bg: '#bbf7d0', fg: '#000000' };
        if (num >= 4.5) return { bg: '#d9f99d', fg: '#000000' };
        if (num >= 3.5) return { bg: '#fef08a', fg: '#000000' };
        if (num >= 2.5) return { bg: '#fed7aa', fg: '#000000' };
        if (num >= 1.5) return { bg: '#fecdd3', fg: '#000000' };
        return { bg: '#fca5a5', fg: '#000000' };
      }
      if (str.startsWith('a') || str.includes('excel') || str.includes('high')) return { bg: '#bbf7d0', fg: '#000000' };
      if (str.startsWith('b') || str.includes('good')) return { bg: '#bae6fd', fg: '#000000' };
      if (str.startsWith('c') || str.includes('adeq') || str.includes('pass')) return { bg: '#fef08a', fg: '#000000' };
      if (str.startsWith('d') || str.includes('limit')) return { bg: '#fed7aa', fg: '#000000' };
      if (str.startsWith('e') || str.startsWith('f') || str.includes('insuff')) return { bg: '#fecdd3', fg: '#000000' };
      return { bg: '#e2e8f0', fg: '#000000' };
    }

    function getBadgeClass(key) {
      const k = String(key || '').toLowerCase();
      if (k === 'pos' || k === 'partofspeech' || k === 'grammar') return 'badge badge-pos';
      if (k === 'level' || k === 'cefr') return 'badge badge-level';
      if (k === 'theme' || k === 'topic') return 'badge badge-theme';
      if (k === 'category') return 'badge badge-category';
      if (k === '_src') return 'badge badge-src';
      let hash = 0;
      for (let i = 0; i < k.length; i++) hash = ((hash << 5) - hash) + k.charCodeAt(i);
      const idx = Math.abs(hash) % 3;
      return idx === 0 ? 'badge badge-c1' : (idx === 1 ? 'badge badge-c2' : 'badge badge-c3');
    }

    function updateFilterOptions() {
      const active = getActiveFilters();

      COLS.forEach(col => {
        const sel = $('filter-' + col.key);
        const hint = $('hint-' + col.key);
        if (!sel) return;

        const candidateRows = getCandidateRows(col.key);
        const counts = {};
        candidateRows.forEach(row => {
          const raw = row[col.key];
          if (raw === undefined || raw === null) return;
          if (typeof raw === 'object' && !Array.isArray(raw)) {
            Object.keys(raw).forEach(k => { counts[k] = (counts[k] || 0) + 1; });
          } else if (col.type === 'array' || Array.isArray(raw)) {
            (Array.isArray(raw) ? raw : [raw]).forEach(p => {
              const val = String(p).trim();
              if (val) counts[val] = (counts[val] || 0) + 1;
            });
          } else if (typeof raw === 'string' && raw.includes('; ')) {
            const parts = String(raw).split(';').map(s => s.trim()).filter(Boolean);
            parts.forEach(p => { counts[p] = (counts[p] || 0) + 1; });
          } else {
            const val = String(raw).trim();
            counts[val] = (counts[val] || 0) + 1;
          }
        });

        const activeSet = active[col.key] || new Set();
        let availableDistinct = 0;
        const allVals = ALL_UNIQUE_VALUES[col.key] || [];

        Array.from(sel.options || []).forEach(opt => {
          const val = opt.value;
          const count = counts[val] || 0;
          const isSelected = activeSet.has(val);

          if (count > 0) {
            availableDistinct++;
            opt.hidden = false;
            opt.disabled = false;
            opt.textContent = val + ' (' + count + ')';
            opt.style.color = '';
            opt.style.fontWeight = '';
          } else {
            if (isSelected) {
              opt.hidden = false;
              opt.disabled = false;
              opt.textContent = val + ' (0)';
              opt.style.color = '#dc2626';
              opt.style.fontWeight = '800';
            } else {
              opt.hidden = true;
              opt.disabled = true;
              opt.textContent = val + ' (0)';
              opt.style.color = '';
              opt.style.fontWeight = '';
            }
          }
        });

        if (hint) {
          hint.textContent = availableDistinct + ' of ' + allVals.length + ' available';
        }
      });
    }

    function formatLongDescriptionText(rawVal, isBulletMode) {
      if (rawVal === undefined || rawVal === null || rawVal === '') return '';
      const str = String(rawVal);
      if (isBulletMode && (str.indexOf('\\n') !== -1 || str.indexOf('\\r') !== -1)) {
        const rawLines = str.replace(/\\r/g, '').split('\\n');
        const lines = rawLines.map(l => l.trim()).filter(Boolean);
        if (lines.length > 1) {
          return '<ul class="desc-bullet-list">' + lines.map(line => {
            const cleanLine = line.replace(/^[\\-*•]\\s*/, '');
            return '<li>' + esc(cleanLine) + '</li>';
          }).join('') + '</ul>';
        }
      }
      return esc(str);
    }

    function renderRecordDetails(row, isComparisonView) {
      const badges = [];
      const extraFields = [];
      let longDescHtml = '';

      const hideBadges = hiddenElements.has('badges');
      const hideFields = hiddenElements.has('fields');
      const hideBody = hiddenElements.has('body');

      COLS.forEach(col => {
        if (hiddenCols.has(col.key)) return;
        const rawVal = row[col.key];
        if (rawVal === undefined || rawVal === null || rawVal === '') return;
        if (col.key === TITLE_COL && !isComparisonView) return;
        if (col.key === '_src') {
          if (!hideBadges) badges.push('<span class="badge badge-src">' + esc(rawVal) + '</span>');
          return;
        }

        // Criteria comments
        if (col.key === 'comments' || (col.isStructured && col.key === 'comments')) {
          if (!hideBody) {
            if (typeof rawVal === 'object' && rawVal !== null) {
              const entries = Object.entries(rawVal).filter(([k, v]) => v !== undefined && v !== null && String(v).trim() && !String(v).toLowerCase().includes('object object'));
              if (entries.length) {
                entries.sort((a, b) => {
                  const numA = parseFloat(a[0]);
                  const numB = parseFloat(b[0]);
                  if (!isNaN(numA) && !isNaN(numB)) return numB - numA;
                  return a[0].localeCompare(b[0]);
                });
                const critRowsHtml = entries.map(([lvl, desc]) => {
                  const color = (row.colors && row.colors[lvl]) ? { bg: row.colors[lvl], fg: '#000000' } : getScoreLevelColor(lvl);
                  return '<div class="crit-level-card">' +
                    '<div class="crit-level-badge-wrap">' +
                      '<span class="crit-level-badge" style="background:' + esc(color.bg) + ';color:' + esc(color.fg) + ';">' + esc(lvl) + '</span>' +
                    '</div>' +
                    '<div class="crit-level-body">' + esc(desc) + '</div>' +
                  '</div>';
                }).join('');
                longDescHtml += '<div class="crit-comments-container">' +
                  '<div class="crit-comments-header">Evaluation Criteria Levels &amp; Descriptors</div>' +
                  critRowsHtml +
                '</div>';
                return;
              }
            } else if (typeof rawVal === 'string' && rawVal.includes(':')) {
              const parts = rawVal.split(';').map(s => s.trim()).filter(Boolean);
              const parsed = [];
              parts.forEach(p => {
                const colonIdx = p.indexOf(':');
                if (colonIdx > 0) parsed.push([p.slice(0, colonIdx).trim(), p.slice(colonIdx + 1).trim()]);
              });
              if (parsed.length) {
                parsed.sort((a, b) => (parseFloat(b[0]) || 0) - (parseFloat(a[0]) || 0));
                const critRowsHtml = parsed.map(([lvl, desc]) => {
                  const color = (row.colors && typeof row.colors === 'object' && row.colors[lvl]) ? { bg: row.colors[lvl], fg: '#000000' } : getScoreLevelColor(lvl);
                  return '<div class="crit-level-card">' +
                    '<div class="crit-level-badge-wrap">' +
                      '<span class="crit-level-badge" style="background:' + esc(color.bg) + ';color:' + esc(color.fg) + ';">' + esc(lvl) + '</span>' +
                    '</div>' +
                    '<div class="crit-level-body">' + esc(desc) + '</div>' +
                  '</div>';
                }).join('');
                longDescHtml += '<div class="crit-comments-container">' +
                  '<div class="crit-comments-header">Evaluation Criteria Levels &amp; Descriptors</div>' +
                  critRowsHtml +
                '</div>';
                return;
              }
            }
          } else {
            return;
          }
        }

        // Scale thresholds
        if (col.key === 'thresholds' || (col.isStructured && col.key === 'thresholds')) {
          if (!hideFields && typeof rawVal === 'object' && rawVal !== null) {
            const entries = Object.entries(rawVal).filter(([k, v]) => v !== undefined && v !== null && String(v).trim());
            entries.sort((a, b) => (parseFloat(b[0]) || 0) - (parseFloat(a[0]) || 0));
            const bandsHtml = entries.map(([grade, pct]) => {
              const color = (row.colors && row.colors[grade]) ? row.colors[grade] : getScoreLevelColor(grade).bg;
              return '<span class="threshold-pill" style="background:' + esc(color) + ';border:1.5px solid #000;box-shadow:1.5px 1.5px 0 #000;">' +
                '<strong>' + esc(grade) + '</strong> &ge; ' + esc(pct) + '%' +
              '</span>';
            }).join(' ');
            extraFields.push('<div class="field-pill full-width"><span class="field-key">Thresholds</span><div class="thresholds-wrap">' + bandsHtml + '</div></div>');
            return;
          } else {
            return;
          }
        }

        // Colors
        if (col.key === 'colors' || (col.isStructured && col.key === 'colors')) {
          if (!hideFields && typeof rawVal === 'object' && rawVal !== null) {
            const swatchesHtml = Object.entries(rawVal).map(([k, c]) => {
              return '<span class="color-badge"><span class="color-dot" style="background:' + esc(c) + '"></span> ' + esc(k) + '</span>';
            }).join(' ');
            extraFields.push('<div class="field-pill full-width"><span class="field-key">Colors</span><div class="swatches-wrap">' + swatchesHtml + '</div></div>');
            return;
          } else {
            return;
          }
        }

        // CompetenceIds
        if (col.key === 'competenceIds' || col.key === 'linkedCompetenceIds') {
          if (!hideFields) {
            const arr = Array.isArray(rawVal) ? rawVal : String(rawVal).split(';').map(s => s.trim()).filter(Boolean);
            if (arr.length) {
              const compChipsHtml = arr.map(code => '<span class="badge badge-comp">' + esc(code) + '</span>').join('');
              extraFields.push('<div class="field-pill full-width"><span class="field-key">Competences</span><div class="comp-wrap">' + compChipsHtml + '</div></div>');
              return;
            }
          } else {
            return;
          }
        }

        // Quiz options
        if (col.key === 'options' && (Array.isArray(rawVal) || typeof rawVal === 'string')) {
          if (!hideBody) {
            const opts = Array.isArray(rawVal) ? rawVal : String(rawVal).split(';').map(s => s.trim()).filter(Boolean);
            if (opts.length) {
              const correct = String(row.correctAnswer || row.answer || '').trim().toLowerCase();
              const optsHtml = opts.map(opt => {
                const isCorrect = correct && (opt.trim().toLowerCase() === correct);
                return '<div class="quiz-option' + (isCorrect ? ' quiz-correct' : '') + '">' +
                  (isCorrect ? '<span></span>' : '<span>•</span>') +
                  '<span>' + esc(opt) + '</span>' +
                '</div>';
              }).join('');
              longDescHtml += '<div class="quiz-options-block">' + optsHtml + '</div>';
              return;
            }
          } else {
            return;
          }
        }

        // Lesson phase actions
        if (col.key === 'teacherAction' || col.key === 'studentAction') {
          if (!hideBody) {
            const isTeacher = col.key === 'teacherAction';
            const actionIcon = isTeacher ? '‍ Teacher Action' : '‍ Student Action';
            const actionBg = isTeacher ? '#f0fdf4' : '#eff6ff';
            longDescHtml += '<div class="action-box" style="background:' + actionBg + ';">' +
              '<div class="action-box-title">' + actionIcon + '</div>' +
              '<div>' + esc(rawVal) + '</div>' +
            '</div>';
            return;
          } else {
            return;
          }
        }

        // Errorbanks
        if (col.key === 'error') {
          if (!hideBadges) badges.push('<span class="badge badge-error">❌ ' + esc(rawVal) + '</span>');
          return;
        }
        if (col.key === 'correction') {
          if (!hideBadges) badges.push('<span class="badge badge-correct"> ' + esc(rawVal) + '</span>');
          return;
        }

        // Quotes
        if (col.key === 'quote') {
          if (!hideBody) longDescHtml += '<blockquote class="quote-box">“' + esc(rawVal) + '”</blockquote>';
          return;
        }

        // Detailed description: one bullet per line
        if (col.key === 'detailedDescription') {
          if (!hideBody) {
            const dl = (Array.isArray(rawVal) ? rawVal : String(rawVal).split(/\\r?\\n/)).map(l => String(l).trim().replace(/^[\\-*•]\\s*/, '')).filter(Boolean);
            if (dl.length) longDescHtml += '<div class="rec-desc"><span class="desc-label">' + esc(col.label) + ':</span> <ul class="desc-bullet-list">' + dl.map(l => '<li>' + esc(l) + '</li>').join('') + '</ul></div>';
          }
          return;
        }

        // Long descriptions
        if (col.isLong || col.key === 'description' || col.key === 'comment' || col.key === 'text' || col.key === 'definition' || col.key === 'example' || col.key === 'etymology' || col.key === 'explanation' || col.key === 'sampleTasks') {
          if (!hideBody) {
            const useBullets = !hiddenElements.has('bulletOnLinebreaks');
            const formattedDesc = formatLongDescriptionText(rawVal, useBullets);
            longDescHtml += '<div class="rec-desc"><span class="desc-label">' + esc(col.label) + ':</span> ' + formattedDesc + '</div>';
            return;
          } else {
            return;
          }
        }

        // Badges
        if (col.key === 'pos' || col.key === 'level' || col.key === 'category' || col.key === 'theme' || col.key === 'partofspeech' || col.key === 'cefr' || col.key === 'domain' || col.key === 'scale') {
          if (!hideBadges) badges.push('<span class="' + getBadgeClass(col.key) + '">' + esc(rawVal) + '</span>');
          return;
        }

        if (!hideFields) {
          extraFields.push('<div class="field-pill"><span class="field-key">' + esc(col.label) + '</span><span class="field-val">' + esc(rawVal) + '</span></div>');
        }
      });

      return { badges, extraFields, longDescHtml };
    }

    function renderTableCellHtml(row, col) {
      const rawVal = row[col.key];
      if (rawVal === undefined || rawVal === null || rawVal === '') return '<span style="color:#cbd5e1;">—</span>';

      if (col.key === '_src') {
        return '<span class="badge badge-src">' + esc(rawVal) + '</span>';
      }

      // Criteria comments
      if (col.key === 'comments' || (col.isStructured && col.key === 'comments')) {
        if (typeof rawVal === 'object' && rawVal !== null) {
          const entries = Object.entries(rawVal).filter(([k, v]) => v !== undefined && v !== null && String(v).trim() && !String(v).toLowerCase().includes('object object'));
          if (entries.length) {
            entries.sort((a, b) => {
              const numA = parseFloat(a[0]);
              const numB = parseFloat(b[0]);
              if (!isNaN(numA) && !isNaN(numB)) return numB - numA;
              return a[0].localeCompare(b[0]);
            });
            return '<div class="table-crit-comments">' + entries.map(([lvl, desc]) => {
              const color = (row.colors && row.colors[lvl]) ? { bg: row.colors[lvl], fg: '#000000' } : getScoreLevelColor(lvl);
              return '<div class="table-crit-row">' +
                '<span class="crit-level-badge" style="background:' + esc(color.bg) + ';color:' + esc(color.fg) + ';">' + esc(lvl) + '</span> ' +
                '<span style="font-weight:600;">' + esc(desc) + '</span>' +
              '</div>';
            }).join('') + '</div>';
          }
        }
      }

      // Scale thresholds
      if (col.key === 'thresholds' || (col.isStructured && col.key === 'thresholds')) {
        if (typeof rawVal === 'object' && rawVal !== null) {
          const entries = Object.entries(rawVal).filter(([k, v]) => v !== undefined && v !== null && String(v).trim());
          entries.sort((a, b) => (parseFloat(b[0]) || 0) - (parseFloat(a[0]) || 0));
          return '<div class="thresholds-cell">' + entries.map(([grade, pct]) => {
            const color = (row.colors && row.colors[grade]) ? row.colors[grade] : getScoreLevelColor(grade).bg;
            return '<span class="threshold-tag" style="background:' + esc(color) + ';"><strong>' + esc(grade) + '</strong> &ge; ' + esc(pct) + '%</span>';
          }).join(' ') + '</div>';
        }
      }

      // Colors
      if (col.key === 'colors' || (col.isStructured && col.key === 'colors')) {
        if (typeof rawVal === 'object' && rawVal !== null) {
          return '<div class="colors-cell">' + Object.entries(rawVal).map(([k, c]) => {
            return '<span class="color-pill"><span class="color-dot" style="background:' + esc(c) + '"></span> ' + esc(k) + '</span>';
          }).join(' ') + '</div>';
        }
      }

      if (col.key === 'color' && typeof rawVal === 'string' && rawVal) {
        return '<span class="color-pill" style="display:inline-flex;align-items:center;gap:6px;"><span class="color-dot" style="width:12px;height:12px;border-radius:50%;border:1.5px solid #000;background:' + esc(rawVal) + '"></span> ' + esc(rawVal) + '</span>';
      }

      if (col.key === 'section' && typeof rawVal === 'string' && rawVal) {
        const secColor = row.color || (rawVal.toLowerCase().includes('good') || rawVal.toLowerCase().includes('fort') ? '#16a34a' : (rawVal.toLowerCase().includes('remedy') || rawVal.toLowerCase().includes('improv') ? '#dc2626' : '#0284c7'));
        return '<span style="display:inline-flex;align-items:center;gap:6px;font-weight:700;"><span style="width:8px;height:8px;border-radius:50%;background:' + esc(secColor) + ';display:inline-block;"></span> ' + esc(rawVal) + '</span>';
      }

      // Competences
      if (col.key === 'competenceIds' || col.key === 'linkedCompetenceIds') {
        const arr = Array.isArray(rawVal) ? rawVal : String(rawVal).split(';').map(s => s.trim()).filter(Boolean);
        return '<div class="tags-cell">' + arr.map(code => '<span class="badge-tag">' + esc(code) + '</span>').join(' ') + '</div>';
      }

      if (S.typeKey === 'modebanks') {
        if (col.key === 'shortcutKey' && rawVal) {
          return '<span style="display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:22px;background:#f1f5f9;border:1.5px solid #333;border-radius:4px;font-weight:800;font-size:0.75rem;padding:0 4px;">' + esc(rawVal) + '</span>';
        }
        if (col.key === 'pictureAnim' && rawVal) {
          return '<span class="badge badge-category">' + esc(rawVal) + '</span>';
        }
        if (col.key === 'pictureType' && rawVal) {
          return '<span class="badge badge-theme">' + esc(rawVal) + '</span>';
        }
        if (col.key === 'soundType' && rawVal) {
          return '<span class="badge badge-level">' + esc(rawVal) + '</span>';
        }
        if (col.key === 'textColor' && rawVal) {
          return '<span class="color-pill" style="display:inline-flex;align-items:center;gap:6px;"><span class="color-dot" style="width:12px;height:12px;border-radius:50%;border:1.5px solid #000;background:' + esc(rawVal) + '"></span> ' + esc(rawVal) + '</span>';
        }
      }

      // Quiz options
      if (col.key === 'options' && (Array.isArray(rawVal) || typeof rawVal === 'string')) {
        const opts = Array.isArray(rawVal) ? rawVal : String(rawVal).split(';').map(s => s.trim()).filter(Boolean);
        const correct = String(row.correctAnswer || row.answer || '').trim().toLowerCase();
        return '<div class="table-options-list">' + opts.map(opt => {
          const isCorrect = correct && (opt.trim().toLowerCase() === correct);
          return '<span class="table-option-item' + (isCorrect ? ' opt-correct' : '') + '">' + (isCorrect ? ' ' : '• ') + esc(opt) + '</span>';
        }).join('') + '</div>';
      }

      if (S.typeKey === 'wordbanks' && col.key === 'picture' && rawVal) {
        return '<img src="' + esc(String(rawVal)) + '" class="mdb-cell-pic-thumb" alt="" loading="lazy" />';
      }

      // Error / Correction
      if (col.key === 'error') return '<span class="badge badge-error">❌ ' + esc(rawVal) + '</span>';
      if (col.key === 'correction') return '<span class="badge badge-correct"> ' + esc(rawVal) + '</span>';

      // Badges
      if (col.key === 'pos' || col.key === 'level' || col.key === 'category' || col.key === 'theme' || col.key === 'partofspeech' || col.key === 'cefr' || col.key === 'domain' || col.key === 'scale') {
        return '<span class="' + getBadgeClass(col.key) + '">' + esc(rawVal) + '</span>';
      }

      if (col.key === 'detailedDescription') {
        const dl = (Array.isArray(rawVal) ? rawVal : String(rawVal).split(/\\r?\\n/)).map(l => String(l).trim().replace(/^[\\-*•]\\s*/, '')).filter(Boolean);
        return '<ul class="desc-bullet-list">' + dl.map(l => '<li>' + esc(l) + '</li>').join('') + '</ul>';
      }

      // Long text
      if (col.isLong || typeof rawVal === 'string' && rawVal.length > 50) {
        const useBullets = !hiddenElements.has('bulletOnLinebreaks');
        const formattedCell = formatLongDescriptionText(rawVal, useBullets);
        return '<div class="table-cell-text long-text">' + formattedCell + '</div>';
      }

      return '<span class="table-cell-text">' + esc(rawVal) + '</span>';
    }

    function render() {
      const filtered = getCandidateRows(null);
      const active = getActiveFilters();
      const activeCount = Object.keys(active).length;

      matchCount.textContent = filtered.length === 1 ? '1 record matching' : (filtered.length + ' records matching');
      filterState.textContent = activeCount > 0 ? (activeCount + ' active column filter' + (activeCount === 1 ? '' : 's')) : 'No filters active';

      updateFilterOptions();

      if (!filtered.length) {
        resultsGrid.innerHTML = '<div class="empty-state">No records match the selected filter criteria. Try resetting filters or choosing different options.</div>';
        return;
      }

      // Group records by chosen card title element
      const groups = {};
      const groupKeys = [];

      filtered.forEach(row => {
        const raw = row[TITLE_COL];
        let titleStr = '';
        if (raw !== undefined && raw !== null) {
          if (typeof raw === 'object' && !Array.isArray(raw)) {
            titleStr = Object.entries(raw).map(([k, v]) => k + ': ' + v).join('; ');
          } else if (Array.isArray(raw)) {
            titleStr = raw.join(', ');
          } else {
            titleStr = String(raw).trim();
          }
        }
        if (!titleStr) titleStr = '(Untitled)';
        if (!groups[titleStr]) {
          groups[titleStr] = [];
          groupKeys.push(titleStr);
        }
        groups[titleStr].push(row);
      });

      // Sort items within groups if sorting is active
      if (sortColumnKey) {
        groupKeys.forEach(tStr => {
          groups[tStr].sort((a, b) => compareRows(a, b, sortColumnKey, sortDirection));
        });

        // Sort group headers by the representative value of their first item
        groupKeys.sort((tA, tB) => {
          const rowA = groups[tA][0];
          const rowB = groups[tB][0];
          return compareRows(rowA, rowB, sortColumnKey, sortDirection);
        });
      }

      // Render Tables View
      if (currentViewMode === 'tables') {
        const visibleCols = COLS.filter(col => !hiddenCols.has(col.key));
        const showRowNum = !hiddenElements.has('rowNumbers');

        resultsGrid.innerHTML = groupKeys.map(titleStr => {
          const items = groups[titleStr];
          const ths = visibleCols.map(col => {
            const isActive = sortColumnKey === col.key;
            const arrow = isActive ? (sortDirection === 'asc' ? ' ▲' : ' ▼') : ' ↕';
            const cls = 'sortable-th' + (isActive ? ' active-sort' : '');
            return '<th class="' + cls + '" data-sort-key="' + esc(col.key) + '" title="Click to sort by ' + esc(col.label) + '">' +
              '<span>' + esc(col.label) + '</span><span class="sort-arrow">' + arrow + '</span>' +
            '</th>';
          }).join('');

          const trs = items.map((row, idx) => {
            const tds = visibleCols.map(col => '<td>' + renderTableCellHtml(row, col) + '</td>').join('');
            const rowNumTd = showRowNum ? ('<td style="text-align:center;font-weight:800;color:var(--text-muted);background:#fafafa;width:40px;">' + (idx + 1) + '</td>') : '';
            return '<tr>' +
              rowNumTd +
              tds +
            '</tr>';
          }).join('');

          const rowNumTh = showRowNum ? '<th style="width:40px;text-align:center;">#</th>' : '';

          return '<section class="rec-table-section">' +
            '<div class="rec-table-header">' +
              '<div class="rec-table-title-wrap">' +
                '<span class="rec-table-title-label">Shared Title</span>' +
                '<h2 class="rec-table-title">' + esc(titleStr) + '</h2>' +
              '</div>' +
              '<div class="rec-table-meta">' +
                '<span class="rec-group-count-badge">' + items.length + (items.length === 1 ? ' Matched Entry' : ' Matched Entries') + '</span>' +
              '</div>' +
            '</div>' +
            '<div class="rec-table-wrap">' +
              '<table class="rec-table">' +
                '<thead>' +
                  '<tr>' +
                    rowNumTh +
                    ths +
                  '</tr>' +
                '</thead>' +
                '<tbody>' +
                  trs +
                '</tbody>' +
              '</table>' +
            '</div>' +
          '</section>';
        }).join('');
        return;
      }

      // Render Cards View
      resultsGrid.innerHTML = groupKeys.map(titleStr => {
        const items = groups[titleStr];

        // Single record: render standard Neobrutalist card
        if (items.length === 1) {
          const row = items[0];
          const { badges, extraFields, longDescHtml } = renderRecordDetails(row, false);
          return '<article class="rec-card">' +
            '<div class="rec-header">' +
              '<div class="rec-title-wrap"><h3 class="rec-title">' + esc(titleStr) + '</h3></div>' +
              (badges.length ? '<div class="rec-badges">' + badges.join('') + '</div>' : '') +
            '</div>' +
            (longDescHtml ? '<div class="rec-body-content">' + longDescHtml + '</div>' : '') +
            (extraFields.length ? '<div class="rec-fields">' + extraFields.join('') + '</div>' : '') +
          '</article>';
        }

        // Multiple records with identical title: render structured comparison section
        const comparisonCardsHtml = items.map((row, idx) => {
          const { badges, extraFields, longDescHtml } = renderRecordDetails(row, true);
          return '<article class="rec-comparison-card">' +
            '<div class="rec-comparison-card-hd">' +
              '<div style="display:flex;align-items:center;gap:6px;">' +
                '<span class="rec-variant-badge">Entry #' + (idx + 1) + '</span>' +
                (row._src ? '<span class="badge badge-src">' + esc(row._src) + '</span>' : '') +
              '</div>' +
              (badges.length ? '<div class="rec-badges">' + badges.join('') + '</div>' : '') +
            '</div>' +
            (longDescHtml ? '<div class="rec-body-content">' + longDescHtml + '</div>' : '') +
            (extraFields.length ? '<div class="rec-fields">' + extraFields.join('') + '</div>' : '') +
          '</article>';
        }).join('');

        return '<section class="rec-group-section">' +
          '<div class="rec-group-header">' +
            '<div class="rec-group-title-wrap">' +
              '<span class="rec-group-title-label">Shared Title</span>' +
              '<h2 class="rec-group-title">' + esc(titleStr) + '</h2>' +
            '</div>' +
            '<div class="rec-group-meta">' +
              '<span class="rec-group-count-badge">' + items.length + ' Matched Entries to Compare</span>' +
            '</div>' +
          '</div>' +
          '<div class="rec-comparison-grid">' +
            comparisonCardsHtml +
          '</div>' +
        '</section>';
      }).join('');
    }

    function resetFilters() {
      filtersContainer.querySelectorAll('select').forEach(sel => { sel.selectedIndex = -1; });
      searchInput.value = '';
      sortColumnKey = '';
      sortDirection = 'asc';
      render();
    }

    function formatCsvValue(v) {
      if (v === undefined || v === null) return '';
      if (typeof v === 'object') {
        if (Array.isArray(v)) return v.join('; ');
        return Object.entries(v).map(([k, val]) => k + ': ' + val).join('; ');
      }
      return String(v);
    }

    function exportCSV() {
      const filtered = getCandidateRows(null);
      if (!filtered.length) return;
      const visibleCols = COLS.filter(c => !hiddenCols.has(c.key));
      const headers = visibleCols.map(c => c.label);
      const keys = visibleCols.map(c => c.key);
      const quote = v => '"' + formatCsvValue(v).replace(/"/g, '""') + '"';
      const lines = [headers.map(quote).join(',')];
      filtered.forEach(row => {
        lines.push(keys.map(k => quote(row[k] ?? '')).join(','));
      });
      const csv = lines.join('\\r\\n');
      const blob = new Blob(['\\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = '${safeLabel}_filtered.csv';
      a.click();
      URL.revokeObjectURL(a.href);
    }

    filtersContainer.querySelectorAll('select').forEach(sel => sel.addEventListener('change', render));
    searchInput.addEventListener('input', render);
    resetBtn.addEventListener('click', resetFilters);
    csvBtn.addEventListener('click', exportCSV);
    document.getElementById('btn-print-export')?.addEventListener('click', function () { window.print(); });
    document.getElementById('btn-settings')?.addEventListener('click', openSettingsMenu);
    document.getElementById('btn-view-cards')?.addEventListener('click', function () { setViewMode('cards'); });
    document.getElementById('btn-view-tables')?.addEventListener('click', function () { setViewMode('tables'); });
    document.getElementById('settings-backdrop')?.addEventListener('click', closeSettingsMenu);
    document.getElementById('settings-modal')?.addEventListener('click', function (e) { e.stopPropagation(); });
    document.getElementById('btn-settings-close')?.addEventListener('click', function () { closeSettingsMenu(); });
    document.getElementById('btn-settings-done')?.addEventListener('click', function () { closeSettingsMenu(); });
    document.getElementById('btn-cols-show-all')?.addEventListener('click', function () { setAllColumnsVisible(true); });
    document.getElementById('btn-cols-hide-all')?.addEventListener('click', function () { setAllColumnsVisible(false); });
    document.getElementById('btn-elems-show-all')?.addEventListener('click', function () { setAllElementsVisible(true); });
    document.getElementById('btn-elems-hide-all')?.addEventListener('click', function () { setAllElementsVisible(false); });
    document.getElementById('btn-settings-reset')?.addEventListener('click', resetSettingsDefaults);
    document.getElementById('settings-col-list')?.addEventListener('change', function (e) {
      const inp = e.target.closest('input[data-settings-col]');
      if (inp) toggleColVisibility(inp.getAttribute('data-settings-col'), inp.checked);
    });
    document.getElementById('settings-element-list')?.addEventListener('change', function (e) {
      const inp = e.target.closest('input[data-settings-elem]');
      if (inp) toggleElementVisibility(inp.getAttribute('data-settings-elem'), inp.checked);
    });
    resultsGrid?.addEventListener('click', function (e) {
      const th = e.target.closest('th[data-sort-key]');
      if (th) handleTableSort(th.dataset.sortKey);
    });

    document.addEventListener('keydown', function(e) {
      if (e.key === 'Escape') {
        closeSettingsMenu();
      }
    });

    loadSettings();
    if (currentViewMode !== 'cards') {
      setViewMode(currentViewMode);
    } else {
      applyVisibility();
      render();
    }
  ` + '</' + 'script>' + `
</body>
</html>`;

      if (window.saveExportWithDestination) {
        window.saveExportWithDestination({
          filename: filename,
          content: html,
          mimeType: 'text/html;charset=utf-8',
          modalTitle: t('mdbColPickerFilterHtmlTitle') || 'Export Interactive HTML',
          allowDocEditor: true,
          filters: [
            { name: 'HTML Document', extensions: ['html', 'htm'] },
            { name: 'All Files', extensions: ['*'] }
          ]
        });
      } else {
        downloadExportFile(filename, html, 'text/html');
        showToast(t('mdbExportSuccessFilterHtml') || 'Interactive HTML exported successfully.');
      }
    }

    function doExportXLSX(rows, selectedKeys, format = 'xlsx') {
      if (typeof XLSX === 'undefined') {
        showToast('XLSX library not loaded', true);
        return;
      }
      const typeDef = getTypeDef(S.typeKey);
      const label = typeDef ? t(typeDef.labelKey) : S.typeKey;
      const ts = exportTimestamp();
      const multiFile = S.files.filter(f => f.status === 'loaded').length > 1;
      const inclSrc = multiFile && selectedKeys.includes('_src');
      const cols = S.schema.filter(f => selectedKeys.includes(f.key));

      const header = cols.map(f => cap(f.key));
      if (inclSrc) header.push('Source');

      const dataRows = rows.map(row => {
        const cells = cols.map(f => exportCellValue(row[f.key], f));
        if (inclSrc) cells.push(row._src || '');
        return cells;
      });

      const ws = XLSX.utils.aoa_to_sheet([header, ...dataRows]);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, label.slice(0, 31));

      try {
        const isOds = format === 'ods';
        const wbout = XLSX.write(wb, { bookType: isOds ? 'ods' : 'xlsx', type: 'array' });
        const safeLabel = label.toLowerCase().replace(/\s+/g, '_').replace(/[\\/:*?"<>|]/g, '_');
        const ext = isOds ? 'ods' : 'xlsx';
        const filename = `${safeLabel}_${ts}.${ext}`;
        const mime = isOds ? 'application/vnd.oasis.opendocument.spreadsheet' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

        if (window.saveExportWithDestination) {
          window.saveExportWithDestination({
            filename: filename,
            content: wbout,
            mimeType: mime,
            modalTitle: isOds ? 'Export LibreOffice Calc (.ods)' : (t('mdbColPickerXlsxTitle') || 'Export Excel Spreadsheet'),
            allowDocEditor: false,
            filters: [
              { name: isOds ? 'LibreOffice Calc Spreadsheet' : 'Excel Spreadsheet', extensions: [ext] },
              { name: 'All Files', extensions: ['*'] }
            ]
          });
        } else {
          downloadExportFile(filename, wbout, mime);
          showToast(isOds ? 'LibreOffice Calc spreadsheet exported successfully.' : (t('mdbExportSuccessXlsx') || 'Excel spreadsheet exported successfully.'));
        }
      } catch (err) {
        showToast(' ' + (t('mdbErrSaveFailed') || 'Could not save spreadsheet: ') + (err && err.message ? err.message : String(err)), true);
      }
    }

    function buildExportMarkdown(rows, selectedKeys) {
      const typeDef = getTypeDef(S.typeKey);
      const label = typeDef ? t(typeDef.labelKey) : S.typeKey;
      const ts = exportTimestamp();
      const multiFile = S.files.filter(f => f.status === 'loaded').length > 1;
      const inclSrc = multiFile && selectedKeys.includes('_src');
      const cols = S.schema.filter(f => (f.type !== 'object' || isStructuredObjectField(S.typeKey, f.key)) && selectedKeys.includes(f.key));

      let md = `# ${label}\n\n`;
      md += `> **Records:** ${rows.length} | **Exported:** ${ts}\n\n`;

      const filterDesc = Object.entries(S.filters)
        .filter(([, v]) => {
          if (!v) return false;
          if (Array.isArray(v)) return v.length > 0;
          if (v instanceof Set) return v.size > 0;
          return true;
        })
        .map(([k, v]) => {
          const disp = Array.isArray(v) ? v.join(', ') : (v instanceof Set ? Array.from(v).join(', ') : v);
          return `**${k === '_all' ? 'Search' : k === '_src' ? 'File' : cap(k)}:** ${disp}`;
        })
        .join(' · ');

      if (filterDesc) {
        md += `> **Filters:** ${filterDesc}\n\n`;
      }

      const headers = cols.map(f => cap(f.key));
      if (inclSrc) headers.push('Source');

      md += '| ' + headers.join(' | ') + ' |\n';
      md += '| ' + headers.map(() => '---').join(' | ') + ' |\n';

      for (const row of rows) {
        const cells = cols.map(f => {
          const val = formatExportCellMarkdown(row, f);
          return String(val).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
        });
        if (inclSrc) {
          cells.push(String(row._src || '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' '));
        }
        md += '| ' + cells.join(' | ') + ' |\n';
      }

      return md;
    }

    function doExportMarkdown(rows, selectedKeys) {
      const typeDef = getTypeDef(S.typeKey);
      const label = typeDef ? t(typeDef.labelKey) : S.typeKey;
      const ts = exportTimestamp();
      const md = buildExportMarkdown(rows, selectedKeys);
      const safeLabel = label.toLowerCase().replace(/\s+/g, '_').replace(/[\\/:*?"<>|]/g, '_');
      const filename = `${safeLabel}_${ts}.md`;

      if (window.saveExportWithDestination) {
        window.saveExportWithDestination({
          filename: filename,
          content: md,
          mimeType: 'text/markdown;charset=utf-8',
          modalTitle: t('mdbColPickerMdTitle') || 'Export Markdown',
          allowDocEditor: true,
          filters: [
            { name: 'Markdown Document', extensions: ['md', 'markdown'] },
            { name: 'All Files', extensions: ['*'] }
          ]
        });
      } else {
        downloadExportFile(filename, md, 'text/markdown');
        showToast(t('mdbExportSuccessMd') || 'Markdown exported successfully.');
      }
    }

    function doExportDocx(rows, selectedKeys) {
      const typeDef = getTypeDef(S.typeKey);
      const label = typeDef ? t(typeDef.labelKey) : S.typeKey;
      const ts = exportTimestamp();
      const md = buildExportMarkdown(rows, selectedKeys);

      const safeLabel = label.toLowerCase().replace(/\s+/g, '_').replace(/[\\/:*?"<>|]/g, '_');
      const filename = `${safeLabel}_${ts}.docx`;

      const req = {
        markdown: md,
        defaultName: `${safeLabel}_${ts}`,
        fontFamily: 'Segoe UI',
        fontSize: '10pt',
        lineHeight: '1.25',
        margins: { top: 18, right: 16, bottom: 18, left: 16 },
        size: 'A4',
        orientation: 'portrait'
      };

      if (window.saveExportWithDestination) {
        window.saveExportWithDestination({
          filename: filename,
          docxRequest: req,
          modalTitle: t('mdbColPickerDocxTitle') || 'Export DOCX',
          allowDocEditor: false
        });
      } else if (window.Desktop && typeof Desktop.exportDocx === 'function') {
        Desktop.exportDocx(req).then(result => {
          if (result && result.ok && window.showExportSuccessPopup && result.path) {
            showExportSuccessPopup(result.path, result.name || filename);
          }
        }).catch(err => {
          showToast(' ' + (t('mdbErrSaveFailed') || 'Could not save DOCX: ') + (err && err.message ? err.message : String(err)), true);
        });
      }
    }

    function doExportCSV(rows, selectedKeys) {
      const cols = S.schema.filter(f => selectedKeys.includes(f.key));
      const header = cols.map(f => cap(f.key));
      const multiFile = S.files.filter(f => f.status === 'loaded').length > 1;
      const inclSrc = multiFile && selectedKeys.includes('_src');
      if (inclSrc) header.push('Source');
      const csvRows = [header, ...rows.map(row => {
        const cells = cols.map(f => exportCellValue(row[f.key], f));
        if (inclSrc) cells.push(row._src || '');
        return cells;
      })];
      const csv = csvRows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
      const label = (getTypeDef(S.typeKey) ? t(getTypeDef(S.typeKey).labelKey) : S.typeKey);
      const safeLabel = label.toLowerCase().replace(/\s+/g, '_').replace(/[\\/:*?"<>|]/g, '_');
      const filename = `${safeLabel}_${exportTimestamp()}.csv`;

      if (window.saveExportWithDestination) {
        window.saveExportWithDestination({
          filename: filename,
          content: csv,
          mimeType: 'text/csv;charset=utf-8',
          modalTitle: t('mdbColPickerCsvTitle') || 'Export CSV',
          allowDocEditor: false,
          filters: [
            { name: 'CSV Document', extensions: ['csv'] },
            { name: 'All Files', extensions: ['*'] }
          ]
        });
      } else {
        downloadExportFile(filename, csv, 'text/csv');
        showToast(t('mdbExportSuccessCsv') || 'CSV exported successfully.');
      }
    }

    function doExportPDF(rows, selectedKeys) {
      const typeDef = getTypeDef(S.typeKey);
      const label = typeDef ? t(typeDef.labelKey) : S.typeKey;
      const ts = exportTimestamp();
      const multiFile = S.files.filter(f => f.status === 'loaded').length > 1;
      const inclSrc = multiFile && selectedKeys.includes('_src');
      const cols = S.schema.filter(f => (f.type !== 'object' || isStructuredObjectField(S.typeKey, f.key)) && selectedKeys.includes(f.key));

      const hdr = cols.map(f => `<th>${escHtml(cap(f.key))}</th>`).join('') + (inclSrc ? '<th>Source</th>' : '');
      const body = rows.map(row => {
        const cells = cols.map(f => {
          const htmlVal = formatExportCellHtml(row, f);
          if (f.isLong) return `<td class="cell-md">${htmlVal}</td>`;
          return `<td>${htmlVal}</td>`;
        }).join('');
        return `<tr>${cells}${inclSrc ? `<td class="source-cell">${escHtml(row._src || '')}</td>` : ''}</tr>`;
      }).join('');

      const filterDesc = Object.entries(S.filters)
        .filter(([, v]) => {
          if (!v) return false;
          if (Array.isArray(v)) return v.length > 0;
          if (v instanceof Set) return v.size > 0;
          return true;
        })
        .map(([k, v]) => {
          const disp = Array.isArray(v) ? v.join(', ') : (v instanceof Set ? Array.from(v).join(', ') : v);
          return `<strong>${escHtml(k === '_all' ? 'Search' : k === '_src' ? 'File' : cap(k))}:</strong> ${escHtml(disp)}`;
        })
        .join(' &nbsp;·&nbsp; ');
      const filterLine = filterDesc ? `<p class="filters">Filters: ${filterDesc}</p>` : '';
      const pdfSettings = (window.Desktop && typeof Desktop.getPdfExportSettings === 'function')
        ? Desktop.getPdfExportSettings()
        : ((typeof getPdfExportSettings === 'function') ? getPdfExportSettings() : { pageSize: 'A4', orientation: 'portrait', isLandscape: false, margin: '12mm 10mm' });

      const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>${escHtml(label)}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Lexend', system-ui, -apple-system, sans-serif; font-size: 13px; color: #1e293b; background: #fff; padding: ${pdfSettings.margin || '16mm 14mm'}; line-height: 1.4; }
    h1 { font-size: 20px; font-weight: 800; color: #1e293b; border-bottom: 2px solid #333333; padding-bottom: 6px; margin-bottom: 12px; text-transform: uppercase; letter-spacing: -0.01em; }
    .meta-box { display: flex; flex-wrap: wrap; gap: 8px 24px; font-size: 12px; color: #1e293b; background: #ffffff; border: 2px solid #333333; border-radius: 8px; padding: 10px 14px; margin-bottom: 16px; box-shadow: 2px 2px 0 #555555; }
    .meta-item { display: flex; gap: 6px; align-items: center; }
    .meta-label { font-weight: 800; color: #64748b; text-transform: uppercase; font-size: 11px; letter-spacing: 0.03em; }
    .meta-val { font-weight: 600; color: #1e293b; }
    p.filters { background: #fef3c7; color: #92400e; border: 2px solid #333333; padding: 8px 12px; border-radius: 6px; margin-bottom: 16px; font-size: 11px; font-weight: 700; }
    table { width: 100%; border-collapse: collapse; border: 2px solid #333333; margin-top: 4px; background: #fff; }
    th, td { border: 1.5px solid #333333; padding: 8px 10px; font-size: 11px; color: #1e293b; vertical-align: middle; overflow-wrap: break-word; }
    th { background: #f0f0eb; font-weight: 800; color: #1e293b; text-align: left; text-transform: uppercase; font-size: 11px; letter-spacing: 0.05em; position: sticky; top: 0; white-space: nowrap; }
    tr:nth-child(even) td { background: #fafafa; }
    td.source-cell { color: #64748b; font-size: 10px; }
    .crit-comments-table-cell { display: flex; flex-direction: column; gap: 4px; }
    .crit-comment-row { display: flex; gap: 6px; align-items: baseline; font-size: 11px; line-height: 1.35; }
    .lvl-badge { display: inline-flex; align-items: center; justify-content: center; min-width: 20px; padding: 1px 5px; font-weight: 800; font-size: 10px; border-radius: 4px; border: 1.5px solid #333333; color: #1e293b; flex-shrink: 0; }
    .lvl-text { color: #1e293b; }
    .thresholds-cell, .colors-cell, .tags-cell { display: flex; flex-wrap: wrap; gap: 4px; align-items: center; }
    .threshold-tag, .badge-tag { display: inline-flex; align-items: center; gap: 3px; padding: 2px 6px; border: 1.5px solid #333333; border-radius: 4px; font-size: 10px; font-weight: 700; background: #f4f4f5; }
    .color-pill { display: inline-flex; align-items: center; gap: 4px; padding: 2px 6px; border: 1.5px solid #333333; border-radius: 4px; font-size: 10px; font-weight: 700; background: #f8fafc; }
    .color-dot { width: 9px; height: 9px; border: 1px solid #333333; border-radius: 2px; display: inline-block; }
  .mdb-export-pic { width: 44px; height: 44px; object-fit: cover; border-radius: 6px; border: 1.5px solid #333333; box-shadow: 2px 2px 0 #555555; background: #ffffff; display: block; }
    @page { margin: ${pdfSettings.margin || '12mm 10mm'}; size: ${pdfSettings.pageSize || 'A4'} ${pdfSettings.orientation || 'portrait'}; }
    @media print {
      *, *:before, *:after {
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      body { padding: 0 !important; }
      .meta-box, p.filters { box-shadow: none !important; }
      thead { display: table-header-group !important; }
      tr { page-break-inside: avoid !important; break-inside: avoid !important; }
    }
  </style>
</head>
<body>
  <h1>${escHtml(label)}</h1>
  <div class="meta-box">
    <div class="meta-item"><span class="meta-label">Records:</span> <span class="meta-val">${rows.length}</span></div>
    <div class="meta-item"><span class="meta-label">Exported:</span> <span class="meta-val">${ts}</span></div>
  </div>
  ${filterLine}
  <table>
    <thead><tr>${hdr}</tr></thead>
    <tbody>${body}</tbody>
  </table>
</body>
</html>`;

      const safeLabel = label.toLowerCase().replace(/\s+/g, '_').replace(/[\\/:*?"<>|]/g, '_');
      const filename = `${safeLabel}_${ts}.pdf`;

      if (window.Desktop && Desktop.isElectron() && typeof Desktop.printPdf === 'function') {
        const destPromise = window.promptExportDestination
          ? window.promptExportDestination({
              title: t('mdbColPickerPdfTitle') || 'Print PDF',
              filename: filename,
              allowDocEditor: false
            })
          : Promise.resolve({ destination: 'to-print', filename: filename });

        destPromise.then(destRes => {
          if (!destRes || !destRes.destination) return;
          const finalFilename = destRes.filename || filename;
          const dest = destRes.destination;
          const parseMarginToInches = (marginStr) => {
            if (typeof window.parseCssMarginToInches === 'function') return window.parseCssMarginToInches(marginStr);
            const toIn = (tok) => {
              const m = String(tok || '').trim().match(/^(-?[\d.]+)\s*(mm|cm|in|px|pt)?$/i);
              if (!m) return 0.47;
              const v = parseFloat(m[1]);
              if (isNaN(v)) return 0.47;
              const u = (m[2] || 'mm').toLowerCase();
              if (u === 'in') return v;
              if (u === 'cm') return v / 2.54;
              if (u === 'px') return v / 96;
              if (u === 'pt') return v / 72;
              return v / 25.4;
            };
            const parts = String(marginStr || '12mm 10mm').trim().split(/\s+/).filter(Boolean);
            if (parts.length === 1) { const v = toIn(parts[0]); return { top: v, right: v, bottom: v, left: v }; }
            if (parts.length === 2) { const tb = toIn(parts[0]), lr = toIn(parts[1]); return { top: tb, right: lr, bottom: tb, left: lr }; }
            if (parts.length === 3) { const t = toIn(parts[0]), lr = toIn(parts[1]), b = toIn(parts[2]); return { top: t, right: lr, bottom: b, left: lr }; }
            return { top: toIn(parts[0]), right: toIn(parts[1]), bottom: toIn(parts[2]), left: toIn(parts[3]) };
          };
          const pdfReq = {
            html,
            defaultName: finalFilename,
            landscape: pdfSettings.isLandscape,
            pdfOptions: {
              pageSize: pdfSettings.pageSize || 'A4',
              landscape: pdfSettings.isLandscape,
              margins: parseMarginToInches(pdfSettings.margin || '12mm 10mm')
            }
          };
          if (dest === 'to-print') {
            pdfReq.target = 'toPrint';
            pdfReq.filename = finalFilename;
          }
          return Desktop.printPdf(pdfReq).then(result => {
            if (result && result.ok) {
              if (dest === 'to-print') {
                showToast((t('mdbExportSuccessToPrint') || 'File saved to Print folder: ') + (result.name || finalFilename));
              } else {
                showToast(t('mdbExportSuccessPdf') || 'PDF exported successfully.');
              }
              if (window.showExportSuccessPopup && result.path) {
                showExportSuccessPopup(result.path, result.name || finalFilename);
              }
            } else if (!result.ok && !result.canceled) {
              showToast(' ' + (t('mdbErrSaveFailed') || 'Could not save PDF: ') + (result.error || 'unknown error'), true);
            }
          });
        }).catch(err => {
          showToast(' ' + (t('mdbErrSaveFailed') || 'Could not save PDF: ') + (err && err.message ? err.message : String(err)), true);
        });
      } else {
        let iframe = document.getElementById('mdb-pdf-iframe');
        if (!iframe) {
          iframe = document.createElement('iframe');
          iframe.id = 'mdb-pdf-iframe';
          iframe.style.cssText = 'position:fixed;width:0;height:0;border:0;left:-9999px;top:-9999px';
          document.body.appendChild(iframe);
        }
        const doc = iframe.contentDocument || iframe.contentWindow.document;
        doc.open(); doc.write(html); doc.close();
        setTimeout(() => {
          try { iframe.contentWindow.focus(); iframe.contentWindow.print(); } catch (e) { /* ignore */ }
        }, 350);
      }
    }

    // ─────────────────────────────────────────────────────────────────────
    // BATCH SELECTION & EDITING
    // ─────────────────────────────────────────────────────────────────────
    function isBatchSupported() {
      return ['wordbanks', 'competences', 'descriptors', 'criteria', 'scales', 'chips', 'quotebanks', 'dictations', 'gapfillbanks', 'errorbanks', 'sentencebanks', 'storybanks', 'quizzes', 'phases'].includes(S.typeKey);
    }

    function batchKey(fi, ri) { return `${fi}:${ri}`; }

    function parseCsvList(raw) {
      return String(raw || '').split(',').map(s => s.trim()).filter(Boolean);
    }

    function parseCsvOrNewlineList(raw) {
      return String(raw || '').split(/[\r\n,]+/).map(s => s.trim()).filter(Boolean);
    }

    function getRecordThemes(rec) {
      const t = rec.theme;
      if (!t) return [];
      if (Array.isArray(t)) return t.map(s => String(s).trim()).filter(Boolean);
      return String(t).split(',').map(s => s.trim()).filter(Boolean);
    }

    function mergeTagList(existing, additions) {
      const out = [];
      const seen = new Set();
      const src = Array.isArray(existing) ? existing
        : (existing ? String(existing).split(',').map(s => s.trim()).filter(Boolean) : []);
      for (const v of [...src, ...additions]) {
        const lo = String(v).toLowerCase();
        if (!seen.has(lo)) { seen.add(lo); out.push(String(v).trim()); }
      }
      return out;
    }

    function toggleBatchSelect(fi, ri) {
      const key = batchKey(fi, ri);
      if (S.batchSel.has(key)) S.batchSel.delete(key);
      else S.batchSel.add(key);
      updateBatchUI();
      // Sync visual state without full re-render
      document.querySelectorAll(`[data-batch-key="${CSS.escape(key)}"]`).forEach(cb => {
        cb.checked = S.batchSel.has(key);
        cb.closest('.chip')?.classList.toggle('chip-selected', S.batchSel.has(key));
      });
      document.querySelectorAll(`[data-batch-row="${CSS.escape(key)}"]`).forEach(row => {
        const cb = row.querySelector('.batch-cb');
        if (cb) cb.checked = S.batchSel.has(key);
        row.classList.toggle('row-selected', S.batchSel.has(key));
      });
    }

    function handleBatchCheckAll(cb) {
      if (cb.checked) batchSelectAll();
      else batchClearSelection();
    }

    function batchSelectAll() {
      const allRows = getDisplayRecords();
      const effectiveSize = isFinite(S.pageSize) ? S.pageSize : allRows.length;
      const start = S.page * effectiveSize;
      allRows.slice(start, start + effectiveSize).forEach(r => S.batchSel.add(batchKey(r._fi, r._ri)));
      updateBatchUI();
      renderTable();
    }

    function batchClearSelection() {
      S.batchSel.clear();
      closeBatchPanel();
      updateBatchUI();
      renderTable();
    }

    function updateBatchUI() {
      const count = S.batchSel.size;
      const show = isBatchSupported();
      document.querySelectorAll('#mdb-data-menu .mdb-batch-only').forEach(el => {
        el.style.display = show ? '' : 'none';
      });
      const allRows = (typeof getDisplayRecords === 'function') ? getDisplayRecords() : [];
      ['batch-select-all-btn', 'batch-clear-btn', 'batch-count'].forEach(id => {
        const el = $(id);
        if (el) el.style.display = show ? '' : 'none';
      });
      const editBtn = $('batch-edit-btn');
      const autofillBtn = $('batch-autofill-btn');
      const aiCheckBtn = $('batch-ai-check-btn');
      const rootMergeBtn = $('batch-root-merge-btn');
      const sendBoardBtn = $('batch-send-board-btn');
      const sendLtBtn = $('batch-send-lt-btn');
      const sendTcBtn = $('batch-send-tc-btn');
      const copyBtn = $('batch-copy-btn');
      const delBtn = $('batch-del-btn');
      if (editBtn) { editBtn.style.display = show ? '' : 'none'; editBtn.disabled = count === 0; }
      if (autofillBtn) { autofillBtn.style.display = show ? '' : 'none'; autofillBtn.disabled = (count === 0 && allRows.length === 0); }
      if (aiCheckBtn) {
        const devOn = !(window.DevFeatures && typeof window.DevFeatures.isEnabled === 'function') || window.DevFeatures.isEnabled('aiDocumentWordbank');
        const showAiChk = show && S.typeKey === 'wordbanks' && devOn;
        aiCheckBtn.style.display = showAiChk ? '' : 'none';
        aiCheckBtn.disabled = (count === 0 && allRows.length === 0);
      }
      if (rootMergeBtn) {
        const showRm = show && S.typeKey === 'wordbanks';
        rootMergeBtn.style.display = showRm ? '' : 'none';
        rootMergeBtn.disabled = count < 2;
      }
      const hasAnyWbRows = count > 0 || allRows.length > 0;
      const showWbBridges = show && S.typeKey === 'wordbanks';
      const sendAppSep = $('export-send-app-sep');
      const sendAppHd = $('export-send-app-hd');
      if (sendAppSep) sendAppSep.style.display = showWbBridges ? '' : 'none';
      if (sendAppHd) sendAppHd.style.display = showWbBridges ? '' : 'none';
      const sendBoardClusterBtn = $('batch-send-board-cluster-btn');
      if (sendBoardBtn) { sendBoardBtn.style.display = showWbBridges ? '' : 'none'; sendBoardBtn.disabled = !hasAnyWbRows; }
      if (sendBoardClusterBtn) { sendBoardClusterBtn.style.display = showWbBridges ? '' : 'none'; sendBoardClusterBtn.disabled = !hasAnyWbRows; }
      if (sendLtBtn) { sendLtBtn.style.display = showWbBridges ? '' : 'none'; sendLtBtn.disabled = !hasAnyWbRows; }
      if (sendTcBtn) { sendTcBtn.style.display = showWbBridges ? '' : 'none'; sendTcBtn.disabled = !hasAnyWbRows; }
      if (copyBtn) { copyBtn.style.display = show ? '' : 'none'; copyBtn.disabled = count === 0; }
      if (delBtn) { delBtn.style.display = show ? '' : 'none'; delBtn.disabled = count === 0; }
      const countEl = $('batch-count');
      if (countEl) countEl.textContent = count > 0 ? tFmt('mdbNSelected', { n: count }) : '';
      const panelBadge = $('batch-panel-count-badge');
      if (panelBadge) panelBadge.textContent = tFmt('mdbNSelected', { n: count });
      if (!show) closeBatchPanel();
    }

    async function runBatchAiSpellCheck() {
      if (window.DevFeatures && typeof window.DevFeatures.isEnabled === 'function' && !window.DevFeatures.isEnabled('aiDocumentWordbank')) return;
      if (S.typeKey !== 'wordbanks') return;
      if (!window.DocumentWordbankAi || typeof window.DocumentWordbankAi.checkWordsSpelling !== 'function') {
        showToast(t('docWbAiUnavailable', 'Local AI service unavailable.'), true);
        return;
      }

      const targets = [];
      if (S.batchSel && S.batchSel.size > 0) {
        S.batchSel.forEach(k => {
          const [fiStr, riStr] = String(k).split(':');
          const fi = Number(fiStr);
          const ri = Number(riStr);
          const rec = S.files[fi]?.records?.[ri];
          const fName = S.files[fi]?.name || '';
          if (rec && rec.word) {
            const lang = (window.MdbCatalogMeta && typeof window.MdbCatalogMeta.resolveRecordLanguage === 'function')
              ? window.MdbCatalogMeta.resolveRecordLanguage('wordbanks', fName, rec, 'en')
              : (rec.sourceLanguage || 'en');
            targets.push({ fi, ri, fileName: fName, word: String(rec.word).trim(), sourceLanguage: lang });
          }
        });
      } else {
        const files = Array.isArray(S.files) ? S.files : [];
        files.forEach((f, fi) => {
          if (!f || f.status !== 'loaded' || !Array.isArray(f.records)) return;
          f.records.forEach((r, ri) => {
            if (r && r.word) {
              const lang = (window.MdbCatalogMeta && typeof window.MdbCatalogMeta.resolveRecordLanguage === 'function')
                ? window.MdbCatalogMeta.resolveRecordLanguage('wordbanks', f.name, r, 'en')
                : (r.sourceLanguage || 'en');
              targets.push({ fi, ri, fileName: f.name, word: String(r.word).trim(), sourceLanguage: lang });
            }
          });
        });
      }

      if (!targets.length) {
        showToast(t('mdbNoWordsToCheck', 'No words selected or visible to check.'), true);
        return;
      }

      const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const aiPop = window.MdbAi || {};
      if (typeof aiPop.openProgressPopover === 'function') {
        aiPop.openProgressPopover({
          title: t('mdbBtnBatchAiCheck', 'AI Check'),
          status: t('docWbAiStarting', 'Preparing local AI...'),
          meta: `${targets.length} ${t('mdbWordsLabel', 'words')}`,
          indeterminate: true,
          onCancel: () => {
            if (ac) ac.abort();
            if (window.SlmService && typeof window.SlmService.abort === 'function') {
              try { window.SlmService.abort(); } catch (_) {}
            }
          }
        });
      }

      const checkModelId = (window.MdbAiPrefs && typeof window.MdbAiPrefs.getModel === 'function')
        ? window.MdbAiPrefs.getModel('check')
        : '';
      let unsubSlmStatus = null;
      if (window.SlmService && typeof window.SlmService.onStatusChange === 'function') {
        unsubSlmStatus = window.SlmService.onStatusChange((st) => {
          if (!st || typeof aiPop.updateProgressPopover !== 'function') return;
          if (st.state === 'loading') {
            const pct = typeof st.progress === 'number' ? Math.round(st.progress) : null;
            aiPop.updateProgressPopover({
              status: `${t('slmStatusLoading', 'Loading local AI model...')}${pct !== null ? ` ${pct}%` : ''}`,
              indeterminate: pct === null,
              percent: pct !== null ? pct : undefined
            });
          } else if (st.state === 'error' && st.error) {
            aiPop.updateProgressPopover({ status: st.error });
          }
        });
      }
      try {
        const res = await window.DocumentWordbankAi.checkWordsSpelling(targets, {
          modelId: checkModelId || undefined,
          sourceLanguage: targets[0].sourceLanguage || 'en',
          promptDownloadIfMissing: true,
          signal: ac ? ac.signal : undefined,
          onToken: (_tok, partialText) => {
            if (typeof aiPop.updateProgressPopover === 'function') {
              aiPop.updateProgressPopover({ incrementToken: true, partialText: partialText || '' });
            }
          },
          onBatchProgress: (p) => {
            if (typeof aiPop.updateProgressPopover === 'function') {
              const pct = p.total ? Math.round((p.evaluated / p.total) * 100) : 0;
              aiPop.updateProgressPopover({
                status: `${t('docWbAiBatchLabel', 'Batch')} ${p.batchIndex}/${p.totalBatches}`,
                meta: `${p.evaluated}/${p.total} · ${p.matched} ${t('docWbAiSpellFlaggedCount', 'flagged')}`,
                percent: pct
              });
            }
          }
        });

        if (!res || !res.ok) {
          const errMsg = (res && res.error) || t('docWbAiErrFailed', 'AI analysis failed.');
          if (typeof aiPop.finishProgressPopover === 'function') {
            aiPop.finishProgressPopover({ isError: true, status: errMsg });
          }
          showToast(errMsg, true);
          return;
        }

        const issuesMap = {};
        const flaggedWordsList = [];
        targets.forEach(tgt => {
          const iss = res.issuesByWord ? res.issuesByWord[tgt.word.toLowerCase()] : null;
          if (iss) {
            issuesMap[`${tgt.fi}:${tgt.ri}`] = iss;
            flaggedWordsList.push(`${tgt.word} -> ${(iss.suggestions && iss.suggestions.length) ? iss.suggestions[0] : iss.reason}`);
          }
        });
        const flagged = flaggedWordsList.length;
        S.aiSpellIssues = issuesMap;
        if (window.MdbDatabaseVerifier && typeof window.MdbDatabaseVerifier.recordAiSpellIssues === 'function') {
          window.MdbDatabaseVerifier.recordAiSpellIssues(targets, res.issuesByWord || {}, { isFullScan: false }).catch(() => {});
        }
        if (flagged === 0) delete S.filters['_flaggedOnly'];
        renderFilterBar();
        renderTable();

        if (flagged > 0) {
          const firstBadge = document.querySelector('.mdb-ai-spell-badge');
          if (firstBadge && typeof firstBadge.scrollIntoView === 'function') {
            firstBadge.scrollIntoView({ behavior: 'smooth', block: 'center' });
          }
        }

        const doneMsg = flagged > 0
          ? `${flagged} ${t('docWbAiSpellToastFound', 'word(s) flagged for spelling review.')}`
          : t('docWbAiSpellToastClean', 'All selected words look good!');
        if (typeof aiPop.finishProgressPopover === 'function') {
          aiPop.finishProgressPopover({
            status: doneMsg,
            meta: res.aborted ? t('docWbAiStopped', 'Stopped') : `${targets.length} ${t('mdbWordsLabel', 'words')}`,
            autoHideMs: 0
          });
        }
        const streamEl = $('mdb-ai-pop-stream');
        if (streamEl) {
          streamEl.textContent = flagged > 0
            ? flaggedWordsList.join('\n')
            : doneMsg;
        }
        showToast(doneMsg, 5000);
      } catch (err) {
        const errMsg = (err && err.message) ? err.message : String(err);
        if (typeof aiPop.finishProgressPopover === 'function') {
          aiPop.finishProgressPopover({ isError: true, status: errMsg });
        }
        showToast(errMsg, true);
      } finally {
        if (typeof unsubSlmStatus === 'function') unsubSlmStatus();
      }
    }
    window.runBatchAiSpellCheck = runBatchAiSpellCheck;

    async function runBatchAiInfinitive() {
      if (S.typeKey !== 'wordbanks') return;
      if (window.MdbConsolidateModal && typeof window.MdbConsolidateModal.open === 'function') {
        window.MdbConsolidateModal.open({ initialFilter: 'infinitive_rename', autoRunAi: true });
        return;
      }
      const engine = window.MdbAiInfinitiveEngine;
      if (!engine || typeof engine.convertWordsToInfinitive !== 'function') {
        showToast(t('docWbAiUnavailable', 'Local AI service unavailable.'), true);
        return;
      }

      const targets = [];
      const pushTarget = (fi, ri) => {
        const file = S.files && S.files[fi];
        const rec = file && file.records && file.records[ri];
        if (!rec || !rec.word) return;
        const fName = file.name || '';
        const lang = (window.MdbCatalogMeta && typeof window.MdbCatalogMeta.resolveRecordLanguage === 'function')
          ? window.MdbCatalogMeta.resolveRecordLanguage('wordbanks', fName, rec, 'en')
          : (rec.sourceLanguage || 'en');
        targets.push({
          fi,
          ri,
          fileName: fName,
          rec,
          word: String(rec.word).trim(),
          partOfSpeech: rec.partOfSpeech || '',
          definition: rec.definition || '',
          sourceLanguage: lang
        });
      };

      if (S.batchSel && S.batchSel.size > 0) {
        S.batchSel.forEach(k => {
          const [fiStr, riStr] = String(k).split(':');
          pushTarget(Number(fiStr), Number(riStr));
        });
      } else {
        const files = Array.isArray(S.files) ? S.files : [];
        files.forEach((f, fi) => {
          if (!f || f.status !== 'loaded' || !Array.isArray(f.records)) return;
          f.records.forEach((_r, ri) => pushTarget(fi, ri));
        });
      }

      if (!targets.length) {
        showToast(t('mdbAiInfNoWords', 'No words selected or visible to convert.'), true);
        return;
      }

      const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const aiPop = window.MdbAi || {};
      if (typeof aiPop.openProgressPopover === 'function') {
        aiPop.openProgressPopover({
          title: t('mdbBtnAiInfinitive', 'To Infinitive (AI)'),
          status: t('docWbAiStarting', 'Preparing local AI...'),
          meta: `${targets.length} ${t('mdbWordsLabel', 'words')}`,
          indeterminate: true,
          onCancel: () => {
            if (ac) ac.abort();
            if (window.SlmService && typeof window.SlmService.abort === 'function') {
              try { window.SlmService.abort(); } catch (_) {}
            }
          }
        });
      }

      const modelId = (window.MdbAiPrefs && typeof window.MdbAiPrefs.getModel === 'function')
        ? window.MdbAiPrefs.getModel('check')
        : '';
      let unsubSlmStatus = null;
      if (window.SlmService && typeof window.SlmService.onStatusChange === 'function') {
        unsubSlmStatus = window.SlmService.onStatusChange((st) => {
          if (!st || typeof aiPop.updateProgressPopover !== 'function') return;
          if (st.state === 'loading') {
            const pct = typeof st.progress === 'number' ? Math.round(st.progress) : null;
            aiPop.updateProgressPopover({
              status: `${t('slmStatusLoading', 'Loading local AI model...')}${pct !== null ? ` ${pct}%` : ''}`,
              indeterminate: pct === null,
              percent: pct !== null ? pct : undefined
            });
          } else if (st.state === 'error' && st.error) {
            aiPop.updateProgressPopover({ status: st.error });
          }
        });
      }

      try {
        const res = await engine.convertWordsToInfinitive(targets, {
          modelId: modelId || undefined,
          sourceLanguage: targets[0].sourceLanguage || 'en',
          promptDownloadIfMissing: true,
          signal: ac ? ac.signal : undefined,
          onToken: (_tok, partialText) => {
            if (typeof aiPop.updateProgressPopover === 'function') {
              aiPop.updateProgressPopover({ incrementToken: true, partialText: partialText || '' });
            }
          },
          onBatchProgress: (p) => {
            if (typeof aiPop.updateProgressPopover === 'function') {
              const pct = p.total ? Math.round((p.evaluated / p.total) * 100) : 0;
              aiPop.updateProgressPopover({
                status: `${t('docWbAiBatchLabel', 'Batch')} ${p.batchIndex}/${p.totalBatches}`,
                meta: `${p.evaluated}/${p.total} · ${p.changed} ${t('mdbAiInfFoundCount', 'suggested')}`,
                percent: pct
              });
            }
          }
        });

        if (!res || !res.ok) {
          const errMsg = (res && res.error) || t('docWbAiErrFailed', 'AI analysis failed.');
          if (typeof aiPop.finishProgressPopover === 'function') {
            aiPop.finishProgressPopover({ isError: true, status: errMsg });
          }
          showToast(errMsg, true);
          return;
        }

        const changes = Array.isArray(res.changes) ? res.changes : [];
        const doneMsg = changes.length > 0
          ? tFmt('mdbAiInfToastFound', { n: changes.length })
          : t('mdbAiInfToastNone', 'All checked words are already in infinitive or base form.');

        if (typeof aiPop.finishProgressPopover === 'function') {
          aiPop.finishProgressPopover({
            status: doneMsg,
            meta: res.aborted ? t('docWbAiStopped', 'Stopped') : `${targets.length} ${t('mdbWordsLabel', 'words')}`,
            autoHideMs: changes.length > 0 ? 1500 : 0
          });
        }

        if (!changes.length) {
          showToast(doneMsg);
          return;
        }

        if (!window.MdbAiDiffModal || typeof window.MdbAiDiffModal.open !== 'function') {
          showToast(doneMsg);
          return;
        }

        let refreshTimer = null;
        window.MdbAiDiffModal.open(changes, {
          title: t('mdbAiInfDiffTitle', 'Review Infinitive Suggestions'),
          onApply: async (item, newVal) => {
            const clean = String(newVal == null ? '' : newVal).trim();
            if (!clean) return { ok: false };
            const file = S.files && S.files[item.fi];
            const rec = file && file.records && file.records[item.ri];
            if (!rec) return { ok: false };
            rec.word = clean;
            const saved = await saveFile(item.fi);
            if (!refreshTimer) {
              refreshTimer = setTimeout(() => {
                refreshTimer = null;
                renderTable();
              }, 0);
            }
            return { ok: Boolean(saved !== false) };
          }
        });
      } catch (err) {
        const errMsg = (err && err.message) ? err.message : String(err);
        if (typeof aiPop.finishProgressPopover === 'function') {
          aiPop.finishProgressPopover({ isError: true, status: errMsg });
        }
        showToast(errMsg, true);
      } finally {
        if (typeof unsubSlmStatus === 'function') unsubSlmStatus();
      }
    }
    window.runBatchAiInfinitive = runBatchAiInfinitive;

    async function runFormAiInfinitive() {
      if (S.typeKey !== 'wordbanks') return;
      const engine = window.MdbAiInfinitiveEngine;
      if (!engine || typeof engine.convertSingleWordToInfinitive !== 'function') {
        showToast(t('docWbAiUnavailable', 'Local AI service unavailable.'), true);
        return;
      }

      const wordInput = $('ff-word');
      const currentWord = wordInput ? String(wordInput.value || '').trim() : '';
      if (!currentWord) {
        showToast(t('mdbAiInfNoWords', 'No words selected or visible to convert.'), true);
        return;
      }

      const posEl = $('ff-partOfSpeech');
      const defEl = $('ff-definition');
      const langEl = $('ff-sourceLanguage');
      const fIdx = typeof S.editFi === 'number' ? S.editFi : -1;
      const fName = (fIdx >= 0 && S.files && S.files[fIdx]) ? (S.files[fIdx].name || '') : '';
      const lang = (langEl && langEl.value && String(langEl.value).trim())
        || ((window.MdbCatalogMeta && typeof window.MdbCatalogMeta.resolveRecordLanguage === 'function')
          ? window.MdbCatalogMeta.resolveRecordLanguage('wordbanks', fName, { word: currentWord }, 'en')
          : 'en');

      const btn = $('btn-form-ai-infinitive');
      const prevDisabled = btn ? btn.disabled : false;
      if (btn) btn.disabled = true;

      try {
        const modelId = (window.MdbAiPrefs && typeof window.MdbAiPrefs.getModel === 'function')
          ? window.MdbAiPrefs.getModel('check')
          : '';
        const res = await engine.convertSingleWordToInfinitive(currentWord, {
          modelId: modelId || undefined,
          partOfSpeech: posEl ? String(posEl.value || '').trim() : '',
          definition: defEl ? String(defEl.value || '').trim() : '',
          sourceLanguage: lang,
          promptDownloadIfMissing: true
        });

        if (!res || !res.ok) {
          showToast((res && res.error) || t('docWbAiErrFailed', 'AI analysis failed.'), true);
          return;
        }
        if (!res.changed || !res.change) {
          showToast(t('mdbAiInfToastNone', 'All checked words are already in infinitive or base form.'));
          return;
        }

        const archivePreviousWord = (prevWord, nextWord) => {
          const otherEl = $('ff-otherForms');
          if (!otherEl || !prevWord || prevWord.toLowerCase() === nextWord.toLowerCase()) return;
          const existing = String(otherEl.value || '')
            .split(/[,;\n]+/)
            .map(s => s.trim())
            .filter(Boolean);
          if (!existing.some(w => w.toLowerCase() === prevWord.toLowerCase())) {
            existing.push(prevWord);
            otherEl.value = existing.join(', ');
            otherEl.dispatchEvent(new Event('input', { bubbles: true }));
            otherEl.dispatchEvent(new Event('change', { bubbles: true }));
          }
        };

        if (window.MdbAiDiffModal && typeof window.MdbAiDiffModal.open === 'function') {
          window.MdbAiDiffModal.open([res.change], {
            title: t('mdbAiInfDiffTitle', 'Review Infinitive Suggestions'),
            onApply: async (_item, newVal) => {
              const clean = String(newVal == null ? '' : newVal).trim();
              if (!clean || !wordInput) return { ok: false };
              const prevWord = String(wordInput.value || '').trim();
              wordInput.value = clean;
              wordInput.dispatchEvent(new Event('input', { bubbles: true }));
              wordInput.dispatchEvent(new Event('change', { bubbles: true }));
              archivePreviousWord(prevWord, clean);
              return { ok: true };
            }
          });
        } else {
          const prevWord = String(wordInput.value || '').trim();
          wordInput.value = res.suggestion;
          wordInput.dispatchEvent(new Event('input', { bubbles: true }));
          wordInput.dispatchEvent(new Event('change', { bubbles: true }));
          archivePreviousWord(prevWord, res.suggestion);
        }
      } catch (err) {
        showToast((err && err.message) ? err.message : String(err), true);
      } finally {
        if (btn) btn.disabled = prevDisabled;
      }
    }
    window.runFormAiInfinitive = runFormAiInfinitive;

    function showMdbSpellPopover(anchorEl, fi, ri) {
      closeWordDatabasesPopover();
      const key = `${fi}:${ri}`;
      const issue = S.aiSpellIssues ? S.aiSpellIssues[key] : null;
      const rec = S.files[Number(fi)]?.records?.[Number(ri)];
      if (!issue || !rec) return;

      const pop = document.createElement('div');
      pop.className = 'mdb-word-dbs-popover mdb-rel-popover';
      pop.setAttribute('role', 'dialog');

      const sugsHtml = (issue.suggestions && issue.suggestions.length)
        ? issue.suggestions.map(s => `<button type="button" class="mdb-spell-sug-btn" data-mdb-spell-apply="${esc(s)}">${esc(s)}</button>`).join('')
        : `<span class="mdb-spell-none">${esc(t('docWbAiSpellNoSug', 'No suggestions'))}</span>`;

      pop.innerHTML = `
        <div class="mdb-word-dbs-hd">
          <span>${esc(rec.word || issue.word)}</span>
          <button type="button" class="mdb-word-dbs-close" aria-label="Close"><img src="../assets/icons/close.svg" class="btn-icon btn-icon-xs" alt="" /></button>
        </div>
        <div class="mdb-spell-pop-reason">${esc(issue.reason)}</div>
        <div class="mdb-spell-pop-sugs">${sugsHtml}</div>
        <div class="mdb-spell-pop-ft">
          <button type="button" class="btn btn-secondary btn-xs" data-mdb-spell-dismiss="1">${esc(t('docWbAiSpellIgnore', 'Ignore'))}</button>
        </div>
      `;
      document.body.appendChild(pop);
      _wordDbsPopoverEl = pop;

      const rect = anchorEl.getBoundingClientRect();
      const pw = pop.offsetWidth || 240;
      const ph = pop.offsetHeight || 140;
      let left = rect.left;
      let top = rect.bottom + 6;
      if (left + pw > window.innerWidth - 10) left = Math.max(10, window.innerWidth - pw - 10);
      if (top + ph > window.innerHeight - 10) top = Math.max(10, rect.top - ph - 6);
      pop.style.left = `${Math.round(left)}px`;
      pop.style.top = `${Math.round(top)}px`;

      pop.querySelector('.mdb-word-dbs-close')?.addEventListener('click', (ev) => {
        ev.stopPropagation();
        closeWordDatabasesPopover();
      });

      pop.addEventListener('click', async (ev) => {
        const dismissBtn = ev.target.closest('[data-mdb-spell-dismiss]');
        if (dismissBtn) {
          ev.stopPropagation();
          if (S.aiSpellIssues) delete S.aiSpellIssues[key];
          if (!S.aiSpellIssues || Object.keys(S.aiSpellIssues).length === 0) delete S.filters['_flaggedOnly'];
          closeWordDatabasesPopover();
          renderFilterBar();
          renderTable();
          return;
        }
        const sugBtn = ev.target.closest('[data-mdb-spell-apply]');
        if (sugBtn) {
          ev.stopPropagation();
          const newWord = sugBtn.getAttribute('data-mdb-spell-apply') || '';
          closeWordDatabasesPopover();
          if (!newWord) return;
          rec.word = newWord;
          indexRecord(rec);
          if (S.aiSpellIssues) delete S.aiSpellIssues[key];
          if (!S.aiSpellIssues || Object.keys(S.aiSpellIssues).length === 0) delete S.filters['_flaggedOnly'];
          await saveFile(Number(fi));
          _wordDbIndex = buildWordDbIndex('wordbanks');
          renderFilterBar();
          renderTable();
          showToast(tFmt('mdbSpellCorrectedToast', { word: newWord }) || `Updated word to "${newWord}"`);
        }
      });
    }
    window.showMdbSpellPopover = showMdbSpellPopover;

    function toggleFlaggedOnlyFilter() {
      if (S.filters['_flaggedOnly']) delete S.filters['_flaggedOnly'];
      else S.filters['_flaggedOnly'] = true;
      S.page = 0;
      renderFilterBar();
      renderTable();
    }
    window.toggleFlaggedOnlyFilter = toggleFlaggedOnlyFilter;

    function getSelectedOrVisibleWordbankRecords(limit) {
      const max = limit || 80;
      const out = [];
      if (S.batchSel && S.batchSel.size > 0) {
        S.batchSel.forEach(k => {
          if (out.length >= max) return;
          const [fiStr, riStr] = String(k).split(':');
          const rec = S.files[Number(fiStr)]?.records?.[Number(riStr)];
          if (rec && rec.word) out.push(rec);
        });
      } else {
        const displayRows = (typeof getDisplayRecords === 'function') ? getDisplayRecords() : [];
        for (let i = 0; i < displayRows.length && out.length < max; i++) {
          if (displayRows[i] && displayRows[i].word) out.push(displayRows[i]);
        }
      }
      return out;
    }

    function sendWordbankSelectionToBoard(clusterHops, customSeeds) {
      let recs = Array.isArray(customSeeds) && customSeeds.length
        ? customSeeds
        : getSelectedOrVisibleWordbankRecords(60);
      if (!recs.length) { showToast(t('mdbNoWordsToCheck', 'No words selected or visible to check.'), true); return; }
      if (clusterHops && window.LexicalGraph) {
        const g = getLexicalGraph();
        if (g) {
          recs = window.LexicalGraph.collectBoardCluster(g, recs, { hops: clusterHops, maxNodes: 60 });
        }
      }
      const payload = recs.map(r => ({
        word: r.word,
        root: r.root || '',
        partOfSpeech: r.partOfSpeech || '',
        level: r.level || '',
        theme: r.theme || '',
        definition: r.definition || '',
        exampleSentence: r.exampleSentence || '',
        synonyms: r.synonyms || [],
        antonyms: r.antonyms || []
      }));
      try {
        localStorage.setItem('cmt_board_wordbank_import', JSON.stringify(payload));
      } catch (_) {}
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          const bc = new BroadcastChannel('cmt-board-wordbank-import');
          bc.postMessage({ records: payload });
          bc.close();
        } catch (_) {}
      }
      const q = { importWordbank: '1', words: recs.slice(0, 20).map(r => r.word).join(',') };
      if (window.Desktop && typeof Desktop.openTool === 'function') {
        Desktop.openTool('board.html', { query: q });
      } else {
        window.open('board.html?' + new URLSearchParams(q).toString(), '_blank');
      }
    }
    window.sendWordbankSelectionToBoard = sendWordbankSelectionToBoard;

    function sendWordbankSelectionToLearningTools() {
      const recs = getSelectedOrVisibleWordbankRecords(60);
      if (!recs.length) { showToast(t('mdbNoWordsToCheck', 'No words selected or visible to check.'), true); return; }
      const words = recs.map(r => r.word).filter(Boolean).join(',');
      const firstTheme = Array.isArray(recs[0].theme) ? recs[0].theme[0] : (recs[0].theme || '');
      const firstLevel = recs[0].level || '';
      const q = { section: 'vocab-section', words, theme: firstTheme, level: firstLevel };
      if (window.Desktop && typeof Desktop.openTool === 'function') {
        Desktop.openTool('learning-tools.html', { query: q });
      } else {
        window.open('learning-tools.html?' + new URLSearchParams(q).toString(), '_blank');
      }
    }
    window.sendWordbankSelectionToLearningTools = sendWordbankSelectionToLearningTools;

    function sendWordbankSelectionToTestCreator() {
      const recs = getSelectedOrVisibleWordbankRecords(60);
      if (!recs.length) { showToast(t('mdbNoWordsToCheck', 'No words selected or visible to check.'), true); return; }
      const words = recs.map(r => r.word).filter(Boolean).join(',');
      const activeFile = (S.files || []).find(f => f && f.status === 'loaded')?.name || '';
      const q = { wordbank: activeFile, words };
      if (window.Desktop && typeof Desktop.openTool === 'function') {
        Desktop.openTool('test-creator.html', { query: q });
      } else {
        window.open('test-creator.html?' + new URLSearchParams(q).toString(), '_blank');
      }
    }
    window.sendWordbankSelectionToTestCreator = sendWordbankSelectionToTestCreator;

    let _linksSyncTimer = null;
    window.addEventListener('cmt-links-changed', () => {
      if (_linksSyncTimer) clearTimeout(_linksSyncTimer);
      _linksSyncTimer = setTimeout(() => {
        if (typeof updateFileLinksBadge === 'function') updateFileLinksBadge();
        if (S.editMode === 'edit' && S.editFI !== null && S.editRI !== null && typeof updateEditModalLinksBadge === 'function') {
          updateEditModalLinksBadge(S.editFI, S.editRI);
        }
        if (S.typeKey === 'wordbanks') renderTable();
      }, 150);
    });

    function getBatchFieldLabel(f) {
      return f.customLabel
        || (f.key === 'scoringDecisions' ? t('mdbColScoringDecisions')
        : (f.key === 'detailedDescription' ? t('mdbColDetailedDescription', 'Detailed Description')
        : ((S.typeKey === 'wordbanks' && f.key === 'picture') ? t('mdbColPicture', 'Picture')
        : cap(f.key))));
    }

    function renderBatchPanel() {
      const panel = $('batch-panel');
      if (!panel) return;
      const count = S.batchSel.size;
      const typeKey = S.typeKey;
      const schema = S.schema || [];

      // Determine available prefix/suffix targets from all string & array fields in schema
      let targets = schema
        .filter(f => f.type === 'string' || f.type === 'array' || f.type === 'color')
        .map(f => ({ val: f.key, label: getBatchFieldLabel(f) }));
      if (!targets.length) {
        targets = [{ val: 'title', label: 'Title / Content' }];
      }

      const hintText = typeKey === 'chips'
        ? (t('mdbBatchHintChips') || 'Add prefix/suffix to all chips in selected categories, or add/remove chips in batch.')
        : (t('mdbBatchHintGeneral') || 'Values entered below will be applied to selected records. Leave blank to keep existing values.');

      const keepPh = t('mdbBatchPlaceholderKeep') || 'Leave blank to keep existing';
      const fieldBlocks = [];

      for (const f of schema) {
        const label = getBatchFieldLabel(f);
        const inputId = `be-fld-${f.key}`;

        if (typeKey === 'chips' && f.key === 'items') {
          fieldBlocks.push(`
            <div class="batch-form-field" style="flex:1 1 260px;min-width:220px;">
              <label for="be-chip-add">${t('mdbBatchAddChips') || 'Add Chips to Categories'}</label>
              <input type="text" id="be-chip-add" placeholder="${t('mdbBatchAddChipsPlaceholder') || 'e.g. Active listener, Needs encouragement'}">
              <div class="form-hint">${t('mdbHintCommaSep') || 'Comma-separated or newline-separated values'}</div>
            </div>
            <div class="batch-form-field" style="flex:1 1 260px;min-width:220px;">
              <label for="be-chip-remove">${t('mdbBatchRemoveChips') || 'Remove Chips from Categories'}</label>
              <input type="text" id="be-chip-remove" placeholder="${t('mdbBatchRemoveChipsPlaceholder') || 'e.g. Outdated chip 1, Outdated chip 2'}">
              <div class="form-hint">${t('mdbHintCommaSep') || 'Comma-separated values'}</div>
            </div>
          `);
          continue;
        }

        const isIdPatternField = f.key === 'id' || (typeKey === 'scales' && f.key === 'key');
        const isArrayLike = f.type === 'array' || (typeKey === 'wordbanks' && f.key === 'theme');

        if (f.type === 'boolean') {
          fieldBlocks.push(`
            <div class="batch-form-field" style="flex:1 1 150px;min-width:140px;">
              <label for="${esc(inputId)}">${esc(label)}</label>
              <select id="${esc(inputId)}" data-batch-field-key="${esc(f.key)}" data-batch-field-type="boolean">
                <option value="">${esc(t('mdbBatchKeepExisting') || '— Keep existing —')}</option>
                <option value="true">${esc(t('mdbBatchBoolTrue') || 'True')}</option>
                <option value="false">${esc(t('mdbBatchBoolFalse') || 'False')}</option>
              </select>
            </div>
          `);
        } else if (f.type === 'number') {
          fieldBlocks.push(`
            <div class="batch-form-field" style="flex:1 1 140px;min-width:120px;">
              <label for="${esc(inputId)}">${esc(label)}</label>
              <input type="number" step="any" id="${esc(inputId)}" data-batch-field-key="${esc(f.key)}" data-batch-field-type="number" placeholder="${esc(keepPh)}">
            </div>
          `);
        } else if (isArrayLike) {
          const modeId = `${inputId}-mode`;
          const ph = f.longArray ? (t('mdbHintNewlineSep') || 'One item per line') : (t('mdbHintCommaSep') || 'Comma-separated values');
          const inputEl = f.longArray
            ? `<textarea id="${esc(inputId)}" rows="2" data-batch-field-key="${esc(f.key)}" data-batch-field-type="array" data-batch-long-array="1" placeholder="${esc(ph)}"></textarea>`
            : `<input type="text" id="${esc(inputId)}" data-batch-field-key="${esc(f.key)}" data-batch-field-type="array" placeholder="${esc(ph)}">`;
          fieldBlocks.push(`
            <div class="batch-form-field" style="flex:1 1 260px;min-width:220px;">
              <label for="${esc(inputId)}">${esc(label)}</label>
              <div class="batch-arr-row">
                ${inputEl}
                <select id="${esc(modeId)}" class="batch-arr-mode" data-batch-arr-mode-for="${esc(f.key)}">
                  <option value="add">${esc(t('mdbBatchArrAdd') || 'Add')}</option>
                  <option value="replace">${esc(t('mdbBatchArrReplace') || 'Replace')}</option>
                  <option value="remove">${esc(t('mdbBatchArrRemove') || 'Remove')}</option>
                </select>
              </div>
            </div>
          `);
        } else if (f.type === 'object') {
          fieldBlocks.push(`
            <div class="batch-form-field" style="flex:1 1 260px;min-width:220px;">
              <label for="${esc(inputId)}">${esc(label)}</label>
              <textarea id="${esc(inputId)}" rows="2" data-batch-field-key="${esc(f.key)}" data-batch-field-type="object" placeholder="${esc(keepPh)}"></textarea>
            </div>
          `);
        } else if (f.isLong) {
          fieldBlocks.push(`
            <div class="batch-form-field" style="flex:1 1 260px;min-width:220px;">
              <label for="${esc(inputId)}">${esc(label)}</label>
              <textarea id="${esc(inputId)}" rows="2" data-batch-field-key="${esc(f.key)}" data-batch-field-type="string" placeholder="${esc(keepPh)}"></textarea>
            </div>
          `);
        } else {
          const ph = isIdPatternField ? (t('mdbBatchCompIdPlaceholder') || 'e.g. C-{n} or static ID') : keepPh;
          fieldBlocks.push(`
            <div class="batch-form-field" style="flex:1 1 180px;min-width:150px;">
              <label for="${esc(inputId)}">${esc(label)}</label>
              <input type="text" id="${esc(inputId)}" data-batch-field-key="${esc(f.key)}" data-batch-field-type="${esc(f.type || 'string')}" placeholder="${esc(ph)}">
              ${isIdPatternField ? `<div class="form-hint">${t('mdbBatchHintIdPattern') || 'Use {n} for 1,2,3 or {0n} for 01,02'}</div>` : ''}
            </div>
          `);
        }
      }

      const fieldsHtml = fieldBlocks.join('');

      const clearFieldsList = schema.map(f => ({ key: f.key, label: getBatchFieldLabel(f) }));
      const clearFieldsHtml = clearFieldsList.length ? `
        <div class="batch-section-box">
          <div class="batch-section-hd-row">
            <div class="batch-section-title" style="margin-bottom:0;">
              <img src="../assets/icons/eraser.svg" class="btn-icon btn-icon-xs" alt="" />
              <span>${t('mdbBatchSectionClearFields') || 'Clear Fields'}</span>
            </div>
            <div class="batch-clear-toggles">
              <button type="button" class="btn btn-secondary btn-sm" data-mdb-action="clear-fields-all" style="padding:2px 8px;font-size:0.72rem;">${t('mdbBtnAll') || 'All'}</button>
              <button type="button" class="btn btn-secondary btn-sm" data-mdb-action="clear-fields-none" style="padding:2px 8px;font-size:0.72rem;">${t('mdbBtnNone') || 'None'}</button>
            </div>
          </div>
          <div class="batch-clear-hint">${t('mdbBatchClearFieldsHint') || 'Checked fields will be emptied on all selected records when you click Apply.'}</div>
          <div class="batch-clear-grid">
            ${clearFieldsList.map(cf => `
              <label class="batch-clear-chip">
                <input type="checkbox" data-batch-clear-field="${esc(cf.key)}">
                <span>${esc(cf.label)}</span>
              </label>
            `).join('')}
          </div>
        </div>` : '';

      const panelBadge = $('batch-panel-count-badge');
      if (panelBadge) panelBadge.textContent = tFmt('mdbNSelected', { n: count });

      panel.innerHTML = `
        <div class="batch-panel-hint">${esc(hintText)}</div>

        <!-- PREFIX & SUFFIX SECTION -->
        <div class="batch-section-box">
          <div class="batch-section-title">
            <img src="../assets/icons/edit-word.svg" class="btn-icon btn-icon-xs" alt="" />
            <span>${t('mdbBatchPrefixSuffix') || 'Add Prefix & Suffix to Elements'}</span>
          </div>
          <div class="batch-form-grid">
            <div class="batch-form-field" style="flex:1;min-width:180px;">
              <label for="be-prefix-target">${t('mdbBatchTargetElement') || 'Target Element'}</label>
              <select id="be-prefix-target">
                ${targets.map(opt => `<option value="${esc(opt.val)}">${esc(opt.label)}</option>`).join('')}
              </select>
            </div>
            <div class="batch-form-field" style="flex:1;min-width:160px;">
              <label for="be-prefix">${t('mdbBatchPrefix') || 'Prefix (prepended)'}</label>
              <input type="text" id="be-prefix" placeholder="${t('mdbBatchPrefixPlaceholder') || 'e.g. [Oral] , C-'}">
            </div>
            <div class="batch-form-field" style="flex:1;min-width:160px;">
              <label for="be-suffix">${t('mdbBatchSuffix') || 'Suffix (appended)'}</label>
              <input type="text" id="be-suffix" placeholder="${t('mdbBatchSuffixPlaceholder') || 'e.g. (Term 1), -v2'}">
            </div>
          </div>
        </div>

        <!-- FIELDS SECTION (if applicable) -->
        ${fieldsHtml ? `
        <div class="batch-section-box">
          <div class="batch-section-title">
            <img src="../assets/icons/gear.svg" class="btn-icon btn-icon-xs" alt="" />
            <span>${t('mdbBatchSectionFields') || 'Batch Fields & Properties'}</span>
          </div>
          <div class="batch-form-grid">
            ${fieldsHtml}
          </div>
        </div>` : ''}

        <!-- CLEAR FIELDS SECTION -->
        ${clearFieldsHtml}
      `;
    }

    function toggleBatchPanel() {
      const bg = $('batch-edit-bg');
      if (!bg) return;
      const wasHidden = bg.classList.contains('hidden');
      if (wasHidden) {
        renderBatchPanel();
        bg.classList.remove('hidden');
        const fb = $('batch-feedback');
        if (fb) fb.textContent = '';
        const firstInput = bg.querySelector('#batch-panel input:not([type="checkbox"]), #batch-panel select');
        if (firstInput) setTimeout(() => firstInput.focus(), 20);
      } else {
        closeBatchPanel();
      }
    }

    function closeBatchPanel() {
      const bg = $('batch-edit-bg');
      if (bg) bg.classList.add('hidden');
    }

    function formatIdPattern(pattern, num, total) {
      if (!pattern) return '';
      let id = pattern;
      let hasToken = false;
      if (/\{0+[ni]\}/i.test(id)) {
        hasToken = true;
        id = id.replace(/\{(0+)[ni]\}/gi, (_, zeroes) => String(num).padStart(zeroes.length + 1, '0'));
      }
      if (/\{[ni](?:ndex)?\}/i.test(id)) {
        hasToken = true;
        id = id.replace(/\{[ni](?:ndex)?\}/gi, String(num));
      }
      if (!hasToken && total > 1) {
        if (id.endsWith('-') || id.endsWith('_') || id.endsWith('.')) {
          id = `${id}${num}`;
        } else {
          id = `${id}-${num}`;
        }
      }
      return id;
    }

    async function applyBatchEdit() {
      const fb = $('batch-feedback');
      const selected = [...S.batchSel];
      if (!selected.length) {
        if (fb) fb.textContent = t('mdbBatchWarnSelect');
        return;
      }

      // 1. Prefix & Suffix
      const targetElement = $('be-prefix-target')?.value || '';
      const prefix = $('be-prefix')?.value || '';
      const suffix = $('be-suffix')?.value || '';
      const hasPrefixSuffix = (prefix.length > 0 || suffix.length > 0) && targetElement.length > 0;

      // 2. Collect field edits
      let hasChanges = hasPrefixSuffix;

      // Chips special add/remove inputs
      const addChips = parseCsvOrNewlineList($('be-chip-add')?.value || '');
      const removeChips = parseCsvList($('be-chip-remove')?.value || '');
      if (S.typeKey === 'chips' && (addChips.length || removeChips.length)) {
        hasChanges = true;
      }

      // Generic schema-driven field inputs
      const panel = $('batch-panel');
      const fieldEdits = [];
      if (panel) {
        panel.querySelectorAll('[data-batch-field-key]').forEach(el => {
          const fk = el.getAttribute('data-batch-field-key');
          const fType = el.getAttribute('data-batch-field-type') || 'string';
          const raw = el.value;
          if (!fk) return;
          if (fType === 'boolean') {
            if (raw === 'true' || raw === 'false') {
              fieldEdits.push({ key: fk, type: 'boolean', value: raw === 'true' });
              hasChanges = true;
            }
          } else if (fType === 'number') {
            const trimmed = String(raw ?? '').trim();
            if (trimmed !== '' && !isNaN(Number(trimmed))) {
              fieldEdits.push({ key: fk, type: 'number', value: Number(trimmed) });
              hasChanges = true;
            }
          } else if (fType === 'array') {
            const isLongArr = el.getAttribute('data-batch-long-array') === '1';
            const items = isLongArr
              ? String(raw || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean)
              : parseCsvOrNewlineList(raw || '');
            if (items.length > 0) {
              const modeSel = panel.querySelector(`[data-batch-arr-mode-for="${CSS.escape(fk)}"]`);
              const mode = modeSel ? modeSel.value : 'add';
              fieldEdits.push({ key: fk, type: 'array', items, mode });
              hasChanges = true;
            }
          } else if (fType === 'object') {
            const trimmed = String(raw || '').trim();
            if (trimmed) {
              let parsedObj = null;
              if (trimmed.startsWith('{')) {
                try {
                  const p = JSON.parse(trimmed);
                  if (p && typeof p === 'object' && !Array.isArray(p)) parsedObj = p;
                } catch (_) {}
              } else {
                const obj = {};
                for (const line of trimmed.split(/\r?\n/)) {
                  const idx = line.indexOf(':');
                  if (idx > 0) {
                    const k = line.slice(0, idx).trim();
                    const v = line.slice(idx + 1).trim();
                    if (k) obj[k] = isNaN(Number(v)) ? v : Number(v);
                  }
                }
                if (Object.keys(obj).length) parsedObj = obj;
              }
              if (parsedObj) {
                fieldEdits.push({ key: fk, type: 'object', value: parsedObj });
                hasChanges = true;
              }
            }
          } else {
            const trimmed = String(raw || '').trim();
            if (trimmed) {
              const finalVal = (fk === 'level' && (S.typeKey === 'wordbanks' || S.typeKey === 'competences' || S.typeKey === 'descriptors'))
                ? trimmed.toUpperCase()
                : trimmed;
              fieldEdits.push({ key: fk, type: fType, value: finalVal });
              hasChanges = true;
            }
          }
        });
      }

      // Clear Fields
      const clearFieldKeys = panel
        ? [...panel.querySelectorAll('input[data-batch-clear-field]:checked')].map(el => el.getAttribute('data-batch-clear-field')).filter(Boolean)
        : [];
      if (clearFieldKeys.length > 0) {
        hasChanges = true;
      }

      if (!hasChanges) {
        if (fb) fb.textContent = t('mdbBatchWarnField');
        return;
      }

      const affectedFiles = new Set();
      let updated = 0;

      for (let recIdx = 0; recIdx < selected.length; recIdx++) {
        const key = selected[recIdx];
        const [fi, ri] = key.split(':').map(Number);
        const rec = S.files[fi]?.records[ri];
        if (!rec) continue;

        // Clear selected fields first so any newly entered values can still populate them
        for (const fk of clearFieldKeys) {
          const schemaField = (S.schema || []).find(f => f.key === fk);
          const fType = schemaField?.type || '';
          if (fType === 'array' || Array.isArray(rec[fk])) {
            rec[fk] = [];
          } else if (fType === 'number') {
            rec[fk] = null;
          } else if (fType === 'boolean') {
            rec[fk] = false;
          } else if (fType === 'object' || (rec[fk] && typeof rec[fk] === 'object')) {
            rec[fk] = {};
          } else {
            rec[fk] = '';
          }
        }

        // Apply Prefix & Suffix
        if (hasPrefixSuffix) {
          let resolvedKey = targetElement;
          if (S.typeKey === 'wordbanks') {
            if (targetElement === 'word') resolvedKey = ('word' in rec) ? 'word' : (('english' in rec) ? 'english' : 'word');
            else if (targetElement === 'translation') resolvedKey = ('translation' in rec) ? 'translation' : (('french' in rec) ? 'french' : (('meaning' in rec) ? 'meaning' : 'translation'));
          }
          if (Array.isArray(rec[resolvedKey])) {
            rec[resolvedKey] = rec[resolvedKey].map(v => `${prefix}${v}${suffix}`);
          } else {
            rec[resolvedKey] = `${prefix}${rec[resolvedKey] ?? ''}${suffix}`;
          }
        }

        // Apply Chips add/remove
        if (S.typeKey === 'chips') {
          if (addChips.length) {
            if (!Array.isArray(rec.items)) rec.items = [];
            const seen = new Set(rec.items.map(s => String(s).toLowerCase().trim()));
            for (const item of addChips) {
              const trimmed = item.trim();
              if (trimmed && !seen.has(trimmed.toLowerCase())) {
                rec.items.push(trimmed);
                seen.add(trimmed.toLowerCase());
              }
            }
          }
          if (removeChips.length && Array.isArray(rec.items)) {
            const remSet = new Set(removeChips.map(s => String(s).toLowerCase().trim()));
            rec.items = rec.items.filter(it => !remSet.has(String(it).toLowerCase().trim()));
          }
        }

        // Apply schema-driven field edits
        for (const ed of fieldEdits) {
          if (ed.type === 'boolean' || ed.type === 'number') {
            rec[ed.key] = ed.value;
          } else if (ed.type === 'object') {
            rec[ed.key] = { ...ed.value };
          } else if (ed.type === 'array') {
            const existingArr = (S.typeKey === 'wordbanks' && ed.key === 'theme')
              ? getRecordThemes(rec)
              : (Array.isArray(rec[ed.key]) ? rec[ed.key] : (rec[ed.key] ? [rec[ed.key]] : []));
            let nextArr;
            if (ed.mode === 'replace') {
              nextArr = [...ed.items];
            } else if (ed.mode === 'remove') {
              const remSet = new Set(ed.items.map(v => String(v).toLowerCase().trim()));
              nextArr = existingArr.filter(v => !remSet.has(String(v).toLowerCase().trim()));
            } else {
              nextArr = mergeTagList(existingArr, ed.items);
            }
            if (S.typeKey === 'wordbanks' && ed.key === 'theme') {
              rec.theme = nextArr.length === 0 ? '' : (nextArr.length === 1 ? nextArr[0] : nextArr);
            } else {
              rec[ed.key] = nextArr;
            }
          } else if (ed.key === 'id' || (S.typeKey === 'scales' && ed.key === 'key')) {
            rec[ed.key] = formatIdPattern(ed.value, recIdx + 1, selected.length);
          } else {
            rec[ed.key] = ed.value;
          }
        }

        affectedFiles.add(fi);
        updated++;
      }

      for (const fi of affectedFiles) {
        if (!await saveFile(fi)) return;
      }

      if (panel) {
        panel.querySelectorAll('input[data-batch-clear-field]:checked').forEach(cb => { cb.checked = false; });
      }

      S.schema = buildSchema(getAllRecords());
      renderAll();
      closeBatchPanel();
      const successMsg = tFmt('mdbBatchUpdated', { n: updated });
      if (typeof showToast === 'function') showToast(successMsg);
    }

    async function deleteSelectedBatch() {
      const selected = [...S.batchSel];
      if (!selected.length) return;
      const count = selected.length;
      if (!await showConfirm(tFmt('mdbConfirmDeleteBatch', { n: count }))) return;

      const byFile = {};
      for (const key of selected) {
        const [fi, ri] = key.split(':').map(Number);
        if (!byFile[fi]) byFile[fi] = [];
        byFile[fi].push(ri);
      }

      for (const [fiStr, indices] of Object.entries(byFile)) {
        const fi = Number(fiStr);
        for (const ri of [...indices].sort((a, b) => b - a)) {
          S.files[fi].records.splice(ri, 1);
        }
        if (!await saveFile(fi)) return;
      }

      S.batchSel.clear();
      S.schema = buildSchema(getAllRecords());
      closeBatchPanel();
      renderAll();
    }

    // ─────────────────────────────────────────────────────────────────────
    // GLOBAL SEARCH (no type selected)
    // ─────────────────────────────────────────────────────────────────────
    let _mdbGlobalTimer = null;

    function mdbGlobalSearchDebounced(q) {
      clearTimeout(_mdbGlobalTimer);
      _mdbGlobalTimer = setTimeout(() => mdbGlobalSearch(q), 120);
    }

    async function mdbGlobalSearch(q) {
      const resultsEl = $('mdb-global-results');
      if (!resultsEl) return;
      const trimmed = q.trim();
      if (!trimmed) { resultsEl.style.display = 'none'; return; }

      resultsEl.style.display = '';
      resultsEl.innerHTML = `<div style="padding:12px 14px;" class="ld-inline"><span
          class="ld"></span>${t('mdbSearching')}</div>`;

      if (!window.Desktop || !Desktop.isElectron()) {
        resultsEl.innerHTML = `<div style="padding:12px 14px;color:#999;font-size:0.82rem;">${t('mdbNotAvailableOutside')}
      </div>`;
        return;
      }

      const foldedQ = foldString(trimmed);
      const hits = [];

      function searchRecords(records, typeKey, typeLabel, filename) {
        for (let ri = 0; ri < records.length; ri++) {
          const r = records[ri];
          if (!r) continue;
          if (!r._fSearch) indexRecord(r);
          if (r._fSearch && r._fSearch.includes(foldedQ)) {
            hits.push({ ...r, _typeKey: typeKey, _typeLabel: typeLabel, _file: filename, _recordIndex: ri });
            if (hits.length >= 60) return true;
          }
        }
        return false;
      }

      for (const def of TYPE_DEFS) {
        try {
          if (_gsc[def.key] !== undefined) {
            // Cache warm — no I/O needed
            for (const [filename, fileData] of Object.entries(_gsc[def.key])) {
              if (searchRecords(fileData.records, def.key, t(def.labelKey), filename)) break;
            }
          } else {
            // Cache cold — load on demand and populate for future searches
            const list = await Desktop.listFiles(def.target, { extensions: ['.js'] });
            const fileEntries = _normalizeFileList(list);
            if (!fileEntries.length) { _gsc[def.key] = {}; continue; }
            const typeFiles = {};
            const SEARCH_CONCURRENCY = 4;
            const pendingNames = fileEntries
              .map(_normalizeDbRelPath)
              .filter(Boolean);
            for (let i = 0; i < pendingNames.length; i += SEARCH_CONCURRENCY) {
              const chunk = pendingNames.slice(i, i + SEARCH_CONCURRENCY);
              const loaded = await Promise.all(chunk.map(async (filename) => {
                const raw = await Desktop.readText(def.target, filename);
                if (!raw?.ok || !raw.content) return null;
                const varName = detectVarName(raw.content) || VAR_NAME_DEFAULTS[def.key] || 'customData';
                const records = _parseRecords(raw.content);
                if (!records) return null;
                normalizeRecords(records, def.key);
                return { filename, records, varName };
              }));
              let hitLimit = false;
              for (const entry of loaded) {
                if (!entry) continue;
                typeFiles[entry.filename] = { records: entry.records, varName: entry.varName };
                if (searchRecords(entry.records, def.key, t(def.labelKey), entry.filename)) {
                  hitLimit = true;
                  break;
                }
              }
              if (hitLimit) break;
            }
            _gsc[def.key] = typeFiles;
          }
        } catch (e) { }
        if (hits.length >= 60) break;
      }

      if (!hits.length) {
        resultsEl.innerHTML = `<div style="padding:12px 14px;color:#999;font-size:0.82rem;">${t('mdbNoResultsFound')}
        </div>`;
        return;
      }

      const rows = hits.map(r => {
        const primary = r.word || r.sentence || r.quote || r.correct || Object.values(r).find(v => typeof v === 'string'
          && !String(v).startsWith('_')) || '';
        const secondary = (Array.isArray(r.definition) ? r.definition[0] : r.definition) || r.french || r.theme ||
          r.author || r.erroneous || '';
        return `<div data-type-key="${esc(r._typeKey)}" data-filename="${esc(r._file)}"
          data-record-index="${r._recordIndex}"
          style="display:flex;gap:10px;align-items:baseline;padding:7px 14px;border-bottom:1px solid #f0f0f0;cursor:pointer;"
          data-mdb-action="global-result">
          <span
            style="flex:1;min-width:0;font-weight:700;font-size:0.84rem;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"
            title="${esc(String(primary))}">${esc(String(primary))}</span>
          <span
            style="color:#666;font-size:0.78rem;flex:2;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"
            title="${esc(String(secondary || '').slice(0, 200))}">${esc(String(secondary || '').slice(0, 80))}</span>
          <span style="color:#bbb;font-size:0.71rem;white-space:nowrap;flex-shrink:0;">${esc(r._typeLabel)} ·
            ${esc(r._file)}</span>
        </div>`;
      }).join('');

      const capSuffix = hits.length >= 60 ? ' ' + t('mdbResultsFirst60') : '';
      const countLabel = hits.length === 1 ? t('mdbNResult') : tFmt('mdbNResults', { n: hits.length });
      resultsEl.innerHTML = `<div
          style="padding:5px 14px;font-size:0.71rem;font-weight:800;color:#999;text-transform:uppercase;letter-spacing:0.7px;border-bottom:1px solid #eee;">
          ${countLabel}${capSuffix}</div>${rows}`;
    }

    // ─────────────────────────────────────────────────────────────────────
    // GLOBAL SEARCH → OPEN FOR EDIT
    // ─────────────────────────────────────────────────────────────────────
    async function openGlobalResult(typeKey, filename, recordIndex) {
      $('mdb-global-results').style.display = 'none';
      $('mdb-global-search').value = '';

      if (S.typeKey !== typeKey) await selectType(typeKey);

      let fi = S.files.findIndex(f => f.name === filename);
      if (fi === -1) return;

      if (S.files[fi].status === 'pending') {
        const def = getTypeDef(typeKey);
        await loadFileContent(fi, def);
        S.schema = buildSchema(getAllRecords());
        renderFilePills();
        renderFilterBar();
        renderTable();
      }

      if (S.files[fi].status !== 'loaded') return;

      // Make the file visible in the pills
      if (!S.filters['_srcMulti']) S.filters['_srcMulti'] = new Set();
      S.filters['_srcMulti'].add(filename);
      renderFilePills();
      renderTable();

      openEdit(fi, recordIndex);
    }

    // ─────────────────────────────────────────────────────────────────────
    // TUTORIAL
    // ─────────────────────────────────────────────────────────────────────
    async function startMdbTutorial() {
      if (typeof Tutorial === 'undefined' || typeof Tutorial.start !== 'function') return;
      if (!S.typeKey && typeof DATA_TYPES !== 'undefined' && DATA_TYPES.length > 0) {
        await selectType(DATA_TYPES[0].key);
      }
      const steps = [
        { selector: '#app-nav', title: t('tutMdb1Title'), text: t('tutMdb1Text') },
        { selector: '#sidebar', title: t('tutMdb2Title'), text: t('tutMdb2Text') },
        { selector: '#pills-row', title: t('tutMdb4Title'), text: t('tutMdb4Text') },
        { selector: '#actions-row', title: t('tutMdb5Title'), text: t('tutMdb5Text') },
        { selector: '#filter-bar', title: t('tutMdb6Title'), text: t('tutMdb6Text') },
        { selector: '#table-wrap', title: t('tutMdb7Title'), text: t('tutMdb7Text') },
        {
          selector: '#actions-row',
          title: t('tutMdb8Title'),
          text: t('tutMdb8Text'),
          onShow: function () {
            const exp = $('export-dropdown');
            if (exp && exp.style.display === 'none') exp.style.display = 'inline-block';
          }
        }
      ].filter(function (s) {
        if (!s || !s.selector) return false;
        let el = null;
        try { el = document.querySelector(s.selector); } catch (e) {}
        if (!el) return false;
        if (typeof s.onShow === 'function') return true;
        const rect = el.getBoundingClientRect();
        return rect.width > 0 || rect.height > 0;
      });
      if (steps.length > 0) {
        Tutorial.start(steps, {
          next: t('tutNext'),
          prev: t('tutPrev'),
          skip: t('tutSkip'),
          done: t('tutDone')
        });
      }
    }

    // ─────────────────────────────────────────────────────────────────────
    // START
    // ─────────────────────────────────────────────────────────────────────
    document.addEventListener('keydown', e => {
      const keyLower = String(e.key || '').toLowerCase();
      const isCtrlA = (e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && keyLower === 'a';
      const isDel = e.key === 'Delete' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;

      if (isCtrlA || isDel) {
        const tgt = e.target;
        const tag = tgt && tgt.tagName ? tgt.tagName.toUpperCase() : '';
        const inputType = tag === 'INPUT' ? String(tgt.type || 'text').toLowerCase() : '';
        const isTextInput = (tag === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'reset'].includes(inputType))
          || tag === 'TEXTAREA'
          || tag === 'SELECT'
          || (tgt && tgt.isContentEditable);
        const hasOpenModal = Boolean(
          document.querySelector('.modal-bg:not(.hidden), .dlg-overlay, #skm-overlay, #tut-overlay')
        );
        const typeContent = $('type-content');
        const inDatabase = Boolean(S.typeKey && typeContent && !typeContent.classList.contains('hidden') && isBatchSupported());
        if (!isTextInput && !hasOpenModal && inDatabase) {
          if (isCtrlA && getDisplayRecords().length > 0) {
            e.preventDefault();
            batchSelectAll();
            return;
          }
          if (isDel && S.batchSel.size > 0) {
            e.preventDefault();
            deleteSelectedBatch();
            return;
          }
        }
      }

      if (e.key === 'Escape') {
        // 1. Row context menu
        const rcm = $('row-context-menu');
        if (rcm && !rcm.classList.contains('hidden') && rcm.style.visibility !== 'hidden') {
          closeRowContextMenu();
          e.preventDefault();
          e.stopPropagation();
          if (e.stopImmediatePropagation) e.stopImmediatePropagation();
          return;
        }

        // 2. Multi-select filter dropdowns
        if (document.querySelector('.mdb-ms-wrap.open')) {
          closeAllMdbDropdowns();
          e.preventDefault();
          e.stopPropagation();
          if (e.stopImmediatePropagation) e.stopImmediatePropagation();
          return;
        }

        // 3. Higher z-index modals / subdialogs
        if ($('ai-prompt-bg') && !$('ai-prompt-bg').classList.contains('hidden')) {
          if (typeof closeAiPromptModal === 'function') closeAiPromptModal();
          else $('ai-prompt-bg').classList.add('hidden');
          e.preventDefault();
          e.stopPropagation();
          if (e.stopImmediatePropagation) e.stopImmediatePropagation();
          return;
        }
        if ($('ai-studio-bg') && !$('ai-studio-bg').classList.contains('hidden')) {
          if (typeof closeMdbAiStudio === 'function') closeMdbAiStudio();
          else $('ai-studio-bg').classList.add('hidden');
          e.preventDefault();
          e.stopPropagation();
          if (e.stopImmediatePropagation) e.stopImmediatePropagation();
          return;
        }
        if ($('ai-field-picker-bg') && !$('ai-field-picker-bg').classList.contains('hidden')) {
          if (typeof closeAiFieldPicker === 'function') closeAiFieldPicker(null);
          else $('ai-field-picker-bg').classList.add('hidden');
          e.preventDefault();
          e.stopPropagation();
          if (e.stopImmediatePropagation) e.stopImmediatePropagation();
          return;
        }
        if ($('autofill-bg') && !$('autofill-bg').classList.contains('hidden')) {
          closeAutofill();
          e.preventDefault();
          e.stopPropagation();
          if (e.stopImmediatePropagation) e.stopImmediatePropagation();
          return;
        }
        if ($('batch-autofill-bg') && !$('batch-autofill-bg').classList.contains('hidden')) {
          if (typeof MdbAi !== 'undefined' && typeof MdbAi.isBatchRunning === 'function' && MdbAi.isBatchRunning()) {
            minimizeBatchAutofillModal();
          } else {
            closeBatchAutofillModal();
          }
          e.preventDefault();
          e.stopPropagation();
          if (e.stopImmediatePropagation) e.stopImmediatePropagation();
          return;
        }
        if ($('batch-edit-bg') && !$('batch-edit-bg').classList.contains('hidden')) {
          closeBatchPanel();
          e.preventDefault();
          e.stopPropagation();
          if (e.stopImmediatePropagation) e.stopImmediatePropagation();
          return;
        }
        if ($('mdb-comp-picker-bg') && !$('mdb-comp-picker-bg').classList.contains('hidden')) {
          closeMdbCompPicker();
          e.preventDefault();
          e.stopPropagation();
          if (e.stopImmediatePropagation) e.stopImmediatePropagation();
          return;
        }
        if ($('col-picker-bg') && !$('col-picker-bg').classList.contains('hidden')) {
          closeColPicker();
          e.preventDefault();
          e.stopPropagation();
          if (e.stopImmediatePropagation) e.stopImmediatePropagation();
          return;
        }
        if ($('add-col-bg') && !$('add-col-bg').classList.contains('hidden')) {
          closeAddColumnModal();
          e.preventDefault();
          e.stopPropagation();
          if (e.stopImmediatePropagation) e.stopImmediatePropagation();
          return;
        }
        if ($('copy-modal-bg') && !$('copy-modal-bg').classList.contains('hidden')) {
          closeCopyModal();
          e.preventDefault();
          e.stopPropagation();
          if (e.stopImmediatePropagation) e.stopImmediatePropagation();
          return;
        }
        const wum = $('word-usage-modal');
        if (wum && !wum.classList.contains('hidden')) {
          if (typeof closeWordUsageModal === 'function') closeWordUsageModal();
          else wum.classList.add('hidden');
          e.preventDefault();
          e.stopPropagation();
          if (e.stopImmediatePropagation) e.stopImmediatePropagation();
          return;
        }
        if ($('merge-bg') && !$('merge-bg').classList.contains('hidden')) {
          closeMerge();
          e.preventDefault();
          e.stopPropagation();
          if (e.stopImmediatePropagation) e.stopImmediatePropagation();
          return;
        }
        if ($('del-bg') && !$('del-bg').classList.contains('hidden')) {
          closeDel();
          e.preventDefault();
          e.stopPropagation();
          if (e.stopImmediatePropagation) e.stopImmediatePropagation();
          return;
        }
        if ($('nf-bg') && !$('nf-bg').classList.contains('hidden')) {
          closeNF();
          e.preventDefault();
          e.stopPropagation();
          if (e.stopImmediatePropagation) e.stopImmediatePropagation();
          return;
        }
        if ($('edit-bg') && !$('edit-bg').classList.contains('hidden')) {
          closeEdit();
          e.preventDefault();
          e.stopPropagation();
          if (e.stopImmediatePropagation) e.stopImmediatePropagation();
          return;
        }
      }
    });
    document.addEventListener('click', e => {
      if (!e.target.closest('.mdb-ms-wrap')) {
        closeAllMdbDropdowns();
      }
    });
    let _resolveMdbReady;
    window.__mdbReadyPromise = new Promise(function (resolve) { _resolveMdbReady = resolve; });
    document.addEventListener('DOMContentLoaded', async function () {
      try {
        await Promise.resolve(window.__mdbBootstrapPromise).catch(function () {});
        init();
        if (window.MdbBatchAutofillStore && typeof window.MdbBatchAutofillStore.load === 'function') {
          window.MdbBatchAutofillStore.load().then(function (job) {
            if (job && job.status === 'paused' && window.MdbAi && typeof window.MdbAi.showPausedBatchPopover === 'function') {
              window.MdbAi.showPausedBatchPopover(job);
            }
          }).catch(function () {});
        }
        try {
          const tourKey = 'cmt_tour_seen_manage_database';
          if (!localStorage.getItem(tourKey)) {
            localStorage.setItem(tourKey, '1');
            startMdbTutorial();
          }
        } catch (e) {}
      } finally {
        _resolveMdbReady();
      }
      if (window.SlmService) {
        var wsEl = document.getElementById('ai-studio-worker-status');
        if (wsEl && typeof SlmService.mountStatusBanner === 'function') {
          SlmService.mountStatusBanner(wsEl);
        }
        var presetsEl = document.getElementById('ai-studio-presets');
        var promptEl = document.getElementById('ai-studio-prompt-input');
        if (presetsEl && promptEl && typeof SlmService.getTeacherPresets === 'function') {
          presetsEl.style.display = 'flex';
          presetsEl.style.flexWrap = 'wrap';
          presetsEl.style.gap = '6px';
          presetsEl.style.marginTop = '8px';
          SlmService.getTeacherPresets().forEach(function (preset) {
            var chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'btn btn-secondary btn-sm';
            chip.textContent = preset.label;
            chip.addEventListener('click', function () {
              var cur = (promptEl.value || '').trim();
              promptEl.value = cur ? (preset.prompt + cur) : preset.prompt;
              promptEl.focus();
            });
            presetsEl.appendChild(chip);
          });
        }
      }
    });

    window.MdbGameExportBridge = {
      S,
      TYPE_DEFS,
      getTypeDef,
      readRecords,
      getTargetExportRows: function () {
        if (S.selected && S.selected.size > 0) {
          const disp = getDisplayRecords();
          const picked = disp.filter(r => S.selected.has(r._fi + ':' + r._ri));
          if (picked.length > 0) return picked;
        }
        return getDisplayRecords();
      },
      exportTimestamp,
      downloadExportFile
    };

    window.MdbRootMergeBridge = {
      S,
      saveFile,
      buildSchema,
      getAllRecords,
      getDisplayRecords,
      renderAll,
      batchKey,
      closeBatchPanel,
      getCustomColumns
    };

    window.MdbLexicalGraphBridge = {
      S,
      saveFile,
      buildSchema,
      getAllRecords,
      renderAll,
      getLexicalGraph,
      loadFileContent,
      getTypeDef,
      t,
      tFmt,
      showToast
    };

    window.MdbSchemaBridge = {
      S,
      TYPE_DEFS,
      getTypeDef,
      saveFile,
      buildSchema,
      getAllRecords,
      renderAll,
      openEdit,
      getCustomColumns
    };

    window.MdbListMergeBridge = {
      S,
      VAR_NAME_DEFAULTS,
      getTypeDef,
      buildJsContent,
      Desktop: typeof Desktop !== 'undefined' ? Desktop : null,
      t,
      tFmt,
      showToast,
      commitMergeResult
    };

    window.MdbQuickWordListBridge = {
      S,
      VAR_NAME_DEFAULTS,
      _gsc,
      getTypeDef,
      buildJsContent,
      saveFile,
      ensureWordbankRecordId,
      Desktop: typeof Desktop !== 'undefined' ? Desktop : null,
      renderAll,
      updateSidebarCount,
      broadcastDatabaseChange,
      t,
      tFmt,
      showToast
    };

    window.MdbConsolidateBridge = {
      S,
      getAllRecords,
      saveFile,
      buildSchema,
      renderAll,
      batchKey,
      t,
      tFmt,
      showToast,
      openInRootMerge: function (items) {
        if (!Array.isArray(items) || items.length < 2) return;
        if (!S.batchSel) S.batchSel = new Set();
        S.batchSel.clear();
        items.forEach(it => S.batchSel.add(it.fi + ':' + it.ri));
        if (window.MdbConsolidateModal && typeof window.MdbConsolidateModal.close === 'function') {
          window.MdbConsolidateModal.close();
        }
        if (window.MdbRootMerge && typeof window.MdbRootMerge.openFromBatchSelection === 'function') {
          window.MdbRootMerge.openFromBatchSelection();
        }
      }
    };

    window.MdbAiSortBridge = {
      S,
      getTypeDef,
      getAllRecords,
      getDisplayRecords,
      getSelectedRecords: function () {
        const all = getAllRecords();
        return all.filter(r => S.selected && S.selected.has(r._fi + ':' + r._ri));
      },
      saveFile,
      buildSchema,
      renderAll,
      batchKey,
      selectRecordKeys: function (keys) {
        if (!S.selected) S.selected = new Set();
        S.selected.clear();
        (keys || []).forEach(k => S.selected.add(String(k)));
        if (typeof updateBatchUI === 'function') updateBatchUI();
        renderAll();
      },
      filterBySearch: function (term) {
        S.search = String(term || '');
        const searchEl = $('search-input');
        if (searchEl) searchEl.value = S.search;
        if (typeof S.page === 'number') S.page = 0;
        renderAll();
      },
      applyFrequencyFilter,
      clearFrequencyFilter,
      applyGroupingUpdates: async function (updates) {
        // updates: Array<{ key, theme?: string[], keywords?: string[], applyMode: 'merge'|'replace', targetField: 'theme'|'keywords'|'both' }>
        const touchedFiles = new Set();
        let updatedCount = 0;
        const _normArr = (val) => {
          if (Array.isArray(val)) return val.map(v => String(v == null ? '' : v).trim()).filter(Boolean);
          if (typeof val === 'string') return val.split(/[;,]+/).map(s => s.trim()).filter(Boolean);
          return [];
        };
        const _uniq = (arr) => {
          const seen = new Set();
          const out = [];
          arr.forEach(item => {
            const s = String(item || '').trim();
            if (!s) return;
            const k = s.toLowerCase();
            if (seen.has(k)) return;
            seen.add(k);
            out.push(s);
          });
          return out;
        };

        (updates || []).forEach(u => {
          if (!u || !u.key) return;
          const parts = String(u.key).split(':');
          const fi = parseInt(parts[0], 10);
          const ri = parseInt(parts[1], 10);
          const file = S.files && S.files[fi];
          const rec = file && file.records && file.records[ri];
          if (!rec) return;

          const wantTheme = u.targetField === 'theme' || u.targetField === 'both';
          const wantKw = u.targetField === 'keywords' || u.targetField === 'both';
          let changed = false;

          if (wantTheme && Array.isArray(u.themes) && u.themes.length) {
            const nextThemes = u.applyMode === 'replace'
              ? _uniq(u.themes)
              : _uniq(_normArr(rec.theme).concat(u.themes));
            const nextStr = nextThemes.join(', ');
            if (rec.theme !== nextStr) {
              rec.theme = nextStr;
              changed = true;
            }
          }
          if (wantKw && Array.isArray(u.keywords) && u.keywords.length) {
            const nextKws = u.applyMode === 'replace'
              ? _uniq(u.keywords)
              : _uniq(_normArr(rec.keywords).concat(u.keywords));
            const prevKws = _normArr(rec.keywords);
            if (nextKws.join('|') !== prevKws.join('|')) {
              rec.keywords = nextKws;
              changed = true;
            }
          }

          if (changed) {
            touchedFiles.add(fi);
            updatedCount++;
          }
        });

        for (const fi of touchedFiles) {
          await saveFile(fi);
        }
        if (touchedFiles.size > 0) {
          if (typeof buildSchema === 'function') buildSchema();
          if (typeof broadcastDatabaseChange === 'function') broadcastDatabaseChange();
          renderAll();
        }
        return { updatedCount, filesSaved: touchedFiles.size };
      },
      t,
      tFmt,
      showToast,
      showConfirm: typeof showConfirm === 'function' ? showConfirm : null
    };

    if (window.WysiwygHelper && typeof window.WysiwygHelper.bindContainer === 'function') {
      window.WysiwygHelper.bindContainer(document.body, {
        selector: 'textarea[data-md-upgrade="1"], textarea.cell-inline-textarea, textarea.add-ai-field-val, #epub-ch-edit-text',
        floating: true,
        defaultOptions: { preset: 'inline', syntax: 'markdown', mode: 'floating', tabIndents: false }
      });
    }
