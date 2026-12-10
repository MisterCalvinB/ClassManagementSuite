// Participation Tracker — Per-Tag Session Rules (Multipliers & Inclusion)
(function (global) {
    'use strict';

    function _t(key, fallback) {
        try {
            if (typeof global.t === 'function') {
                const v = global.t(key);
                if (v && v !== key) return v;
            }
            if (global.i18n && typeof global.i18n.t === 'function') {
                const v = global.i18n.t(key);
                if (v && v !== key) return v;
            }
        } catch (_) {}
        return fallback || key;
    }

    function normalizeTagRules(list) {
        if (!Array.isArray(list)) return [];
        const out = [];
        const seen = new Set();
        list.forEach(item => {
            if (!item || typeof item !== 'object') return;
            const tag = String(item.tag || '').trim();
            if (!tag) return;
            const lower = tag.toLowerCase();
            if (seen.has(lower)) return;
            seen.add(lower);
            const posM = Number(item.posMultiplier);
            const negM = Number(item.negMultiplier);
            out.push({
                tag,
                posMultiplier: Number.isFinite(posM) && posM >= 0 ? parseFloat(posM.toFixed(2)) : 1,
                negMultiplier: Number.isFinite(negM) && negM >= 0 ? parseFloat(negM.toFixed(2)) : 1,
                includeInStats: item.includeInStats !== false
            });
        });
        return out;
    }

    function getGroupTagRules(groupId) {
        const rulesMap = global.CMS_PARTICIPATION_RULES || {};
        const cfg = groupId ? rulesMap[groupId] : null;
        return normalizeTagRules(cfg && cfg.tagRules);
    }

    function _getSessionTagsList(session, groupId) {
        if (!session) return [];
        if (typeof global.getSessionTags === 'function') {
            return global.getSessionTags(session, groupId);
        }
        const tags = Array.isArray(session.tags) ? [...session.tags] : [];
        const isExam = typeof global.isExamSession === 'function'
            ? global.isExamSession(session, groupId)
            : !!(session.isExam || session.examSession);
        if (isExam && !tags.some(t => String(t || '').toLowerCase() === 'exam')) {
            tags.unshift('exam');
        }
        return tags;
    }

    function resolveSessionTagEffects(session, groupId, rulesOverride) {
        if (session && session.excludedFromStats === true) {
            return {
                matchedRule: null,
                posMultiplier: 1,
                negMultiplier: 1,
                includeInStats: false
            };
        }
        const isExam = typeof global.isExamSession === 'function'
            ? global.isExamSession(session, groupId)
            : !!(session && (session.isExam || session.examSession));
        const rules = Array.isArray(rulesOverride) ? normalizeTagRules(rulesOverride) : getGroupTagRules(groupId);
        const sessionTags = _getSessionTagsList(session, groupId);
        const sessionTagsLower = new Set(sessionTags.map(t => String(t || '').trim().toLowerCase()).filter(Boolean));

        // Single matching rule: first rule in list matching any tag on the session
        const matchedRule = rules.find(r => sessionTagsLower.has(r.tag.toLowerCase())) || null;

        if (matchedRule) {
            return {
                matchedRule,
                posMultiplier: matchedRule.posMultiplier,
                negMultiplier: matchedRule.negMultiplier,
                includeInStats: matchedRule.includeInStats
            };
        }

        return {
            matchedRule: null,
            posMultiplier: 1,
            negMultiplier: 1,
            includeInStats: !isExam
        };
    }

    function isSessionIncludedInStats(session, groupId, rulesOverride) {
        return resolveSessionTagEffects(session, groupId, rulesOverride).includeInStats;
    }

    function getWeightedStudentSessionMetrics(session, student, groupId, rulesOverride) {
        const effects = resolveSessionTagEffects(session, groupId, rulesOverride);
        const rawPluses = (student && student.pluses) || 0;
        const rawMinuses = (student && student.minuses) || 0;
        const rawTeamPluses = (student && student.teamPluses) || 0;
        const rawTeamMinuses = (student && student.teamMinuses) || 0;

        let rawBadgePos = 0;
        let rawBadgeNeg = 0;
        if (student && Array.isArray(student.badges) && typeof global.countBadgeSentiment === 'function') {
            const sent = global.countBadgeSentiment(student.badges);
            rawBadgePos = sent.positive || 0;
            rawBadgeNeg = sent.negative || 0;
        }

        const posM = effects.posMultiplier;
        const negM = effects.negMultiplier;

        const wPluses = parseFloat((rawPluses * posM).toFixed(2));
        const wMinuses = parseFloat((rawMinuses * negM).toFixed(2));
        const wTeamPluses = parseFloat((rawTeamPluses * posM).toFixed(2));
        const wTeamMinuses = parseFloat((rawTeamMinuses * negM).toFixed(2));
        const wBadgePos = parseFloat((rawBadgePos * posM).toFixed(2));
        const wBadgeNeg = parseFloat((rawBadgeNeg * negM).toFixed(2));

        let net = 0;
        if (global.ParticipationGrading && typeof global.ParticipationGrading.getOverviewNet === 'function') {
            net = global.ParticipationGrading.getOverviewNet({
                pluses: wPluses,
                minuses: wMinuses,
                teamPluses: wTeamPluses,
                teamMinuses: wTeamMinuses,
                badgePositive: wBadgePos,
                badgeNegative: wBadgeNeg
            });
        } else {
            net = parseFloat((
                (wPluses + wTeamPluses)
                - (wMinuses + wTeamMinuses)
                + wBadgePos
                - wBadgeNeg
            ).toFixed(2));
        }

        return {
            effects,
            raw: {
                pluses: rawPluses,
                minuses: rawMinuses,
                teamPluses: rawTeamPluses,
                teamMinuses: rawTeamMinuses,
                badgePositive: rawBadgePos,
                badgeNegative: rawBadgeNeg
            },
            weighted: {
                pluses: wPluses,
                minuses: wMinuses,
                teamPluses: wTeamPluses,
                teamMinuses: wTeamMinuses,
                badgePositive: wBadgePos,
                badgeNegative: wBadgeNeg,
                net
            }
        };
    }

    function formatMultiplierBadgeText(effects) {
        if (!effects || !effects.matchedRule) return '';
        const pos = effects.posMultiplier;
        const neg = effects.negMultiplier;
        if (pos === 1 && neg === 1) return '';
        return `+x${pos} / -x${neg}`;
    }

    function addTagRuleRow(rule, onChange) {
        const tbody = document.getElementById('rulesTagRulesBody');
        if (!tbody || typeof document === 'undefined') return;
        const r = rule || { tag: '', posMultiplier: 2, negMultiplier: 1, includeInStats: true };

        const tr = document.createElement('tr');
        tr.className = 'pt-tag-rule-row';

        const tdTag = document.createElement('td');
        const tagInput = document.createElement('input');
        tagInput.type = 'text';
        tagInput.className = 'pt-tag-rule-input pt-tag-rule-name';
        tagInput.setAttribute('list', 'ptTagRulePresetsList');
        tagInput.value = r.tag || '';
        tagInput.placeholder = _t('ptTagRuleTagPlaceholder', 'e.g. Lab, Oral, Exam');
        tdTag.appendChild(tagInput);

        const tdPos = document.createElement('td');
        const posInput = document.createElement('input');
        posInput.type = 'number';
        posInput.step = '0.25';
        posInput.min = '0';
        posInput.className = 'pt-tag-rule-input pt-tag-rule-pos';
        posInput.value = r.posMultiplier != null ? r.posMultiplier : 1;
        tdPos.appendChild(posInput);

        const tdNeg = document.createElement('td');
        const negInput = document.createElement('input');
        negInput.type = 'number';
        negInput.step = '0.25';
        negInput.min = '0';
        negInput.className = 'pt-tag-rule-input pt-tag-rule-neg';
        negInput.value = r.negMultiplier != null ? r.negMultiplier : 1;
        tdNeg.appendChild(negInput);

        const tdInc = document.createElement('td');
        tdInc.style.textAlign = 'center';
        const incCb = document.createElement('input');
        incCb.type = 'checkbox';
        incCb.className = 'pt-tag-rule-include';
        incCb.checked = r.includeInStats !== false;
        tdInc.appendChild(incCb);

        const tdDel = document.createElement('td');
        tdDel.style.textAlign = 'center';
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'pt-tag-rule-del-btn';
        delBtn.title = _t('ptBtnDelete', 'Delete');
        delBtn.innerHTML = '<img src="../assets/icons/delete.svg" class="btn-icon" alt="" />';
        delBtn.addEventListener('click', () => {
            tr.remove();
            if (typeof onChange === 'function') onChange();
        });
        tdDel.appendChild(delBtn);

        [tagInput, posInput, negInput, incCb].forEach(el => {
            el.addEventListener('input', () => { if (typeof onChange === 'function') onChange(); });
            el.addEventListener('change', () => { if (typeof onChange === 'function') onChange(); });
        });

        tr.appendChild(tdTag);
        tr.appendChild(tdPos);
        tr.appendChild(tdNeg);
        tr.appendChild(tdInc);
        tr.appendChild(tdDel);
        tbody.appendChild(tr);
    }

    function renderTagRulesEditor(groupId, onChange) {
        const tbody = document.getElementById('rulesTagRulesBody');
        if (!tbody) return;
        tbody.innerHTML = '';
        const rules = getGroupTagRules(groupId);
        rules.forEach(r => addTagRuleRow(r, onChange));
    }

    function collectTagRulesFromEditor() {
        const tbody = document.getElementById('rulesTagRulesBody');
        if (!tbody) return [];
        const rows = Array.from(tbody.querySelectorAll('tr.pt-tag-rule-row'));
        const rawList = rows.map(tr => ({
            tag: (tr.querySelector('.pt-tag-rule-name') || {}).value || '',
            posMultiplier: (tr.querySelector('.pt-tag-rule-pos') || {}).value,
            negMultiplier: (tr.querySelector('.pt-tag-rule-neg') || {}).value,
            includeInStats: !!(tr.querySelector('.pt-tag-rule-include') || {}).checked
        }));
        return normalizeTagRules(rawList);
    }

    const api = {
        normalizeTagRules,
        getGroupTagRules,
        resolveSessionTagEffects,
        isSessionIncludedInStats,
        getWeightedStudentSessionMetrics,
        formatMultiplierBadgeText,
        addTagRuleRow,
        renderTagRulesEditor,
        collectTagRulesFromEditor
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    if (global) {
        global.PtTagRules = api;
        global.resolveSessionTagEffects = resolveSessionTagEffects;
        global.isSessionIncludedInStats = isSessionIncludedInStats;
        global.getWeightedStudentSessionMetrics = getWeightedStudentSessionMetrics;
    }
})(typeof window !== 'undefined' ? window : globalThis);
