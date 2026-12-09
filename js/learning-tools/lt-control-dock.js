// ================================================================
// LEARNING TOOLS — UNIFIED FLOATING TEACHER CONTROL DOCK
// Modeled after Class Management's #cms-unified-dock
// ================================================================

let _ltDockCollapsed = false;
let _ltDockPos = null;
let _ltDockOpenPopover = null; // 'team' | 'pts' | null

function _ltDockT(key, fallback) {
  if (typeof window.t === 'function') {
    const val = window.t(key);
    if (val && val !== key) return val;
  }
  return fallback;
}

function _ltIsDockAllowed() {
  if (typeof LT_PRESENTATION_QUERY !== 'undefined' && LT_PRESENTATION_QUERY) return false;
  if (typeof WW_PRESENTATION_QUERY !== 'undefined' && WW_PRESENTATION_QUERY) return false;
  if (document.body.classList.contains('lt-project-mode') || document.body.classList.contains('ww-project-mode')) return false;
  return true;
}

function _ltIsSectionPresentable(sectionId) {
  if (!sectionId) return false;
  return sectionId.endsWith('-game-section')
    || sectionId === 'story-section'
    || sectionId === 'dictation-section'
    || sectionId === 'order-sentences-section'
    || sectionId === 'quiz-section'
    || sectionId === 'werewolf-section';
}

function _ltCloseDockPopovers() {
  _ltDockOpenPopover = null;
  const teamPop = document.getElementById('lt-dock-team-popover');
  const ptsPop = document.getElementById('lt-dock-pts-popover');
  if (teamPop) teamPop.classList.remove('open');
  if (ptsPop) ptsPop.classList.remove('open');
}

function _ltToggleDockPopover(which) {
  const next = _ltDockOpenPopover === which ? null : which;
  _ltCloseDockPopovers();
  if (!next) return;
  _ltDockOpenPopover = next;
  const pop = document.getElementById(next === 'team' ? 'lt-dock-team-popover' : 'lt-dock-pts-popover');
  if (pop) pop.classList.add('open');
}

function _ltSyncDockClearance() {
  const dock = document.getElementById('lt-control-dock');
  if (!dock || !_ltIsDockAllowed() || dock.style.display === 'none') {
    document.body.classList.remove('lt-dock-active');
    document.body.style.setProperty('--lt-dock-clearance', '0px');
    return;
  }
  document.body.classList.add('lt-dock-active');
  const rect = dock.getBoundingClientRect();
  const nearBottom = !dock.style.top || rect.bottom >= window.innerHeight - 140;
  const clearance = nearBottom ? Math.max(0, Math.ceil(window.innerHeight - rect.top + 14)) : 0;
  document.body.style.setProperty('--lt-dock-clearance', clearance + 'px');
}

function _ltRenderDockTeamPopover() {
  const pop = document.getElementById('lt-dock-team-popover');
  if (!pop) return;
  pop.innerHTML = '';
  if (!Array.isArray(teams) || teams.length === 0) return;

  teams.forEach((tm, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'lt-dock-pop-item' + (idx === currentTeamIdx ? ' active' : '');
    const dot = document.createElement('span');
    dot.className = 'team-color-dot';
    dot.style.background = tm.color || '#333333';
    const nameSpan = document.createElement('span');
    nameSpan.className = 'lt-dock-pop-name';
    nameSpan.textContent = tm.name;
    const scoreSpan = document.createElement('strong');
    scoreSpan.textContent = `${tm.score} pts`;
    btn.appendChild(dot);
    btn.appendChild(nameSpan);
    btn.appendChild(scoreSpan);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (typeof switchToTeam === 'function') switchToTeam(idx);
      _ltCloseDockPopovers();
    });
    pop.appendChild(btn);
  });
}

function ltUpdateControlDock() {
  const dock = document.getElementById('lt-control-dock');
  if (!dock) return;

  if (!_ltIsDockAllowed()) {
    dock.style.display = 'none';
    _ltSyncDockClearance();
    return;
  }

  dock.style.display = 'flex';
  dock.classList.toggle('is-collapsed', _ltDockCollapsed);

  // --- Timer Segment ---
  const tRunning = typeof timerState !== 'undefined' && !!timerState.running;
  const tPaused = typeof timerState !== 'undefined' && !!timerState.paused;
  const tElapsed = typeof timerState !== 'undefined' ? (timerState.elapsed || 0) : 0;
  const mins = Math.floor(tElapsed / 60);
  const secs = tElapsed % 60;
  const timeStr = `${mins}:${secs.toString().padStart(2, '0')}`;

  let pct = 100;
  if (tRunning && typeof timerCfg !== 'undefined') {
    const grace = timerCfg.grace || 0;
    const interval = timerCfg.interval || 10;
    if (grace > 0 && tElapsed < grace) {
      pct = ((grace - tElapsed) / grace) * 100;
    } else if (interval > 0) {
      pct = 100 - (((tElapsed - grace) % interval) / interval) * 100;
    }
  }
  const isWarning = tRunning && !tPaused && pct < 40 && pct >= 20;
  const isDanger = tRunning && !tPaused && pct < 20;

  const readout = document.getElementById('lt-dock-timer-readout');
  const timerText = document.getElementById('lt-dock-timer-text');
  if (timerText) {
    timerText.textContent = tPaused ? `${timeStr} (${_ltDockT('timerPausedTag', 'Paused')})` : timeStr;
  }
  if (readout) {
    readout.classList.toggle('running', tRunning && !tPaused && !isWarning && !isDanger);
    readout.classList.toggle('paused', tRunning && tPaused);
    readout.classList.toggle('warning', isWarning);
    readout.classList.toggle('danger', isDanger);
  }

  const playBtn = document.getElementById('lt-dock-timer-play-btn');
  const playIcon = document.getElementById('lt-dock-timer-play-icon');
  const playLbl = document.getElementById('lt-dock-timer-play-label');
  if (playBtn && playIcon) {
    const showPause = tRunning && !tPaused;
    playIcon.src = showPause ? '../assets/icons/pause.svg' : '../assets/icons/play.svg';
    playBtn.title = showPause ? _ltDockT('btnPauseTimer', 'Pause Timer') : (tRunning ? _ltDockT('btnResumeTimer', 'Resume Timer') : _ltDockT('ltDockStartTimer', 'Start Timer'));
    if (playLbl) {
      playLbl.textContent = showPause
        ? _ltDockT('ltDockPauseShort', 'Pause')
        : (tRunning ? _ltDockT('ltDockResumeShort', 'Resume') : _ltDockT('ltDockStartShort', 'Start'));
    }
  }

  const stopBtn = document.getElementById('lt-dock-timer-stop-btn');
  const resetBtn = document.getElementById('lt-dock-timer-reset-btn');
  if (stopBtn) stopBtn.style.display = tRunning ? 'inline-flex' : 'none';
  if (resetBtn) resetBtn.style.display = tRunning ? 'inline-flex' : 'none';

  // --- Team & Points Segment ---
  const hasTeams = Array.isArray(teams) && teams.length > 0;
  const teamSeg = document.getElementById('lt-dock-team-seg');
  const sepTeam = document.getElementById('lt-dock-sep-team');
  if (teamSeg) teamSeg.style.display = hasTeams ? 'inline-flex' : 'none';
  if (sepTeam) sepTeam.style.display = hasTeams ? 'block' : 'none';

  if (hasTeams) {
    const activeTm = teams[currentTeamIdx] || teams[0];
    const teamDot = document.getElementById('lt-dock-team-dot');
    const teamName = document.getElementById('lt-dock-team-name');
    const teamScore = document.getElementById('lt-dock-team-score');
    if (teamDot) teamDot.style.background = activeTm.color || '#333333';
    if (teamName) teamName.textContent = activeTm.name || '';
    if (teamScore) teamScore.textContent = String(activeTm.score);

    const markCorrectBtn = document.getElementById('lt-dock-mark-correct-btn');
    if (markCorrectBtn) {
      const canMark = typeof activeSection !== 'undefined' && typeof _ltCanMarkCurrentWordCorrect === 'function' && _ltCanMarkCurrentWordCorrect(activeSection);
      markCorrectBtn.style.display = canMark ? 'inline-flex' : 'none';
    }

    const nextTurnBtn = document.getElementById('lt-dock-next-turn-btn');
    if (nextTurnBtn) {
      const inGame = typeof activeSection !== 'undefined' && activeSection !== 'main-menu';
      nextTurnBtn.style.display = (inGame && teams.length >= 2) ? 'inline-flex' : 'none';
    }

    const pickBtn = document.getElementById('lt-dock-pick-student-btn');
    const pickedEl = document.getElementById('lt-dock-picked-student');
    const classStudents = typeof _getActiveClassStudentList === 'function' ? _getActiveClassStudentList() : [];
    const showPick = classStudents.length > 0 && typeof activeSection !== 'undefined' && activeSection !== 'main-menu';
    if (pickBtn) pickBtn.style.display = showPick ? 'inline-flex' : 'none';
    if (pickedEl) {
      if (showPick && typeof teamPickedStudent === 'string' && teamPickedStudent) {
        pickedEl.textContent = teamPickedStudent;
        pickedEl.style.display = 'inline-flex';
      } else {
        pickedEl.textContent = '';
        pickedEl.style.display = 'none';
      }
    }

    _ltRenderDockTeamPopover();
  } else if (_ltDockOpenPopover) {
    _ltCloseDockPopovers();
  }

  // --- Audio & Screen Segments ---
  const isMuted = typeof soundMuted !== 'undefined' && !!soundMuted;
  const muteIcon = document.getElementById('lt-dock-mute-icon');
  const muteLbl = document.getElementById('lt-dock-mute-label');
  const muteBtn = document.getElementById('lt-dock-mute-btn');
  if (muteIcon) {
    muteIcon.src = isMuted ? '../assets/icons/mute.svg' : '../assets/icons/volume.svg';
  }
  if (muteLbl) {
    muteLbl.textContent = isMuted ? _ltDockT('ltDockMutedShort', 'Muted') : _ltDockT('ltDockMuteShort', 'Sound');
  }
  if (muteBtn) {
    muteBtn.classList.toggle('is-muted', isMuted);
  }

  const presActive = typeof presentationState !== 'undefined' && !!presentationState.active;
  const presFrozen = typeof presentationState !== 'undefined' && !!presentationState.frozen;
  const canPresent = typeof activeSection !== 'undefined' && _ltIsSectionPresentable(activeSection);

  const screenSeg = document.getElementById('lt-dock-screen-seg');
  if (screenSeg) {
    screenSeg.style.display = (presActive || canPresent) ? 'inline-flex' : 'none';
  }

  const presStartBtn = document.getElementById('lt-dock-pres-btn');
  const presControls = document.getElementById('lt-dock-pres-controls');
  if (presStartBtn) {
    presStartBtn.style.display = (!presActive && canPresent) ? 'inline-flex' : 'none';
  }
  if (presControls) {
    presControls.style.display = presActive ? 'inline-flex' : 'none';
    const freezeBtn = presControls.querySelector('[data-pres-action="freeze"]');
    if (freezeBtn) freezeBtn.classList.toggle('is-frozen', presFrozen);
    const freezeLbl = document.getElementById('lt-dock-pres-freeze-label');
    if (freezeLbl) {
      freezeLbl.textContent = presFrozen ? _ltDockT('ltDockUnfreezeShort', 'Unfreeze') : _ltDockT('ltDockFreezeShort', 'Freeze');
    }
  }

  // --- Collapsed Badge ---
  const colBadge = document.getElementById('lt-dock-collapsed-badge');
  const colTimer = document.getElementById('lt-dock-collapsed-timer');
  const colTeam = document.getElementById('lt-dock-collapsed-team');
  const colDot = document.getElementById('lt-dock-collapsed-dot');
  const colScore = document.getElementById('lt-dock-collapsed-score');
  if (colBadge) colBadge.style.display = _ltDockCollapsed ? 'inline-flex' : 'none';
  if (colTimer) colTimer.textContent = timeStr;
  if (colTeam && colDot && colScore) {
    if (hasTeams) {
      const tm = teams[currentTeamIdx] || teams[0];
      colTeam.style.display = 'inline-flex';
      colDot.style.background = tm.color || '#333333';
      colScore.textContent = String(tm.score);
    } else {
      colTeam.style.display = 'none';
    }
  }

  const collapseBtn = document.getElementById('lt-dock-collapse-btn');
  const collapseIcon = document.getElementById('lt-dock-collapse-icon');
  if (collapseIcon) {
    collapseIcon.src = _ltDockCollapsed ? '../assets/icons/maximize.svg' : '../assets/icons/minimize.svg';
  }
  if (collapseBtn) {
    collapseBtn.title = _ltDockCollapsed ? _ltDockT('ltDockExpand', 'Expand control bar') : _ltDockT('ltDockCollapse', 'Collapse control bar');
  }

  _ltSyncDockClearance();
}

function _ltClampDockToViewport() {
  const dock = document.getElementById('lt-control-dock');
  if (!dock || dock.style.display === 'none') {
    _ltSyncDockClearance();
    return;
  }
  if (window.innerWidth <= 720) {
    dock.style.left = '';
    dock.style.top = '';
    dock.style.right = '';
    dock.style.bottom = '';
    _ltSyncDockClearance();
    return;
  }
  if (!dock.style.left && !dock.style.top) {
    _ltSyncDockClearance();
    return;
  }
  const rect = dock.getBoundingClientRect();
  const pad = 8;
  const maxLeft = Math.max(pad, window.innerWidth - rect.width - pad);
  const maxTop = Math.max(pad, window.innerHeight - rect.height - pad);
  const newLeft = Math.min(maxLeft, Math.max(pad, rect.left));
  const newTop = Math.min(maxTop, Math.max(pad, rect.top));
  dock.style.left = newLeft + 'px';
  dock.style.top = newTop + 'px';
  dock.style.right = 'auto';
  dock.style.bottom = 'auto';
  _ltDockPos = { left: newLeft, top: newTop };
  _ltSyncDockClearance();
}

function ltInitControlDock() {
  const dock = document.getElementById('lt-control-dock');
  if (!dock || dock.dataset.dockBound) return;
  dock.dataset.dockBound = '1';

  try {
    _ltDockCollapsed = sessionStorage.getItem('lt_dock_collapsed') === '1';
  } catch (_) { }

  // Dragging (60fps rAF throttled, skipping interactive controls)
  let pos1 = 0, pos2 = 0, pos3 = 0, pos4 = 0;
  let dockDragRaf = null;
  let hasDragged = false;

  function onDragStart(e) {
    if (window.innerWidth <= 720) return;
    if (e.target && (e.target.closest('button') || e.target.closest('input') || e.target.closest('.lt-dock-popover') || e.target.closest('.lt-dock-readout'))) return;
    hasDragged = false;
    if (e.type === 'touchstart') {
      pos3 = e.touches[0].clientX;
      pos4 = e.touches[0].clientY;
    } else {
      pos3 = e.clientX;
      pos4 = e.clientY;
    }
    document.addEventListener('mousemove', onDragMove);
    document.addEventListener('mouseup', onDragEnd);
    document.addEventListener('touchmove', onDragMove, { passive: false });
    document.addEventListener('touchend', onDragEnd);
  }

  function onDragMove(e) {
    if (e.cancelable) e.preventDefault();
    const clientX = e.type === 'touchmove' ? e.touches[0].clientX : e.clientX;
    const clientY = e.type === 'touchmove' ? e.touches[0].clientY : e.clientY;
    pos1 = pos3 - clientX;
    pos2 = pos4 - clientY;
    pos3 = clientX;
    pos4 = clientY;
    if (!hasDragged && (Math.abs(pos1) > 2 || Math.abs(pos2) > 2)) {
      hasDragged = true;
      dock.classList.add('is-dragging');
    }
    if (!hasDragged) return;
    if (!dockDragRaf) {
      dockDragRaf = requestAnimationFrame(() => {
        dockDragRaf = null;
        const rect = dock.getBoundingClientRect();
        const pad = 8;
        const maxLeft = Math.max(pad, window.innerWidth - rect.width - pad);
        const maxTop = Math.max(pad, window.innerHeight - rect.height - pad);
        const nextLeft = Math.min(maxLeft, Math.max(pad, rect.left - pos1));
        const nextTop = Math.min(maxTop, Math.max(pad, rect.top - pos2));
        dock.style.left = nextLeft + 'px';
        dock.style.top = nextTop + 'px';
        dock.style.right = 'auto';
        dock.style.bottom = 'auto';
        _ltDockPos = { left: nextLeft, top: nextTop };
      });
    }
  }

  function onDragEnd() {
    if (dockDragRaf) { cancelAnimationFrame(dockDragRaf); dockDragRaf = null; }
    dock.classList.remove('is-dragging');
    document.removeEventListener('mousemove', onDragMove);
    document.removeEventListener('mouseup', onDragEnd);
    document.removeEventListener('touchmove', onDragMove);
    document.removeEventListener('touchend', onDragEnd);
    _ltSyncDockClearance();
  }

  dock.addEventListener('mousedown', onDragStart);
  dock.addEventListener('touchstart', onDragStart, { passive: false });
  window.addEventListener('resize', _ltClampDockToViewport);

  // Control wiring
  const bind = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', (e) => { e.stopPropagation(); fn(e); });
  };

  bind('lt-dock-timer-readout', () => {
    if (typeof timerState !== 'undefined' && timerState.running && typeof timerTogglePause === 'function') timerTogglePause();
    else if (typeof timerOpenSettings === 'function') timerOpenSettings();
  });
  bind('lt-dock-timer-play-btn', () => {
    if (typeof timerState !== 'undefined' && timerState.running) {
      if (typeof timerTogglePause === 'function') timerTogglePause();
    } else if (typeof timerStart === 'function') {
      timerStart();
    }
  });
  bind('lt-dock-timer-stop-btn', () => { if (typeof timerStop === 'function') timerStop(); });
  bind('lt-dock-timer-reset-btn', () => { if (typeof timerReset === 'function') timerReset(); });
  bind('lt-dock-timer-settings-btn', () => { if (typeof timerOpenSettings === 'function') timerOpenSettings(); });

  bind('lt-dock-team-btn', () => { _ltToggleDockPopover('team'); });
  bind('lt-dock-pts-minus1', () => { if (typeof manualAwardPoints === 'function') manualAwardPoints(currentTeamIdx, -1); });
  bind('lt-dock-pts-plus1', () => { if (typeof manualAwardPoints === 'function') manualAwardPoints(currentTeamIdx, 1); });
  bind('lt-dock-pts-more-btn', () => { _ltToggleDockPopover('pts'); });

  const ptsPop = document.getElementById('lt-dock-pts-popover');
  if (ptsPop) {
    ptsPop.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('[data-dock-pts]') : null;
      if (!btn) return;
      e.stopPropagation();
      const val = btn.getAttribute('data-dock-pts');
      if (val === 'custom') {
        _ltCloseDockPopovers();
        if (typeof manualPromptPoints === 'function') manualPromptPoints(currentTeamIdx);
        return;
      }
      const pts = parseInt(val, 10);
      if (!isNaN(pts) && typeof manualAwardPoints === 'function') {
        manualAwardPoints(currentTeamIdx, pts);
      }
    });
  }

  bind('lt-dock-mark-correct-btn', () => {
    if (typeof markCurrentWordCorrect === 'function') markCurrentWordCorrect();
  });
  bind('lt-dock-next-turn-btn', () => {
    if (typeof activeSection !== 'undefined' && (activeSection === 'wordsearch-game-section' || activeSection === 'match-game-section')) {
      if (typeof wsNextTeamTurn === 'function') wsNextTeamTurn();
    } else if (typeof nextTeamTurn === 'function') {
      nextTeamTurn();
    }
  });
  bind('lt-dock-pick-student-btn', () => { if (typeof teamPickRandomStudent === 'function') teamPickRandomStudent(); });
  bind('lt-dock-mute-btn', () => { if (typeof toggleMute === 'function') toggleMute(); });
  bind('lt-dock-pres-btn', () => {
    if (typeof activeSection !== 'undefined' && typeof presentationToggle === 'function') {
      presentationToggle(activeSection);
    }
  });

  const presControls = document.getElementById('lt-dock-pres-controls');
  if (presControls) {
    presControls.addEventListener('click', (e) => {
      const btn = e.target && e.target.closest ? e.target.closest('[data-pres-action]') : null;
      if (!btn) return;
      e.stopPropagation();
      const cmd = btn.getAttribute('data-pres-action');
      if (cmd === 'close' && typeof presentationExit === 'function') presentationExit();
      else if (cmd === 'freeze' && typeof presentationToggleFreeze === 'function') presentationToggleFreeze();
      else if (cmd === 'resize' && typeof presentationResizeWindow === 'function') presentationResizeWindow();
      else if (cmd === 'left' && typeof presentationDockWindow === 'function') presentationDockWindow('left');
      else if (cmd === 'right' && typeof presentationDockWindow === 'function') presentationDockWindow('right');
    });
  }

  const toggleCollapse = () => {
    _ltDockCollapsed = !_ltDockCollapsed;
    _ltCloseDockPopovers();
    try { sessionStorage.setItem('lt_dock_collapsed', _ltDockCollapsed ? '1' : '0'); } catch (_) { }
    ltUpdateControlDock();
    _ltClampDockToViewport();
  };
  bind('lt-dock-collapse-btn', toggleCollapse);
  bind('lt-dock-collapsed-badge', toggleCollapse);

  document.addEventListener('click', (e) => {
    if (_ltDockOpenPopover && !dock.contains(e.target)) {
      _ltCloseDockPopovers();
    }
  });

  ltUpdateControlDock();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', ltInitControlDock);
} else {
  ltInitControlDock();
}
