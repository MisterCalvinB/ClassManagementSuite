(function (root) {
  'use strict';

  function tr(key, fallback) {
    try {
      if (root.i18n && typeof root.i18n.t === 'function') {
        var v = root.i18n.t(key);
        if (v && v !== key) return v;
      }
      if (typeof root.t === 'function') {
        var v2 = root.t(key);
        if (v2 && v2 !== key) return v2;
      }
    } catch (_) {}
    return fallback !== undefined ? fallback : key;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  var PREFS_STORAGE_KEY = 'cmt_doc_wb_wizard_prefs_v1';
  var PREF_KEYS = [
    'sourceLanguage', 'caseMode', 'inflectionMode', 'commonWordTier',
    'minLength', 'minOccurrences', 'maxOccurrences', 'maxPercentage',
    'minPercentile', 'maxPercentile', 'maxWords', 'excludeContractions',
    'flagProperNouns',
    'excludeWords', 'excludeRules', 'excludeChars', 'includeExample', 'maxExamples', 'sortBy'
  ];

  function loadSavedPrefs() {
    try {
      var raw = localStorage.getItem(PREFS_STORAGE_KEY);
      if (!raw) return {};
      var parsed = JSON.parse(raw);
      return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function savePrefs(state) {
    if (!state) return;
    try {
      var out = {};
      for (var i = 0; i < PREF_KEYS.length; i++) {
        var k = PREF_KEYS[i];
        if (state[k] !== undefined) out[k] = state[k];
      }
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(out));
    } catch (_) {}
  }

  function open(options) {
    var opts = options || {};
    if (!root.CmtWizard || !root.DocumentWordbankExtractor) {
      if (typeof root.showToast === 'function') {
        root.showToast(tr('docWbMissingDeps', 'Wizard dependencies not loaded.'), true);
      }
      return null;
    }

    var savedPrefs = loadSavedPrefs();
    var initialSort = savedPrefs.sortBy || 'frequency_desc';
    if (initialSort === 'ai_relevance' && !(root.DevFeatures && typeof root.DevFeatures.isEnabled === 'function' && root.DevFeatures.isEnabled('aiDocumentWordbank'))) {
      initialSort = 'frequency_desc';
    }
    var initialTier = savedPrefs.commonWordTier || 'basic';

    function normRelPath(p) {
      return String(p || '').replace(/\\/g, '/').replace(/^\/+/, '');
    }

    var initialFileName = opts.initialFileName ? String(opts.initialFileName) : '';
    var initialBaseName = initialFileName ? initialFileName.replace(/\.[^.]+$/, '') : '';
    var initialAppSource = opts.initialAppSource ? Object.assign({}, opts.initialAppSource, {
      relativePath: normRelPath(opts.initialAppSource.relativePath)
    }) : null;

    var initialState = {
      sourceType: initialAppSource ? 'app' : 'upload',
      file: null,
      fileName: initialFileName,
      ext: opts.initialExt ? String(opts.initialExt).toLowerCase() : (initialFileName ? (initialFileName.split('.').pop() || '').toLowerCase() : ''),
      rawText: opts.initialRawText ? String(opts.initialRawText) : '',
      extracting: false,
      extractError: '',
      detectedLangInfo: null,
      activePreset: '',
      appDocs: [],
      appDocsLoaded: false,
      appDocSearch: '',
      appSource: initialAppSource,
      linkToAppDoc: true,
      linkTargetKey: initialAppSource ? (initialAppSource.target + '::' + normRelPath(initialAppSource.relativePath)) : '',
      sourceLanguage: opts.sourceLanguage || savedPrefs.sourceLanguage || 'en',
      caseMode: savedPrefs.caseMode || 'lower',
      inflectionMode: savedPrefs.inflectionMode || 'off',
      commonWordTier: initialTier,
      minLength: typeof savedPrefs.minLength === 'number' ? savedPrefs.minLength : 2,
      minOccurrences: typeof savedPrefs.minOccurrences === 'number' ? savedPrefs.minOccurrences : 1,
      maxOccurrences: typeof savedPrefs.maxOccurrences === 'number' ? savedPrefs.maxOccurrences : 0,
      maxPercentage: typeof savedPrefs.maxPercentage === 'number' ? savedPrefs.maxPercentage : 0,
      minPercentile: typeof savedPrefs.minPercentile === 'number' ? savedPrefs.minPercentile : 0,
      maxPercentile: typeof savedPrefs.maxPercentile === 'number' ? savedPrefs.maxPercentile : 100,
      maxWords: typeof savedPrefs.maxWords === 'number' ? savedPrefs.maxWords : 0,
      excludeStopwords: initialTier !== 'none',
      excludeContractions: Boolean(savedPrefs.excludeContractions),
      flagProperNouns: Boolean(savedPrefs.flagProperNouns),
      properNounFilterOnly: false,
      selectedOnlyFilter: false,
      previewLimit: 250,
      tableSortCol: '',
      tableSortDir: 'desc',
      lastExcluded: null,
      excludeWords: typeof savedPrefs.excludeWords === 'string' ? savedPrefs.excludeWords : '',
      passageStart: '',
      passageEnd: '',
      excludeRules: typeof savedPrefs.excludeRules === 'string' ? savedPrefs.excludeRules : '',
      excludeChars: typeof savedPrefs.excludeChars === 'string' ? savedPrefs.excludeChars : '',
      excludeBankFile: '',
      excludeBankFiles: [],
      excludeBankWordsSet: null,
      existingFilesLoaded: false,
      includeExample: savedPrefs.includeExample !== undefined ? Boolean(savedPrefs.includeExample) : true,
      maxExamples: (typeof savedPrefs.maxExamples === 'number' && savedPrefs.maxExamples >= 1) ? Math.min(50, Math.round(savedPrefs.maxExamples)) : 1,
      sortBy: initialSort,
      theme: opts.initialTheme || initialBaseName || '',
      analysis: null,
      selectedKeys: null,
      deselectedKeys: new Set(),
      searchQuery: '',
      targetMode: opts.defaultTargetFile ? 'existing' : 'new',
      newFilename: opts.initialNewFilename || (initialBaseName ? (initialBaseName + '-wordbank') : ''),
      existingFilename: opts.defaultTargetFile || '',
      conflictMode: 'overwrite',
      existingFiles: [],
      aiPrompt: '',
      aiMode: opts.initialAiMode === 'discover' ? 'discover' : 'score',
      aiScores: null,
      aiFilterOnly: false,
      aiRunning: false,
      aiAbortController: null,
      aiStatusText: '',
      aiProgress: { done: 0, total: 0, matched: 0 },
      aiFoundWords: [],
      aiNotFoundWords: [],
      aiSuggestions: [],
      aiFollowup: ''
    };

    function isAiFeatureEnabled() {
      if (root.DevFeatures && typeof root.DevFeatures.isEnabled === 'function') {
        return root.DevFeatures.isEnabled('aiDocumentWordbank');
      }
      return false;
    }

    function getExportableEntries(state) {
      var entries = state.analysis ? state.analysis.entries : [];
      return entries.filter(function (e) {
        if (state.aiFilterOnly && state.aiScores && !state.aiScores[e.word]) return false;
        return state.selectedKeys && state.selectedKeys.has(e.word);
      });
    }

    function applyAiSort(entries, state) {
      if (!Array.isArray(entries) || !state.aiScores || state.sortBy !== 'ai_relevance') return;
      var scores = state.aiScores;
      entries.sort(function (a, b) {
        var sa = scores[a.word] || 0;
        var sb = scores[b.word] || 0;
        if (sb !== sa) return sb - sa;
        if (b.occurrences !== a.occurrences) return b.occurrences - a.occurrences;
        return a.word.localeCompare(b.word);
      });
    }

    function autoDetectDocLanguage(state) {
      if (!state || !state.rawText) return;
      if (!root.DocumentWordbankFilters || typeof root.DocumentWordbankFilters.detectLanguage !== 'function') return;
      var det = root.DocumentWordbankFilters.detectLanguage(state.rawText);
      state.detectedLangInfo = det;
      if (det && det.confidence >= 0.45 && det.lang) {
        state.sourceLanguage = det.lang;
      }
    }

    function recomputeAnalysis(state) {
      if (!state.rawText) {
        state.analysis = null;
        state.selectedKeys = null;
        state.aiSpellIssues = {};
        state.aiSpellFilterOnly = false;
        return;
      }
      state.aiSpellIssues = {};
      state.aiSpellFilterOnly = false;
      var res = root.DocumentWordbankExtractor.analyzeTextToWordbank(state.rawText, {
        passageStart: state.passageStart,
        passageEnd: state.passageEnd,
        sourceLanguage: state.sourceLanguage,
        caseMode: state.caseMode,
        inflectionMode: state.inflectionMode,
        commonWordTier: state.commonWordTier,
        minLength: state.minLength,
        minOccurrences: state.minOccurrences,
        maxOccurrences: state.maxOccurrences,
        maxPercentage: state.maxPercentage,
        minPercentile: state.minPercentile,
        maxPercentile: state.maxPercentile,
        maxWords: state.maxWords,
        excludeStopwords: state.commonWordTier !== 'none',
        excludeContractions: state.excludeContractions,
        flagProperNouns: Boolean(state.flagProperNouns),
        excludeWords: state.excludeWords,
        excludeRules: state.excludeRules,
        excludeChars: state.excludeChars,
        excludeExistingWordsSet: state.excludeBankWordsSet,
        includeExample: state.includeExample,
        maxExamples: state.maxExamples,
        sortBy: state.sortBy === 'ai_relevance' ? 'frequency_desc' : state.sortBy,
        theme: state.theme
      });
      applyAiSort(res.entries, state);
      state.analysis = res;
      if (!state.deselectedKeys) state.deselectedKeys = new Set();
      state.selectedKeys = new Set(
        res.entries
          .filter(function (e) { return !state.deselectedKeys.has(e.word); })
          .map(function (e) { return e.word; })
      );
    }

    if (initialState.rawText && initialState.rawText.trim()) {
      autoDetectDocLanguage(initialState);
      recomputeAnalysis(initialState);
    }

    return root.CmtWizard.open({
      id: 'doc-wordbank-wizard',
      title: tr('docWbWizTitle', 'Document to Wordbank Wizard'),
      icon: 'book.svg',
      width: '1160px',
      finishLabel: tr('docWbWizSaveBtn', 'Save Wordbank .js'),
      finishIcon: 'save.svg',
      initialState: initialState,
      steps: [
        {
          id: 'source',
          label: tr('docWbStepSource', 'Source File'),
          render: function (container, state, api) {
            var wrap = document.createElement('div');
            wrap.className = 'dwb-step-wrap';
            wrap.innerHTML =
              '<p class="dwb-lead">' + esc(tr('docWbStepSourceDesc', 'Upload an EPUB, PDF, TXT, or Markdown file to extract every word and compute frequency, percentage, and percentile.')) + '</p>' +
              '<div class="dwb-mode-toggle">' +
                '<button type="button" class="dwb-mode-btn' + (state.sourceType === 'upload' ? ' is-active' : '') + '" id="dwb-src-upload" data-hover-help="' + esc(tr('hhDocWbSrcUpload', 'Upload an EPUB, PDF, HTML, TXT, or Markdown file from your computer.')) + '">' + esc(tr('docWbSrcUpload', 'Upload File')) + '</button>' +
                '<button type="button" class="dwb-mode-btn' + (state.sourceType === 'app' ? ' is-active' : '') + '" id="dwb-src-app" data-hover-help="' + esc(tr('hhDocWbSrcApp', 'Pick an existing book or document from your App Library (custom-data/books or Document Editor).')) + '">' + esc(tr('docWbSrcAppLib', 'App Library (Books & Docs)')) + '</button>' +
              '</div>' +
              '<div id="dwb-panel-upload" style="' + (state.sourceType === 'upload' ? '' : 'display:none') + '">' +
                '<div class="dwb-dropzone" id="dwb-dropzone">' +
                  '<div class="dwb-drop-icon">' + api.iconHtml('upload.svg', 'dwb-icon-lg') + '</div>' +
                  '<div class="dwb-drop-title">' + esc(tr('docWbDropTitle', 'Drop .epub, .pdf, .txt, or .md file here')) + '</div>' +
                  '<button type="button" class="btn btn-primary btn-sm" id="dwb-browse-btn" data-hover-help="' + esc(tr('hhDocWbBrowseBtn', 'Open your file browser to pick an EPUB, PDF, HTML, TXT, or Markdown document.')) + '">' + esc(tr('importStep2Browse', 'Browse')) + '</button>' +
                  '<div class="dwb-drop-sub">' + esc(tr('docWbSupports', 'Supports EPUB, PDF, TXT, MD')) + '</div>' +
                '</div>' +
                '<input type="file" id="dwb-file-input" accept=".epub,.pdf,.html,.htm,.xhtml,.txt,.md,.markdown" style="display:none" />' +
              '</div>' +
              '<div id="dwb-panel-app" class="dwb-lib-wrap" style="' + (state.sourceType === 'app' ? '' : 'display:none') + '">' +
                '<input type="text" id="dwb-app-search" class="dwb-search-input" placeholder="' + esc(tr('docWbAppLibSearch', 'Search books in custom-data/books & Document Editor...')) + '" value="' + esc(state.appDocSearch) + '" data-hover-help="' + esc(tr('hhDocWbAppSearch', 'Filter books and documents in your App Library by title or path.')) + '" />' +
                '<div class="dwb-lib-list" id="dwb-app-list"></div>' +
              '</div>' +
              '<div id="dwb-source-status" class="dwb-status-box" style="display:none;"></div>';
            container.appendChild(wrap);

            var btnSrcUpload = wrap.querySelector('#dwb-src-upload');
            var btnSrcApp = wrap.querySelector('#dwb-src-app');
            var panelUpload = wrap.querySelector('#dwb-panel-upload');
            var panelApp = wrap.querySelector('#dwb-panel-app');
            var appSearchEl = wrap.querySelector('#dwb-app-search');
            var appListEl = wrap.querySelector('#dwb-app-list');
            var dropzone = wrap.querySelector('#dwb-dropzone');
            var fileInput = wrap.querySelector('#dwb-file-input');
            var browseBtn = wrap.querySelector('#dwb-browse-btn');
            var statusBox = wrap.querySelector('#dwb-source-status');

            function updateStatusUI() {
              if (state.extracting) {
                statusBox.style.display = 'block';
                statusBox.innerHTML = '<div class="dwb-loading">' + esc(tr('docWbExtracting', 'Extracting text from document...')) + '</div>';
                api.setNextEnabled(false);
                return;
              }
              if (state.extractError) {
                statusBox.style.display = 'block';
                statusBox.innerHTML = '<div class="dwb-err">' + esc(state.extractError) + '</div>';
                api.setNextEnabled(false);
                return;
              }
              if (state.rawText) {
                var approxWords = state.rawText.trim() ? state.rawText.trim().split(/\s+/).length : 0;
                var excerpt = state.rawText.trim().slice(0, 320) + (state.rawText.length > 320 ? '...' : '');
                statusBox.style.display = 'block';
                statusBox.innerHTML =
                  '<div class="dwb-file-pill">' +
                    '<strong>' + esc(state.fileName) + '</strong>' +
                    '<span class="dwb-badge">.' + esc(state.ext.toUpperCase()) + '</span>' +
                    '<span class="dwb-badge">' + approxWords.toLocaleString() + ' ' + esc(tr('docWbWordsUnit', 'words')) + '</span>' +
                  '</div>' +
                  '<div class="dwb-excerpt">' + esc(excerpt) + '</div>';
                api.setNextEnabled(true);
              } else {
                statusBox.style.display = 'none';
                api.setNextEnabled(false);
              }
            }

            async function handleSelectedFile(file) {
              if (!file) return;
              state.file = file;
              state.appSource = null;
              state.fileName = file.name;
              state.ext = (file.name.split('.').pop() || '').toLowerCase();
              state.extracting = true;
              state.extractError = '';
              state.rawText = '';
              state.deselectedKeys = new Set();
              if (!state.newFilename) {
                state.newFilename = file.name.replace(/\.[^.]+$/, '') + '-wordbank';
              }
              if (!state.theme) {
                state.theme = file.name.replace(/\.[^.]+$/, '');
              }
              updateStatusUI();

              try {
                var res = await root.DocumentWordbankExtractor.extractRawTextFromFile(file);
                state.rawText = res.text || '';
                if (!state.rawText.trim()) {
                  state.extractError = tr('docWbNoTextFound', 'No readable text was found in this file.');
                } else {
                  autoDetectDocLanguage(state);
                  recomputeAnalysis(state);
                }
              } catch (err) {
                state.extractError = (err && err.message) ? err.message : String(err);
              } finally {
                state.extracting = false;
                updateStatusUI();
              }
            }

            async function handleSelectedAppDoc(docItem) {
              if (!docItem) return;
              state.file = null;
              state.appSource = docItem;
              state.linkTargetKey = docItem.target + '::' + docItem.relativePath;
              state.linkToAppDoc = true;
              state.fileName = docItem.name;
              state.ext = docItem.ext;
              state.extracting = true;
              state.extractError = '';
              state.rawText = '';
              state.deselectedKeys = new Set();
              if (!state.newFilename) {
                state.newFilename = docItem.name.replace(/\.[^.]+$/, '') + '-wordbank';
              }
              if (!state.theme) {
                state.theme = docItem.name.replace(/\.[^.]+$/, '');
              }
              renderAppDocsList();
              updateStatusUI();

              try {
                var res = await root.DocumentWordbankExtractor.extractRawTextFromAppTarget(docItem.target, docItem.relativePath);
                state.rawText = res.text || '';
                if (!state.rawText.trim()) {
                  state.extractError = tr('docWbNoTextFound', 'No readable text was found in this file.');
                } else {
                  autoDetectDocLanguage(state);
                  recomputeAnalysis(state);
                }
              } catch (err) {
                state.extractError = (err && err.message) ? err.message : String(err);
              } finally {
                state.extracting = false;
                updateStatusUI();
              }
            }

            function renderAppDocsList() {
              if (!state.appDocsLoaded) {
                appListEl.innerHTML = '<div class="dwb-hint">' + esc(tr('loading', 'Loading...')) + '</div>';
                return;
              }
              var q = (state.appDocSearch || '').trim().toLowerCase();
              var filtered = q ? state.appDocs.filter(function (d) {
                return d.relativePath.toLowerCase().indexOf(q) !== -1 || d.sourceLabel.toLowerCase().indexOf(q) !== -1;
              }) : state.appDocs;
              if (!filtered.length) {
                appListEl.innerHTML = '<div class="dwb-hint">' + esc(tr('docWbAppLibEmpty', 'No supported documents found in custom-data/books or Document Editor.')) + '</div>';
                return;
              }
              appListEl.innerHTML = '';
              var selectedEl = null;
              filtered.forEach(function (item) {
                var btn = document.createElement('button');
                btn.type = 'button';
                var isSel = state.appSource &&
                  state.appSource.target === item.target &&
                  normRelPath(state.appSource.relativePath) === normRelPath(item.relativePath);
                btn.className = 'dwb-lib-item' + (isSel ? ' is-selected' : '');
                var badgeLabel = item.target === 'customBooks' ? tr('docWbBadgeBooks', 'Books') : tr('docWbBadgeDocs', 'Docs');
                btn.innerHTML = '<span>' + esc(item.relativePath) + '</span><span class="dwb-lib-badge">' + esc(badgeLabel) + '</span>';
                btn.addEventListener('click', function () { handleSelectedAppDoc(item); });
                appListEl.appendChild(btn);
                if (isSel) selectedEl = btn;
              });
              if (selectedEl && typeof selectedEl.scrollIntoView === 'function') {
                try { selectedEl.scrollIntoView({ block: 'nearest' }); } catch (_) {}
              }
            }

            function loadAppDocsIfNeeded() {
              if (state.appDocsLoaded) {
                renderAppDocsList();
                return;
              }
              renderAppDocsList();
              root.DocumentWordbankExtractor.listAppDocumentSources().then(function (list) {
                state.appDocs = list || [];
                state.appDocsLoaded = true;
                renderAppDocsList();
              }).catch(function () {
                state.appDocs = [];
                state.appDocsLoaded = true;
                renderAppDocsList();
              });
            }

            function setSourceType(t) {
              state.sourceType = t;
              btnSrcUpload.classList.toggle('is-active', t === 'upload');
              btnSrcApp.classList.toggle('is-active', t === 'app');
              panelUpload.style.display = t === 'upload' ? '' : 'none';
              panelApp.style.display = t === 'app' ? '' : 'none';
              if (t === 'app') loadAppDocsIfNeeded();
            }

            btnSrcUpload.addEventListener('click', function () { setSourceType('upload'); });
            btnSrcApp.addEventListener('click', function () { setSourceType('app'); });
            appSearchEl.addEventListener('input', function () {
              state.appDocSearch = appSearchEl.value;
              renderAppDocsList();
            });
            if (state.sourceType === 'app') loadAppDocsIfNeeded();

            browseBtn.addEventListener('click', function (ev) {
              ev.stopPropagation();
              fileInput.click();
            });
            dropzone.addEventListener('click', function () { fileInput.click(); });
            dropzone.addEventListener('dragover', function (ev) {
              ev.preventDefault();
              dropzone.classList.add('is-dragover');
            });
            dropzone.addEventListener('dragleave', function () {
              dropzone.classList.remove('is-dragover');
            });
            dropzone.addEventListener('drop', function (ev) {
              ev.preventDefault();
              dropzone.classList.remove('is-dragover');
              if (ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files.length) {
                handleSelectedFile(ev.dataTransfer.files[0]);
              }
            });
            fileInput.addEventListener('change', function () {
              if (fileInput.files && fileInput.files.length) {
                handleSelectedFile(fileInput.files[0]);
                fileInput.value = '';
              }
            });

            updateStatusUI();
          },
          validate: function (state) {
            if (!state.rawText || !state.rawText.trim()) {
              return tr('docWbErrNoFile', 'Please select a valid EPUB, PDF, TXT, or Markdown file first.');
            }
            return true;
          }
        },
        {
          id: 'options',
          label: tr('docWbStepOptionsPreview', 'Options & Preview'),
          render: function (container, state, api) {
            if (!state.analysis) recomputeAnalysis(state);
            var wrap = document.createElement('div');
            wrap.className = 'dwb-step-wrap';
            wrap.innerHTML =
              '<div class="dwb-opt-preview-layout">' +
                '<div class="dwb-opt-col">' +
                  '<div class="dwb-opt-section dwb-presets-section">' +
                    '<div class="dwb-opt-section-title">' + esc(tr('docWbSecPresets', 'Quick Curation Presets')) + '</div>' +
                    '<div class="dwb-curation-presets" id="dwb-curation-presets">' +
                      '<button type="button" class="dwb-preset-chip" data-preset="novel">' + esc(tr('docWbPresetNovel', 'Novel / Reading')) + '</button>' +
                      '<button type="button" class="dwb-preset-chip" data-preset="content">' + esc(tr('docWbPresetContent', 'Key Content Words')) + '</button>' +
                      '<button type="button" class="dwb-preset-chip" data-preset="rare">' + esc(tr('docWbPresetRare', 'Rare / C1+')) + '</button>' +
                      '<button type="button" class="dwb-preset-chip" data-preset="raw">' + esc(tr('docWbPresetRaw', 'All Words (Raw)')) + '</button>' +
                    '</div>' +
                  '</div>' +
                  '<div class="dwb-opt-section">' +
                    '<div class="dwb-opt-section-title">' + esc(tr('docWbSecPassage', 'Passage Selection (Optional)')) + '</div>' +
                    '<div class="dwb-opt-grid">' +
                      '<div class="dwb-field">' +
                        '<label>' + esc(tr('docWbOptPassageStart', 'Passage Starts With')) + '</label>' +
                        '<input type="text" id="dwb-opt-passagestart" value="' + esc(state.passageStart) + '" placeholder="' + esc(tr('docWbOptPassageStartPh', 'e.g. Chapter 1')) + '" data-hover-help="' + esc(tr('hhDocWbPassageStart', 'Optional text marker where extraction should begin (e.g. Chapter 1).')) + '" />' +
                      '</div>' +
                      '<div class="dwb-field">' +
                        '<label>' + esc(tr('docWbOptPassageEnd', 'Passage Ends With')) + '</label>' +
                        '<input type="text" id="dwb-opt-passageend" value="' + esc(state.passageEnd) + '" placeholder="' + esc(tr('docWbOptPassageEndPh', 'e.g. Chapter 2')) + '" data-hover-help="' + esc(tr('hhDocWbPassageEnd', 'Optional text marker where extraction should stop.')) + '" />' +
                      '</div>' +
                    '</div>' +
                    '<div class="dwb-passage-status" id="dwb-passage-status"></div>' +
                  '</div>' +

                  '<div class="dwb-opt-section">' +
                    '<div class="dwb-opt-section-title">' + esc(tr('docWbSecLangMorph', 'Language & Inflections')) + '</div>' +
                    '<div class="dwb-opt-grid dwb-opt-grid-3">' +
                      '<div class="dwb-field">' +
                        '<label>' + esc(tr('importWbFieldSourceLang', 'Source Language')) + '</label>' +
                        '<select id="dwb-opt-lang" data-hover-help="' + esc(tr('hhDocWbLang', 'Language of the document, used for contraction handling, common-word lists, and inflection folding.')) + '">' +
                          '<option value="en">English (en)</option>' +
                          '<option value="fr">Français (fr)</option>' +
                          '<option value="de">Deutsch (de)</option>' +
                          '<option value="it">Italiano (it)</option>' +
                        '</select>' +
                      '</div>' +
                      '<div class="dwb-field">' +
                        '<label>' + esc(tr('docWbOptCase', 'Case Normalization')) + '</label>' +
                        '<select id="dwb-opt-case" data-hover-help="' + esc(tr('hhDocWbCase', 'Choose whether to merge capitalized and lowercase forms or keep them separate.')) + '">' +
                          '<option value="lower">' + esc(tr('docWbOptCaseLower', 'Lowercase (merge capitalized)')) + '</option>' +
                          '<option value="preserve">' + esc(tr('docWbOptCasePreserve', 'Preserve original casing')) + '</option>' +
                        '</select>' +
                      '</div>' +
                      '<div class="dwb-field">' +
                        '<label>' + esc(tr('docWbOptInflections', 'Plurals & Conjugated Verbs')) + '</label>' +
                        '<select id="dwb-opt-inflect" data-hover-help="' + esc(tr('hhDocWbInflect', 'Merge inflected forms into their base word or drop them completely.')) + '">' +
                          '<option value="off">' + esc(tr('docWbInflectOff', 'Keep all forms')) + '</option>' +
                          '<option value="fold">' + esc(tr('docWbInflectFold', 'Merge into base form')) + '</option>' +
                          '<option value="filter">' + esc(tr('docWbInflectFilter', 'Drop inflected forms')) + '</option>' +
                        '</select>' +
                      '</div>' +
                    '</div>' +
                  '</div>' +

                  '<div class="dwb-opt-section">' +
                    '<div class="dwb-opt-section-title">' + esc(tr('docWbSecCommonRules', 'Common Words & Exclusion Rules')) + '</div>' +
                    '<div class="dwb-opt-grid">' +
                      '<div class="dwb-field">' +
                        '<label>' + esc(tr('docWbOptCommonTier', 'Preexisting Common-Word List')) + '</label>' +
                        '<select id="dwb-opt-tier" data-hover-help="' + esc(tr('hhDocWbTier', 'Filter out high-frequency stopwords and common everyday vocabulary.')) + '">' +
                          '<option value="none">' + esc(tr('docWbTierNone', 'None (keep all)')) + '</option>' +
                          '<option value="basic">' + esc(tr('docWbTierBasic', 'Basic stopwords (~100)')) + '</option>' +
                          '<option value="common">' + esc(tr('docWbTierCommon', 'Common words & verbs (~400)')) + '</option>' +
                          '<option value="extended">' + esc(tr('docWbTierExtended', 'Extended core vocabulary (~900)')) + '</option>' +
                        '</select>' +
                      '</div>' +
                      '<div class="dwb-field">' +
                        '<label>' + esc(tr('docWbOptExcludeBank', 'Exclude Words Already in Wordbank(s)')) + ' <span class="dwb-hint" id="dwb-excludebank-count"></span></label>' +
                        '<div class="dwb-multibank-list" id="dwb-opt-excludebank-list" data-hover-help="' + esc(tr('hhDocWbExcludeBank', 'Skip words that already exist in one or more chosen wordbank files.')) + '"></div>' +
                      '</div>' +
                      '<div class="dwb-field">' +
                        '<label>' + esc(tr('docWbOptExcludeWords', 'Exclude Specific Words')) + '</label>' +
                        '<input type="text" id="dwb-opt-excludewords" value="' + esc(state.excludeWords) + '" placeholder="' + esc(tr('docWbOptExcludeWordsPh', 'e.g. chapter, page, isbn')) + '" data-hover-help="' + esc(tr('hhDocWbExcludeWords', 'Comma-separated words to always exclude from extraction.')) + '" />' +
                      '</div>' +
                      '<div class="dwb-field">' +
                        '<label>' + esc(tr('docWbOptExcludeChars', 'Exclude Words Containing Characters')) + '</label>' +
                        '<input type="text" id="dwb-opt-excludechars" value="' + esc(state.excludeChars) + '" placeholder="' + esc(tr('docWbOptExcludeCharsPh', 'e.g. - _ ’')) + '" data-hover-help="' + esc(tr('hhDocWbExcludeChars', 'Drop any word containing one of these characters.')) + '" />' +
                      '</div>' +
                      '<div class="dwb-field dwb-col-span-2">' +
                        '<label>' + esc(tr('docWbOptExcludeRules', 'Exclude Pattern Rules (*suffix, prefix*, /regex/)')) + '</label>' +
                        '<input type="text" id="dwb-opt-excluderules" value="' + esc(state.excludeRules) + '" placeholder="' + esc(tr('docWbOptExcludeRulesPh', 'e.g. *ing, *ed, un*, /^tmp/i')) + '" data-hover-help="' + esc(tr('hhDocWbExcludeRules', 'Use *suffix, prefix*, or /regex/ patterns to exclude matching words.')) + '" />' +
                        '<div class="dwb-preset-chips" id="dwb-rule-presets"></div>' +
                      '</div>' +
                    '</div>' +
                  '</div>' +

                  '<div class="dwb-opt-section">' +
                    '<div class="dwb-opt-section-title">' + esc(tr('docWbSecFreqRange', 'Frequency, Range & Output')) + '</div>' +
                    '<div class="dwb-opt-grid dwb-opt-grid-3">' +
                      '<div class="dwb-field">' +
                        '<label>' + esc(tr('docWbOptMinLen', 'Minimum Word Length')) + '</label>' +
                        '<input type="number" id="dwb-opt-minlen" min="1" max="20" value="' + esc(state.minLength) + '" data-hover-help="' + esc(tr('hhDocWbMinLen', 'Ignore words shorter than this number of characters.')) + '" />' +
                      '</div>' +
                      '<div class="dwb-field">' +
                        '<label>' + esc(tr('docWbOptMinOcc', 'Minimum Occurrences')) + '</label>' +
                        '<input type="number" id="dwb-opt-minocc" min="1" max="1000" value="' + esc(state.minOccurrences) + '" data-hover-help="' + esc(tr('hhDocWbMinOcc', 'Only keep words that appear at least this many times in the document.')) + '" />' +
                      '</div>' +
                      '<div class="dwb-field">' +
                        '<label>' + esc(tr('docWbOptMaxOcc', 'Max Occurrences (0 = all)')) + '</label>' +
                        '<input type="number" id="dwb-opt-maxocc" min="0" max="100000" value="' + esc(state.maxOccurrences) + '" data-hover-help="' + esc(tr('hhDocWbMaxOcc', 'Exclude words that appear more than this many times (set to 0 for no upper limit).')) + '" />' +
                      '</div>' +
                      '<div class="dwb-field">' +
                        '<label>' + esc(tr('docWbOptMaxPct', 'Max Frequency % (0 = all)')) + '</label>' +
                        '<input type="number" id="dwb-opt-maxpct" min="0" max="100" step="0.1" value="' + esc(state.maxPercentage) + '" data-hover-help="' + esc(tr('hhDocWbMaxPct', 'Exclude words exceeding this percentage of total words (set to 0 for no limit).')) + '" />' +
                      '</div>' +
                      '<div class="dwb-field">' +
                        '<label>' + esc(tr('docWbOptMinPctl', 'Min Percentile (0–100)')) + '</label>' +
                        '<input type="number" id="dwb-opt-minpctl" min="0" max="100" step="1" value="' + esc(state.minPercentile) + '" data-hover-help="' + esc(tr('hhDocWbMinPctl', 'Keep only words at or above this frequency percentile (0-100).')) + '" />' +
                      '</div>' +
                      '<div class="dwb-field">' +
                        '<label>' + esc(tr('docWbOptMaxPctl', 'Max Percentile (0–100)')) + '</label>' +
                        '<input type="number" id="dwb-opt-maxpctl" min="0" max="100" step="1" value="' + esc(state.maxPercentile) + '" data-hover-help="' + esc(tr('hhDocWbMaxPctl', 'Keep only words at or below this frequency percentile (0-100).')) + '" />' +
                      '</div>' +
                      '<div class="dwb-field">' +
                        '<label>' + esc(tr('docWbOptMaxWords', 'Max Words (0 = all)')) + '</label>' +
                        '<input type="number" id="dwb-opt-maxwords" min="0" max="50000" value="' + esc(state.maxWords) + '" data-hover-help="' + esc(tr('hhDocWbMaxWords', 'Cap the total number of extracted words after sorting (set to 0 for all).')) + '" />' +
                      '</div>' +
                      '<div class="dwb-field">' +
                        '<label>' + esc(tr('docWbOptSort', 'Sort Order')) + '</label>' +
                        '<select id="dwb-opt-sort" data-hover-help="' + esc(tr('hhDocWbSort', 'Choose how extracted words are ordered in the preview and exported wordbank.')) + '">' +
                          '<option value="frequency_desc">' + esc(tr('docWbSortFreq', 'Most frequent first')) + '</option>' +
                          '<option value="keyness_desc">' + esc(tr('docWbSortKeyness', 'Meaningfulness (Keyness)')) + '</option>' +
                          '<option value="alpha_asc">' + esc(tr('docWbSortAlpha', 'Alphabetical (A-Z)')) + '</option>' +
                          '<option value="appearance">' + esc(tr('docWbSortAppear', 'Order of appearance')) + '</option>' +
                          '<option value="ai_relevance" data-dev-feature="aiDocumentWordbank">' + esc(tr('docWbSortAiRelevance', 'AI Relevance (highest first)')) + '</option>' +
                        '</select>' +
                      '</div>' +
                      '<div class="dwb-field">' +
                        '<label>' + esc(tr('docWbOptTheme', 'Theme / Source Tag')) + '</label>' +
                        '<input type="text" id="dwb-opt-theme" value="' + esc(state.theme) + '" placeholder="e.g. Chapter 1, Novel..." data-hover-help="' + esc(tr('hhDocWbTheme', 'Optional topic or chapter tag saved into each word\'s theme/source field.')) + '" />' +
                      '</div>' +
                    '</div>' +
                  '</div>' +

                  '<div class="dwb-checks-row">' +
                    '<label class="dwb-check-lbl" data-hover-help="' + esc(tr('hhDocWbExcludeContractions', 'Skip common contractions and elisions such as don\'t, it\'s, or l\'.')) + '"><input type="checkbox" id="dwb-opt-contractions"' + (state.excludeContractions ? ' checked' : '') + ' /> ' + esc(tr('docWbOptExcludeContractions', 'Exclude contractions (don\'t, it\'s, l\'...)')) + '</label>' +
                    '<label class="dwb-check-lbl" data-hover-help="' + esc(tr('hhDocWbFlagProperNouns', 'Flag words that appear capitalised mid-sentence (not at the start of a sentence) as possible proper names.')) + '"><input type="checkbox" id="dwb-opt-propernouns"' + (state.flagProperNouns ? ' checked' : '') + ' /> ' + esc(tr('docWbOptFlagProperNouns', 'Flag proper nouns (mid-sentence caps)')) + '</label>' +
                    '<div class="dwb-ex-opt-group">' +
                      '<label class="dwb-check-lbl" data-hover-help="' + esc(tr('hhDocWbIncludeExample', 'Extract a real sentence from the document as an example for each word.')) + '"><input type="checkbox" id="dwb-opt-ex"' + (state.includeExample ? ' checked' : '') + ' /> ' + esc(tr('docWbOptExample', 'Include example sentence from text')) + '</label>' +
                      '<label class="dwb-inline-num-lbl" data-hover-help="' + esc(tr('hhDocWbMaxExamples', 'Maximum number of distinct example sentences extracted per word when a word appears multiple times.')) + '">' +
                        '<span>' + esc(tr('docWbOptMaxExamples', 'Max / word')) + '</span>' +
                        '<input type="number" id="dwb-opt-maxex" min="1" max="50" value="' + esc(state.maxExamples) + '"' + (state.includeExample ? '' : ' disabled') + ' />' +
                      '</label>' +
                    '</div>' +
                    '<div class="dwb-inline-warn" id="dwb-opt-maxex-warn"' + (state.includeExample && state.maxExamples > 5 ? '' : ' hidden') + '>' +
                      esc(tr('docWbWarnMaxExamples', 'Warning: more than 5 examples per word will inflate the database.')) +
                    '</div>' +
                  '</div>' +
                '</div>' +

                '<div class="dwb-preview-col">' +
                  '<div class="dwb-stats-bar">' +
                    '<div class="dwb-stat"><span class="dwb-stat-val" id="dwb-stat-tokens">0</span><span class="dwb-stat-lbl">' + esc(tr('docWbStatTokens', 'Total Words')) + '</span></div>' +
                    '<div class="dwb-stat"><span class="dwb-stat-val" id="dwb-stat-unique">0</span><span class="dwb-stat-lbl">' + esc(tr('docWbStatUnique', 'Unique Words')) + '</span></div>' +
                    '<div class="dwb-stat"><span class="dwb-stat-val" id="dwb-stat-filtered">0</span><span class="dwb-stat-lbl">' + esc(tr('docWbStatFiltered', 'Filtered Out')) + '</span></div>' +
                    '<div class="dwb-stat"><span class="dwb-stat-val" id="dwb-selected-count">0</span><span class="dwb-stat-lbl">' + esc(tr('docWbStatSelected', 'Selected')) + '</span></div>' +
                  '</div>' +
                  '<div class="dwb-ai-panel" id="dwb-ai-panel" data-dev-feature="aiDocumentWordbank">' +
                    '<div class="dwb-ai-header">' +
                      '<div class="dwb-ai-title-wrap">' +
                        api.iconHtml('sparkles.svg', 'btn-icon btn-icon-xs') +
                        '<span>' + esc(tr('docWbAiTitle', 'AI Term Filter & Sorter')) + '</span>' +
                      '</div>' +
                      '<div class="dwb-ai-header-actions">' +
                        '<button type="button" class="btn btn-secondary btn-xs" id="dwb-ai-check-btn" data-dev-feature="aiDocumentWordbank" data-hover-help="' + esc(tr('hhDocWbAiCheckSpell', 'Use local AI to check selected words for misspellings or truncated stems and suggest corrections.')) + '">' + esc(tr('docWbAiCheckBtn', 'AI Check')) + '</button>' +
                        '<button type="button" class="btn btn-secondary btn-xs" id="dwb-ai-combine-roots-btn" data-hover-help="' + esc(tr('hhDocWbAiCombineRoots', 'Use local AI with similarity clustering to merge root & prefix/suffix families (e.g. happy, unhappy, happiness).')) + '">' + esc(tr('docWbAiCombineRootsBtn', 'Combine Roots (AI)')) + '</button>' +
                        '<button type="button" class="btn btn-secondary btn-xs" id="dwb-ai-model-btn" data-hover-help="' + esc(tr('hhDocWbAiModel', 'Open the Local AI Model Manager to select or download an offline SLM.')) + '">' + esc(tr('docWbAiModelBtn', 'AI Model')) + '</button>' +
                      '</div>' +
                    '</div>' +
                    '<div class="dwb-ai-mode-tabs">' +
                      '<button type="button" class="dwb-ai-mode-tab' + (state.aiMode === 'discover' ? ' is-active' : '') + '" id="dwb-ai-tab-discover" data-hover-help="' + esc(tr('hhDocWbAiTabDiscover', 'Describe themes or vocabulary; AI generates a target list and scans the book for matches and real example sentences.')) + '">' + esc(tr('docWbAiModeDiscover', 'Find by Topic (AI)')) + '</button>' +
                      '<button type="button" class="dwb-ai-mode-tab' + (state.aiMode === 'score' ? ' is-active' : '') + '" id="dwb-ai-tab-score" data-hover-help="' + esc(tr('hhDocWbAiTabScore', 'Score and rank the already-extracted book words in batches based on your prompt.')) + '">' + esc(tr('docWbAiModeScore', 'Rank Book Words (AI)')) + '</button>' +
                    '</div>' +
                    '<div class="dwb-ai-input-row">' +
                      '<input type="text" id="dwb-ai-prompt" class="dwb-search-input" value="' + esc(state.aiPrompt) + '" placeholder="' + esc(state.aiMode === 'discover' ? tr('docWbAiDiscoverPromptPh', 'Describe words to find (e.g. gothic atmosphere, marine life, C1 verbs)...') : tr('docWbAiPromptPh', 'Theme, keyword, or phrase (e.g. marine biology, emotions, B2 verbs)...')) + '" data-hover-help="' + esc(tr('hhDocWbAiPrompt', 'Enter a theme, topic, grammar focus, or keywords to guide the AI.')) + '" />' +
                      '<button type="button" class="btn btn-primary btn-sm" id="dwb-ai-run-btn" data-hover-help="' + esc(tr('hhDocWbAiRun', 'Run the AI search or ranking against your document.')) + '">' + esc(state.aiMode === 'discover' ? tr('docWbAiDiscoverBtn', 'Find in Book') : tr('docWbAiRunBtn', 'Analyze & Rank')) + '</button>' +
                      '<button type="button" class="btn btn-secondary btn-sm" id="dwb-ai-stop-btn" style="display:none;" data-hover-help="' + esc(tr('hhDocWbAiStop', 'Stop the running AI request while keeping results collected so far.')) + '">' + esc(tr('docWbAiStopBtn', 'Stop')) + '</button>' +
                      '<button type="button" class="btn btn-secondary btn-sm" id="dwb-ai-clear-btn" style="display:none;" data-hover-help="' + esc(tr('hhDocWbAiReset', 'Clear AI results, prompt, and filters to restore the default word list.')) + '">' + esc(tr('docWbAiResetBtn', 'Reset')) + '</button>' +
                    '</div>' +
                    '<div class="dwb-ai-progress-wrap" id="dwb-ai-progress-wrap" style="display:none;">' +
                      '<div class="dwb-ai-progress-track"><div class="dwb-ai-progress-fill" id="dwb-ai-progress-fill"></div></div>' +
                      '<div class="dwb-ai-status-row">' +
                        '<div class="dwb-ai-status-text" id="dwb-ai-status-text"></div>' +
                        '<button type="button" class="btn btn-secondary btn-xs" id="dwb-ai-view-list-btn" style="display:none;" data-hover-help="' + esc(tr('hhDocWbAiViewList', 'Inspect all AI-selected words, including terms not found in the book (which you can still add).')) + '">' + esc(tr('docWbAiViewListBtn', 'View list')) + '</button>' +
                      '</div>' +
                      '<div class="dwb-ai-words-popover" id="dwb-ai-words-popover" style="display:none;">' +
                        '<div class="dwb-ai-pop-hd">' +
                          '<span id="dwb-ai-pop-title">' + esc(tr('docWbAiPopoverTitle', 'AI Preselected Words')) + '</span>' +
                          '<button type="button" class="dwb-row-exclude-btn" id="dwb-ai-pop-close" title="' + esc(tr('mdbBtnClose', 'Close')) + '">' + api.iconHtml('close.svg', 'btn-icon btn-icon-xs') + '</button>' +
                        '</div>' +
                        '<div class="dwb-ai-pop-body" id="dwb-ai-pop-body"></div>' +
                      '</div>' +
                    '</div>' +
                    '<div class="dwb-ai-refine-box" id="dwb-ai-refine-box" style="display:none;">' +
                      '<div class="dwb-ai-refine-hd">' +
                        '<span class="dwb-ai-refine-title">' + esc(tr('docWbAiRefineTitle', 'Pass 2: Complete & Refine List')) + '</span>' +
                        '<div class="dwb-ai-header-actions">' +
                          '<button type="button" class="btn btn-secondary btn-xs" id="dwb-ai-search-more-btn" data-hover-help="' + esc(tr('hhDocWbAiSearchMore', 'Generate more words on the same theme and expand your existing list without duplicates.')) + '">' + esc(tr('docWbAiSearchMoreBtn', 'Search More (Same Theme)')) + '</button>' +
                          '<button type="button" class="btn btn-secondary btn-xs" id="dwb-ai-expand-btn" data-hover-help="' + esc(tr('hhDocWbAiExpand', 'Run a second AI pass to complete the list with synonyms, collocations, and new search suggestions.')) + '">' + esc(tr('docWbAiExpandBtn', 'Complete List (Pass 2)')) + '</button>' +
                        '</div>' +
                      '</div>' +
                      '<div class="dwb-ai-suggest-wrap" id="dwb-ai-suggest-wrap" style="display:none;">' +
                        '<span class="dwb-ai-suggest-lbl">' + esc(tr('docWbAiSuggestionsLbl', 'Try searching:')) + '</span>' +
                        '<div class="dwb-ai-suggest-chips" id="dwb-ai-suggest-chips"></div>' +
                      '</div>' +
                      '<div class="dwb-ai-followup-row">' +
                        '<input type="text" id="dwb-ai-followup-input" class="dwb-search-input" value="' + esc(state.aiFollowup) + '" placeholder="' + esc(tr('docWbAiFollowupPh', 'Follow-up instruction (e.g. also include adjectives & idioms)...')) + '" data-hover-help="' + esc(tr('hhDocWbAiFollowupInput', 'Type a follow-up instruction or angle to append more matching words from the book.')) + '" />' +
                        '<button type="button" class="btn btn-secondary btn-xs" id="dwb-ai-followup-btn" data-hover-help="' + esc(tr('hhDocWbAiFollowupBtn', 'Search the book using your follow-up instruction and merge new matches.')) + '">' + esc(tr('docWbAiFollowupBtn', 'Add More')) + '</button>' +
                      '</div>' +
                    '</div>' +
                    '<div class="dwb-ai-actions-row" id="dwb-ai-actions-row" style="display:none;">' +
                      '<label class="dwb-check-lbl" data-hover-help="' + esc(tr('hhDocWbAiFilterOnly', 'Show only AI-matched words in the preview and export only those when saving.')) + '"><input type="checkbox" id="dwb-ai-filter-chk"' + (state.aiFilterOnly ? ' checked' : '') + ' /> ' + esc(tr('docWbAiFilterOnly', 'Show only AI matches')) + '</label>' +
                      '<button type="button" class="btn btn-secondary btn-xs" id="dwb-ai-sel-only-btn" data-hover-help="' + esc(tr('hhDocWbAiSelectOnly', 'Check only AI-matched words and uncheck all other words.')) + '">' + esc(tr('docWbAiSelectOnlyBtn', 'Select AI matches only')) + '</button>' +
                    '</div>' +
                  '</div>' +
                  '<div class="dwb-preview-toolbar">' +
                    '<input type="text" id="dwb-preview-search" class="dwb-search-input" placeholder="' + esc(tr('docWbSearchPlaceholder', 'Filter words...')) + '" value="' + esc(state.searchQuery) + '" data-hover-help="' + esc(tr('hhDocWbPreviewSearch', 'Filter the extracted word table below by typing part of a word.')) + '" />' +
                    '<button type="button" class="btn btn-secondary btn-sm" id="dwb-selected-filter-btn"></button>' +
                    '<button type="button" class="btn btn-secondary btn-sm" id="dwb-proper-filter-btn" style="display:none;"></button>' +
                    '<button type="button" class="btn btn-secondary btn-sm" id="dwb-proper-uncheck-btn" style="display:none;"></button>' +
                    '<button type="button" class="btn btn-secondary btn-sm" id="dwb-spell-filter-btn" style="display:none;"></button>' +
                    '<button type="button" class="btn btn-secondary btn-sm" id="dwb-combine-roots-btn" data-hover-help="' + esc(tr('docWbCombineRootsTitle', 'Combine words sharing the same root (e.g. marry, marrying, married, marriage)')) + '">' + esc(tr('docWbCombineRootsBtn', 'Combine Roots')) + '</button>' +
                    '<button type="button" class="btn btn-secondary btn-sm" id="dwb-sel-all" data-hover-help="' + esc(tr('hhDocWbSelAll', 'Select all currently visible words for export.')) + '">' + esc(tr('mdbBtnSelectAll', 'Select All')) + '</button>' +
                    '<button type="button" class="btn btn-secondary btn-sm" id="dwb-sel-none" data-hover-help="' + esc(tr('hhDocWbSelNone', 'Deselect all currently visible words.')) + '">' + esc(tr('mdbBtnNone', 'None')) + '</button>' +
                  '</div>' +
                  '<div class="dwb-undo-bar" id="dwb-undo-bar" style="display:none;">' +
                    '<span id="dwb-undo-text"></span>' +
                    '<button type="button" class="btn btn-secondary btn-xs" id="dwb-undo-btn">' + esc(tr('docWbUndoBtn', 'Undo')) + '</button>' +
                  '</div>' +
                  '<div class="dwb-table-wrap">' +
                    '<table class="dwb-table">' +
                      '<thead><tr>' +
                        '<th></th>' +
                        '<th class="dwb-th-sort" data-sort-col="word">' + esc(tr('importWbFieldWord', 'Word')) + '</th>' +
                        '<th class="dwb-th-sort" data-sort-col="occurrences">' + esc(tr('importWbFieldOccurrences', 'Count')) + '</th>' +
                        '<th class="dwb-th-sort" data-sort-col="percentage">' + esc(tr('importWbFieldPercentage', '%')) + '</th>' +
                        '<th class="dwb-th-sort" data-sort-col="percentile">' + esc(tr('importWbFieldPercentile', 'Percentile')) + '</th>' +
                        '<th>' + esc(tr('importWbFieldExample', 'Example')) + '</th>' +
                        '<th></th>' +
                      '</tr></thead>' +
                      '<tbody id="dwb-preview-tbody"></tbody>' +
                    '</table>' +
                  '</div>' +
                  '<div class="dwb-table-footer">' +
                    '<div class="dwb-table-note" id="dwb-table-note"></div>' +
                    '<button type="button" class="btn btn-secondary btn-sm" id="dwb-show-more-btn" style="display:none;"></button>' +
                  '</div>' +
                '</div>' +
              '</div>';
            container.appendChild(wrap);

            var optCol = wrap.querySelector('.dwb-opt-col');
            var langSel = wrap.querySelector('#dwb-opt-lang');
            var caseSel = wrap.querySelector('#dwb-opt-case');
            var inflectSel = wrap.querySelector('#dwb-opt-inflect');
            var tierSel = wrap.querySelector('#dwb-opt-tier');
            var sortSel = wrap.querySelector('#dwb-opt-sort');
            var rulesInput = wrap.querySelector('#dwb-opt-excluderules');
            var presetsWrap = wrap.querySelector('#dwb-rule-presets');
            var excludeBankListEl = wrap.querySelector('#dwb-opt-excludebank-list');
            var excludeBankCountEl = wrap.querySelector('#dwb-excludebank-count');
            var excludeWordsInput = wrap.querySelector('#dwb-opt-excludewords');
            var passageStatusEl = wrap.querySelector('#dwb-passage-status');
            var showMoreBtn = wrap.querySelector('#dwb-show-more-btn');
            var undoBarEl = wrap.querySelector('#dwb-undo-bar');
            var undoTextEl = wrap.querySelector('#dwb-undo-text');
            var undoBtnEl = wrap.querySelector('#dwb-undo-btn');
            var selectedFilterBtn = wrap.querySelector('#dwb-selected-filter-btn');
            var properUncheckBtn = wrap.querySelector('#dwb-proper-uncheck-btn');
            var tableHeadEl = wrap.querySelector('.dwb-table thead');

            var tbody = wrap.querySelector('#dwb-preview-tbody');
            var countEl = wrap.querySelector('#dwb-selected-count');
            var tokensEl = wrap.querySelector('#dwb-stat-tokens');
            var uniqueEl = wrap.querySelector('#dwb-stat-unique');
            var filteredEl = wrap.querySelector('#dwb-stat-filtered');
            var noteEl = wrap.querySelector('#dwb-table-note');
            var searchEl = wrap.querySelector('#dwb-preview-search');
            var debounceTimer = null;

            langSel.value = state.sourceLanguage;
            caseSel.value = state.caseMode;
            inflectSel.value = state.inflectionMode;
            tierSel.value = state.commonWordTier;
            sortSel.value = state.sortBy;

            function updatePassageStatus() {
              if (!passageStatusEl) return;
              var info = state.analysis && state.analysis.passageInfo;
              if (!info || !info.sliced) {
                passageStatusEl.className = 'dwb-passage-status';
                passageStatusEl.textContent = info
                  ? tr('docWbPassageFull', 'Full document') + ' (' + info.totalLength.toLocaleString() + ' ' + tr('docWbCharsUnit', 'chars') + ')'
                  : '';
                return;
              }
              if (!info.startFound) {
                passageStatusEl.className = 'dwb-passage-status is-warn';
                passageStatusEl.textContent = tr('docWbPassageStartNotFound', 'Start text not found in document.');
                return;
              }
              if (!info.endFound) {
                passageStatusEl.className = 'dwb-passage-status is-warn';
                passageStatusEl.textContent = tr('docWbPassageEndNotFound', 'End text not found after start; using text to end') + ' (' + info.passageLength.toLocaleString() + ' / ' + info.totalLength.toLocaleString() + ' ' + tr('docWbCharsUnit', 'chars') + ').';
                return;
              }
              passageStatusEl.className = 'dwb-passage-status is-ok';
              passageStatusEl.textContent = tr('docWbPassageSelected', 'Passage selected:') + ' ' + info.passageLength.toLocaleString() + ' / ' + info.totalLength.toLocaleString() + ' ' + tr('docWbCharsUnit', 'chars');
            }

            function getVisibleEntries() {
              var entries = state.analysis ? state.analysis.entries : [];
              var visible = entries;
              if (state.aiFilterOnly && state.aiScores) {
                visible = visible.filter(function (e) { return Boolean(state.aiScores[e.word]); });
              }
              if (state.aiSpellFilterOnly && state.aiSpellIssues) {
                visible = visible.filter(function (e) { return Boolean(state.aiSpellIssues[String(e.word || '').toLowerCase()]); });
              }
              if (state.flagProperNouns && state.properNounFilterOnly) {
                visible = visible.filter(function (e) { return Boolean(e._isProperNoun); });
              }
              if (state.selectedOnlyFilter && state.selectedKeys) {
                visible = visible.filter(function (e) { return state.selectedKeys.has(e.word); });
              }
              var q = (state.searchQuery || '').trim().toLowerCase();
              if (q) {
                visible = visible.filter(function (e) { return e.word.toLowerCase().indexOf(q) !== -1; });
              }
              if (state.tableSortCol) {
                var col = state.tableSortCol;
                var dir = state.tableSortDir === 'asc' ? 1 : -1;
                visible = visible.slice().sort(function (a, b) {
                  if (col === 'word') return String(a.word || '').localeCompare(String(b.word || '')) * dir;
                  return ((Number(a[col]) || 0) - (Number(b[col]) || 0)) * dir;
                });
              }
              return visible;
            }

            function isSuspiciousWord(entry, commonDict) {
              var w = String((entry && entry.word) || '').trim().toLowerCase();
              if (!w) return false;
              if (/(.)\1\1/.test(w) || w.length > 26) return true;
              if (entry._unattestedLemma && !(commonDict && commonDict.has(w))) return true;
              return false;
            }

            function renderRows() {
              var entries = state.analysis ? state.analysis.entries : [];
              if (!state.selectedKeys) {
                state.selectedKeys = new Set(entries.map(function (e) { return e.word; }));
              }
              var commonDict = (root.DocumentWordbankFilters && typeof root.DocumentWordbankFilters.getCommonWordSet === 'function')
                ? root.DocumentWordbankFilters.getCommonWordSet(state.sourceLanguage || 'en', 'all')
                : null;
              var visible = getVisibleEntries();
              var limit = Math.max(250, Number(state.previewLimit) || 250);
              var slice = visible.slice(0, limit);
              var html = '';
              for (var i = 0; i < slice.length; i++) {
                var e = slice[i];
                var checked = state.selectedKeys.has(e.word) ? ' checked' : '';
                var aiScore = (state.aiScores && state.aiScores[e.word]) ? state.aiScores[e.word] : 0;
                var aiBadgeHtml = aiScore ? (' <span class="dwb-ai-badge">' + esc(aiScore) + '%</span>') : '';
                var spellIssue = (state.aiSpellIssues && state.aiSpellIssues[e.word.toLowerCase()]) ? state.aiSpellIssues[e.word.toLowerCase()] : null;
                var spellBadgeHtml = spellIssue
                  ? (' <button type="button" class="dwb-ai-spell-badge" data-ai-spell-word="' + esc(e.word) + '" title="' + esc(spellIssue.reason || tr('docWbAiSpellDefaultReason', 'Possible misspelling')) + '">' + esc(tr('docWbAiSpellFlag', 'Fix?')) + '</button>')
                  : '';
                var warnBadgeHtml = (!spellIssue && isSuspiciousWord(e, commonDict))
                  ? (' <span class="dwb-warn-badge" title="' + esc(tr('docWbCheckWordTip', 'Unusual or unverified word form — check spelling before importing')) + '">' + esc(tr('docWbCheckWordBadge', 'Check?')) + '</span>')
                  : '';
                var properBadgeHtml = (state.flagProperNouns && e._isProperNoun)
                  ? (' <span class="dwb-proper-badge" title="' + esc(tr('docWbProperNounTip', 'Capitalised mid-sentence (possible proper name)') + (e._properForm ? ': ' + e._properForm : '')) + '">' + esc(tr('docWbProperNounBadge', 'Name')) + '</span>')
                  : '';
                var formsHtml = '';
                if (Array.isArray(e.otherForms) && e.otherForms.length) {
                  var formsPreview = e.otherForms.slice(0, 3).join(', ') + (e.otherForms.length > 3 ? ', ...' : '');
                  formsHtml = ' <span class="dwb-forms-badge" title="' + esc(e.otherForms.join(', ')) + '">+' + esc(e.otherForms.length) + ': ' + esc(formsPreview) + '</span>';
                }
                var exList = Array.isArray(e.exampleSentence)
                  ? e.exampleSentence
                  : (e.exampleSentence ? [e.exampleSentence] : []);
                var exCellHtml = exList.length
                  ? (esc(exList[0]) + (exList.length > 1 ? ' <span class="dwb-ex-count-badge" title="' + esc(exList.join('\n')) + '">+' + (exList.length - 1) + '</span>' : ''))
                  : '';
                html += '<tr>' +
                  '<td><input type="checkbox" class="dwb-row-chk" data-word="' + esc(e.word) + '"' + checked + ' /></td>' +
                  '<td><strong>' + esc(e.word) + '</strong>' + properBadgeHtml + spellBadgeHtml + warnBadgeHtml + aiBadgeHtml + formsHtml + '</td>' +
                  '<td>' + esc(e.occurrences) + '</td>' +
                  '<td>' + esc(e.percentage.toFixed(2)) + '%</td>' +
                  '<td>' + esc(e.percentile.toFixed(1)) + '</td>' +
                  '<td class="dwb-ex-cell"' + (exList.length > 1 ? ' title="' + esc(exList.join('\n')) + '"' : '') + '>' + exCellHtml + '</td>' +
                  '<td><button type="button" class="dwb-row-exclude-btn" data-exclude-word="' + esc(e.word) + '" title="' + esc(tr('docWbQuickExcludeTitle', 'Add to Exclude Words')) + '"><img src="../assets/icons/close.svg" class="btn-icon btn-icon-xs" alt="" /></button></td>' +
                '</tr>';
              }
              tbody.innerHTML = html;
              if (selectedFilterBtn) {
                var expCount = getExportableEntries(state).length;
                selectedFilterBtn.textContent = tr('docWbSelectedOnlyBtn', 'Selected only') + ' (' + expCount + ')';
                selectedFilterBtn.classList.toggle('btn-primary', Boolean(state.selectedOnlyFilter));
                selectedFilterBtn.classList.toggle('btn-secondary', !state.selectedOnlyFilter);
              }
              if (tableHeadEl) {
                var ths = tableHeadEl.querySelectorAll('.dwb-th-sort');
                for (var ti = 0; ti < ths.length; ti++) {
                  var th = ths[ti];
                  var colName = th.getAttribute('data-sort-col');
                  th.classList.toggle('is-sort-asc', state.tableSortCol === colName && state.tableSortDir === 'asc');
                  th.classList.toggle('is-sort-desc', state.tableSortCol === colName && state.tableSortDir === 'desc');
                }
              }
              var properFilterBtn = wrap.querySelector('#dwb-proper-filter-btn');
              var properCount = (state.flagProperNouns)
                ? entries.reduce(function (acc, item) { return acc + (item._isProperNoun ? 1 : 0); }, 0)
                : 0;
              if (properFilterBtn) {
                if (state.flagProperNouns && properCount > 0) {
                  properFilterBtn.style.display = '';
                  properFilterBtn.textContent = tr('docWbProperFilterBtn', 'Proper names') + ' (' + properCount + ')';
                  properFilterBtn.classList.toggle('btn-primary', Boolean(state.properNounFilterOnly));
                  properFilterBtn.classList.toggle('btn-secondary', !state.properNounFilterOnly);
                } else {
                  properFilterBtn.style.display = 'none';
                  state.properNounFilterOnly = false;
                }
              }
              if (properUncheckBtn) {
                if (state.flagProperNouns && properCount > 0) {
                  properUncheckBtn.style.display = '';
                  properUncheckBtn.textContent = tr('docWbProperUncheckBtn', 'Uncheck names');
                } else {
                  properUncheckBtn.style.display = 'none';
                }
              }
              var spellFilterBtn = wrap.querySelector('#dwb-spell-filter-btn');
              if (spellFilterBtn) {
                var spellFlagCount = state.aiSpellIssues ? Object.keys(state.aiSpellIssues).length : 0;
                if (spellFlagCount > 0) {
                  spellFilterBtn.style.display = '';
                  spellFilterBtn.textContent = tr('mdbFlaggedOnlyBtn', 'Flagged only') + ' (' + spellFlagCount + ')';
                  spellFilterBtn.classList.toggle('btn-primary', Boolean(state.aiSpellFilterOnly));
                  spellFilterBtn.classList.toggle('btn-secondary', !state.aiSpellFilterOnly);
                } else {
                  spellFilterBtn.style.display = 'none';
                  state.aiSpellFilterOnly = false;
                }
              }
              if (tokensEl) tokensEl.textContent = state.analysis ? state.analysis.totalTokens.toLocaleString() : '0';
              if (uniqueEl) uniqueEl.textContent = entries.length.toLocaleString();
              if (filteredEl) filteredEl.textContent = (state.analysis && state.analysis.filteredOutCount != null) ? state.analysis.filteredOutCount.toLocaleString() : '0';
              if (countEl) countEl.textContent = getExportableEntries(state).length.toLocaleString();
              if (!entries.length) {
                noteEl.textContent = tr('docWbErrNoWordsAfterFilter', 'No words matched your filter settings. Try lowering minimum length or occurrences.');
                if (showMoreBtn) showMoreBtn.style.display = 'none';
              } else if (visible.length > limit) {
                var remaining = visible.length - limit;
                noteEl.textContent = tr('docWbPreviewShowing', 'Showing') + ' ' + slice.length + ' / ' + visible.length;
                if (showMoreBtn) {
                  showMoreBtn.style.display = '';
                  showMoreBtn.textContent = tr('docWbShowMoreBtn', 'Show 250 more') + ' (' + remaining + ')';
                }
              } else {
                noteEl.textContent = visible.length ? (visible.length + ' ' + tr('docWbWordsUnit', 'words')) : '';
                if (showMoreBtn) showMoreBtn.style.display = 'none';
              }
            }

            function refreshCountsOnly() {
              var entries = state.analysis ? state.analysis.entries : [];
              var expCount = getExportableEntries(state).length;
              if (tokensEl) tokensEl.textContent = state.analysis ? state.analysis.totalTokens.toLocaleString() : '0';
              if (uniqueEl) uniqueEl.textContent = entries.length.toLocaleString();
              if (filteredEl) filteredEl.textContent = (state.analysis && state.analysis.filteredOutCount != null) ? state.analysis.filteredOutCount.toLocaleString() : '0';
              if (countEl) countEl.textContent = expCount.toLocaleString();
              if (selectedFilterBtn) {
                selectedFilterBtn.textContent = tr('docWbSelectedOnlyBtn', 'Selected only') + ' (' + expCount + ')';
              }
              var properFilterBtn = wrap.querySelector('#dwb-proper-filter-btn');
              if (properFilterBtn && state.flagProperNouns) {
                var pc = entries.reduce(function (acc, item) { return acc + (item._isProperNoun ? 1 : 0); }, 0);
                if (pc > 0) properFilterBtn.textContent = tr('docWbProperFilterBtn', 'Proper names') + ' (' + pc + ')';
                else {
                  properFilterBtn.style.display = 'none';
                  if (properUncheckBtn) properUncheckBtn.style.display = 'none';
                  state.properNounFilterOnly = false;
                }
              }
            }

            function showUndoBar(word) {
              if (!undoBarEl || !undoTextEl) return;
              undoTextEl.textContent = tr('docWbExcludedMsg', 'Excluded') + ': "' + word + '"';
              undoBarEl.style.display = '';
            }

            function hideUndoBar() {
              if (undoBarEl) undoBarEl.style.display = 'none';
            }

            function refreshLivePreview() {
              if (debounceTimer) {
                clearTimeout(debounceTimer);
                debounceTimer = null;
              }
              state.previewLimit = 250;
              recomputeAnalysis(state);
              renderRows();
              updatePassageStatus();
            }

            function scheduleLivePreview() {
              if (debounceTimer) clearTimeout(debounceTimer);
              debounceTimer = setTimeout(refreshLivePreview, 150);
            }

            function renderPresetChips() {
              if (!root.DocumentWordbankFilters || typeof root.DocumentWordbankFilters.getPresetRules !== 'function') {
                presetsWrap.innerHTML = '';
                return;
              }
              var presets = root.DocumentWordbankFilters.getPresetRules(state.sourceLanguage);
              var activeTokens = new Set(
                String(state.excludeRules || '').split(/[\n,;]+/).map(function (s) { return s.trim().toLowerCase(); }).filter(Boolean)
              );
              presetsWrap.innerHTML = '<span class="dwb-preset-lbl">' + esc(tr('docWbPresetRulesLbl', 'Quick rules:')) + '</span>';
              presets.forEach(function (rule) {
                var btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'dwb-preset-chip' + (activeTokens.has(rule.toLowerCase()) ? ' is-active' : '');
                btn.textContent = rule;
                btn.setAttribute('data-hover-help', tr('hhDocWbPresetChip', 'Toggle this quick exclusion pattern rule on or off.'));
                btn.addEventListener('click', function () {
                  var list = String(rulesInput.value || '').split(/[\n,;]+/).map(function (s) { return s.trim(); }).filter(Boolean);
                  var idx = list.findIndex(function (r) { return r.toLowerCase() === rule.toLowerCase(); });
                  if (idx !== -1) list.splice(idx, 1);
                  else list.push(rule);
                  rulesInput.value = list.join(', ');
                  state.excludeRules = rulesInput.value;
                  savePrefs(state);
                  renderPresetChips();
                  refreshLivePreview();
                });
                presetsWrap.appendChild(btn);
              });
            }

            function renderExcludeBankChecklist(files) {
              if (!excludeBankListEl) return;
              var selectedArr = Array.isArray(state.excludeBankFiles) ? state.excludeBankFiles : [];
              var selectedSet = new Set(selectedArr);
              if (excludeBankCountEl) {
                excludeBankCountEl.textContent = selectedArr.length ? ('(' + selectedArr.length + ')') : '';
              }
              if (!files || !files.length) {
                excludeBankListEl.innerHTML = '<div class="dwb-hint">' + esc(tr('importWbNoFiles', '(no files found)')) + '</div>';
                return;
              }
              var html = '';
              for (var i = 0; i < files.length; i++) {
                var fn = files[i].filename || files[i];
                var chk = selectedSet.has(fn) ? ' checked' : '';
                html += '<label class="dwb-multibank-item"><input type="checkbox" class="dwb-exbank-chk" value="' + esc(fn) + '"' + chk + ' /><span>' + esc(String(fn).replace(/\.js$/, '')) + '</span></label>';
              }
              excludeBankListEl.innerHTML = html;
            }

            if (state.existingFilesLoaded) {
              renderExcludeBankChecklist(state.existingFiles);
            } else if (root.Desktop && typeof root.Desktop.listFiles === 'function') {
              root.Desktop.listFiles('customWordbanks', { extensions: ['.js'] }).then(function (r) {
                state.existingFiles = (r && r.ok && Array.isArray(r.files)) ? r.files : [];
                state.existingFilesLoaded = true;
                renderExcludeBankChecklist(state.existingFiles);
              }).catch(function () {
                state.existingFiles = [];
                state.existingFilesLoaded = true;
                renderExcludeBankChecklist([]);
              });
            }

            if (excludeBankListEl) {
              excludeBankListEl.addEventListener('change', async function (ev) {
                if (!ev.target.classList.contains('dwb-exbank-chk')) return;
                var checked = Array.from(excludeBankListEl.querySelectorAll('.dwb-exbank-chk:checked')).map(function (el) { return el.value; });
                state.excludeBankFiles = checked;
                if (excludeBankCountEl) {
                  excludeBankCountEl.textContent = checked.length ? ('(' + checked.length + ')') : '';
                }
                if (!checked.length) {
                  state.excludeBankWordsSet = null;
                  refreshLivePreview();
                  return;
                }
                if (root.DocumentWordbankExtractor && typeof root.DocumentWordbankExtractor.loadExistingWordbankWords === 'function') {
                  state.excludeBankWordsSet = await root.DocumentWordbankExtractor.loadExistingWordbankWords(checked);
                }
                refreshLivePreview();
              });
            }

            function syncFromInputs() {
              var prevLang = state.sourceLanguage;
              state.passageStart = wrap.querySelector('#dwb-opt-passagestart').value;
              state.passageEnd = wrap.querySelector('#dwb-opt-passageend').value;
              state.sourceLanguage = langSel.value;
              state.caseMode = caseSel.value;
              state.inflectionMode = inflectSel.value;
              state.commonWordTier = tierSel.value;
              state.excludeStopwords = state.commonWordTier !== 'none';
              state.minLength = Math.max(1, parseInt(wrap.querySelector('#dwb-opt-minlen').value, 10) || 1);
              state.minOccurrences = Math.max(1, parseInt(wrap.querySelector('#dwb-opt-minocc').value, 10) || 1);
              state.maxOccurrences = Math.max(0, parseInt(wrap.querySelector('#dwb-opt-maxocc').value, 10) || 0);
              state.maxPercentage = Math.max(0, parseFloat(wrap.querySelector('#dwb-opt-maxpct').value) || 0);
              var minP = parseFloat(wrap.querySelector('#dwb-opt-minpctl').value);
              var maxP = parseFloat(wrap.querySelector('#dwb-opt-maxpctl').value);
              state.minPercentile = isNaN(minP) ? 0 : Math.max(0, Math.min(100, minP));
              state.maxPercentile = isNaN(maxP) ? 100 : Math.max(0, Math.min(100, maxP));
              state.maxWords = Math.max(0, parseInt(wrap.querySelector('#dwb-opt-maxwords').value, 10) || 0);
              state.sortBy = sortSel.value;
              state.theme = wrap.querySelector('#dwb-opt-theme').value;
              state.excludeWords = excludeWordsInput.value;
              state.excludeRules = rulesInput.value;
              state.excludeChars = wrap.querySelector('#dwb-opt-excludechars').value;
              state.excludeContractions = wrap.querySelector('#dwb-opt-contractions').checked;
              var properChk = wrap.querySelector('#dwb-opt-propernouns');
              state.flagProperNouns = properChk ? properChk.checked : false;
              if (!state.flagProperNouns) state.properNounFilterOnly = false;
              state.includeExample = wrap.querySelector('#dwb-opt-ex').checked;
              var maxExInput = wrap.querySelector('#dwb-opt-maxex');
              var maxExWarn = wrap.querySelector('#dwb-opt-maxex-warn');
              if (maxExInput) {
                var parsedMaxEx = parseInt(maxExInput.value, 10);
                state.maxExamples = (isNaN(parsedMaxEx) || parsedMaxEx < 1) ? 1 : Math.min(50, parsedMaxEx);
                maxExInput.disabled = !state.includeExample;
              }
              if (maxExWarn) {
                maxExWarn.hidden = !(state.includeExample && state.maxExamples > 5);
              }
              if (prevLang !== state.sourceLanguage || document.activeElement === rulesInput) {
                renderPresetChips();
              }
              savePrefs(state);
            }

            var PRESET_CONFIGS = {
              novel: { commonWordTier: 'common', minLength: 3, minOccurrences: 2, inflectionMode: 'fold', flagProperNouns: true, excludeContractions: true, sortBy: 'keyness_desc' },
              content: { commonWordTier: 'extended', minLength: 4, minOccurrences: 1, inflectionMode: 'fold', flagProperNouns: true, excludeContractions: true, sortBy: 'keyness_desc' },
              rare: { commonWordTier: 'extended', minLength: 5, minOccurrences: 1, maxOccurrences: 3, inflectionMode: 'fold', flagProperNouns: true, excludeContractions: true, sortBy: 'keyness_desc' },
              raw: { commonWordTier: 'none', minLength: 2, minOccurrences: 1, maxOccurrences: 0, inflectionMode: 'off', flagProperNouns: false, excludeContractions: false, sortBy: 'frequency_desc' }
            };
            var curationPresetsWrap = wrap.querySelector('#dwb-curation-presets');
            function applyPreset(presetKey) {
              var cfg = PRESET_CONFIGS[presetKey];
              if (!cfg) return;
              state.activePreset = presetKey;
              state.commonWordTier = cfg.commonWordTier;
              state.excludeStopwords = cfg.commonWordTier !== 'none';
              state.minLength = cfg.minLength;
              state.minOccurrences = cfg.minOccurrences;
              state.maxOccurrences = cfg.maxOccurrences !== undefined ? cfg.maxOccurrences : 0;
              state.inflectionMode = cfg.inflectionMode;
              state.flagProperNouns = cfg.flagProperNouns;
              if (!cfg.flagProperNouns) state.properNounFilterOnly = false;
              state.excludeContractions = cfg.excludeContractions;
              state.sortBy = cfg.sortBy;
              state.tableSortCol = '';
              tierSel.value = state.commonWordTier;
              inflectSel.value = state.inflectionMode;
              sortSel.value = state.sortBy;
              wrap.querySelector('#dwb-opt-minlen').value = state.minLength;
              wrap.querySelector('#dwb-opt-minocc').value = state.minOccurrences;
              wrap.querySelector('#dwb-opt-maxocc').value = state.maxOccurrences;
              wrap.querySelector('#dwb-opt-contractions').checked = state.excludeContractions;
              var properChkEl = wrap.querySelector('#dwb-opt-propernouns');
              if (properChkEl) properChkEl.checked = state.flagProperNouns;
              if (curationPresetsWrap) {
                var btns = curationPresetsWrap.querySelectorAll('.dwb-preset-chip');
                for (var bi = 0; bi < btns.length; bi++) {
                  btns[bi].classList.toggle('is-active', btns[bi].getAttribute('data-preset') === presetKey);
                }
              }
              savePrefs(state);
              refreshLivePreview();
            }
            if (curationPresetsWrap) {
              curationPresetsWrap.addEventListener('click', function (ev) {
                var btn = ev.target.closest('.dwb-preset-chip[data-preset]');
                if (!btn) return;
                applyPreset(btn.getAttribute('data-preset'));
              });
            }

            optCol.addEventListener('change', function (ev) {
              if (excludeBankListEl && excludeBankListEl.contains(ev.target)) return;
              state.activePreset = '';
              if (ev.target === sortSel) state.tableSortCol = '';
              syncFromInputs();
              refreshLivePreview();
            });
            optCol.addEventListener('input', function (ev) {
              if (ev.target && ev.target.tagName === 'SELECT') return;
              if (excludeBankListEl && excludeBankListEl.contains(ev.target)) return;
              syncFromInputs();
              scheduleLivePreview();
            });

            tbody.addEventListener('click', function (ev) {
              var exBtn = ev.target.closest('.dwb-row-exclude-btn');
              if (!exBtn) return;
              var exWord = exBtn.getAttribute('data-exclude-word');
              if (!exWord) return;
              var list = String(state.excludeWords || '').split(/[\s,;]+/).map(function (s) { return s.trim(); }).filter(Boolean);
              if (!list.some(function (w) { return w.toLowerCase() === exWord.toLowerCase(); })) {
                list.push(exWord.toLowerCase());
                state.excludeWords = list.join(', ');
                if (excludeWordsInput) excludeWordsInput.value = state.excludeWords;
                savePrefs(state);
              }
              // Fast in-place removal without re-parsing the entire document
              var removedEntry = null;
              var removedIdx = -1;
              if (state.analysis && Array.isArray(state.analysis.entries)) {
                removedIdx = state.analysis.entries.findIndex(function (e) { return e.word === exWord; });
                if (removedIdx !== -1) {
                  removedEntry = state.analysis.entries.splice(removedIdx, 1)[0];
                  state.analysis.filteredOutCount = (state.analysis.filteredOutCount || 0) + 1;
                }
              }
              state.lastExcluded = { word: exWord, entry: removedEntry, index: removedIdx };
              if (state.selectedKeys) state.selectedKeys.delete(exWord);
              if (state.deselectedKeys) state.deselectedKeys.delete(exWord);
              var rowEl = exBtn.closest('tr');
              if (rowEl) rowEl.remove();
              refreshCountsOnly();
              showUndoBar(exWord);
            });

            if (undoBtnEl) {
              undoBtnEl.addEventListener('click', function () {
                var last = state.lastExcluded;
                if (!last) { hideUndoBar(); return; }
                state.lastExcluded = null;
                var low = last.word.toLowerCase();
                var list = String(state.excludeWords || '').split(/[\s,;]+/).map(function (s) { return s.trim(); }).filter(function (w) { return w && w.toLowerCase() !== low; });
                state.excludeWords = list.join(', ');
                if (excludeWordsInput) excludeWordsInput.value = state.excludeWords;
                savePrefs(state);
                if (last.entry && state.analysis && Array.isArray(state.analysis.entries)) {
                  var insertAt = Math.max(0, Math.min(state.analysis.entries.length, last.index));
                  state.analysis.entries.splice(insertAt, 0, last.entry);
                  state.analysis.filteredOutCount = Math.max(0, (state.analysis.filteredOutCount || 1) - 1);
                  if (state.selectedKeys) state.selectedKeys.add(last.entry.word);
                }
                hideUndoBar();
                renderRows();
              });
            }

            if (showMoreBtn) {
              showMoreBtn.addEventListener('click', function () {
                state.previewLimit = (Number(state.previewLimit) || 250) + 250;
                renderRows();
              });
            }

            if (selectedFilterBtn) {
              selectedFilterBtn.addEventListener('click', function () {
                state.selectedOnlyFilter = !state.selectedOnlyFilter;
                state.previewLimit = 250;
                renderRows();
              });
            }

            if (tableHeadEl) {
              tableHeadEl.addEventListener('click', function (ev) {
                var th = ev.target.closest('.dwb-th-sort[data-sort-col]');
                if (!th) return;
                var col = th.getAttribute('data-sort-col');
                if (state.tableSortCol === col) {
                  state.tableSortDir = state.tableSortDir === 'asc' ? 'desc' : 'asc';
                } else {
                  state.tableSortCol = col;
                  state.tableSortDir = (col === 'word') ? 'asc' : 'desc';
                }
                renderRows();
              });
            }

            tbody.addEventListener('change', function (ev) {
              var chk = ev.target.closest('.dwb-row-chk');
              if (!chk) return;
              var w = chk.getAttribute('data-word');
              if (!state.deselectedKeys) state.deselectedKeys = new Set();
              if (chk.checked) {
                state.deselectedKeys.delete(w);
                state.selectedKeys.add(w);
              } else {
                state.deselectedKeys.add(w);
                state.selectedKeys.delete(w);
              }
              if (countEl) countEl.textContent = getExportableEntries(state).length.toLocaleString();
            });

            searchEl.addEventListener('input', function () {
              state.searchQuery = searchEl.value;
              state.previewLimit = 250;
              renderRows();
            });

            wrap.querySelector('#dwb-sel-all').addEventListener('click', function () {
              var entries = getVisibleEntries();
              if (!state.deselectedKeys) state.deselectedKeys = new Set();
              entries.forEach(function (e) {
                state.deselectedKeys.delete(e.word);
                state.selectedKeys.add(e.word);
              });
              renderRows();
            });

            wrap.querySelector('#dwb-sel-none').addEventListener('click', function () {
              var entries = getVisibleEntries();
              if (!state.deselectedKeys) state.deselectedKeys = new Set();
              entries.forEach(function (e) {
                state.deselectedKeys.add(e.word);
                state.selectedKeys.delete(e.word);
              });
              renderRows();
            });

            renderPresetChips();
            renderRows();
            updatePassageStatus();

            // AI Helper wiring (gated by DevFeatures 'aiDocumentWordbank')
            var aiPromptEl = wrap.querySelector('#dwb-ai-prompt');
            var aiRunBtn = wrap.querySelector('#dwb-ai-run-btn');
            var aiStopBtn = wrap.querySelector('#dwb-ai-stop-btn');
            var aiClearBtn = wrap.querySelector('#dwb-ai-clear-btn');
            var aiModelBtn = wrap.querySelector('#dwb-ai-model-btn');
            var aiProgWrap = wrap.querySelector('#dwb-ai-progress-wrap');
            var aiProgFill = wrap.querySelector('#dwb-ai-progress-fill');
            var aiStatusEl = wrap.querySelector('#dwb-ai-status-text');
            var aiActionsRow = wrap.querySelector('#dwb-ai-actions-row');
            var aiFilterChk = wrap.querySelector('#dwb-ai-filter-chk');
            var aiSelOnlyBtn = wrap.querySelector('#dwb-ai-sel-only-btn');

            var aiTabDiscover = wrap.querySelector('#dwb-ai-tab-discover');
            var aiTabScore = wrap.querySelector('#dwb-ai-tab-score');
            var aiRefineBox = wrap.querySelector('#dwb-ai-refine-box');
            var aiExpandBtn = wrap.querySelector('#dwb-ai-expand-btn');
            var aiSearchMoreBtn = wrap.querySelector('#dwb-ai-search-more-btn');
            var aiSuggestWrap = wrap.querySelector('#dwb-ai-suggest-wrap');
            var aiSuggestChips = wrap.querySelector('#dwb-ai-suggest-chips');
            var aiFollowupInput = wrap.querySelector('#dwb-ai-followup-input');
            var aiFollowupBtn = wrap.querySelector('#dwb-ai-followup-btn');
            var aiViewListBtn = wrap.querySelector('#dwb-ai-view-list-btn');
            var aiWordsPop = wrap.querySelector('#dwb-ai-words-popover');
            var aiPopBody = wrap.querySelector('#dwb-ai-pop-body');
            var aiPopClose = wrap.querySelector('#dwb-ai-pop-close');

            function renderAiWordsPopover() {
              if (!aiPopBody) return;
              var html = '';
              var found = Array.isArray(state.aiFoundWords) ? state.aiFoundWords : [];
              var notFound = Array.isArray(state.aiNotFoundWords) ? state.aiNotFoundWords : [];
              if (state.aiMode === 'discover' && (found.length || notFound.length)) {
                if (found.length) {
                  html += '<div class="dwb-ai-pop-sec">' +
                    '<div class="dwb-ai-pop-sec-title">' + esc(tr('docWbAiPopoverFound', 'Found in book')) + ' (' + found.length + ')</div>' +
                    '<div class="dwb-ai-pop-chips">' +
                    found.map(function (w) {
                      var sc = (state.aiScores && state.aiScores[w]) ? (' · ' + state.aiScores[w] + '%') : '';
                      return '<span class="dwb-ai-pop-chip is-found">' + esc(w + sc) + '</span>';
                    }).join('') +
                    '</div></div>';
                }
                if (notFound.length) {
                  html += '<div class="dwb-ai-pop-sec">' +
                    '<div class="dwb-ai-pop-sec-hd">' +
                      '<span class="dwb-ai-pop-sec-title">' + esc(tr('docWbAiPopoverNotFound', 'Not in text')) + ' (' + notFound.length + ')</span>' +
                      '<button type="button" class="btn btn-secondary btn-xs" id="dwb-ai-add-all-missing-btn">' + esc(tr('docWbAiAddAllMissing', 'Add all')) + '</button>' +
                    '</div>' +
                    '<div class="dwb-ai-pop-chips">' +
                    notFound.map(function (w) {
                      return '<button type="button" class="dwb-ai-pop-chip is-missing is-addable" data-add-word="' + esc(w) + '" title="' + esc(tr('docWbAiAddMissingTitle', 'Add word to list even though it is not in the book')) + '">+ ' + esc(w) + '</button>';
                    }).join('') +
                    '</div></div>';
                }
              } else if (state.aiScores) {
                var matched = Object.keys(state.aiScores)
                  .filter(function (w) { return state.aiScores[w] > 0; })
                  .sort(function (a, b) { return (state.aiScores[b] || 0) - (state.aiScores[a] || 0); });
                html += '<div class="dwb-ai-pop-sec">' +
                  '<div class="dwb-ai-pop-sec-title">' + esc(tr('docWbAiPopoverMatched', 'AI-selected terms')) + ' (' + matched.length + ')</div>' +
                  '<div class="dwb-ai-pop-chips">' +
                  matched.map(function (w) {
                    return '<span class="dwb-ai-pop-chip is-found">' + esc(w + ' · ' + state.aiScores[w] + '%') + '</span>';
                  }).join('') +
                  '</div></div>';
              }
              aiPopBody.innerHTML = html;
            }

            function closeAiWordsPopover() {
              if (aiWordsPop) aiWordsPop.style.display = 'none';
            }

            function addMissingWordsToAnalysis(wordsToAdd) {
              if (!Array.isArray(wordsToAdd) || !wordsToAdd.length) return;
              if (!state.analysis) recomputeAnalysis(state);
              if (!state.analysis) return;
              if (!state.aiScores) state.aiScores = {};
              if (!state.selectedKeys) state.selectedKeys = new Set();
              if (!state.deselectedKeys) state.deselectedKeys = new Set();

              var byWord = new Map();
              state.analysis.entries.forEach(function (e) { byWord.set(e.word.toLowerCase(), e); });
              var removeSet = new Set();

              wordsToAdd.forEach(function (rawW) {
                var clean = String(rawW || '').trim();
                if (!clean) return;
                removeSet.add(clean.toLowerCase());
                var w = state.caseMode === 'preserve' ? clean : clean.toLowerCase();
                var existing = byWord.get(w.toLowerCase());
                if (!existing) {
                  var rec = {
                    word: w,
                    sourceLanguage: state.sourceLanguage || 'en',
                    occurrences: 0,
                    percentage: 0,
                    percentile: 0
                  };
                  if (state.theme && String(state.theme).trim()) {
                    rec.theme = String(state.theme).trim();
                  }
                  state.analysis.entries.push(rec);
                  byWord.set(w.toLowerCase(), rec);
                } else {
                  w = existing.word;
                }
                if (!state.aiScores[w]) state.aiScores[w] = 70;
                state.selectedKeys.add(w);
                state.deselectedKeys.delete(w);
                if (Array.isArray(state.aiFoundWords) && state.aiFoundWords.indexOf(w) === -1) {
                  state.aiFoundWords.push(w);
                }
              });

              if (Array.isArray(state.aiNotFoundWords)) {
                state.aiNotFoundWords = state.aiNotFoundWords.filter(function (w) {
                  return !removeSet.has(String(w || '').toLowerCase());
                });
              }

              applyAiSort(state.analysis.entries, state);
              renderRows();
              syncAiUI();
            }

            if (aiPopBody) {
              aiPopBody.addEventListener('click', function (ev) {
                ev.stopPropagation();
                var addAllBtn = ev.target.closest('#dwb-ai-add-all-missing-btn');
                if (addAllBtn) {
                  addMissingWordsToAnalysis((state.aiNotFoundWords || []).slice());
                  return;
                }
                var chipBtn = ev.target.closest('.dwb-ai-pop-chip.is-addable');
                if (chipBtn) {
                  var word = chipBtn.getAttribute('data-add-word');
                  if (word) addMissingWordsToAnalysis([word]);
                }
              });
            }

            if (aiViewListBtn && aiWordsPop) {
              aiViewListBtn.addEventListener('click', function (ev) {
                ev.stopPropagation();
                var isOpen = aiWordsPop.style.display !== 'none';
                if (isOpen) {
                  closeAiWordsPopover();
                } else {
                  renderAiWordsPopover();
                  aiWordsPop.style.display = '';
                }
              });
            }
            if (aiPopClose) {
              aiPopClose.addEventListener('click', function (ev) {
                ev.stopPropagation();
                closeAiWordsPopover();
              });
            }
            if (state._aiPopDocClick) {
              document.removeEventListener('click', state._aiPopDocClick);
            }
            state._aiPopDocClick = function (ev) {
              if (!aiWordsPop || aiWordsPop.style.display === 'none') return;
              if (aiWordsPop.contains(ev.target) || (aiViewListBtn && aiViewListBtn.contains(ev.target))) return;
              closeAiWordsPopover();
            };
            document.addEventListener('click', state._aiPopDocClick);

            function renderAiSuggestions() {
              if (!aiSuggestWrap || !aiSuggestChips) return;
              var list = Array.isArray(state.aiSuggestions) ? state.aiSuggestions : [];
              if (!list.length) {
                aiSuggestWrap.style.display = 'none';
                aiSuggestChips.innerHTML = '';
                return;
              }
              aiSuggestWrap.style.display = '';
              aiSuggestChips.innerHTML = '';
              list.forEach(function (sug) {
                var chip = document.createElement('button');
                chip.type = 'button';
                chip.className = 'dwb-preset-chip';
                chip.textContent = sug;
                chip.disabled = state.aiRunning;
                chip.addEventListener('click', function () {
                  runDiscoverRefinement(sug);
                });
                aiSuggestChips.appendChild(chip);
              });
            }

            function syncAiUI() {
              var hasScores = Boolean(state.aiScores && Object.keys(state.aiScores).length > 0);
              var hasDiscoverData = Boolean((state.aiFoundWords && state.aiFoundWords.length) || (state.aiNotFoundWords && state.aiNotFoundWords.length));
              if (aiTabDiscover) aiTabDiscover.classList.toggle('is-active', state.aiMode === 'discover');
              if (aiTabScore) aiTabScore.classList.toggle('is-active', state.aiMode === 'score');
              if (aiPromptEl) {
                aiPromptEl.placeholder = state.aiMode === 'discover'
                  ? tr('docWbAiDiscoverPromptPh', 'Describe words to find (e.g. gothic atmosphere, marine life, C1 verbs)...')
                  : tr('docWbAiPromptPh', 'Theme, keyword, or phrase (e.g. marine biology, emotions, B2 verbs)...');
              }
              if (aiRunBtn) {
                aiRunBtn.textContent = state.aiMode === 'discover'
                  ? tr('docWbAiDiscoverBtn', 'Find in Book')
                  : tr('docWbAiRunBtn', 'Analyze & Rank');
                aiRunBtn.style.display = state.aiRunning ? 'none' : '';
              }
              var hasPromptOrStatus = Boolean((state.aiPrompt && state.aiPrompt.trim()) || (state.aiFollowup && state.aiFollowup.trim()) || state.aiStatusText);
              if (aiStopBtn) aiStopBtn.style.display = state.aiRunning ? '' : 'none';
              if (aiClearBtn) aiClearBtn.style.display = (!state.aiRunning && (state.aiScores || hasDiscoverData || hasPromptOrStatus)) ? '' : 'none';
              if (aiProgWrap) aiProgWrap.style.display = (state.aiRunning || state.aiStatusText) ? '' : 'none';
              if (aiActionsRow) aiActionsRow.style.display = hasScores ? '' : 'none';
              if (aiRefineBox) aiRefineBox.style.display = (state.aiMode === 'discover' && hasDiscoverData) ? '' : 'none';
              if (aiExpandBtn) aiExpandBtn.disabled = state.aiRunning;
              if (aiSearchMoreBtn) aiSearchMoreBtn.disabled = state.aiRunning;
              if (aiFollowupBtn) aiFollowupBtn.disabled = state.aiRunning;
              if (aiFilterChk) aiFilterChk.checked = Boolean(state.aiFilterOnly);
              if (aiProgFill && state.aiProgress) {
                var ratio = state.aiProgress.total > 0 ? Math.min(1, state.aiProgress.done / state.aiProgress.total) : 0;
                aiProgFill.style.transform = 'scaleX(' + ratio.toFixed(4) + ')';
              }
              if (aiStatusEl) aiStatusEl.textContent = state.aiStatusText || '';
              var totalListCount = (state.aiMode === 'discover' && (hasDiscoverData))
                ? ((state.aiFoundWords ? state.aiFoundWords.length : 0) + (state.aiNotFoundWords ? state.aiNotFoundWords.length : 0))
                : (state.aiScores ? Object.keys(state.aiScores).filter(function (k) { return state.aiScores[k] > 0; }).length : 0);
              if (aiViewListBtn) {
                aiViewListBtn.style.display = totalListCount > 0 ? '' : 'none';
                aiViewListBtn.textContent = tr('docWbAiViewListBtn', 'View list') + ' (' + totalListCount + ')';
              }
              if (aiWordsPop && aiWordsPop.style.display !== 'none') {
                if (totalListCount > 0) renderAiWordsPopover();
                else closeAiWordsPopover();
              }
              renderAiSuggestions();
            }

            function applyAiDevVisibility() {
              if (root.DevFeatures && typeof root.DevFeatures.applyVisibility === 'function') {
                root.DevFeatures.applyVisibility(wrap);
              } else {
                var panel = wrap.querySelector('#dwb-ai-panel');
                if (panel) panel.style.display = isAiFeatureEnabled() ? '' : 'none';
              }
            }

            applyAiDevVisibility();
            if (root.DevFeatures && typeof root.DevFeatures.onChange === 'function') {
              if (state._devFeatUnsub) {
                try { state._devFeatUnsub(); } catch (_) {}
              }
              state._devFeatUnsub = root.DevFeatures.onChange(applyAiDevVisibility);
            }

            if (aiPromptEl) {
              aiPromptEl.addEventListener('input', function () {
                state.aiPrompt = aiPromptEl.value;
                syncAiUI();
              });
            }

            if (aiModelBtn) {
              aiModelBtn.addEventListener('click', function () {
                if (typeof root.openSlmModelManager === 'function') {
                  root.openSlmModelManager();
                }
              });
            }

            if (aiStopBtn) {
              aiStopBtn.addEventListener('click', function () {
                if (state.aiAbortController) {
                  try { state.aiAbortController.abort(); } catch (_) {}
                }
              });
            }

            if (aiTabDiscover) {
              aiTabDiscover.addEventListener('click', function () {
                if (state.aiRunning) return;
                state.aiMode = 'discover';
                syncAiUI();
              });
            }
            if (aiTabScore) {
              aiTabScore.addEventListener('click', function () {
                if (state.aiRunning) return;
                state.aiMode = 'score';
                syncAiUI();
              });
            }
            if (aiFollowupInput) {
              aiFollowupInput.addEventListener('input', function () {
                state.aiFollowup = aiFollowupInput.value;
              });
            }

            function mergeDiscoveredEntriesIntoAnalysis(scanRes) {
              if (!state.analysis) recomputeAnalysis(state);
              if (!state.analysis) return 0;
              if (!state.aiScores) state.aiScores = {};
              if (!state.selectedKeys) state.selectedKeys = new Set();
              if (!state.deselectedKeys) state.deselectedKeys = new Set();

              var byWord = new Map();
              state.analysis.entries.forEach(function (e) { byWord.set(e.word, e); });
              var newlyAdded = 0;

              (scanRes.entries || []).forEach(function (item) {
                var score = item._matchScore || 100;
                var existing = byWord.get(item.word);
                if (!existing) {
                  var copy = Object.assign({}, item);
                  delete copy._matchScore;
                  state.analysis.entries.push(copy);
                  byWord.set(copy.word, copy);
                  newlyAdded++;
                } else if (item.exampleSentence) {
                  var curArr = Array.isArray(existing.exampleSentence)
                    ? existing.exampleSentence.slice()
                    : (existing.exampleSentence ? [existing.exampleSentence] : []);
                  var addArr = Array.isArray(item.exampleSentence) ? item.exampleSentence : [item.exampleSentence];
                  var maxExCap = Math.max(1, state.maxExamples || 1);
                  addArr.forEach(function (s) {
                    if (s && curArr.indexOf(s) === -1 && curArr.length < maxExCap) curArr.push(s);
                  });
                  if (curArr.length === 1) existing.exampleSentence = curArr[0];
                  else if (curArr.length > 1) existing.exampleSentence = curArr;
                }
                if (!state.aiScores[item.word] || score > state.aiScores[item.word]) {
                  state.aiScores[item.word] = score;
                }
                state.selectedKeys.add(item.word);
                state.deselectedKeys.delete(item.word);
              });

              state.aiFilterOnly = true;
              state.sortBy = 'ai_relevance';
              if (sortSel) sortSel.value = 'ai_relevance';
              applyAiSort(state.analysis.entries, state);
              return newlyAdded;
            }

            async function runDiscoverPass(prompt) {
              if (!root.DocumentWordbankAi || !root.DocumentWordbankExtractor) return;
              state.aiRunning = true;
              state.aiScores = {};
              state.aiFoundWords = [];
              state.aiNotFoundWords = [];
              state.aiSuggestions = [];
              state.aiAbortController = typeof AbortController !== 'undefined' ? new AbortController() : null;
              state.aiProgress = { done: 1, total: 2, matched: 0 };
              state.aiStatusText = tr('docWbAiGeneratingList', 'Generating target word list from prompt...');
              syncAiUI();

              try {
                var excerpt = state.rawText ? state.rawText.slice(0, 400) : '';
                var aiRes = await root.DocumentWordbankAi.generateTopicWordList({
                  prompt: prompt,
                  sourceLanguage: state.sourceLanguage,
                  bookTitle: state.fileName,
                  excerpt: excerpt,
                  signal: state.aiAbortController ? state.aiAbortController.signal : undefined
                });
                if (!aiRes.ok) {
                  state.aiStatusText = aiRes.error || tr('docWbAiErrFailed', 'AI analysis failed.');
                  if (typeof root.showToast === 'function' && !aiRes.aborted) root.showToast(state.aiStatusText, true);
                  return;
                }

                var scanRes = root.DocumentWordbankExtractor.scanTextForTargetWords(state.rawText, aiRes.words, {
                  passageStart: state.passageStart,
                  passageEnd: state.passageEnd,
                  sourceLanguage: state.sourceLanguage,
                  caseMode: state.caseMode,
                  includeExample: state.includeExample,
                  maxExamples: state.maxExamples,
                  theme: state.theme
                });

                state.aiFoundWords = scanRes.foundWords || [];
                state.aiNotFoundWords = scanRes.notFoundWords || [];
                state.aiSuggestions = aiRes.suggestions || [];
                mergeDiscoveredEntriesIntoAnalysis(scanRes);

                state.aiProgress = { done: 2, total: 2, matched: state.aiFoundWords.length };
                state.aiStatusText = state.aiFoundWords.length
                  ? (state.aiFoundWords.length + ' ' + tr('docWbAiDiscoverSummary', 'found in book') + ' · ' + state.aiNotFoundWords.length + ' ' + tr('docWbAiDiscoverNotInText', 'not in text'))
                  : tr('docWbAiDiscoverNoneFound', 'None of the generated words appeared in the book. Try Pass 2 or another angle.');
                renderRows();
              } catch (err) {
                state.aiStatusText = (err && err.message) ? err.message : String(err);
              } finally {
                state.aiRunning = false;
                state.aiAbortController = null;
                syncAiUI();
              }
            }

            async function runDiscoverRefinement(followUpText) {
              if (state.aiRunning || !isAiFeatureEnabled()) return;
              if (!root.DocumentWordbankAi || !root.DocumentWordbankExtractor) return;

              var followUp = String(followUpText !== undefined ? followUpText : (aiFollowupInput ? aiFollowupInput.value : state.aiFollowup)).trim();
              state.aiRunning = true;
              state.aiAbortController = typeof AbortController !== 'undefined' ? new AbortController() : null;
              state.aiProgress = { done: 1, total: 2, matched: state.aiFoundWords.length };
              state.aiStatusText = tr('docWbAiGeneratingList', 'Generating target word list from prompt...');
              syncAiUI();

              try {
                var excerpt = state.rawText ? state.rawText.slice(0, 400) : '';
                var aiRes = await root.DocumentWordbankAi.refineTopicWordList({
                  prompt: state.aiPrompt,
                  followUp: followUp,
                  foundWords: state.aiFoundWords,
                  notFoundWords: state.aiNotFoundWords,
                  sourceLanguage: state.sourceLanguage,
                  bookTitle: state.fileName,
                  excerpt: excerpt,
                  signal: state.aiAbortController ? state.aiAbortController.signal : undefined
                });
                if (!aiRes.ok) {
                  state.aiStatusText = aiRes.error || tr('docWbAiErrFailed', 'AI analysis failed.');
                  if (typeof root.showToast === 'function' && !aiRes.aborted) root.showToast(state.aiStatusText, true);
                  return;
                }

                var scanRes = root.DocumentWordbankExtractor.scanTextForTargetWords(state.rawText, aiRes.words, {
                  passageStart: state.passageStart,
                  passageEnd: state.passageEnd,
                  sourceLanguage: state.sourceLanguage,
                  caseMode: state.caseMode,
                  includeExample: state.includeExample,
                  maxExamples: state.maxExamples,
                  theme: state.theme
                });

                var added = mergeDiscoveredEntriesIntoAnalysis(scanRes);
                state.aiFoundWords = state.aiFoundWords.concat(scanRes.foundWords || []);
                state.aiNotFoundWords = state.aiNotFoundWords.concat(scanRes.notFoundWords || []);
                if (aiRes.suggestions && aiRes.suggestions.length) {
                  state.aiSuggestions = aiRes.suggestions;
                }
                state.aiProgress = { done: 2, total: 2, matched: state.aiFoundWords.length };
                state.aiStatusText = '+' + added + ' ' + tr('docWbAiRefineAdded', 'new matches added') + ' (' + state.aiFoundWords.length + ' ' + tr('docWbAiDiscoverSummary', 'found in book') + ')';
                renderRows();
              } catch (err) {
                state.aiStatusText = (err && err.message) ? err.message : String(err);
              } finally {
                state.aiRunning = false;
                state.aiAbortController = null;
                syncAiUI();
              }
            }

            async function searchMoreOnSameTheme() {
              if (state.aiRunning || !isAiFeatureEnabled()) return;
              var basePrompt = String((aiPromptEl ? aiPromptEl.value : state.aiPrompt) || state.theme || '').trim();
              if (!basePrompt) {
                if (typeof root.showToast === 'function') {
                  root.showToast(tr('docWbAiErrNoPrompt', 'Please enter a theme, keyword, or phrase first.'), true);
                }
                if (aiPromptEl) aiPromptEl.focus();
                return;
              }
              state.aiPrompt = basePrompt;
              var existingWords = new Set();
              (state.aiFoundWords || []).forEach(function (w) { existingWords.add(w); });
              if (state.aiScores) {
                Object.keys(state.aiScores).forEach(function (w) {
                  if (state.aiScores[w] > 0) existingWords.add(w);
                });
              }
              if (state.excludeBankWordsSet && typeof state.excludeBankWordsSet.forEach === 'function') {
                state.excludeBankWordsSet.forEach(function (w) { existingWords.add(w); });
              }
              var prevFound = state.aiFoundWords;
              state.aiFoundWords = Array.from(existingWords);
              try {
                await runDiscoverRefinement(
                  'Search more words on the exact same theme "' + basePrompt + '" to develop and expand the already-existing list with new vocabulary, synonyms, collocations, and related terms.'
                );
              } finally {
                if (!state.aiFoundWords.length && prevFound && prevFound.length) {
                  state.aiFoundWords = prevFound;
                }
              }
            }

            if (aiSearchMoreBtn) {
              aiSearchMoreBtn.addEventListener('click', searchMoreOnSameTheme);
            }
            if (aiExpandBtn) {
              aiExpandBtn.addEventListener('click', function () {
                runDiscoverRefinement('');
              });
            }
            if (aiFollowupBtn) {
              aiFollowupBtn.addEventListener('click', function () {
                runDiscoverRefinement(aiFollowupInput ? aiFollowupInput.value : state.aiFollowup);
              });
            }

            function resetAiSearch() {
              if (state.aiAbortController) {
                try { state.aiAbortController.abort(); } catch (_) {}
                state.aiAbortController = null;
              }
              state.aiRunning = false;
              state.aiPrompt = '';
              state.aiFollowup = '';
              state.aiScores = null;
              state.aiFilterOnly = false;
              state.aiFoundWords = [];
              state.aiNotFoundWords = [];
              state.aiSuggestions = [];
              state.aiStatusText = '';
              state.aiProgress = { done: 0, total: 0, matched: 0 };
              if (aiPromptEl) aiPromptEl.value = '';
              if (aiFollowupInput) aiFollowupInput.value = '';
              closeAiWordsPopover();
              if (state.sortBy === 'ai_relevance') {
                state.sortBy = 'frequency_desc';
                if (sortSel) sortSel.value = 'frequency_desc';
              }
              refreshLivePreview();
              syncAiUI();
            }

            if (aiClearBtn) {
              aiClearBtn.addEventListener('click', resetAiSearch);
            }

            if (aiFilterChk) {
              aiFilterChk.addEventListener('change', function () {
                state.aiFilterOnly = aiFilterChk.checked;
                renderRows();
              });
            }

            if (aiSelOnlyBtn) {
              aiSelOnlyBtn.addEventListener('click', function () {
                if (!state.aiScores) return;
                var entries = state.analysis ? state.analysis.entries : [];
                if (!state.deselectedKeys) state.deselectedKeys = new Set();
                state.selectedKeys.clear();
                entries.forEach(function (e) {
                  if (state.aiScores[e.word]) {
                    state.deselectedKeys.delete(e.word);
                    state.selectedKeys.add(e.word);
                  } else {
                    state.deselectedKeys.add(e.word);
                  }
                });
                renderRows();
              });
            }

            if (aiRunBtn) {
              aiRunBtn.addEventListener('click', async function () {
                if (state.aiRunning || !isAiFeatureEnabled()) return;
                if (!root.DocumentWordbankAi || typeof root.DocumentWordbankAi.scoreEntries !== 'function') return;
                var prompt = String(aiPromptEl ? aiPromptEl.value : state.aiPrompt).trim();
                if (!prompt) {
                  if (typeof root.showToast === 'function') {
                    root.showToast(tr('docWbAiErrNoPrompt', 'Please enter a theme, keyword, or phrase first.'), true);
                  }
                  if (aiPromptEl) aiPromptEl.focus();
                  return;
                }
                state.aiPrompt = prompt;
                if (state.aiMode === 'discover') {
                  await runDiscoverPass(prompt);
                  return;
                }
                recomputeAnalysis(state);
                var candidates = state.analysis ? state.analysis.entries.slice() : [];
                if (!candidates.length) return;
                // Prioritize higher-frequency words in earlier batches so early results/stop have the best coverage
                candidates.sort(function (a, b) {
                  return (b.occurrences || 0) - (a.occurrences || 0);
                });

                state.aiRunning = true;
                state.aiScores = {};
                state.aiAbortController = typeof AbortController !== 'undefined' ? new AbortController() : null;
                state.aiProgress = { done: 0, total: candidates.length, matched: 0 };
                state.aiStatusText = tr('docWbAiStarting', 'Preparing local AI...');
                syncAiUI();

                var lastBatchRenderAt = 0;
                try {
                  var excerpt = (state.analysis && state.analysis.entries && state.rawText) ? state.rawText.slice(0, 400) : '';
                  var res = await root.DocumentWordbankAi.scoreEntries(candidates, {
                    prompt: prompt,
                    sourceLanguage: state.sourceLanguage,
                    excerpt: excerpt,
                    signal: state.aiAbortController ? state.aiAbortController.signal : undefined,
                    onBatchProgress: function (p) {
                      state.aiProgress = { done: p.evaluated, total: p.total, matched: p.matched };
                      state.aiStatusText =
                        tr('docWbAiBatchLabel', 'Batch') + ' ' + p.batchIndex + '/' + p.totalBatches +
                        ' · ' + p.matched + ' ' + tr('docWbAiMatchesUnit', 'matches');
                      syncAiUI();
                    },
                    onBatchResult: function (batchScores, allScores) {
                      if (!batchScores || Object.keys(batchScores).length === 0) return;
                      state.aiScores = Object.assign({}, allScores);
                      if (state.sortBy !== 'ai_relevance') {
                        state.sortBy = 'ai_relevance';
                        if (sortSel) sortSel.value = 'ai_relevance';
                      }
                      var now = Date.now();
                      if (now - lastBatchRenderAt >= 350) {
                        lastBatchRenderAt = now;
                        applyAiSort(state.analysis.entries, state);
                        renderRows();
                      }
                    }
                  });

                  if (!res.ok) {
                    state.aiStatusText = res.error || tr('docWbAiErrFailed', 'AI analysis failed.');
                    if (typeof root.showToast === 'function') root.showToast(state.aiStatusText, true);
                  } else {
                    state.aiScores = res.scoresMap || {};
                    if (res.matchedCount > 0) {
                      state.sortBy = 'ai_relevance';
                      if (sortSel) sortSel.value = 'ai_relevance';
                      applyAiSort(state.analysis.entries, state);
                    }
                    state.aiProgress = { done: res.evaluatedCount, total: candidates.length, matched: res.matchedCount };
                    state.aiStatusText = (res.aborted ? tr('docWbAiStopped', 'Stopped') + ' · ' : '') +
                      res.matchedCount + ' ' + tr('docWbAiMatchesFound', 'relevant terms found');
                    renderRows();
                  }
                } catch (err) {
                  state.aiStatusText = (err && err.message) ? err.message : String(err);
                } finally {
                  state.aiRunning = false;
                  state.aiAbortController = null;
                  syncAiUI();
                }
              });
            }

            var properFilterBtnEl = wrap.querySelector('#dwb-proper-filter-btn');
            if (properFilterBtnEl) {
              properFilterBtnEl.addEventListener('click', function () {
                state.properNounFilterOnly = !state.properNounFilterOnly;
                state.previewLimit = 250;
                renderRows();
              });
            }
            if (properUncheckBtn) {
              properUncheckBtn.addEventListener('click', function () {
                var entries = state.analysis ? state.analysis.entries : [];
                if (!state.deselectedKeys) state.deselectedKeys = new Set();
                if (!state.selectedKeys) state.selectedKeys = new Set();
                var unchecked = 0;
                for (var pi = 0; pi < entries.length; pi++) {
                  if (entries[pi]._isProperNoun && state.selectedKeys.has(entries[pi].word)) {
                    state.selectedKeys.delete(entries[pi].word);
                    state.deselectedKeys.add(entries[pi].word);
                    unchecked++;
                  }
                }
                renderRows();
                if (typeof root.showToast === 'function' && unchecked > 0) {
                  root.showToast(unchecked + ' ' + tr('docWbProperUncheckedToast', 'proper name(s) unchecked.'), false);
                }
              });
            }
            var aiCheckBtn = wrap.querySelector('#dwb-ai-check-btn');
            var spellFilterBtnEl = wrap.querySelector('#dwb-spell-filter-btn');
            if (spellFilterBtnEl) {
              spellFilterBtnEl.addEventListener('click', function () {
                state.aiSpellFilterOnly = !state.aiSpellFilterOnly;
                renderRows();
              });
            }
            var aiCombineBtn = wrap.querySelector('#dwb-ai-combine-roots-btn');
            var detCombineBtn = wrap.querySelector('#dwb-combine-roots-btn');

            function applyCombinedEntriesResult(combinedEntries, mergedGroups, combinedWords) {
              if (!state.analysis) return;
              // Re-map AI scores & selection across merged primary + otherForms
              if (state.aiScores) {
                var nextScores = {};
                combinedEntries.forEach(function (entry) {
                  var best = state.aiScores[entry.word] || 0;
                  if (Array.isArray(entry.otherForms)) {
                    entry.otherForms.forEach(function (f) {
                      var s = state.aiScores[f] || 0;
                      if (s > best) best = s;
                    });
                  }
                  if (best > 0) nextScores[entry.word] = best;
                });
                state.aiScores = nextScores;
              }
              if (state.selectedKeys) {
                var nextSel = new Set();
                var nextDesel = new Set();
                combinedEntries.forEach(function (entry) {
                  var anySel = state.selectedKeys.has(entry.word) ||
                    (Array.isArray(entry.otherForms) && entry.otherForms.some(function (f) { return state.selectedKeys.has(f); }));
                  if (anySel) nextSel.add(entry.word);
                  else nextDesel.add(entry.word);
                });
                state.selectedKeys = nextSel;
                state.deselectedKeys = nextDesel;
              }
              if (state.sortBy === 'ai_relevance' && state.aiScores) {
                applyAiSort(combinedEntries, state);
              } else if (state.sortBy === 'alpha_asc') {
                combinedEntries.sort(function (a, b) { return a.word.localeCompare(b.word); });
              } else if (state.sortBy === 'appearance') {
                combinedEntries.sort(function (a, b) { return (a._order || 0) - (b._order || 0); });
              } else {
                combinedEntries.sort(function (a, b) {
                  if (b.occurrences !== a.occurrences) return b.occurrences - a.occurrences;
                  return a.word.localeCompare(b.word);
                });
              }
              state.analysis.entries = combinedEntries;
              renderRows();
              if (typeof root.showToast === 'function') {
                var msg = mergedGroups > 0
                  ? (tr('docWbCombineRootsDone', 'Combined') + ' ' + mergedGroups + ' ' + tr('docWbCombineRootsGroups', 'root groups') + ' (' + combinedWords + ' ' + tr('docWbCombineRootsMerged', 'variants merged') + ')')
                  : tr('docWbCombineRootsNone', 'No related root variants found to combine.');
                root.showToast(msg, false);
              }
            }

            function mergeVisibleCombinedSubset(visibleBefore, combinedSubset) {
              var all = state.analysis ? state.analysis.entries : [];
              if (visibleBefore.length === all.length) return combinedSubset;
              var visibleSet = new Set(visibleBefore.map(function (e) { return e.word; }));
              var preserved = all.filter(function (e) { return !visibleSet.has(e.word); });
              return preserved.concat(combinedSubset);
            }

            if (detCombineBtn) {
              detCombineBtn.addEventListener('click', function () {
                if (!state.analysis || !Array.isArray(state.analysis.entries)) return;
                if (!root.DocumentWordbankFilters || typeof root.DocumentWordbankFilters.combineEntriesByRoot !== 'function') return;
                var visibleBefore = getVisibleEntries();
                if (!visibleBefore.length) return;
                var res = root.DocumentWordbankFilters.combineEntriesByRoot(visibleBefore);
                var nextAll = mergeVisibleCombinedSubset(visibleBefore, res.entries);
                applyCombinedEntriesResult(nextAll, res.mergedGroups, res.combinedWords);
              });
            }

            if (aiCheckBtn) {
              aiCheckBtn.addEventListener('click', async function () {
                if (state.aiRunning || !isAiFeatureEnabled()) return;
                if (!root.DocumentWordbankAi || typeof root.DocumentWordbankAi.checkWordsSpelling !== 'function') return;
                var selected = getExportableEntries(state);
                if (!selected.length) {
                  if (typeof root.showToast === 'function') root.showToast(tr('docWbErrNoSelected', 'Please select at least one word to save.'), true);
                  return;
                }
                state.aiRunning = true;
                state.aiAbortController = typeof AbortController !== 'undefined' ? new AbortController() : null;
                state.aiProgress = { done: 0, total: selected.length, matched: 0 };
                state.aiStatusText = tr('docWbAiStarting', 'Preparing local AI...');
                syncAiUI();

                try {
                  var res = await root.DocumentWordbankAi.checkWordsSpelling(selected, {
                    sourceLanguage: state.sourceLanguage,
                    signal: state.aiAbortController ? state.aiAbortController.signal : undefined,
                    onBatchProgress: function (p) {
                      state.aiProgress = { done: p.evaluated, total: p.total, matched: p.matched };
                      state.aiStatusText =
                        tr('docWbAiBatchLabel', 'Batch') + ' ' + p.batchIndex + '/' + p.totalBatches +
                        ' · ' + p.matched + ' ' + tr('docWbAiSpellFlaggedCount', 'flagged');
                      syncAiUI();
                    }
                  });
                  if (!res.ok) {
                    state.aiStatusText = res.error || tr('docWbAiErrFailed', 'AI analysis failed.');
                    if (typeof root.showToast === 'function') root.showToast(state.aiStatusText, true);
                  } else {
                    state.aiSpellIssues = res.issuesByWord || {};
                    state.aiProgress = { done: selected.length, total: selected.length, matched: res.flaggedCount };
                    state.aiStatusText = (res.aborted ? tr('docWbAiStopped', 'Stopped') + ' · ' : '') +
                      res.flaggedCount + ' ' + tr('docWbAiSpellFlaggedCount', 'flagged');
                    renderRows();
                    if (typeof root.showToast === 'function') {
                      root.showToast(res.flaggedCount > 0
                        ? (res.flaggedCount + ' ' + tr('docWbAiSpellToastFound', 'word(s) flagged for spelling review.'))
                        : tr('docWbAiSpellToastClean', 'All selected words look good!'), false);
                    }
                  }
                } catch (err) {
                  state.aiStatusText = (err && err.message) ? err.message : String(err);
                } finally {
                  state.aiRunning = false;
                  state.aiAbortController = null;
                  syncAiUI();
                }
              });
            }

            var _spellPopEl = null;
            function closeSpellPopover() {
              if (_spellPopEl) {
                _spellPopEl.remove();
                _spellPopEl = null;
              }
            }

            function applySpellCorrection(oldWord, newWord) {
              if (!state.analysis || !Array.isArray(state.analysis.entries)) return;
              var oldLow = String(oldWord || '').trim().toLowerCase();
              var nextWord = String(newWord || '').trim();
              if (!oldLow || !nextWord) return;
              var nextLow = nextWord.toLowerCase();
              var entries = state.analysis.entries;
              var srcIdx = entries.findIndex(function (e) { return e && String(e.word || '').toLowerCase() === oldLow; });
              if (srcIdx === -1) return;
              var srcEntry = entries[srcIdx];
              var existingIdx = entries.findIndex(function (e, idx) { return idx !== srcIdx && e && String(e.word || '').toLowerCase() === nextLow; });

              if (existingIdx !== -1) {
                var target = entries[existingIdx];
                target.occurrences = (Number(target.occurrences) || 0) + (Number(srcEntry.occurrences) || 0);
                target.percentage = Math.round(((Number(target.percentage) || 0) + (Number(srcEntry.percentage) || 0)) * 10000) / 10000;
                if (srcEntry.exampleSentence) {
                  var curEx = Array.isArray(target.exampleSentence) ? target.exampleSentence.slice() : (target.exampleSentence ? [target.exampleSentence] : []);
                  var addEx = Array.isArray(srcEntry.exampleSentence) ? srcEntry.exampleSentence : [srcEntry.exampleSentence];
                  addEx.forEach(function (s) { if (s && curEx.indexOf(s) === -1) curEx.push(s); });
                  target.exampleSentence = curEx.length === 1 ? curEx[0] : (curEx.length > 1 ? curEx : undefined);
                }
                entries.splice(srcIdx, 1);
                if (state.selectedKeys) {
                  state.selectedKeys.delete(srcEntry.word);
                  state.selectedKeys.add(target.word);
                }
              } else {
                var prevWord = srcEntry.word;
                srcEntry.word = nextWord;
                if (state.selectedKeys && state.selectedKeys.has(prevWord)) {
                  state.selectedKeys.delete(prevWord);
                  state.selectedKeys.add(nextWord);
                }
                if (state.aiScores && state.aiScores[prevWord]) {
                  state.aiScores[nextWord] = state.aiScores[prevWord];
                  delete state.aiScores[prevWord];
                }
              }
              if (state.aiSpellIssues) delete state.aiSpellIssues[oldLow];
              renderRows();
            }

            tbody.addEventListener('click', function (ev) {
              var badge = ev.target.closest('.dwb-ai-spell-badge');
              if (!badge) return;
              ev.stopPropagation();
              var w = badge.getAttribute('data-ai-spell-word') || '';
              var issue = state.aiSpellIssues ? state.aiSpellIssues[w.toLowerCase()] : null;
              if (!issue) return;
              closeSpellPopover();

              var pop = document.createElement('div');
              pop.className = 'dwb-spell-popover';
              pop.setAttribute('role', 'dialog');

              var sugsHtml = (issue.suggestions && issue.suggestions.length)
                ? issue.suggestions.map(function (s) {
                    return '<button type="button" class="dwb-spell-sug-btn" data-spell-apply="' + esc(s) + '">' + esc(s) + '</button>';
                  }).join('')
                : '<span class="dwb-spell-none">' + esc(tr('docWbAiSpellNoSug', 'No suggestions')) + '</span>';

              pop.innerHTML =
                '<div class="dwb-spell-pop-hd">' +
                  '<span>' + esc(issue.word) + '</span>' +
                  '<button type="button" class="dwb-row-exclude-btn" data-spell-close="1" title="' + esc(tr('mdbBtnClose', 'Close')) + '">' + api.iconHtml('close.svg', 'btn-icon btn-icon-xs') + '</button>' +
                '</div>' +
                '<div class="dwb-spell-pop-reason">' + esc(issue.reason) + '</div>' +
                '<div class="dwb-spell-pop-sugs">' + sugsHtml + '</div>' +
                '<div class="dwb-spell-pop-ft">' +
                  '<button type="button" class="btn btn-secondary btn-xs" data-spell-dismiss="1">' + esc(tr('docWbAiSpellIgnore', 'Ignore')) + '</button>' +
                '</div>';

              document.body.appendChild(pop);
              _spellPopEl = pop;
              state._closeSpellPop = closeSpellPopover;

              var r = badge.getBoundingClientRect();
              var pw = pop.offsetWidth || 230;
              var ph = pop.offsetHeight || 130;
              var left = r.left;
              var top = r.bottom + 6;
              if (left + pw > window.innerWidth - 10) left = Math.max(10, window.innerWidth - pw - 10);
              if (top + ph > window.innerHeight - 10) top = Math.max(10, r.top - ph - 6);
              pop.style.left = Math.round(left) + 'px';
              pop.style.top = Math.round(top) + 'px';

              pop.addEventListener('click', function (pev) {
                if (pev.target.closest('[data-spell-close]')) {
                  pev.stopPropagation();
                  closeSpellPopover();
                  return;
                }
                if (pev.target.closest('[data-spell-dismiss]')) {
                  pev.stopPropagation();
                  if (state.aiSpellIssues) delete state.aiSpellIssues[w.toLowerCase()];
                  closeSpellPopover();
                  renderRows();
                  return;
                }
                var sugBtn = pev.target.closest('[data-spell-apply]');
                if (sugBtn) {
                  pev.stopPropagation();
                  var chosen = sugBtn.getAttribute('data-spell-apply') || '';
                  closeSpellPopover();
                  applySpellCorrection(w, chosen);
                }
              });
            });

            state._spellPopDocClick = function (ev) {
              if (_spellPopEl && !_spellPopEl.contains(ev.target) && !ev.target.closest('.dwb-ai-spell-badge')) {
                closeSpellPopover();
              }
            };
            document.addEventListener('click', state._spellPopDocClick);

            if (aiCombineBtn) {
              aiCombineBtn.addEventListener('click', async function () {
                if (state.aiRunning || !isAiFeatureEnabled()) return;
                if (!state.analysis || !Array.isArray(state.analysis.entries) || !state.analysis.entries.length) return;
                if (!root.DocumentWordbankAi || typeof root.DocumentWordbankAi.groupByRoot !== 'function') return;

                var visibleBefore = getVisibleEntries();
                if (!visibleBefore.length) return;
                var candidates = visibleBefore.slice();
                state.aiRunning = true;
                state.aiAbortController = typeof AbortController !== 'undefined' ? new AbortController() : null;
                state.aiProgress = { done: 0, total: candidates.length, matched: 0 };
                state.aiStatusText = tr('docWbAiStarting', 'Preparing local AI...');
                syncAiUI();

                try {
                  var res = await root.DocumentWordbankAi.groupByRoot(candidates, {
                    sourceLanguage: state.sourceLanguage,
                    signal: state.aiAbortController ? state.aiAbortController.signal : undefined,
                    onBatchProgress: function (p) {
                      state.aiProgress = { done: p.evaluated, total: p.total, matched: p.matched };
                      state.aiStatusText =
                        tr('docWbAiBatchLabel', 'Batch') + ' ' + p.batchIndex + '/' + p.totalBatches +
                        ' · ' + p.matched + ' ' + tr('docWbCombineRootsGroups', 'root groups');
                      syncAiUI();
                    }
                  });
                  if (!res.ok) {
                    state.aiStatusText = res.error || tr('docWbAiErrFailed', 'AI analysis failed.');
                    if (typeof root.showToast === 'function') root.showToast(state.aiStatusText, true);
                  } else {
                    state.aiProgress = { done: candidates.length, total: candidates.length, matched: res.mergedGroups };
                    state.aiStatusText = (res.aborted ? tr('docWbAiStopped', 'Stopped') + ' · ' : '') +
                      res.mergedGroups + ' ' + tr('docWbCombineRootsGroups', 'root groups') + ' (' + res.combinedWords + ' ' + tr('docWbCombineRootsMerged', 'variants merged') + ')';
                    var nextAll = mergeVisibleCombinedSubset(visibleBefore, res.entries);
                    applyCombinedEntriesResult(nextAll, res.mergedGroups, res.combinedWords);
                  }
                } catch (err) {
                  state.aiStatusText = (err && err.message) ? err.message : String(err);
                } finally {
                  state.aiRunning = false;
                  state.aiAbortController = null;
                  syncAiUI();
                }
              });
            }

            syncAiUI();
          },
          validate: function (state) {
            if (!state.analysis) recomputeAnalysis(state);
            if (!state.analysis || !state.analysis.entries.length) {
              return tr('docWbErrNoWordsAfterFilter', 'No words matched your filter settings. Try lowering minimum length or occurrences.');
            }
            if (!getExportableEntries(state).length) {
              return tr('docWbErrNoSelected', 'Please select at least one word to save.');
            }
            return true;
          }
        },
        {
          id: 'target',
          label: tr('docWbStepTarget', 'Save Target'),
          render: function (container, state) {
            var wrap = document.createElement('div');
            wrap.className = 'dwb-step-wrap';
            wrap.innerHTML =
              '<div class="dwb-mode-toggle">' +
                '<button type="button" class="dwb-mode-btn' + (state.targetMode === 'new' ? ' is-active' : '') + '" id="dwb-mode-new" data-hover-help="' + esc(tr('hhDocWbModeNew', 'Save the extracted words into a brand-new wordbank .js file.')) + '">' + esc(tr('importWbNew', 'Create new file')) + '</button>' +
                '<button type="button" class="dwb-mode-btn' + (state.targetMode === 'existing' ? ' is-active' : '') + '" id="dwb-mode-existing" data-hover-help="' + esc(tr('hhDocWbModeExisting', 'Append or merge the extracted words into an existing wordbank file.')) + '">' + esc(tr('importWbExisting', 'Add to existing file')) + '</button>' +
              '</div>' +
              '<div id="dwb-target-new" style="' + (state.targetMode === 'new' ? '' : 'display:none') + '">' +
                '<div class="dwb-field">' +
                  '<label>' + esc(tr('importWbFileName', 'File name *')) + '</label>' +
                  '<input type="text" id="dwb-new-filename" value="' + esc(state.newFilename) + '" placeholder="e.g. chapter1-vocab" data-hover-help="' + esc(tr('hhDocWbNewFilename', 'Name for the new wordbank file (the .js extension is added automatically).')) + '" />' +
                  '<small class="dwb-hint">' + esc(tr('importWbFileNameHint', '.js will be added automatically')) + '</small>' +
                '</div>' +
              '</div>' +
              '<div id="dwb-target-existing" style="' + (state.targetMode === 'existing' ? '' : 'display:none') + '">' +
                '<div class="dwb-field">' +
                  '<label>' + esc(tr('importWbExistingLabel', 'Existing wordbank')) + '</label>' +
                  '<select id="dwb-existing-select" data-hover-help="' + esc(tr('hhDocWbExistingSelect', 'Choose an existing wordbank file to update with these words.')) + '"><option value="">' + esc(tr('loading', 'Loading...')) + '</option></select>' +
                '</div>' +
                '<div class="dwb-field" style="margin-top:10px;">' +
                  '<label>' + esc(tr('docWbConflictLabel', 'When word already exists')) + '</label>' +
                  '<select id="dwb-conflict-mode" data-hover-help="' + esc(tr('hhDocWbConflictMode', 'Choose whether duplicate words overwrite existing entries or are skipped.')) + '">' +
                    '<option value="overwrite">' + esc(tr('docWbConflictOverwrite', 'Update / Overwrite with new fields')) + '</option>' +
                    '<option value="skip">' + esc(tr('docWbConflictSkip', 'Skip existing words')) + '</option>' +
                  '</select>' +
                '</div>' +
              '</div>' +
              '<div class="dwb-field" style="margin-top:12px;padding-top:12px;border-top:1.5px dashed #ccc;">' +
                '<label class="dwb-check-lbl" data-hover-help="' + esc(tr('hhDocWbLinkEnable', 'Create a Links & Tags connection between the saved wordbank and an App Document or Book.')) + '"><input type="checkbox" id="dwb-link-enable"' + (state.linkToAppDoc ? ' checked' : '') + ' /> ' + esc(tr('docWbLinkToAppDoc', 'Link wordbank to an App Document / Book (Links & Tags)')) + '</label>' +
                '<select id="dwb-link-select" style="margin-top:6px;' + (state.linkToAppDoc ? '' : 'display:none') + '" data-hover-help="' + esc(tr('hhDocWbLinkSelect', 'Select the App Document or Book to link with this wordbank.')) + '"><option value="">' + esc(tr('loading', 'Loading...')) + '</option></select>' +
              '</div>';
            container.appendChild(wrap);

            var btnNew = wrap.querySelector('#dwb-mode-new');
            var btnEx = wrap.querySelector('#dwb-mode-existing');
            var boxNew = wrap.querySelector('#dwb-target-new');
            var boxEx = wrap.querySelector('#dwb-target-existing');
            var selEx = wrap.querySelector('#dwb-existing-select');
            var newInp = wrap.querySelector('#dwb-new-filename');
            var confSel = wrap.querySelector('#dwb-conflict-mode');
            var linkChk = wrap.querySelector('#dwb-link-enable');
            var linkSel = wrap.querySelector('#dwb-link-select');

            confSel.value = state.conflictMode;

            function setMode(m) {
              state.targetMode = m;
              btnNew.classList.toggle('is-active', m === 'new');
              btnEx.classList.toggle('is-active', m === 'existing');
              boxNew.style.display = m === 'new' ? '' : 'none';
              boxEx.style.display = m === 'existing' ? '' : 'none';
            }

            btnNew.addEventListener('click', function () { setMode('new'); });
            btnEx.addEventListener('click', function () { setMode('existing'); });
            newInp.addEventListener('input', function () { state.newFilename = newInp.value; });
            selEx.addEventListener('change', function () { state.existingFilename = selEx.value; });
            confSel.addEventListener('change', function () { state.conflictMode = confSel.value; });
            linkChk.addEventListener('change', function () {
              state.linkToAppDoc = linkChk.checked;
              linkSel.style.display = state.linkToAppDoc ? '' : 'none';
            });
            linkSel.addEventListener('change', function () {
              state.linkTargetKey = linkSel.value;
            });

            function populateLinkSelect(docs) {
              linkSel.innerHTML = '<option value="">' + esc(tr('docWbLinkNone', '— None —')) + '</option>';
              (docs || []).forEach(function (d) {
                var opt = document.createElement('option');
                opt.value = d.target + '::' + normRelPath(d.relativePath);
                var prefix = d.target === 'customBooks' ? tr('docWbBadgeBooks', 'Books') : tr('docWbBadgeDocs', 'Docs');
                opt.textContent = '[' + prefix + '] ' + d.relativePath;
                linkSel.appendChild(opt);
              });
              if (state.linkTargetKey) {
                linkSel.value = state.linkTargetKey;
              }
            }

            if (state.appDocsLoaded) {
              populateLinkSelect(state.appDocs);
            } else {
              root.DocumentWordbankExtractor.listAppDocumentSources().then(function (docs) {
                state.appDocs = docs || [];
                state.appDocsLoaded = true;
                populateLinkSelect(state.appDocs);
              }).catch(function () {
                populateLinkSelect([]);
              });
            }

            if (root.Desktop && typeof root.Desktop.listFiles === 'function') {
              root.Desktop.listFiles('customWordbanks', { extensions: ['.js'] }).then(function (r) {
                selEx.innerHTML = '';
                var files = (r && r.ok && Array.isArray(r.files)) ? r.files : [];
                if (!files.length) {
                  selEx.innerHTML = '<option value="">' + esc(tr('importWbNoFiles', '(no files found)')) + '</option>';
                  return;
                }
                files.forEach(function (f) {
                  var fn = f.filename || f;
                  var opt = document.createElement('option');
                  opt.value = fn;
                  opt.textContent = fn.replace(/\.js$/, '');
                  selEx.appendChild(opt);
                });
                if (state.existingFilename && Array.from(selEx.options).some(function (o) { return o.value === state.existingFilename; })) {
                  selEx.value = state.existingFilename;
                } else {
                  state.existingFilename = selEx.value;
                }
              }).catch(function () {
                selEx.innerHTML = '<option value="">' + esc(tr('importWbNoFiles', '(no files found)')) + '</option>';
              });
            } else {
              selEx.innerHTML = '<option value="">' + esc(tr('importWbNoFiles', '(no files found)')) + '</option>';
            }
          },
          validate: function (state) {
            if (state.targetMode === 'new' && !(state.newFilename || '').trim()) {
              return tr('importErrNoWbFileName', 'Please enter a file name for the wordbank');
            }
            if (state.targetMode === 'existing' && !(state.existingFilename || '').trim()) {
              return tr('importErrNoWbFile', 'Please select a wordbank file');
            }
            return true;
          }
        }
      ],
      onClose: function (state) {
        if (state && state.aiAbortController) {
          try { state.aiAbortController.abort(); } catch (_) {}
          state.aiAbortController = null;
        }
        if (state && typeof state._devFeatUnsub === 'function') {
          try { state._devFeatUnsub(); } catch (_) {}
          state._devFeatUnsub = null;
        }
        if (state && state._aiPopDocClick) {
          document.removeEventListener('click', state._aiPopDocClick);
          state._aiPopDocClick = null;
        }
        if (state && state._spellPopDocClick) {
          document.removeEventListener('click', state._spellPopDocClick);
          state._spellPopDocClick = null;
        }
        if (state && typeof state._closeSpellPop === 'function') {
          try { state._closeSpellPop(); } catch (_) {}
          state._closeSpellPop = null;
        }
      },
      onFinish: async function (state) {
        var entries = getExportableEntries(state).map(function (e) {
          if (!e || (e._isProperNoun === undefined && e._properForm === undefined && e._keyness === undefined)) return e;
          var copy = Object.assign({}, e);
          delete copy._isProperNoun;
          delete copy._properForm;
          delete copy._keyness;
          return copy;
        });
        var filename = state.targetMode === 'new' ? state.newFilename : state.existingFilename;
        var res = await root.DocumentWordbankExtractor.saveWordbankRecords(entries, {
          filename: filename,
          mode: state.targetMode,
          conflictMode: state.conflictMode
        });
        if (!res || !res.ok) {
          throw new Error((res && res.error) || tr('importErrSaveFail', 'Save failed'));
        }
        if (state.linkToAppDoc && state.linkTargetKey && state.linkTargetKey.indexOf('::') !== -1) {
          var parts = state.linkTargetKey.split('::');
          await root.DocumentWordbankExtractor.linkWordbankToDocument(res.filename, parts[0], parts.slice(1).join('::'));
        }
        if (typeof root.showToast === 'function') {
          root.showToast(tr('docWbSaveSuccess', 'Wordbank saved') + ': ' + res.filename + ' (' + res.added + ' added, ' + res.updated + ' updated)');
        }
        if (typeof opts.onSaved === 'function') {
          await opts.onSaved(res);
        }
        return true;
      }
    });
  }

  root.DocumentWordbankWizard = {
    open: open
  };
})(typeof window !== 'undefined' ? window : globalThis);
