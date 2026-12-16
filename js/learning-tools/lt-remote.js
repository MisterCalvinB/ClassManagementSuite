/**
 * js/learning-tools/lt-remote.js
 * Learning Tools & Multiplayer Quiz integration for Multi-App Phone Remote
 * (gated by DevFeatures 'phoneRemote').
 */
(function (global) {
  'use strict';

  function _getLtState() {
    const activeTab = document.querySelector('.game:not(.hidden)');
    const activeMode = activeTab ? (activeTab.id || 'game').replace(/-section$/, '') : 'learning-tools';

    const promptEl = document.querySelector('.game:not(.hidden) .question-text, .game:not(.hidden) .flashcard-word, .game:not(.hidden) .fc-front, #quiz-question, #det-word');
    const currentPrompt = promptEl ? promptEl.textContent.trim().slice(0, 120) : 'Ready';

    const hostPanel = document.getElementById('quiz-mp-host-panel');
    const quizActive = !!(hostPanel && !hostPanel.classList.contains('hidden'));
    const answersText = (document.getElementById('quiz-mp-answers') || {}).textContent || '';
    const mAns = answersText.match(/(\d+)\s*\/\s*(\d+)/);
    const answered = mAns ? Number(mAns[1]) : 0;
    const total = mAns ? Number(mAns[2]) : 0;

    const presText = (document.getElementById('quiz-mp-presence') || {}).textContent || '';
    const mPres = presText.match(/(\d+)/);
    const playersCount = mPres ? Number(mPres[1]) : total;

    const leaderboard = [];
    const lbEl = document.getElementById('quiz-mp-leaderboard');
    if (lbEl) {
      const items = lbEl.querySelectorAll('li, .lb-row, tr');
      for (let i = 0; i < items.length && leaderboard.length < 5; i++) {
        const txt = items[i].textContent.trim();
        if (txt) leaderboard.push({ name: txt.slice(0, 40), score: '' });
      }
    }

    return {
      activeMode: activeMode,
      currentPrompt: currentPrompt,
      quiz: {
        active: quizActive,
        playersCount: playersCount,
        answered: answered,
        total: total,
        leaderboard: leaderboard
      }
    };
  }

  function _handleLtAction(act) {
    if (!act || !act.action) return;
    const action = act.action;
    const p = act.payload || {};

    if (action === 'quiz_next') {
      const nextBtn = document.getElementById('quiz-next-btn') || document.getElementById('quiz-mp-next-btn') || document.querySelector('#quiz-section .btn-next, #quiz-section [data-action="next"]');
      if (nextBtn) nextBtn.click();
      else if (typeof global.quizNextQuestion === 'function') global.quizNextQuestion();
    } else if (action === 'quiz_reveal') {
      const revBtn = document.getElementById('quiz-reveal-btn') || document.getElementById('quiz-mp-reveal-btn');
      if (revBtn) revBtn.click();
      else if (typeof global.quizMpSend === 'function') global.quizMpSend({ type: 'host_reveal' });
    } else if (action === 'quiz_end') {
      const endBtn = document.getElementById('quiz-mp-end-btn');
      if (endBtn) endBtn.click();
    } else if (action === 'item_next') {
      const btn = document.getElementById('det-nav-next') || document.getElementById('success-next-btn') || document.getElementById('lt-dock-next-turn-btn');
      if (btn) btn.click();
    } else if (action === 'item_prev') {
      const btn = document.getElementById('det-nav-prev') || document.getElementById('ww-prev-turn-btn');
      if (btn) btn.click();
    } else if (action === 'flashcard_flip') {
      const card = document.querySelector('.game:not(.hidden) .flashcard, .game:not(.hidden) .fc-card, .game:not(.hidden) .flip-btn');
      if (card) card.click();
    } else if (action === 'speak') {
      const spk = document.querySelector('.game:not(.hidden) .speak-btn, .game:not(.hidden) [data-action="speak"], #det-speak-btn');
      if (spk) spk.click();
    } else if (action === 'team_score') {
      const team = String(p.team || 'A').toUpperCase();
      const delta = Number(p.delta || 1) >= 0 ? 1 : -1;
      if (typeof global.ltAdjustTeamScore === 'function') {
        global.ltAdjustTeamScore(team, delta);
      } else {
        const sel = team === 'A'
          ? (delta > 0 ? '[data-team="0"][data-delta="1"], #team-a-plus' : '[data-team="0"][data-delta="-1"], #team-a-minus')
          : (delta > 0 ? '[data-team="1"][data-delta="1"], #team-b-plus' : '[data-team="1"][data-delta="-1"], #team-b-minus');
        const btn = document.querySelector(sel);
        if (btn) btn.click();
      }
    } else if (action === 'timer_toggle' || action === 'timer_reset') {
      const tBtn = document.getElementById('nav-timer-btn');
      if (tBtn) tBtn.click();
    }

    if (global.RemoteHost) global.RemoteHost.pushStateDebounced(150);
  }

  function _init() {
    const btn = document.getElementById('lt-remote-btn');
    if (btn && global.RemoteHost) {
      btn.addEventListener('click', function () {
        global.RemoteHost.openEasyWizard();
      });
    }

    if (global.RemoteHost && typeof global.RemoteHost.register === 'function') {
      global.RemoteHost.register({
        appId: 'learning-tools',
        getTitle: function () { return document.title || 'Learning Tools'; },
        getState: _getLtState,
        onAction: _handleLtAction,
        onStatus: function (st) {
          const badge = document.getElementById('lt-remote-badge');
          if (badge) {
            const cnt = st ? Number(st.count || 0) : 0;
            badge.textContent = cnt > 0 ? String(cnt) : '';
            badge.style.display = cnt > 0 ? 'inline-block' : 'none';
          }
        }
      });

      // Push updates when quiz answers/presence change
      const ansEl = document.getElementById('quiz-mp-answers');
      if (ansEl && typeof MutationObserver !== 'undefined') {
        const obs = new MutationObserver(function () {
          global.RemoteHost.pushStateDebounced(200);
        });
        obs.observe(ansEl, { childList: true, characterData: true, subtree: true });
      }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', _init);
  } else {
    _init();
  }
})(window);
