(function () {
  'use strict';

  // ── State Management ──
  var state = {
    students: [],
    adminData: {
      students: {},
      actions: []
    },
    config: {
      acronyms: [],
      infractions: [],
      sanctionTiers: [],
      actionTypes: [],
      tabs: [],
      columns: [],
      periods: []
    },
    currentGroupId: 'all',
    currentPeriodId: 'all',
    selectedPeriods: ['all'],
    activeTab: 'all',
    searchQuery: '',
    selectedStudentId: null,
    exportCategory: 'all',
    exportFormat: 'html',
    pendingImport: null
  };

  // Helper to check if French language is active
  function isFrench() {
    try {
      return (typeof getLang === 'function' && getLang() === 'fr');
    } catch (e) {
      return false;
    }
  }

  // ── Startup & Data Loading ──
  document.addEventListener('DOMContentLoaded', async function () {
    initDefaults();
    await loadAllData();
    setupEventListeners();
    populateGroupSelector();
    populatePeriodSelector();

    // Check URL query parameters for direct navigation
    try {
      var params = new URLSearchParams(window.location.search);
      var paramPeriod = params.get('period');
      var paramStudentId = params.get('studentId') || params.get('student');
      if (paramPeriod) {
        state.selectedPeriods = [paramPeriod];
        state.currentPeriodId = paramPeriod;
      }
      if (paramStudentId) {
        setTimeout(function () {
          window.openStudentProfileModal(paramStudentId);
        }, 150);
      }
    } catch (_) {}

    renderAll();
    if (typeof applyTranslations === 'function') applyTranslations();
    if (window._cmtApplyNavBrand) window._cmtApplyNavBrand();
    if (typeof initHamburger === 'function') initHamburger('app-hamburger');
  });

  window.onLanguageChanged = function () {
    populateGroupSelector();
    populatePeriodSelector();
    renderAll();
    if (typeof applyTranslations === 'function') applyTranslations();
  };

  function initDefaults() {
    var defs = window.ADMIN_GROUPS_CONFIG || window.ADMIN_GROUPS_DEFAULTS || {};
    var rawCols = Array.isArray(defs.columns) ? JSON.parse(JSON.stringify(defs.columns)) : ((window.ADMIN_GROUPS_DEFAULTS && window.ADMIN_GROUPS_DEFAULTS.columns) || []);

    // Expand legacy single 'infractions' column if present
    var expandedCols = [];
    rawCols.forEach(function (col) {
      if (col.type === 'infractions' || col.key === 'infractions') {
        var infs = Array.isArray(defs.infractions) && defs.infractions.length ? defs.infractions : ((window.ADMIN_GROUPS_DEFAULTS && window.ADMIN_GROUPS_DEFAULTS.infractions) || []);
        infs.forEach(function (inf) {
          expandedCols.push({
            key: inf.key,
            name: inf.name,
            nameFr: inf.nameFr || inf.name,
            visible: col.visible !== false,
            locked: false,
            tab: col.tab || 'discipline',
            type: 'infraction',
            weight: inf.weight != null ? inf.weight : 1,
            icon: inf.icon || 'note'
          });
        });
      } else {
        expandedCols.push(col);
      }
    });

    state.config = {
      acronyms: Array.isArray(defs.acronyms) ? JSON.parse(JSON.stringify(defs.acronyms)) : ((window.ADMIN_GROUPS_DEFAULTS && window.ADMIN_GROUPS_DEFAULTS.acronyms) || []),
      infractions: Array.isArray(defs.infractions) ? JSON.parse(JSON.stringify(defs.infractions)) : ((window.ADMIN_GROUPS_DEFAULTS && window.ADMIN_GROUPS_DEFAULTS.infractions) || []),
      sanctionTiers: Array.isArray(defs.sanctionTiers) ? JSON.parse(JSON.stringify(defs.sanctionTiers)) : ((window.ADMIN_GROUPS_DEFAULTS && window.ADMIN_GROUPS_DEFAULTS.sanctionTiers) || []),
      actionTypes: Array.isArray(defs.actionTypes) ? JSON.parse(JSON.stringify(defs.actionTypes)) : ((window.ADMIN_GROUPS_DEFAULTS && window.ADMIN_GROUPS_DEFAULTS.actionTypes) || []),
      tabs: Array.isArray(defs.tabs) ? JSON.parse(JSON.stringify(defs.tabs)) : ((window.ADMIN_GROUPS_DEFAULTS && window.ADMIN_GROUPS_DEFAULTS.tabs) || []),
      columns: expandedCols,
      periods: Array.isArray(defs.periods) ? JSON.parse(JSON.stringify(defs.periods)) : ((window.ADMIN_GROUPS_DEFAULTS && window.ADMIN_GROUPS_DEFAULTS.periods) || [])
    };

    syncInfractionsFromColumns(state.config);
  }

  function syncInfractionsFromColumns(cfg) {
    if (!cfg || !Array.isArray(cfg.columns)) return;
    var infCols = cfg.columns.filter(function (c) { return c.type === 'infraction'; });
    if (infCols.length > 0) {
      cfg.infractions = infCols.map(function (c) {
        return {
          key: c.key,
          name: c.name,
          nameFr: c.nameFr || c.name,
          description: c.description || c.desc || '',
          descriptionFr: c.descriptionFr || c.descFr || '',
          weight: c.weight != null && !isNaN(parseFloat(c.weight)) ? parseFloat(c.weight) : 0,
          icon: c.icon || 'note'
        };
      });
    }
  }

  function getInfractionsList() {
    var cols = (state.config && state.config.columns) || [];
    var infCols = cols.filter(function (c) { return c.type === 'infraction'; });
    if (infCols.length > 0) {
      return infCols;
    }
    return (state.config && state.config.infractions) || [];
  }

  async function loadAllData() {
    try {
      var localCfg = localStorage.getItem('cmt-admin-groups-config');
      if (localCfg) {
        window.ADMIN_GROUPS_CONFIG = JSON.parse(localCfg);
        initDefaults();
      }
    } catch (e) {}

    try {
      if (window.Desktop && Desktop.isElectron()) {
        // 1. Read class-groups.js
        var cgRes = await Desktop.readText('user', 'class-groups.js');
        if (cgRes && cgRes.ok && cgRes.content) {
          evalInContext(cgRes.content);
        }

        // 2. Read students.js
        var stRes = await Desktop.readText('user', 'students.js');
        if (stRes && stRes.ok && stRes.content) {
          evalInContext(stRes.content);
        }

        // 3. Read administrative-groups.json
        var admRes = await Desktop.readText('user', 'administrative-groups.json');
        if (admRes && admRes.ok && admRes.content) {
          try { state.adminData = JSON.parse(admRes.content); } catch (e) {}
        }

        // 4. Read custom config if present (prefer .json, fallback to legacy .js)
        var cfgJsonRes = (typeof Desktop.readJson === 'function') ? await Desktop.readJson('user', 'admin-groups-config.json') : null;
        if (cfgJsonRes && cfgJsonRes.ok && cfgJsonRes.data && typeof cfgJsonRes.data === 'object') {
          window.ADMIN_GROUPS_CONFIG = cfgJsonRes.data;
          initDefaults();
        } else {
          var cfgRes = await Desktop.readText('user', 'admin-groups-config.js');
          if (cfgRes && cfgRes.ok && cfgRes.content) {
            evalInContext(cfgRes.content);
            initDefaults();
          }
        }
      } else {
        try {
          var savedData = localStorage.getItem('cmt-admin-groups-data');
          if (savedData) {
            state.adminData = JSON.parse(savedData);
          }
        } catch (e) {}
      }
    } catch (err) {
      console.warn('Error loading administrative data files:', err);
    }

    mergeStudentData();
  }

  function evalInContext(code) {
    try {
      var fn = new Function(code);
      fn();
    } catch (e) {
      console.warn('Eval context error:', e);
    }
  }

  function mergeStudentData() {
    var rawStudents = window.STUDENTS_ROSTER || [];
    var classMeta = (window.CLASS_GROUPS_DATA && window.CLASS_GROUPS_DATA.classGroupsMeta) || window.CLASS_GROUPS_META || {};
    var adminStudents = (state.adminData && state.adminData.students) || {};
    var excludedIds = (state.adminData && state.adminData.excludedStudentIds) || [];
    var archivedIds = (state.adminData && state.adminData.archivedStudentIds) || [];
    var hiddenIds = excludedIds.concat(archivedIds);

    // Group mapping & student collection
    var studentGroupMap = {};
    var knownStudentsMap = {};

    rawStudents.forEach(function (s) {
      var uuid = s.uuid || s.id;
      if (uuid && hiddenIds.indexOf(uuid) === -1) knownStudentsMap[uuid] = s;
    });

    Object.keys(classMeta).forEach(function (gId) {
      var grp = classMeta[gId];
      (grp.students || []).forEach(function (sItem) {
        var sUuid = typeof sItem === 'string' ? sItem : (sItem.uuid || sItem.id);
        if (sUuid && hiddenIds.indexOf(sUuid) === -1) {
          studentGroupMap[sUuid] = studentGroupMap[sUuid] || [];
          studentGroupMap[sUuid].push({ id: gId, name: grp.name || gId });
          if (!knownStudentsMap[sUuid]) {
            if (typeof sItem === 'object') {
              knownStudentsMap[sUuid] = sItem;
            } else {
              knownStudentsMap[sUuid] = { uuid: sUuid, firstName: sUuid, lastName: '', adminClass: grp.name || gId };
            }
          }
        }
      });
    });

    // Also include students stored directly in administrative-groups.json
    Object.keys(adminStudents).forEach(function (uuid) {
      if (hiddenIds.indexOf(uuid) === -1 && !knownStudentsMap[uuid]) {
        var adm = adminStudents[uuid];
        knownStudentsMap[uuid] = {
          uuid: uuid,
          firstName: adm.firstName || 'Student',
          lastName: adm.lastName || '',
          dob: adm.dob || '',
          adminClass: adm.adminClass || '',
          sen: adm.sen || false
        };
      }
    });

    var allUuids = Object.keys(knownStudentsMap);
    state.students = allUuids.map(function (uuid) {
      var s = knownStudentsMap[uuid];
      var adm = adminStudents[uuid] || {};
      var groups = studentGroupMap[uuid] || [];

      // Calculate age from DOB
      var dob = s.dob || adm.dob || '';
      var age = calculateAge(dob);

      // Points, periods and infractions
      var periods = (adm.periods && typeof adm.periods === 'object') ? JSON.parse(JSON.stringify(adm.periods)) : {};
      var infractions = adm.infractions || { lates: 0, missingHomework: 0, missingMaterial: 0, disruptive: 0, dismissals: 0, unexcusedAbsence: 0 };

      // If periods exist, compute cumulative totals across all periods
      if (Object.keys(periods).length > 0) {
        var computedInfractions = {};
        (state.config.infractions || []).forEach(function (inf) {
          computedInfractions[inf.key] = 0;
        });
        Object.keys(periods).forEach(function (pid) {
          var pData = periods[pid];
          if (pData && pData.infractions) {
            Object.keys(pData.infractions).forEach(function (k) {
              computedInfractions[k] = (computedInfractions[k] || 0) + (parseInt(pData.infractions[k], 10) || 0);
            });
          }
        });
        infractions = computedInfractions;
      } else {
        // If periods object is empty but legacy infractions had data, assign to first period
        var firstPeriodId = (state.config.periods && state.config.periods[0] && state.config.periods[0].id) || 'p1';
        var hasNonZero = Object.keys(infractions).some(function (k) { return (parseInt(infractions[k], 10) || 0) > 0; });
        if (hasNonZero) {
          periods[firstPeriodId] = {
            infractions: JSON.parse(JSON.stringify(infractions)),
            startDate: (state.config.periods && state.config.periods[0] && state.config.periods[0].startDate) || '',
            endDate: (state.config.periods && state.config.periods[0] && state.config.periods[0].endDate) || ''
          };
          state.adminData.students = state.adminData.students || {};
          state.adminData.students[uuid] = state.adminData.students[uuid] || {};
          state.adminData.students[uuid].periods = periods;
        }
      }

      var points = calculateDisciplinePoints(infractions);
      var sanction = determineSanctionTier(points);

      return {
        uuid: uuid,
        firstName: s.firstName || adm.firstName || '',
        lastName: s.lastName || adm.lastName || '',
        dob: dob,
        age: age,
        adminClass: s.adminClass || adm.adminClass || (groups[0] ? groups[0].name : ''),
        sen: s.sen || adm.sen || false,
        senDetails: adm.senDetails || (s.sen ? 'SEN' : ''),
        gender: s.gender || adm.gender || '',
        studentNumber: adm.studentNumber || '',
        regime: adm.regime || 'DP',
        exitPermission: adm.exitPermission || 'AUT',
        guardian1Name: adm.guardian1Name || '',
        guardian1Phone: adm.guardian1Phone || '',
        guardian1Email: adm.guardian1Email || '',
        address: adm.address || '',
        emergencyContact: adm.emergencyContact || '',
        medicalNotes: adm.medicalNotes || '',
        periods: periods,
        infractions: infractions,
        points: points,
        sanction: sanction,
        sanctionDecisions: (adm.sanctionDecisions && typeof adm.sanctionDecisions === 'object') ? JSON.parse(JSON.stringify(adm.sanctionDecisions)) : {},
        groups: groups,
        notes: adm.notes || '',
        customFields: adm.customFields || {}
      };
    });
  }

  function calculateAge(dobStr) {
    if (!dobStr) return '';
    var birth = new Date(dobStr);
    if (isNaN(birth.getTime())) return '';
    var today = new Date();
    var age = today.getFullYear() - birth.getFullYear();
    var m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
    return age >= 0 ? age : '';
  }

  // Returns a CSS colour for an individual infraction count value.
  // 0 → green (clean), 1–2 → orange (borderline), 3+ → red (bad).
  function getInfractionCountColor(val) {
    val = parseInt(val, 10) || 0;
    if (val <= 0) return '#16a34a';
    if (val <= 2) return '#d97706';
    return '#dc2626';
  }

  function calculateDisciplinePoints(infractions) {
    if (!infractions) return 0;
    var total = 0;
    var infList = getInfractionsList();
    infList.forEach(function (inf) {
      var count = parseInt(infractions[inf.key] || 0, 10);
      var weight = inf.weight != null && !isNaN(parseFloat(inf.weight)) ? parseFloat(inf.weight) : 1;
      total += count * weight;
    });
    return total;
  }

  function isTierApplicableToPeriod(tier, periodScope) {
    if (!tier.periodScope || tier.periodScope === 'all' || tier.periodScope === 'any_period') {
      return true;
    }
    var scopeList = Array.isArray(tier.periodScope) ? tier.periodScope : String(tier.periodScope).split(',').map(function (s) { return s.trim(); });
    var activeScopes = Array.isArray(periodScope) ? periodScope : (typeof periodScope === 'string' ? periodScope.split(',').map(function (s) { return s.trim(); }) : ['all']);
    if (activeScopes.indexOf('all') !== -1 || activeScopes.length === 0) {
      return true;
    }
    return activeScopes.some(function (pid) { return scopeList.indexOf(pid) !== -1; });
  }

  function getPeriodScopeKey(periodsScope) {
    var scope = periodsScope || state.selectedPeriods || state.currentPeriodId || 'all';
    if (typeof scope === 'string') {
      if (!scope || scope === 'all') return 'all';
      var parts = scope.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      return parts.length ? parts.slice().sort().join(',') : 'all';
    }
    if (Array.isArray(scope)) {
      if (scope.length === 0 || scope.indexOf('all') !== -1) return 'all';
      return scope.slice().sort().join(',');
    }
    return 'all';
  }

  function getStudentSanctionDecision(studentOrUuid, periodsScope) {
    var uuid = typeof studentOrUuid === 'string' ? studentOrUuid : (studentOrUuid && studentOrUuid.uuid);
    if (!uuid) return null;
    var key = getPeriodScopeKey(periodsScope);
    var admDecisions = state.adminData && state.adminData.students && state.adminData.students[uuid] && state.adminData.students[uuid].sanctionDecisions;
    if (admDecisions && admDecisions[key]) return admDecisions[key];
    if (typeof studentOrUuid === 'object' && studentOrUuid.sanctionDecisions && studentOrUuid.sanctionDecisions[key]) {
      return studentOrUuid.sanctionDecisions[key];
    }
    return null;
  }

  function resolveStudentSanctionDisplay(student, pPoints, pSanction, periodsScope) {
    var isFr = isFrench();
    var recLabel = pSanction ? (isFr ? (pSanction.nameFr || pSanction.name) : pSanction.name) : '';
    var decision = getStudentSanctionDecision(student, periodsScope);
    var status = (decision && decision.status) ? decision.status : (pSanction ? 'recommended' : 'clean');
    var effectiveLabel = recLabel;
    var effectiveTier = pSanction;
    var isCustom = false;

    if (decision && decision.overrideTierId) {
      if (decision.overrideTierId === '__custom__') {
        if (decision.customLabel && decision.customLabel.trim()) {
          effectiveLabel = decision.customLabel.trim();
          isCustom = true;
        }
      } else {
        var foundTier = (state.config.sanctionTiers || []).find(function (tier) { return tier.id === decision.overrideTierId; });
        if (foundTier) {
          effectiveTier = foundTier;
          effectiveLabel = isFr ? (foundTier.nameFr || foundTier.name) : foundTier.name;
          isCustom = true;
        }
      }
    }

    if (!effectiveLabel) {
      effectiveLabel = t('agCleanRecord', 'Clean');
    }

    var badgeClass = 'badge-clean';
    var icon = 'check';
    var displayText = effectiveLabel;

    if (status === 'done') {
      badgeClass = 'badge-sanction-done';
      icon = 'check-circle';
      displayText = t('agSanctionStatusDone', 'Done') + ' · ' + effectiveLabel;
    } else if (status === 'postponed') {
      badgeClass = 'badge-sanction-postponed';
      icon = 'clock';
      displayText = t('agSanctionStatusPostponed', 'Postponed') + ' · ' + effectiveLabel;
    } else if (status === 'dismissed') {
      badgeClass = 'badge-sanction-dismissed';
      icon = 'close';
      displayText = t('agSanctionStatusDismissed', 'Not Needed') + (recLabel || isCustom ? (' · ' + effectiveLabel) : '');
    } else if (effectiveTier || isCustom) {
      badgeClass = (effectiveTier && effectiveTier.badgeClass) ? effectiveTier.badgeClass : 'badge-tier1';
      icon = (effectiveTier && effectiveTier.icon) ? effectiveTier.icon : 'error';
      displayText = effectiveLabel;
    }

    return {
      recommendedTier: pSanction,
      recommendedLabel: recLabel,
      decision: decision,
      status: status,
      effectiveLabel: effectiveLabel,
      displayText: displayText,
      badgeClass: badgeClass,
      icon: icon,
      note: (decision && decision.note) ? decision.note : '',
      isCustom: isCustom
    };
  }

  function determineSanctionTier(points, periodScope) {
    if (points <= 0) return null;
    var tiers = state.config.sanctionTiers || [];
    var pScope = periodScope || state.selectedPeriods || state.currentPeriodId || 'all';
    for (var i = tiers.length - 1; i >= 0; i--) {
      var t = tiers[i];
      if (points >= t.minPoints && isTierApplicableToPeriod(t, pScope)) {
        if (t.maxPoints && points > t.maxPoints) continue;
        return t;
      }
    }
    return null;
  }

  function populateGroupSelector() {
    var sel = document.getElementById('groupSelect');
    if (!sel) return;
    sel.innerHTML = '<option value="all">' + t('agFilterAllStudents', 'All Students') + '</option>';

    var classMeta = (window.CLASS_GROUPS_DATA && window.CLASS_GROUPS_DATA.classGroupsMeta) || window.CLASS_GROUPS_META || {};
    Object.keys(classMeta).forEach(function (gId) {
      var grp = classMeta[gId];
      var opt = document.createElement('option');
      opt.value = gId;
      opt.textContent = (grp.name || gId) + ' (' + (grp.students ? grp.students.length : 0) + ')';
      sel.appendChild(opt);
    });
    sel.value = state.currentGroupId;
  }

  function populatePeriodSelector() {
    var sel = document.getElementById('agPeriodSelect');
    if (!sel) return;
    var isFr = isFrench();
    var periods = (state.config && state.config.periods) || [];
    var isAllSelected = !state.selectedPeriods || state.selectedPeriods.indexOf('all') !== -1 || state.selectedPeriods.length === 0;
    var html = '<option value="all"' + (isAllSelected ? ' selected' : '') + '>' + (isFr ? 'Toute l\'année (Cumulatif)' : 'All Year (Cumulative)') + '</option>';
    periods.forEach(function (p) {
      var pName = isFr ? (p.nameFr || p.name) : p.name;
      var dateRange = '';
      if (p.startDate && p.endDate) {
        dateRange = ' (' + p.startDate + ' → ' + p.endDate + ')';
      }
      var isSingleSelected = !isAllSelected && state.selectedPeriods.length === 1 && state.selectedPeriods[0] === p.id;
      html += '<option value="' + escapeHtml(p.id) + '"' + (isSingleSelected ? ' selected' : '') + '>' + escapeHtml(pName + dateRange) + '</option>';
    });

    if (!isAllSelected && state.selectedPeriods.length > 1) {
      html += '<option value="' + escapeHtml(state.selectedPeriods.join(',')) + '" selected>' + (isFr ? ('Périodes sélectionnées (' + state.selectedPeriods.length + ')') : ('Selected Periods (' + state.selectedPeriods.length + ')')) + '</option>';
    }

    sel.innerHTML = html;
  }

  window.onPeriodFilterChanged = function (val) {
    if (!val || val === 'all') {
      state.selectedPeriods = ['all'];
      state.currentPeriodId = 'all';
    } else if (val.indexOf(',') !== -1) {
      state.selectedPeriods = val.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      state.currentPeriodId = val;
    } else {
      state.selectedPeriods = [val];
      state.currentPeriodId = val;
    }
    renderPeriodChips();
    renderTable();
  };

  window.toggleMainPeriodFilter = function (periodId) {
    if (periodId === 'all') {
      state.selectedPeriods = ['all'];
      state.currentPeriodId = 'all';
    } else {
      var cur = state.selectedPeriods || ['all'];
      var isAll = cur.indexOf('all') !== -1 || cur.length === 0;

      if (isAll) {
        state.selectedPeriods = [periodId];
      } else {
        var idx = cur.indexOf(periodId);
        if (idx !== -1) {
          cur.splice(idx, 1);
          if (cur.length === 0) {
            state.selectedPeriods = ['all'];
          } else {
            state.selectedPeriods = cur;
          }
        } else {
          cur.push(periodId);
          state.selectedPeriods = cur;
        }
      }
      state.currentPeriodId = state.selectedPeriods.length === 1 ? state.selectedPeriods[0] : (state.selectedPeriods.indexOf('all') !== -1 ? 'all' : state.selectedPeriods.join(','));
    }

    populatePeriodSelector();
    renderPeriodChips();
    renderTable();
  };

  function setupEventListeners() {
    // Group select
    var sel = document.getElementById('groupSelect');
    if (sel) {
      sel.addEventListener('change', function () {
        state.currentGroupId = sel.value;
        renderAll();
      });
    }
    // Search
    var searchInput = document.getElementById('studentSearchInput');
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        state.searchQuery = searchInput.value.trim().toLowerCase();
        renderTable();
      });
    }

    // Shortcuts
    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        saveAllData();
      }
    });
  }

  // ── Render Period Filter Chips (Above Tabs Bar) ──
  function renderPeriodChips() {
    var container = document.getElementById('agPeriodChipsBar');
    if (!container) return;

    var periods = (state.config && state.config.periods) || [];
    var isFr = isFrench();
    var selectedP = state.selectedPeriods || ['all'];
    var isAllSelected = selectedP.indexOf('all') !== -1 || selectedP.length === 0;

    var html = '<span class="ag-period-chips-label">' + svgIcon('clock') + ' <span>' + (isFr ? 'Périodes :' : (typeof t === 'function' ? t('agFilterPeriodChips', 'Periods:') : 'Periods:')) + '</span></span>';

    var allYearLabel = isFr ? 'Toute l\'année (Cumulatif)' : (typeof t === 'function' ? t('agPeriodAllYear', 'All Year (Cumulative)') : 'All Year (Cumulative)');
    html += '<button type="button" class="ag-period-chip' + (isAllSelected ? ' active' : '') + '" onclick="window.toggleMainPeriodFilter(\'all\')" title="' + (isFr ? 'Toute l\'année (Cumulatif)' : 'All Year (Cumulative)') + '">';
    html += (isAllSelected ? svgIcon('check') : '') + ' <span>' + escapeHtml(allYearLabel) + '</span>';
    html += '</button>';

    periods.forEach(function (p) {
      var isChipActive = !isAllSelected && selectedP.indexOf(p.id) !== -1;
      var pName = isFr ? (p.nameFr || p.name) : p.name;
      var dateRange = '';
      if (p.startDate && p.endDate) {
        dateRange = ' (' + p.startDate + ' → ' + p.endDate + ')';
      }
      var pAtts = getPeriodAttachments(p.id);
      var attBadge = pAtts.length ? (' <span class="ag-chip-att-badge" title="' + pAtts.length + ' ' + (isFr ? 'PDF(s) joint(s)' : 'attached PDF(s)') + '">' + svgIcon('file-text') + ' ' + pAtts.length + '</span>') : '';

      html += '<button type="button" class="ag-period-chip' + (isChipActive ? ' active' : '') + '" onclick="window.toggleMainPeriodFilter(\'' + escapeHtml(p.id) + '\')" title="' + escapeHtml(pName + dateRange) + '">';
      html += (isChipActive ? svgIcon('check') : '') + ' <span>' + escapeHtml(p.id.toUpperCase() + (pName ? ': ' + pName : '')) + '</span>' + attBadge;
      html += '</button>';
    });

    // Button to manage/attach Period PDFs
    var periodAttachTitle = isFr ? 'PDFs de période / Joindre' : (typeof t === 'function' ? t('agBtnPeriodPdfs', 'Period PDFs / Attach ▾') : 'Period PDFs / Attach ▾');
    html += '<button type="button" class="btn btn-secondary ag-period-attach-btn" onclick="window.openPeriodAttachmentsModal()" title="' + (isFr ? 'Gérer ou joindre des PDFs aux périodes' : 'Manage or attach PDFs to periods') + '">';
    html += svgIcon('file-text') + ' <span>' + escapeHtml(periodAttachTitle) + '</span>';
    html += '</button>';

    container.innerHTML = html;
  }

  // ── Render Main Navigation Tabs ──
  function renderMainTabs() {
    var container = document.getElementById('agMainTabsBar');
    if (!container) return;

    var tabs = (state.config && state.config.tabs) || [];
    var isFr = isFrench();
    var html = '';

    if (tabs.length && !tabs.some(function (t) { return t.id === state.activeTab; })) {
      state.activeTab = tabs[0].id;
    }

    tabs.forEach(function (t) {
      var isActive = state.activeTab === t.id;
      var tName = isFr ? (t.nameFr || t.name) : t.name;
      html += '<button type="button" class="ag-tab-btn' + (isActive ? ' active' : '') + '" onclick="window.switchMainTab(\'' + escapeHtml(t.id) + '\')">';
      html += svgIcon(t.icon || 'table') + ' <span>' + escapeHtml(tName) + '</span>';
      html += '</button>';
    });

    container.innerHTML = html;
  }

  window.switchMainTab = function (tabId) {
    state.activeTab = tabId || 'all';
    renderMainTabs();
    renderTable();
  };


  // ── Helpers for Filtering & Values ──
  function getFilteredStudents() {
    var list = state.students || [];
    if (state.currentGroupId && state.currentGroupId !== 'all') {
      list = list.filter(function (s) {
        return s.groups.some(function (g) { return g.id === state.currentGroupId; }) || s.adminClass === state.currentGroupId;
      });
    }
    if (state.searchQuery) {
      var q = state.searchQuery;
      list = list.filter(function (s) {
        var fn = (s.firstName || '').toLowerCase();
        var ln = (s.lastName || '').toLowerCase();
        var cl = (s.adminClass || '').toLowerCase();
        return fn.indexOf(q) !== -1 || ln.indexOf(q) !== -1 || cl.indexOf(q) !== -1;
      });
    }
    return list;
  }

  function getStudentActions(uuid) {
    return (state.adminData.actions || []).filter(function (a) { return a.studentId === uuid; });
  }

  function getStudentPeriodInfractions(student, periodsScope) {
    if (!student) return {};
    var scope = periodsScope || state.selectedPeriods || state.currentPeriodId || 'all';
    var isAll = false;
    var targetPeriods = [];

    if (typeof scope === 'string') {
      if (scope === 'all' || !scope) {
        isAll = true;
      } else {
        targetPeriods = scope.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      }
    } else if (Array.isArray(scope)) {
      if (scope.indexOf('all') !== -1 || scope.length === 0) {
        isAll = true;
      } else {
        targetPeriods = scope;
      }
    }

    if (isAll) {
      if (student.periods && Object.keys(student.periods).length > 0) {
        var totals = {};
        (state.config.infractions || []).forEach(function (inf) {
          totals[inf.key] = 0;
        });
        Object.keys(student.periods).forEach(function (pid) {
          var pData = student.periods[pid];
          if (pData && pData.infractions) {
            Object.keys(pData.infractions).forEach(function (k) {
              totals[k] = (totals[k] || 0) + (parseInt(pData.infractions[k], 10) || 0);
            });
          }
        });
        return totals;
      }
      return student.infractions || {};
    }

    if (targetPeriods.length === 1) {
      var pid = targetPeriods[0];
      if (student.periods && student.periods[pid] && student.periods[pid].infractions) {
        return student.periods[pid].infractions;
      }
      return {};
    }

    // Multiple periods selected: sum infractions across all selected periods
    var multiTotals = {};
    (state.config.infractions || []).forEach(function (inf) {
      multiTotals[inf.key] = 0;
    });
    targetPeriods.forEach(function (pid) {
      if (student.periods && student.periods[pid] && student.periods[pid].infractions) {
        Object.keys(student.periods[pid].infractions).forEach(function (k) {
          multiTotals[k] = (multiTotals[k] || 0) + (parseInt(student.periods[pid].infractions[k], 10) || 0);
        });
      }
    });
    return multiTotals;
  }

  // ── Render Spreadsheet Table ──
  function renderTable() {
    var container = document.getElementById('agGridContainer');
    if (!container) return;

    var list = getFilteredStudents();

    var isFr = isFrench();
    var activeTab = state.activeTab;
    var allCols = (state.config && state.config.columns) || [];

    // Filter columns visible in current view tab
    var visibleCols = allCols.filter(function (col) {
      if (col.visible === false) return false;
      if (activeTab === 'all') return true;
      return (col.tab === activeTab || col.tab === 'all' || col.key === 'student' || col.key === 'adminClass');
    });

    var html = '<table class="ag-table" id="adminGroupsTable"><thead><tr>';
    var totalColCount = 0;

    visibleCols.forEach(function (col) {
      var colTitle = isFr ? (col.nameFr || col.name) : col.name;
      var colDesc = isFr ? (col.descriptionFr || col.descFr || col.description || col.desc || colTitle) : (col.description || col.desc || colTitle);
      var titleAttr = colDesc ? ' title="' + escapeHtml(colDesc) + '"' : '';

      if (col.type === 'student' || col.key === 'student') {
        html += '<th class="col-sticky-name"' + titleAttr + '>' + escapeHtml(colTitle) + '</th>';
        totalColCount++;
      } else if (col.type === 'infraction') {
        html += '<th style="text-align:center;"' + titleAttr + '>' + svgIcon(col.icon || 'note') + ' ' + escapeHtml(colTitle) + '</th>';
        totalColCount++;
      } else if (col.type === 'infractions' || col.key === 'infractions') {
        (state.config.infractions || []).forEach(function (inf) {
          var infLabel = isFr ? (inf.nameFr || inf.name) : inf.name;
          var infDesc = isFr ? (inf.descriptionFr || inf.descFr || inf.description || inf.desc || infLabel) : (inf.description || inf.desc || infLabel);
          var infTitleAttr = infDesc ? ' title="' + escapeHtml(infDesc) + '"' : '';
          html += '<th style="text-align:center;"' + infTitleAttr + '>' + svgIcon(inf.icon || 'note') + ' ' + escapeHtml(infLabel) + '</th>';
          totalColCount++;
        });
      } else {
        html += '<th' + titleAttr + '>' + escapeHtml(colTitle) + '</th>';
        totalColCount++;
      }
    });

    html += '</tr></thead><tbody>';

    if (!list.length) {
      html += '<tr><td colspan="' + Math.max(1, totalColCount) + '" style="text-align:center; padding: 24px; color:#94a3b8;">' + t('agNoStudentsFound', 'No students found matching current filters.') + '</td></tr>';
    } else {
      list.forEach(function (s) {
        var actionsCount = getStudentActions(s.uuid).length;
        var pInfractions = getStudentPeriodInfractions(s, state.selectedPeriods);
        var pPoints = calculateDisciplinePoints(pInfractions);
        var pSanction = determineSanctionTier(pPoints, state.selectedPeriods);

        html += '<tr data-student-id="' + s.uuid + '">';

        visibleCols.forEach(function (col) {
          var type = col.type || 'text';
          var key = col.key;

          if (type === 'student' || key === 'student') {
            var delTitle = typeof t === 'function' ? t('agBtnEraseStudent', 'Erase Student') : 'Erase Student';
            var sAtts = getStudentAttachments(s.uuid);
            var attBadge = sAtts.length ? ('<span class="ag-att-mini-badge" title="' + sAtts.length + ' ' + (isFr ? 'document(s) PDF joint(s) (cliquer pour voir)' : 'attached PDF document(s) (click to view)') + '" onclick="event.stopPropagation(); window.openStudentProfileModal(\'' + s.uuid + '\')">' + svgIcon('file-text') + ' ' + sAtts.length + '</span>') : '';

            html += '<td class="col-sticky-name">' +
              '<div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">' +
              '<span onclick="window.openStudentProfileModal(\'' + s.uuid + '\')" style="color:#0284c7; cursor:pointer; font-weight:800; flex:1;">' + escapeHtml(s.lastName.toUpperCase() + ' ' + s.firstName) + attBadge + '</span>' +
              '<button type="button" class="ag-row-del-btn" title="' + escapeHtml(delTitle) + '" onclick="event.stopPropagation(); window.promptEraseStudent(\'' + s.uuid + '\')">' + svgIcon('delete') + '</button>' +
              '</div></td>';
          } else if (type === 'infraction') {
            var val = pInfractions[key] || 0;
            html += '<td style="text-align:center;">';
            html += '<div class="ag-counter-cell">';
            html += '<button type="button" class="ag-counter-btn" onclick="window.modInfraction(\'' + s.uuid + '\', \'' + key + '\', -1)">-</button>';
            html += '<input type="number" class="ag-counter-val" min="0" max="999" value="' + val + '" onfocus="this.select()" onkeydown="if(event.key===\'Enter\')this.blur()" onchange="window.setInfraction(\'' + s.uuid + '\', \'' + key + '\', this.value); window.updateCounterColor(this)" style="color:' + getInfractionCountColor(val) + '; font-weight:900;">';
            html += '<button type="button" class="ag-counter-btn" onclick="window.modInfraction(\'' + s.uuid + '\', \'' + key + '\', 1)">+</button>';
            html += '</div>';
            html += '</td>';
          } else if (type === 'infractions' || key === 'infractions') {
            (state.config.infractions || []).forEach(function (inf) {
              var val = pInfractions[inf.key] || 0;
              html += '<td style="text-align:center;">';
              html += '<div class="ag-counter-cell">';
              html += '<button type="button" class="ag-counter-btn" onclick="window.modInfraction(\'' + s.uuid + '\', \'' + inf.key + '\', -1)">-</button>';
              html += '<input type="number" class="ag-counter-val" min="0" max="999" value="' + val + '" onfocus="this.select()" onkeydown="if(event.key===\'Enter\')this.blur()" onchange="window.setInfraction(\'' + s.uuid + '\', \'' + inf.key + '\', this.value); window.updateCounterColor(this)" style="color:' + getInfractionCountColor(val) + '; font-weight:900;">';
              html += '<button type="button" class="ag-counter-btn" onclick="window.modInfraction(\'' + s.uuid + '\', \'' + inf.key + '\', 1)">+</button>';
              html += '</div>';
              html += '</td>';
            });
          } else if (type === 'points' || key === 'points') {
            html += '<td><strong>' + pPoints + '</strong></td>';
          } else if (type === 'sanction' || key === 'sanction') {
            var resolvedSanc = resolveStudentSanctionDisplay(s, pPoints, pSanction, state.selectedPeriods);
            var hintTitle = t('agSanctionEditHint', 'Click to change action or mark as done / postponed');
            if (resolvedSanc.note) hintTitle += ' — ' + resolvedSanc.note;
            html += '<td><button type="button" class="badge ' + resolvedSanc.badgeClass + ' ag-sanction-btn" onclick="window.openSanctionDecisionModal(\'' + s.uuid + '\')" title="' + escapeHtml(hintTitle) + '">' + svgIcon(resolvedSanc.icon) + ' <span>' + escapeHtml(resolvedSanc.displayText) + '</span></button></td>';
          } else if (type === 'sen' || key === 'sen') {
            var senLabel = s.senDetails || (isFr ? 'PAP/PAI' : 'SEN');
            html += '<td>' + (s.sen ? ('<span class="badge badge-sen">' + svgIcon('award') + ' ' + escapeHtml(senLabel) + '</span>') : '<span style="color:#cbd5e1;">—</span>') + '</td>';
          } else if (type === 'actionsHistory' || key === 'actionsHistory') {
            html += '<td><button type="button" class="badge badge-action" onclick="window.openStudentProfileModal(\'' + s.uuid + '\', \'actions\')">' + svgIcon('history') + ' ' + actionsCount + ' ' + t('agActionsCount', 'actions') + '</button></td>';
          } else if (type === 'manage' || key === 'manage') {
            var delTitle = typeof t === 'function' ? t('agBtnEraseStudent', 'Erase Student') : 'Erase Student';
            html += '<td><div style="display:flex; align-items:center; gap:6px;">' +
              '<button type="button" class="btn btn-secondary" style="padding:3px 8px; font-size:0.75rem;" onclick="window.openQuickActionMenu(\'' + s.uuid + '\')">' + svgIcon('plus') + ' ' + t('agLogBtn', 'Log') + '</button>' +
              '<button type="button" class="ag-row-del-btn" title="' + escapeHtml(delTitle) + '" onclick="window.promptEraseStudent(\'' + s.uuid + '\')">' + svgIcon('delete') + '</button>' +
              '</div></td>';
          } else if (type === 'readonly' || key === 'age' || key === 'dob' || key === 'adminClass' || key === 'gender' || key === 'firstName' || key === 'lastName') {
            var val = (s[key] != null) ? s[key] : (s.customFields && s.customFields[key] != null ? s.customFields[key] : '');
            var geHint = typeof t === 'function' ? t('agManagedInGroupEditor', 'Managed in Group Editor (Single Source of Truth)') : 'Managed in Group Editor (Single Source of Truth)';
            html += '<td style="color:#334155; font-weight:600;" title="' + escapeHtml(geHint) + '">' + escapeHtml(val) + '</td>';
          } else {
            // Editable text / custom cell for administrative data
            var isStandard = ['regime', 'exitPermission', 'guardian1Name', 'guardian1Phone', 'guardian1Email', 'address', 'emergencyContact', 'medicalNotes'].indexOf(key) !== -1;
            var cellVal = isStandard ? (s[key] || '') : ((s.customFields && s.customFields[key]) || '');
            var onblurHandler = isStandard ? ('window.updateStudentField(\'' + s.uuid + '\', \'' + key + '\', this.textContent)') : ('window.updateStudentCustomField(\'' + s.uuid + '\', \'' + key + '\', this.textContent)');
            html += '<td class="ag-cell-editable" onblur="' + onblurHandler + '" contenteditable="true">' + escapeHtml(cellVal) + '</td>';
          }
        });

        html += '</tr>';
      });
    }

    html += '</tbody></table>';
    container.innerHTML = html;
  }

  function renderAll() {
    renderPeriodChips();
    renderMainTabs();
    renderTable();
  }

  // ── Global Window Handlers for Direct UI Interactions ──
  window.setInfraction = function (uuid, key, val) {
    var student = state.students.find(function (s) { return s.uuid === uuid; });
    if (!student) return;

    var num = parseInt(val, 10);
    if (isNaN(num) || num < 0) num = 0;

    var targetPeriod = 'p1';
    if (state.selectedPeriods && state.selectedPeriods.length > 0 && state.selectedPeriods[0] !== 'all') {
      targetPeriod = state.selectedPeriods[0];
    } else {
      var firstPeriod = (state.config.periods && state.config.periods[0] && state.config.periods[0].id) || 'p1';
      targetPeriod = firstPeriod;
    }

    student.periods = student.periods || {};
    student.periods[targetPeriod] = student.periods[targetPeriod] || { infractions: {}, startDate: '', endDate: '' };
    student.periods[targetPeriod].infractions = student.periods[targetPeriod].infractions || {};

    student.periods[targetPeriod].infractions[key] = num;

    // Recalculate overall
    student.infractions = getStudentPeriodInfractions(student, 'all');
    student.points = calculateDisciplinePoints(student.infractions);
    student.sanction = determineSanctionTier(student.points, 'all');

    // Update state.adminData
    state.adminData.students = state.adminData.students || {};
    state.adminData.students[uuid] = state.adminData.students[uuid] || {};
    state.adminData.students[uuid].periods = student.periods;
    state.adminData.students[uuid].infractions = student.infractions;

    renderTable();
    autoSave();
  };

  window.modInfraction = function (uuid, key, delta) {
    var student = state.students.find(function (s) { return s.uuid === uuid; });
    if (!student) return;

    var targetPeriod = 'p1';
    if (state.selectedPeriods && state.selectedPeriods.length > 0 && state.selectedPeriods[0] !== 'all') {
      targetPeriod = state.selectedPeriods[0];
    } else {
      var firstPeriod = (state.config.periods && state.config.periods[0] && state.config.periods[0].id) || 'p1';
      targetPeriod = firstPeriod;
    }

    student.periods = student.periods || {};
    student.periods[targetPeriod] = student.periods[targetPeriod] || { infractions: {}, startDate: '', endDate: '' };
    student.periods[targetPeriod].infractions = student.periods[targetPeriod].infractions || {};

    var current = parseInt(student.periods[targetPeriod].infractions[key] || 0, 10);
    student.periods[targetPeriod].infractions[key] = Math.max(0, current + delta);

    // Recalculate overall
    student.infractions = getStudentPeriodInfractions(student, 'all');
    student.points = calculateDisciplinePoints(student.infractions);
    student.sanction = determineSanctionTier(student.points, 'all');

    // Update state.adminData
    state.adminData.students = state.adminData.students || {};
    state.adminData.students[uuid] = state.adminData.students[uuid] || {};
    state.adminData.students[uuid].periods = student.periods;
    state.adminData.students[uuid].infractions = student.infractions;

    renderTable();
    autoSave();
  };

  // Updates the colour of a counter input immediately when the user types a value.
  window.updateCounterColor = function (input) {
    var val = parseInt(input.value, 10) || 0;
    if (val <= 0) input.style.color = '#16a34a';
    else if (val <= 2) input.style.color = '#d97706';
    else input.style.color = '#dc2626';
  };

  window.updateStudentField = function (uuid, field, val) {
    if (['firstName', 'lastName', 'dob', 'gender', 'adminClass', 'sen'].indexOf(field) !== -1) {
      if (window.showToast) window.showToast(t('agDemographicsInGroupEditor', 'Student demographic updates must be done in Group Editor.'));
      renderTable();
      return;
    }
    var student = state.students.find(function (s) { return s.uuid === uuid; });
    if (!student) return;
    student[field] = (val || '').trim();

    state.adminData.students = state.adminData.students || {};
    state.adminData.students[uuid] = state.adminData.students[uuid] || {};
    state.adminData.students[uuid][field] = student[field];

    autoSave();
  };

  // ── Disciplinary Action & Follow-up Log ──
  function getStudentActions(uuid) {
    var actions = (state.adminData && state.adminData.actions) || [];
    return actions.filter(function (a) { return a.studentId === uuid; });
  }

  window.openStudentProfileModal = function (uuid, tab) {
    var s = state.students.find(function (st) { return st.uuid === uuid; });
    if (!s) return;
    state.selectedStudentId = uuid;

    var modal = document.getElementById('agStudentModal');
    if (!modal) return;

    document.getElementById('modalStudentName').textContent = s.lastName.toUpperCase() + ' ' + s.firstName + ' (' + s.adminClass + ')';
    renderStudentSanctionBanner(uuid);
    renderStudentAttachments(uuid);
    renderStudentActionsTimeline(uuid);
    modal.classList.add('active');
  };

  function renderStudentSanctionBanner(uuid) {
    var banner = document.getElementById('studentSanctionBanner');
    if (!banner) return;
    var s = state.students.find(function (st) { return st.uuid === uuid; });
    if (!s) { banner.innerHTML = ''; return; }
    var pInfractions = getStudentPeriodInfractions(s, state.selectedPeriods);
    var pPoints = calculateDisciplinePoints(pInfractions);
    var pSanction = determineSanctionTier(pPoints, state.selectedPeriods);
    var resolved = resolveStudentSanctionDisplay(s, pPoints, pSanction, state.selectedPeriods);

    var html = '<div class="ag-sanction-banner">';
    html += '<div class="ag-sanction-banner-info">';
    html += '<span class="ag-sanction-banner-label">' + escapeHtml(t('agSanctionDecisionTitle', 'Recommended Action & Status')) + ' (' + pPoints + ' pts):</span>';
    html += '<span class="badge ' + resolved.badgeClass + '">' + svgIcon(resolved.icon) + ' <span>' + escapeHtml(resolved.displayText) + '</span></span>';
    if (resolved.note) {
      html += '<span class="ag-sanction-banner-note">' + escapeHtml(resolved.note) + '</span>';
    }
    html += '</div>';
    html += '<button type="button" class="btn btn-secondary" style="padding:4px 10px; font-size:0.76rem;" onclick="window.openSanctionDecisionModal(\'' + escapeHtml(uuid) + '\')">' + svgIcon('edit') + ' <span>' + escapeHtml(t('agSanctionBtnChange', 'Change / Status')) + '</span></button>';
    html += '</div>';
    banner.innerHTML = html;
  }

  state.sanctionDecisionStudentId = null;

  window.openSanctionDecisionModal = function (uuid) {
    var s = state.students.find(function (st) { return st.uuid === uuid; });
    if (!s) return;
    state.sanctionDecisionStudentId = uuid;

    var modal = document.getElementById('agSanctionDecisionModal');
    if (!modal) return;

    var isFr = isFrench();
    var pInfractions = getStudentPeriodInfractions(s, state.selectedPeriods);
    var pPoints = calculateDisciplinePoints(pInfractions);
    var pSanction = determineSanctionTier(pPoints, state.selectedPeriods);
    var decision = getStudentSanctionDecision(s, state.selectedPeriods);

    var titleEl = document.getElementById('sanctionDecisionStudentTitle');
    if (titleEl) titleEl.textContent = s.lastName.toUpperCase() + ' ' + s.firstName + (s.adminClass ? ' (' + s.adminClass + ')' : '');

    var recEl = document.getElementById('sanctionDecisionSystemRec');
    if (recEl) {
      recEl.textContent = pSanction
        ? (isFr ? (pSanction.nameFr || pSanction.name) : pSanction.name)
        : t('agSanctionNoAction', 'No action required');
    }

    var ptsEl = document.getElementById('sanctionDecisionPointsBadge');
    if (ptsEl) {
      ptsEl.className = 'badge ' + (pSanction ? (pSanction.badgeClass || 'badge-tier1') : 'badge-clean');
      ptsEl.textContent = pPoints + ' pts';
    }

    var activeStatus = (decision && decision.status) ? decision.status : 'recommended';
    var statusGrid = document.getElementById('sanctionDecisionStatusGrid');
    if (statusGrid) {
      var pills = statusGrid.querySelectorAll('.ag-status-pill');
      for (var i = 0; i < pills.length; i++) {
        pills[i].classList.toggle('active', pills[i].getAttribute('data-status') === activeStatus);
      }
    }

    var sel = document.getElementById('sanctionDecisionActionSelect');
    var customWrap = document.getElementById('sanctionDecisionCustomWrap');
    var customInput = document.getElementById('sanctionDecisionCustomInput');
    if (sel) {
      var recOptLabel = t('agSanctionUseRecommended', 'Use system recommendation');
      if (pSanction) {
        recOptLabel += ' (' + (isFr ? (pSanction.nameFr || pSanction.name) : pSanction.name) + ')';
      }
      var optsHtml = '<option value="">' + escapeHtml(recOptLabel) + '</option>';
      (state.config.sanctionTiers || []).forEach(function (tier) {
        var tierName = isFr ? (tier.nameFr || tier.name) : tier.name;
        optsHtml += '<option value="' + escapeHtml(tier.id) + '">' + escapeHtml(tierName) + ' (' + (tier.minPoints || 0) + '+ pts)</option>';
      });
      optsHtml += '<option value="__custom__">' + escapeHtml(t('agSanctionCustomOption', 'Custom action...')) + '</option>';
      sel.innerHTML = optsHtml;
      sel.value = (decision && decision.overrideTierId) ? decision.overrideTierId : '';
      if (customWrap) customWrap.style.display = (sel.value === '__custom__') ? 'block' : 'none';
    }
    if (customInput) {
      customInput.value = (decision && decision.customLabel) ? decision.customLabel : '';
    }

    var noteEl = document.getElementById('sanctionDecisionNote');
    if (noteEl) noteEl.value = (decision && decision.note) ? decision.note : '';

    var logCb = document.getElementById('sanctionDecisionLogAction');
    if (logCb) logCb.checked = false;

    modal.classList.add('active');
    var ctrl = _getSanctionAutosaveCtrl();
    if (ctrl) ctrl.beginSession({ isCreate: false, meta: { uuid: uuid } });
  };

  var _sanctionAutosaveCtrl = null;
  function _getSanctionAutosaveCtrl() {
    if (_sanctionAutosaveCtrl) return _sanctionAutosaveCtrl;
    if (!window.ModalAutosave) return null;
    _sanctionAutosaveCtrl = window.ModalAutosave.create({
      modalEl: 'agSanctionDecisionModal',
      statusEl: 'ag-sanction-autosave-status',
      revertBtn: 'ag-sanction-revert-btn',
      debounceMs: 450,
      isActive: function () {
        var m = document.getElementById('agSanctionDecisionModal');
        return !!(m && m.classList.contains('active') && state.sanctionDecisionStudentId);
      },
      getSnapshot: function () {
        var grid = document.getElementById('sanctionDecisionStatusGrid');
        var active = grid ? grid.querySelector('.ag-status-pill.active') : null;
        return {
          status: active ? active.getAttribute('data-status') : 'recommended',
          overrideTierId: (document.getElementById('sanctionDecisionActionSelect') || {}).value || '',
          customLabel: (document.getElementById('sanctionDecisionCustomInput') || {}).value || '',
          note: (document.getElementById('sanctionDecisionNote') || {}).value || '',
          logAction: !!((document.getElementById('sanctionDecisionLogAction') || {}).checked)
        };
      },
      restoreSnapshot: function (snap) {
        if (!snap) return;
        var grid = document.getElementById('sanctionDecisionStatusGrid');
        if (grid) {
          grid.querySelectorAll('.ag-status-pill').forEach(function (btn) {
            btn.classList.toggle('active', btn.getAttribute('data-status') === snap.status);
          });
        }
        var sel = document.getElementById('sanctionDecisionActionSelect');
        if (sel) sel.value = snap.overrideTierId || '';
        var customWrap = document.getElementById('sanctionDecisionCustomWrap');
        if (customWrap) customWrap.style.display = snap.overrideTierId === '__custom__' ? '' : 'none';
        var customIn = document.getElementById('sanctionDecisionCustomInput');
        if (customIn) customIn.value = snap.customLabel || '';
        var noteEl = document.getElementById('sanctionDecisionNote');
        if (noteEl) noteEl.value = snap.note || '';
        var logCb = document.getElementById('sanctionDecisionLogAction');
        if (logCb) logCb.checked = !!snap.logAction;
      },
      saveFn: function () {
        window.saveSanctionDecision({ silent: true, keepOpen: true });
        return true;
      }
    });
    return _sanctionAutosaveCtrl;
  }

  window.scheduleSanctionDecisionAutosave = function (reason) {
    var ctrl = _getSanctionAutosaveCtrl();
    if (ctrl) ctrl.schedule(reason || 'pill');
  };

  window.closeSanctionDecisionModal = function (opts) {
    if (!(opts && opts.skipFlush) && _sanctionAutosaveCtrl) {
      _sanctionAutosaveCtrl.flush('close');
    }
    var modal = document.getElementById('agSanctionDecisionModal');
    if (modal) modal.classList.remove('active');
    state.sanctionDecisionStudentId = null;
  };

  window.saveSanctionDecision = function (options) {
    var silent = !!(options && options.silent);
    var keepOpen = !!(options && options.keepOpen);
    var uuid = state.sanctionDecisionStudentId;
    if (!uuid) return;
    var s = state.students.find(function (st) { return st.uuid === uuid; });
    if (!s) return;

    var scopeKey = getPeriodScopeKey(state.selectedPeriods);
    var statusGrid = document.getElementById('sanctionDecisionStatusGrid');
    var activePill = statusGrid ? statusGrid.querySelector('.ag-status-pill.active') : null;
    var status = activePill ? activePill.getAttribute('data-status') : 'recommended';

    var sel = document.getElementById('sanctionDecisionActionSelect');
    var overrideTierId = sel ? (sel.value || null) : null;
    var customInput = document.getElementById('sanctionDecisionCustomInput');
    var customLabel = (overrideTierId === '__custom__' && customInput) ? customInput.value.trim() : '';
    var noteEl = document.getElementById('sanctionDecisionNote');
    var note = noteEl ? noteEl.value.trim() : '';

    var decisionObj = {
      status: status,
      overrideTierId: overrideTierId,
      customLabel: customLabel,
      note: note,
      updatedAt: new Date().toISOString()
    };

    state.adminData.students = state.adminData.students || {};
    state.adminData.students[uuid] = state.adminData.students[uuid] || {};
    state.adminData.students[uuid].sanctionDecisions = state.adminData.students[uuid].sanctionDecisions || {};
    state.adminData.students[uuid].sanctionDecisions[scopeKey] = decisionObj;

    s.sanctionDecisions = s.sanctionDecisions || {};
    s.sanctionDecisions[scopeKey] = JSON.parse(JSON.stringify(decisionObj));

    var logCb = document.getElementById('sanctionDecisionLogAction');
    if (logCb && logCb.checked) {
      var pInfractions = getStudentPeriodInfractions(s, state.selectedPeriods);
      var pPoints = calculateDisciplinePoints(pInfractions);
      var pSanction = determineSanctionTier(pPoints, state.selectedPeriods);
      var resolved = resolveStudentSanctionDisplay(s, pPoints, pSanction, state.selectedPeriods);
      state.adminData.actions = state.adminData.actions || [];
      state.adminData.actions.push({
        id: 'act-' + Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0'),
        studentId: uuid,
        type: 'warning',
        date: new Date().toISOString().split('T')[0],
        title: resolved.displayText,
        summary: note || '',
        status: status === 'done' ? 'completed' : status,
        createdAt: new Date().toISOString()
      });
    }

    if (!keepOpen) closeSanctionDecisionModal({ skipFlush: true });
    autoSave();
    renderTable();

    var studentModal = document.getElementById('agStudentModal');
    if (studentModal && studentModal.classList.contains('active') && state.selectedStudentId === uuid) {
      renderStudentSanctionBanner(uuid);
      renderStudentActionsTimeline(uuid);
    }

    if (!silent && window.showToast) window.showToast(t('agSanctionSavedToast', 'Recommended action decision saved.'));
  };

  window.resetSanctionDecision = function () {
    var uuid = state.sanctionDecisionStudentId;
    if (!uuid) return;
    var s = state.students.find(function (st) { return st.uuid === uuid; });
    var scopeKey = getPeriodScopeKey(state.selectedPeriods);

    if (state.adminData.students && state.adminData.students[uuid] && state.adminData.students[uuid].sanctionDecisions) {
      delete state.adminData.students[uuid].sanctionDecisions[scopeKey];
    }
    if (s && s.sanctionDecisions) {
      delete s.sanctionDecisions[scopeKey];
    }

    closeSanctionDecisionModal();
    autoSave();
    renderTable();

    var studentModal = document.getElementById('agStudentModal');
    if (studentModal && studentModal.classList.contains('active') && state.selectedStudentId === uuid) {
      renderStudentSanctionBanner(uuid);
    }

    if (window.showToast) window.showToast(t('agSanctionResetToast', 'Reset to automatic recommendation.'));
  };

  window.closeStudentModal = function () {
    var modal = document.getElementById('agStudentModal');
    if (modal) modal.classList.remove('active');
  };

  function renderStudentActionsTimeline(uuid) {
    var container = document.getElementById('studentTimelineContainer');
    if (!container) return;

    var actions = getStudentActions(uuid);
    actions.sort(function (a, b) { return new Date(b.date || 0) - new Date(a.date || 0); });

    if (!actions.length) {
      container.innerHTML = '<div style="padding: 20px; text-align:center; color:#94a3b8;">' + svgIcon('note') + ' ' + t('agNoActionsLogged', 'No follow-up actions or meetings logged yet.') + '</div>';
      return;
    }

    var isFr = isFrench();
    var html = '<div class="ag-timeline">';
    actions.forEach(function (act) {
      var actType = (state.config.actionTypes || []).find(function (t) { return t.id === act.type; }) || { name: act.type, nameFr: act.type, icon: 'chat' };
      var typeLabel = isFr ? (actType.nameFr || actType.name) : actType.name;

      html += '<div class="ag-timeline-item">';
      html += '<div class="ag-timeline-dot"></div>';
      html += '<div class="ag-timeline-hd">';
      html += '<span class="ag-timeline-type">' + svgIcon(actType.icon || 'chat') + ' ' + escapeHtml(typeLabel) + '</span>';
      html += '<span class="ag-timeline-date">' + escapeHtml(act.date) + (act.time ? (' ' + escapeHtml(act.time)) : '') + '</span>';
      html += '</div>';
      html += '<div style="font-weight:700; font-size:0.84rem; margin-top:2px;">' + escapeHtml(act.title || '') + '</div>';
      if (act.summary) html += '<div class="ag-timeline-summary">' + escapeHtml(act.summary) + '</div>';
      if (act.outcome) html += '<div style="font-size:0.75rem; color:#15803d; margin-top:4px; font-weight:700;">' + svgIcon('check') + ' ' + escapeHtml(act.outcome) + '</div>';
      html += '</div>';
    });
    html += '</div>';
    container.innerHTML = html;
  }

  // ── PDF Attachments & Links Management for Students & Periods ──
  function getStudentAttachments(uuid) {
    var stored = (state.adminData && state.adminData.students && state.adminData.students[uuid] && state.adminData.students[uuid].attachments) || [];
    return Array.isArray(stored) ? stored : [];
  }

  function renderStudentAttachments(uuid) {
    var container = document.getElementById('studentAttachmentsContainer');
    if (!container) return;
    var atts = getStudentAttachments(uuid);
    var isFr = isFrench();

    var html = '<div class="ag-attachments-card">';
    html += '<div class="ag-attachments-header">';
    html += '<div class="ag-attachments-title">' + svgIcon('file-text') + ' <span>' + (isFr ? 'Documents & PDFs joints' : (typeof t === 'function' ? t('agAttachedDocumentsTitle', 'Attached Documents & PDFs (Links)') : 'Attached Documents & PDFs (Links)')) + ' (' + atts.length + ')</span></div>';
    html += '<button type="button" class="btn btn-secondary" style="padding:2px 8px; font-size:0.75rem;" onclick="window.attachPdfToStudent(\'' + escapeHtml(uuid) + '\')">' + svgIcon('plus') + ' ' + (isFr ? 'Joindre un PDF' : (typeof t === 'function' ? t('agBtnAttachPdf', 'Attach PDF') : 'Attach PDF')) + '</button>';
    html += '</div>';

    if (!atts.length) {
      html += '<div class="ag-attachment-empty">' + (isFr ? 'Aucun document PDF attaché pour le moment. Cliquez sur « + Joindre un PDF » pour ajouter contrats, certificats ou aménagements.' : (typeof t === 'function' ? t('agNoAttachedPdfsStudent', 'No PDF documents attached yet. Click \'+ Attach PDF\' to add parental contracts, medical certificates, or pedagogical agreements.') : 'No PDF documents attached yet. Click \'+ Attach PDF\' to add parental contracts, medical certificates, or pedagogical agreements.')) + '</div>';
    } else {
      html += '<div class="ag-attachments-list">';
      atts.forEach(function (att) {
        var sizeStr = att.size ? Math.round(att.size / 1024) + ' KB' : '';
        var dateStr = att.attachedAt || att.date || '';
        if (dateStr && dateStr.indexOf('T') !== -1) dateStr = dateStr.slice(0, 10);
        var metaStr = [dateStr, sizeStr].filter(Boolean).join(' • ');

        html += '<div class="ag-attachment-item">';
        html += '<div class="ag-attachment-info">';
        html += '<div class="ag-attachment-icon">' + svgIcon('file-text') + '</div>';
        html += '<div class="ag-attachment-texts">';
        html += '<div class="ag-attachment-name" onclick="window.openAttachment(\'' + escapeHtml(att.relPath) + '\', \'' + escapeHtml(att.urn || '') + '\', \'' + escapeHtml(att.filename) + '\')" title="' + (isFr ? 'Cliquer pour ouvrir le document' : 'Click to open document') + '">' + escapeHtml(att.filename) + '</div>';
        if (metaStr) html += '<div class="ag-attachment-meta">' + escapeHtml(metaStr) + '</div>';
        html += '</div>';
        html += '</div>';

        html += '<div class="ag-attachment-actions">';
        html += '<button type="button" class="btn btn-secondary" style="padding:3px 8px; font-size:0.75rem;" onclick="window.openAttachment(\'' + escapeHtml(att.relPath) + '\', \'' + escapeHtml(att.urn || '') + '\', \'' + escapeHtml(att.filename) + '\')" title="' + (isFr ? 'Ouvrir' : 'Open PDF') + '">' + svgIcon('eye') + ' ' + (isFr ? 'Ouvrir' : 'Open') + '</button>';
        html += '<button type="button" class="btn btn-secondary" style="padding:3px 8px; font-size:0.75rem; color:#b91c1c;" onclick="window.removeStudentAttachment(\'' + escapeHtml(uuid) + '\', \'' + escapeHtml(att.relPath) + '\', \'' + escapeHtml(att.urn || '') + '\')" title="' + (isFr ? 'Retirer / Dissocier' : 'Remove / Unlink') + '">' + svgIcon('delete') + '</button>';
        html += '</div>';
        html += '</div>';
      });
      html += '</div>';
    }

    html += '</div>';
    container.innerHTML = html;
  }

  window.attachPdfToStudent = function (uuid) {
    uuid = uuid || state.selectedStudentId;
    if (!uuid) return;
    var student = state.students.find(function (st) { return st.uuid === uuid; });
    var studentName = student ? (student.lastName.toUpperCase() + ' ' + student.firstName) : 'Student';

    var fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.pdf,application/pdf';
    fileInput.style.display = 'none';
    document.body.appendChild(fileInput);

    fileInput.addEventListener('change', async function (ev) {
      var file = ev.target.files && ev.target.files[0];
      if (!file) {
        if (fileInput.parentNode) fileInput.parentNode.removeChild(fileInput);
        return;
      }

      var reader = new FileReader();
      reader.onload = async function (e) {
        var content = e.target.result;
        var cleanFilename = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        var studentUrn = 'cmt:student:' + uuid;
        var subdir = 'attachments/admin-groups/students/' + uuid.replace(/[^a-zA-Z0-9_-]/g, '_');

        var storeRes = null;
        if (window.LinksService && typeof window.LinksService.storeAttachment === 'function') {
          storeRes = await window.LinksService.storeAttachment({
            subdir: subdir,
            filename: cleanFilename,
            content: content,
            encoding: 'base64',
            title: file.name,
            subtitle: studentName + ' • Attached PDF',
            linkToUrn: studentUrn
          });
        } else if (window.Desktop && Desktop.isElectron()) {
          var res = await Desktop.saveFile({
            target: 'user',
            subdir: subdir,
            filename: cleanFilename,
            content: content,
            encoding: 'base64'
          });
          if (res && res.ok) {
            var relPath = subdir + '/' + cleanFilename;
            storeRes = { ok: true, relPath: relPath, urn: 'cmt:file:user/' + relPath };
          }
        } else {
          storeRes = { ok: true, relPath: cleanFilename, urn: 'cmt:file:' + cleanFilename };
        }

        if (storeRes && storeRes.ok) {
          state.adminData.students = state.adminData.students || {};
          state.adminData.students[uuid] = state.adminData.students[uuid] || {};
          state.adminData.students[uuid].attachments = state.adminData.students[uuid].attachments || [];

          var existingIdx = state.adminData.students[uuid].attachments.findIndex(function (a) { return a.relPath === storeRes.relPath; });
          var attEntry = {
            filename: file.name,
            relPath: storeRes.relPath,
            urn: storeRes.urn,
            size: file.size,
            attachedAt: new Date().toISOString()
          };
          if (existingIdx !== -1) {
            state.adminData.students[uuid].attachments[existingIdx] = attEntry;
          } else {
            state.adminData.students[uuid].attachments.push(attEntry);
          }

          autoSave();
          renderStudentAttachments(uuid);
          renderTable();
          if (window.showToast) window.showToast(t('agPdfAttachedSuccess', 'PDF attached successfully and added to Links.'));
        } else {
          if (window.showToast) window.showToast((storeRes && storeRes.error) || 'Failed to save attachment.', true);
        }

        if (fileInput.parentNode) fileInput.parentNode.removeChild(fileInput);
      };

      reader.readAsDataURL(file);
    });

    fileInput.click();
  };

  window.attachPdfToCurrentStudent = function () {
    if (state.selectedStudentId) {
      window.attachPdfToStudent(state.selectedStudentId);
    }
  };

  window.openCurrentStudentLinks = function () {
    var uuid = state.selectedStudentId;
    if (!uuid) return;
    window.openStudentLinksModal(uuid);
  };

  window.openStudentLinksModal = function (uuid) {
    if (!uuid) return;
    var s = state.students.find(function (st) { return st.uuid === uuid; });
    var studentName = s ? (s.lastName.toUpperCase() + ' ' + s.firstName) : 'Student';
    if (window.TagLinkModal && typeof window.TagLinkModal.open === 'function') {
      window.TagLinkModal.open({
        urn: 'cmt:student:' + uuid,
        title: studentName,
        subtitle: 'Student • ' + (s ? (s.adminClass || '') : ''),
        onUpdate: function () {
          renderTable();
          if (state.selectedStudentId === uuid) {
            renderStudentAttachments(uuid);
          }
        }
      });
    }
  };

  window.removeStudentAttachment = async function (uuid, relPath, urn) {
    var isFr = isFrench();
    var confirmMsg = isFr ? 'Êtes-vous sûr de vouloir retirer et dissocier ce document PDF ?' : 'Are you sure you want to remove and unlink this PDF?';
    var confirmed = (typeof showConfirm === 'function') ? await showConfirm(confirmMsg) : confirm(confirmMsg);
    if (!confirmed) return;

    if (state.adminData.students && state.adminData.students[uuid] && state.adminData.students[uuid].attachments) {
      state.adminData.students[uuid].attachments = state.adminData.students[uuid].attachments.filter(function (a) {
        return a.relPath !== relPath && (!urn || a.urn !== urn);
      });
    }

    if (window.LinksService && urn) {
      try {
        await window.LinksService.removeLink('cmt:student:' + uuid, urn);
      } catch (_) {}
    }

    autoSave();
    renderStudentAttachments(uuid);
    renderTable();
    if (window.showToast) window.showToast(t('agPdfRemovedSuccess', 'Attachment removed and unlinked.'));
  };

  function getPeriodAttachments(periodId) {
    var stored = (state.adminData && state.adminData.periodAttachments && state.adminData.periodAttachments[periodId]) || [];
    return Array.isArray(stored) ? stored : [];
  }

  window.attachPdfToPeriod = function (periodId) {
    if (!periodId || periodId === 'all') {
      var pFirst = (state.selectedPeriods && state.selectedPeriods.length === 1 && state.selectedPeriods[0] !== 'all')
        ? state.selectedPeriods[0]
        : ((state.config.periods && state.config.periods[0] && state.config.periods[0].id) || 'p1');
      periodId = pFirst;
    }

    var pObj = (state.config.periods || []).find(function (p) { return p.id === periodId; }) || { id: periodId, name: periodId };
    var isFr = isFrench();
    var pName = isFr ? (pObj.nameFr || pObj.name) : pObj.name;

    var fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.pdf,application/pdf';
    fileInput.style.display = 'none';
    document.body.appendChild(fileInput);

    fileInput.addEventListener('change', async function (ev) {
      var file = ev.target.files && ev.target.files[0];
      if (!file) {
        if (fileInput.parentNode) fileInput.parentNode.removeChild(fileInput);
        return;
      }

      var reader = new FileReader();
      reader.onload = async function (e) {
        var content = e.target.result;
        var cleanFilename = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
        var periodUrn = 'cmt:period:' + periodId;
        var subdir = 'attachments/admin-groups/periods/' + periodId.replace(/[^a-zA-Z0-9_-]/g, '_');

        var storeRes = null;
        if (window.LinksService && typeof window.LinksService.storeAttachment === 'function') {
          storeRes = await window.LinksService.storeAttachment({
            subdir: subdir,
            filename: cleanFilename,
            content: content,
            encoding: 'base64',
            title: file.name,
            subtitle: pName + ' • Attached PDF',
            linkToUrn: periodUrn
          });
        } else if (window.Desktop && Desktop.isElectron()) {
          var res = await Desktop.saveFile({
            target: 'user',
            subdir: subdir,
            filename: cleanFilename,
            content: content,
            encoding: 'base64'
          });
          if (res && res.ok) {
            var relPath = subdir + '/' + cleanFilename;
            storeRes = { ok: true, relPath: relPath, urn: 'cmt:file:user/' + relPath };
          }
        } else {
          storeRes = { ok: true, relPath: cleanFilename, urn: 'cmt:file:' + cleanFilename };
        }

        if (storeRes && storeRes.ok) {
          state.adminData.periodAttachments = state.adminData.periodAttachments || {};
          state.adminData.periodAttachments[periodId] = state.adminData.periodAttachments[periodId] || [];

          var existingIdx = state.adminData.periodAttachments[periodId].findIndex(function (a) { return a.relPath === storeRes.relPath; });
          var attEntry = {
            filename: file.name,
            relPath: storeRes.relPath,
            urn: storeRes.urn,
            size: file.size,
            attachedAt: new Date().toISOString()
          };
          if (existingIdx !== -1) {
            state.adminData.periodAttachments[periodId][existingIdx] = attEntry;
          } else {
            state.adminData.periodAttachments[periodId].push(attEntry);
          }

          autoSave();
          renderPeriodChips();
          renderSettingsPeriods();
          if (document.getElementById('agPeriodAttachmentsModal') && document.getElementById('agPeriodAttachmentsModal').classList.contains('active')) {
            renderPeriodAttachmentsModalContent(periodId);
          }
          if (window.showToast) window.showToast(t('agPdfAttachedPeriodSuccess', 'PDF attached to period and added to Links.'));
        } else {
          if (window.showToast) window.showToast((storeRes && storeRes.error) || 'Failed to save attachment.', true);
        }

        if (fileInput.parentNode) fileInput.parentNode.removeChild(fileInput);
      };

      reader.readAsDataURL(file);
    });

    fileInput.click();
  };

  window.promptAttachPdfToPeriod = function () {
    window.openPeriodAttachmentsModal();
  };

  window.removePeriodAttachment = async function (periodId, relPath, urn) {
    var isFr = isFrench();
    var confirmMsg = isFr ? 'Êtes-vous sûr de vouloir retirer et dissocier ce document PDF de cette période ?' : 'Are you sure you want to remove and unlink this PDF from this period?';
    var confirmed = (typeof showConfirm === 'function') ? await showConfirm(confirmMsg) : confirm(confirmMsg);
    if (!confirmed) return;

    if (state.adminData.periodAttachments && state.adminData.periodAttachments[periodId]) {
      state.adminData.periodAttachments[periodId] = state.adminData.periodAttachments[periodId].filter(function (a) {
        return a.relPath !== relPath && (!urn || a.urn !== urn);
      });
    }

    if (window.LinksService && urn) {
      try {
        await window.LinksService.removeLink('cmt:period:' + periodId, urn);
      } catch (_) {}
    }

    autoSave();
    renderPeriodChips();
    renderSettingsPeriods();
    if (document.getElementById('agPeriodAttachmentsModal') && document.getElementById('agPeriodAttachmentsModal').classList.contains('active')) {
      renderPeriodAttachmentsModalContent(periodId);
    }
    if (window.showToast) window.showToast(t('agPdfRemovedSuccess', 'Attachment removed and unlinked.'));
  };

  window.openPeriodLinksModal = function (periodId) {
    if (!periodId || periodId === 'all') {
      var pFirst = (state.selectedPeriods && state.selectedPeriods.length === 1 && state.selectedPeriods[0] !== 'all')
        ? state.selectedPeriods[0]
        : ((state.config.periods && state.config.periods[0] && state.config.periods[0].id) || 'p1');
      periodId = pFirst;
    }
    var pObj = (state.config.periods || []).find(function (p) { return p.id === periodId; }) || { id: periodId, name: periodId };
    var isFr = isFrench();
    var pName = isFr ? (pObj.nameFr || pObj.name) : pObj.name;

    if (window.TagLinkModal && typeof window.TagLinkModal.open === 'function') {
      window.TagLinkModal.open({
        urn: 'cmt:period:' + periodId,
        title: pName,
        subtitle: 'Period • ' + periodId.toUpperCase() + (pObj.startDate && pObj.endDate ? ' (' + pObj.startDate + ' → ' + pObj.endDate + ')' : ''),
        onUpdate: function () {
          renderPeriodChips();
          renderSettingsPeriods();
          if (document.getElementById('agPeriodAttachmentsModal') && document.getElementById('agPeriodAttachmentsModal').classList.contains('active')) {
            renderPeriodAttachmentsModalContent(periodId);
          }
        }
      });
    }
  };

  window.openPeriodAttachmentsModal = function (periodId) {
    var modal = document.getElementById('agPeriodAttachmentsModal');
    var sel = document.getElementById('agPeriodModalSelect');
    if (!modal || !sel) return;

    var periods = (state.config && state.config.periods) || [];
    var isFr = isFrench();
    sel.innerHTML = '';
    periods.forEach(function (p) {
      var opt = document.createElement('option');
      opt.value = p.id;
      var pName = isFr ? (p.nameFr || p.name) : p.name;
      opt.textContent = p.id.toUpperCase() + ': ' + pName;
      sel.appendChild(opt);
    });

    var targetPid = periodId;
    if (!targetPid || targetPid === 'all') {
      targetPid = (state.selectedPeriods && state.selectedPeriods.length === 1 && state.selectedPeriods[0] !== 'all')
        ? state.selectedPeriods[0]
        : ((periods[0] && periods[0].id) || 'p1');
    }
    sel.value = targetPid;
    state.activeModalPeriodId = targetPid;

    renderPeriodAttachmentsModalContent(targetPid);
    modal.classList.add('active');
  };

  window.closePeriodAttachmentsModal = function () {
    var modal = document.getElementById('agPeriodAttachmentsModal');
    if (modal) modal.classList.remove('active');
  };

  window.onPeriodModalSelectChange = function (val) {
    state.activeModalPeriodId = val;
    renderPeriodAttachmentsModalContent(val);
  };

  window.attachPdfToModalPeriod = function () {
    var pid = state.activeModalPeriodId || (document.getElementById('agPeriodModalSelect') && document.getElementById('agPeriodModalSelect').value);
    if (pid) {
      window.attachPdfToPeriod(pid);
    }
  };

  window.openModalPeriodLinks = function () {
    var pid = state.activeModalPeriodId || (document.getElementById('agPeriodModalSelect') && document.getElementById('agPeriodModalSelect').value);
    if (pid) {
      window.openPeriodLinksModal(pid);
    }
  };

  function renderPeriodAttachmentsModalContent(periodId) {
    var container = document.getElementById('periodAttachmentsContainer');
    if (!container) return;
    var atts = getPeriodAttachments(periodId);
    var isFr = isFrench();

    var html = '<div class="ag-attachments-list">';
    if (!atts.length) {
      html += '<div class="ag-attachment-empty">' + (isFr ? 'Aucun document PDF attaché à cette période. Cliquez sur « + Joindre un PDF » pour ajouter directives, comptes-rendus ou rapports.' : (typeof t === 'function' ? t('agNoAttachedPdfsPeriod', 'No PDF documents attached to this period yet. Click \'+ Attach PDF\' to add period directives, council minutes, or evaluation reports.') : 'No PDF documents attached to this period yet. Click \'+ Attach PDF\' to add period directives, council minutes, or evaluation reports.')) + '</div>';
    } else {
      atts.forEach(function (att) {
        var sizeStr = att.size ? Math.round(att.size / 1024) + ' KB' : '';
        var dateStr = att.attachedAt || att.date || '';
        if (dateStr && dateStr.indexOf('T') !== -1) dateStr = dateStr.slice(0, 10);
        var metaStr = [dateStr, sizeStr].filter(Boolean).join(' • ');

        html += '<div class="ag-attachment-item">';
        html += '<div class="ag-attachment-info">';
        html += '<div class="ag-attachment-icon">' + svgIcon('file-text') + '</div>';
        html += '<div class="ag-attachment-texts">';
        html += '<div class="ag-attachment-name" onclick="window.openAttachment(\'' + escapeHtml(att.relPath) + '\', \'' + escapeHtml(att.urn || '') + '\', \'' + escapeHtml(att.filename) + '\')" title="' + (isFr ? 'Cliquer pour ouvrir le document' : 'Click to open document') + '">' + escapeHtml(att.filename) + '</div>';
        if (metaStr) html += '<div class="ag-attachment-meta">' + escapeHtml(metaStr) + '</div>';
        html += '</div>';
        html += '</div>';

        html += '<div class="ag-attachment-actions">';
        html += '<button type="button" class="btn btn-secondary" style="padding:3px 8px; font-size:0.75rem;" onclick="window.openAttachment(\'' + escapeHtml(att.relPath) + '\', \'' + escapeHtml(att.urn || '') + '\', \'' + escapeHtml(att.filename) + '\')" title="' + (isFr ? 'Ouvrir' : 'Open PDF') + '">' + svgIcon('eye') + ' ' + (isFr ? 'Ouvrir' : 'Open') + '</button>';
        html += '<button type="button" class="btn btn-secondary" style="padding:3px 8px; font-size:0.75rem; color:#b91c1c;" onclick="window.removePeriodAttachment(\'' + escapeHtml(periodId) + '\', \'' + escapeHtml(att.relPath) + '\', \'' + escapeHtml(att.urn || '') + '\')" title="' + (isFr ? 'Retirer / Dissocier' : 'Remove / Unlink') + '">' + svgIcon('delete') + '</button>';
        html += '</div>';
        html += '</div>';
      });
    }
    html += '</div>';
    container.innerHTML = html;
  }

  window.openAttachment = function (relPath, urn, filename) {
    if (!relPath) return;
    var cleanPath = String(relPath).replace(/\\/g, '/').trim();
    if (!cleanPath) return;
    var isAbs = /^[a-zA-Z]:\//.test(cleanPath) || cleanPath.startsWith('/');
    var rel = cleanPath.startsWith('user/') ? cleanPath.slice(5) : cleanPath;
    var query = isAbs ? { openAbsPath: cleanPath } : { openTarget: 'user', openRelPath: rel };
    if (window.Desktop && typeof window.Desktop.openTool === 'function') {
      window.Desktop.openTool('viewer.html', { query: query });
      return;
    }
    var isSubPage = window.location && /\/pages\//i.test(window.location.pathname || '');
    var qs = isAbs
      ? ('openAbsPath=' + encodeURIComponent(cleanPath))
      : ('openTarget=user&openRelPath=' + encodeURIComponent(rel));
    window.open((isSubPage ? '' : 'pages/') + 'viewer.html?' + qs, '_blank');
  };

  window.openQuickActionMenu = function (uuid) {
    uuid = uuid || state.selectedStudentId;
    state.selectedStudentId = uuid;
    var s = state.students.find(function (st) { return st.uuid === uuid; });
    var modal = document.getElementById('agNewActionModal');
    if (!modal || !s) return;

    document.getElementById('newActionStudentTitle').textContent = s.lastName.toUpperCase() + ' ' + s.firstName;
    document.getElementById('newActionDate').value = new Date().toISOString().split('T')[0];
    document.getElementById('newActionTitle').value = '';
    document.getElementById('newActionSummary').value = '';

    modal.classList.add('active');
  };

  window.closeNewActionModal = function () {
    var modal = document.getElementById('agNewActionModal');
    if (modal) modal.classList.remove('active');
  };

  window.submitNewAction = function () {
    var uuid = state.selectedStudentId;
    if (!uuid) return;

    var type = document.getElementById('newActionType').value;
    var date = document.getElementById('newActionDate').value || new Date().toISOString().split('T')[0];
    var title = document.getElementById('newActionTitle').value.trim();
    var summary = document.getElementById('newActionSummary').value.trim();

    var isFr = isFrench();
    if (!title) {
      var actObj = state.config.actionTypes.find(function (t) { return t.id === type; }) || {};
      title = (isFr ? actObj.nameFr : actObj.name) || (isFr ? 'Suivi' : 'Follow-up');
    }

    var newAction = {
      id: 'act-' + Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0'),
      studentId: uuid,
      type: type,
      date: date,
      title: title,
      summary: summary,
      status: 'completed',
      createdAt: new Date().toISOString()
    };

    state.adminData.actions = state.adminData.actions || [];
    state.adminData.actions.push(newAction);

    closeNewActionModal();
    renderTable();
    autoSave();
    if (window.showToast) window.showToast(t('agActionLoggedSuccess', 'Action logged successfully'));
  };

  // ── Persistence & Auto-Save ──
  var autoSaveTimer = null;
  function autoSave() {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(saveAllData, 500);
  }

  async function saveAllData() {
    try {
      if (window.Desktop && Desktop.isElectron()) {
        // Save administrative-groups.json
        await Desktop.saveText('user', 'administrative-groups.json', JSON.stringify(state.adminData, null, 2));
      } else {
        try {
          localStorage.setItem('cmt-admin-groups-data', JSON.stringify(state.adminData));
        } catch (e) {}
      }
    } catch (e) {
      console.warn('Failed to persist administrative data:', e);
    }
  }

  window.addEventListener('beforeunload', function () {
    if (autoSaveTimer) {
      clearTimeout(autoSaveTimer);
      saveAllData();
    }
  });

  // ── Erase Student Handlers ──
  state.targetEraseStudentId = null;

  window.promptEraseStudent = function (uuid) {
    var targetUuid = uuid || state.selectedStudentId;
    if (!targetUuid) return;
    state.targetEraseStudentId = targetUuid;
    var s = state.students.find(function (st) { return st.uuid === targetUuid; });
    var titleEl = document.getElementById('eraseModalStudentTitle');
    if (titleEl && s) {
      titleEl.textContent = s.lastName.toUpperCase() + ' ' + s.firstName + (s.adminClass ? ' (' + s.adminClass + ')' : '');
    }
    var modal = document.getElementById('agEraseStudentModal');
    if (modal) modal.classList.add('active');
  };

  window.closeEraseStudentModal = function () {
    var modal = document.getElementById('agEraseStudentModal');
    if (modal) modal.classList.remove('active');
    state.targetEraseStudentId = null;
  };

  window.executeEraseStudent = async function (mode) {
    var uuid = state.targetEraseStudentId;
    if (!uuid) return;

    var s = state.students.find(function (st) { return st.uuid === uuid; });
    var studentName = s ? (s.lastName.toUpperCase() + ' ' + s.firstName) : 'Student';

    if (mode === 'archive') {
      // 1. Archive student (preserve all records in archive list)
      state.adminData.archivedStudents = state.adminData.archivedStudents || {};
      state.adminData.archivedStudents[uuid] = {
        student: JSON.parse(JSON.stringify(s || {})),
        data: JSON.parse(JSON.stringify((state.adminData.students && state.adminData.students[uuid]) || {})),
        actions: (state.adminData.actions || []).filter(function (a) { return a.studentId === uuid; }),
        archivedAt: new Date().toISOString()
      };
      state.adminData.archivedStudentIds = state.adminData.archivedStudentIds || [];
      if (state.adminData.archivedStudentIds.indexOf(uuid) === -1) {
        state.adminData.archivedStudentIds.push(uuid);
      }
      if (state.adminData.students && state.adminData.students[uuid]) {
        delete state.adminData.students[uuid];
      }
      state.adminData.actions = (state.adminData.actions || []).filter(function (a) {
        return a.studentId !== uuid;
      });

      // Remove from local state
      state.students = state.students.filter(function (st) { return st.uuid !== uuid; });

      await saveAllData();
      window.closeEraseStudentModal();
      window.closeStudentModal();
      renderAll();
      if (window.showToast) window.showToast(t('agStudentArchived', 'Student archived successfully.'));
    } else if (mode === 'admin-only') {
      // 2. Erase only from Administrative Groups
      state.adminData.excludedStudentIds = state.adminData.excludedStudentIds || [];
      if (state.adminData.excludedStudentIds.indexOf(uuid) === -1) {
        state.adminData.excludedStudentIds.push(uuid);
      }
      if (state.adminData.students && state.adminData.students[uuid]) {
        delete state.adminData.students[uuid];
      }
      state.adminData.actions = (state.adminData.actions || []).filter(function (a) {
        return a.studentId !== uuid;
      });

      // Remove from local state
      state.students = state.students.filter(function (st) { return st.uuid !== uuid; });

      await saveAllData();
      window.closeEraseStudentModal();
      window.closeStudentModal();
      renderAll();
      if (window.showToast) window.showToast(t('agStudentErasedAdmin', 'Student erased from Administrative Groups.'));
    } else if (mode === 'everywhere') {
      // 3. Erase everywhere (Administrative Groups & Group Editor / class-groups.js / students.js)
      var confirmTemplate = typeof t === 'function' ? t('agEraseConfirmEverywhere', 'Are you sure you want to permanently delete {name} from all class groups and rosters?') : 'Are you sure you want to permanently delete {name} from all class groups and rosters?';
      var confirmMsg = typeof tFmt === 'function'
        ? tFmt('agEraseConfirmEverywhere', { name: studentName })
        : confirmTemplate.replace('{name}', studentName);

      var doDelete = async function () {
        // Administrative data cleanup
        if (state.adminData.excludedStudentIds) {
          state.adminData.excludedStudentIds = state.adminData.excludedStudentIds.filter(function (id) { return id !== uuid; });
        }
        if (state.adminData.archivedStudentIds) {
          state.adminData.archivedStudentIds = state.adminData.archivedStudentIds.filter(function (id) { return id !== uuid; });
        }
        if (state.adminData.students && state.adminData.students[uuid]) {
          delete state.adminData.students[uuid];
        }
        state.adminData.actions = (state.adminData.actions || []).filter(function (a) {
          return a.studentId !== uuid;
        });

        // Roster & Class groups file cleanup
        await removeStudentFromRoster(uuid);
        await removeStudentFromClassGroups(uuid);
        await saveAllData();

        // Local state
        state.students = state.students.filter(function (st) { return st.uuid !== uuid; });

        window.closeEraseStudentModal();
        window.closeStudentModal();
        populateGroupSelector();
        renderAll();
        if (window.showToast) window.showToast(t('agStudentErasedEverywhere', 'Student permanently erased from all groups and rosters.'));
      };

      var confirmed = (typeof showConfirm === 'function') ? await showConfirm(confirmMsg) : confirm(confirmMsg);
      if (confirmed) {
        await doDelete();
      }
    }
  };

  // ── Reset & Erase All Students Handlers ──
  window.openResetAllModal = function () {
    var modal = document.getElementById('agResetAllModal');
    if (modal) modal.classList.add('active');
  };

  window.closeResetAllModal = function () {
    var modal = document.getElementById('agResetAllModal');
    if (modal) modal.classList.remove('active');
  };

  window.executeResetAll = async function (mode) {
    if (!state.students || !state.students.length) {
      window.closeResetAllModal();
      if (window.showToast) window.showToast('No students to reset.');
      return;
    }

    if (mode === 'archive') {
      // 1. Archive & clear all active students
      var timestamp = new Date().toISOString();
      var archiveEntry = {
        id: 'arch-' + Date.now().toString(36),
        archivedAt: timestamp,
        studentCount: state.students.length,
        students: JSON.parse(JSON.stringify(state.students)),
        adminData: JSON.parse(JSON.stringify(state.adminData))
      };
      state.adminData.historyArchives = state.adminData.historyArchives || [];
      state.adminData.historyArchives.push(archiveEntry);

      if (window.Desktop && Desktop.isElectron()) {
        try {
          var archFilename = 'administrative-groups-archive-' + timestamp.slice(0, 10) + '.json';
          await Desktop.saveText('user', archFilename, JSON.stringify(archiveEntry, null, 2));
        } catch (e) {}
      }

      // Mark all current student IDs as excluded so they don't reload from class-groups
      state.adminData.excludedStudentIds = state.students.map(function (s) { return s.uuid; });
      state.adminData.students = {};
      state.adminData.actions = [];
      state.students = [];

      await saveAllData();
      window.closeResetAllModal();
      populateGroupSelector();
      renderAll();
      if (window.showToast) window.showToast(t('agAllStudentsArchived', 'All student records archived and active view reset.'));
    } else if (mode === 'admin-only') {
      // 2. Erase all only from Administrative Groups
      state.adminData.excludedStudentIds = state.students.map(function (s) { return s.uuid; });
      state.adminData.students = {};
      state.adminData.actions = [];
      state.students = [];

      await saveAllData();
      window.closeResetAllModal();
      populateGroupSelector();
      renderAll();
      if (window.showToast) window.showToast(t('agAllStudentsErasedAdmin', 'All students erased from Administrative Groups.'));
    } else if (mode === 'everywhere') {
      // 3. Erase all from everywhere
      var confirmMsg = typeof t === 'function' && t('agConfirmEraseAllEverywhere')
        ? t('agConfirmEraseAllEverywhere')
        : 'DANGER: This will permanently delete ALL students from the entire application (including Group Editor and master rosters). Are you sure?';

      var doDeleteAll = async function () {
        state.adminData.students = {};
        state.adminData.actions = [];
        state.adminData.excludedStudentIds = [];
        state.adminData.archivedStudentIds = [];
        state.students = [];

        await removeAllStudentsFromRoster();
        await removeAllStudentsFromClassGroups();
        await saveAllData();

        window.closeResetAllModal();
        populateGroupSelector();
        renderAll();
        if (window.showToast) window.showToast(t('agAllStudentsErasedEverywhere', 'All students permanently erased from all groups and rosters.'));
      };

      var confirmed = (typeof showConfirm === 'function') ? await showConfirm(confirmMsg) : confirm(confirmMsg);
      if (confirmed) {
        await doDeleteAll();
      }
    }
  };

  async function removeAllStudentsFromRoster() {
    if (!window.Desktop || !Desktop.isElectron() || typeof Desktop.saveText !== 'function') {
      window.STUDENTS_ROSTER = [];
      return;
    }
    try {
      var newContent = 'const STUDENTS_ROSTER = [];\n';
      await Desktop.saveText('user', 'students.js', newContent);
      window.STUDENTS_ROSTER = [];
    } catch (err) {
      console.warn('Error clearing student roster:', err);
    }
  }

  async function removeAllStudentsFromClassGroups() {
    if (!window.Desktop || !Desktop.isElectron() || typeof Desktop.readText !== 'function') {
      var classMeta = (window.CLASS_GROUPS_DATA && window.CLASS_GROUPS_DATA.classGroupsMeta) || window.CLASS_GROUPS_META || {};
      Object.keys(classMeta).forEach(function (gId) {
        classMeta[gId].students = [];
        if (classMeta[gId].halfGroups) classMeta[gId].halfGroups = { A: [], B: [] };
      });
      return;
    }
    try {
      var cgRes = await Desktop.readText('user', 'class-groups.js');
      var activeYear = '';
      var activeSemester = '';
      var activeSemesterStart = '';
      var activeSemesterEnd = '';
      var classMeta = {};

      if (cgRes && cgRes.ok && cgRes.content) {
        var sandbox = {};
        try {
          var fn = new Function('window', cgRes.content + '\n; return typeof CLASS_GROUPS_DATA !== "undefined" ? CLASS_GROUPS_DATA : (window.CLASS_GROUPS_DATA || {});');
          var data = fn(sandbox) || {};
          activeYear = data.activeYear || '';
          activeSemester = data.activeSemester || '';
          activeSemesterStart = data.activeSemesterStart || '';
          activeSemesterEnd = data.activeSemesterEnd || '';
          classMeta = data.classGroupsMeta || (sandbox.CLASS_GROUPS_META || {});
        } catch (e) {}
      }

      if (!classMeta || Object.keys(classMeta).length === 0) {
        classMeta = (window.CLASS_GROUPS_DATA && window.CLASS_GROUPS_DATA.classGroupsMeta) || window.CLASS_GROUPS_META || {};
      }

      Object.keys(classMeta).forEach(function (gId) {
        classMeta[gId].students = [];
        if (classMeta[gId].halfGroups) {
          classMeta[gId].halfGroups = { A: [], B: [] };
        }
      });

      var metaLines = Object.keys(classMeta).map(function (gId) {
        var m = classMeta[gId] || {};
        var metaEntry = {
          year: m.year != null ? m.year : '',
          semester: m.semester === '' ? '' : m.semester,
          level: m.level === '' ? '' : m.level
        };
        if (m.name) metaEntry.name = m.name;
        if (m.isAdminGroup) metaEntry.isAdminGroup = true;
        if (m.archived) metaEntry.archived = true;
        metaEntry.students = [];
        return '    ' + JSON.stringify(gId) + ': ' + JSON.stringify(metaEntry);
      });

      var newContent = [
        'const CLASS_GROUPS_DATA = {',
        '  "activeYear": ' + JSON.stringify(activeYear) + ',',
        '  "activeSemester": ' + JSON.stringify(activeSemester) + ',',
        '  "activeSemesterStart": ' + JSON.stringify(activeSemesterStart) + ',',
        '  "activeSemesterEnd": ' + JSON.stringify(activeSemesterEnd) + ',',
        '  "classGroupsMeta": {',
        metaLines.join(',\n').split('\n').map(function (l) { return '  ' + l; }).join('\n'),
        '  }',
        '};',
        '',
        'var CLASS_GROUPS_META = CLASS_GROUPS_DATA.classGroupsMeta || {};',
        ''
      ].join('\n');

      await Desktop.saveText('user', 'class-groups.js', newContent);

      if (window.CLASS_GROUPS_DATA) {
        window.CLASS_GROUPS_DATA.classGroupsMeta = classMeta;
      }
      window.CLASS_GROUPS_META = classMeta;
    } catch (err) {
      console.warn('Error clearing student class groups:', err);
    }
  }

  async function removeStudentFromRoster(uuid) {
    if (!window.Desktop || !Desktop.isElectron() || typeof Desktop.readText !== 'function') {
      if (window.STUDENTS_ROSTER) {
        window.STUDENTS_ROSTER = window.STUDENTS_ROSTER.filter(function (s) { return s && (s.uuid || s.id) !== uuid; });
      }
      return;
    }
    try {
      var stRes = await Desktop.readText('user', 'students.js');
      var roster = window.STUDENTS_ROSTER || [];
      if (stRes && stRes.ok && stRes.content) {
        try {
          var fn = new Function(stRes.content + '\n; return typeof STUDENTS_ROSTER !== "undefined" ? STUDENTS_ROSTER : [];');
          roster = fn() || [];
        } catch (e) {}
      }

      var updated = roster.filter(function (s) {
        return s && (s.uuid || s.id) !== uuid;
      });

      var newContent = 'const STUDENTS_ROSTER = ' + JSON.stringify(updated, null, 2) + ';\n';
      await Desktop.saveText('user', 'students.js', newContent);
      window.STUDENTS_ROSTER = updated;
    } catch (err) {
      console.warn('Error removing student from roster:', err);
    }
  }

  async function removeStudentFromClassGroups(uuid) {
    if (!window.Desktop || !Desktop.isElectron() || typeof Desktop.readText !== 'function') {
      var classMeta = (window.CLASS_GROUPS_DATA && window.CLASS_GROUPS_DATA.classGroupsMeta) || window.CLASS_GROUPS_META || {};
      filterClassMetaStudents(classMeta, uuid);
      return;
    }
    try {
      var cgRes = await Desktop.readText('user', 'class-groups.js');
      var activeYear = '';
      var activeSemester = '';
      var activeSemesterStart = '';
      var activeSemesterEnd = '';
      var classMeta = {};

      if (cgRes && cgRes.ok && cgRes.content) {
        var sandbox = {};
        try {
          var fn = new Function('window', cgRes.content + '\n; return typeof CLASS_GROUPS_DATA !== "undefined" ? CLASS_GROUPS_DATA : (window.CLASS_GROUPS_DATA || {});');
          var data = fn(sandbox) || {};
          activeYear = data.activeYear || '';
          activeSemester = data.activeSemester || '';
          activeSemesterStart = data.activeSemesterStart || '';
          activeSemesterEnd = data.activeSemesterEnd || '';
          classMeta = data.classGroupsMeta || (sandbox.CLASS_GROUPS_META || {});
        } catch (e) {
          console.warn('Error reading CLASS_GROUPS_DATA:', e);
        }
      }

      if (!classMeta || Object.keys(classMeta).length === 0) {
        classMeta = (window.CLASS_GROUPS_DATA && window.CLASS_GROUPS_DATA.classGroupsMeta) || window.CLASS_GROUPS_META || {};
      }

      filterClassMetaStudents(classMeta, uuid);

      var metaLines = Object.keys(classMeta).map(function (gId) {
        var m = classMeta[gId] || {};
        var metaEntry = {
          year: m.year != null ? m.year : '',
          semester: m.semester === '' ? '' : m.semester,
          level: m.level === '' ? '' : m.level
        };
        if (m.name) metaEntry.name = m.name;
        if (m.isAdminGroup) metaEntry.isAdminGroup = true;
        if (m.halfGroups && ((m.halfGroups.A && m.halfGroups.A.length) || (m.halfGroups.B && m.halfGroups.B.length))) metaEntry.halfGroups = m.halfGroups;
        if (m.students && m.students.length) metaEntry.students = m.students;
        if (m.archived) metaEntry.archived = true;
        return '    ' + JSON.stringify(gId) + ': ' + JSON.stringify(metaEntry);
      });

      var newContent = [
        'const CLASS_GROUPS_DATA = {',
        '  "activeYear": ' + JSON.stringify(activeYear) + ',',
        '  "activeSemester": ' + JSON.stringify(activeSemester) + ',',
        '  "activeSemesterStart": ' + JSON.stringify(activeSemesterStart) + ',',
        '  "activeSemesterEnd": ' + JSON.stringify(activeSemesterEnd) + ',',
        '  "classGroupsMeta": {',
        metaLines.join(',\n').split('\n').map(function (l) { return '  ' + l; }).join('\n'),
        '  }',
        '};',
        '',
        'var CLASS_GROUPS_META = CLASS_GROUPS_DATA.classGroupsMeta || {};',
        ''
      ].join('\n');

      await Desktop.saveText('user', 'class-groups.js', newContent);

      if (window.CLASS_GROUPS_DATA) {
        window.CLASS_GROUPS_DATA.classGroupsMeta = classMeta;
      }
      window.CLASS_GROUPS_META = classMeta;
    } catch (err) {
      console.warn('Error removing student from class groups:', err);
    }
  }

  function filterClassMetaStudents(classMeta, uuid) {
    Object.keys(classMeta).forEach(function (gId) {
      var grp = classMeta[gId];
      if (Array.isArray(grp.students)) {
        grp.students = grp.students.filter(function (s) {
          if (typeof s === 'string') return s !== uuid;
          if (s && typeof s === 'object') return (s.uuid || s.id) !== uuid;
          return true;
        });
      }
      if (grp.halfGroups) {
        if (Array.isArray(grp.halfGroups.A)) {
          grp.halfGroups.A = grp.halfGroups.A.filter(function (s) {
            if (typeof s === 'string') return s !== uuid;
            if (s && typeof s === 'object') return (s.uuid || s.id) !== uuid;
            return true;
          });
        }
        if (Array.isArray(grp.halfGroups.B)) {
          grp.halfGroups.B = grp.halfGroups.B.filter(function (s) {
            if (typeof s === 'string') return s !== uuid;
            if (s && typeof s === 'object') return (s.uuid || s.id) !== uuid;
            return true;
          });
        }
      }
    });
  }

  // ── Export Modal (Modeled after Participation Tracker) ──
  // ── Report Exporter & Analytics State ──
  state.reportScope = 'whole_class';
  state.reportPeriods = ['all'];
  state.reportStudentId = null;
  state.reportSelectedStudentUuids = [];
  state.lastGeneratedReport = null;

  // ── Open & Setup Report Exporter Modal ──
  window.openExportModal = function () {
    var modal = document.getElementById('agExportModal');
    if (!modal) return;

    var filteredStudents = getFilteredStudents();
    state.reportScope = state.reportScope || 'whole_class';
    state.reportPeriods = state.selectedPeriods ? state.selectedPeriods.slice() : ['all'];
    state.reportSelectedStudentUuids = filteredStudents.map(function (s) { return s.uuid; });
    state.reportStudentId = state.selectedStudentId || (filteredStudents[0] ? filteredStudents[0].uuid : null);

    renderReportPeriodChips();
    populateReportStudentPickers(filteredStudents);
    window.selectReportScope(state.reportScope);
    window.selectExportFormat(state.exportFormat || 'preview');

    // Ensure no stale poisoned style tag in document.head
    var staleTheme = document.getElementById('ag-preview-export-theme');
    if (staleTheme && staleTheme.parentNode) {
      staleTheme.parentNode.removeChild(staleTheme);
    }

    if (window.ExportStylesService) {
      ExportStylesService.renderStyleSelector(document.getElementById('ag-export-style-selector-wrap'), {
        toolKey: 'adminGroups'
      });
    }
    if (window.ExportLangService) {
      ExportLangService.renderLangSelector(document.getElementById('ag-export-lang-selector-wrap'), {
        toolKey: 'adminGroups'
      });
    }

    modal.classList.add('active');
  };

  window.closeExportModal = function () {
    var modal = document.getElementById('agExportModal');
    if (modal) modal.classList.remove('active');
  };

  window.selectReportScope = function (scope) {
    state.reportScope = scope;
    document.querySelectorAll('#agExportModal .ag-export-card').forEach(function (c) {
      c.classList.toggle('selected', c.dataset.scope === scope);
    });

    var studentWrap = document.getElementById('agReportStudentSelectWrap');
    var multiWrap = document.getElementById('agReportMultiStudentWrap');

    if (studentWrap) studentWrap.style.display = (scope === 'student_dossier') ? 'block' : 'none';
    if (multiWrap) multiWrap.style.display = (scope === 'multi_student') ? 'block' : 'none';
  };

  window.selectExportCategory = function (cat) {
    state.exportCategory = cat;
    window.selectReportScope('category_table');
  };

  window.selectExportFormat = function (fmt) {
    state.exportFormat = fmt;
    document.querySelectorAll('.ag-format-pill').forEach(function (p) {
      p.classList.toggle('selected', p.dataset.fmt === fmt);
    });

    var btnText = document.getElementById('agBtnExportActionText');
    if (btnText) {
      if (fmt === 'preview') btnText.textContent = (typeof t === 'function' && t('agBtnPreviewReport')) ? t('agBtnPreviewReport') : 'Open Live Preview';
      else if (fmt === 'html') btnText.textContent = (typeof t === 'function' && t('agBtnDownloadHtml')) ? t('agBtnDownloadHtml') : 'Download HTML';
      else if (fmt === 'pdf') btnText.textContent = (typeof t === 'function' && t('agBtnPrintReport')) ? t('agBtnPrintReport') : 'Print / Save PDF';
      else if (fmt === 'xlsx') btnText.textContent = (typeof t === 'function' && t('agBtnExportXlsx')) ? t('agBtnExportXlsx') : 'Export Excel';
      else btnText.textContent = (typeof t === 'function' && t('agBtnExportNow')) ? t('agBtnExportNow') : 'Export Now';
    }
  };

  function renderReportPeriodChips() {
    var container = document.getElementById('agReportPeriodChipsContainer');
    if (!container) return;

    var periods = (state.config && state.config.periods) || [];
    var isFr = isFrench();
    var sel = state.reportPeriods || ['all'];
    var isAll = sel.indexOf('all') !== -1 || sel.length === 0;

    var html = '<button type="button" class="ag-period-chip' + (isAll ? ' active' : '') + '" onclick="window.toggleReportPeriodChip(\'all\')">' +
      (isAll ? svgIcon('check') : '') + ' <span>' + (isFr ? 'Toute l\'année (Cumulatif)' : 'All Year (Cumulative)') + '</span></button>';

    periods.forEach(function (p) {
      var active = !isAll && sel.indexOf(p.id) !== -1;
      var name = isFr ? (p.nameFr || p.name) : p.name;
      html += '<button type="button" class="ag-period-chip' + (active ? ' active' : '') + '" onclick="window.toggleReportPeriodChip(\'' + escapeHtml(p.id) + '\')">' +
        (active ? svgIcon('check') : '') + ' <span>' + escapeHtml(name || p.id) + '</span></button>';
    });

    container.innerHTML = html;
  }

  window.toggleReportPeriodChip = function (periodId) {
    if (periodId === 'all') {
      state.reportPeriods = ['all'];
    } else {
      var cur = state.reportPeriods || ['all'];
      if (cur.indexOf('all') !== -1) {
        state.reportPeriods = [periodId];
      } else {
        var idx = cur.indexOf(periodId);
        if (idx !== -1) {
          cur.splice(idx, 1);
          if (cur.length === 0) state.reportPeriods = ['all'];
        } else {
          cur.push(periodId);
          state.reportPeriods = cur;
        }
      }
    }
    renderReportPeriodChips();
  };

  function populateReportStudentPickers(students) {
    var sel = document.getElementById('agReportStudentSelect');
    if (sel) {
      sel.innerHTML = students.map(function (s) {
        return '<option value="' + escapeHtml(s.uuid) + '"' + (s.uuid === state.reportStudentId ? ' selected' : '') + '>' +
          escapeHtml(s.lastName.toUpperCase() + ' ' + s.firstName + ' (' + s.adminClass + ')') + '</option>';
      }).join('');
    }

    var listContainer = document.getElementById('agReportStudentsCheckboxList');
    if (listContainer) {
      listContainer.innerHTML = students.map(function (s) {
        var checked = state.reportSelectedStudentUuids.indexOf(s.uuid) !== -1;
        return '<label style="display:flex; align-items:center; gap:6px; font-size:0.8rem; font-weight:700; background:#ffffff; border:1.5px solid #000; padding:4px 8px; border-radius:3px; cursor:pointer;">' +
          '<input type="checkbox" value="' + escapeHtml(s.uuid) + '"' + (checked ? ' checked' : '') + ' onchange="window.onReportStudentCheck(this)" /> ' +
          '<span>' + escapeHtml(s.lastName.toUpperCase() + ' ' + s.firstName) + '</span>' +
          '</label>';
      }).join('');
    }
  }

  window.onReportStudentCheck = function (checkbox) {
    var uuid = checkbox.value;
    var list = state.reportSelectedStudentUuids || [];
    if (checkbox.checked) {
      if (list.indexOf(uuid) === -1) list.push(uuid);
    } else {
      state.reportSelectedStudentUuids = list.filter(function (id) { return id !== uuid; });
    }
  };

  window.toggleAllReportStudents = function (selectAll) {
    var raw = getFilteredStudents();
    if (selectAll) {
      state.reportSelectedStudentUuids = raw.map(function (s) { return s.uuid; });
    } else {
      state.reportSelectedStudentUuids = [];
    }
    var listContainer = document.getElementById('agReportStudentsCheckboxList');
    if (listContainer) {
      listContainer.querySelectorAll('input[type="checkbox"]').forEach(function (cb) {
        cb.checked = selectAll;
      });
    }
  };

  // ── Quick Student Report (from Student Modal) ──
  window.generateQuickStudentReport = function (studentId) {
    var targetId = studentId || state.selectedStudentId;
    var student = state.students.find(function (s) { return s.uuid === targetId; });
    if (!student) {
      if (window.showToast) window.showToast('Student not found.');
      return;
    }

    var allStudents = getFilteredStudents();
    var periods = (state.config && state.config.periods) || [];
    var cohortStats = AdminReports.computeCohortAnalytics(allStudents, periods, state.config);
    var allActions = (state.adminData && state.adminData.actions) || [];

    var reportHtml = AdminReports.buildStudentDossierReport(student, cohortStats, periods, {
      groupName: student.adminClass
    }, allActions, state.config);

    var title = student.lastName.toUpperCase() + ' ' + student.firstName + ' — Student Dossier';
    openReportPreview(reportHtml, title, {
      type: 'student_dossier',
      student: student,
      cohortStats: cohortStats,
      periods: periods
    });
  };

  // ── Execute Report Export ──
  window.executeExport = async function () {
    if (window.ExportLangService) {
      return await ExportLangService.withExportLang('adminGroups', _executeExportInner);
    }
    return await _executeExportInner();
  };

  async function _executeExportInner() {
    var scope = state.reportScope || 'whole_class';
    var fmt = state.exportFormat || 'preview';
    var rawStudents = getFilteredStudents();

    if (!rawStudents.length) {
      if (window.showToast) window.showToast('No students available for report.');
      return;
    }

    var periods = (state.config && state.config.periods) || [];
    var activePeriods = periods;
    if (state.reportPeriods && state.reportPeriods.indexOf('all') === -1) {
      activePeriods = periods.filter(function (p) { return state.reportPeriods.indexOf(p.id) !== -1; });
    }

    // Build scoped student objects
    var scopedStudents = rawStudents.map(function (s) {
      var pInf = getStudentPeriodInfractions(s, state.reportPeriods);
      var pts = calculateDisciplinePoints(pInf);
      var sanc = determineSanctionTier(pts, state.reportPeriods);
      return Object.assign({}, s, {
        points: pts,
        sanction: sanc,
        infractions: pInf
      });
    });

    var cohortStats = AdminReports.computeCohortAnalytics(scopedStudents, activePeriods, state.config);
    var groupName = state.currentGroupId === 'all' ? (isFrench() ? 'Toutes les classes' : 'All Classes') : state.currentGroupId;
    var periodLabel = (state.reportPeriods && state.reportPeriods.indexOf('all') !== -1)
      ? (isFrench() ? 'Toute l\'année (Cumulatif)' : 'All Year (Cumulative)')
      : activePeriods.map(function (p) { return isFrench() ? (p.nameFr || p.name) : p.name; }).join(', ');

    var reportBodyHtml = '';
    var reportTitle = 'Administrative Report — ' + groupName;

    if (scope === 'whole_class') {
      reportBodyHtml = AdminReports.buildWholeClassReport(scopedStudents, cohortStats, activePeriods, {
        groupName: groupName,
        periodLabel: periodLabel
      });
    } else if (scope === 'student_dossier') {
      var selStudentSelect = document.getElementById('agReportStudentSelect');
      var stId = (selStudentSelect && selStudentSelect.value) || state.reportStudentId || scopedStudents[0].uuid;
      var targetStudent = scopedStudents.find(function (s) { return s.uuid === stId; }) || scopedStudents[0];
      var allActions = (state.adminData && state.adminData.actions) || [];
      
      reportTitle = targetStudent.lastName.toUpperCase() + ' ' + targetStudent.firstName + ' — Student Dossier';
      reportBodyHtml = AdminReports.buildStudentDossierReport(targetStudent, cohortStats, activePeriods, {
        groupName: targetStudent.adminClass,
        periodLabel: periodLabel
      }, allActions, state.config);
    } else if (scope === 'multi_student') {
      var selUuids = state.reportSelectedStudentUuids || [];
      var compStudents = scopedStudents.filter(function (s) { return selUuids.indexOf(s.uuid) !== -1; });
      if (!compStudents.length) compStudents = scopedStudents.slice(0, 5);

      reportTitle = 'Multi-Student Comparison (' + compStudents.length + ' students)';
      reportBodyHtml = AdminReports.buildMultiStudentComparisonReport(compStudents, cohortStats, activePeriods, {
        groupName: groupName,
        periodLabel: periodLabel
      }, state.config);
    } else if (scope === 'category_table') {
      var cat = state.exportCategory || 'all';
      var timestamp = new Date().toISOString().split('T')[0];
      var baseFilename = 'administrative_groups_' + (state.currentGroupId === 'all' ? 'All' : state.currentGroupId) + '_' + cat + '_' + timestamp;

      if (fmt === 'xlsx') exportToXlsx(scopedStudents, cat, baseFilename);
      else if (fmt === 'csv') exportToCsv(scopedStudents, cat, baseFilename);
      else if (fmt === 'docx') exportToDocx(scopedStudents, cat, baseFilename);
      else if (fmt === 'html') exportToHtml(scopedStudents, cat, baseFilename);
      else if (fmt === 'pdf') {
        var catTitle = 'Administrative Roster — ' + (state.currentGroupId === 'all' ? (isFrench() ? 'Toutes les classes' : 'All Classes') : state.currentGroupId) + ' (' + cat + ')';
        var catHtml = buildCategoryTableFullHtml(scopedStudents, cat, baseFilename);
        if (window.ExportStylesService) {
          catHtml = await ExportStylesService.injectStyleIntoHtml(catHtml, ExportStylesService.getSelectedStyle('adminGroups'), 'adminGroups');
        }
        await exportHtmlToPdf(catHtml, baseFilename, catTitle);
      } else if (fmt === 'preview') {
        var catTitle = 'Administrative Roster — ' + (state.currentGroupId === 'all' ? (isFrench() ? 'Toutes les classes' : 'All Classes') : state.currentGroupId) + ' (' + cat + ')';
        var catReportHtml = buildCategoryTableBodyHtml(scopedStudents, cat, baseFilename);
        openReportPreview(catReportHtml, catTitle, {
          students: scopedStudents,
          category: cat,
          filename: baseFilename
        });
      }

      window.closeExportModal();
      return;
    }

    var timestampSlug = new Date().toISOString().split('T')[0];
    var filenameSlug = 'report_' + (state.currentGroupId === 'all' ? 'All' : state.currentGroupId) + '_' + scope + '_' + timestampSlug;

    // Handle Formats
    if (fmt === 'preview') {
      window.closeExportModal();
      openReportPreview(reportBodyHtml, reportTitle, {
        students: scopedStudents,
        cohortStats: cohortStats,
        activePeriods: activePeriods,
        scope: scope,
        groupName: groupName,
        periodLabel: periodLabel,
        filename: filenameSlug
      });
    } else if (fmt === 'html') {
      var fullHtml = AdminReports.buildFullStandaloneHtmlReport(reportTitle, reportBodyHtml);
      if (window.ExportStylesService) {
        fullHtml = await ExportStylesService.injectStyleIntoHtml(fullHtml, ExportStylesService.getSelectedStyle('adminGroups'), 'adminGroups');
      }
      await saveExportFile(filenameSlug + '.html', fullHtml, 'text/html;charset=utf-8', { allowDocEditor: true });
      window.closeExportModal();
    } else if (fmt === 'pdf') {
      window.closeExportModal();
      var fullPdfHtml = AdminReports.buildFullStandaloneHtmlReport(reportTitle, reportBodyHtml);
      if (window.ExportStylesService) {
        fullPdfHtml = await ExportStylesService.injectStyleIntoHtml(fullPdfHtml, ExportStylesService.getSelectedStyle('adminGroups'), 'adminGroups');
      }
      await exportHtmlToPdf(fullPdfHtml, filenameSlug, reportTitle);
    } else if (fmt === 'xlsx') {
      await AdminReports.exportToXlsxWorkbook(scopedStudents, cohortStats, activePeriods, {
        groupName: groupName,
        periodLabel: periodLabel
      }, state.config, filenameSlug);
      window.closeExportModal();
    } else if (fmt === 'csv') {
      await exportToCsv(scopedStudents, 'all', filenameSlug);
      window.closeExportModal();
    } else if (fmt === 'docx') {
      await exportToDocx(scopedStudents, 'all', filenameSlug);
      window.closeExportModal();
    }
  };

  // ── Live Interactive Report Preview Modal Handlers ──
  function openReportPreview(htmlContent, title, rawData) {
    state.lastGeneratedReport = {
      html: htmlContent,
      title: title || 'Administrative Report',
      rawData: rawData || {}
    };

    var modal = document.getElementById('agReportPreviewModal');
    var titleEl = document.getElementById('agPreviewReportTitle');
    var iframe = document.getElementById('agReportPreviewIframe');

    if (titleEl) titleEl.textContent = title || 'Report Live Preview';

    var reportTitle = title || 'Administrative Report';
    var fullHtml = AdminReports.buildFullStandaloneHtmlReport(reportTitle, htmlContent);

    if (iframe) {
      iframe.srcdoc = fullHtml;
      var sId = window.ExportStylesService ? ExportStylesService.getSelectedStyle('adminGroups') : 'export-light-neobrutalist.css';
      iframe.onload = function () {
        if (window.ExportStylesService) {
          ExportStylesService.applyStyleToIframe(iframe, sId);
        }
      };
      if (window.ExportStylesService) {
        ExportStylesService.applyStyleToIframe(iframe, sId);
      }
    }

    if (window.ExportStylesService) {
      var curStyleId = ExportStylesService.getSelectedStyle('adminGroups');
      ExportStylesService.renderStyleSelector(document.getElementById('ag-preview-style-selector-wrap'), {
        toolKey: 'adminGroups',
        currentStyleId: curStyleId,
        onChange: function (newStyleId) {
          if (iframe) {
            ExportStylesService.applyStyleToIframe(iframe, newStyleId);
          }
        }
      });
    }

    if (modal) modal.classList.add('active');
  }

  window.closeReportPreviewModal = function () {
    var modal = document.getElementById('agReportPreviewModal');
    if (modal) modal.classList.remove('active');
  };

  window.printPreviewReport = async function () {
    if (!state.lastGeneratedReport) return;
    var title = state.lastGeneratedReport.title || 'Administrative Report';
    var fullHtml = AdminReports.buildFullStandaloneHtmlReport(title, state.lastGeneratedReport.html);
    if (window.ExportStylesService) {
      fullHtml = await ExportStylesService.injectStyleIntoHtml(fullHtml, ExportStylesService.getSelectedStyle('adminGroups'), 'adminGroups');
    }
    var filename = (title.toLowerCase().replace(/[^a-z0-9_-]/g, '_')) + '_' + (new Date().toISOString().split('T')[0]);
    await exportHtmlToPdf(fullHtml, filename, title);
  };

  window.downloadPreviewHtml = async function () {
    if (!state.lastGeneratedReport) return;
    var title = state.lastGeneratedReport.title;
    var fullHtml = AdminReports.buildFullStandaloneHtmlReport(title, state.lastGeneratedReport.html);
    if (window.ExportStylesService) {
      fullHtml = await ExportStylesService.injectStyleIntoHtml(fullHtml, ExportStylesService.getSelectedStyle('adminGroups'), 'adminGroups');
    }
    var filename = (title.toLowerCase().replace(/[^a-z0-9_-]/g, '_')) + '_' + (new Date().toISOString().split('T')[0]);
    await saveExportFile(filename + '.html', fullHtml, 'text/html;charset=utf-8', { allowDocEditor: true });
  };

  // ── Vector PDF Exporter (Electron Desktop.printPdf & Browser Fallback) ──
  async function exportHtmlToPdf(fullHtml, filenameSlug, title) {
    var defaultName = filenameSlug + '.pdf';
    if (window.Desktop && Desktop.isElectron && typeof Desktop.printPdf === 'function') {
      try {
        var destRes = window.promptExportDestination
          ? await window.promptExportDestination({
              title: typeof t === 'function' ? (t('agBtnPrintReport') || 'Export PDF') : 'Export PDF',
              filename: defaultName,
              allowDocEditor: false
            })
          : { destination: 'to-print', filename: defaultName };
        if (!destRes || !destRes.destination) return;
        var finalPdfName = destRes.filename || defaultName;
        var pdfSettings = (window.Desktop && typeof Desktop.getPdfExportSettings === 'function') ? Desktop.getPdfExportSettings() : (typeof getPdfExportSettings === 'function' ? getPdfExportSettings() : { pageSize: 'A4', isLandscape: false });
        var pdfReq = {
          html: fullHtml,
          defaultName: finalPdfName,
          title: title || 'Administrative Report',
          landscape: pdfSettings.isLandscape,
          pdfOptions: {
            landscape: pdfSettings.isLandscape,
            pageSize: pdfSettings.pageSize || 'A4',
            marginsType: 1,
            preferCSSPageSize: true,
            printBackground: true
          }
        };
        var resolvedTarget = typeof window.cmtResolveExportTarget === 'function'
          ? window.cmtResolveExportTarget(destRes.destination)
          : ((destRes.destination === 'to-print' || destRes.destination === 'print') ? 'toPrint' : null);
        if (!resolvedTarget && destRes.destination === 'print') resolvedTarget = 'toPrint';
        if (resolvedTarget) {
          pdfReq.target = resolvedTarget;
          pdfReq.filename = finalPdfName;
        }
        var pdfRes = await Desktop.printPdf(pdfReq);

        if (pdfRes && pdfRes.ok && pdfRes.path) {
          if (window.showExportSuccessPopup) {
            window.showExportSuccessPopup(pdfRes.path, pdfRes.name || finalPdfName);
          } else if (window.showToast) {
            showToast('PDF exported successfully: ' + finalPdfName);
          }
        } else if (pdfRes && !pdfRes.ok && !pdfRes.canceled) {
          if (window.showToast) showToast('PDF export error: ' + (pdfRes.error || 'failed'), true);
        }
      } catch (err) {
        console.error('PDF export error:', err);
        if (window.showToast) showToast('PDF export error: ' + (err.message || String(err)), true);
      }
    } else {
      var ifr = document.getElementById('agReportPreviewIframe');
      if (ifr && ifr.contentWindow) {
        try {
          ifr.contentWindow.focus();
          ifr.contentWindow.print();
          return;
        } catch (_) {}
      }
      var win = window.open('', '_blank');
      if (win && win.document) {
        win.document.write(fullHtml);
        win.document.close();
        win.focus();
        setTimeout(function () { win.print(); }, 400);
      }
    }
  }

  window.exportPreviewXlsx = async function () {
    if (!state.lastGeneratedReport || !state.lastGeneratedReport.rawData) return;
    var rd = state.lastGeneratedReport.rawData;
    var students = rd.students || getFilteredStudents();
    var periods = rd.activePeriods || ((state.config && state.config.periods) || []);
    var cohortStats = rd.cohortStats || AdminReports.computeCohortAnalytics(students, periods, state.config);
    var filename = rd.filename || ('report_' + (new Date().toISOString().split('T')[0]));

    await AdminReports.exportToXlsxWorkbook(students, cohortStats, periods, {
      groupName: rd.groupName || 'All',
      periodLabel: rd.periodLabel || 'Cumulative'
    }, state.config, filename);
  };

  // ── Universal Export Destination & Saver Helper ──
  async function saveExportFile(filename, content, mimeType, options) {
    options = options || {};
    var ext = (filename.split('.').pop() || '').toLowerCase();
    var filterName = 'File';
    if (ext === 'html') filterName = 'HTML Document';
    else if (ext === 'md') filterName = 'Markdown Document';
    else if (ext === 'csv') filterName = 'CSV Spreadsheet';
    else if (ext === 'xlsx') filterName = 'Excel Spreadsheet';
    else if (ext === 'docx' || ext === 'doc') filterName = 'Word Document';
    else if (ext === 'json') filterName = 'JSON Document';

    if (window.saveExportWithDestination) {
      return await window.saveExportWithDestination({
        filename: filename,
        content: content,
        mimeType: mimeType || 'text/plain;charset=utf-8',
        allowDocEditor: (ext === 'html' || ext === 'md'),
        filters: [{ name: filterName, extensions: [ext] }, { name: 'All Files', extensions: ['*'] }],
        title: typeof t === 'function' ? (t('deSaveFileTitle') || 'Save File') : 'Save File'
      });
    }

    var blob = content instanceof Blob
      ? content
      : new Blob([content], { type: mimeType || 'text/plain;charset=utf-8' });
    downloadBlob(blob, filename);
    return { ok: true };
  }

  // ── Existing Helper Exporters for Tables ──
  async function exportToXlsx(students, cat, filename) {
    if (typeof XLSX === 'undefined') {
      if (window.showToast) window.showToast('XLSX library not loaded', true); else alert('XLSX library not loaded');
      return;
    }
    var isFr = isFrench();
    var customCols = (state.config.columns || []).filter(function (c) { return c.custom === true && c.visible !== false; });
    var rows = students.map(function (s) {
      var resolvedSanc = resolveStudentSanctionDisplay(s, s.points, s.sanction, state.reportPeriods || state.selectedPeriods);
      var sancName = (resolvedSanc.status === 'clean' && !resolvedSanc.isCustom) ? (isFr ? 'RAS' : 'None') : resolvedSanc.displayText;
      var item;
      if (isFr) {
        item = {
          'Nom': s.lastName.toUpperCase(),
          'Prénom': s.firstName,
          'Classe': s.adminClass,
          'Date de naissance': s.dob,
          'Âge': s.age,
          'Régime': s.regime,
          'Accompagnement (SEN)': s.sen ? (s.senDetails || 'OUI') : 'NON',
          'Points discipline': s.points,
          'Sanction recommandée': sancName,
          'Responsable 1': s.guardian1Name,
          'Téléphone 1': s.guardian1Phone,
          'Email 1': s.guardian1Email,
          'Notes médicales': s.medicalNotes
        };
      } else {
        item = {
          'Last Name': s.lastName.toUpperCase(),
          'First Name': s.firstName,
          'Class': s.adminClass,
          'Date of Birth': s.dob,
          'Age': s.age,
          'Regimen': s.regime,
          'Accommodations (SEN)': s.sen ? (s.senDetails || 'YES') : 'NO',
          'Discipline Points': s.points,
          'Recommended Sanction': sancName,
          'Guardian 1': s.guardian1Name,
          'Phone': s.guardian1Phone,
          'Email': s.guardian1Email,
          'Medical Notes': s.medicalNotes
        };
      }
      customCols.forEach(function (c) {
        var hName = isFr ? (c.nameFr || c.name) : c.name;
        item[hName] = (s.customFields && s.customFields[c.key]) || '';
      });
      return item;
    });
    var ws = XLSX.utils.json_to_sheet(rows);
    var wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Administrative');
    
    var finalFilename = filename + '.xlsx';
    if (window.saveExportWithDestination) {
      try {
        var wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
        var u8arr = new Uint8Array(wbout);
        return await saveExportFile(finalFilename, u8arr, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      } catch (err) {}
    }
    XLSX.writeFile(wb, finalFilename);
  }

  async function exportToCsv(students, cat, filename) {
    var isFr = isFrench();
    var customCols = (state.config.columns || []).filter(function (c) { return c.custom === true && c.visible !== false; });
    var headers = isFr
      ? ['Nom', 'Prénom', 'Classe', 'Date de naissance', 'Âge', 'Régime', 'Aménagements', 'Points discipline', 'Sanction', 'Responsable', 'Téléphone', 'Email', 'Remarques']
      : ['Last Name', 'First Name', 'Class', 'Date of Birth', 'Age', 'Regimen', 'SEN', 'Discipline Points', 'Sanction', 'Guardian', 'Phone', 'Email', 'Remarks'];
    customCols.forEach(function (c) {
      headers.push(isFr ? (c.nameFr || c.name) : c.name);
    });
    var lines = [headers.join(';')];
    students.forEach(function (s) {
      var resolvedSanc = resolveStudentSanctionDisplay(s, s.points, s.sanction, state.reportPeriods || state.selectedPeriods);
      var sancName = (resolvedSanc.status === 'clean' && !resolvedSanc.isCustom) ? (isFr ? 'RAS' : 'None') : resolvedSanc.displayText;
      var row = [
        '"' + s.lastName.toUpperCase() + '"',
        '"' + s.firstName + '"',
        '"' + s.adminClass + '"',
        '"' + s.dob + '"',
        s.age,
        '"' + s.regime + '"',
        s.sen ? '1' : '0',
        s.points,
        '"' + sancName + '"',
        '"' + (s.guardian1Name || '') + '"',
        '"' + (s.guardian1Phone || '') + '"',
        '"' + (s.guardian1Email || '') + '"',
        '"' + (s.medicalNotes || '') + '"'
      ];
      customCols.forEach(function (c) {
        var val = (s.customFields && s.customFields[c.key]) || '';
        row.push('"' + String(val).replace(/"/g, '""') + '"');
      });
      lines.push(row.join(';'));
    });
    var content = '\uFEFF' + lines.join('\r\n');
    await saveExportFile(filename + '.csv', content, 'text/csv;charset=utf-8');
  }

  function buildCategoryTableBodyHtml(students, cat, filename) {
    var isFr = isFrench();
    var customCols = (state.config.columns || []).filter(function (c) { return c.custom === true && c.visible !== false; });
    var rowsHtml = students.map(function (s) {
      var resolvedSanc = resolveStudentSanctionDisplay(s, s.points, s.sanction, state.reportPeriods || state.selectedPeriods);
      var sancName = (resolvedSanc.status === 'clean' && !resolvedSanc.isCustom) ? (isFr ? 'RAS' : 'Good Standing') : resolvedSanc.displayText;
      var sancBadge = resolvedSanc.badgeClass || 'badge-success';
      var tr = '<tr>' +
        '<td><strong>' + escapeHtml(s.lastName.toUpperCase()) + '</strong></td>' +
        '<td>' + escapeHtml(s.firstName) + '</td>' +
        '<td>' + escapeHtml(s.adminClass) + '</td>' +
        '<td>' + escapeHtml(s.dob) + '</td>' +
        '<td>' + escapeHtml(s.age) + '</td>' +
        '<td>' + escapeHtml(s.regime || 'DP') + '</td>' +
        '<td>' + (s.sen ? '<span class="badge badge-sen">' + escapeHtml(s.senDetails || (isFr ? 'OUI' : 'YES')) + '</span>' : '&mdash;') + '</td>' +
        '<td style="text-align:center; font-weight:900;">' + (s.points || 0) + '</td>' +
        '<td><span class="badge ' + sancBadge + '">' + escapeHtml(sancName) + '</span></td>' +
        '<td>' + escapeHtml(s.guardian1Phone || '') + '</td>';
      customCols.forEach(function (c) {
        var val = (s.customFields && s.customFields[c.key]) || '';
        tr += '<td>' + escapeHtml(val) + '</td>';
      });
      tr += '</tr>';
      return tr;
    }).join('');

    var customTh = customCols.map(function (c) {
      return '<th>' + escapeHtml(isFr ? (c.nameFr || c.name) : c.name) + '</th>';
    }).join('');

    var thLabels = isFr
      ? '<th>Nom</th><th>Prénom</th><th>Classe</th><th>Date naiss.</th><th>Âge</th><th>Régime</th><th>Aménagements</th><th style="text-align:center;">Points</th><th>Sanction</th><th>Téléphone</th>' + customTh
      : '<th>Last Name</th><th>First Name</th><th>Class</th><th>DOB</th><th>Age</th><th>Regimen</th><th>SEN</th><th style="text-align:center;">Points</th><th>Sanction</th><th>Phone</th>' + customTh;

    return '<div class="ag-report-header report-header report-header-box meta-box">\n' +
      '  <div class="ag-report-brand-wrap">\n' +
      '    <div class="ag-report-badge">ADMINISTRATIVE ROSTER</div>\n' +
      '    <h1 class="ag-report-title report-title">' + escapeHtml(filename) + '</h1>\n' +
      '    <div class="ag-report-subtitle report-meta meta">' + students.length + ' ' + (isFr ? 'élèves enregistrés' : 'students listed') + ' &bull; ' + new Date().toLocaleDateString() + '</div>\n' +
      '  </div>\n' +
      '</div>\n' +
      '<div class="ag-report-section report-card card">\n' +
      '  <div class="ag-report-table-wrap report-table-wrap">\n' +
      '    <table class="ag-report-table report-table data-table exp-table">\n' +
      '      <thead><tr>' + thLabels + '</tr></thead>\n' +
      '      <tbody>' + rowsHtml + '</tbody>\n' +
      '    </table>\n' +
      '  </div>\n' +
      '</div>';
  }

  function buildCategoryTableFullHtml(students, cat, filename) {
    var body = buildCategoryTableBodyHtml(students, cat, filename);
    return AdminReports.buildFullStandaloneHtmlReport(filename, body);
  }

  async function exportToHtml(students, cat, filename) {
    var fullHtml = buildCategoryTableFullHtml(students, cat, filename);
    if (window.ExportStylesService) {
      fullHtml = await ExportStylesService.injectStyleIntoHtml(fullHtml, ExportStylesService.getSelectedStyle('adminGroups'), 'adminGroups');
    }
    await saveExportFile(filename + '.html', fullHtml, 'text/html;charset=utf-8', { allowDocEditor: true });
  }

  async function exportToDocx(students, cat, filename) {
    var content = 'Administrative Group Management — ' + filename + '\n\n' +
      students.map(function (s) {
        return s.lastName.toUpperCase() + ' ' + s.firstName + ' (' + s.adminClass + ') — DOB: ' + s.dob + ' | Points: ' + s.points + ' | Phone: ' + s.guardian1Phone;
      }).join('\n');
    await saveExportFile(filename + '.doc', content, 'application/msword;charset=utf-8');
  }

  function downloadBlob(blob, filename) {
    var a = document.createElement('a');
    var url = URL.createObjectURL(blob);
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // ── Import PDF or File directly into grid ──
  window.triggerDirectImport = function () {
    var inp = document.getElementById('agDirectFileInput');
    if (inp) inp.click();
  };

  function _normMatchKey(str) {
    return String(str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' ')
      .trim();
  }

  function findBestHeaderRowForAdmin(rawRes, fields) {
    var rawRows = (rawRes && Array.isArray(rawRes.rawRows)) ? rawRes.rawRows : [];
    if (!rawRows.length) return (rawRes && rawRes.headerRowIdx) || 0;
    var bestIdx = (rawRes && rawRes.headerRowIdx) || 0;
    var bestScore = -1;
    var limit = Math.min(rawRows.length, 15);
    for (var i = 0; i < limit; i++) {
      var candidateHeaders = (rawRows[i] || []).map(function (c) { return String(c === null || c === undefined ? '' : c).trim(); });
      var nonEmpty = candidateHeaders.filter(Boolean).length;
      if (nonEmpty < 2) continue;
      var testMap = ImportUtils.autoDetectMapping(candidateHeaders, fields);
      var matchCount = Object.keys(testMap).filter(function (k) { return testMap[k] !== null && testMap[k] !== undefined; }).length;
      var score = matchCount * 10 + nonEmpty;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }
    return bestIdx;
  }

  function matchStudentForImport(row, rowIdx) {
    // Honor AI Duplicate Check decision if user applied one
    if (state.pendingImport && state.pendingImport.aiDuplicateDecisions && state.pendingImport.aiDuplicateDecisions[rowIdx]) {
      var dec = state.pendingImport.aiDuplicateDecisions[rowIdx];
      if (dec.decision === 'skip') return null;
      var list = state.students || [];
      if (typeof dec.existingIdx === 'number' && list[dec.existingIdx]) {
        return list[dec.existingIdx];
      }
    }

    var firstName = _normMatchKey(row.firstName);
    var lastName = _normMatchKey(row.lastName);
    var studentNum = String(row.studentNumber || '').trim();
    var uuid = String(row.uuid || '').trim();
    if (!firstName && !lastName && !studentNum && !uuid) return null;

    var fullCandidate = (firstName && lastName) ? (firstName + ' ' + lastName) : (firstName || lastName);
    var swappedCandidate = (firstName && lastName) ? (lastName + ' ' + firstName) : '';

    return (state.students || []).find(function (s) {
      if (uuid && s.uuid === uuid) return true;
      if (studentNum && s.studentNumber && String(s.studentNumber).trim() === studentNum) return true;
      var sFirst = _normMatchKey(s.firstName);
      var sLast = _normMatchKey(s.lastName);
      var sFull = (sFirst + ' ' + sLast).trim();
      var sRev = (sLast + ' ' + sFirst).trim();
      if (firstName && lastName) {
        if (sFirst === firstName && sLast === lastName) return true;
        if (sFirst === lastName && sLast === firstName) return true;
      }
      if (fullCandidate && (sFull === fullCandidate || sRev === fullCandidate)) return true;
      if (swappedCandidate && (sFull === swappedCandidate || sRev === swappedCandidate)) return true;
      if (!lastName && firstName && (sFirst === firstName || sLast === firstName)) return true;
      if (!firstName && lastName && (sFirst === lastName || sLast === lastName)) return true;
      return false;
    }) || null;
  }

  window.handleDirectFile = async function (e) {
    var file = e.target.files && e.target.files[0];
    if (!file || !window.ImportUtils) return;
    e.target.value = '';

    if (window.showToast) window.showToast(t('agParsingFile', 'Parsing file...'));
    var res = await ImportUtils.parseFile(file);
    if (!res || !res.ok) {
      var msg = 'Failed to parse file: ' + ((res && res.error) || 'Unknown error');
      if (window.showToast) window.showToast(msg, true); else alert(msg);
      return;
    }

    state.pendingImportRawResult = res;
    state.pendingImportFilename = file.name;
    state.pendingImportSourceFile = file;

    var fields = getEffectiveAdminImportFields();
    var smartHeaderIdx = findBestHeaderRowForAdmin(res, fields);
    recomputeAdminImportMapping(smartHeaderIdx);

    var isPdf = /\.pdf$/i.test(file.name || '');
    if (!isPdf && (!state.pendingImport || !state.pendingImport.rows || !state.pendingImport.rows.length)) {
      var msg = 'No data rows found in file.';
      if (window.showToast) window.showToast(msg, true); else alert(msg);
      return;
    }

    openImportConfirmModal();
  };

  window.openAgPdfVisualMapper = async function () {
    var file = state.pendingImportSourceFile;
    if (!file || !window.PdfTableMapper || typeof window.PdfTableMapper.open !== 'function') return;
    var mapped = await window.PdfTableMapper.open(file);
    if (!mapped || !mapped.ok) return;
    state.pendingImportRawResult = mapped;
    var fields = getEffectiveAdminImportFields();
    var smartHeaderIdx = findBestHeaderRowForAdmin(mapped, fields);
    recomputeAdminImportMapping(smartHeaderIdx);
    refreshAgImportStartRowDropdown();
    if (window.showToast) {
      window.showToast(t('pdfMapperAppliedToast', 'Table markers applied. Review the extracted preview below.'));
    }
  };

  function refreshAgImportStartRowDropdown() {
    var rawRes = state.pendingImportRawResult;
    var rowWrap = document.getElementById('agImportStartRowWrap');
    var rowSelect = document.getElementById('agImportStartRowSelect');
    if (rowWrap && rowSelect && rawRes && rawRes.rawRows && rawRes.rawRows.length > 1) {
      rowWrap.style.display = 'block';
      rowSelect.innerHTML = '';
      var maxOptions = Math.min(rawRes.rawRows.length, 25);
      for (var i = 0; i < maxOptions; i++) {
        var rowArr = rawRes.rawRows[i] || [];
        var previewStr = rowArr.filter(function (c) { return c && String(c).trim(); }).slice(0, 5).join(' | ');
        if (!previewStr) previewStr = '(Empty row)';
        if (previewStr.length > 55) previewStr = previewStr.substring(0, 52) + '...';

        var opt = document.createElement('option');
        opt.value = String(i);
        var isH = (i === rawRes.headerRowIdx);
        opt.textContent = 'Row ' + (i + 1) + (isH ? ' (' + t('importRowHeaderTag', 'Header Row') + ')' : '') + ': ' + previewStr;
        if (isH) opt.selected = true;
        rowSelect.appendChild(opt);
      }
    } else if (rowWrap) {
      rowWrap.style.display = 'none';
    }
  }

  function getEffectiveAdminImportFields() {
    var base = (window.IMPORT_MODULE_ADMIN_GROUPS && Array.isArray(window.IMPORT_MODULE_ADMIN_GROUPS.fields))
      ? window.IMPORT_MODULE_ADMIN_GROUPS.fields.slice()
      : [];
    var seen = {};
    base.forEach(function (f) { seen[f.key] = true; });
    var cols = (state.config && Array.isArray(state.config.columns)) ? state.config.columns : [];
    var isFr = isFrench();
    cols.forEach(function (c) {
      if (!c || !c.key || seen[c.key]) return;
      if (c.key === 'student' || c.key === 'age' || c.type === 'readonly' || c.type === 'student') return;
      seen[c.key] = true;
      var aliases = [String(c.key).toLowerCase()];
      if (c.name) aliases.push(String(c.name).toLowerCase());
      if (c.nameFr) aliases.push(String(c.nameFr).toLowerCase());
      base.push({
        key: c.key,
        label: isFr ? (c.nameFr || c.name || c.key) : (c.name || c.nameFr || c.key),
        type: c.type === 'sen' ? 'boolean' : 'string',
        autoMatch: aliases
      });
    });
    var infs = (state.config && Array.isArray(state.config.infractions)) ? state.config.infractions : [];
    infs.forEach(function (inf) {
      if (!inf || !inf.key || seen[inf.key]) return;
      seen[inf.key] = true;
      var aliases = [String(inf.key).toLowerCase()];
      if (inf.name) aliases.push(String(inf.name).toLowerCase());
      if (inf.nameFr) aliases.push(String(inf.nameFr).toLowerCase());
      base.push({
        key: inf.key,
        label: isFr ? (inf.nameFr || inf.name || inf.key) : (inf.name || inf.nameFr || inf.key),
        type: 'number',
        autoMatch: aliases
      });
    });
    return base;
  }

  function renderAgImportMappingTable(res, colMap, fields, aiMatchedKeys) {
    var wrap = document.getElementById('agImportMappingTableWrap');
    var tbody = document.getElementById('agImportMappingTbody');
    var countEl = document.getElementById('agImportMappingCount');
    if (!wrap || !tbody) return;
    var headers = (res && Array.isArray(res.headers)) ? res.headers : [];
    if (!headers.length || !fields.length) {
      wrap.style.display = 'none';
      return;
    }
    wrap.style.display = 'block';
    tbody.innerHTML = '';
    var matchedCount = 0;
    fields.forEach(function (f) {
      var curIdx = colMap[f.key];
      var isMatched = curIdx !== null && curIdx !== undefined;
      if (isMatched) matchedCount++;
      var isAi = aiMatchedKeys && aiMatchedKeys[f.key];
      var tr = document.createElement('tr');
      tr.style.borderBottom = '1px solid #e2e8f0';

      var tdField = document.createElement('td');
      tdField.style.padding = '5px 10px';
      tdField.style.fontWeight = isMatched ? '700' : '500';
      var fLabel = f.label || (f.i18nKey ? t(f.i18nKey, f.key) : f.key);
      tdField.textContent = fLabel;
      if (isAi) {
        var badge = document.createElement('span');
        badge.className = 'iai-badge';
        badge.textContent = t('importAiMatchedBadge', 'AI');
        tdField.appendChild(badge);
      }

      var tdSel = document.createElement('td');
      tdSel.style.padding = '4px 10px';
      var sel = document.createElement('select');
      sel.className = 'ag-select' + (isAi ? ' ai-matched' : '');
      sel.style.cssText = 'width:100%; padding:3px 6px; font-size:0.76rem;' + (isMatched && !isAi ? ' background:#eef8f2; border-color:#6abf8e;' : '');
      var skipOpt = document.createElement('option');
      skipOpt.value = '-1';
      skipOpt.textContent = t('importStep3Skip', '(skip)');
      sel.appendChild(skipOpt);
      headers.forEach(function (h, i) {
        var opt = document.createElement('option');
        opt.value = String(i);
        opt.textContent = h || ('Col ' + (i + 1));
        sel.appendChild(opt);
      });
      sel.value = isMatched ? String(curIdx) : '-1';
      sel.addEventListener('change', function () {
        var v = sel.value === '-1' ? null : parseInt(sel.value, 10);
        colMap[f.key] = v;
        if (state.pendingImport) {
          state.pendingImport.colMap = colMap;
          state.pendingImport.rows = ImportUtils.applyMapping(res.rows, res.headers, colMap, fields);
        }
        renderAgImportMappingTable(res, colMap, fields, aiMatchedKeys);
      });
      tdSel.appendChild(sel);
      tr.appendChild(tdField);
      tr.appendChild(tdSel);
      tbody.appendChild(tr);
    });
    if (countEl) {
      countEl.textContent = matchedCount + ' / ' + fields.length + ' ' + (isFrench() ? 'associées' : 'mapped');
    }
  }

  function recomputeAdminImportMapping(headerIdx, overrideMap, aiMatchedKeys) {
    if (!state.pendingImportRawResult) return;
    ImportUtils.setStartRow(state.pendingImportRawResult, headerIdx);
    var res = state.pendingImportRawResult;

    var fields = getEffectiveAdminImportFields();
    var mapping = overrideMap || ImportUtils.autoDetectMapping(res.headers, fields);
    var mapped = ImportUtils.applyMapping(res.rows, res.headers, mapping, fields);

    state.pendingImport = {
      rows: mapped,
      filename: state.pendingImportFilename,
      headerRowIdx: res.headerRowIdx,
      rawResult: res,
      colMap: mapping,
      fields: fields
    };

    var count = mapped.length;
    var matchedStudents = 0;
    mapped.forEach(function (row, idx) {
      if (matchStudentForImport(row, idx)) matchedStudents++;
    });
    var banner = document.getElementById('agImportSummaryBanner');
    if (banner) {
      banner.textContent = (isFrench() ? 'Fichier analysé : ' : 'Parsed file: ') + (state.pendingImportFilename || '') +
        ' (' + count + (isFrench() ? ' lignes, ' : ' rows, ') +
        matchedStudents + (isFrench() ? ' élèves reconnus)' : ' matched in roster)');
    }
    renderAgImportMappingTable(res, mapping, fields, aiMatchedKeys);
  }

  window.onAgImportStartRowChange = function (val) {
    var idx = parseInt(val, 10);
    if (isNaN(idx)) return;
    recomputeAdminImportMapping(idx);
  };

  function openImportConfirmModal() {
    var modal = document.getElementById('agImportConfirmModal');
    if (!modal) return;

    var count = (state.pendingImport && state.pendingImport.rows && state.pendingImport.rows.length) || 0;
    var matchedCount = 0;
    if (state.pendingImport && Array.isArray(state.pendingImport.rows)) {
      state.pendingImport.rows.forEach(function (row, idx) {
        if (matchStudentForImport(row, idx)) matchedCount++;
      });
    }
    var banner = document.getElementById('agImportSummaryBanner');
    if (banner) {
      banner.textContent = (isFrench() ? 'Fichier analysé : ' : 'Parsed file: ') + (state.pendingImport.filename || '') +
        ' (' + count + (isFrench() ? ' lignes, ' : ' rows, ') +
        matchedCount + (isFrench() ? ' élèves reconnus)' : ' matched in roster)');
    }

    // Show Visual PDF Table Mapper bar when source file is a PDF
    var pdfMapperBar = document.getElementById('agPdfVisualMapperBar');
    if (pdfMapperBar) {
      var isPdfFile = !!(state.pendingImportSourceFile && /\.pdf$/i.test(state.pendingImportSourceFile.name || ''));
      pdfMapperBar.classList.toggle('visible', isPdfFile);
    }

    // Populate start row dropdown if multiple raw rows exist
    refreshAgImportStartRowDropdown();

    var pSelect = document.getElementById('agImportPeriodSelect');
    if (pSelect) {
      var isFr = isFrench();
      var periods = (state.config && state.config.periods) || [];
      var html = '';
      periods.forEach(function (p, idx) {
        var pName = isFr ? (p.nameFr || p.name) : p.name;
        html += '<option value="' + escapeHtml(p.id) + '"' + (idx === 0 ? ' selected' : '') + '>' + escapeHtml(pName) + '</option>';
      });
      html += '<option value="new_period">' + (isFr ? '+ Nouvelle période...' : '+ New Period...') + '</option>';
      pSelect.innerHTML = html;
    }

    // Set dates from first period
    var periods = (state.config && state.config.periods) || [];
    var firstP = periods[0] || {};
    var startInp = document.getElementById('agImportStartDate');
    var endInp = document.getElementById('agImportEndDate');
    if (startInp) startInp.value = firstP.startDate || '';
    if (endInp) endInp.value = firstP.endDate || '';

    modal.classList.add('active');
  }

  window.closeImportConfirmModal = function () {
    var modal = document.getElementById('agImportConfirmModal');
    if (modal) modal.classList.remove('active');
    state.pendingImport = null;
    state.pendingImportRawResult = null;
    state.pendingImportFilename = null;
  };

  window.onImportPeriodSelectChange = function (val) {
    if (val === 'new_period') {
      var startInp = document.getElementById('agImportStartDate');
      var endInp = document.getElementById('agImportEndDate');
      if (startInp) startInp.value = '';
      if (endInp) endInp.value = '';
    } else {
      var p = (state.config && state.config.periods && state.config.periods.find(function (item) { return item.id === val; }));
      if (p) {
        var startInp = document.getElementById('agImportStartDate');
        var endInp = document.getElementById('agImportEndDate');
        if (startInp) startInp.value = p.startDate || '';
        if (endInp) endInp.value = p.endDate || '';
      }
    }
  };

  window.executeConfirmedImport = function () {
    if (!state.pendingImport || !state.pendingImport.rows) {
      window.closeImportConfirmModal();
      return;
    }

    var modeEl = document.querySelector('input[name="agImportMode"]:checked');
    var mode = modeEl ? modeEl.value : 'add'; // 'add' or 'overwrite'

    var pSelect = document.getElementById('agImportPeriodSelect');
    var periodId = pSelect ? pSelect.value : 'p1';
    var startInp = document.getElementById('agImportStartDate');
    var endInp = document.getElementById('agImportEndDate');
    var startDate = startInp ? startInp.value : '';
    var endDate = endInp ? endInp.value : '';

    if (periodId === 'new_period') {
      periodId = 'p_' + Date.now().toString(36);
      state.config.periods = state.config.periods || [];
      state.config.periods.push({
        id: periodId,
        name: 'Period ' + (state.config.periods.length + 1),
        nameFr: 'Période ' + (state.config.periods.length + 1),
        startDate: startDate,
        endDate: endDate
      });
      populatePeriodSelector();
    }

    var mapped = state.pendingImport.rows;
    var colMap = state.pendingImport.colMap || {};
    var hasColMap = Object.keys(colMap).length > 0;
    var updatedCount = 0;

    var baseInfKeys = ['lates', 'missingHomework', 'missingMaterial', 'disruptive', 'dismissals', 'unexcusedAbsence'];
    var cfgInfs = (state.config && Array.isArray(state.config.infractions)) ? state.config.infractions : [];
    var allInfKeys = baseInfKeys.slice();
    cfgInfs.forEach(function (inf) {
      if (inf && inf.key && allInfKeys.indexOf(inf.key) === -1) allInfKeys.push(inf.key);
    });

    var mappedFieldKeys = hasColMap
      ? Object.keys(colMap).filter(function (k) { return colMap[k] !== null && colMap[k] !== undefined; })
      : null;

    var stdFields = ['gender', 'regime', 'exitPermission', 'studentNumber', 'adminClass', 'guardian1Name', 'guardian1Phone', 'guardian1Email', 'address', 'emergencyContact', 'medicalNotes', 'senDetails'];

    mapped.forEach(function (row, rowIdx) {
      var match = matchStudentForImport(row, rowIdx);
      if (!match) {
        // Only actual existing students must be updated; do not add new students
        return;
      }

      if (row.dob) {
        match.dob = row.dob;
        match.age = calculateAge(row.dob);
      }
      stdFields.forEach(function (fk) {
        if (row[fk] !== undefined && row[fk] !== '') {
          match[fk] = row[fk];
        }
      });
      if (row.sen) match.sen = true;

      // Save any dynamic custom column values from state.config.columns
      var customCols = (state.config && Array.isArray(state.config.columns)) ? state.config.columns : [];
      customCols.forEach(function (col) {
        if (!col || !col.key) return;
        if (allInfKeys.indexOf(col.key) !== -1 || stdFields.indexOf(col.key) !== -1) return;
        if (col.key === 'student' || col.key === 'age' || col.key === 'dob' || col.key === 'sen') return;
        if (row[col.key] !== undefined && row[col.key] !== '') {
          match[col.key] = row[col.key];
        }
      });

      match.periods = match.periods || {};
      match.periods[periodId] = match.periods[periodId] || { infractions: {}, startDate: startDate, endDate: endDate };
      var targetInf = match.periods[periodId].infractions || {};

      allInfKeys.forEach(function (k) {
        var isPresent = mappedFieldKeys
          ? mappedFieldKeys.indexOf(k) !== -1
          : (row[k] !== undefined && row[k] !== '');
        if (!isPresent) return;
        var val = parseInt(row[k], 10) || 0;
        if (mode === 'add') {
          targetInf[k] = (parseInt(targetInf[k], 10) || 0) + val;
        } else {
          targetInf[k] = val;
        }
      });
      match.periods[periodId].infractions = targetInf;
      match.periods[periodId].startDate = startDate;
      match.periods[periodId].endDate = endDate;
      match.infractions = getStudentPeriodInfractions(match, 'all');
      match.points = calculateDisciplinePoints(match.infractions);
      match.sanction = determineSanctionTier(match.points);

      state.adminData.students = state.adminData.students || {};
      var persisted = state.adminData.students[match.uuid] || {};
      persisted.periods = match.periods;
      persisted.infractions = match.infractions;
      if (row.dob) { persisted.dob = match.dob; persisted.age = match.age; }
      stdFields.forEach(function (fk) {
        if (match[fk] !== undefined) persisted[fk] = match[fk];
      });
      if (match.sen !== undefined) persisted.sen = match.sen;
      customCols.forEach(function (col) {
        if (col && col.key && match[col.key] !== undefined && col.key !== 'student' && col.key !== 'age') {
          persisted[col.key] = match[col.key];
        }
      });
      state.adminData.students[match.uuid] = persisted;

      updatedCount++;
    });

    window.closeImportConfirmModal();
    renderTable();
    autoSave();
    if (window.showToast) {
      if (updatedCount > 0) {
        window.showToast(isFrench() ? (updatedCount + ' élève(s) mis à jour avec succès') : ('Updated ' + updatedCount + ' student(s) successfully'));
      } else {
        window.showToast(isFrench() ? 'Aucun élève correspondant trouvé dans la liste.' : 'No matching students found in roster to update.', true);
      }
    }
  };

  // ── Settings Modal & Rules Config ──
  var activeSettingsTab = 'tabs';

  window.openSettingsModal = function () {
    state.tempConfig = JSON.parse(JSON.stringify(state.config));
    window.switchSettingsTab(activeSettingsTab || 'tabs');
    var modal = document.getElementById('agSettingsModal');
    if (modal) modal.classList.add('active');
  };

  window.closeSettingsModal = function () {
    var modal = document.getElementById('agSettingsModal');
    if (modal) modal.classList.remove('active');
  };

  window.switchSettingsTab = function (tab) {
    activeSettingsTab = tab || 'tabs';
    var tabBtns = {
      tabs: document.getElementById('tabBtnCfgTabs'),
      columns: document.getElementById('tabBtnCfgColumns'),
      sanctions: document.getElementById('tabBtnCfgSanctions'),
      periods: document.getElementById('tabBtnCfgPeriods')
    };
    Object.keys(tabBtns).forEach(function (k) {
      if (tabBtns[k]) tabBtns[k].classList.toggle('active', k === activeSettingsTab);
    });

    document.querySelectorAll('.cfg-tab-pane').forEach(function (pane) {
      pane.style.display = 'none';
    });

    if (activeSettingsTab === 'tabs') {
      var p = document.getElementById('cfgTabContentTabs');
      if (p) p.style.display = 'block';
      renderSettingsTabs();
    } else if (activeSettingsTab === 'columns') {
      var p = document.getElementById('cfgTabContentColumns');
      if (p) p.style.display = 'block';
      renderSettingsColumns();
    } else if (activeSettingsTab === 'sanctions') {
      var p = document.getElementById('cfgTabContentSanctions');
      if (p) p.style.display = 'block';
      renderSettingsSanctions();
    } else if (activeSettingsTab === 'periods') {
      var p = document.getElementById('cfgTabContentPeriods');
      if (p) p.style.display = 'block';
      renderSettingsPeriods();
    }
  };

  // ── Tab 1: View Tabs Manager ──
  function renderSettingsTabs() {
    var tbody = document.getElementById('cfgTabsBody');
    if (!tbody) return;
    var list = (state.tempConfig && state.tempConfig.tabs) || [];
    var html = '';
    list.forEach(function (t, idx) {
      html += '<tr>';
      html += '<td><input type="text" class="ag-input" style="width:70px; text-align:center;" value="' + escapeHtml(t.icon || 'table') + '" onchange="window.updateTempTab(' + idx + ', \'icon\', this.value)"></td>';
      html += '<td><input type="text" class="ag-input" style="width:110px; font-weight:800;" value="' + escapeHtml(t.id || '') + '" onchange="window.updateTempTab(' + idx + ', \'id\', this.value)"></td>';
      html += '<td><input type="text" class="ag-input" style="width:100%; font-weight:700;" value="' + escapeHtml(t.name || '') + '" onchange="window.updateTempTab(' + idx + ', \'name\', this.value)"></td>';
      html += '<td><input type="text" class="ag-input" style="width:100%; font-weight:700;" value="' + escapeHtml(t.nameFr || '') + '" onchange="window.updateTempTab(' + idx + ', \'nameFr\', this.value)"></td>';
      html += '<td style="text-align:center;"><button type="button" class="btn btn-secondary" style="padding:2px 6px; color:#b91c1c;" onclick="window.removeSettingTab(' + idx + ')"><img src="../assets/icons/delete.svg" class="btn-icon" alt="" /></button></td>';
      html += '</tr>';
    });
    tbody.innerHTML = html;
  }

  window.updateTempTab = function (idx, field, val) {
    if (state.tempConfig && state.tempConfig.tabs && state.tempConfig.tabs[idx]) {
      state.tempConfig.tabs[idx][field] = val;
    }
  };

  window.addSettingTab = function () {
    state.tempConfig = state.tempConfig || {};
    state.tempConfig.tabs = state.tempConfig.tabs || [];
    var num = state.tempConfig.tabs.length + 1;
    state.tempConfig.tabs.push({
      id: 'tab_' + num,
      name: 'Custom Tab ' + num,
      nameFr: 'Onglet ' + num,
      icon: 'table'
    });
    renderSettingsTabs();
  };

  window.removeSettingTab = function (idx) {
    if (state.tempConfig && state.tempConfig.tabs) {
      state.tempConfig.tabs.splice(idx, 1);
      renderSettingsTabs();
    }
  };

  // ── Tab 2: Spreadsheet Columns & Infractions Manager ──
  function renderSettingsColumns() {
    var tbody = document.getElementById('cfgColumnsBody');
    if (!tbody) return;
    var list = (state.tempConfig && state.tempConfig.columns) || [];
    var tabs = (state.tempConfig && state.tempConfig.tabs) || [];
    var isFr = isFrench();
    var html = '';

    list.forEach(function (col, idx) {
      var currentTab = col.tab || 'all';
      var currentType = col.type || 'text';
      var isInfraction = currentType === 'infraction';
      var currentIcon = col.icon || (isInfraction ? 'note' : (currentType === 'sen' ? 'award' : 'table'));
      var colWeight = col.weight != null && !isNaN(parseFloat(col.weight)) ? parseFloat(col.weight) : (isInfraction ? 1 : 0);

      html += '<tr data-col-idx="' + idx + '">';
      html += '<td class="cfg-drag-handle" title="' + (isFr ? 'Glisser pour réordonner les colonnes' : 'Drag to reorder columns') + '">⠿</td>';
      html += '<td style="text-align:center;"><input type="checkbox" style="width:18px; height:18px; cursor:pointer;" ' + (col.visible !== false ? 'checked' : '') + ' onchange="window.toggleTempColumn(' + idx + ', this.checked)"></td>';
      html += '<td><input type="text" class="ag-input" style="width:55px; text-align:center;" value="' + escapeHtml(currentIcon) + '" placeholder="icon" onchange="window.updateTempColumn(' + idx + ', \'icon\', this.value)"></td>';
      html += '<td><input type="text" class="ag-input" style="width:100px; font-weight:800;" value="' + escapeHtml(col.key || '') + '" onchange="window.updateTempColumn(' + idx + ', \'key\', this.value)"></td>';
      html += '<td><input type="text" class="ag-input" style="width:100%; font-weight:700;" value="' + escapeHtml(col.name || '') + '" onchange="window.updateTempColumn(' + idx + ', \'name\', this.value)"></td>';
      html += '<td><input type="text" class="ag-input" style="width:100%; font-weight:700;" value="' + escapeHtml(col.nameFr || '') + '" onchange="window.updateTempColumn(' + idx + ', \'nameFr\', this.value)"></td>';
      html += '<td><input type="text" class="ag-input" style="width:100%; font-size:0.8rem;" placeholder="Tooltip explanation on hover..." value="' + escapeHtml(col.description || col.desc || (isFr ? (col.descriptionFr || col.descFr) : '') || '') + '" onchange="window.updateTempColumn(' + idx + ', \'description\', this.value)"></td>';

      // Tab selector
      html += '<td><select class="ag-select" style="width:100%; font-weight:700;" onchange="window.updateTempColumn(' + idx + ', \'tab\', this.value)">';
      html += '<option value="all"' + (currentTab === 'all' ? ' selected' : '') + '>' + (isFr ? 'Tous les onglets' : 'All Tabs') + '</option>';
      tabs.forEach(function (t) {
        var tTitle = isFr ? (t.nameFr || t.name) : t.name;
        html += '<option value="' + escapeHtml(t.id) + '"' + (currentTab === t.id ? ' selected' : '') + '>' + escapeHtml(tTitle) + '</option>';
      });
      html += '</select></td>';

      // Column Type selector
      html += '<td><select class="ag-select" style="width:100%; font-weight:700;" onchange="window.onColumnTypeChange(' + idx + ', this.value)">' +
        '<option value="text"' + (currentType === 'text' ? ' selected' : '') + '>Text / Editable</option>' +
        '<option value="readonly"' + (currentType === 'readonly' ? ' selected' : '') + '>Read-only</option>' +
        '<option value="student"' + (currentType === 'student' ? ' selected' : '') + '>Student Name</option>' +
        '<option value="sen"' + (currentType === 'sen' ? ' selected' : '') + '>Accommodations (SEN / PAP)</option>' +
        '<option value="infraction"' + (currentType === 'infraction' ? ' selected' : '') + '>Infraction Counter</option>' +
        '<option value="points"' + (currentType === 'points' ? ' selected' : '') + '>Discipline Points</option>' +
        '<option value="sanction"' + (currentType === 'sanction' ? ' selected' : '') + '>Sanction Badge</option>' +
        '<option value="actionsHistory"' + (currentType === 'actionsHistory' ? ' selected' : '') + '>Follow-up Log</option>' +
        '<option value="manage"' + (currentType === 'manage' ? ' selected' : '') + '>Log Action Button</option>' +
        '</select></td>';

      // Points weight (for infraction columns)
      if (isInfraction) {
        html += '<td style="text-align:center;"><input type="number" class="ag-input" style="width:65px; text-align:center;" min="0" max="50" step="0.5" value="' + colWeight + '" onchange="var val = parseFloat(this.value); window.updateTempColumn(' + idx + ', \'weight\', isNaN(val) ? 0 : val)"></td>';
      } else {
        html += '<td style="text-align:center; color:#94a3b8; font-weight:bold;">—</td>';
      }

      html += '<td style="text-align:center;"><button type="button" class="btn btn-secondary" style="padding:2px 6px; color:#b91c1c;" onclick="window.removeSettingColumn(' + idx + ')"><img src="../assets/icons/delete.svg" class="btn-icon" alt="" /></button></td>';
      html += '</tr>';
    });
    tbody.innerHTML = html;
    attachColumnDragEvents(tbody);
  }

  function attachColumnDragEvents(tbody) {
    var rows = tbody.querySelectorAll('tr[data-col-idx]');
    var dragSrcIdx = null;

    rows.forEach(function (row) {
      var handle = row.querySelector('.cfg-drag-handle');

      if (handle) {
        handle.addEventListener('mousedown', function () {
          row.setAttribute('draggable', 'true');
        });
        handle.addEventListener('mouseup', function () {
          row.setAttribute('draggable', 'false');
        });
      }

      row.querySelectorAll('input, select, button').forEach(function (el) {
        el.setAttribute('draggable', 'false');
        el.addEventListener('mousedown', function () {
          row.setAttribute('draggable', 'false');
        });
      });

      row.addEventListener('dragstart', function (e) {
        dragSrcIdx = parseInt(row.getAttribute('data-col-idx'), 10);
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', String(dragSrcIdx));
        setTimeout(function () { row.classList.add('dragging'); }, 0);
      });

      row.addEventListener('dragend', function () {
        row.removeAttribute('draggable');
        rows.forEach(function (r) {
          r.classList.remove('dragging', 'drag-over-top', 'drag-over-bottom');
        });
      });

      row.addEventListener('dragover', function (e) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        var targetIdx = parseInt(row.getAttribute('data-col-idx'), 10);
        if (targetIdx === dragSrcIdx) {
          row.classList.remove('drag-over-top', 'drag-over-bottom');
          return;
        }

        var rect = row.getBoundingClientRect();
        var relY = e.clientY - rect.top;
        if (relY < rect.height / 2) {
          row.classList.add('drag-over-top');
          row.classList.remove('drag-over-bottom');
        } else {
          row.classList.add('drag-over-bottom');
          row.classList.remove('drag-over-top');
        }
      });

      row.addEventListener('dragleave', function () {
        row.classList.remove('drag-over-top', 'drag-over-bottom');
      });

      row.addEventListener('drop', function (e) {
        e.preventDefault();
        var fromIdx = parseInt(e.dataTransfer.getData('text/plain'), 10);
        var toIdx = parseInt(row.getAttribute('data-col-idx'), 10);

        var rect = row.getBoundingClientRect();
        var relY = e.clientY - rect.top;
        var insertAfter = relY >= rect.height / 2;

        if (isNaN(fromIdx) || isNaN(toIdx)) return;

        var list = state.tempConfig && state.tempConfig.columns;
        if (!list || fromIdx < 0 || fromIdx >= list.length || toIdx < 0 || toIdx >= list.length) return;

        var item = list.splice(fromIdx, 1)[0];
        var targetPos = toIdx;
        if (fromIdx < toIdx) {
          targetPos = insertAfter ? toIdx : (toIdx - 1);
        } else {
          targetPos = insertAfter ? (toIdx + 1) : toIdx;
        }
        if (targetPos < 0) targetPos = 0;
        if (targetPos > list.length) targetPos = list.length;

        list.splice(targetPos, 0, item);
        renderSettingsColumns();
      });
    });
  }

  window.onColumnTypeChange = function (idx, newType) {
    if (state.tempConfig && state.tempConfig.columns && state.tempConfig.columns[idx]) {
      state.tempConfig.columns[idx].type = newType;
      if (newType === 'infraction') {
        if (state.tempConfig.columns[idx].weight == null) {
          state.tempConfig.columns[idx].weight = 1;
        }
        if (!state.tempConfig.columns[idx].icon || state.tempConfig.columns[idx].icon === 'table') {
          state.tempConfig.columns[idx].icon = 'note';
        }
      } else if (newType === 'sen') {
        if (!state.tempConfig.columns[idx].icon || state.tempConfig.columns[idx].icon === 'table') {
          state.tempConfig.columns[idx].icon = 'award';
        }
        if (state.tempConfig.columns[idx].tab === 'all') {
          state.tempConfig.columns[idx].tab = 'accommodations';
        }
      }
      renderSettingsColumns();
    }
  };

  window.toggleTempColumn = function (idx, isChecked) {
    if (state.tempConfig && state.tempConfig.columns && state.tempConfig.columns[idx]) {
      state.tempConfig.columns[idx].visible = isChecked;
    }
  };

  window.updateTempColumn = function (idx, field, val) {
    if (state.tempConfig && state.tempConfig.columns && state.tempConfig.columns[idx]) {
      state.tempConfig.columns[idx][field] = val;
    }
  };

  window.addSettingColumn = function () {
    state.tempConfig = state.tempConfig || {};
    state.tempConfig.columns = state.tempConfig.columns || [];
    var id = 'col_' + Date.now().toString(36);
    state.tempConfig.columns.push({
      key: id,
      name: 'New Column',
      nameFr: 'Nouvelle colonne',
      description: 'Custom column description',
      descriptionFr: 'Description de la colonne personnalisée',
      tab: 'all',
      type: 'text',
      icon: 'table',
      visible: true
    });
    renderSettingsColumns();
  };

  window.addSettingInfractionColumn = function () {
    state.tempConfig = state.tempConfig || {};
    state.tempConfig.columns = state.tempConfig.columns || [];
    var count = state.tempConfig.columns.filter(function (c) { return c.type === 'infraction'; }).length + 1;
    var id = 'infraction_' + count;
    state.tempConfig.columns.push({
      key: id,
      name: 'New Infraction ' + count,
      nameFr: 'Nouvelle infraction ' + count,
      description: 'Infraction counter (1 point)',
      descriptionFr: 'Compteur d\'infraction (1 point)',
      tab: 'discipline',
      type: 'infraction',
      weight: 1,
      icon: 'note',
      visible: true
    });
    renderSettingsColumns();
  };

  window.addSettingAccommodationColumn = function () {
    state.tempConfig = state.tempConfig || {};
    state.tempConfig.columns = state.tempConfig.columns || [];
    var count = state.tempConfig.columns.filter(function (c) { return c.type === 'sen' || c.tab === 'accommodations'; }).length + 1;
    var id = 'sen_' + count;
    state.tempConfig.columns.push({
      key: id,
      name: 'Accommodation Plan ' + count,
      nameFr: 'Aménagement Plan ' + count,
      description: 'Special Educational Needs / Accommodation notes',
      descriptionFr: 'Notes d\'aménagements pédagogiques (PAP/PAI/PPRE)',
      tab: 'accommodations',
      type: 'sen',
      icon: 'award',
      visible: true
    });
    renderSettingsColumns();
  };

  window.removeSettingColumn = function (idx) {
    if (state.tempConfig && state.tempConfig.columns) {
      state.tempConfig.columns.splice(idx, 1);
      renderSettingsColumns();
    }
  };

  window.toggleAllColumns = function (show) {
    if (state.tempConfig && state.tempConfig.columns) {
      state.tempConfig.columns.forEach(function (col) {
        col.visible = show;
      });
      renderSettingsColumns();
    }
  };

  // ── Tab 6: Periods & Terms Manager ──
  function renderSettingsPeriods() {
    var tbody = document.getElementById('cfgPeriodsBody');
    if (!tbody) return;
    var list = (state.tempConfig && state.tempConfig.periods) || [];
    var isFr = isFrench();
    var html = '';
    list.forEach(function (p, idx) {
      var pAtts = getPeriodAttachments(p.id);
      var attCount = pAtts.length;

      html += '<tr>';
      html += '<td><input type="text" class="ag-input" style="width:90px; font-weight:800;" value="' + escapeHtml(p.id || '') + '" onchange="window.updateTempPeriod(' + idx + ', \'id\', this.value)"></td>';
      html += '<td><input type="text" class="ag-input" style="width:100%; font-weight:700;" value="' + escapeHtml(p.name || '') + '" onchange="window.updateTempPeriod(' + idx + ', \'name\', this.value)"></td>';
      html += '<td><input type="text" class="ag-input" style="width:100%; font-weight:700;" value="' + escapeHtml(p.nameFr || '') + '" onchange="window.updateTempPeriod(' + idx + ', \'nameFr\', this.value)"></td>';
      html += '<td><input type="date" class="ag-input" style="width:130px; text-align:center;" value="' + escapeHtml(p.startDate || '') + '" onchange="window.updateTempPeriod(' + idx + ', \'startDate\', this.value)"></td>';
      html += '<td><input type="date" class="ag-input" style="width:130px; text-align:center;" value="' + escapeHtml(p.endDate || '') + '" onchange="window.updateTempPeriod(' + idx + ', \'endDate\', this.value)"></td>';

      // Attached PDFs column
      html += '<td style="text-align:center;"><div style="display:flex; align-items:center; justify-content:center; gap:6px;">';
      if (attCount > 0) {
        html += '<button type="button" class="badge" style="background:#fee2e2; color:#991b1b; cursor:pointer;" onclick="window.openPeriodAttachmentsModal(\'' + escapeHtml(p.id) + '\')" title="' + attCount + ' PDF(s)">' + svgIcon('file-text') + ' ' + attCount + '</button>';
      } else {
        html += '<span style="color:#94a3b8; font-size:0.75rem;">—</span>';
      }
      html += '<button type="button" class="btn btn-secondary" style="padding:2px 6px; font-size:0.72rem;" onclick="window.attachPdfToPeriod(\'' + escapeHtml(p.id) + '\')" title="' + (isFr ? 'Joindre un PDF' : 'Attach PDF') + '">' + svgIcon('plus') + '</button>';
      html += '<button type="button" class="btn btn-secondary" style="padding:2px 6px; font-size:0.72rem;" onclick="window.openPeriodLinksModal(\'' + escapeHtml(p.id) + '\')" title="' + (isFr ? 'Liens & Tags' : 'Links & Tags') + '">' + svgIcon('links') + '</button>';
      html += '</div></td>';

      html += '<td style="text-align:center;"><button type="button" class="btn btn-secondary" style="padding:2px 6px; color:#b91c1c;" onclick="window.removeSettingPeriod(' + idx + ')"><img src="../assets/icons/delete.svg" class="btn-icon" alt="" /></button></td>';
      html += '</tr>';
    });
    tbody.innerHTML = html;
  }

  window.updateTempPeriod = function (idx, field, val) {
    if (state.tempConfig && state.tempConfig.periods && state.tempConfig.periods[idx]) {
      state.tempConfig.periods[idx][field] = val;
    }
  };

  window.addSettingPeriod = function () {
    state.tempConfig = state.tempConfig || {};
    state.tempConfig.periods = state.tempConfig.periods || [];
    var num = state.tempConfig.periods.length + 1;
    var now = new Date();
    var y1 = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
    var y2 = y1 + 1;
    state.tempConfig.periods.push({
      id: 'p' + num,
      name: 'Period ' + num,
      nameFr: 'Période ' + num,
      startDate: y1 + '-09-01',
      endDate: y2 + '-06-30'
    });
    renderSettingsPeriods();
  };

  window.removeSettingPeriod = function (idx) {
    if (state.tempConfig && state.tempConfig.periods) {
      state.tempConfig.periods.splice(idx, 1);
      renderSettingsPeriods();
    }
  };

  window.generatePeriodsPreset = function (type, customCount) {
    state.tempConfig = state.tempConfig || {};
    var now = new Date();
    var y1 = now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
    var y2 = y1 + 1;

    if (type === 'trimesters') {
      state.tempConfig.periods = [
        { id: 't1', name: 'Trimestre 1 (T1)', nameFr: 'Trimestre 1 (T1)', startDate: y1 + '-09-01', endDate: y1 + '-11-30' },
        { id: 't2', name: 'Trimestre 2 (T2)', nameFr: 'Trimestre 2 (T2)', startDate: y1 + '-12-01', endDate: y2 + '-02-28' },
        { id: 't3', name: 'Trimestre 3 (T3)', nameFr: 'Trimestre 3 (T3)', startDate: y2 + '-03-01', endDate: y2 + '-06-30' }
      ];
    } else if (type === 'semesters') {
      state.tempConfig.periods = [
        { id: 's1', name: 'Semester 1 (S1)', nameFr: 'Semestre 1 (S1)', startDate: y1 + '-09-01', endDate: y2 + '-01-31' },
        { id: 's2', name: 'Semester 2 (S2)', nameFr: 'Semestre 2 (S2)', startDate: y2 + '-02-01', endDate: y2 + '-06-30' }
      ];
    } else if (type === 'custom') {
      var cnt = parseInt(customCount, 10);
      if (isNaN(cnt) || cnt < 1) cnt = 4;
      if (cnt > 20) cnt = 20;
      var generated = [];
      for (var i = 1; i <= cnt; i++) {
        generated.push({
          id: 'p' + i,
          name: 'Period ' + i + ' (P' + i + ')',
          nameFr: 'Période ' + i + ' (P' + i + ')',
          startDate: '',
          endDate: ''
        });
      }
      state.tempConfig.periods = generated;
    }
    renderSettingsPeriods();
  };

  window.updateStudentCustomField = function (uuid, key, val) {
    var student = state.students.find(function (s) { return s.uuid === uuid; });
    if (!student) return;
    student.customFields = student.customFields || {};
    student.customFields[key] = (val || '').trim();

    state.adminData.students = state.adminData.students || {};
    state.adminData.students[uuid] = state.adminData.students[uuid] || {};
    state.adminData.students[uuid].customFields = student.customFields;

    autoSave();
  };

  function renderSettingsInfractions() {
    var tbody = document.getElementById('cfgInfractionsBody');
    if (!tbody) return;
    var list = (state.tempConfig && state.tempConfig.infractions) || [];
    var html = '';
    list.forEach(function (inf, idx) {
      html += '<tr>';
      html += '<td><input type="text" class="ag-input" style="width:60px; text-align:center;" value="' + escapeHtml(inf.icon || 'note') + '" onchange="window.updateTempInfraction(' + idx + ', \'icon\', this.value)"></td>';
      html += '<td><input type="text" class="ag-input" style="width:120px;" value="' + escapeHtml(inf.key || '') + '" onchange="window.updateTempInfraction(' + idx + ', \'key\', this.value)"></td>';
      html += '<td><input type="text" class="ag-input" style="width:100%;" value="' + escapeHtml(inf.name || '') + '" onchange="window.updateTempInfraction(' + idx + ', \'name\', this.value)"></td>';
      var infWeight = inf.weight != null && !isNaN(parseFloat(inf.weight)) ? parseFloat(inf.weight) : 1;
      html += '<td><input type="number" class="ag-input" style="width:70px; text-align:center;" min="0" max="50" step="0.5" value="' + infWeight + '" onchange="var val = parseFloat(this.value); window.updateTempInfraction(' + idx + ', \'weight\', isNaN(val) ? 0 : val)"></td>';
      html += '<td style="text-align:center;"><button type="button" class="btn btn-secondary" style="padding:2px 6px; color:#b91c1c;" onclick="window.removeSettingInfraction(' + idx + ')"><img src="../assets/icons/delete.svg" class="btn-icon" alt="" /></button></td>';
      html += '</tr>';
    });
    tbody.innerHTML = html;
  }

  window.updateTempInfraction = function (idx, field, val) {
    if (state.tempConfig && state.tempConfig.infractions && state.tempConfig.infractions[idx]) {
      state.tempConfig.infractions[idx][field] = val;
    }
  };

  window.addSettingInfraction = function () {
    state.tempConfig = state.tempConfig || {};
    state.tempConfig.infractions = state.tempConfig.infractions || [];
    var newKey = 'infraction_' + (state.tempConfig.infractions.length + 1);
    state.tempConfig.infractions.push({
      key: newKey,
      name: 'New Infraction',
      nameFr: 'Nouvelle infraction',
      weight: 1,
      icon: 'note'
    });
    renderSettingsInfractions();
  };

  window.removeSettingInfraction = function (idx) {
    if (state.tempConfig && state.tempConfig.infractions) {
      state.tempConfig.infractions.splice(idx, 1);
      renderSettingsInfractions();
    }
  };

  // ── Period Chips Popup for Sanction Scope ──
  state.activeEditingSanctionIdx = null;
  state.tempSelectedPeriodScope = 'all';

  window.openPeriodChipsModal = function (idx) {
    state.activeEditingSanctionIdx = idx;
    var sanc = (state.tempConfig && state.tempConfig.sanctionTiers && state.tempConfig.sanctionTiers[idx]) || {};
    var rawScope = sanc.periodScope || 'all';

    if (rawScope === 'all' || rawScope === 'any_period') {
      state.tempSelectedPeriodScope = rawScope;
    } else {
      var arr = Array.isArray(rawScope) ? rawScope : String(rawScope).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      state.tempSelectedPeriodScope = arr;
    }

    renderPeriodChipsModalContent();
    var modal = document.getElementById('agPeriodChipsModal');
    if (modal) modal.classList.add('active');
  };

  window.closePeriodChipsModal = function () {
    var modal = document.getElementById('agPeriodChipsModal');
    if (modal) modal.classList.remove('active');
    state.activeEditingSanctionIdx = null;
  };

  function renderPeriodChipsModalContent() {
    var isFr = isFrench();
    var periods = (state.tempConfig && state.tempConfig.periods) || [];
    var wholeYearBtn = document.getElementById('chipPresetWholeYear');
    var eachPeriodBtn = document.getElementById('chipPresetEachPeriod');

    var isAll = state.tempSelectedPeriodScope === 'all';
    var isAny = state.tempSelectedPeriodScope === 'any_period';

    if (wholeYearBtn) wholeYearBtn.classList.toggle('active', isAll);
    if (eachPeriodBtn) eachPeriodBtn.classList.toggle('active', isAny);

    var container = document.getElementById('agPeriodChipsContainer');
    if (!container) return;

    if (!periods.length) {
      container.innerHTML = '<span style="font-size:0.8rem; color:#94a3b8;">' + (isFr ? 'Aucune période configurée dans l\'onglet Périodes.' : 'No periods configured in Periods tab.') + '</span>';
      return;
    }

    var html = '';
    var activeArr = Array.isArray(state.tempSelectedPeriodScope) ? state.tempSelectedPeriodScope : [];

    periods.forEach(function (p) {
      var pName = isFr ? (p.nameFr || p.name) : p.name;
      var isChipActive = activeArr.indexOf(p.id) !== -1;

      html += '<button type="button" class="ag-period-chip' + (isChipActive ? ' active' : '') + '" onclick="window.togglePeriodChip(\'' + escapeHtml(p.id) + '\')">';
      html += (isChipActive ? svgIcon('check') : '') + ' <span>' + escapeHtml(p.id.toUpperCase() + ': ' + pName) + '</span>';
      html += '</button>';
    });

    container.innerHTML = html;
  }

  window.selectPeriodChipPreset = function (preset) {
    state.tempSelectedPeriodScope = preset;
    renderPeriodChipsModalContent();
  };

  window.togglePeriodChip = function (pid) {
    if (state.tempSelectedPeriodScope === 'all' || state.tempSelectedPeriodScope === 'any_period') {
      state.tempSelectedPeriodScope = [pid];
    } else {
      var arr = Array.isArray(state.tempSelectedPeriodScope) ? state.tempSelectedPeriodScope.slice() : [];
      var pos = arr.indexOf(pid);
      if (pos !== -1) {
        arr.splice(pos, 1);
        if (arr.length === 0) {
          state.tempSelectedPeriodScope = 'all';
        } else {
          state.tempSelectedPeriodScope = arr;
        }
      } else {
        arr.push(pid);
        state.tempSelectedPeriodScope = arr;
      }
    }
    renderPeriodChipsModalContent();
  };

  window.applyPeriodChipsSelection = function () {
    if (state.activeEditingSanctionIdx != null && state.tempConfig && state.tempConfig.sanctionTiers && state.tempConfig.sanctionTiers[state.activeEditingSanctionIdx]) {
      var finalScope = 'all';
      if (state.tempSelectedPeriodScope === 'all' || state.tempSelectedPeriodScope === 'any_period') {
        finalScope = state.tempSelectedPeriodScope;
      } else if (Array.isArray(state.tempSelectedPeriodScope)) {
        finalScope = state.tempSelectedPeriodScope.length ? state.tempSelectedPeriodScope.join(',') : 'all';
      }
      state.tempConfig.sanctionTiers[state.activeEditingSanctionIdx].periodScope = finalScope;
    }
    window.closePeriodChipsModal();
    renderSettingsSanctions();
  };

  function renderSettingsSanctions() {
    var tbody = document.getElementById('cfgSanctionsBody');
    if (!tbody) return;
    var list = (state.tempConfig && state.tempConfig.sanctionTiers) || [];
    var periods = (state.tempConfig && state.tempConfig.periods) || [];
    var isFr = isFrench();
    var html = '';
    list.forEach(function (sanc, idx) {
      var currentScope = sanc.periodScope || 'all';

      // Scope Badge trigger
      var scopeDisplay = '';
      if (currentScope === 'all') {
        scopeDisplay = '<span class="badge" style="background:#fef08a; color:#000;">' + (isFr ? 'Toute l\'année' : 'Whole Year') + '</span>';
      } else if (currentScope === 'any_period') {
        scopeDisplay = '<span class="badge" style="background:#e0f2fe; color:#000;">' + (isFr ? 'Chaque période' : 'Each Period') + '</span>';
      } else {
        var parts = String(currentScope).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
        scopeDisplay = parts.map(function (pid) {
          var pObj = periods.find(function (p) { return p.id === pid; });
          var lbl = pObj ? (isFr ? (pObj.nameFr || pObj.name) : pObj.name) : pid.toUpperCase();
          return '<span class="badge" style="background:#dcfce7; color:#000;">' + escapeHtml(lbl) + '</span>';
        }).join(' ');
      }

      html += '<tr>';
      html += '<td><input type="number" class="ag-input" style="width:65px; text-align:center;" min="1" max="999" value="' + (sanc.minPoints || 0) + '" onchange="window.updateTempSanction(' + idx + ', \'minPoints\', parseInt(this.value,10)||0)"></td>';
      html += '<td><input type="number" class="ag-input" style="width:65px; text-align:center;" min="1" max="999" value="' + (sanc.maxPoints || 999) + '" onchange="window.updateTempSanction(' + idx + ', \'maxPoints\', parseInt(this.value,10)||999)"></td>';
      
      // Period Scope Trigger Button
      html += '<td><button type="button" class="ag-scope-trigger" style="width:100%; justify-content:space-between;" onclick="window.openPeriodChipsModal(' + idx + ')">' +
        '<span>' + scopeDisplay + '</span>' +
        '<span style="font-size:0.7rem; color:#475569; margin-left:4px; display:inline-flex; align-items:center;">' + svgIcon('edit-word') + '</span>' +
        '</button></td>';

      html += '<td><input type="text" class="ag-input" style="width:100%; font-weight:700;" value="' + escapeHtml(sanc.name || '') + '" onchange="window.updateTempSanction(' + idx + ', \'name\', this.value)"></td>';
      html += '<td><input type="text" class="ag-input" style="width:100%; font-weight:700;" value="' + escapeHtml(sanc.nameFr || '') + '" onchange="window.updateTempSanction(' + idx + ', \'nameFr\', this.value)"></td>';
      html += '<td><select class="ag-select" style="width:100%;" onchange="window.updateTempSanction(' + idx + ', \'badgeClass\', this.value)">' +
        '<option value="badge-tier1"' + (sanc.badgeClass==='badge-tier1'?' selected':'') + '>Yellow (Tier 1)</option>' +
        '<option value="badge-tier2"' + (sanc.badgeClass==='badge-tier2'?' selected':'') + '>Orange (Tier 2)</option>' +
        '<option value="badge-tier3"' + (sanc.badgeClass==='badge-tier3'?' selected':'') + '>Red-Orange (Tier 3)</option>' +
        '<option value="badge-tier4"' + (sanc.badgeClass==='badge-tier4'?' selected':'') + '>Red (Tier 4)</option>' +
        '</select></td>';
      html += '<td style="text-align:center;"><button type="button" class="btn btn-secondary" style="padding:2px 6px; color:#b91c1c;" onclick="window.removeSettingSanction(' + idx + ')"><img src="../assets/icons/delete.svg" class="btn-icon" alt="" /></button></td>';
      html += '</tr>';
    });
    tbody.innerHTML = html;
  }

  window.updateTempSanction = function (idx, field, val) {
    if (state.tempConfig && state.tempConfig.sanctionTiers && state.tempConfig.sanctionTiers[idx]) {
      state.tempConfig.sanctionTiers[idx][field] = val;
    }
  };

  window.addSettingSanction = function () {
    state.tempConfig = state.tempConfig || {};
    state.tempConfig.sanctionTiers = state.tempConfig.sanctionTiers || [];
    var last = state.tempConfig.sanctionTiers[state.tempConfig.sanctionTiers.length - 1];
    var min = last ? (last.maxPoints + 1) : 3;
    state.tempConfig.sanctionTiers.push({
      id: 'tier_' + Date.now(),
      minPoints: min,
      maxPoints: min + 3,
      periodScope: 'all',
      name: 'New Sanction Action',
      nameFr: 'Nouvelle mesure',
      icon: 'error',
      badgeClass: 'badge-tier2'
    });
    renderSettingsSanctions();
  };

  window.removeSettingSanction = function (idx) {
    if (state.tempConfig && state.tempConfig.sanctionTiers) {
      state.tempConfig.sanctionTiers.splice(idx, 1);
      renderSettingsSanctions();
    }
  };



  window.saveSettings = async function () {
    if (state.tempConfig) {
      syncInfractionsFromColumns(state.tempConfig);
      state.config = JSON.parse(JSON.stringify(state.tempConfig));
      window.ADMIN_GROUPS_CONFIG = JSON.parse(JSON.stringify(state.tempConfig));
    }

    // Save to localStorage as immediate safeguard
    try {
      localStorage.setItem('cmt-admin-groups-config', JSON.stringify(state.config));
    } catch (e) {}

    // Save to user/admin-groups-config.json
    try {
      if (window.Desktop && Desktop.isElectron() && typeof Desktop.saveJson === 'function') {
        await Desktop.saveJson('user', 'admin-groups-config.json', state.config);
      }
    } catch (e) {
      console.warn('Failed to save config file:', e);
    }

    // Recalculate discipline points and sanctions across all loaded students
    state.students.forEach(function (s) {
      s.points = calculateDisciplinePoints(s.infractions);
      s.sanction = determineSanctionTier(s.points);
    });

    populatePeriodSelector();
    renderPeriodChips();
    renderMainTabs();
    renderTable();
    closeSettingsModal();
    if (window.showToast) window.showToast(t('agSettingsSaved', 'Settings and rules saved successfully.'));
  };

  window.resetSettingsToDefault = function () {
    var defs = window.ADMIN_GROUPS_DEFAULTS || {};
    state.tempConfig = {
      acronyms: defs.acronyms ? JSON.parse(JSON.stringify(defs.acronyms)) : [],
      infractions: defs.infractions ? JSON.parse(JSON.stringify(defs.infractions)) : [],
      sanctionTiers: defs.sanctionTiers ? JSON.parse(JSON.stringify(defs.sanctionTiers)) : [],
      actionTypes: defs.actionTypes ? JSON.parse(JSON.stringify(defs.actionTypes)) : [],
      tabs: defs.tabs ? JSON.parse(JSON.stringify(defs.tabs)) : [],
      columns: defs.columns ? JSON.parse(JSON.stringify(defs.columns)) : [],
      periods: defs.periods ? JSON.parse(JSON.stringify(defs.periods)) : []
    };
    window.switchSettingsTab(activeSettingsTab);
    if (window.showToast) window.showToast(t('agSettingsReset', 'Reset to factory defaults in editor. Click Save Settings to apply.'));
  };

  // Helper: SVG Icon renderer
  function svgIcon(name) {
    if (!name) return '';
    return '<img src="../assets/icons/' + escapeHtml(name) + '.svg" class="btn-icon" alt="" onerror="this.style.display=\'none\'" />';
  }

  // ── AI Processing Handlers for Administrative Groups Import (gated by `aiImportStudio`) ──
  window.openAgAiExtract = function () {
    if (!window.ImportAiUI || !window.ImportAI || !window.ImportAI.isAvailable()) return;
    var fields = getEffectiveAdminImportFields();
    window.ImportAiUI.openExtractModal({
      fields: fields,
      onExtracted: function (res) {
        state.pendingImportRawResult = {
          ok: true,
          headers: res.headers,
          rows: res.rows,
          rawRows: res.rawRows,
          headerRowIdx: 0
        };
        state.pendingImportFilename = 'ai-extracted-students.txt';
        recomputeAdminImportMapping(0);
        openImportConfirmModal();
      }
    });
  };

  window.runAgAiSmartMap = async function () {
    if (!state.pendingImportRawResult || !window.ImportAI || !window.ImportAI.isAvailable()) return;
    var fields = getEffectiveAdminImportFields();
    var btn = document.getElementById('btnAgAiSmartMap');
    if (btn) btn.disabled = true;
    try {
      var raw = state.pendingImportRawResult;
      var res = await window.ImportAI.detectHeaderAndMap(raw.rawRows || [raw.headers].concat(raw.rows), raw.headers, fields);
      if (!res || !res.ok) {
        if (window.showToast && res && res.error) window.showToast(res.error, true);
        return;
      }
      ImportUtils.setStartRow(raw, res.headerRowIdx);
      var colMap = ImportUtils.autoDetectMapping(raw.headers, fields);
      var aiMap = res.mapping || {};
      var aiMatchedKeys = {};
      var count = 0;
      Object.keys(aiMap).forEach(function (fk) {
        colMap[fk] = aiMap[fk].colIndex;
        aiMatchedKeys[fk] = true;
        count++;
      });
      recomputeAdminImportMapping(res.headerRowIdx, colMap, aiMatchedKeys);
      var rowSelect = document.getElementById('agImportStartRowSelect');
      if (rowSelect) rowSelect.value = String(res.headerRowIdx);
      if (window.showToast) {
        window.showToast(t('agAiMappedToast', 'AI remapped student columns ({count} field(s)).').replace('{count}', String(count)));
      }
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  window.runAgAiCleanEnrich = function () {
    if (!state.pendingImport || !Array.isArray(state.pendingImport.rows) || !state.pendingImport.rows.length) return;
    if (!window.ImportAiUI || !window.ImportAI || !window.ImportAI.isAvailable()) return;
    var fields = getEffectiveAdminImportFields();
    window.ImportAiUI.openCleanEnrichModal({
      rows: state.pendingImport.rows,
      fields: fields,
      onApply: function (changes) {
        changes.forEach(function (ch) {
          if (state.pendingImport && state.pendingImport.rows[ch.rowIdx]) {
            state.pendingImport.rows[ch.rowIdx][ch.fieldKey] = ch.after;
          }
        });
      }
    });
  };

  window.runAgAiDuplicateCheck = async function () {
    if (!state.pendingImport || !Array.isArray(state.pendingImport.rows) || !state.pendingImport.rows.length) return;
    if (!window.ImportAI || !window.ImportAI.isAvailable() || !window.ImportAiUI) return;
    var existingList = Object.keys(state.students || {}).map(function (id) { return state.students[id]; });
    if (!existingList.length && Array.isArray(state.roster)) existingList = state.roster;
    var btn = document.getElementById('btnAgAiDuplicateCheck');
    if (btn) btn.disabled = true;
    try {
      var res = await window.ImportAI.adviseConflicts(state.pendingImport.rows, existingList);
      if (!res || !res.ok) {
        if (window.showToast && res && res.error) window.showToast(res.error, true);
        return;
      }
      window.ImportAiUI.openConflictAdviceModal({
        suggestions: res.suggestions || [],
        onApply: function (accepted) {
          state.pendingImport.aiDuplicateDecisions = {};
          accepted.forEach(function (item) {
            state.pendingImport.aiDuplicateDecisions[item.incomingIdx] = item;
          });
        }
      });
    } finally {
      if (btn) btn.disabled = false;
    }
  };

  function escapeHtml(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

})();
