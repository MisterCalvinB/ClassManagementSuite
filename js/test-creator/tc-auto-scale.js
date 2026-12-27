/**
 * Test Creator — Auto Scale & Preset Auto Settings (js/test-creator/tc-auto-scale.js)
 * Provides complete parity with Grade Sheet's "auto" grading scale mode:
 * - minGrade, maxGrade, interval (grade step), pointsRounding
 * - passGrade, passPercentGrade4 / passPercentGrade4Formula (supports fractions/formulas)
 * - additional grade anchors (linearly interpolated via GradeScaleEval)
 * - built-in presets: Linear (0-100%), Swiss Pivot, Top Buffer (90% = Max)
 * - saved custom presets shared with Grade Sheet & Participation Tracker via
 *   user/summary-display-settings.js (autoScalePresets) + localStorage fallback.
 */
(function (global) {
  'use strict';

  var _customAutoPresets = [];
  var _presetsLoaded = false;
  var _rawSummarySettings = null;
  var _summaryBroadcastInit = false;

  function _t(key, fallback) {
    if (typeof global.i18n !== 'undefined' && global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback;
  }

  function _tFmt(key, vars, fallback) {
    if (typeof global.i18n !== 'undefined' && global.i18n && typeof global.i18n.tFmt === 'function') {
      var val = global.i18n.tFmt(key, vars);
      if (val && val !== key) return val;
    }
    var out = fallback;
    if (vars && typeof vars === 'object') {
      Object.keys(vars).forEach(function (k) {
        out = out.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      });
    }
    return out;
  }

  function _fmtNum(n) {
    var v = Number(n);
    if (!Number.isFinite(v)) return '';
    return String(Math.round(v * 100) / 100);
  }

  function _computeSteps(maxG, minG, step) {
    if (global.GradeScaleEval && typeof global.GradeScaleEval.computeScaleGradeSteps === 'function') {
      return global.GradeScaleEval.computeScaleGradeSteps(maxG, minG, step);
    }
    var hi = Number(maxG);
    var lo = Number(minG);
    var st = Number(step);
    if (!Number.isFinite(hi)) hi = 6;
    if (!Number.isFinite(lo)) lo = 1.5;
    if (!Number.isFinite(st) || st <= 0) st = 0.5;
    if (lo > hi) { var tmp = lo; lo = hi; hi = tmp; }
    if (lo === hi) return [hi];
    var steps = [];
    var cur = hi;
    var guard = 200;
    while (cur >= lo - 1e-6 && guard-- > 0) {
      steps.push(Number(cur.toFixed(4)));
      cur -= st;
    }
    if (steps.length && Math.abs(steps[steps.length - 1] - lo) > 1e-4) steps.push(Number(lo.toFixed(4)));
    return steps;
  }

  function _evalFormula(raw, fallback) {
    if (global.GradeScaleEval && typeof global.GradeScaleEval.evaluatePass4Formula === 'function') {
      return global.GradeScaleEval.evaluatePass4Formula(raw, fallback);
    }
    var str = String(raw == null ? '' : raw).trim().replace(/%/g, '');
    if (!str) return fallback;
    var num = Number(str);
    if (!isNaN(num)) {
      if (num > 0 && num < 1) return Math.max(0, Math.min(100, Math.round(num * 10000) / 100));
      return Math.max(0, Math.min(100, num));
    }
    return fallback;
  }

  function _computeAnchored(steps, minG, maxG, passG, passPct, anchors) {
    if (global.GradeScaleEval && typeof global.GradeScaleEval.computeAnchoredThresholds === 'function') {
      return global.GradeScaleEval.computeAnchoredThresholds(steps, minG, maxG, passG, passPct, anchors);
    }
    var span = maxG - minG;
    return steps.map(function (g) {
      return { grade: g, ratio: span > 0 ? Math.max(0, Math.min(1, (g - minG) / span)) : 0 };
    });
  }

  function _parseSummarySettingsContent(content) {
    if (!content || typeof content !== 'string') return null;
    try {
      var m = content.match(/window\.SUMMARY_DISPLAY_SETTINGS\s*=\s*(\{[\s\S]*\})\s*;?\s*$/);
      if (m) return JSON.parse(m[1]);
    } catch (_) {}
    try {
      var obj = JSON.parse(content);
      if (obj && typeof obj === 'object') return obj;
    } catch (_) {}
    return null;
  }

  function _uid() {
    return 'preset_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function tcCreateDefaultAutoScaleModel(prevModel) {
    var minG = 1.5;
    var maxG = 6;
    var interval = 0.5;
    var passG = 4;
    if (prevModel && typeof prevModel === 'object' && prevModel.mode !== 'auto') {
      if (prevModel.minGrade != null && Number.isFinite(Number(prevModel.minGrade))) minG = Number(prevModel.minGrade);
      if (prevModel.maxGrade != null && Number.isFinite(Number(prevModel.maxGrade))) maxG = Number(prevModel.maxGrade);
      if (prevModel.interval != null && Number(prevModel.interval) > 0) interval = Number(prevModel.interval);
      if (maxG === 20 && minG === 0) passG = 10;
      else if (maxG === 100 && minG === 0) passG = 50;
      else if (passG < minG || passG > maxG) passG = Math.round(((minG + maxG) / 2) * 100) / 100;
    }
    var passPct = (maxG === 6 && Math.abs(minG - 1.5) < 0.01 && Math.abs(passG - 4) < 0.01)
      ? 66.67
      : (maxG > minG ? Math.round(((passG - minG) / (maxG - minG)) * 10000) / 100 : 50);
    return {
      mode: 'auto',
      key: 'auto',
      id: 'auto',
      label: _t('tcAutoScaleOption', 'Auto Scale'),
      minGrade: minG,
      maxGrade: maxG,
      interval: interval,
      pointsRounding: '0.5',
      passGrade: passG,
      passPercentGrade4: passPct,
      passPercentGrade4Formula: String(passPct),
      anchors: []
    };
  }

  function tcEnsureAutoScaleModel(testObj) {
    var t = testObj || global.currentTest;
    if (!t) return null;
    if (!t.scaleModel || typeof t.scaleModel !== 'object' || t.scaleModel.mode !== 'auto') {
      t.scaleModel = tcCreateDefaultAutoScaleModel(t.scaleModel);
    }
    var m = t.scaleModel;
    m.mode = 'auto';
    m.key = 'auto';
    m.id = 'auto';
    if (!m.label) m.label = _t('tcAutoScaleOption', 'Auto Scale');
    if (m.minGrade == null || !Number.isFinite(Number(m.minGrade))) m.minGrade = 1.5;
    if (m.maxGrade == null || !Number.isFinite(Number(m.maxGrade))) m.maxGrade = 6;
    if (m.interval == null || !(Number(m.interval) > 0)) m.interval = 0.5;
    if (!m.pointsRounding) m.pointsRounding = '0.5';
    if (m.passGrade == null || !Number.isFinite(Number(m.passGrade))) m.passGrade = 4;
    if (m.passPercentGrade4 == null || !Number.isFinite(Number(m.passPercentGrade4))) m.passPercentGrade4 = 66.67;
    if (m.passPercentGrade4Formula == null) m.passPercentGrade4Formula = String(m.passPercentGrade4);
    if (!Array.isArray(m.anchors)) m.anchors = [];
    return m;
  }

  async function tcLoadAutoScalePresets(force) {
    if (_presetsLoaded && !force) return _customAutoPresets;
    var loaded = null;
    var settingsObj = null;

    if (global.Desktop && typeof global.Desktop.readText === 'function') {
      try {
        var res = await global.Desktop.readText('user', 'summary-display-settings.js');
        if (res && res.ok && res.content) {
          var parsed = _parseSummarySettingsContent(res.content);
          if (parsed && typeof parsed === 'object') {
            settingsObj = parsed;
            if (Array.isArray(parsed.autoScalePresets)) {
              loaded = parsed.autoScalePresets;
            }
          }
        }
      } catch (_) {}
    }

    if (!settingsObj) {
      try {
        var ls = localStorage.getItem('cmt-summary-display-settings');
        if (ls) {
          var lsObj = JSON.parse(ls);
          if (lsObj && typeof lsObj === 'object') {
            settingsObj = lsObj;
            if (!loaded && Array.isArray(lsObj.autoScalePresets)) {
              loaded = lsObj.autoScalePresets;
            }
          }
        }
      } catch (_) {}
    }

    if (!loaded && global.SUMMARY_DISPLAY_SETTINGS && Array.isArray(global.SUMMARY_DISPLAY_SETTINGS.autoScalePresets)) {
      loaded = global.SUMMARY_DISPLAY_SETTINGS.autoScalePresets;
    }

    _rawSummarySettings = settingsObj || (global.SUMMARY_DISPLAY_SETTINGS ? Object.assign({}, global.SUMMARY_DISPLAY_SETTINGS) : {});
    _customAutoPresets = Array.isArray(loaded) ? loaded : [];
    _presetsLoaded = true;
    tcRenderAutoCustomPresets();
    return _customAutoPresets;
  }

  async function tcSaveAutoScalePresets(presets) {
    var next = Array.isArray(presets) ? presets : [];
    var settings = null;

    // Re-read disk file before writing so we never clobber other Grade Sheet summary settings
    if (global.Desktop && typeof global.Desktop.readText === 'function') {
      try {
        var res = await global.Desktop.readText('user', 'summary-display-settings.js');
        if (res && res.ok && res.content) {
          settings = _parseSummarySettingsContent(res.content);
        }
      } catch (_) {}
    }
    if (!settings) {
      try {
        var ls = localStorage.getItem('cmt-summary-display-settings');
        if (ls) settings = JSON.parse(ls);
      } catch (_) {}
    }
    if (!settings || typeof settings !== 'object') {
      settings = _rawSummarySettings && typeof _rawSummarySettings === 'object' ? Object.assign({}, _rawSummarySettings) : {};
    }

    settings.autoScalePresets = next;
    _rawSummarySettings = settings;
    _customAutoPresets = next;
    if (global.SUMMARY_DISPLAY_SETTINGS && typeof global.SUMMARY_DISPLAY_SETTINGS === 'object') {
      global.SUMMARY_DISPLAY_SETTINGS.autoScalePresets = next;
    }

    try {
      localStorage.setItem('cmt-summary-display-settings', JSON.stringify(settings));
    } catch (_) {}

    if (global.Desktop && typeof global.Desktop.saveText === 'function' &&
        (typeof global.Desktop.isElectron === 'function' ? global.Desktop.isElectron() : !!global.Desktop.isElectron)) {
      var text = '// Class Summary Display Settings\n// Automatically updated\nwindow.SUMMARY_DISPLAY_SETTINGS = ' + JSON.stringify(settings, null, 2) + ';\n';
      await global.Desktop.saveText('user', 'summary-display-settings.js', text).catch(function () {});
    }

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        new BroadcastChannel('cmt-summary-settings').postMessage({ updated: true });
      } catch (_) {}
    }
  }

  function _notifyAutoScaleChanged() {
    if (typeof global.tcRenderTestGradingScaleBar === 'function') global.tcRenderTestGradingScaleBar();
    if (typeof global.tcUpdateBlockBadges === 'function') global.tcUpdateBlockBadges();
    if (typeof global.tcOnDirty === 'function') global.tcOnDirty();
    var previewModal = document.getElementById('printPreviewModal');
    if (previewModal && previewModal.classList.contains('open') && typeof global.tcUpdatePrintPreview === 'function') {
      global.tcUpdatePrintPreview();
    }
  }

  function _updatePassEvalLabel() {
    var evalEl = document.getElementById('tcAutoPassPctEval');
    var inp = document.getElementById('tcAutoPassPct');
    var m = tcEnsureAutoScaleModel();
    if (!evalEl || !m) return;
    var raw = inp ? inp.value.trim() : String(m.passPercentGrade4Formula || m.passPercentGrade4);
    var isExpr = /[\/\*\+\-\(\)]/.test(raw) || (Number(raw) > 0 && Number(raw) < 1);
    evalEl.textContent = isExpr ? ('= ' + _fmtNum(m.passPercentGrade4) + '%') : '';
  }

  function _populatePassGradeSelect() {
    var sel = document.getElementById('tcAutoPassGrade');
    var m = tcEnsureAutoScaleModel();
    if (!sel || !m) return;
    var steps = _computeSteps(m.maxGrade, m.minGrade, m.interval).sort(function (a, b) { return a - b; });
    sel.innerHTML = '';
    var matched = false;
    steps.forEach(function (g) {
      var opt = document.createElement('option');
      opt.value = String(g);
      opt.textContent = _fmtNum(g);
      if (Math.abs(g - Number(m.passGrade)) < 1e-6) {
        opt.selected = true;
        matched = true;
      }
      sel.appendChild(opt);
    });
    if (!matched && steps.length > 0) {
      var target = Number(m.passGrade);
      var nearest = steps[0];
      steps.forEach(function (g) {
        if (Math.abs(g - target) < Math.abs(nearest - target)) nearest = g;
      });
      m.passGrade = nearest;
      sel.value = String(nearest);
    }
  }

  function tcRenderAutoAnchorsList() {
    var listEl = document.getElementById('tcAutoAnchorsList');
    var m = tcEnsureAutoScaleModel();
    if (!listEl || !m) return;
    listEl.innerHTML = '';
    var steps = _computeSteps(m.maxGrade, m.minGrade, m.interval).sort(function (a, b) { return a - b; });
    if (!Array.isArray(m.anchors)) m.anchors = [];

    if (m.anchors.length === 0) {
      var hint = document.createElement('span');
      hint.className = 'tc-auto-empty-hint';
      hint.textContent = _t('tcAutoScaleAnchorsEmpty', 'Interpolates linearly to min (0%) and max (100%).');
      listEl.appendChild(hint);
      return;
    }

    m.anchors.forEach(function (anchor, idx) {
      var row = document.createElement('div');
      row.className = 'tc-auto-anchor-chip';

      var gSel = document.createElement('select');
      gSel.className = 'meta-select tc-auto-anchor-grade';
      steps.forEach(function (g) {
        if (Math.abs(g - Number(m.passGrade)) < 1e-6) return;
        var taken = m.anchors.some(function (other, oIdx) {
          return oIdx !== idx && Math.abs(Number(other.grade) - g) < 1e-6;
        });
        if (taken) return;
        var opt = document.createElement('option');
        opt.value = String(g);
        opt.textContent = _fmtNum(g);
        if (Math.abs(g - Number(anchor.grade)) < 1e-6) opt.selected = true;
        gSel.appendChild(opt);
      });
      gSel.onchange = function () {
        anchor.grade = Number(gSel.value);
        tcRenderAutoAnchorsList();
        _notifyAutoScaleChanged();
      };

      var pctInp = document.createElement('input');
      pctInp.type = 'text';
      pctInp.placeholder = '80 or 5/6';
      pctInp.className = 'meta-input tc-auto-anchor-pct';
      pctInp.value = anchor.formula ? String(anchor.formula) : String(Math.round((Number(anchor.percent) || 0) * 100) / 100);

      var pctLbl = document.createElement('span');
      pctLbl.className = 'tc-auto-anchor-eval';
      var updateAnchorEval = function (rawStr, evalPct) {
        var isExpr = /[\/\*\+\-\(\)]/.test(rawStr) || (Number(rawStr) > 0 && Number(rawStr) < 1);
        pctLbl.textContent = isExpr ? ('= ' + _fmtNum(evalPct) + '%') : '%';
        pctLbl.classList.toggle('is-expr', isExpr);
      };
      updateAnchorEval(pctInp.value.trim(), Number(anchor.percent) || 0);

      pctInp.oninput = function () {
        var raw = pctInp.value.trim();
        var evaluated = _evalFormula(raw, Number(anchor.percent) || 0);
        anchor.percent = Math.max(0, Math.min(100, evaluated));
        anchor.formula = raw;
        updateAnchorEval(raw, anchor.percent);
        _notifyAutoScaleChanged();
      };

      var rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'tc-auto-chip-remove';
      rmBtn.title = _t('tcRemove', 'Remove');
      var rmIcon = document.createElement('img');
      rmIcon.src = '../assets/icons/close.svg';
      rmIcon.alt = '';
      rmIcon.className = 'tc-auto-icon-xs';
      rmBtn.appendChild(rmIcon);
      rmBtn.onclick = function () {
        m.anchors.splice(idx, 1);
        tcRenderAutoAnchorsList();
        _notifyAutoScaleChanged();
      };

      row.appendChild(gSel);
      row.appendChild(pctInp);
      row.appendChild(pctLbl);
      row.appendChild(rmBtn);
      listEl.appendChild(row);
    });
  }

  function tcRenderAutoCustomPresets() {
    var wrap = document.getElementById('tcAutoCustomPresets');
    if (!wrap) return;
    wrap.innerHTML = '';
    if (!_customAutoPresets.length) {
      wrap.style.display = 'none';
      return;
    }
    wrap.style.display = 'flex';
    _customAutoPresets.forEach(function (p) {
      var chip = document.createElement('div');
      chip.className = 'tc-auto-custom-preset-chip';

      var applyBtn = document.createElement('button');
      applyBtn.type = 'button';
      applyBtn.className = 'tc-auto-preset-apply';
      applyBtn.textContent = p.name || 'Preset';
      applyBtn.onclick = function () {
        tcApplyCustomAutoPreset(p);
      };

      var delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'tc-auto-chip-remove';
      delBtn.title = _t('tcRemove', 'Remove');
      var delIcon = document.createElement('img');
      delIcon.src = '../assets/icons/close.svg';
      delIcon.alt = '';
      delIcon.className = 'tc-auto-icon-xs';
      delBtn.appendChild(delIcon);
      delBtn.onclick = async function (e) {
        e.stopPropagation();
        var msg = _tFmt('tcAutoScaleConfirmDeletePreset', { name: p.name || 'Preset' }, 'Delete preset "' + (p.name || 'Preset') + '"?');
        var ok = (typeof global.showConfirm === 'function') ? await global.showConfirm(msg) : true;
        if (!ok) return;
        var next = _customAutoPresets.filter(function (item) { return item.id !== p.id; });
        await tcSaveAutoScalePresets(next);
        tcRenderAutoCustomPresets();
        if (typeof global.showToast === 'function') {
          global.showToast(_t('tcAutoScalePresetDeleted', 'Preset deleted.'));
        }
      };

      chip.appendChild(applyBtn);
      chip.appendChild(delBtn);
      wrap.appendChild(chip);
    });
  }

  function tcSyncAutoScaleUI() {
    var panel = document.getElementById('tcAutoScalePanel');
    if (!panel || !global.currentTest) return;
    var isAuto = global.currentTest.scaleModelId === 'auto';
    panel.style.display = isAuto ? 'block' : 'none';
    if (!isAuto) return;

    var m = tcEnsureAutoScaleModel();
    var minEl = document.getElementById('tcAutoMinGrade');
    var maxEl = document.getElementById('tcAutoMaxGrade');
    var intEl = document.getElementById('tcAutoInterval');
    var prEl = document.getElementById('tcAutoPointsRounding');
    var passPctEl = document.getElementById('tcAutoPassPct');

    if (minEl) minEl.value = String(m.minGrade);
    if (maxEl) maxEl.value = String(m.maxGrade);
    if (intEl) intEl.value = String(m.interval);
    if (prEl) prEl.value = String(m.pointsRounding || '0.5');
    if (passPctEl) passPctEl.value = m.passPercentGrade4Formula != null ? String(m.passPercentGrade4Formula) : String(m.passPercentGrade4);

    _populatePassGradeSelect();
    _updatePassEvalLabel();
    tcRenderAutoAnchorsList();
    if (!_presetsLoaded) {
      tcLoadAutoScalePresets(false);
    } else {
      tcRenderAutoCustomPresets();
    }
  }

  function tcApplyBuiltinAutoPreset(preset) {
    var m = tcEnsureAutoScaleModel();
    if (!m) return;
    var minG = Number(m.minGrade != null ? m.minGrade : 1.5);
    var maxG = Number(m.maxGrade != null ? m.maxGrade : 6);
    var step = Number(m.interval != null && m.interval > 0 ? m.interval : 0.5);
    var passG = Number(m.passGrade != null ? m.passGrade : 4);
    var span = maxG - minG;

    if (preset === 'linear') {
      var linPct = span > 0 ? Math.round(((passG - minG) / span) * 10000) / 100 : 50;
      m.passPercentGrade4 = linPct;
      m.passPercentGrade4Formula = String(linPct);
      m.anchors = [];
    } else if (preset === 'swiss') {
      var passPctEl = document.getElementById('tcAutoPassPct');
      var passPct = _evalFormula(passPctEl ? passPctEl.value : m.passPercentGrade4, 66.67);
      var upperTotal = Math.max(1, (maxG - passG + step) / step);
      var topRatio = (passPct / 100) + (((maxG - passG) / step) / upperTotal) * (1 - passPct / 100);
      var topPct = Math.round(Math.max(0, Math.min(1, topRatio)) * 10000) / 100;
      m.anchors = [{ grade: maxG, percent: topPct }];
    } else if (preset === 'buffer90') {
      var lin90 = span > 0 ? Math.round(((passG - minG) / span) * 9000) / 100 : 45;
      m.passPercentGrade4 = lin90;
      m.passPercentGrade4Formula = String(lin90);
      m.anchors = [{ grade: maxG, percent: 90 }];
    }

    tcSyncAutoScaleUI();
    _notifyAutoScaleChanged();
  }

  function tcApplyCustomAutoPreset(p) {
    if (!p || typeof p !== 'object') return;
    var m = tcEnsureAutoScaleModel();
    if (!m) return;
    if (p.minGrade != null) m.minGrade = Number(p.minGrade);
    if (p.maxGrade != null) m.maxGrade = Number(p.maxGrade);
    if (p.interval != null) m.interval = Number(p.interval);
    if (p.pointsRounding) m.pointsRounding = String(p.pointsRounding);
    if (p.passGrade != null) m.passGrade = Number(p.passGrade);
    m.passPercentGrade4 = Number(p.passPercentGrade4 != null ? p.passPercentGrade4 : 66.67);
    m.passPercentGrade4Formula = p.passPercentGrade4Formula != null ? String(p.passPercentGrade4Formula) : String(m.passPercentGrade4);
    m.anchors = Array.isArray(p.anchors)
      ? p.anchors.map(function (a) {
          var out = { grade: Number(a.grade), percent: Number(a.percent) };
          if (a.formula) out.formula = String(a.formula);
          return out;
        })
      : [];
    tcSyncAutoScaleUI();
    _notifyAutoScaleChanged();
  }

  function tcAddAutoAnchor() {
    var m = tcEnsureAutoScaleModel();
    if (!m) return;
    var steps = _computeSteps(m.maxGrade, m.minGrade, m.interval).sort(function (a, b) { return a - b; });
    var used = {};
    used[Math.round(Number(m.passGrade) * 10000) / 10000] = true;
    (m.anchors || []).forEach(function (a) {
      used[Math.round(Number(a.grade) * 10000) / 10000] = true;
    });
    var available = steps.filter(function (g) {
      return !used[Math.round(g * 10000) / 10000];
    });
    if (!available.length) return;
    var maxGVal = steps[steps.length - 1];
    var minGVal = steps[0];
    var pick = available.indexOf(maxGVal) >= 0 ? maxGVal : (available.indexOf(minGVal) >= 0 ? minGVal : available[Math.floor(available.length / 2)]);
    var curThresholds = _computeAnchored(steps, m.minGrade, m.maxGrade, m.passGrade, m.passPercentGrade4, m.anchors);
    var found = curThresholds.find(function (tItem) { return Math.abs(tItem.grade - pick) < 1e-6; });
    var curPct = found ? Math.round(found.ratio * 10000) / 100 : 50;
    m.anchors.push({ grade: pick, percent: curPct });
    tcRenderAutoAnchorsList();
    _notifyAutoScaleChanged();
  }

  async function tcPromptSaveAutoPreset() {
    var m = tcEnsureAutoScaleModel();
    if (!m) return;
    var promptMsg = _t('tcAutoScaleSavePresetPrompt', 'Preset name:');
    var name = (typeof global.showPrompt === 'function') ? await global.showPrompt(promptMsg, '') : null;
    if (!name || !name.trim()) return;
    var cleanName = name.trim();
    await tcLoadAutoScalePresets(true);
    var current = _customAutoPresets.slice();
    var existingIdx = current.findIndex(function (item) {
      return (item.name || '').toLowerCase() === cleanName.toLowerCase();
    });
    var entry = {
      id: existingIdx >= 0 ? current[existingIdx].id : _uid(),
      name: cleanName,
      minGrade: Number(m.minGrade != null ? m.minGrade : 1.5),
      maxGrade: Number(m.maxGrade != null ? m.maxGrade : 6),
      interval: Number(m.interval != null ? m.interval : 0.5),
      passGrade: Number(m.passGrade != null ? m.passGrade : 4),
      passPercentGrade4: Number(m.passPercentGrade4 != null ? m.passPercentGrade4 : 66.67),
      passPercentGrade4Formula: m.passPercentGrade4Formula || String(m.passPercentGrade4),
      anchors: (m.anchors || []).map(function (a) {
        var out = { grade: Number(a.grade), percent: Number(a.percent) };
        if (a.formula) out.formula = String(a.formula);
        return out;
      }),
      pointsRounding: m.pointsRounding || '0.5'
    };
    if (existingIdx >= 0) current[existingIdx] = entry;
    else current.push(entry);
    await tcSaveAutoScalePresets(current);
    tcRenderAutoCustomPresets();
    if (typeof global.showToast === 'function') {
      global.showToast(_tFmt('tcAutoScalePresetSaved', { name: cleanName }, 'Preset "' + cleanName + '" saved.'));
    }
  }

  function _initAutoScaleListeners() {
    var minEl = document.getElementById('tcAutoMinGrade');
    var maxEl = document.getElementById('tcAutoMaxGrade');
    var intEl = document.getElementById('tcAutoInterval');
    var prEl = document.getElementById('tcAutoPointsRounding');
    var passGradeEl = document.getElementById('tcAutoPassGrade');
    var passPctEl = document.getElementById('tcAutoPassPct');
    var addAnchorBtn = document.getElementById('tcAutoAddAnchorBtn');
    var savePresetBtn = document.getElementById('tcAutoSavePresetBtn');
    var builtinRow = document.getElementById('tcAutoPresetChips');

    if (minEl) {
      minEl.addEventListener('input', function () {
        var m = tcEnsureAutoScaleModel();
        if (!m) return;
        var val = parseFloat(minEl.value);
        if (!Number.isFinite(val)) return;
        m.minGrade = val;
        _populatePassGradeSelect();
        tcRenderAutoAnchorsList();
        _notifyAutoScaleChanged();
      });
    }
    if (maxEl) {
      maxEl.addEventListener('input', function () {
        var m = tcEnsureAutoScaleModel();
        if (!m) return;
        var val = parseFloat(maxEl.value);
        if (!Number.isFinite(val)) return;
        m.maxGrade = val;
        _populatePassGradeSelect();
        tcRenderAutoAnchorsList();
        _notifyAutoScaleChanged();
      });
    }
    if (intEl) {
      intEl.addEventListener('change', function () {
        var m = tcEnsureAutoScaleModel();
        if (!m) return;
        var val = parseFloat(intEl.value);
        if (!Number.isFinite(val) || val <= 0) return;
        m.interval = val;
        _populatePassGradeSelect();
        tcRenderAutoAnchorsList();
        _notifyAutoScaleChanged();
      });
    }
    if (prEl) {
      prEl.addEventListener('change', function () {
        var m = tcEnsureAutoScaleModel();
        if (!m) return;
        m.pointsRounding = prEl.value || 'none';
        _notifyAutoScaleChanged();
      });
    }
    if (passGradeEl) {
      passGradeEl.addEventListener('change', function () {
        var m = tcEnsureAutoScaleModel();
        if (!m) return;
        var newPass = Number(passGradeEl.value);
        m.passGrade = newPass;
        if (Array.isArray(m.anchors)) {
          m.anchors = m.anchors.filter(function (a) { return Math.abs(Number(a.grade) - newPass) > 1e-6; });
        }
        tcRenderAutoAnchorsList();
        _notifyAutoScaleChanged();
      });
    }
    if (passPctEl) {
      passPctEl.addEventListener('input', function () {
        var m = tcEnsureAutoScaleModel();
        if (!m) return;
        var raw = passPctEl.value.trim();
        m.passPercentGrade4Formula = raw;
        m.passPercentGrade4 = _evalFormula(raw, m.passPercentGrade4 != null ? m.passPercentGrade4 : 66.67);
        _updatePassEvalLabel();
        _notifyAutoScaleChanged();
      });
    }
    if (addAnchorBtn) {
      addAnchorBtn.addEventListener('click', tcAddAutoAnchor);
    }
    if (savePresetBtn) {
      savePresetBtn.addEventListener('click', tcPromptSaveAutoPreset);
    }
    if (builtinRow) {
      builtinRow.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-tc-auto-preset]');
        if (!btn) return;
        tcApplyBuiltinAutoPreset(btn.getAttribute('data-tc-auto-preset'));
      });
    }

    if (!_summaryBroadcastInit && typeof BroadcastChannel !== 'undefined') {
      _summaryBroadcastInit = true;
      try {
        var ch = new BroadcastChannel('cmt-summary-settings');
        ch.onmessage = function () {
          tcLoadAutoScalePresets(true);
        };
      } catch (_) {}
    }

    tcLoadAutoScalePresets(false);
  }

  document.addEventListener('DOMContentLoaded', _initAutoScaleListeners);

  global.tcCreateDefaultAutoScaleModel = tcCreateDefaultAutoScaleModel;
  global.tcEnsureAutoScaleModel = tcEnsureAutoScaleModel;
  global.tcSyncAutoScaleUI = tcSyncAutoScaleUI;
  global.tcLoadAutoScalePresets = tcLoadAutoScalePresets;
  global.tcApplyBuiltinAutoPreset = tcApplyBuiltinAutoPreset;
  global.tcApplyCustomAutoPreset = tcApplyCustomAutoPreset;
  global.tcAddAutoAnchor = tcAddAutoAnchor;
  global.tcPromptSaveAutoPreset = tcPromptSaveAutoPreset;
  global.tcRenderAutoCustomPresets = tcRenderAutoCustomPresets;
  global.tcRenderAutoAnchorsList = tcRenderAutoAnchorsList;
})(window);
