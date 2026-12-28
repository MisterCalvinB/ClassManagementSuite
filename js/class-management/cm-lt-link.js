// ============================================================
// Class Management <-> Learning Tools Live Session Link
// ============================================================
(function () {
  'use strict';

  const CHANNEL_NAME = 'cmt-cm-lt-link';
  let _channel = null;

  function _getGroupDisplayName(groupName) {
    if (!groupName) return '';
    try {
      if (typeof rawMeta !== 'undefined' && rawMeta && rawMeta[groupName] && rawMeta[groupName].name) {
        return rawMeta[groupName].name;
      }
    } catch (_) {}
    return groupName;
  }

  function _buildTeamsPayload() {
    if (typeof selectedGroupName === 'undefined' || !selectedGroupName) return [];
    const roster = (typeof studentGroups !== 'undefined' && studentGroups && Array.isArray(studentGroups[selectedGroupName]))
      ? studentGroups[selectedGroupName]
      : [];
    const colors = (typeof teamColors !== 'undefined' && Array.isArray(teamColors)) ? teamColors : [];
    const teamsActive = (typeof currentTeamsActive !== 'undefined') ? !!currentTeamsActive : false;

    const byTeamId = new Map();
    roster.forEach(s => {
      if (!s || s.teamId == null) return;
      const tid = Number(s.teamId);
      if (!Number.isInteger(tid) || tid < 1) return;
      if (!byTeamId.has(tid)) byTeamId.set(tid, []);
      byTeamId.get(tid).push({
        uuid: s.uuid || null,
        id: s.id,
        name: s.name || '',
        isAbsent: !!s.isAbsent
      });
    });

    if (!teamsActive && byTeamId.size === 0) return [];

    const maxTeamId = Math.max(
      byTeamId.size > 0 ? Math.max(...byTeamId.keys()) : 0,
      teamsActive ? colors.length : 0
    );

    const out = [];
    for (let tid = 1; tid <= maxTeamId; tid++) {
      const students = byTeamId.get(tid) || [];
      if (byTeamId.size > 0 && students.length === 0) continue;
      const tc = colors[tid - 1] || { name: `Team ${tid}`, color: '#5b8fcc' };
      out.push({
        teamId: tid,
        name: tc.customName || tc.name || `Team ${tid}`,
        color: tc.color || '#5b8fcc',
        students
      });
    }
    return out;
  }

  function buildSessionInfo() {
    const gName = (typeof selectedGroupName !== 'undefined' && selectedGroupName) ? selectedGroupName : '';
    if (!gName) return null;
    const slot = (typeof selectedPlannerSlot !== 'undefined' && selectedPlannerSlot)
      ? JSON.parse(JSON.stringify(selectedPlannerSlot))
      : null;
    return {
      action: 'cm-session-info',
      groupName: gName,
      groupDisplayName: _getGroupDisplayName(gName),
      halfGroup: (typeof selectedHalfGroup !== 'undefined' && selectedHalfGroup) ? selectedHalfGroup : null,
      plannerSlot: slot,
      plannerEntryId: (typeof currentPlannerEntryId !== 'undefined' && currentPlannerEntryId) ? currentPlannerEntryId : '',
      teamsActive: (typeof currentTeamsActive !== 'undefined') ? !!currentTeamsActive : false,
      teams: _buildTeamsPayload(),
      timestamp: Date.now()
    };
  }

  function broadcastSessionInfo() {
    if (!_channel) return;
    const info = buildSessionInfo();
    if (!info) return;
    try {
      _channel.postMessage(info);
    } catch (_) {}
  }

  function _handleSyncGameResult(msg) {
    if (!msg || !msg.groupName) return;
    const targetGroup = msg.groupName;
    if (typeof selectedGroupName !== 'undefined' && selectedGroupName !== targetGroup) {
      if (typeof studentGroups !== 'undefined' && studentGroups[targetGroup] && typeof selectGroup === 'function') {
        selectGroup(targetGroup);
      }
    }

    const winnerIds = Array.isArray(msg.winnerTeamIds) ? msg.winnerTeamIds : [];
    if (msg.awardTeamPlus && winnerIds.length > 0 && typeof updateTeamScore === 'function') {
      winnerIds.forEach(tid => {
        const numId = Number(tid);
        if (Number.isInteger(numId) && numId >= 1) {
          updateTeamScore(numId, 'p', 1);
        }
      });
    }

    const gameTitle = msg.gameTitle || 'Learning Tools';
    const scoreSummary = Array.isArray(msg.teams) && msg.teams.length > 0
      ? msg.teams.map(t => `${t.name}: ${t.score}`).join(', ')
      : '';

    if (typeof logHistory === 'function') {
      const now = new Date();
      const bTime = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      logHistory('learning-tools', gameTitle, scoreSummary || 'Game session completed', {
        gameTitle,
        teams: msg.teams || [],
        winnerTeamIds: winnerIds,
        time: bTime,
        timestamp: now.toISOString()
      });
    }

    if (typeof queueDbAutosave === 'function') {
      queueDbAutosave('learning-tools', 200);
    }

    if (typeof showToast === 'function') {
      const lbl = (typeof t === 'function' && t('cmLtResultsSyncedToast') !== 'cmLtResultsSyncedToast')
        ? t('cmLtResultsSyncedToast')
        : `Learning Tools results recorded (${gameTitle}).`;
      showToast(lbl);
    }

    if (_channel) {
      try {
        _channel.postMessage({
          action: 'cm-sync-ack',
          ok: true,
          groupName: targetGroup,
          requestId: msg.requestId || '',
          timestamp: Date.now()
        });
      } catch (_) {}
    }
  }

  function _whenAppReady(fn) {
    if (window.__cmAppInitPromise && typeof window.__cmAppInitPromise.then === 'function') {
      window.__cmAppInitPromise.then(fn, fn);
    } else {
      fn();
    }
  }

  function init() {
    if (typeof BroadcastChannel === 'undefined') return;
    try {
      _channel = new BroadcastChannel(CHANNEL_NAME);
      _channel.onmessage = (e) => {
        const data = e && e.data;
        if (!data || typeof data !== 'object') return;
        if (data.action === 'lt-hello' || data.action === 'lt-request-session') {
          _whenAppReady(broadcastSessionInfo);
        } else if (data.action === 'lt-sync-game-result') {
          _whenAppReady(() => _handleSyncGameResult(data));
        }
      };
    } catch (_) {
      return;
    }

    // Wrap key Class Management functions non-destructively to keep Learning Tools in sync
    ['selectGroup', 'saveSessionTeamNames', 'assignTeams', 'clearTeams'].forEach(fnName => {
      const orig = window[fnName];
      if (typeof orig === 'function' && !orig.__cmLtWrapped) {
        const wrapped = function () {
          const res = orig.apply(this, arguments);
          setTimeout(broadcastSessionInfo, 60);
          return res;
        };
        wrapped.__cmLtWrapped = true;
        window[fnName] = wrapped;
      }
    });

    _whenAppReady(broadcastSessionInfo);
  }

  window.cmLtLink = {
    broadcastSessionInfo,
    buildSessionInfo
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
