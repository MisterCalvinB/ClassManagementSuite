/**
 * Shared Participation Grading Engine
 * Used by both pages/participation-tracker.html and pages/grade-sheet.html
 * so provisional participation grades & criteria points stay 100% consistent.
 */
(function (global) {
  'use strict';

  const DEFAULT_BADGE_DEFINITIONS = [
    { icon: '+', label: 'Plus', meaning: 'Positive participation point', tone: 'positive', coefficient: 1, isBuiltin: true },
    { icon: '-', label: 'Minus', meaning: 'Negative participation point', tone: 'negative', coefficient: 1, isBuiltin: true },
    { icon: '💎', label: 'Gem', meaning: 'Outstanding contribution', tone: 'positive', coefficient: 1 },
    { icon: '⭐', label: 'Star', meaning: 'Great effort', tone: 'positive', coefficient: 1 },
    { icon: '👍', label: 'Good', meaning: 'Good participation', tone: 'positive', coefficient: 1 },
    { icon: '💡', label: 'Idea', meaning: 'Insightful idea', tone: 'positive', coefficient: 1 },
    { icon: '🔥', label: 'Streak', meaning: 'Consistent focus', tone: 'positive', coefficient: 1 },
    { icon: '💬', label: 'Speaking', meaning: 'Active oral participation', tone: 'positive', coefficient: 1 },
    { icon: '😴', label: 'Off-Task', meaning: 'Distracted or sleepy', tone: 'negative', coefficient: 1 },
    { icon: '⚠️', label: 'Warning', meaning: 'Behavior warning', tone: 'negative', coefficient: 1 }
  ];

  function normalizeBadgeLabel(value) {
    return String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
  }

  function normalizeBadgeTone(tone) {
    const t = String(tone || '').trim().toLowerCase();
    if (t === 'positive' || t === 'negative' || t === 'neutral') return t;
    return '';
  }

  function getConfiguredBadgeDefinitions() {
    try {
      const cfg = (typeof CLASS_MANAGEMENT_CONFIG !== 'undefined' && CLASS_MANAGEMENT_CONFIG)
        ? CLASS_MANAGEMENT_CONFIG
        : ((typeof global.CLASS_MANAGEMENT_CONFIG !== 'undefined' && global.CLASS_MANAGEMENT_CONFIG)
          ? global.CLASS_MANAGEMENT_CONFIG
          : null);
      if (cfg && Array.isArray(cfg.badgeDefinitions) && cfg.badgeDefinitions.length > 0) {
        return cfg.badgeDefinitions.map(b => ({
          icon: String(b.icon || '').trim(),
          label: String(b.label || '').trim(),
          meaning: String(b.meaning || '').trim(),
          tone: normalizeBadgeTone(b.tone) || 'positive',
          coefficient: Number.isFinite(Number(b.coefficient)) ? Number(b.coefficient) : 1,
          isBuiltin: !!b.isBuiltin
        }));
      }
    } catch (_) {}
    return DEFAULT_BADGE_DEFINITIONS.map(b => ({ ...b }));
  }

  function getConfiguredPlusMinusCoefficient() {
    try {
      const cfg = (typeof CLASS_MANAGEMENT_CONFIG !== 'undefined' && CLASS_MANAGEMENT_CONFIG)
        ? CLASS_MANAGEMENT_CONFIG
        : ((typeof global.CLASS_MANAGEMENT_CONFIG !== 'undefined' && global.CLASS_MANAGEMENT_CONFIG)
          ? global.CLASS_MANAGEMENT_CONFIG
          : null);
      const pm = Number(cfg && cfg.participationSettings && cfg.participationSettings.plusMinusCoefficient);
      if (Number.isFinite(pm)) return pm;
    } catch (_) {}
    return 1;
  }

  function resolveBadgeDefinition(badge, definitions) {
    if (!badge) return null;
    let icon = '';
    let label = '';
    if (typeof badge === 'object') {
      icon = normalizeBadgeLabel(badge.icon);
      label = normalizeBadgeLabel(badge.label);
    } else if (typeof badge === 'string') {
      label = normalizeBadgeLabel(badge);
    }
    const defs = definitions || getConfiguredBadgeDefinitions();
    if (icon && label) {
      const exact = defs.find(d => normalizeBadgeLabel(d.icon) === icon && normalizeBadgeLabel(d.label) === label);
      if (exact) return exact;
    }
    if (icon) {
      const byIcon = defs.find(d => normalizeBadgeLabel(d.icon) === icon);
      if (byIcon) return byIcon;
    }
    if (label) {
      const byLabel = defs.find(d => normalizeBadgeLabel(d.label) === label);
      if (byLabel) return byLabel;
      const byCombo = defs.find(d => normalizeBadgeLabel(`${d.icon} ${d.label}`) === label);
      if (byCombo) return byCombo;
    }
    return null;
  }

  function resolveBadgeData(badge, definitions) {
    const configured = resolveBadgeDefinition(badge, definitions);
    const rawCoeff = configured && configured.coefficient !== undefined
      ? configured.coefficient
      : (typeof badge === 'object' ? badge && badge.coefficient : 1);
    const coefficient = Number.isFinite(Number(rawCoeff)) ? Number(rawCoeff) : 1;

    let icon = String((configured && configured.icon) || (typeof badge === 'object' && badge ? badge.icon : '') || '').trim();
    let label = String((configured && configured.label) || (typeof badge === 'object' && badge ? badge.label : (typeof badge === 'string' ? badge : 'Badge')) || '').trim();

    if (!icon && typeof badge === 'string') {
      const parts = badge.trim().split(/\s+/);
      if (parts.length > 1 && (parts[0].length <= 4 || /\p{Extended_Pictographic}/u.test(parts[0]))) {
        icon = parts[0];
        label = parts.slice(1).join(' ');
      }
    }

    return {
      icon,
      label,
      meaning: String((configured && configured.meaning) || (typeof badge === 'object' && badge ? badge.meaning : '') || '').trim(),
      tone: normalizeBadgeTone((configured && configured.tone) || (typeof badge === 'object' && badge ? badge.tone : '')) || 'neutral',
      coefficient
    };
  }

  function countBadgeSentiment(badges, definitions) {
    const defs = definitions || getConfiguredBadgeDefinitions();
    return (badges || []).reduce((acc, badge) => {
      const data = resolveBadgeData(badge, defs);
      if (data.tone === 'positive') acc.positive += data.coefficient;
      if (data.tone === 'negative') acc.negative += data.coefficient;
      return acc;
    }, { positive: 0, negative: 0 });
  }

  function getStudentBadgeCounts(badges, definitions) {
    const defs = definitions || getConfiguredBadgeDefinitions();
    const counts = {};
    (badges || []).forEach(badge => {
      const resolved = resolveBadgeData(badge, defs);
      if (resolved.icon) counts[resolved.icon] = (counts[resolved.icon] || 0) + 1;
      if (resolved.label) {
        const normalized = resolved.label.toLowerCase().replace(/[^a-z0-9]/g, '');
        counts[normalized] = (counts[normalized] || 0) + 1;
      }
    });
    return counts;
  }

  function computeTrend(nets) {
    if (!Array.isArray(nets) || nets.length < 3) return 'flat';
    const mid = Math.floor(nets.length / 2);
    const first = nets.slice(0, mid);
    const second = nets.slice(mid);
    const avg1 = first.reduce((a, b) => a + b, 0) / first.length;
    const avg2 = second.reduce((a, b) => a + b, 0) / second.length;
    const diff = avg2 - avg1;
    if (diff > 0.35) return 'up';
    if (diff < -0.35) return 'down';
    return 'flat';
  }

  function getOverviewNet(data, definitions) {
    const defs = definitions || getConfiguredBadgeDefinitions();
    const plusDef = defs.find(d => d.isBuiltin && d.icon === '+');
    const minusDef = defs.find(d => d.isBuiltin && d.icon === '-');
    const fallbackCoeff = getConfiguredPlusMinusCoefficient();
    const plusCoeff = plusDef ? plusDef.coefficient : fallbackCoeff;
    const minusCoeff = minusDef ? minusDef.coefficient : fallbackCoeff;
    const plusesVal = data.weightedPluses != null ? data.weightedPluses : (data.pluses || 0);
    const minusesVal = data.weightedMinuses != null ? data.weightedMinuses : (data.minuses || 0);
    const teamPlusesVal = data.weightedTeamPluses != null ? data.weightedTeamPluses : (data.teamPluses || 0);
    const teamMinusesVal = data.weightedTeamMinuses != null ? data.weightedTeamMinuses : (data.teamMinuses || 0);
    const badgePosVal = data.weightedBadgePositive != null ? data.weightedBadgePositive : (data.badgePositive || 0);
    const badgeNegVal = data.weightedBadgeNegative != null ? data.weightedBadgeNegative : (data.badgeNegative || 0);
    const raw = (plusesVal + teamPlusesVal) * plusCoeff
      - (minusesVal + teamMinusesVal) * minusCoeff
      + badgePosVal - badgeNegVal;
    return parseFloat(raw.toFixed(2));
  }

  function tokenizeFormula(str) {
    const tokens = [];
    let i = 0;
    while (i < str.length) {
      const char = str[i];
      if (/\s/.test(char)) { i++; continue; }
      if (char === '[') {
        const start = i + 1;
        const end = str.indexOf(']', start);
        if (end === -1) throw new Error('Unterminated bracket in formula');
        tokens.push({ type: 'IDENTIFIER', value: str.substring(start, end) });
        i = end + 1;
        continue;
      }
      if (char === '"' || char === "'") {
        const start = i + 1;
        const end = str.indexOf(char, start);
        if (end === -1) throw new Error('Unterminated string literal');
        tokens.push({ type: 'STRING', value: str.substring(start, end) });
        i = end + 1;
        continue;
      }
      if (/\d/.test(char) || (char === '.' && /\d/.test(str[i + 1]))) {
        let numStr = '';
        while (i < str.length && (/\d/.test(str[i]) || str[i] === '.')) {
          numStr += str[i];
          i++;
        }
        tokens.push({ type: 'NUMBER', value: parseFloat(numStr) });
        continue;
      }
      if (i + 1 < str.length) {
        const two = str.substr(i, 2);
        if (two === '>=' || two === '<=' || two === '==' || two === '!=' || two === '&&' || two === '||') {
          tokens.push({ type: 'OPERATOR', value: two });
          i += 2;
          continue;
        }
      }
      if ('+-*/(),><=!'.includes(char)) {
        tokens.push({ type: 'OPERATOR', value: char });
        i++;
        continue;
      }
      let identStr = '';
      while (i < str.length && (!/\s/.test(str[i]) && !'+-*/(),><=![]"\''.includes(str[i]))) {
        identStr += str[i];
        i++;
      }
      if (identStr) {
        const upper = identStr.toUpperCase();
        if (upper === 'AND') tokens.push({ type: 'OPERATOR', value: '&&' });
        else if (upper === 'OR') tokens.push({ type: 'OPERATOR', value: '||' });
        else if (upper === 'NOT') tokens.push({ type: 'OPERATOR', value: '!' });
        else if (upper === 'IF') tokens.push({ type: 'KEYWORD', value: 'IF' });
        else tokens.push({ type: 'IDENTIFIER', value: identStr });
        continue;
      }
      throw new Error(`Unexpected character: ${char}`);
    }
    return tokens;
  }

  function evaluateExpression(exprStr, context) {
    const tokens = tokenizeFormula(String(exprStr || ''));
    let position = 0;
    function peek() { return tokens[position]; }
    function consume(expectedValue) {
      const token = peek();
      if (!token) throw new Error('Unexpected end of formula');
      if (expectedValue !== undefined && token.value !== expectedValue) {
        throw new Error(`Expected '${expectedValue}' but found '${token.value}'`);
      }
      position++;
      return token;
    }
    function parsePrimary() {
      const token = peek();
      if (!token) throw new Error('Unexpected end of formula');
      if (token.type === 'NUMBER' || token.type === 'STRING') { consume(); return token.value; }
      if (token.type === 'KEYWORD' && token.value === 'IF') {
        consume(); consume('(');
        const cond = parseExpression(); consume(',');
        const trueVal = parseExpression(); consume(',');
        const falseVal = parseExpression(); consume(')');
        return cond ? trueVal : falseVal;
      }
      if (token.type === 'IDENTIFIER') {
        consume();
        const name = token.value.trim();
        const lowerName = name.toLowerCase();
        const normalizedName = lowerName.replace(/[^a-z0-9]/g, '');
        if (name in context) return context[name];
        if (lowerName in context) return context[lowerName];
        if (normalizedName in context) return context[normalizedName];
        for (const [k, v] of Object.entries(context)) {
          if (k.toLowerCase().replace(/[^a-z0-9]/g, '') === normalizedName) return v;
        }
        return 0;
      }
      if (token.type === 'OPERATOR' && token.value === '(') {
        consume('(');
        const val = parseExpression();
        consume(')');
        return val;
      }
      throw new Error(`Unexpected token: ${token.value}`);
    }
    function parseUnary() {
      const token = peek();
      if (token && token.type === 'OPERATOR' && (token.value === '!' || token.value === '-')) {
        consume();
        const val = parseUnary();
        return token.value === '!' ? !val : -val;
      }
      return parsePrimary();
    }
    function parseMultiplicative() {
      let val = parseUnary();
      while (true) {
        const token = peek();
        if (token && token.type === 'OPERATOR' && (token.value === '*' || token.value === '/')) {
          consume();
          const right = parseUnary();
          val = token.value === '*' ? (val * right) : (right === 0 ? 0 : val / right);
        } else break;
      }
      return val;
    }
    function parseAdditive() {
      let val = parseMultiplicative();
      while (true) {
        const token = peek();
        if (token && token.type === 'OPERATOR' && (token.value === '+' || token.value === '-')) {
          consume();
          const right = parseMultiplicative();
          val = token.value === '+' ? (val + right) : (val - right);
        } else break;
      }
      return val;
    }
    function parseRelational() {
      let val = parseAdditive();
      while (true) {
        const token = peek();
        if (token && token.type === 'OPERATOR' && ['>', '<', '>=', '<='].includes(token.value)) {
          consume();
          const right = parseAdditive();
          if (token.value === '>') val = val > right;
          else if (token.value === '<') val = val < right;
          else if (token.value === '>=') val = val >= right;
          else val = val <= right;
        } else break;
      }
      return val;
    }
    function parseEquality() {
      let val = parseRelational();
      while (true) {
        const token = peek();
        if (token && token.type === 'OPERATOR' && (token.value === '==' || token.value === '!=' || token.value === '=')) {
          consume();
          const right = parseRelational();
          val = (token.value === '!=') ? (val != right) : (val == right); // eslint-disable-line eqeqeq
        } else break;
      }
      return val;
    }
    function parseLogicalAnd() {
      let val = parseEquality();
      while (true) {
        const token = peek();
        if (token && token.type === 'OPERATOR' && token.value === '&&') {
          consume();
          const right = parseEquality();
          val = val && right;
        } else break;
      }
      return val;
    }
    function parseLogicalOr() {
      let val = parseLogicalAnd();
      while (true) {
        const token = peek();
        if (token && token.type === 'OPERATOR' && token.value === '||') {
          consume();
          const right = parseLogicalAnd();
          val = val || right;
        } else break;
      }
      return val;
    }
    function parseExpression() { return parseLogicalOr(); }
    const result = parseExpression();
    if (position < tokens.length) {
      throw new Error(`Extra characters at end of formula: ${tokens[position].value}`);
    }
    return result;
  }

  function calculateCriterionPoints(studentValue, rule) {
    const minVal = Number(rule.minVal) || 0;
    const minPts = Number(rule.minPts) || 0;
    const passVal = Number(rule.passVal) || 0;
    const passPts = Number(rule.passPts) || 0;
    const maxVal = Number(rule.maxVal) || 0;
    const maxPts = Number(rule.maxPts) || 0;

    if (minVal > maxVal) {
      if (studentValue >= minVal) return minPts;
      if (studentValue <= maxVal) return maxPts;
      if (studentValue >= passVal) {
        if (minVal === passVal) return minPts;
        return minPts + ((minVal - studentValue) / (minVal - passVal)) * (passPts - minPts);
      }
      if (passVal === maxVal) return passPts;
      return passPts + ((passVal - studentValue) / (passVal - maxVal)) * (maxPts - passPts);
    }

    if (studentValue <= minVal) return minPts;
    if (studentValue >= maxVal) return maxPts;
    if (studentValue <= passVal) {
      if (minVal === passVal) return minPts;
      return minPts + ((studentValue - minVal) / (passVal - minVal)) * (passPts - minPts);
    }
    if (passVal === maxVal) return passPts;
    return passPts + ((studentValue - passVal) / (maxVal - passVal)) * (maxPts - passPts);
  }

  function getRuleLabel(rule, idx) {
    const ruleNum = idx + 1;
    if (rule.metric === 'formula') {
      return `Rule ${ruleNum} (Formula: ${rule.value || rule.formulaVal || 'Custom'})`;
    }
    const metricLabels = {
      netPoints: 'Net Points',
      picks: 'Times Picked',
      attendanceRate: 'Attendance Rate',
      positivePoints: 'Positive Points',
      badgePositive: 'Positive Badges (Total)',
      badgePositiveSession: 'Positive Badges / Session',
      badgeNegative: 'Negative Badges (Total)',
      badgeNegativeSession: 'Negative Badges / Session',
      pluses: 'Pluses',
      minuses: 'Minuses',
      teamPluses: 'Team Pluses',
      teamMinuses: 'Team Minuses',
      absent: 'Absent',
      sessions: 'Sessions',
      posRatio: '+/Session',
      negRatio: '-/Session',
      netRatio: 'Net/Session',
      ratio: 'Good/Bad Ratio',
      trend: 'Trend',
      teamRoleEvents: 'Team/Role Events'
    };
    let label = metricLabels[rule.metric];
    if (!label) {
      if (rule.metric.startsWith('badge_icon_session:')) label = `Badge ${rule.metric.replace('badge_icon_session:', '')} / session`;
      else if (rule.metric.startsWith('badge_icon:')) label = `Badge ${rule.metric.replace('badge_icon:', '')} (Total)`;
      else if (rule.metric.startsWith('badge_label_session:')) label = `Badge ${rule.metric.replace('badge_label_session:', '')} / session`;
      else if (rule.metric.startsWith('badge_label:')) label = `Badge ${rule.metric.replace('badge_label:', '')} (Total)`;
      else label = rule.metric;
    }
    return `Rule ${ruleNum} (${label})`;
  }

  function calculateProvisionalGradeDetails(studentData, groupRulesConfig, options = {}) {
    const dataToUse = (studentData && studentData.overall) ? studentData.overall : studentData;
    if (!dataToUse || !groupRulesConfig || !Array.isArray(groupRulesConfig.rules) || groupRulesConfig.rules.length === 0) {
      return null;
    }

    const definitions = options.badgeDefinitions || getConfiguredBadgeDefinitions();
    const totalSessions = Number.isFinite(Number(options.totalSessions))
      ? Number(options.totalSessions)
      : (dataToUse.sessions || 0);
    const sessionDenom = Math.max(1, totalSessions || dataToUse.sessions || 1);
    const tFn = typeof options.t === 'function' ? options.t : (typeof global.t === 'function' ? global.t : (() => ''));

    const picks = dataToUse.picks || 0;
    const net = getOverviewNet(dataToUse, definitions);
    const attendanceRate = totalSessions > 0 ? ((dataToUse.attendedSessions || 0) / totalSessions) * 100 : 0;
    const effPluses = dataToUse.weightedPluses != null ? dataToUse.weightedPluses : (dataToUse.pluses || 0);
    const effMinuses = dataToUse.weightedMinuses != null ? dataToUse.weightedMinuses : (dataToUse.minuses || 0);
    const effTeamPluses = dataToUse.weightedTeamPluses != null ? dataToUse.weightedTeamPluses : (dataToUse.teamPluses || 0);
    const effTeamMinuses = dataToUse.weightedTeamMinuses != null ? dataToUse.weightedTeamMinuses : (dataToUse.teamMinuses || 0);
    const badgePositive = dataToUse.weightedBadgePositive != null ? dataToUse.weightedBadgePositive : (dataToUse.badgePositive || 0);
    const effBadgeNeg = dataToUse.weightedBadgeNegative != null ? dataToUse.weightedBadgeNegative : (dataToUse.badgeNegative || 0);
    const positivePoints = effPluses + effTeamPluses;
    const badgeCounts = getStudentBadgeCounts(dataToUse.badges, definitions);

    const badgeSessionCounts = {};
    Object.keys(badgeCounts).forEach(k => {
      const val = parseFloat((badgeCounts[k] / sessionDenom).toFixed(2));
      badgeSessionCounts[k + '_session'] = val;
      badgeSessionCounts[k + '_per_session'] = val;
    });

    const attendedSessions = dataToUse.attendedSessions || 0;
    const posRatio = attendedSessions ? (effPluses + effTeamPluses + badgePositive) / attendedSessions : 0;
    const negRatio = attendedSessions ? (effMinuses + effTeamMinuses + effBadgeNeg) / attendedSessions : 0;
    const netRatio = attendedSessions ? net / attendedSessions : 0;
    const totalGood = effPluses + effTeamPluses + badgePositive;
    const totalBad = effMinuses + effTeamMinuses + effBadgeNeg;
    const ratio = totalBad > 0 ? totalGood / totalBad : (totalGood > 0 ? 999 : 0);
    const trendStr = dataToUse.sessionNets ? computeTrend(dataToUse.sessionNets) : 'flat';
    const trend = trendStr === 'up' ? 1 : (trendStr === 'down' ? -1 : 0);

    let achievedPoints = 0;
    let totalPossiblePoints = 0;
    const ruleDetails = [];

    groupRulesConfig.rules.forEach((rule, idx) => {
      let studentValue = 0;
      let rulePoints = 0;
      const minPts = Number(rule.minPts) || 0;
      const passPts = Number(rule.passPts) || 0;
      const maxPts = Number(rule.maxPts) || 0;
      const effectiveMaxPts = rule.metric === 'formula' ? maxPts : Math.max(minPts, passPts, maxPts);

      if (rule.metric === 'formula') {
        const context = {
          netPoints: net, net, picks, attendanceRate, attendance: attendanceRate,
          positivePoints, positive: positivePoints, pluses: effPluses,
          minuses: effMinuses, teamPluses: effTeamPluses, teamMinuses: effTeamMinuses,
          badgePositive, badgeNegative: effBadgeNeg,
          badgePositiveSession: parseFloat((badgePositive / sessionDenom).toFixed(2)),
          badgeNegativeSession: parseFloat((effBadgeNeg / sessionDenom).toFixed(2)),
          sessions: dataToUse.sessions || 0,
          absent: dataToUse.absent || 0, posRatio, negRatio, netRatio, ratio,
          trend, teamRoleEvents: dataToUse.teamRoleEvents || 0, ...badgeCounts, ...badgeSessionCounts
        };
        try {
          const formulaResult = evaluateExpression(rule.value || rule.formulaVal, context);
          if (typeof formulaResult === 'boolean') rulePoints = formulaResult ? maxPts : 0;
          else if (typeof formulaResult === 'number') rulePoints = formulaResult;
          else rulePoints = formulaResult ? maxPts : 0;
        } catch (_) {
          rulePoints = 0;
        }
        achievedPoints += rulePoints;
        totalPossiblePoints += maxPts;
      } else {
        if (rule.metric === 'netPoints') studentValue = net;
        else if (rule.metric === 'picks') studentValue = picks;
        else if (rule.metric === 'attendanceRate') studentValue = attendanceRate;
        else if (rule.metric === 'positivePoints') studentValue = positivePoints;
        else if (rule.metric === 'badgePositive') studentValue = badgePositive;
        else if (rule.metric === 'badgePositiveSession') studentValue = parseFloat((badgePositive / sessionDenom).toFixed(2));
        else if (rule.metric === 'badgeNegative') studentValue = effBadgeNeg;
        else if (rule.metric === 'badgeNegativeSession') studentValue = parseFloat((effBadgeNeg / sessionDenom).toFixed(2));
        else if (rule.metric === 'pluses') studentValue = effPluses;
        else if (rule.metric === 'minuses') studentValue = effMinuses;
        else if (rule.metric === 'teamPluses') studentValue = effTeamPluses;
        else if (rule.metric === 'teamMinuses') studentValue = effTeamMinuses;
        else if (rule.metric === 'absent') studentValue = dataToUse.absent || 0;
        else if (rule.metric === 'sessions') studentValue = dataToUse.sessions || 0;
        else if (rule.metric === 'posRatio') studentValue = posRatio;
        else if (rule.metric === 'negRatio') studentValue = negRatio;
        else if (rule.metric === 'netRatio') studentValue = netRatio;
        else if (rule.metric === 'ratio') studentValue = ratio;
        else if (rule.metric === 'trend') studentValue = trend;
        else if (rule.metric === 'teamRoleEvents') studentValue = dataToUse.teamRoleEvents || 0;
        else if (rule.metric && rule.metric.startsWith('badge_icon_session:')) {
          const icon = rule.metric.replace('badge_icon_session:', '');
          studentValue = parseFloat(((badgeCounts[icon] || 0) / sessionDenom).toFixed(2));
        } else if (rule.metric && rule.metric.startsWith('badge_label_session:')) {
          const labelKey = rule.metric.replace('badge_label_session:', '').toLowerCase().replace(/[^a-z0-9]/g, '');
          studentValue = parseFloat(((badgeCounts[labelKey] || 0) / sessionDenom).toFixed(2));
        } else if (rule.metric && rule.metric.startsWith('badge_icon:')) {
          const icon = rule.metric.replace('badge_icon:', '');
          studentValue = badgeCounts[icon] || 0;
        } else if (rule.metric && rule.metric.startsWith('badge_label:')) {
          const labelKey = rule.metric.replace('badge_label:', '').toLowerCase().replace(/[^a-z0-9]/g, '');
          studentValue = badgeCounts[labelKey] || 0;
        }

        rulePoints = calculateCriterionPoints(studentValue, rule);
        achievedPoints += rulePoints;
        totalPossiblePoints += effectiveMaxPts;
      }

      let valueLabel = `${rule.metric}: ${studentValue}`;
      if (rule.metric === 'formula') valueLabel = `Formula: ${rule.value || rule.formulaVal || ''}`;
      else if (rule.metric === 'attendanceRate') valueLabel = `${tFn('ptStatsSessionsRecorded') || 'Attendance'}: ${studentValue.toFixed(0)}%`;
      else if (rule.metric === 'netPoints') valueLabel = `${tFn('ptStatsNetPoints') || 'Net Points'}: ${studentValue}`;
      else if (rule.metric === 'picks') valueLabel = `${tFn('ptStatsTimesPicked') || 'Times Picked'}: ${studentValue}`;

      ruleDetails.push({
        ruleIndex: idx,
        metric: rule.metric,
        name: getRuleLabel(rule, idx),
        studentValue,
        valueLabel,
        minPts,
        passPts,
        rawPoints: parseFloat(rulePoints.toFixed(2)),
        maxPts: effectiveMaxPts
      });
    });

    let finalGrade = 0;
    const maxGrade = Number(groupRulesConfig.maxGrade) || 20;
    if (groupRulesConfig.scaleToMax) {
      if (totalPossiblePoints > 0) {
        finalGrade = parseFloat(((achievedPoints / totalPossiblePoints) * maxGrade).toFixed(2));
        ruleDetails.forEach(rd => {
          rd.points = parseFloat(((rd.rawPoints / totalPossiblePoints) * maxGrade).toFixed(2));
          rd.maxPoints = parseFloat(((rd.maxPts / totalPossiblePoints) * maxGrade).toFixed(2));
        });
      } else {
        finalGrade = 0;
        ruleDetails.forEach(rd => { rd.points = 0; rd.maxPoints = 0; });
      }
    } else {
      finalGrade = parseFloat(achievedPoints.toFixed(2));
      ruleDetails.forEach(rd => {
        rd.points = rd.rawPoints;
        rd.maxPoints = rd.maxPts;
      });
    }

    return {
      grade: finalGrade,
      totalPoints: achievedPoints,
      totalPossible: totalPossiblePoints,
      rules: ruleDetails
    };
  }

  function extractSessionsFromContent(content) {
    const text = String(content || '').trim();
    if (!text) return [];
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) return parsed;
    } catch (_) {}
    const match = text.match(/(?:const|let|var)?\s*(?:window\.)?(?:CMS_)?DB_EXPORT\s*=\s*(\[[\s\S]*\]);?/);
    if (!match) return [];
    try {
      return JSON.parse(match[1]);
    } catch (_) {
      return [];
    }
  }

  function isExamSession(session, groupKey) {
    if (!session) return false;
    if (session.isExam === true || session.examSession === true) return true;
    if (groupKey && session.groups && session.groups[groupKey]) {
      const grp = session.groups[groupKey];
      return grp.length > 0 && grp.every(s => s.inExam === true);
    }
    return false;
  }

  function resolveSemesterDateBounds(semesterHint) {
    const cgd = (typeof CLASS_GROUPS_DATA !== 'undefined' && CLASS_GROUPS_DATA)
      ? CLASS_GROUPS_DATA
      : ((typeof global.CLASS_GROUPS_DATA !== 'undefined' && global.CLASS_GROUPS_DATA) ? global.CLASS_GROUPS_DATA : {});
    const pcfg = (typeof PLANNER_CONFIG !== 'undefined' && PLANNER_CONFIG)
      ? PLANNER_CONFIG
      : ((typeof global.PLANNER_CONFIG !== 'undefined' && global.PLANNER_CONFIG) ? global.PLANNER_CONFIG : {});
    const semesters = Array.isArray(pcfg.semesters) ? pcfg.semesters : [];

    const wantSemNum = (semesterHint === 'sem2' || semesterHint === '2') ? '2' : (semesterHint === 'sem1' || semesterHint === '1') ? '1' : null;
    if (wantSemNum && semesters.length > 0) {
      const matched = semesters.find(s => String(s.semester || '').trim() === wantSemNum || String(s.id || '').toLowerCase().includes('s' + wantSemNum));
      if (matched && matched.semesterStart && matched.semesterEnd) {
        return { from: matched.semesterStart, to: matched.semesterEnd };
      }
    }
    if (cgd.activeSemesterStart && cgd.activeSemesterEnd) {
      if (!wantSemNum || String(cgd.activeSemester || '') === wantSemNum) {
        return { from: cgd.activeSemesterStart, to: cgd.activeSemesterEnd };
      }
    }
    if (pcfg.activeSemesterId && semesters.length > 0) {
      const activeSem = semesters.find(s => s.id === pcfg.activeSemesterId);
      if (activeSem && activeSem.semesterStart && activeSem.semesterEnd) {
        return { from: activeSem.semesterStart, to: activeSem.semesterEnd };
      }
    }
    return { from: '', to: '' };
  }

  function resolveGroupKeyInSession(session, candidateKeys) {
    if (!session || !session.groups) return null;
    for (const k of candidateKeys) {
      if (k && Array.isArray(session.groups[k])) return k;
    }
    const lowerMap = {};
    Object.keys(session.groups).forEach(gk => { lowerMap[gk.toLowerCase()] = gk; });
    for (const k of candidateKeys) {
      if (k && lowerMap[String(k).toLowerCase()]) return lowerMap[String(k).toLowerCase()];
    }
    return null;
  }

  async function loadRulesFromDisk() {
    if (!global.Desktop || !global.Desktop.isElectron()) {
      return global.CMS_PARTICIPATION_RULES || {};
    }
    try {
      const rp = await global.Desktop.readText('groupParticipation', 'pt-rules.js');
      if (rp && rp.ok && rp.content) {
        const m = rp.content.match(/window\.CMS_PARTICIPATION_RULES\s*=\s*(\{[\s\S]*\});?\s*$/);
        if (m) return JSON.parse(m[1]);
      }
    } catch (_) {}
    return global.CMS_PARTICIPATION_RULES || {};
  }

  async function loadAllParticipationSessions(options = {}) {
    if (!global.Desktop || !global.Desktop.isElectron()) {
      return Array.isArray(global.DB_EXPORT) ? global.DB_EXPORT : [];
    }
    let sessions = [];
    const seenIds = new Set();
    const includeArchived = !!options.includeArchived;
    try {
      const listResult = await global.Desktop.listByPath('groupParticipation', '.', { extensions: ['.js'] });
      const subFiles = ((listResult && listResult.files) || []).filter(f =>
        f.relativePath &&
        f.relativePath.includes('/') &&
        (includeArchived || !f.relativePath.toLowerCase().startsWith('archived/'))
      );
      for (const fileInfo of subFiles) {
        try {
          const res = await global.Desktop.readByPath('groupParticipation', fileInfo.relativePath);
          if (res && res.ok && res.content) {
            const parsed = extractSessionsFromContent(res.content);
            for (const s of parsed) {
              if (!s || !s.id || seenIds.has(s.id)) continue;
              seenIds.add(s.id);
              sessions.push(s);
            }
          }
        } catch (_) {}
      }
      if (sessions.length === 0) {
        for (const filename of ['cms-db.js', 'cms-db.json', 'cms-db.txt']) {
          try {
            const res = await global.Desktop.readText('groupParticipation', filename);
            if (res && res.ok && res.content) {
              sessions = extractSessionsFromContent(res.content);
              if (sessions.length > 0) break;
            }
          } catch (_) {}
        }
      }
      try {
        const tomb = await global.Desktop.readText('groupParticipation', 'pt-deleted.js');
        if (tomb && tomb.ok && tomb.content) {
          const m = tomb.content.match(/window\.CMS_DELETED_SESSIONS\s*=\s*(\[[\s\S]*?\]);?/);
          if (m) {
            const deletedIds = new Set(JSON.parse(m[1]));
            if (deletedIds.size > 0) sessions = sessions.filter(s => !deletedIds.has(s.id));
          }
        }
      } catch (_) {}
    } catch (_) {}
    return sessions;
  }

  /**
   * Compute live participation grades & criteria for a linked Grade Sheet test.
   * Returns null if no rules are configured, or an object with criteria, grades, studentCriteriaScores, and digest.
   */
  async function computeLinkedTestPayload(options = {}) {
    const {
      groupId,
      className,
      dateMode = 'semester',
      dateFrom = '',
      dateTo = '',
      semester = 'sem1',
      useGroupRules = true,
      rulesSnapshot = null,
      interval = 0.5,
      cachedSessions = null,
      cachedRules = null
    } = options;

    const allRules = cachedRules || await loadRulesFromDisk();
    const candidateKeys = [groupId, className].filter(Boolean);
    let groupRulesConfig = null;
    if (useGroupRules) {
      for (const k of candidateKeys) {
        if (allRules[k] && Array.isArray(allRules[k].rules) && allRules[k].rules.length > 0) {
          groupRulesConfig = allRules[k];
          break;
        }
      }
      if (!groupRulesConfig && allRules._default && Array.isArray(allRules._default.rules) && allRules._default.rules.length > 0) {
        groupRulesConfig = allRules._default;
      }
    }
    if (!groupRulesConfig && rulesSnapshot && Array.isArray(rulesSnapshot.rules) && rulesSnapshot.rules.length > 0) {
      groupRulesConfig = rulesSnapshot;
    }
    if (!groupRulesConfig || !Array.isArray(groupRulesConfig.rules) || groupRulesConfig.rules.length === 0) {
      return null;
    }

    let effFrom = '';
    let effTo = '';
    if (dateMode === 'semester') {
      const bounds = resolveSemesterDateBounds(semester);
      effFrom = bounds.from;
      effTo = bounds.to;
    } else if (dateMode === 'custom') {
      effFrom = dateFrom || '';
      effTo = dateTo || '';
    }

    const sessions = cachedSessions || await loadAllParticipationSessions();
    const definitions = getConfiguredBadgeDefinitions();

    const tagRulesOverride = Array.isArray(groupRulesConfig.tagRules) ? groupRulesConfig.tagRules : null;
    const _resolveTagEffects = (session, gKey) => {
      if (global.PtTagRules && typeof global.PtTagRules.resolveSessionTagEffects === 'function') {
        return global.PtTagRules.resolveSessionTagEffects(session, gKey, tagRulesOverride);
      }
      if (session && session.excludedFromStats === true) {
        return { includeInStats: false, posMultiplier: 1, negMultiplier: 1 };
      }
      const isExam = isExamSession(session, gKey);
      const rawTags = Array.isArray(session && session.tags) ? [...session.tags] : [];
      if (isExam && !rawTags.some(t => String(t || '').trim().toLowerCase() === 'exam')) {
        rawTags.unshift('exam');
      }
      const sessTags = new Set(rawTags.map(t => String(t || '').trim().toLowerCase()).filter(Boolean));
      if (tagRulesOverride && tagRulesOverride.length > 0 && sessTags.size > 0) {
        const matchedRule = tagRulesOverride.find(rule =>
          rule && rule.tag && sessTags.has(String(rule.tag).trim().toLowerCase())
        ) || null;
        if (matchedRule) {
          const legacyExclude = matchedRule.exclude === true || matchedRule.excludeFromStats === true || matchedRule.action === 'exclude';
          const includeInStats = legacyExclude ? false : (matchedRule.includeInStats !== false);
          const posRaw = Number(matchedRule.posMultiplier);
          const negRaw = Number(matchedRule.negMultiplier);
          const multRaw = matchedRule.multiplier != null ? Number(matchedRule.multiplier) : NaN;
          let posM = Number.isFinite(posRaw) && posRaw >= 0 ? parseFloat(posRaw.toFixed(2)) : 1;
          let negM = Number.isFinite(negRaw) && negRaw >= 0 ? parseFloat(negRaw.toFixed(2)) : 1;
          if (Number.isFinite(multRaw) && multRaw >= 0 && matchedRule.posMultiplier == null && matchedRule.negMultiplier == null) {
            posM = parseFloat(multRaw.toFixed(2));
            negM = parseFloat(multRaw.toFixed(2));
          }
          return { includeInStats, posMultiplier: posM, negMultiplier: negM };
        }
      }
      return { includeInStats: !isExam, posMultiplier: 1, negMultiplier: 1 };
    };

    const filteredSessions = sessions.filter(session => {
      if (!session || !session.id) return false;
      const gKey = resolveGroupKeyInSession(session, candidateKeys);
      if (!gKey) return false;
      if (!_resolveTagEffects(session, gKey).includeInStats) return false;
      const sDate = String(session.id).split('T')[0];
      if (effFrom && sDate < effFrom) return false;
      if (effTo && sDate > effTo) return false;
      return true;
    });

    const studentMap = {};
    const studentKeyByName = {};
    filteredSessions.forEach(session => {
      const gKey = resolveGroupKeyInSession(session, candidateKeys);
      if (!gKey) return;
      const tagEff = _resolveTagEffects(session, gKey);
      (session.groups[gKey] || []).forEach(st => {
        if (!st || !st.name) return;
        const stUuid = st.uuid || st.studentUuid || null;
        const normName = String(st.name).trim().toLowerCase();
        let mapKey = stUuid || studentKeyByName[normName] || st.name;
        if (stUuid && studentKeyByName[normName] && studentKeyByName[normName] !== stUuid && studentMap[studentKeyByName[normName]] && !studentMap[stUuid]) {
          // Merge older name-only record into the UUID record so a student is never split in two
          studentMap[stUuid] = studentMap[studentKeyByName[normName]];
          studentMap[stUuid].uuid = stUuid;
          delete studentMap[studentKeyByName[normName]];
          studentKeyByName[normName] = stUuid;
        }
        if (!studentMap[mapKey]) {
          studentMap[mapKey] = {
            uuid: stUuid,
            name: st.name,
            sessions: 0,
            attendedSessions: 0,
            picks: 0,
            absent: 0,
            pluses: 0,
            minuses: 0,
            teamPluses: 0,
            teamMinuses: 0,
            weightedPluses: 0,
            weightedMinuses: 0,
            weightedTeamPluses: 0,
            weightedTeamMinuses: 0,
            weightedBadgePositive: 0,
            weightedBadgeNegative: 0,
            badges: [],
            badgePositive: 0,
            badgeNegative: 0,
            teamRoleEvents: 0,
            sessionNets: []
          };
        } else if (stUuid && !studentMap[mapKey].uuid) {
          studentMap[mapKey].uuid = stUuid;
        }
        if (!studentKeyByName[normName]) studentKeyByName[normName] = mapKey;
        const rec = studentMap[mapKey];
        rec.sessions++;
        if (!st.isAbsent) rec.attendedSessions++;
        if (st.isPicked) rec.picks++;
        if (st.isAbsent) rec.absent++;
        const rawP = st.pluses || 0;
        const rawM = st.minuses || 0;
        const rawTP = st.teamPluses || 0;
        const rawTM = st.teamMinuses || 0;
        rec.pluses += rawP;
        rec.minuses += rawM;
        rec.teamPluses += rawTP;
        rec.teamMinuses += rawTM;
        const stBadges = Array.isArray(st.badges) ? st.badges : [];
        const sent = countBadgeSentiment(stBadges, definitions);
        rec.badges = rec.badges.concat(stBadges);
        rec.badgePositive += sent.positive;
        rec.badgeNegative += sent.negative;

        const wP = parseFloat((rawP * tagEff.posMultiplier).toFixed(2));
        const wM = parseFloat((rawM * tagEff.negMultiplier).toFixed(2));
        const wTP = parseFloat((rawTP * tagEff.posMultiplier).toFixed(2));
        const wTM = parseFloat((rawTM * tagEff.negMultiplier).toFixed(2));
        const wBP = parseFloat((sent.positive * tagEff.posMultiplier).toFixed(2));
        const wBN = parseFloat((sent.negative * tagEff.negMultiplier).toFixed(2));
        rec.weightedPluses += wP;
        rec.weightedMinuses += wM;
        rec.weightedTeamPluses += wTP;
        rec.weightedTeamMinuses += wTM;
        rec.weightedBadgePositive += wBP;
        rec.weightedBadgeNegative += wBN;

        const sessNet = wP + wTP - wM - wTM + wBP - wBN;
        if (!st.isAbsent) rec.sessionNets.push(sessNet);

        if (Array.isArray(session.sessionHistory)) {
          const targetName = String(st.name || '').toUpperCase();
          for (let hi = 0; hi < session.sessionHistory.length; hi++) {
            const entry = session.sessionHistory[hi];
            if (!entry) continue;
            const eType = String(entry.type || '').toLowerCase();
            if (
              eType !== 'teams' && eType !== 'role' && eType !== 'rank' &&
              eType !== 'role-change' && eType !== 'team-plus' && eType !== 'team-minus'
            ) continue;
            if (entry.group && entry.group !== gKey) continue;
            if (targetName && String(entry.studentName || '').toUpperCase() !== targetName) continue;
            rec.teamRoleEvents++;
          }
        }
      });
    });

    const rules = groupRulesConfig.rules;
    const maxGrade = Number(groupRulesConfig.maxGrade) || 20;
    const scaleToMax = !!groupRulesConfig.scaleToMax;
    const ptScale = (groupRulesConfig.gradingScale && groupRulesConfig.gradingScale.enabled)
      ? groupRulesConfig.gradingScale
      : null;
    const roundStep = (ptScale && Number(ptScale.interval) > 0)
      ? Number(ptScale.interval)
      : ((Number(interval) > 0) ? Number(interval) : 0.5);
    const roundToStep = (val) => Math.round(val / roundStep) * roundStep;
    const roundCrit = (val) => parseFloat(Number(val).toFixed(2));

    const totalPossible = rules.reduce((sum, r) => {
      const effMax = r.metric === 'formula'
        ? Number(r.maxPts || 0)
        : Math.max(Number(r.minPts || 0), Number(r.passPts || 0), Number(r.maxPts || 0));
      return sum + effMax;
    }, 0);

    const criteria = rules.map((r, i) => {
      const effMax = r.metric === 'formula'
        ? Number(r.maxPts || 0)
        : Math.max(Number(r.minPts || 0), Number(r.passPts || 0), Number(r.maxPts || 0));
      const effMin = r.metric === 'formula'
        ? 0
        : Math.min(Number(r.minPts || 0), Number(r.passPts || 0), Number(r.maxPts || 0));
      const maxPointsRaw = (scaleToMax && totalPossible > 0) ? ((effMax / totalPossible) * maxGrade) : effMax;
      const minPointsRaw = (scaleToMax && totalPossible > 0) ? ((effMin / totalPossible) * maxGrade) : effMin;
      const rMax = roundCrit(maxPointsRaw);
      const rMin = roundCrit(minPointsRaw);
      return {
        id: `rule_crit_${i + 1}`,
        name: getRuleLabel(r, i),
        minPoints: Math.min(rMin, rMax),
        maxPoints: Math.max(rMin, rMax),
        pointCoefficient: 1,
        interval: 0.01,
        isBonus: false
      };
    });

    const grades = {};
    const gradesByUuid = {};
    const studentCriteriaScores = {};
    const studentCriteriaScoresByUuid = {};

    Object.values(studentMap).forEach(st => {
      const details = calculateProvisionalGradeDetails(st, groupRulesConfig, {
        totalSessions: filteredSessions.length,
        badgeDefinitions: definitions
      });
      if (!details) return;
      let roundedGrade = parseFloat(roundToStep(details.grade).toFixed(2));
      if (ptScale && global.GradeScaleEval && typeof global.GradeScaleEval.evaluateScaledGrade === 'function') {
        const effMaxPts = scaleToMax ? maxGrade : (details.totalPossible > 0 ? details.totalPossible : maxGrade);
        const testGrading = global.GradeScaleEval.ptGradingScaleToTestGrading(ptScale, maxGrade, effMaxPts);
        if (testGrading) {
          const ev = global.GradeScaleEval.evaluateScaledGrade(details.grade, effMaxPts, 0, testGrading, {
            capAtMax: true,
            isDefaultParticipationLinear: testGrading.mode === 'linear'
          });
          if (ev && !isNaN(ev.grade)) roundedGrade = ev.grade;
        }
      }
      grades[st.name] = roundedGrade;
      if (st.uuid) gradesByUuid[st.uuid] = roundedGrade;

      const critObj = {};
      details.rules.forEach(rd => {
        const critId = `rule_crit_${rd.ruleIndex + 1}`;
        critObj[critId] = {
          points: roundCrit(rd.points),
          comment: ''
        };
      });
      studentCriteriaScores[st.name] = critObj;
      if (st.uuid) studentCriteriaScoresByUuid[st.uuid] = critObj;
    });

    const digestObj = {
      maxGrade,
      scaleToMax,
      gradingScale: ptScale || null,
      tagRules: tagRulesOverride || null,
      criteria: criteria.map(c => ({ id: c.id, name: c.name, min: c.minPoints, max: c.maxPoints })),
      grades,
      studentCriteriaScores
    };

    return {
      criteria,
      grades,
      gradesByUuid,
      studentCriteriaScores,
      studentCriteriaScoresByUuid,
      maxGrade,
      scaleToMax,
      gradingScale: ptScale || null,
      matchedSessionCount: filteredSessions.length,
      effectiveDateFrom: effFrom,
      effectiveDateTo: effTo,
      rulesConfig: groupRulesConfig,
      digest: JSON.stringify(digestObj)
    };
  }

  function _parseGradeJsObject(content, varName) {
    const text = String(content || '');
    const re = new RegExp(`window\\.${varName}\\s*=\\s*(\\{[\\s\\S]*\\});?\\s*$`);
    const m = text.match(re);
    if (!m) return null;
    try {
      return JSON.parse(m[1]);
    } catch (_) {
      return null;
    }
  }

  function _matchesClassOrGroup(clsMeta, groupIdsSet, groupNamesMap) {
    if (!clsMeta) return null;
    const candidates = [clsMeta.groupId, clsMeta.id, clsMeta.name].filter(Boolean);
    for (const c of candidates) {
      if (groupIdsSet.has(c)) return c;
      const lower = String(c).toLowerCase();
      if (groupNamesMap[lower]) return groupNamesMap[lower];
    }
    return null;
  }

  async function inspectGradeSheetParticipationLinks(groupIds = []) {
    const statusMap = {};
    const groupIdsSet = new Set(groupIds.filter(Boolean));
    const groupNamesMap = {};
    const meta = (typeof CLASS_GROUPS_META !== 'undefined' && CLASS_GROUPS_META)
      ? CLASS_GROUPS_META
      : ((typeof global.CLASS_GROUPS_META !== 'undefined' && global.CLASS_GROUPS_META) ? global.CLASS_GROUPS_META : {});
    groupIds.forEach(gid => {
      statusMap[gid] = { linkedCount: 0, liveCount: 0, frozenCount: 0, slots: [] };
      const m = meta[gid];
      if (m && m.name) groupNamesMap[String(m.name).toLowerCase()] = gid;
      groupNamesMap[String(gid).toLowerCase()] = gid;
    });

    if (global.Desktop && global.Desktop.isElectron()) {
      try {
        const listRes = await global.Desktop.listByPath('grades', '.', { extensions: ['.js'], recursive: true });
        const files = (listRes && Array.isArray(listRes.files)) ? listRes.files : [];
        const classMetaByDir = {};

        for (const f of files) {
          const rel = f.relativePath || '';
          if (!rel.endsWith('/_class.js')) continue;
          const dir = rel.slice(0, -'/_class.js'.length);
          const res = await global.Desktop.readByPath('grades', rel);
          if (res && res.ok && res.content) {
            const parsed = _parseGradeJsObject(res.content, 'GRADE_CLASS');
            if (parsed) classMetaByDir[dir] = parsed;
          }
        }

        for (const f of files) {
          const rel = f.relativePath || '';
          const m = rel.match(/^([^/]+)\/(sem[12])-test-(\d+)\.js$/);
          if (!m) continue;
          const dir = m[1];
          const sem = m[2];
          const testIndex = parseInt(m[3], 10) - 1;
          const clsMeta = classMetaByDir[dir] || { id: dir };
          const matchedGid = _matchesClassOrGroup(clsMeta, groupIdsSet, groupNamesMap);
          if (!matchedGid) continue;

          const res = await global.Desktop.readByPath('grades', rel);
          if (!res || !res.ok || !res.content) continue;
          const testData = _parseGradeJsObject(res.content, 'GRADE_TEST_DATA');
          const cfg = testData && testData.testConfig;
          const link = cfg && cfg.participationLink;
          if (!link || !link.enabled) continue;

          statusMap[matchedGid].linkedCount++;
          if (link.frozen) statusMap[matchedGid].frozenCount++;
          else statusMap[matchedGid].liveCount++;
          statusMap[matchedGid].slots.push({
            slotKey: `${clsMeta.id || dir}:${sem}:${testIndex}`,
            relPath: rel,
            classDir: dir,
            classId: clsMeta.id || dir,
            className: clsMeta.name || dir,
            sem,
            testIndex,
            testName: cfg.testName || `T${testIndex + 1}`,
            frozen: !!link.frozen,
            frozenAt: link.frozenAt || null,
            lastSyncedAt: link.lastSyncedAt || null,
            dateMode: link.dateMode || 'semester',
            dateFrom: link.dateFrom || '',
            dateTo: link.dateTo || '',
            testConfig: cfg
          });
        }
        return statusMap;
      } catch (_) {}
    }

    try {
      const raw = global.localStorage && global.localStorage.getItem('gradeSheetHtmlState.v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        const classes = Array.isArray(parsed && parsed.classes) ? parsed.classes : [];
        classes.forEach(cls => {
          const matchedGid = _matchesClassOrGroup(cls, groupIdsSet, groupNamesMap);
          if (!matchedGid) return;
          ['sem1', 'sem2'].forEach(sem => {
            const count = (cls.testCounts && cls.testCounts[sem]) || 0;
            const cfgs = (cls.testConfigs && cls.testConfigs[sem]) || [];
            for (let ti = 0; ti < count; ti++) {
              const cfg = cfgs[ti];
              const link = cfg && cfg.participationLink;
              if (!link || !link.enabled) continue;
              statusMap[matchedGid].linkedCount++;
              if (link.frozen) statusMap[matchedGid].frozenCount++;
              else statusMap[matchedGid].liveCount++;
              statusMap[matchedGid].slots.push({
                slotKey: `${cls.id}:${sem}:${ti}`,
                classId: cls.id,
                className: cls.name || cls.id,
                sem,
                testIndex: ti,
                testName: cfg.testName || `T${ti + 1}`,
                frozen: !!link.frozen,
                frozenAt: link.frozenAt || null,
                lastSyncedAt: link.lastSyncedAt || null,
                dateMode: link.dateMode || 'semester',
                dateFrom: link.dateFrom || '',
                dateTo: link.dateTo || '',
                testConfig: cfg
              });
            }
          });
        });
      }
    } catch (_) {}

    return statusMap;
  }

  async function freezeLinkedGradeSheetTestsDirect(groupIds = [], options = {}) {
    if (!Array.isArray(groupIds) || groupIds.length === 0) return { frozenCount: 0, touchedClasses: [] };
    const phaseLabel = options.phaseLabel || '';
    const nowIso = new Date().toISOString();
    const nowMs = Date.now();
    const cachedSessions = options.cachedSessions || await loadAllParticipationSessions();
    const cachedRules = options.cachedRules || await loadRulesFromDisk();
    const linksByGroup = await inspectGradeSheetParticipationLinks(groupIds);
    const meta = (typeof CLASS_GROUPS_META !== 'undefined' && CLASS_GROUPS_META)
      ? CLASS_GROUPS_META
      : ((typeof global.CLASS_GROUPS_META !== 'undefined' && global.CLASS_GROUPS_META) ? global.CLASS_GROUPS_META : {});

    let frozenCount = 0;
    const touchedClasses = new Set();

    const applyPayloadToTestData = (testData, payload, link, studentsById) => {
      const cfg = testData.testConfig || {};
      cfg.source = 'participation-tracker';
      cfg.type = cfg.type || 'participation';
      if (payload) {
        cfg.criteria = payload.criteria.map(c => ({
          id: c.id,
          name: c.name,
          _ptBaseName: c.name,
          minPoints: c.minPoints,
          _ptBaseMinPoints: c.minPoints,
          maxPoints: c.maxPoints,
          _ptBaseMaxPoints: c.maxPoints,
          pointCoefficient: c.pointCoefficient != null ? c.pointCoefficient : 1,
          interval: c.interval != null ? c.interval : 0.5,
          isBonus: !!c.isBonus,
          showComment: true,
          competenceIds: []
        }));
        if (Array.isArray(testData.results)) {
          testData.results.forEach(r => {
            const stMeta = studentsById[r.studentId];
            let newGrade = payload.gradesByUuid && payload.gradesByUuid[r.studentId];
            let critScores = payload.studentCriteriaScoresByUuid && payload.studentCriteriaScoresByUuid[r.studentId];
            if (newGrade == null && stMeta) {
              const full = `${stMeta.firstName || ''} ${stMeta.lastName || ''}`.trim();
              const rev = `${stMeta.lastName || ''} ${stMeta.firstName || ''}`.trim();
              for (const cand of [stMeta.customName, full, rev, stMeta.firstName].filter(Boolean)) {
                if (payload.grades && payload.grades[cand] != null) {
                  newGrade = payload.grades[cand];
                  critScores = payload.studentCriteriaScores && payload.studentCriteriaScores[cand];
                  break;
                }
              }
            }
            if (critScores && typeof critScores === 'object') {
              r.criteriaResults = Object.assign({}, critScores);
            }
            if (!r.gradeOverride && newGrade != null && !isNaN(newGrade)) {
              r.score = Math.round(newGrade * 2) / 2;
            }
          });
        }
        link.lastDigest = payload.digest;
        link.lastSyncedAt = nowIso;
        if (payload.rulesConfig) link.rulesSnapshot = payload.rulesConfig;
        link.frozenSessionCount = payload.matchedSessionCount || 0;
        link.frozenDateFrom = payload.effectiveDateFrom || '';
        link.frozenDateTo = payload.effectiveDateTo || '';
      }
      link.frozen = true;
      link.frozenAt = nowIso;
      if (phaseLabel) link.frozenLabel = phaseLabel;
      cfg.participationLink = link;
      testData.testConfig = cfg;
      testData._savedAt = nowMs;
    };

    const studentsById = {};
    if (Array.isArray(global.STUDENTS_ROSTER)) {
      global.STUDENTS_ROSTER.forEach(s => { if (s && s.uuid) studentsById[s.uuid] = s; });
    }

    if (global.Desktop && global.Desktop.isElectron()) {
      for (const gid of groupIds) {
        const info = linksByGroup[gid];
        if (!info || !Array.isArray(info.slots)) continue;
        const gName = (meta[gid] && meta[gid].name) ? meta[gid].name : gid;
        for (const slot of info.slots) {
          if (!slot.relPath || slot.frozen) continue;
          try {
            const res = await global.Desktop.readByPath('grades', slot.relPath);
            if (!res || !res.ok || !res.content) continue;
            const testData = _parseGradeJsObject(res.content, 'GRADE_TEST_DATA');
            if (!testData || !testData.testConfig || !testData.testConfig.participationLink) continue;
            const link = testData.testConfig.participationLink;
            const payload = await computeLinkedTestPayload({
              groupId: link.groupId || gid,
              className: gName,
              dateMode: link.dateMode || 'semester',
              dateFrom: link.dateFrom || '',
              dateTo: link.dateTo || '',
              semester: slot.sem,
              useGroupRules: link.useGroupRules !== false,
              rulesSnapshot: link.rulesSnapshot || null,
              interval: (testData.testConfig.grading && testData.testConfig.grading.interval) || 0.5,
              cachedSessions,
              cachedRules
            });
            applyPayloadToTestData(testData, payload, link, studentsById);
            const filename = slot.relPath.split('/').pop();
            await global.Desktop.saveText(
              'grades',
              filename,
              `// _savedAt: ${nowMs}\nwindow.GRADE_TEST_DATA = ${JSON.stringify(testData, null, 2)};`,
              slot.classDir
            );
            frozenCount++;
            touchedClasses.add(slot.classId);
          } catch (_) {}
        }
      }
    }

    try {
      const raw = global.localStorage && global.localStorage.getItem('gradeSheetHtmlState.v1');
      if (raw) {
        const parsed = JSON.parse(raw);
        let lsChanged = false;
        const groupIdsSet = new Set(groupIds);
        const groupNamesMap = {};
        groupIds.forEach(gid => {
          const m = meta[gid];
          if (m && m.name) groupNamesMap[String(m.name).toLowerCase()] = gid;
          groupNamesMap[String(gid).toLowerCase()] = gid;
        });
        for (const cls of (parsed.classes || [])) {
          const matchedGid = _matchesClassOrGroup(cls, groupIdsSet, groupNamesMap);
          if (!matchedGid) continue;
          for (const sem of ['sem1', 'sem2']) {
            const count = (cls.testCounts && cls.testCounts[sem]) || 0;
            const cfgs = (cls.testConfigs && cls.testConfigs[sem]) || [];
            for (let ti = 0; ti < count; ti++) {
              const cfg = cfgs[ti];
              const link = cfg && cfg.participationLink;
              if (!link || !link.enabled || link.frozen) continue;
              const payload = await computeLinkedTestPayload({
                groupId: link.groupId || matchedGid,
                className: cls.name,
                dateMode: link.dateMode || 'semester',
                dateFrom: link.dateFrom || '',
                dateTo: link.dateTo || '',
                semester: sem,
                useGroupRules: link.useGroupRules !== false,
                rulesSnapshot: link.rulesSnapshot || null,
                interval: (cfg.grading && cfg.grading.interval) || 0.5,
                cachedSessions,
                cachedRules
              });
              if (payload) {
                (cls.students || []).forEach(st => {
                  const sid = st.id || st.uuid;
                  let newGrade = sid && payload.gradesByUuid ? payload.gradesByUuid[sid] : null;
                  let critScores = sid && payload.studentCriteriaScoresByUuid ? payload.studentCriteriaScoresByUuid[sid] : null;
                  if (newGrade == null) {
                    const full = `${st.firstName || ''} ${st.lastName || ''}`.trim();
                    const rev = `${st.lastName || ''} ${st.firstName || ''}`.trim();
                    for (const cand of [st.customName, full, rev, st.firstName].filter(Boolean)) {
                      if (payload.grades && payload.grades[cand] != null) {
                        newGrade = payload.grades[cand];
                        critScores = payload.studentCriteriaScores && payload.studentCriteriaScores[cand];
                        break;
                      }
                    }
                  }
                  if (critScores && st.criteriaResults && st.criteriaResults[sem]) {
                    st.criteriaResults[sem][ti] = Object.assign({}, critScores);
                  }
                  const isOverridden = st.gradeOverrides && st.gradeOverrides[sem] && st.gradeOverrides[sem][ti];
                  if (!isOverridden && newGrade != null && !isNaN(newGrade)) {
                    const arr = sem === 'sem1' ? st.sem1Tests : st.sem2Tests;
                    if (Array.isArray(arr)) arr[ti] = Math.round(newGrade * 2) / 2;
                  }
                });
                link.lastDigest = payload.digest;
                link.lastSyncedAt = nowIso;
                if (payload.rulesConfig) link.rulesSnapshot = payload.rulesConfig;
                link.frozenSessionCount = payload.matchedSessionCount || 0;
                link.frozenDateFrom = payload.effectiveDateFrom || '';
                link.frozenDateTo = payload.effectiveDateTo || '';
              }
              link.frozen = true;
              link.frozenAt = nowIso;
              if (phaseLabel) link.frozenLabel = phaseLabel;
              lsChanged = true;
              if (!(global.Desktop && global.Desktop.isElectron())) frozenCount++;
              touchedClasses.add(cls.id);
            }
          }
        }
        if (lsChanged) {
          global.localStorage.setItem('gradeSheetHtmlState.v1', JSON.stringify(parsed));
        }
      }
    } catch (_) {}

    return { frozenCount, touchedClasses: Array.from(touchedClasses) };
  }

  function selectBestLinkedSlot(slots, preferredSemester = null, preferredSlotKey = null) {
    if (!Array.isArray(slots) || slots.length === 0) return null;
    if (preferredSlotKey) {
      const exact = slots.find(s => s && s.slotKey === preferredSlotKey);
      if (exact) return exact;
    }
    const active = slots.filter(s => s && !s.frozen);
    const pool = active.length > 0 ? active : slots;
    if (preferredSemester) {
      const semNorm = (preferredSemester === '2' || preferredSemester === 'sem2') ? 'sem2' : 'sem1';
      const semMatches = pool.filter(s => s && s.sem === semNorm);
      if (semMatches.length > 0) {
        return semMatches.sort((a, b) => String(b.lastSyncedAt || '').localeCompare(String(a.lastSyncedAt || '')))[0];
      }
    }
    return pool.slice().sort((a, b) => String(b.lastSyncedAt || '').localeCompare(String(a.lastSyncedAt || '')))[0];
  }

  global.ParticipationGrading = {
    getConfiguredBadgeDefinitions,
    resolveBadgeData,
    countBadgeSentiment,
    getStudentBadgeCounts,
    getOverviewNet,
    evaluateExpression,
    calculateCriterionPoints,
    getRuleLabel,
    calculateProvisionalGradeDetails,
    extractSessionsFromContent,
    isExamSession,
    resolveSemesterDateBounds,
    loadRulesFromDisk,
    loadAllParticipationSessions,
    computeLinkedTestPayload,
    inspectGradeSheetParticipationLinks,
    selectBestLinkedSlot,
    freezeLinkedGradeSheetTestsDirect
  };
})(window);
