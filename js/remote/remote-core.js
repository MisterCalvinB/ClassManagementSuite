/**
 * js/remote/remote-core.js
 * Modular Multi-App Phone Remote shell: WS auth, reconnect, cmdId acks,
 * window switcher, Auto-Follow toggle, and first-run guided tour.
 */
(function (global) {
  'use strict';

  const params = new URLSearchParams(location.search);
  let token = (params.get('t') || '').toUpperCase().trim();
  let ws = null;
  let wsConnected = false;
  let authenticated = false;
  let reconnectTimer = null;
  let reconnectDelay = 1000;
  let connectTimeout = null;
  let cmdSeq = 0;

  const pendingCmds = {}; // cmdId -> { studentId, resolve, reject, timer }
  const pendingStudentIds = new Set();

  let windowsList = []; // [{ windowId, app, title }]
  let focusedWindowId = null;
  let selectedWindowId = null;
  let followFocus = true;
  const statesByWindow = {}; // windowId -> stateEnvelope
  let legacyCmsState = null;

  const viewsRegistry = {}; // appId -> { mount(container, ctx), render(state, ctx), destroy() }
  let mountedAppId = null;

  // DOM refs
  const overlay = document.getElementById('overlay');
  const overlaySpin = document.getElementById('overlay-spinner');
  const overlayStatus = document.getElementById('overlay-status');
  const tokenForm = document.getElementById('token-form');
  const tokenInput = document.getElementById('token-input');
  const overlayMsg = document.getElementById('overlay-msg');
  const reconnectBanner = document.getElementById('reconnect-banner');
  const topBar = document.getElementById('top-bar');
  const connDot = document.getElementById('conn-dot');
  const connLabel = document.getElementById('conn-label');
  const appTabsWrap = document.getElementById('app-tabs-wrap');
  const appTabs = document.getElementById('app-tabs');
  const followToggleBtn = document.getElementById('follow-focus-btn');
  const helpTourBtn = document.getElementById('remote-help-btn');
  const viewRoot = document.getElementById('remote-view-root');
  const toastEl = document.getElementById('toast');

  let toastTimer = null;
  function showToast(msg, isErr) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.className = 'show' + (isErr ? ' err' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.className = ''; }, 2000);
  }

  function wsUrl() {
    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    return proto + '://' + location.host + '/cms-ws';
  }

  function connect() {
    if (ws) { try { ws.close(); } catch (_) {} }
    clearTimeout(connectTimeout);
    connectTimeout = setTimeout(function () {
      if (!wsConnected) {
        overlaySpin.style.display = 'none';
        overlayStatus.textContent = 'Cannot reach the classroom computer.';
        const hint = document.getElementById('overlay-hint');
        if (hint) hint.style.display = 'block';
        if (!token) tokenForm.style.display = 'flex';
      }
    }, 8000);

    ws = new WebSocket(wsUrl());

    ws.onopen = function () {
      wsConnected = true;
      reconnectDelay = 1000;
      clearTimeout(connectTimeout);
      const hint = document.getElementById('overlay-hint');
      if (hint) hint.style.display = 'none';
      reconnectBanner.style.display = 'none';
      connDot.className = 'connected';
      connLabel.textContent = 'Connected';
      if (token) {
        ws.send(JSON.stringify({ type: 'auth', token: token }));
        overlayStatus.textContent = 'Connecting...';
      } else {
        overlaySpin.style.display = 'none';
        overlayStatus.style.display = 'none';
        tokenForm.style.display = 'flex';
      }
    };

    ws.onmessage = function (e) {
      let msg;
      try { msg = JSON.parse(e.data); } catch (_) { return; }
      handleMsg(msg);
    };

    ws.onclose = function () {
      wsConnected = false;
      connDot.className = 'disconnected';
      connLabel.textContent = 'Disconnected';
      if (authenticated) {
        reconnectBanner.style.display = 'block';
        scheduleReconnect();
      } else if (token) {
        overlaySpin.style.display = 'none';
        overlayStatus.textContent = 'Connection lost.';
        tokenForm.style.display = 'flex';
        scheduleReconnect();
      } else {
        scheduleReconnect();
      }
    };

    ws.onerror = function () {};
  }

  function scheduleReconnect() {
    clearTimeout(reconnectTimer);
    reconnectTimer = setTimeout(connect, reconnectDelay);
    reconnectDelay = Math.min(reconnectDelay * 1.5, 8000);
  }

  function sendAction(app, action, extra) {
    if (!authenticated || !wsConnected || !ws || ws.readyState !== WebSocket.OPEN) {
      showToast('Not connected', true);
      return Promise.reject(new Error('Not connected'));
    }
    const cmdId = 'c' + (++cmdSeq);
    const msg = Object.assign({
      type: 'action',
      app: app,
      windowId: selectedWindowId,
      action: action,
      cmdId: cmdId
    }, extra || {});

    const trackStudentId = extra && extra.studentId != null ? extra.studentId : null;
    if (trackStudentId != null) pendingStudentIds.add(trackStudentId);

    return new Promise(function (resolve, reject) {
      const timer = setTimeout(function () {
        if (trackStudentId != null) pendingStudentIds.delete(trackStudentId);
        delete pendingCmds[cmdId];
        reject(new Error('Timed out'));
      }, 6000);
      pendingCmds[cmdId] = { studentId: trackStudentId, resolve: resolve, reject: reject, timer: timer };
      try {
        ws.send(JSON.stringify(msg));
      } catch (e) {
        clearTimeout(timer);
        if (trackStudentId != null) pendingStudentIds.delete(trackStudentId);
        delete pendingCmds[cmdId];
        reject(e);
      }
    });
  }

  function _appShortLabel(appId) {
    if (appId === 'class-management') return 'Class';
    if (appId === 'board') return 'Board';
    if (appId === 'learning-tools') return 'Games';
    return appId;
  }

  function renderAppTabs() {
    if (!appTabs || !appTabsWrap) return;
    if (windowsList.length === 0) {
      appTabsWrap.style.display = 'none';
      return;
    }
    appTabsWrap.style.display = 'flex';
    appTabs.innerHTML = '';
    windowsList.forEach(function (w) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'app-tab-btn' + (Number(w.windowId) === Number(selectedWindowId) ? ' active' : '');
      btn.textContent = _appShortLabel(w.app);
      btn.title = w.title || w.app;
      btn.addEventListener('click', function () {
        followFocus = false;
        _updateFollowBtn();
        selectedWindowId = w.windowId;
        renderAppTabs();
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'select_window', windowId: w.windowId }));
        }
        renderActiveView();
      });
      appTabs.appendChild(btn);
    });
  }

  function _updateFollowBtn() {
    if (!followToggleBtn) return;
    followToggleBtn.classList.toggle('active', followFocus);
    followToggleBtn.textContent = followFocus ? 'Auto: ON' : 'Auto: OFF';
  }

  function renderActiveView() {
    let targetWin = windowsList.find(function (w) { return Number(w.windowId) === Number(selectedWindowId); });
    if (!targetWin && windowsList.length > 0) {
      targetWin = windowsList[0];
      selectedWindowId = targetWin.windowId;
    }

    const appId = targetWin ? targetWin.app : 'class-management';
    const stateEnv = (selectedWindowId != null && statesByWindow[String(selectedWindowId)])
      ? statesByWindow[String(selectedWindowId)]
      : legacyCmsState;

    const view = viewsRegistry[appId];
    if (!view) {
      viewRoot.innerHTML = '<div class="empty-card">Waiting for ' + appId + ' state...</div>';
      return;
    }

    const ctx = {
      sendAction: function (action, extra) { return sendAction(appId, action, extra); },
      showToast: showToast,
      pendingStudentIds: pendingStudentIds
    };

    if (mountedAppId !== appId) {
      if (mountedAppId && viewsRegistry[mountedAppId] && typeof viewsRegistry[mountedAppId].destroy === 'function') {
        try { viewsRegistry[mountedAppId].destroy(); } catch (_) {}
      }
      viewRoot.innerHTML = '';
      mountedAppId = appId;
      if (typeof view.mount === 'function') view.mount(viewRoot, ctx);
    }

    if (stateEnv && typeof view.render === 'function') {
      view.render(stateEnv.payload ? stateEnv.payload : stateEnv, ctx);
    }
  }

  function handleMsg(msg) {
    if (msg.type === 'auth_ok') {
      authenticated = true;
      overlay.style.display = 'none';
      topBar.style.display = 'flex';
      connDot.className = 'connected';
      connLabel.textContent = 'Live';
      _maybeShowPhoneTour();
    } else if (msg.type === 'auth_fail') {
      overlayMsg.textContent = msg.reason || 'Invalid code';
      tokenForm.style.display = 'flex';
      overlaySpin.style.display = 'none';
      overlayStatus.style.display = 'none';
      token = '';
    } else if (msg.type === 'windows') {
      windowsList = Array.isArray(msg.windows) ? msg.windows : [];
      focusedWindowId = msg.focusedWindowId != null ? msg.focusedWindowId : null;
      if (followFocus && focusedWindowId != null) {
        selectedWindowId = focusedWindowId;
      } else if (selectedWindowId == null && windowsList.length > 0) {
        selectedWindowId = focusedWindowId || windowsList[0].windowId;
      }
      renderAppTabs();
      renderActiveView();
    } else if (msg.type === 'state') {
      const app = msg.app || 'class-management';
      if (msg.windowId != null) {
        statesByWindow[String(msg.windowId)] = msg;
        if (!windowsList.some(function (w) { return Number(w.windowId) === Number(msg.windowId); })) {
          windowsList.push({ windowId: msg.windowId, app: app, title: msg.title || app });
          renderAppTabs();
        }
        if (selectedWindowId == null) selectedWindowId = msg.windowId;
      } else {
        legacyCmsState = msg;
      }
      if (selectedWindowId == null || Number(msg.windowId) === Number(selectedWindowId) || msg.windowId == null) {
        renderActiveView();
      }
    } else if (msg.type === 'ping_test') {
      showToast(msg.message || 'Connection OK!');
      document.body.classList.add('ping-flash');
      setTimeout(function () { document.body.classList.remove('ping-flash'); }, 700);
    } else if (msg.type === 'ack') {
      const p = pendingCmds[msg.cmdId];
      if (p) {
        clearTimeout(p.timer);
        if (p.studentId != null) pendingStudentIds.delete(p.studentId);
        delete pendingCmds[msg.cmdId];
        p.resolve && p.resolve(msg);
      }
    } else if (msg.type === 'error') {
      const p = pendingCmds[msg.cmdId];
      if (p) {
        clearTimeout(p.timer);
        if (p.studentId != null) pendingStudentIds.delete(p.studentId);
        delete pendingCmds[msg.cmdId];
        p.reject && p.reject(new Error(msg.reason));
      }
      showToast(msg.reason || 'Error', true);
    }
  }

  // ── First-Run 3-Card Phone Tour ───────────────────────────────────────────
  const TOUR_KEY = 'cmt-remote-phone-tour-v1';
  const TOUR_CARDS = [
    {
      title: '1. Switch Apps or Auto-Follow',
      body: 'Use the tabs at the top to switch between Class Management, Board, and Games. Keep "Auto: ON" to follow whichever window you click on your computer.'
    },
    {
      title: '2. Tap to Control Live',
      body: 'Award +1/-1 and pick random students in Class Management, flip Board slides or send quick notes, and pace Games & Multiplayer Quizzes from anywhere in the room.'
    },
    {
      title: '3. Save to Home Screen',
      body: 'iPhone: tap Share then "Add to Home Screen". Android: tap the browser menu then "Add to Home screen" for one-tap access next time.'
    }
  ];

  function showPhoneTour() {
    let idx = 0;
    let modal = document.getElementById('phone-tour-modal');
    if (modal) modal.remove();
    modal = document.createElement('div');
    modal.id = 'phone-tour-modal';
    modal.className = 'phone-tour-overlay';
    modal.innerHTML =
      '<div class="phone-tour-card">' +
        '<div class="phone-tour-step" id="pt-step-label"></div>' +
        '<h3 id="pt-title"></h3>' +
        '<p id="pt-body"></p>' +
        '<div class="phone-tour-actions">' +
          '<button type="button" id="pt-skip" class="btn-neo-sm">Skip</button>' +
          '<button type="button" id="pt-next" class="btn-neo-sm primary">Next</button>' +
        '</div>' +
      '</div>';
    document.body.appendChild(modal);

    function draw() {
      const c = TOUR_CARDS[idx];
      modal.querySelector('#pt-step-label').textContent = (idx + 1) + ' / ' + TOUR_CARDS.length;
      modal.querySelector('#pt-title').textContent = c.title;
      modal.querySelector('#pt-body').textContent = c.body;
      modal.querySelector('#pt-next').textContent = idx === TOUR_CARDS.length - 1 ? 'Got it' : 'Next';
    }
    function closeTour() {
      try { localStorage.setItem(TOUR_KEY, '1'); } catch (_) {}
      modal.remove();
    }
    modal.querySelector('#pt-skip').addEventListener('click', closeTour);
    modal.querySelector('#pt-next').addEventListener('click', function () {
      if (idx < TOUR_CARDS.length - 1) { idx += 1; draw(); }
      else closeTour();
    });
    draw();
  }

  function _maybeShowPhoneTour() {
    try {
      if (localStorage.getItem(TOUR_KEY) === '1') return;
    } catch (_) {}
    showPhoneTour();
  }

  // Event bindings
  if (followToggleBtn) {
    _updateFollowBtn();
    followToggleBtn.addEventListener('click', function () {
      followFocus = !followFocus;
      _updateFollowBtn();
      if (followFocus && focusedWindowId != null) {
        selectedWindowId = focusedWindowId;
        renderAppTabs();
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'select_window', windowId: selectedWindowId }));
        }
        renderActiveView();
      }
    });
  }

  if (helpTourBtn) {
    helpTourBtn.addEventListener('click', showPhoneTour);
  }

  const tokenSubmit = document.getElementById('token-submit');
  if (tokenSubmit && tokenInput) {
    function submitToken() {
      const val = tokenInput.value.toUpperCase().trim();
      if (val.length < 4) {
        overlayMsg.textContent = 'Please enter the 6-character code.';
        return;
      }
      token = val;
      overlayMsg.textContent = '';
      if (wsConnected && ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'auth', token: token }));
        overlayStatus.style.display = 'block';
        overlayStatus.textContent = 'Connecting...';
      } else {
        connect();
      }
    }
    tokenSubmit.addEventListener('click', submitToken);
    tokenInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') submitToken();
    });
  }

  global.RemoteCore = {
    registerView: function (appId, viewImpl) {
      viewsRegistry[appId] = viewImpl;
    }
  };

  connect();
})(window);
