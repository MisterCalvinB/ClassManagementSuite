// Local classroom server, CMS remote relay, and quiz multiplayer IPC handlers extracted from electron-main.js
'use strict';

function registerRemoteQuizIpc(ctx) {
  const {
    app,
    BrowserWindow,
    ipcMain,
    fs,
    path,
    http,
    os,
    crypto,
    spawn,
    ROOT_DIR,
    PAGE_FILES,
    isPresentationWindow,
    getLoadedPageFile,
    getRequestingPage,
    resolveAllowedTargetPath,
    auditLog
  } = ctx;

  // ─────────────────────────────────────────────────────────────────────────────
  // SHARED LOCAL CLASSROOM SERVER  (spawned child process, used by both CMS
  // remote and quiz / note features)
  // ─────────────────────────────────────────────────────────────────────────────

  let _localServerProc = null;
  let _localServerPort = 8787;

  function _localServerRunning() {
    return !!(_localServerProc && !_localServerProc.killed && _localServerProc.exitCode == null);
  }

  async function ensureLocalServerRunning(port) {
    const requestedPort = Number(port) || 8787;

    if (_localServerRunning()) {
      if (_localServerPort === requestedPort) {
        return { ok: true, port: _localServerPort };
      }
      if (_localServerProc) {
        try { _localServerProc.kill(); } catch (_) { }
        _localServerProc = null;
      }
    }

    const scriptPath = path.join(ROOT_DIR, 'js', 'server', 'classroom-server.js');

    try { await fs.access(scriptPath); } catch (_) { return { ok: false, error: 'classroom-server.js not found.' }; }

    _localServerPort = requestedPort;
    const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', PORT: String(requestedPort) };

    try {
      const child = spawn(process.execPath, [scriptPath], {
        cwd: ROOT_DIR, env, detached: false, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true
      });
      if (child.stdout && typeof auditLog === 'function') {
        child.stdout.on('data', (chunk) => {
          const lines = String(chunk || '').split(/\r?\n/).filter(Boolean);
          for (const line of lines) {
            auditLog({ level: 'server', source: 'server', message: line });
          }
        });
      }
      if (child.stderr && typeof auditLog === 'function') {
        child.stderr.on('data', (chunk) => {
          const lines = String(chunk || '').split(/\r?\n/).filter(Boolean);
          for (const line of lines) {
            auditLog({ level: 'error', source: 'server', message: line });
          }
        });
      }
      child.on('exit', (code) => {
        if (typeof auditLog === 'function') {
          auditLog({ level: 'server', source: 'server', message: `Classroom server exited (code=${code})` });
        }
        if (_localServerProc === child) _localServerProc = null;
      });
      child.on('error', (err) => {
        if (typeof auditLog === 'function') {
          auditLog({ level: 'error', source: 'server', message: `Classroom server error: ${err && err.message ? err.message : err}` });
        }
        if (_localServerProc === child) _localServerProc = null;
      });
      _localServerProc = child;
      if (typeof auditLog === 'function') {
        auditLog({ level: 'server', source: 'server', message: `Classroom server starting on port ${requestedPort}` });
      }

      // Brief wait for the server process to bind its port
      await new Promise(resolve => setTimeout(resolve, 450));

      // Best-effort: open Windows Firewall
      if (process.platform === 'win32') {
        const { exec } = require('child_process');
        const ruleName = 'CMT Classroom Server';
        exec(
          `netsh advfirewall firewall delete rule name="${ruleName}" >nul 2>&1 & ` +
          `netsh advfirewall firewall add rule name="${ruleName}" dir=in action=allow ` +
          `protocol=TCP localport=${requestedPort} profile=any`,
          () => { }
        );
      }

      return { ok: true, port: _localServerPort };
    } catch (err) {
      _localServerProc = null;
      return { ok: false, error: err && err.message ? err.message : 'Failed to start server.' };
    }
  }

  function stopLocalServerIfUnused() {
    if (_cmsRelayConnected) return; // keep the server alive while CMS is connected
    if (_localServerProc) { try { _localServerProc.kill(); } catch (_) { } _localServerProc = null; }
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // CMS REMOTE RELAY CLIENT
  // ─────────────────────────────────────────────────────────────────────────────

  let _cmsRelayWs = null;
  let _cmsRelayConnected = false;
  let _cmsRelayMode = 'local';   // 'local' | 'external'
  let _cmsRelayServerUrl = '';        // external server URL, kept for status responses
  let _remoteToken = null;      // 6-char student token shown to phones
  let _remoteHostSecret = null;      // host secret used to authenticate with relay
  let _cmsConnectedCount = 0;

  function _remoteGenToken() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let t = '';
    for (let i = 0; i < 6; i++) t += chars[Math.floor(Math.random() * chars.length)];
    return t;
  }

  function _remoteGenSecret() {
    return crypto.randomBytes(16).toString('hex');
  }

  function _remoteGetLocalIp() {
    const ifaces = os.networkInterfaces();
    // Words in adapter names that indicate virtual/tunnel/VPN adapters to skip
    const skipWords = ['wsl', 'hyper-v', 'vmware', 'virtualbox', 'docker',
      'vethernet', 'virtual', 'pseudo', 'tap-windows',
      'npcap', 'teredo', 'isatap', 'vpn', 'tunnel'];
    const candidates = [];
    for (const [name, addrs] of Object.entries(ifaces)) {
      for (const iface of addrs) {
        if (iface.family !== 'IPv4' || iface.internal) continue;
        const lname = name.toLowerCase();
        if (skipWords.some(w => lname.includes(w))) continue;
        // Score: prefer Wi-Fi, then Ethernet, then anything else
        const score =
          (lname.includes('wi-fi') || lname.includes('wifi') ||
            lname.includes('wireless') || lname.includes('wlan')) ? 3 :
            (lname.includes('ethernet') || lname.includes('local area')) ? 2 : 1;
        candidates.push({ ip: iface.address, score });
      }
    }
    candidates.sort((a, b) => b.score - a.score);
    return candidates.length > 0 ? candidates[0].ip : '127.0.0.1';
  }

  const _remoteHosts = new Map(); // webContentsId -> { win, wcId, app, title }
  const _hookedRemoteWins = new WeakSet();
  let _focusedRemoteWcId = null;

  function _cmsFindClassManagementWindow() {
    const mainWin = BrowserWindow.getAllWindows().find(
      w => !w.isDestroyed() && !isPresentationWindow(w) && getLoadedPageFile(w) === PAGE_FILES.classManagement
    );
    if (mainWin) return mainWin;
    return BrowserWindow.getAllWindows().find(
      w => !w.isDestroyed() && getLoadedPageFile(w) === PAGE_FILES.classManagement
    ) || null;
  }

  function _remoteBuildWindowsList() {
    const windows = [];
    for (const [wcId, entry] of _remoteHosts.entries()) {
      if (!entry.win || entry.win.isDestroyed()) {
        _remoteHosts.delete(wcId);
        continue;
      }
      windows.push({
        windowId: wcId,
        app: entry.app,
        title: entry.title || entry.app
      });
    }
    return {
      focusedWindowId: (_focusedRemoteWcId && _remoteHosts.has(_focusedRemoteWcId))
        ? _focusedRemoteWcId
        : (windows.length > 0 ? windows[0].windowId : null),
      windows
    };
  }

  function _remoteBroadcastWindows() {
    if (!_cmsRelayConnected || !_cmsRelayWs || _cmsRelayWs.readyState !== 1) return;
    const list = _remoteBuildWindowsList();
    try {
      _cmsRelayWs.send(JSON.stringify({
        type: 'host_windows',
        focusedWindowId: list.focusedWindowId,
        windows: list.windows
      }));
    } catch (_) { }
  }

  function _cmsNotifyStatus() {
    const payload = {
      running: _cmsRelayConnected,
      connected: _cmsConnectedCount > 0,
      count: _cmsConnectedCount
    };
    let notified = false;
    for (const [wcId, entry] of _remoteHosts.entries()) {
      if (!entry.win || entry.win.isDestroyed()) {
        _remoteHosts.delete(wcId);
        continue;
      }
      try {
        entry.win.webContents.send('remote:status', payload);
        notified = true;
      } catch (_) { }
    }
    if (!notified) {
      const win = _cmsFindClassManagementWindow();
      if (win && !win.isDestroyed()) {
        try { win.webContents.send('remote:status', payload); } catch (_) { }
      }
    }
  }

  const _REMOTE_ALLOWED_ACTIONS = {
    'class-management': new Set([
      'score', 'badge_add', 'badge_remove',
      'timer_start', 'timer_pause', 'timer_reset', 'timer_add', 'timer_set',
      'random_pick', 'toggle_absent', 'toggle_flag',
      'team_score', 'sound_play', 'toggle_presentation', 'select_group'
    ]),
    'board': new Set([
      'page_prev', 'page_next', 'page_goto',
      'zoom_in', 'zoom_out', 'zoom_fit',
      'focus_node', 'focus_group',
      'toggle_mirror', 'toggle_curtain', 'reveal_next', 'reveal_all',
      'media_toggle', 'quick_note', 'quick_photo'
    ]),
    'learning-tools': new Set([
      'flashcard_flip', 'item_next', 'item_prev', 'speak',
      'team_score', 'timer_toggle', 'timer_reset',
      'reveal_answer', 'switch_mode', 'switch_list',
      'quiz_start', 'quiz_next', 'quiz_reveal', 'quiz_end'
    ])
  };

  function _remoteFindTargetWindow(app, windowId) {
    if (windowId != null) {
      const entry = _remoteHosts.get(Number(windowId));
      if (entry && entry.win && !entry.win.isDestroyed()) return entry.win;
    }
    if (_focusedRemoteWcId != null) {
      const focused = _remoteHosts.get(_focusedRemoteWcId);
      if (focused && focused.win && !focused.win.isDestroyed() && focused.app === app) {
        return focused.win;
      }
    }
    for (const entry of _remoteHosts.values()) {
      if (entry.win && !entry.win.isDestroyed() && entry.app === app) {
        return entry.win;
      }
    }
    if (app === 'class-management') return _cmsFindClassManagementWindow();
    return null;
  }

  function _remoteSanitizeAction(msg) {
    const app = String(msg.app || 'class-management');
    const action = String(msg.action || '');
    const allowed = _REMOTE_ALLOWED_ACTIONS[app];
    if (!allowed || !allowed.has(action)) return null;

    const clean = { app, action };
    if (msg.windowId != null) clean.windowId = Number(msg.windowId);

    // Copy & bound common primitive fields
    if (msg.studentId !== undefined && msg.studentId !== null) clean.studentId = msg.studentId;
    if (typeof msg.groupName === 'string') clean.groupName = msg.groupName.substring(0, 128);
    if (msg.delta !== undefined) clean.delta = Number(msg.delta) < 0 ? -1 : 1;
    if (typeof msg.icon === 'string') clean.icon = msg.icon.substring(0, 16);
    if (typeof msg.label === 'string') clean.label = msg.label.substring(0, 64);
    if (msg.tone !== undefined) clean.tone = msg.tone === 'negative' ? 'negative' : 'positive';

    // Structured payload for Board, Games, and extended CMS actions
    const p = (msg.payload && typeof msg.payload === 'object' && !Array.isArray(msg.payload)) ? msg.payload : {};
    const safePayload = {};
    if (p.seconds !== undefined) safePayload.seconds = Math.max(0, Math.min(7200, Number(p.seconds) || 0));
    if (p.deltaSeconds !== undefined) safePayload.deltaSeconds = Math.max(-600, Math.min(600, Number(p.deltaSeconds) || 0));
    if (p.team !== undefined) safePayload.team = String(p.team).substring(0, 32);
    if (p.delta !== undefined) safePayload.delta = Math.max(-100, Math.min(100, Number(p.delta) || 0));
    if (typeof p.sound === 'string') safePayload.sound = p.sound.substring(0, 64);
    if (typeof p.groupName === 'string') safePayload.groupName = p.groupName.substring(0, 128);
    if (p.pageIndex !== undefined) safePayload.pageIndex = Math.max(0, Math.min(500, Number(p.pageIndex) || 0));
    if (typeof p.nodeId === 'string') safePayload.nodeId = p.nodeId.substring(0, 128);
    if (typeof p.groupId === 'string') safePayload.groupId = p.groupId.substring(0, 128);
    if (typeof p.text === 'string') safePayload.text = p.text.substring(0, 2000);
    if (typeof p.mode === 'string') safePayload.mode = p.mode.substring(0, 64);
    if (typeof p.listId === 'string') safePayload.listId = p.listId.substring(0, 128);
    if (typeof p.dataUrl === 'string' && action === 'quick_photo') {
      // Strictly allow JPEG/PNG/WebP data URLs up to ~2.5 MB
      if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(p.dataUrl) && p.dataUrl.length <= 3 * 1024 * 1024) {
        safePayload.dataUrl = p.dataUrl;
      }
    }
    clean.payload = safePayload;
    return clean;
  }

  function _cmsDispatchAction(msg) {
    const clean = _remoteSanitizeAction(msg);
    if (!clean) return;
    const win = _remoteFindTargetWindow(clean.app, clean.windowId);
    if (!win || win.isDestroyed()) return;
    try {
      win.webContents.send('remote:action', clean);
    } catch (_) { }
  }

  function _cmsRelayDisconnect() {
    if (_cmsRelayWs) { try { _cmsRelayWs.close(); } catch (_) { } _cmsRelayWs = null; }
    _cmsRelayConnected = false;
    _cmsConnectedCount = 0;
    _cmsRelayServerUrl = '';
  }

  function _cmsBuildWsUrl(serverUrl) {
    const s = String(serverUrl || '').trim().replace(/\/+$/, '');
    if (!s) throw new Error('No server URL');
    if (/^wss?:\/\//i.test(s)) return /\/cms-ws$/i.test(s) ? s : s + '/cms-ws';
    const withProto = /^https?:\/\//i.test(s) ? s : 'https://' + s;
    const u = new URL(withProto);
    return (u.protocol === 'https:' ? 'wss:' : 'ws:') + '//' + u.host + '/cms-ws';
  }

  function _cmsBuildHttpUrl(serverUrl) {
    const s = String(serverUrl || '').trim().replace(/\/+$/, '');
    if (!s) throw new Error('No server URL');
    let base = s;
    if (/^wss?:\/\//i.test(s)) base = s.replace(/^ws:/i, 'http:').replace(/^wss:/i, 'https:').replace(/\/cms-ws$/i, '');
    if (!/^https?:\/\//i.test(base)) base = 'https://' + base;
    return base.replace(/\/+$/, '') + '/remote.html';
  }

  async function _connectCmsRelay(wsUrl, secret, token) {
    _cmsRelayDisconnect();

    let WS;
    try { WS = require('ws'); }
    catch { return { ok: false, error: "'ws' package not available — run: npm install" }; }

    return new Promise((resolve) => {
      const ws = new WS(wsUrl);
      let settled = false;
      let pingInterval = null;

      const fail = (reason) => {
        if (settled) return;
        settled = true;
        clearInterval(pingInterval);
        try { ws.close(); } catch (_) { }
        resolve({ ok: false, error: reason });
      };

      ws.on('open', () => {
        try { ws.send(JSON.stringify({ type: 'host_hello', secret, token })); } catch (_) { }
        // Keepalive: prevents nginx/proxy from closing idle WS connections
        pingInterval = setInterval(() => {
          if (ws.readyState === 1) {
            try { ws.send(JSON.stringify({ type: 'ping' })); } catch (_) { }
          }
        }, 20000);
      });

      ws.on('message', (raw) => {
        let msg;
        try { msg = JSON.parse(raw); } catch { return; }

        if (!settled) {
          if (msg.type === 'host_welcome') {
            settled = true;
            _cmsRelayWs = ws;
            _cmsRelayConnected = true;
            _cmsConnectedCount = Number(msg.clientCount || 0);
            resolve({ ok: true });
          } else if (msg.type === 'host_error') {
            fail(msg.reason || 'Authentication failed');
          }
          return;
        }

        if (msg.type === 'client_count') {
          _cmsConnectedCount = Number(msg.count || 0);
          _cmsNotifyStatus();
        } else if (msg.type === 'action') {
          _cmsDispatchAction(msg);
        } else if (msg.type === 'request_state') {
          const targetId = msg.windowId != null ? Number(msg.windowId) : null;
          if (targetId && _remoteHosts.has(targetId)) {
            const entry = _remoteHosts.get(targetId);
            if (entry && entry.win && !entry.win.isDestroyed()) {
              try { entry.win.webContents.send('remote:request-state'); } catch (_) { }
            }
          } else {
            let sentAny = false;
            for (const entry of _remoteHosts.values()) {
              if (entry.win && !entry.win.isDestroyed()) {
                try { entry.win.webContents.send('remote:request-state'); sentAny = true; } catch (_) { }
              }
            }
            if (!sentAny) {
              const cmsWin = _cmsFindClassManagementWindow();
              if (cmsWin && !cmsWin.isDestroyed()) {
                try { cmsWin.webContents.send('remote:request-state'); } catch (_) { }
              }
            }
          }
        }
      });

      ws.on('close', () => {
        clearInterval(pingInterval);
        const wasConnected = _cmsRelayConnected;
        _cmsRelayWs = null;
        _cmsRelayConnected = false;
        if (wasConnected) _cmsNotifyStatus();
        if (!settled) fail('Connection closed before authentication');
      });

      ws.on('error', (err) => {
        if (!settled) fail(err && err.message ? err.message : 'WebSocket error');
      });

      setTimeout(() => fail('Connection timed out'), 8000);
    });
  }

  // Remote Control IPC handlers

  ipcMain.handle('app:remote-start', async (_event, opts = {}) => {
    const { port, mode, serverUrl, hostSecret } = opts;
    _cmsRelayMode = mode === 'external' ? 'external' : 'local';
    _remoteToken = _remoteGenToken();

    if (_cmsRelayMode === 'local') {
      _remoteHostSecret = _remoteGenSecret(); // ephemeral secret, not user-visible
      const srv = await ensureLocalServerRunning(port || 8787);
      if (!srv.ok) return srv;
      const wsUrl = `ws://127.0.0.1:${_localServerPort}/cms-ws`;
      const result = await _connectCmsRelay(wsUrl, _remoteHostSecret, _remoteToken);
      if (!result.ok) return result;
      _remoteBroadcastWindows();
      _cmsNotifyStatus();
      const ip = _remoteGetLocalIp();
      return { ok: true, mode: 'local', port: _localServerPort, ip, token: _remoteToken, connected: 0 };
    }

    // External mode
    _remoteHostSecret = String(hostSecret || '').trim();
    if (!_remoteHostSecret) return { ok: false, error: 'Host secret required for external mode.' };

    let wsUrl;
    try { wsUrl = _cmsBuildWsUrl(serverUrl); }
    catch (e) { return { ok: false, error: 'Invalid server URL.' }; }

    const result = await _connectCmsRelay(wsUrl, _remoteHostSecret, _remoteToken);
    if (!result.ok) return result;
    _remoteBroadcastWindows();
    _cmsNotifyStatus();

    _cmsRelayServerUrl = serverUrl;
    let httpUrl = '';
    try { httpUrl = _cmsBuildHttpUrl(serverUrl); } catch (_) { }
    return { ok: true, mode: 'external', serverUrl, httpUrl, token: _remoteToken, connected: 0 };
  });

  ipcMain.handle('app:remote-stop', async () => {
    _cmsRelayDisconnect();
    _remoteToken = null;
    _cmsNotifyStatus();
    stopLocalServerIfUnused();
    return { ok: true };
  });

  ipcMain.handle('app:remote-status', async () => {
    const ip = _remoteGetLocalIp();
    if (!_cmsRelayConnected) return { running: false, ip };
    let httpUrl = '';
    if (_cmsRelayMode === 'external' && _cmsRelayServerUrl) {
      try { httpUrl = _cmsBuildHttpUrl(_cmsRelayServerUrl); } catch (_) { }
    }
    return {
      running: true, mode: _cmsRelayMode,
      port: _localServerPort, ip, token: _remoteToken, connected: _cmsConnectedCount,
      httpUrl
    };
  });

  ipcMain.handle('app:remote-push-state', async (event, stateData) => {
    if (_cmsRelayConnected && _cmsRelayWs && _cmsRelayWs.readyState === 1 && stateData) {
      const senderId = event && event.sender ? event.sender.id : null;
      const hostEntry = senderId ? _remoteHosts.get(senderId) : null;
      const envelope = {
        type: 'state',
        ...stateData
      };
      if (hostEntry) {
        if (!envelope.app) envelope.app = hostEntry.app;
        if (envelope.windowId == null) envelope.windowId = hostEntry.wcId;
        if (!envelope.title) envelope.title = hostEntry.title;
      }
      try { _cmsRelayWs.send(JSON.stringify(envelope)); } catch (_) { }
    }
    return { ok: true };
  });

  ipcMain.handle('app:remote-register-host', async (event, meta = {}) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    if (!win || win.isDestroyed() || isPresentationWindow(win)) return { ok: false };
    const wcId = event.sender.id;
    const appId = String(meta.appId || 'class-management').substring(0, 64);
    const title = String(meta.title || appId).substring(0, 128);
    _remoteHosts.set(wcId, { win, wcId, app: appId, title });
    if (win.isFocused()) _focusedRemoteWcId = wcId;

    if (!_hookedRemoteWins.has(win)) {
      _hookedRemoteWins.add(win);
      win.on('focus', () => {
        if (_remoteHosts.has(wcId)) {
          _focusedRemoteWcId = wcId;
          _remoteBroadcastWindows();
        }
      });
      win.on('closed', () => {
        _remoteHosts.delete(wcId);
        if (_focusedRemoteWcId === wcId) _focusedRemoteWcId = null;
        _remoteBroadcastWindows();
      });
    }

    _remoteBroadcastWindows();
    try {
      win.webContents.send('remote:status', {
        running: _cmsRelayConnected,
        connected: _cmsConnectedCount > 0,
        count: _cmsConnectedCount
      });
    } catch (_) { }
    return { ok: true, windowId: wcId };
  });

  ipcMain.handle('app:remote-unregister-host', async (event) => {
    const wcId = event && event.sender ? event.sender.id : null;
    if (wcId != null && _remoteHosts.has(wcId)) {
      _remoteHosts.delete(wcId);
      if (_focusedRemoteWcId === wcId) _focusedRemoteWcId = null;
      _remoteBroadcastWindows();
    }
    return { ok: true };
  });

  ipcMain.handle('app:remote-ping-test', async (_event, msg) => {
    if (!_cmsRelayConnected || !_cmsRelayWs || _cmsRelayWs.readyState !== 1) {
      return { ok: false, error: 'Remote not running' };
    }
    try {
      _cmsRelayWs.send(JSON.stringify({
        type: 'ping_test',
        message: String(msg || 'Connection OK!').substring(0, 120)
      }));
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : 'Send failed' };
    }
  });

  ipcMain.handle('app:remote-new-token', async () => {
    if (!_cmsRelayConnected) return { ok: false, error: 'Not connected to relay' };
    _remoteToken = _remoteGenToken();
    try { _cmsRelayWs.send(JSON.stringify({ type: 'new_token', token: _remoteToken })); } catch (_) { }
    _cmsConnectedCount = 0;
    _cmsNotifyStatus();
    const ip = _remoteGetLocalIp();
    return { ok: true, token: _remoteToken, mode: _cmsRelayMode, port: _localServerPort, ip };
  });

  async function _readRemoteConfigObject(pageFile) {
    try {
      const { fullPath: jsonPath } = resolveAllowedTargetPath(pageFile, 'user', 'remote-config.json');
      try {
        const rawJson = await fs.readFile(jsonPath, 'utf8');
        const parsed = JSON.parse(rawJson);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
      } catch (_) {}
      const { fullPath: legacyPath } = resolveAllowedTargetPath(pageFile, 'user', 'remote-config.js');
      const raw = await fs.readFile(legacyPath, 'utf8');
      const match = raw.match(/globalThis\.__REMOTE_CONFIG\s*=\s*(\{[\s\S]*?\});/);
      if (match) {
        try {
          const parsedLegacy = JSON.parse(match[1]);
          if (parsedLegacy && typeof parsedLegacy === 'object' && !Array.isArray(parsedLegacy)) return parsedLegacy;
        } catch (_) {}
      }
      return {};
    } catch (_) {
      return {};
    }
  }

  ipcMain.handle('app:remote-config-read', async (event) => {
    const pageFile = getRequestingPage(event);
    const config = await _readRemoteConfigObject(pageFile);
    return { ok: true, config };
  });

  ipcMain.handle('app:remote-config-save', async (event, config) => {
    const pageFile = getRequestingPage(event);
    const safe = config && typeof config === 'object' && !Array.isArray(config) ? config : {};
    try {
      const existing = await _readRemoteConfigObject(pageFile);
      const merged = Object.assign({}, existing, safe);
      const { fullPath } = resolveAllowedTargetPath(pageFile, 'user', 'remote-config.json');
      await fs.mkdir(path.dirname(fullPath), { recursive: true });
      await fs.writeFile(fullPath, JSON.stringify(merged, null, 2) + '\n', 'utf8');
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'Write failed' };
    }
  });

  // ─────────────────────────────────────────────────────────────────────────────
  // QUIZ MULTIPLAYER SERVER  (uses the shared combined classroom-server.js)
  // ─────────────────────────────────────────────────────────────────────────────

  function _quizStatus() {
    const ip = _remoteGetLocalIp();
    const running = _localServerRunning();
    return {
      running,
      port: _localServerPort,
      ip,
      hostUrl: `http://${ip}:${_localServerPort}/learning-tools.html`,
      playerUrl: `http://${ip}:${_localServerPort}/quiz-player.html`
    };
  }

  async function startQuizServer(port) {
    const srv = await ensureLocalServerRunning(port || 8787);
    if (!srv.ok) return { ok: false, error: srv.error };
    return { ok: true, ..._quizStatus() };
  }

  function stopQuizServer() {
    // Only stop if CMS relay is also inactive
    if (!_cmsRelayConnected) stopLocalServerIfUnused();
    return { ok: true, ..._quizStatus() };
  }

  ipcMain.handle('app:quiz-server-start', async (_event, { port } = {}) => {
    return startQuizServer(port || 8787);
  });

  ipcMain.handle('app:quiz-server-stop', async () => {
    return stopQuizServer();
  });

  ipcMain.handle('app:quiz-server-status', async () => {
    return _quizStatus();
  });

  ipcMain.handle('app:quiz-save-result', async (event, resultPayload) => {
    const pageFile = getRequestingPage(event);
    const payload = resultPayload && typeof resultPayload === 'object' ? resultPayload : {};
    const entry = {
      savedAt: Date.now(),
      winner: payload.winner || null,
      totalPlayers: Number(payload.totalPlayers || 0),
      questionsPlayed: Number(payload.questionsPlayed || 0),
      finishedAt: Number(payload.finishedAt || Date.now()),
      leaderboard: Array.isArray(payload.leaderboard) ? payload.leaderboard : []
    };
    const line = 'globalThis.GAME_RESULTS_LOG.push(' + JSON.stringify(entry) + ');\n';
    const header =
      'globalThis.GAME_RESULTS_LOG = globalThis.GAME_RESULTS_LOG || [];\n' +
      'if (typeof module !== "undefined" && module.exports) ' +
      '{ module.exports = { GAME_RESULTS_LOG: globalThis.GAME_RESULTS_LOG }; }\n';
    try {
      const { fullPath } = resolveAllowedTargetPath(pageFile, 'gameResults', 'game-results.js');
      await fs.mkdir(path.dirname(fullPath), { recursive: true });
      // Initialise file if missing
      let exists = false;
      try { await fs.access(fullPath); exists = true; } catch (_) { }
      if (!exists) await fs.writeFile(fullPath, header, 'utf8');
      await fs.appendFile(fullPath, line, 'utf8');
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'Write failed' };
    }
  });


  return {
    stopQuizServer,
    findClassManagementWindow: _cmsFindClassManagementWindow
  };
}

module.exports = { registerRemoteQuizIpc };
