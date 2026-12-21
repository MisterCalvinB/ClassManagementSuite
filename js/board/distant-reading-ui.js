/**
 * Class Management Tools — Distant Reading Studio UI Controller
 * Orchestrates Character Network, Stylistics (Flesch-Kincaid/LIX/MATTR),
 * Themes & Narrative Arc, Collocations/Idioms/KWIC, Optional Local AI Summary,
 * Board Canvas Projections, and HTML/Markdown Report Export.
 */

(function (global) {
  'use strict';

  const COMMUNITY_PALETTE = [
    { bg: '#ffffff', color: '#111111', border: '#2d7d46' }, // sage green
    { bg: '#ffffff', color: '#111111', border: '#2563eb' }, // slate blue
    { bg: '#ffffff', color: '#111111', border: '#d97706' }, // amber
    { bg: '#ffffff', color: '#111111', border: '#7c3aed' }, // violet
    { bg: '#ffffff', color: '#111111', border: '#dc2626' }, // rose
    { bg: '#ffffff', color: '#111111', border: '#0891b2' }  // teal
  ];

  const state = {
    fullText: '',
    rawText: '',
    sections: [],
    selectedSectionIndices: new Set(),
    bookLabel: '',
    lang: 'en',
    langOverride: 'auto',
    activeTab: 'characters',
    detectedCharacters: [],
    mergeSelectedIds: new Set(),
    pairExcerpts: {},
    lastMetrics: null,
    stylistics: null,
    themes: null,
    customThemes: [],
    collocations: null,
    idiomsResult: null,
    kwicQuery: '',
    passageQuery: '',
    passageContextMode: 'window',
    passageFilter: 'all',
    passageResult: null,
    aiSummaryText: '',
    compareTextB: '',
    compareBookBLabel: '',
    compareResult: null,
    filterOptions: {
      commonWordTier: 'basic',
      inflectionMode: 'off',
      excludeStartsWith: '',
      excludeEndsWith: '',
      excludeRules: '',
      maxPercentage: 0
    },
    isRunning: false
  };

  function _t(key, fallback) {
    if (typeof global.i18n !== 'undefined' && typeof global.i18n.t === 'function') {
      const val = global.i18n.t(key);
      if (val && val !== key) return val;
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

  function _toast(msg, isError) {
    if (typeof global.showToast === 'function') {
      global.showToast(msg, !!isError);
    } else if (typeof global.mdbToast === 'function') {
      global.mdbToast(msg);
    }
  }

  function _setProgress(pct, visible) {
    const wrap = document.getElementById('char-net-progress-wrap');
    const fill = document.getElementById('char-net-progress-fill');
    if (wrap) wrap.style.display = visible ? 'block' : 'none';
    if (fill) fill.style.width = Math.max(0, Math.min(100, pct || 0)) + '%';
  }

  function _updateCorpusStats() {
    const badgeLang = document.getElementById('dr-lang-badge');
    const statsEl = document.getElementById('dr-corpus-stats');
    const text = state.rawText || '';
    if (!text.trim()) {
      if (badgeLang) badgeLang.textContent = '--';
      if (statsEl) statsEl.textContent = _t('drNoTextLoaded', 'No text loaded');
      return;
    }

    if (state.langOverride && state.langOverride !== 'auto') {
      state.lang = state.langOverride;
    } else if (global.CharacterNetworkService && typeof global.CharacterNetworkService.detectLanguage === 'function') {
      state.lang = global.CharacterNetworkService.detectLanguage(text);
    }
    const words = (text.match(/\S+/g) || []).length;
    const chapters = Math.max(1, (text.match(/(?:^|\n)\s*(?:chapter|chapitre|kapitel|capitolo|book|livre)\b/gi) || []).length);

    if (badgeLang) {
      badgeLang.textContent = (state.langOverride === 'auto' ? 'AUTO: ' : '') + state.lang.toUpperCase();
    }
    if (statsEl) {
      statsEl.textContent = words.toLocaleString() + ' ' + _t('drWordsLabel', 'words') +
        ' · ' + chapters + ' ' + _t('drChaptersLabel', 'sec.');
    }
    const cmpA = document.getElementById('dr-compare-book-a-name');
    if (cmpA) cmpA.textContent = state.bookLabel || _t('drCustomTextLabel', 'Custom Text');
  }

  function _syncFilterOptionsFromDom() {
    const tierEl = document.getElementById('dr-filter-tier');
    const inflectEl = document.getElementById('dr-filter-inflect');
    const startsEl = document.getElementById('dr-filter-starts');
    const endsEl = document.getElementById('dr-filter-ends');
    const rulesEl = document.getElementById('dr-filter-rules');
    const maxPctEl = document.getElementById('dr-filter-maxpct');

    if (tierEl) state.filterOptions.commonWordTier = tierEl.value || 'basic';
    if (inflectEl) state.filterOptions.inflectionMode = inflectEl.value || 'off';
    if (startsEl) state.filterOptions.excludeStartsWith = startsEl.value || '';
    if (endsEl) state.filterOptions.excludeEndsWith = endsEl.value || '';
    if (rulesEl) state.filterOptions.excludeRules = rulesEl.value || '';
    if (maxPctEl) state.filterOptions.maxPercentage = Math.max(0, parseFloat(maxPctEl.value) || 0);
  }

  function _clearAnalysisDom(clearCharacters) {
    if (clearCharacters) {
      renderCharactersTable();
    }
    const ids = [
      'dr-stylistics-kpis', 'dr-sentence-hist', 'dr-readability-curve',
      'dr-theme-fields-list', 'dr-theme-keywords', 'dr-sentiment-arc', 'dr-char-theme-matrix',
      'dr-collocations-tbody', 'dr-idioms-list', 'dr-kwic-results',
      'dr-passage-related-chips'
    ];
    ids.forEach(id => {
      const el = document.getElementById(id);
      if (el) el.innerHTML = '';
    });
    const passEl = document.getElementById('dr-passage-results');
    if (passEl) {
      passEl.innerHTML = '<div class="dr-empty-hint">' + _t('drPassageEmptyHint', 'Enter a word above to preview direct mentions and thematically linked passages.') + '</div>';
    }
    const cmpWrap = document.getElementById('dr-compare-results');
    if (cmpWrap) cmpWrap.style.display = 'none';
  }

  function _resetCachedAnalyses(options = {}) {
    state.stylistics = null;
    state.themes = null;
    state.collocations = null;
    state.idiomsResult = null;
    state.lastMetrics = null;
    state.passageResult = null;
    state.compareResult = null;
    state.aiSummaryText = '';
    if (options.clearCharacters) {
      state.detectedCharacters = [];
      state.mergeSelectedIds.clear();
      state.pairExcerpts = {};
    }
    const aiBox = document.getElementById('dr-ai-summary-output');
    const aiBody = document.getElementById('dr-ai-summary-body');
    if (aiBody) aiBody.textContent = '';
    if (aiBox) aiBox.style.display = 'none';
    _clearAnalysisDom(!!options.clearCharacters);
  }

  async function runActiveTabAnalysis() {
    if (!state.rawText || !state.rawText.trim()) return;
    if (state.activeTab === 'characters') await scanCharacters({ silent: true });
    else if (state.activeTab === 'stylistics') await runStylistics();
    else if (state.activeTab === 'themes') await runThemes();
    else if (state.activeTab === 'collocations') await runCollocations();
    else if (state.activeTab === 'passages' && state.passageQuery) runPassages(state.passageQuery);
    else if (state.activeTab === 'compare' && state.compareTextB && state.compareTextB.trim()) await runComparison();
  }

  async function runAllAnalyses() {
    if (!state.rawText || !state.rawText.trim()) {
      _toast(_t('charNetNoBookError', 'Please select or load a novel first.'), true);
      return;
    }
    _syncFilterOptionsFromDom();
    _resetCachedAnalyses({ clearCharacters: true });
    const btn = document.getElementById('dr-analyze-all-btn');
    try {
      if (btn) btn.disabled = true;
      await scanCharacters({ silent: true });
      await runStylistics();
      await runThemes();
      await runCollocations();
      if (state.compareTextB && state.compareTextB.trim()) {
        await runComparison();
      }
      _toast(_t('drTextLoadedToast', 'Analysis complete.'), false);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function setActiveTab(tabId) {
    state.activeTab = tabId || 'characters';
    const tabs = document.querySelectorAll('#dr-studio-tabs .dr-tab-btn');
    tabs.forEach(btn => {
      const isMatch = btn.getAttribute('data-dr-tab') === state.activeTab;
      btn.classList.toggle('dr-tab-active', isMatch);
    });
    const panes = document.querySelectorAll('.dr-tab-pane');
    panes.forEach(pane => {
      const isMatch = pane.getAttribute('data-dr-pane') === state.activeTab;
      pane.style.display = isMatch ? 'flex' : 'none';
    });

    // Consistently auto-run unpopulated tab analysis when text is loaded
    if (state.rawText && state.rawText.trim().length > 0) {
      if (state.activeTab === 'characters' && (!state.detectedCharacters || state.detectedCharacters.length === 0)) {
        scanCharacters({ silent: true });
      } else if (state.activeTab === 'stylistics' && !state.stylistics) {
        runStylistics();
      } else if (state.activeTab === 'themes' && !state.themes) {
        runThemes();
      } else if (state.activeTab === 'collocations' && !state.collocations) {
        runCollocations();
      }
    }
  }

  async function openModal(presetText) {
    const overlay = document.getElementById('character-network-overlay');
    if (!overlay) return;

    const bookSelect = document.getElementById('char-net-book-select');
    const bookStatus = document.getElementById('char-net-book-status');

    if (typeof global.searchInitShortcutMenu === 'function' && (!Array.isArray(global.searchAvailableBooks) || global.searchAvailableBooks.length === 0)) {
      try { await global.searchInitShortcutMenu(); } catch (_) {}
    }

    const loadedBookText = typeof global.searchBookText === 'string' ? global.searchBookText : '';
    const availableBooks = Array.isArray(global.searchAvailableBooks) ? global.searchAvailableBooks : [];

    const populateSelect = (selEl, includeLoaded) => {
      if (!selEl) return;
      selEl.innerHTML = '<option value="">' + _t('charNetChooseBookPrompt', '-- Choose a novel --') + '</option>';
      if (includeLoaded && loadedBookText.trim().length > 0) {
        const optLoaded = document.createElement('option');
        optLoaded.value = '__loaded_search_book__';
        optLoaded.textContent = _t('charNetLoadedSearchBook', 'Currently Loaded Book');
        selEl.appendChild(optLoaded);
      }
      availableBooks.forEach(b => {
        const opt = document.createElement('option');
        opt.value = b.id || b.path;
        opt.textContent = b.folder ? (b.folder + ' / ' + (b.label || b.fileName)) : (b.label || b.fileName);
        selEl.appendChild(opt);
      });
    };
    populateSelect(bookSelect, true);
    populateSelect(document.getElementById('dr-compare-book-b-select'), true);

    if (typeof presetText === 'string' && presetText.trim().length > 0) {
      _setSourceText(presetText, 'Current Book');
      if (bookSelect) bookSelect.value = '__loaded_search_book__';
      if (bookStatus) bookStatus.textContent = Math.round(presetText.length / 1024) + ' KB';
      _resetCachedAnalyses({ clearCharacters: true });
    } else if (loadedBookText.trim().length > 0 && !state.rawText) {
      _setSourceText(loadedBookText, 'Current Book');
      if (bookSelect) bookSelect.value = '__loaded_search_book__';
      if (bookStatus) bookStatus.textContent = Math.round(loadedBookText.length / 1024) + ' KB';
      _resetCachedAnalyses({ clearCharacters: true });
    }

    _updateCorpusStats();
    setActiveTab(state.activeTab || 'characters');

    overlay.style.display = 'flex';
    if (typeof global.i18n !== 'undefined' && typeof global.i18n.applyTranslations === 'function') {
      global.i18n.applyTranslations(overlay);
    }
  }

  function closeModal() {
    const overlay = document.getElementById('character-network-overlay');
    if (overlay) overlay.style.display = 'none';
  }

  function _parseSections(text) {
    const src = String(text || '');
    if (!src.trim()) return [];
    const lines = src.split(/\r?\n/);
    const headingRe = /^(?:\s*(?:#{1,4}\s+.+|(?:chapter|chapitre|kapitel|capitolo|part|partie|teil|parte|book|livre|buch|libro|act|acte|scene|scène)\s+[0-9ivxlcdm]+.*|---\s*page\s+\d+\s*---|\[\s*page\s+\d+\s*\]))$/i;
    const sections = [];
    let currentTitle = _t('drScopeIntroLabel', 'Opening / Front Matter');
    let currentLines = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (headingRe.test(line.trim())) {
        const body = currentLines.join('\n').trim();
        if (body.length > 0) {
          sections.push({ title: currentTitle, text: body, words: (body.match(/\S+/g) || []).length });
        }
        currentTitle = line.replace(/^#+\s*/, '').trim().slice(0, 70);
        currentLines = [line];
      } else {
        currentLines.push(line);
      }
    }
    const tail = currentLines.join('\n').trim();
    if (tail.length > 0) {
      sections.push({ title: currentTitle, text: tail, words: (tail.match(/\S+/g) || []).length });
    }

    // Fallback: if no structural headings were found and text is sizeable, split into ~2500-word parts
    if (sections.length <= 1) {
      const words = src.trim().split(/\s+/);
      if (words.length > 3000) {
        const chunkSize = 2500;
        const parts = [];
        for (let i = 0; i < words.length; i += chunkSize) {
          const chunk = words.slice(i, i + chunkSize).join(' ');
          const idx = parts.length + 1;
          parts.push({ title: 'Part ' + idx + ' (words ' + (i + 1) + '–' + Math.min(words.length, i + chunkSize) + ')', text: chunk, words: Math.min(chunkSize, words.length - i) });
        }
        return parts;
      }
    }
    return sections;
  }

  function _updateScopeSummary() {
    const el = document.getElementById('dr-scope-summary');
    if (!el) return;
    if (!state.fullText || !state.fullText.trim()) {
      el.textContent = '--';
      return;
    }
    const total = state.sections.length;
    const sel = state.selectedSectionIndices.size;
    if (total === 0 || sel === total) {
      el.textContent = _t('drScopeFullText', 'Full text');
    } else {
      const tpl = _t('drScopePartText', '{selected}/{total} sections');
      el.textContent = tpl.replace('{selected}', String(sel)).replace('{total}', String(total));
    }
  }

  function _setSourceText(fullText, label) {
    state.fullText = String(fullText || '');
    state.rawText = state.fullText;
    state.bookLabel = label || '';
    state.sections = _parseSections(state.fullText);
    state.selectedSectionIndices = new Set(state.sections.map((_, i) => i));
    _updateScopeSummary();
    renderScopeDrawer();
  }

  function renderScopeDrawer() {
    const listEl = document.getElementById('dr-scope-sections-list');
    const previewEl = document.getElementById('dr-scope-preview-text');
    if (previewEl) {
      const txt = state.rawText || '';
      previewEl.value = txt.length > 12000 ? (txt.slice(0, 12000) + '\n\n… [' + (txt.length - 12000).toLocaleString() + ' more chars]') : txt;
    }
    if (!listEl) return;
    if (!state.sections || state.sections.length === 0) {
      listEl.innerHTML = '<div class="dr-empty-hint">' + _t('drNoTextLoaded', 'No text loaded') + '</div>';
      return;
    }
    listEl.innerHTML = state.sections.map((sec, idx) => {
      const checked = state.selectedSectionIndices.has(idx) ? ' checked' : '';
      return '<label class="dr-scope-item">' +
        '<span style="display:flex; align-items:center; gap:6px; min-width:0;">' +
          '<input type="checkbox" data-dr-sec-idx="' + idx + '"' + checked + ' style="accent-color:#333;" />' +
          '<span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">' + _esc(sec.title) + '</span>' +
        '</span>' +
        '<span class="char-net-badge">' + sec.words.toLocaleString() + '</span>' +
      '</label>';
    }).join('');
  }

  function toggleScopeDrawer(forceShow) {
    const drawer = document.getElementById('dr-scope-drawer');
    if (!drawer) return;
    const show = typeof forceShow === 'boolean' ? forceShow : (drawer.style.display === 'none' || !drawer.style.display);
    drawer.style.display = show ? 'flex' : 'none';
    if (show) renderScopeDrawer();
  }

  function toggleSectionIndex(idx, checked) {
    if (checked) state.selectedSectionIndices.add(idx);
    else state.selectedSectionIndices.delete(idx);
  }

  function selectAllSections(checked) {
    if (checked) {
      state.selectedSectionIndices = new Set(state.sections.map((_, i) => i));
    } else {
      state.selectedSectionIndices.clear();
    }
    renderScopeDrawer();
  }

  function applySectionSelection() {
    if (!state.sections || state.sections.length === 0) return;
    const chosen = state.sections
      .filter((_, i) => state.selectedSectionIndices.has(i))
      .map(s => s.text);
    if (chosen.length === 0) {
      _toast(_t('charNetNoBookError', 'Select at least one section.'), true);
      return;
    }
    state.rawText = chosen.join('\n\n');
    const bookStatus = document.getElementById('char-net-book-status');
    if (bookStatus) bookStatus.textContent = Math.round(state.rawText.length / 1024) + ' KB';
    _updateScopeSummary();
    renderScopeDrawer();
    _resetCachedAnalyses({ clearCharacters: true });
    _updateCorpusStats();
    runActiveTabAnalysis();
  }

  function openPassageImporter() {
    if (typeof global.taOpenImport !== 'function') {
      _toast('Book importer is not available.', true);
      return;
    }
    global.taOpenImport();
    const confirmBtn = document.getElementById('ta-imp-confirm-btn');
    if (confirmBtn) confirmBtn.textContent = _t('drApplyTextBtn', 'Use Text');
    global._conImportTextCallback = function (selectedText) {
      if (!selectedText || !selectedText.trim()) return;
      const titleEl = document.getElementById('ta-imp-title');
      const label = titleEl ? titleEl.textContent.trim() : _t('drCustomTextLabel', 'Selected Passage');
      _setSourceText(selectedText, label);
      const bookStatus = document.getElementById('char-net-book-status');
      if (bookStatus) bookStatus.textContent = Math.round(state.rawText.length / 1024) + ' KB';
      _resetCachedAnalyses({ clearCharacters: true });
      _updateCorpusStats();
      _toast(_t('drTextLoadedToast', 'Selected passage loaded into Distant Reading Studio.'), false);
      runActiveTabAnalysis();
    };
  }

  function _setYamlLoadedUi(visible, infoText) {
    const badge = document.getElementById('dr-yaml-loaded-badge');
    const reBtn = document.getElementById('dr-yaml-reanalyze-btn');
    if (badge) {
      badge.style.display = visible ? 'inline-flex' : 'none';
      if (visible) {
        badge.textContent = infoText || _t('drYamlLoadedBadge', 'YAML Loaded');
      }
    }
    if (reBtn) {
      reBtn.style.display = visible ? 'inline-flex' : 'none';
      if (visible && !reBtn.dataset.boundYaml) {
        reBtn.dataset.boundYaml = '1';
        reBtn.addEventListener('click', () => {
          state.loadedFromYaml = false;
          _setYamlLoadedUi(false);
          runAllAnalyses();
        });
      }
    }
  }

  function _hydrateFromEmbeddedYaml(data) {
    if (!data || typeof data !== 'object') return false;
    if (data.book && data.book.lang) state.lang = String(data.book.lang);
    if (Array.isArray(data.characters)) {
      state.detectedCharacters = data.characters.map(c => ({
        id: String(c.id || ''),
        name: String(c.name || c.label || ''),
        count: Number(c.count || 0),
        enabled: c.enabled !== false,
        aliases: Array.isArray(c.aliases) ? c.aliases.slice() : [],
        community: Number(c.community != null ? c.community : (c.communityId || 0)),
        communityId: Number(c.communityId != null ? c.communityId : (c.community || 0)),
        degree: Number(c.degree || 0),
        weightedDegree: Number(c.weightedDegree != null ? c.weightedDegree : (c.strength || 0)),
        strength: Number(c.strength != null ? c.strength : (c.weightedDegree || 0)),
        betweenness: Number(c.centrality != null ? c.centrality : (c.betweenness || 0))
      }));
    }
    if (Array.isArray(data.edges) || Array.isArray(data.characters)) {
      state.lastMetrics = {
        nodes: state.detectedCharacters.slice(),
        edges: Array.isArray(data.edges) ? data.edges.slice() : []
      };
    }
    if (data.pairExcerpts && typeof data.pairExcerpts === 'object') {
      state.pairExcerpts = data.pairExcerpts;
    }
    if (data.stylistics && data.stylistics.readability) {
      const lexRaw = data.stylistics.lexical || {};
      const hapaxRatio = lexRaw.hapaxRatio != null
        ? Number(lexRaw.hapaxRatio)
        : (lexRaw.hapaxPct != null ? Number(lexRaw.hapaxPct) : (lexRaw.hapaxPercentage != null ? Number(lexRaw.hapaxPercentage) : 0));
      const curveRaw = Array.isArray(data.stylistics.curve)
        ? data.stylistics.curve
        : (Array.isArray(data.stylistics.pacingCurve) ? data.stylistics.pacingCurve : []);
      const curve = curveRaw.map(pt => ({
        label: String(pt.label || ''),
        fleschKincaidGrade: Number(pt.fleschKincaidGrade != null ? pt.fleschKincaidGrade : (pt.fk || 0)),
        lix: Number(pt.lix || 0),
        avgSentenceLength: Number(pt.avgSentenceLength || 0)
      }));
      const synRaw = data.stylistics.syntax || {};
      state.stylistics = {
        readability: data.stylistics.readability,
        lexical: {
          uniqueWords: Number(lexRaw.uniqueWords || 0),
          ttr: Number(lexRaw.ttr || 0),
          mattr: Number(lexRaw.mattr || 0),
          hapaxCount: Number(lexRaw.hapaxCount || 0),
          hapaxRatio: hapaxRatio,
          yulesK: Number(lexRaw.yulesK || 0)
        },
        syntax: {
          dialogueRatio: Number(synRaw.dialogueRatio || 0),
          stdDevSentenceLength: Number(synRaw.stdDevSentenceLength || 0),
          sentenceLengthHistogram: Array.isArray(synRaw.sentenceLengthHistogram) ? synRaw.sentenceLengthHistogram : []
        },
        curve: curve,
        pacingCurve: curve
      };
    }
    if (data.themes) {
      const rawFields = Array.isArray(data.themes.fields) ? data.themes.fields : [];
      const palette = ['#5b8fcc', '#6abf8e', '#e2c96e', '#8b7cc2', '#c96b6b', '#5ea6a6'];
      const fields = rawFields.map((f, idx) => ({
        id: String(f.id || ('theme_' + idx)),
        labelKey: f.labelKey || '',
        label: String(f.label || f.name || f.id || ''),
        description: f.description ? String(f.description) : '',
        terms: Array.isArray(f.terms) ? f.terms.map(String) : undefined,
        aiGenerated: Boolean(f.aiGenerated),
        color: f.color || palette[idx % palette.length],
        hits: Number(f.hits != null ? f.hits : (f.count || 0)),
        per10k: Number(f.per10k != null ? f.per10k : (f.density || 0))
      }));

      const rawArc = Array.isArray(data.themes.arc) ? data.themes.arc : [];
      const arc = rawArc.map((a, idx) => {
        const val = Number(
          a.netValence != null ? a.netValence
            : (a.score != null ? a.score : (a.sentiment != null ? a.sentiment : (a.valence || 0)))
        );
        const smoothed = Number(a.smoothedValence != null ? a.smoothedValence : val);
        return {
          segment: Number(a.segment != null ? a.segment : (idx + 1)),
          label: String(a.label || ('S' + (idx + 1))),
          netValence: val,
          smoothedValence: smoothed,
          tension: a.tension != null ? Number(a.tension) : undefined,
          mood: a.mood ? String(a.mood) : '',
          summary: a.summary ? String(a.summary) : '',
          isTurningPoint: Boolean(a.isTurningPoint),
          aiGenerated: Boolean(a.aiGenerated)
        };
      });

      const kpRaw = data.themes.keyphrases;
      let keyphrasesObj;
      if (kpRaw && typeof kpRaw === 'object' && !Array.isArray(kpRaw)) {
        keyphrasesObj = {
          keyphrases: Array.isArray(kpRaw.keyphrases) ? kpRaw.keyphrases : [],
          keywords: Array.isArray(kpRaw.keywords) ? kpRaw.keywords : []
        };
      } else {
        const list = Array.isArray(kpRaw) ? kpRaw : [];
        const phrases = [];
        const words = [];
        list.forEach(item => {
          const text = String(item.phrase || item.term || item.word || '').trim();
          if (!text) return;
          const entry = {
            phrase: text,
            term: text,
            count: Number(item.count || item.freq || 0),
            score: Number(item.score || 0)
          };
          if (text.indexOf(' ') !== -1) phrases.push(entry);
          else words.push(entry);
        });
        keyphrasesObj = { keyphrases: phrases, keywords: words };
      }

      state.themes = {
        fields: fields,
        arc: arc,
        keyphrases: keyphrasesObj,
        charTheme: data.themes.charTheme || null
      };
      if (Array.isArray(data.themes.customThemes)) {
        state.customThemes = data.themes.customThemes;
      }
    }
    if (data.collocations) {
      const colRaw = data.collocations;
      if (Array.isArray(colRaw.bigrams) || Array.isArray(colRaw.trigrams)) {
        state.collocations = {
          bigrams: Array.isArray(colRaw.bigrams) ? colRaw.bigrams : [],
          trigrams: Array.isArray(colRaw.trigrams) ? colRaw.trigrams : []
        };
      } else {
        const top = Array.isArray(colRaw.top) ? colRaw.top : (Array.isArray(colRaw) ? colRaw : []);
        const bigrams = [];
        const trigrams = [];
        top.forEach(item => {
          const phrase = String(item.phrase || '').trim();
          if (!phrase) return;
          const count = Number(item.count || item.freq || 0);
          const pmi = Number(item.pmi || item.score || 0);
          const g2 = item.g2 != null ? Number(item.g2) : Math.round(count * Math.max(1, pmi) * 10) / 10;
          const entry = { phrase, count, pmi, g2 };
          if (phrase.split(/\s+/).length >= 3) trigrams.push(entry);
          else bigrams.push(entry);
        });
        state.collocations = { bigrams, trigrams };
      }

      const idmRaw = colRaw.idioms;
      if (idmRaw && typeof idmRaw === 'object' && !Array.isArray(idmRaw)) {
        state.idiomsResult = {
          idioms: Array.isArray(idmRaw.idioms) ? idmRaw.idioms : [],
          mwes: Array.isArray(idmRaw.mwes) ? idmRaw.mwes : []
        };
      } else {
        const idmList = Array.isArray(idmRaw) ? idmRaw : [];
        state.idiomsResult = {
          idioms: idmList.map(item => ({
            phrase: String(item.phrase || item.expression || item.text || ''),
            count: Number(item.count || item.freq || 0),
            type: 'idiom'
          })).filter(i => i.phrase),
          mwes: []
        };
      }
    }
    state.loadedFromYaml = true;
    try { renderCharactersTable(); } catch (err) { console.warn('[DR] YAML renderCharactersTable failed:', err); }
    try { if (state.stylistics) renderStylistics(state.stylistics); } catch (err) { console.warn('[DR] YAML renderStylistics failed:', err); }
    try { if (state.themes) renderThemes(state.themes); } catch (err) { console.warn('[DR] YAML renderThemes failed:', err); }
    try { if (state.collocations) renderCollocations(state.collocations, state.idiomsResult); } catch (err) { console.warn('[DR] YAML renderCollocations failed:', err); }
    return true;
  }

  async function onBookChange() {
    const bookSelect = document.getElementById('char-net-book-select');
    const bookStatus = document.getElementById('char-net-book-status');
    _setYamlLoadedUi(false);
    state.loadedFromYaml = false;
    if (!bookSelect || !bookSelect.value) {
      _setSourceText('', '');
      if (bookStatus) bookStatus.textContent = '';
      _resetCachedAnalyses({ clearCharacters: true });
      _updateCorpusStats();
      return;
    }

    if (bookSelect.value === '__loaded_search_book__') {
      const txt = typeof global.searchBookText === 'string' ? global.searchBookText : '';
      _setSourceText(txt, 'Current Book');
      if (bookStatus) bookStatus.textContent = Math.round(state.rawText.length / 1024) + ' KB';
      _resetCachedAnalyses({ clearCharacters: true });
      _updateCorpusStats();
      await runActiveTabAnalysis();
      return;
    }

    const availableBooks = Array.isArray(global.searchAvailableBooks) ? global.searchAvailableBooks : [];
    const match = availableBooks.find(b => b.id === bookSelect.value || b.path === bookSelect.value);
    if (!match) return;

    try {
      if (bookStatus) bookStatus.textContent = _t('drLoadingText', 'Loading...');
      const target = match.target || (match.path.startsWith('books/') ? 'data' : 'customBooks');
      const isEpub = /\.epub$/i.test(match.path || '');

      // Fast path: check for embedded cmt-distant-reading.yaml inside EPUB
      if (isEpub && global.EpubYamlService && typeof global.EpubYamlService.readEpubBufferFromDesktop === 'function') {
        try {
          const ab = await global.EpubYamlService.readEpubBufferFromDesktop(target, match.path);
          const embedded = await global.EpubYamlService.readDistantReadingYaml(ab);
          if (embedded && embedded.found && embedded.data && embedded.data.schema === global.EpubYamlService.SCHEMA_VERSION) {
            const struct = await global.EpubYamlService.extractEpubStructure(ab);
            _setSourceText(struct.fullText || '', match.label || match.fileName || struct.bookTitle || '');
            _resetCachedAnalyses({ clearCharacters: true });
            _hydrateFromEmbeddedYaml(embedded.data);
            _updateCorpusStats();
            const genDate = embedded.data.generatedAt ? String(embedded.data.generatedAt).slice(0, 10) : '';
            _setYamlLoadedUi(true, _t('drYamlLoadedBadge', 'YAML Loaded') + (genDate ? ' · ' + genDate : ''));
            if (bookStatus) bookStatus.textContent = Math.round((struct.fullText || '').length / 1024) + ' KB';
            _toast(_t('drYamlLoadedToast', 'Loaded precomputed distant reading YAML from EPUB.'), false);
            return;
          }
        } catch (yamlErr) {
          console.warn('[DR] Could not read embedded YAML from EPUB:', yamlErr);
        }
      }

      const text = await global.searchReadShortcutBook(match.path, target);
      if (!text) throw new Error('File produced no readable text.');

      _setSourceText(text, match.label || match.fileName);
      if (bookStatus) bookStatus.textContent = Math.round(text.length / 1024) + ' KB';
      _resetCachedAnalyses({ clearCharacters: true });
      _updateCorpusStats();
      await runActiveTabAnalysis();
    } catch (err) {
      if (bookStatus) bookStatus.textContent = 'Error';
      _toast(err && err.message ? err.message : 'Failed to read novel', true);
    }
  }

  function togglePasteDrawer(forceShow) {
    const drawer = document.getElementById('dr-paste-drawer');
    if (!drawer) return;
    const show = typeof forceShow === 'boolean' ? forceShow : (drawer.style.display === 'none' || !drawer.style.display);
    drawer.style.display = show ? 'flex' : 'none';
  }

  function applyPastedText() {
    const ta = document.getElementById('dr-paste-textarea');
    const bookStatus = document.getElementById('char-net-book-status');
    if (!ta || !ta.value.trim()) {
      _toast(_t('charNetNoBookError', 'Please enter or load text first.'), true);
      return;
    }
    _setSourceText(ta.value, _t('drCustomTextLabel', 'Custom Text'));
    if (bookStatus) bookStatus.textContent = Math.round(state.rawText.length / 1024) + ' KB';
    togglePasteDrawer(false);
    _resetCachedAnalyses({ clearCharacters: true });
    _updateCorpusStats();
    _toast(_t('drTextLoadedToast', 'Text loaded into Distant Reading Studio.'), false);
    runActiveTabAnalysis();
  }

  function loadBoardNotesAsText() {
    const nodes = typeof global.conGetNodes === 'function' ? global.conGetNodes() : [];
    const notes = typeof global.conGetNotes === 'function' ? global.conGetNotes() : [];
    const parts = [];
    nodes.forEach(n => {
      const txt = (n.baseWord || (n.el ? n.el.textContent : '') || '').trim();
      if (txt) parts.push(txt);
    });
    notes.forEach(nt => {
      const txt = (nt.text || (nt.el ? nt.el.textContent : '') || '').trim();
      if (txt) parts.push(txt);
    });
    const combined = parts.join('\n\n');
    if (!combined.trim()) {
      _toast(_t('drNoBoardText', 'No text or notes found on the current board.'), true);
      return;
    }
    _setSourceText(combined, _t('drBoardNotesLabel', 'Board Notes'));
    const bookStatus = document.getElementById('char-net-book-status');
    if (bookStatus) bookStatus.textContent = Math.round(combined.length / 1024) + ' KB';
    _resetCachedAnalyses({ clearCharacters: true });
    _updateCorpusStats();
    _toast(_t('drTextLoadedToast', 'Board text loaded into Distant Reading Studio.'), false);
    runActiveTabAnalysis();
  }

  function handleFileUpload(fileInput) {
    const file = fileInput && fileInput.files && fileInput.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      _setSourceText(String(reader.result || ''), file.name);
      const bookStatus = document.getElementById('char-net-book-status');
      if (bookStatus) bookStatus.textContent = Math.round(state.rawText.length / 1024) + ' KB';
      _resetCachedAnalyses({ clearCharacters: true });
      _updateCorpusStats();
      _toast(file.name + ' loaded.', false);
      runActiveTabAnalysis();
    };
    reader.readAsText(file);
  }

  // ================================================================
  // TAB 1: CHARACTERS & NETWORK
  // ================================================================

  async function scanCharacters(opts) {
    const silent = !!(opts && opts.silent);
    if (!state.rawText || !state.rawText.trim()) {
      if (!silent) _toast(_t('charNetNoBookError', 'Please select or load a novel first.'), true);
      return;
    }
    const scanBtn = document.getElementById('char-net-scan-btn');
    try {
      if (scanBtn) scanBtn.disabled = true;
      _setProgress(30, true);
      await new Promise(r => setTimeout(r, 30));

      const candidates = global.CharacterNetworkService.detectCandidates(state.rawText, {
        minOccurrences: 3,
        maxCandidates: 35
      });
      _setProgress(100, true);
      await new Promise(r => setTimeout(r, 40));

      state.detectedCharacters = candidates;
      state.mergeSelectedIds.clear();
      renderCharactersTable();
      if (!silent) _toast(candidates.length + ' character entities identified.', false);
    } catch (e) {
      _toast(e && e.message ? e.message : 'Error scanning characters', true);
    } finally {
      if (scanBtn) scanBtn.disabled = false;
      _setProgress(0, false);
    }
  }

  function renderCharactersTable() {
    const tbody = document.getElementById('char-net-chars-tbody');
    if (!tbody) return;
    const chars = state.detectedCharacters;
    if (!chars || chars.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:#888; padding:16px;">' +
        _t('drScanPrompt', 'Scan a novel to detect characters.') + '</td></tr>';
      updateMergeButton();
      return;
    }

    const validIds = new Set(chars.map(c => c.id));
    Array.from(state.mergeSelectedIds).forEach(id => {
      if (!validIds.has(id)) state.mergeSelectedIds.delete(id);
    });

    tbody.innerHTML = '';
    chars.forEach(c => {
      const tr = document.createElement('tr');

      const tdCheck = document.createElement('td');
      tdCheck.style.textAlign = 'center';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = c.enabled !== false;
      chk.style.cursor = 'pointer';
      chk.style.accentColor = '#333';
      chk.onchange = function () { c.enabled = this.checked; };
      tdCheck.appendChild(chk);
      tr.appendChild(tdCheck);

      const tdName = document.createElement('td');
      const nameWrap = document.createElement('div');
      nameWrap.style.display = 'flex';
      nameWrap.style.alignItems = 'center';
      nameWrap.style.gap = '6px';
      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.value = c.name || '';
      nameInput.className = 'char-net-alias-input';
      nameInput.style.fontWeight = '700';
      nameInput.onchange = function () { c.name = this.value.trim(); };
      nameWrap.appendChild(nameInput);
      if (c.likelySentenceStarter) {
        const flag = document.createElement('span');
        flag.className = 'dr-warn-badge';
        flag.textContent = _t('drSentenceStartFlag', 'Start?');
        flag.setAttribute('data-dr-tip', _t('drTipSentenceStartFlag', 'Usually appears at the start of sentences (e.g. question or discourse word). Unchecked by default.'));
        nameWrap.appendChild(flag);
      }
      tdName.appendChild(nameWrap);
      tr.appendChild(tdName);

      const tdCount = document.createElement('td');
      tdCount.style.textAlign = 'center';
      const badge = document.createElement('span');
      badge.className = 'char-net-badge';
      badge.textContent = c.count || 0;
      tdCount.appendChild(badge);
      tr.appendChild(tdCount);

      const tdAlias = document.createElement('td');
      const aliasInput = document.createElement('input');
      aliasInput.type = 'text';
      aliasInput.value = (c.aliases || []).join(', ');
      aliasInput.className = 'char-net-alias-input';
      aliasInput.placeholder = 'e.g. Nickname, Title';
      aliasInput.onchange = function () {
        c.aliases = this.value.split(',').map(s => s.trim()).filter(Boolean);
      };
      tdAlias.appendChild(aliasInput);
      tr.appendChild(tdAlias);

      const tdMerge = document.createElement('td');
      tdMerge.style.textAlign = 'center';
      const chkMerge = document.createElement('input');
      chkMerge.type = 'checkbox';
      chkMerge.checked = state.mergeSelectedIds.has(c.id);
      chkMerge.style.cursor = 'pointer';
      chkMerge.style.accentColor = '#5b8fcc';
      chkMerge.onchange = function () {
        if (this.checked) state.mergeSelectedIds.add(c.id);
        else state.mergeSelectedIds.delete(c.id);
        updateMergeButton();
      };
      tdMerge.appendChild(chkMerge);
      tr.appendChild(tdMerge);

      tbody.appendChild(tr);
    });
    updateMergeButton();
  }

  function updateMergeButton() {
    const btn = document.getElementById('char-net-merge-btn');
    const labelEl = document.getElementById('char-net-merge-btn-label');
    if (!btn) return;
    const count = state.mergeSelectedIds.size;
    const baseLabel = _t('charNetMergeBtn', 'Merge');
    if (labelEl) labelEl.textContent = count >= 2 ? (baseLabel + ' (' + count + ')') : baseLabel;
    btn.disabled = count < 2;
    btn.style.opacity = count < 2 ? '0.5' : '1';
    btn.style.cursor = count < 2 ? 'not-allowed' : 'pointer';
  }

  function mergeSelectedCharacters() {
    const chars = state.detectedCharacters || [];
    const selected = chars.filter(c => state.mergeSelectedIds.has(c.id));
    if (selected.length < 2) {
      _toast(_t('charNetMergeNeedTwo', 'Select at least 2 characters in the Merge column.'), true);
      return;
    }

    let primary = selected[0];
    selected.forEach(c => { if ((c.count || 0) > (primary.count || 0)) primary = c; });

    const seenAliases = new Set([(primary.name || '').trim().toLowerCase()]);
    const mergedAliases = [];
    const addAlias = val => {
      const trimmed = String(val || '').trim();
      if (!trimmed) return;
      const lower = trimmed.toLowerCase();
      if (seenAliases.has(lower)) return;
      seenAliases.add(lower);
      mergedAliases.push(trimmed);
    };

    (primary.aliases || []).forEach(addAlias);
    let totalCount = primary.count || 0;
    let anyEnabled = primary.enabled !== false;
    const removeIds = new Set();

    selected.forEach(c => {
      if (c === primary) return;
      removeIds.add(c.id);
      addAlias(c.name);
      (c.aliases || []).forEach(addAlias);
      totalCount += (c.count || 0);
      if (c.enabled !== false) anyEnabled = true;
    });

    primary.aliases = mergedAliases;
    primary.count = totalCount;
    primary.enabled = anyEnabled;

    state.detectedCharacters = chars.filter(c => !removeIds.has(c.id));
    state.mergeSelectedIds.clear();
    renderCharactersTable();

    const tpl = _t('charNetMergeSuccess', 'Merged {count} characters into "{name}".');
    _toast(tpl.replace('{count}', String(selected.length)).replace('{name}', primary.name || ''), false);
  }

  function toggleAllCharacters(checked) {
    if (!Array.isArray(state.detectedCharacters)) return;
    state.detectedCharacters.forEach(c => { c.enabled = !!checked; });
    renderCharactersTable();
  }

  async function addCustomCharacter() {
    const msg = _t('charNetCharCol', 'Character name:');
    const name = typeof global.showPrompt === 'function' ? await global.showPrompt(msg, '') : prompt(msg);
    if (!name || !name.trim()) return;
    state.detectedCharacters.unshift({
      id: 'char_' + (state.detectedCharacters.length + 1) + '_' + Date.now().toString(36),
      name: name.trim(),
      count: 1,
      aliases: [],
      enabled: true
    });
    renderCharactersTable();
  }

  function _prepareBoardTarget(targetLoc) {
    if (typeof global.navTo === 'function') global.navTo('constellation-section');
    if (typeof global.conPushUndo === 'function') global.conPushUndo();
    if (targetLoc === 'new_page' && typeof global.conAddPage === 'function') {
      global.conAddPage();
    } else if (targetLoc === 'clear' && typeof global.conClearAll === 'function') {
      global.conClearAll({ skipConfirm: true });
    }
  }

  function _getTargetOrigin() {
    const brd = document.getElementById('constellation-board');
    const viewW = (brd && brd.clientWidth > 400) ? brd.clientWidth : (window.innerWidth - 60);
    const viewH = (brd && brd.clientHeight > 300) ? brd.clientHeight : (window.innerHeight - 180);
    const scrollX = (brd && brd.scrollLeft > 0) ? brd.scrollLeft : 0;
    const scrollY = (brd && brd.scrollTop > 0) ? brd.scrollTop : 0;
    return { viewW, viewH, offsetX: scrollX + 60, offsetY: scrollY + 60 };
  }

  async function generateCharacterNetwork() {
    if (!state.rawText || !state.rawText.trim()) {
      _toast(_t('charNetNoBookError', 'Please select or load a novel first.'), true);
      return;
    }
    const activeChars = (state.detectedCharacters || []).filter(c => c && c.enabled !== false && c.name && c.name.trim());
    if (activeChars.length < 2) {
      _toast(_t('charNetNoCharsSelected', 'Please select at least 2 characters to analyze.'), true);
      return;
    }

    const winMode = (document.getElementById('char-net-window-mode') || {}).value || 'sliding';
    const minCooc = Number((document.getElementById('char-net-min-cooc') || {}).value) || 1;
    const targetLoc = (document.getElementById('char-net-target-location') || {}).value || 'new_page';
    const colorByComm = !!(document.getElementById('dr-color-communities') || {}).checked;
    const generateBtn = document.getElementById('char-net-generate-btn');

    try {
      if (generateBtn) generateBtn.disabled = true;
      _setProgress(10, true);

      const matrixResult = await global.CharacterNetworkService.buildCooccurrenceMatrix(
        state.rawText,
        activeChars,
        { windowMode: winMode, minCooccurrences: minCooc },
        pct => _setProgress(Math.min(85, Math.max(10, pct)), true)
      );

      state.pairExcerpts = matrixResult.pairExcerpts || {};
      if (Object.keys(matrixResult.matrix).length === 0) {
        _toast(_t('charNetNoCooccurrences', 'No interactions met the minimum co-occurrence threshold.'), true);
        return;
      }

      const metrics = global.CharacterNetworkService.computeMetrics(matrixResult.matrix, activeChars);
      state.lastMetrics = metrics;

      closeModal();
      _prepareBoardTarget(targetLoc);

      const { viewW, viewH, offsetX, offsetY } = _getTargetOrigin();
      const nodeCount = metrics.nodes.length;
      const bWidth = Math.max(viewW, Math.round(Math.sqrt(nodeCount) * 340) + 260);
      const bHeight = Math.max(viewH, Math.round(Math.sqrt(nodeCount) * 230) + 200);

      const layoutNodes = global.CharacterNetworkService.computeLayout(metrics.nodes, metrics.edges, bWidth, bHeight, {
        iterations: 140,
        offsetX,
        offsetY
      });

      const addWordFn = global.conAddWordAt;
      const addEdgeFn = global.conAddEdge;
      const getNodesFn = typeof global.conGetNodes === 'function' ? global.conGetNodes : () => [];
      const getEdgesFn = typeof global.conGetEdges === 'function' ? global.conGetEdges : () => [];
      const updateEdgeFn = global.conUpdateEdge;
      const redrawEdgesFn = global.conRedrawEdges;

      const createdNodeMap = new Map();
      layoutNodes.forEach((nd, idx) => {
        if (typeof addWordFn !== 'function') return;
        const nodeId = addWordFn(nd.name, nd.x, nd.y);
        createdNodeMap.set(nd.id, nodeId);

        const liveNode = getNodesFn().find(n => n.id === nodeId);
        if (liveNode) {
          const palIdx = colorByComm ? (nd.communityId || 0) : idx;
          const pal = COMMUNITY_PALETTE[palIdx % COMMUNITY_PALETTE.length];
          liveNode.color = pal.color;
          liveNode.border = pal.border;
          liveNode.borderWidth = (nd.normDegree > 0.5) ? 3 : 2;

          if (liveNode.el) {
            liveNode.el.style.color = pal.color;
            liveNode.el.style.borderColor = pal.border;
            liveNode.el.style.borderWidth = liveNode.borderWidth + 'px';
            const fontSize = Math.round(13 + (nd.normDegree * 9));
            liveNode.el.style.fontSize = fontSize + 'px';
            liveNode.el.style.fontWeight = (nd.normDegree > 0.3) ? '800' : '600';
          }
          if (typeof global.conSyncNodeBasePosition === 'function') global.conSyncNodeBasePosition(liveNode);
        }
      });

      let maxWeight = 1;
      metrics.edges.forEach(e => { if (e.weight > maxWeight) maxWeight = e.weight; });

      metrics.edges.forEach(edge => {
        const aNodeId = createdNodeMap.get(edge.source);
        const bNodeId = createdNodeMap.get(edge.target);
        if (!aNodeId || !bNodeId || typeof addEdgeFn !== 'function') return;

        let thickness = 4.5;
        if (maxWeight > 1) {
          const tNorm = Math.log(1 + (edge.weight - 1)) / Math.log(1 + (maxWeight - 1));
          thickness = Math.round((2.8 + tNorm * 10.2) * 10) / 10;
        }

        const createdEdge = addEdgeFn(aNodeId, bNodeId, 'none', '#333333', null, thickness);
        const liveEdge = createdEdge || getEdgesFn().find(e => (e.a === aNodeId && e.b === bNodeId) || (e.a === bNodeId && e.b === aNodeId));
        if (liveEdge) {
          liveEdge.thickness = thickness;
          liveEdge.label = String(edge.weight);
          liveEdge.labelBgActive = true;
          liveEdge.labelSize = Math.max(12, Math.min(18, Math.round(11 + Math.sqrt(edge.weight))));
          liveEdge.labelWeight = 700;

          if (liveEdge.line) {
            liveEdge.line.style.setProperty('stroke-width', thickness + 'px', 'important');
            liveEdge.line.setAttribute('stroke-width', String(thickness));
          }
          if (liveEdge.hit) {
            liveEdge.hit.style.strokeWidth = Math.max(18, thickness + 12) + 'px';
          }

          const pk = (edge.source < edge.target) ? (edge.source + '::' + edge.target) : (edge.target + '::' + edge.source);
          liveEdge.excerpts = matrixResult.pairExcerpts[pk] || [];
          liveEdge.charAName = (activeChars.find(c => c.id === edge.source) || {}).name || '';
          liveEdge.charBName = (activeChars.find(c => c.id === edge.target) || {}).name || '';
          if (typeof updateEdgeFn === 'function') updateEdgeFn(liveEdge);
        }
      });

      if (typeof redrawEdgesFn === 'function') redrawEdgesFn();
      if (typeof global.conMirrorBroadcastAll === 'function') global.conMirrorBroadcastAll();

      _toast('Character network generated: ' + layoutNodes.length + ' characters, ' + metrics.edges.length + ' links.', false);
    } catch (err) {
      _toast(err && err.message ? err.message : 'Error generating network', true);
    } finally {
      if (generateBtn) generateBtn.disabled = false;
      _setProgress(0, false);
    }
  }

  // ================================================================
  // TAB 2: STYLISTICS & READABILITY
  // ================================================================

  async function runStylistics() {
    if (!state.rawText || !state.rawText.trim()) {
      _toast(_t('charNetNoBookError', 'Please select or load a novel first.'), true);
      return;
    }
    if (!global.DistantReadingStylistics) return;
    _setProgress(35, true);
    try {
      const res = await global.DistantReadingStylistics.analyze(state.rawText, { lang: state.lang });
      state.stylistics = res;
      renderStylistics(res);
    } finally {
      _setProgress(0, false);
    }
  }

  function renderStylistics(res) {
    const kpiGrid = document.getElementById('dr-stylistics-kpis');
    const histEl = document.getElementById('dr-sentence-hist');
    const curveEl = document.getElementById('dr-readability-curve');
    if (!kpiGrid || !res) return;

    const r = res.readability;
    const lex = res.lexical;
    const syn = res.syntax;

    const cards = [
      {
        label: _t('drKincaidGrade', 'Flesch-Kincaid Grade'),
        val: r.fleschKincaidGrade,
        accent: '#e2c96e',
        exCat: 'complex',
        tip: _t('drTipKincaid', 'Estimated US school grade level (e.g. 8 = 8th grade). Higher = more complex syntax and longer words.')
      },
      {
        label: _t('drFleschEase', 'Flesch Reading Ease'),
        val: r.fleschReadingEase,
        accent: '#6abf8e',
        exCat: 'complex',
        tip: _t('drTipFleschEase', '0-100 scale where higher means easier to read (60-70 = plain/standard, <30 = academic/dense).')
      },
      {
        label: _t('drLixScore', 'LIX (Multi-Lang)'),
        val: r.lix,
        accent: '#5b8fcc',
        exCat: 'complex',
        tip: _t('drTipLix', 'Language-agnostic readability index (EN/FR/DE/IT): <25 very easy, 35-45 standard fiction, >55 complex prose.')
      },
      {
        label: _t('drGunningFog', 'Gunning Fog'),
        val: r.gunningFog,
        accent: '#8b7cc2',
        exCat: 'complex',
        tip: _t('drTipGunningFog', 'Years of formal education needed to understand the text on first reading, weighted by 3+ syllable words.')
      },
      {
        label: _t('drMattrScore', 'MATTR (Lexical Div.)'),
        val: lex.mattr,
        accent: '#6abf8e',
        exCat: 'hapax',
        tip: _t('drTipMattr', 'Moving-Average Type-Token Ratio (500-word window). Measures vocabulary richness independent of text length (0-1).')
      },
      {
        label: _t('drHapaxPct', 'Hapax Legomena'),
        val: lex.hapaxRatio + '%',
        accent: '#e2c96e',
        exCat: 'hapax',
        tip: _t('drTipHapax', 'Percentage of unique words that appear only once in the entire text. Higher = more varied or specialized diction.')
      },
      {
        label: _t('drDialoguePct', 'Dialogue Ratio'),
        val: syn.dialogueRatio + '%',
        accent: '#5b8fcc',
        exCat: 'dialogue',
        tip: _t('drTipDialogue', 'Estimated share of text inside quotation marks or dialogue dashes vs. narrative prose.')
      },
      {
        label: _t('drAvgSentLen', 'Avg Sentence (words)'),
        val: r.avgSentenceLength + ' (σ ' + syn.stdDevSentenceLength + ')',
        accent: '#c96b6b',
        exCat: 'complex',
        tip: _t('drTipAvgSent', 'Mean words per sentence and standard deviation (sigma). High sigma indicates strong rhythmic variety.')
      }
    ];

    kpiGrid.innerHTML = cards.map(c =>
      '<div class="dr-kpi-card dr-clickable-stat" style="border-top: 4px solid ' + c.accent + ';" data-dr-stat-ex="' + _esc(c.exCat) + '" data-dr-stat-label="' + _esc(c.label) + '" data-dr-tip="' + _esc(c.tip) + '">' +
        '<div class="dr-kpi-label">' + _esc(c.label) + '<span class="dr-tip-badge">?</span></div>' +
        '<div class="dr-kpi-val">' + _esc(c.val) + '</div>' +
      '</div>'
    ).join('');

    if (histEl) {
      const buckets = syn.sentenceLengthHistogram || [];
      const maxC = Math.max(1, ...buckets.map(b => b.count));
      const w = 380, h = 130, padB = 22, padT = 14;
      const barW = Math.floor((w - 20) / Math.max(1, buckets.length)) - 8;
      let bars = '';
      buckets.forEach((b, i) => {
        const bh = Math.round(((b.count / maxC) * (h - padB - padT)));
        const x = 14 + i * (barW + 8);
        const y = h - padB - bh;
        const maxAttr = b.max === Infinity ? '9999' : String(b.max);
        bars += `<rect x="${x}" y="${y}" width="${barW}" height="${bh}" fill="#5b8fcc" stroke="#333" stroke-width="1.5" rx="3" class="dr-hist-bar" data-dr-bucket="${b.min},${maxAttr}" data-dr-bucket-label="${_esc(b.label)}" style="cursor:pointer;"><title>${_esc(b.label)} words (${b.count}) - Click for examples</title></rect>`;
        bars += `<text x="${x + barW / 2}" y="${h - 6}" text-anchor="middle" font-size="10" font-weight="700" fill="#333">${_esc(b.label)}</text>`;
        bars += `<text x="${x + barW / 2}" y="${Math.max(10, y - 3)}" text-anchor="middle" font-size="9" font-weight="700" fill="#555">${b.count}</text>`;
      });
      histEl.innerHTML = `<svg viewBox="0 0 ${w} ${h}" class="dr-svg-chart">${bars}</svg>`;
    }

    if (curveEl) {
      const pts = res.curve || [];
      if (pts.length < 2) {
        curveEl.innerHTML = '<div class="dr-empty-hint">' + _t('drNotEnoughSegments', 'Text too short for chapter curve.') + '</div>';
      } else {
        const w = 380, h = 130, pad = 20;
        const maxV = Math.max(10, ...pts.map(p => p.lix));
        const minV = Math.min(...pts.map(p => p.lix));
        const span = Math.max(1, maxV - minV);
        const polyPts = pts.map((p, i) => {
          const x = pad + (i / (pts.length - 1)) * (w - pad * 2);
          const y = (h - pad) - ((p.lix - minV) / span) * (h - pad * 2);
          return `${Math.round(x)},${Math.round(y)}`;
        }).join(' ');
        const dots = pts.map((p, i) => {
          const x = Math.round(pad + (i / (pts.length - 1)) * (w - pad * 2));
          const y = Math.round((h - pad) - ((p.lix - minV) / span) * (h - pad * 2));
          return `<circle cx="${x}" cy="${y}" r="3.5" fill="#e2c96e" stroke="#333" stroke-width="1.5"><title>${_esc(p.label)}: LIX ${p.lix}, FK ${p.fleschKincaidGrade}</title></circle>`;
        }).join('');
        curveEl.innerHTML = `<svg viewBox="0 0 ${w} ${h}" class="dr-svg-chart"><polyline fill="none" stroke="#333" stroke-width="2.5" points="${polyPts}" />${dots}</svg>`;
      }
    }
  }

  function projectStylisticsToBoard() {
    if (!state.stylistics) {
      _toast(_t('drRunAnalysisFirst', 'Run the analysis first.'), true);
      return;
    }
    const targetLoc = (document.getElementById('dr-projection-target') || {}).value || 'current';
    closeModal();
    _prepareBoardTarget(targetLoc);

    const r = state.stylistics.readability;
    const lex = state.stylistics.lexical;
    const syn = state.stylistics.syntax;
    const { offsetX, offsetY } = _getTargetOrigin();

    if (typeof global.conAddTableFromData === 'function') {
      global.conAddTableFromData({
        x: offsetX + 40,
        y: offsetY + 40,
        rows: [
          [_t('drMetricCol', 'Stylistic Metric'), state.bookLabel || 'Text'],
          ['Flesch-Kincaid Grade', String(r.fleschKincaidGrade)],
          ['Flesch Reading Ease', String(r.fleschReadingEase)],
          ['LIX (Multi-Language)', String(r.lix)],
          ['Gunning Fog', String(r.gunningFog)],
          ['MATTR (Lexical Diversity)', String(lex.mattr)],
          ['Hapax Legomena %', lex.hapaxRatio + '%'],
          ['Dialogue Ratio %', syn.dialogueRatio + '%'],
          ['Avg Sentence Length', r.avgSentenceLength + ' words']
        ]
      });
      _toast(_t('drProjectedBoardToast', 'Projected onto Board.'), false);
    }
  }

  // ================================================================
  // TAB 3: THEMES & NARRATIVE ARC
  // ================================================================

  async function runThemes() {
    if (!state.rawText || !state.rawText.trim()) {
      _toast(_t('charNetNoBookError', 'Please select or load a novel first.'), true);
      return;
    }
    if (!global.DistantReadingThemes) return;
    _syncFilterOptionsFromDom();
    _setProgress(35, true);
    try {
      const [kp, fields, arc] = await Promise.all([
        global.DistantReadingThemes.extractKeyphrases(state.rawText, {
          maxItems: 20,
          lang: state.lang,
          commonWordTier: state.filterOptions.commonWordTier,
          inflectionMode: state.filterOptions.inflectionMode,
          excludeStartsWith: state.filterOptions.excludeStartsWith,
          excludeEndsWith: state.filterOptions.excludeEndsWith,
          excludeRules: state.filterOptions.excludeRules,
          maxPercentage: state.filterOptions.maxPercentage
        }),
        global.DistantReadingThemes.analyzeSemanticFields(state.rawText, state.customThemes, { lang: state.lang }),
        global.DistantReadingThemes.computeSentimentArc(state.rawText, 16, { lang: state.lang })
      ]);
      const builtIn = [...global.DistantReadingThemes.getBuiltInThemes(state.lang), ...state.customThemes];
      const activeChars = (state.detectedCharacters || []).filter(c => c && c.enabled !== false);
      const charTheme = activeChars.length > 0
        ? await global.DistantReadingThemes.computeCharacterThemeMatrix(state.rawText, activeChars, builtIn)
        : null;

      state.themes = { keyphrases: kp, fields, arc, charTheme };
      renderThemes(state.themes);
    } finally {
      _setProgress(0, false);
    }
  }

  function addCustomTheme() {
    const labelEl = document.getElementById('dr-custom-theme-label');
    const termsEl = document.getElementById('dr-custom-theme-terms');
    const label = labelEl ? labelEl.value.trim() : '';
    const terms = termsEl ? termsEl.value.split(',').map(s => s.trim().toLowerCase()).filter(Boolean) : [];
    if (!label || terms.length === 0) {
      _toast(_t('drCustomThemeInvalid', 'Enter a theme name and comma-separated keywords.'), true);
      return;
    }
    state.customThemes.push({
      id: 'custom_' + Date.now().toString(36),
      label,
      color: '#8b7cc2',
      terms
    });
    if (labelEl) labelEl.value = '';
    if (termsEl) termsEl.value = '';
    runThemes();
  }

  async function runAiThemesAndArc() {
    if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function' && !global.DevFeatures.isEnabled('aiDistantReading')) {
      return;
    }
    if (!global.DistantReadingAi) {
      _toast('DistantReadingAi module is unavailable.', true);
      return;
    }
    if (!state.rawText || !state.rawText.trim()) {
      _toast(_t('charNetNoBookError', 'Please select or load a novel first.'), true);
      return;
    }
    const btn = document.getElementById('dr-ai-themes-arc-btn');
    if (btn) btn.disabled = true;
    _setProgress(5, true);
    try {
      const res = await global.DistantReadingAi.analyzeThemesAndArc(state.rawText, {
        lang: state.lang,
        bookTitle: state.bookLabel || 'Untitled',
        keyphrases: state.themes ? state.themes.keyphrases : null,
        segmentCount: 8,
        onProgress: (pct) => _setProgress(pct, true)
      });
      const existingKp = state.themes && state.themes.keyphrases ? state.themes.keyphrases : { keyphrases: [], keywords: [] };
      const existingCt = state.themes ? state.themes.charTheme : null;
      state.themes = {
        fields: res.fields || [],
        arc: res.arc || [],
        keyphrases: existingKp,
        charTheme: existingCt
      };
      renderThemes(state.themes);
      _setProgress(100, false);
      _toast(_t('drAiThemesArcDone', 'AI Themes & Narrative Arc complete.'), false);
    } catch (err) {
      _setProgress(0, false);
      _toast((err && err.message) ? err.message : 'AI Themes & Arc failed.', true);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function renderThemes(data) {
    const fieldsEl = document.getElementById('dr-theme-fields-list');
    const kwEl = document.getElementById('dr-theme-keywords');
    const arcEl = document.getElementById('dr-sentiment-arc');
    const matrixEl = document.getElementById('dr-char-theme-matrix');
    if (!data) return;

    if (fieldsEl) {
      const maxHits = Math.max(1, ...data.fields.map(f => f.hits));
      fieldsEl.innerHTML = data.fields.map(f => {
        const pct = Math.round((f.hits / maxHits) * 100);
        const lbl = f.labelKey ? _t(f.labelKey, f.label) : f.label;
        const aiTag = f.aiGenerated ? ' <span class="char-net-badge" style="font-size:0.62rem;padding:0 4px;background:#e2c96e;color:#222;">AI</span>' : '';
        const desc = f.description ? '<div style="font-size:0.74rem;color:#555;margin-top:2px;">' + _esc(f.description) + '</div>' : '';
        return '<div class="dr-bar-row dr-clickable-theme" data-dr-theme-id="' + _esc(f.id) + '" title="' + _esc(_t('drClickForExamples', 'Click to see matching sentences')) + '">' +
          '<div class="dr-bar-meta"><span>' + _esc(lbl) + aiTag + '</span><span>' + f.hits + ' (' + f.per10k + '/10k)</span></div>' +
          '<div class="dr-bar-track"><div class="dr-bar-fill" style="width:' + pct + '%; background:' + _esc(f.color) + ';"></div></div>' +
          desc +
        '</div>';
      }).join('');
    }

    if (kwEl) {
      const items = [...(data.keyphrases.keyphrases || []).slice(0, 10).map(k => k.phrase),
        ...(data.keyphrases.keywords || []).slice(0, 14).map(k => k.term)];
      kwEl.innerHTML = items.map(term =>
        '<button type="button" class="dr-chip-btn" data-dr-kwic="' + _esc(term) + '">' + _esc(term) + '</button>'
      ).join('');
    }

    if (arcEl) {
      const arc = data.arc || [];
      if (arc.length < 2) {
        arcEl.innerHTML = '<div class="dr-empty-hint">' + _t('drNotEnoughSegments', 'Text too short for narrative arc.') + '</div>';
      } else {
        const w = 380, h = 130, midY = h / 2, pad = 18;
        const maxAbs = Math.max(5, ...arc.map(a => Math.abs(a.netValence)));
        const pts = arc.map((a, i) => {
          const val = typeof a.smoothedValence === 'number' ? a.smoothedValence : a.netValence;
          const x = pad + (i / (arc.length - 1)) * (w - pad * 2);
          const y = midY - (val / maxAbs) * (midY - pad);
          return `${Math.round(x)},${Math.round(y)}`;
        }).join(' ');
        const hasTension = arc.some(a => typeof a.tension === 'number');
        let tensionLine = '';
        if (hasTension) {
          const tPts = arc.map((a, i) => {
            const tv = typeof a.tension === 'number' ? a.tension : 0.5;
            const x = pad + (i / (arc.length - 1)) * (w - pad * 2);
            const y = (h - pad) - tv * (h - pad * 2);
            return `${Math.round(x)},${Math.round(y)}`;
          }).join(' ');
          tensionLine = `<polyline fill="none" stroke="#c96b6b" stroke-width="2" stroke-dasharray="5 3" points="${tPts}" />`;
        }
        const dots = arc.map((a, i) => {
          const val = typeof a.smoothedValence === 'number' ? a.smoothedValence : a.netValence;
          const x = Math.round(pad + (i / (arc.length - 1)) * (w - pad * 2));
          const y = Math.round(midY - (val / maxAbs) * (midY - pad));
          const col = a.isTurningPoint ? '#e2c96e' : (val >= 0 ? '#6abf8e' : '#c96b6b');
          const rad = a.isTurningPoint ? '5' : '3.5';
          const tipParts = [`${a.label}: ${val} (raw ${a.netValence})`];
          if (typeof a.tension === 'number') tipParts.push(`Tension ${Math.round(a.tension * 100)}%`);
          if (a.mood) tipParts.push(a.mood);
          if (a.isTurningPoint) tipParts.push(_t('drTurningPoint', 'Turning Point'));
          if (a.summary) tipParts.push(a.summary);
          return `<circle cx="${x}" cy="${y}" r="${rad}" fill="${col}" stroke="#333" stroke-width="${a.isTurningPoint ? '2' : '1.5'}"><title>${_esc(tipParts.join(' · '))}</title></circle>`;
        }).join('');
        const aiSegs = arc.filter(a => a && (a.summary || (a.mood && a.mood.toLowerCase() !== 'word') || a.isTurningPoint));
        const legendHtml =
          '<div style="display:flex;flex-wrap:wrap;gap:10px;font-size:0.7rem;font-weight:700;color:#555;margin-bottom:4px;">' +
            '<span style="display:inline-flex;align-items:center;gap:4px;"><span style="width:8px;height:8px;border-radius:50%;background:#6abf8e;border:1px solid #333;display:inline-block;"></span>Positive</span>' +
            '<span style="display:inline-flex;align-items:center;gap:4px;"><span style="width:8px;height:8px;border-radius:50%;background:#c96b6b;border:1px solid #333;display:inline-block;"></span>Negative</span>' +
            (hasTension ? '<span style="display:inline-flex;align-items:center;gap:4px;"><span style="width:12px;border-top:2px dashed #c96b6b;display:inline-block;"></span>Tension</span>' : '') +
            (arc.some(a => a.isTurningPoint) ? '<span style="display:inline-flex;align-items:center;gap:4px;"><span style="width:8px;height:8px;border-radius:50%;background:#e2c96e;border:1px solid #333;display:inline-block;"></span>' + _esc(_t('drTurningPoint', 'Turning Point')) + '</span>' : '') +
          '</div>';
        const cardsHtml = aiSegs.length
          ? '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(175px,1fr));gap:6px;margin-top:8px;">' +
              aiSegs.map(a => {
                const v = typeof a.smoothedValence === 'number' ? a.smoothedValence : a.netValence;
                const bCol = v > 0.05 ? '#6abf8e' : (v < -0.05 ? '#c96b6b' : '#888');
                const mood = (a.mood && a.mood.toLowerCase() !== 'word') ? a.mood : '';
                const summ = (a.summary && !/one short sentence describing what shifts here/i.test(a.summary)) ? a.summary : '';
                const tens = typeof a.tension === 'number' ? Math.round(a.tension * 100) : null;
                return '<div style="border:1.5px solid #333;border-left:4px solid ' + bCol + ';border-radius:6px;background:#fafaf7;padding:6px 8px;font-size:0.72rem;">' +
                  '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:4px;margin-bottom:3px;"><strong>' + _esc(a.label) + '</strong>' +
                    (mood ? '<span class="char-net-badge" style="font-size:0.65rem;padding:0 5px;">' + _esc(mood) + '</span>' : '') +
                    (tens != null ? '<span style="color:#666;font-size:0.65rem;font-weight:700;">T ' + tens + '%</span>' : '') +
                  '</div>' +
                  (summ ? '<div style="color:#444;line-height:1.3;">' + _esc(summ) + '</div>' : '') +
                '</div>';
              }).join('') +
            '</div>'
          : '';
        arcEl.innerHTML = legendHtml +
          `<svg viewBox="0 0 ${w} ${h}" class="dr-svg-chart">` +
          `<line x1="${pad}" y1="${midY}" x2="${w - pad}" y2="${midY}" stroke="#aaa" stroke-dasharray="4 3" />` +
          tensionLine +
          `<polyline fill="none" stroke="#333" stroke-width="2.5" points="${pts}" />${dots}</svg>` +
          cardsHtml;
      }
    }

    if (matrixEl) {
      const ct = data.charTheme;
      if (!ct || ct.characters.length === 0) {
        matrixEl.innerHTML = '<div class="dr-empty-hint">' + _t('drScanCharsForMatrix', 'Scan characters in Tab 1 to view Character-Theme affinities.') + '</div>';
      } else {
        let html = '<table class="char-net-table"><thead><tr><th>' + _t('charNetCharCol', 'Character') + '</th>';
        ct.themes.slice(0, 6).forEach(t => {
          const lbl = t.labelKey ? _t(t.labelKey, t.label) : t.label;
          html += '<th>' + _esc(lbl.split(' ')[0]) + '</th>';
        });
        html += '</tr></thead><tbody>';
        ct.characters.slice(0, 8).forEach(c => {
          html += '<tr><td><b>' + _esc(c.name) + '</b></td>';
          ct.themes.slice(0, 6).forEach(t => {
            const val = (ct.matrix[c.id] && ct.matrix[c.id][t.id]) || 0;
            html += '<td style="text-align:center;">' + val + '</td>';
          });
          html += '</tr>';
        });
        html += '</tbody></table>';
        matrixEl.innerHTML = html;
      }
    }
  }

  function projectThemesToBoard() {
    if (!state.themes || !state.themes.fields) {
      _toast(_t('drRunAnalysisFirst', 'Run the analysis first.'), true);
      return;
    }
    const targetLoc = (document.getElementById('dr-projection-target') || {}).value || 'new_page';
    closeModal();
    _prepareBoardTarget(targetLoc);

    const { offsetX, offsetY } = _getTargetOrigin();
    const topFields = state.themes.fields.filter(f => f.hits > 0).slice(0, 6);
    const addWordFn = global.conAddWordAt;
    const addEdgeFn = global.conAddEdge;
    if (typeof addWordFn !== 'function') return;

    const cx = offsetX + 360;
    const cy = offsetY + 260;
    const centerId = addWordFn(state.bookLabel || 'Themes', cx, cy);

    topFields.forEach((f, idx) => {
      const angle = (idx / Math.max(1, topFields.length)) * Math.PI * 2;
      const fx = Math.round(cx + Math.cos(angle) * 230);
      const fy = Math.round(cy + Math.sin(angle) * 180);
      const lbl = f.labelKey ? _t(f.labelKey, f.label) : f.label;
      const themeNodeId = addWordFn(lbl + ' (' + f.hits + ')', fx, fy);
      if (typeof addEdgeFn === 'function') addEdgeFn(centerId, themeNodeId, 'none', f.color || '#333333', null, 3.5);

      (f.topTerms || []).slice(0, 3).forEach((t, tIdx) => {
        const subAngle = angle + (tIdx - 1) * 0.35;
        const tx = Math.round(fx + Math.cos(subAngle) * 130);
        const ty = Math.round(fy + Math.sin(subAngle) * 110);
        const termId = addWordFn(t.term, tx, ty);
        if (typeof addEdgeFn === 'function') addEdgeFn(themeNodeId, termId, 'none', '#666666', null, 2);
      });
    });

    if (typeof global.conRedrawEdges === 'function') global.conRedrawEdges();
    if (typeof global.conMirrorBroadcastAll === 'function') global.conMirrorBroadcastAll();
    _toast(_t('drProjectedBoardToast', 'Theme constellation projected onto Board.'), false);
  }

  // ================================================================
  // TAB 4: COLLOCATIONS, IDIOMS & KWIC
  // ================================================================

  async function runCollocations() {
    if (!state.rawText || !state.rawText.trim()) {
      _toast(_t('charNetNoBookError', 'Please select or load a novel first.'), true);
      return;
    }
    if (!global.DistantReadingCollocations) return;
    _syncFilterOptionsFromDom();
    _setProgress(35, true);
    try {
      const col = await global.DistantReadingCollocations.extractCollocations(state.rawText, {
        minFreq: 3,
        maxResults: 35,
        lang: state.lang,
        commonWordTier: state.filterOptions.commonWordTier,
        inflectionMode: state.filterOptions.inflectionMode,
        excludeStartsWith: state.filterOptions.excludeStartsWith,
        excludeEndsWith: state.filterOptions.excludeEndsWith,
        excludeRules: state.filterOptions.excludeRules,
        maxPercentage: state.filterOptions.maxPercentage
      });
      const idm = await global.DistantReadingCollocations.detectIdiomsAndMWEs(state.rawText, state.lang, col);
      state.collocations = col;
      state.idiomsResult = idm;
      renderCollocations(col, idm);
    } finally {
      _setProgress(0, false);
    }
  }

  function renderCollocations(col, idm) {
    const tbody = document.getElementById('dr-collocations-tbody');
    const idiomsEl = document.getElementById('dr-idioms-list');
    if (tbody && col) {
      const rows = [...(col.bigrams || []).slice(0, 25), ...(col.trigrams || []).slice(0, 10)];
      if (rows.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; color:#888; padding:12px;">No collocations met the frequency threshold.</td></tr>';
      } else {
        tbody.innerHTML = rows.map(r =>
          '<tr class="dr-kwic-row" data-dr-kwic="' + _esc(r.phrase) + '">' +
            '<td><b>' + _esc(r.phrase) + '</b></td>' +
            '<td style="text-align:center;">' + r.count + '</td>' +
            '<td style="text-align:center;">' + r.pmi + '</td>' +
            '<td style="text-align:center;">' + r.g2 + '</td>' +
          '</tr>'
        ).join('');
      }
    }

    if (idiomsEl && idm) {
      const all = [...(idm.idioms || []), ...(idm.mwes || [])];
      if (all.length === 0) {
        idiomsEl.innerHTML = '<div class="dr-empty-hint">' + _t('drNoIdiomsFound', 'No dictionary idioms matched in this text.') + '</div>';
      } else {
        idiomsEl.innerHTML = all.slice(0, 24).map(item =>
          '<button type="button" class="dr-chip-btn" data-dr-kwic="' + _esc(item.phrase) + '">' +
            _esc(item.phrase) + ' <span class="char-net-badge">' + item.count + '</span>' +
          '</button>'
        ).join('');
      }
    }
  }

  function runKwicSearch(queryOverride) {
    const input = document.getElementById('dr-kwic-input');
    const query = typeof queryOverride === 'string' ? queryOverride : (input ? input.value : '');
    if (input && typeof queryOverride === 'string') input.value = queryOverride;
    state.kwicQuery = query;

    const listEl = document.getElementById('dr-kwic-results');
    if (!listEl || !global.DistantReadingCollocations) return;
    const hits = global.DistantReadingCollocations.findConcordances(state.rawText, query, 7, 50);
    if (hits.length === 0) {
      listEl.innerHTML = '<div class="dr-empty-hint">' + _t('drNoKwicHits', 'No concordances found.') + '</div>';
      return;
    }
    listEl.innerHTML = hits.map(h =>
      '<div class="dr-kwic-line">' +
        '<span class="dr-kwic-left">' + _esc(h.left) + '</span>' +
        '<span class="dr-kwic-node">' + _esc(h.match) + '</span>' +
        '<span class="dr-kwic-right">' + _esc(h.right) + '</span>' +
      '</div>'
    ).join('');
  }

  function projectCollocationsToBoard() {
    if (!state.collocations) {
      _toast(_t('drRunAnalysisFirst', 'Run the analysis first.'), true);
      return;
    }
    const targetLoc = (document.getElementById('dr-projection-target') || {}).value || 'new_page';
    closeModal();
    _prepareBoardTarget(targetLoc);

    const { offsetX, offsetY } = _getTargetOrigin();
    const top = (state.collocations.bigrams || []).slice(0, 12);
    const addWordFn = global.conAddWordAt;
    const addEdgeFn = global.conAddEdge;
    if (typeof addWordFn !== 'function' || top.length === 0) return;

    const cx = offsetX + 340;
    const cy = offsetY + 240;
    const hubId = addWordFn(_t('drCollocationsHub', 'Collocations'), cx, cy);
    top.forEach((c, idx) => {
      const angle = (idx / top.length) * Math.PI * 2;
      const x = Math.round(cx + Math.cos(angle) * 230);
      const y = Math.round(cy + Math.sin(angle) * 180);
      const nid = addWordFn(c.phrase + ' (' + c.count + ')', x, y);
      if (typeof addEdgeFn === 'function') addEdgeFn(hubId, nid, 'none', '#5b8fcc', null, 2.5);
    });

    if (typeof global.conRedrawEdges === 'function') global.conRedrawEdges();
    if (typeof global.conMirrorBroadcastAll === 'function') global.conMirrorBroadcastAll();
    _toast(_t('drProjectedBoardToast', 'Collocations projected onto Board.'), false);
  }

  // ================================================================
  // OPTIONAL LOCAL AI SUMMARY (window.SlmService)
  // ================================================================

  const _DR_FOCUS_OPTIONS = [
    { id: 'readability', labelKey: 'drAiPillReadability', label: 'Readability & Rhythm', section: 'Readability & Sentence Rhythm' },
    { id: 'lexical', labelKey: 'drAiPillLexical', label: 'Lexical & Dialogue', section: 'Lexical Richness & Dialogue Balance' },
    { id: 'characters', labelKey: 'drAiPillCharacters', label: 'Characters & Themes', section: 'Characters & Thematic Weight' },
    { id: 'collocations', labelKey: 'drAiPillCollocations', label: 'Collocations & Patterns', section: 'Collocation & Statistical Patterns' }
  ];

  let _drAiAbortController = null;
  let _drRafPending = false;
  let _drPendingStream = '';

  function _getDrReportLang() {
    if (global.ExportLangService && typeof global.ExportLangService.getLang === 'function') {
      const l = global.ExportLangService.getLang('distantReading');
      if (l) return String(l).toLowerCase().slice(0, 2);
    }
    if (global.i18n && typeof global.i18n.getLang === 'function') {
      return String(global.i18n.getLang() || 'en').toLowerCase().slice(0, 2);
    }
    return 'en';
  }

  function _getDrLangName(lang) {
    if (lang === 'fr') return 'French';
    if (lang === 'de') return 'German';
    if (lang === 'it') return 'Italian';
    return 'English';
  }

  function _renderDrMarkdown(md) {
    const text = String(md || '').trim();
    if (!text) return '';
    if (global.AiReportHelpers && typeof global.AiReportHelpers.renderMarkdownToHtml === 'function') {
      return global.AiReportHelpers.renderMarkdownToHtml(text);
    }
    return '<p>' + _esc(text).replace(/\r?\n/g, '<br>') + '</p>';
  }

  function _scheduleDrBodyRender(bodyEl, text) {
    _drPendingStream = text || '';
    if (!bodyEl || _drRafPending) return;
    _drRafPending = true;
    requestAnimationFrame(() => {
      _drRafPending = false;
      if (bodyEl) bodyEl.innerHTML = _renderDrMarkdown(_drPendingStream);
    });
  }

  function _calibrateDrMetrics(d) {
    const r = d.readability || {};
    const lex = d.lexical || {};
    const syn = d.syntax || {};
    const freBand = r.fleschReadingEase == null ? ''
      : (r.fleschReadingEase >= 70 ? ' (accessible)' : (r.fleschReadingEase >= 50 ? ' (standard)' : ' (dense/academic)'));
    const lixBand = r.lix == null ? ''
      : (r.lix < 30 ? ' (very easy)' : (r.lix < 40 ? ' (easy/standard)' : (r.lix <= 50 ? ' (medium/literary)' : ' (difficult/scholarly)')));
    const mattrBand = lex.mattr == null ? ''
      : (lex.mattr >= 0.75 ? ' (very high variety)' : (lex.mattr >= 0.65 ? ' (rich variety)' : ' (repetitive/accessible)'));
    const dialBand = syn.dialogueRatio == null ? ''
      : (syn.dialogueRatio >= 35 ? ' (dialogue-heavy)' : (syn.dialogueRatio >= 15 ? ' (balanced)' : ' (narration-heavy)'));
    return { freBand, lixBand, mattrBand, dialBand };
  }

  function _buildDrFallbackReport(d, focusIds, customQ) {
    const r = d.readability || {};
    const lex = d.lexical || {};
    const syn = d.syntax || {};
    const bands = _calibrateDrMetrics(d);
    const hasFocus = (id) => !focusIds || !focusIds.length || focusIds.indexOf(id) !== -1;
    const lines = [];
    if (customQ) {
      lines.push('> **' + _t('aiOptQuestionFallbackNotice', 'Local AI is not loaded; showing calibrated metrics for your question:') + '** ' + customQ);
      lines.push('');
    }
    if (hasFocus('readability')) {
      lines.push('## Readability & Sentence Rhythm');
      lines.push('- **Flesch-Kincaid Grade:** ' + (r.fleschKincaidGrade ?? 'N/A') + ' | **Flesch Ease:** ' + (r.fleschReadingEase ?? 'N/A') + bands.freBand + ' | **LIX:** ' + (r.lix ?? 'N/A') + bands.lixBand + '.');
      lines.push('- **Sentence Rhythm:** avg **' + (r.avgSentenceLength ?? 'N/A') + '** words (sigma ' + (syn.stdDevSentenceLength ?? 'N/A') + ').');
      lines.push('');
    }
    if (hasFocus('lexical')) {
      lines.push('## Lexical Richness & Dialogue Balance');
      lines.push('- **MATTR:** ' + (lex.mattr ?? 'N/A') + bands.mattrBand + ' | **Hapax Legomena:** ' + (lex.hapaxRatio ?? 'N/A') + '%.');
      lines.push('- **Dialogue Ratio:** ' + (syn.dialogueRatio ?? 'N/A') + '%' + bands.dialBand + '.');
      lines.push('');
    }
    if (hasFocus('characters')) {
      lines.push('## Characters & Thematic Weight');
      lines.push('- **Top Characters:** ' + d.topChars + '.');
      lines.push('- **Top Themes:** ' + d.topThemes + '.');
      lines.push('');
    }
    if (hasFocus('collocations')) {
      lines.push('## Collocation & Statistical Patterns');
      lines.push('- **Top Collocations:** ' + d.topCollocations + '.');
    }
    return lines.join('\n').trim();
  }

  function closeAiReport() {
    if (_drAiAbortController) {
      try { _drAiAbortController.abort(); } catch (_) {}
      _drAiAbortController = null;
    }
    const outEl = document.getElementById('dr-ai-summary-output');
    if (outEl) outEl.style.display = 'none';
  }

  function _mountDrAiOptions() {
    const optEl = document.getElementById('dr-ai-report-options');
    if (optEl && global.AiReportOptions && typeof global.AiReportOptions.mount === 'function') {
      global.AiReportOptions.mount(optEl, {
        toolKey: 'boardDistantReading',
        focusOptions: _DR_FOCUS_OPTIONS,
        onGenerate: (focusIds) => runAiSummary({ focusIds }),
        onAskQuestion: (questionText, focusIds) => runAiSummary({ focusIds, customQuestion: questionText })
      });
    }
  }

  function openAiReportPanel() {
    if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function' && !global.DevFeatures.isEnabled('aiBoard')) {
      return;
    }
    if (!state.rawText || !state.rawText.trim()) {
      _toast(_t('charNetNoBookError', 'Please select or load a novel first.'), true);
      return;
    }
    const outEl = document.getElementById('dr-ai-summary-output');
    const bodyEl = document.getElementById('dr-ai-summary-body') || outEl;
    if (outEl) outEl.style.display = 'block';
    if (bodyEl) bodyEl.textContent = _t('aiOptReadyPrompt', 'Select focus areas above or ask a custom question, then click Generate.');
    _mountDrAiOptions();
  }

  function _collectDistantReadingNumbers() {
    const text = state.rawText || '';
    const wordCount = (text.match(/\S+/g) || []).length;
    const sectionCount = Math.max(1, (text.match(/(?:^|\n)\s*(?:chapter|chapitre|kapitel|capitolo|book|livre)\b/gi) || []).length);
    const r = (state.stylistics && state.stylistics.readability) || {};
    const lex = (state.stylistics && state.stylistics.lexical) || {};
    const syn = (state.stylistics && state.stylistics.syntax) || {};

    const topChars = (state.detectedCharacters || []).slice(0, 8)
      .map(c => c.name + ' (' + c.count + ' mentions)')
      .join(', ') || 'None detected';

    let networkLine = 'Not generated yet';
    if (state.lastMetrics && Array.isArray(state.lastMetrics.nodes)) {
      const nCount = state.lastMetrics.nodes.length;
      const eCount = Array.isArray(state.lastMetrics.edges) ? state.lastMetrics.edges.length : 0;
      const maxEdges = nCount > 1 ? (nCount * (nCount - 1)) / 2 : 0;
      const density = maxEdges > 0 ? (eCount / maxEdges).toFixed(2) : '0.00';
      const topCentral = state.lastMetrics.nodes.slice().sort((a, b) => (b.normDegree || 0) - (a.normDegree || 0)).slice(0, 3)
        .map(nd => nd.name + ' (deg ' + (nd.normDegree != null ? nd.normDegree.toFixed(2) : nd.degree || 0) + ')').join(', ');
      networkLine = nCount + ' nodes, ' + eCount + ' edges, density=' + density + (topCentral ? '; most central: ' + topCentral : '');
    }

    const topThemes = ((state.themes && state.themes.fields) || []).filter(f => f.hits > 0).slice(0, 6)
      .map(f => f.label + ': ' + f.hits + ' hits (' + f.per10k + '/10k words)')
      .join('; ') || 'None';

    const topCollocations = ((state.collocations && state.collocations.bigrams) || []).slice(0, 8)
      .map(b => '"' + b.phrase + '" (Freq=' + b.count + ', PMI=' + b.pmi + ', G2=' + b.g2 + ')')
      .join('; ') || 'None';

    let compareLine = '';
    if (state.compareResult && state.compareResult.stylisticsB) {
      const sB = state.compareResult.stylisticsB;
      compareLine = '\nComparison vs "' + (state.compareBookBLabel || 'Book B') + '": ' +
        'B FK=' + sB.readability.fleschKincaidGrade +
        ', B LIX=' + sB.readability.lix +
        ', B MATTR=' + sB.lexical.mattr +
        ', B Dialogue=' + sB.syntax.dialogueRatio + '%' +
        ', Jaccard Vocab Overlap=' + (state.compareResult.vocab ? state.compareResult.vocab.jaccardPct + '%' : 'N/A');
    }

    return {
      wordCount,
      sectionCount,
      readability: r,
      lexical: lex,
      syntax: syn,
      topChars,
      networkLine,
      topThemes,
      topCollocations,
      compareLine
    };
  }

  async function runAiSummary(opts) {
    if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function' && !global.DevFeatures.isEnabled('aiBoard')) {
      return;
    }
    if (!state.rawText || !state.rawText.trim()) {
      _toast(_t('charNetNoBookError', 'Please select or load a novel first.'), true);
      return;
    }

    const btn = document.getElementById('dr-ai-summary-btn');
    const outEl = document.getElementById('dr-ai-summary-output');
    const bodyEl = document.getElementById('dr-ai-summary-body') || outEl;
    const optEl = document.getElementById('dr-ai-report-options');
    if (outEl) outEl.style.display = 'block';
    if (bodyEl) bodyEl.textContent = _t('drAiGenerating', 'Analysing metrics and generating AI report...');
    if (btn) btn.disabled = true;
    if (optEl && global.AiReportOptions && typeof global.AiReportOptions.setBusy === 'function') {
      global.AiReportOptions.setBusy(optEl, true);
    }

    let d = null;
    const customQ = (opts && opts.customQuestion) ? String(opts.customQuestion).trim() : '';
    const focusIds = (opts && Array.isArray(opts.focusIds) && opts.focusIds.length)
      ? opts.focusIds
      : _DR_FOCUS_OPTIONS.map(o => o.id);

    try {
      if (!state.stylistics && global.DistantReadingStylistics) {
        state.stylistics = await global.DistantReadingStylistics.analyze(state.rawText, { lang: state.lang });
      }
      if (!state.themes && global.DistantReadingThemes) {
        const fields = await global.DistantReadingThemes.analyzeSemanticFields(state.rawText, state.customThemes, { lang: state.lang });
        state.themes = { fields };
      }
      if (!state.collocations && global.DistantReadingCollocations) {
        await runCollocations();
      }

      d = _collectDistantReadingNumbers();
      const r = d.readability;
      const lex = d.lexical;
      const syn = d.syntax;
      const bands = _calibrateDrMetrics(d);

      let canUseSlm = Boolean(global.SlmService && typeof global.SlmService.generateText === 'function');
      if (canUseSlm && typeof global.SlmService.ensureReady === 'function') {
        const readyRes = await global.SlmService.ensureReady({ promptDownloadIfMissing: false });
        if (!readyRes || !readyRes.ok) canUseSlm = false;
      }
      if (!canUseSlm) {
        const fbMd = _buildDrFallbackReport(d, focusIds, customQ);
        state.aiSummaryText = fbMd;
        if (bodyEl) bodyEl.innerHTML = _renderDrMarkdown(fbMd);
        return;
      }

      const langName = _getDrLangName(_getDrReportLang());
      const metricsBlock = 'Title: "' + (state.bookLabel || 'this text') + '" (' + state.lang.toUpperCase() + ', ' + d.wordCount + ' words, ' + d.sectionCount + ' sections)\n' +
        'Readability: Flesch-Kincaid Grade=' + (r.fleschKincaidGrade ?? 'N/A') +
        ', Flesch Reading Ease=' + (r.fleschReadingEase ?? 'N/A') + bands.freBand +
        ', LIX=' + (r.lix ?? 'N/A') + bands.lixBand +
        ', Gunning Fog=' + (r.gunningFog ?? 'N/A') + '\n' +
        'Syntax & Dialogue: Avg Sentence Length=' + (r.avgSentenceLength ?? 'N/A') + ' words (sigma=' + (syn.stdDevSentenceLength ?? 'N/A') + '), Dialogue Ratio=' + (syn.dialogueRatio ?? 'N/A') + '%' + bands.dialBand + '\n' +
        'Lexical Diversity: MATTR=' + (lex.mattr ?? 'N/A') + bands.mattrBand + ', Hapax Legomena=' + (lex.hapaxRatio ?? 'N/A') + '%\n' +
        'Top Characters: ' + d.topChars + '\n' +
        'Character Network: ' + d.networkLine + '\n' +
        'Top Themes: ' + d.topThemes + '\n' +
        'Top Collocations: ' + d.topCollocations +
        d.compareLine;

      let sysPrompt;
      let prompt;
      if (customQ) {
        sysPrompt = 'You are a quantitative literary analyst. Answer the teacher\'s specific question in ' + langName + ' directly and concisely using Markdown, ' +
          'grounded strictly in the provided Distant Reading numbers and calibration bands. Do not invent plot events, quotes, or facts not present in the numbers.';
        prompt = metricsBlock + '\n\nTeacher question: "' + customQ + '"';
      } else {
        const selectedSections = _DR_FOCUS_OPTIONS
          .filter(o => focusIds.indexOf(o.id) !== -1)
          .map((o, idx) => '(' + (idx + 1) + ') ' + o.section);
        sysPrompt = 'You are a quantitative literary analyst. Interpret the provided Distant Reading numbers accurately and concisely in ' + langName + '. ' +
          'Organize your Markdown report into ONLY these short ## sections: ' + selectedSections.join(', ') + '. ' +
          'Explain what the calibrated numbers reveal about this specific text\'s style, difficulty, and classroom suitability rather than defining formulas. Do not invent plot events or quotes.';
        prompt = metricsBlock + '\n\nWrite a clear, numbers-grounded interpretation report in ' + langName + ' for a teacher.';
      }
      if (global.AiReportHelpers && typeof global.AiReportHelpers.resolveSystemPromptForTool === 'function') {
        sysPrompt = global.AiReportHelpers.resolveSystemPromptForTool('board-distant-reading', sysPrompt);
      }

      _drAiAbortController = typeof AbortController === 'function' ? new AbortController() : null;
      const ctrl = _drAiAbortController;
      const result = await global.SlmService.generateText({
        systemPrompt: sysPrompt,
        userPrompt: prompt,
        temperature: 0.15,
        topK: 20,
        repetitionPenalty: 1.15,
        maxNewTokens: 560,
        signal: ctrl ? ctrl.signal : undefined,
        onToken: (_tok, partial) => {
          if (ctrl && ctrl.signal.aborted) return;
          if (bodyEl && partial) _scheduleDrBodyRender(bodyEl, partial);
        }
      });
      if (ctrl && ctrl.signal.aborted) return;

      const finalText = (result && result.text) ? result.text.trim() : '';
      const resolvedText = finalText || _buildDrFallbackReport(d, focusIds, customQ);
      state.aiSummaryText = resolvedText;
      if (bodyEl) bodyEl.innerHTML = _renderDrMarkdown(resolvedText);
    } catch (err) {
      if (_drAiAbortController && _drAiAbortController.signal.aborted) return;
      if (d) {
        const fbErr = _buildDrFallbackReport(d, focusIds, customQ);
        state.aiSummaryText = fbErr;
        if (bodyEl) bodyEl.innerHTML = _renderDrMarkdown(fbErr);
      } else if (bodyEl) {
        bodyEl.textContent = (err && err.message) ? err.message : 'Local AI generation failed.';
      }
    } finally {
      _drAiAbortController = null;
      if (btn) btn.disabled = false;
      if (optEl && global.AiReportOptions && typeof global.AiReportOptions.setBusy === 'function') {
        global.AiReportOptions.setBusy(optEl, false);
      }
    }
  }

  async function exportAiReport(format) {
    if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function' && !global.DevFeatures.isEnabled('aiBoard')) {
      return;
    }
    if (!state.aiSummaryText || !state.aiSummaryText.trim()) {
      _toast(_t('drAiNoOutput', 'Generate an AI report first.'), true);
      return;
    }
    const title = state.bookLabel || 'Distant-Reading-AI-Report';
    const safeName = title.replace(/[\/\\?*:|"<>]/g, '-');
    const ext = format === 'md' ? 'md' : 'html';
    const filename = safeName + '-ai-report.' + ext;
    const d = _collectDistantReadingNumbers();
    const r = d.readability;
    const lex = d.lexical;
    const syn = d.syntax;

    let content = '';
    if (ext === 'md') {
      content = '# AI Distant Reading Report: ' + title + '\n\n' +
        '- **Language**: ' + state.lang.toUpperCase() + '\n' +
        '- **Words**: ' + d.wordCount.toLocaleString() + ' (' + d.sectionCount + ' sections)\n' +
        '- **Flesch-Kincaid Grade**: ' + (r.fleschKincaidGrade ?? 'N/A') + ' | **Flesch Ease**: ' + (r.fleschReadingEase ?? 'N/A') + ' | **LIX**: ' + (r.lix ?? 'N/A') + ' | **Gunning Fog**: ' + (r.gunningFog ?? 'N/A') + '\n' +
        '- **MATTR**: ' + (lex.mattr ?? 'N/A') + ' | **Hapax**: ' + (lex.hapaxRatio ?? 'N/A') + '% | **Dialogue**: ' + (syn.dialogueRatio ?? 'N/A') + '%\n\n' +
        '## AI Analysis & Interpretation\n\n' + state.aiSummaryText + '\n';
    } else {
      const paragraphsHtml = _renderDrMarkdown(state.aiSummaryText);
      content = '<!DOCTYPE html><html lang="' + _esc(state.lang) + '"><head><meta charset="UTF-8"><title>' +
        _esc(title) + ' — AI Distant Reading Report</title><style>' +
        'body{font-family:Lexend,Segoe UI,Arial,sans-serif;background:#f5f5f0;color:#111;max-width:900px;margin:28px auto;padding:0 16px;line-height:1.55;}' +
        '.dr-rep-card{background:#fff;border:2px solid #333;border-radius:10px;box-shadow:4px 4px 0 #555;padding:18px;margin-bottom:16px;}' +
        '.dr-rep-ai{background:#f3f0fa;border-left:6px solid #8b7cc2;}' +
        '.dr-rep-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px;margin-top:10px;}' +
        '.dr-rep-stat{background:#f5f5f0;border:1.5px solid #333;border-radius:6px;padding:8px 10px;font-size:0.86rem;}' +
        '.dr-rep-stat strong{display:block;font-size:0.75rem;color:#555;text-transform:uppercase;}' +
        '</style></head><body>' +
        '<div class="dr-rep-card"><h1>AI Distant Reading Report: ' + _esc(title) + '</h1>' +
        '<p>Language: ' + _esc(state.lang.toUpperCase()) + ' | Words: ' + _esc(d.wordCount.toLocaleString()) + '</p>' +
        '<div class="dr-rep-grid">' +
        '<div class="dr-rep-stat"><strong>Flesch-Kincaid</strong>' + _esc(r.fleschKincaidGrade ?? 'N/A') + '</div>' +
        '<div class="dr-rep-stat"><strong>Flesch Ease</strong>' + _esc(r.fleschReadingEase ?? 'N/A') + '</div>' +
        '<div class="dr-rep-stat"><strong>LIX</strong>' + _esc(r.lix ?? 'N/A') + '</div>' +
        '<div class="dr-rep-stat"><strong>MATTR</strong>' + _esc(lex.mattr ?? 'N/A') + '</div>' +
        '<div class="dr-rep-stat"><strong>Hapax %</strong>' + _esc((lex.hapaxRatio ?? 'N/A') + '%') + '</div>' +
        '<div class="dr-rep-stat"><strong>Dialogue %</strong>' + _esc((syn.dialogueRatio ?? 'N/A') + '%') + '</div>' +
        '</div></div>' +
        '<div class="dr-rep-card dr-rep-ai"><h2>AI Analysis &amp; Interpretation</h2>' + paragraphsHtml + '</div>' +
        '</body></html>';
    }

    if (global.saveExportWithDestination) {
      return await global.saveExportWithDestination({
        filename,
        toolKey: 'distantReading',
        mimeType: ext === 'md' ? 'text/markdown;charset=utf-8' : 'text/html;charset=utf-8',
        allowDocEditor: true,
        filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
        buildContent: () => content
      });
    }
    if (global.Desktop && global.Desktop.isElectron() && typeof global.Desktop.saveToDisk === 'function') {
      const res = await global.Desktop.saveToDisk({
        title: 'Export AI Distant Reading Report',
        defaultPath: filename,
        filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
        content,
        encoding: 'utf8'
      });
      if (res && res.ok && typeof global.showExportSuccessPopup === 'function') {
        global.showExportSuccessPopup(res.path, filename);
      }
    } else {
      const blob = new Blob([content], { type: ext === 'md' ? 'text/markdown;charset=utf-8' : 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 100);
    }
  }

  // ================================================================
  // REPORT EXPORT (HTML / MD with export-standards)
  // ================================================================

  async function exportReport(format) {
    if (!state.rawText || !state.rawText.trim()) {
      _toast(_t('charNetNoBookError', 'Please select or load a novel first.'), true);
      return;
    }
    if (!state.stylistics && global.DistantReadingStylistics) {
      state.stylistics = await global.DistantReadingStylistics.analyze(state.rawText, { lang: state.lang });
    }
    if (!state.themes && global.DistantReadingThemes) {
      await runThemes();
    }
    if (!state.collocations && global.DistantReadingCollocations) {
      await runCollocations();
    }

    const title = state.bookLabel || 'Distant-Reading-Report';
    const safeName = title.replace(/[\/\\?*:|"<>]/g, '-');
    const ext = format === 'md' ? 'md' : 'html';
    const filename = safeName + '-distant-reading.' + ext;
    const r = state.stylistics ? state.stylistics.readability : {};
    const lex = state.stylistics ? state.stylistics.lexical : {};
    const syn = state.stylistics ? state.stylistics.syntax : {};

    const metricRows = [
      { name: _t('drKincaidGrade', 'Flesch-Kincaid Grade'), val: r.fleschKincaidGrade || 0, tip: _t('drTipKincaid', 'Estimated US school grade level (e.g. 8 = 8th grade). Higher = more complex syntax and longer words.') },
      { name: _t('drFleschEase', 'Flesch Reading Ease'), val: r.fleschReadingEase || 0, tip: _t('drTipFleschEase', '0-100 scale where higher means easier to read (60-70 = plain/standard, <30 = academic/dense).') },
      { name: _t('drLixScore', 'LIX (Multi-Lang)'), val: r.lix || 0, tip: _t('drTipLix', 'Language-agnostic readability index (EN/FR/DE/IT): <25 very easy, 35-45 standard fiction, >55 complex prose.') },
      { name: _t('drGunningFog', 'Gunning Fog'), val: r.gunningFog || 0, tip: _t('drTipGunningFog', 'Years of formal education needed to understand the text on first reading, weighted by 3+ syllable words.') },
      { name: _t('drMattrScore', 'MATTR (Lexical Div.)'), val: lex.mattr || 0, tip: _t('drTipMattr', 'Moving-Average Type-Token Ratio (500-word window). Measures vocabulary richness independent of text length (0-1).') },
      { name: _t('drHapaxPct', 'Hapax Legomena'), val: (lex.hapaxRatio || 0) + '%', tip: _t('drTipHapax', 'Percentage of unique words that appear only once in the entire text. Higher = more varied or specialized diction.') },
      { name: _t('drDialoguePct', 'Dialogue Ratio'), val: (syn.dialogueRatio || 0) + '%', tip: _t('drTipDialogue', 'Estimated share of text inside quotation marks or dialogue dashes vs. narrative prose.') },
      { name: _t('drAvgSentLen', 'Avg Sentence (words)'), val: (r.avgSentenceLength || 0) + ' (sigma ' + (syn.stdDevSentenceLength || 0) + ')', tip: _t('drTipAvgSent', 'Mean words per sentence and standard deviation (sigma). High sigma indicates strong rhythmic variety.') }
    ];

    const tipTheme = _t('drTipSemanticFields', 'Hits across curated literary word fields and normalized rate per 10,000 words.');
    const tipPmi = _t('drTipPmi', 'Pointwise Mutual Information: measures how strongly two words attract each other compared to chance.');
    const tipG2 = _t('drTipG2', 'Dunning Log-Likelihood (G2): statistical significance of the collocation across the corpus.');
    const tipFreq = _t('drTipFreq', 'Total number of times the phrase appears in the text.');

    let content = '';
    if (ext === 'md') {
      content = '# Distant Reading Report: ' + title + '\n\n' +
        '## Stylistics & Readability\n' +
        metricRows.map(m => '- **' + m.name + '**: ' + m.val + ' — _' + m.tip + '_').join('\n') + '\n\n' +
        '## Top Themes\n' +
        '> ' + tipTheme + '\n\n' +
        ((state.themes && state.themes.fields) || []).slice(0, 6).map(f => '- **' + f.label + '**: ' + f.hits + ' hits (' + f.per10k + ' per 10k words)').join('\n') + '\n\n' +
        '## Top Collocations\n' +
        '> Freq = ' + tipFreq + ' | PMI = ' + tipPmi + ' | G2 = ' + tipG2 + '\n\n' +
        ((state.collocations && state.collocations.bigrams) || []).slice(0, 12).map(b => '- **' + b.phrase + '** (Freq: ' + b.count + ', PMI: ' + b.pmi + ', G2: ' + b.g2 + ')').join('\n') +
        (state.aiSummaryText ? ('\n\n## Local AI Synthesis\n' + state.aiSummaryText) : '');
    } else {
      content = '<!DOCTYPE html><html lang="' + _esc(state.lang) + '"><head><meta charset="UTF-8"><title>' +
        _esc(title) + ' — Distant Reading</title><style>' +
        'body{font-family:Lexend,Segoe UI,Arial,sans-serif;background:#f5f5f0;color:#111;max-width:960px;margin:28px auto;padding:0 16px;}' +
        '.dr-rep-card{background:#fff;border:2px solid #333;border-radius:10px;box-shadow:4px 4px 0 #555;padding:18px;margin-bottom:16px;}' +
        '.dr-rep-table{width:100%;border-collapse:collapse;} .dr-rep-table th,.dr-rep-table td{border:1.5px solid #333;padding:7px 10px;text-align:left;vertical-align:top;}' +
        '.dr-rep-table th{background:#f0f0eb;} .dr-rep-explain{color:#444;font-size:0.86rem;}' +
        '.dr-tip{position:relative;cursor:help;border-bottom:1.5px dotted #555;}' +
        '.dr-tip:hover::after{content:attr(data-tip);position:absolute;left:0;bottom:calc(100% + 6px);background:#222;color:#fff;border:2px solid #111;border-radius:6px;box-shadow:3px 3px 0 #555;padding:7px 10px;font-size:0.78rem;line-height:1.4;width:max-content;max-width:280px;white-space:normal;z-index:99;pointer-events:none;}' +
        '</style></head><body>' +
        '<div class="dr-rep-card"><h1>Distant Reading Report: ' + _esc(title) + '</h1><p>Language: ' + _esc(state.lang.toUpperCase()) + '</p></div>' +
        '<div class="dr-rep-card"><h2>Stylistics &amp; Readability</h2><table class="dr-rep-table"><tr><th>Metric</th><th>Value</th><th>' + _esc(_t('drExplanationCol', 'Explanation')) + '</th></tr>' +
        metricRows.map(m => '<tr><td><span class="dr-tip" data-tip="' + _esc(m.tip) + '">' + _esc(m.name) + '</span></td><td><b>' + _esc(m.val) + '</b></td><td class="dr-rep-explain">' + _esc(m.tip) + '</td></tr>').join('') +
        '</table></div>' +
        '<div class="dr-rep-card"><h2><span class="dr-tip" data-tip="' + _esc(tipTheme) + '">Top Themes</span></h2><table class="dr-rep-table"><tr><th>Theme</th><th>Hits</th><th>Per 10k Words</th></tr>' +
        ((state.themes && state.themes.fields) || []).slice(0, 6).map(f => '<tr><td><span class="dr-tip" data-tip="' + _esc(tipTheme) + '">' + _esc(f.label) + '</span></td><td>' + f.hits + '</td><td>' + f.per10k + '</td></tr>').join('') +
        '</table></div>' +
        '<div class="dr-rep-card"><h2>Top Collocations</h2><table class="dr-rep-table"><tr><th>Phrase</th><th><span class="dr-tip" data-tip="' + _esc(tipFreq) + '">Freq</span></th><th><span class="dr-tip" data-tip="' + _esc(tipPmi) + '">PMI</span></th><th><span class="dr-tip" data-tip="' + _esc(tipG2) + '">G2</span></th></tr>' +
        ((state.collocations && state.collocations.bigrams) || []).slice(0, 12).map(b => '<tr><td><b>' + _esc(b.phrase) + '</b></td><td>' + b.count + '</td><td>' + b.pmi + '</td><td>' + b.g2 + '</td></tr>').join('') +
        '</table></div>' +
        (state.aiSummaryText ? ('<div class="dr-rep-card"><h2>Local AI Synthesis</h2><p>' + _esc(state.aiSummaryText) + '</p></div>') : '') +
        '</body></html>';
    }

    if (global.saveExportWithDestination) {
      return await global.saveExportWithDestination({
        filename,
        toolKey: 'distantReading',
        mimeType: ext === 'md' ? 'text/markdown;charset=utf-8' : 'text/html;charset=utf-8',
        allowDocEditor: true,
        filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
        buildContent: () => content
      });
    }
    if (global.Desktop && global.Desktop.isElectron() && typeof global.Desktop.saveToDisk === 'function') {
      const res = await global.Desktop.saveToDisk({
        title: 'Export Distant Reading Report',
        defaultPath: filename,
        filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
        content,
        encoding: 'utf8'
      });
      if (res && res.ok && typeof global.showExportSuccessPopup === 'function') {
        global.showExportSuccessPopup(res.path, filename);
      }
    } else {
      const blob = new Blob([content], { type: ext === 'md' ? 'text/markdown;charset=utf-8' : 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 100);
    }
  }

  function showExcerpts(edgeId) {
    const getEdgesFn = typeof global.conGetEdges === 'function' ? global.conGetEdges : () => [];
    const edge = getEdgesFn().find(e => e && e.id === edgeId);
    if (!edge || !Array.isArray(edge.excerpts) || edge.excerpts.length === 0) return;

    const overlay = document.getElementById('char-net-excerpts-overlay');
    const titleEl = document.getElementById('char-net-excerpts-title');
    const countEl = document.getElementById('char-net-excerpts-count');
    const listEl = document.getElementById('char-net-excerpts-list');

    const nameA = edge.charAName || 'Character A';
    const nameB = edge.charBName || 'Character B';
    if (titleEl) titleEl.textContent = nameA + ' / ' + nameB;
    if (countEl) {
      const tpl = _t('charNetExcerptCount', '{count} shared scene(s) found in novel text.');
      countEl.textContent = tpl.replace('{count}', edge.excerpts.length);
    }
    if (listEl && global.CharacterNetworkService) {
      listEl.innerHTML = '';
      const formatted = global.CharacterNetworkService.formatExcerpts(edge.excerpts, nameA, nameB);
      formatted.forEach(html => {
        const card = document.createElement('div');
        card.className = 'char-excerpt-card';
        card.innerHTML = html;
        listEl.appendChild(card);
      });
    }
    if (overlay) overlay.style.display = 'flex';
  }

  function closeExcerpts() {
    const overlay = document.getElementById('char-net-excerpts-overlay');
    if (overlay) overlay.style.display = 'none';
  }

  function openExcerptsFromActiveEdge() {
    if (global._conEdgeCtxId) {
      if (typeof global.conEdgeCtxClose === 'function') global.conEdgeCtxClose(false);
      showExcerpts(global._conEdgeCtxId);
    }
  }

  function _renderExamplesModal(title, countText, items) {
    const overlay = document.getElementById('char-net-excerpts-overlay');
    const titleEl = document.getElementById('char-net-excerpts-title');
    const countEl = document.getElementById('char-net-excerpts-count');
    const listEl = document.getElementById('char-net-excerpts-list');
    if (!overlay || !listEl) return;

    if (titleEl) titleEl.textContent = title;
    if (countEl) countEl.textContent = countText;
    listEl.innerHTML = '';

    if (!items || items.length === 0) {
      listEl.innerHTML = '<div class="dr-empty-hint">' + _t('drNoExamplesFound', 'No matching sentences found.') + '</div>';
    } else {
      items.forEach(item => {
        const card = document.createElement('div');
        card.className = 'char-excerpt-card';
        let html = _esc(item.sentence || '');
        (item.highlights || []).forEach(hw => {
          const clean = String(hw || '').trim();
          if (!clean) return;
          const escRe = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const bound = /^\w/.test(clean) && /\w$/.test(clean) ? ('\\b' + escRe + '\\b') : escRe;
          html = html.replace(new RegExp('(' + bound + ')', 'gi'), '<mark class="char-mark-a">$1</mark>');
        });
        if (item.meta) {
          html = '<div style="font-size:0.7rem;font-weight:800;color:#555;margin-bottom:3px;">' + _esc(item.meta) + '</div>' + html;
        }
        card.innerHTML = html;
        listEl.appendChild(card);
      });
    }
    overlay.style.display = 'flex';
  }

  function showThemeExamples(themeId) {
    if (!state.rawText || !global.DistantReadingThemes) return;
    const allThemes = [...global.DistantReadingThemes.getBuiltInThemes(state.lang), ...state.customThemes];
    const theme = allThemes.find(t => t.id === themeId);
    if (!theme) return;
    const lbl = theme.labelKey ? _t(theme.labelKey, theme.label) : theme.label;
    const matches = global.DistantReadingThemes.findThemeSentences(state.rawText, theme.terms, 30);
    const items = matches.map(m => ({
      sentence: m.sentence,
      highlights: m.matchedTerms,
      meta: m.matchedTerms.join(', ')
    }));
    const tpl = _t('drExamplesCount', '{count} example sentence(s) from text.');
    _renderExamplesModal(lbl, tpl.replace('{count}', String(items.length)), items);
  }

  function showStatExamples(category, label, param = {}) {
    if (!state.rawText || !global.DistantReadingStylistics) return;
    const items = global.DistantReadingStylistics.findStatExamples(state.rawText, category, { ...param, lang: state.lang }, 25);
    const tpl = _t('drExamplesCount', '{count} example sentence(s) from text.');
    _renderExamplesModal(label || 'Examples', tpl.replace('{count}', String(items.length)), items);
  }

  // ================================================================
  // TAB 5: PASSAGE EXPLORER (Direct & Implicit Thematic Links)
  // ================================================================

  function runPassages(queryOverride) {
    const input = document.getElementById('dr-passage-query-input');
    const ctxSel = document.getElementById('dr-passage-context-select');
    const query = typeof queryOverride === 'string' ? queryOverride : (input ? input.value : '');
    if (input && typeof queryOverride === 'string') input.value = queryOverride;
    state.passageQuery = String(query || '').trim();
    state.passageContextMode = ctxSel ? (ctxSel.value || 'window') : (state.passageContextMode || 'window');

    if (!state.rawText || !state.rawText.trim()) {
      _toast(_t('charNetNoBookError', 'Please select or load a novel first.'), true);
      return;
    }
    if (!state.passageQuery) {
      _toast(_t('drPassageNeedQuery', 'Enter a word or motif to search.'), true);
      return;
    }
    if (!global.DistantReadingThemes || typeof global.DistantReadingThemes.findWordAndThemePassages !== 'function') return;

    _syncFilterOptionsFromDom();
    state.passageResult = global.DistantReadingThemes.findWordAndThemePassages(state.rawText, state.passageQuery, {
      lang: state.lang,
      customThemes: state.customThemes,
      contextMode: state.passageContextMode,
      sections: state.sections,
      filterOptions: state.filterOptions,
      maxResults: 45
    });
    renderPassages();
  }

  function setPassageFilter(filterType) {
    state.passageFilter = filterType || 'all';
    const pills = document.querySelectorAll('#dr-passage-filter-pills [data-dr-passage-filter]');
    pills.forEach(p => {
      p.classList.toggle('active', p.getAttribute('data-dr-passage-filter') === state.passageFilter);
    });
    renderPassages();
  }

  function _highlightPassageHtml(text, directTerms, implicitTerms) {
    let html = _esc(text || '');
    const applyTerms = (terms, cls) => {
      (terms || []).forEach(t => {
        const clean = String(t || '').trim();
        if (!clean) return;
        const escRe = clean.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp('((?:^|[^a-zà-öø-ÿ0-9])' + escRe + '(?=$|[^a-zà-öø-ÿ0-9]))', 'gi');
        html = html.replace(re, m => {
          const lead = /^[a-zà-öø-ÿ0-9]/i.test(m[0]) ? '' : m[0];
          const core = lead ? m.slice(1) : m;
          return lead + '<mark class="' + cls + '">' + core + '</mark>';
        });
      });
    };
    applyTerms(implicitTerms, 'char-mark-b');
    applyTerms(directTerms, 'char-mark-a');
    return html;
  }

  function renderPassages() {
    const listEl = document.getElementById('dr-passage-results');
    const chipsEl = document.getElementById('dr-passage-related-chips');
    const res = state.passageResult;
    if (!listEl) return;

    if (!res) {
      listEl.innerHTML = '<div class="dr-empty-hint">' + _t('drPassageEmptyHint', 'Enter a word above to preview direct mentions and thematically linked passages.') + '</div>';
      if (chipsEl) chipsEl.innerHTML = '';
      return;
    }

    if (chipsEl) {
      const themeChips = (res.matchedThemes || []).map(th => {
        const lbl = th.labelKey ? _t(th.labelKey, th.label) : th.label;
        return '<span class="char-net-badge" style="border-left:4px solid ' + _esc(th.color || '#6abf8e') + ';">' + _esc(lbl) + '</span>';
      });
      const coocChips = (res.cooccurringWords || []).slice(0, 6).map(c =>
        '<button type="button" class="dr-chip-btn" data-dr-passage-chip="' + _esc(c.term) + '">' + _esc(c.term) + ' (' + c.count + ')</button>'
      );
      chipsEl.innerHTML = [...themeChips, ...coocChips].join('');
    }

    const allPassages = res.passages || [];
    const directCount = allPassages.filter(p => p.matchType === 'direct').length;
    const implicitCount = allPassages.length - directCount;

    const pills = document.querySelectorAll('#dr-passage-filter-pills [data-dr-passage-filter]');
    pills.forEach(p => {
      const ft = p.getAttribute('data-dr-passage-filter');
      p.classList.toggle('active', ft === state.passageFilter);
      if (ft === 'all') p.textContent = _t('drPassageFilterAll', 'All') + ' (' + allPassages.length + ')';
      else if (ft === 'direct') p.textContent = _t('drPassageFilterDirect', 'Direct') + ' (' + directCount + ')';
      else if (ft === 'implicit') p.textContent = _t('drPassageFilterImplicit', 'Implicit (Themes)') + ' (' + implicitCount + ')';
    });

    const filtered = allPassages.filter(p => {
      if (state.passageFilter === 'direct') return p.matchType === 'direct';
      if (state.passageFilter === 'implicit') return p.matchType !== 'direct';
      return true;
    });

    if (filtered.length === 0) {
      listEl.innerHTML = '<div class="dr-empty-hint">' + _t('drNoExamplesFound', 'No matching passages found.') + '</div>';
      return;
    }

    listEl.innerHTML = filtered.map(p => {
      const origIdx = allPassages.indexOf(p);
      let badgeCls = 'dr-badge-direct';
      let badgeText = _t('drPassageBadgeDirect', 'Direct');
      if (p.matchType === 'theme') {
        badgeCls = 'dr-badge-theme';
        const tNames = (p.themes || []).map(th => th.labelKey ? _t(th.labelKey, th.label) : th.label).join(', ');
        badgeText = _t('drPassageBadgeTheme', 'Theme') + (tNames ? ': ' + tNames : '');
      } else if (p.matchType === 'cooccurrence') {
        badgeCls = 'dr-badge-cooc';
        badgeText = _t('drPassageBadgeCooc', 'Related') + ': ' + (p.cooccurringTerms || []).slice(0, 3).join(', ');
      }
      const secHtml = p.sectionTitle ? ('<span class="char-net-badge">' + _esc(p.sectionTitle) + '</span>') : '';
      const bodyHtml = _highlightPassageHtml(p.text, p.directTerms, [...(p.themeTerms || []), ...(p.cooccurringTerms || [])]);
      return '<div class="dr-passage-card">' +
        '<div class="dr-passage-meta">' +
          '<div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">' +
            '<span class="char-net-badge ' + badgeCls + '">' + _esc(badgeText) + '</span>' +
            secHtml +
          '</div>' +
          '<button type="button" class="action-btn btn-grey btn-sm" data-dr-send-passage="' + origIdx + '" style="padding:2px 8px; font-size:0.72rem;">' +
            _t('drPassageAddNoteBtn', '+ Note') +
          '</button>' +
        '</div>' +
        '<div style="font-size:0.82rem; line-height:1.45; color:#222;">' + bodyHtml + '</div>' +
      '</div>';
    }).join('');
  }

  function sendSinglePassageToBoard(idx) {
    const res = state.passageResult;
    if (!res || !Array.isArray(res.passages) || !res.passages[idx]) return;
    if (typeof global.conAddNoteObject !== 'function') return;
    const p = res.passages[idx];
    const targetLoc = (document.getElementById('dr-projection-target') || {}).value || 'current';
    closeModal();
    _prepareBoardTarget(targetLoc);
    const { offsetX, offsetY } = _getTargetOrigin();
    const header = p.sectionTitle ? ('[' + p.sectionTitle + ']\n') : '';
    global.conAddNoteObject({
      text: header + p.text,
      x: offsetX + 60,
      y: offsetY + 60,
      bg: p.matchType === 'direct' ? '#fef9c3' : '#dcfce7',
      color: '#1e1e1e',
      fontSize: 13,
      width: 320,
      height: 130
    });
    if (typeof global.conMirrorBroadcastAll === 'function') global.conMirrorBroadcastAll();
    _toast(_t('drProjectedBoardToast', 'Projected onto Board.'), false);
  }

  function projectPassagesToBoard() {
    const res = state.passageResult;
    if (!res || !Array.isArray(res.passages) || res.passages.length === 0) {
      _toast(_t('drRunAnalysisFirst', 'Run the analysis first.'), true);
      return;
    }
    const targetLoc = (document.getElementById('dr-projection-target') || {}).value || 'new_page';
    closeModal();
    _prepareBoardTarget(targetLoc);

    const { offsetX, offsetY } = _getTargetOrigin();
    const addWordFn = global.conAddWordAt;
    const addNoteFn = global.conAddNoteObject;
    const addEdgeFn = global.conAddEdge;
    if (typeof addWordFn !== 'function' || typeof addNoteFn !== 'function') return;

    const hubId = addWordFn(res.query, offsetX + 360, offsetY + 60);
    const top = res.passages.slice(0, 6);
    top.forEach((p, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const nx = offsetX + 80 + col * 360;
      const ny = offsetY + 160 + row * 160;
      const prefix = p.sectionTitle ? ('[' + p.sectionTitle + '] ') : '';
      const noteObj = addNoteFn({
        text: prefix + p.text,
        x: nx,
        y: ny,
        bg: p.matchType === 'direct' ? '#fef9c3' : '#dcfce7',
        color: '#1e1e1e',
        fontSize: 12,
        width: 310,
        height: 120
      });
      if (noteObj && noteObj.nodeId && typeof addEdgeFn === 'function') {
        addEdgeFn(hubId, noteObj.nodeId, 'none', '#5b8fcc', null, 2);
      }
    });

    if (typeof global.conRedrawEdges === 'function') global.conRedrawEdges();
    if (typeof global.conMirrorBroadcastAll === 'function') global.conMirrorBroadcastAll();
    _toast(_t('drProjectedBoardToast', 'Projected onto Board.'), false);
  }

  // ================================================================
  // TAB 6: COMPARE BOOKS
  // ================================================================

  async function onCompareBookBChange() {
    const sel = document.getElementById('dr-compare-book-b-select');
    if (!sel || !sel.value) {
      state.compareTextB = '';
      state.compareBookBLabel = '';
      return;
    }
    if (sel.value === '__loaded_search_book__') {
      state.compareTextB = typeof global.searchBookText === 'string' ? global.searchBookText : '';
      state.compareBookBLabel = 'Current Book';
      return;
    }
    const availableBooks = Array.isArray(global.searchAvailableBooks) ? global.searchAvailableBooks : [];
    const match = availableBooks.find(b => b.id === sel.value || b.path === sel.value);
    if (!match) return;
    try {
      const target = match.target || (match.path.startsWith('books/') ? 'data' : 'customBooks');
      const text = await global.searchReadShortcutBook(match.path, target);
      if (!text) throw new Error('File produced no readable text.');
      state.compareTextB = text;
      state.compareBookBLabel = match.label || match.fileName;
      _toast((state.compareBookBLabel || 'Book B') + ' ready for comparison.', false);
    } catch (err) {
      _toast(err && err.message ? err.message : 'Failed to read comparison book', true);
    }
  }

  function handleCompareFileBUpload(fileInput) {
    const file = fileInput && fileInput.files && fileInput.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      state.compareTextB = String(reader.result || '');
      state.compareBookBLabel = file.name;
      _toast(file.name + ' loaded as Book B.', false);
    };
    reader.readAsText(file);
  }

  async function runComparison() {
    if (!state.rawText || !state.rawText.trim()) {
      _toast(_t('charNetNoBookError', 'Please select or load a novel first.'), true);
      return;
    }
    if (!state.compareTextB || !state.compareTextB.trim()) {
      _toast(_t('drCompareNeedBookB', 'Select or upload Book B to compare.'), true);
      return;
    }
    if (!global.DistantReadingCompare) return;
    _syncFilterOptionsFromDom();
    _setProgress(35, true);
    try {
      const res = await global.DistantReadingCompare.compareTexts(state.rawText, state.compareTextB, {
        customThemes: state.customThemes,
        lang: state.lang,
        commonWordTier: state.filterOptions.commonWordTier,
        inflectionMode: state.filterOptions.inflectionMode,
        excludeStartsWith: state.filterOptions.excludeStartsWith,
        excludeEndsWith: state.filterOptions.excludeEndsWith,
        excludeRules: state.filterOptions.excludeRules,
        maxPercentage: state.filterOptions.maxPercentage
      });
      state.compareResult = res;
      renderComparison(res);
    } finally {
      _setProgress(0, false);
    }
  }

  function renderComparison(res) {
    const wrap = document.getElementById('dr-compare-results');
    const tbody = document.getElementById('dr-compare-stylistics-tbody');
    const arcEl = document.getElementById('dr-compare-arc-svg');
    const vocabSumEl = document.getElementById('dr-compare-vocab-summary');
    const distEl = document.getElementById('dr-compare-distinctive');
    const themesEl = document.getElementById('dr-compare-themes-list');
    if (!wrap || !res) return;

    wrap.style.display = 'flex';
    const nameA = state.bookLabel || 'Book A';
    const nameB = state.compareBookBLabel || 'Book B';
    const thA = document.getElementById('dr-cmp-th-a');
    const thB = document.getElementById('dr-cmp-th-b');
    if (thA) thA.textContent = nameA.slice(0, 18);
    if (thB) thB.textContent = nameB.slice(0, 18);

    const sA = res.stylisticsA;
    const sB = res.stylisticsB;
    const rows = [
      { label: _t('drWordsLabel', 'Words'), a: sA.readability.wordCount, b: sB.readability.wordCount, dec: 0 },
      { label: _t('drKincaidGrade', 'Flesch-Kincaid Grade'), a: sA.readability.fleschKincaidGrade, b: sB.readability.fleschKincaidGrade, dec: 1 },
      { label: _t('drFleschEase', 'Flesch Reading Ease'), a: sA.readability.fleschReadingEase, b: sB.readability.fleschReadingEase, dec: 1 },
      { label: _t('drLixScore', 'LIX (Multi-Lang)'), a: sA.readability.lix, b: sB.readability.lix, dec: 1 },
      { label: _t('drGunningFog', 'Gunning Fog'), a: sA.readability.gunningFog, b: sB.readability.gunningFog, dec: 1 },
      { label: _t('drMattrScore', 'MATTR (Lexical Div.)'), a: sA.lexical.mattr, b: sB.lexical.mattr, dec: 3 },
      { label: _t('drHapaxPct', 'Hapax Legomena %'), a: sA.lexical.hapaxRatio, b: sB.lexical.hapaxRatio, dec: 1 },
      { label: _t('drDialoguePct', 'Dialogue Ratio %'), a: sA.syntax.dialogueRatio, b: sB.syntax.dialogueRatio, dec: 1 },
      { label: _t('drAvgSentLen', 'Avg Sentence (words)'), a: sA.readability.avgSentenceLength, b: sB.readability.avgSentenceLength, dec: 1 }
    ];

    if (tbody) {
      tbody.innerHTML = rows.map(r => {
        const diff = r.b - r.a;
        const factor = Math.pow(10, r.dec);
        const dFmt = Math.round(diff * factor) / factor;
        const sign = dFmt > 0 ? '+' : '';
        const cls = dFmt > 0 ? 'dr-cmp-delta-pos' : (dFmt < 0 ? 'dr-cmp-delta-neg' : '');
        return '<tr><td><b>' + _esc(r.label) + '</b></td>' +
          '<td style="text-align:center;">' + _esc(r.a) + '</td>' +
          '<td style="text-align:center;">' + _esc(r.b) + '</td>' +
          '<td style="text-align:center;" class="' + cls + '">' + sign + dFmt + '</td></tr>';
      }).join('');
    }

    if (arcEl) {
      const aA = res.arcA || [];
      const aB = res.arcB || [];
      if (aA.length < 2 || aB.length < 2) {
        arcEl.innerHTML = '<div class="dr-empty-hint">' + _t('drNotEnoughSegments', 'Text too short for dual arc.') + '</div>';
      } else {
        const w = 380, h = 120, midY = h / 2, pad = 16;
        const maxAbs = Math.max(5, ...aA.map(x => Math.abs(x.netValence)), ...aB.map(x => Math.abs(x.netValence)));
        const toPts = arr => arr.map((a, i) => {
          const x = Math.round(pad + (i / (arr.length - 1)) * (w - pad * 2));
          const y = Math.round(midY - (a.netValence / maxAbs) * (midY - pad));
          return x + ',' + y;
        }).join(' ');
        arcEl.innerHTML = `<svg viewBox="0 0 ${w} ${h}" class="dr-svg-chart">` +
          `<line x1="${pad}" y1="${midY}" x2="${w - pad}" y2="${midY}" stroke="#bbb" stroke-dasharray="3 3" />` +
          `<polyline fill="none" stroke="#5b8fcc" stroke-width="2.5" points="${toPts(aA)}" />` +
          `<polyline fill="none" stroke="#c96b6b" stroke-width="2.5" stroke-dasharray="5 3" points="${toPts(aB)}" /></svg>`;
      }
    }

    if (vocabSumEl) {
      vocabSumEl.textContent = _t('drCompareJaccardLabel', 'Vocabulary Overlap (Jaccard):') + ' ' +
        res.vocab.jaccardPct + '% (' + res.vocab.sharedVocabCount + ' ' + _t('drCompareSharedWords', 'shared content words') + ')';
    }

    if (distEl) {
      const chipsA = (res.vocab.distinctiveA || []).slice(0, 8).map(d => '<span class="dr-chip-btn">' + _esc(d.term) + '</span>').join('');
      const chipsB = (res.vocab.distinctiveB || []).slice(0, 8).map(d => '<span class="dr-chip-btn">' + _esc(d.term) + '</span>').join('');
      distEl.innerHTML =
        '<div><div style="font-size:0.72rem; font-weight:800; color:#5b8fcc; margin-bottom:4px;">' + _esc(nameA) + '</div><div class="dr-chip-wrap">' + (chipsA || '--') + '</div></div>' +
        '<div><div style="font-size:0.72rem; font-weight:800; color:#c96b6b; margin-bottom:4px;">' + _esc(nameB) + '</div><div class="dr-chip-wrap">' + (chipsB || '--') + '</div></div>';
    }

    if (themesEl) {
      themesEl.innerHTML = (res.themeComparison || []).map(t => {
        const lbl = t.labelKey ? _t(t.labelKey, t.label) : t.label;
        const sign = t.delta > 0 ? '+' : '';
        return '<div class="dr-kpi-card" style="padding:8px 10px;">' +
          '<div class="dr-kpi-label">' + _esc(lbl) + '</div>' +
          '<div style="font-size:0.82rem; font-weight:800; margin-top:3px;">A: ' + t.per10kA + ' | B: ' + t.per10kB + ' <span style="color:#555;">(' + sign + t.delta + ')</span></div>' +
        '</div>';
      }).join('');
    }
  }

  function projectComparisonToBoard() {
    if (!state.compareResult) {
      _toast(_t('drRunAnalysisFirst', 'Run the comparison first.'), true);
      return;
    }
    const targetLoc = (document.getElementById('dr-projection-target') || {}).value || 'current';
    closeModal();
    _prepareBoardTarget(targetLoc);

    const res = state.compareResult;
    const sA = res.stylisticsA;
    const sB = res.stylisticsB;
    const { offsetX, offsetY } = _getTargetOrigin();

    if (typeof global.conAddTableFromData === 'function') {
      global.conAddTableFromData({
        x: offsetX + 40,
        y: offsetY + 40,
        rows: [
          [_t('drMetricCol', 'Metric'), state.bookLabel || 'Book A', state.compareBookBLabel || 'Book B'],
          ['Flesch-Kincaid Grade', String(sA.readability.fleschKincaidGrade), String(sB.readability.fleschKincaidGrade)],
          ['LIX (Multi-Lang)', String(sA.readability.lix), String(sB.readability.lix)],
          ['MATTR (Lexical Div.)', String(sA.lexical.mattr), String(sB.lexical.mattr)],
          ['Dialogue Ratio %', sA.syntax.dialogueRatio + '%', sB.syntax.dialogueRatio + '%'],
          ['Vocab Overlap (Jaccard)', res.vocab.jaccardPct + '%', res.vocab.sharedVocabCount + ' words']
        ]
      });
      _toast(_t('drProjectedBoardToast', 'Comparison table projected onto Board.'), false);
    }
  }

  function onFilterChange(partial) {
    _syncFilterOptionsFromDom();
    if (partial && typeof partial === 'object') {
      Object.assign(state.filterOptions, partial);
    }
    _resetCachedAnalyses();
    if (state.rawText && state.rawText.trim()) {
      if (state.activeTab === 'themes') runThemes();
      else if (state.activeTab === 'collocations') runCollocations();
      else if (state.activeTab === 'compare' && state.compareTextB) runComparison();
    }
  }

  function applyFilters() {
    _syncFilterOptionsFromDom();
    _resetCachedAnalyses();
    if (state.rawText && state.rawText.trim()) {
      runActiveTabAnalysis();
    }
  }

  function resetFilters() {
    const tierEl = document.getElementById('dr-filter-tier');
    const inflectEl = document.getElementById('dr-filter-inflect');
    const startsEl = document.getElementById('dr-filter-starts');
    const endsEl = document.getElementById('dr-filter-ends');
    const rulesEl = document.getElementById('dr-filter-rules');
    const maxPctEl = document.getElementById('dr-filter-maxpct');

    if (tierEl) tierEl.value = 'basic';
    if (inflectEl) inflectEl.value = 'off';
    if (startsEl) startsEl.value = '';
    if (endsEl) endsEl.value = '';
    if (rulesEl) rulesEl.value = '';
    if (maxPctEl) maxPctEl.value = '0';

    applyFilters();
  }

  function onLangChange(langVal) {
    state.langOverride = langVal || 'auto';
    _resetCachedAnalyses();
    _updateCorpusStats();
    if (state.rawText && state.rawText.trim()) {
      runActiveTabAnalysis();
    }
  }

  const DistantReadingUI = {
    openModal,
    closeModal,
    setActiveTab,
    onBookChange,
    onLangChange,
    onFilterChange,
    applyFilters,
    resetFilters,
    runAllAnalyses,
    openPassageImporter,
    toggleScopeDrawer,
    toggleSectionIndex,
    selectAllSections,
    applySectionSelection,
    togglePasteDrawer,
    applyPastedText,
    loadBoardNotesAsText,
    handleFileUpload,
    scanCharacters,
    renderCharactersTable,
    mergeSelectedCharacters,
    toggleAllCharacters,
    addCustomCharacter,
    generateCharacterNetwork,
    runStylistics,
    projectStylisticsToBoard,
    runThemes,
    runAiThemesAndArc,
    addCustomTheme,
    projectThemesToBoard,
    runCollocations,
    runKwicSearch,
    projectCollocationsToBoard,
    runPassages,
    setPassageFilter,
    sendSinglePassageToBoard,
    projectPassagesToBoard,
    onCompareBookBChange,
    handleCompareFileBUpload,
    runComparison,
    projectComparisonToBoard,
    openAiReportPanel,
    runAiSummary,
    closeAiReport,
    exportAiReport,
    exportReport,
    showExcerpts,
    closeExcerpts,
    openExcerptsFromActiveEdge,
    showThemeExamples,
    showStatExamples
  };

  global.DistantReadingUI = DistantReadingUI;

  if (typeof document !== 'undefined') {
    document.addEventListener('click', function (ev) {
      const aiBtn = ev.target && ev.target.closest ? ev.target.closest('#dr-ai-themes-arc-btn') : null;
      if (aiBtn) runAiThemesAndArc();
    });
  }

  // Backward-compatible global aliases
  global.characterNetworkOpenModal = openModal;
  global.characterNetworkCloseModal = closeModal;
  global.characterNetworkOnBookChange = onBookChange;
  global.characterNetworkScanText = scanCharacters;
  global.characterNetworkRenderTable = renderCharactersTable;
  global.characterNetworkMergeSelected = mergeSelectedCharacters;
  global.characterNetworkToggleAll = toggleAllCharacters;
  global.characterNetworkAddCustomChar = addCustomCharacter;
  global.characterNetworkGenerate = generateCharacterNetwork;
  global.characterNetworkShowExcerpts = showExcerpts;
  global.characterNetworkCloseExcerpts = closeExcerpts;
  global.characterNetworkOpenExcerptsFromActiveEdge = openExcerptsFromActiveEdge;
})(typeof window !== 'undefined' ? window : globalThis);
