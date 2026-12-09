// ============================================================
// Learning Tools — Per-Team Statistics & Export
// ============================================================
(function () {
  'use strict';

  let _roundStartMs = Date.now();
  let _currentRoundClues = 0;
  let _currentRoundWrongs = 0;

  function _emptyStats() {
    return {
      goodAnswers: 0,
      wrongAnswers: 0,
      cluesUsed: 0,
      autoDisclosures: 0,
      timePenalties: 0,
      currentStreak: 0,
      bestStreak: 0,
      totalAnswerMs: 0,
      roundsPlayed: 0
    };
  }

  function ensureTeamStats(team) {
    if (!team || typeof team !== 'object') return _emptyStats();
    if (!team.stats || typeof team.stats !== 'object') {
      team.stats = _emptyStats();
    } else {
      const def = _emptyStats();
      Object.keys(def).forEach(k => {
        if (typeof team.stats[k] !== 'number' || isNaN(team.stats[k])) {
          team.stats[k] = def[k];
        }
      });
    }
    return team.stats;
  }

  function resetAllStats() {
    if (typeof teams !== 'undefined' && Array.isArray(teams)) {
      teams.forEach(tm => {
        tm.stats = _emptyStats();
      });
    }
    markRoundStart();
  }

  function markRoundStart() {
    _roundStartMs = Date.now();
    _currentRoundClues = 0;
    _currentRoundWrongs = 0;
  }

  function getCurrentRoundContext() {
    return {
      elapsedMs: Math.max(0, Date.now() - _roundStartMs),
      cluesUsed: _currentRoundClues,
      wrongAnswers: _currentRoundWrongs
    };
  }

  function _getTeam(teamIdx) {
    if (typeof teams === 'undefined' || !Array.isArray(teams) || teams.length === 0) return null;
    const idx = (typeof teamIdx === 'number') ? teamIdx : (typeof currentTeamIdx !== 'undefined' ? currentTeamIdx : 0);
    return teams[idx] || null;
  }

  function recordGoodAnswer(teamIdx) {
    const tm = _getTeam(teamIdx);
    if (!tm) return null;
    const st = ensureTeamStats(tm);
    const elapsed = Math.max(0, Date.now() - _roundStartMs);
    st.goodAnswers += 1;
    st.roundsPlayed += 1;
    st.totalAnswerMs += elapsed;
    st.currentStreak += 1;
    if (st.currentStreak > st.bestStreak) st.bestStreak = st.currentStreak;
    return { stats: st, elapsedMs: elapsed, streak: st.currentStreak };
  }

  function recordWrongAnswer(teamIdx) {
    const tm = _getTeam(teamIdx);
    if (!tm) return null;
    const st = ensureTeamStats(tm);
    st.wrongAnswers += 1;
    st.currentStreak = 0;
    _currentRoundWrongs += 1;
    return st;
  }

  function recordClueUsed(teamIdx) {
    const tm = _getTeam(teamIdx);
    if (!tm) return null;
    const st = ensureTeamStats(tm);
    st.cluesUsed += 1;
    _currentRoundClues += 1;
    return st;
  }

  function recordAutoDisclosure(teamIdx) {
    const tm = _getTeam(teamIdx);
    if (!tm) return null;
    const st = ensureTeamStats(tm);
    st.autoDisclosures += 1;
    st.roundsPlayed += 1;
    st.currentStreak = 0;
    return st;
  }

  function recordTimePenalty(teamIdx) {
    const tm = _getTeam(teamIdx);
    if (!tm) return null;
    const st = ensureTeamStats(tm);
    st.timePenalties += 1;
    return st;
  }

  function getTeamSummary(team) {
    const st = ensureTeamStats(team);
    const totalAttempts = st.goodAnswers + st.wrongAnswers;
    const accuracyPct = totalAttempts > 0 ? Math.round((st.goodAnswers / totalAttempts) * 100) : 0;
    const avgResponseSec = st.goodAnswers > 0 ? Number((st.totalAnswerMs / st.goodAnswers / 1000).toFixed(1)) : 0;
    return {
      ...st,
      accuracyPct,
      avgResponseSec
    };
  }

  function formatInlineBadge(team) {
    const sum = getTeamSummary(team);
    const parts = [`${sum.goodAnswers} ok`];
    if (sum.goodAnswers + sum.wrongAnswers > 0) parts.push(`${sum.accuracyPct}%`);
    if (sum.currentStreak >= 2) parts.push(`${sum.currentStreak}x`);
    return parts.join(' · ');
  }

  function _esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function _tr(key, fb) {
    return (typeof window.t === 'function' && window.t(key) !== key) ? window.t(key) : fb;
  }

  function buildStatsTableHtml(teamList) {
    const list = Array.isArray(teamList) ? teamList : [];
    if (list.length === 0) {
      return `<p class="lt-stats-empty">${_esc(_tr('ltStatsNoTeams', 'Add teams to track per-team statistics.'))}</p>`;
    }
    const sorted = [...list].map((tm, i) => ({ tm, sum: getTeamSummary(tm), origIdx: i }))
      .sort((a, b) => (b.tm.score || 0) - (a.tm.score || 0));

    const maxAcc = Math.max(...sorted.map(x => x.sum.accuracyPct));
    const maxStreak = Math.max(...sorted.map(x => x.sum.bestStreak));

    let html = `<table class="lt-stats-table">
      <thead><tr>
        <th>#</th>
        <th>${_esc(_tr('ltStatsColTeam', 'Team'))}</th>
        <th>${_esc(_tr('ltStatsColScore', 'Score'))}</th>
        <th>${_esc(_tr('ltStatsColGood', 'Good'))}</th>
        <th>${_esc(_tr('ltStatsColWrong', 'Wrong'))}</th>
        <th>${_esc(_tr('ltStatsColAccuracy', 'Acc.'))}</th>
        <th>${_esc(_tr('ltStatsColClues', 'Clues'))}</th>
        <th>${_esc(_tr('ltStatsColStreak', 'Best Streak'))}</th>
        <th>${_esc(_tr('ltStatsColAvgTime', 'Avg Time'))}</th>
      </tr></thead><tbody>`;

    sorted.forEach((entry, rank) => {
      const { tm, sum } = entry;
      const isAccBest = maxAcc > 0 && sum.accuracyPct === maxAcc;
      const isStreakBest = maxStreak >= 2 && sum.bestStreak === maxStreak;
      const badges = [];
      if (rank === 0) badges.push(`<span class="lt-stat-pill lt-stat-pill-win"><img src="../assets/icons/award.svg" class="lt-stat-ico" alt="" />${_esc(_tr('ltStatsWinnerBadge', 'Winner'))}</span>`);
      if (isAccBest) badges.push(`<span class="lt-stat-pill lt-stat-pill-acc">${_esc(_tr('ltStatsBestAccBadge', 'Best Acc.'))}</span>`);
      if (isStreakBest) badges.push(`<span class="lt-stat-pill lt-stat-pill-str">${_esc(_tr('ltStatsBestStreakBadge', 'Top Streak'))}</span>`);

      html += `<tr class="${rank === 0 ? 'lt-stats-row-top' : ''}">
        <td><strong>${rank + 1}</strong></td>
        <td>
          <span class="lt-stats-team-cell">
            <span class="team-color-dot" style="background:${_esc(tm.color || '#333333')}"></span>
            <span>${_esc(tm.name)}</span>
          </span>
          ${badges.length ? `<div class="lt-stats-badges">${badges.join('')}</div>` : ''}
        </td>
        <td><strong>${tm.score || 0}</strong></td>
        <td class="lt-stat-good">${sum.goodAnswers}</td>
        <td class="lt-stat-bad">${sum.wrongAnswers}</td>
        <td>${sum.accuracyPct}%</td>
        <td>${sum.cluesUsed}</td>
        <td>${sum.bestStreak}x</td>
        <td>${sum.avgResponseSec > 0 ? sum.avgResponseSec + 's' : '--'}</td>
      </tr>`;
    });

    html += '</tbody></table>';
    return html;
  }

  function renderEndgameStats(containerId = 'endgame-scores') {
    const el = document.getElementById(containerId);
    if (!el || typeof teams === 'undefined') return;
    el.innerHTML = buildStatsTableHtml(teams);
  }

  function openStatsModal() {
    const ov = document.getElementById('lt-stats-modal-overlay');
    const body = document.getElementById('lt-stats-modal-body');
    if (!ov || !body) return;
    body.innerHTML = buildStatsTableHtml(typeof teams !== 'undefined' ? teams : []);
    ov.classList.add('active');
  }

  function closeStatsModal() {
    const ov = document.getElementById('lt-stats-modal-overlay');
    if (ov) ov.classList.remove('active');
  }

  async function _saveExport(filename, content, mimeType) {
    if (typeof window.saveExportWithDestination === 'function') {
      try {
        await window.saveExportWithDestination(filename, content, mimeType);
        return;
      } catch (_) {}
    }
    if (window.Desktop && typeof Desktop.saveText === 'function') {
      const res = await Desktop.saveText('exports', filename, content);
      if (res && res.ok && typeof showExportSuccessPopup === 'function') {
        showExportSuccessPopup(res.path || filename, filename, false);
        return;
      }
    }
    const blob = new Blob([content], { type: mimeType || 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function exportStatsCsv() {
    const list = (typeof teams !== 'undefined' && Array.isArray(teams)) ? teams : [];
    const header = ['Rank', 'Team', 'Score', 'Good Answers', 'Wrong Answers', 'Accuracy (%)', 'Clues Used', 'Auto Disclosures', 'Time Penalties', 'Best Streak', 'Avg Response (s)'];
    const sorted = [...list].sort((a, b) => (b.score || 0) - (a.score || 0));
    const rows = sorted.map((tm, idx) => {
      const s = getTeamSummary(tm);
      return [idx + 1, `"${String(tm.name || '').replace(/"/g, '""')}"`, tm.score || 0, s.goodAnswers, s.wrongAnswers, s.accuracyPct, s.cluesUsed, s.autoDisclosures, s.timePenalties, s.bestStreak, s.avgResponseSec].join(',');
    });
    const csv = [header.join(','), ...rows].join('\n');
    const stamp = new Date().toISOString().slice(0, 10);
    await _saveExport(`learning-tools-stats-${stamp}.csv`, csv, 'text/csv;charset=utf-8');
  }

  async function exportStatsHtml() {
    const list = (typeof teams !== 'undefined' && Array.isArray(teams)) ? teams : [];
    const stamp = new Date().toLocaleString();
    const table = buildStatsTableHtml(list);
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Learning Tools Session Statistics</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #f5f5f0; color: #222222; margin: 24px; }
    .report-card { max-width: 860px; margin: 0 auto; background: #ffffff; border: 2px solid #333333; border-radius: 10px; box-shadow: 4px 4px 0 #555555; padding: 24px; }
    .report-title { margin: 0 0 6px 0; font-size: 1.4rem; }
    .report-meta { margin: 0 0 18px 0; color: #555555; font-size: 0.9rem; }
    .lt-stats-table { width: 100%; border-collapse: collapse; font-size: 0.92rem; }
    .lt-stats-table th, .lt-stats-table td { border: 1.5px solid #333333; padding: 8px 10px; text-align: left; }
    .lt-stats-table th { background: #e2c96e; font-weight: 800; }
    .lt-stats-row-top { background: #f0f7f2; }
    .lt-stats-team-cell { display: inline-flex; align-items: center; gap: 8px; font-weight: 700; }
    .team-color-dot { width: 12px; height: 12px; border-radius: 50%; display: inline-block; border: 1px solid #333333; }
    .lt-stat-good { color: #1f5c3a; font-weight: 700; }
    .lt-stat-bad { color: #a63a3a; font-weight: 700; }
    .lt-stats-badges { display: flex; gap: 4px; flex-wrap: wrap; margin-top: 4px; }
    .lt-stat-pill { font-size: 0.72rem; font-weight: 700; padding: 2px 6px; border: 1px solid #333333; border-radius: 4px; background: #f5f5f0; }
    .lt-stat-ico { display: none; }
  </style>
</head>
<body>
  <main class="report-card">
    <h1 class="report-title">Learning Tools — Session Statistics</h1>
    <p class="report-meta">Generated on ${_esc(stamp)}</p>
    ${table}
  </main>
</body>
</html>`;
    const dateStamp = new Date().toISOString().slice(0, 10);
    await _saveExport(`learning-tools-stats-${dateStamp}.html`, html, 'text/html;charset=utf-8');
  }

  function wireUI() {
    const openBtn = document.getElementById('lt-team-stats-btn');
    if (openBtn) openBtn.addEventListener('click', openStatsModal);
    const closeBtn = document.getElementById('lt-stats-close-btn');
    if (closeBtn) closeBtn.addEventListener('click', closeStatsModal);
    const closeFooterBtn = document.getElementById('lt-stats-close-footer-btn');
    if (closeFooterBtn) closeFooterBtn.addEventListener('click', closeStatsModal);
    const csvBtn = document.getElementById('lt-stats-export-csv-btn');
    if (csvBtn) csvBtn.addEventListener('click', exportStatsCsv);
    const htmlBtn = document.getElementById('lt-stats-export-html-btn');
    if (htmlBtn) htmlBtn.addEventListener('click', exportStatsHtml);
    const endCsvBtn = document.getElementById('endgame-export-csv-btn');
    if (endCsvBtn) endCsvBtn.addEventListener('click', exportStatsCsv);
    const endHtmlBtn = document.getElementById('endgame-export-html-btn');
    if (endHtmlBtn) endHtmlBtn.addEventListener('click', exportStatsHtml);

    const ov = document.getElementById('lt-stats-modal-overlay');
    if (ov) {
      ov.addEventListener('click', (e) => {
        if (e.target === ov) closeStatsModal();
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wireUI);
  } else {
    wireUI();
  }

  window.ltTeamStats = {
    ensureTeamStats,
    resetAllStats,
    markRoundStart,
    getCurrentRoundContext,
    recordGoodAnswer,
    recordWrongAnswer,
    recordClueUsed,
    recordAutoDisclosure,
    recordTimePenalty,
    getTeamSummary,
    formatInlineBadge,
    renderEndgameStats,
    openStatsModal,
    closeStatsModal,
    exportStatsCsv,
    exportStatsHtml
  };
})();
