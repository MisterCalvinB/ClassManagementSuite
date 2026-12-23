/**
 * Shared Grade Scale Evaluator (js/shared/grade-scale-eval.js)
 * Single source of truth for grading-scale math, thresholds, equations,
 * points rounding, and scale-bank loading across Grade Sheet and
 * Participation Tracker.
 */
(function (global) {
    'use strict';

    const DEFAULT_GRADE_STEPS = [6, 5.5, 5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5];
    const REF_SCALE_STORAGE_KEY = 'cmt-ref-scale-models';

    function toNumber(value) {
        if (value == null) return null;
        if (typeof value === 'number') return Number.isNaN(value) ? null : value;
        const normalized = String(value).trim().replace(',', '.');
        if (normalized === '') return null;
        const n = Number(normalized);
        return Number.isNaN(n) ? null : n;
    }

    function computeScaleGradeSteps(maxGrade = 6, minGrade = 1, interval = 0.5) {
        let maxG = toNumber(maxGrade);
        let minG = toNumber(minGrade);
        let step = toNumber(interval);
        if (maxG == null || Number.isNaN(maxG)) maxG = 6;
        if (minG == null || Number.isNaN(minG)) minG = 1;
        if (step == null || Number.isNaN(step) || step <= 0) step = 0.5;

        if (minG > maxG) {
            const tmp = minG;
            minG = maxG;
            maxG = tmp;
        }
        if (minG === maxG) return [maxG];

        const steps = [];
        const precision = step < 0.01 ? 4 : (step < 0.1 ? 3 : (step < 1 ? 2 : 1));
        let current = maxG;
        let maxIterations = 200;
        while (current >= minG - 1e-6 && maxIterations > 0) {
            steps.push(Number(current.toFixed(precision)));
            current -= step;
            maxIterations--;
        }
        if (steps.length && Math.abs(steps[steps.length - 1] - minG) > 1e-4) {
            steps.push(Number(minG.toFixed(precision)));
        }
        return steps;
    }

    function evaluatePass4Formula(inputStr, defaultVal = 66.67) {
        if (inputStr == null) return defaultVal;
        const str = String(inputStr).trim().replace(/%/g, '');
        if (!str) return defaultVal;
        const num = Number(str);
        if (!isNaN(num)) {
            if (num > 0 && num < 1) return Math.max(0, Math.min(100, Math.round(num * 10000) / 100));
            return Math.max(0, Math.min(100, num));
        }
        try {
            if (!/^[0-9\.\s\+\-\*\/\(\)]+$/.test(str)) return defaultVal;
            const res = new Function(`return (${str});`)();
            if (typeof res === 'number' && isFinite(res)) {
                if (res > 0 && res < 1) return Math.max(0, Math.min(100, Math.round(res * 10000) / 100));
                return Math.max(0, Math.min(100, Math.round(res * 100) / 100));
            }
        } catch (e) {}
        return defaultVal;
    }

    function formulaThresholdForGrade(grade, passPercentGrade4, minGrade = 1.5, maxGrade = 6, passGrade = 4, interval = 0.5) {
        const minG = Number(minGrade != null ? minGrade : 1.5);
        const maxG = Number(maxGrade != null ? maxGrade : 6);
        const passG = Number(passGrade != null ? passGrade : 4);
        const step = Number(interval != null && interval > 0 ? interval : 0.5);
        const passVal = evaluatePass4Formula(passPercentGrade4, 66.67);
        const passRatio = Math.max(0, Math.min(1, (passVal || 0) / 100));

        if (grade <= minG) return 0;
        if (grade > maxG) return 1;
        if (maxG <= minG) return 0;

        if (passG <= minG || passG >= maxG) {
            return Math.max(0, Math.min(1, (grade - minG) / (maxG - minG)));
        }

        if (grade <= passG) {
            const halfStepsBelow = (passG - minG) / step;
            if (halfStepsBelow <= 0) return 0;
            const currentHalfSteps = (grade - minG) / step;
            return Math.max(0, Math.min(1, (currentHalfSteps / halfStepsBelow) * passRatio));
        }
        const halfStepsAboveTotal = Math.max(1, (maxG - passG + step) / step);
        const currentHalfStepsAbove = (grade - passG) / step;
        return Math.max(0, Math.min(1, passRatio + (currentHalfStepsAbove / halfStepsAboveTotal) * (1 - passRatio)));
    }

    function computeAnchoredThresholds(steps, minGrade, maxGrade, passGrade, passPercent, extraAnchors = []) {
        const minG = Number(minGrade != null ? minGrade : 1.5);
        const maxG = Number(maxGrade != null ? maxGrade : 6);
        if (!Array.isArray(steps) || steps.length === 0) return [];
        if (maxG <= minG) {
            return steps.map(grade => ({ grade, ratio: 0 })).sort((a, b) => b.grade - a.grade);
        }

        const pointMap = new Map();
        const roundKey = g => Math.round(Number(g) * 10000) / 10000;

        if (Array.isArray(extraAnchors)) {
            extraAnchors.forEach(a => {
                if (!a || typeof a !== 'object') return;
                const g = toNumber(a.grade);
                let p = toNumber(a.percent);
                if (p == null && a.formula != null) {
                    p = evaluatePass4Formula(a.formula, null);
                }
                if (g == null || p == null) return;
                if (g < minG - 1e-6 || g > maxG + 1e-6) return;
                pointMap.set(roundKey(g), { grade: g, percent: Math.max(0, Math.min(100, p)) });
            });
        }

        const passG = toNumber(passGrade);
        const passP = toNumber(passPercent);
        if (passG != null && passP != null && passG >= minG - 1e-6 && passG <= maxG + 1e-6) {
            pointMap.set(roundKey(passG), { grade: passG, percent: Math.max(0, Math.min(100, passP)) });
        }

        if (!pointMap.has(roundKey(minG))) pointMap.set(roundKey(minG), { grade: minG, percent: 0 });
        if (!pointMap.has(roundKey(maxG))) pointMap.set(roundKey(maxG), { grade: maxG, percent: 100 });

        const sorted = Array.from(pointMap.values()).sort((a, b) => a.grade - b.grade);
        for (let i = 1; i < sorted.length; i++) {
            if (sorted[i].percent < sorted[i - 1].percent) {
                sorted[i].percent = sorted[i - 1].percent;
            }
        }

        return steps.map(grade => {
            if (grade <= sorted[0].grade) {
                return { grade, ratio: Math.max(0, Math.min(1, sorted[0].percent / 100)) };
            }
            const last = sorted[sorted.length - 1];
            if (grade >= last.grade) {
                return { grade, ratio: Math.max(0, Math.min(1, last.percent / 100)) };
            }
            for (let i = 0; i < sorted.length - 1; i++) {
                const lo = sorted[i];
                const hi = sorted[i + 1];
                if (grade >= lo.grade - 1e-9 && grade <= hi.grade + 1e-9) {
                    const span = hi.grade - lo.grade;
                    const tVal = span > 1e-9 ? (grade - lo.grade) / span : 0;
                    const pct = lo.percent + tVal * (hi.percent - lo.percent);
                    return { grade, ratio: Math.max(0, Math.min(1, pct / 100)) };
                }
            }
            return { grade, ratio: 0 };
        }).sort((a, b) => b.grade - a.grade);
    }

    function evaluateGradingEquation(formulaStr, vars = {}) {
        if (!formulaStr || typeof formulaStr !== 'string' || !formulaStr.trim()) {
            return { ok: false, error: 'Empty formula', grade: null };
        }
        const clean = formulaStr.trim();
        const forbidden = /\b(window|document|eval|Function|constructor|localStorage|sessionStorage|import|require|fetch|XMLHttpRequest|process|global|globalThis|setTimeout|setInterval|alert|prompt|confirm|console)\b/i;
        if (forbidden.test(clean)) {
            return { ok: false, error: 'Disallowed token in formula', grade: null };
        }

        const minG = Number(vars.minGrade != null ? vars.minGrade : 1);
        const maxG = Number(vars.maxGrade != null ? vars.maxGrade : 6);
        const passG = Number(vars.passGrade != null ? vars.passGrade : 4);
        const totalP = Number(vars.totalPts != null ? vars.totalPts : 100);
        const minP = Number(vars.minPts != null ? vars.minPts : 0);
        const passP = Number(vars.passPts != null ? vars.passPts : (minP + (totalP - minP) * 0.6667));
        const pts = Number(vars.pts != null ? vars.pts : 0);

        const expr = clean.replace(/\^/g, '**');
        const mathScope = {
            min: Math.min,
            max: Math.max,
            round: (x, step) => {
                const s = Number(step);
                if (s > 0) return Math.round(x / s) * s;
                return Math.round(x);
            },
            floor: Math.floor,
            ceil: Math.ceil,
            abs: Math.abs,
            sqrt: Math.sqrt,
            pow: Math.pow,
            log: Math.log,
            pts, points: pts, point: pts, p: pts, score: pts, scored: pts,
            totalPts: totalP, maxPts: totalP, totalPoints: totalP, total: totalP,
            minPts: minP, minPoints: minP,
            passPts: passP, passPoints: passP,
            maxGrade: maxG,
            minGrade: minG,
            passGrade: passG
        };

        try {
            const keys = Object.keys(mathScope);
            const values = Object.values(mathScope);
            const fn = new Function(...keys, `"use strict"; return (${expr});`);
            const raw = fn(...values);
            if (typeof raw !== 'number' || isNaN(raw) || !isFinite(raw)) {
                return { ok: false, error: 'Result is not a finite number', grade: null };
            }
            let grade = Math.max(minG, Math.min(maxG, raw));
            const rMode = String(vars.rounding || '0.5');
            if (rMode === '0.5') {
                grade = Math.round(grade * 2) / 2;
            } else if (rMode === '0.25') {
                grade = Math.round(grade * 4) / 4;
            } else if (rMode === '0.1') {
                grade = Math.round(grade * 10) / 10;
            } else if (rMode === '0.01') {
                grade = Math.round(grade * 100) / 100;
            } else if (rMode !== 'none' && !isNaN(Number(rMode)) && Number(rMode) > 0) {
                const step = Number(rMode);
                grade = Number((Math.round(grade / step) * step).toFixed(4));
            }
            grade = Math.max(minG, Math.min(maxG, grade));
            return { ok: true, grade, raw };
        } catch (err) {
            return { ok: false, error: err.message || 'Syntax error', grade: null };
        }
    }

    function getScaleModelGradeSteps(model) {
        if (!model || typeof model !== 'object') return DEFAULT_GRADE_STEPS.slice();
        if (model.maxGrade != null && model.minGrade != null && model.interval != null) {
            return computeScaleGradeSteps(model.maxGrade, model.minGrade, model.interval);
        }
        if (model.thresholds && typeof model.thresholds === 'object') {
            const keys = Object.keys(model.thresholds).map(k => toNumber(k)).filter(v => v != null);
            if (keys.length > 1) {
                keys.sort((a, b) => b - a);
                return keys;
            }
        }
        return DEFAULT_GRADE_STEPS.slice();
    }

    function buildManualPointsFromPercents(percentThresholds, totalPossible, gradeSteps = null) {
        const safeTotal = Math.max(0, toNumber(totalPossible) ?? 0);
        let steps = Array.isArray(gradeSteps) && gradeSteps.length ? gradeSteps : null;
        if (!steps) {
            const extraKeys = percentThresholds && typeof percentThresholds === 'object'
                ? Object.keys(percentThresholds).map(k => toNumber(k)).filter(v => v != null)
                : [];
            steps = extraKeys.length
                ? Array.from(new Set([...DEFAULT_GRADE_STEPS, ...extraKeys])).sort((a, b) => b - a)
                : DEFAULT_GRADE_STEPS;
        }
        const points = {};
        steps.forEach(grade => {
            const key = String(grade);
            const pct = Math.max(0, Math.min(100, toNumber(percentThresholds && percentThresholds[key]) ?? 0));
            points[key] = safeTotal > 0 ? Math.round(((pct / 100) * safeTotal) * 100) / 100 : 0;
        });
        return points;
    }

    function applyPointsRoundingToThresholds(thresholds, grading, totalPossible) {
        const pr = grading && grading.pointsRounding;
        if (!pr || pr === 'none') return thresholds;
        const step = Number(pr);
        if (!Number.isFinite(step) || step <= 0) return thresholds;
        const total = Math.max(0, Number(totalPossible) || 0);
        if (total <= 0) return thresholds;
        return thresholds.map(item => {
            const rawPts = Math.max(0, Math.min(1, item.ratio || 0)) * total;
            const roundedPts = Math.max(0, Math.min(total, Math.round(rawPts / step) * step));
            const cleanPts = Math.round(roundedPts * 10000) / 10000;
            return {
                grade: item.grade,
                ratio: Math.max(0, Math.min(1, cleanPts / total))
            };
        });
    }

    function getThresholdsForGrading(grading, options = {}) {
        const g = (grading && typeof grading === 'object') ? grading : { mode: 'linear' };
        const minG = g.minGrade != null && !isNaN(Number(g.minGrade)) ? Number(g.minGrade) : 0;
        const maxG = g.maxGrade != null && !isNaN(Number(g.maxGrade)) ? Number(g.maxGrade) : 6;
        const interval = g.interval != null && Number(g.interval) > 0 ? Number(g.interval) : 0.5;
        const totalPossible = Math.max(0, Number(options.totalPossible) || 0);
        const totalMin = Number(options.totalMin) || 0;
        const steps = computeScaleGradeSteps(maxG, minG, interval).sort((a, b) => b - a);
        const mode = g.mode || 'manual';

        if (mode === 'manual') {
            const usePoints = g.manualInputMode === 'points';
            const list = steps.map(grade => {
                const key = String(grade);
                let ratio;
                if (usePoints) {
                    if (totalPossible > 0) {
                        const pts = toNumber(g.manualPoints && g.manualPoints[key]) ?? 0;
                        ratio = Math.max(0, Math.min(1, pts / totalPossible));
                    } else {
                        ratio = 0;
                    }
                } else {
                    const pct = toNumber(g.manualThresholds && g.manualThresholds[key]) ?? 0;
                    ratio = Math.max(0, Math.min(1, pct / 100));
                }
                return { grade, ratio };
            }).sort((a, b) => b.grade - a.grade);
            return usePoints ? list : applyPointsRoundingToThresholds(list, g, totalPossible);
        }

        if (mode === 'auto') {
            const passGradeVal = g.passGrade != null && !isNaN(Number(g.passGrade)) ? Number(g.passGrade) : 4;
            const passPct = evaluatePass4Formula(g.passPercentGrade4Formula || g.passPercentGrade4, 66.67);
            const autoList = computeAnchoredThresholds(
                steps,
                minG,
                maxG,
                passGradeVal,
                passPct,
                Array.isArray(g.anchors) ? g.anchors : []
            );
            return applyPointsRoundingToThresholds(autoList, g, totalPossible);
        }

        if (mode === 'equation') {
            const totalPts = totalPossible > 0 ? totalPossible : 100;
            const passPercent = g.passPercentGrade4 || 66.67;
            const passPts = totalMin + (totalPts - totalMin) * (passPercent / 100);
            const passGrade = g.passGrade != null ? Number(g.passGrade) : 4;
            const formula = g.equationFormula || 'minGrade + 2 * (passGrade - minGrade) * (pts - minPts) / (totalPts - minPts)';
            const eqRounding = g.equationRounding || '0.5';

            const probe = evaluateGradingEquation(formula, {
                pts: passPts, totalPts, minPts: totalMin, passPts,
                maxGrade: maxG, minGrade: minG, passGrade, rounding: eqRounding
            });
            if (!probe || !probe.ok) {
                const spanGrade = maxG - minG;
                return steps.map(grade => ({
                    grade,
                    ratio: spanGrade > 0 ? Math.max(0, Math.min(1, (grade - minG) / spanGrade)) : 0
                })).sort((a, b) => b.grade - a.grade);
            }

            return steps.map(grade => {
                let lowestRatio = 1.0;
                const numSamples = 1000;
                for (let i = 0; i <= numSamples; i++) {
                    const r = i / numSamples;
                    const pts = totalMin + r * (totalPts - totalMin);
                    const res = evaluateGradingEquation(formula, {
                        pts, totalPts, minPts: totalMin, passPts,
                        maxGrade: maxG, minGrade: minG, passGrade, rounding: eqRounding
                    });
                    const gv = (res && res.ok && res.grade != null) ? res.grade : (minG + (maxG - minG) * r);
                    if (gv + 1e-4 >= grade) {
                        lowestRatio = r;
                        break;
                    }
                }
                return { grade, ratio: lowestRatio };
            }).sort((a, b) => b.grade - a.grade);
        }

        if (mode === 'linear') {
            const spanGrade = maxG - minG;
            const linearList = steps.map(grade => ({
                grade,
                ratio: spanGrade > 0 ? Math.max(0, Math.min(1, (grade - minG) / spanGrade)) : 0
            })).sort((a, b) => b.grade - a.grade);
            return applyPointsRoundingToThresholds(linearList, g, totalPossible);
        }

        const formulaList = steps.map(grade => ({
            grade,
            ratio: formulaThresholdForGrade(grade, g.passPercentGrade4, minG, maxG, g.passGrade != null ? Number(g.passGrade) : 4, interval)
        })).sort((a, b) => b.grade - a.grade);
        return applyPointsRoundingToThresholds(formulaList, g, totalPossible);
    }

    function gradeFromRatioForGrading(ratio, grading, options = {}) {
        const safeRatio = Math.max(0, Math.min(1, ratio || 0));
        const thresholds = getThresholdsForGrading(grading, options);
        const minG = grading && grading.minGrade != null ? Number(grading.minGrade) : 0;
        const found = thresholds.find(th => safeRatio + 1e-4 >= th.ratio);
        return found ? found.grade : minG;
    }

    /**
     * Evaluate a scaled/rounded grade using Grade Sheet semantics.
     * Supports linear, manual (thresholds or points), auto (anchored), and equation modes.
     */
    function evaluateScaledGrade(scored, totalPossible, totalMin, grading, options = {}) {
        const g = (grading && typeof grading === 'object') ? grading : {};
        const capAtMax = options.capAtMax !== false;
        const isDefaultParticipationLinear = !!options.isDefaultParticipationLinear;
        const safeTotal = Math.max(0, Number(totalPossible) || 0);
        const safeMin = Number(totalMin) || 0;
        const safeScored = Number(scored) || 0;
        const rawRatio = safeTotal > 0 ? safeScored / safeTotal : 0;
        const ratio = safeTotal > 0 ? Math.max(0, capAtMax ? Math.min(1, rawRatio) : rawRatio) : 0;
        const minG = g.minGrade != null && !isNaN(Number(g.minGrade)) ? Number(g.minGrade) : 0;
        const maxG = g.maxGrade != null && !isNaN(Number(g.maxGrade)) ? Number(g.maxGrade) : 6;
        const step = (g.interval != null && Number(g.interval) > 0) ? Number(g.interval) : 0.5;
        const mode = g.mode || 'linear';

        let grade;
        if (mode === 'equation') {
            const passPercent = g.passPercentGrade4 || 66.67;
            const passPts = safeMin + (safeTotal - safeMin) * (passPercent / 100);
            const eqPts = capAtMax ? Math.min(safeScored, safeTotal) : safeScored;
            const res = evaluateGradingEquation(g.equationFormula, {
                pts: eqPts,
                totalPts: safeTotal > 0 ? safeTotal : 100,
                minPts: safeMin,
                passPts,
                maxGrade: maxG,
                minGrade: minG,
                passGrade: g.passGrade != null ? Number(g.passGrade) : 4,
                rounding: g.equationRounding || String(step)
            });
            grade = (res && res.ok && res.grade != null)
                ? res.grade
                : gradeFromRatioForGrading(ratio, g, { totalPossible: safeTotal, totalMin: safeMin });
        } else if (isDefaultParticipationLinear && !g.customManualScale && (mode === 'manual' || mode === 'linear')) {
            const rawGrade = minG + ratio * (maxG - minG);
            const rounded = Math.round(rawGrade / step) * step;
            grade = parseFloat(Math.max(minG, Math.min(maxG, rounded)).toFixed(2));
        } else {
            grade = gradeFromRatioForGrading(ratio, g, { totalPossible: safeTotal, totalMin: safeMin });
        }

        return {
            grade: Number(grade),
            rawRatio: ratio,
            mode,
            interval: step,
            minGrade: minG,
            maxGrade: maxG
        };
    }

    function parseScaleModelsFileContent(content) {
        if (!content || typeof content !== 'string') return [];
        const trimmed = content.trim();
        if (!trimmed) return [];
        try {
            const obj = JSON.parse(trimmed);
            if (Array.isArray(obj)) return obj;
            if (obj && Array.isArray(obj.scales)) return obj.scales;
            if (obj && Array.isArray(obj.XLSM_SCALE_MODELS)) return obj.XLSM_SCALE_MODELS;
        } catch (_) {}
        try {
            const fn = new Function(trimmed + '\n;try{return typeof XLSM_SCALE_MODELS !== "undefined" ? XLSM_SCALE_MODELS : (typeof customScaleModels !== "undefined" ? customScaleModels : null);}catch(e){return null;}');
            const res = fn();
            if (Array.isArray(res)) return res;
        } catch (_) {}
        return [];
    }

    async function loadAvailableScaleBanks() {
        const banks = [];

        let defaultScales = (typeof global.XLSM_SCALE_MODELS !== 'undefined' && Array.isArray(global.XLSM_SCALE_MODELS))
            ? global.XLSM_SCALE_MODELS
            : [];
        if (!defaultScales.length && global.Desktop && typeof global.Desktop.readText === 'function') {
            try {
                const rootRes = await global.Desktop.readText('user', 'grade-scale-models.js');
                if (rootRes && rootRes.ok && rootRes.content) {
                    const parsed = parseScaleModelsFileContent(rootRes.content);
                    if (Array.isArray(parsed) && parsed.length) defaultScales = parsed;
                }
            } catch (_) {}
        }
        if (!defaultScales.length) {
            try {
                const ls = localStorage.getItem(REF_SCALE_STORAGE_KEY);
                if (ls) {
                    const parsed = JSON.parse(ls);
                    if (Array.isArray(parsed) && parsed.length) defaultScales = parsed;
                }
            } catch (_) {}
        }

        banks.push({
            filename: 'grade-scale-models.js',
            name: 'Default (grade-scale-models.js)',
            scales: defaultScales
        });

        if (global.Desktop && typeof global.Desktop.listFiles === 'function' && typeof global.Desktop.readText === 'function') {
            try {
                const res = await global.Desktop.listFiles('customScales', { extensions: ['.js', '.json'] });
                if (res && res.ok && Array.isArray(res.files)) {
                    const entries = await Promise.all(res.files.map(file => {
                        const fn = typeof file === 'string' ? file : (file.name || file.filename || '');
                        if (!fn || fn === 'grade-scale-models.js') return Promise.resolve(null);
                        return global.Desktop.readText('customScales', fn).then(
                            readRes => ({ fn, readRes }),
                            () => null
                        );
                    }));
                    entries.forEach(entry => {
                        if (!entry || !entry.readRes || !entry.readRes.ok || !entry.readRes.content) return;
                        const arr = parseScaleModelsFileContent(entry.readRes.content);
                        if (Array.isArray(arr) && arr.length > 0) {
                            banks.push({
                                filename: entry.fn,
                                name: entry.fn.replace(/\.(js|json)$/i, ''),
                                scales: arr
                            });
                        }
                    });
                }
            } catch (_) {}
        }

        try {
            for (let i = 0; i < localStorage.length; i++) {
                const key = localStorage.key(i);
                if (key && (key.startsWith('cmt-scales-') || key.startsWith('custom-scales-'))) {
                    const val = JSON.parse(localStorage.getItem(key) || '[]');
                    if (Array.isArray(val) && val.length > 0) {
                        const fname = key.replace(/^(cmt|custom)-scales-/, '') + '.js';
                        if (!banks.some(b => b.filename === fname)) {
                            banks.push({
                                filename: fname,
                                name: fname.replace(/\.(js|json)$/i, ''),
                                scales: val
                            });
                        }
                    }
                }
            }
        } catch (_) {}

        return banks;
    }

    /**
     * Convert a PT rulesConfig.gradingScale object into a standard Grade Sheet cfg.grading object.
     */
    function ptGradingScaleToTestGrading(ptScale, fallbackMaxGrade = 20, totalPossible = 0) {
        if (!ptScale || typeof ptScale !== 'object' || !ptScale.enabled) return null;
        const minG = ptScale.minGrade != null && !isNaN(Number(ptScale.minGrade)) ? Number(ptScale.minGrade) : 0;
        const maxG = ptScale.maxGrade != null && !isNaN(Number(ptScale.maxGrade)) ? Number(ptScale.maxGrade) : (Number(fallbackMaxGrade) || 20);
        const interval = ptScale.interval != null && Number(ptScale.interval) > 0 ? Number(ptScale.interval) : 0.5;
        const mode = ptScale.mode || 'linear';
        const steps = computeScaleGradeSteps(maxG, minG, interval);
        const effTotal = totalPossible > 0 ? totalPossible : maxG;

        const out = {
            mode,
            minGrade: minG,
            maxGrade: maxG,
            interval,
            pointsRounding: ptScale.pointsRounding != null ? String(ptScale.pointsRounding) : 'none',
            customManualScale: mode !== 'linear'
        };

        if (ptScale.scaleBank) out.scaleBank = ptScale.scaleBank;
        if (ptScale.modelKey) out.modelKey = ptScale.modelKey;

        if (mode === 'manual') {
            out.manualInputMode = ptScale.manualInputMode || 'percent';
            out.manualThresholds = (ptScale.manualThresholds && typeof ptScale.manualThresholds === 'object')
                ? Object.assign({}, ptScale.manualThresholds)
                : {};
            out.manualPoints = (ptScale.manualPoints && typeof ptScale.manualPoints === 'object' && Object.keys(ptScale.manualPoints).length)
                ? Object.assign({}, ptScale.manualPoints)
                : buildManualPointsFromPercents(out.manualThresholds, effTotal, steps);
        } else if (mode === 'auto') {
            out.passGrade = ptScale.passGrade != null ? Number(ptScale.passGrade) : 4;
            out.passPercentGrade4 = ptScale.passPercentGrade4 != null ? Number(ptScale.passPercentGrade4) : 66.67;
            if (ptScale.passPercentGrade4Formula != null) out.passPercentGrade4Formula = String(ptScale.passPercentGrade4Formula);
            out.anchors = Array.isArray(ptScale.anchors) ? ptScale.anchors.slice() : [];
        } else if (mode === 'equation') {
            out.passGrade = ptScale.passGrade != null ? Number(ptScale.passGrade) : 4;
            out.passPercentGrade4 = ptScale.passPercentGrade4 != null ? Number(ptScale.passPercentGrade4) : 66.67;
            out.equationFormula = ptScale.equationFormula || 'minGrade + 2 * (passGrade - minGrade) * (pts - minPts) / (totalPts - minPts)';
            out.equationRounding = ptScale.equationRounding || String(interval);
        }

        return out;
    }

    global.GradeScaleEval = {
        DEFAULT_GRADE_STEPS,
        toNumber,
        computeScaleGradeSteps,
        evaluatePass4Formula,
        formulaThresholdForGrade,
        computeAnchoredThresholds,
        evaluateGradingEquation,
        getScaleModelGradeSteps,
        buildManualPointsFromPercents,
        applyPointsRoundingToThresholds,
        getThresholdsForGrading,
        gradeFromRatioForGrading,
        evaluateScaledGrade,
        parseScaleModelsFileContent,
        loadAvailableScaleBanks,
        ptGradingScaleToTestGrading
    };
})(window);
