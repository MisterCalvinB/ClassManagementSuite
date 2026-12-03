// Grade Sheet — Individual Report Templates, Benchmark Formatter & Custom Template Manager
// Loaded before js/grade-sheet/gs-exports-reports.js

(function (global) {
  'use strict';

  const LS_CUSTOM_TEMPLATES_KEY = 'cmt-gs-report-custom-templates';
  const CUSTOM_TPL_FILE = 'custom-report-templates.js';
  const CUSTOM_TPL_VAR = 'customReportTemplateBank';

  let _customTemplates = [];
  let _loaded = false;
  let _managerBound = false;
  let _editingId = null;
  let _onApplyCallback = null;

  const BUILTIN_TEMPLATES = [
    { id: 'student-friendly', labelKey: 'gsReportTplStudentFriendly', fallback: 'Student-Friendly' },
    { id: 'classic', labelKey: 'gsReportTplClassic', fallback: 'Classic / Detailed' },
    { id: 'compact', labelKey: 'gsReportTplCompact', fallback: 'Compact Slip' },
    { id: 'narrative', labelKey: 'gsReportTplNarrative', fallback: 'Narrative / Parent-Ready' }
  ];

  const AVAILABLE_TOKENS = [
    'studentName', 'className', 'year', 'semester', 'testName', 'testDate', 'generatedDate',
    'grade', 'gradeBadge', 'pointsScored', 'pointsPossible', 'pointsPercent',
    'classMean', 'delta', 'benchmarkSummary', 'benchmarkCard', 'benchmarkGauge',
    'timelineChart', 'quartileChart', 'criteriaTable', 'observations', 'gradingScale',
    'classRank', 'testsPassed', 'performanceStatus'
  ];

  function tr(key, fallback, vars) {
    let s = (typeof global.t === 'function') ? global.t(key) : '';
    if (!s || s === key) s = fallback || key;
    if (vars && typeof vars === 'object') {
      Object.keys(vars).forEach(k => {
        s = s.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      });
    }
    return s;
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatDelta(delta) {
    if (delta == null || isNaN(delta)) return '—';
    const abs = Math.abs(delta);
    if (abs < 0.005) return '0.00';
    return (delta > 0 ? '+' : '-') + abs.toFixed(2);
  }

  /**
   * Computes student-friendly benchmark summary fields and plain-language sentence.
   */
  function formatBenchmarkSummary({ studentVal, classMean, fmtFn }) {
    const fmt = typeof fmtFn === 'function' ? fmtFn : (v => (v != null && !isNaN(v) ? Number(v).toFixed(2) : '—'));
    const hasStu = studentVal != null && !isNaN(studentVal);
    const hasMean = classMean != null && !isNaN(classMean);
    const yourGradeStr = hasStu ? fmt(studentVal) : '—';
    const classMeanStr = hasMean ? Number(classMean).toFixed(2) : '—';

    if (!hasStu || !hasMean) {
      return {
        hasData: false,
        yourGradeStr,
        classMeanStr,
        delta: null,
        deltaStr: '—',
        isAbove: false,
        isEqual: false,
        summarySentence: tr('gsRptBenchmarkNoClassData', 'Class average is not available yet.')
      };
    }

    const delta = Number(studentVal) - Number(classMean);
    const absStr = Math.abs(delta).toFixed(2);
    const isEqual = Math.abs(delta) < 0.005;
    const isAbove = delta >= 0.005;
    const deltaStr = formatDelta(delta);

    let summarySentence;
    if (isEqual) {
      summarySentence = tr('gsRptBenchmarkEqualSentence', 'Your grade matches the class average of {mean}.', { mean: classMeanStr });
    } else if (isAbove) {
      summarySentence = tr('gsRptBenchmarkAboveSentence', 'Your grade is {delta} above the class average of {mean}.', { delta: absStr, mean: classMeanStr });
    } else {
      summarySentence = tr('gsRptBenchmarkBelowSentence', 'Your grade is {delta} below the class average of {mean}.', { delta: absStr, mean: classMeanStr });
    }

    return {
      hasData: true,
      yourGradeStr,
      classMeanStr,
      delta,
      deltaStr,
      isAbove,
      isEqual,
      summarySentence
    };
  }

  /**
   * Renders a clear, student-friendly Class Comparison card showing Your Grade vs. Class Average
   * side-by-side plus a plain-language explanation sentence.
   */
  function renderBenchmarkComparisonCard({ studentVal, classMean, fmtFn, compact = false }) {
    const bm = formatBenchmarkSummary({ studentVal, classMean, fmtFn });
    const badgeBg = !bm.hasData ? '#f1f5f9' : (bm.isEqual ? '#fef3c7' : (bm.isAbove ? '#dcfce7' : '#fee2e2'));
    const badgeColor = !bm.hasData ? '#475569' : (bm.isEqual ? '#92400e' : (bm.isAbove ? '#166534' : '#991b1b'));
    const pad = compact ? '5px 7px' : '6px 9px';

    return `<div class="kpi-card bm-card" style="display:flex;flex-direction:column;justify-content:space-between;padding:${pad};background:var(--exp-bg-surface, #fff);border:var(--exp-border-width, 2px) solid var(--exp-border-color, #333333);box-shadow:var(--exp-shadow-sm, 3px 3px 0 #555555);border-radius:var(--exp-border-radius-sm, 6px);">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:3px;">
        <span class="kpi-label" style="margin:0;font-size:9px;">${esc(tr('gsRptClassComparison', 'Class Comparison'))}</span>
        <span style="display:inline-block;padding:1px 6px;border-radius:4px;font-size:9.5px;font-weight:800;border:1.5px solid #333333;background:${badgeBg};color:${badgeColor};">${esc(bm.deltaStr)}</span>
      </div>
      <div style="display:flex;align-items:center;gap:6px;margin-bottom:3px;">
        <div style="flex:1;background:#f8fafc;border:1.5px solid #cbd5e1;border-radius:4px;padding:2px 6px;display:flex;justify-content:space-between;align-items:baseline;gap:4px;">
          <span style="font-size:8px;font-weight:700;color:#64748b;text-transform:uppercase;">${esc(tr('gsRptYourGrade', 'Your Grade'))}</span>
          <span style="font-size:${compact ? '12px' : '13.5px'};font-weight:800;color:#1e293b;">${esc(bm.yourGradeStr)}</span>
        </div>
        <div style="flex:1;background:#f8fafc;border:1.5px solid #cbd5e1;border-radius:4px;padding:2px 6px;display:flex;justify-content:space-between;align-items:baseline;gap:4px;">
          <span style="font-size:8px;font-weight:700;color:#64748b;text-transform:uppercase;">${esc(tr('gsRptClassAverage', 'Class Avg'))}</span>
          <span style="font-size:${compact ? '12px' : '13.5px'};font-weight:800;color:#1976d2;">${esc(bm.classMeanStr)}</span>
        </div>
      </div>
      <div style="font-size:8.8px;font-weight:600;color:#334155;line-height:1.25;">${esc(bm.summarySentence)}</div>
    </div>`;
  }

  // ── Custom Template Persistence (customReportTemplates target + localStorage) ──

  function parseBankJsSource(code) {
    if (!code || typeof code !== 'string') return [];
    const trimmed = code.trim();
    if (!trimmed) return [];
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed;
    } catch (_) {}
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx !== -1) {
      let rhs = trimmed.slice(eqIdx + 1).trim();
      if (rhs.endsWith(';')) rhs = rhs.slice(0, -1).trim();
      try {
        const parsed = JSON.parse(rhs);
        if (Array.isArray(parsed)) return parsed;
      } catch (_) {}
    }
    return [];
  }

  function normalizeCustomTemplate(raw, idx) {
    if (!raw || typeof raw !== 'object') return null;
    const id = String(raw.id || ('custom-' + (idx + 1))).trim();
    const name = String(raw.name || 'Custom Template').trim();
    const appliesTo = ['all', 'test', 'semester', 'year'].includes(raw.appliesTo) ? raw.appliesTo : 'all';
    const htmlBody = String(raw.htmlBody || '');
    const customCss = String(raw.customCss || '');
    return { id, name, appliesTo, htmlBody, customCss };
  }

  function readLocalStorageTemplates() {
    try {
      const raw = localStorage.getItem(LS_CUSTOM_TEMPLATES_KEY);
      if (!raw) return [];
      const arr = JSON.parse(raw);
      return Array.isArray(arr) ? arr.map(normalizeCustomTemplate).filter(Boolean) : [];
    } catch (_) {
      return [];
    }
  }

  function writeLocalStorageTemplates(list) {
    try {
      localStorage.setItem(LS_CUSTOM_TEMPLATES_KEY, JSON.stringify(list || []));
    } catch (_) {}
  }

  async function loadCustomTemplates() {
    const collected = [];
    const seenIds = new Set();

    if (global.Desktop && typeof Desktop.isElectron === 'function' && Desktop.isElectron()) {
      try {
        const listed = await Desktop.listFiles('customReportTemplates', { extensions: ['.js', '.json'] });
        if (listed && listed.ok && Array.isArray(listed.files)) {
          for (const f of listed.files) {
            const fname = typeof f === 'string' ? f : (f && f.name);
            if (!fname) continue;
            const res = await Desktop.readText('customReportTemplates', fname);
            if (res && res.ok && res.content) {
              const items = parseBankJsSource(res.content);
              items.forEach((item, i) => {
                const norm = normalizeCustomTemplate(item, collected.length + i);
                if (norm && !seenIds.has(norm.id)) {
                  seenIds.add(norm.id);
                  collected.push(norm);
                }
              });
            }
          }
        }
      } catch (e) {
        console.warn('GsReportTemplates: failed to load customReportTemplates files', e);
      }
    }

    if (collected.length === 0) {
      readLocalStorageTemplates().forEach((item, i) => {
        const norm = normalizeCustomTemplate(item, i);
        if (norm && !seenIds.has(norm.id)) {
          seenIds.add(norm.id);
          collected.push(norm);
        }
      });
    } else {
      writeLocalStorageTemplates(collected);
    }

    _customTemplates = collected;
    _loaded = true;
    return _customTemplates.slice();
  }

  async function persistCustomTemplates() {
    writeLocalStorageTemplates(_customTemplates);
    if (global.Desktop && typeof Desktop.isElectron === 'function' && Desktop.isElectron()) {
      const content = `window.${CUSTOM_TPL_VAR} = ${JSON.stringify(_customTemplates, null, 2)};\n`;
      try {
        await Desktop.saveText('customReportTemplates', CUSTOM_TPL_FILE, content);
      } catch (e) {
        console.warn('GsReportTemplates: failed to save custom-report-templates.js', e);
      }
    }
  }

  function getCustomTemplates(reportType) {
    if (!_loaded) {
      _customTemplates = readLocalStorageTemplates();
    }
    if (!reportType) return _customTemplates.slice();
    const shortType = reportType.replace(/^batch-/, '').replace(/^student-/, '');
    return _customTemplates.filter(tpl => tpl.appliesTo === 'all' || tpl.appliesTo === shortType);
  }

  function getCustomTemplateById(id) {
    if (!id) return null;
    return getCustomTemplates().find(tpl => tpl.id === id) || null;
  }

  async function saveCustomTemplate(tplInput) {
    const id = tplInput.id || ('custom-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6));
    const norm = normalizeCustomTemplate({ ...tplInput, id }, _customTemplates.length);
    const idx = _customTemplates.findIndex(t => t.id === norm.id);
    if (idx !== -1) {
      _customTemplates[idx] = norm;
    } else {
      _customTemplates.push(norm);
    }
    _loaded = true;
    await persistCustomTemplates();
    return norm;
  }

  async function deleteCustomTemplate(id) {
    _customTemplates = _customTemplates.filter(t => t.id !== id);
    _loaded = true;
    await persistCustomTemplates();
  }

  // ── Built-in Layout Renderers ──

  function buildStudentTestHtml(templateId, ctx) {
    const {
      fullName, className, semLabel, testLabel, testDate,
      grade, gradeBadgeStyle, totals, defaultTotals,
      classTestStats, gaugeSvg, criteriaRowsHtml, obsHtml, scaleTableHtml,
      incKpi, incCharts, incCriteria, incComments, incObs, incScale, incMeans,
      fitPage, reportCss, autoScaleScript, classMeanTotalScored
    } = ctx;

    const bm = formatBenchmarkSummary({ studentVal: grade, classMean: classTestStats.mean, fmtFn: ctx.fmtN });
    const scoredTotal = (totals.totalScored || 0) + (totals.totalBonusScored || 0);
    const maxTotal = defaultTotals.totalPossible || 0;
    const ptsPct = maxTotal > 0 ? Math.round((scoredTotal / maxTotal) * 100) + '%' : '-';
    const ptsText = `${ctx.fmtN(scoredTotal)} / ${ctx.fmtN(maxTotal)}`;

    const criteriaBlock = (incCriteria && criteriaRowsHtml)
      ? `<div class="section-heading">${esc(tr('gsRptCriteriaBreakdown', 'Results by Criterion'))}</div>
         <table class="report-table">
           <thead><tr>
             <th style="width:32%;">${esc(tr('gsCriteriaLabelName', 'Criterion'))}</th>
             <th class="center" style="width:18%;">${esc(tr('gsGradingManualPts', 'Points'))}</th>
             ${incMeans ? `<th class="center" style="width:18%;">${esc(tr('gsReportClassMeanHeader', 'Class Mean'))}</th>` : ''}
             ${incComments ? `<th>${esc(tr('gsColComments', 'Comment'))}</th>` : ''}
           </tr></thead>
           <tbody>
             ${criteriaRowsHtml}
             <tr style="background:#f1f5f9;font-weight:800;">
               <td>${esc(tr('gsTotal', 'Total'))}</td>
               <td class="center">${esc(ptsText)}</td>
               ${incMeans ? `<td class="center" style="color:#475569;">${classMeanTotalScored != null ? esc(`${ctx.fmtN(classMeanTotalScored)} / ${ctx.fmtN(maxTotal)}`) : '—'}</td>` : ''}
               ${incComments ? '<td></td>' : ''}
             </tr>
           </tbody>
         </table>`
      : '';

    const scaleBlock = incScale
      ? `<div class="section-heading">${esc(tr('gsRptGradingScale', 'How Your Grade Was Calculated'))}</div>${scaleTableHtml}`
      : '';

    const obsBlock = incObs ? obsHtml : '';

    if (templateId === 'compact') {
      return `<!DOCTYPE html><html><head><meta charset="utf-8">
        <title>${esc(fullName)} - ${esc(testLabel)}</title>
        <style>${reportCss}
          .report-page { padding: 10px 14px; }
          .compact-top { display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #333; padding-bottom:5px; margin-bottom:6px; gap:10px; }
          .compact-row { display:grid; grid-template-columns:${(incKpi && incCharts) ? '0.62fr 1.15fr 1.25fr' : '1fr'}; gap:6px; align-items:stretch; margin-bottom:6px; }
        </style></head><body>
        <div class="report-page ${fitPage ? 'fit-one-page' : ''}">
          <div class="compact-top">
            <div>
              <div style="font-size:14.5px;font-weight:800;">${esc(fullName)} — ${esc(testLabel)}</div>
              <div style="font-size:9.5px;color:#475569;">${esc(className)} · ${esc(semLabel)} · ${esc(testDate || 'N/A')}</div>
            </div>
            <div class="badge" style="font-size:14px;${gradeBadgeStyle}">${esc(tr('gsColGrade', 'Grade'))}: ${grade != null ? esc(ctx.fmtN(grade)) : '—'}</div>
          </div>
          ${(incKpi || incCharts) ? `<div class="compact-row">
            ${incKpi ? `<div class="kpi-card" style="display:flex;flex-direction:column;justify-content:center;padding:5px 8px;">
              <div class="kpi-label" style="font-size:8.5px;">${esc(tr('gsRptPointsScored', 'Points Scored'))}</div>
              <div style="font-size:13.5px;font-weight:800;">${esc(ptsText)}</div>
              <div style="font-size:9.5px;font-weight:700;color:#475569;">${esc(ptsPct)}</div>
            </div>` : ''}
            ${incKpi ? renderBenchmarkComparisonCard({ studentVal: grade, classMean: classTestStats.mean, fmtFn: ctx.fmtN, compact: true }) : ''}
            ${incCharts ? `<div style="display:flex;align-items:stretch;">${gaugeSvg}</div>` : ''}
          </div>` : ''}
          ${criteriaBlock}
          ${obsBlock}
          ${scaleBlock}
        </div>
        ${autoScaleScript}
      </body></html>`;
    }

    if (templateId === 'narrative') {
      const intro = tr('gsRptNarrativeIntroTest', 'Dear student and parents, here is the detailed feedback for {test} ({class}).', {
        test: testLabel,
        class: className
      });
      return `<!DOCTYPE html><html><head><meta charset="utf-8">
        <title>${esc(fullName)} - ${esc(testLabel)}</title>
        <style>${reportCss}
          .narrative-row { display:grid; grid-template-columns:${incCharts ? '1.05fr 1.25fr' : '1fr'}; gap:6px; align-items:stretch; margin-bottom:6px; }
          .narrative-intro { background:var(--exp-bg-alt, #fffbeb); border:var(--exp-border-width, 2px) solid var(--exp-border-color, #333333); box-shadow:var(--exp-shadow-sm, 3px 3px 0 #555555); border-radius:var(--exp-border-radius-sm, 6px); padding:7px 10px; font-size:10px; line-height:1.35; display:flex; flex-direction:column; justify-content:center; }
        </style></head><body>
        <div class="report-page ${fitPage ? 'fit-one-page' : ''}">
          <div class="report-header">
            <div>
              <div class="report-title">${esc(fullName)} — ${esc(testLabel)}</div>
              <div class="report-subtitle">${esc(className)} · ${esc(semLabel)} · ${esc(testDate || 'N/A')}</div>
            </div>
            <div class="report-meta">
              <div class="badge" style="font-size:15px;${gradeBadgeStyle}">${esc(tr('gsColGrade', 'Grade'))}: ${grade != null ? esc(ctx.fmtN(grade)) : '—'}</div>
            </div>
          </div>
          <div class="narrative-row">
            <div class="narrative-intro">
              <div style="font-weight:700;margin-bottom:2px;">${esc(intro)}</div>
              <div>${esc(tr('gsRptPointsScored', 'Points Scored'))}: <strong>${esc(ptsText)}</strong> (${esc(ptsPct)}). ${esc(bm.summarySentence)}</div>
            </div>
            ${incCharts ? `<div style="display:flex;align-items:stretch;">${gaugeSvg}</div>` : ''}
          </div>
          ${obsBlock}
          ${criteriaBlock}
          ${scaleBlock}
        </div>
        ${autoScaleScript}
      </body></html>`;
    }

    // Default: 'student-friendly' — single compact horizontal row for Points, Class Comparison, and Gauge
    return `<!DOCTYPE html><html><head><meta charset="utf-8">
      <title>${esc(fullName)} - ${esc(testLabel)}</title>
      <style>${reportCss}</style></head><body>
      <div class="report-page ${fitPage ? 'fit-one-page' : ''}">
        <div class="report-header">
          <div>
            <div class="report-title">${esc(fullName)} — ${esc(testLabel)}</div>
            <div class="report-subtitle">${esc(className)} · ${esc(semLabel)} · ${esc(testDate || 'N/A')}</div>
          </div>
          <div class="report-meta">
            <div class="badge" style="font-size:15px;${gradeBadgeStyle}">${esc(tr('gsColGrade', 'Grade'))}: ${grade != null ? esc(ctx.fmtN(grade)) : '—'}</div>
          </div>
        </div>
        ${(incKpi || incCharts) ? `
        <div style="display:grid;grid-template-columns:${(incKpi && incCharts) ? '0.62fr 1.15fr 1.35fr' : (incKpi ? '0.7fr 1.3fr' : '1fr')};gap:6px;align-items:stretch;margin-bottom:6px;">
          ${incKpi ? `<div class="kpi-card" style="display:flex;flex-direction:column;justify-content:center;padding:6px 9px;">
            <div class="kpi-label" style="font-size:8.5px;">${esc(tr('gsRptPointsScored', 'Points Scored'))}</div>
            <div class="kpi-value" style="font-size:14.5px;">${esc(ptsText)}</div>
            <div class="kpi-sub" style="font-weight:700;">${esc(ptsPct)}</div>
          </div>` : ''}
          ${incKpi ? renderBenchmarkComparisonCard({ studentVal: grade, classMean: classTestStats.mean, fmtFn: ctx.fmtN }) : ''}
          ${incCharts ? `<div style="display:flex;align-items:stretch;">${gaugeSvg}</div>` : ''}
        </div>` : ''}
        ${criteriaBlock}
        ${obsBlock}
        ${scaleBlock}
      </div>
      ${autoScaleScript}
    </body></html>`;
  }

  function buildStudentSemesterHtml(templateId, ctx) {
    const {
      fullName, className, year, semLabel, studentAvg, classSemStats,
      rank, totalStudents, passedCount, gradedCount, belowPassCount,
      timelineSvg, gaugeSvg, testRowsHtml, fitPage, reportCss, autoScaleScript,
      stuSemKpi = true, stuSemRank = true, stuSemTimeline = true, stuSemGauge = true,
      stuSemTable = true, stuSemColDate = true, stuSemColMean = true,
      stuSemColDelta = true, stuSemColNotes = true
    } = ctx;

    const bm = formatBenchmarkSummary({ studentVal: studentAvg, classMean: classSemStats.mean, fmtFn: ctx.fmtAvg });
    const isPassing = studentAvg != null && studentAvg >= 4.0;
    const statusText = isPassing ? tr('gsRptStatusSufficient', 'Passing') : tr('gsRptStatusInsufficient', 'Needs Support');
    const statusColor = isPassing ? '#166534' : '#991b1b';

    const rankSubPart = stuSemRank ? ` · ${esc(tr('gsRptClassRank', 'Class Rank'))}: #${rank || '-'} ${esc(tr('gsRptOfStudents', 'of {n} students', { n: totalStudents }))}` : '';
    const chartsHtml = (stuSemTimeline || stuSemGauge)
      ? `<div style="display:grid;grid-template-columns:${(stuSemTimeline && stuSemGauge) ? '1.25fr 1fr' : '1fr'};gap:6px;align-items:stretch;margin-bottom:6px;">
          ${stuSemTimeline ? `<div>${timelineSvg}</div>` : ''}
          ${stuSemGauge ? `<div style="display:flex;align-items:stretch;">${gaugeSvg}</div>` : ''}
        </div>`
      : '';

    const tableHtml = stuSemTable ? `<div class="section-heading" style="margin-top:6px;">${esc(tr('gsRptCriteriaBreakdown', 'Assessment Breakdown'))}</div>
      <table class="report-table">
        <thead><tr>
          <th class="center" style="width:40px;">#</th>
          <th style="width:140px;">${esc(tr('gsTestName', 'Test Name'))}</th>
          ${stuSemColDate ? `<th class="center" style="width:80px;">${esc(tr('gsColDate', 'Date'))}</th>` : ''}
          <th class="center" style="width:65px;background:#fff9c4;">${esc(tr('gsColGrade', 'Grade'))}</th>
          ${stuSemColMean ? `<th class="center" style="width:80px;">${esc(tr('gsRptClassAverage', 'Class Average'))}</th>` : ''}
          ${stuSemColDelta ? `<th class="center" style="width:65px;">${esc(tr('gsColDelta', 'Delta'))}</th>` : ''}
          ${stuSemColNotes ? `<th>${esc(tr('gsRptTeacherFeedback', 'Teacher Feedback & Observations'))}</th>` : ''}
        </tr></thead>
        <tbody>${testRowsHtml}</tbody>
      </table>` : '';

    if (templateId === 'compact') {
      return `<!DOCTYPE html><html><head><meta charset="utf-8">
        <title>${esc(fullName)} - ${esc(semLabel)}</title>
        <style>${reportCss}</style></head><body>
        <div class="report-page ${fitPage ? 'fit-one-page' : ''}">
          <div class="report-header">
            <div>
              <div class="report-title">${esc(fullName)} — ${esc(semLabel)}</div>
              <div class="report-subtitle">${esc(className)} · ${esc(year)}${rankSubPart}</div>
            </div>
            <div class="badge" style="font-size:15px;">${studentAvg != null ? esc(ctx.fmtAvg(studentAvg)) : '-'}</div>
          </div>
          ${(stuSemKpi || stuSemGauge) ? `<div style="display:grid;grid-template-columns:${(stuSemKpi && stuSemGauge) ? '1fr 1.2fr' : '1fr'};gap:8px;margin-bottom:8px;">
            ${stuSemKpi ? renderBenchmarkComparisonCard({ studentVal: studentAvg, classMean: classSemStats.mean, fmtFn: ctx.fmtAvg, compact: true }) : ''}
            ${stuSemGauge ? `<div>${gaugeSvg}</div>` : ''}
          </div>` : ''}
          ${tableHtml}
        </div>
        ${autoScaleScript}
      </body></html>`;
    }

    if (templateId === 'narrative') {
      const intro = tr('gsRptNarrativeIntroSem', 'Dear student and parents, here is the {sem} progress summary for {class}.', {
        sem: semLabel,
        class: className
      });
      return `<!DOCTYPE html><html><head><meta charset="utf-8">
        <title>${esc(fullName)} - ${esc(semLabel)}</title>
        <style>${reportCss}</style></head><body>
        <div class="report-page ${fitPage ? 'fit-one-page' : ''}">
          <div class="report-header">
            <div>
              <div class="report-title">${esc(fullName)} — ${esc(semLabel)}</div>
              <div class="report-subtitle">${esc(className)} · ${esc(year)}${rankSubPart}</div>
            </div>
            <div class="badge" style="font-size:15px;color:${statusColor};">${esc(statusText)} (${studentAvg != null ? esc(ctx.fmtAvg(studentAvg)) : '-'})</div>
          </div>
          <div style="background:var(--exp-bg-alt, #fffbeb);border:var(--exp-border-width, 2px) solid var(--exp-border-color, #333);box-shadow:var(--exp-shadow-sm, 3px 3px 0 #555);border-radius:var(--exp-border-radius-sm, 6px);padding:8px 12px;font-size:11px;margin-bottom:6px;">
            <div style="font-weight:700;margin-bottom:3px;">${esc(intro)}</div>
            <div>${esc(bm.summarySentence)} ${esc(tr('gsRptTestsPassed', 'Tests Passed'))}: <strong>${passedCount} / ${gradedCount}</strong>.</div>
          </div>
          ${chartsHtml}
          ${tableHtml}
        </div>
        ${autoScaleScript}
      </body></html>`;
    }

    // Default: 'student-friendly'
    return `<!DOCTYPE html><html><head><meta charset="utf-8">
      <title>${esc(fullName)} - ${esc(semLabel)}</title>
      <style>${reportCss}</style></head><body>
      <div class="report-page ${fitPage ? 'fit-one-page' : ''}">
        <div class="report-header">
          <div>
            <div class="report-title">${esc(fullName)} — ${esc(semLabel)}</div>
            <div class="report-subtitle">${esc(className)} · ${esc(year)}${rankSubPart}</div>
          </div>
          <div class="report-meta">${new Date().toLocaleDateString()}</div>
        </div>
        ${stuSemKpi ? `<div style="display:grid;grid-template-columns:${stuSemRank ? '1.4fr 0.8fr 0.8fr' : '1.4fr 1fr'};gap:6px;margin-bottom:6px;align-items:stretch;">
          ${renderBenchmarkComparisonCard({ studentVal: studentAvg, classMean: classSemStats.mean, fmtFn: ctx.fmtAvg })}
          <div class="kpi-card" style="padding:6px 8px;">
            <div class="kpi-label" style="font-size:8.5px;">${esc(tr('gsRptTestsPassed', 'Tests Passed'))}</div>
            <div class="kpi-value" style="font-size:14.5px;">${passedCount} / ${gradedCount}</div>
            <div class="kpi-sub">${belowPassCount ? esc(tr('gsRptTestsBelowPass', '{n} below pass mark', { n: belowPassCount })) : esc(tr('gsRptAllTestsPassed', 'All tests passed'))}</div>
          </div>
          ${stuSemRank ? `<div class="kpi-card" style="padding:6px 8px;">
            <div class="kpi-label" style="font-size:8.5px;">${esc(tr('gsRptClassRank', 'Class Rank'))}</div>
            <div class="kpi-value" style="font-size:14.5px;">#${rank || '-'}</div>
            <div class="kpi-sub" style="color:${statusColor};font-weight:700;">${esc(statusText)}</div>
          </div>` : ''}
        </div>` : ''}
        ${chartsHtml}
        ${tableHtml}
      </div>
      ${autoScaleScript}
    </body></html>`;
  }

  function buildStudentYearHtml(templateId, ctx) {
    const {
      fullName, className, year, c, classYearStats, totalStudents,
      timelineSvg, quartileSvg, testRowsHtml, fitPage, reportCss, autoScaleScript,
      stuSemKpi = true, stuSemRank = true, stuSemTimeline = true, stuSemGauge = true,
      stuSemTable = true, stuSemColDate = true, stuSemColMean = true,
      stuSemColDelta = true, stuSemColNotes = true
    } = ctx;

    const bm = formatBenchmarkSummary({ studentVal: c.yearAvg, classMean: classYearStats.mean, fmtFn: ctx.fmtAvg });
    const prog = (c.sem2Avg != null && c.sem1Avg != null) ? (c.sem2Avg - c.sem1Avg) : null;
    const progLabel = prog == null ? '—' : (Math.abs(prog) < 0.05 ? tr('gsRptSteady', 'Steady vs. S1') : (prog > 0 ? tr('gsRptImproved', 'Improved vs. S1') : tr('gsRptDeclined', 'Lower vs. S1')));

    const rankSubPart = stuSemRank ? ` · ${esc(tr('gsRptClassRank', 'Class Rank'))}: #${c.rank || '-'} ${esc(tr('gsRptOfStudents', 'of {n} students', { n: totalStudents }))}` : '';
    const chartsHtml = (stuSemTimeline || stuSemGauge)
      ? `<div style="display:grid;grid-template-columns:${(stuSemTimeline && stuSemGauge) ? '1.25fr 1fr' : '1fr'};gap:6px;align-items:stretch;margin-bottom:4px;">
          ${stuSemTimeline ? `<div>${timelineSvg}</div>` : ''}
          ${stuSemGauge ? `<div style="display:flex;align-items:stretch;">${quartileSvg}</div>` : ''}
        </div>`
      : '';

    const tableHtml = stuSemTable ? `<div class="section-heading" style="margin-top:6px;">${esc(tr('gsRptCriteriaBreakdown', 'Annual Assessment History'))}</div>
      <table class="report-table">
        <thead><tr>
          <th class="center" style="width:40px;">Sem</th>
          <th style="width:130px;">${esc(tr('gsTestName', 'Test Name'))}</th>
          ${stuSemColDate ? `<th class="center" style="width:75px;">${esc(tr('gsColDate', 'Date'))}</th>` : ''}
          <th class="center" style="width:65px;background:#fff9c4;">${esc(tr('gsColGrade', 'Grade'))}</th>
          ${stuSemColMean ? `<th class="center" style="width:80px;">${esc(tr('gsRptClassAverage', 'Class Average'))}</th>` : ''}
          ${stuSemColDelta ? `<th class="center" style="width:65px;">${esc(tr('gsColDelta', 'Delta'))}</th>` : ''}
          ${stuSemColNotes ? `<th>${esc(tr('gsRptTeacherFeedback', 'Teacher Feedback & Observations'))}</th>` : ''}
        </tr></thead>
        <tbody>${testRowsHtml}</tbody>
      </table>` : '';

    if (templateId === 'compact') {
      return `<!DOCTYPE html><html><head><meta charset="utf-8">
        <title>${esc(fullName)} - Annual Report</title>
        <style>${reportCss}</style></head><body>
        <div class="report-page ${fitPage ? 'fit-one-page' : ''}">
          <div class="report-header">
            <div>
              <div class="report-title">${esc(fullName)}</div>
              <div class="report-subtitle">${esc(className)} · ${esc(year)}${stuSemRank ? ` · #${c.rank || '-'} ${esc(tr('gsRptOfStudents', 'of {n} students', { n: totalStudents }))}` : ''}</div>
            </div>
            <div class="badge" style="font-size:15px;">${c.yearAvg != null ? esc(ctx.fmtAvg(c.yearAvg)) : '-'}</div>
          </div>
          ${stuSemKpi ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:8px;">
            ${renderBenchmarkComparisonCard({ studentVal: c.yearAvg, classMean: classYearStats.mean, fmtFn: ctx.fmtAvg, compact: true })}
            <div class="kpi-card">
              <div class="kpi-label">${esc(tr('gsRptProgression', 'Semester Progression'))}</div>
              <div class="kpi-value">${prog != null ? esc((prog >= 0 ? '+' : '') + prog.toFixed(1)) : '—'}</div>
              <div class="kpi-sub">S1: ${c.sem1Avg != null ? esc(ctx.fmtAvg(c.sem1Avg)) : '-'} · S2: ${c.sem2Avg != null ? esc(ctx.fmtAvg(c.sem2Avg)) : '-'}</div>
            </div>
          </div>` : ''}
          ${tableHtml}
        </div>
        ${autoScaleScript}
      </body></html>`;
    }

    if (templateId === 'narrative') {
      const intro = tr('gsRptNarrativeIntroYear', 'Dear student and parents, here is the annual progress summary for {class}.', { class: className });
      return `<!DOCTYPE html><html><head><meta charset="utf-8">
        <title>${esc(fullName)} - Annual Report</title>
        <style>${reportCss}</style></head><body>
        <div class="report-page ${fitPage ? 'fit-one-page' : ''}">
          <div class="report-header">
            <div>
              <div class="report-title">${esc(fullName)}</div>
              <div class="report-subtitle">${esc(className)} · ${esc(year)}${rankSubPart}</div>
            </div>
            <div class="badge" style="font-size:15px;">${c.yearAvg != null ? esc(ctx.fmtAvg(c.yearAvg)) : '-'}</div>
          </div>
          <div style="background:var(--exp-bg-alt, #fffbeb);border:var(--exp-border-width, 2px) solid var(--exp-border-color, #333);box-shadow:var(--exp-shadow-sm, 3px 3px 0 #555);border-radius:var(--exp-border-radius-sm, 6px);padding:8px 12px;font-size:11px;margin-bottom:6px;">
            <div style="font-weight:700;margin-bottom:3px;">${esc(intro)}</div>
            <div>${esc(bm.summarySentence)} ${esc(tr('gsRptProgression', 'Semester Progression'))}: <strong>${esc(progLabel)}</strong>.</div>
          </div>
          ${chartsHtml}
          ${tableHtml}
        </div>
        ${autoScaleScript}
      </body></html>`;
    }

    // Default: 'student-friendly'
    return `<!DOCTYPE html><html><head><meta charset="utf-8">
      <title>${esc(fullName)} - Annual Report</title>
      <style>${reportCss}</style></head><body>
      <div class="report-page ${fitPage ? 'fit-one-page' : ''}">
        <div class="report-header">
          <div>
            <div class="report-title">${esc(fullName)}</div>
            <div class="report-subtitle">${esc(className)} · ${esc(year)}${rankSubPart}</div>
          </div>
          <div class="report-meta">${new Date().toLocaleDateString()}</div>
        </div>
        ${stuSemKpi ? `<div style="display:grid;grid-template-columns:1.4fr 0.8fr 0.8fr;gap:6px;margin-bottom:6px;align-items:stretch;">
          ${renderBenchmarkComparisonCard({ studentVal: c.yearAvg, classMean: classYearStats.mean, fmtFn: ctx.fmtAvg })}
          <div class="kpi-card" style="padding:6px 8px;">
            <div class="kpi-label" style="font-size:8.5px;">S1 / S2</div>
            <div class="kpi-value" style="font-size:14px;">${c.sem1Avg != null ? esc(ctx.fmtAvg(c.sem1Avg)) : '-'} / ${c.sem2Avg != null ? esc(ctx.fmtAvg(c.sem2Avg)) : '-'}</div>
            <div class="kpi-sub">Final: ${c.roundedFinal != null ? esc(ctx.fmtAvg(c.roundedFinal)) : '-'}</div>
          </div>
          <div class="kpi-card" style="padding:6px 8px;">
            <div class="kpi-label" style="font-size:8.5px;">${esc(tr('gsRptProgression', 'Semester Progression'))}</div>
            <div class="kpi-value" style="font-size:14px;color:${prog != null && prog >= 0 ? '#166534' : '#991b1b'};">${prog != null ? esc((prog >= 0 ? '+' : '') + prog.toFixed(1)) : '—'}</div>
            <div class="kpi-sub">${esc(progLabel)}</div>
          </div>
        </div>` : ''}
        ${chartsHtml}
        ${(stuSemGauge && classYearStats.median != null) ? `<div style="font-size:9.5px;color:#475569;font-weight:600;margin-top:3px;">${esc(tr('gsRptClassMedian', 'Class Middle (Median): {val}', { val: classYearStats.median.toFixed(2) }))} · ${esc(tr('gsRptMiddle50', 'Middle 50% of Class: {q1} - {q3}', { q1: (classYearStats.q1 != null ? classYearStats.q1.toFixed(2) : '-'), q3: (classYearStats.q3 != null ? classYearStats.q3.toFixed(2) : '-') }))}</div>` : ''}
        ${tableHtml}
      </div>
      ${autoScaleScript}
    </body></html>`;
  }

  // ── Custom Template Token Renderer ──

  function renderCustomTemplateHtml(tpl, reportType, ctx) {
    const bm = formatBenchmarkSummary({
      studentVal: ctx.studentVal,
      classMean: ctx.classMean,
      fmtFn: ctx.fmtFn
    });

    const tokens = {
      studentName: esc(ctx.fullName || ''),
      className: esc(ctx.className || ''),
      year: esc(ctx.year || ''),
      semester: esc(ctx.semLabel || ''),
      testName: esc(ctx.testLabel || ''),
      testDate: esc(ctx.testDate || ''),
      generatedDate: esc(new Date().toLocaleDateString()),
      grade: esc(ctx.gradeStr || '—'),
      gradeBadge: ctx.gradeBadgeHtml || esc(ctx.gradeStr || '—'),
      pointsScored: esc(ctx.pointsScoredStr || '—'),
      pointsPossible: esc(ctx.pointsPossibleStr || '—'),
      pointsPercent: esc(ctx.pointsPercentStr || '—'),
      classMean: esc(bm.classMeanStr),
      delta: esc(bm.deltaStr),
      benchmarkSummary: esc(bm.summarySentence),
      benchmarkCard: renderBenchmarkComparisonCard({
        studentVal: ctx.studentVal,
        classMean: ctx.classMean,
        fmtFn: ctx.fmtFn
      }),
      benchmarkGauge: ctx.gaugeSvg || '',
      timelineChart: ctx.timelineSvg || '',
      quartileChart: ctx.quartileSvg || '',
      criteriaTable: ctx.criteriaBlockHtml || '',
      observations: ctx.obsHtml || '',
      gradingScale: ctx.scaleTableHtml || '',
      classRank: esc(ctx.classRankStr || '—'),
      testsPassed: esc(ctx.testsPassedStr || '—'),
      performanceStatus: esc(ctx.performanceStatusStr || '—')
    };

    let body = String(tpl.htmlBody || '');
    Object.keys(tokens).forEach(key => {
      body = body.replace(new RegExp('\\{\\{\\s*' + key + '\\s*\\}\\}', 'g'), tokens[key]);
    });

    return `<!DOCTYPE html><html><head><meta charset="utf-8">
      <title>${esc(ctx.fullName || 'Report')} - ${esc(tpl.name || 'Custom')}</title>
      <style>${ctx.reportCss || ''}\n${tpl.customCss || ''}</style></head><body>
      <div class="report-page ${ctx.fitPage ? 'fit-one-page' : ''}">
        ${body}
      </div>
      ${ctx.autoScaleScript || ''}
    </body></html>`;
  }

  function getStarterHtmlBody(baseId) {
    if (baseId === 'compact') {
      return `<div class="report-header">
  <div>
    <div class="report-title">{{studentName}} — {{testName}}</div>
    <div class="report-subtitle">{{className}} · {{semester}} · {{testDate}}</div>
  </div>
  <div class="badge">{{gradeBadge}}</div>
</div>
<div style="display:grid;grid-template-columns:1fr 1.2fr;gap:8px;margin-bottom:8px;">
  {{benchmarkCard}}
  <div>{{benchmarkGauge}}</div>
</div>
{{criteriaTable}}
{{observations}}`;
    }
    if (baseId === 'narrative') {
      return `<div class="report-header">
  <div>
    <div class="report-title">{{studentName}}</div>
    <div class="report-subtitle">{{className}} · {{semester}} · {{testName}}</div>
  </div>
  <div class="badge">{{gradeBadge}}</div>
</div>
<div style="background:#fffbeb;border:2px solid #333;border-radius:6px;padding:10px 12px;margin-bottom:10px;">
  <p><strong>{{benchmarkSummary}}</strong></p>
  <p>Points: {{pointsScored}} / {{pointsPossible}} ({{pointsPercent}})</p>
</div>
{{observations}}
{{benchmarkGauge}}
{{criteriaTable}}
{{gradingScale}}`;
    }
    return `<div class="report-header">
  <div>
    <div class="report-title">{{studentName}} — {{testName}}</div>
    <div class="report-subtitle">{{className}} · {{semester}} · {{testDate}}</div>
  </div>
  <div class="badge">{{gradeBadge}}</div>
</div>
<div style="display:grid;grid-template-columns:1fr 1.2fr;gap:10px;margin-bottom:10px;">
  {{benchmarkCard}}
  <div>{{benchmarkGauge}}</div>
</div>
{{criteriaTable}}
{{observations}}
{{gradingScale}}`;
  }

  // ── Markdown Builder for DOCX Export Parity ──

  function buildStudentReportMarkdown(type, ctx) {
    const bm = formatBenchmarkSummary({
      studentVal: ctx.studentVal,
      classMean: ctx.classMean,
      fmtFn: ctx.fmtFn
    });
    const lines = [
      `# ${ctx.fullName || 'Student Report'}`,
      `**${ctx.className || ''}** | ${ctx.semLabel || ctx.year || ''} ${ctx.testLabel ? '| ' + ctx.testLabel : ''}`,
      '',
      `## ${tr('gsRptClassComparison', 'Class Comparison')}`,
      `- **${tr('gsRptYourGrade', 'Your Grade')}:** ${bm.yourGradeStr}`,
      `- **${tr('gsRptClassAverage', 'Class Average')}:** ${bm.classMeanStr} (${bm.deltaStr})`,
      `- ${bm.summarySentence}`,
      ''
    ];
    if (ctx.pointsScoredStr && ctx.pointsPossibleStr) {
      lines.push(`- **${tr('gsRptPointsScored', 'Points Scored')}:** ${ctx.pointsScoredStr} / ${ctx.pointsPossibleStr} (${ctx.pointsPercentStr || '-'})`, '');
    }
    if (Array.isArray(ctx.markdownRows) && ctx.markdownRows.length > 0) {
      lines.push(`## ${tr('gsRptCriteriaBreakdown', 'Breakdown')}`, '');
      lines.push(...ctx.markdownRows, '');
    }
    if (ctx.markdownObs) {
      lines.push(`## ${tr('gsRptTeacherFeedback', 'Teacher Feedback & Observations')}`, '', ctx.markdownObs, '');
    }
    return lines.join('\n');
  }

  // ── Custom Template Manager Modal UI ──

  function renderSavedTemplatesList() {
    const listEl = document.getElementById('gs-tpl-mgr-list');
    if (!listEl) return;
    const list = getCustomTemplates();
    if (!list.length) {
      listEl.innerHTML = `<div style="font-size:0.8rem;color:#64748b;padding:8px;">${esc(tr('gsTplMgrEmpty', 'No custom templates yet. Create one or clone a built-in template.'))}</div>`;
      return;
    }
    listEl.innerHTML = list.map(tpl => {
      const active = tpl.id === _editingId;
      return `<button type="button" class="btn gs-tpl-list-item${active ? ' primary' : ''}" data-tpl-id="${esc(tpl.id)}" style="width:100%;text-align:left;justify-content:space-between;display:flex;align-items:center;margin-bottom:4px;font-size:0.82rem;">
        <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(tpl.name)}</span>
        <span style="font-size:0.7rem;opacity:0.75;text-transform:uppercase;">${esc(tpl.appliesTo)}</span>
      </button>`;
    }).join('');
  }

  function populateEditorFromTemplate(tpl) {
    _editingId = tpl ? tpl.id : null;
    const nameEl = document.getElementById('gs-tpl-mgr-name');
    const appliesEl = document.getElementById('gs-tpl-mgr-applies');
    const htmlEl = document.getElementById('gs-tpl-mgr-html');
    const cssEl = document.getElementById('gs-tpl-mgr-css');
    const delBtn = document.getElementById('gs-tpl-mgr-delete');

    if (nameEl) nameEl.value = tpl ? tpl.name : '';
    if (appliesEl) appliesEl.value = tpl ? tpl.appliesTo : 'all';
    if (htmlEl) htmlEl.value = tpl ? tpl.htmlBody : getStarterHtmlBody('student-friendly');
    if (cssEl) cssEl.value = tpl ? tpl.customCss : '';
    if (delBtn) delBtn.style.display = (_editingId && getCustomTemplateById(_editingId)) ? 'inline-flex' : 'none';
    renderSavedTemplatesList();
  }

  function renderTokenChips() {
    const wrap = document.getElementById('gs-tpl-mgr-tokens');
    if (!wrap || wrap.dataset.rendered === '1') return;
    wrap.dataset.rendered = '1';
    wrap.innerHTML = AVAILABLE_TOKENS.map(tok =>
      `<button type="button" class="btn btn-sm gs-tpl-token-chip" data-token="{{${tok}}}" style="font-family:monospace;font-size:0.72rem;padding:2px 6px;">{{${tok}}}</button>`
    ).join('');
  }

  function insertTokenAtCursor(tokenStr) {
    const htmlEl = document.getElementById('gs-tpl-mgr-html');
    if (!htmlEl) return;
    const start = htmlEl.selectionStart != null ? htmlEl.selectionStart : htmlEl.value.length;
    const end = htmlEl.selectionEnd != null ? htmlEl.selectionEnd : htmlEl.value.length;
    htmlEl.value = htmlEl.value.slice(0, start) + tokenStr + htmlEl.value.slice(end);
    htmlEl.focus();
    htmlEl.selectionStart = htmlEl.selectionEnd = start + tokenStr.length;
  }

  async function handleSaveCustomTemplate(andApply) {
    const nameEl = document.getElementById('gs-tpl-mgr-name');
    const appliesEl = document.getElementById('gs-tpl-mgr-applies');
    const htmlEl = document.getElementById('gs-tpl-mgr-html');
    const cssEl = document.getElementById('gs-tpl-mgr-css');

    const name = nameEl ? nameEl.value.trim() : '';
    const htmlBody = htmlEl ? htmlEl.value : '';
    if (!name) {
      if (typeof global.showToast === 'function') global.showToast(tr('gsTplMgrNameRequired', 'Please enter a template name.'), true);
      return;
    }
    if (!htmlBody.trim()) {
      if (typeof global.showToast === 'function') global.showToast(tr('gsTplMgrHtmlRequired', 'Please enter HTML content for the template.'), true);
      return;
    }

    const saved = await saveCustomTemplate({
      id: _editingId,
      name,
      appliesTo: appliesEl ? appliesEl.value : 'all',
      htmlBody,
      customCss: cssEl ? cssEl.value : ''
    });

    populateEditorFromTemplate(saved);
    if (typeof global.showToast === 'function') {
      global.showToast(tr('gsTplMgrSavedToast', 'Template "{name}" saved.', { name: saved.name }));
    }
    if (andApply && typeof _onApplyCallback === 'function') {
      _onApplyCallback(saved.id);
      closeCustomTemplateManager();
    }
  }

  function bindCustomTemplateManagerEvents() {
    if (_managerBound) return;
    _managerBound = true;

    const overlay = document.getElementById('gs-custom-template-modal-overlay');
    if (!overlay) return;

    const closeBtn = document.getElementById('gs-tpl-mgr-close');
    if (closeBtn) closeBtn.addEventListener('click', closeCustomTemplateManager);

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeCustomTemplateManager();
    });

    const newBtn = document.getElementById('gs-tpl-mgr-new');
    if (newBtn) newBtn.addEventListener('click', () => populateEditorFromTemplate(null));

    const cloneBtn = document.getElementById('gs-tpl-mgr-clone-btn');
    if (cloneBtn) {
      cloneBtn.addEventListener('click', () => {
        const sel = document.getElementById('gs-tpl-mgr-clone-select');
        const baseId = sel ? sel.value : 'student-friendly';
        const baseBuiltin = BUILTIN_TEMPLATES.find(b => b.id === baseId);
        const baseName = baseBuiltin ? tr(baseBuiltin.labelKey, baseBuiltin.fallback) : 'Template';
        populateEditorFromTemplate({
          id: null,
          name: `${baseName} (Custom)`,
          appliesTo: 'all',
          htmlBody: getStarterHtmlBody(baseId),
          customCss: ''
        });
      });
    }

    const listEl = document.getElementById('gs-tpl-mgr-list');
    if (listEl) {
      listEl.addEventListener('click', (e) => {
        const btn = e.target.closest('.gs-tpl-list-item');
        if (!btn) return;
        const tpl = getCustomTemplateById(btn.dataset.tplId);
        if (tpl) populateEditorFromTemplate(tpl);
      });
    }

    const tokensEl = document.getElementById('gs-tpl-mgr-tokens');
    if (tokensEl) {
      tokensEl.addEventListener('click', (e) => {
        const chip = e.target.closest('.gs-tpl-token-chip');
        if (!chip) return;
        insertTokenAtCursor(chip.dataset.token);
      });
    }

    const saveBtn = document.getElementById('gs-tpl-mgr-save');
    if (saveBtn) saveBtn.addEventListener('click', () => handleSaveCustomTemplate(false));

    const saveApplyBtn = document.getElementById('gs-tpl-mgr-save-apply');
    if (saveApplyBtn) saveApplyBtn.addEventListener('click', () => handleSaveCustomTemplate(true));

    const delBtn = document.getElementById('gs-tpl-mgr-delete');
    if (delBtn) {
      delBtn.addEventListener('click', async () => {
        const tpl = getCustomTemplateById(_editingId);
        if (!tpl) return;
        const ok = (typeof global.showConfirm === 'function')
          ? await global.showConfirm(tr('gsTplMgrConfirmDelete', 'Delete custom template "{name}"?', { name: tpl.name }))
          : true;
        if (!ok) return;
        await deleteCustomTemplate(tpl.id);
        populateEditorFromTemplate(getCustomTemplates()[0] || null);
        if (typeof global.showToast === 'function') {
          global.showToast(tr('gsTplMgrDeletedToast', 'Template deleted.'));
        }
        if (typeof _onApplyCallback === 'function') {
          _onApplyCallback('student-friendly');
        }
      });
    }
  }

  async function openCustomTemplateManager(opts = {}) {
    _onApplyCallback = typeof opts.onApply === 'function' ? opts.onApply : null;
    await loadCustomTemplates();
    bindCustomTemplateManagerEvents();
    renderTokenChips();

    const activeId = opts.activeTemplateId;
    const activeCustom = getCustomTemplateById(activeId);
    populateEditorFromTemplate(activeCustom || getCustomTemplates()[0] || null);

    const overlay = document.getElementById('gs-custom-template-modal-overlay');
    if (overlay) overlay.classList.remove('hidden');
  }

  function closeCustomTemplateManager() {
    const overlay = document.getElementById('gs-custom-template-modal-overlay');
    if (overlay) overlay.classList.add('hidden');
  }

  global.GsReportTemplates = {
    BUILTIN_TEMPLATES,
    loadCustomTemplates,
    getCustomTemplates,
    getCustomTemplateById,
    saveCustomTemplate,
    deleteCustomTemplate,
    formatBenchmarkSummary,
    renderBenchmarkComparisonCard,
    buildStudentTestHtml,
    buildStudentSemesterHtml,
    buildStudentYearHtml,
    renderCustomTemplateHtml,
    buildStudentReportMarkdown,
    openCustomTemplateManager,
    closeCustomTemplateManager,
    bindCustomTemplateManagerEvents
  };
})(window);
