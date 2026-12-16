/**
 * js/remote/views/remote-cms.js
 * Class Management view for Multi-App Remote:
 * Group tabs, student +1/-1 & badges, timer controls, random student picker,
 * absence/flag toggles, team scoring, soundboard, and presentation toggle.
 */
(function (global) {
  'use strict';

  let rootEl = null;
  let state = { activeGroup: null, groupNames: [], groupLabels: {}, groups: {}, badgeDefinitions: [], timer: {}, lastPicked: null };
  let activeGroup = null;
  let viewMode = 'students'; // 'students' | 'tools'

  function _esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function mount(container, ctx) {
    rootEl = container;
    container.innerHTML =
      '<div id="cms-group-tabs" class="sub-tabs"></div>' +
      '<div class="cms-quick-strip">' +
        '<button type="button" class="btn-neo-sm" id="cms-mode-students">Students</button>' +
        '<button type="button" class="btn-neo-sm" id="cms-mode-tools">Timer &amp; Tools</button>' +
        '<button type="button" class="btn-neo-sm accent-yellow" id="cms-pick-btn">Pick Random</button>' +
      '</div>' +
      '<div id="cms-picked-banner" class="picked-banner" style="display:none;"></div>' +
      '<div id="cms-tools-panel" class="tools-panel" style="display:none;">' +
        '<div class="panel-card">' +
          '<div class="panel-title">Classroom Timer <span id="cms-timer-display" style="float:right;font-weight:900;">--:--</span></div>' +
          '<div class="btn-row">' +
            '<button type="button" class="btn-neo-sm accent-green" data-cms-act="timer_start">Start</button>' +
            '<button type="button" class="btn-neo-sm" data-cms-act="timer_pause">Pause</button>' +
            '<button type="button" class="btn-neo-sm" data-cms-act="timer_reset">Reset</button>' +
            '<button type="button" class="btn-neo-sm" data-cms-act="timer_add" data-sec="60">+1m</button>' +
          '</div>' +
          '<div class="btn-row" style="margin-top:6px;">' +
            '<button type="button" class="btn-neo-sm" data-cms-act="timer_set" data-sec="60">1m</button>' +
            '<button type="button" class="btn-neo-sm" data-cms-act="timer_set" data-sec="180">3m</button>' +
            '<button type="button" class="btn-neo-sm" data-cms-act="timer_set" data-sec="300">5m</button>' +
            '<button type="button" class="btn-neo-sm" data-cms-act="timer_set" data-sec="600">10m</button>' +
          '</div>' +
        '</div>' +
        '<div class="panel-card">' +
          '<div class="panel-title">Sound &amp; Volume</div>' +
          '<div class="btn-row">' +
            '<button type="button" class="btn-neo-sm" data-cms-sound="white">White</button>' +
            '<button type="button" class="btn-neo-sm" data-cms-sound="pink">Pink</button>' +
            '<button type="button" class="btn-neo-sm" data-cms-sound="brown">Brown</button>' +
            '<button type="button" class="btn-neo-sm" data-cms-sound="file">MP3</button>' +
          '</div>' +
          '<div class="btn-row" style="margin-top:6px;">' +
            '<button type="button" class="btn-neo-sm accent-green" id="cms-noise-play-btn" data-cms-sound="play">Play / Stop</button>' +
            '<button type="button" class="btn-neo-sm" id="cms-noise-mute-btn" data-cms-sound="mute">Mute</button>' +
            '<button type="button" class="btn-neo-sm" id="cms-sfx-mute-btn" data-cms-sound="sfx_mute">SFX</button>' +
            '<button type="button" class="btn-neo-sm" data-cms-sound="beep">Beep</button>' +
          '</div>' +
        '</div>' +
        '<div class="panel-card">' +
          '<div class="panel-title">Presentation</div>' +
          '<div class="btn-row">' +
            '<button type="button" class="btn-neo-sm accent-blue" id="cms-pres-btn" data-cms-act="toggle_presentation">Present</button>' +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div id="cms-student-list" class="card-list"></div>' +
      '<div id="cms-empty" class="empty-card" style="display:none;">No students in this group.</div>';

    container.querySelector('#cms-mode-students').addEventListener('click', function () {
      viewMode = 'students';
      _syncModeVisibility();
    });
    container.querySelector('#cms-mode-tools').addEventListener('click', function () {
      viewMode = 'tools';
      _syncModeVisibility();
    });
    container.querySelector('#cms-pick-btn').addEventListener('click', function () {
      ctx.sendAction('random_pick', { groupName: activeGroup, payload: { groupName: activeGroup } }).catch(function () {});
    });

    container.querySelectorAll('[data-cms-act]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const act = btn.getAttribute('data-cms-act');
        const sec = btn.getAttribute('data-sec');
        const payload = {};
        if (sec != null) {
          if (act === 'timer_add') payload.deltaSeconds = Number(sec);
          else payload.seconds = Number(sec);
        }
        ctx.sendAction(act, { groupName: activeGroup, payload: payload }).catch(function () {});
      });
    });

    container.querySelectorAll('[data-cms-sound]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const sound = btn.getAttribute('data-cms-sound');
        ctx.sendAction('sound_play', { groupName: activeGroup, payload: { sound: sound } }).catch(function () {});
      });
    });

    _syncModeVisibility();
  }

  function _syncModeVisibility() {
    if (!rootEl) return;
    const tools = rootEl.querySelector('#cms-tools-panel');
    const list = rootEl.querySelector('#cms-student-list');
    const b1 = rootEl.querySelector('#cms-mode-students');
    const b2 = rootEl.querySelector('#cms-mode-tools');
    if (tools) tools.style.display = viewMode === 'tools' ? 'flex' : 'none';
    if (list) list.style.display = viewMode === 'students' ? 'flex' : 'none';
    if (b1) b1.classList.toggle('active', viewMode === 'students');
    if (b2) b2.classList.toggle('active', viewMode === 'tools');
  }

  function render(incoming, ctx) {
    if (!rootEl) return;
    if (incoming.groupNames) state.groupNames = incoming.groupNames;
    if (incoming.groupLabels) state.groupLabels = incoming.groupLabels;
    if (incoming.badgeDefinitions) state.badgeDefinitions = incoming.badgeDefinitions;
    if (incoming.activeGroup) state.activeGroup = incoming.activeGroup;
    if (incoming.timer) state.timer = incoming.timer;
    if (incoming.lastPicked !== undefined) state.lastPicked = incoming.lastPicked;

    if (incoming.groups) {
      if (!ctx.pendingStudentIds || ctx.pendingStudentIds.size === 0) {
        state.groups = incoming.groups;
      } else {
        const merged = {};
        Object.keys(incoming.groups).forEach(function (gName) {
          const localGroup = state.groups[gName] || [];
          merged[gName] = incoming.groups[gName].map(function (s) {
            if (!ctx.pendingStudentIds.has(s.id)) return s;
            const local = localGroup.find(function (l) { return l.id === s.id; });
            return local ? Object.assign({}, s, { pluses: local.pluses, minuses: local.minuses, badges: local.badges }) : s;
          });
        });
        state.groups = merged;
      }
    }

    if (!activeGroup || activeGroup !== state.activeGroup) {
      activeGroup = state.activeGroup || state.groupNames[0] || null;
    }

    // Sound & Presentation live states
    if (incoming.noise) {
      ['white', 'pink', 'brown', 'file'].forEach(function (t) {
        const b = rootEl.querySelector('[data-cms-sound="' + t + '"]');
        if (b) b.classList.toggle('active', incoming.noise.type === t);
      });
      const playB = rootEl.querySelector('#cms-noise-play-btn');
      if (playB) playB.textContent = incoming.noise.playing ? 'Stop' : 'Play';
      const muteB = rootEl.querySelector('#cms-noise-mute-btn');
      if (muteB) muteB.classList.toggle('active', !!incoming.noise.muted);
      const sfxB = rootEl.querySelector('#cms-sfx-mute-btn');
      if (sfxB) sfxB.classList.toggle('active', !!incoming.noise.sfxMuted);
    }
    if (incoming.presentationOpen !== undefined) {
      const presB = rootEl.querySelector('#cms-pres-btn');
      if (presB) presB.classList.toggle('active', !!incoming.presentationOpen);
    }

    // Timer readout
    const timerEl = rootEl.querySelector('#cms-timer-display');
    if (timerEl && state.timer) {
      const rem = Math.max(0, Number(state.timer.remaining || 0));
      const m = Math.floor(rem / 60);
      const s = rem % 60;
      timerEl.textContent = (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s + (state.timer.running ? ' (ON)' : '');
    }

    // Picked student banner
    const pickedEl = rootEl.querySelector('#cms-picked-banner');
    if (pickedEl) {
      if (state.lastPicked && state.lastPicked.name) {
        pickedEl.style.display = 'flex';
        pickedEl.innerHTML =
          '<span>Picked: <strong>' + _esc(state.lastPicked.name) + '</strong></span>' +
          '<div style="display:flex;gap:6px;">' +
            '<button type="button" class="btn-neo-sm accent-green" id="cms-picked-plus">+1</button>' +
            '<button type="button" class="btn-neo-sm accent-red" id="cms-picked-minus">-1</button>' +
          '</div>';
        pickedEl.querySelector('#cms-picked-plus').addEventListener('click', function () {
          ctx.sendAction('score', { studentId: state.lastPicked.id, groupName: activeGroup, delta: 1 }).catch(function () {});
        });
        pickedEl.querySelector('#cms-picked-minus').addEventListener('click', function () {
          ctx.sendAction('score', { studentId: state.lastPicked.id, groupName: activeGroup, delta: -1 }).catch(function () {});
        });
      } else {
        pickedEl.style.display = 'none';
      }
    }

    // Group tabs
    const tabsEl = rootEl.querySelector('#cms-group-tabs');
    if (tabsEl) {
      tabsEl.innerHTML = '';
      (state.groupNames || []).forEach(function (name) {
        const tab = document.createElement('button');
        tab.type = 'button';
        tab.className = 'sub-tab' + (name === activeGroup ? ' active' : '');
        tab.textContent = (state.groupLabels && state.groupLabels[name]) || name;
        tab.addEventListener('click', function () {
          activeGroup = name;
          ctx.sendAction('select_group', { groupName: name, payload: { groupName: name } }).catch(function () {});
          render({}, ctx);
        });
        tabsEl.appendChild(tab);
      });
    }

    // Student list
    const listEl = rootEl.querySelector('#cms-student-list');
    const emptyEl = rootEl.querySelector('#cms-empty');
    if (!listEl) return;
    const students = state.groups[activeGroup] || [];
    listEl.innerHTML = '';
    if (emptyEl) emptyEl.style.display = (viewMode === 'students' && students.length === 0) ? 'block' : 'none';

    students.forEach(function (s) {
      const card = document.createElement('div');
      card.className = 'student-card' + (s.isAbsent ? ' absent' : '');

      const main = document.createElement('div');
      main.className = 'student-main';

      const info = document.createElement('div');
      info.className = 'student-info';
      const nameEl = document.createElement('div');
      nameEl.className = 'student-name';
      nameEl.textContent = s.name + (s.isFlagged ? ' [Flag]' : '');
      info.appendChild(nameEl);

      const availBadges = (state.badgeDefinitions || []).filter(function (b) { return !b.isBuiltin; });
      const badges = s.badges || [];
      let picker = null;
      if (badges.length > 0 || availBadges.length > 0) {
        const bRow = document.createElement('div');
        bRow.className = 'badge-row';
        badges.forEach(function (b) {
          const chip = document.createElement('span');
          chip.className = 'badge-chip ' + (b.tone === 'negative' ? 'neg' : 'pos');
          chip.textContent = b.icon + ' ' + b.label;
          chip.addEventListener('click', function () {
            ctx.sendAction('badge_remove', { studentId: s.id, groupName: activeGroup, icon: b.icon }).catch(function () {});
          });
          bRow.appendChild(chip);
        });
        if (availBadges.length > 0) {
          picker = document.createElement('div');
          picker.className = 'badge-picker';
          availBadges.forEach(function (b) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'badge-btn ' + (b.tone === 'negative' ? 'neg' : 'pos');
            btn.textContent = b.icon + ' ' + b.label;
            btn.addEventListener('click', function () {
              ctx.sendAction('badge_add', { studentId: s.id, groupName: activeGroup, icon: b.icon, label: b.label, tone: b.tone }).catch(function () {});
              picker.classList.remove('open');
            });
            picker.appendChild(btn);
          });
          const addBtn = document.createElement('button');
          addBtn.type = 'button';
          addBtn.className = 'badge-add-btn';
          addBtn.textContent = '+';
          addBtn.addEventListener('click', function () { picker.classList.toggle('open'); });
          bRow.appendChild(addBtn);
        }
        const absBtn = document.createElement('button');
        absBtn.type = 'button';
        absBtn.className = 'badge-add-btn';
        absBtn.textContent = s.isAbsent ? 'Here' : 'Abs';
        absBtn.addEventListener('click', function () {
          ctx.sendAction('toggle_absent', { studentId: s.id, groupName: activeGroup }).catch(function () {});
        });
        bRow.appendChild(absBtn);

        info.appendChild(bRow);
      }

      main.appendChild(info);

      const pp = document.createElement('span');
      pp.className = 'score-pill plus';
      pp.textContent = '+' + (s.pluses || 0);
      main.appendChild(pp);

      const mm = document.createElement('span');
      mm.className = 'score-pill minus';
      mm.textContent = '-' + (s.minuses || 0);
      main.appendChild(mm);

      const btnMinus = document.createElement('button');
      btnMinus.type = 'button';
      btnMinus.className = 'btn-score btn-minus';
      btnMinus.textContent = '-';
      btnMinus.addEventListener('click', function () {
        s.minuses = (s.minuses || 0) + 1;
        mm.textContent = '-' + s.minuses;
        ctx.sendAction('score', { studentId: s.id, groupName: activeGroup, delta: -1 }).catch(function () {});
      });
      main.appendChild(btnMinus);

      const btnPlus = document.createElement('button');
      btnPlus.type = 'button';
      btnPlus.className = 'btn-score btn-plus';
      btnPlus.textContent = '+';
      btnPlus.addEventListener('click', function () {
        s.pluses = (s.pluses || 0) + 1;
        pp.textContent = '+' + s.pluses;
        ctx.sendAction('score', { studentId: s.id, groupName: activeGroup, delta: 1 }).catch(function () {});
      });
      main.appendChild(btnPlus);

      card.appendChild(main);
      if (picker) card.appendChild(picker);
      listEl.appendChild(card);
    });
  }

  if (global.RemoteCore) {
    global.RemoteCore.registerView('class-management', { mount: mount, render: render });
  }
})(window);
