/**
 * js/launcher/launcher-sections.js
 * Tool registry, customizable sections, drag-and-drop, card config popup,
 * density/size view modes, hidden tools, and local search filtering.
 */
(function (global) {
  'use strict';

  var APPS = [
    {
      id: 'board',
      pageFile: 'board.html',
      icon: 'assets/icons/board.svg',
      title: 'Board',
      desc: 'Interactive classroom display for activities, group games, timers, and constellation mind maps.'
    },
    {
      id: 'classManagement',
      pageFile: 'class-management.html',
      icon: 'assets/icons/class-management.svg',
      title: 'Class Management',
      desc: 'Manage class groups, track participation, and export session data for individual classes.'
    },
    {
      id: 'participationTracker',
      pageFile: 'participation-tracker.html',
      icon: 'assets/icons/participation-tracker.svg',
      title: 'Participation Tracker',
      desc: 'Track and log individual and group participation scores across sessions.'
    },
    {
      id: 'administrativeGroups',
      pageFile: 'administrative-groups.html',
      icon: 'assets/icons/admin-groups.svg',
      title: 'Administrative Groups',
      desc: 'Spreadsheet roster management, demographic tracking, pedagogical accommodations (SEN), and discipline point scoring.'
    },
    {
      id: 'gradeSheet',
      pageFile: 'grade-sheet.html',
      icon: 'assets/icons/grade-sheet.svg',
      title: 'Grade Sheet',
      desc: 'Record, view, and export student grades and assessments by class.'
    },
    {
      id: 'groupEditor',
      pageFile: 'group-editor.html',
      icon: 'assets/icons/group-editor.svg',
      title: 'Group Editor',
      desc: 'Create, edit, archive, and delete class groups stored in class-groups.js.'
    },
    {
      id: 'learningTools',
      pageFile: 'learning-tools.html',
      icon: 'assets/icons/learning-tools.svg',
      title: 'Games',
      desc: 'Vocabulary, word work, grammar practice, and custom activity presentation for the classroom.'
    },
    {
      id: 'manageDatabase',
      pageFile: 'manage-database.html',
      icon: 'assets/icons/manage-database.svg',
      title: 'Manage Database',
      desc: 'Create and edit custom word banks, dictations, grammar banks, stories, and quiz content.'
    },
    {
      id: 'classPlan',
      pageFile: 'class-plan.html',
      icon: 'assets/icons/class-plan.svg',
      title: 'Class Plan',
      desc: 'Design and manage seating plans with grid, U-shape, and pod desk layouts. Assign students by drag-and-drop.'
    },
    {
      id: 'scheduleMaker',
      pageFile: 'schedule-maker.html',
      icon: 'assets/icons/schedule-maker.svg',
      title: 'Schedule Maker',
      desc: 'Plan oral exam sessions with concurrent prep/exam timing and SEN accommodations.'
    },
    {
      id: 'oralMarking',
      pageFile: 'oral-marking.html',
      icon: 'assets/icons/oral-marking.svg',
      title: 'Oral Marking',
      desc: 'Run oral exam sessions with per-student timers, criteria scoring, and live presenter view.'
    },
    {
      id: 'generalConfig',
      pageFile: 'pages/general-config.html',
      icon: 'assets/icons/general-config.svg',
      title: 'General Config',
      desc: 'Set the app title, configure data and backup folders, and adjust launcher preferences.',
      modal: true
    },
    {
      id: 'fileManager',
      pageFile: 'file-manager.html',
      icon: 'assets/icons/file-manager.svg',
      title: 'File Manager',
      desc: 'Browse, rename, and sync your data files.'
    },
    {
      id: 'documentEditor',
      pageFile: 'document-editor.html',
      icon: 'assets/icons/document-editor.svg',
      title: 'Document Editor',
      desc: 'Write Markdown with LaTeX math (KaTeX), custom CSS stylesheets, templates, and PDF export.'
    },
    {
      id: 'referenceBuilder',
      pageFile: 'reference-builder.html',
      icon: 'assets/icons/reference-builder.svg',
      title: 'Reference Builder',
      desc: 'Build customizable subject reference manuals and textbooks with modular blocks, media, quizzes, and HTML/PDF/MD/ODT export.'
    },
    {
      id: 'pdfViewer',
      pageFile: 'viewer.html',
      icon: 'assets/icons/viewer.svg',
      title: 'Viewer',
      desc: 'Open and present PDF, image, EPUB, HTML, TXT, and Markdown files with annotations and dictionary lookup.'
    },
    {
      id: 'planner',
      pageFile: 'planner.html',
      icon: 'assets/icons/planner.svg',
      title: 'Planner',
      desc: 'Plan your semester: schedule lessons, tests, and assignments by class with ICS export.'
    },
    {
      id: 'lessonCreator',
      pageFile: 'lesson-creator.html',
      icon: 'assets/icons/lesson-creator.svg',
      title: 'Lesson Creator',
      desc: 'Design structured lesson plans with drag-and-drop phases, curriculum descriptor bank, cooperative teams, and board mindmap exports.'
    },
    {
      id: 'competencePortfolio',
      pageFile: 'competence-portfolio.html',
      icon: 'assets/icons/competence-portfolio.svg',
      title: 'Competence Portfolio',
      desc: 'Track and audit curriculum competences and standards covered across lessons, board activities, and grade sheets per class.'
    },
    {
      id: 'databaseConverter',
      pageFile: 'database-converter.html',
      icon: 'assets/icons/table.svg',
      title: 'Data Studio',
      desc: 'Import students, wordbanks, quizzes, and criteria directly into CMT, or convert and clean CSV, XLSX, JSON, SQL, XML, HTML, and Markdown tables.'
    },
    {
      id: 'testCreator',
      pageFile: 'test-creator.html',
      icon: 'assets/icons/test-creator.svg',
      title: 'Test Creator',
      desc: 'Create, format, and export classroom tests with custom exercise databases, criteria rubrics, variants, and grade sheet integration.'
    },
    {
      id: 'mediaConverter',
      pageFile: 'media-converter.html',
      icon: 'assets/icons/media-converter.svg',
      title: 'Media Studio',
      desc: 'Convert, edit, and record classroom audio & video with teacher presets.'
    },
    {
      id: 'dictionary',
      pageFile: 'dictionary.html',
      icon: 'assets/icons/dictionary.svg',
      title: 'Dictionary',
      desc: 'Lightning-fast dictionary that searches your word banks. Choose the search scope and which banks to include.'
    }
  ];

  var DEFAULT_GROUPS = [
    { id: 'grp-classroom', labelKey: 'sectionClassroom', cardIds: ['board', 'classManagement', 'learningTools'], collapsed: false },
    { id: 'grp-students', labelKey: 'sectionStudents', cardIds: ['administrativeGroups', 'competencePortfolio', 'testCreator', 'lessonCreator', 'participationTracker', 'gradeSheet', 'oralMarking', 'groupEditor', 'classPlan', 'planner', 'scheduleMaker'], collapsed: false },
    { id: 'grp-content', labelKey: 'sectionContent', cardIds: ['manageDatabase', 'dictionary', 'mediaConverter', 'importTool', 'databaseConverter', 'documentEditor', 'referenceBuilder', 'fileManager'], collapsed: true },
    { id: 'grp-system', labelKey: 'sectionSystem', cardIds: ['generalConfig'], collapsed: true }
  ];

  var PRESENTATION_APP_IDS = new Set([
    'board', 'classManagement', 'class-management',
    'learningTools', 'learning-tools',
    'oralMarking', 'oral-marking',
    'documentEditor', 'document-editor',
    'pdfViewer', 'pdf-viewer'
  ]);

  var CARD_ACCENT_SWATCHES = ['', '#e2c96e', '#6abf8e', '#5b8fcc', '#8b7cc2', '#c96b6b', '#d4895a', '#4aabac'];

  var _showHiddenTools = false;
  var dragState = null;
  var draggedEl = null;
  var dragPlaceholder = null;
  var sectionDropLine = null;
  var dropBeforeSection = null;

  var currentPopupApp = null;
  var currentGearBtn = null;
  var currentCard = null;

  function tr(key, fallback) {
    if (typeof global.t === 'function') {
      var val = global.t(key);
      if (val && val !== key) return val;
    }
    return fallback !== undefined ? fallback : key;
  }

  function escHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getGroups() {
    if (global.LauncherConfig) {
      var cfg = global.LauncherConfig.get();
      if (Array.isArray(cfg.groups) && cfg.groups.length) return cfg.groups;
    }
    try {
      var raw = localStorage.getItem('cmt-launcher-groups');
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (e) { return null; }
  }

  function saveGroups(groups) {
    if (global.LauncherConfig) {
      global.LauncherConfig.update({ groups: groups }, false);
    } else {
      try { localStorage.setItem('cmt-launcher-groups', JSON.stringify(groups)); } catch (_) {}
    }
  }

  function saveLauncherConfigFile(groups, immediate) {
    if (global.LauncherConfig) {
      if (groups) global.LauncherConfig.get().groups = groups;
      return global.LauncherConfig.save(!!immediate);
    }
    return Promise.resolve();
  }

  async function loadLauncherConfigFile() {
    if (global.LauncherConfig) {
      var ok = await global.LauncherConfig.load();
      renderSections();
      applyViewPreferences();
      return ok;
    }
    return false;
  }

  function resolveGroups() {
    var groups = getGroups();
    if (!groups) {
      groups = DEFAULT_GROUPS.map(function (dg) {
        return {
          id: dg.id,
          labelKey: dg.labelKey,
          label: tr(dg.labelKey, dg.labelKey),
          cardIds: dg.cardIds.slice(),
          collapsed: !!dg.collapsed
        };
      });
    }
    var allIds = APPS.map(function (a) { return a.id; });
    var validIds = {};
    allIds.forEach(function (id) { validIds[id] = true; });
    var assigned = {};
    groups.forEach(function (g) {
      if (typeof g.collapsed !== 'boolean') {
        var dg = DEFAULT_GROUPS.find(function (d) { return d.id === g.id; });
        g.collapsed = dg ? !!dg.collapsed : false;
      }
      g.cardIds.forEach(function (id) { assigned[id] = true; });
    });
    var unassigned = allIds.filter(function (id) { return !assigned[id]; });
    if (unassigned.length && groups.length) {
      groups[groups.length - 1].cardIds = groups[groups.length - 1].cardIds.concat(unassigned);
    }
    groups.forEach(function (g) {
      g.cardIds = g.cardIds.filter(function (id) { return validIds[id]; });
    });
    return groups;
  }

  function genGroupId() {
    return 'grp-' + Math.random().toString(36).slice(2, 9);
  }

  function getCardConfig(id) {
    if (global.LauncherConfig) {
      var all = global.LauncherConfig.get().cardConfigs || {};
      if (all[id]) return all[id];
    }
    try { return JSON.parse(localStorage.getItem('cmt-card-config-' + id) || '{}'); } catch (_) { return {}; }
  }

  function saveCardConfig(id, data, immediate) {
    try { localStorage.setItem('cmt-card-config-' + id, JSON.stringify(data)); } catch (_) {}
    if (global.LauncherConfig) {
      var cfg = global.LauncherConfig.get();
      if (!cfg.cardConfigs) cfg.cardConfigs = {};
      cfg.cardConfigs[id] = data;
      global.LauncherConfig.save(!!immediate);
    }
  }

  function getAllCardConfigs() {
    if (global.LauncherConfig) return global.LauncherConfig.get().cardConfigs || {};
    return {};
  }

  function getHiddenApps() {
    if (global.LauncherConfig) {
      var h = global.LauncherConfig.get().hiddenApps;
      return Array.isArray(h) ? h : [];
    }
    return [];
  }

  function isAppHidden(appId) {
    return getHiddenApps().indexOf(appId) !== -1;
  }

  function setAppHidden(appId, hidden) {
    var list = getHiddenApps().slice();
    var idx = list.indexOf(appId);
    if (hidden && idx === -1) list.push(appId);
    if (!hidden && idx !== -1) list.splice(idx, 1);
    if (global.LauncherConfig) {
      global.LauncherConfig.update({ hiddenApps: list }, true);
    }
    updateHiddenToolsToggleBadge();
    renderSections();
  }

  function updateHiddenToolsToggleBadge() {
    var btn = document.getElementById('toggleHiddenToolsBtn');
    var countEl = document.getElementById('hiddenToolsCount');
    var hidden = getHiddenApps();
    if (btn) {
      btn.hidden = hidden.length === 0;
      btn.classList.toggle('active', _showHiddenTools);
    }
    if (countEl) {
      countEl.textContent = String(hidden.length);
    }
  }

  function withBoardCardConfig(opts) {
    var out = Object.assign({}, opts || {});
    var cardCfg = getCardConfig('board');
    var size = cardCfg ? Number(cardCfg.windowSize) : 0;
    if (!out.windowSizeRatio && size >= 20 && size <= 100) out.windowSizeRatio = size / 100;
    if (!out.windowPosition && cardCfg && cardCfg.windowPosition) out.windowPosition = cardCfg.windowPosition;
    return out;
  }

  function openApp(pageFile, cardCfg) {
    if (global.Desktop && global.Desktop.isElectron()) {
      var opts = {};
      var size = cardCfg ? Number(cardCfg.windowSize) : 0;
      if (size >= 20 && size <= 100) opts.windowSizeRatio = size / 100;
      if (cardCfg && cardCfg.windowPosition) opts.windowPosition = cardCfg.windowPosition;
      global.Desktop.openTool(pageFile, opts);
    } else {
      global.location.href = pageFile;
    }
  }

  function getAppHowToSection(app) {
    if (!app) return 'intro';
    if (app.howToSection) return app.howToSection;
    var page = String(app.pageFile || '').replace(/^pages\//, '').replace(/\.html$/, '');
    return page || 'intro';
  }

  function openHowTo(sectionId) {
    var sec = sectionId || 'intro';
    if (global.Desktop && global.Desktop.isElectron()) {
      global.Desktop.openTool('how-to.html', { query: { section: sec } });
    } else {
      global.location.href = 'pages/how-to.html?section=' + encodeURIComponent(sec) + '#' + encodeURIComponent(sec);
    }
  }

  function buildCard(app) {
    var cfg = getCardConfig(app.id);
    var localTitle = (typeof global.t === 'function' ? global.t('app_' + app.id + '_title', app.title) : null) || app.title;
    var localDesc = (typeof global.t === 'function' ? global.t('app_' + app.id + '_desc', app.desc) : null) || app.desc;
    var label = (cfg.customLabel && cfg.customLabel.trim()) || localTitle;
    var hiddenFlag = isAppHidden(app.id);

    var card = document.createElement('div');
    card.className = 'app-card' + (hiddenFlag ? ' is-hidden-app' : '');
    card.draggable = true;
    card.dataset.id = app.id;
    card.title = localDesc;
    if (cfg.accentColor) {
      card.style.setProperty('--card-accent', cfg.accentColor);
      card.classList.add('has-card-accent');
    }

    var gearTitle = tr('cfgGearTitle', 'Card settings');
    var dragTitle = tr('tutLn4Title', 'Reorder card');
    var howToTitle = tr('cardHowToTitle', 'How to use this tool');
    var hiddenLabel = tr('cardHiddenBadge', 'Hidden');
    var notesBadge = (cfg.notes && cfg.notes.trim())
      ? '<span class="card-note-dot" title="' + escHtml(cfg.notes.trim()) + '"></span>'
      : '';

    card.innerHTML =
      '<button class="card-gear-btn" title="' + escHtml(gearTitle) + '" aria-label="' + escHtml(gearTitle) + '"><img src="assets/icons/gear.svg" class="card-gear-icon-img" alt="" /></button>' +
      '<div class="card-body">' +
        '<span class="card-icon" aria-hidden="true"><img src="' + app.icon + '" class="l-card-icon-img" alt="" /></span>' +
        '<div class="card-title">' + escHtml(label) + notesBadge + (hiddenFlag ? '<span class="card-hidden-badge">' + escHtml(hiddenLabel) + '</span>' : '') + '</div>' +
        '<div class="card-desc">' + escHtml(localDesc) + '</div>' +
        '<button type="button" class="card-help-btn" title="' + escHtml(howToTitle) + '" aria-label="' + escHtml(howToTitle) + '">?</button>' +
        '<div class="card-drag-handle" title="' + escHtml(dragTitle) + '" aria-label="' + escHtml(dragTitle) + '"></div>' +
      '</div>';

    var cardBody = card.querySelector('.card-body');
    var gearBtn = card.querySelector('.card-gear-btn');
    var helpBtn = card.querySelector('.card-help-btn');
    var dragHdl = card.querySelector('.card-drag-handle');
    setupCardHandleDrag(dragHdl, card, app.id);

    dragHdl.addEventListener('click', function (e) { e.stopPropagation(); });

    if (helpBtn) {
      helpBtn.addEventListener('mousedown', function (e) { e.stopPropagation(); });
      helpBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        openHowTo(getAppHowToSection(app));
      });
    }

    cardBody.addEventListener('click', function (e) {
      if (card._justDragged) return;
      if (e.target.closest('.card-drag-handle') || e.target.closest('.card-gear-btn') || e.target.closest('.card-help-btn')) return;
      if (app.modal && typeof global.openModal === 'function') {
        global.openModal(app.pageFile);
      } else {
        openApp(app.pageFile, getCardConfig(app.id));
      }
    });

    gearBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      var popup = document.getElementById('cfgPopup');
      if (popup && !popup.hidden && currentGearBtn === gearBtn) {
        closePopup();
      } else {
        showPopup(gearBtn, card, app);
      }
    });

    return card;
  }

  function showPopup(gearBtn, card, app) {
    var popup = document.getElementById('cfgPopup');
    if (!popup) return;
    currentPopupApp = app;
    currentGearBtn = gearBtn;
    currentCard = card;

    var cfg = getCardConfig(app.id);
    var localTitle = (typeof global.t === 'function' ? global.t('app_' + app.id + '_title', app.title) : null) || app.title;
    popup.querySelector('.cfg-label-input').placeholder = localTitle + ' (default)';
    popup.querySelector('.cfg-label-input').value = cfg.customLabel || '';
    popup.querySelector('.cfg-notes').value = cfg.notes || '';
    popup.querySelector('.cfg-size-input').value = cfg.windowSize || '';
    popup.querySelector('.cfg-pos-select').value = cfg.windowPosition || '';

    var hideChk = popup.querySelector('#cfgHideAppCheck');
    if (hideChk) hideChk.checked = isAppHidden(app.id);

    var swatchWrap = popup.querySelector('#cfgAccentSwatches');
    if (swatchWrap) {
      var curColor = cfg.accentColor || '';
      swatchWrap.querySelectorAll('.cfg-swatch-btn').forEach(function (sw) {
        sw.classList.toggle('active', (sw.dataset.color || '') === curColor);
      });
    }

    var presSection = popup.querySelector('#cfgPresSection');
    if (presSection) {
      if (PRESENTATION_APP_IDS.has(app.id)) {
        presSection.style.display = 'block';
        var sizeInput = popup.querySelector('.cfg-pres-size-input');
        var posSelect = popup.querySelector('.cfg-pres-pos-select');
        if (sizeInput) sizeInput.value = cfg.presWindowSize || '';
        if (posSelect) posSelect.value = cfg.presWindowPosition || '';
      } else {
        presSection.style.display = 'none';
      }
    }

    popup.style.visibility = 'hidden';
    popup.hidden = false;

    var rect = gearBtn.getBoundingClientRect();
    var pw = popup.offsetWidth;
    var ph = popup.offsetHeight;
    var top = rect.bottom + 8;
    if (top + ph > window.innerHeight - 8) {
      if (rect.top - ph - 8 >= 8) top = rect.top - ph - 8;
      else top = Math.max(8, window.innerHeight - ph - 8);
    }
    var left = rect.right - pw;
    if (left + pw > window.innerWidth - 8) left = window.innerWidth - pw - 8;
    if (left < 8) left = 8;

    popup.style.top = top + 'px';
    popup.style.left = left + 'px';
    popup.style.visibility = '';

    gearBtn.classList.add('active');
    card.classList.add('config-open');
  }

  function closePopup() {
    persistPopupConfig();
    var popup = document.getElementById('cfgPopup');
    if (popup) popup.hidden = true;
    if (currentGearBtn) currentGearBtn.classList.remove('active');
    if (currentCard) currentCard.classList.remove('config-open');
    currentPopupApp = null;
    currentGearBtn = null;
    currentCard = null;
    saveLauncherConfigFile(getGroups(), true);
  }

  function persistPopupConfig() {
    if (!currentPopupApp) return;
    var popup = document.getElementById('cfgPopup');
    if (!popup) return;
    var existing = getCardConfig(currentPopupApp.id) || {};
    var labelInput = popup.querySelector('.cfg-label-input');
    var notesInput = popup.querySelector('.cfg-notes');
    var sizeInput = popup.querySelector('.cfg-size-input');
    var posSelect = popup.querySelector('.cfg-pos-select');
    var labelVal = labelInput ? labelInput.value : (existing.customLabel || '');
    var activeSwatch = popup.querySelector('#cfgAccentSwatches .cfg-swatch-btn.active');
    var accentColor = activeSwatch ? (activeSwatch.dataset.color || '') : (existing.accentColor || '');

    var cardData = Object.assign({}, existing, {
      customLabel: labelVal,
      notes: notesInput ? notesInput.value : (existing.notes || ''),
      windowSize: sizeInput ? sizeInput.value : (existing.windowSize || ''),
      windowPosition: posSelect ? posSelect.value : (existing.windowPosition || ''),
      accentColor: accentColor
    });
    if (PRESENTATION_APP_IDS.has(currentPopupApp.id)) {
      var presSizeInput = popup.querySelector('.cfg-pres-size-input');
      var presPosSelect = popup.querySelector('.cfg-pres-pos-select');
      cardData.presWindowSize = presSizeInput ? presSizeInput.value.trim() : (existing.presWindowSize || '');
      cardData.presWindowPosition = presPosSelect ? presPosSelect.value : (existing.presWindowPosition || '');
    }
    saveCardConfig(currentPopupApp.id, cardData);
    if (currentCard) {
      var fallbackTitle = (typeof global.t === 'function' ? global.t('app_' + currentPopupApp.id + '_title', currentPopupApp.title) : null) || currentPopupApp.title;
      var titleEl = currentCard.querySelector('.card-title');
      if (titleEl) titleEl.textContent = labelVal.trim() || fallbackTitle;
      if (accentColor) {
        currentCard.style.setProperty('--card-accent', accentColor);
        currentCard.classList.add('has-card-accent');
      } else {
        currentCard.style.removeProperty('--card-accent');
        currentCard.classList.remove('has-card-accent');
      }
    }
  }

  function initPopupControls() {
    var popup = document.getElementById('cfgPopup');
    if (!popup) return;
    var swatchWrap = popup.querySelector('#cfgAccentSwatches');
    if (swatchWrap && !swatchWrap.children.length) {
      CARD_ACCENT_SWATCHES.forEach(function (hex) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = 'cfg-swatch-btn' + (hex ? '' : ' cfg-swatch-none');
        b.dataset.color = hex;
        b.title = hex || tr('cfgAccentNone', 'Default');
        if (hex) b.style.background = hex;
        b.addEventListener('click', function (e) {
          e.stopPropagation();
          swatchWrap.querySelectorAll('.cfg-swatch-btn').forEach(function (x) { x.classList.remove('active'); });
          b.classList.add('active');
          persistPopupConfig();
        });
        swatchWrap.appendChild(b);
      });
    }

    var hideChk = popup.querySelector('#cfgHideAppCheck');
    if (hideChk) {
      hideChk.addEventListener('change', function () {
        if (!currentPopupApp) return;
        setAppHidden(currentPopupApp.id, !!hideChk.checked);
      });
    }

    var pinBtn = popup.querySelector('#cfgPinAppBtn');
    if (pinBtn) {
      pinBtn.addEventListener('click', async function () {
        if (!currentPopupApp || !global.Pins) return;
        var app = currentPopupApp;
        var localTitle = (typeof global.t === 'function' ? global.t('app_' + app.id + '_title', app.title) : null) || app.title;
        await global.Pins.pinItem({
          type: 'app',
          appId: app.id,
          pageFile: app.pageFile,
          title: localTitle,
          modal: !!app.modal
        });
        if (typeof global.sbLoadPinned === 'function') global.sbLoadPinned(true);
        if (typeof global.showToast === 'function') global.showToast(tr('pinAddedToast', 'Pinned to sidebar'));
      });
    }

    var resetBtn = popup.querySelector('#cfgResetAppBtn');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        if (!currentPopupApp) return;
        var id = currentPopupApp.id;
        saveCardConfig(id, {}, true);
        setAppHidden(id, false);
        closePopup();
        renderSections();
      });
    }
  }

  function buildSection(group) {
    var appMap = {};
    APPS.forEach(function (a) { appMap[a.id] = a; });

    var section = document.createElement('div');
    section.className = 'app-section';
    if (group.collapsed) section.classList.add('is-collapsed');
    section.dataset.sectionId = group.id;

    var header = document.createElement('div');
    header.className = 'section-header';

    var collapseBtn = document.createElement('button');
    collapseBtn.type = 'button';
    collapseBtn.className = 'section-collapse-btn';
    var isCol = !!group.collapsed;
    var colTooltip = isCol ? tr('sectionExpandTooltip', 'Expand section') : tr('sectionCollapseTooltip', 'Collapse section');
    collapseBtn.title = colTooltip;
    collapseBtn.setAttribute('aria-expanded', isCol ? 'false' : 'true');
    collapseBtn.setAttribute('aria-label', colTooltip);
    collapseBtn.innerHTML = '<img src="assets/icons/chevron-down.svg" class="section-chevron-img" alt="" />';

    var handle = document.createElement('span');
    handle.className = 'section-drag-handle';
    handle.innerHTML = '<img src="assets/icons/grip.svg" class="section-drag-handle-img" alt="" />';
    handle.title = tr('sectionDragHandleTitle', 'Drag to reorder');
    handle.setAttribute('aria-hidden', 'true');

    var title = document.createElement('span');
    title.className = 'section-title';
    title.contentEditable = 'true';
    title.textContent = group.label;
    title.setAttribute('data-placeholder', tr('sectionNamePlaceholder', 'Section name'));
    title.spellcheck = false;
    title.addEventListener('mousedown', function (e) { e.stopPropagation(); });
    title.addEventListener('dragstart', function (e) { e.stopPropagation(); e.preventDefault(); });
    title.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); this.blur(); }
      if (e.key === 'Escape') { this.textContent = group.label; this.blur(); }
    });
    title.addEventListener('blur', function () {
      var newLabel = this.textContent.trim();
      if (!newLabel) { this.textContent = group.label; return; }
      group.label = newLabel;
      var groups = resolveGroups();
      var g = groups.find(function (item) { return item.id === group.id; });
      if (g) { g.label = newLabel; saveGroups(groups); }
    });

    var visibleCardsCount = (group.cardIds || []).filter(function (id) {
      return appMap[id] && (_showHiddenTools || !isAppHidden(id));
    }).length;
    var countBadge = document.createElement('span');
    countBadge.className = 'section-count-badge';
    countBadge.textContent = visibleCardsCount === 1
      ? tr('sectionToolCountSingle', '1 tool')
      : tr('sectionToolsCount', '{n} tools').replace('{n}', visibleCardsCount);

    var spacer = document.createElement('span');
    spacer.className = 'section-header-spacer';

    var deleteBtn = document.createElement('button');
    deleteBtn.className = 'section-delete-btn';
    deleteBtn.title = tr('sectionDeleteTitle', 'Delete section');
    deleteBtn.innerHTML = '<img src="assets/icons/close.svg" class="section-del-img" alt="" />';
    deleteBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      var groups = resolveGroups();
      var g = groups.find(function (item) { return item.id === group.id; });
      if (!g) return;
      if (g.cardIds.length > 0) {
        header.style.transition = 'background 0.1s';
        header.style.background = '#fee2e2';
        title.title = tr('sectionNotEmptyHint', 'Move all cards out before deleting');
        setTimeout(function () { header.style.background = ''; header.style.transition = ''; title.title = ''; }, 800);
        return;
      }
      var newGroups = groups.filter(function (item) { return item.id !== group.id; });
      if (!newGroups.length) return;
      saveGroups(newGroups);
      renderSections();
    });

    function toggleSectionCollapse(e) {
      if (e) e.stopPropagation();
      var isNowCollapsed = section.classList.toggle('is-collapsed');
      group.collapsed = isNowCollapsed;
      collapseBtn.setAttribute('aria-expanded', isNowCollapsed ? 'false' : 'true');
      var tip = isNowCollapsed ? tr('sectionExpandTooltip', 'Expand section') : tr('sectionCollapseTooltip', 'Collapse section');
      collapseBtn.title = tip;
      collapseBtn.setAttribute('aria-label', tip);

      var groups = resolveGroups();
      var g = groups.find(function (item) { return item.id === group.id; });
      if (g) { g.collapsed = isNowCollapsed; saveGroups(groups); }
    }

    collapseBtn.addEventListener('click', toggleSectionCollapse);
    header.addEventListener('click', function (e) {
      if (e.target.closest('.section-title, .section-drag-handle, .section-delete-btn, .section-collapse-btn')) return;
      toggleSectionCollapse(e);
    });

    header.appendChild(collapseBtn);
    header.appendChild(handle);
    header.appendChild(title);
    header.appendChild(countBadge);
    header.appendChild(spacer);
    header.appendChild(deleteBtn);
    setupSectionHandleDrag(handle, section, group.id);

    var grid = document.createElement('div');
    grid.className = 'apps-grid section-grid';
    grid.dataset.sectionId = group.id;

    var emptyZone = document.createElement('div');
    emptyZone.className = 'section-empty-zone';
    emptyZone.innerHTML = '<img src="assets/icons/grip.svg" class="section-empty-grip-img" alt="" /> <span>' + escHtml(tr('sectionEmptyDropHint', 'Drag tools here')) + '</span>';
    emptyZone.style.display = (group.cardIds.length === 0) ? 'flex' : 'none';

    group.cardIds.forEach(function (id) {
      var app = appMap[id];
      if (app) grid.appendChild(buildCard(app));
    });

    setupSectionCardDrop(section, grid, emptyZone, group.id);

    section.appendChild(header);
    section.appendChild(emptyZone);
    section.appendChild(grid);
    return section;
  }

  function setupCardHandleDrag(handle, card, appId) {
    card.addEventListener('dragstart', function (e) {
      if (e.target.closest('.card-gear-btn') || e.target.closest('.card-help-btn')) {
        e.preventDefault();
        return;
      }
      card._justDragged = true;
      e.stopPropagation();
      var sectionEl = card.closest('.app-section');
      dragState = { type: 'card', appId: appId, fromSectionId: sectionEl ? sectionEl.dataset.sectionId : null };
      draggedEl = card;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', appId);
      dragPlaceholder = document.createElement('div');
      dragPlaceholder.className = 'drag-placeholder';
      requestAnimationFrame(function () { card.classList.add('is-dragging'); });
    });

    card.addEventListener('dragend', function () {
      card.classList.remove('is-dragging');
      if (dragPlaceholder) { dragPlaceholder.remove(); dragPlaceholder = null; }
      document.querySelectorAll('.app-section.drag-target-active').forEach(function (s) {
        s.classList.remove('drag-target-active');
      });
      dragState = null;
      draggedEl = null;
      setTimeout(function () { card._justDragged = false; }, 150);
    });
  }

  function findInsertionCard(grid, clientX, clientY) {
    var cards = Array.from(grid.querySelectorAll('.app-card:not(.is-dragging):not(.drag-placeholder):not(.l-card-hidden)'));
    for (var i = 0; i < cards.length; i++) {
      var r = cards[i].getBoundingClientRect();
      var midY = r.top + r.height / 2;
      var midX = r.left + r.width / 2;
      if (Math.abs(clientY - midY) < r.height / 2 && clientX < midX) return cards[i];
      if (clientY < midY) return cards[i];
    }
    return null;
  }

  function setupSectionCardDrop(section, grid, emptyZone, sectionId) {
    var expandTimer = null;

    section.addEventListener('dragover', function (e) {
      if (!dragState || dragState.type !== 'card') return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'move';
      section.classList.add('drag-target-active');

      if (section.classList.contains('is-collapsed')) {
        if (!expandTimer) {
          expandTimer = setTimeout(function () {
            var colBtn = section.querySelector('.section-collapse-btn');
            if (colBtn && section.classList.contains('is-collapsed')) colBtn.click();
          }, 450);
        }
        return;
      }
      if (!dragPlaceholder) return;
      if (emptyZone) emptyZone.style.display = 'none';

      var insertBefore = findInsertionCard(grid, e.clientX, e.clientY);
      if (insertBefore) {
        if (dragPlaceholder.nextElementSibling !== insertBefore) grid.insertBefore(dragPlaceholder, insertBefore);
      } else {
        if (dragPlaceholder.parentNode !== grid || dragPlaceholder.nextElementSibling) grid.appendChild(dragPlaceholder);
      }
    });

    section.addEventListener('dragleave', function (e) {
      if (!dragState || dragState.type !== 'card') return;
      if (expandTimer) { clearTimeout(expandTimer); expandTimer = null; }
      var r = section.getBoundingClientRect();
      if (e.clientX <= r.left || e.clientX >= r.right || e.clientY <= r.top || e.clientY >= r.bottom) {
        section.classList.remove('drag-target-active');
        if (emptyZone && grid.querySelectorAll('.app-card:not(.is-dragging)').length === 0) {
          emptyZone.style.display = 'flex';
        }
      }
    });

    section.addEventListener('drop', function (e) {
      if (!dragState || dragState.type !== 'card') return;
      e.preventDefault();
      e.stopPropagation();
      section.classList.remove('drag-target-active');
      if (expandTimer) { clearTimeout(expandTimer); expandTimer = null; }

      var insertBeforeId = null;
      if (dragPlaceholder && dragPlaceholder.parentNode === grid && dragPlaceholder.nextElementSibling) {
        insertBeforeId = dragPlaceholder.nextElementSibling.dataset.id;
      }

      var appId = dragState.appId;
      var groups = resolveGroups();
      groups.forEach(function (g) {
        var i = g.cardIds.indexOf(appId);
        if (i !== -1) g.cardIds.splice(i, 1);
      });

      var toGroup = groups.find(function (g) { return g.id === sectionId; });
      if (toGroup) {
        if (insertBeforeId) {
          var bi = toGroup.cardIds.indexOf(insertBeforeId);
          if (bi !== -1) toGroup.cardIds.splice(bi, 0, appId);
          else toGroup.cardIds.push(appId);
        } else {
          toGroup.cardIds.push(appId);
        }
        toGroup.collapsed = false;
      }

      saveGroups(groups);
      renderSections();
    });
  }

  function setupSectionHandleDrag(handle, sectionEl, sectionId) {
    var _ok = false;
    sectionEl.draggable = true;
    handle.addEventListener('mousedown', function () { _ok = true; });
    sectionEl.addEventListener('dragstart', function (e) {
      if (!_ok) { e.preventDefault(); return; }
      _ok = false;
      dragState = { type: 'section', sectionId: sectionId };
      draggedEl = sectionEl;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', sectionId);
      requestAnimationFrame(function () { sectionEl.classList.add('is-dragging'); });
    });
    sectionEl.addEventListener('dragend', function () {
      _ok = false;
      sectionEl.classList.remove('is-dragging');
      if (sectionDropLine) { sectionDropLine.remove(); sectionDropLine = null; }
      dropBeforeSection = null;
      dragState = null;
      draggedEl = null;
    });
  }

  var _sectionContainerWired = false;
  function setupSectionContainerDrag(container) {
    if (_sectionContainerWired || !container) return;
    _sectionContainerWired = true;
    container.addEventListener('dragover', function (e) {
      if (!dragState) return;
      if (dragState.type === 'card') { e.preventDefault(); return; }
      if (dragState.type !== 'section') return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (!sectionDropLine) {
        sectionDropLine = document.createElement('div');
        sectionDropLine.className = 'section-drop-line';
      }
      var sections = Array.from(container.querySelectorAll('.app-section:not(.is-dragging)'));
      dropBeforeSection = null;
      for (var i = 0; i < sections.length; i++) {
        var r = sections[i].getBoundingClientRect();
        if (e.clientY < r.top + r.height / 2) { dropBeforeSection = sections[i]; break; }
      }
      if (dropBeforeSection) container.insertBefore(sectionDropLine, dropBeforeSection);
      else container.appendChild(sectionDropLine);
    });
    container.addEventListener('drop', function (e) {
      if (!dragState || dragState.type !== 'section') return;
      e.preventDefault();
      var sectionId = dragState.sectionId;
      var groups = resolveGroups();
      var draggedGroup = groups.find(function (g) { return g.id === sectionId; });
      if (!draggedGroup) return;
      var newGroups = groups.filter(function (g) { return g.id !== sectionId; });
      var insertIdx = newGroups.length;
      if (dropBeforeSection) {
        var beforeId = dropBeforeSection.dataset.sectionId;
        var bi = newGroups.findIndex(function (g) { return g.id === beforeId; });
        if (bi !== -1) insertIdx = bi;
      }
      newGroups.splice(insertIdx, 0, draggedGroup);
      saveGroups(newGroups);
      renderSections();
    });
    container.addEventListener('dragleave', function (e) {
      if (!sectionDropLine) return;
      if (!container.contains(e.relatedTarget)) { sectionDropLine.remove(); sectionDropLine = null; }
    });
  }

  function renderSections() {
    if (currentPopupApp) closePopup();
    var container = document.getElementById('sectionsContainer');
    if (!container) return;
    var frag = document.createDocumentFragment();
    var groups = resolveGroups();
    groups.forEach(function (group) { frag.appendChild(buildSection(group)); });
    container.replaceChildren(frag);
    setupSectionContainerDrag(container);
    updateHiddenToolsToggleBadge();
    var sIn = document.getElementById('launcherSearchInput');
    filterLauncherApps(sIn ? sIn.value : '');
  }

  function setLauncherDensity(mode) {
    var density = (mode === 'detailed' || mode === 'list') ? mode : 'compact';
    if (global.LauncherConfig) {
      global.LauncherConfig.update({ view: { density: density } }, false);
    } else {
      try { localStorage.setItem('cmt-launcher-view-mode', density); } catch (_) {}
    }
    var layout = document.getElementById('launcherLayout');
    if (layout) {
      layout.classList.toggle('view-compact', density === 'compact');
      layout.classList.toggle('view-detailed', density === 'detailed');
      layout.classList.toggle('view-list', density === 'list');
    }
    document.querySelectorAll('.l-view-btn[data-view]').forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.view === density);
    });
  }

  function setLauncherCardSize(size) {
    var s = (size === 'sm' || size === 'lg') ? size : 'md';
    if (global.LauncherConfig) {
      global.LauncherConfig.update({ view: { cardSize: s } }, false);
    }
    var layout = document.getElementById('launcherLayout');
    if (layout) {
      layout.classList.toggle('card-size-sm', s === 'sm');
      layout.classList.toggle('card-size-md', s === 'md');
      layout.classList.toggle('card-size-lg', s === 'lg');
    }
  }

  function applyViewPreferences() {
    var cfg = global.LauncherConfig ? global.LauncherConfig.get() : null;
    var density = (cfg && cfg.view && cfg.view.density) || localStorage.getItem('cmt-launcher-view-mode') || 'compact';
    var cardSize = (cfg && cfg.view && cfg.view.cardSize) || 'md';
    setLauncherDensity(density);
    setLauncherCardSize(cardSize);
  }

  function initViewMode() {
    applyViewPreferences();
    document.querySelectorAll('.l-view-btn[data-view]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        setLauncherDensity(btn.dataset.view);
      });
    });

    var toggleHiddenBtn = document.getElementById('toggleHiddenToolsBtn');
    if (toggleHiddenBtn) {
      toggleHiddenBtn.addEventListener('click', function () {
        _showHiddenTools = !_showHiddenTools;
        renderSections();
      });
    }

    var collapseAllBtn = document.getElementById('collapseAllSectionsBtn');
    if (collapseAllBtn) {
      collapseAllBtn.addEventListener('click', function () {
        var groups = resolveGroups();
        var anyOpen = groups.some(function (g) { return !g.collapsed; });
        groups.forEach(function (g) { g.collapsed = anyOpen; });
        saveGroups(groups);
        renderSections();
      });
    }
  }

  function filterLauncherApps(query) {
    var q = (query || '').trim().toLowerCase();
    var container = document.getElementById('sectionsContainer');
    if (!container) return;
    var sections = container.querySelectorAll('.app-section');
    var totalVisible = 0;
    var clearBtn = document.getElementById('launcherSearchClearBtn');
    if (clearBtn) clearBtn.hidden = !q;

    sections.forEach(function (sec) {
      var cards = sec.querySelectorAll('.app-card');
      var secVisible = 0;
      cards.forEach(function (card) {
        var appId = card.dataset.id || '';
        var hiddenApp = isAppHidden(appId);
        if (!q) {
          var show = !hiddenApp || _showHiddenTools;
          card.classList.toggle('l-card-hidden', !show);
          if (show) { secVisible++; totalVisible++; }
          return;
        }
        var titleEl = card.querySelector('.card-title');
        var descEl = card.querySelector('.card-desc');
        var titleText = (titleEl ? titleEl.textContent : '').toLowerCase();
        var descText = (descEl ? descEl.textContent : '').toLowerCase();
        var cardCfg = getCardConfig(appId) || {};
        var notesText = (cardCfg.notes || '').toLowerCase();

        var match = (
          titleText.indexOf(q) !== -1 ||
          descText.indexOf(q) !== -1 ||
          appId.toLowerCase().indexOf(q) !== -1 ||
          notesText.indexOf(q) !== -1
        );
        if (match) {
          card.classList.remove('l-card-hidden');
          secVisible++;
          totalVisible++;
        } else {
          card.classList.add('l-card-hidden');
        }
      });

      if (q && secVisible === 0) {
        sec.classList.add('l-section-hidden');
      } else {
        sec.classList.remove('l-section-hidden');
      }
      sec.classList.toggle('is-search-expanded', !!(q && secVisible > 0));
    });

    var quickEl = document.getElementById('launcherQuickResults');
    var quickMatches = 0;
    if (quickEl && global.QuickSwitcher) {
      if (!q) {
        quickEl.hidden = true;
        quickEl.style.display = 'none';
        quickEl.innerHTML = '';
      } else {
        var matches = global.QuickSwitcher.search(q, 16);
        quickMatches = matches.length;
        if (matches.length === 0) {
          quickEl.hidden = true;
          quickEl.style.display = 'none';
          quickEl.innerHTML = '';
        } else {
          quickEl.hidden = false;
          quickEl.style.display = 'flex';
          quickEl.innerHTML = '';
          matches.forEach(function (item) {
            var card = document.createElement('div');
            card.className = 'l-quick-result-chip';
            var img = document.createElement('img');
            img.src = 'assets/icons/' + item.icon;
            img.alt = '';
            img.className = 'l-quick-result-icon';
            var info = document.createElement('div');
            info.className = 'l-quick-result-info';
            var ttl = document.createElement('span');
            ttl.textContent = item.title;
            var sub = document.createElement('span');
            sub.className = 'l-quick-result-sub';
            sub.textContent = item.catLabel + (item.sub ? ' · ' + item.sub : '');
            info.appendChild(ttl);
            info.appendChild(sub);
            card.appendChild(img);
            card.appendChild(info);

            if (item.cat === 'student' || item.cat === 'class') {
              var acts = document.createElement('span');
              acts.className = 'l-quick-result-acts';
              [
                { short: 'Grades', href: 'pages/grade-sheet.html', mode: 'grades' },
                { short: 'Tracker', href: 'pages/participation-tracker.html', mode: 'tracker' },
                { short: '360', href: 'pages/file-manager.html', mode: 'dossier' }
              ].forEach(function (qd) {
                var b = document.createElement('button');
                b.type = 'button';
                b.className = 'l-quick-result-act-btn';
                b.textContent = qd.short;
                b.addEventListener('click', function (ev) {
                  ev.stopPropagation();
                  global.QuickSwitcher.launchAction({
                    url: qd.href,
                    mode: qd.mode,
                    studentName: item.cat === 'student' ? item.title : '',
                    studentId: item.cat === 'student' ? (item.studentId || '') : '',
                    className: item.cat === 'student' ? item.sub : item.title,
                    classId: item.classId || ''
                  });
                });
                acts.appendChild(b);
              });
              card.appendChild(acts);
            }

            card.addEventListener('click', function () {
              global.QuickSwitcher.openForTarget(item);
            });
            quickEl.appendChild(card);
          });
        }
      }
    }

    var emptyEl = document.getElementById('launcherSearchEmpty');
    if (emptyEl) {
      emptyEl.hidden = !(q && totalVisible === 0 && quickMatches === 0);
    }
  }

  function initSearchFilter() {
    var searchInput = document.getElementById('launcherSearchInput');
    var clearBtn = document.getElementById('launcherSearchClearBtn');

    if (searchInput) {
      searchInput.addEventListener('focus', function () {
        if (global.QuickSwitcher && typeof global.QuickSwitcher.ensureLoaded === 'function') {
          global.QuickSwitcher.ensureLoaded().then(function () {
            if (searchInput.value) filterLauncherApps(searchInput.value);
          });
        }
      });
      searchInput.addEventListener('input', function () {
        if (global.QuickSwitcher && typeof global.QuickSwitcher.ensureLoaded === 'function') {
          global.QuickSwitcher.ensureLoaded().then(function () {
            filterLauncherApps(searchInput.value);
          });
        }
        filterLauncherApps(this.value);
      });

      searchInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          var firstVisibleCard = document.querySelector('.app-section:not(.l-section-hidden) .app-card:not(.l-card-hidden)');
          if (firstVisibleCard) {
            var body = firstVisibleCard.querySelector('.card-body');
            if (body) body.click();
          }
        } else if (e.key === 'Escape') {
          e.preventDefault();
          this.value = '';
          filterLauncherApps('');
          this.blur();
        }
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        if (searchInput) {
          searchInput.value = '';
          searchInput.focus();
        }
        filterLauncherApps('');
      });
    }

    // Keep '/' for local tool filter; Ctrl+K / Cmd+K is handled by QuickSwitcher!
    global.addEventListener('keydown', function (e) {
      var tag = (document.activeElement && document.activeElement.tagName) ? document.activeElement.tagName.toUpperCase() : '';
      var isInput = tag === 'INPUT' || tag === 'TEXTAREA' || (document.activeElement && document.activeElement.isContentEditable);
      if (!isInput && e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        e.preventDefault();
        if (searchInput) {
          searchInput.focus();
          searchInput.select();
        }
      }
    });
  }

  // Expose globals needed by other launcher modules
  global.APPS = APPS;
  global.DEFAULT_GROUPS = DEFAULT_GROUPS;
  global.PRESENTATION_APP_IDS = PRESENTATION_APP_IDS;
  global.getGroups = getGroups;
  global.saveGroups = saveGroups;
  global.resolveGroups = resolveGroups;
  global.genGroupId = genGroupId;
  global.getCardConfig = getCardConfig;
  global.saveCardConfig = saveCardConfig;
  global.getAllCardConfigs = getAllCardConfigs;
  global.saveLauncherConfigFile = saveLauncherConfigFile;
  global.loadLauncherConfigFile = loadLauncherConfigFile;
  global.withBoardCardConfig = withBoardCardConfig;
  global.openApp = openApp;
  global.openHowTo = openHowTo;
  global.renderSections = renderSections;
  global.closePopup = closePopup;
  global.initPopupControls = initPopupControls;
  global.setLauncherDensity = setLauncherDensity;
  global.setLauncherCardSize = setLauncherCardSize;
  global.initViewMode = initViewMode;
  global.filterLauncherApps = filterLauncherApps;
  global.initSearchFilter = initSearchFilter;
})(window);
