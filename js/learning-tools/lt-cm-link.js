// ============================================================
// Learning Tools <-> Class Management & Participation Tracker Link
// ============================================================
(function () {
  'use strict';

  const CHANNEL_NAME = 'cmt-cm-lt-link';
  let _channel = null;
  let _latestCmInfo = null;
  let _linkedSession = null;
  let _dismissedKey = '';
  let _pendingSyncResolve = null;
  let _pendingRequestResolve = null;

  function _tr(key, fallback, vars) {
    if (vars && typeof window.tFmt === 'function') {
      const res = window.tFmt(key, vars);
      if (res && res !== key) return res;
    }
    if (typeof window.t === 'function') {
      const res = window.t(key);
      if (res && res !== key) return res;
    }
    if (vars && fallback) {
      return Object.keys(vars).reduce((acc, k) => acc.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k])), fallback);
    }
    return fallback || key;
  }

  function _slotLabel(info) {
    if (!info) return '';
    const parts = [];
    if (info.plannerSlot && info.plannerSlot.time) {
      parts.push(String(info.plannerSlot.time).slice(0, 5));
    }
    if (info.halfGroup) {
      parts.push('1/2 ' + info.halfGroup);
    }
    return parts.join(' · ');
  }

  function _infoKey(info) {
    if (!info) return '';
    return `${info.groupName || ''}|${_slotLabel(info)}|${(info.teams || []).length}`;
  }

  function _getActiveGameLabel() {
    const sec = (typeof activeSection !== 'undefined') ? activeSection : '';
    const map = {
      'match-game-section': 'Definition Match',
      'flip-game-section': 'Flash Cards',
      'hangman-game-section': 'Hangman',
      'scramble-game-section': 'Scrambled Word',
      'clue-game-section': 'Word Quest',
      'sentence-game-section': 'Sentence Builder',
      'quote-game-section': 'Quote Analyser',
      'gap-game-section': 'Gap Fill',
      'error-game-section': 'Find the Error',
      'ipa-game-section': 'Phonetic Guess',
      'synonym-game-section': 'Synonyms & Antonyms',
      'wordsearch-game-section': 'Word Search',
      'describe-game-section': 'Describe & Guess',
      'dictation-section': 'Dictation',
      'order-sentences-section': 'Order Sentences',
      'quiz-section': 'Quiz',
      'grammar-practice-section': 'Grammar Practice'
    };
    return map[sec] || 'Learning Tools';
  }

  function _updateLinkUI() {
    const statusEl = document.getElementById('lt-cm-link-status');
    const linkBtn = document.getElementById('lt-cm-link-btn');
    const syncBtn = document.getElementById('lt-cm-sync-btn');
    const unlinkBtn = document.getElementById('lt-cm-unlink-btn');
    const banner = document.getElementById('lt-cm-link-banner');

    if (_linkedSession) {
      const slot = _slotLabel(_linkedSession);
      const label = _linkedSession.groupDisplayName || _linkedSession.groupName;
      const fullLabel = slot ? `${label} (${slot})` : label;
      if (statusEl) {
        statusEl.textContent = _tr('ltCmLinkedTo', 'Linked to: {target}', { target: fullLabel });
        statusEl.classList.add('is-linked');
      }
      if (linkBtn) linkBtn.classList.add('hidden');
      if (syncBtn) syncBtn.classList.remove('hidden');
      if (unlinkBtn) unlinkBtn.classList.remove('hidden');
      if (banner) banner.classList.add('hidden');
    } else {
      if (statusEl) {
        statusEl.textContent = _tr('ltCmNotLinked', 'Not linked to Class Management');
        statusEl.classList.remove('is-linked');
      }
      if (linkBtn) linkBtn.classList.remove('hidden');
      if (syncBtn) syncBtn.classList.add('hidden');
      if (unlinkBtn) unlinkBtn.classList.add('hidden');
    }
  }

  function _showBannerIfEligible(info) {
    const banner = document.getElementById('lt-cm-link-banner');
    const msgEl = document.getElementById('lt-cm-link-banner-msg');
    if (!banner || !msgEl || !info || !info.groupName) return;

    if (_linkedSession && _linkedSession.groupName === info.groupName) {
      banner.classList.add('hidden');
      return;
    }

    const key = _infoKey(info);
    if (_dismissedKey === key) return;

    const slot = _slotLabel(info);
    const name = info.groupDisplayName || info.groupName;
    const slotPart = slot ? ` (${slot})` : '';
    const teamCount = Array.isArray(info.teams) ? info.teams.length : 0;

    if (teamCount > 0) {
      msgEl.textContent = _tr(
        'ltCmBannerOfferWithTeams',
        'Class Management is active for {className}{slot} with {count} teams. Link this session and import teams?',
        { className: name, slot: slotPart, count: teamCount }
      );
    } else {
      msgEl.textContent = _tr(
        'ltCmBannerOfferClassOnly',
        'Class Management is active for {className}{slot}. Link this game session to the class slot?',
        { className: name, slot: slotPart }
      );
    }
    banner.classList.remove('hidden');
  }

  function applyLink(info, preserveScores = false) {
    if (!info || !info.groupName) return false;
    _linkedSession = JSON.parse(JSON.stringify(info));

    if (typeof setActiveClassGroup === 'function') {
      setActiveClassGroup(info.groupName);
    }
    if (info.halfGroup && typeof setActiveHalfGroup === 'function') {
      setActiveHalfGroup(info.halfGroup);
    }

    const incomingTeams = Array.isArray(info.teams) ? info.teams : [];
    if (incomingTeams.length > 0 && typeof teams !== 'undefined') {
      const prevById = new Map();
      if (preserveScores && Array.isArray(teams)) {
        teams.forEach(tm => {
          if (tm && tm.cmTeamId != null) prevById.set(Number(tm.cmTeamId), tm.score || 0);
        });
      }
      teams.length = 0;
      incomingTeams.forEach(t => {
        teams.push({
          name: t.name || `Team ${t.teamId}`,
          color: t.color || '#5b8fcc',
          score: preserveScores ? (prevById.get(Number(t.teamId)) || 0) : 0,
          cmTeamId: t.teamId,
          students: Array.isArray(t.students) ? t.students : []
        });
      });
      if (!preserveScores) {
        if (typeof currentTeamIdx !== 'undefined') window.currentTeamIdx = currentTeamIdx = 0;
        if (typeof teamTurnsUsed !== 'undefined') window.teamTurnsUsed = teamTurnsUsed = {};
        if (typeof teamPickedStudent !== 'undefined') window.teamPickedStudent = teamPickedStudent = '';
      }
      if (typeof renderTeamSetup === 'function') renderTeamSetup();
      if (typeof renderMainScoreboard === 'function') renderMainScoreboard();
      if (typeof renderGameTeamUI === 'function') renderGameTeamUI();
    }

    _updateLinkUI();

    if (typeof showToast === 'function') {
      const label = info.groupDisplayName || info.groupName;
      const msg = incomingTeams.length > 0
        ? _tr('ltCmLinkedImportedToast', 'Linked to {className} and imported {count} teams.', { className: label, count: incomingTeams.length })
        : _tr('ltCmLinkedClassToast', 'Linked to {className} (no teams configured in Class Management yet).', { className: label });
      showToast(msg);
    }
    return true;
  }

  function unlink() {
    _linkedSession = null;
    _updateLinkUI();
    if (typeof showToast === 'function') {
      showToast(_tr('ltCmUnlinkedToast', 'Unlinked from Class Management.'));
    }
  }

  function requestSessionFromCm(timeoutMs = 600) {
    return new Promise((resolve) => {
      if (!_channel) return resolve(_latestCmInfo);
      _pendingRequestResolve = resolve;
      try {
        _channel.postMessage({ action: 'lt-request-session', timestamp: Date.now() });
      } catch (_) {}
      setTimeout(() => {
        if (_pendingRequestResolve === resolve) {
          _pendingRequestResolve = null;
          resolve(_latestCmInfo);
        }
      }, timeoutMs);
    });
  }

  async function handleManualLinkClick() {
    const info = await requestSessionFromCm(600);
    if (info && info.groupName) {
      applyLink(info, false);
    } else if (typeof showToast === 'function') {
      showToast(_tr('ltCmNotOpenToast', 'Class Management is not open with an active class right now.'), true);
    }
  }

  async function handleSyncTeamsClick() {
    const info = await requestSessionFromCm(600);
    if (info && info.groupName) {
      applyLink(info, true);
    } else if (typeof showToast === 'function') {
      showToast(_tr('ltCmNotOpenToast', 'Class Management is not open with an active class right now.'), true);
    }
  }

  function onEndgameShow() {
    const box = document.getElementById('endgame-cm-sync');
    const statusEl = document.getElementById('endgame-cm-sync-status');
    const btn = document.getElementById('endgame-cm-sync-btn');
    if (!box) return;
    if (_linkedSession && _linkedSession.groupName) {
      box.classList.remove('hidden');
      if (statusEl) statusEl.textContent = '';
      if (btn) btn.disabled = false;
    } else {
      box.classList.add('hidden');
    }
  }

  async function _fallbackWriteParticipationFile(payload) {
    if (!window.Desktop || typeof Desktop.readText !== 'function' || typeof Desktop.saveText !== 'function') {
      return false;
    }
    try {
      const groupName = payload.groupName;
      const displayName = (_linkedSession && _linkedSession.groupDisplayName) || groupName;
      const safeGroup = String(displayName)
        .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
        .replace(/\s+/g, '_')
        .replace(/^\.+/, '')
        .trim() || '_class';
      const now = new Date();
      const datePrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const filename = `${datePrefix}_${safeGroup}.js`;

      const res = await Desktop.readText('groupParticipation', `${safeGroup}/${filename}`);
      if (!res || !res.ok || !res.content) return false;
      const match = res.content.match(/=\s*(\[[\s\S]*\]);?\s*$/);
      if (!match) return false;
      const sessions = JSON.parse(match[1]);
      if (!Array.isArray(sessions) || sessions.length === 0) return false;

      const targetSess = sessions.find(s => s && s.groups && s.groups[groupName]) || sessions[0];
      if (!targetSess) return false;

      const winnerSet = new Set((payload.winnerTeamIds || []).map(Number));
      const bTime = now.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const bTimestamp = now.toISOString();

      if (payload.awardTeamPlus && winnerSet.size > 0 && targetSess.groups && Array.isArray(targetSess.groups[groupName])) {
        targetSess.groups[groupName].forEach(st => {
          if (st && st.teamId != null && winnerSet.has(Number(st.teamId))) {
            st.teamPluses = (st.teamPluses || 0) + 1;
            if (!Array.isArray(st.teamPlusHistory)) st.teamPlusHistory = [];
            st.teamPlusHistory.push({ time: bTime, timestamp: bTimestamp, teamId: Number(st.teamId) });
          }
        });
      }

      if (!Array.isArray(targetSess.sessionHistory)) targetSess.sessionHistory = [];
      const scoreSummary = (payload.teams || []).map(t => `${t.name}: ${t.score}`).join(', ');
      targetSess.sessionHistory.push({
        type: 'learning-tools',
        target: payload.gameTitle || 'Learning Tools',
        details: scoreSummary || 'Game session completed',
        meta: {
          gameTitle: payload.gameTitle || 'Learning Tools',
          teams: payload.teams || [],
          winnerTeamIds: payload.winnerTeamIds || [],
          time: bTime,
          timestamp: bTimestamp
        },
        time: bTime,
        timestamp: bTimestamp
      });

      const content = `// Auto-generated Class Management DB\nwindow.CMS_SESSIONS_IMPORT = ${JSON.stringify(sessions, null, 2)};\n`;
      await Desktop.saveText('groupParticipation', filename, content, safeGroup);

      if (typeof BroadcastChannel !== 'undefined') {
        const ptCh = new BroadcastChannel('cmt-participation');
        ptCh.postMessage({ action: 'participation-updated', groups: [groupName], timestamp: Date.now() });
        ptCh.close();
      }
      return true;
    } catch (e) {
      console.warn('Fallback participation write failed:', e);
      return false;
    }
  }

  async function sendEndgameResults() {
    if (!_linkedSession || !_linkedSession.groupName) return;
    const btn = document.getElementById('endgame-cm-sync-btn');
    const statusEl = document.getElementById('endgame-cm-sync-status');
    const awardCb = document.getElementById('endgame-cm-award-winner');
    const awardTeamPlus = !!(awardCb && awardCb.checked);

    const activeTeams = Array.isArray(teams) ? teams : [];
    const maxScore = activeTeams.length > 0 ? Math.max(...activeTeams.map(t => t.score || 0)) : 0;
    const winnerTeamIds = activeTeams
      .filter(t => (t.score || 0) === maxScore && t.cmTeamId != null)
      .map(t => Number(t.cmTeamId));

    const requestId = 'lt_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
    const payload = {
      action: 'lt-sync-game-result',
      requestId,
      groupName: _linkedSession.groupName,
      gameTitle: _getActiveGameLabel(),
      awardTeamPlus,
      winnerTeamIds,
      teams: activeTeams.map(t => ({
        cmTeamId: t.cmTeamId != null ? Number(t.cmTeamId) : null,
        name: t.name,
        score: t.score || 0,
        stats: window.ltTeamStats ? window.ltTeamStats.getTeamSummary(t) : null
      }))
    };

    if (btn) btn.disabled = true;
    if (statusEl) statusEl.textContent = _tr('ltCmSyncing', 'Syncing results...');

    const acked = await new Promise((resolve) => {
      if (!_channel) return resolve(false);
      _pendingSyncResolve = (ok) => {
        _pendingSyncResolve = null;
        resolve(!!ok);
      };
      try {
        _channel.postMessage(payload);
      } catch (_) {
        _pendingSyncResolve = null;
        resolve(false);
      }
      setTimeout(() => {
        if (_pendingSyncResolve) {
          _pendingSyncResolve = null;
          resolve(false);
        }
      }, 700);
    });

    if (acked) {
      if (statusEl) statusEl.textContent = _tr('ltCmSyncedSuccess', 'Results sent to Class Management & Participation Tracker.');
      return;
    }

    const fallbackOk = await _fallbackWriteParticipationFile(payload);
    if (fallbackOk) {
      if (statusEl) statusEl.textContent = _tr('ltCmSyncedSuccess', 'Results sent to Class Management & Participation Tracker.');
    } else {
      if (btn) btn.disabled = false;
      if (statusEl) statusEl.textContent = _tr('ltCmSyncFailed', 'Could not reach Class Management or find an active session for today.');
    }
  }

  function wireUI() {
    const acceptBtn = document.getElementById('lt-cm-banner-accept-btn');
    if (acceptBtn) {
      acceptBtn.addEventListener('click', () => {
        if (_latestCmInfo) applyLink(_latestCmInfo, false);
      });
    }

    const dismissBtn = document.getElementById('lt-cm-banner-dismiss-btn');
    if (dismissBtn) {
      dismissBtn.addEventListener('click', () => {
        _dismissedKey = _infoKey(_latestCmInfo);
        const banner = document.getElementById('lt-cm-link-banner');
        if (banner) banner.classList.add('hidden');
      });
    }

    const linkBtn = document.getElementById('lt-cm-link-btn');
    if (linkBtn) linkBtn.addEventListener('click', handleManualLinkClick);

    const syncBtn = document.getElementById('lt-cm-sync-btn');
    if (syncBtn) syncBtn.addEventListener('click', handleSyncTeamsClick);

    const unlinkBtn = document.getElementById('lt-cm-unlink-btn');
    if (unlinkBtn) unlinkBtn.addEventListener('click', unlink);

    const endSyncBtn = document.getElementById('endgame-cm-sync-btn');
    if (endSyncBtn) endSyncBtn.addEventListener('click', sendEndgameResults);
  }

  function init() {
    wireUI();
    _updateLinkUI();

    if (typeof BroadcastChannel === 'undefined') return;
    try {
      _channel = new BroadcastChannel(CHANNEL_NAME);
      _channel.onmessage = (e) => {
        const data = e && e.data;
        if (!data || typeof data !== 'object') return;
        if (data.action === 'cm-session-info') {
          _latestCmInfo = data;
          if (_pendingRequestResolve) {
            const fn = _pendingRequestResolve;
            _pendingRequestResolve = null;
            fn(data);
          } else {
            _showBannerIfEligible(data);
          }
        } else if (data.action === 'cm-sync-ack') {
          if (_pendingSyncResolve) {
            _pendingSyncResolve(data.ok);
          }
        }
      };
      _channel.postMessage({ action: 'lt-hello', timestamp: Date.now() });
    } catch (_) {}
  }

  window.ltCmLink = {
    getLinkedSession: () => _linkedSession,
    applyLink,
    unlink,
    onEndgameShow,
    sendEndgameResults
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
