/* ═══════════════════════════════════════════════════════════════════════════
   General Config — Cross-Tool Data Health Check
   Audits master roster, core configs, grades, planner, Board sessions
   (mindmaps/ & legacy constellations/), class plans, administrative groups,
   participation logs, schedules & oral marking, and links-registry.json.
   ═══════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var _lastScanIssues = [];
  var _lastScanStats = null;
  var _activeCategory = 'all';

  function _tr(key, fallback) {
    if (window.i18n && typeof window.i18n.t === 'function') {
      var val = window.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback;
  }

  function _trFmt(key, params, fallback) {
    if (window.i18n && typeof window.i18n.tFmt === 'function') {
      var val = window.i18n.tFmt(key, params);
      if (val && val !== key) return val;
    }
    var out = fallback;
    if (params && typeof params === 'object') {
      Object.keys(params).forEach(function (k) {
        out = out.replace(new RegExp('\\{' + k + '\\}', 'g'), String(params[k]));
      });
    }
    return out;
  }

  function _extractJsonPayload(txt, varNames) {
    var clean = String(txt || '').replace(/^\uFEFF/, '');
    var trimmed = clean.trim();
    if (!trimmed) return null;
    if (trimmed.charAt(0) === '{' || trimmed.charAt(0) === '[') return trimmed;
    var names = Array.isArray(varNames) ? varNames : [];
    for (var i = 0; i < names.length; i++) {
      var v = names[i];
      var re = new RegExp('(?:^|\\n)\\s*(?:window\\.|globalThis\\.|var\\s+|let\\s+|const\\s+)?' + v + '\\s*=\\s*([\\[{])');
      var m = re.exec(clean);
      if (m) {
        var startIdx = m.index + m[0].length - 1;
        var openCh = m[1];
        var closeCh = openCh === '{' ? '}' : ']';
        var depth = 0;
        var inStr = false;
        var strCh = '';
        var esc = false;
        for (var j = startIdx; j < clean.length; j++) {
          var ch = clean.charAt(j);
          if (inStr) {
            if (esc) { esc = false; }
            else if (ch === '\\') { esc = true; }
            else if (ch === strCh) { inStr = false; }
            continue;
          }
          if (ch === '"' || ch === "'") { inStr = true; strCh = ch; continue; }
          if (ch === openCh) depth++;
          else if (ch === closeCh) {
            depth--;
            if (depth === 0) return clean.slice(startIdx, j + 1);
          }
        }
      }
    }
    return null;
  }

  function _parseJsOrJson(txt, varNames) {
    if (!txt || typeof txt !== 'string') return null;
    var payload = _extractJsonPayload(txt, varNames);
    if (!payload) return null;
    try {
      return JSON.parse(payload);
    } catch (_) {
      return null;
    }
  }

  function _detectJsGlobalPrefix(txt, varNames) {
    if (!txt || typeof txt !== 'string') return null;
    var trimmed = txt.trim();
    if (trimmed.charAt(0) === '{' || trimmed.charAt(0) === '[') return null;
    for (var i = 0; i < varNames.length; i++) {
      var v = varNames[i];
      var re = new RegExp('(?:window\\.|var\\s+|let\\s+|const\\s+)?' + v + '\\s*=');
      if (re.test(txt)) {
        return 'window.' + v + ' = ';
      }
    }
    return null;
  }

  async function _readUserFile(rel) {
    try {
      if (window.Desktop && typeof window.Desktop.readText === 'function') {
        var r = await window.Desktop.readText('user', rel);
        if (r && r.ok && typeof r.content === 'string') return { exists: true, content: r.content };
      } else if (window.electronApi && typeof window.electronApi.readFile === 'function') {
        var r2 = await window.electronApi.readFile({ target: 'user', filename: rel, encoding: 'utf8' });
        if (r2 && r2.ok && typeof r2.content === 'string') return { exists: true, content: r2.content };
      }
    } catch (_) {}
    return { exists: false, content: '' };
  }

  async function _listUserDir(dir, recursive) {
    try {
      var opts = { recursive: !!recursive };
      var r = null;
      if (window.Desktop && typeof window.Desktop.listByPath === 'function') {
        r = await window.Desktop.listByPath('user', dir, opts);
      } else if (window.electronApi && typeof window.electronApi.listByPath === 'function') {
        r = await window.electronApi.listByPath({ target: 'user', relativePath: dir, recursive: !!recursive });
      }
      if (Array.isArray(r)) return r;
      if (r && Array.isArray(r.files)) return r.files;
      if (r && Array.isArray(r.entries)) return r.entries;
    } catch (_) {}
    return [];
  }

  function _isElectron() {
    return !!(window.Desktop && typeof window.Desktop.isElectron === 'function' && window.Desktop.isElectron());
  }

  async function _saveUserJsonOrJs(relPath, data, jsPrefix) {
    if (!_isElectron()) throw new Error('Desktop API unavailable');
    if (jsPrefix) {
      var content = jsPrefix + JSON.stringify(data, null, 2) + ';\n';
      return window.Desktop.saveText('user', relPath, content);
    }
    return window.Desktop.saveJson('user', relPath, data);
  }

  async function _deleteUserRelPath(relPath) {
    if (!_isElectron()) throw new Error('Desktop API unavailable');
    if (typeof window.Desktop.deleteByPath === 'function') {
      return window.Desktop.deleteByPath('user', relPath);
    }
    return window.Desktop.deleteFile('user', relPath);
  }

  function _entryRelPath(entry, baseDir) {
    if (typeof entry === 'string') return (baseDir ? baseDir + '/' : '') + entry.replace(/\\/g, '/');
    if (!entry) return '';
    var rel = entry.relativePath || entry.path || entry.filename || entry.name || '';
    rel = String(rel).replace(/\\/g, '/').replace(/^\/+/, '');
    if (baseDir && rel && !rel.startsWith(baseDir + '/')) {
      return baseDir + '/' + rel;
    }
    return rel;
  }

  function _entryFileName(rel) {
    var parts = String(rel || '').split('/');
    return parts[parts.length - 1] || '';
  }

  function _isDataExt(name) {
    return /\.(json|js)$/i.test(String(name || ''));
  }

  function _toast(msg, isErr) {
    if (typeof window.showToast === 'function') {
      window.showToast(msg, !!isErr);
    }
  }

  function _makeBtn(iconName, label, cls, onClick) {
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'gc-health-btn' + (cls ? ' ' + cls : '');
    if (iconName) {
      var img = document.createElement('img');
      img.src = '../assets/icons/' + iconName;
      img.className = 'btn-icon';
      img.alt = '';
      btn.appendChild(img);
    }
    var span = document.createElement('span');
    span.textContent = label;
    btn.appendChild(span);
    btn.addEventListener('click', onClick);
    return btn;
  }

  var CATEGORY_META = {
    roster: { labelKey: 'gcHealthCatRoster', fallback: 'Master Roster', icon: 'group-editor.svg' },
    config: { labelKey: 'gcHealthCatConfig', fallback: 'Core Configs', icon: 'gear.svg' },
    grade: { labelKey: 'gcHealthCatGrade', fallback: 'Grade Sheet', icon: 'grade-sheet.svg' },
    planner: { labelKey: 'gcHealthCatPlanner', fallback: 'Planner', icon: 'planner.svg' },
    board: { labelKey: 'gcHealthCatBoard', fallback: 'Board Sessions', icon: 'board.svg' },
    classplan: { labelKey: 'gcHealthCatClassPlan', fallback: 'Class Plan', icon: 'class-plan.svg' },
    admingroups: { labelKey: 'gcHealthCatAdminGroups', fallback: 'Admin Groups', icon: 'admin-groups.svg' },
    participation: { labelKey: 'gcHealthCatParticipation', fallback: 'Participation', icon: 'people-group.svg' },
    schedule: { labelKey: 'gcHealthCatSchedule', fallback: 'Schedules & Oral', icon: 'schedule-maker.svg' },
    links: { labelKey: 'gcHealthCatLinks', fallback: 'Links Graph', icon: 'links.svg' }
  };

  function _extractClassesFromRoster(rosterParsed) {
    var classes = [];
    if (Array.isArray(rosterParsed)) {
      classes = rosterParsed;
    } else if (rosterParsed && typeof rosterParsed === 'object') {
      var cgObj = rosterParsed.classGroups || rosterParsed.groups || null;
      var cgMeta = rosterParsed.classGroupsMeta || {};
      if (Array.isArray(cgObj)) {
        classes = cgObj;
      } else if (cgObj && typeof cgObj === 'object') {
        Object.keys(cgObj).forEach(function (gName) {
          var meta = cgMeta[gName] || {};
          classes.push({
            id: meta.id || gName,
            name: gName,
            students: Array.isArray(cgObj[gName]) ? cgObj[gName] : []
          });
        });
      }
    }
    return classes;
  }

  function _collectStudentIdsFromGradeObj(gData, validStudentIds) {
    var missing = new Set();
    if (!gData || typeof gData !== 'object' || validStudentIds.size === 0) return [];
    var checkId = function (id) {
      if (!id || typeof id !== 'string') return;
      if (!validStudentIds.has(id)) missing.add(id);
    };
    if (Array.isArray(gData.students)) {
      gData.students.forEach(function (s) {
        if (s && s.id) checkId(String(s.id));
      });
    }
    if (gData.grades && typeof gData.grades === 'object' && !Array.isArray(gData.grades)) {
      Object.keys(gData.grades).forEach(function (k) {
        if (k && k.length >= 8 && /^[a-z0-9_-]+$/i.test(k) && k.indexOf('-') !== -1) {
          checkId(k);
        }
      });
    }
    return Array.from(missing);
  }

  function _extractClassPlanEntries(parsed) {
    if (Array.isArray(parsed)) return parsed;
    if (parsed && typeof parsed === 'object') {
      if (Array.isArray(parsed.plans)) return parsed.plans;
      return Object.keys(parsed).map(function (k) {
        var v = parsed[k];
        if (v && typeof v === 'object') {
          return Object.assign({ _planKey: k }, v);
        }
        return null;
      }).filter(Boolean);
    }
    return [];
  }

  function _pruneLinksUrn(linksData, urn) {
    if (!linksData || typeof linksData !== 'object' || !urn) return 0;
    var removed = 0;
    if (linksData.entities && Object.prototype.hasOwnProperty.call(linksData.entities, urn)) {
      delete linksData.entities[urn];
      removed++;
    }
    if (linksData.tags && typeof linksData.tags === 'object') {
      Object.keys(linksData.tags).forEach(function (tag) {
        if (!Array.isArray(linksData.tags[tag])) return;
        var before = linksData.tags[tag].length;
        linksData.tags[tag] = linksData.tags[tag].filter(function (u) { return u !== urn; });
        removed += (before - linksData.tags[tag].length);
      });
    }
    if (Array.isArray(linksData.edges)) {
      var beforeEdges = linksData.edges.length;
      linksData.edges = linksData.edges.filter(function (e) {
        return e && e.source !== urn && e.target !== urn;
      });
      removed += (beforeEdges - linksData.edges.length);
    }
    linksData.updatedAt = Date.now();
    return removed;
  }

  async function _applyRelink(iss, targetClass) {
    if (!iss || !targetClass) return;
    if (iss.kindType === 'grade' || iss.kindType === 'board' || iss.kindType === 'participation' || iss.kindType === 'schedule') {
      if (iss.fileData.classId !== undefined || iss.fileData.groupId === undefined) {
        iss.fileData.classId = targetClass.id;
      } else {
        iss.fileData.groupId = targetClass.id;
      }
      if (iss.fileData.className !== undefined) {
        iss.fileData.className = targetClass.name;
      }
      await _saveUserJsonOrJs(iss.fileRel, iss.fileData, iss.jsPrefix);
    } else if (iss.kindType === 'planner' && iss.entryRef) {
      iss.entryRef.classId = targetClass.id;
      if (iss.entryRef.className !== undefined) {
        iss.entryRef.className = targetClass.name;
      }
      await _saveUserJsonOrJs(iss.fileRel, iss.fileData, iss.jsPrefix || 'window.PLANNER_CONFIG = ');
    }
  }

  async function _applyUnlink(iss) {
    if (!iss) return;
    if (iss.kindType === 'planner' && iss.entryRef) {
      delete iss.entryRef.classId;
      await _saveUserJsonOrJs(iss.fileRel, iss.fileData, iss.jsPrefix || 'window.PLANNER_CONFIG = ');
    } else if ((iss.kindType === 'board' || iss.kindType === 'participation' || iss.kindType === 'schedule') && iss.fileData) {
      delete iss.fileData.classId;
      delete iss.fileData.groupId;
      await _saveUserJsonOrJs(iss.fileRel, iss.fileData, iss.jsPrefix);
    }
  }

  async function _removePlannerEntry(iss) {
    if (!iss || iss.kindType !== 'planner' || !Array.isArray(iss.entryList)) return;
    var idx = iss.entryList.indexOf(iss.entryRef);
    if (idx !== -1) {
      iss.entryList.splice(idx, 1);
      await _saveUserJsonOrJs(iss.fileRel, iss.fileData, iss.jsPrefix || 'window.PLANNER_CONFIG = ');
    }
  }

  function _renderResults(classes) {
    var summaryEl = document.getElementById('gcHealthSummary');
    var filtersEl = document.getElementById('gcHealthFilters');
    var resultsEl = document.getElementById('gcHealthResults');
    if (!summaryEl || !resultsEl) return;

    var issues = _lastScanIssues;
    var stats = _lastScanStats || {};
    var isElectron = _isElectron();

    var countMsg = issues.length === 0
      ? _tr('gcHealthAllGood', 'All checked files and cross-tool references are healthy.')
      : _trFmt('gcHealthIssuesFound', { count: issues.length }, issues.length + ' issue(s) found');

    var statsMsg = _trFmt(
      'gcHealthCheckedStats',
      stats,
      'Checked {classes} classes, {students} students, {gradeFiles} grade files, {plannerEntries} planner entries, {boardSessions} board sessions, {classPlans} class plans, {adminRecords} admin records, {participationFiles} participation files, {scheduleFiles} schedule/oral files, {linkEntities} linked items.'
    );

    summaryEl.style.display = 'flex';
    summaryEl.className = 'gc-health-summary ' + (issues.length === 0 ? 'is-ok' : 'is-warn');
    summaryEl.innerHTML = '';

    var summaryTextWrap = document.createElement('div');
    summaryTextWrap.className = 'gc-health-summary-text';
    var summaryTitle = document.createElement('div');
    summaryTitle.className = 'gc-health-summary-title';
    summaryTitle.textContent = countMsg;
    var summaryStats = document.createElement('div');
    summaryStats.className = 'gc-health-summary-stats';
    summaryStats.textContent = statsMsg;
    summaryTextWrap.appendChild(summaryTitle);
    summaryTextWrap.appendChild(summaryStats);
    summaryEl.appendChild(summaryTextWrap);

    var summaryActions = document.createElement('div');
    summaryActions.className = 'gc-health-summary-actions';

    var autoRelinkable = issues.filter(function (i) { return i.canRelink && i.relinkTarget; });
    if (autoRelinkable.length > 0 && isElectron) {
      summaryActions.appendChild(_makeBtn(
        'links.svg',
        _trFmt('gcHealthRelinkAll', { count: autoRelinkable.length }, 'Auto-Relink All (' + autoRelinkable.length + ')'),
        'primary',
        async function () {
          var ok = typeof window.showConfirm === 'function'
            ? await window.showConfirm(_trFmt('gcHealthRelinkAllConfirm', { count: autoRelinkable.length }, 'Automatically relink {count} issue(s) to their matching class names?'))
            : true;
          if (!ok) return;
          var fixed = 0;
          for (var i = 0; i < autoRelinkable.length; i++) {
            try {
              await _applyRelink(autoRelinkable[i], autoRelinkable[i].relinkTarget);
              fixed++;
            } catch (_) {}
          }
          _toast(_trFmt('gcHealthRelinkAllDone', { count: fixed }, 'Relinked ' + fixed + ' item(s).'));
          window.runGcDataHealthCheck();
        }
      ));
    }

    var prunableLinks = issues.filter(function (i) { return i.canPruneLink && i.linksData && i.orphanUrn; });
    if (prunableLinks.length > 0 && isElectron) {
      summaryActions.appendChild(_makeBtn(
        'trash.svg',
        _trFmt('gcHealthPruneAllLinks', { count: prunableLinks.length }, 'Prune Orphaned Links (' + prunableLinks.length + ')'),
        'danger',
        async function () {
          var ok = typeof window.showConfirm === 'function'
            ? await window.showConfirm(_trFmt('gcHealthPruneAllConfirm', { count: prunableLinks.length }, 'Remove {count} orphaned class/student link(s) from links-registry.json?'))
            : true;
          if (!ok) return;
          try {
            var linksData = prunableLinks[0].linksData;
            prunableLinks.forEach(function (item) {
              _pruneLinksUrn(linksData, item.orphanUrn);
            });
            await _saveUserJsonOrJs('links-registry.json', linksData, null);
            _toast(_trFmt('gcHealthPruneAllDone', { count: prunableLinks.length }, 'Removed ' + prunableLinks.length + ' orphaned link(s).'));
            window.runGcDataHealthCheck();
          } catch (err) {
            _toast(_tr('gcHealthActionFailed', 'Action failed:') + ' ' + ((err && err.message) || err), true);
          }
        }
      ));
    }

    if (window.Desktop && typeof window.Desktop.openTool === 'function') {
      summaryActions.appendChild(_makeBtn(
        'group-editor.svg',
        _tr('gcHealthOpenGroupEditor', 'Open Group Editor'),
        '',
        function () { window.Desktop.openTool('group-editor.html'); }
      ));
    }

    summaryActions.appendChild(_makeBtn(
      'refresh.svg',
      _tr('gcHealthRescan', 'Re-scan'),
      '',
      function () { window.runGcDataHealthCheck(); }
    ));

    summaryEl.appendChild(summaryActions);

    // Filter chips
    if (filtersEl) {
      if (issues.length === 0) {
        filtersEl.style.display = 'none';
        filtersEl.innerHTML = '';
      } else {
        var counts = {};
        issues.forEach(function (iss) {
          counts[iss.kindType] = (counts[iss.kindType] || 0) + 1;
        });
        if (_activeCategory !== 'all' && !counts[_activeCategory]) {
          _activeCategory = 'all';
        }
        filtersEl.style.display = 'flex';
        filtersEl.innerHTML = '';

        var makeChip = function (catKey, label, count) {
          var chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'gc-health-chip' + (_activeCategory === catKey ? ' active' : '');
          chip.textContent = label + ' (' + count + ')';
          chip.addEventListener('click', function () {
            _activeCategory = catKey;
            _renderResults(classes);
          });
          return chip;
        };

        filtersEl.appendChild(makeChip('all', _tr('gcHealthFilterAll', 'All'), issues.length));
        Object.keys(CATEGORY_META).forEach(function (catKey) {
          if (!counts[catKey]) return;
          var meta = CATEGORY_META[catKey];
          filtersEl.appendChild(makeChip(catKey, _tr(meta.labelKey, meta.fallback), counts[catKey]));
        });
      }
    }

    // Issue cards
    resultsEl.innerHTML = '';
    var visibleIssues = _activeCategory === 'all'
      ? issues
      : issues.filter(function (i) { return i.kindType === _activeCategory; });

    visibleIssues.forEach(function (iss) {
      var card = document.createElement('div');
      card.className = 'gc-health-card' + (iss.severity === 'error' ? ' is-error' : ' is-warn');

      var main = document.createElement('div');
      main.className = 'gc-health-card-main';

      var head = document.createElement('div');
      head.className = 'gc-health-card-head';
      var catMeta = CATEGORY_META[iss.kindType] || { icon: 'warning.svg', labelKey: '', fallback: iss.kindType };
      var badge = document.createElement('span');
      badge.className = 'gc-health-cat-badge';
      badge.textContent = _tr(catMeta.labelKey, catMeta.fallback);
      head.appendChild(badge);

      var title = document.createElement('span');
      title.className = 'gc-health-card-title';
      title.textContent = iss.kind + ' — ' + iss.source;
      head.appendChild(title);
      main.appendChild(head);

      var desc = document.createElement('div');
      desc.className = 'gc-health-card-desc';
      desc.textContent = iss.detail;
      main.appendChild(desc);

      if (isElectron && iss.canPickClass && classes.length > 0) {
        var relinkRow = document.createElement('div');
        relinkRow.className = 'gc-health-relink-row';

        var select = document.createElement('select');
        select.className = 'gc-health-select';
        var placeholderOpt = document.createElement('option');
        placeholderOpt.value = '';
        placeholderOpt.textContent = _tr('gcHealthSelectClass', 'Select class to relink...');
        select.appendChild(placeholderOpt);

        classes.forEach(function (cls) {
          if (!cls || !cls.id) return;
          var opt = document.createElement('option');
          opt.value = String(cls.id);
          opt.textContent = cls.name || String(cls.id);
          if (iss.relinkTarget && String(iss.relinkTarget.id) === String(cls.id)) {
            opt.selected = true;
          }
          select.appendChild(opt);
        });

        var applyBtn = _makeBtn('check.svg', _tr('gcHealthApply', 'Relink'), 'success', async function () {
          var chosenId = select.value;
          if (!chosenId) return;
          var targetCls = classes.find(function (c) { return c && String(c.id) === chosenId; });
          if (!targetCls) return;
          try {
            await _applyRelink(iss, targetCls);
            _toast(_tr('gcHealthRelinked', 'Relinked successfully.'));
            window.runGcDataHealthCheck();
          } catch (err) {
            _toast(_tr('gcHealthRelinkFailed', 'Relink failed:') + ' ' + ((err && err.message) || err), true);
          }
        });

        relinkRow.appendChild(select);
        relinkRow.appendChild(applyBtn);
        main.appendChild(relinkRow);
      }

      card.appendChild(main);

      var actions = document.createElement('div');
      actions.className = 'gc-health-card-actions';

      if (isElectron && iss.canRelink && iss.relinkTarget) {
        actions.appendChild(_makeBtn(
          'links.svg',
          _tr('gcHealthRelink', 'Relink') + ' -> ' + iss.relinkTarget.name,
          'primary',
          async function () {
            try {
              await _applyRelink(iss, iss.relinkTarget);
              _toast(_tr('gcHealthRelinked', 'Relinked successfully.'));
              window.runGcDataHealthCheck();
            } catch (err) {
              _toast(_tr('gcHealthRelinkFailed', 'Relink failed:') + ' ' + ((err && err.message) || err), true);
            }
          }
        ));
      }

      if (isElectron && iss.canPruneLink && iss.linksData && iss.orphanUrn) {
        actions.appendChild(_makeBtn(
          'trash.svg',
          _tr('gcHealthPruneLink', 'Prune Link'),
          'danger',
          async function () {
            try {
              _pruneLinksUrn(iss.linksData, iss.orphanUrn);
              await _saveUserJsonOrJs('links-registry.json', iss.linksData, null);
              _toast(_tr('gcHealthLinkPruned', 'Orphaned link removed.'));
              window.runGcDataHealthCheck();
            } catch (err) {
              _toast(_tr('gcHealthActionFailed', 'Action failed:') + ' ' + ((err && err.message) || err), true);
            }
          }
        ));
      }

      if (iss.toolPage && window.Desktop && typeof window.Desktop.openTool === 'function') {
        actions.appendChild(_makeBtn(
          catMeta.icon || 'external-link.svg',
          iss.toolLabel || iss.toolPage,
          '',
          function () { window.Desktop.openTool(iss.toolPage, iss.toolOpts || undefined); }
        ));
      }

      if (isElectron && iss.fileRel && typeof window.Desktop.openNative === 'function') {
        actions.appendChild(_makeBtn(
          'external-link.svg',
          _tr('gcHealthOpenFile', 'Open File'),
          '',
          async function () {
            var res = await window.Desktop.openNative('user', iss.fileRel);
            if (res && res.ok === false) {
              _toast(_tr('gcHealthActionFailed', 'Action failed:'), true);
            }
          }
        ));
      }

      if (isElectron && iss.fileRel && typeof window.Desktop.showInFolder === 'function') {
        actions.appendChild(_makeBtn(
          'folder-open.svg',
          _tr('gcHealthShowInFolder', 'Show in Folder'),
          '',
          function () { window.Desktop.showInFolder('user', iss.fileRel); }
        ));
      }

      if (isElectron && iss.canUnlink) {
        actions.appendChild(_makeBtn(
          'close.svg',
          _tr('gcHealthUnlink', 'Unlink Class'),
          '',
          async function () {
            try {
              await _applyUnlink(iss);
              _toast(_tr('gcHealthUnlinked', 'Class reference removed.'));
              window.runGcDataHealthCheck();
            } catch (err) {
              _toast(_tr('gcHealthActionFailed', 'Action failed:') + ' ' + ((err && err.message) || err), true);
            }
          }
        ));
      }

      if (isElectron && iss.canRemoveEntry) {
        actions.appendChild(_makeBtn(
          'trash.svg',
          _tr('gcHealthRemoveEntry', 'Remove Entry'),
          'danger',
          async function () {
            var ok = typeof window.showConfirm === 'function'
              ? await window.showConfirm(_tr('gcHealthRemoveEntryConfirm', 'Remove this orphaned entry from planner-config.js?'))
              : true;
            if (!ok) return;
            try {
              await _removePlannerEntry(iss);
              _toast(_tr('gcHealthEntryRemoved', 'Planner entry removed.'));
              window.runGcDataHealthCheck();
            } catch (err) {
              _toast(_tr('gcHealthActionFailed', 'Action failed:') + ' ' + ((err && err.message) || err), true);
            }
          }
        ));
      }

      if (isElectron && iss.canDelete && iss.fileRel) {
        actions.appendChild(_makeBtn(
          'trash.svg',
          _tr('gcHealthDeleteFile', 'Delete File'),
          'danger',
          async function () {
            var ok = typeof window.showConfirm === 'function'
              ? await window.showConfirm(_trFmt('gcHealthDeleteConfirm', { file: iss.fileRel }, 'Permanently delete "' + iss.fileRel + '"? This cannot be undone.'))
              : true;
            if (!ok) return;
            try {
              await _deleteUserRelPath(iss.fileRel);
              _toast(_tr('gcHealthDeleted', 'File deleted.'));
              window.runGcDataHealthCheck();
            } catch (err) {
              _toast(_tr('gcHealthActionFailed', 'Action failed:') + ' ' + ((err && err.message) || err), true);
            }
          }
        ));
      }

      card.appendChild(actions);
      resultsEl.appendChild(card);
    });
  }

  window.runGcDataHealthCheck = async function () {
    var summaryEl = document.getElementById('gcHealthSummary');
    var filtersEl = document.getElementById('gcHealthFilters');
    var resultsEl = document.getElementById('gcHealthResults');
    if (!summaryEl || !resultsEl) return;

    summaryEl.style.display = 'flex';
    summaryEl.className = 'gc-health-summary';
    summaryEl.innerHTML = '';
    var loadingSpan = document.createElement('span');
    loadingSpan.className = 'gc-health-summary-title';
    loadingSpan.textContent = _tr('gcHealthRunning', 'Scanning data files across tools...');
    summaryEl.appendChild(loadingSpan);
    if (filtersEl) { filtersEl.style.display = 'none'; filtersEl.innerHTML = ''; }
    resultsEl.innerHTML = '';

    var issues = [];
    var stats = {
      classes: 0,
      students: 0,
      gradeFiles: 0,
      plannerEntries: 0,
      boardSessions: 0,
      classPlans: 0,
      adminRecords: 0,
      participationFiles: 0,
      scheduleFiles: 0,
      linkEntities: 0
    };

    // ── 1. Master Roster (class-groups.js) ─────────────────────────────────
    var rosterRes = await _readUserFile('class-groups.js');
    var rosterParsed = _parseJsOrJson(rosterRes.content, ['CLASS_GROUPS_DATA', 'CLASS_GROUPS', 'classGroups']);
    var classes = _extractClassesFromRoster(rosterParsed);

    if (rosterRes.exists && rosterRes.content.trim() && !rosterParsed) {
      issues.push({
        source: 'class-groups.js',
        kindType: 'roster',
        severity: 'error',
        kind: _tr('gcHealthUnreadableFile', 'Unreadable File'),
        detail: _tr('gcHealthDetailUnreadable', 'Could not parse file contents as valid JSON or JS data.'),
        fileRel: 'class-groups.js',
        toolPage: 'group-editor.html',
        toolLabel: _tr('gcHealthOpenGroupEditor', 'Open Group Editor')
      });
    }

    var validClassIds = new Set();
    var validStudentIds = new Set();
    var seenClassIds = new Map();
    var seenStudentIds = new Map();
    var classByName = new Map();

    classes.forEach(function (c) {
      if (!c) return;
      stats.classes++;
      var cName = c.name || '';
      if (!c.id) {
        issues.push({
          source: 'class-groups.js',
          kindType: 'roster',
          severity: 'warn',
          kind: _tr('gcHealthMissingClassId', 'Class Missing UUID'),
          detail: _trFmt('gcHealthDetailMissingClassId', { name: cName || 'Unnamed' }, 'Class "{name}" has no persistent ID.'),
          fileRel: 'class-groups.js',
          toolPage: 'group-editor.html',
          toolLabel: _tr('gcHealthOpenGroupEditor', 'Open Group Editor')
        });
      } else {
        var cid = String(c.id);
        if (seenClassIds.has(cid)) {
          issues.push({
            source: 'class-groups.js',
            kindType: 'roster',
            severity: 'error',
            kind: _tr('gcHealthDuplicateClassId', 'Duplicate Class UUID'),
            detail: _trFmt('gcHealthDetailDuplicateId', { id: cid, a: seenClassIds.get(cid), b: cName || cid }, 'Class ID "{id}" is duplicated across "{a}" and "{b}".'),
            fileRel: 'class-groups.js',
            toolPage: 'group-editor.html',
            toolLabel: _tr('gcHealthOpenGroupEditor', 'Open Group Editor')
          });
        } else {
          seenClassIds.set(cid, cName || cid);
        }
        validClassIds.add(cid);
      }
      if (cName) classByName.set(String(cName).trim().toLowerCase(), c);

      if (Array.isArray(c.students)) {
        c.students.forEach(function (s) {
          if (!s) return;
          stats.students++;
          var sName = [s.firstName || s.prenom || '', s.lastName || s.nom || s.name || ''].filter(Boolean).join(' ').trim();
          if (!s.id) {
            issues.push({
              source: 'class-groups.js',
              kindType: 'roster',
              severity: 'warn',
              kind: _tr('gcHealthMissingStudentId', 'Student Missing UUID'),
              detail: _trFmt('gcHealthDetailMissingStudentId', { name: sName || 'Unnamed', cls: cName || '?' }, 'Student "{name}" in class "{cls}" has no persistent ID.'),
              fileRel: 'class-groups.js',
              toolPage: 'group-editor.html',
              toolLabel: _tr('gcHealthOpenGroupEditor', 'Open Group Editor')
            });
          } else {
            var sid = String(s.id);
            if (seenStudentIds.has(sid)) {
              issues.push({
                source: 'class-groups.js',
                kindType: 'roster',
                severity: 'error',
                kind: _tr('gcHealthDuplicateStudentId', 'Duplicate Student UUID'),
                detail: _trFmt('gcHealthDetailDuplicateStudentId', { id: sid, a: seenStudentIds.get(sid), b: sName || sid }, 'Student ID "{id}" is shared between "{a}" and "{b}".'),
                fileRel: 'class-groups.js',
                toolPage: 'group-editor.html',
                toolLabel: _tr('gcHealthOpenGroupEditor', 'Open Group Editor')
              });
            } else {
              seenStudentIds.set(sid, sName || sid);
            }
            validStudentIds.add(sid);
          }
        });
      }
    });

    // ── 2. Core Config Files Sanity ────────────────────────────────────────
    var coreConfigs = [
      { rel: 'config.js', vars: ['CLASS_MANAGEMENT_CONFIG', 'APP_CONFIG', 'CONFIG', 'GENERAL_CONFIG'] },
      { rel: 'launcher-config.json', vars: [] },
      { rel: 'export-config.json', vars: [] },
      { rel: 'bookmarks.json', vars: [] }
    ];
    for (var cc = 0; cc < coreConfigs.length; cc++) {
      var cfgDef = coreConfigs[cc];
      var cfgRes = await _readUserFile(cfgDef.rel);
      if (cfgRes.exists && cfgRes.content.trim()) {
        var cfgParsed = _parseJsOrJson(cfgRes.content, cfgDef.vars);
        if (!cfgParsed || typeof cfgParsed !== 'object') {
          issues.push({
            source: cfgDef.rel,
            kindType: 'config',
            severity: 'error',
            kind: _tr('gcHealthUnreadableFile', 'Unreadable File'),
            detail: _tr('gcHealthDetailUnreadable', 'Could not parse file contents as valid JSON or JS data.'),
            fileRel: cfgDef.rel
          });
        }
      }
    }

    // ── 3. Grade Sheet (user/grades/) ──────────────────────────────────────
    var gradeFiles = await _listUserDir('grades', false);
    for (var g = 0; g < gradeFiles.length; g++) {
      var gRel = _entryRelPath(gradeFiles[g], 'grades');
      var gName = _entryFileName(gRel);
      if (!gName || !_isDataExt(gName)) continue;
      stats.gradeFiles++;
      var gRes = await _readUserFile(gRel);
      var gData = _parseJsOrJson(gRes.content, ['GRADE_DATA', 'gradeData']);
      if (!gData || typeof gData !== 'object') {
        if (gRes.content && gRes.content.trim()) {
          issues.push({
            source: gRel,
            kindType: 'grade',
            severity: 'error',
            kind: _tr('gcHealthUnreadableFile', 'Unreadable File'),
            detail: _tr('gcHealthDetailUnreadable', 'Could not parse file contents as valid JSON or JS data.'),
            fileRel: gRel,
            toolPage: 'grade-sheet.html',
            toolLabel: _tr('gcHealthOpenTool_grade', 'Open Grade Sheet'),
            canDelete: true
          });
        }
        continue;
      }
      var cid = gData.classId || gData.groupId || '';
      if (cid && validClassIds.size > 0 && !validClassIds.has(String(cid))) {
        var matchCls = gData.className ? classByName.get(String(gData.className).trim().toLowerCase()) : null;
        var gPrefix = _detectJsGlobalPrefix(gRes.content, ['GRADE_DATA', 'gradeData']);
        var canWriteGrade = gName.endsWith('.json') || !!gPrefix;
        issues.push({
          source: gRel,
          kindType: 'grade',
          severity: 'warn',
          kind: _tr('gcHealthOrphanGrade', 'Orphaned Class UUID'),
          detail: _trFmt('gcHealthDetailMissingClass', { id: cid }, 'References missing class ID "{id}"') +
            (gData.className ? ' (' + gData.className + ')' : ''),
          canRelink: !!(matchCls && canWriteGrade),
          canPickClass: canWriteGrade && classes.length > 0,
          relinkTarget: matchCls,
          fileRel: gRel,
          fileData: gData,
          jsPrefix: gPrefix,
          toolPage: 'grade-sheet.html',
          toolLabel: _tr('gcHealthOpenTool_grade', 'Open Grade Sheet'),
          canDelete: true
        });
      }
      var missingGradeStudents = _collectStudentIdsFromGradeObj(gData, validStudentIds);
      if (missingGradeStudents.length > 0) {
        issues.push({
          source: gRel,
          kindType: 'grade',
          severity: 'warn',
          kind: _tr('gcHealthOrphanStudents', 'Orphaned Student UUIDs'),
          detail: _trFmt('gcHealthDetailMissingStudents', { count: missingGradeStudents.length, sample: missingGradeStudents.slice(0, 3).join(', ') }, 'Contains {count} reference(s) to missing student IDs (e.g. {sample}).'),
          fileRel: gRel,
          toolPage: 'grade-sheet.html',
          toolLabel: _tr('gcHealthOpenTool_grade', 'Open Grade Sheet')
        });
      }
    }

    // ── 4. Planner (planner-config.js) ─────────────────────────────────────
    var plannerRes = await _readUserFile('planner-config.js');
    var plannerData = _parseJsOrJson(plannerRes.content, ['PLANNER_CONFIG', 'plannerConfig']);
    var plannerPrefix = _detectJsGlobalPrefix(plannerRes.content, ['PLANNER_CONFIG', 'plannerConfig']) || 'window.PLANNER_CONFIG = ';
    if (plannerRes.exists && plannerRes.content.trim() && !plannerData) {
      issues.push({
        source: 'planner-config.js',
        kindType: 'planner',
        severity: 'error',
        kind: _tr('gcHealthUnreadableFile', 'Unreadable File'),
        detail: _tr('gcHealthDetailUnreadable', 'Could not parse file contents as valid JSON or JS data.'),
        fileRel: 'planner-config.js',
        toolPage: 'planner.html',
        toolLabel: _tr('gcHealthOpenTool_planner', 'Open Planner')
      });
    } else if (plannerData && typeof plannerData === 'object') {
      var entries = Array.isArray(plannerData.entries) ? plannerData.entries
        : (Array.isArray(plannerData.schedule) ? plannerData.schedule : []);
      entries.forEach(function (entry, idx) {
        stats.plannerEntries++;
        if (entry && entry.classId && validClassIds.size > 0 && !validClassIds.has(String(entry.classId))) {
          var pClassName = entry.className || entry.groupName || '';
          var pMatch = pClassName ? classByName.get(String(pClassName).trim().toLowerCase()) : null;
          issues.push({
            source: 'planner-config.js',
            kindType: 'planner',
            severity: 'warn',
            kind: _tr('gcHealthOrphanPlanner', 'Orphaned Planner Class UUID'),
            detail: _trFmt('gcHealthDetailPlannerEntry', { num: idx + 1, id: entry.classId }, 'Entry #{num} references missing class ID "{id}"') +
              (pClassName ? ' (' + pClassName + ')' : ''),
            canRelink: !!pMatch,
            canPickClass: classes.length > 0,
            canUnlink: true,
            canRemoveEntry: true,
            relinkTarget: pMatch,
            fileRel: 'planner-config.js',
            fileData: plannerData,
            entryRef: entry,
            entryList: entries,
            jsPrefix: plannerPrefix,
            toolPage: 'planner.html',
            toolLabel: _tr('gcHealthOpenTool_planner', 'Open Planner')
          });
        }
      });
    }

    // ── 5. Board Sessions (mindmaps/ + legacy constellations/) ─────────────
    var mmFiles = await _listUserDir('mindmaps', true);
    var conFiles = await _listUserDir('constellations', false);
    var boardList = mmFiles.map(function (f) { return _entryRelPath(f, 'mindmaps'); })
      .concat(conFiles.map(function (f) { return _entryRelPath(f, 'constellations'); }));

    for (var bIdx = 0; bIdx < boardList.length; bIdx++) {
      var bRel = boardList[bIdx];
      var bParts = bRel.split('/');
      if (bParts.indexOf('history') !== -1 || bParts.indexOf('templates') !== -1) continue;
      var bName = _entryFileName(bRel);
      if (!bName || !_isDataExt(bName)) continue;
      stats.boardSessions++;
      var bRes = await _readUserFile(bRel);
      var bVars = ['CONSTELLATION_DATA', 'BOARD_SESSION', 'SESSION_DATA', 'sessionData'];
      var bData = _parseJsOrJson(bRes.content, bVars);
      var bTargetOpts = { query: { openSession: '1', openTarget: 'user', openFilename: bName, openRelPath: bRel } };
      if (!bData || typeof bData !== 'object') {
        if (bRes.content && bRes.content.trim()) {
          issues.push({
            source: bRel,
            kindType: 'board',
            severity: 'error',
            kind: _tr('gcHealthUnreadableFile', 'Unreadable File'),
            detail: _tr('gcHealthDetailUnreadable', 'Could not parse file contents as valid JSON or JS data.'),
            fileRel: bRel,
            toolPage: 'board.html',
            toolOpts: bTargetOpts,
            toolLabel: _tr('gcHealthOpenTool_board', 'Open in Board'),
            canDelete: true
          });
        }
        continue;
      }
      var bCid = bData.classId || bData.groupId || '';
      if (bCid && validClassIds.size > 0 && !validClassIds.has(String(bCid))) {
        var bClassName = bData.className || '';
        var bMatch = bClassName ? classByName.get(String(bClassName).trim().toLowerCase()) : null;
        var bPrefix = _detectJsGlobalPrefix(bRes.content, bVars);
        var canWriteBoard = bName.endsWith('.json') || !!bPrefix;
        issues.push({
          source: bRel,
          kindType: 'board',
          severity: 'warn',
          kind: _tr('gcHealthOrphanBoard', 'Orphaned Board Class UUID'),
          detail: _trFmt('gcHealthDetailMissingClass', { id: bCid }, 'References missing class ID "{id}"') +
            (bClassName ? ' (' + bClassName + ')' : ''),
          canRelink: !!(bMatch && canWriteBoard),
          canPickClass: canWriteBoard && classes.length > 0,
          canUnlink: canWriteBoard,
          relinkTarget: bMatch,
          fileRel: bRel,
          fileData: bData,
          jsPrefix: bPrefix,
          toolPage: 'board.html',
          toolOpts: bTargetOpts,
          toolLabel: _tr('gcHealthOpenTool_board', 'Open in Board'),
          canDelete: true
        });
      }
    }

    // ── 6. Class Plan (user/class-plans/plans.js) ──────────────────────────
    var cpRes = await _readUserFile('class-plans/plans.js');
    if (cpRes.exists && cpRes.content.trim()) {
      var cpParsed = _parseJsOrJson(cpRes.content, ['SAVED_CLASS_PLANS', 'CLASS_PLANS']);
      if (!cpParsed || typeof cpParsed !== 'object') {
        issues.push({
          source: 'class-plans/plans.js',
          kindType: 'classplan',
          severity: 'error',
          kind: _tr('gcHealthUnreadableFile', 'Unreadable File'),
          detail: _tr('gcHealthDetailUnreadable', 'Could not parse file contents as valid JSON or JS data.'),
          fileRel: 'class-plans/plans.js',
          toolPage: 'class-plan.html',
          toolLabel: _tr('gcHealthOpenTool_classplan', 'Open Class Plan')
        });
      } else {
        var cpList = _extractClassPlanEntries(cpParsed);
        cpList.forEach(function (plan) {
          stats.classPlans++;
          var pLabel = plan.name || plan.title || plan._planKey || 'Plan';
          var pCid = plan.classId || plan.groupId || '';
          if (pCid && validClassIds.size > 0 && !validClassIds.has(String(pCid))) {
            issues.push({
              source: 'class-plans/plans.js',
              kindType: 'classplan',
              severity: 'warn',
              kind: _tr('gcHealthOrphanClassPlan', 'Orphaned Class Plan UUID'),
              detail: _trFmt('gcHealthDetailClassPlan', { plan: pLabel, id: pCid }, 'Seating plan "{plan}" references missing class ID "{id}".'),
              fileRel: 'class-plans/plans.js',
              toolPage: 'class-plan.html',
              toolLabel: _tr('gcHealthOpenTool_classplan', 'Open Class Plan')
            });
          }
          if (validStudentIds.size > 0 && Array.isArray(plan.seats)) {
            var missingSeats = new Set();
            plan.seats.forEach(function (seat) {
              var sid = seat && (seat.studentId || (seat.student && seat.student.id));
              if (sid && !validStudentIds.has(String(sid))) missingSeats.add(String(sid));
            });
            if (missingSeats.size > 0) {
              issues.push({
                source: 'class-plans/plans.js',
                kindType: 'classplan',
                severity: 'warn',
                kind: _tr('gcHealthOrphanStudents', 'Orphaned Student UUIDs'),
                detail: _trFmt('gcHealthDetailMissingStudents', { count: missingSeats.size, sample: Array.from(missingSeats).slice(0, 3).join(', ') }, 'Contains {count} reference(s) to missing student IDs (e.g. {sample}).'),
                fileRel: 'class-plans/plans.js',
                toolPage: 'class-plan.html',
                toolLabel: _tr('gcHealthOpenTool_classplan', 'Open Class Plan')
              });
            }
          }
        });
      }
    }

    // ── 7. Administrative Groups (user/administrative-groups.json) ─────────
    var admRes = await _readUserFile('administrative-groups.json');
    if (admRes.exists && admRes.content.trim()) {
      var admData = _parseJsOrJson(admRes.content, []);
      if (!admData || typeof admData !== 'object') {
        issues.push({
          source: 'administrative-groups.json',
          kindType: 'admingroups',
          severity: 'error',
          kind: _tr('gcHealthUnreadableFile', 'Unreadable File'),
          detail: _tr('gcHealthDetailUnreadable', 'Could not parse file contents as valid JSON or JS data.'),
          fileRel: 'administrative-groups.json',
          toolPage: 'administrative-groups.html',
          toolLabel: _tr('gcHealthOpenTool_admingroups', 'Open Admin Groups')
        });
      } else {
        var missingAdm = new Set();
        if (admData.students && typeof admData.students === 'object') {
          Object.keys(admData.students).forEach(function (sid) {
            stats.adminRecords++;
            if (validStudentIds.size > 0 && sid && !validStudentIds.has(String(sid))) {
              missingAdm.add(String(sid));
            }
          });
        }
        if (Array.isArray(admData.actions)) {
          admData.actions.forEach(function (act) {
            if (!act) return;
            stats.adminRecords++;
            if (validStudentIds.size > 0 && act.studentId && !validStudentIds.has(String(act.studentId))) {
              missingAdm.add(String(act.studentId));
            }
          });
        }
        if (missingAdm.size > 0) {
          issues.push({
            source: 'administrative-groups.json',
            kindType: 'admingroups',
            severity: 'warn',
            kind: _tr('gcHealthOrphanStudents', 'Orphaned Student UUIDs'),
            detail: _trFmt('gcHealthDetailMissingStudents', { count: missingAdm.size, sample: Array.from(missingAdm).slice(0, 3).join(', ') }, 'Contains {count} reference(s) to missing student IDs (e.g. {sample}).'),
            fileRel: 'administrative-groups.json',
            toolPage: 'administrative-groups.html',
            toolLabel: _tr('gcHealthOpenTool_admingroups', 'Open Admin Groups')
          });
        }
      }
    }

    // ── 8. Participation & Attendance ──────────────────────────────────────
    var partDirs = ['participation', 'group-participation'];
    for (var pd = 0; pd < partDirs.length; pd++) {
      var pDir = partDirs[pd];
      var pFiles = await _listUserDir(pDir, true);
      for (var pf = 0; pf < pFiles.length; pf++) {
        var pRel = _entryRelPath(pFiles[pf], pDir);
        var pName = _entryFileName(pRel);
        if (!pName || !_isDataExt(pName)) continue;
        stats.participationFiles++;
        var pRes = await _readUserFile(pRel);
        var pVars = ['PARTICIPATION_DATA', 'GROUP_PARTICIPATION_DATA'];
        var pData = _parseJsOrJson(pRes.content, pVars);
        if (!pData || typeof pData !== 'object') {
          if (pRes.content && pRes.content.trim()) {
            issues.push({
              source: pRel,
              kindType: 'participation',
              severity: 'error',
              kind: _tr('gcHealthUnreadableFile', 'Unreadable File'),
              detail: _tr('gcHealthDetailUnreadable', 'Could not parse file contents as valid JSON or JS data.'),
              fileRel: pRel,
              toolPage: 'participation-tracker.html',
              toolLabel: _tr('gcHealthOpenTool_participation', 'Open Participation Tracker'),
              canDelete: true
            });
          }
          continue;
        }
        var pCid = pData.classId || pData.groupId || '';
        if (pCid && validClassIds.size > 0 && !validClassIds.has(String(pCid))) {
          var pClsName = pData.className || pData.groupName || '';
          var pMatchCls = pClsName ? classByName.get(String(pClsName).trim().toLowerCase()) : null;
          var pPrefix = _detectJsGlobalPrefix(pRes.content, pVars);
          var canWritePart = pName.endsWith('.json') || !!pPrefix;
          issues.push({
            source: pRel,
            kindType: 'participation',
            severity: 'warn',
            kind: _tr('gcHealthOrphanParticipation', 'Orphaned Participation Class UUID'),
            detail: _trFmt('gcHealthDetailMissingClass', { id: pCid }, 'References missing class ID "{id}"') +
              (pClsName ? ' (' + pClsName + ')' : ''),
            canRelink: !!(pMatchCls && canWritePart),
            canPickClass: canWritePart && classes.length > 0,
            canUnlink: canWritePart,
            relinkTarget: pMatchCls,
            fileRel: pRel,
            fileData: pData,
            jsPrefix: pPrefix,
            toolPage: 'participation-tracker.html',
            toolLabel: _tr('gcHealthOpenTool_participation', 'Open Participation Tracker'),
            canDelete: true
          });
        }
      }
    }

    // ── 9. Schedules & Oral Marking ────────────────────────────────────────
    var schDirs = [
      { dir: 'schedules', page: 'schedule-maker.html', labelKey: 'gcHealthOpenTool_schedule', fallback: 'Open Schedule Maker' },
      { dir: 'oral-marking', page: 'oral-marking.html', labelKey: 'gcHealthOpenTool_oral', fallback: 'Open Oral Marking' }
    ];
    for (var sd = 0; sd < schDirs.length; sd++) {
      var sDef = schDirs[sd];
      var sFiles = await _listUserDir(sDef.dir, true);
      for (var sf = 0; sf < sFiles.length; sf++) {
        var sRel = _entryRelPath(sFiles[sf], sDef.dir);
        var sName = _entryFileName(sRel);
        if (!sName || !_isDataExt(sName)) continue;
        stats.scheduleFiles++;
        var sRes = await _readUserFile(sRel);
        var sVars = ['SCHEDULE_DATA', 'ORAL_MARKING_DATA', 'ORAL_MARKING_TEMPLATE'];
        var sData = _parseJsOrJson(sRes.content, sVars);
        if (!sData || typeof sData !== 'object') {
          if (sRes.content && sRes.content.trim()) {
            issues.push({
              source: sRel,
              kindType: 'schedule',
              severity: 'error',
              kind: _tr('gcHealthUnreadableFile', 'Unreadable File'),
              detail: _tr('gcHealthDetailUnreadable', 'Could not parse file contents as valid JSON or JS data.'),
              fileRel: sRel,
              toolPage: sDef.page,
              toolLabel: _tr(sDef.labelKey, sDef.fallback),
              canDelete: true
            });
          }
          continue;
        }
        var sCid = sData.classId || sData.groupId || '';
        if (sCid && validClassIds.size > 0 && !validClassIds.has(String(sCid))) {
          var sClsName = sData.className || sData.groupName || '';
          var sMatchCls = sClsName ? classByName.get(String(sClsName).trim().toLowerCase()) : null;
          var sPrefix = _detectJsGlobalPrefix(sRes.content, sVars);
          var canWriteSch = sName.endsWith('.json') || !!sPrefix;
          issues.push({
            source: sRel,
            kindType: 'schedule',
            severity: 'warn',
            kind: _tr('gcHealthOrphanSchedule', 'Orphaned Schedule/Oral Class UUID'),
            detail: _trFmt('gcHealthDetailMissingClass', { id: sCid }, 'References missing class ID "{id}"') +
              (sClsName ? ' (' + sClsName + ')' : ''),
            canRelink: !!(sMatchCls && canWriteSch),
            canPickClass: canWriteSch && classes.length > 0,
            canUnlink: canWriteSch,
            relinkTarget: sMatchCls,
            fileRel: sRel,
            fileData: sData,
            jsPrefix: sPrefix,
            toolPage: sDef.page,
            toolLabel: _tr(sDef.labelKey, sDef.fallback),
            canDelete: true
          });
        }
      }
    }

    // ── 10. Cross-Tool Links Graph (user/links-registry.json) ──────────────
    var linksRes = await _readUserFile('links-registry.json');
    if (linksRes.exists && linksRes.content.trim()) {
      var linksData = _parseJsOrJson(linksRes.content, []);
      if (!linksData || typeof linksData !== 'object') {
        issues.push({
          source: 'links-registry.json',
          kindType: 'links',
          severity: 'error',
          kind: _tr('gcHealthUnreadableFile', 'Unreadable File'),
          detail: _tr('gcHealthDetailUnreadable', 'Could not parse file contents as valid JSON or JS data.'),
          fileRel: 'links-registry.json'
        });
      } else {
        var urnSet = new Set();
        if (linksData.entities && typeof linksData.entities === 'object') {
          Object.keys(linksData.entities).forEach(function (u) {
            stats.linkEntities++;
            urnSet.add(u);
          });
        }
        if (linksData.tags && typeof linksData.tags === 'object') {
          Object.keys(linksData.tags).forEach(function (tag) {
            if (Array.isArray(linksData.tags[tag])) {
              linksData.tags[tag].forEach(function (u) { if (u) urnSet.add(u); });
            }
          });
        }
        if (Array.isArray(linksData.edges)) {
          linksData.edges.forEach(function (e) {
            if (e && e.source) urnSet.add(e.source);
            if (e && e.target) urnSet.add(e.target);
          });
        }
        urnSet.forEach(function (urn) {
          if (urn.indexOf('cmt:class:') === 0 && validClassIds.size > 0) {
            var clsId = urn.slice('cmt:class:'.length).split('#')[0];
            if (clsId && !validClassIds.has(clsId)) {
              issues.push({
                source: 'links-registry.json',
                kindType: 'links',
                severity: 'warn',
                kind: _tr('gcHealthOrphanLinkClass', 'Orphaned Class Link'),
                detail: _trFmt('gcHealthDetailOrphanUrn', { urn: urn }, 'Link graph references missing class URN "{urn}".'),
                fileRel: 'links-registry.json',
                canPruneLink: true,
                linksData: linksData,
                orphanUrn: urn
              });
            }
          } else if (urn.indexOf('cmt:student:') === 0 && validStudentIds.size > 0) {
            var stuId = urn.slice('cmt:student:'.length).split('#')[0];
            if (stuId && !validStudentIds.has(stuId)) {
              issues.push({
                source: 'links-registry.json',
                kindType: 'links',
                severity: 'warn',
                kind: _tr('gcHealthOrphanLinkStudent', 'Orphaned Student Link'),
                detail: _trFmt('gcHealthDetailOrphanUrn', { urn: urn }, 'Link graph references missing student URN "{urn}".'),
                fileRel: 'links-registry.json',
                canPruneLink: true,
                linksData: linksData,
                orphanUrn: urn
              });
            }
          }
        });
      }
    }

    _lastScanIssues = issues;
    _lastScanStats = stats;
    _renderResults(classes);
  };

  window.gcInitDataHealth = function () {
    var runBtn = document.getElementById('gcRunHealthCheckBtn');
    if (runBtn && !runBtn.dataset.gcHealthBound) {
      runBtn.dataset.gcHealthBound = '1';
      runBtn.addEventListener('click', function () {
        window.runGcDataHealthCheck();
      });
    }
    try {
      var params = new URLSearchParams(window.location.search);
      if (params.get('section') === 'health') {
        if (typeof window.gcSetTab === 'function') window.gcSetTab('storage');
        var sec = document.getElementById('gcDataHealthSection');
        if (sec) {
          sec.classList.remove('collapsed');
          setTimeout(function () {
            if (typeof sec.scrollIntoView === 'function') sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 80);
        }
        window.runGcDataHealthCheck();
      }
    } catch (_) {}
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', window.gcInitDataHealth);
  } else {
    window.gcInitDataHealth();
  }
})();
