/**
 * js/remote/views/remote-learning-tools.js
 * Games & Multiplayer Quiz view for Multi-App Remote:
 * - Multiplayer Quiz host controls (Next, Reveal, End, live answered/total)
 * - Flashcard / Vocab / Team Game controls (Flip, Next/Prev, Speak, Team Score, Timer)
 */
(function (global) {
  'use strict';

  let rootEl = null;

  function mount(container, ctx) {
    rootEl = container;
    container.innerHTML =
      '<div class="tools-panel">' +
        '<div id="lt-quiz-card" class="panel-card">' +
          '<div class="panel-title">Multiplayer Quiz <span id="lt-quiz-badge" style="float:right;font-size:0.76rem;">Idle</span></div>' +
          '<div id="lt-quiz-progress" style="font-size:0.84rem;margin-bottom:8px;color:#334155;">Waiting for quiz session...</div>' +
          '<div class="btn-row">' +
            '<button type="button" class="btn-neo-sm accent-green" id="lt-quiz-next">Next Question</button>' +
            '<button type="button" class="btn-neo-sm accent-yellow" id="lt-quiz-reveal">Reveal Answer</button>' +
            '<button type="button" class="btn-neo-sm accent-red" id="lt-quiz-end">End Quiz</button>' +
          '</div>' +
          '<div id="lt-quiz-leaders" style="margin-top:8px;font-size:0.78rem;"></div>' +
        '</div>' +
        '<div class="panel-card">' +
          '<div class="panel-title">Game &amp; Flashcard Controls <span id="lt-mode-label" style="float:right;font-size:0.76rem;"></span></div>' +
          '<div id="lt-current-prompt" style="font-size:0.9rem;font-weight:700;padding:8px;background:#f8fafc;border:1.5px solid #333;border-radius:6px;margin-bottom:8px;">Ready</div>' +
          '<div class="btn-row">' +
            '<button type="button" class="btn-neo-sm" id="lt-prev-btn">Prev</button>' +
            '<button type="button" class="btn-neo-sm accent-yellow" id="lt-flip-btn">Flip / Reveal</button>' +
            '<button type="button" class="btn-neo-sm accent-green" id="lt-next-btn">Next</button>' +
            '<button type="button" class="btn-neo-sm accent-blue" id="lt-speak-btn">Speak</button>' +
          '</div>' +
        '</div>' +
        '<div class="panel-card">' +
          '<div class="panel-title">Team Scores &amp; Timer</div>' +
          '<div class="btn-row">' +
            '<button type="button" class="btn-neo-sm accent-green" id="lt-ta-plus">Team A +1</button>' +
            '<button type="button" class="btn-neo-sm" id="lt-ta-minus">Team A -1</button>' +
            '<button type="button" class="btn-neo-sm accent-blue" id="lt-tb-plus">Team B +1</button>' +
            '<button type="button" class="btn-neo-sm" id="lt-tb-minus">Team B -1</button>' +
          '</div>' +
          '<div class="btn-row" style="margin-top:6px;">' +
            '<button type="button" class="btn-neo-sm" id="lt-timer-toggle">Timer Start / Pause</button>' +
            '<button type="button" class="btn-neo-sm" id="lt-timer-reset">Reset Timer</button>' +
          '</div>' +
        '</div>' +
      '</div>';

    container.querySelector('#lt-quiz-next').addEventListener('click', function () {
      ctx.sendAction('quiz_next').catch(function () {});
    });
    container.querySelector('#lt-quiz-reveal').addEventListener('click', function () {
      ctx.sendAction('quiz_reveal').catch(function () {});
    });
    container.querySelector('#lt-quiz-end').addEventListener('click', function () {
      ctx.sendAction('quiz_end').catch(function () {});
    });
    container.querySelector('#lt-prev-btn').addEventListener('click', function () {
      ctx.sendAction('item_prev').catch(function () {});
    });
    container.querySelector('#lt-flip-btn').addEventListener('click', function () {
      ctx.sendAction('flashcard_flip').catch(function () {});
    });
    container.querySelector('#lt-next-btn').addEventListener('click', function () {
      ctx.sendAction('item_next').catch(function () {});
    });
    container.querySelector('#lt-speak-btn').addEventListener('click', function () {
      ctx.sendAction('speak').catch(function () {});
    });
    container.querySelector('#lt-ta-plus').addEventListener('click', function () {
      ctx.sendAction('team_score', { payload: { team: 'A', delta: 1 } }).catch(function () {});
    });
    container.querySelector('#lt-ta-minus').addEventListener('click', function () {
      ctx.sendAction('team_score', { payload: { team: 'A', delta: -1 } }).catch(function () {});
    });
    container.querySelector('#lt-tb-plus').addEventListener('click', function () {
      ctx.sendAction('team_score', { payload: { team: 'B', delta: 1 } }).catch(function () {});
    });
    container.querySelector('#lt-tb-minus').addEventListener('click', function () {
      ctx.sendAction('team_score', { payload: { team: 'B', delta: -1 } }).catch(function () {});
    });
    container.querySelector('#lt-timer-toggle').addEventListener('click', function () {
      ctx.sendAction('timer_toggle').catch(function () {});
    });
    container.querySelector('#lt-timer-reset').addEventListener('click', function () {
      ctx.sendAction('timer_reset').catch(function () {});
    });
  }

  function render(st) {
    if (!rootEl || !st) return;
    const modeLabel = rootEl.querySelector('#lt-mode-label');
    if (modeLabel) modeLabel.textContent = st.activeMode || '';

    const promptEl = rootEl.querySelector('#lt-current-prompt');
    if (promptEl) promptEl.textContent = st.currentPrompt || 'Ready';

    const q = st.quiz || {};
    const qBadge = rootEl.querySelector('#lt-quiz-badge');
    const qProg = rootEl.querySelector('#lt-quiz-progress');
    const qLead = rootEl.querySelector('#lt-quiz-leaders');
    if (qBadge) qBadge.textContent = q.active ? 'LIVE' : 'Idle';
    if (qProg) {
      if (q.active) {
        qProg.textContent = 'Players: ' + (q.playersCount || 0) + ' | Answered: ' + (q.answered || 0) + ' / ' + (q.total || 0);
      } else {
        qProg.textContent = 'Start a Multiplayer Quiz in Learning Tools to control rounds here.';
      }
    }
    if (qLead) {
      const top = (q.leaderboard || []).slice(0, 3);
      qLead.textContent = top.length > 0
        ? 'Top: ' + top.map(function (p, i) { return (i + 1) + '. ' + p.name + ' (' + p.score + ')'; }).join(' | ')
        : '';
    }
  }

  if (global.RemoteCore) {
    global.RemoteCore.registerView('learning-tools', { mount: mount, render: render });
  }
})(window);
