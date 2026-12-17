/**
 * js/shared/remote-host.js
 * Shared Multi-App Remote Control Host SDK & Beginner-Friendly Easy Connect Wizard.
 *
 * Usage in any tool (class-management, board, learning-tools):
 *   RemoteHost.register({
 *     appId: 'board',
 *     getTitle: () => document.title,
 *     getState: () => ({ ... }),
 *     onAction: (act) => { ... },
 *     onStatus: (status) => { ... }
 *   });
 */
(function (global) {
  'use strict';

  let _reg = null;
  let _pushTimer = null;
  let _rev = 0;
  let _unsubs = [];
  let _lastStatus = { running: false, connected: false, count: 0 };
  let _statusListeners = [];

  function _tr(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      const val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    if (typeof global.t === 'function') {
      const val = global.t(key);
      if (val && val !== key) return val;
    }
    return fallback;
  }

  function _esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function _isFeatureEnabled() {
    if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function') {
      return global.DevFeatures.isEnabled('phoneRemote');
    }
    return false;
  }

  function _iconHtml(name, size) {
    const px = size || 16;
    return '<img src="../assets/icons/' + _esc(name) + '" alt="" style="width:' + px + 'px;height:' + px + 'px;vertical-align:middle;flex-shrink:0;">';
  }

  function _buildRemoteUrl(status) {
    if (!status) return '';
    if (status.mode === 'external') {
      const base = String(status.httpUrl || status.serverUrl || '').replace(/\/remote\.html$/, '').replace(/\/+$/, '');
      return base + '/remote.html?t=' + encodeURIComponent(status.token || '');
    }
    return 'http://' + (status.ip || '127.0.0.1') + ':' + (status.port || 8787) + '/remote.html?t=' + encodeURIComponent(status.token || '');
  }

  function _notifyStatusListeners(st) {
    _lastStatus = Object.assign({ running: false, connected: false, count: 0 }, st || {});
    if (_reg && typeof _reg.onStatus === 'function') {
      try { _reg.onStatus(_lastStatus); } catch (_) {}
    }
    for (let i = 0; i < _statusListeners.length; i++) {
      try { _statusListeners[i](_lastStatus); } catch (_) {}
    }
  }

  function pushStateNow() {
    if (!_reg || !_isFeatureEnabled()) return Promise.resolve();
    if (!global.Desktop || !global.Desktop.isElectron || !global.Desktop.isElectron()) {
      return Promise.resolve();
    }
    try {
      const payload = typeof _reg.getState === 'function' ? _reg.getState() : {};
      if (!payload) return Promise.resolve();
      const title = typeof _reg.getTitle === 'function' ? _reg.getTitle() : (document.title || _reg.appId);
      _rev += 1;
      return global.Desktop.remotePushState({
        app: _reg.appId,
        title: title,
        rev: _rev,
        payload: payload
      }).catch(function () {});
    } catch (_) {
      return Promise.resolve();
    }
  }

  function pushStateDebounced(delayMs) {
    clearTimeout(_pushTimer);
    _pushTimer = setTimeout(pushStateNow, typeof delayMs === 'number' ? delayMs : 250);
  }

  function _cleanupSubs() {
    for (let i = 0; i < _unsubs.length; i++) {
      try { _unsubs[i](); } catch (_) {}
    }
    _unsubs = [];
  }

  function register(opts) {
    if (!opts || !opts.appId) return;
    _cleanupSubs();
    _reg = opts;

    if (!global.Desktop || !global.Desktop.isElectron || !global.Desktop.isElectron()) {
      return;
    }

    const title = typeof opts.getTitle === 'function' ? opts.getTitle() : (document.title || opts.appId);
    if (typeof global.Desktop.remoteRegisterHost === 'function') {
      global.Desktop.remoteRegisterHost({ appId: opts.appId, title: title }).catch(function () {});
    }

    if (typeof global.Desktop.onRemoteAction === 'function') {
      _unsubs.push(global.Desktop.onRemoteAction(function (act) {
        if (!_reg || !_isFeatureEnabled()) return;
        if (act && act.app && act.app !== _reg.appId) return;
        if (typeof _reg.onAction === 'function') {
          try { _reg.onAction(act); } catch (e) { console.warn('[RemoteHost] onAction error:', e); }
        }
      }));
    }

    if (typeof global.Desktop.onRemoteStatus === 'function') {
      _unsubs.push(global.Desktop.onRemoteStatus(function (st) {
        _notifyStatusListeners(st);
      }));
    }

    if (typeof global.Desktop.onRemoteRequestState === 'function') {
      _unsubs.push(global.Desktop.onRemoteRequestState(function () {
        pushStateNow();
      }));
    }

    if (typeof global.Desktop.remoteStatus === 'function') {
      global.Desktop.remoteStatus().then(function (st) {
        if (st) {
          _notifyStatusListeners({
            running: !!st.running,
            connected: Number(st.connected || 0) > 0,
            count: Number(st.connected || 0)
          });
        }
      }).catch(function () {});
    }

    global.addEventListener('beforeunload', function () {
      _cleanupSubs();
      if (global.Desktop && typeof global.Desktop.remoteUnregisterHost === 'function') {
        try { global.Desktop.remoteUnregisterHost(); } catch (_) {}
      }
    }, { once: true });
  }

  // ── Beginner-Friendly Easy Connect Wizard ──────────────────────────────────
  let _wizEl = null;

  function _startRemoteTour() {
    if (!global.Tutorial || typeof global.Tutorial.start !== 'function') return;
    global.Tutorial.start([
      {
        target: '#rh-wiz-wifi-box',
        title: _tr('remoteTourWifiTitle', '1. Same Wi-Fi Network'),
        text: _tr('remoteTourWifiText', 'Make sure your computer and smartphone are connected to the same Wi-Fi network so they can talk directly.')
      },
      {
        target: '#rh-wiz-qr-wrap',
        title: _tr('remoteTourQrTitle', '2. Scan with Phone Camera'),
        text: _tr('remoteTourQrText', 'Open your phone camera, point it at this QR code, and tap the link. No password or typing needed.')
      },
      {
        target: '#rh-wiz-live-box',
        title: _tr('remoteTourLiveTitle', '3. Ready Across Apps'),
        text: _tr('remoteTourLiveText', 'Once connected, your phone can control Class Management, Board, and Games. Use Send Test Ping to verify.')
      }
    ], { tourId: 'remote-easy-connect' });
  }

  function openEasyWizard() {
    if (!_isFeatureEnabled()) return;
    if (_wizEl && document.body.contains(_wizEl)) {
      _wizEl.style.display = 'flex';
      if (typeof _wizEl._refreshOnOpen === 'function') {
        _wizEl._refreshOnOpen();
      }
      return;
    }

    const overlay = document.createElement('div');
    overlay.id = 'rh-easy-wizard-overlay';
    overlay.style.cssText = 'position:fixed;inset:0;background:rgba(15,23,42,0.55);z-index:10050;display:flex;align-items:center;justify-content:center;padding:16px;';

    const card = document.createElement('div');
    card.style.cssText = 'background:#f5f5f0;border:2px solid #333;border-radius:10px;box-shadow:5px 5px 0 #333;width:100%;max-width:520px;max-height:92vh;overflow-y:auto;padding:18px 20px;font-family:Lexend,sans-serif;color:#1e293b;';

    card.innerHTML =
      '<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px;">' +
        '<div style="display:flex;align-items:center;gap:8px;">' +
          _iconHtml('smartphone.svg', 22) +
          '<h2 style="margin:0;font-size:1.1rem;font-weight:800;">' + _esc(_tr('remoteWizTitle', 'Phone Remote — Easy Connect')) + '</h2>' +
          '<span style="font-size:0.68rem;font-weight:800;padding:2px 7px;border:1.5px solid #333;border-radius:4px;background:#e2c96e;">BETA</span>' +
        '</div>' +
        '<div style="display:flex;align-items:center;gap:6px;">' +
          '<button type="button" id="rh-wiz-tour-btn" title="' + _esc(_tr('help', 'Help Tour')) + '" style="width:30px;height:30px;border:2px solid #333;border-radius:6px;background:#fff;font-weight:800;cursor:pointer;box-shadow:2px 2px 0 #333;">?</button>' +
          '<button type="button" id="rh-wiz-close-btn" style="width:30px;height:30px;border:2px solid #333;border-radius:6px;background:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:2px 2px 0 #333;">' + _iconHtml('close.svg', 14) + '</button>' +
        '</div>' +
      '</div>' +

      '<div id="rh-wiz-wifi-box" style="background:#fff;border:2px solid #333;border-radius:8px;padding:10px 12px;margin-bottom:12px;box-shadow:3px 3px 0 #555;">' +
        '<div style="font-size:0.84rem;font-weight:800;margin-bottom:4px;">' + _esc(_tr('remoteWizStep1', 'Step 1: Check Wi-Fi')) + '</div>' +
        '<div id="rh-wiz-wifi-msg" style="font-size:0.8rem;color:#475569;">' + _esc(_tr('remoteWizWifiChecking', 'Checking your classroom Wi-Fi connection...')) + '</div>' +
      '</div>' +

      '<div id="rh-wiz-qr-wrap" style="background:#fff;border:2px solid #333;border-radius:8px;padding:12px;margin-bottom:12px;box-shadow:3px 3px 0 #555;display:flex;gap:14px;align-items:center;flex-wrap:wrap;">' +
        '<div id="rh-wiz-qr-box" style="width:150px;height:150px;border:2px solid #333;border-radius:6px;background:#fff;display:flex;align-items:center;justify-content:center;flex-shrink:0;">' +
          '<span style="font-size:0.75rem;color:#64748b;">...</span>' +
        '</div>' +
        '<div style="flex:1;min-width:210px;">' +
          '<div style="font-size:0.84rem;font-weight:800;margin-bottom:4px;">' + _esc(_tr('remoteWizStep2', 'Step 2: Scan with Phone Camera')) + '</div>' +
          '<div style="font-size:0.78rem;color:#475569;margin-bottom:8px;">' + _esc(_tr('remoteWizScanHint', 'Open your phone Camera app, point it at the QR code, and tap the link.')) + '</div>' +
          '<div style="font-size:0.72rem;font-weight:700;color:#64748b;text-transform:uppercase;">' + _esc(_tr('remoteWizCodeLabel', 'Backup Code')) + '</div>' +
          '<div id="rh-wiz-token" style="font-size:1.25rem;font-weight:900;letter-spacing:0.18em;margin-bottom:8px;">------</div>' +
          '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
            '<button type="button" id="rh-wiz-copy-btn" style="padding:5px 10px;border:2px solid #333;border-radius:6px;background:#fff;font-size:0.76rem;font-weight:700;cursor:pointer;box-shadow:2px 2px 0 #333;">' + _esc(_tr('copy', 'Copy Link')) + '</button>' +
            '<button type="button" id="rh-wiz-newcode-btn" style="padding:5px 10px;border:2px solid #333;border-radius:6px;background:#e2c96e;font-size:0.76rem;font-weight:700;cursor:pointer;box-shadow:2px 2px 0 #333;">' + _esc(_tr('remoteNewCode', 'New Code')) + '</button>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<div id="rh-wiz-live-box" style="background:#fff;border:2px solid #333;border-radius:8px;padding:10px 12px;margin-bottom:12px;box-shadow:3px 3px 0 #555;">' +
        '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
          '<div>' +
            '<div style="font-size:0.84rem;font-weight:800;">' + _esc(_tr('remoteWizStep3', 'Step 3: Connection Status')) + '</div>' +
            '<div id="rh-wiz-live-msg" style="font-size:0.8rem;color:#475569;">' + _esc(_tr('remoteWaitingPhone', 'Waiting for phone to scan...')) + '</div>' +
          '</div>' +
          '<div style="display:flex;gap:6px;">' +
            '<button type="button" id="rh-wiz-ping-btn" style="padding:6px 10px;border:2px solid #333;border-radius:6px;background:#6abf8e;font-size:0.76rem;font-weight:800;cursor:pointer;box-shadow:2px 2px 0 #333;">' + _esc(_tr('remoteTestPing', 'Send Test Ping')) + '</button>' +
            '<button type="button" id="rh-wiz-stop-btn" style="padding:6px 10px;border:2px solid #333;border-radius:6px;background:#c96b6b;color:#fff;font-size:0.76rem;font-weight:800;cursor:pointer;box-shadow:2px 2px 0 #333;">' + _esc(_tr('remoteStopBtn', 'Stop')) + '</button>' +
          '</div>' +
        '</div>' +
      '</div>' +

      '<details id="rh-wiz-help" style="background:#fff;border:2px solid #333;border-radius:8px;padding:8px 12px;margin-bottom:10px;">' +
        '<summary style="cursor:pointer;font-size:0.8rem;font-weight:800;">' + _esc(_tr('remoteWizTroubleshoot', 'Phone won\'t connect? Check these 3 things')) + '</summary>' +
        '<ul style="margin:8px 0 0 18px;font-size:0.78rem;line-height:1.5;color:#334155;">' +
          '<li>' + _esc(_tr('remoteWizTip1', 'Check that your phone is on the same Wi-Fi (not 4G/5G mobile data).')) + '</li>' +
          '<li>' + _esc(_tr('remoteWizTip2', 'If school Wi-Fi blocks devices talking to each other, ask IT to allow port 8787 or use External Server below.')) + '</li>' +
          '<li>' + _esc(_tr('remoteWizTip3', 'Click "New Code" above and scan the new QR code.')) + '</li>' +
        '</ul>' +
      '</details>' +

      '<details id="rh-wiz-adv" style="background:#fff;border:2px solid #333;border-radius:8px;padding:8px 12px;">' +
        '<summary style="cursor:pointer;font-size:0.8rem;font-weight:800;">' + _esc(_tr('remoteWizAdvanced', 'Advanced Settings (Port & External Relay)')) + '</summary>' +
        '<div style="margin-top:10px;display:flex;flex-direction:column;gap:8px;font-size:0.78rem;">' +
          '<label style="font-weight:700;">' + _esc(_tr('remoteModeLabel', 'Mode')) + ': ' +
            '<select id="rh-adv-mode" style="padding:4px 8px;border:1.5px solid #333;border-radius:4px;">' +
              '<option value="local">' + _esc(_tr('remoteModeLocal', 'Local Classroom Wi-Fi')) + '</option>' +
              '<option value="external">' + _esc(_tr('remoteModeExternal', 'External Relay Server')) + '</option>' +
            '</select>' +
          '</label>' +
          '<label style="font-weight:700;">' + _esc(_tr('remotePortLabel', 'Local Port')) + ': ' +
            '<input id="rh-adv-port" type="number" value="8787" style="width:90px;padding:4px 8px;border:1.5px solid #333;border-radius:4px;">' +
          '</label>' +
          '<label style="font-weight:700;">' + _esc(_tr('remoteExtUrlLabel', 'External Server URL')) + ': ' +
            '<input id="rh-adv-url" type="text" placeholder="https://relay.example.com" style="width:100%;padding:4px 8px;border:1.5px solid #333;border-radius:4px;">' +
          '</label>' +
          '<label style="font-weight:700;">' + _esc(_tr('remoteExtSecretLabel', 'Host Secret')) + ': ' +
            '<input id="rh-adv-secret" type="password" style="width:100%;padding:4px 8px;border:1.5px solid #333;border-radius:4px;">' +
          '</label>' +
          '<button type="button" id="rh-adv-apply" style="align-self:flex-start;padding:6px 12px;border:2px solid #333;border-radius:6px;background:#5b8fcc;color:#fff;font-weight:800;cursor:pointer;">' + _esc(_tr('remoteApplyRestart', 'Apply & Restart')) + '</button>' +
        '</div>' +
      '</details>';

    overlay.appendChild(card);
    document.body.appendChild(overlay);
    _wizEl = overlay;

    let currentUrl = '';

    function renderStatus(st) {
      const wifiMsg = overlay.querySelector('#rh-wiz-wifi-msg');
      const qrBox = overlay.querySelector('#rh-wiz-qr-box');
      const tokenEl = overlay.querySelector('#rh-wiz-token');
      const liveMsg = overlay.querySelector('#rh-wiz-live-msg');

      if (!st || !st.running) {
        if (wifiMsg) wifiMsg.textContent = _tr('remoteWizStarting', 'Starting local classroom server...');
        if (tokenEl) tokenEl.textContent = '------';
        if (liveMsg) liveMsg.textContent = _tr('remoteStopped', 'Not started');
        return;
      }

      if (st.ip === '127.0.0.1' && st.mode !== 'external') {
        if (wifiMsg) wifiMsg.textContent = _tr('remoteWizNoWifi', 'No Wi-Fi network detected (localhost only). Connect your PC to Wi-Fi and click New Code.');
      } else {
        const endpointLabel = st.mode === 'external'
          ? (st.httpUrl || st.serverUrl || 'External')
          : (st.ip || 'External');
        if (wifiMsg) wifiMsg.textContent = _tr('remoteWizWifiOk', 'Ready on Wi-Fi') + ' (' + endpointLabel + ')';
      }

      currentUrl = _buildRemoteUrl(st);
      if (tokenEl) tokenEl.textContent = st.token || '------';
      if (qrBox && currentUrl && global.CmtQrCode && typeof global.CmtQrCode.toDataUrl === 'function') {
        const dataUrl = global.CmtQrCode.toDataUrl(currentUrl, 144);
        if (dataUrl) {
          qrBox.innerHTML = '<img src="' + _esc(dataUrl) + '" alt="QR" style="width:140px;height:140px;display:block;">';
        }
      }
      const cnt = Number(st.connected || 0);
      if (liveMsg) {
        liveMsg.textContent = cnt > 0
          ? _tr('remotePhonesConnected', '{count} phone(s) connected — Ready!').replace('{count}', cnt)
          : _tr('remoteWaitingPhone', 'Waiting for phone to scan...');
        liveMsg.style.color = cnt > 0 ? '#16a34a' : '#475569';
        liveMsg.style.fontWeight = cnt > 0 ? '800' : '400';
      }
    }

    async function _readRemoteConfig() {
      if (!global.Desktop || typeof global.Desktop.remoteConfigRead !== 'function') return {};
      const r = await global.Desktop.remoteConfigRead().catch(function () { return null; });
      return (r && r.config && typeof r.config === 'object') ? r.config : {};
    }

    async function syncAdvancedFromConfig(forceAll) {
      const cfg = await _readRemoteConfig();
      const modeEl = overlay.querySelector('#rh-adv-mode');
      const portEl = overlay.querySelector('#rh-adv-port');
      const urlEl = overlay.querySelector('#rh-adv-url');
      const secretEl = overlay.querySelector('#rh-adv-secret');
      if (forceAll) {
        if (modeEl) modeEl.value = cfg.mode === 'external' ? 'external' : 'local';
        if (portEl) portEl.value = String(Number(cfg.port) || 8787);
        if (urlEl) urlEl.value = cfg.serverUrl || '';
        if (secretEl) secretEl.value = cfg.hostSecret || '';
      } else {
        if (urlEl && !urlEl.value.trim() && cfg.serverUrl) urlEl.value = cfg.serverUrl;
        if (secretEl && !secretEl.value.trim() && cfg.hostSecret) secretEl.value = cfg.hostSecret;
        if (portEl && !portEl.value.trim() && cfg.port) portEl.value = String(Number(cfg.port) || 8787);
      }
      return cfg;
    }

    async function ensureStarted(forceOpts) {
      if (!global.Desktop || !global.Desktop.isElectron || !global.Desktop.isElectron()) {
        const liveMsg = overlay.querySelector('#rh-wiz-live-msg');
        if (liveMsg) liveMsg.textContent = 'Electron desktop app required.';
        return;
      }
      const cur = await global.Desktop.remoteStatus().catch(function () { return null; });
      if (!forceOpts && cur && cur.running) {
        renderStatus(cur);
        return;
      }
      const cfg = await _readRemoteConfig();
      const opts = forceOpts || (cfg.mode === 'external' && cfg.serverUrl && cfg.hostSecret
        ? { mode: 'external', serverUrl: cfg.serverUrl, hostSecret: cfg.hostSecret }
        : { mode: 'local', port: Number(cfg.port) || 8787 });
      const res = await global.Desktop.remoteStart(opts).catch(function (e) { return { ok: false, error: e.message }; });
      if (res && res.ok) {
        renderStatus(Object.assign({ running: true }, res));
        pushStateNow();
      } else {
        const wifiMsg = overlay.querySelector('#rh-wiz-wifi-msg');
        if (wifiMsg) wifiMsg.textContent = (res && res.error) || 'Failed to start.';
      }
    }

    const unsubWiz = onStatus(function (st) {
      if (!document.body.contains(overlay) || overlay.style.display === 'none') return;
      if (global.Desktop && global.Desktop.remoteStatus) {
        global.Desktop.remoteStatus().then(renderStatus).catch(function () {});
      }
    });

    overlay.querySelector('#rh-wiz-close-btn').addEventListener('click', function () {
      overlay.style.display = 'none';
    });
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) overlay.style.display = 'none';
    });
    overlay.querySelector('#rh-wiz-tour-btn').addEventListener('click', _startRemoteTour);
    overlay.querySelector('#rh-wiz-copy-btn').addEventListener('click', function () {
      if (currentUrl && navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(currentUrl).then(function () {
          if (typeof global.showToast === 'function') global.showToast(_tr('copied', 'Link copied!'));
        });
      }
    });
    overlay.querySelector('#rh-wiz-newcode-btn').addEventListener('click', async function () {
      if (!global.Desktop || !global.Desktop.remoteNewToken) return;
      const res = await global.Desktop.remoteNewToken().catch(function () { return null; });
      if (res && res.ok) renderStatus(Object.assign({ running: true }, res));
    });
    overlay.querySelector('#rh-wiz-ping-btn').addEventListener('click', async function () {
      if (!global.Desktop || !global.Desktop.remotePingTest) return;
      const res = await global.Desktop.remotePingTest(_tr('remotePingMsg', 'Test ping from desktop — Connected!'));
      if (typeof global.showToast === 'function') {
        global.showToast(res && res.ok ? _tr('remotePingSent', 'Test ping sent to phone!') : _tr('remoteStopped', 'Remote not running'), !(res && res.ok));
      }
    });
    overlay.querySelector('#rh-wiz-stop-btn').addEventListener('click', async function () {
      if (!global.Desktop || !global.Desktop.remoteStop) return;
      await global.Desktop.remoteStop();
      renderStatus({ running: false });
      unsubWiz();
    });
    overlay.querySelector('#rh-adv-mode').addEventListener('change', function () {
      if (this.value === 'external') {
        syncAdvancedFromConfig(false);
      }
    });
    overlay.querySelector('#rh-adv-apply').addEventListener('click', async function () {
      const modeEl = overlay.querySelector('#rh-adv-mode');
      const portEl = overlay.querySelector('#rh-adv-port');
      const urlEl = overlay.querySelector('#rh-adv-url');
      const secretEl = overlay.querySelector('#rh-adv-secret');
      const mode = modeEl.value;
      const port = Number(portEl.value) || 8787;
      let serverUrl = urlEl.value.trim();
      let hostSecret = secretEl.value.trim();
      if (mode === 'external' && (!serverUrl || !hostSecret)) {
        const cfg = await _readRemoteConfig();
        if (!serverUrl && cfg.serverUrl) {
          serverUrl = String(cfg.serverUrl).trim();
          urlEl.value = serverUrl;
        }
        if (!hostSecret && cfg.hostSecret) {
          hostSecret = String(cfg.hostSecret).trim();
          secretEl.value = hostSecret;
        }
      }
      if (global.Desktop && global.Desktop.remoteConfigSave) {
        const toSave = mode === 'external'
          ? { mode, port, serverUrl, hostSecret }
          : { mode, port };
        if (mode === 'local' && serverUrl) toSave.serverUrl = serverUrl;
        if (mode === 'local' && hostSecret) toSave.hostSecret = hostSecret;
        await global.Desktop.remoteConfigSave(toSave).catch(function () {});
      }
      ensureStarted(mode === 'external' ? { mode, serverUrl, hostSecret } : { mode: 'local', port });
    });

    overlay._refreshOnOpen = async function () {
      await syncAdvancedFromConfig(true);
      await ensureStarted();
    };
    overlay._refreshOnOpen();
  }

  function onStatus(cb) {
    if (typeof cb !== 'function') return function () {};
    _statusListeners.push(cb);
    return function () {
      const idx = _statusListeners.indexOf(cb);
      if (idx !== -1) _statusListeners.splice(idx, 1);
    };
  }

  function getLastStatus() {
    return Object.assign({}, _lastStatus);
  }

  global.RemoteHost = {
    register: register,
    pushStateNow: pushStateNow,
    pushStateDebounced: pushStateDebounced,
    openEasyWizard: openEasyWizard,
    onStatus: onStatus,
    getLastStatus: getLastStatus,
    isFeatureEnabled: _isFeatureEnabled
  };
})(window);
