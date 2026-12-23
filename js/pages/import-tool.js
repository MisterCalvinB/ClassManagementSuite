(function () {
  'use strict';

  // ── State ──────────────────────────────────────────────────
  var currentStep = 1;
  var TOTAL_STEPS = 5;

  var MODULE_GROUPS = [
    {
      appI18nKey: 'app_adminGroups_title',
      defaultTitle: 'Administrative Group Management',
      icon: 'group-editor.svg',
      accent: 'is-blue',
      modules: [
        window.IMPORT_MODULE_ADMIN_GROUPS,
        window.IMPORT_MODULE_CLASS_GROUPS,
        window.IMPORT_MODULE_STUDENTS
      ]
    },
    {
      appI18nKey: 'app_manageDatabase_title',
      defaultTitle: 'Database Manager & Games',
      icon: 'manage-database.svg',
      accent: 'is-yellow',
      modules: [
        window.IMPORT_MODULE_WORDBANK,
        window.IMPORT_MODULE_QUIZ,
        window.IMPORT_MODULE_COMPETENCES,
        window.IMPORT_MODULE_GAPFILL,
        window.IMPORT_MODULE_DICTATION,
        window.IMPORT_MODULE_GRAMMAR,
        window.IMPORT_MODULE_SENTENCE,
        window.IMPORT_MODULE_STORY,
        window.IMPORT_MODULE_QUOTE,
        window.IMPORT_MODULE_ERROR,
        window.IMPORT_MODULE_SOUNDS
      ]
    },
    {
      appI18nKey: 'app_board_title',
      defaultTitle: 'Board',
      icon: 'board.svg',
      accent: 'is-purple',
      modules: [
        window.IMPORT_MODULE_BOOKS
      ]
    },
    {
      appI18nKey: 'app_documentEditor_title',
      defaultTitle: 'Document Editor',
      icon: 'document-editor.svg',
      accent: 'is-green',
      modules: [
        window.IMPORT_MODULE_DOCUMENTS
      ]
    },
    {
      appI18nKey: 'app_gradeSheet_title',
      defaultTitle: 'Grade Sheet',
      icon: 'grade-sheet.svg',
      accent: 'is-orange',
      modules: [
        window.IMPORT_MODULE_GRADE_SHEET_CRITERIA
      ]
    }
  ];

  var MODULE_ICONS = {
    adminGroups: 'admin-groups.svg',
    classGroups: 'groups.svg',
    students: 'user-check.svg',
    wordbank: 'word-card.svg',
    quiz: 'quiz.svg',
    competences: 'competence-portfolio.svg',
    gapfill: 'gapfill.svg',
    dictation: 'dictation.svg',
    grammar: 'grammar.svg',
    sentence: 'sentence.svg',
    story: 'book.svg',
    quote: 'quote.svg',
    error: 'error.svg',
    sounds: 'volume.svg',
    books: 'library.svg',
    documents: 'document-editor.svg',
    gradeSheetCriteria: 'grade-sheet.svg'
  };

  var MODULE_ACCENTS = {};
  MODULE_GROUPS.forEach(function (grp) {
    grp.modules.forEach(function (m) {
      if (m) MODULE_ACCENTS[m.id] = grp.accent || 'is-blue';
    });
  });

  var MODULES = [];
  MODULE_GROUPS.forEach(function (grp) {
    grp.modules.forEach(function (m) {
      if (m) MODULES.push(m);
    });
  });

  var selectedModule = MODULES[0];
  var groupMode = 'new'; // 'new' | 'existing'
  var wbMode = 'new'; // 'new' | 'existing'
  var parsedFile = null; // {headers, rows}
  var currentSourceFile = null; // raw File reference (used by Visual PDF Table Mapper)
  var columnMapping = {}; // {fieldKey: colIndex|null}
  var excludedRows = new Set(); // raw row indices excluded from import
  var mappedRows = []; // array of {fieldKey: value} objects
  var conflictDecisions = {}; // {rowIndex: 'skip'|'overwrite'|'new'}
  var existingStudents = []; // loaded from students.js
  var existingGroups = null; // loaded class-groups data
  var existingWordbank = []; // loaded from selected wb file
  var existingWbFiles = []; // list of existing filenames in active target

  // ── i18n helper ────────────────────────────────────────────
  function tt(key, fallback) {
    return (typeof t === 'function' ? t(key) : null) || fallback || key;
  }

  // ── Init ───────────────────────────────────────────────────
  function init() {
    buildDestCards();
    loadExistingData();
    setupDropZone();
    updateProgressBar();
    updateFooterButtons();
    if (typeof applyI18n === 'function') applyI18n();
    if (typeof initHamburger === 'function') initHamburger('app-hamburger');
    if (window._cmtApplyNavBrand) window._cmtApplyNavBrand();
    initKeyboardShortcuts();

    var urlParams = new URLSearchParams(window.location.search);
    var destParam = urlParams.get('dest');
    if (destParam) {
      var matchMod = MODULES.find(function (m) { return m && m.id === destParam; });
      if (matchMod) {
        selectModule(matchMod);
      }
    }
  }

  function buildDestCards() {
    var container = document.getElementById('dest-options');
    if (!container) return;
    container.innerHTML = '';
    var DESCS = {
      adminGroups: tt('importDestAdminGroupsDesc', 'Import student data to feed columns of Administrative Groups'),
      students: tt('importDestStudentsDesc', 'Add students to the student roster'),
      classGroups: tt('importDestClassGroupsDesc', 'Import students and assign them to a class group'),
      wordbank: tt('importDestWordbankDesc', 'Add vocabulary words to a custom wordbank file'),
      quiz: tt('importDestQuizDesc', 'Add questions to a custom quiz file'),
      gapfill: tt('importDestGapfillDesc', 'Add gap-fill exercises to a custom bank'),
      quote: tt('importDestQuoteDesc', 'Add quotes to a custom quote bank'),
      error: tt('importDestErrorDesc', 'Add error correction exercises to a custom bank'),
      dictation: tt('importDestDictationDesc', 'Add dictation texts to a custom bank'),
      grammar: tt('importDestGrammarDesc', 'Add grammar points to a custom bank'),
      sentence: tt('importDestSentenceDesc', 'Add sentence ordering exercises to a custom bank'),
      story: tt('importDestStoryDesc', 'Add story metadata to a custom story bank'),
      sounds: tt('importDestSoundsDesc', 'Copy audio files into the custom sounds folder'),
      documents: tt('importDestDocumentsDesc', 'Copy document files into the Document Editor'),
      books: tt('importDestBooksDesc', 'Copy book and text files into user/custom-data/books'),
      gradeSheetCriteria: tt('importDestGradeSheetCriteriaDesc', 'Import grading criteria descriptors, grades, colors, and point limits'),
      competences: tt('importDestCompetencesDesc', 'Import syllabus competences, standards, and descriptors for Lesson Creator & Database Manager')
    };

    MODULE_GROUPS.forEach(function (grp) {
      var groupEl = document.createElement('div');
      groupEl.className = 'dest-group';

      var titleEl = document.createElement('div');
      titleEl.className = 'dest-group-title';
      if (grp.icon) {
        var gImg = document.createElement('img');
        gImg.src = '../assets/icons/' + grp.icon;
        gImg.alt = '';
        gImg.className = 'dest-group-icon';
        titleEl.appendChild(gImg);
      }
      var gSpan = document.createElement('span');
      gSpan.textContent = tt(grp.appI18nKey, grp.defaultTitle);
      titleEl.appendChild(gSpan);
      groupEl.appendChild(titleEl);

      var cardsGrid = document.createElement('div');
      cardsGrid.className = 'dest-group-cards';

      grp.modules.forEach(function (mod) {
        if (!mod) return;
        var isSelected = (selectedModule && selectedModule.id === mod.id);
        var iconFile = MODULE_ICONS[mod.id] || grp.icon || 'import-tool.svg';
        var accentCls = grp.accent || 'is-blue';
        var card = document.createElement('label');
        card.className = 'dest-card' + (isSelected ? ' selected' : '');
        card.dataset.modId = mod.id;
        card.innerHTML =
          '<input type="radio" name="dest" value="' + mod.id + '"' + (isSelected ? ' checked' : '') + '>' +
          '<span class="dest-card-icon ' + accentCls + '"><img src="../assets/icons/' + iconFile + '" alt=""></span>' +
          '<div class="dest-card-body">' +
            '<div class="dest-card-label">' + tt(mod.i18nKey, mod.id) + '</div>' +
            '<div class="dest-card-desc">' + (DESCS[mod.id] || '') + '</div>' +
          '</div>';
        card.addEventListener('click', function () { selectModule(mod, true); });
        cardsGrid.appendChild(card);
      });

      groupEl.appendChild(cardsGrid);
      container.appendChild(groupEl);
    });
  }

  function findAdminGroupId(data) {
    var cgData = data || existingGroups;
    if (!cgData || !cgData.classGroupsMeta) return null;
    var meta = cgData.classGroupsMeta;
    var keys = Object.keys(meta);
    var activeAdmin = keys.find(function (id) { return meta[id] && meta[id].isAdminGroup && !meta[id].archived; });
    if (activeAdmin) return activeAdmin;
    var anyAdmin = keys.find(function (id) { return meta[id] && meta[id].isAdminGroup; });
    if (anyAdmin) return anyAdmin;
    return null;
  }

  function updateAdminGroupInfo() {
    var nameEl = document.getElementById('admin-group-target-name');
    var subEl = document.getElementById('admin-group-target-sub');
    if (!nameEl || !subEl) return;
    var gId = findAdminGroupId();
    if (gId && existingGroups && existingGroups.classGroupsMeta && existingGroups.classGroupsMeta[gId]) {
      var g = existingGroups.classGroupsMeta[gId];
      nameEl.textContent = (g.name || gId);
      subEl.textContent = tt('importAdminGroupTargetDesc', 'Automatically targets the class marked as administrative in Group Editor.');
    } else {
      nameEl.textContent = tt('importDestAdminGroups', 'Administrative Groups');
      subEl.textContent = tt('importAdminGroupAutoCreateDesc', 'Will automatically link to the administrative class in Group Editor.');
    }
  }

  function selectModule(mod, openModal) {
    selectedModule = mod;
    document.querySelectorAll('.dest-card').forEach(function (c) {
      c.classList.toggle('selected', c.dataset.modId === mod.id);
    });
    var hasGrp = !!mod.hasGroupStep && !mod.isFileCopy && mod.id !== 'adminGroups';
    var hasAdm = mod.id === 'adminGroups';
    var hasWb = !!mod.hasWbStep && !mod.isFileCopy;

    var grpOpts = document.getElementById('group-options');
    if (grpOpts) grpOpts.classList.toggle('visible', hasGrp);
    var admInfo = document.getElementById('admin-group-info');
    if (admInfo) {
      admInfo.classList.toggle('visible', hasAdm);
      if (hasAdm) updateAdminGroupInfo();
    }
    var wbOpts = document.getElementById('wb-options');
    if (wbOpts) wbOpts.classList.toggle('visible', hasWb);
    var wbDocShortcut = document.getElementById('wb-doc-wizard-shortcut');
    if (wbDocShortcut) wbDocShortcut.style.display = (mod && mod.id === 'wordbank') ? 'flex' : 'none';
    var wbDocBanner = document.getElementById('wb-doc-wizard-banner');
    if (wbDocBanner) wbDocBanner.style.display = (mod && mod.id === 'wordbank') ? 'flex' : 'none';
    if (hasWb) {
      var pickLabel = document.getElementById('wb-pick-label');
      if (pickLabel) pickLabel.textContent = tt(mod.filePickerLabelKey || 'importWbPickLabel', 'Target file');
      setWbMode(wbMode);
      loadWbFiles();
    }
    var noExtra = document.getElementById('dest-no-extra-info');
    var noExtraText = document.getElementById('dest-no-extra-text');
    if (noExtra && noExtraText) {
      var showNoExtra = !hasGrp && !hasAdm && !hasWb;
      noExtra.style.display = showNoExtra ? 'flex' : 'none';
      if (showNoExtra) {
        noExtraText.textContent = mod.isFileCopy
          ? tt('importModalFileCopyDesc', 'Direct file import. Click Pick Files to choose files to copy into your workspace.')
          : tt('importModalNoExtraDesc', 'Ready to import. Click Next to upload and map your file.');
      }
    }
    if (typeof mod.loadExisting === 'function') {
      mod.loadExisting().catch(function (e) { console.warn('Failed to load module existing data:', e); });
    }
    updateFooterButtons();
    if (openModal) {
      openDestConfigModal(mod);
    }
  }

  function openDestConfigModal(mod) {
    var modal = document.getElementById('dest-config-modal');
    if (!modal || !mod) return;
    var iconWrap = document.getElementById('dest-modal-icon');
    var titleEl = document.getElementById('dest-modal-title');
    var descEl = document.getElementById('dest-modal-desc');
    var btnContinue = document.getElementById('dest-modal-continue');

    if (iconWrap) {
      var iconFile = MODULE_ICONS[mod.id] || 'import-tool.svg';
      var accentCls = MODULE_ACCENTS[mod.id] || 'is-blue';
      iconWrap.className = 'dest-modal-icon ' + accentCls;
      iconWrap.innerHTML = '<img src="../assets/icons/' + iconFile + '" alt="">';
    }
    if (titleEl) titleEl.textContent = tt(mod.i18nKey, mod.id);
    if (descEl) {
      var cardDesc = document.querySelector('.dest-card[data-mod-id="' + mod.id + '"] .dest-card-desc');
      descEl.textContent = cardDesc ? cardDesc.textContent : '';
    }
    clearError('err-dest-modal');
    clearError('err-step1');
    if (btnContinue) {
      btnContinue.textContent = mod.isFileCopy
        ? tt('importBtnPickFiles', 'Pick Files…')
        : tt('importBtnNext', 'Next →');
    }

    modal.style.display = 'flex';

    setTimeout(function () {
      if (mod.hasGroupStep && !mod.isFileCopy && mod.id !== 'adminGroups' && groupMode === 'new') {
        var gn = document.getElementById('grp-name');
        if (gn) gn.focus();
      } else if (mod.hasWbStep && !mod.isFileCopy && wbMode === 'new') {
        var wn = document.getElementById('wb-new-name');
        if (wn) wn.focus();
      } else if (btnContinue) {
        btnContinue.focus();
      }
    }, 20);
  }

  function closeDestConfigModal() {
    var modal = document.getElementById('dest-config-modal');
    if (modal) modal.style.display = 'none';
    clearError('err-dest-modal');
  }

  function confirmDestConfigModal() {
    if (!validateStep1()) {
      var stepErr = document.getElementById('err-step1');
      if (stepErr && stepErr.textContent) {
        showError('err-dest-modal', stepErr.textContent);
      }
      return;
    }
    closeDestConfigModal();
    goNext();
  }

  function setWbMode(mode) {
    wbMode = mode;
    document.getElementById('wb-btn-new').classList.toggle('active', mode === 'new');
    document.getElementById('wb-btn-existing').classList.toggle('active', mode === 'existing');
    document.getElementById('wb-new-fields').style.display = mode === 'new' ? '' : 'none';
    document.getElementById('wb-existing-fields').style.display = mode === 'existing' ? '' : 'none';
    if (mode === 'new') existingWordbank = [];
  }

  async function loadWbFiles() {
    var target = selectedModule.target || 'customWordbanks';
    var sel = document.getElementById('wb-existing-select');
    sel.innerHTML = '<option value="">' + esc(tt('loading', 'Loading…')) + '</option>';
    existingWordbank = [];
    existingWbFiles = [];
    try {
      var r = await Desktop.listFiles(target, { extensions: ['.js'] });
      if (r && r.ok && Array.isArray(r.files) && r.files.length) {
        sel.innerHTML = '';
        r.files.forEach(function (f) {
          var fname = f.filename || f;
          existingWbFiles.push(fname.toLowerCase());
          var opt = document.createElement('option');
          opt.value = fname;
          opt.textContent = fname.replace(/\.js$/, '');
          sel.appendChild(opt);
        });
        onWbExistingChange();
      } else {
        sel.innerHTML = '<option value="">' + esc(tt('importWbNoFiles', '(no files found)')) + '</option>';
      }
    } catch (e) {
      sel.innerHTML = '<option value="">' + esc(tt('importWbNoFiles', '(no files found)')) + '</option>';
    }
  }

  function onWbNewNameChange() {
    existingWordbank = [];
  }

  async function onWbExistingChange() {
    existingWordbank = [];
    var filename = document.getElementById('wb-existing-select').value;
    if (!filename) return;
    var target = selectedModule.target || 'customWordbanks';
    var varNames = Array.isArray(selectedModule.varNames) && selectedModule.varNames.length
      ? selectedModule.varNames.slice()
      : [];
    if (selectedModule.varName && varNames.indexOf(selectedModule.varName) === -1) {
      varNames.unshift(selectedModule.varName);
    }
    if (!varNames.length) varNames = ['customVocabBank'];
    try {
      var r = await Desktop.readText(target, filename);
      if (r && r.ok && r.content) {
        var content = String(r.content).trim();
        // Raw JSON fallback
        if (content.charAt(0) === '[' || content.charAt(0) === '{') {
          try {
            var parsed = JSON.parse(content);
            if (Array.isArray(parsed)) { existingWordbank = parsed; return; }
            if (parsed && typeof parsed === 'object') {
              var arrKey = Object.keys(parsed).find(function (k) { return Array.isArray(parsed[k]); });
              if (arrKey) { existingWordbank = parsed[arrKey]; return; }
            }
          } catch (_) {}
        }
        // Try all known variable names (canonical + legacy) plus window.* aliases
        var checks = varNames.map(function (v) {
          return 'try { if (typeof ' + v + ' !== "undefined" && Array.isArray(' + v + ')) return ' + v + '; } catch(_) {}\n' +
                 'try { if (typeof window !== "undefined" && Array.isArray(window[' + JSON.stringify(v) + '])) return window[' + JSON.stringify(v) + ']; } catch(_) {}';
        }).join('\n');
        var fn = new Function(r.content + '\n;\n' + checks + '\nreturn null;');
        var loaded = fn();
        if (Array.isArray(loaded)) {
          existingWordbank = loaded;
          return;
        }
        // Last-resort: detect top-level const/let/var <name> = [...]
        var m = r.content.match(/(?:const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*\[/);
        if (m && m[1]) {
          var fn2 = new Function(r.content + '\n; try { return Array.isArray(' + m[1] + ') ? ' + m[1] + ' : []; } catch(_) { return []; }');
          existingWordbank = fn2() || [];
        }
      }
    } catch (e) { existingWordbank = []; }
  }

  async function loadExistingData() {
    var sr = await ImportUtils.loadStudentRoster();
    existingStudents = sr.data || [];
    var cg = await ImportUtils.loadClassGroupsData();
    existingGroups = cg.data;
    populateExistingGroupDropdown();
    prefillYear();
    if (selectedModule && selectedModule.id === 'adminGroups') {
      updateAdminGroupInfo();
    }
  }

  function prefillYear() {
    var yearInput = document.getElementById('grp-year');
    if (existingGroups && existingGroups.activeYear && yearInput) {
      yearInput.value = existingGroups.activeYear;
    }
    var semSel = document.getElementById('grp-semester');
    if (existingGroups && existingGroups.activeSemester && semSel) {
      semSel.value = String(existingGroups.activeSemester);
    }
  }

  function populateExistingGroupDropdown() {
    var sel = document.getElementById('grp-existing-select');
    sel.innerHTML = '';
    if (!existingGroups || !existingGroups.classGroupsMeta) {
      sel.innerHTML = '<option value="">' + esc(tt('importGroupNoGroups', '(no groups found)')) + '</option>';
      return;
    }
    var meta = existingGroups.classGroupsMeta;
    var entries = Object.keys(meta).filter(function (id) { return !meta[id].archived; });
    if (!entries.length) {
      sel.innerHTML = '<option value="">' + esc(tt('importGroupNoGroups', '(no active groups)')) + '</option>';
      return;
    }
    entries.forEach(function (id) {
      var opt = document.createElement('option');
      opt.value = id;
      opt.textContent = meta[id].name || id;
      sel.appendChild(opt);
    });
  }

  // ── Group mode toggle ───────────────────────────────────────
  function setGroupMode(mode) {
    groupMode = mode;
    document.getElementById('grp-btn-new').classList.toggle('active', mode === 'new');
    document.getElementById('grp-btn-existing').classList.toggle('active', mode === 'existing');
    document.getElementById('grp-new-fields').style.display = mode === 'new' ? '' : 'none';
    document.getElementById('grp-existing-fields').style.display = mode === 'existing' ? '' : 'none';
  }

  // ── File upload ─────────────────────────────────────────────
  function setupDropZone() {
    var zone = document.getElementById('drop-zone');
    var input = document.getElementById('file-input');
    if (!zone || !input) return;

    zone.addEventListener('dragover', function (e) { e.preventDefault(); zone.classList.add('dragover'); });
    zone.addEventListener('dragleave', function () { zone.classList.remove('dragover'); });
    zone.addEventListener('drop', function (e) {
      e.preventDefault(); zone.classList.remove('dragover');
      var files = e.dataTransfer.files;
      if (files.length) handleFile(files[0]);
    });
    zone.addEventListener('click', function (e) {
      if (e.target && e.target.closest('.drop-browse')) return;
      input.click();
    });
    input.addEventListener('change', function () {
      if (input.files.length) {
        handleFile(input.files[0]);
        input.value = '';
      }
    });
  }

  async function handleFile(file) {
    excludedRows = new Set();
    columnMapping = {};
    currentSourceFile = file || null;
    updatePdfMapperBar();
    clearError('err-step2');
    document.getElementById('file-info-name').textContent = file.name;
    document.getElementById('file-info').classList.add('visible');
    document.getElementById('drop-zone').classList.add('has-file');

    var ext = (file.name || '').split('.').pop().toLowerCase();
    var isWordbank = selectedModule && selectedModule.id === 'wordbank';
    var isDocExt = (ext === 'epub' || ext === 'txt' || ext === 'md' || ext === 'markdown');

    if (isWordbank && isDocExt && window.DocumentWordbankExtractor) {
      try {
        var rawRes = await DocumentWordbankExtractor.extractRawTextFromFile(file);
        var analysis = DocumentWordbankExtractor.analyzeTextToWordbank(rawRes.text || '', {
          theme: file.name.replace(/\.[^.]+$/, '')
        });
        parsedFile = DocumentWordbankExtractor.toTableRows(analysis.entries);
        buildStartRowControls();
        buildRawPreview();
        return;
      } catch (err) {
        showError('err-step2', tt('importErrParseFail', 'Could not parse file') + (err && err.message ? ': ' + err.message : ''));
        parsedFile = null;
        return;
      }
    }

    var result = await ImportUtils.parseFile(file);
    if (isWordbank && ext === 'pdf' && (!result.ok || !result.headers || result.headers.length <= 1) && window.DocumentWordbankExtractor) {
      try {
        var pdfRaw = await DocumentWordbankExtractor.extractRawTextFromFile(file);
        var pdfAnalysis = DocumentWordbankExtractor.analyzeTextToWordbank(pdfRaw.text || '', {
          theme: file.name.replace(/\.[^.]+$/, '')
        });
        if (pdfAnalysis.entries.length) {
          parsedFile = DocumentWordbankExtractor.toTableRows(pdfAnalysis.entries);
          buildStartRowControls();
          buildRawPreview();
          return;
        }
      } catch (_) {}
    }

    if (!result.ok) {
      showError('err-step2', tt('importErrParseFail', 'Could not parse file') + (result.error ? ': ' + result.error : ''));
      parsedFile = null;
      return;
    }
    parsedFile = result;
    updatePdfMapperBar();
    buildStartRowControls();
    buildRawPreview();
  }

  function updatePdfMapperBar() {
    var bar = document.getElementById('pdf-visual-mapper-bar');
    if (!bar) return;
    var isPdf = !!(currentSourceFile && /\.pdf$/i.test(currentSourceFile.name || ''));
    bar.classList.toggle('visible', isPdf);
  }

  async function openPdfVisualMapper() {
    if (!currentSourceFile || !window.PdfTableMapper || typeof window.PdfTableMapper.open !== 'function') return;
    var mapped = await window.PdfTableMapper.open(currentSourceFile);
    if (!mapped || !mapped.ok) return;
    parsedFile = mapped;
    excludedRows = new Set();
    columnMapping = {};
    buildStartRowControls();
    buildRawPreview();
    if (window.showToast) {
      window.showToast(tt('pdfMapperAppliedToast', 'Table markers applied. Review the extracted preview below.'));
    }
  }

  function clearFile() {
    parsedFile = null;
    currentSourceFile = null;
    excludedRows = new Set();
    columnMapping = {};
    updatePdfMapperBar();
    document.getElementById('file-input').value = '';
    document.getElementById('file-info').classList.remove('visible');
    document.getElementById('drop-zone').classList.remove('has-file');
    document.getElementById('raw-preview-wrap').classList.remove('visible');
    var startRowCtrl = document.getElementById('start-row-controls');
    if (startRowCtrl) startRowCtrl.style.display = 'none';
    clearError('err-step2');
  }

  function buildStartRowControls() {
    var container = document.getElementById('start-row-controls');
    var select = document.getElementById('start-row-select');
    if (!container || !select) return;

    if (!parsedFile || !parsedFile.rawRows || parsedFile.rawRows.length <= 1) {
      container.style.display = 'none';
      return;
    }

    container.style.display = 'block';
    select.innerHTML = '';

    var maxOptions = Math.min(parsedFile.rawRows.length, 30);
    for (var i = 0; i < maxOptions; i++) {
      var rowArr = parsedFile.rawRows[i] || [];
      var previewStr = rowArr.filter(function (c) { return c && String(c).trim(); }).slice(0, 5).join(' | ');
      if (!previewStr) previewStr = '(Empty row)';
      if (previewStr.length > 55) previewStr = previewStr.substring(0, 52) + '...';

      var opt = document.createElement('option');
      opt.value = String(i);
      var isH = (i === parsedFile.headerRowIdx);
      opt.textContent = 'Row ' + (i + 1) + (isH ? ' (' + tt('importRowHeaderTag', 'Header Row') + ')' : '') + ': ' + previewStr;
      if (isH) opt.selected = true;
      select.appendChild(opt);
    }
  }

  function onStartRowSelectChange(newHeaderIdx) {
    if (!parsedFile) return;
    var idx = parseInt(newHeaderIdx, 10);
    if (isNaN(idx)) return;
    ImportUtils.setStartRow(parsedFile, idx);
    excludedRows = new Set();
    columnMapping = {};
    buildStartRowControls();
    buildRawPreview();
  }

  function buildRawPreview() {
    if (!parsedFile) return;
    var wrap = document.getElementById('raw-preview-wrap');
    var table = document.getElementById('raw-preview-table');
    if (!wrap || !table) return;

    var rawRows = parsedFile.rawRows || [parsedFile.headers].concat(parsedFile.rows);
    var headerIdx = parsedFile.headerRowIdx || 0;
    var PREVIEW_MAX = Math.min(rawRows.length, Math.max(headerIdx + 12, 15));

    var maxCols = 0;
    for (var r = 0; r < PREVIEW_MAX; r++) {
      if (rawRows[r] && rawRows[r].length > maxCols) maxCols = rawRows[r].length;
    }
    if (maxCols === 0 && parsedFile.headers) maxCols = parsedFile.headers.length;

    var headHtml = '<tr><th style="width:140px; text-align:center;">' + esc(tt('importStep4Status', 'Role / Row')) + '</th>';
    for (var c = 0; c < maxCols; c++) {
      var hName = (parsedFile.headers && parsedFile.headers[c]) ? parsedFile.headers[c] : ('Col ' + (c + 1));
      headHtml += '<th>' + esc(hName) + '</th>';
    }
    headHtml += '</tr>';

    var bodyHtml = '';
    for (var i = 0; i < PREVIEW_MAX; i++) {
      var isHeader = (i === headerIdx);
      var isClutter = (i < headerIdx);
      var rowClass = isHeader ? 'header-row-selected' : (isClutter ? 'clutter-row clickable-row' : 'clickable-row');

      var badgeHtml = '';
      if (isHeader) {
        badgeHtml = '<span class="row-badge-header">' + esc(tt('importRowHeaderTag', ' Header')) + ' (#' + (i + 1) + ')</span>';
      } else if (isClutter) {
        badgeHtml = '<span class="row-badge-clutter">' + esc(tt('importRowClutterTag', 'Skipped')) + ' (#' + (i + 1) + ')</span><button type="button" class="btn-use-header" data-row-idx="' + i + '" title="' + esc(tt('importRowUseAsHeader', 'Use as Header')) + '"></button>';
      } else {
        badgeHtml = '<span class="row-badge-data">' + esc(tt('importRowDataTag', 'Data')) + ' ' + (i - headerIdx) + ' (#' + (i + 1) + ')</span><button type="button" class="btn-use-header" data-row-idx="' + i + '" title="' + esc(tt('importRowUseAsHeader', 'Use as Header')) + '"></button>';
      }

      bodyHtml += '<tr class="' + rowClass + '" data-row-idx="' + i + '" title="' + esc(isHeader ? 'Active Header Row' : 'Click to set as Header Row') + '">';
      bodyHtml += '<td class="row-role-cell" style="text-align:center;">' + badgeHtml + '</td>';

      var cells = rawRows[i] || [];
      for (var col = 0; col < maxCols; col++) {
        var val = cells[col] !== undefined && cells[col] !== null ? String(cells[col]).trim() : '';
        bodyHtml += '<td>' + esc(val.substring(0, 60)) + '</td>';
      }
      bodyHtml += '</tr>';
    }

    var statsHtml = '<div class="preview-stats-bar">' +
      '<span> ' + esc(tt('importRowHeaderTag', 'Header Row')) + ': <strong>#' + (headerIdx + 1) + '</strong> (' + esc(parsedFile.headers.join(' | ').substring(0, 45)) + '...)</span>' +
      '<span> <strong>' + parsedFile.rows.length + '</strong> ' + esc(tt('importRowsTotal', 'data rows')) + (headerIdx > 0 ? (' (' + headerIdx + ' ' + esc(tt('importRowsExcluded', 'clutter rows skipped')) + ')') : '') + '</span>' +
      '</div>';

    table.innerHTML = '<thead>' + headHtml + '</thead><tbody>' + bodyHtml + '</tbody>';
    if (!table._startRowDelegated) {
      table._startRowDelegated = true;
      table.addEventListener('click', function (e) {
        var btn = e.target.closest('.btn-use-header');
        var rowEl = btn || e.target.closest('tr[data-row-idx]');
        if (!rowEl) return;
        if (btn) e.stopPropagation();
        var idx = parseInt(rowEl.getAttribute('data-row-idx'), 10);
        if (!isNaN(idx)) {
          onStartRowSelectChange(idx);
        }
      });
    }

    var existingStats = wrap.querySelector('.preview-stats-bar');
    if (existingStats) existingStats.remove();
    wrap.appendChild(document.createRange().createContextualFragment(statsHtml));
    wrap.classList.add('visible');
  }

  // ── Column mapping ──────────────────────────────────────────
  function buildMappingUI() {
    if (!parsedFile) return;
    var fields = selectedModule.fields;
    var headers = parsedFile.headers;

    // Preserve any manual mappings already defined in columnMapping
    var newMapping = ImportUtils.autoDetectMapping(headers, fields);
    fields.forEach(function (field) {
      if (columnMapping[field.key] && typeof columnMapping[field.key] === 'object' && columnMapping[field.key].type === 'manual') {
        newMapping[field.key] = columnMapping[field.key];
      }
    });
    columnMapping = newMapping;

    var tbody = document.getElementById('mapping-tbody');
    tbody.innerHTML = '';
    fields.forEach(function (field) {
      var valSpec = columnMapping[field.key];
      var isManual = valSpec && typeof valSpec === 'object' && valSpec.type === 'manual';
      var isAuto = !isManual && valSpec !== null && valSpec !== undefined;
      var label = tt(field.i18nKey, field.key);
      var tr = document.createElement('tr');

      var tdField = document.createElement('td');
      tdField.innerHTML = esc(label) + (field.required ? '<span class="req-star">*</span>' : '');
      if (isAuto) tdField.innerHTML += '<span class="auto-tag">' + esc(tt('importStep3AutoDetect', '')) + '</span>';

      var tdSel = document.createElement('td');
      var container = document.createElement('div');
      container.style.display = 'flex';
      container.style.flexDirection = 'column';
      container.style.gap = '6px';

      var sel = document.createElement('select');
      sel.className = 'mapping-select' +
        (isAuto ? ' auto-matched' : '') +
        (isManual ? ' manually-mapped' : '');
      sel.dataset.fieldKey = field.key;

      var skipOpt = document.createElement('option');
      skipOpt.value = '-1';
      skipOpt.textContent = tt('importStep3Skip', '(skip)');
      sel.appendChild(skipOpt);

      headers.forEach(function (h, i) {
        var opt = document.createElement('option');
        opt.value = String(i);
        opt.textContent = h || ('Col ' + (i + 1));
        sel.appendChild(opt);
      });

      var manualOpt = document.createElement('option');
      manualOpt.value = '__manual__';
      manualOpt.textContent = tt('importStep3Manual', '— Manually input value —');
      sel.appendChild(manualOpt);

      sel.value = isManual ? '__manual__' : (isAuto ? String(valSpec) : '-1');

      var manualWrap = document.createElement('div');
      manualWrap.className = 'manual-input-wrap';
      manualWrap.style.display = isManual ? 'block' : 'none';

      var input;
      if (field.type === 'boolean') {
        var lbl = document.createElement('label');
        lbl.className = 'manual-input-checkbox-label';

        input = document.createElement('input');
        input.type = 'checkbox';
        if (isManual) {
          input.checked = !!valSpec.value;
        }

        var textSpan = document.createElement('span');
        textSpan.textContent = tt('importStep3ManualBooleanTrue', 'Set to True');

        lbl.appendChild(input);
        lbl.appendChild(textSpan);
        manualWrap.appendChild(lbl);
      } else {
        input = document.createElement('input');
        input.type = field.type === 'date' ? 'date' : 'text';
        if (field.type !== 'date') {
          input.placeholder = tt('importStep3ManualPlaceholder', 'Enter custom value...');
        }
        if (isManual) {
          input.value = valSpec.value || '';
        }
        manualWrap.appendChild(input);
      }

      var updateManualValue = function () {
        var val = field.type === 'boolean' ? input.checked : input.value;
        columnMapping[field.key] = { type: 'manual', value: val };
        updateMappingPreview();
      };

      input.addEventListener('input', updateManualValue);
      input.addEventListener('change', updateManualValue);

      sel.addEventListener('change', function () {
        if (sel.value === '__manual__') {
          manualWrap.style.display = 'block';
          sel.classList.remove('auto-matched');
          sel.classList.add('manually-mapped');
          updateManualValue();
        } else {
          manualWrap.style.display = 'none';
          sel.classList.remove('manually-mapped');
          sel.classList.remove('auto-matched');
          columnMapping[field.key] = sel.value === '-1' ? null : parseInt(sel.value, 10);
          updateMappingPreview();
        }
      });

      container.appendChild(sel);
      container.appendChild(manualWrap);
      tdSel.appendChild(container);
      tr.appendChild(tdField);
      tr.appendChild(tdSel);
      tbody.appendChild(tr);
    });

    updateMappingPreview();
  }

  function updateMappingPreview() {
    if (!parsedFile) return;
    var fields = selectedModule.fields.filter(function (f) { return columnMapping[f.key] !== null && columnMapping[f.key] !== undefined; });
    if (!fields.length) {
      document.getElementById('mapping-preview-wrap').classList.remove('visible');
      document.getElementById('mapping-row-count').textContent = '';
      return;
    }

    var visibleCount = 0;
    var bodyRows = parsedFile.rows.map(function (rawRow, rawIdx) {
      var obj = {};
      fields.forEach(function (field) {
        var colIdx = columnMapping[field.key];
        var raw;
        if (colIdx && typeof colIdx === 'object' && colIdx.type === 'manual') {
          raw = colIdx.value;
        } else {
          raw = colIdx !== null && colIdx !== undefined ? rawRow[colIdx] : '';
        }
        if (field.type === 'boolean') {
          if (typeof raw === 'boolean') {
            obj[field.key] = raw;
          } else {
            raw = (raw === null || raw === undefined) ? '' : String(raw).trim();
            obj[field.key] = /^(1|true|yes|oui|ja|si|y|o)$/i.test(raw);
          }
        } else {
          obj[field.key] = (raw === null || raw === undefined) ? '' : String(raw).trim();
        }
      });

      // Filter out empty rows: if a row is completely empty in all spreadsheet-mapped columns, skip it
      var hasAnySpreadsheetValue = false;
      var hasAnyMappedSpreadsheetField = false;
      fields.forEach(function (field) {
        var colIdx = columnMapping[field.key];
        if (colIdx && typeof colIdx === 'object' && colIdx.type === 'manual') {
          // Manual field
        } else if (colIdx !== null && colIdx !== undefined) {
          hasAnyMappedSpreadsheetField = true;
          var raw = rawRow[colIdx];
          if (raw !== '' && raw !== null && raw !== undefined) {
            hasAnySpreadsheetValue = true;
          }
        }
      });
      if (hasAnyMappedSpreadsheetField && !hasAnySpreadsheetValue) return null;

      visibleCount++;
      var isExcluded = excludedRows.has(rawIdx);
      var rowClass = isExcluded ? ' class="excluded-row"' : '';
      var delTitle = esc(tt(isExcluded ? 'importRowRestore' : 'importRowDelete', isExcluded ? 'Restore' : 'Exclude'));
      var delIcon = isExcluded
        ? '<img src="../assets/icons/undo.svg" class="btn-icon" alt="" style="width:12px;height:12px;">'
        : '<img src="../assets/icons/close.svg" class="btn-icon" alt="" style="width:12px;height:12px;">';
      return '<tr' + rowClass + '>' +
        fields.map(function (f) { return '<td>' + esc(String(obj[f.key] === undefined ? '' : obj[f.key])) + '</td>'; }).join('') +
        '<td><button class="row-del-btn" data-raw-idx="' + rawIdx + '" title="' + delTitle + '">' + delIcon + '</button></td>' +
        '</tr>';
    }).filter(function (r) { return r !== null; });

    var head = '<tr>' +
      fields.map(function (f) { return '<th>' + esc(tt(f.i18nKey, f.key)) + '</th>'; }).join('') +
      '<th style="width:32px;"></th></tr>';
    var previewTbl = document.getElementById('mapping-preview-table');
    previewTbl.innerHTML = '<thead>' + head + '</thead><tbody>' + bodyRows.join('') + '</tbody>';
    if (!previewTbl._exclDelegated) {
      previewTbl._exclDelegated = true;
      previewTbl.addEventListener('click', function (e) {
        var btn = e.target.closest('.row-del-btn');
        if (!btn) return;
        var idx = parseInt(btn.getAttribute('data-raw-idx'), 10);
        if (!isNaN(idx)) {
          toggleRowExclusion(idx);
        }
      });
    }
    document.getElementById('mapping-preview-wrap').classList.add('visible');

    var exclCount = 0;
    parsedFile.rows.forEach(function (_, i) { if (excludedRows.has(i)) exclCount++; });
    var countEl = document.getElementById('mapping-row-count');
    countEl.innerHTML = visibleCount + ' ' + esc(tt('importRowsTotal', 'row(s)')) +
      (exclCount ? ' &nbsp;·&nbsp; <span class="excl-note">' + exclCount + ' ' + esc(tt('importRowsExcluded', 'excluded')) + '</span>' : '');
  }

  function toggleRowExclusion(rawIdx) {
    if (excludedRows.has(rawIdx)) { excludedRows.delete(rawIdx); } else { excludedRows.add(rawIdx); }
    updateMappingPreview();
  }

  // ── Preview & conflicts ─────────────────────────────────────
  function buildPreviewAndConflicts() {
    var activeRows = parsedFile.rows.filter(function (_, i) { return !excludedRows.has(i); });
    mappedRows = ImportUtils.applyMapping(activeRows, parsedFile.headers, columnMapping, selectedModule.fields);
    conflictDecisions = {};

    var existingByKey = {};
    var referenceList = (selectedModule && typeof selectedModule.getExistingList === 'function')
      ? selectedModule.getExistingList()
      : (selectedModule.hasWbStep ? existingWordbank : existingStudents);
    referenceList.forEach(function (s) {
      var k = selectedModule.conflictKey(s);
      existingByKey[k] = s;
    });

    var conflicts = 0;
    mappedRows.forEach(function (row, i) {
      var k = selectedModule.conflictKey(row);
      if (existingByKey[k]) {
        conflictDecisions[i] = 'skip'; // default
        conflicts++;
      }
    });

    var conflictHeader = document.getElementById('conflict-header');
    var okBanner = document.getElementById('ok-banner');
    if (conflicts > 0) {
      conflictHeader.style.display = 'flex';
      okBanner.classList.remove('visible');
      var conflictKey = selectedModule.id === 'gradeSheetCriteria'
        ? 'importStep4ConflictsCriteria'
        : (selectedModule.hasWbStep ? 'importStep4ConflictsWb' : 'importStep4Conflicts');
      var conflictFallback = selectedModule.id === 'gradeSheetCriteria'
        ? 'conflict(s) found — existing criteria matched by name'
        : (selectedModule.hasWbStep
            ? 'conflict(s) found — existing records matched'
            : 'conflict(s) found — existing students matched by name');
      document.getElementById('conflict-count-text').textContent =
        conflicts + ' ' + tt(conflictKey, conflictFallback);
    } else {
      conflictHeader.style.display = 'none';
      okBanner.classList.add('visible');
    }

    buildPreviewTable(existingByKey);
  }

  function buildPreviewTable(existingByKey) {
    var fields = selectedModule.fields.filter(function (f) { return columnMapping[f.key] !== null && columnMapping[f.key] !== undefined; });
    var head = document.getElementById('preview-rows-head');
    var body = document.getElementById('preview-rows-body');

    var thHtml = fields.map(function (f) { return '<th>' + esc(tt(f.i18nKey, f.key)) + '</th>'; }).join('');
    thHtml += '<th>' + esc(tt('importStep4Status', 'Status')) + '</th>';
    head.innerHTML = '<tr>' + thHtml + '</tr>';

    body.innerHTML = '';
    mappedRows.forEach(function (row, i) {
      var k = selectedModule.conflictKey(row);
      var isConflict = existingByKey[k] !== undefined;
      var tr = document.createElement('tr');
      if (isConflict) tr.classList.add('conflict-row');

      fields.forEach(function (f) {
        var td = document.createElement('td');
        td.textContent = row[f.key] !== undefined ? String(row[f.key]) : '';
        tr.appendChild(td);
      });

      var tdStatus = document.createElement('td');
      if (isConflict) {
        tdStatus.innerHTML = buildConflictRadio(i);
        var ext = existingByKey[k];
        var enrollments = (ext && Array.isArray(ext.enrollments)) ? ext.enrollments : [];
        if (enrollments.length > 0) {
          var pastList = enrollments.map(function (e) {
            return (e.groupName || e.groupUuid) + ' (' + (e.year || '') + (e.semester ? ' S' + e.semester : '') + ')';
          }).join(', ');
          var hint = document.createElement('div');
          hint.style.cssText = 'font-size:0.72rem;color:#2563a8;margin-top:4px;font-weight:600;';
          hint.textContent = ' ' + tt('importConflictEnrollmentHistory', 'Past groups: {list}').replace('{list}', pastList);
          tdStatus.appendChild(hint);
        }
      } else {
        tdStatus.innerHTML = '<span class="badge badge-new">' + esc(tt('importStep4New', 'New')) + '</span>';
      }
      tr.appendChild(tdStatus);
      body.appendChild(tr);
    });

    // wire up conflict radios
    body.querySelectorAll('input[type=radio]').forEach(function (radio) {
      radio.addEventListener('change', function () {
        var rowIdx = parseInt(radio.dataset.rowIdx, 10);
        conflictDecisions[rowIdx] = radio.value;
        updateConflictRowStyle(rowIdx, radio.value);
      });
      if (radio.checked) {
        var label = radio.closest('label');
        if (label) label.classList.add('selected');
      }
    });
  }

  function buildConflictRadio(i) {
    var decision = conflictDecisions[i] || 'skip';
    function opt(val, labelKey, fallback) {
      var checked = decision === val ? ' checked' : '';
      var sel = decision === val ? ' selected' : '';
      return '<label class="' + sel + '">' +
        '<input type="radio" name="cr-' + i + '" value="' + val + '" data-row-idx="' + i + '"' + checked + '>' +
        esc(tt(labelKey, fallback)) +
        '</label>';
    }
    return '<div class="conflict-radio">' +
      opt('skip', 'importConflictSkip', 'Skip') +
      opt('overwrite', 'importConflictOverwrite', 'Overwrite') +
      opt('new', 'importConflictNew', 'As new') +
      '</div>';
  }

  function updateConflictRowStyle(rowIdx, decision) {
    var rows = document.getElementById('preview-rows-body').rows;
    if (rows[rowIdx]) {
      rows[rowIdx].classList.toggle('skip-row', decision === 'skip');
      rows[rowIdx].querySelectorAll('.conflict-radio label').forEach(function (lbl) {
        var radio = lbl.querySelector('input[type=radio]');
        lbl.classList.toggle('selected', radio && radio.value === decision);
      });
    }
  }

  function applyBulkConflict(decision) {
    Object.keys(conflictDecisions).forEach(function (idx) {
      conflictDecisions[idx] = decision;
      var radios = document.querySelectorAll('input[name="cr-' + idx + '"]');
      radios.forEach(function (r) {
        r.checked = (r.value === decision);
        var lbl = r.closest('label');
        if (lbl) lbl.classList.toggle('selected', r.value === decision);
      });
      updateConflictRowStyle(parseInt(idx, 10), decision);
    });
  }

  // ── Import ──────────────────────────────────────────────────
  async function runImport() {
    if (!window.Desktop || !Desktop.isElectron()) {
      showError('err-step4', tt('importErrElectronOnly', 'This import mode requires the desktop Electron app.'));
      return;
    }

    showSaving(true);
    clearError('err-step4');

    // Modules with their own write() (wordbank, quiz, gapfill, gradeSheetCriteria, …)
    if (typeof selectedModule.write === 'function') {
      var wbFile = selectedModule.hasWbStep
        ? (wbMode === 'new'
            ? (document.getElementById('wb-new-name').value.trim().replace(/\.js$/, '') + '.js')
            : document.getElementById('wb-existing-select').value)
        : selectedModule.targetFile;
      var result = await selectedModule.write(mappedRows, conflictDecisions, {
        targetFile: wbFile,
        target: selectedModule.target,
        existingWords: existingWordbank
      });
      showSaving(false);
      if (!result.ok) {
        showError('err-step4', result.error || tt('importErrSaveFail', 'Save failed'));
        return;
      }
      document.getElementById('done-added').textContent = result.added;
      document.getElementById('done-updated').textContent = result.updated;
      document.getElementById('done-skipped').textContent = result.skipped;
      var btn = document.getElementById('btn-done-action');
      if (selectedModule.doneToolPage) {
        btn.textContent = tt(selectedModule.doneActionKey, 'Open');
        btn.style.display = '';
        window.doneAction = (function (tool) {
          return function () {
            if (window.Desktop && Desktop.isElectron()) Desktop.openTool(tool);
          };
        })(selectedModule.doneToolPage);
      } else {
        btn.textContent = tt('importBtnOpenDb', 'Open Database');
        btn.style.display = '';
        window.doneAction = function () {
          var targetPage = (selectedModule && selectedModule.id === 'wordbank') ? 'manage-database.html?type=wordbanks' : 'manage-database.html';
          if (window.Desktop && Desktop.isElectron()) Desktop.openTool(targetPage);
          else window.location.href = targetPage;
        };
      }
      goToStep(5);
      return;
    }

    var existingByKey = {};
    existingStudents.forEach(function (s) {
      existingByKey[selectedModule.conflictKey(s)] = s;
    });

    var added = 0, updated = 0, skipped = 0;
    var roster = existingStudents.slice();
    var rosterByUuid = {};
    roster.forEach(function (s) { rosterByUuid[s.uuid] = s; });

    // Build list of UUIDs for the group (only relevant for classGroups / adminGroups)
    var newGroupUuids = [];
    var rowUuidByIdx = {};

    mappedRows.forEach(function (row, i) {
      var k = selectedModule.conflictKey(row);
      var existing = existingByKey[k];
      var isConflict = !!existing;
      var decision = isConflict ? (conflictDecisions[i] || 'skip') : 'new';

      if (decision === 'skip') {
        if (isConflict && existing) newGroupUuids.push(existing.uuid);
        skipped++;
        return;
      }

      var firstName = (row.firstName || '').trim().toUpperCase();
      var lastName = (row.lastName || '').trim().toUpperCase();

      if (decision === 'overwrite' && existing) {
        var s = rosterByUuid[existing.uuid];
        if (s) {
          if (firstName) s.firstName = firstName;
          if (lastName !== undefined) s.lastName = lastName;
          if (row.customName !== undefined && row.customName !== '') s.customName = (row.customName || '').trim();
          if (row.dob !== undefined && row.dob !== '') s.dob = row.dob;
          if (row.adminClass !== undefined) s.adminClass = (row.adminClass || '').trim().toUpperCase();
          if (row.gender !== undefined && row.gender !== '') s.gender = (row.gender || '').trim().toUpperCase();
          if (row.sen !== undefined) s.sen = row.sen;
        }
        newGroupUuids.push(existing.uuid);
        rowUuidByIdx[i] = existing.uuid;
        updated++;
      } else {
        // 'new'
        var uuid = ImportUtils.generateStudentUuid();
        while (rosterByUuid[uuid]) uuid = ImportUtils.generateStudentUuid();
        var newStudent = {
          uuid: uuid,
          firstName: firstName,
          lastName: lastName,
          customName: (row.customName || '').trim(),
          dob: row.dob || '',
          adminClass: (row.adminClass || '').trim().toUpperCase(),
          gender: (row.gender || '').trim().toUpperCase(),
          sen: row.sen === true
        };
        roster.push(newStudent);
        rosterByUuid[uuid] = newStudent;
        newGroupUuids.push(uuid);
        rowUuidByIdx[i] = uuid;
        added++;
      }
    });

    var cg = existingGroups || { activeYear: '', activeSemester: null, activeSemesterStart: '', activeSemesterEnd: '', classGroupsMeta: {} };
    cg.classGroupsMeta = cg.classGroupsMeta || {};

    var adminGroupId = null;
    if (selectedModule.id === 'adminGroups') {
      adminGroupId = findAdminGroupId(cg);
      if (!adminGroupId) {
        adminGroupId = ImportUtils.generateGroupUuid();
        while (cg.classGroupsMeta[adminGroupId]) adminGroupId = ImportUtils.generateGroupUuid();
        cg.classGroupsMeta[adminGroupId] = {
          year: cg.activeYear || '',
          semester: cg.activeSemester || null,
          level: '',
          name: (typeof t === 'function' ? t('importDestAdminGroups', 'Administrative') : 'Administrative'),
          isAdminGroup: true,
          students: []
        };
      }
      var existingAdmStudents = cg.classGroupsMeta[adminGroupId].students || [];
      var existingAdmSet = new Set(existingAdmStudents);
      newGroupUuids.forEach(function (u) { if (!existingAdmSet.has(u)) existingAdmStudents.push(u); });
      cg.classGroupsMeta[adminGroupId].students = existingAdmStudents;
      cg.classGroupsMeta[adminGroupId].isAdminGroup = true;
    } else if (selectedModule.id === 'classGroups') {
      if (groupMode === 'new') {
        var groupId = ImportUtils.generateGroupUuid();
        while (cg.classGroupsMeta[groupId]) groupId = ImportUtils.generateGroupUuid();
        var semVal = document.getElementById('grp-semester').value;
        var parsedSem = (semVal === 'all' || semVal === 'both') ? 'all' : (parseInt(semVal, 10) || cg.activeSemester || null);
        cg.classGroupsMeta[groupId] = {
          year: document.getElementById('grp-year').value.trim() || (cg.activeYear || ''),
          semester: parsedSem,
          level: document.getElementById('grp-level').value.trim() || '',
          name: document.getElementById('grp-name').value.trim(),
          students: newGroupUuids
        };
      } else {
        var selId = document.getElementById('grp-existing-select').value;
        if (selId && cg.classGroupsMeta[selId]) {
          var existingGrpStudents = cg.classGroupsMeta[selId].students || [];
          var existingGrpSet = new Set(existingGrpStudents);
          newGroupUuids.forEach(function (u) { if (!existingGrpSet.has(u)) existingGrpStudents.push(u); });
          cg.classGroupsMeta[selId].students = existingGrpStudents;
        }
      }
    }

    // Sync student enrollments across groups
    if (window.ImportUtils && typeof window.ImportUtils.syncStudentEnrollments === 'function') {
      roster = ImportUtils.syncStudentEnrollments(roster, cg.classGroupsMeta);
    }

    // Save students.js
    var content = ImportUtils.buildStudentsFileContent(roster);
    var saveResult = await Desktop.saveText('user', 'students.js', content);
    if (!saveResult || !saveResult.ok) {
      showSaving(false);
      showError('err-step4', tt('importErrSaveFail', 'Save failed'));
      return;
    }
    existingStudents = roster;

    // Save class-groups.js if needed
    if (selectedModule.id === 'classGroups' || selectedModule.id === 'adminGroups') {
      var cgContent = ImportUtils.buildGroupsFileContent(cg);
      var cgSave = await Desktop.saveText('user', 'class-groups.js', cgContent);
      if (!cgSave || !cgSave.ok) {
        showSaving(false);
        showError('err-step4', tt('importErrSaveFail', 'Save failed (class-groups.js)'));
        return;
      }
      existingGroups = cg;
    }

    // If adminGroups module: save extended administrative metadata
    if (selectedModule.id === 'adminGroups') {
      try {
        var adminData = {};
        if (window.Desktop && Desktop.isElectron() && typeof Desktop.readText === 'function') {
          var adminRead = await Desktop.readText('user', 'administrative-groups.json');
          if (adminRead && adminRead.ok && adminRead.content) {
            adminData = JSON.parse(adminRead.content);
          }
        }
        adminData.students = adminData.students || {};
        var adminGroupName = (adminGroupId && cg.classGroupsMeta[adminGroupId] && cg.classGroupsMeta[adminGroupId].name) || '';
        var infractionKeys = ['lates', 'missingHomework', 'missingMaterial', 'disruptive', 'dismissals', 'unexcusedAbsence'];
        var defaultPeriodId = 'p1';
        try {
          var rawCfg = localStorage.getItem('cmt-admin-groups-config');
          if (rawCfg) {
            var parsedCfg = JSON.parse(rawCfg);
            if (parsedCfg && Array.isArray(parsedCfg.periods) && parsedCfg.periods[0] && parsedCfg.periods[0].id) {
              defaultPeriodId = parsedCfg.periods[0].id;
            }
          }
        } catch (_) {}

        mappedRows.forEach(function (row, i) {
          var uuid = rowUuidByIdx[i];
          if (!uuid) return;
          var sObj = adminData.students[uuid] || {};
          var merged = Object.assign({}, sObj, {
            firstName: (row.firstName || sObj.firstName || '').trim().toUpperCase(),
            lastName: (row.lastName || sObj.lastName || '').trim().toUpperCase(),
            dob: row.dob || sObj.dob || '',
            adminClass: row.adminClass || sObj.adminClass || adminGroupName,
            gender: row.gender || sObj.gender || '',
            sen: row.sen !== undefined ? (row.sen === true) : (sObj.sen === true),
            senDetails: row.senDetails || sObj.senDetails || '',
            studentNumber: row.studentNumber || sObj.studentNumber || '',
            regime: row.regime || sObj.regime || '',
            exitPermission: row.exitPermission || sObj.exitPermission || '',
            guardian1Name: row.guardian1Name || sObj.guardian1Name || '',
            guardian1Phone: row.guardian1Phone || sObj.guardian1Phone || '',
            guardian1Email: row.guardian1Email || sObj.guardian1Email || '',
            address: row.address || sObj.address || '',
            emergencyContact: row.emergencyContact || sObj.emergencyContact || '',
            medicalNotes: row.medicalNotes || sObj.medicalNotes || '',
            updatedAt: new Date().toISOString()
          });

          var hasInfractionUpdate = false;
          var infMap = (sObj.infractions && typeof sObj.infractions === 'object') ? Object.assign({}, sObj.infractions) : {};
          infractionKeys.forEach(function (ik) {
            if (row[ik] !== undefined && row[ik] !== '') {
              var parsedInf = parseInt(row[ik], 10);
              if (!isNaN(parsedInf) && parsedInf >= 0) {
                infMap[ik] = parsedInf;
                hasInfractionUpdate = true;
              }
            }
          });
          if (hasInfractionUpdate) {
            merged.infractions = infMap;
            var periods = (sObj.periods && typeof sObj.periods === 'object') ? JSON.parse(JSON.stringify(sObj.periods)) : {};
            var targetPid = Object.keys(periods)[0] || defaultPeriodId;
            if (!periods[targetPid]) periods[targetPid] = { infractions: {} };
            periods[targetPid].infractions = Object.assign({}, periods[targetPid].infractions || {}, infMap);
            merged.periods = periods;
          }

          adminData.students[uuid] = merged;
          if (Array.isArray(adminData.excludedStudentIds)) {
            adminData.excludedStudentIds = adminData.excludedStudentIds.filter(function (id) { return id !== uuid; });
          }
        });
        if (window.Desktop && Desktop.isElectron() && typeof Desktop.saveText === 'function') {
          await Desktop.saveText('user', 'administrative-groups.json', JSON.stringify(adminData, null, 2));
        }
      } catch (e) {
        console.warn('Failed to save administrative-groups.json:', e);
      }
    }

    showSaving(false);
    document.getElementById('done-added').textContent = added;
    document.getElementById('done-updated').textContent = updated;
    document.getElementById('done-skipped').textContent = skipped;

    var doneBtn = document.getElementById('btn-done-action');
    if (selectedModule.id === 'adminGroups') {
      doneBtn.textContent = tt('importBtnOpenAdminGroups', 'Open Administrative Groups');
      doneBtn.style.display = '';
      window.doneAction = function () {
        if (window.Desktop && Desktop.isElectron()) Desktop.openTool('administrative-groups.html');
      };
    } else if (selectedModule.id === 'classGroups') {
      doneBtn.textContent = tt('importBtnOpenCms', 'Open Class Management');
      doneBtn.style.display = '';
      window.doneAction = function () {
        if (window.Desktop && Desktop.isElectron()) Desktop.openTool('class-management.html');
      };
    } else {
      doneBtn.style.display = 'none';
    }

    goToStep(5);
  }

  // ── File-copy import (sounds / documents / books) ───────────
  async function runFileCopyImport() {
    if (!window.Desktop || !Desktop.isElectron()) {
      showError('err-step1', tt('importErrElectronOnly', 'This import mode requires the desktop Electron app.'));
      return;
    }
    showSaving(true);
    clearError('err-step1');
    try {
      var mod = selectedModule;
      var r = await Desktop.pickAndCopyFiles(mod.target, {
        subdir: mod.copySubdir || null,
        filters: mod.copyFilters || [],
        title: tt(mod.copyTitleKey, 'Select files to import')
      });
      showSaving(false);
      if (!r || r.canceled) return;

      var added = r.copied ? r.copied.length : 0;
      var skipped = r.errors ? r.errors.length : 0;
      document.getElementById('done-added').textContent = added;
      document.getElementById('done-updated').textContent = 0;
      document.getElementById('done-skipped').textContent = skipped;

      if (r.errors && r.errors.length) {
        showError('err-step1', tt('importFileCopyErrors', 'Some files could not be copied') + ': ' + r.errors.map(function (e) { return e.name; }).join(', '));
      }

      var doneBtn = document.getElementById('btn-done-action');
      if (mod.doneToolPage) {
        doneBtn.textContent = tt(mod.doneActionKey, 'Open');
        doneBtn.style.display = '';
        window.doneAction = (function (page) {
          return function () {
            if (window.Desktop && Desktop.isElectron()) Desktop.openTool(page);
          };
        }(mod.doneToolPage));
      } else {
        doneBtn.style.display = 'none';
      }

      goToStep(5);
    } catch (err) {
      showSaving(false);
      showError('err-step1', String(err.message || err));
    }
  }

  // ── Wizard navigation ───────────────────────────────────────
  function goNext() {
    if (currentStep === 1) {
      if (!validateStep1()) {
        var modal = document.getElementById('dest-config-modal');
        if (modal && modal.style.display !== 'flex' && selectedModule) {
          openDestConfigModal(selectedModule);
          var stepErr = document.getElementById('err-step1');
          if (stepErr && stepErr.textContent) showError('err-dest-modal', stepErr.textContent);
        }
        return;
      }
      if (selectedModule.isFileCopy) {
        runFileCopyImport();
        return;
      }
      goToStep(2);
    } else if (currentStep === 2) {
      if (!validateStep2()) return;
      goToStep(3);
      buildMappingUI();
    } else if (currentStep === 3) {
      if (!validateStep3()) return;
      goToStep(4);
      buildPreviewAndConflicts();
    } else if (currentStep === 4) {
      runImport();
    }
  }

  function goBack() {
    if (currentStep > 1 && currentStep < 5) goToStep(currentStep - 1);
  }

  function resetWizard() {
    clearFile();
    parsedFile = null;
    columnMapping = {};
    mappedRows = [];
    conflictDecisions = {};
    excludedRows = new Set();
    existingWordbank = [];
    goToStep(1);
  }

  function goToStep(n) {
    document.getElementById('step-' + currentStep).classList.remove('active');
    currentStep = n;
    document.getElementById('step-' + currentStep).classList.add('active');
    updateProgressBar();
    updateFooterButtons();
    window.scrollTo && window.scrollTo(0, 0);
  }

  function updateProgressBar() {
    for (var i = 1; i <= TOTAL_STEPS; i++) {
      var pb = document.getElementById('pb-' + i);
      pb.classList.remove('active', 'done');
      if (i < currentStep) pb.classList.add('done');
      else if (i === currentStep) pb.classList.add('active');
    }
  }

  function updateFooterButtons() {
    var btnBack = document.getElementById('btn-back');
    var btnNext = document.getElementById('btn-next');
    var footer = document.getElementById('wizard-footer');

    if (currentStep === 5) {
      footer.style.display = 'none';
      return;
    }
    footer.style.display = '';
    btnBack.style.display = currentStep > 1 ? '' : 'none';

    if (currentStep === 1 && selectedModule && selectedModule.isFileCopy) {
      btnNext.setAttribute('data-i18n', 'importBtnPickFiles');
      btnNext.textContent = tt('importBtnPickFiles', 'Pick Files…');
    } else if (currentStep === 4) {
      btnNext.setAttribute('data-i18n', 'importBtnImport');
      btnNext.textContent = tt('importBtnImport', 'Import');
    } else {
      btnNext.setAttribute('data-i18n', 'importBtnNext');
      btnNext.textContent = tt('importBtnNext', 'Next →');
    }
  }

  // ── Validation ──────────────────────────────────────────────
  function validateStep1() {
    if (selectedModule.isFileCopy || selectedModule.id === 'adminGroups') {
      clearError('err-step1');
      return true;
    }
    if (selectedModule.hasGroupStep && groupMode === 'new') {
      var name = document.getElementById('grp-name').value.trim();
      if (!name) {
        showError('err-step1', tt('importErrNoGroupName', 'Please enter a group name'));
        return false;
      }
    }
    if (selectedModule.hasWbStep) {
      if (wbMode === 'new') {
        var fname = document.getElementById('wb-new-name').value.trim();
        if (!fname) {
          showError('err-step1', tt('importErrNoWbFileName', 'Please enter a file name for the wordbank'));
          return false;
        }
        var normalizedFname = (fname.replace(/\.js$/i, '') + '.js').toLowerCase();
        if (existingWbFiles.indexOf(normalizedFname) !== -1) {
          showError('err-step1', tt('importErrWbFileExists', 'A file with this name already exists. Choose another name or switch to "Add to existing file".'));
          return false;
        }
      } else {
        var fsel = document.getElementById('wb-existing-select').value;
        if (!fsel) {
          showError('err-step1', tt('importErrNoWbFile', 'Please select a wordbank file'));
          return false;
        }
      }
    }
    clearError('err-step1');
    return true;
  }

  function validateStep2() {
    if (!parsedFile) {
      showError('err-step2', tt('importErrNoFile', 'Please select a file'));
      return false;
    }
    if (!parsedFile.headers.length) {
      showError('err-step2', tt('importErrEmptyFile', 'The file appears to be empty'));
      return false;
    }
    clearError('err-step2');
    return true;
  }

  function validateStep3() {
    var required = selectedModule.fields.filter(function (f) { return f.required; });
    for (var i = 0; i < required.length; i++) {
      var f = required[i];
      var col = columnMapping[f.key];
      if (col === null || col === undefined) {
        var label = tt(f.i18nKey, f.key);
        showError('err-step3', '"' + label + '" ' + tt('importErrRequiredField', 'column must be mapped'));
        return false;
      }
      if (col && typeof col === 'object' && col.type === 'manual') {
        if (f.type !== 'boolean' && !String(col.value).trim()) {
          var mLabel = tt(f.i18nKey, f.key);
          showError('err-step3', '"' + mLabel + '" ' + tt('importErrRequiredFieldManual', 'manual value cannot be empty'));
          return false;
        }
      }
    }
    clearError('err-step3');
    return true;
  }

  // ── UI helpers ──────────────────────────────────────────────
  function showError(id, msg) {
    var el = document.getElementById(id);
    if (!el) return;
    el.textContent = msg;
    el.classList.add('visible');
  }

  function clearError(id) {
    var el = document.getElementById(id);
    if (!el) return;
    el.textContent = '';
    el.classList.remove('visible');
  }

  function showSaving(on) {
    document.getElementById('saving-msg').classList.toggle('visible', on);
    document.getElementById('btn-next').disabled = on;
  }

  function esc(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ── Keyboard Shortcuts & Tutorial ─────────────────────────
  function openImportShortcutsModal() {
    if (typeof ShortcutsModal === 'undefined') return;
    ShortcutsModal.open({
      title: tt('importShortcutsTitle', 'Import Wizard'),
      rows: [
        { section: tt('importShortcutsTitle', 'Import Wizard') },
        { keys: ['Alt', '→'], alt: ['Ctrl', 'Enter'], desc: tt('importShortcutNextDesc', 'Go to next step / Import') },
        { keys: ['Alt', '←'], desc: tt('importShortcutPrevDesc', 'Go to previous step') },
        { keys: ['Esc'], desc: tt('importShortcutEscDesc', 'Close shortcuts modal / Cancel overlay') }
      ],
      noShortcutsText: tt('skmNone', 'No keyboard shortcuts')
    });
  }

  function initKeyboardShortcuts() {
    if (initKeyboardShortcuts._bound) return;
    initKeyboardShortcuts._bound = true;
    document.addEventListener('keydown', function (e) {
      var tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target && e.target.isContentEditable)) return;

      if ((e.altKey && e.key === 'ArrowRight') || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
        e.preventDefault();
        var btnNext = document.getElementById('btn-next');
        if (btnNext && !btnNext.disabled && btnNext.offsetParent !== null) {
          btnNext.click();
        }
      } else if (e.altKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        var btnPrev = document.getElementById('btn-back');
        if (btnPrev && !btnPrev.disabled && btnPrev.offsetParent !== null) {
          btnPrev.click();
        }
      }
    });
  }

  function startImportTutorial() {
    if (typeof Tutorial === 'undefined') return;
    var steps = [
      { selector: '#app-nav', title: tt('tutImp1Title', 'Navigation Menu'), text: tt('tutImp1Text', 'Access quick navigation between tools, change language, or view keyboard shortcuts.') },
      { selector: '.progress-bar', title: tt('tutImp2Title', 'Import Wizard Progress'), text: tt('tutImp2Text', 'Track your progress across Destination selection, File upload, Column mapping, Preview, and Final import.') },
      { selector: '#dest-options', title: tt('tutImp3Title', 'Destination Module'), text: tt('tutImp3Text', 'Choose what type of data you are importing: Students & Class Groups, Wordbank, Quizzes, Dictations, Stories, or Documents.') },
      { selector: '#step-1', title: tt('tutImp4Title', 'Target File & Group Settings'), text: tt('tutImp4Text', 'Create a new group/file or select an existing database file to append your imported data.') },
      { selector: '#wizard-footer', title: tt('tutImp5Title', 'Wizard Controls'), text: tt('tutImp5Text', 'Use Back and Next / Import buttons to advance through the step-by-step wizard.') }
    ].filter(function (s) {
      if (!s || !s.selector) return false;
      var el = null;
      try { el = document.querySelector(s.selector); } catch (e) {}
      if (!el) return false;
      var rect = el.getBoundingClientRect();
      return rect.width > 0 || rect.height > 0;
    });
    if (!steps.length) return;
    Tutorial.start(steps, {
      next: tt('tutNext', 'Next'),
      prev: tt('tutPrev', 'Prev'),
      skip: tt('tutSkip', 'Skip'),
      done: tt('tutDone', 'Done')
    });
  }

  function openDocWordbankWizardFromImportTool() {
    closeDestConfigModal();
    if (!window.DocumentWordbankWizard) return;
    var existingTarget = (wbMode === 'existing' && document.getElementById('wb-existing-select'))
      ? document.getElementById('wb-existing-select').value
      : '';
    window.DocumentWordbankWizard.open({
      defaultTargetFile: existingTarget,
      onSaved: function (res) {
        document.getElementById('done-added').textContent = res.added || 0;
        document.getElementById('done-updated').textContent = res.updated || 0;
        document.getElementById('done-skipped').textContent = res.skipped || 0;
        var btn = document.getElementById('btn-done-action');
        if (btn) {
          btn.textContent = tt('importBtnOpenDb', 'Open Database');
          btn.style.display = '';
          window.doneAction = function () {
            var targetPage = 'manage-database.html?type=wordbanks';
            if (window.Desktop && Desktop.isElectron()) Desktop.openTool(targetPage);
            else window.location.href = targetPage;
          };
        }
        goToStep(5);
      }
    });
  }

  // ── AI Processing Handlers (gated behind DevFeatures `aiImportStudio`) ──
  function runAiExtract() {
    if (!window.ImportAiUI || !window.ImportAI || !window.ImportAI.isAvailable()) return;
    window.ImportAiUI.openExtractModal({
      fields: selectedModule.fields || [],
      onExtracted: function (res) {
        parsedFile = {
          ok: true,
          headers: res.headers,
          rows: res.rows,
          rawRows: res.rawRows,
          headerRowIdx: 0
        };
        excludedRows = new Set();
        columnMapping = {};
        document.getElementById('file-info-name').textContent = 'ai-extracted.txt (' + res.rows.length + ' rows)';
        document.getElementById('file-info').classList.add('visible');
        document.getElementById('drop-zone').classList.add('has-file');
        buildStartRowControls();
        buildRawPreview();
      }
    });
  }

  async function runAiSmartMap() {
    if (!parsedFile || !window.ImportAI || !window.ImportAI.isAvailable()) return;
    var btn = document.getElementById('btn-ai-smart-map');
    if (btn) btn.disabled = true;
    if (window.showToast) window.showToast(tt('importAiMapRunning', 'Analyzing headers with AI...'));
    try {
      var res = await window.ImportAI.detectHeaderAndMap(
        parsedFile.rawRows || [parsedFile.headers].concat(parsedFile.rows),
        parsedFile.headers,
        selectedModule.fields || []
      );
      if (!res || !res.ok) {
        if (window.showToast && res && res.error) window.showToast(res.error, true);
        return;
      }
      if (parsedFile.rawRows && res.headerRowIdx !== parsedFile.headerRowIdx) {
        ImportUtils.setStartRow(parsedFile, res.headerRowIdx);
      }
      var mappedCount = 0;
      var mappingObj = res.mapping || {};
      var aiKeys = Object.keys(mappingObj);
      buildMappingUI();
      aiKeys.forEach(function (fk) {
        var cur = columnMapping[fk];
        if (cur && typeof cur === 'object' && cur.type === 'manual') return;
        var entry = mappingObj[fk];
        columnMapping[fk] = entry.colIndex;
        mappedCount++;
        var sel = document.querySelector('.mapping-select[data-field-key="' + fk + '"]');
        if (sel) {
          sel.value = String(entry.colIndex);
          sel.classList.remove('auto-matched');
          sel.classList.add('ai-matched');
          sel.title = 'AI ' + entry.confidence + '%' + (entry.reason ? ' - ' + entry.reason : '');
          var tr = sel.closest('tr');
          if (tr && tr.cells[0] && !tr.cells[0].querySelector('.iai-badge')) {
            var badge = document.createElement('span');
            badge.className = 'iai-badge';
            badge.textContent = tt('importAiMatchedBadge', 'AI') + ' ' + entry.confidence + '%';
            tr.cells[0].appendChild(badge);
          }
        }
      });
      updateMappingPreview();
      if (window.showToast) {
        window.showToast(
          mappedCount
            ? tt('importAiMapApplied', 'AI mapped {count} field(s).').replace('{count}', String(mappedCount))
            : tt('importAiMapNoMatch', 'AI could not find additional column matches.')
        );
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function runAiCleanEnrich() {
    if (!parsedFile || !window.ImportAiUI || !window.ImportAI || !window.ImportAI.isAvailable()) return;
    var activeRows = [];
    var rawIndexMap = [];
    parsedFile.rows.forEach(function (rawRow, rawIdx) {
      if (excludedRows.has(rawIdx)) return;
      var obj = {};
      (selectedModule.fields || []).forEach(function (f) {
        var spec = columnMapping[f.key];
        if (spec && typeof spec === 'object' && spec.type === 'manual') {
          obj[f.key] = spec.value;
        } else if (spec !== null && spec !== undefined) {
          obj[f.key] = rawRow[spec] !== undefined && rawRow[spec] !== null ? String(rawRow[spec]) : '';
        } else {
          obj[f.key] = '';
        }
      });
      activeRows.push(obj);
      rawIndexMap.push(rawIdx);
    });

    window.ImportAiUI.openCleanEnrichModal({
      rows: activeRows,
      fields: selectedModule.fields || [],
      onApply: function (changes) {
        if (!Array.isArray(changes) || !changes.length) return;
        changes.forEach(function (ch) {
          var rawIdx = rawIndexMap[ch.rowIdx];
          if (rawIdx === undefined || !parsedFile.rows[rawIdx]) return;
          var colSpec = columnMapping[ch.fieldKey];
          if (colSpec === null || colSpec === undefined || (typeof colSpec === 'object' && colSpec.type === 'manual')) {
            var newColIdx = parsedFile.headers.length;
            parsedFile.headers.push(ch.fieldKey);
            parsedFile.rows.forEach(function (r) { r.push(''); });
            if (Array.isArray(parsedFile.rawRows)) {
              parsedFile.rawRows.forEach(function (r, ri) {
                r.push(ri === (parsedFile.headerRowIdx || 0) ? ch.fieldKey : '');
              });
            }
            colSpec = newColIdx;
            columnMapping[ch.fieldKey] = newColIdx;
          }
          parsedFile.rows[rawIdx][colSpec] = ch.after;
        });
        buildMappingUI();
      }
    });
  }

  async function runAiConflictAdvisor() {
    if (!window.ImportAI || !window.ImportAI.isAvailable() || !window.ImportAiUI) return;
    var referenceList = (selectedModule && typeof selectedModule.getExistingList === 'function')
      ? selectedModule.getExistingList()
      : (selectedModule.hasWbStep ? existingWordbank : existingStudents);
    if (!referenceList || !referenceList.length) {
      if (window.showToast) window.showToast(tt('importAiErrNoExisting', 'No existing records to compare against.'));
      return;
    }
    var btn = document.getElementById('btn-ai-conflict-advisor');
    if (btn) btn.disabled = true;
    try {
      var res = await window.ImportAI.adviseConflicts(mappedRows, referenceList);
      if (!res || !res.ok) {
        if (window.showToast && res && res.error) window.showToast(res.error, true);
        return;
      }
      window.ImportAiUI.openConflictAdviceModal({
        suggestions: res.suggestions || [],
        onApply: function (accepted) {
          accepted.forEach(function (item) {
            var idx = item.incomingIdx;
            conflictDecisions[idx] = item.decision;
            var radios = document.querySelectorAll('input[name="cr-' + idx + '"]');
            radios.forEach(function (r) {
              r.checked = (r.value === item.decision);
              var lbl = r.closest('label');
              if (lbl) lbl.classList.toggle('selected', r.value === item.decision);
            });
            updateConflictRowStyle(idx, item.decision);
          });
        }
      });
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  // Expose public handlers & API
  window.setWbMode = setWbMode;
  window.onWbNewNameChange = onWbNewNameChange;
  window.onWbExistingChange = onWbExistingChange;
  window.setGroupMode = setGroupMode;
  window.clearFile = clearFile;
  window.openPdfVisualMapper = openPdfVisualMapper;
  window.onStartRowSelectChange = onStartRowSelectChange;
  window.toggleRowExclusion = toggleRowExclusion;
  window.applyBulkConflict = applyBulkConflict;
  window.goNext = goNext;
  window.goBack = goBack;
  window.resetWizard = resetWizard;
  window.openImportShortcutsModal = openImportShortcutsModal;
  window.startImportTutorial = startImportTutorial;
  window.closeDestConfigModal = closeDestConfigModal;
  window.confirmDestConfigModal = confirmDestConfigModal;
  window.openDocWordbankWizardFromImportTool = openDocWordbankWizardFromImportTool;
  window.ImportTool = {
    init: init,
    selectModule: selectModule,
    goToStep: goToStep,
    openPdfVisualMapper: openPdfVisualMapper,
    runAiExtract: runAiExtract,
    runAiSmartMap: runAiSmartMap,
    runAiCleanEnrich: runAiCleanEnrich,
    runAiConflictAdvisor: runAiConflictAdvisor
  };
})();
