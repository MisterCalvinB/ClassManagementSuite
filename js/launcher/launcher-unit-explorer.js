(function() {
  'use strict';

  var _ueActiveNavTab = 'tags';
  var _ueActiveTag = '';
  var _ueActiveCategory = 'all';
  var _ueSearchQuery = '';
  var _ueCachedItems = [];
  var _ueSearchDebounce = null;

  var _ueDossiersCached = [];
  var _ueDosSelectedClass = 'all';
  var _ueDosSearchQuery = '';
  var _ueDosSortOrder = 'name-asc';
  var _ueDosDebounce = null;
  var _ueDosInitialized = false;

  function escHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function tt(key, fallback) {
    return (typeof window.i18n !== 'undefined' && window.i18n.t) ? window.i18n.t(key, fallback) : fallback;
  }

  function getInitials(name) {
    if (!name) return 'ST';
    var parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function parseScoreValue(val) {
    if (val == null) return null;
    if (typeof val === 'number') return isNaN(val) ? null : val;
    var s = String(val).trim().replace(',', '.');
    if (!s) return null;
    var n = parseFloat(s);
    return isNaN(n) ? null : n;
  }

  function getGradeColorClass(score, maxScore) {
    var num = parseScoreValue(score);
    if (num == null) return 'neutral';
    var max = (maxScore && !isNaN(maxScore) && Number(maxScore) > 0) ? Number(maxScore) : 6;
    if (max === 6) {
      if (num >= 5.0) return 'green';
      if (num >= 4.5) return 'lime';
      if (num >= 4.0) return 'amber';
      return 'red';
    }
    var ratio = num / max;
    if (ratio >= 0.85) return 'green';
    if (ratio >= 0.70) return 'lime';
    if (ratio >= 0.60) return 'amber';
    return 'red';
  }

  function extractDossierAvg(dossier) {
    if (!dossier) return null;
    var gs = dossier.gradesSummary;
    var evals = dossier.evaluations || [];

    var yAvg = parseScoreValue(gs && gs.yearAverage);
    var rAvg = parseScoreValue(gs && gs.roundedAverage);
    var s1Avg = parseScoreValue(gs && gs.sem1Average);
    var s2Avg = parseScoreValue(gs && gs.sem2Average);

    if (yAvg == null && rAvg == null && s1Avg == null && s2Avg == null && gs && gs.byClass) {
      var classKeys = Object.keys(gs.byClass);
      for (var i = 0; i < classKeys.length; i++) {
        var cData = gs.byClass[classKeys[i]];
        if (!cData) continue;
        yAvg = parseScoreValue(cData.yearAverage);
        rAvg = parseScoreValue(cData.roundedAverage);
        s1Avg = parseScoreValue(cData.sem1Average);
        s2Avg = parseScoreValue(cData.sem2Average);
        if (yAvg != null || rAvg != null || s1Avg != null || s2Avg != null) break;
      }
    }

    var avg = yAvg != null
      ? yAvg
      : (rAvg != null
        ? rAvg
        : (s1Avg != null && s2Avg != null
          ? (s1Avg + s2Avg) / 2
          : (s1Avg != null ? s1Avg : (s2Avg != null ? s2Avg : null))));

    if (avg == null && evals.length > 0) {
      var scored = evals.filter(function(e) {
        var raw = (e.overrideScore != null && e.overrideScore !== '') ? e.overrideScore : ((e.meta && e.meta.overrideScore != null && e.meta.overrideScore !== '') ? e.meta.overrideScore : (e.score != null ? e.score : (e.meta && e.meta.score != null ? e.meta.score : (e.points != null ? e.points : (e.grade != null ? e.grade : (e.mark != null ? e.mark : null))))));
        return parseScoreValue(raw) != null;
      });
      if (scored.length > 0) {
        var totalW = 0, sumW = 0;
        scored.forEach(function(e) {
          var raw = (e.overrideScore != null && e.overrideScore !== '') ? e.overrideScore : ((e.meta && e.meta.overrideScore != null && e.meta.overrideScore !== '') ? e.meta.overrideScore : (e.score != null ? e.score : (e.meta && e.meta.score != null ? e.meta.score : (e.points != null ? e.points : (e.grade != null ? e.grade : (e.mark != null ? e.mark : null))))));
          var sc = parseScoreValue(raw);
          if (sc == null) return;
          var max = parseScoreValue(e.maxScore || (e.meta && e.meta.maxScore)) || 6;
          var w = parseScoreValue(e.coefficient || (e.meta && e.meta.coefficient)) || 1;
          if (w <= 0) w = 1;
          var norm = max === 6 ? sc : (sc / max) * 6;
          sumW += norm * w;
          totalW += w;
        });
        if (totalW > 0) avg = sumW / totalW;
      }
    }
    return avg;
  }

  window.switchUeNavTab = function(tab) {
    _ueActiveNavTab = tab || 'tags';
    var btnTags = document.getElementById('ueNavTabTagsBtn');
    var btnDossiers = document.getElementById('ueNavTabDossiersBtn');
    var panelTags = document.getElementById('ueTagsPanel');
    var panelDossiers = document.getElementById('ueDossiersPanel');

    if (btnTags) btnTags.classList.toggle('active', _ueActiveNavTab === 'tags');
    if (btnDossiers) btnDossiers.classList.toggle('active', _ueActiveNavTab === 'dossiers');

    if (panelTags) panelTags.style.display = (_ueActiveNavTab === 'tags') ? 'flex' : 'none';
    if (panelDossiers) panelDossiers.style.display = (_ueActiveNavTab === 'dossiers') ? 'flex' : 'none';

    if (_ueActiveNavTab === 'dossiers') {
      ueLoadDossiers();
    } else {
      if (!_ueCachedItems.length && _ueActiveTag) {
        ueSelectTag(_ueActiveTag);
      }
    }
  };

  window.openUnitExplorerModal = async function(preferredTagOrTab) {
    var modal = document.getElementById('unitExplorerModal');
    if (!modal) return;
    modal.classList.add('open');

    if (preferredTagOrTab === 'dossiers' || preferredTagOrTab === 'dossier') {
      window.switchUeNavTab('dossiers');
      return;
    }

    window.switchUeNavTab('tags');
    _ueActiveCategory = 'all';
    _ueSearchQuery = '';
    var searchBox = document.getElementById('ueSearchBox');
    if (searchBox) searchBox.value = '';

    var catBtns = document.querySelectorAll('.ue-cat-btn');
    catBtns.forEach(function(b) {
      if (b.dataset.cat === 'all') b.classList.add('active');
      else b.classList.remove('active');
    });

    await ueLoadTagsList(preferredTagOrTab);
  };

  window.closeUnitExplorerModal = function() {
    var modal = document.getElementById('unitExplorerModal');
    if (modal) modal.classList.remove('open');
  };

  async function ueLoadTagsList(preferredTag) {
    var pillsContainer = document.getElementById('ueTagsPills');
    if (!pillsContainer) return;
    pillsContainer.innerHTML = '<span style="font-size:0.8rem;font-weight:700;">' + escHtml(tt('sbLoading', 'Loading…')) + '</span>';

    var summary = window.LinksService ? await LinksService.getTagSummary() : [];
    if (!summary || !summary.length) {
      pillsContainer.innerHTML = '<span style="font-size:0.8rem;color:#64748b;font-weight:600;">' + escHtml(tt('fmTagsNoActive', 'No tags found in the system yet. Tag items using the Links & Tags button.')) + '</span>';
      var resList = document.getElementById('ueResourceList');
      if (resList) resList.innerHTML = '<div class="ue-empty">' + escHtml(tt('ueNoTagSelected', 'Select a tag above to explore its linked resources.')) + '</div>';
      var countEl = document.getElementById('ueResultCount');
      if (countEl) countEl.textContent = '0 items';
      return;
    }

    var chosenTag = preferredTag || _ueActiveTag || (summary[0] && summary[0].tag) || '';
    if (!summary.some(function(s) { return s.tag === chosenTag; })) {
      chosenTag = summary[0].tag;
    }
    _ueActiveTag = chosenTag;

    var frag = document.createDocumentFragment();
    summary.forEach(function(item) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ue-tag-pill' + (item.tag === chosenTag ? ' active' : '');
      btn.innerHTML = escHtml(item.tag) + ' <span class="ue-pill-count">' + item.count + '</span>';
      btn.addEventListener('click', function() {
        document.querySelectorAll('.ue-tag-pill').forEach(function(b) { b.classList.remove('active'); });
        btn.classList.add('active');
        ueSelectTag(item.tag);
      });
      frag.appendChild(btn);
    });
    pillsContainer.replaceChildren(frag);

    if (chosenTag) {
      await ueSelectTag(chosenTag);
    }
  }

  window.ueSelectTag = async function(tag) {
    _ueActiveTag = tag;
    var resList = document.getElementById('ueResourceList');
    if (!resList) return;
    resList.innerHTML = '<div class="ue-empty">' + escHtml(tt('sbLoading', 'Loading…')) + ' ' + escHtml(tag) + '…</div>';

    if (window.LinksService) {
      _ueCachedItems = await LinksService.getItemsForTag(tag);
    } else {
      _ueCachedItems = [];
    }
    ueRenderResources();
  };

  function ueRenderResources() {
    var resList = document.getElementById('ueResourceList');
    var countEl = document.getElementById('ueResultCount');
    if (!resList) return;

    var filtered = _ueCachedItems.filter(function(item) {
      // Category filter
      if (_ueActiveCategory !== 'all') {
        var itType = String(item.type || '').toLowerCase();
        if (_ueActiveCategory === 'doc' && itType !== 'doc' && itType !== 'document') return false;
        if (_ueActiveCategory === 'lesson' && itType !== 'lesson') return false;
        if (_ueActiveCategory === 'board' && itType !== 'board' && itType !== 'board-node' && itType !== 'board_node' && itType !== 'mindmap') return false;
        if (_ueActiveCategory === 'test' && itType !== 'test') return false;
        if (_ueActiveCategory === 'planner' && itType !== 'planner' && itType !== 'slot') return false;
        if (_ueActiveCategory === 'gradesheet' && itType !== 'gradesheet' && itType !== 'eval' && itType !== 'evaluation' && itType !== 'grade') return false;
        if (_ueActiveCategory === 'dossier' && itType !== 'student' && itType !== 'dossier' && itType !== 'student-360' && itType !== 'student_360') return false;
      }
      // Search query
      if (_ueSearchQuery) {
        var q = _ueSearchQuery.toLowerCase();
        var match = (item.title && item.title.toLowerCase().includes(q)) ||
                    (item.subtitle && item.subtitle.toLowerCase().includes(q)) ||
                    (item.urn && item.urn.toLowerCase().includes(q)) ||
                    (Array.isArray(item.tags) && item.tags.some(function(t) { return t.toLowerCase().includes(q); }));
        if (!match) return false;
      }
      return true;
    });

    if (countEl) countEl.textContent = filtered.length + ' ' + (filtered.length === 1 ? 'item' : 'items');

    if (!filtered.length) {
      resList.innerHTML = '<div class="ue-empty">' + escHtml(tt('ueNoItemsForTag', 'No resources found for this tag.')) + '</div>';
      return;
    }

    var frag = document.createDocumentFragment();
    filtered.forEach(function(item) {
      var isStudent = (item.type === 'student' || item.type === 'dossier' || item.type === 'student-360' || item.type === 'student_360' || (item.urn && (item.urn.includes(':student:') || item.urn.includes(':dossier:'))));
      var studentId = '';
      if (item.urn && window.LinksService) {
        var p = window.LinksService.parseUrn(item.urn);
        if (p && p.type === 'student') studentId = p.id;
      }
      if (!studentId && item.id) studentId = item.id;

      var tagsHtml = '';
      if (Array.isArray(item.tags) && item.tags.length > 0) {
        tagsHtml = '<div class="ue-res-tags">' +
          item.tags.map(function(t) {
            return '<span class="ue-res-tag-chip">' + escHtml(t) + '</span>';
          }).join('') +
        '</div>';
      }

      if (isStudent && studentId) {
        var card = document.createElement('div');
        card.className = 'ue-dos-card';
        var initials = getInitials(item.title);
        card.innerHTML =
          '<div class="ue-dos-hdr">' +
            '<div class="ue-dos-hdr-left">' +
              '<div class="ue-dos-avatar">' + escHtml(initials) + '</div>' +
              '<div class="ue-dos-id-block">' +
                '<div class="ue-dos-name-row">' +
                  '<span class="ue-dos-name">' + escHtml(item.title) + '</span>' +
                  '<span class="ue-res-badge student">' + escHtml(tt('ueBadgeDossier', 'Dossier')) + '</span>' +
                '</div>' +
                (item.subtitle ? '<div class="ue-dos-meta">' + escHtml(item.subtitle) + '</div>' : '<div class="ue-dos-meta">ID: ' + escHtml(studentId) + '</div>') +
              '</div>' +
            '</div>' +
            '<div class="ue-dos-gpa-badge neutral" data-student-gpa="' + escHtml(studentId) + '">' +
              '<span class="ue-dos-gpa-val">--</span>' +
              '<span class="ue-dos-gpa-lbl">GPA</span>' +
            '</div>' +
          '</div>' +
          '<div class="ue-dos-kpi-grid" data-student-kpi="' + escHtml(studentId) + '" style="display:none;"></div>' +
          tagsHtml +
          '<div class="ue-dos-actions">' +
            '<button type="button" class="ue-dos-btn primary js-btn-dos-view">' + escHtml(tt('ueBtnDossier', 'Open Dossier')) + '</button>' +
            '<button type="button" class="ue-dos-btn export js-btn-dos-export">' + escHtml(tt('tcExportBtnDownload', 'Export Studio')) + '</button>' +
            '<button type="button" class="ue-dos-btn js-btn-dos-gradesheet">' + escHtml(tt('ueCatGrades', 'Grades')) + '</button>' +
            '<button type="button" class="ue-dos-btn js-btn-tag-res">' + escHtml(tt('ueBtnManageTags', 'Links & Tags')) + '</button>' +
          '</div>';

        card.querySelector('.js-btn-dos-view').addEventListener('click', function() {
          if (window.TagLinkModal && typeof window.TagLinkModal.openStudentDossier === 'function') {
            window.TagLinkModal.openStudentDossier(studentId, { title: item.title });
          }
        });

        card.querySelector('.js-btn-dos-export').addEventListener('click', async function() {
          if (window.TagLinkModal && window.LinksService && typeof window.TagLinkModal.openDossierPdfExportModal === 'function') {
            var dos = await LinksService.getStudentAcademicDossier(studentId);
            if (dos) window.TagLinkModal.openDossierPdfExportModal(dos);
          }
        });

        card.querySelector('.js-btn-dos-gradesheet').addEventListener('click', function() {
          var cid = item.classId || '';
          if (!cid && item.subtitle) {
            var m = item.subtitle.match(/Class:\s*([^\s•]+)/i);
            if (m) cid = m[1];
          }
          if (window.Desktop && typeof window.Desktop.openTool === 'function') {
            window.Desktop.openTool('grade-sheet.html', { query: { classId: cid, studentId: studentId } });
          } else {
            window.open('pages/grade-sheet.html?classId=' + encodeURIComponent(cid) + '&studentId=' + encodeURIComponent(studentId), '_blank');
          }
        });

        card.querySelector('.js-btn-tag-res').addEventListener('click', function() {
          if (window.TagLinkModal) {
            TagLinkModal.open({
              urn: item.urn || ('cmt:student:' + studentId),
              title: item.title,
              subtitle: item.subtitle,
              onUpdate: function() {
                ueSelectTag(_ueActiveTag);
                if (typeof sbScheduleSync === 'function') sbScheduleSync({ tags: true });
              }
            });
          }
        });

        card.querySelectorAll('.ue-res-tag-chip').forEach(function(chip) {
          chip.addEventListener('click', function(e) {
            e.stopPropagation();
            ueLoadTagsList(chip.textContent.trim());
          });
        });

        // Asynchronously populate GPA badge and KPI summary
        if (window.LinksService) {
          LinksService.getStudentAcademicDossier(studentId, {
            studentName: item.title,
            classId: item.classId
          }).then(function(dossier) {
            if (!dossier) return;
            var gpaEl = card.querySelector('.ue-dos-gpa-badge');
            if (gpaEl) {
              var avg = extractDossierAvg(dossier);
              if (avg != null) {
                var cl = getGradeColorClass(avg, 6);
                gpaEl.className = 'ue-dos-gpa-badge ' + cl;
                gpaEl.innerHTML = '<span class="ue-dos-gpa-val">' + Number(avg).toFixed(1) + '</span><span class="ue-dos-gpa-lbl">GPA</span>';
              }
            }
            var kpiGrid = card.querySelector('.ue-dos-kpi-grid');
            if (kpiGrid) {
              var evals = dossier.evaluations || [];
              var comps = dossier.competences || [];
              var lessons = dossier.lessons || [];
              var totalWork = (dossier.documents || []).length + (dossier.boards || []).length;
              kpiGrid.style.display = 'grid';
              kpiGrid.innerHTML =
                '<div class="ue-dos-kpi-item"><span class="ue-dos-kpi-num">' + evals.length + '</span> evaluations</div>' +
                '<div class="ue-dos-kpi-item"><span class="ue-dos-kpi-num">' + comps.length + '</span> competences</div>' +
                '<div class="ue-dos-kpi-item"><span class="ue-dos-kpi-num">' + lessons.length + '</span> lessons</div>' +
                '<div class="ue-dos-kpi-item"><span class="ue-dos-kpi-num">' + totalWork + '</span> mindmaps & docs</div>';
            }
          }).catch(function(err) {
            console.warn('Error populating student GPA badge:', err);
          });
        }

        frag.appendChild(card);
      } else {
        var card = document.createElement('div');
        card.className = 'ue-resource-card';
        var badgeClass = 'ue-res-badge ' + (item.type || 'general').toLowerCase();

        card.innerHTML =
          '<div class="ue-res-info">' +
            '<div class="ue-res-title-line">' +
              '<span class="' + badgeClass + '">' + escHtml(String(item.badge || (item.type || 'ITEM')).replace(/^\[|\]$/g, '')) + '</span>' +
              '<span class="ue-res-title" title="' + escHtml(item.title) + '">' + escHtml(item.title) + '</span>' +
            '</div>' +
            (item.subtitle ? '<span class="ue-res-sub">' + escHtml(item.subtitle) + '</span>' : '') +
            tagsHtml +
          '</div>' +
          '<div class="ue-res-actions">' +
            '<button type="button" class="ue-action-btn primary js-btn-open-res">' + escHtml(tt('ueBtnOpen', 'Open')) + '</button>' +
            '<button type="button" class="ue-action-btn js-btn-tag-res">' + escHtml(tt('ueBtnManageTags', 'Links & Tags')) + '</button>' +
          '</div>';

        card.querySelector('.js-btn-open-res').addEventListener('click', async function() {
          if (window.LinksService) {
            await LinksService.openUrn(item.urn);
          }
        });

        card.querySelector('.js-btn-tag-res').addEventListener('click', function() {
          if (window.TagLinkModal) {
            TagLinkModal.open({
              urn: item.urn,
              title: item.title,
              subtitle: item.subtitle,
              onUpdate: function() {
                ueSelectTag(_ueActiveTag);
                if (typeof sbScheduleSync === 'function') sbScheduleSync({ tags: true });
              }
            });
          }
        });

        card.querySelectorAll('.ue-res-tag-chip').forEach(function(chip) {
          chip.addEventListener('click', function(e) {
            e.stopPropagation();
            ueLoadTagsList(chip.textContent.trim());
          });
        });

        var rPath = item.relativePath || (item.meta && item.meta.relativePath) || '';
        var tgt = item.target || (item.meta && item.meta.target) || 'user';
        if (rPath && window.Desktop && Desktop.isElectron()) {
          card.addEventListener('contextmenu', function(e) {
            e.preventDefault();
            e.stopPropagation();
            var showFn = window.showCtx || (typeof showCtx === 'function' ? showCtx : null);
            if (!showFn) return;
            var isDir = !!(item.type === 'folder' || item.isDirectory);
            var cItems = [
              {
                label: isDir
                  ? (typeof t === 'function' ? (t('fmOpenFolderInSystem') || 'Open folder in system') : 'Open folder in system')
                  : (typeof t === 'function' ? (t('fmOpenInSystem') || t('fmOpenNative') || 'Open file in system') : 'Open file in system'),
                action: async function() {
                  var res = await Desktop.openNative(tgt, rPath);
                  if (res && !res.ok && typeof showToast === 'function') {
                    showToast(typeof t === 'function' ? (t('fmOpenNativeFailed') || 'Could not open file.') : 'Could not open file.', true);
                  }
                }
              },
              {
                label: typeof t === 'function' ? (t('fmOpenLocation') || t('fmShowInFolder') || 'Open location') : 'Open location',
                action: function() {
                  Desktop.showInFolder(tgt, rPath);
                }
              }
            ];
            showFn(e.clientX, e.clientY, cItems);
          });
        }

        frag.appendChild(card);
      }
    });

    resList.replaceChildren(frag);
  }

  /* ══════════════════════════════════════════════════════
     STUDENT DOSSIERS TAB CONTROLLER
     ══════════════════════════════════════════════════════ */

  window.ueInitDossiersControls = function() {
    if (_ueDosInitialized) return;
    _ueDosInitialized = true;

    var classSelect = document.getElementById('ueDosClassFilter');
    if (classSelect) {
      classSelect.addEventListener('change', function() {
        _ueDosSelectedClass = classSelect.value || 'all';
        ueRenderDossiersList();
      });
    }

    var searchBox = document.getElementById('ueDosSearch');
    if (searchBox) {
      searchBox.addEventListener('input', function() {
        if (_ueDosDebounce) clearTimeout(_ueDosDebounce);
        _ueDosDebounce = setTimeout(function() {
          _ueDosSearchQuery = (searchBox.value || '').trim();
          ueRenderDossiersList();
        }, 150);
      });
    }

    var sortSelect = document.getElementById('ueDosSort');
    if (sortSelect) {
      sortSelect.addEventListener('change', function() {
        _ueDosSortOrder = sortSelect.value || 'name-asc';
        ueRenderDossiersList();
      });
    }

    var refreshBtn = document.getElementById('ueDosRefresh');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', function() {
        ueLoadDossiers();
      });
    }
  };

  window.ueLoadDossiers = async function() {
    window.ueInitDossiersControls();
    var container = document.getElementById('ueDossiersList');
    if (!container) return;
    container.innerHTML = '<div class="ue-empty">' + escHtml(tt('rfLoading', 'Loading student dossiers…')) + '</div>';

    var classFilterSelect = document.getElementById('ueDosClassFilter');

    // 1. Ensure master roster is loaded from disk
    if (window.LinksService && typeof window.LinksService.ensureRosterLoaded === 'function') {
      try {
        await window.LinksService.ensureRosterLoaded();
      } catch (_) {}
    }

    // Direct disk fallback if window.CLASS_GROUPS is still missing
    if (typeof window.CLASS_GROUPS === 'undefined' && window.Desktop && typeof Desktop.readText === 'function') {
      try {
        var res = await Desktop.readText('user', 'class-groups.js');
        if (res && res.ok && res.content) {
          var fn = new Function(
            res.content +
            '\nreturn { classGroups: (typeof CLASS_GROUPS !== "undefined" ? CLASS_GROUPS : null),' +
            ' classGroupsMeta: (typeof CLASS_GROUPS_META !== "undefined" ? CLASS_GROUPS_META : null) };'
          );
          var parsed = fn();
          if (parsed) {
            if (parsed.classGroups) window.CLASS_GROUPS = parsed.classGroups;
            if (parsed.classGroupsMeta) window.CLASS_GROUPS_META = parsed.classGroupsMeta;
          }
        }
      } catch (_) {}
    }

    // 2. Collect all classes and students
    var studentsList = [];
    var classStudentCounts = {};

    var metaSource = (window.CLASS_GROUPS_META && typeof window.CLASS_GROUPS_META === 'object') ? window.CLASS_GROUPS_META : null;
    var groupsSource = (window.CLASS_GROUPS && typeof window.CLASS_GROUPS === 'object') ? window.CLASS_GROUPS : null;

    if (groupsSource) {
      Object.keys(groupsSource).forEach(function(cid) {
        if (cid === '_meta' || cid.startsWith('_')) return;
        var g = groupsSource[cid];
        var cName = (metaSource && metaSource[cid] && metaSource[cid].name) || (g && g.name) || cid;
        var level = (metaSource && metaSource[cid] && metaSource[cid].level) || (g && g.level) || '';
        var arr = Array.isArray(g) ? g : ((g && g.students) || []);
        classStudentCounts[cid] = arr.length;

        arr.forEach(function(st) {
          if (!st) return;
          var sId = typeof st === 'string' ? st : (st.id || st.uuid || st.name);
          var sName = typeof st === 'object' ? ([st.firstName, st.lastName].filter(Boolean).join(' ') || st.customName || st.name || sId) : sId;
          if (sId) {
            studentsList.push({
              id: sId,
              name: sName,
              classId: cid,
              className: cName,
              level: level
            });
          }
        });
      });
    }

    if (typeof window.STUDENTS_ROSTER !== 'undefined' && Array.isArray(window.STUDENTS_ROSTER)) {
      window.STUDENTS_ROSTER.forEach(function(st) {
        if (!st || (!st.uuid && !st.id)) return;
        var sId = st.uuid || st.id;
        if (studentsList.some(function(x) { return x.id === sId; })) return;
        var sName = ([st.firstName, st.lastName].filter(Boolean).join(' ') || st.customName || st.name || sId).trim();
        var primaryGroup = (st.enrollments && st.enrollments[0] && st.enrollments[0].groupName) || st.adminClass || 'general';
        var cName = primaryGroup;
        if (groupsSource && groupsSource[primaryGroup] && groupsSource[primaryGroup].name) {
          cName = groupsSource[primaryGroup].name;
        }
        studentsList.push({
          id: sId,
          name: sName,
          classId: primaryGroup,
          className: cName,
          level: st.level || ''
        });
        classStudentCounts[primaryGroup] = (classStudentCounts[primaryGroup] || 0) + 1;
      });
    }

    // 3. Populate Class Select Dropdown
    if (classFilterSelect) {
      var currentVal = classFilterSelect.value || 'all';
      var optsHtml = '<option value="all">All Classes (' + studentsList.length + ' students)</option>';
      var seenClasses = new Set();
      studentsList.forEach(function(st) {
        if (st.classId && !seenClasses.has(st.classId)) {
          seenClasses.add(st.classId);
          var count = classStudentCounts[st.classId] || 0;
          optsHtml += '<option value="' + escHtml(st.classId) + '">' + escHtml(st.className || st.classId) + ' (' + count + ')</option>';
        }
      });
      classFilterSelect.innerHTML = optsHtml;
      if (Array.from(classFilterSelect.options).some(function(o) { return o.value === currentVal; })) {
        classFilterSelect.value = currentVal;
      } else {
        classFilterSelect.value = 'all';
        _ueDosSelectedClass = 'all';
      }
    }

    if (!studentsList.length) {
      container.innerHTML = '<div class="ue-empty">' + escHtml(tt('fmDosNoStudents', 'No students found in the roster.')) + '</div>';
      var countEl = document.getElementById('ueDosCount');
      if (countEl) countEl.textContent = '0 students';
      return;
    }

    // 4. Load full academic dossiers for all students asynchronously
    var loadedDossiers = await Promise.all(studentsList.map(async function(st) {
      var dossier = null;
      if (window.LinksService && typeof window.LinksService.getStudentAcademicDossier === 'function') {
        try {
          dossier = await window.LinksService.getStudentAcademicDossier(st.id, {
            classId: st.classId,
            className: st.className,
            studentName: st.name,
            level: st.level
          });
        } catch (_) {}
      }
      return {
        id: st.id,
        name: st.name,
        classId: st.classId,
        className: st.className,
        level: st.level,
        dossier: dossier
      };
    }));

    _ueDossiersCached = loadedDossiers;
    ueRenderDossiersList();
  };

  function ueRenderDossiersList() {
    var container = document.getElementById('ueDossiersList');
    var countEl = document.getElementById('ueDosCount');
    if (!container) return;

    var filtered = _ueDossiersCached.filter(function(item) {
      if (_ueDosSelectedClass !== 'all' && item.classId !== _ueDosSelectedClass) {
        return false;
      }
      if (_ueDosSearchQuery) {
        var q = _ueDosSearchQuery.toLowerCase();
        var match = (item.name && item.name.toLowerCase().includes(q)) ||
                    (item.id && item.id.toLowerCase().includes(q)) ||
                    (item.className && item.className.toLowerCase().includes(q));
        if (!match) return false;
      }
      return true;
    });

    // Sort items
    filtered.sort(function(a, b) {
      if (_ueDosSortOrder === 'name-asc') {
        return (a.name || '').localeCompare(b.name || '');
      }
      if (_ueDosSortOrder === 'name-desc') {
        return (b.name || '').localeCompare(a.name || '');
      }
      if (_ueDosSortOrder === 'class-asc') {
        return (a.className || '').localeCompare(b.className || '') || (a.name || '').localeCompare(b.name || '');
      }
      if (_ueDosSortOrder === 'gpa-desc') {
        var aG = extractDossierAvg(a.dossier);
        var bG = extractDossierAvg(b.dossier);
        return (bG != null ? bG : -1) - (aG != null ? aG : -1);
      }
      if (_ueDosSortOrder === 'gpa-asc') {
        var aG2 = extractDossierAvg(a.dossier);
        var bG2 = extractDossierAvg(b.dossier);
        return (aG2 != null ? aG2 : 999) - (bG2 != null ? bG2 : 999);
      }
      if (_ueDosSortOrder === 'evals-desc') {
        var aE = (a.dossier && a.dossier.evaluations && a.dossier.evaluations.length) || 0;
        var bE = (b.dossier && b.dossier.evaluations && b.dossier.evaluations.length) || 0;
        return bE - aE;
      }
      return 0;
    });

    if (countEl) countEl.textContent = filtered.length + ' ' + (filtered.length === 1 ? 'student' : 'students');

    if (!filtered.length) {
      container.innerHTML = '<div class="ue-empty">' + escHtml(tt('fmDosNoStudents', 'No student dossiers found matching your search.')) + '</div>';
      return;
    }

    var frag = document.createDocumentFragment();
    filtered.forEach(function(item) {
      var d = item.dossier;
      var gs = d ? d.gradesSummary : null;
      var evals = (d && d.evaluations) ? d.evaluations : [];
      var comps = (d && d.competences) ? d.competences : [];
      var lessons = (d && d.lessons) ? d.lessons : [];
      var docs = (d && d.documents) ? d.documents : [];
      var boards = (d && d.boards) ? d.boards : [];
      var totalWork = docs.length + boards.length;

      var computedAvg = extractDossierAvg(d);
      var gpaVal = computedAvg != null ? Number(computedAvg).toFixed(1) : '--';
      var gpaColor = computedAvg != null ? getGradeColorClass(computedAvg, 6) : 'neutral';

      var card = document.createElement('div');
      card.className = 'ue-dos-card';

      var recentEvalsHtml = '';
      if (evals.length > 0) {
        var evalChips = evals.slice(0, 4).map(function(ev) {
          var raw = ev.score != null ? ev.score : (ev.overrideScore != null ? ev.overrideScore : (ev.points != null ? ev.points : (ev.meta && ev.meta.score != null ? ev.meta.score : '')));
          var scNum = parseScoreValue(raw);
          var maxScore = parseScoreValue(ev.maxScore || (ev.meta && ev.meta.maxScore)) || 6;
          var scCls = scNum != null ? getGradeColorClass(scNum, maxScore) : 'neutral';
          var scoreBadge = raw !== '' && raw != null ? ('<span class="ue-dos-eval-score ' + scCls + '">' + escHtml(String(raw)) + '</span>') : '';
          return '<span class="ue-dos-eval-chip">' + escHtml(ev.title || ev.name || 'Test') + ' ' + scoreBadge + '</span>';
        }).join('');
        recentEvalsHtml = '<div class="ue-dos-recent-evals"><span style="font-size:0.72rem;font-weight:700;color:#666;">Recent Tests:</span>' + evalChips + '</div>';
      }

      card.innerHTML =
        '<div class="ue-dos-hdr">' +
          '<div class="ue-dos-hdr-left">' +
            '<div class="ue-dos-avatar">' + escHtml(getInitials(item.name)) + '</div>' +
            '<div class="ue-dos-id-block">' +
              '<div class="ue-dos-name-row">' +
                '<span class="ue-dos-name">' + escHtml(item.name) + '</span>' +
                '<span class="ue-dos-badge class">' + escHtml(item.className || item.classId) + '</span>' +
                (item.level ? ('<span class="ue-dos-badge level">Level ' + escHtml(item.level) + '</span>') : '') +
              '</div>' +
              '<div class="ue-dos-meta">ID: ' + escHtml(item.id) + '</div>' +
            '</div>' +
          '</div>' +
          '<div class="ue-dos-gpa-badge ' + gpaColor + '">' +
            '<span class="ue-dos-gpa-val">' + gpaVal + '</span>' +
            '<span class="ue-dos-gpa-lbl">' + (gpaVal !== '--' ? 'GPA' : 'NO MARKS') + '</span>' +
          '</div>' +
        '</div>' +
        '<div class="ue-dos-kpi-grid">' +
          '<div class="ue-dos-kpi-item"><span class="ue-dos-kpi-num">' + evals.length + '</span> evaluations</div>' +
          '<div class="ue-dos-kpi-item"><span class="ue-dos-kpi-num">' + comps.length + '</span> competences</div>' +
          '<div class="ue-dos-kpi-item"><span class="ue-dos-kpi-num">' + lessons.length + '</span> lessons</div>' +
          '<div class="ue-dos-kpi-item"><span class="ue-dos-kpi-num">' + totalWork + '</span> mindmaps & docs</div>' +
          '<div class="ue-dos-kpi-item"><span class="ue-dos-kpi-num" style="color:#059669;">' + (d && d.participationSummary ? ((d.participationSummary.netScore > 0 ? '+' : '') + (d.participationSummary.netScore || 0) + ' pts') : '0 pts') + '</span> participation</div>' +
        '</div>' +
        recentEvalsHtml +
        '<div class="ue-dos-actions">' +
          '<button type="button" class="ue-dos-btn primary js-btn-open-dossier">' + escHtml(tt('ueBtnDossier', 'Open Dossier')) + '</button>' +
          '<button type="button" class="ue-dos-btn export js-btn-export-dossier">' + escHtml(tt('tcExportBtnDownload', 'Export Studio')) + '</button>' +
          '<button type="button" class="ue-dos-btn js-btn-gradesheet">' + escHtml(tt('ueCatGrades', 'Grades')) + '</button>' +
          '<button type="button" class="ue-dos-btn js-btn-tags">' + escHtml(tt('ueBtnManageTags', 'Links & Tags')) + '</button>' +
        '</div>';

      // Attach button actions
      card.querySelector('.js-btn-open-dossier').addEventListener('click', function() {
        if (window.TagLinkModal && typeof window.TagLinkModal.openStudentDossier === 'function') {
          window.TagLinkModal.openStudentDossier(item.id, { title: item.name });
        }
      });

      card.querySelector('.js-btn-export-dossier').addEventListener('click', async function() {
        if (window.TagLinkModal && typeof window.TagLinkModal.openDossierPdfExportModal === 'function') {
          var targetDos = item.dossier;
          if (!targetDos && window.LinksService && typeof window.LinksService.getStudentAcademicDossier === 'function') {
            targetDos = await window.LinksService.getStudentAcademicDossier(item.id, {
              classId: item.classId,
              className: item.className,
              studentName: item.name,
              level: item.level
            });
          }
          if (targetDos) {
            window.TagLinkModal.openDossierPdfExportModal(targetDos);
          }
        }
      });

      card.querySelector('.js-btn-gradesheet').addEventListener('click', function() {
        if (window.Desktop && typeof window.Desktop.openTool === 'function') {
          window.Desktop.openTool('grade-sheet.html', { query: { classId: item.classId, studentId: item.id } });
        } else {
          window.open('pages/grade-sheet.html?classId=' + encodeURIComponent(item.classId) + '&studentId=' + encodeURIComponent(item.id), '_blank');
        }
      });

      card.querySelector('.js-btn-tags').addEventListener('click', function() {
        if (window.TagLinkModal) {
          TagLinkModal.open({
            urn: 'cmt:student:' + item.id,
            title: item.name,
            subtitle: 'Student • ' + item.className,
            onUpdate: function() {
              ueLoadDossiers();
            }
          });
        }
      });

      frag.appendChild(card);
    });

    container.replaceChildren(frag);
  }

  // Category & Tab filter handlers
  document.addEventListener('DOMContentLoaded', function() {
    var openWizardBtn = document.getElementById('ueOpenWizardBtn');
    if (openWizardBtn) {
      openWizardBtn.addEventListener('click', function() {
        if (window.LinkWizard && typeof window.LinkWizard.open === 'function') {
          window.LinkWizard.open({
            defaultTag: _ueActiveTag || '',
            onComplete: function() {
              if (_ueActiveNavTab === 'dossiers') ueLoadDossiers();
              else ueLoadTagsList(_ueActiveTag);
            }
          });
        }
      });
    }

    var tabBtnTags = document.getElementById('ueNavTabTagsBtn');
    var tabBtnDossiers = document.getElementById('ueNavTabDossiersBtn');

    if (tabBtnTags) {
      tabBtnTags.addEventListener('click', function() {
        window.switchUeNavTab('tags');
      });
    }
    if (tabBtnDossiers) {
      tabBtnDossiers.addEventListener('click', function() {
        window.switchUeNavTab('dossiers');
      });
    }

    var catBtns = document.querySelectorAll('.ue-cat-btn');
    catBtns.forEach(function(btn) {
      btn.addEventListener('click', function() {
        catBtns.forEach(function(b) { b.classList.remove('active'); });
        btn.classList.add('active');
        _ueActiveCategory = btn.dataset.cat || 'all';
        ueRenderResources();
      });
    });

    var searchBox = document.getElementById('ueSearchBox');
    if (searchBox) {
      searchBox.addEventListener('input', function() {
        if (_ueSearchDebounce) clearTimeout(_ueSearchDebounce);
        _ueSearchDebounce = setTimeout(function() {
          _ueSearchQuery = (searchBox.value || '').trim();
          ueRenderResources();
        }, 150);
      });
    }

    var ueModal = document.getElementById('unitExplorerModal');
    if (ueModal) {
      ueModal.addEventListener('click', function(e) {
        if (e.target === ueModal) closeUnitExplorerModal();
      });
    }

    window.addEventListener('keydown', function(e) {
      if (e.key === 'Escape') {
        var modal = document.getElementById('unitExplorerModal');
        if (modal && modal.classList.contains('open')) {
          closeUnitExplorerModal();
        }
      }
    });

    // Real-time synchronization on link/tag updates
    window.addEventListener('cmt-links-changed', function() {
      if (typeof sbScheduleSync === 'function') {
        sbScheduleSync({ tags: true });
      }
      var modal = document.getElementById('unitExplorerModal');
      if (modal && modal.classList.contains('open')) {
        if (_ueActiveNavTab === 'dossiers') {
          ueLoadDossiers();
        } else {
          ueLoadTagsList(_ueActiveTag);
        }
      }
    });
  });

  window.ueLoadTagsList = ueLoadTagsList;
  window.getUeActiveTag = function() { return _ueActiveTag; };
})();
