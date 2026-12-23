// Participation Tracker — Overhauled Class & Student Analytics, Exam Impact & Grade Evolution
(function () {
    'use strict';

    let classChartMode = 'activity'; // 'activity' | 'net' | 'grade'
    let classChartShowExams = true;
    let studentChartMode = 'points'; // 'points' | 'cumulative' | 'net' | 'grade'
    let studentChartShowExams = true;

    let _lastClassTimeline = [];
    let _lastStudentTimeline = [];
    let _lastClassSessions = [];
    let _lastStudentSessions = [];
    let _lastStudentName = null;
    let _selectedClassExamIdx = 'all';
    let _selectedStudentExamIdx = 'all';
    let _selectedProfileExamIdx = 'all';
    let _lastProfileOpts = null;

    function ptT(key, fallback) {
        if (typeof t === 'function') {
            const val = t(key);
            if (val && val !== key) return val;
        }
        return fallback;
    }

    function ptFmt(num, decimals = 2) {
        if (num === null || num === undefined || Number.isNaN(num)) return '—';
        if (typeof formatSummaryNumber === 'function' && decimals === 2) {
            return formatSummaryNumber(num);
        }
        return Number(num.toFixed(decimals)).toString();
    }

    function hasGradingRulesForCurrentGroup() {
        if (typeof window.CMS_PARTICIPATION_RULES !== 'object' || !window.CMS_PARTICIPATION_RULES) return false;
        const cfg = window.CMS_PARTICIPATION_RULES[currentGroupId] || window.CMS_PARTICIPATION_RULES['_default'];
        return !!(cfg && Array.isArray(cfg.rules) && cfg.rules.length > 0);
    }

    function getActiveRulesConfig() {
        if (typeof window.CMS_PARTICIPATION_RULES !== 'object' || !window.CMS_PARTICIPATION_RULES) return null;
        return window.CMS_PARTICIPATION_RULES[currentGroupId] || window.CMS_PARTICIPATION_RULES['_default'] || null;
    }

    function setupHiDpiCanvas(canvas, fallbackHeight) {
        const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
        const rect = canvas.getBoundingClientRect();
        const width = Math.max(260, Math.floor(rect.width || canvas.offsetWidth || 600));
        const height = Math.max(180, Math.floor(rect.height || canvas.offsetHeight || fallbackHeight || 250));
        if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
            canvas.width = Math.floor(width * dpr);
            canvas.height = Math.floor(height * dpr);
        }
        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        return { ctx, width, height };
    }

    function formatShortDate(dateStr) {
        const d = new Date(dateStr);
        if (Number.isNaN(d.getTime())) return String(dateStr || '');
        const locale = (typeof getLocale === 'function') ? getLocale() : 'en-US';
        return d.toLocaleDateString(locale, { month: 'short', day: 'numeric' });
    }

    function formatFullDate(dateStr) {
        const d = new Date(dateStr);
        if (Number.isNaN(d.getTime())) return String(dateStr || '');
        const locale = (typeof getLocale === 'function') ? getLocale() : 'en-US';
        return d.toLocaleDateString(locale, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
    }

    // ─── Chronological Timeline Builders ─────────────────────────────────────────

    function buildClassTimelinePoints(sessions, groupId) {
        if (!Array.isArray(sessions) || !sessions.length) return [];
        const sorted = [...sessions].sort((a, b) => new Date(a.id) - new Date(b.id));
        const hasRules = hasGradingRulesForCurrentGroup();
        const rulesConfig = getActiveRulesConfig();

        const cumStudents = {};
        let partSessionCount = 0;

        return sorted.map((session, idx) => {
            const isExam = typeof isExamSession === 'function' ? isExamSession(session, groupId) : false;
            const allStudents = (session.groups && session.groups[groupId]) || [];
            const students = allStudents.filter(s => (typeof isStudentInCurrentHalfGroup === 'function') ? isStudentInCurrentHalfGroup(s.name) : true);

            let picks = 0;
            let posPoints = 0;
            let negPoints = 0;
            let presentCount = 0;

            if (!isExam) {
                partSessionCount++;
            }

            students.forEach(st => {
                if (!st || !st.name) return;
                if (!isExam) {
                    const isAbs = !!st.isAbsent;
                    if (!isAbs) presentCount++;
                    const p = st.isPicked ? 1 : 0;
                    const badgeSent = (typeof countBadgeSentiment === 'function') ? countBadgeSentiment(st.badges || []) : { positive: 0, negative: 0 };
                    const stPos = isAbs ? 0 : ((st.pluses || 0) + (st.teamPluses || 0) + badgeSent.positive);
                    const stNeg = isAbs ? 0 : ((st.minuses || 0) + (st.teamMinuses || 0) + badgeSent.negative);

                    picks += p;
                    posPoints += stPos;
                    negPoints += stNeg;

                    if (hasRules) {
                        if (!cumStudents[st.name]) {
                            cumStudents[st.name] = {
                                name: st.name,
                                sessions: 0,
                                attendedSessions: 0,
                                picks: 0,
                                absent: 0,
                                pluses: 0,
                                minuses: 0,
                                teamPluses: 0,
                                teamMinuses: 0,
                                badges: [],
                                badgePositive: 0,
                                badgeNegative: 0,
                                sessionNets: []
                            };
                        }
                        const cs = cumStudents[st.name];
                        cs.sessions++;
                        if (!isAbs) cs.attendedSessions++;
                        else cs.absent++;
                        cs.picks += p;
                        if (!isAbs) {
                            cs.pluses += st.pluses || 0;
                            cs.minuses += st.minuses || 0;
                            cs.teamPluses += st.teamPluses || 0;
                            cs.teamMinuses += st.teamMinuses || 0;
                            if (Array.isArray(st.badges) && st.badges.length) {
                                cs.badges = cs.badges.concat(st.badges);
                            }
                            cs.badgePositive += badgeSent.positive;
                            cs.badgeNegative += badgeSent.negative;
                            cs.sessionNets.push(stPos - stNeg);
                        }
                    }
                }
            });

            const net = posPoints - negPoints;
            const netPerStudent = presentCount > 0 ? net / presentCount : 0;

            let avgGrade = null;
            let minGrade = null;
            let maxGrade = null;
            if (!isExam && hasRules && typeof calculateStudentProvisionalGradeDetails === 'function') {
                const grades = [];
                Object.values(cumStudents).forEach(cs => {
                    const details = calculateStudentProvisionalGradeDetails(cs, rulesConfig, { totalSessions: partSessionCount });
                    if (details && typeof details.grade === 'number') {
                        grades.push(details.grade);
                    }
                });
                if (grades.length > 0) {
                    avgGrade = grades.reduce((a, b) => a + b, 0) / grades.length;
                    minGrade = Math.min(...grades);
                    maxGrade = Math.max(...grades);
                }
            }

            return {
                index: idx,
                sessionId: session.id,
                date: session.id,
                time: session.time || '',
                isExam,
                note: session.examTitle || session.title || '',
                picks,
                posPoints,
                negPoints,
                net,
                presentCount,
                totalStudents: students.length,
                netPerStudent,
                avgGrade,
                minGrade,
                maxGrade
            };
        });
    }

    function buildStudentTimelinePoints(sessions, groupId, studentName) {
        if (!Array.isArray(sessions) || !sessions.length || !studentName) return [];
        const sorted = [...sessions].sort((a, b) => new Date(a.id) - new Date(b.id));
        const hasRules = hasGradingRulesForCurrentGroup();
        const rulesConfig = getActiveRulesConfig();

        const cumStudent = {
            name: studentName,
            sessions: 0,
            attendedSessions: 0,
            picks: 0,
            absent: 0,
            pluses: 0,
            minuses: 0,
            teamPluses: 0,
            teamMinuses: 0,
            badges: [],
            badgePositive: 0,
            badgeNegative: 0,
            sessionNets: []
        };
        const cumClassStudents = {};
        let partSessionCount = 0;
        let cumulativeNet = 0;
        let classCumulativeNetSum = 0;
        const rollingWindow = [];

        const points = [];
        sorted.forEach((session, idx) => {
            const isExam = typeof isExamSession === 'function' ? isExamSession(session, groupId) : false;
            const isIncluded = (typeof isSessionIncludedInStats === 'function') ? isSessionIncludedInStats(session, groupId) : !isExam;
            const grpStudents = (session.groups && session.groups[groupId]) || [];
            const student = grpStudents.find(s => s && s.name === studentName);

            // Include exam sessions even if student wasn't explicitly listed in exam array
            if (!student && !isExam) return;

            if (isIncluded) partSessionCount++;

            const isAbsent = !!(student && student.isAbsent);
            const badgeSent = (isIncluded && student && !isAbsent && typeof countBadgeSentiment === 'function')
                ? countBadgeSentiment(student.badges || [])
                : { positive: 0, negative: 0 };

            const picks = (isIncluded && student && student.isPicked) ? 1 : 0;
            let pluses = (isIncluded && student && !isAbsent) ? (student.pluses || 0) : 0;
            let minuses = (isIncluded && student && !isAbsent) ? (student.minuses || 0) : 0;
            let teamPluses = (isIncluded && student && !isAbsent) ? (student.teamPluses || 0) : 0;
            let teamMinuses = (isIncluded && student && !isAbsent) ? (student.teamMinuses || 0) : 0;
            let badgePos = (isIncluded && student && !isAbsent) ? badgeSent.positive : 0;
            let badgeNeg = (isIncluded && student && !isAbsent) ? badgeSent.negative : 0;

            if (isIncluded && student && !isAbsent && typeof getWeightedStudentSessionMetrics === 'function') {
                const wm = getWeightedStudentSessionMetrics(session, student, groupId);
                pluses = wm.weighted.pluses;
                minuses = wm.weighted.minuses;
                teamPluses = wm.weighted.teamPluses;
                teamMinuses = wm.weighted.teamMinuses;
                badgePos = wm.weighted.badgePositive;
                badgeNeg = wm.weighted.badgeNegative;
            }

            const posPoints = pluses + teamPluses + badgePos;
            const negPoints = minuses + teamMinuses + badgeNeg;
            const net = parseFloat((posPoints - negPoints).toFixed(2));

            if (isIncluded) {
                cumulativeNet += net;
                if (!isAbsent) {
                    rollingWindow.push(net);
                    if (rollingWindow.length > 3) rollingWindow.shift();
                }

                cumStudent.sessions++;
                if (!isAbsent) cumStudent.attendedSessions++;
                else cumStudent.absent++;
                cumStudent.picks += picks;
                cumStudent.pluses += pluses;
                cumStudent.minuses += minuses;
                cumStudent.teamPluses += teamPluses;
                cumStudent.teamMinuses += teamMinuses;
                if (student && Array.isArray(student.badges) && !isAbsent) {
                    cumStudent.badges = cumStudent.badges.concat(student.badges);
                }
                cumStudent.badgePositive += badgePos;
                cumStudent.badgeNegative += badgeNeg;
                if (!isAbsent) cumStudent.sessionNets.push(net);
            }

            // Compute class average comparison for this session
            let classNetSum = 0;
            let classPresent = 0;
            let classAvgGrade = null;
            if (!isExam) {
                grpStudents.forEach(csRaw => {
                    if (!csRaw || !csRaw.name) return;
                    const cAbs = !!csRaw.isAbsent;
                    if (!cAbs) classPresent++;
                    const cBadge = (!cAbs && typeof countBadgeSentiment === 'function') ? countBadgeSentiment(csRaw.badges || []) : { positive: 0, negative: 0 };
                    const cPos = cAbs ? 0 : ((csRaw.pluses || 0) + (csRaw.teamPluses || 0) + cBadge.positive);
                    const cNeg = cAbs ? 0 : ((csRaw.minuses || 0) + (csRaw.teamMinuses || 0) + cBadge.negative);
                    classNetSum += (cPos - cNeg);

                    if (hasRules) {
                        if (!cumClassStudents[csRaw.name]) {
                            cumClassStudents[csRaw.name] = {
                                name: csRaw.name, sessions: 0, attendedSessions: 0, picks: 0, absent: 0,
                                pluses: 0, minuses: 0, teamPluses: 0, teamMinuses: 0, badges: [],
                                badgePositive: 0, badgeNegative: 0, sessionNets: []
                            };
                        }
                        const ccs = cumClassStudents[csRaw.name];
                        ccs.sessions++;
                        if (!cAbs) ccs.attendedSessions++;
                        else ccs.absent++;
                        ccs.picks += csRaw.isPicked ? 1 : 0;
                        if (!cAbs) {
                            ccs.pluses += csRaw.pluses || 0;
                            ccs.minuses += csRaw.minuses || 0;
                            ccs.teamPluses += csRaw.teamPluses || 0;
                            ccs.teamMinuses += csRaw.teamMinuses || 0;
                            if (Array.isArray(csRaw.badges)) ccs.badges = ccs.badges.concat(csRaw.badges);
                            ccs.badgePositive += cBadge.positive;
                            ccs.badgeNegative += cBadge.negative;
                            ccs.sessionNets.push(cPos - cNeg);
                        }
                    }
                });
                const classSessionAvg = classPresent > 0 ? classNetSum / classPresent : 0;
                classCumulativeNetSum += classSessionAvg;

                if (hasRules && typeof calculateStudentProvisionalGradeDetails === 'function') {
                    const gList = [];
                    Object.values(cumClassStudents).forEach(ccs => {
                        const d = calculateStudentProvisionalGradeDetails(ccs, rulesConfig, { totalSessions: partSessionCount });
                        if (d && typeof d.grade === 'number') gList.push(d.grade);
                    });
                    if (gList.length > 0) {
                        classAvgGrade = gList.reduce((a, b) => a + b, 0) / gList.length;
                    }
                }
            }

            let provGrade = null;
            let provGradeRaw = null;
            if (!isExam && hasRules && typeof calculateStudentProvisionalGradeDetails === 'function') {
                const gd = calculateStudentProvisionalGradeDetails(cumStudent, rulesConfig, { totalSessions: partSessionCount });
                if (gd && typeof gd.grade === 'number') {
                    provGradeRaw = gd.grade;
                    if (window.PtGradingScale && typeof PtGradingScale.getEffectiveGradeResult === 'function') {
                        const eff = PtGradingScale.getEffectiveGradeResult(gd, rulesConfig, { groupId: currentGroupId });
                        provGrade = eff ? eff.displayGrade : gd.grade;
                    } else {
                        provGrade = gd.grade;
                    }
                }
            }

            const rollingNet = rollingWindow.length > 0
                ? rollingWindow.reduce((a, b) => a + b, 0) / rollingWindow.length
                : 0;

            points.push({
                index: idx,
                sessionId: session.id,
                date: session.id,
                time: session.time || '',
                isExam,
                isAbsent,
                picks,
                posPoints,
                negPoints,
                net,
                cumulativeNet,
                classAvgCumulativeNet: classCumulativeNetSum,
                rollingNet,
                provGrade,
                provGradeRaw,
                classAvgGrade,
                badgesCount: (!isExam && student && Array.isArray(student.badges)) ? student.badges.length : 0
            });
        });

        return points;
    }

    // ─── Exam Impact Analysis (Single & Multi-Exam) ─────────────────────────────

    function computeWindowStats(beforePts, afterPts, isStudent) {
        if (!beforePts.length || !afterPts.length) {
            return {
                hasComparison: false,
                beforeCount: beforePts.length,
                afterCount: afterPts.length
            };
        }
        const avg = (arr, fn) => arr.reduce((s, x) => s + fn(x), 0) / arr.length;
        const beforeNet = avg(beforePts, p => isStudent ? p.net : p.netPerStudent);
        const afterNet = avg(afterPts, p => isStudent ? p.net : p.netPerStudent);
        const beforePos = avg(beforePts, p => p.posPoints);
        const afterPos = avg(afterPts, p => p.posPoints);
        const beforePicks = avg(beforePts, p => p.picks);
        const afterPicks = avg(afterPts, p => p.picks);

        const lastBeforeGrade = [...beforePts].reverse().find(p => typeof (isStudent ? p.provGrade : p.avgGrade) === 'number');
        const lastAfterGrade = [...afterPts].reverse().find(p => typeof (isStudent ? p.provGrade : p.avgGrade) === 'number');
        const beforeGrade = lastBeforeGrade ? (isStudent ? lastBeforeGrade.provGrade : lastBeforeGrade.avgGrade) : null;
        const afterGrade = lastAfterGrade ? (isStudent ? lastAfterGrade.provGrade : lastAfterGrade.avgGrade) : null;

        return {
            hasComparison: true,
            beforeCount: beforePts.length,
            afterCount: afterPts.length,
            beforeNet,
            afterNet,
            netDelta: afterNet - beforeNet,
            beforePos,
            afterPos,
            posDelta: afterPos - beforePos,
            beforePicks,
            afterPicks,
            picksDelta: afterPicks - beforePicks,
            beforeGrade,
            afterGrade,
            gradeDelta: (beforeGrade !== null && afterGrade !== null) ? (afterGrade - beforeGrade) : null
        };
    }

    function computeExamImpact(timeline, isStudent, selectedExamIdx) {
        if (!Array.isArray(timeline) || timeline.length === 0) return null;
        const examIndices = [];
        timeline.forEach((pt, idx) => {
            if (pt.isExam) examIndices.push(idx);
        });
        if (examIndices.length === 0) return null;

        const exams = examIndices.map((eIdx, k) => {
            const prevBoundary = k > 0 ? examIndices[k - 1] : -1;
            const nextBoundary = k < examIndices.length - 1 ? examIndices[k + 1] : timeline.length;
            const beforePts = timeline.slice(prevBoundary + 1, eIdx).filter(p => !p.isExam && (!isStudent || !p.isAbsent));
            const afterPts = timeline.slice(eIdx + 1, nextBoundary).filter(p => !p.isExam && (!isStudent || !p.isAbsent));
            const stats = computeWindowStats(beforePts, afterPts, isStudent);
            return {
                examIndex: k,
                timelineIdx: eIdx,
                date: timeline[eIdx].date,
                shortDate: formatShortDate(timeline[eIdx].date),
                fullDate: formatFullDate(timeline[eIdx].date),
                ...stats
            };
        });

        // Overall first-before vs latest-after when multiple exams exist
        const firstBeforePts = timeline.slice(0, examIndices[0]).filter(p => !p.isExam && (!isStudent || !p.isAbsent));
        const lastAfterPts = timeline.slice(examIndices[examIndices.length - 1] + 1).filter(p => !p.isExam && (!isStudent || !p.isAbsent));
        const overall = exams.length > 1 ? computeWindowStats(firstBeforePts, lastAfterPts, isStudent) : null;

        let activeIdx = (typeof selectedExamIdx === 'number' && selectedExamIdx >= 0 && selectedExamIdx < exams.length)
            ? selectedExamIdx
            : -1;
        if (activeIdx === -1) {
            for (let i = exams.length - 1; i >= 0; i--) {
                if (exams[i].hasComparison) {
                    activeIdx = i;
                    break;
                }
            }
            if (activeIdx === -1) activeIdx = exams.length - 1;
        }

        const active = exams[activeIdx];
        const anyComparable = exams.some(e => e.hasComparison) || !!(overall && overall.hasComparison);

        return {
            examCount: exams.length,
            examDate: active.date,
            selectedExamIndex: selectedExamIdx === 'all' ? 'all' : activeIdx,
            activeExamIndex: activeIdx,
            hasComparison: active.hasComparison,
            anyComparable,
            beforeCount: active.beforeCount,
            afterCount: active.afterCount,
            beforeNet: active.beforeNet,
            afterNet: active.afterNet,
            netDelta: active.netDelta,
            beforePos: active.beforePos,
            afterPos: active.afterPos,
            posDelta: active.posDelta,
            beforePicks: active.beforePicks,
            afterPicks: active.afterPicks,
            picksDelta: active.picksDelta,
            beforeGrade: active.beforeGrade,
            afterGrade: active.afterGrade,
            gradeDelta: active.gradeDelta,
            exams,
            overall
        };
    }

    function formatImpactDeltaChip(d, decimals = 2) {
        if (typeof d !== 'number' || Number.isNaN(d)) return '<span class="pt-impact-delta neu">—</span>';
        const cls = d > 0.01 ? 'pos' : d < -0.01 ? 'neg' : 'neu';
        const sign = d > 0 ? '+' : '';
        return `<span class="pt-impact-delta ${cls}">${sign}${d.toFixed(decimals)}</span>`;
    }

    function renderExamImpactStrip(elId, impact, isStudent) {
        const el = document.getElementById(elId);
        if (!el) return;
        if (!impact) {
            el.classList.add('hidden');
            el.innerHTML = '';
            return;
        }
        el.classList.remove('hidden');

        const isMulti = impact.examCount > 1;
        const viewMode = isMulti ? impact.selectedExamIndex : 0;

        const selectorHtml = isMulti ? `
            <div class="pt-exam-selector-pills" role="group" aria-label="Select exam">
                <button type="button" class="pt-exam-sel-pill ${viewMode === 'all' ? 'active' : ''}" data-exam-sel="all">
                    ${escapeHtml(ptT('ptExamAllPill', 'All'))} (${impact.examCount})
                </button>
                ${impact.exams.map(ex => `
                    <button type="button" class="pt-exam-sel-pill ${viewMode === ex.examIndex ? 'active' : ''}" data-exam-sel="${ex.examIndex}">
                        E${ex.examIndex + 1} · ${escapeHtml(ex.shortDate)}
                    </button>
                `).join('')}
            </div>
        ` : '';

        if (isMulti && viewMode === 'all') {
            const perExamChips = impact.exams.map(ex => {
                if (!ex.hasComparison) {
                    return `<span class="pt-impact-metric pt-exam-mini-chip"><strong>E${ex.examIndex + 1} (${escapeHtml(ex.shortDate)}):</strong> <span class="pt-exam-impact-muted">${escapeHtml(ptT('ptExamPendingShort', 'need before/after'))}</span></span>`;
                }
                return `<span class="pt-impact-metric pt-exam-mini-chip"><strong>E${ex.examIndex + 1} (${escapeHtml(ex.shortDate)}):</strong> ${escapeHtml(ptT('ptImpactNetShort', 'Net'))} ${formatImpactDeltaChip(ex.netDelta)} · ${escapeHtml(ptT('ptImpactPicksShort', 'Picks'))} ${formatImpactDeltaChip(ex.picksDelta)}</span>`;
            }).join('');

            el.innerHTML = `
                <div class="pt-exam-impact-inner">
                    <span class="pt-exam-impact-tag"><img src="../assets/icons/test-creator.svg" class="btn-icon" alt="" /> ${escapeHtml(ptT('ptExamImpactTitle', 'Exam Sessions'))}: ${impact.examCount}</span>
                    ${selectorHtml}
                    ${perExamChips}
                </div>
            `;
            return;
        }

        const activeEx = impact.exams[impact.activeExamIndex] || impact;
        const examDateStr = formatShortDate(activeEx.date || impact.examDate);

        if (!activeEx.hasComparison) {
            el.innerHTML = `
                <div class="pt-exam-impact-inner">
                    <span class="pt-exam-impact-tag"><img src="../assets/icons/test-creator.svg" class="btn-icon" alt="" /> ${escapeHtml(ptT('ptExamImpactSince', 'Exam Impact'))} (${escapeHtml(examDateStr)})</span>
                    ${selectorHtml}
                    <span class="pt-exam-impact-muted">${escapeHtml(ptT('ptExamImpactNeedBoth', 'Need participation sessions both before and after an exam to compute delta.'))}</span>
                </div>
            `;
            return;
        }

        const netLabel = isStudent ? ptT('ptImpactNetSession', 'Net / session') : ptT('ptImpactNetStudent', 'Net / student');
        const gradeHtml = (activeEx.gradeDelta !== null)
            ? `<span class="pt-impact-metric"><strong>${escapeHtml(ptT('ptImpactGrade', 'Grade'))}:</strong> ${activeEx.beforeGrade.toFixed(1)} &rarr; ${activeEx.afterGrade.toFixed(1)} ${formatImpactDeltaChip(activeEx.gradeDelta)}</span>`
            : '';
        const windowSpan = `<span class="pt-exam-window-badge">${activeEx.beforeCount} &rarr; ${activeEx.afterCount} ${escapeHtml(ptT('ptSessionsShort', 'sess.'))}</span>`;

        el.innerHTML = `
            <div class="pt-exam-impact-inner">
                <span class="pt-exam-impact-tag"><img src="../assets/icons/test-creator.svg" class="btn-icon" alt="" /> ${escapeHtml(ptT('ptExamImpactSince', 'Exam Impact'))}${isMulti ? ` E${activeEx.examIndex + 1}` : ''} (${escapeHtml(examDateStr)})</span>
                ${selectorHtml}
                <span class="pt-impact-metric"><strong>${escapeHtml(netLabel)}:</strong> ${activeEx.beforeNet.toFixed(2)} &rarr; ${activeEx.afterNet.toFixed(2)} ${formatImpactDeltaChip(activeEx.netDelta)}</span>
                <span class="pt-impact-metric"><strong>${escapeHtml(ptT('ptImpactPicks', 'Picks/sess'))}:</strong> ${activeEx.beforePicks.toFixed(2)} &rarr; ${activeEx.afterPicks.toFixed(2)} ${formatImpactDeltaChip(activeEx.picksDelta)}</span>
                ${gradeHtml}
                ${windowSpan}
            </div>
        `;
    }

    function buildExamInfluenceCardHtml(examImpact) {
        if (!examImpact || !examImpact.anyComparable) return '';

        const isMulti = examImpact.examCount > 1;
        const viewMode = isMulti ? examImpact.selectedExamIndex : 0;
        const activeEx = examImpact.exams[examImpact.activeExamIndex] || examImpact;
        const summary = (isMulti && viewMode === 'all')
            ? ((examImpact.overall && examImpact.overall.hasComparison) ? examImpact.overall : activeEx)
            : activeEx;

        const selectorHtml = isMulti ? `
            <div class="pt-exam-selector-pills" role="group" aria-label="Select exam">
                <button type="button" class="pt-exam-sel-pill ${viewMode === 'all' ? 'active' : ''}" data-exam-sel="all">
                    ${escapeHtml(ptT('ptExamAllPill', 'All'))} (${examImpact.examCount})
                </button>
                ${examImpact.exams.map(ex => `
                    <button type="button" class="pt-exam-sel-pill ${viewMode === ex.examIndex ? 'active' : ''}" data-exam-sel="${ex.examIndex}">
                        E${ex.examIndex + 1} · ${escapeHtml(ex.shortDate)}
                    </button>
                `).join('')}
            </div>
        ` : '';

        const subText = isMulti
            ? (viewMode === 'all'
                ? `${examImpact.examCount} ${escapeHtml(ptT('ptExamSessionsLabel', 'exam(s)'))} • ${escapeHtml(ptT('ptExamOverallSpan', 'Baseline → Latest'))}`
                : `E${activeEx.examIndex + 1} / ${examImpact.examCount} • ${escapeHtml(activeEx.fullDate)} (${activeEx.beforeCount} → ${activeEx.afterCount} ${escapeHtml(ptT('ptSessionsShort', 'sess.'))})`)
            : `${examImpact.examCount} ${escapeHtml(ptT('ptExamSessionsLabel', 'exam(s)'))} • ${escapeHtml(formatFullDate(examImpact.examDate))}`;

        const gridHtml = summary && summary.hasComparison ? `
            <div class="pt-exam-influence-grid">
                <div class="pt-exam-inf-item">
                    <span class="pt-exam-inf-lbl">${escapeHtml(ptT('ptImpactNetSession', 'Net / session'))}</span>
                    <span class="pt-exam-inf-val">${summary.beforeNet.toFixed(2)} &rarr; ${summary.afterNet.toFixed(2)} ${formatImpactDeltaChip(summary.netDelta)}</span>
                </div>
                <div class="pt-exam-inf-item">
                    <span class="pt-exam-inf-lbl">${escapeHtml(ptT('ptImpactPosSession', 'Positive / session'))}</span>
                    <span class="pt-exam-inf-val">${summary.beforePos.toFixed(2)} &rarr; ${summary.afterPos.toFixed(2)} ${formatImpactDeltaChip(summary.posDelta)}</span>
                </div>
                <div class="pt-exam-inf-item">
                    <span class="pt-exam-inf-lbl">${escapeHtml(ptT('ptImpactPicks', 'Picks / session'))}</span>
                    <span class="pt-exam-inf-val">${summary.beforePicks.toFixed(2)} &rarr; ${summary.afterPicks.toFixed(2)} ${formatImpactDeltaChip(summary.picksDelta)}</span>
                </div>
                ${summary.gradeDelta !== null ? `
                <div class="pt-exam-inf-item">
                    <span class="pt-exam-inf-lbl">${escapeHtml(ptT('ptImpactGrade', 'Participation Grade'))}</span>
                    <span class="pt-exam-inf-val">${summary.beforeGrade.toFixed(1)} &rarr; ${summary.afterGrade.toFixed(1)} ${formatImpactDeltaChip(summary.gradeDelta)}</span>
                </div>` : ''}
            </div>
        ` : `<div class="pt-exam-impact-muted" style="padding:8px 0;">${escapeHtml(ptT('ptExamImpactNeedBoth', 'Need participation sessions both before and after an exam to compute delta.'))}</div>`;

        const breakdownHtml = isMulti ? `
            <div class="pt-exam-breakdown-wrap">
                <table class="pt-exam-breakdown-table">
                    <thead>
                        <tr>
                            <th>${escapeHtml(ptT('ptExamColExam', 'Exam'))}</th>
                            <th>${escapeHtml(ptT('ptColDate', 'Date'))}</th>
                            <th>${escapeHtml(ptT('ptExamColWindow', 'Window'))}</th>
                            <th>${escapeHtml(ptT('ptImpactNetSession', 'Net / session'))}</th>
                            <th>${escapeHtml(ptT('ptImpactPosSession', 'Positive / session'))}</th>
                            <th>${escapeHtml(ptT('ptImpactPicks', 'Picks / session'))}</th>
                            <th>${escapeHtml(ptT('ptImpactGrade', 'Grade'))}</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${examImpact.exams.map(ex => {
                            const isSelected = viewMode === ex.examIndex;
                            const winCell = `${ex.beforeCount} &rarr; ${ex.afterCount}`;
                            if (!ex.hasComparison) {
                                return `<tr class="${isSelected ? 'selected' : ''}">
                                    <td><strong>E${ex.examIndex + 1}</strong></td>
                                    <td>${escapeHtml(ex.shortDate)}</td>
                                    <td>${winCell}</td>
                                    <td colspan="4" class="pt-exam-impact-muted">${escapeHtml(ptT('ptExamPendingShort', 'need before/after'))}</td>
                                </tr>`;
                            }
                            return `<tr class="${isSelected ? 'selected' : ''}">
                                <td><strong>E${ex.examIndex + 1}</strong></td>
                                <td>${escapeHtml(ex.shortDate)}</td>
                                <td>${winCell}</td>
                                <td>${ex.beforeNet.toFixed(2)} &rarr; ${ex.afterNet.toFixed(2)} ${formatImpactDeltaChip(ex.netDelta)}</td>
                                <td>${ex.beforePos.toFixed(2)} &rarr; ${ex.afterPos.toFixed(2)} ${formatImpactDeltaChip(ex.posDelta)}</td>
                                <td>${ex.beforePicks.toFixed(2)} &rarr; ${ex.afterPicks.toFixed(2)} ${formatImpactDeltaChip(ex.picksDelta)}</td>
                                <td>${ex.gradeDelta !== null ? `${ex.beforeGrade.toFixed(1)} &rarr; ${ex.afterGrade.toFixed(1)} ${formatImpactDeltaChip(ex.gradeDelta)}` : '—'}</td>
                            </tr>`;
                        }).join('')}
                    </tbody>
                </table>
            </div>
        ` : '';

        return `
            <div class="pt-exam-influence-card">
                <div class="pt-exam-influence-head">
                    <span class="pt-exam-influence-title"><img src="../assets/icons/test-creator.svg" class="btn-icon" alt="" /> ${escapeHtml(ptT('ptExamInfluenceCardTitle', 'Exam Influence on Participation'))}</span>
                    ${selectorHtml}
                    <span class="pt-exam-influence-sub">${subText}</span>
                </div>
                ${gridHtml}
                ${breakdownHtml}
            </div>
        `;
    }

    // ─── Shared Canvas Drawing Primitives ────────────────────────────────────────

    function drawExamMarkers(ctx, displayPoints, pad, chartW, chartH, height) {
        const stepX = displayPoints.length > 1 ? chartW / (displayPoints.length - 1) : 0;
        const bandW = Math.max(18, Math.min(34, stepX ? stepX * 0.48 : 26));

        displayPoints.forEach((pt, i) => {
            if (!pt.isExam) return;
            const x = displayPoints.length > 1 ? pad.left + stepX * i : pad.left + chartW / 2;

            // Shaded vertical band
            ctx.save();
            ctx.fillStyle = 'rgba(226, 201, 110, 0.24)';
            ctx.fillRect(x - bandW / 2, pad.top, bandW, chartH);

            // Dashed vertical line
            ctx.strokeStyle = '#8b7cc2';
            ctx.lineWidth = 1.8;
            ctx.setLineDash([5, 4]);
            ctx.beginPath();
            ctx.moveTo(x, pad.top);
            ctx.lineTo(x, height - pad.bottom);
            ctx.stroke();
            ctx.setLineDash([]);

            // Top "EXAM" pill badge
            const label = ptT('ptBadgeExam', 'EXAM').toUpperCase();
            ctx.font = 'bold 9px Lexend, sans-serif';
            const textW = ctx.measureText(label).width;
            const pillW = textW + 10;
            const pillH = 15;
            const pillX = Math.max(pad.left, Math.min(pad.left + chartW - pillW, x - pillW / 2));
            const pillY = pad.top - 18;

            ctx.fillStyle = '#8b7cc2';
            ctx.strokeStyle = '#333333';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(pillX, pillY, pillW, pillH, 4);
            else ctx.rect(pillX, pillY, pillW, pillH);
            ctx.fill();
            ctx.stroke();

            ctx.fillStyle = '#ffffff';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(label, pillX + pillW / 2, pillY + pillH / 2 + 0.5);
            ctx.restore();
        });
    }

    function drawLineSeries(ctx, displayPoints, getVal, minVal, valRange, pad, chartW, chartH, height, color, options = {}) {
        const lineWidth = options.lineWidth || 2.4;
        const dashed = !!options.dashed;
        const fillAlpha = options.fillAlpha || 0;
        const dotRadius = options.dotRadius || 3.5;

        const coords = [];
        displayPoints.forEach((pt, i) => {
            if (pt.isExam) return;
            const v = getVal(pt);
            if (v === null || v === undefined || Number.isNaN(v)) return;
            const x = displayPoints.length > 1 ? pad.left + (chartW / (displayPoints.length - 1)) * i : pad.left + chartW / 2;
            const y = height - pad.bottom - ((v - minVal) / valRange) * chartH;
            coords.push({ x, y, pt, i, v });
        });

        if (coords.length === 0) return coords;

        if (fillAlpha > 0 && coords.length > 1) {
            ctx.save();
            ctx.fillStyle = color;
            ctx.globalAlpha = fillAlpha;
            ctx.beginPath();
            const baseY = height - pad.bottom - ((Math.max(minVal, Math.min(minVal + valRange, 0)) - minVal) / valRange) * chartH;
            ctx.moveTo(coords[0].x, baseY);
            coords.forEach(c => ctx.lineTo(c.x, c.y));
            ctx.lineTo(coords[coords.length - 1].x, baseY);
            ctx.closePath();
            ctx.fill();
            ctx.restore();
        }

        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        if (dashed) ctx.setLineDash([5, 4]);
        ctx.beginPath();
        coords.forEach((c, idx) => {
            if (idx === 0) ctx.moveTo(c.x, c.y);
            else ctx.lineTo(c.x, c.y);
        });
        ctx.stroke();
        ctx.restore();

        if (!dashed) {
            coords.forEach(c => {
                ctx.save();
                ctx.fillStyle = c.pt.isAbsent ? '#ffffff' : color;
                ctx.strokeStyle = c.pt.isAbsent ? '#94a3b8' : '#ffffff';
                ctx.lineWidth = 1.5;
                ctx.beginPath();
                ctx.arc(c.x, c.y, dotRadius, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();
                ctx.restore();
            });
        }

        return coords;
    }

    function drawAxesAndGrid(ctx, width, height, pad, chartW, chartH, minVal, maxVal, displayPoints, hoverIdx) {
        const valRange = Math.max(0.0001, maxVal - minVal);

        // Grid lines
        ctx.save();
        ctx.strokeStyle = '#e5e7eb';
        ctx.lineWidth = 1;
        for (let i = 0; i <= 4; i++) {
            const y = pad.top + (chartH / 4) * i;
            ctx.beginPath();
            ctx.moveTo(pad.left, y);
            ctx.lineTo(width - pad.right, y);
            ctx.stroke();
        }

        // Zero baseline if range spans negative & positive
        if (minVal < 0 && maxVal > 0) {
            const zeroY = height - pad.bottom - ((0 - minVal) / valRange) * chartH;
            ctx.strokeStyle = '#94a3b8';
            ctx.lineWidth = 1.3;
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(pad.left, zeroY);
            ctx.lineTo(width - pad.right, zeroY);
            ctx.stroke();
            ctx.setLineDash([]);
        }

        // Axes
        ctx.strokeStyle = '#333333';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(pad.left, height - pad.bottom);
        ctx.lineTo(width - pad.right, height - pad.bottom);
        ctx.moveTo(pad.left, pad.top);
        ctx.lineTo(pad.left, height - pad.bottom);
        ctx.stroke();

        // Y-axis labels
        ctx.fillStyle = '#475569';
        ctx.font = '600 10px Lexend, sans-serif';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        for (let i = 0; i <= 4; i++) {
            const val = minVal + (valRange / 4) * i;
            const y = height - pad.bottom - (chartH / 4) * i;
            const txt = Math.abs(val) >= 10 ? Math.round(val).toString() : Number(val.toFixed(1)).toString();
            ctx.fillText(txt, pad.left - 8, y);
        }

        // X-axis date labels
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const labelStep = Math.max(1, Math.ceil(displayPoints.length / 8));
        displayPoints.forEach((pt, i) => {
            if (i % labelStep === 0 || i === displayPoints.length - 1 || pt.isExam) {
                const x = displayPoints.length > 1 ? pad.left + (chartW / (displayPoints.length - 1)) * i : pad.left + chartW / 2;
                ctx.fillStyle = pt.isExam ? '#6d28d9' : '#475569';
                ctx.font = pt.isExam ? '700 10px Lexend, sans-serif' : '500 10px Lexend, sans-serif';
                ctx.fillText(formatShortDate(pt.date), x, height - pad.bottom + 8);
            }
        });

        // Hover crosshair
        if (typeof hoverIdx === 'number' && hoverIdx >= 0 && hoverIdx < displayPoints.length) {
            const hx = displayPoints.length > 1 ? pad.left + (chartW / (displayPoints.length - 1)) * hoverIdx : pad.left + chartW / 2;
            ctx.strokeStyle = '#333333';
            ctx.lineWidth = 1.2;
            ctx.setLineDash([3, 3]);
            ctx.beginPath();
            ctx.moveTo(hx, pad.top);
            ctx.lineTo(hx, height - pad.bottom);
            ctx.stroke();
            ctx.setLineDash([]);
        }
        ctx.restore();
    }

    function bindCanvasHover(canvas, tooltipId, getRenderData, redrawFn) {
        if (canvas._ptHoverBound) return;
        canvas._ptHoverBound = true;
        let rafPending = false;

        canvas.addEventListener('mousemove', (e) => {
            if (rafPending) return;
            rafPending = true;
            requestAnimationFrame(() => {
                rafPending = false;
                const data = getRenderData();
                if (!data || !data.points || data.points.length === 0) return;

                const rect = canvas.getBoundingClientRect();
                const mx = e.clientX - rect.left;
                const my = e.clientY - rect.top;
                const { pad, chartW, points } = data;

                if (mx < pad.left - 12 || mx > rect.width - pad.right + 12 || my < pad.top - 18 || my > rect.height - pad.bottom + 12) {
                    if (canvas._hoverIdx !== null) {
                        canvas._hoverIdx = null;
                        redrawFn();
                    }
                    const tt = document.getElementById(tooltipId);
                    if (tt) tt.classList.add('hidden');
                    return;
                }

                let nearestIdx = 0;
                let bestDist = Infinity;
                points.forEach((pt, i) => {
                    const px = points.length > 1 ? pad.left + (chartW / (points.length - 1)) * i : pad.left + chartW / 2;
                    const dist = Math.abs(mx - px);
                    if (dist < bestDist) {
                        bestDist = dist;
                        nearestIdx = i;
                    }
                });

                if (canvas._hoverIdx !== nearestIdx) {
                    canvas._hoverIdx = nearestIdx;
                    redrawFn();
                }

                const tt = document.getElementById(tooltipId);
                if (tt && data.buildTooltipHtml) {
                    const pt = points[nearestIdx];
                    tt.innerHTML = data.buildTooltipHtml(pt, nearestIdx);
                    tt.classList.remove('hidden');

                    const px = points.length > 1 ? pad.left + (chartW / (points.length - 1)) * nearestIdx : pad.left + chartW / 2;
                    const ttW = tt.offsetWidth || 190;
                    const ttH = tt.offsetHeight || 90;
                    let left = px + 14;
                    if (left + ttW > rect.width - 6) left = Math.max(6, px - ttW - 14);
                    let top = Math.max(6, Math.min(rect.height - ttH - 6, my - ttH / 2));
                    tt.style.left = `${Math.round(left)}px`;
                    tt.style.top = `${Math.round(top)}px`;
                }
            });
        });

        canvas.addEventListener('mouseleave', () => {
            canvas._hoverIdx = null;
            const tt = document.getElementById(tooltipId);
            if (tt) tt.classList.add('hidden');
            redrawFn();
        });
    }

    // ─── Class Trend Chart ───────────────────────────────────────────────────────

    function updateClassChartControls() {
        const hasRules = hasGradingRulesForCurrentGroup();
        document.querySelectorAll('[data-class-chart-mode]').forEach(btn => {
            const mode = btn.dataset.classChartMode;
            btn.classList.toggle('active', mode === classChartMode);
            if (mode === 'grade') {
                btn.disabled = !hasRules;
                btn.title = hasRules ? '' : ptT('ptChartGradeDisabledTip', 'Configure Objectives & Grading rules to view grade evolution.');
            }
        });
        if (classChartMode === 'grade' && !hasRules) {
            classChartMode = 'activity';
            document.querySelectorAll('[data-class-chart-mode]').forEach(btn => {
                btn.classList.toggle('active', btn.dataset.classChartMode === 'activity');
            });
        }
        const examBtn = document.getElementById('btnClassChartExams');
        if (examBtn) examBtn.classList.toggle('active', classChartShowExams);
    }

    function updateClassChartLegend(hasExamsInDisplay) {
        const legendEl = document.getElementById('classChartLegend');
        if (!legendEl) return;
        const items = [];
        if (classChartMode === 'activity') {
            items.push({ color: '#5b8fcc', label: ptT('ptLegendPicks', 'Picks') });
            items.push({ color: '#6abf8e', label: ptT('ptLegendPluses', 'Positive Points') });
            items.push({ color: '#c96b6b', label: ptT('ptLegendMinuses', 'Negative Points') });
        } else if (classChartMode === 'net') {
            items.push({ color: '#5b8fcc', label: ptT('ptLegendNetPerStudent', 'Net / Present Student') });
            items.push({ color: '#6abf8e', label: ptT('ptLegendSessionNet', 'Total Session Net') });
        } else {
            items.push({ color: '#8b7cc2', label: ptT('ptLegendClassAvgGrade', 'Class Avg Participation Grade') });
        }
        if (hasExamsInDisplay) {
            items.push({ color: '#e2c96e', border: '#8b7cc2', label: ptT('ptLegendExamSession', 'Exam Session') });
        }
        legendEl.innerHTML = items.map(it => `
            <div class="legend-item">
                <div class="legend-color" style="background:${it.color};${it.border ? `border:2px dashed ${it.border};` : ''}"></div>
                <span>${escapeHtml(it.label)}</span>
            </div>
        `).join('');
    }

    function renderClassChartCanvas() {
        const canvas = document.getElementById('participationChart');
        if (!canvas) return;
        updateClassChartControls();

        const { ctx, width, height } = setupHiDpiCanvas(canvas, 260);
        ctx.clearRect(0, 0, width, height);

        const displayPoints = classChartShowExams
            ? _lastClassTimeline
            : _lastClassTimeline.filter(p => !p.isExam);

        const hasExamsInDisplay = displayPoints.some(p => p.isExam);
        updateClassChartLegend(hasExamsInDisplay);

        if (displayPoints.length === 0) {
            ctx.fillStyle = '#94a3b8';
            ctx.font = '600 13px Lexend, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(ptT('ptMsgNoDataRange', 'No data for selected period'), width / 2, height / 2);
            canvas._chartData = null;
            return;
        }

        const pad = { top: 28, right: 20, bottom: 32, left: 44 };
        const chartW = Math.max(40, width - pad.left - pad.right);
        const chartH = Math.max(40, height - pad.top - pad.bottom);

        const nonExamPts = displayPoints.filter(p => !p.isExam);
        let minVal = 0;
        let maxVal = 1;

        if (classChartMode === 'activity') {
            maxVal = Math.max(1, ...nonExamPts.map(p => Math.max(p.picks, p.posPoints, p.negPoints)));
        } else if (classChartMode === 'net') {
            const vals = nonExamPts.flatMap(p => [p.net, p.netPerStudent]);
            minVal = Math.min(0, ...vals);
            maxVal = Math.max(1, ...vals);
        } else {
            const rulesCfg = getActiveRulesConfig();
            const scaleMax = rulesCfg ? (Number(rulesCfg.maxGrade) || 20) : 20;
            const grades = nonExamPts.map(p => p.avgGrade).filter(g => g !== null);
            minVal = 0;
            maxVal = Math.max(scaleMax, ...(grades.length ? grades : [20]));
        }

        const valRange = Math.max(0.0001, maxVal - minVal);

        if (classChartShowExams) {
            drawExamMarkers(ctx, displayPoints, pad, chartW, chartH, height);
        }
        drawAxesAndGrid(ctx, width, height, pad, chartW, chartH, minVal, maxVal, displayPoints, canvas._hoverIdx);

        if (classChartMode === 'activity') {
            drawLineSeries(ctx, displayPoints, p => p.picks, minVal, valRange, pad, chartW, chartH, height, '#5b8fcc');
            drawLineSeries(ctx, displayPoints, p => p.posPoints, minVal, valRange, pad, chartW, chartH, height, '#6abf8e', { fillAlpha: 0.08 });
            drawLineSeries(ctx, displayPoints, p => p.negPoints, minVal, valRange, pad, chartW, chartH, height, '#c96b6b');
        } else if (classChartMode === 'net') {
            drawLineSeries(ctx, displayPoints, p => p.net, minVal, valRange, pad, chartW, chartH, height, '#6abf8e', { fillAlpha: 0.1 });
            drawLineSeries(ctx, displayPoints, p => p.netPerStudent, minVal, valRange, pad, chartW, chartH, height, '#5b8fcc', { lineWidth: 2.8 });
        } else {
            drawLineSeries(ctx, displayPoints, p => p.avgGrade, minVal, valRange, pad, chartW, chartH, height, '#8b7cc2', { lineWidth: 2.8, fillAlpha: 0.12 });
        }

        canvas._chartData = {
            pad,
            chartW,
            points: displayPoints,
            buildTooltipHtml: (pt) => {
                if (pt.isExam) {
                    return `
                        <div class="pt-tt-head pt-tt-exam">${escapeHtml(ptT('ptBadgeExam', 'Exam Session'))}</div>
                        <div class="pt-tt-date">${escapeHtml(formatFullDate(pt.date))}${pt.time ? ' • ' + escapeHtml(pt.time) : ''}</div>
                        ${pt.note ? `<div class="pt-tt-row">${escapeHtml(pt.note)}</div>` : ''}
                        <div class="pt-tt-muted">${escapeHtml(ptT('ptChartExamMarkerDesc', 'Exam session marker (excluded from participation point averages).'))}</div>
                    `;
                }
                const gradeRow = (pt.avgGrade !== null)
                    ? `<div class="pt-tt-row"><span>${escapeHtml(ptT('ptLegendClassAvgGrade', 'Avg Grade'))}:</span><strong>${pt.avgGrade.toFixed(2)}</strong></div>`
                    : '';
                return `
                    <div class="pt-tt-head">${escapeHtml(formatFullDate(pt.date))}${pt.time ? ' • ' + escapeHtml(pt.time) : ''}</div>
                    <div class="pt-tt-row"><span>${escapeHtml(ptT('ptLegendPicks', 'Picks'))}:</span><strong>${pt.picks}</strong></div>
                    <div class="pt-tt-row"><span style="color:#15803d;">${escapeHtml(ptT('ptLegendPluses', 'Positive'))}:</span><strong>+${pt.posPoints}</strong></div>
                    <div class="pt-tt-row"><span style="color:#b91c1c;">${escapeHtml(ptT('ptLegendMinuses', 'Negative'))}:</span><strong>-${pt.negPoints}</strong></div>
                    <div class="pt-tt-row"><span>${escapeHtml(ptT('ptColNet', 'Net'))}:</span><strong>${pt.net >= 0 ? '+' : ''}${pt.net} (${pt.netPerStudent.toFixed(2)}/st)</strong></div>
                    ${gradeRow}
                `;
            }
        };

        bindCanvasHover(canvas, 'classChartTooltip', () => canvas._chartData, renderClassChartCanvas);
    }

    function renderChart(sessions) {
        _lastClassSessions = Array.isArray(sessions) ? sessions : [];
        _lastClassTimeline = buildClassTimelinePoints(_lastClassSessions, currentGroupId);
        const impact = computeExamImpact(_lastClassTimeline, false, _selectedClassExamIdx);
        renderExamImpactStrip('classExamImpactBar', impact, false);
        renderClassChartCanvas();
    }

    function setClassChartType(mode) {
        if (mode === 'grade' && !hasGradingRulesForCurrentGroup()) return;
        classChartMode = mode;
        renderClassChartCanvas();
    }

    function toggleClassChartExams() {
        classChartShowExams = !classChartShowExams;
        renderClassChartCanvas();
    }

    // ─── Student Performance Chart ───────────────────────────────────────────────

    function updateStudentChartControls() {
        const hasRules = hasGradingRulesForCurrentGroup();
        document.querySelectorAll('[data-student-chart-mode]').forEach(btn => {
            const mode = btn.dataset.studentChartMode;
            btn.classList.toggle('active', mode === studentChartMode);
            if (mode === 'grade') {
                btn.disabled = !hasRules;
                btn.title = hasRules ? '' : ptT('ptChartGradeDisabledTip', 'Configure Objectives & Grading rules to view grade evolution.');
            }
        });
        if (studentChartMode === 'grade' && !hasRules) {
            studentChartMode = 'points';
            document.querySelectorAll('[data-student-chart-mode]').forEach(btn => {
                btn.classList.toggle('active', btn.dataset.studentChartMode === 'points');
            });
        }
        const examBtn = document.getElementById('btnStudentChartExams');
        if (examBtn) examBtn.classList.toggle('active', studentChartShowExams);
    }

    function updateStudentChartLegend(hasExamsInDisplay) {
        const legendEl = document.getElementById('studentChartLegend');
        if (!legendEl) return;
        const items = [];
        if (studentChartMode === 'points') {
            items.push({ color: '#5b8fcc', label: ptT('ptLegendPicks', 'Picks') });
            items.push({ color: '#6abf8e', label: ptT('ptLegendPluses', 'Positive Points') });
            items.push({ color: '#c96b6b', label: ptT('ptLegendMinuses', 'Negative Points') });
        } else if (studentChartMode === 'cumulative') {
            items.push({ color: '#8b7cc2', label: ptT('ptBtnTrendCumulative', 'Cumulative Net') });
            items.push({ color: '#94a3b8', dashed: true, label: ptT('ptLegendClassAvg', 'Class Average') });
        } else if (studentChartMode === 'net') {
            items.push({ color: '#5b8fcc', label: ptT('ptColNet', 'Session Net') });
            items.push({ color: '#d4895a', label: ptT('ptLegendRollingAvg', '3-Session Rolling Avg') });
        } else {
            items.push({ color: '#6abf8e', label: ptT('ptBtnTrendGrade', 'Participation Grade') });
            items.push({ color: '#94a3b8', dashed: true, label: ptT('ptLegendClassAvgGrade', 'Class Avg Grade') });
        }
        if (hasExamsInDisplay) {
            items.push({ color: '#e2c96e', border: '#8b7cc2', label: ptT('ptLegendExamSession', 'Exam Session') });
        }
        legendEl.innerHTML = items.map(it => `
            <div class="legend-item">
                <div class="legend-color" style="background:${it.color};${it.border ? `border:2px dashed ${it.border};` : ''}${it.dashed ? 'opacity:0.7;' : ''}"></div>
                <span>${escapeHtml(it.label)}</span>
            </div>
        `).join('');
    }

    function renderStudentChartCanvas() {
        const canvas = document.getElementById('studentTrendChart');
        if (!canvas || !_lastStudentName) return;
        updateStudentChartControls();

        const { ctx, width, height } = setupHiDpiCanvas(canvas, 260);
        ctx.clearRect(0, 0, width, height);

        const displayPoints = studentChartShowExams
            ? _lastStudentTimeline
            : _lastStudentTimeline.filter(p => !p.isExam);

        const hasExamsInDisplay = displayPoints.some(p => p.isExam);
        updateStudentChartLegend(hasExamsInDisplay);

        if (displayPoints.length === 0) {
            ctx.fillStyle = '#94a3b8';
            ctx.font = '600 13px Lexend, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(ptT('ptMsgNoDataRange', 'No data for selected period'), width / 2, height / 2);
            canvas._chartData = null;
            return;
        }

        const pad = { top: 28, right: 20, bottom: 32, left: 44 };
        const chartW = Math.max(40, width - pad.left - pad.right);
        const chartH = Math.max(40, height - pad.top - pad.bottom);

        const nonExamPts = displayPoints.filter(p => !p.isExam);
        let minVal = 0;
        let maxVal = 1;

        if (studentChartMode === 'points') {
            maxVal = Math.max(1, ...nonExamPts.map(p => Math.max(p.picks, p.posPoints, p.negPoints)));
        } else if (studentChartMode === 'cumulative') {
            const vals = nonExamPts.flatMap(p => [p.cumulativeNet, p.classAvgCumulativeNet]);
            minVal = Math.min(0, ...vals);
            maxVal = Math.max(1, ...vals);
        } else if (studentChartMode === 'net') {
            const vals = nonExamPts.flatMap(p => [p.net, p.rollingNet]);
            minVal = Math.min(0, ...vals);
            maxVal = Math.max(1, ...vals);
        } else {
            const rulesCfg = getActiveRulesConfig();
            const scaleMax = rulesCfg ? (Number(rulesCfg.maxGrade) || 20) : 20;
            const vals = nonExamPts.flatMap(p => [p.provGrade, p.classAvgGrade]).filter(v => v !== null);
            minVal = 0;
            maxVal = Math.max(scaleMax, ...(vals.length ? vals : [20]));
        }

        const valRange = Math.max(0.0001, maxVal - minVal);

        if (studentChartShowExams) {
            drawExamMarkers(ctx, displayPoints, pad, chartW, chartH, height);
        }
        drawAxesAndGrid(ctx, width, height, pad, chartW, chartH, minVal, maxVal, displayPoints, canvas._hoverIdx);

        if (studentChartMode === 'points') {
            drawLineSeries(ctx, displayPoints, p => p.picks, minVal, valRange, pad, chartW, chartH, height, '#5b8fcc');
            drawLineSeries(ctx, displayPoints, p => p.posPoints, minVal, valRange, pad, chartW, chartH, height, '#6abf8e', { fillAlpha: 0.08 });
            drawLineSeries(ctx, displayPoints, p => p.negPoints, minVal, valRange, pad, chartW, chartH, height, '#c96b6b');
        } else if (studentChartMode === 'cumulative') {
            drawLineSeries(ctx, displayPoints, p => p.classAvgCumulativeNet, minVal, valRange, pad, chartW, chartH, height, '#94a3b8', { dashed: true, lineWidth: 2 });
            drawLineSeries(ctx, displayPoints, p => p.cumulativeNet, minVal, valRange, pad, chartW, chartH, height, '#8b7cc2', { lineWidth: 2.8, fillAlpha: 0.12 });
        } else if (studentChartMode === 'net') {
            drawLineSeries(ctx, displayPoints, p => p.net, minVal, valRange, pad, chartW, chartH, height, '#5b8fcc', { fillAlpha: 0.08 });
            drawLineSeries(ctx, displayPoints, p => p.rollingNet, minVal, valRange, pad, chartW, chartH, height, '#d4895a', { lineWidth: 2.6 });
        } else {
            drawLineSeries(ctx, displayPoints, p => p.classAvgGrade, minVal, valRange, pad, chartW, chartH, height, '#94a3b8', { dashed: true, lineWidth: 2 });
            drawLineSeries(ctx, displayPoints, p => p.provGrade, minVal, valRange, pad, chartW, chartH, height, '#6abf8e', { lineWidth: 2.8, fillAlpha: 0.12 });
        }

        canvas._chartData = {
            pad,
            chartW,
            points: displayPoints,
            buildTooltipHtml: (pt) => {
                if (pt.isExam) {
                    return `
                        <div class="pt-tt-head pt-tt-exam">${escapeHtml(ptT('ptBadgeExam', 'Exam Session'))}</div>
                        <div class="pt-tt-date">${escapeHtml(formatFullDate(pt.date))}${pt.time ? ' • ' + escapeHtml(pt.time) : ''}</div>
                        <div class="pt-tt-muted">${escapeHtml(ptT('ptChartExamMarkerDesc', 'Exam session marker (excluded from participation point averages).'))}</div>
                    `;
                }
                const absTag = pt.isAbsent ? `<span class="pt-tt-absent">${escapeHtml(ptT('ptColAbsent', 'Absent'))}</span>` : '';
                const rawNote = (pt.provGradeRaw != null && Math.abs(pt.provGrade - pt.provGradeRaw) > 0.001)
                    ? ` (Raw: ${pt.provGradeRaw.toFixed(2)})`
                    : '';
                const gradeRow = (pt.provGrade !== null)
                    ? `<div class="pt-tt-row"><span>${escapeHtml(ptT('ptBtnTrendGrade', 'Participation Grade'))}:</span><strong>${formatSummaryNumber(pt.provGrade)}${rawNote}${pt.classAvgGrade !== null ? ` (Class: ${pt.classAvgGrade.toFixed(1)})` : ''}</strong></div>`
                    : '';
                return `
                    <div class="pt-tt-head">${escapeHtml(formatFullDate(pt.date))} ${absTag}</div>
                    <div class="pt-tt-row"><span>${escapeHtml(ptT('ptLegendPicks', 'Picks'))}:</span><strong>${pt.picks}</strong></div>
                    <div class="pt-tt-row"><span style="color:#15803d;">${escapeHtml(ptT('ptLegendPluses', 'Positive'))}:</span><strong>+${pt.posPoints}</strong></div>
                    <div class="pt-tt-row"><span style="color:#b91c1c;">${escapeHtml(ptT('ptLegendMinuses', 'Negative'))}:</span><strong>-${pt.negPoints}</strong></div>
                    <div class="pt-tt-row"><span>${escapeHtml(ptT('ptColNet', 'Net'))}:</span><strong>${pt.net >= 0 ? '+' : ''}${pt.net} (Cum: ${pt.cumulativeNet >= 0 ? '+' : ''}${pt.cumulativeNet})</strong></div>
                    ${gradeRow}
                `;
            }
        };

        bindCanvasHover(canvas, 'studentChartTooltip', () => canvas._chartData, renderStudentChartCanvas);
    }

    function renderStudentChart(sessions, studentName) {
        _lastStudentSessions = Array.isArray(sessions) ? sessions : [];
        if (_lastStudentName !== studentName) {
            _selectedStudentExamIdx = 'all';
        }
        _lastStudentName = studentName;
        _lastStudentTimeline = buildStudentTimelinePoints(_lastStudentSessions, currentGroupId, studentName);
        const impact = computeExamImpact(_lastStudentTimeline, true, _selectedStudentExamIdx);
        renderExamImpactStrip('studentExamImpactBar', impact, true);
        renderStudentChartCanvas();
    }

    function setStudentChartType(type) {
        if (type === 'grade' && !hasGradingRulesForCurrentGroup()) return;
        studentChartMode = type;
        renderStudentChartCanvas();
    }

    function toggleStudentChartExams() {
        studentChartShowExams = !studentChartShowExams;
        renderStudentChartCanvas();
    }

    // ─── Overhauled Student Stats Profile ────────────────────────────────────────

    function renderStudentStatsProfile(opts) {
        const {
            container,
            studentName,
            groupId,
            overallData,
            gradeDetails,
            allSessionsInRange,
            rosterStudent
        } = opts;
        if (!container || !overallData) return;

        const total = overallData.sessions || 0;
        const attended = overallData.attendedSessions != null ? overallData.attendedSessions : Math.max(0, total - (overallData.absent || 0));
        const absent = overallData.absent || 0;
        const attendancePct = total > 0 ? Math.round((attended / total) * 100) : 0;
        const picks = overallData.picks || 0;
        const pickPct = attended > 0 ? Math.round((picks / attended) * 100) : 0;

        const pluses = overallData.pluses || 0;
        const minuses = overallData.minuses || 0;
        const teamPluses = overallData.teamPluses || 0;
        const teamMinuses = overallData.teamMinuses || 0;
        const badges = (overallData.badges || []).length;
        const badgePositive = overallData.badgePositive || 0;
        const badgeNegative = overallData.badgeNegative || 0;

        const totalPos = pluses + teamPluses + badgePositive;
        const totalNeg = minuses + teamMinuses + badgeNegative;
        const net = typeof getClassOverviewNet === 'function' ? getClassOverviewNet(overallData) : (totalPos - totalNeg);
        const netPerSession = attended > 0 ? (net / attended) : 0;

        // Class average & rank from classOverviewData
        let classAvgNet = null;
        let rankStr = '';
        if (Array.isArray(classOverviewData) && classOverviewData.length > 0) {
            const nets = classOverviewData.map(d => {
                const od = d.overall || d;
                return {
                    name: d.name,
                    net: typeof getClassOverviewNet === 'function' ? getClassOverviewNet(od) : 0
                };
            }).sort((a, b) => b.net - a.net);
            classAvgNet = nets.reduce((s, x) => s + x.net, 0) / nets.length;
            const rankIdx = nets.findIndex(x => x.name === studentName);
            if (rankIdx !== -1) {
                rankStr = `#${rankIdx + 1} / ${nets.length}`;
            }
        }

        // Trend direction
        const trendDir = (overallData.sessionNets && typeof computeTrend === 'function')
            ? computeTrend(overallData.sessionNets)
            : 'flat';
        const trendIcon = trendDir === 'up'
            ? '<img src="../assets/icons/arrow-up.svg" class="btn-icon" alt="" />'
            : trendDir === 'down'
                ? '<img src="../assets/icons/arrow-down.svg" class="btn-icon" alt="" />'
                : '<img src="../assets/icons/dots.svg" class="btn-icon" alt="" />';
        const trendLabel = trendDir === 'up'
            ? ptT('ptTrendUp', 'Rising')
            : trendDir === 'down'
                ? ptT('ptTrendDown', 'Declining')
                : ptT('ptTrendSteady', 'Steady');

        const displayName = (typeof getPtStudentDisplayName === 'function') ? getPtStudentDisplayName(studentName) : studentName;
        const groupName = (typeof groupDisplayName === 'function') ? groupDisplayName(groupId) : groupId;
        const ratioTotal = totalPos + totalNeg;
        const posSharePct = ratioTotal > 0 ? Math.round((totalPos / ratioTotal) * 100) : 50;

        // Provisional Grade Card
        let gradeCardHtml = '';
        const rulesConfig = getActiveRulesConfig();
        if (gradeDetails && typeof gradeDetails.grade === 'number' && rulesConfig) {
            const maxGrade = Number(rulesConfig.maxGrade) || 20;
            const fillPct = Math.max(0, Math.min(100, (gradeDetails.grade / maxGrade) * 100));
            const maxText = rulesConfig.scaleToMax ? ` / ${maxGrade}` : '';

            const rulesHtml = (gradeDetails.rules || []).map(rd => {
                const isMet = rd.rawPoints > (Number(rd.minPts) || 0);
                const rMax = Number(rd.maxPoints) || 1;
                const rPct = Math.max(0, Math.min(100, (rd.points / rMax) * 100));
                const iconSrc = isMet ? '../assets/icons/check.svg' : '../assets/icons/close.svg';
                const labelText = rd.valueLabel ? `${rd.name} [${rd.valueLabel}]` : rd.name;
                return `
                    <div class="pt-rule-progress-item ${isMet ? 'met' : 'unmet'}">
                        <div class="pt-rule-progress-top">
                            <span class="pt-rule-progress-name"><img src="${iconSrc}" class="btn-icon" alt="" /> ${escapeHtml(labelText)}</span>
                            <span class="pt-rule-progress-pts">${ptFmt(rd.points)} / ${ptFmt(rd.maxPoints)}</span>
                        </div>
                        <div class="pt-rule-progress-track">
                            <div class="pt-rule-progress-fill" style="width:${rPct}%;"></div>
                        </div>
                    </div>
                `;
            }).join('');

            gradeCardHtml = `
                <div class="pt-grade-card">
                    <div class="pt-grade-card-left">
                        <div class="pt-grade-card-label"><img src="../assets/icons/grade-sheet.svg" class="btn-icon" alt="" /> ${escapeHtml(ptT('ptProvisionalGradeTitle', 'Provisional Grade'))}</div>
                        <div class="pt-grade-card-value">${ptFmt(gradeDetails.grade)}<span class="pt-grade-max">${escapeHtml(maxText)}</span></div>
                        <div class="pt-grade-meter">
                            <div class="pt-grade-meter-fill" style="width:${fillPct}%;"></div>
                        </div>
                    </div>
                    <div class="pt-grade-card-right">
                        <div class="pt-grade-rules-title">${escapeHtml(ptT('ptAchievedRulesTitle', 'Objectives Breakdown'))}</div>
                        <div class="pt-rule-progress-grid">${rulesHtml}</div>
                    </div>
                </div>
            `;
        }

        // Exam Influence Card
        if (!_lastProfileOpts || _lastProfileOpts.studentName !== studentName || _lastProfileOpts.groupId !== groupId) {
            _selectedProfileExamIdx = 'all';
        }
        _lastProfileOpts = { allSessionsInRange, groupId, studentName };
        const stTimeline = buildStudentTimelinePoints(allSessionsInRange || [], groupId, studentName);
        const examImpact = computeExamImpact(stTimeline, true, _selectedProfileExamIdx);
        const examCardHtml = buildExamInfluenceCardHtml(examImpact);

        // Enrollment History Card (zero emojis)
        let enrollmentHtml = '';
        if (rosterStudent && Array.isArray(rosterStudent.enrollments) && rosterStudent.enrollments.length > 0) {
            const enrs = rosterStudent.enrollments;
            let cgPicks = 0, cgPluses = 0, cgMinuses = 0, cgBadges = 0, cgSessions = 0;
            DB_EXPORT.forEach(sess => {
                if (!sess.groups) return;
                Object.keys(sess.groups).forEach(gid => {
                    (sess.groups[gid] || []).forEach(st => {
                        if (st && st.name && st.name.toUpperCase() === studentName.toUpperCase()) {
                            cgSessions++;
                            if (st.isPicked) cgPicks++;
                            cgPluses += (st.pluses || 0) + (st.teamPluses || 0);
                            cgMinuses += (st.minuses || 0) + (st.teamMinuses || 0);
                            cgBadges += (st.badges || []).length;
                        }
                    });
                });
            });

            const pillsHtml = enrs.map(e => {
                const isCurrent = e.groupUuid === groupId;
                const yrSem = [e.year, e.semester ? 'S' + e.semester : '', e.level ? 'Lvl ' + e.level : ''].filter(Boolean).join(' ');
                return `<span class="pt-enr-pill ${isCurrent ? 'current' : ''}">${escapeHtml(e.groupName || e.groupUuid)}${yrSem ? ' (' + escapeHtml(yrSem) + ')' : ''}</span>`;
            }).join(' ');

            enrollmentHtml = `
                <div class="pt-enrollment-card">
                    <div class="pt-enrollment-head">
                        <span><img src="../assets/icons/history.svg" class="btn-icon" alt="" /> ${escapeHtml(ptT('ptEnrollmentHistory', 'Enrollment History'))} (${enrs.length})</span>
                        <span class="pt-enrollment-uuid">${escapeHtml(rosterStudent.uuid)}</span>
                    </div>
                    <div class="pt-enrollment-pills">${pillsHtml}</div>
                    <div class="pt-enrollment-totals">
                        <strong>${escapeHtml(ptT('ptAggregatedStats', 'All-Groups Total'))}:</strong>
                        <span><img src="../assets/icons/class-management.svg" class="btn-icon" alt="" /> <strong>${cgPicks}</strong> picks (${cgSessions} sessions)</span>
                        <span class="pt-pos-txt">+${cgPluses}</span>
                        <span class="pt-neg-txt">-${cgMinuses}</span>
                        <span><img src="../assets/icons/award.svg" class="btn-icon" alt="" /> <strong>${cgBadges}</strong> badges</span>
                    </div>
                </div>
            `;
        }

        const orderedStudents = (window.PtStudentNav && typeof PtStudentNav.getOrderedGroupStudents === 'function')
            ? PtStudentNav.getOrderedGroupStudents()
            : [];
        const studentPosIdx = orderedStudents.indexOf(studentName);
        const hasPrev = studentPosIdx > 0;
        const hasNext = studentPosIdx >= 0 && studentPosIdx < orderedStudents.length - 1;
        const posLabel = studentPosIdx >= 0 ? `${studentPosIdx + 1} / ${orderedStudents.length}` : '';

        container.innerHTML = `
            <div class="pt-student-profile-header">
                <div class="pt-student-profile-id">
                    <span class="pt-student-profile-name">${escapeHtml(displayName)}</span>
                    <span class="pt-student-group-pill">${escapeHtml(groupName)}</span>
                    ${rankStr ? `<span class="pt-student-rank-pill">${escapeHtml(ptT('ptRankLabel', 'Rank'))}: ${escapeHtml(rankStr)}</span>` : ''}
                </div>
                <div class="pt-student-nav-actions">
                    <button type="button" id="ptProfilePrevBtn" class="pt-profile-nav-btn" ${hasPrev ? '' : 'disabled'} title="${escapeHtml(ptT('ptPrevStudent', 'Previous student'))} (Alt+Left)">
                        <img src="../assets/icons/arrow-left.svg" class="btn-icon" alt="" />
                        <span>${escapeHtml(ptT('ptPrevShort', 'Prev'))}</span>
                    </button>
                    ${posLabel ? `<span class="pt-profile-pos-badge">${escapeHtml(posLabel)}</span>` : ''}
                    <button type="button" id="ptProfileNextBtn" class="pt-profile-nav-btn" ${hasNext ? '' : 'disabled'} title="${escapeHtml(ptT('ptNextStudent', 'Next student'))} (Alt+Right)">
                        <span>${escapeHtml(ptT('ptNextShort', 'Next'))}</span>
                        <img src="../assets/icons/arrow-right.svg" class="btn-icon" alt="" />
                    </button>
                    <button type="button" id="ptProfileEditBtn" class="pt-profile-nav-btn">
                        <img src="../assets/icons/edit.svg" class="btn-icon" alt="" />
                        <span>${escapeHtml(ptT('ptEditInteractions', 'Edit Interactions'))}</span>
                    </button>
                    <button type="button" id="ptProfileBackBtn" class="pt-profile-nav-btn">
                        <img src="../assets/icons/table.svg" class="btn-icon" alt="" />
                        <span>${escapeHtml(ptT('ptClassOverviewTitle', 'Class Overview'))}</span>
                    </button>
                </div>
                <div class="pt-student-profile-badges">
                    <span class="pt-student-meta-pill">${escapeHtml(ptT('ptAttendanceRateLabel', 'Attendance'))}: <strong>${attendancePct}%</strong> (${attended}/${total})</span>
                    <span class="pt-student-trend-pill trend-${trendDir}">${trendIcon} ${escapeHtml(trendLabel)}</span>
                </div>
            </div>

            <div class="pt-student-kpi-grid">
                <div class="pt-student-kpi-card kpi-net">
                    <div class="pt-kpi-top"><img src="../assets/icons/participation-tracker.svg" class="btn-icon" alt="" /> ${escapeHtml(ptT('ptStatsNetPoints', 'Net Points'))}</div>
                    <div class="pt-kpi-main ${net >= 0 ? 'pos' : 'neg'}">${net >= 0 ? '+' : ''}${net}</div>
                    <div class="pt-kpi-sub">${netPerSession >= 0 ? '+' : ''}${netPerSession.toFixed(2)}${escapeHtml(ptT('ptPerSession', '/session'))}${classAvgNet !== null ? ` • ${escapeHtml(ptT('ptClassAvgShort', 'Class'))}: ${classAvgNet >= 0 ? '+' : ''}${classAvgNet.toFixed(1)}` : ''}</div>
                </div>

                <div class="pt-student-kpi-card kpi-balance">
                    <div class="pt-kpi-top"><img src="../assets/icons/plus.svg" class="btn-icon" alt="" /> ${escapeHtml(ptT('ptPosVsNegLabel', 'Positive vs Negative'))}</div>
                    <div class="pt-kpi-main"><span class="pos">+${totalPos}</span> <span class="sep">/</span> <span class="neg">-${totalNeg}</span></div>
                    <div class="pt-ratio-bar" title="+${totalPos} / -${totalNeg}">
                        <div class="pt-ratio-pos" style="width:${posSharePct}%;"></div>
                    </div>
                    <div class="pt-kpi-sub">${escapeHtml(ptT('ptStatsTeamPts', 'Team'))}: +${teamPluses} / -${teamMinuses}</div>
                </div>

                <div class="pt-student-kpi-card kpi-picks">
                    <div class="pt-kpi-top"><img src="../assets/icons/dice.svg" class="btn-icon" alt="" /> ${escapeHtml(ptT('ptStatsTimesPicked', 'Times Picked'))}</div>
                    <div class="pt-kpi-main">${picks}</div>
                    <div class="pt-kpi-sub">${pickPct}% ${escapeHtml(ptT('ptOfAttendedSessions', 'of attended sessions'))}</div>
                </div>

                <div class="pt-student-kpi-card kpi-attendance">
                    <div class="pt-kpi-top"><img src="../assets/icons/user-check.svg" class="btn-icon" alt="" /> ${escapeHtml(ptT('ptStatsSessionsRecorded', 'Sessions'))}</div>
                    <div class="pt-kpi-main">${attended} / ${total}</div>
                    <div class="pt-kpi-sub">${absent} ${escapeHtml(ptT('ptStatsAbsent', 'Absent'))}</div>
                </div>

                <div class="pt-student-kpi-card kpi-badges">
                    <div class="pt-kpi-top"><img src="../assets/icons/award.svg" class="btn-icon" alt="" /> ${escapeHtml(ptT('ptStatsBadgesEarned', 'Badges'))}</div>
                    <div class="pt-kpi-main">${badges}</div>
                    <div class="pt-kpi-sub"><span class="pos">+${badgePositive}</span> / <span class="neg">-${badgeNegative}</span></div>
                </div>
            </div>

            ${gradeCardHtml}
            ${examCardHtml}
            ${enrollmentHtml}
        `;
    }

    // ─── Event Wiring & Resize Sync ──────────────────────────────────────────────

    document.addEventListener('DOMContentLoaded', () => {
        document.querySelectorAll('[data-class-chart-mode]').forEach(btn => {
            btn.addEventListener('click', () => setClassChartType(btn.dataset.classChartMode));
        });
        const classExamBtn = document.getElementById('btnClassChartExams');
        if (classExamBtn) classExamBtn.addEventListener('click', toggleClassChartExams);

        document.querySelectorAll('[data-student-chart-mode]').forEach(btn => {
            if (btn.hasAttribute('data-ptev-23') || btn.hasAttribute('data-ptev-24')) return;
            btn.addEventListener('click', () => setStudentChartType(btn.dataset.studentChartMode));
        });
        const studentExamBtn = document.getElementById('btnStudentChartExams');
        if (studentExamBtn) studentExamBtn.addEventListener('click', toggleStudentChartExams);

        const classImpactBar = document.getElementById('classExamImpactBar');
        if (classImpactBar) {
            classImpactBar.addEventListener('click', (e) => {
                const pill = e.target.closest('.pt-exam-sel-pill[data-exam-sel]');
                if (!pill) return;
                const val = pill.dataset.examSel;
                _selectedClassExamIdx = val === 'all' ? 'all' : Number(val);
                const impact = computeExamImpact(_lastClassTimeline, false, _selectedClassExamIdx);
                renderExamImpactStrip('classExamImpactBar', impact, false);
            });
        }

        const studentImpactBar = document.getElementById('studentExamImpactBar');
        if (studentImpactBar) {
            studentImpactBar.addEventListener('click', (e) => {
                const pill = e.target.closest('.pt-exam-sel-pill[data-exam-sel]');
                if (!pill) return;
                const val = pill.dataset.examSel;
                _selectedStudentExamIdx = val === 'all' ? 'all' : Number(val);
                const impact = computeExamImpact(_lastStudentTimeline, true, _selectedStudentExamIdx);
                renderExamImpactStrip('studentExamImpactBar', impact, true);
            });
        }

        const detailStatsEl = document.getElementById('studentDetailStats');
        if (detailStatsEl) {
            detailStatsEl.addEventListener('click', (e) => {
                const pill = e.target.closest('.pt-exam-sel-pill[data-exam-sel]');
                if (!pill || !_lastProfileOpts) return;
                const val = pill.dataset.examSel;
                _selectedProfileExamIdx = val === 'all' ? 'all' : Number(val);
                const stTimeline = buildStudentTimelinePoints(
                    _lastProfileOpts.allSessionsInRange || [],
                    _lastProfileOpts.groupId,
                    _lastProfileOpts.studentName
                );
                const impact = computeExamImpact(stTimeline, true, _selectedProfileExamIdx);
                const existingCard = detailStatsEl.querySelector('.pt-exam-influence-card');
                if (existingCard) {
                    const tmp = document.createElement('div');
                    tmp.innerHTML = buildExamInfluenceCardHtml(impact);
                    const nextCard = tmp.firstElementChild;
                    if (nextCard) existingCard.replaceWith(nextCard);
                }
            });
        }

        let resizeRaf = null;
        window.addEventListener('resize', () => {
            if (resizeRaf) return;
            resizeRaf = requestAnimationFrame(() => {
                resizeRaf = null;
                if (_lastClassTimeline.length) renderClassChartCanvas();
                if (_lastStudentName && _lastStudentTimeline.length) renderStudentChartCanvas();
            });
        });
    });

    // Export globals expected by other modules
    window.renderChart = renderChart;
    window.renderStudentChart = renderStudentChart;
    window.setStudentChartType = setStudentChartType;
    window.setClassChartType = setClassChartType;
    window.toggleClassChartExams = toggleClassChartExams;
    window.toggleStudentChartExams = toggleStudentChartExams;
    window.renderStudentStatsProfile = renderStudentStatsProfile;
})();
