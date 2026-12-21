/**
 * list-merge-modal.js — Two-step Smart List Analysis & Merge Modal controller for Manage Database.
 */
(function (global) {
  'use strict';

  const STATE = {
    step: 'select', // 'select' | 'analyze'
    activeTab: 'conflicts', // 'conflicts' | 'senses' | 'dupes' | 'roots'
    analysis: null,
    resolutions: {}, // groupId -> { action, entryIndex, fieldOverrides }
    aiSuggestions: {}, // groupId -> { action, reason, resolvedFields }
    aiRunning: false,
    checkedFis: [],
    targetMode: 'existing',
    targetFi: -1,
    targetNewName: '',
    deleteSources: false,
    bound: false
  };

  function $(id) {
    return document.getElementById(id);
  }

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function bridge() {
    return global.MdbListMergeBridge || {};
  }

  function t(key, fallback) {
    const b = bridge();
    if (typeof b.t === 'function') {
      const res = b.t(key);
      if (res && res !== key) return res;
    }
    if (global.i18n && typeof global.i18n.t === 'function') {
      const res2 = global.i18n.t(key);
      if (res2 && res2 !== key) return res2;
    }
    return fallback !== undefined ? fallback : key;
  }

  function tFmt(key, vars, fallback) {
    const b = bridge();
    if (typeof b.tFmt === 'function') {
      const res = b.tFmt(key, vars);
      if (res && res !== key) return res;
    }
    let out = t(key, fallback || key);
    if (vars && typeof vars === 'object') {
      Object.keys(vars).forEach(k => {
        out = out.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      });
    }
    return out;
  }

  function formatVal(val) {
    if (val === undefined || val === null || val === '') return '<span class="lm-empty-val">—</span>';
    if (Array.isArray(val)) {
      if (val.length === 0) return '<span class="lm-empty-val">—</span>';
      return esc(val.join(' · '));
    }
    if (typeof val === 'object') return esc(JSON.stringify(val));
    return esc(String(val));
  }

  function getLoadedFiles() {
    const S = bridge().S;
    if (!S || !Array.isArray(S.files)) return [];
    return S.files.filter(f => f.status === 'loaded');
  }

  function setStep(step) {
    STATE.step = step;
    const modal = document.querySelector('#merge-bg .lm-modal');
    if (modal) modal.classList.toggle('is-analyze', step === 'analyze');

    const stepSelect = $('merge-step-select');
    const stepAnalyze = $('merge-step-analyze');
    if (stepSelect) stepSelect.classList.toggle('hidden', step !== 'select');
    if (stepAnalyze) stepAnalyze.classList.toggle('hidden', step !== 'analyze');

    const btnAnalyze = $('merge-analyze-btn');
    const btnBack = $('merge-back-btn');
    const btnSave = $('merge-save-btn');
    if (btnAnalyze) btnAnalyze.classList.toggle('hidden', step !== 'select');
    if (btnBack) btnBack.classList.toggle('hidden', step !== 'analyze');
    if (btnSave) btnSave.classList.toggle('hidden', step !== 'analyze');

    updateSaveButtonStyle();
  }

  function updateSaveButtonStyle() {
    const btnSave = $('merge-save-btn');
    const delChk = $('merge-delete-sources');
    if (!btnSave) return;
    const del = Boolean(delChk && delChk.checked);
    btnSave.classList.toggle('btn-danger', del);
    btnSave.classList.toggle('btn-primary', !del);
  }

  function bindEventsOnce() {
    if (STATE.bound) return;
    const bg = $('merge-bg');
    if (!bg) return;
    STATE.bound = true;

    bg.addEventListener('click', function (e) {
      if (e.target === bg) {
        close();
        return;
      }

      const tabBtn = e.target.closest('[data-lm-tab]');
      if (tabBtn) {
        STATE.activeTab = tabBtn.getAttribute('data-lm-tab');
        renderAnalysisTab();
        return;
      }

      const actionBtn = e.target.closest('[data-lm-action]');
      if (actionBtn) {
        handleAction(actionBtn.getAttribute('data-lm-action'), actionBtn);
        return;
      }

      const pickFieldBtn = e.target.closest('[data-lm-pick-field]');
      if (pickFieldBtn) {
        const gid = pickFieldBtn.getAttribute('data-lm-group');
        const fieldKey = pickFieldBtn.getAttribute('data-lm-pick-field');
        const optIdx = Number(pickFieldBtn.getAttribute('data-lm-opt-idx'));
        pickFieldOption(gid, fieldKey, optIdx);
      }
    });

    bg.addEventListener('change', function (e) {
      const target = e.target;
      if (!target) return;
      if (target.classList.contains('merge-file-cb')) {
        updateMergeInfo();
      } else if (target.name === 'merge-target') {
        updateMergeTarget();
      } else if (target.id === 'merge-delete-sources') {
        STATE.deleteSources = Boolean(target.checked);
        updateSaveButtonStyle();
      } else if (target.matches('[data-lm-res-select]')) {
        const gid = target.getAttribute('data-lm-res-select');
        setGroupAction(gid, target.value);
      }
    });
  }

  function handleAction(action, btn) {
    if (action === 'close') {
      close();
    } else if (action === 'select-all') {
      document.querySelectorAll('.merge-file-cb').forEach(cb => { cb.checked = true; });
      updateMergeInfo();
    } else if (action === 'select-none') {
      document.querySelectorAll('.merge-file-cb').forEach(cb => { cb.checked = false; });
      updateMergeInfo();
    } else if (action === 'analyze') {
      runAnalysis();
    } else if (action === 'back') {
      $('merge-err').textContent = '';
      setStep('select');
    } else if (action === 'save') {
      commitMerge();
    } else if (action === 'auto-merge-complementary') {
      autoMergeComplementary();
    } else if (action === 'ai-analyze') {
      runAiAnalysis();
    } else if (action === 'apply-ai') {
      const gid = btn.getAttribute('data-lm-group');
      applyAiSuggestion(gid);
    }
  }

  function open() {
    bindEventsOnce();
    const b = bridge();
    const S = b.S;
    if (!S) return;

    const loaded = getLoadedFiles();
    if (loaded.length < 2) {
      if (typeof b.showToast === 'function') b.showToast(t('mdbAlertLoad2Files', 'Load at least 2 files first.'));
      return;
    }

    const checklist = $('merge-checklist');
    if (checklist) {
      checklist.innerHTML = loaded.map(f => {
        const fi = S.files.indexOf(f);
        return `<label class="lm-file-row">
          <input type="checkbox" class="merge-file-cb" value="${fi}" checked>
          <span class="lm-file-name" title="${esc(f.name)}">${esc(f.name)}</span>
          <span class="lm-file-count">${f.records.length}</span>
        </label>`;
      }).join('');
    }

    $('merge-new-name').value = '';
    $('merge-err').textContent = '';
    const existingRadio = document.querySelector('input[name="merge-target"][value="existing"]');
    if (existingRadio) existingRadio.checked = true;
    const delChk = $('merge-delete-sources');
    if (delChk) delChk.checked = false;

    STATE.analysis = null;
    STATE.resolutions = {};
    STATE.aiSuggestions = {};
    STATE.aiRunning = false;
    STATE.deleteSources = false;

    updateMergeTarget();
    updateMergeInfo();
    setStep('select');
    $('merge-bg').classList.remove('hidden');
  }

  function close() {
    if (STATE.aiRunning && global.SlmService && typeof global.SlmService.abort === 'function') {
      try { global.SlmService.abort(); } catch (_) {}
      STATE.aiRunning = false;
    }
    $('merge-bg').classList.add('hidden');
  }

  function updateMergeTarget() {
    const isNew = document.querySelector('input[name="merge-target"]:checked')?.value === 'new';
    $('merge-existing-wrap').classList.toggle('hidden', isNew);
    $('merge-new-wrap').classList.toggle('hidden', !isNew);
  }

  function updateMergeInfo() {
    const S = bridge().S;
    if (!S) return;
    const checked = [...document.querySelectorAll('.merge-file-cb:checked')];
    const total = checked.reduce((s, cb) => s + (S.files[Number(cb.value)]?.records.length || 0), 0);
    const infoEl = $('merge-info');
    if (infoEl) {
      infoEl.textContent = checked.length
        ? tFmt(checked.length === 1 ? 'mdbMergeInfo1' : 'mdbMergeInfoN', { n: checked.length, total })
        : t('mdbMergeInfoSelect', 'Select at least 2 files.');
    }

    const sel = $('merge-target-file');
    if (sel) {
      const prevVal = sel.value;
      sel.innerHTML = checked.map(cb => {
        const fi = Number(cb.value);
        const f = S.files[fi];
        return `<option value="${fi}">${esc(f.name)} (${f.records.length})</option>`;
      }).join('');
      if ([...sel.options].some(o => o.value === prevVal)) sel.value = prevVal;
    }
  }

  function validateStep1() {
    const S = bridge().S;
    const err = $('merge-err');
    err.textContent = '';

    const checkedFis = [...document.querySelectorAll('.merge-file-cb:checked')].map(cb => Number(cb.value));
    if (checkedFis.length < 2) {
      err.textContent = t('mdbErrSelect2Files', 'Select at least 2 files to merge.');
      return null;
    }

    const isNew = document.querySelector('input[name="merge-target"]:checked')?.value === 'new';
    if (isNew) {
      let name = $('merge-new-name').value.trim();
      if (!name) {
        err.textContent = t('mdbErrEnterFileName', 'Enter a file name.');
        return null;
      }
      if (!name.endsWith('.js')) name += '.js';
      if (S.files.find(f => f.name === name)) {
        err.textContent = t('mdbErrMergeFileExists', 'A file with that name already exists.');
        return null;
      }
      return { checkedFis, isNew: true, targetFi: -1, targetName: name };
    }

    const targetFi = Number($('merge-target-file').value);
    if (!S.files[targetFi]) {
      err.textContent = t('mdbErrSelect2Files', 'Select a target file.');
      return null;
    }
    return { checkedFis, isNew: false, targetFi, targetName: S.files[targetFi].name };
  }

  function initDefaultResolutions(analysis) {
    const res = {};
    analysis.exactDupes.forEach(g => {
      res[g.id] = { action: 'dedup' };
    });
    analysis.sameWordSameSense.forEach(g => {
      res[g.id] = { action: 'smart_merge', fieldOverrides: {} };
    });
    analysis.sameWordDiffSense.forEach(g => {
      res[g.id] = { action: 'keep_separate', fieldOverrides: {} };
    });
    return res;
  }

  function runAnalysis() {
    const cfg = validateStep1();
    if (!cfg) return;
    const b = bridge();
    const S = b.S;
    const Analyzer = global.MdbListMergeAnalyzer;
    if (!Analyzer) return;

    STATE.checkedFis = cfg.checkedFis;
    STATE.targetMode = cfg.isNew ? 'new' : 'existing';
    STATE.targetFi = cfg.targetFi;
    STATE.targetNewName = cfg.targetName;
    STATE.deleteSources = Boolean($('merge-delete-sources')?.checked);

    const files = cfg.checkedFis.map(fi => ({
      fi,
      name: S.files[fi].name,
      records: S.files[fi].records
    }));

    const analysis = Analyzer.analyzeLists(files, S.typeKey);
    STATE.analysis = analysis;
    STATE.resolutions = initDefaultResolutions(analysis);
    STATE.aiSuggestions = {};

    // Pick best initial tab
    if (analysis.sameWordSameSense.length > 0) {
      STATE.activeTab = 'conflicts';
    } else if (analysis.sameWordDiffSense.length > 0) {
      STATE.activeTab = 'senses';
    } else if (analysis.exactDupes.length > 0) {
      STATE.activeTab = 'dupes';
    } else if (analysis.rootOverlaps.length > 0) {
      STATE.activeTab = 'roots';
    } else {
      STATE.activeTab = 'conflicts';
    }

    setStep('analyze');
    renderSummaryKpis();
    renderAnalysisTab();
  }

  function computeEstimatedOutput() {
    const Analyzer = global.MdbListMergeAnalyzer;
    const b = bridge();
    if (!STATE.analysis || !Analyzer) return 0;
    return Analyzer.buildMergedRecords(STATE.analysis, STATE.resolutions, b.S?.typeKey).length;
  }

  function renderSummaryKpis() {
    const el = $('lm-kpi-strip');
    if (!el || !STATE.analysis) return;
    const st = STATE.analysis.stats;
    const estOut = computeEstimatedOutput();

    el.innerHTML = `
      <div class="lm-kpi">
        <span class="lm-kpi-val">${st.totalInputRecords} &rarr; <strong id="lm-est-out">${estOut}</strong></span>
        <span class="lm-kpi-lbl">${esc(t('mdbLmKpiRecords', 'Input -> Merged'))}</span>
      </div>
      <div class="lm-kpi lm-kpi-sage">
        <span class="lm-kpi-val">${st.exactDupeRecordsRemoved}</span>
        <span class="lm-kpi-lbl">${esc(t('mdbLmKpiDupes', 'Exact Dupes Removed'))}</span>
      </div>
      <div class="lm-kpi ${st.conflictCount > 0 ? 'lm-kpi-amber' : ''}">
        <span class="lm-kpi-val">${st.conflictCount} / ${st.sameWordSameSenseCount}</span>
        <span class="lm-kpi-lbl">${esc(t('mdbLmKpiConflicts', 'Conflicts / Overlaps'))}</span>
      </div>
      <div class="lm-kpi lm-kpi-slate">
        <span class="lm-kpi-val">${st.sameWordDiffSenseCount}</span>
        <span class="lm-kpi-lbl">${esc(t('mdbLmKpiDiffSenses', 'Different Senses'))}</span>
      </div>
      <div class="lm-kpi lm-kpi-violet">
        <span class="lm-kpi-val">${st.rootOverlapCount}</span>
        <span class="lm-kpi-lbl">${esc(t('mdbLmKpiRoots', 'Root Overlaps'))}</span>
      </div>
    `;

    // Update tab counts
    const counts = {
      conflicts: st.sameWordSameSenseCount,
      senses: st.sameWordDiffSenseCount,
      dupes: st.exactDupeGroups,
      roots: st.rootOverlapCount
    };
    Object.keys(counts).forEach(k => {
      const badge = $('lm-tab-cnt-' + k);
      if (badge) badge.textContent = String(counts[k]);
    });

    const rootsTab = document.querySelector('[data-lm-tab="roots"]');
    if (rootsTab) {
      rootsTab.classList.toggle('hidden', bridge().S?.typeKey !== 'wordbanks');
    }
  }

  function updateEstimatedOutputInPlace() {
    const outEl = $('lm-est-out');
    if (outEl) outEl.textContent = String(computeEstimatedOutput());
  }

  function setGroupAction(gid, action) {
    if (!STATE.resolutions[gid]) STATE.resolutions[gid] = { action, fieldOverrides: {} };
    STATE.resolutions[gid].action = action;
    const card = document.querySelector(`.lm-card[data-lm-group="${gid}"]`);
    if (card) {
      card.classList.toggle('is-skipped', action === 'skip');
      card.classList.toggle('is-separate', action === 'keep_separate');
    }
    updateEstimatedOutputInPlace();
  }

  function pickFieldOption(gid, fieldKey, optIdx) {
    const grp = STATE.analysis?.sameWordSameSense.find(g => g.id === gid);
    if (!grp) return;
    const conflict = grp.conflicts.find(c => c.key === fieldKey);
    if (!conflict || !conflict.options[optIdx]) return;

    if (!STATE.resolutions[gid]) STATE.resolutions[gid] = { action: 'smart_merge', fieldOverrides: {} };
    STATE.resolutions[gid].action = 'smart_merge';
    if (!STATE.resolutions[gid].fieldOverrides) STATE.resolutions[gid].fieldOverrides = {};
    STATE.resolutions[gid].fieldOverrides[fieldKey] = conflict.options[optIdx].value;

    // In-place DOM update on the conflict row buttons and select
    const card = document.querySelector(`.lm-card[data-lm-group="${gid}"]`);
    if (card) {
      const btns = card.querySelectorAll(`[data-lm-pick-field="${CSS.escape(fieldKey)}"]`);
      btns.forEach(btn => {
        btn.classList.toggle('is-picked', Number(btn.getAttribute('data-lm-opt-idx')) === optIdx);
      });
      const sel = card.querySelector(`[data-lm-res-select="${gid}"]`);
      if (sel && sel.value !== 'smart_merge') sel.value = 'smart_merge';
    }
    updateEstimatedOutputInPlace();
  }

  function autoMergeComplementary() {
    if (!STATE.analysis) return;
    let count = 0;
    STATE.analysis.sameWordSameSense.forEach(g => {
      if (!g.hasConflict) {
        STATE.resolutions[g.id] = { action: 'smart_merge', fieldOverrides: {} };
        count++;
      }
    });
    renderAnalysisTab();
    updateEstimatedOutputInPlace();
    const b = bridge();
    if (typeof b.showToast === 'function') {
      b.showToast(tFmt('mdbLmAutoMergedToast', { n: count }, `Smart-merged ${count} complementary entries.`));
    }
  }

  function applyAiSuggestion(gid) {
    const sug = STATE.aiSuggestions[gid];
    if (!sug) return;
    if (!STATE.resolutions[gid]) STATE.resolutions[gid] = { action: 'smart_merge', fieldOverrides: {} };
    if (sug.action) STATE.resolutions[gid].action = sug.action;
    if (sug.resolvedFields && typeof sug.resolvedFields === 'object') {
      STATE.resolutions[gid].fieldOverrides = Object.assign({}, STATE.resolutions[gid].fieldOverrides, sug.resolvedFields);
    }
    renderAnalysisTab();
    updateEstimatedOutputInPlace();
  }

  async function runAiAnalysis() {
    if (STATE.aiRunning || !STATE.analysis) return;
    const b = bridge();
    if (!global.SlmService || typeof global.SlmService.generateJson !== 'function') {
      if (typeof b.showToast === 'function') b.showToast(t('mdbLmAiUnavailable', 'Local AI service is not available.'), true);
      return;
    }

    const activeModel = typeof global.SlmService.getActiveModel === 'function' ? global.SlmService.getActiveModel() : '';
    if (!activeModel) {
      if (global.SlmModelModal && typeof global.SlmModelModal.open === 'function') {
        global.SlmModelModal.open();
      } else if (typeof b.showToast === 'function') {
        b.showToast(t('mdbLmAiNoModel', 'Select and load a local AI model first.'), true);
      }
      return;
    }

    const targets = [
      ...STATE.analysis.sameWordSameSense.filter(g => g.hasConflict),
      ...STATE.analysis.sameWordDiffSense
    ];

    if (targets.length === 0) {
      if (typeof b.showToast === 'function') b.showToast(t('mdbLmAiNothingToAnalyze', 'No conflicts or ambiguous senses to analyze.'));
      return;
    }

    const statusEl = $('lm-ai-status');
    const aiBtn = $('lm-ai-analyze-btn');
    STATE.aiRunning = true;
    if (aiBtn) aiBtn.disabled = true;
    if (statusEl) statusEl.textContent = t('mdbLmAiRunning', 'Analyzing conflicts with AI...');

    const Analyzer = global.MdbListMergeAnalyzer;
    const batchSize = 6;
    let analyzedCount = 0;

    try {
      for (let i = 0; i < targets.length; i += batchSize) {
        if (!STATE.aiRunning) break;
        const chunk = targets.slice(i, i + batchSize);
        if (statusEl) {
          statusEl.textContent = tFmt('mdbLmAiProgress', { done: i, total: targets.length }, `Analyzing ${i}/${targets.length}...`);
        }
        const prompt = Analyzer.buildAiConflictPrompt(chunk, b.S?.typeKey);
        const res = await global.SlmService.generateJson({
          prompt,
          expectObject: true,
          maxNewTokens: 600,
          temperature: 0.1
        });
        if (res && res.ok) {
          const parsed = Analyzer.parseAiConflictResponse(res.data || res.rawText);
          Object.keys(parsed).forEach(gid => {
            STATE.aiSuggestions[gid] = parsed[gid];
            analyzedCount++;
          });
        }
      }
      if (statusEl) {
        statusEl.textContent = tFmt('mdbLmAiDone', { n: analyzedCount }, `AI analyzed ${analyzedCount} item(s).`);
      }
      renderAnalysisTab();
    } catch (err) {
      if (statusEl) statusEl.textContent = t('mdbLmAiError', 'AI analysis stopped or failed.');
      if (typeof b.showToast === 'function') b.showToast(String(err && err.message ? err.message : err), true);
    } finally {
      STATE.aiRunning = false;
      if (aiBtn) aiBtn.disabled = false;
    }
  }

  function renderAnalysisTab() {
    document.querySelectorAll('[data-lm-tab]').forEach(btn => {
      btn.classList.toggle('is-active', btn.getAttribute('data-lm-tab') === STATE.activeTab);
    });

    const container = $('lm-list-wrap');
    if (!container || !STATE.analysis) return;

    if (STATE.activeTab === 'conflicts') {
      renderConflictsTab(container);
    } else if (STATE.activeTab === 'senses') {
      renderSensesTab(container);
    } else if (STATE.activeTab === 'dupes') {
      renderDupesTab(container);
    } else if (STATE.activeTab === 'roots') {
      renderRootsTab(container);
    }
  }

  function renderAiBanner(gid) {
    const sug = STATE.aiSuggestions[gid];
    if (!sug) return '';
    return `<div class="lm-ai-banner">
      <span class="lm-ai-pill">${esc(t('mdbLmAiSuggestion', 'AI Suggestion'))}: ${esc(sug.action)}</span>
      <span class="lm-ai-reason">${esc(sug.reason)}</span>
      <button type="button" class="btn btn-secondary btn-xs" data-lm-action="apply-ai" data-lm-group="${esc(gid)}">${esc(t('mdbLmApplyAi', 'Apply'))}</button>
    </div>`;
  }

  function renderConflictsTab(container) {
    const groups = STATE.analysis.sameWordSameSense;
    if (groups.length === 0) {
      container.innerHTML = `<div class="lm-empty">${esc(t('mdbLmNoConflicts', 'No overlapping entries with differences found across these lists.'))}</div>`;
      return;
    }

    container.innerHTML = groups.map(grp => {
      const res = STATE.resolutions[grp.id] || { action: 'smart_merge', fieldOverrides: {} };
      const overrides = res.fieldOverrides || {};
      const badgeClass = grp.hasConflict ? 'lm-badge-amber' : 'lm-badge-sage';
      const badgeText = grp.hasConflict
        ? tFmt('mdbLmConflictBadge', { n: grp.conflicts.length }, `${grp.conflicts.length} conflict(s)`)
        : t('mdbLmComplementaryBadge', 'Complementary');

      const fileChips = grp.entries.map(e => `<span class="lm-file-chip">${esc(e.fileName)}</span>`).join('');

      const conflictRows = grp.conflicts.map(c => {
        const chosenVal = Object.prototype.hasOwnProperty.call(overrides, c.key) ? overrides[c.key] : null;
        return `<div class="lm-diff-row">
          <div class="lm-diff-key">${esc(c.key)}</div>
          <div class="lm-diff-opts">
            ${c.options.map((opt, idx) => {
              const isPicked = chosenVal !== null && JSON.stringify(chosenVal) === JSON.stringify(opt.value);
              return `<button type="button" class="lm-opt-btn ${isPicked ? 'is-picked' : ''}"
                data-lm-pick-field="${esc(c.key)}" data-lm-group="${esc(grp.id)}" data-lm-opt-idx="${idx}">
                <span class="lm-opt-src">${esc(opt.fileName)}</span>
                <span class="lm-opt-val">${formatVal(opt.value)}</span>
              </button>`;
            }).join('')}
          </div>
        </div>`;
      }).join('');

      const compRows = grp.complementary.slice(0, 6).map(c => `
        <div class="lm-comp-item">
          <span class="lm-comp-key">${esc(c.key)}:</span>
          <span class="lm-comp-val">${formatVal(c.value)}</span>
        </div>
      `).join('');

      return `<div class="lm-card ${res.action === 'skip' ? 'is-skipped' : (res.action === 'keep_separate' ? 'is-separate' : '')}" data-lm-group="${esc(grp.id)}">
        <div class="lm-card-hd">
          <div class="lm-card-title-wrap">
            <strong class="lm-card-word">${esc(grp.word)}</strong>
            ${grp.sense ? `<span class="lm-sense-pill">${esc(grp.sense)}</span>` : ''}
            <span class="lm-badge ${badgeClass}">${esc(badgeText)}</span>
          </div>
          <div class="lm-card-actions">
            <select class="lm-res-select" data-lm-res-select="${esc(grp.id)}">
              <option value="smart_merge" ${res.action === 'smart_merge' ? 'selected' : ''}>${esc(t('mdbLmActionSmartMerge', 'Smart Merge'))}</option>
              <option value="keep_separate" ${res.action === 'keep_separate' ? 'selected' : ''}>${esc(t('mdbLmActionKeepSeparate', 'Keep Separate'))}</option>
              <option value="skip" ${res.action === 'skip' ? 'selected' : ''}>${esc(t('mdbLmActionSkip', 'Skip'))}</option>
            </select>
          </div>
        </div>
        <div class="lm-card-files">${fileChips}</div>
        ${renderAiBanner(grp.id)}
        ${conflictRows ? `<div class="lm-diffs">${conflictRows}</div>` : ''}
        ${compRows ? `<div class="lm-comp-wrap">${compRows}</div>` : ''}
      </div>`;
    }).join('');
  }

  function renderSensesTab(container) {
    const groups = STATE.analysis.sameWordDiffSense;
    if (groups.length === 0) {
      container.innerHTML = `<div class="lm-empty">${esc(t('mdbLmNoDiffSenses', 'No words with multiple distinct senses found across these lists.'))}</div>`;
      return;
    }

    container.innerHTML = groups.map(grp => {
      const res = STATE.resolutions[grp.id] || { action: 'keep_separate' };
      return `<div class="lm-card ${res.action === 'skip' ? 'is-skipped' : ''}" data-lm-group="${esc(grp.id)}">
        <div class="lm-card-hd">
          <div class="lm-card-title-wrap">
            <strong class="lm-card-word">${esc(grp.word)}</strong>
            <span class="lm-badge lm-badge-slate">${esc(tFmt('mdbLmSenseCount', { n: grp.senses.length }, `${grp.senses.length} senses`))}</span>
          </div>
          <div class="lm-card-actions">
            <select class="lm-res-select" data-lm-res-select="${esc(grp.id)}">
              <option value="keep_separate" ${res.action === 'keep_separate' ? 'selected' : ''}>${esc(t('mdbLmActionKeepSenses', 'Keep Senses Separate'))}</option>
              <option value="merge" ${res.action === 'merge' ? 'selected' : ''}>${esc(t('mdbLmActionMergeSenses', 'Merge into One'))}</option>
              <option value="skip" ${res.action === 'skip' ? 'selected' : ''}>${esc(t('mdbLmActionSkip', 'Skip'))}</option>
            </select>
          </div>
        </div>
        ${renderAiBanner(grp.id)}
        <div class="lm-senses-list">
          ${grp.senses.map(s => {
            const first = s.entries[0]?.record || {};
            const files = [...new Set(s.entries.map(e => e.fileName))];
            return `<div class="lm-sense-row">
              <span class="lm-sense-pill">${esc(s.sense || t('mdbLmNoSenseLabel', '(no sense)'))}</span>
              <span class="lm-sense-preview">${formatVal(first.french || first.english || first.definition || '')}</span>
              <span class="lm-sense-files">${files.map(fn => `<span class="lm-file-chip">${esc(fn)}</span>`).join('')}</span>
            </div>`;
          }).join('')}
        </div>
      </div>`;
    }).join('');
  }

  function renderDupesTab(container) {
    const groups = STATE.analysis.exactDupes;
    if (groups.length === 0) {
      container.innerHTML = `<div class="lm-empty">${esc(t('mdbLmNoExactDupes', 'No exact duplicates found across these lists.'))}</div>`;
      return;
    }

    container.innerHTML = groups.map(grp => {
      const files = [...new Set(grp.entries.map(e => e.fileName))];
      return `<div class="lm-card lm-card-compact" data-lm-group="${esc(grp.id)}">
        <div class="lm-card-hd">
          <div class="lm-card-title-wrap">
            <strong class="lm-card-word">${esc(grp.word)}</strong>
            ${grp.sense ? `<span class="lm-sense-pill">${esc(grp.sense)}</span>` : ''}
            <span class="lm-badge lm-badge-sage">${esc(tFmt('mdbLmDupeCopies', { n: grp.entries.length }, `${grp.entries.length} identical copies -> 1`))}</span>
          </div>
          <div class="lm-card-files">${files.map(fn => `<span class="lm-file-chip">${esc(fn)}</span>`).join('')}</div>
        </div>
      </div>`;
    }).join('');
  }

  function renderRootsTab(container) {
    const groups = STATE.analysis.rootOverlaps;
    if (groups.length === 0) {
      container.innerHTML = `<div class="lm-empty">${esc(t('mdbLmNoRootOverlaps', 'No shared root families found across different lists.'))}</div>`;
      return;
    }

    container.innerHTML = groups.map(grp => `
      <div class="lm-card lm-card-compact">
        <div class="lm-card-hd">
          <div class="lm-card-title-wrap">
            <span class="lm-badge lm-badge-violet">${esc(t('mdbLmRootLabel', 'Root'))}: ${esc(grp.root)}</span>
            <span class="lm-kpi-lbl">${esc(tFmt('mdbLmRootFiles', { n: grp.fileCount }, `${grp.fileCount} lists`))}</span>
          </div>
        </div>
        <div class="lm-root-words">
          ${grp.words.map(w => `<span class="lm-root-chip"><strong>${esc(w.word)}</strong> <span class="lm-file-chip">${esc(w.fileName)}</span></span>`).join('')}
        </div>
      </div>
    `).join('');
  }

  async function commitMerge() {
    const b = bridge();
    const Analyzer = global.MdbListMergeAnalyzer;
    if (!b || !b.S || !Analyzer || !STATE.analysis) return;

    const err = $('merge-err');
    err.textContent = '';

    const S = b.S;
    const isNew = STATE.targetMode === 'new';
    const targetFi = STATE.targetFi;
    const targetName = isNew ? STATE.targetNewName : S.files[targetFi].name;
    const targetVarName = isNew
      ? ((b.VAR_NAME_DEFAULTS && b.VAR_NAME_DEFAULTS[S.typeKey]) || 'customData')
      : (S.files[targetFi].varName || (b.VAR_NAME_DEFAULTS && b.VAR_NAME_DEFAULTS[S.typeKey]) || 'customData');

    const combined = Analyzer.buildMergedRecords(STATE.analysis, STATE.resolutions, S.typeKey);
    const loadedFiles = STATE.checkedFis.map(fi => S.files[fi]).filter(Boolean);

    const result = await b.commitMergeResult({
      isNew,
      targetFi,
      targetName,
      targetVarName,
      combined,
      loadedFiles,
      deleteSourceFiles: Boolean($('merge-delete-sources')?.checked)
    });

    if (result && result.ok === false) {
      err.textContent = result.error || t('mdbErrMergeSaveFailed', 'Save failed.');
      return;
    }

    close();
    if (typeof b.showToast === 'function') {
      b.showToast(tFmt('mdbLmMergeSuccess', { count: combined.length, file: targetName }, `Merged ${combined.length} records into ${targetName}.`));
    }
  }

  global.MdbListMergeModal = {
    open,
    close,
    updateMergeInfo,
    updateMergeTarget
  };
})(window);
