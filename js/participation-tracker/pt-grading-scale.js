/**
 * Participation Tracker — Grading Scale & Grade Sheet Parity Module
 * Handles:
 *  - Scale bank loading & Rules modal grading-scale UI
 *  - Linked Grade Sheet test config caching & live BroadcastChannel refresh
 *  - Effective grade calculation (GS-linked > PT-configured scale > raw 2-dec)
 */
(function (global) {
    'use strict';

    let _scaleBanks = [];
    let _scaleBanksLoaded = false;
    let _customAutoPresets = [];
    let _autoPresetsLoaded = false;
    let _autoPresetsSeq = 0;
    let _autoPresetsPromise = null;
    let _draftAnchors = [];
    let _draftPassFormula = '';
    let _activeScaleMode = 'none';
    let _uiWired = false;
    let _linkedSlotsByGroup = {};
    let _selectedSlotKeyByGroup = {};
    let _linkedRefreshSeqByGroup = {};
    let _broadcastRefreshSeq = 0;
    let _broadcastWired = false;

    function _t(key, fallback) {
        if (typeof global.t === 'function') {
            const v = global.t(key);
            if (v && v !== key) return v;
        }
        return fallback;
    }

    function _esc(str) {
        if (typeof global.escapeHtml === 'function') return global.escapeHtml(str);
        return String(str == null ? '' : str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function _fmtNum(n) {
        if (typeof global.formatSummaryNumber === 'function') return global.formatSummaryNumber(n);
        const num = Number(n);
        if (!isFinite(num)) return String(n == null ? '' : n);
        return Number.isInteger(num) ? String(num) : String(parseFloat(num.toFixed(2)));
    }

    async function ensureScaleBanksLoaded() {
        if (_scaleBanksLoaded && _scaleBanks.length) return _scaleBanks;
        if (global.GradeScaleEval && typeof global.GradeScaleEval.loadAvailableScaleBanks === 'function') {
            try {
                _scaleBanks = await global.GradeScaleEval.loadAvailableScaleBanks();
            } catch (_) {
                _scaleBanks = [];
            }
        }
        _scaleBanksLoaded = true;
        populateScaleBankDropdown();
        return _scaleBanks;
    }

    function populateScaleBankDropdown(selectedBank = null) {
        const sel = document.getElementById('rulesScaleBank');
        if (!sel) return;
        const current = selectedBank || sel.value || 'grade-scale-models.js';
        sel.innerHTML = '';
        (_scaleBanks || []).forEach(b => {
            const opt = document.createElement('option');
            opt.value = b.filename;
            const count = Array.isArray(b.scales) ? b.scales.length : 0;
            opt.textContent = `${b.name} (${count})`;
            if (b.filename === current) opt.selected = true;
            sel.appendChild(opt);
        });
        populateScaleModelDropdown();
    }

    function populateScaleModelDropdown(selectedModel = null) {
        const bankSel = document.getElementById('rulesScaleBank');
        const modelSel = document.getElementById('rulesScaleModel');
        if (!modelSel) return;
        const bankFn = (bankSel && bankSel.value) || 'grade-scale-models.js';
        const bank = (_scaleBanks || []).find(b => b.filename === bankFn) || (_scaleBanks || [])[0];
        const scales = (bank && Array.isArray(bank.scales)) ? bank.scales : [];
        const current = selectedModel || modelSel.value || '';

        modelSel.innerHTML = '';
        if (!scales.length) {
            const opt = document.createElement('option');
            opt.value = 'custom';
            opt.textContent = _t('ptGradingScaleNoModels', 'No preset models');
            modelSel.appendChild(opt);
            return;
        }
        scales.forEach((m, idx) => {
            const opt = document.createElement('option');
            const key = m.key || `model_${idx}`;
            opt.value = key;
            opt.textContent = m.label || m.name || key;
            if (key === current) opt.selected = true;
            modelSel.appendChild(opt);
        });
    }

    function getSelectedPresetModel() {
        const bankSel = document.getElementById('rulesScaleBank');
        const modelSel = document.getElementById('rulesScaleModel');
        if (!modelSel || !modelSel.value) return null;
        const bankFn = (bankSel && bankSel.value) || 'grade-scale-models.js';
        const bank = (_scaleBanks || []).find(b => b.filename === bankFn) || (_scaleBanks || [])[0];
        if (!bank || !Array.isArray(bank.scales)) return null;
        return bank.scales.find(m => m && m.key === modelSel.value) || null;
    }

    function _triggerAutosave() {
        if (typeof global.scheduleRulesAutosave === 'function') {
            global.scheduleRulesAutosave();
        }
    }

    function updateScaleUiVisibility() {
        const bodyEl = document.getElementById('ptRulesGradingScaleBody');
        const presetRow = document.getElementById('ptRulesScalePresetRow');
        const autoRow = document.getElementById('ptRulesScaleAutoRow');
        const eqRow = document.getElementById('ptRulesScaleEquationRow');
        const modeTabs = document.getElementById('ptScaleModeTabs');
        const mode = _activeScaleMode || 'none';

        if (modeTabs) {
            modeTabs.querySelectorAll('.pt-scale-mode-tab[data-scale-mode]').forEach(btn => {
                const active = btn.dataset.scaleMode === mode;
                btn.classList.toggle('active', active);
                btn.setAttribute('aria-selected', String(active));
            });
        }
        if (bodyEl) bodyEl.classList.toggle('hidden', mode === 'none');
        if (presetRow) presetRow.classList.toggle('hidden', mode !== 'manual');
        if (autoRow) autoRow.classList.toggle('hidden', mode !== 'auto');
        if (eqRow) eqRow.classList.toggle('hidden', mode !== 'equation');
    }

    function setScaleMode(mode, options = {}) {
        const valid = ['none', 'linear', 'manual', 'auto', 'equation'];
        _activeScaleMode = valid.includes(mode) ? mode : 'none';
        updateScaleUiVisibility();
        if (options.preview !== false) _triggerPreview();
        if (options.save !== false) _triggerAutosave();
    }

    function _triggerPreview() {
        if (typeof global.updateProvisionalGradesPreview === 'function') {
            global.updateProvisionalGradesPreview();
        }
    }

    function _parseSummarySettingsContent(content) {
        if (!content || typeof content !== 'string') return null;
        try {
            const m = content.match(/window\.SUMMARY_DISPLAY_SETTINGS\s*=\s*(\{[\s\S]*\})\s*;?\s*$/);
            if (m) return JSON.parse(m[1]);
        } catch (_) {}
        try {
            const obj = JSON.parse(content);
            if (obj && typeof obj === 'object') return obj;
        } catch (_) {}
        return null;
    }

    async function loadSavedAutoScalePresets(force = false) {
        if (_autoPresetsLoaded && !force) return _customAutoPresets;
        if (_autoPresetsPromise && !force) return _autoPresetsPromise;
        const seq = ++_autoPresetsSeq;
        const run = (async () => {
            let list = [];
            if (global.SUMMARY_DISPLAY_SETTINGS && Array.isArray(global.SUMMARY_DISPLAY_SETTINGS.autoScalePresets)) {
                list = global.SUMMARY_DISPLAY_SETTINGS.autoScalePresets;
            }
            if (global.Desktop && typeof global.Desktop.readText === 'function') {
                try {
                    const res = await global.Desktop.readText('user', 'summary-display-settings.js');
                    if (res && res.ok && res.content) {
                        const parsed = _parseSummarySettingsContent(res.content);
                        if (parsed && Array.isArray(parsed.autoScalePresets)) {
                            list = parsed.autoScalePresets;
                        }
                    }
                } catch (_) {}
            }
            if (!list.length) {
                try {
                    const ls = localStorage.getItem('cmt-summary-display-settings');
                    if (ls) {
                        const parsed = JSON.parse(ls);
                        if (parsed && Array.isArray(parsed.autoScalePresets)) list = parsed.autoScalePresets;
                    }
                } catch (_) {}
            }
            if (seq !== _autoPresetsSeq) return _customAutoPresets;
            _customAutoPresets = Array.isArray(list) ? list : [];
            _autoPresetsLoaded = true;
            renderCustomAutoPresetChips();
            return _customAutoPresets;
        })();
        _autoPresetsPromise = run;
        try {
            return await run;
        } finally {
            if (_autoPresetsPromise === run) _autoPresetsPromise = null;
        }
    }

    function applyBuiltinAutoPreset(preset) {
        const minEl = document.getElementById('rulesScaleMinGrade');
        const maxEl = document.getElementById('rulesMaxGrade');
        const intEl = document.getElementById('rulesScaleInterval');
        const passGradeEl = document.getElementById('rulesScalePassGrade');
        const passPctEl = document.getElementById('rulesScalePassPct');
        const minG = Number((minEl && minEl.value !== '') ? minEl.value : 0);
        const maxG = Number((maxEl && maxEl.value !== '') ? maxEl.value : 6);
        const step = Number((intEl && Number(intEl.value) > 0) ? intEl.value : 0.5);
        const passG = Number((passGradeEl && passGradeEl.value !== '') ? passGradeEl.value : 4);
        const span = maxG - minG;

        if (preset === 'linear') {
            const linPct = span > 0 ? Math.round(((passG - minG) / span) * 10000) / 100 : 50;
            if (passPctEl) passPctEl.value = String(linPct);
            _draftPassFormula = String(linPct);
            _draftAnchors = [];
        } else if (preset === 'swiss') {
            const rawPass = passPctEl ? passPctEl.value : '66.67';
            const passPct = (global.GradeScaleEval && typeof global.GradeScaleEval.evaluatePass4Formula === 'function')
                ? global.GradeScaleEval.evaluatePass4Formula(rawPass, 66.67)
                : (parseFloat(rawPass) || 66.67);
            const upperTotal = Math.max(1, (maxG - passG + step) / step);
            const topRatio = (passPct / 100) + (((maxG - passG) / step) / upperTotal) * (1 - passPct / 100);
            const topPct = Math.round(Math.max(0, Math.min(1, topRatio)) * 10000) / 100;
            _draftAnchors = [{ grade: maxG, percent: topPct }];
        } else if (preset === 'buffer90') {
            const lin90 = span > 0 ? Math.round(((passG - minG) / span) * 9000) / 100 : 45;
            if (passPctEl) passPctEl.value = String(lin90);
            _draftPassFormula = String(lin90);
            _draftAnchors = [{ grade: maxG, percent: 90 }];
        }
        _triggerPreview();
        _triggerAutosave();
    }

    function applyCustomAutoPreset(p) {
        if (!p || typeof p !== 'object') return;
        const minEl = document.getElementById('rulesScaleMinGrade');
        const maxEl = document.getElementById('rulesMaxGrade');
        const scaleMaxEl = document.getElementById('rulesScaleMaxGrade');
        const intEl = document.getElementById('rulesScaleInterval');
        const ptsRoundEl = document.getElementById('rulesScalePointsRounding');
        const passGradeEl = document.getElementById('rulesScalePassGrade');
        const passPctEl = document.getElementById('rulesScalePassPct');

        if (minEl && p.minGrade != null) minEl.value = String(p.minGrade);
        if (maxEl && p.maxGrade != null) maxEl.value = String(p.maxGrade);
        if (scaleMaxEl && p.maxGrade != null) scaleMaxEl.value = String(p.maxGrade);
        if (intEl && p.interval != null) intEl.value = String(p.interval);
        if (ptsRoundEl && p.pointsRounding) ptsRoundEl.value = String(p.pointsRounding);
        if (passGradeEl && p.passGrade != null) passGradeEl.value = String(p.passGrade);
        const pctVal = p.passPercentGrade4 != null ? Number(p.passPercentGrade4) : 66.67;
        _draftPassFormula = p.passPercentGrade4Formula != null ? String(p.passPercentGrade4Formula) : String(pctVal);
        if (passPctEl) passPctEl.value = String(pctVal);
        _draftAnchors = Array.isArray(p.anchors)
            ? p.anchors.map(a => ({
                grade: Number(a.grade),
                percent: Number(a.percent),
                ...(a.formula ? { formula: String(a.formula) } : {})
            }))
            : [];
        _triggerPreview();
        _triggerAutosave();
    }

    function renderCustomAutoPresetChips() {
        const container = document.getElementById('ptRulesAutoCustomPresets');
        if (!container) return;
        container.innerHTML = '';
        if (!_customAutoPresets.length) {
            container.classList.add('hidden');
            return;
        }
        container.classList.remove('hidden');
        _customAutoPresets.forEach(p => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'pt-auto-chip pt-auto-chip-custom';
            btn.textContent = p.name || 'Preset';
            btn.title = `${p.minGrade != null ? p.minGrade : 0}–${p.maxGrade != null ? p.maxGrade : 6}, pass ${p.passGrade != null ? p.passGrade : 4} @ ${p.passPercentGrade4 != null ? p.passPercentGrade4 : 66.67}%`;
            btn.addEventListener('click', () => applyCustomAutoPreset(p));
            container.appendChild(btn);
        });
    }

    function wireUi() {
        if (_uiWired) return;
        const ids = [
            'rulesScaleMinGrade', 'rulesScaleMaxGrade', 'rulesMaxGrade',
            'rulesScaleInterval', 'rulesScalePointsRounding', 'rulesScaleBank',
            'rulesScaleModel', 'rulesScalePassGrade', 'rulesScalePassPct', 'rulesScaleFormula'
        ];
        ids.forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;
            const ev = (el.tagName === 'INPUT' && (el.type === 'number' || el.type === 'text')) ? 'input' : 'change';
            el.addEventListener(ev, () => {
                if (id === 'rulesScaleMaxGrade') {
                    const other = document.getElementById('rulesMaxGrade');
                    if (other && other.value !== el.value) other.value = el.value;
                } else if (id === 'rulesMaxGrade') {
                    const other = document.getElementById('rulesScaleMaxGrade');
                    if (other && other.value !== el.value) other.value = el.value;
                }
                if (id === 'rulesScaleBank') populateScaleModelDropdown();
                if (id === 'rulesScaleModel') {
                    const preset = getSelectedPresetModel();
                    if (preset) {
                        const minEl = document.getElementById('rulesScaleMinGrade');
                        const maxEl = document.getElementById('rulesMaxGrade');
                        const scaleMaxEl = document.getElementById('rulesScaleMaxGrade');
                        const intEl = document.getElementById('rulesScaleInterval');
                        if (minEl && preset.minGrade != null) minEl.value = preset.minGrade;
                        if (maxEl && preset.maxGrade != null) maxEl.value = preset.maxGrade;
                        if (scaleMaxEl && preset.maxGrade != null) scaleMaxEl.value = preset.maxGrade;
                        if (intEl && preset.interval != null) intEl.value = String(preset.interval);
                    }
                }
                if (id === 'rulesScalePassPct') _draftPassFormula = el.value;
                updateScaleUiVisibility();
                _triggerPreview();
                _triggerAutosave();
            });
        });
        const modeTabs = document.getElementById('ptScaleModeTabs');
        if (modeTabs) {
            modeTabs.addEventListener('click', (e) => {
                const btn = e.target.closest('.pt-scale-mode-tab[data-scale-mode]');
                if (!btn) return;
                setScaleMode(btn.dataset.scaleMode);
            });
        }
        const presetWrap = document.getElementById('ptRulesAutoPresetChips');
        if (presetWrap) {
            presetWrap.querySelectorAll('[data-pt-auto-preset]').forEach(btn => {
                btn.addEventListener('click', () => applyBuiltinAutoPreset(btn.dataset.ptAutoPreset));
            });
        }
        _uiWired = true;
    }

    async function hydrateRulesGradingScale(config, groupId) {
        wireUi();
        await Promise.all([ensureScaleBanksLoaded(), loadSavedAutoScalePresets()]);
        const gs = (config && config.gradingScale && typeof config.gradingScale === 'object') ? config.gradingScale : null;
        _draftAnchors = (gs && Array.isArray(gs.anchors)) ? gs.anchors.map(a => Object.assign({}, a)) : [];
        _draftPassFormula = (gs && gs.passPercentGrade4Formula != null) ? String(gs.passPercentGrade4Formula) : '';
        _activeScaleMode = (gs && gs.enabled && gs.mode) ? gs.mode : 'none';
        const minEl = document.getElementById('rulesScaleMinGrade');
        const scaleMaxEl = document.getElementById('rulesScaleMaxGrade');
        const intEl = document.getElementById('rulesScaleInterval');
        const ptsRoundEl = document.getElementById('rulesScalePointsRounding');
        const passGradeEl = document.getElementById('rulesScalePassGrade');
        const passPctEl = document.getElementById('rulesScalePassPct');
        const formulaEl = document.getElementById('rulesScaleFormula');

        if (minEl) minEl.value = (gs && gs.minGrade != null) ? gs.minGrade : 0;
        if (scaleMaxEl) scaleMaxEl.value = (gs && gs.maxGrade != null) ? gs.maxGrade : ((config && config.maxGrade) || 20);
        if (intEl) intEl.value = (gs && gs.interval != null) ? String(gs.interval) : '0.5';
        if (ptsRoundEl) ptsRoundEl.value = (gs && gs.pointsRounding != null) ? String(gs.pointsRounding) : 'none';
        if (passGradeEl) passGradeEl.value = (gs && gs.passGrade != null) ? gs.passGrade : 4;
        if (passPctEl) passPctEl.value = (gs && gs.passPercentGrade4 != null) ? gs.passPercentGrade4 : 66.67;
        if (formulaEl) formulaEl.value = (gs && gs.equationFormula) || '';

        if (gs && gs.scaleBank) populateScaleBankDropdown(gs.scaleBank);
        if (gs && gs.modelKey) populateScaleModelDropdown(gs.modelKey);

        updateScaleUiVisibility();
        updateLinkedScaleNote(groupId || global.rulesModalActiveGroup || global.currentGroupId);
    }

    function readRulesGradingScaleFromModal() {
        const mode = _activeScaleMode || 'none';
        if (mode === 'none') return { enabled: false };

        const minGrade = parseFloat((document.getElementById('rulesScaleMinGrade') || {}).value);
        const maxGrade = parseFloat(((document.getElementById('rulesScaleMaxGrade') || document.getElementById('rulesMaxGrade')) || {}).value);
        const interval = parseFloat((document.getElementById('rulesScaleInterval') || {}).value) || 0.5;
        const pointsRounding = (document.getElementById('rulesScalePointsRounding') || {}).value || 'none';

        const out = {
            enabled: true,
            mode,
            minGrade: isNaN(minGrade) ? 0 : minGrade,
            maxGrade: isNaN(maxGrade) ? 20 : maxGrade,
            interval,
            pointsRounding
        };

        if (mode === 'manual') {
            const bankSel = document.getElementById('rulesScaleBank');
            const modelSel = document.getElementById('rulesScaleModel');
            out.scaleBank = (bankSel && bankSel.value) || 'grade-scale-models.js';
            out.modelKey = (modelSel && modelSel.value) || 'custom';
            const preset = getSelectedPresetModel();
            if (preset && preset.thresholds) {
                out.manualInputMode = 'percent';
                out.manualThresholds = Object.assign({}, preset.thresholds);
                if (preset.minGrade != null && isNaN(minGrade)) out.minGrade = preset.minGrade;
                if (preset.maxGrade != null && isNaN(maxGrade)) out.maxGrade = preset.maxGrade;
            }
        } else if (mode === 'auto') {
            const pg = parseFloat((document.getElementById('rulesScalePassGrade') || {}).value);
            const pp = parseFloat((document.getElementById('rulesScalePassPct') || {}).value);
            out.passGrade = isNaN(pg) ? 4 : pg;
            out.passPercentGrade4 = isNaN(pp) ? 66.67 : pp;
            out.passPercentGrade4Formula = _draftPassFormula || String(out.passPercentGrade4);
            out.anchors = Array.isArray(_draftAnchors) ? _draftAnchors.map(a => Object.assign({}, a)) : [];
        } else if (mode === 'equation') {
            const pg = parseFloat((document.getElementById('rulesScalePassGrade') || {}).value);
            const pp = parseFloat((document.getElementById('rulesScalePassPct') || {}).value);
            out.passGrade = isNaN(pg) ? 4 : pg;
            out.passPercentGrade4 = isNaN(pp) ? 66.67 : pp;
            out.equationFormula = ((document.getElementById('rulesScaleFormula') || {}).value || '').trim();
            out.equationRounding = String(interval);
        }

        return out;
    }

    function updateLinkedScaleNote(groupId) {
        const noteEl = document.getElementById('ptRulesLinkedScaleNote');
        if (!noteEl) return;
        const slot = getActiveLinkedSlot(groupId);
        if (slot && slot.testConfig && slot.testConfig.grading) {
            const label = _t('ptGradingScaleLinkedNotice', 'Mirroring linked Grade Sheet test:')
                + ` ${slot.className || slot.classId} · ${slot.testName || slot.sem}`;
            noteEl.textContent = label;
            noteEl.classList.remove('hidden');
        } else {
            noteEl.textContent = '';
            noteEl.classList.add('hidden');
        }
    }

    function _currentSemesterHint() {
        const cgd = global.CLASS_GROUPS_DATA;
        if (cgd && cgd.activeSemester) {
            return String(cgd.activeSemester) === '2' ? 'sem2' : 'sem1';
        }
        return 'sem1';
    }

    async function refreshLinkedGradeSheetConfig(groupId, options = {}) {
        const gid = groupId || global.currentGroupId;
        if (!gid || !global.ParticipationGrading || typeof global.ParticipationGrading.inspectGradeSheetParticipationLinks !== 'function') {
            return null;
        }
        const seq = (_linkedRefreshSeqByGroup[gid] = (_linkedRefreshSeqByGroup[gid] || 0) + 1);
        try {
            const map = await global.ParticipationGrading.inspectGradeSheetParticipationLinks([gid]);
            if (_linkedRefreshSeqByGroup[gid] !== seq) return null;
            const entry = map && map[gid];
            const slots = (entry && Array.isArray(entry.slots)) ? entry.slots : [];
            _linkedSlotsByGroup[gid] = slots;
            const preferred = _selectedSlotKeyByGroup[gid] || null;
            const best = global.ParticipationGrading.selectBestLinkedSlot
                ? global.ParticipationGrading.selectBestLinkedSlot(slots, _currentSemesterHint(), preferred)
                : (slots[0] || null);
            if (best && best.slotKey) _selectedSlotKeyByGroup[gid] = best.slotKey;
            if (!global.currentGroupId || global.currentGroupId === gid) {
                updateLinkedScaleNote(gid);
                if (options.render !== false) renderLinkedScaleBar(gid);
            }
            return best;
        } catch (_) {
            return null;
        }
    }

    function getActiveLinkedSlots(groupId) {
        const gid = groupId || global.currentGroupId;
        return (gid && Array.isArray(_linkedSlotsByGroup[gid])) ? _linkedSlotsByGroup[gid] : [];
    }

    function getActiveLinkedSlot(groupId) {
        const gid = groupId || global.currentGroupId;
        const slots = getActiveLinkedSlots(gid);
        if (!slots.length) return null;
        const selKey = _selectedSlotKeyByGroup[gid] || null;
        if (global.ParticipationGrading && typeof global.ParticipationGrading.selectBestLinkedSlot === 'function') {
            return global.ParticipationGrading.selectBestLinkedSlot(slots, _currentSemesterHint(), selKey);
        }
        return slots[0];
    }

    function selectLinkedSlot(groupId, slotKey) {
        const gid = groupId || global.currentGroupId;
        if (!gid) return;
        _selectedSlotKeyByGroup[gid] = slotKey;
        updateLinkedScaleNote(gid);
        if (typeof global.renderCurrentView === 'function') global.renderCurrentView();
        else if (typeof global.updateClassOverview === 'function') global.updateClassOverview();
        _triggerPreview();
    }

    function renderLinkedScaleBar(groupId) {
        const gid = groupId || global.currentGroupId;
        const slots = getActiveLinkedSlots(gid);
        let bar = document.getElementById('ptLinkedScaleSelectorBar');
        const host = document.getElementById('classOverviewTableWrapper') || document.getElementById('rulesModal');
        if (!slots || slots.length <= 1) {
            if (bar) bar.classList.add('hidden');
            return;
        }
        if (!bar && host && host.parentElement) {
            bar = document.createElement('div');
            bar.id = 'ptLinkedScaleSelectorBar';
            bar.className = 'pt-linked-scale-bar';
            host.parentElement.insertBefore(bar, host);
        }
        if (!bar) return;
        const active = getActiveLinkedSlot(gid);
        bar.classList.remove('hidden');
        bar.innerHTML = `<span class="pt-linked-scale-bar-label">${_esc(_t('ptGradingScaleSelectLinked', 'Mirrored Grade Sheet test:'))}</span>` +
            `<select id="ptLinkedSlotSelect" class="pt-linked-scale-select">${
                slots.map(s => `<option value="${_esc(s.slotKey)}" ${active && s.slotKey === active.slotKey ? 'selected' : ''}>${_esc(`${s.className || s.classId} — ${s.testName || s.sem}${s.frozen ? ' (frozen)' : ''}`)}</option>`).join('')
            }</select>`;
        const sel = bar.querySelector('#ptLinkedSlotSelect');
        if (sel) {
            sel.addEventListener('change', () => selectLinkedSlot(gid, sel.value));
        }
    }

    function wireBroadcastRefresh() {
        if (_broadcastWired || typeof BroadcastChannel === 'undefined') return;
        try {
            const ch = new BroadcastChannel('cmt-grades');
            ch.addEventListener('message', () => {
                const reqGid = global.currentGroupId;
                if (!reqGid) return;
                const reqSeq = (_broadcastRefreshSeq = (_broadcastRefreshSeq || 0) + 1);
                refreshLinkedGradeSheetConfig(reqGid).then(() => {
                    if (reqSeq !== _broadcastRefreshSeq || global.currentGroupId !== reqGid) return;
                    if (typeof global.renderCurrentView === 'function') global.renderCurrentView();
                    _triggerPreview();
                });
            });
            const summaryCh = new BroadcastChannel('cmt-summary-settings');
            summaryCh.addEventListener('message', () => {
                loadSavedAutoScalePresets(true);
            });
            _broadcastWired = true;
        } catch (_) {}
    }

    /**
     * Resolve effective display grade for a student:
     *  1) Linked Grade Sheet test config (full parity)
     *  2) PT Rules modal gradingScale
     *  3) Raw 2-decimal grade
     */
    function getEffectiveGradeResult(details, customRulesConfig = null, options = {}) {
        if (!details || typeof details.grade !== 'number' || isNaN(details.grade)) return null;
        const rawGrade = parseFloat(details.grade.toFixed(2));
        const gid = options.groupId || global.currentGroupId;
        const rulesCfg = customRulesConfig
            || (global.CMS_PARTICIPATION_RULES && gid && (global.CMS_PARTICIPATION_RULES[gid] || global.CMS_PARTICIPATION_RULES._default))
            || null;
        const maxGrade = (rulesCfg && Number(rulesCfg.maxGrade) > 0) ? Number(rulesCfg.maxGrade) : 20;
        const scaleToMax = !!(rulesCfg && rulesCfg.scaleToMax);
        const effTotal = scaleToMax ? maxGrade : (details.totalPossible > 0 ? details.totalPossible : maxGrade);

        const slot = options.ignoreLinkedGs ? null : getActiveLinkedSlot(gid);
        if (slot && slot.testConfig && slot.testConfig.grading && global.GradeScaleEval) {
            const gCfg = slot.testConfig.grading;
            const criteria = Array.isArray(slot.testConfig.criteria) ? slot.testConfig.criteria : [];
            let gsTotal = 0;
            let gsMin = 0;
            if (criteria.length > 0 && Array.isArray(details.rules)) {
                let gsScored = 0;
                criteria.forEach((cr, i) => {
                    const coef = cr && cr.pointCoefficient != null ? Number(cr.pointCoefficient) : 1;
                    const cMax = cr && cr.maxPoints != null ? Number(cr.maxPoints) : 0;
                    const cMin = cr && cr.minPoints != null ? Number(cr.minPoints) : 0;
                    if (!cr || !cr.isBonus) {
                        gsTotal += cMax * coef;
                        gsMin += cMin * coef;
                    }
                    const rd = details.rules[i];
                    if (rd) gsScored += (Number(rd.points) || 0) * coef;
                });
                if (gsTotal > 0) {
                    const capAtMax = !global.SUMMARY_DISPLAY_SETTINGS || global.SUMMARY_DISPLAY_SETTINGS.capGradeAtMax !== false;
                    const ev = global.GradeScaleEval.evaluateScaledGrade(gsScored, gsTotal, gsMin, gCfg, {
                        capAtMax,
                        isDefaultParticipationLinear: !gCfg.customManualScale && (gCfg.mode === 'manual' || gCfg.mode === 'linear')
                    });
                    return {
                        rawGrade,
                        displayGrade: ev.grade,
                        source: 'gs-linked',
                        interval: ev.interval,
                        maxGrade: ev.maxGrade,
                        mode: ev.mode,
                        label: `${slot.className || slot.classId} · ${slot.testName || slot.sem}`
                    };
                }
            }
            const capAtMax = !global.SUMMARY_DISPLAY_SETTINGS || global.SUMMARY_DISPLAY_SETTINGS.capGradeAtMax !== false;
            const ev = global.GradeScaleEval.evaluateScaledGrade(rawGrade, effTotal, 0, gCfg, {
                capAtMax,
                isDefaultParticipationLinear: !gCfg.customManualScale && (gCfg.mode === 'manual' || gCfg.mode === 'linear')
            });
            return {
                rawGrade,
                displayGrade: ev.grade,
                source: 'gs-linked',
                interval: ev.interval,
                maxGrade: ev.maxGrade,
                mode: ev.mode,
                label: `${slot.className || slot.classId} · ${slot.testName || slot.sem}`
            };
        }

        const ptScale = (rulesCfg && rulesCfg.gradingScale && rulesCfg.gradingScale.enabled) ? rulesCfg.gradingScale : null;
        if (ptScale && global.GradeScaleEval) {
            const testGrading = global.GradeScaleEval.ptGradingScaleToTestGrading(ptScale, maxGrade, effTotal);
            if (testGrading) {
                const ev = global.GradeScaleEval.evaluateScaledGrade(rawGrade, effTotal, 0, testGrading, {
                    capAtMax: true,
                    isDefaultParticipationLinear: testGrading.mode === 'linear'
                });
                return {
                    rawGrade,
                    displayGrade: ev.grade,
                    source: 'pt-scale',
                    interval: ev.interval,
                    maxGrade: ev.maxGrade,
                    mode: ev.mode,
                    label: ptScale.modelKey || ptScale.mode || 'scale'
                };
            }
        }

        return {
            rawGrade,
            displayGrade: rawGrade,
            source: 'raw',
            interval: null,
            maxGrade,
            mode: 'raw',
            label: ''
        };
    }

    function formatEffectiveGradeHtml(eff, opts = {}) {
        if (!eff) return '—';
        const prim = _fmtNum(eff.displayGrade);
        const showRaw = opts.showRaw !== false && Math.abs(eff.displayGrade - eff.rawGrade) > 0.001;
        if (!showRaw) return _esc(prim);
        return `<span class="pt-grade-primary">${_esc(prim)}</span> <span class="pt-grade-raw-sub">(${_esc(_fmtNum(eff.rawGrade))})</span>`;
    }

    function formatEffectiveGradeTitle(eff, baseTitle = '') {
        if (!eff) return baseTitle;
        const parts = [];
        if (baseTitle) parts.push(baseTitle);
        if (eff.source === 'gs-linked') {
            parts.push(`${_t('ptGradingScaleSourceGs', 'Grade Sheet scale')}: ${eff.label}`);
        } else if (eff.source === 'pt-scale') {
            parts.push(`${_t('ptGradingScaleSourcePt', 'Scale')}: ${eff.label}`);
        }
        if (Math.abs(eff.displayGrade - eff.rawGrade) > 0.001) {
            parts.push(`${_t('ptGradingScaleRawLabel', 'Raw')}: ${_fmtNum(eff.rawGrade)}`);
        }
        return parts.join(' — ');
    }

    wireBroadcastRefresh();

    global.PtGradingScale = {
        ensureScaleBanksLoaded,
        populateScaleBankDropdown,
        populateScaleModelDropdown,
        updateScaleUiVisibility,
        setScaleMode,
        loadSavedAutoScalePresets,
        hydrateRulesGradingScale,
        readRulesGradingScaleFromModal,
        refreshLinkedGradeSheetConfig,
        getActiveLinkedSlot,
        getActiveLinkedSlots,
        selectLinkedSlot,
        renderLinkedScaleBar,
        updateLinkedScaleNote,
        getEffectiveGradeResult,
        formatEffectiveGradeHtml,
        formatEffectiveGradeTitle
    };
})(window);
