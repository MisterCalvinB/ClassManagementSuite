// Participation Tracker — Overhauled Class Comparison Workspace
(function () {
    'use strict';

    let compareMetric = 'netPerSt'; // 'netPerSt' | 'posNegPerSt' | 'picksPerSess' | 'attendanceRate' | 'avgGrade'
    let compareSortCol = 'netPerSessionPerStudent';
    let compareSortDir = -1; // -1 desc, 1 asc
    let _lastRows = [];
    let _chartBars = [];
    let _hoveredBarIdx = -1;

    function cmpT(key, fallback) {
        if (typeof t === 'function') {
            const val = t(key);
            if (val && val !== key) return val;
        }
        return fallback;
    }

    function getGroupMeta(groupId) {
        if (typeof CLASS_GROUPS_META !== 'undefined' && CLASS_GROUPS_META && CLASS_GROUPS_META[groupId]) {
            return CLASS_GROUPS_META[groupId];
        }
        return null;
    }

    function computeGroupComparisonRow(groupId, dateFrom, dateTo) {
        const base = (typeof getGroupSummary === 'function')
            ? getGroupSummary(groupId, dateFrom, dateTo)
            : { groupId, sessions: 0, students: 0, picks: 0, positive: 0, negative: 0, badgePositive: 0, badgeNegative: 0, badges: 0, net: 0 };

        const allSessions = (typeof filterSessionsByDateAndGroup === 'function')
            ? filterSessionsByDateAndGroup(groupId, dateFrom, dateTo)
            : [];
        const partSessions = allSessions.filter(s => (typeof isSessionIncludedInStats === 'function') ? isSessionIncludedInStats(s, groupId) : !isExamSession(s, groupId));

        let totalEntries = 0;
        let presentEntries = 0;
        const studentMap = {};

        partSessions.forEach(sess => {
            const list = (sess.groups && sess.groups[groupId]) || [];
            list.forEach(st => {
                if (!st || !st.name) return;
                totalEntries++;
                if (!st.isAbsent) presentEntries++;

                if (!studentMap[st.name]) {
                    studentMap[st.name] = {
                        name: st.name,
                        sessions: 0,
                        attendedSessions: 0,
                        absent: 0,
                        picks: 0,
                        pluses: 0,
                        minuses: 0,
                        teamPluses: 0,
                        teamMinuses: 0,
                        badgePositive: 0,
                        badgeNegative: 0,
                        badges: [],
                        sessionNets: []
                    };
                }
                const rec = studentMap[st.name];
                rec.sessions++;
                if (st.isAbsent) {
                    rec.absent++;
                } else {
                    rec.attendedSessions++;
                }
                if (st.isPicked) rec.picks++;
                rec.pluses += st.pluses || 0;
                rec.minuses += st.minuses || 0;
                rec.teamPluses += st.teamPluses || 0;
                rec.teamMinuses += st.teamMinuses || 0;
                const bs = (typeof countBadgeSentiment === 'function') ? countBadgeSentiment(st.badges || []) : { positive: 0, negative: 0 };
                rec.badgePositive += bs.positive;
                rec.badgeNegative += bs.negative;
                if (Array.isArray(st.badges)) rec.badges.push(...st.badges);
                rec.sessionNets.push((st.pluses || 0) + (st.teamPluses || 0) + bs.positive - (st.minuses || 0) - (st.teamMinuses || 0) - bs.negative);
            });
        });

        const attendanceRate = totalEntries > 0 ? (presentEntries / totalEntries) * 100 : 0;

        // Average provisional grade if grading rules exist for this group
        let avgGrade = null;
        if (typeof window.CMS_PARTICIPATION_RULES === 'object' && window.CMS_PARTICIPATION_RULES && typeof calculateStudentProvisionalGrade === 'function') {
            const rulesCfg = window.CMS_PARTICIPATION_RULES[groupId] || window.CMS_PARTICIPATION_RULES['_default'];
            if (rulesCfg && Array.isArray(rulesCfg.rules) && rulesCfg.rules.length > 0) {
                const grades = Object.values(studentMap)
                    .map(st => calculateStudentProvisionalGrade(st, rulesCfg))
                    .filter(g => typeof g === 'number' && !Number.isNaN(g));
                if (grades.length > 0) {
                    avgGrade = grades.reduce((a, b) => a + b, 0) / grades.length;
                }
            }
        }

        const sessionDivisor = base.sessions || 1;
        const sessionStudentDivisor = ((base.sessions || 0) * (base.students || 0)) || 1;
        const meta = getGroupMeta(groupId);
        const groupName = (typeof groupDisplayName === 'function') ? groupDisplayName(groupId) : groupId;

        return {
            ...base,
            groupName,
            meta,
            examCount: allSessions.length - partSessions.length,
            attendanceRate,
            avgGrade,
            picksPerSession: base.picks / sessionDivisor,
            posPerSession: base.positive / sessionDivisor,
            posPerSessionPerStudent: base.positive / sessionStudentDivisor,
            negPerSession: base.negative / sessionDivisor,
            negPerSessionPerStudent: base.negative / sessionStudentDivisor,
            badgesPerSessionPerStudent: base.badges / sessionStudentDivisor,
            netPerSession: base.net / sessionDivisor,
            netPerSessionPerStudent: base.net / sessionStudentDivisor
        };
    }

    function renderCompareHighlights(rows) {
        const container = document.getElementById('ptCompareHighlights');
        if (!container) return;
        if (!rows || !rows.length) {
            container.innerHTML = '';
            return;
        }

        const bestNet = [...rows].sort((a, b) => b.netPerSessionPerStudent - a.netPerSessionPerStudent)[0];
        const bestAtt = [...rows].sort((a, b) => b.attendanceRate - a.attendanceRate)[0];
        const bestPicks = [...rows].sort((a, b) => b.picksPerSession - a.picksPerSession)[0];
        const gradedRows = rows.filter(r => typeof r.avgGrade === 'number');
        const bestGrade = gradedRows.length ? [...gradedRows].sort((a, b) => b.avgGrade - a.avgGrade)[0] : null;

        const cardHtml = (cls, label, groupName, valText) => `
            <div class="pt-compare-hl-card ${cls}">
                <span class="pt-compare-hl-lbl">${escapeHtml(label)}</span>
                <span class="pt-compare-hl-group" title="${escapeHtml(groupName)}">${escapeHtml(groupName)}</span>
                <span class="pt-compare-hl-val">${escapeHtml(valText)}</span>
            </div>
        `;

        container.innerHTML = [
            cardHtml(
                'hl-net',
                cmpT('ptCmpHlTopNet', 'Top Engagement (Net/s/st)'),
                bestNet.groupName,
                `${bestNet.netPerSessionPerStudent >= 0 ? '+' : ''}${bestNet.netPerSessionPerStudent.toFixed(2)}`
            ),
            cardHtml(
                'hl-att',
                cmpT('ptCmpHlTopAtt', 'Highest Attendance'),
                bestAtt.groupName,
                `${bestAtt.attendanceRate.toFixed(1)}%`
            ),
            cardHtml(
                'hl-picks',
                cmpT('ptCmpHlTopPicks', 'Most Active Calling (Pick/s)'),
                bestPicks.groupName,
                `${bestPicks.picksPerSession.toFixed(2)} / sess`
            ),
            bestGrade ? cardHtml(
                'hl-grade',
                cmpT('ptCmpHlTopGrade', 'Highest Avg Grade'),
                bestGrade.groupName,
                bestGrade.avgGrade.toFixed(1)
            ) : ''
        ].join('');
    }

    function renderCompareChart(rows) {
        const canvas = document.getElementById('ptCompareChart');
        const wrap = document.getElementById('ptCompareCanvasWrap');
        if (!canvas || !wrap) return;

        // Disable Avg Grade button if no group has grades
        const hasAnyGrade = rows.some(r => typeof r.avgGrade === 'number');
        document.querySelectorAll('#ptCompareMetricGroup [data-cmp-metric]').forEach(btn => {
            if (btn.dataset.cmpMetric === 'avgGrade') {
                btn.disabled = !hasAnyGrade;
                btn.style.opacity = hasAnyGrade ? '1' : '0.45';
            }
            btn.classList.toggle('active', btn.dataset.cmpMetric === compareMetric);
        });
        if (compareMetric === 'avgGrade' && !hasAnyGrade) {
            compareMetric = 'netPerSt';
            document.querySelectorAll('#ptCompareMetricGroup [data-cmp-metric]').forEach(btn => {
                btn.classList.toggle('active', btn.dataset.cmpMetric === compareMetric);
            });
        }

        const rowH = 38;
        const pad = { top: 14, right: 64, bottom: 26, left: 150 };
        const cssW = Math.max(360, wrap.clientWidth || 640);
        const cssH = Math.max(160, pad.top + pad.bottom + rows.length * rowH);

        const dpr = window.devicePixelRatio || 1;
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
        canvas.style.width = cssW + 'px';
        canvas.style.height = cssH + 'px';

        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, cssW, cssH);

        const chartW = Math.max(120, cssW - pad.left - pad.right);
        const chartH = rows.length * rowH;

        let minVal = 0;
        let maxVal = 1;
        if (compareMetric === 'netPerSt') {
            const vals = rows.map(r => r.netPerSessionPerStudent);
            minVal = Math.min(0, ...vals);
            maxVal = Math.max(0.1, ...vals);
        } else if (compareMetric === 'posNegPerSt') {
            minVal = 0;
            maxVal = Math.max(0.1, ...rows.map(r => Math.max(r.posPerSessionPerStudent, r.negPerSessionPerStudent)));
        } else if (compareMetric === 'picksPerSess') {
            minVal = 0;
            maxVal = Math.max(1, ...rows.map(r => r.picksPerSession));
        } else if (compareMetric === 'attendanceRate') {
            minVal = 0;
            maxVal = 100;
        } else if (compareMetric === 'avgGrade') {
            minVal = 0;
            maxVal = Math.max(10, ...rows.map(r => r.avgGrade || 0));
        }

        const span = (maxVal - minVal) || 1;
        const xFor = (v) => pad.left + ((v - minVal) / span) * chartW;
        const zeroX = xFor(0);

        // Grid lines
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1;
        ctx.font = '600 10.5px Lexend, sans-serif';
        ctx.fillStyle = '#64748b';
        ctx.textAlign = 'center';
        const ticks = 4;
        for (let tIdx = 0; tIdx <= ticks; tIdx++) {
            const v = minVal + (span * tIdx) / ticks;
            const gx = xFor(v);
            ctx.beginPath();
            ctx.moveTo(gx, pad.top);
            ctx.lineTo(gx, pad.top + chartH);
            ctx.stroke();
            const lbl = compareMetric === 'attendanceRate' ? `${Math.round(v)}%` : v.toFixed(1);
            ctx.fillText(lbl, gx, pad.top + chartH + 16);
        }

        // Zero axis line
        if (minVal < 0) {
            ctx.strokeStyle = '#333333';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.moveTo(zeroX, pad.top);
            ctx.lineTo(zeroX, pad.top + chartH);
            ctx.stroke();
        }

        _chartBars = [];
        rows.forEach((r, i) => {
            const y = pad.top + i * rowH;
            const isHovered = i === _hoveredBarIdx;

            if (isHovered) {
                ctx.fillStyle = 'rgba(226, 201, 110, 0.22)';
                ctx.fillRect(0, y, cssW, rowH);
            }

            // Group label on left
            ctx.fillStyle = '#111111';
            ctx.font = isHovered ? '800 12px Lexend, sans-serif' : '700 11.5px Lexend, sans-serif';
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';
            const label = r.groupName.length > 18 ? r.groupName.slice(0, 17) + '…' : r.groupName;
            ctx.fillText(label, pad.left - 10, y + rowH / 2);

            if (compareMetric === 'posNegPerSt') {
                const posW = Math.max(2, xFor(r.posPerSessionPerStudent) - zeroX);
                const negW = Math.max(2, xFor(r.negPerSessionPerStudent) - zeroX);
                const bh = 11;
                ctx.fillStyle = '#6abf8e';
                ctx.strokeStyle = '#333333';
                ctx.lineWidth = 1.5;
                ctx.fillRect(zeroX, y + 7, posW, bh);
                ctx.strokeRect(zeroX, y + 7, posW, bh);

                ctx.fillStyle = '#c96b6b';
                ctx.fillRect(zeroX, y + 20, negW, bh);
                ctx.strokeRect(zeroX, y + 20, negW, bh);

                ctx.fillStyle = '#222222';
                ctx.font = '700 10.5px Lexend, sans-serif';
                ctx.textAlign = 'left';
                ctx.fillText(`+${r.posPerSessionPerStudent.toFixed(2)} / -${r.negPerSessionPerStudent.toFixed(2)}`, Math.max(zeroX + posW, zeroX + negW) + 6, y + rowH / 2);
            } else {
                const val = compareMetric === 'netPerSt' ? r.netPerSessionPerStudent
                    : compareMetric === 'picksPerSess' ? r.picksPerSession
                    : compareMetric === 'attendanceRate' ? r.attendanceRate
                    : (r.avgGrade || 0);
                const valX = xFor(val);
                const bx = Math.min(zeroX, valX);
                const bw = Math.max(2, Math.abs(valX - zeroX));
                const bh = 20;
                const by = y + (rowH - bh) / 2;

                ctx.fillStyle = compareMetric === 'netPerSt'
                    ? (val >= 0 ? '#6abf8e' : '#c96b6b')
                    : compareMetric === 'attendanceRate' ? '#5b8fcc'
                    : compareMetric === 'picksPerSess' ? '#e2c96e'
                    : '#8b7cc2';
                ctx.strokeStyle = '#333333';
                ctx.lineWidth = 1.8;
                ctx.fillRect(bx, by, bw, bh);
                ctx.strokeRect(bx, by, bw, bh);

                ctx.fillStyle = '#111111';
                ctx.font = '800 11px Lexend, sans-serif';
                ctx.textAlign = val >= 0 ? 'left' : 'right';
                const valLabel = compareMetric === 'attendanceRate'
                    ? `${val.toFixed(1)}%`
                    : compareMetric === 'avgGrade'
                        ? (r.avgGrade !== null ? val.toFixed(1) : '—')
                        : `${val >= 0 && compareMetric === 'netPerSt' ? '+' : ''}${val.toFixed(2)}`;
                ctx.fillText(valLabel, val >= 0 ? valX + 6 : valX - 6, y + rowH / 2);
            }

            _chartBars.push({ row: r, y, h: rowH });
        });
    }

    function renderCompareTable(rows) {
        const body = document.getElementById('compareSummaryBody');
        const foot = document.getElementById('compareSummaryFoot');
        if (!body || !foot) return;

        // Sort header indicators
        document.querySelectorAll('#compareSummaryTable thead th[data-cmp-sort]').forEach(th => {
            th.classList.remove('sort-asc', 'sort-desc');
            if (th.dataset.cmpSort === compareSortCol) {
                th.classList.add(compareSortDir === 1 ? 'sort-asc' : 'sort-desc');
            }
        });

        const sorted = [...rows].sort((a, b) => {
            const av = a[compareSortCol] ?? -999999;
            const bv = b[compareSortCol] ?? -999999;
            if (typeof av === 'string' && typeof bv === 'string') {
                return av.localeCompare(bv) * compareSortDir;
            }
            return ((Number(av) || 0) - (Number(bv) || 0)) * compareSortDir;
        });

        const maxAbsNetSt = Math.max(0.01, ...rows.map(r => Math.abs(r.netPerSessionPerStudent)));
        const bestNetId = [...rows].sort((a, b) => b.netPerSessionPerStudent - a.netPerSessionPerStudent)[0]?.groupId;
        const bestAttId = [...rows].sort((a, b) => b.attendanceRate - a.attendanceRate)[0]?.groupId;

        body.innerHTML = sorted.map(row => {
            const netBarPct = Math.min(100, Math.round((Math.abs(row.netPerSessionPerStudent) / maxAbsNetSt) * 100));
            const attBarPct = Math.max(0, Math.min(100, Math.round(row.attendanceRate)));
            const metaParts = [];
            if (row.meta && row.meta.year) metaParts.push(row.meta.year);
            if (row.meta && row.meta.semester) metaParts.push('S' + row.meta.semester);
            if (row.meta && row.meta.level) metaParts.push(row.meta.level);
            if (row.examCount > 0) metaParts.push(`${row.examCount} exam(s)`);
            const metaSub = metaParts.length ? `<span class="pt-cmp-meta-sub">${escapeHtml(metaParts.join(' · '))}</span>` : '';

            return `
                <tr>
                    <td>
                        <button type="button" class="pt-cmp-group-link" data-cmp-switch-group="${escapeHtml(row.groupId)}">${escapeHtml(row.groupName)}</button>
                        ${metaSub}
                    </td>
                    <td>${row.sessions}</td>
                    <td>${row.students}</td>
                    <td>
                        <div class="pt-cmp-bar-wrap">
                            <span>${row.attendanceRate.toFixed(1)}%${rows.length > 1 && row.groupId === bestAttId ? '<span class="pt-cmp-best-pill">TOP</span>' : ''}</span>
                            <div class="pt-cmp-bar-track"><div class="pt-cmp-bar-fill" style="width:${attBarPct}%;background:#5b8fcc;"></div></div>
                        </div>
                    </td>
                    <td>${row.picks}</td>
                    <td>${row.picksPerSession.toFixed(2)}</td>
                    <td style="color:#2ca02c; font-weight:600;">${row.positive}</td>
                    <td style="color:#2ca02c; font-weight:600;">${row.posPerSession.toFixed(2)}</td>
                    <td style="color:#2ca02c; font-weight:600;">${row.posPerSessionPerStudent.toFixed(2)}</td>
                    <td style="color:#d62728; font-weight:600;">${row.negative}</td>
                    <td style="color:#d62728; font-weight:600;">${row.negPerSession.toFixed(2)}</td>
                    <td style="color:#d62728; font-weight:600;">${row.negPerSessionPerStudent.toFixed(2)}</td>
                    <td style="color:#2ca02c; font-weight:600;">${formatSummaryNumber(row.badgePositive)}</td>
                    <td style="color:#d62728; font-weight:600;">${formatSummaryNumber(row.badgeNegative)}</td>
                    <td>${row.badges}</td>
                    <td>${row.badgesPerSessionPerStudent.toFixed(2)}</td>
                    <td style="color:${row.net >= 0 ? '#2ca02c' : '#d62728'}; font-weight:700;">${row.net >= 0 ? '+' : ''}${formatSummaryNumber(row.net)}</td>
                    <td style="color:${row.netPerSession >= 0 ? '#2ca02c' : '#d62728'}; font-weight:700;">${row.netPerSession >= 0 ? '+' : ''}${row.netPerSession.toFixed(2)}</td>
                    <td style="color:${row.netPerSessionPerStudent >= 0 ? '#2ca02c' : '#d62728'}; font-weight:700;">
                        <div class="pt-cmp-bar-wrap">
                            <span>${row.netPerSessionPerStudent >= 0 ? '+' : ''}${row.netPerSessionPerStudent.toFixed(2)}${rows.length > 1 && row.groupId === bestNetId ? '<span class="pt-cmp-best-pill">TOP</span>' : ''}</span>
                            <div class="pt-cmp-bar-track"><div class="pt-cmp-bar-fill" style="width:${netBarPct}%;background:${row.netPerSessionPerStudent >= 0 ? '#6abf8e' : '#c96b6b'};"></div></div>
                        </div>
                    </td>
                    <td style="font-weight:700;">${typeof row.avgGrade === 'number' ? row.avgGrade.toFixed(1) : '—'}</td>
                </tr>
            `;
        }).join('');

        const totals = rows.reduce((acc, r) => {
            acc.sessions += r.sessions;
            acc.students += r.students;
            acc.picks += r.picks;
            acc.positive += r.positive;
            acc.negative += r.negative;
            acc.badgePositive += r.badgePositive;
            acc.badgeNegative += r.badgeNegative;
            acc.badges += r.badges;
            acc.net += r.net;
            return acc;
        }, { sessions: 0, students: 0, picks: 0, positive: 0, negative: 0, badgePositive: 0, badgeNegative: 0, badges: 0, net: 0 });

        const n = rows.length || 1;
        const meanAtt = rows.reduce((s, r) => s + r.attendanceRate, 0) / n;
        const gradedRows = rows.filter(r => typeof r.avgGrade === 'number');
        const meanGrade = gradedRows.length ? gradedRows.reduce((s, r) => s + r.avgGrade, 0) / gradedRows.length : null;
        const meanNetSt = rows.reduce((s, r) => s + r.netPerSessionPerStudent, 0) / n;

        foot.innerHTML = `
            <tr class="compare-totals-row">
                <td><strong>${cmpT('ptCmpSumTotals', 'Total')}</strong></td>
                <td>${totals.sessions}</td>
                <td>${totals.students}</td>
                <td>—</td>
                <td>${totals.picks}</td>
                <td>—</td>
                <td style="color:#2ca02c;">${totals.positive}</td>
                <td>—</td>
                <td>—</td>
                <td style="color:#d62728;">${totals.negative}</td>
                <td>—</td>
                <td>—</td>
                <td style="color:#2ca02c;">${formatSummaryNumber(totals.badgePositive)}</td>
                <td style="color:#d62728;">${formatSummaryNumber(totals.badgeNegative)}</td>
                <td>${totals.badges}</td>
                <td>—</td>
                <td style="color:${totals.net >= 0 ? '#2ca02c' : '#d62728'};">${totals.net >= 0 ? '+' : ''}${formatSummaryNumber(totals.net)}</td>
                <td>—</td>
                <td>—</td>
                <td>—</td>
            </tr>
            <tr class="compare-mean-row">
                <td><strong>${cmpT('ptCmpOverallMean', 'Mean')}</strong></td>
                <td>${(totals.sessions / n).toFixed(2)}</td>
                <td>${(totals.students / n).toFixed(2)}</td>
                <td>${meanAtt.toFixed(1)}%</td>
                <td>${(totals.picks / n).toFixed(2)}</td>
                <td>${(rows.reduce((s, r) => s + r.picksPerSession, 0) / n).toFixed(2)}</td>
                <td style="color:#2ca02c;">${(totals.positive / n).toFixed(2)}</td>
                <td style="color:#2ca02c;">${(rows.reduce((s, r) => s + r.posPerSession, 0) / n).toFixed(2)}</td>
                <td style="color:#2ca02c;">${(rows.reduce((s, r) => s + r.posPerSessionPerStudent, 0) / n).toFixed(2)}</td>
                <td style="color:#d62728;">${(totals.negative / n).toFixed(2)}</td>
                <td style="color:#d62728;">${(rows.reduce((s, r) => s + r.negPerSession, 0) / n).toFixed(2)}</td>
                <td style="color:#d62728;">${(rows.reduce((s, r) => s + r.negPerSessionPerStudent, 0) / n).toFixed(2)}</td>
                <td style="color:#2ca02c;">${(totals.badgePositive / n).toFixed(2)}</td>
                <td style="color:#d62728;">${(totals.badgeNegative / n).toFixed(2)}</td>
                <td>${(totals.badges / n).toFixed(2)}</td>
                <td>${(rows.reduce((s, r) => s + r.badgesPerSessionPerStudent, 0) / n).toFixed(2)}</td>
                <td style="color:${(totals.net / n) >= 0 ? '#2ca02c' : '#d62728'};">${(totals.net / n) >= 0 ? '+' : ''}${(totals.net / n).toFixed(2)}</td>
                <td style="color:${(rows.reduce((s, r) => s + r.netPerSession, 0) / n) >= 0 ? '#2ca02c' : '#d62728'};">${(rows.reduce((s, r) => s + r.netPerSession, 0) / n) >= 0 ? '+' : ''}${(rows.reduce((s, r) => s + r.netPerSession, 0) / n).toFixed(2)}</td>
                <td style="color:${meanNetSt >= 0 ? '#2ca02c' : '#d62728'};">${meanNetSt >= 0 ? '+' : ''}${meanNetSt.toFixed(2)}</td>
                <td>${meanGrade !== null ? meanGrade.toFixed(1) : '—'}</td>
            </tr>
        `;
    }

    function renderOverhauledCompare() {
        const section = document.getElementById('compareSummarySection');
        const metaEl = document.getElementById('compareSummaryMeta');
        const emptyEl = document.getElementById('ptCompareEmptyState');
        const contentWrap = document.getElementById('ptCompareContentWrap');
        if (!section || !metaEl) return;

        const available = new Set(typeof extractGroupsFromData === 'function' ? extractGroupsFromData() : []);
        if (typeof compareGroupIds !== 'undefined' && Array.isArray(compareGroupIds)) {
            compareGroupIds = compareGroupIds.filter(gid => available.has(gid));
        }

        const ids = (typeof compareGroupIds !== 'undefined' && Array.isArray(compareGroupIds)) ? compareGroupIds : [];

        if (!ids.length) {
            _lastRows = [];
            section.classList.remove('hidden');
            if (emptyEl) emptyEl.classList.remove('hidden');
            if (contentWrap) contentWrap.classList.add('hidden');
            metaEl.textContent = '';
            return;
        }

        section.classList.remove('hidden');
        if (emptyEl) emptyEl.classList.add('hidden');
        if (contentWrap) contentWrap.classList.remove('hidden');

        const dateRange = (typeof getDateRange === 'function') ? getDateRange() : { from: '', to: '' };
        _lastRows = ids.map(gid => computeGroupComparisonRow(gid, dateRange.from, dateRange.to));

        const fromText = dateRange.from || 'start';
        const toText = dateRange.to || 'today';
        metaEl.textContent = `${_lastRows.length} class(es) · ${fromText} → ${toText}`;

        renderCompareHighlights(_lastRows);
        renderCompareChart(_lastRows);
        renderCompareTable(_lastRows);
    }

    function selectAllActiveForCompare() {
        const groups = (typeof extractGroupsFromData === 'function') ? extractGroupsFromData() : [];
        const active = groups.filter(gid => !(typeof isGroupArchived === 'function' && isGroupArchived(gid)));
        if (typeof compareGroupIds !== 'undefined') {
            compareGroupIds = active.length ? active : groups;
        }
        renderOverhauledCompare();
    }

    function bindCompareEvents() {
        // Metric switcher pills
        const metricGroup = document.getElementById('ptCompareMetricGroup');
        if (metricGroup) {
            metricGroup.addEventListener('click', (e) => {
                const btn = e.target.closest('[data-cmp-metric]');
                if (!btn || btn.disabled) return;
                compareMetric = btn.dataset.cmpMetric;
                renderCompareChart(_lastRows);
            });
        }

        // Table sorting & click-to-switch group
        const table = document.getElementById('compareSummaryTable');
        if (table) {
            table.addEventListener('click', (e) => {
                const th = e.target.closest('thead th[data-cmp-sort]');
                if (th) {
                    const col = th.dataset.cmpSort;
                    if (compareSortCol === col) {
                        compareSortDir *= -1;
                    } else {
                        compareSortCol = col;
                        compareSortDir = col === 'groupName' ? 1 : -1;
                    }
                    renderCompareTable(_lastRows);
                    return;
                }
                const link = e.target.closest('[data-cmp-switch-group]');
                if (link) {
                    const gid = link.dataset.cmpSwitchGroup;
                    if (gid && typeof selectGroup === 'function') {
                        selectGroup(gid);
                        if (window.PtStudentNav && PtStudentNav.getViewMode() === 'compare') {
                            PtStudentNav.setPtViewMode('students');
                        }
                    }
                }
            });
        }

        // Header & empty-state buttons
        const editBtn = document.getElementById('ptCompareEditBtn');
        if (editBtn) editBtn.addEventListener('click', () => { if (typeof openCompareGroupsModal === 'function') openCompareGroupsModal(); });

        const emptyPickBtn = document.getElementById('ptCompareEmptyPickBtn');
        if (emptyPickBtn) emptyPickBtn.addEventListener('click', () => { if (typeof openCompareGroupsModal === 'function') openCompareGroupsModal(); });

        const allActiveBtn = document.getElementById('ptCompareSelectActiveBtn');
        if (allActiveBtn) allActiveBtn.addEventListener('click', selectAllActiveForCompare);

        const emptyAllBtn = document.getElementById('ptCompareEmptyAllActiveBtn');
        if (emptyAllBtn) emptyAllBtn.addEventListener('click', selectAllActiveForCompare);

        // Hover tooltip on comparison chart (rAF-throttled)
        const canvas = document.getElementById('ptCompareChart');
        const tooltip = document.getElementById('ptCompareTooltip');
        if (canvas && tooltip) {
            let rafId = null;
            canvas.addEventListener('mousemove', (e) => {
                if (rafId) return;
                rafId = requestAnimationFrame(() => {
                    rafId = null;
                    const rect = canvas.getBoundingClientRect();
                    const mx = e.clientX - rect.left;
                    const my = e.clientY - rect.top;
                    const hitIdx = _chartBars.findIndex(b => my >= b.y && my <= b.y + b.h);
                    if (hitIdx !== _hoveredBarIdx) {
                        _hoveredBarIdx = hitIdx;
                        renderCompareChart(_lastRows);
                    }
                    if (hitIdx === -1) {
                        tooltip.classList.add('hidden');
                        return;
                    }
                    const r = _chartBars[hitIdx].row;
                    tooltip.innerHTML = `
                        <div style="font-weight:900;margin-bottom:4px;">${escapeHtml(r.groupName)}</div>
                        <div>${r.sessions} sess · ${r.students} students · ${r.attendanceRate.toFixed(1)}% att.</div>
                        <div>Net/s/st: <strong>${r.netPerSessionPerStudent >= 0 ? '+' : ''}${r.netPerSessionPerStudent.toFixed(2)}</strong> · Pick/s: <strong>${r.picksPerSession.toFixed(2)}</strong></div>
                    `;
                    tooltip.classList.remove('hidden');
                    const left = Math.min(rect.width - 210, Math.max(8, mx + 12));
                    const top = Math.max(8, my - 40);
                    tooltip.style.left = left + 'px';
                    tooltip.style.top = top + 'px';
                });
            });
            canvas.addEventListener('mouseleave', () => {
                _hoveredBarIdx = -1;
                tooltip.classList.add('hidden');
                renderCompareChart(_lastRows);
            });
        }

        // Resize sync
        let resizeRaf = null;
        window.addEventListener('resize', () => {
            if (resizeRaf) return;
            resizeRaf = requestAnimationFrame(() => {
                resizeRaf = null;
                if (_lastRows.length) renderCompareChart(_lastRows);
            });
        });
    }

    function openCompareModal() {
        const modal = document.getElementById('ptCompareModal');
        if (!modal) return;
        modal.classList.add('active');
        if (typeof compareGroupIds !== 'undefined' && Array.isArray(compareGroupIds) && compareGroupIds.length === 0) {
            selectAllActiveForCompare();
        } else {
            renderOverhauledCompare();
        }
        requestAnimationFrame(() => {
            if (_lastRows.length) renderCompareChart(_lastRows);
        });
    }

    function closeCompareModal() {
        const modal = document.getElementById('ptCompareModal');
        if (modal) modal.classList.remove('active');
    }

    document.addEventListener('DOMContentLoaded', bindCompareEvents);

    window.PtCompare = {
        render: renderOverhauledCompare,
        selectAllActive: selectAllActiveForCompare,
        openModal: openCompareModal,
        closeModal: closeCompareModal,
        redrawChart: () => { if (_lastRows.length) renderCompareChart(_lastRows); }
    };
})();
