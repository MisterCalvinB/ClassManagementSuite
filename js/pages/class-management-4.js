        (function () {
            'use strict';

            var _currentMode = 'local'; // 'local' | 'external'

            function _buildCmsRemoteState() {
                const groupNames = Object.keys(studentGroups || {});
                const groupLabels = {};
                groupNames.forEach(function (gId) {
                    groupLabels[gId] = (rawMeta[gId] && rawMeta[gId].name) ? rawMeta[gId].name : gId;
                });
                const payload = {
                    activeGroup: selectedGroupName,
                    groupNames,
                    groupLabels,
                    groups: {},
                    badgeDefinitions: (badgeDefinitions || []).map(function (b) {
                        return { ...b };
                    }),
                    timer: {
                        running: !!(typeof timerInterval !== 'undefined' && timerInterval),
                        remaining: (typeof remainingSeconds !== 'undefined') ? Number(remainingSeconds || 0) : 0
                    },
                    noise: {
                        playing: !!(document.getElementById('wn-play-btn') && document.getElementById('wn-play-btn').classList.contains('playing')),
                        muted: !!(document.getElementById('wn-mute-btn') && document.getElementById('wn-mute-btn').classList.contains('muted')),
                        sfxMuted: !!(document.getElementById('ucm-sfx-mute-btn') && document.getElementById('ucm-sfx-mute-btn').classList.contains('active')),
                        type: (function () {
                            var active = document.querySelector('#ucm-sound-section .wn-type-btn.active');
                            return active ? active.id.replace('wn-type-', '') : 'white';
                        })()
                    },
                    presentationOpen: !!(document.getElementById('ucm-pres-toggle-btn') && document.getElementById('ucm-pres-toggle-btn').classList.contains('active')),
                    lastPicked: window._cmsLastPickedStudent || null
                };
                groupNames.forEach(function (gName) {
                    payload.groups[gName] = (studentGroups[gName] || []).map(function (s) {
                        return {
                            id: s.id,
                            name: s.name,
                            isAbsent: !!s.isAbsent,
                            pluses: s.pluses || 0,
                            minuses: s.minuses || 0,
                            teamPluses: s.teamPluses || 0,
                            teamMinuses: s.teamMinuses || 0,
                            badges: (s.badges || []).map(function (b) {
                                return { icon: b.icon, label: b.label, tone: b.tone };
                            }),
                            role: s.role || null,
                            isFlagged: !!s.isFlagged
                        };
                    });
                });
                return payload;
            }

            // ── State push (debounced 250 ms) ──────────────────────────
            let _remotePushTimer = null;
            function _remotePushStateDebounced() {
                if (window.RemoteHost && typeof window.RemoteHost.pushStateDebounced === 'function') {
                    window.RemoteHost.pushStateDebounced(250);
                    return;
                }
                clearTimeout(_remotePushTimer);
                _remotePushTimer = setTimeout(function () {
                    if (!window.Desktop || !window.Desktop.isElectron()) return;
                    try {
                        window.Desktop.remotePushState(_buildCmsRemoteState()).catch(function () { });
                    } catch (e) { /* ignore */ }
                }, 250);
            }

            // Expose globally so mod/awardBadge/removeBadge can call it
            window._remotePushStateDebounced = _remotePushStateDebounced;

            // ── Incoming remote action from phone ─────────────────────
            window._cmsRemoteAction = function (act) {
                try {
                    var action = act.action;
                    var studentId = act.studentId;
                    var groupName = act.groupName || (act.payload && act.payload.groupName);
                    // Switch active class group if different to process remote action in correct context
                    if (groupName && groupName !== selectedGroupName) {
                        if (typeof selectGroup === 'function') {
                            selectGroup(groupName);
                        } else {
                            return;
                        }
                    }
                    if (action === 'score') {
                        mod(studentId, act.delta > 0 ? 'p' : 'm', 1);
                    } else if (action === 'badge_add') {
                        awardBadge(studentId, act.icon, act.label, act.tone || 'positive', '');
                    } else if (action === 'badge_remove') {
                        removeBadge(studentId, act.icon);
                    } else if (action === 'select_group') {
                        if (groupName && typeof selectGroup === 'function') selectGroup(groupName);
                    } else if (action === 'toggle_absent') {
                        var grp = studentGroups && studentGroups[selectedGroupName];
                        var st = grp && grp.find(function (x) { return String(x.id) === String(studentId); });
                        if (st) {
                            st.isAbsent = !st.isAbsent;
                            if (typeof saveAll === 'function') saveAll();
                            if (typeof render === 'function') render();
                        }
                    } else if (action === 'toggle_flag') {
                        var grpF = studentGroups && studentGroups[selectedGroupName];
                        var stF = grpF && grpF.find(function (x) { return String(x.id) === String(studentId); });
                        if (stF) {
                            stF.isFlagged = !stF.isFlagged;
                            if (typeof saveAll === 'function') saveAll();
                            if (typeof render === 'function') render();
                        }
                    } else if (action === 'random_pick') {
                        var pool = (studentGroups && studentGroups[selectedGroupName] || []).filter(function (x) { return !x.isAbsent; });
                        if (pool.length > 0) {
                            var picked = pool[Math.floor(Math.random() * pool.length)];
                            window._cmsLastPickedStudent = { id: picked.id, name: picked.name };
                            if (typeof showToast === 'function') showToast(picked.name);
                        }
                    } else if (action === 'timer_start') {
                        var startBtn = document.getElementById('timer-start');
                        if (startBtn) startBtn.click();
                    } else if (action === 'timer_pause' || action === 'timer_reset') {
                        var stopBtn = document.getElementById('timer-stop');
                        if (stopBtn) stopBtn.click();
                    } else if (action === 'timer_set') {
                        var secs = Number(act.payload && act.payload.seconds || 60);
                        var mIn = document.getElementById('popup-timer-minutes') || document.getElementById('timer-minutes');
                        var sIn = document.getElementById('popup-timer-seconds') || document.getElementById('timer-seconds');
                        if (mIn) mIn.value = String(Math.floor(secs / 60));
                        if (sIn) sIn.value = String(secs % 60);
                        var startB = document.getElementById('timer-start');
                        if (startB) startB.click();
                    } else if (action === 'timer_add') {
                        if (typeof remainingSeconds !== 'undefined') {
                            remainingSeconds = Math.max(0, Number(remainingSeconds || 0) + Number((act.payload && act.payload.deltaSeconds) || 60));
                        }
                    } else if (action === 'sound_play') {
                        var snd = (act.payload && act.payload.sound) ? String(act.payload.sound) : 'beep';
                        if (snd === 'white' || snd === 'pink' || snd === 'brown' || snd === 'file') {
                            var tBtn = document.getElementById('wn-type-' + snd);
                            if (tBtn) tBtn.click();
                            var pBtn = document.getElementById('wn-play-btn');
                            if (pBtn && !pBtn.classList.contains('playing')) pBtn.click();
                        } else if (snd === 'play') {
                            var playBtn = document.getElementById('wn-play-btn');
                            if (playBtn) playBtn.click();
                        } else if (snd === 'mute') {
                            var muteBtn = document.getElementById('wn-mute-btn');
                            if (muteBtn) muteBtn.click();
                        } else if (snd === 'sfx_mute') {
                            var sfxBtn = document.getElementById('ucm-sfx-mute-btn');
                            if (sfxBtn) sfxBtn.click();
                        } else {
                            var testBeep = document.getElementById('timer-test-beep');
                            if (testBeep) testBeep.click();
                        }
                    } else if (action === 'toggle_presentation') {
                        var presBtn = document.getElementById('ucm-pres-toggle-btn') || document.getElementById('presentation-mode-btn') || document.getElementById('cm-presentation-btn');
                        if (presBtn) presBtn.click();
                    }
                    _remotePushStateDebounced();
                } catch (e) { console.warn('_cmsRemoteAction error:', e); }
            };

            if (window.RemoteHost && typeof window.RemoteHost.register === 'function') {
                window.RemoteHost.register({
                    appId: 'class-management',
                    getTitle: function () {
                        var lbl = (typeof rawMeta !== 'undefined' && rawMeta[selectedGroupName] && rawMeta[selectedGroupName].name)
                            ? rawMeta[selectedGroupName].name : selectedGroupName;
                        return 'Class Management' + (lbl ? ' — ' + lbl : '');
                    },
                    getState: _buildCmsRemoteState,
                    onAction: window._cmsRemoteAction,
                    onStatus: function (st) {
                        if (typeof window._cmsRemoteStatusUpdate === 'function') {
                            window._cmsRemoteStatusUpdate(st ? st.count : 0);
                        }
                    }
                });
            }

            // ── Status update from main process (connected phone count) ─
            window._cmsRemoteStatusUpdate = function (count) {
                var badge = document.getElementById('remote-connected-badge');
                if (badge) {
                    badge.textContent = count > 0 ? String(count) : '';
                    badge.style.display = count > 0 ? 'inline-block' : 'none';
                }
                var statusEl = document.getElementById('remote-modal-status');
                if (statusEl) {
                    statusEl.textContent = count > 0
                        ? (t('remote_phones_connected') || '{count} phone(s) connected').replace('{count}', count)
                        : (t('remote_no_phones_connected') || 'No phones connected');
                    statusEl.style.color = count > 0 ? '#16a34a' : '#888';
                }
            };

            // ── Mode toggle ────────────────────────────────────────────
            window._remoteSetMode = function (mode) {
                _currentMode = mode;
                var localBtn = document.getElementById('remote-mode-local-btn');
                var extBtn = document.getElementById('remote-mode-ext-btn');
                var localFlds = document.getElementById('remote-local-fields');
                var extFlds = document.getElementById('remote-ext-fields');
                if (mode === 'external') {
                    if (localBtn) { localBtn.style.background = '#f8fafc'; localBtn.style.color = '#334155'; }
                    if (extBtn) { extBtn.style.background = '#2563eb'; extBtn.style.color = '#fff'; }
                    if (localFlds) localFlds.style.display = 'none';
                    if (extFlds) extFlds.style.display = 'block';
                } else {
                    if (localBtn) { localBtn.style.background = '#2563eb'; localBtn.style.color = '#fff'; }
                    if (extBtn) { extBtn.style.background = '#f8fafc'; extBtn.style.color = '#334155'; }
                    if (localFlds) localFlds.style.display = 'block';
                    if (extFlds) extFlds.style.display = 'none';
                }
                // Persist choice
                if (window.Desktop && window.Desktop.isElectron() && typeof Desktop.remoteConfigSave === 'function') {
                    Desktop.remoteConfigSave(_remoteGetConfig()).catch(function () { });
                }
            };

            function _remoteGetConfig() {
                return {
                    mode: _currentMode,
                    serverUrl: (document.getElementById('remote-server-url') || {}).value || '',
                    hostSecret: (document.getElementById('remote-host-secret') || {}).value || ''
                };
            }

            // ── Modal open / close ─────────────────────────────────────
            window.openRemoteModal = function (triggerEvent) {
                if (window.RemoteHost && typeof window.RemoteHost.openEasyWizard === 'function') {
                    window.RemoteHost.openEasyWizard();
                    return;
                }
                if (window.CmtWizard && !(triggerEvent && triggerEvent.shiftKey)) {
                    openRemoteWizard();
                    return;
                }
                openLegacyRemoteModal();
            };

            function openLegacyRemoteModal() {
                var overlay = document.getElementById('remote-overlay');
                if (!overlay) return;
                overlay.style.display = 'flex';

                if (window.Desktop && window.Desktop.isElectron()) {
                    var loadCfg = typeof Desktop.remoteConfigRead === 'function'
                        ? Desktop.remoteConfigRead()
                        : Promise.resolve({ ok: true, config: {} });

                    loadCfg.then(function (r) {
                        var cfg = (r && r.config) || {};
                        if (cfg.serverUrl) {
                            var urlEl = document.getElementById('remote-server-url');
                            if (urlEl) urlEl.value = cfg.serverUrl;
                        }
                        if (cfg.hostSecret) {
                            var secEl = document.getElementById('remote-host-secret');
                            if (secEl) secEl.value = cfg.hostSecret;
                        }
                        _remoteSetMode(cfg.mode === 'external' ? 'external' : 'local');

                        return Desktop.remoteStatus();
                    }).then(function (s) {
                        if (s && s.running) { _showServerOn(s); } else { _showServerOff(); }
                    }).catch(function () { _showServerOff(); });
                }
            }

            function openRemoteWizard() {
                var tr = function (k, fb) {
                    try { if (window.i18n && i18n.t) { var v = i18n.t(k); if (v && v !== k) return v; } } catch (_) {}
                    return fb;
                };
                var initialCfg = { mode: 'local', port: 8787, serverUrl: '', hostSecret: '', status: null };
                var isClosed = false;

                var wiz = CmtWizard.open({
                    id: 'cm-remote-wizard',
                    title: tr('cmRemoteWizTitle', 'Connect Your Phone Remote'),
                    icon: 'phone.svg',
                    width: '680px',
                    initialState: initialCfg,
                    onClose: function () { isClosed = true; },
                    quickModeToggle: {
                        label: tr('wizQuickAdvanced', 'Quick / Advanced'),
                        icon: 'settings.svg',
                        onClick: function (w) {
                            w.close();
                            openLegacyRemoteModal();
                        }
                    },
                    steps: [
                        {
                            id: 'network',
                            label: tr('cmRemoteWizStep1', '1. Wi-Fi'),
                            render: function (container, st, ctx) {
                                container.innerHTML =
                                    '<h3 class="cmt-wiz-step-heading">' + ctx.escHtml(tr('cmRemoteWizNetHeading', 'How is your phone connected?')) + '</h3>' +
                                    '<p class="cmt-wiz-step-sub">' + ctx.escHtml(tr('cmRemoteWizNetSub', 'Most teachers use Classroom Wi-Fi. Use External Server only if your school blocks direct device connections.')) + '</p>';
                                var opts = [
                                    { id: 'local', icon: 'network.svg', badge: tr('wizRecommended', 'Recommended'), title: tr('cmRemoteOptLocal', 'Same Classroom Wi-Fi'), desc: tr('cmRemoteOptLocalDesc', 'Phone and computer are on the same Wi-Fi or hotspot. Fastest setup.') },
                                    { id: 'external', icon: 'globe.svg', badge: 'Web', title: tr('cmRemoteOptExt', 'School / External Server'), desc: tr('cmRemoteOptExtDesc', 'Connect through a relay URL if your school network isolates devices.') }
                                ];
                                ctx.renderCards(container, opts, st.mode, function (item) {
                                    st.mode = item.id;
                                    extBox.style.display = st.mode === 'external' ? 'block' : 'none';
                                });
                                var extBox = document.createElement('div');
                                extBox.className = 'cmt-wiz-section';
                                extBox.style.marginTop = '12px';
                                extBox.style.display = st.mode === 'external' ? 'block' : 'none';
                                extBox.innerHTML =
                                    '<label class="cmt-wiz-label">' + ctx.escHtml(tr('cmRemoteExtUrl', 'Server URL')) + '</label>' +
                                    '<input type="text" class="cmt-wiz-input" id="cm-wiz-ext-url" placeholder="https://..." value="' + ctx.escHtml(st.serverUrl) + '" style="margin-bottom:10px;">' +
                                    '<label class="cmt-wiz-label">' + ctx.escHtml(tr('cmRemoteExtSecret', 'Host Secret (Optional)')) + '</label>' +
                                    '<input type="password" class="cmt-wiz-input" id="cm-wiz-ext-secret" value="' + ctx.escHtml(st.hostSecret) + '">';
                                extBox.querySelector('#cm-wiz-ext-url').addEventListener('input', function () { st.serverUrl = this.value.trim(); });
                                extBox.querySelector('#cm-wiz-ext-secret').addEventListener('input', function () { st.hostSecret = this.value; });
                                container.appendChild(extBox);
                            },
                            validate: function (st) {
                                if (st.mode === 'external' && !st.serverUrl) {
                                    return tr('cmRemoteErrUrl', 'Please enter the external server URL.');
                                }
                                return true;
                            }
                        },
                        {
                            id: 'connect',
                            label: tr('cmRemoteWizStep2', '2. Start'),
                            render: function (container, st, ctx) {
                                var running = !!(st.status && (st.status.running || st.status.ok));
                                container.innerHTML =
                                    '<h3 class="cmt-wiz-step-heading">' + ctx.escHtml(tr('cmRemoteWizStartHeading', 'Start Classroom Connection')) + '</h3>' +
                                    '<p class="cmt-wiz-step-sub">' + ctx.escHtml(tr('cmRemoteWizStartSub', 'Turn on the connection so your phone can link to this session.')) + '</p>' +
                                    '<div class="cmt-wiz-summary-box" id="cm-wiz-conn-box">' +
                                      '<div><strong>' + ctx.escHtml(tr('cmRemoteStatusLabel', 'Status:')) + '</strong> <span id="cm-wiz-status-txt">' + ctx.escHtml(running ? tr('cmRemoteRunning', 'Connected & Ready') : tr('cmRemoteStopped', 'Not started yet')) + '</span></div>' +
                                    '</div>' +
                                    '<div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;">' +
                                      '<button type="button" class="cmt-wiz-btn cmt-wiz-btn-primary" id="cm-wiz-start-btn">' + ctx.iconHtml('play.svg') + ' <span>' + ctx.escHtml(running ? tr('cmRemoteRestartBtn', 'Restart Connection') : tr('cmRemoteStartBtn', 'Start Connection')) + '</span></button>' +
                                      (running ? '<button type="button" class="cmt-wiz-btn" id="cm-wiz-stop-btn">' + ctx.iconHtml('close.svg') + ' <span>' + ctx.escHtml(tr('cmRemoteStopBtn', 'Stop')) + '</span></button>' : '') +
                                    '</div>';

                                container.querySelector('#cm-wiz-start-btn').addEventListener('click', function () {
                                    if (!window.Desktop || !window.Desktop.isElectron()) {
                                        ctx.setError('Desktop API not available in browser preview.');
                                        return;
                                    }
                                    var cfgToSave = { mode: st.mode, serverUrl: st.serverUrl, hostSecret: st.hostSecret };
                                    if (typeof Desktop.remoteConfigSave === 'function') Desktop.remoteConfigSave(cfgToSave).catch(function () {});
                                    var opts = st.mode === 'local'
                                        ? { mode: 'local', port: st.port || 8787 }
                                        : { mode: 'external', serverUrl: st.serverUrl, hostSecret: st.hostSecret };
                                    Desktop.remoteStart(opts).then(function (res) {
                                        if (isClosed) return;
                                        if (res && res.ok) {
                                            st.status = Object.assign({ running: true }, res);
                                            _showServerOn(st.status);
                                            ctx.next();
                                        } else {
                                            ctx.setError((res && res.error) || 'Could not start remote server.');
                                        }
                                    }).catch(function (e) { if (!isClosed) ctx.setError(e && e.message ? e.message : String(e)); });
                                });
                                var stopBtn = container.querySelector('#cm-wiz-stop-btn');
                                if (stopBtn) {
                                    stopBtn.addEventListener('click', function () {
                                        if (window.Desktop && Desktop.remoteStop) {
                                            Desktop.remoteStop().then(function () {
                                                if (isClosed) return;
                                                st.status = null;
                                                _showServerOff();
                                                ctx.refresh();
                                            });
                                        }
                                    });
                                }
                            }
                        },
                        {
                            id: 'scan',
                            label: tr('cmRemoteWizStep3', '3. Scan QR'),
                            render: function (container, st, ctx) {
                                var s = st.status;
                                if (!s || (!s.running && !s.ok)) {
                                    container.innerHTML =
                                        '<h3 class="cmt-wiz-step-heading">' + ctx.escHtml(tr('cmRemoteNotReady', 'Connection not started')) + '</h3>' +
                                        '<p class="cmt-wiz-step-sub">' + ctx.escHtml(tr('cmRemoteGoBackStart', 'Go back to Step 2 and click Start Connection first.')) + '</p>';
                                    return;
                                }
                                var url;
                                if (s.mode === 'external') {
                                    var baseUrl = (s.httpUrl || s.serverUrl || '').replace(/\/remote\.html$/, '').replace(/\/+$/, '');
                                    url = baseUrl + '/?t=' + s.token;
                                } else {
                                    url = 'http://' + s.ip + ':' + s.port + '/?t=' + s.token;
                                }
                                var qrSrc = (window.CmtQrCode && typeof window.CmtQrCode.toDataUrl === 'function')
                                    ? window.CmtQrCode.toDataUrl(url, 140)
                                    : '';
                                container.innerHTML =
                                    '<h3 class="cmt-wiz-step-heading">' + ctx.escHtml(tr('cmRemoteScanHeading', 'Scan this QR code with your phone')) + '</h3>' +
                                    '<p class="cmt-wiz-step-sub">' + ctx.escHtml(tr('cmRemoteScanSub', 'Open your phone camera and point it at the QR code, or open the link below.')) + '</p>' +
                                    '<div class="cmt-wiz-section" style="display:flex;align-items:center;gap:16px;flex-wrap:wrap;">' +
                                      (qrSrc ? '<img src="' + ctx.escHtml(qrSrc) + '" alt="QR Code" style="width:120px;height:120px;border:2px solid #333;border-radius:6px;background:#fff;">' : '') +
                                      '<div style="flex:1;min-width:200px;">' +
                                        '<div style="font-size:0.78rem;font-weight:800;text-transform:uppercase;margin-bottom:4px;">' + ctx.escHtml(tr('cmRemoteJoinLink', 'Direct Link')) + '</div>' +
                                        '<div style="word-break:break-all;font-size:0.84rem;font-weight:700;padding:6px 8px;background:#fff;border:1.5px solid #333;border-radius:4px;margin-bottom:8px;">' + ctx.escHtml(url) + '</div>' +
                                        '<button type="button" class="cmt-wiz-btn cmt-wiz-btn-subtle" id="cm-wiz-copy-url">' + ctx.iconHtml('copy.svg') + ' <span>' + ctx.escHtml(tr('copy', 'Copy Link')) + '</span></button>' +
                                      '</div>' +
                                    '</div>' +
                                    '<details style="margin-top:10px;font-size:0.8rem;color:#475569;">' +
                                      '<summary style="cursor:pointer;font-weight:700;">' + ctx.escHtml(tr('cmRemoteHelpTitle', 'Phone cannot connect on school Wi-Fi?')) + '</summary>' +
                                      '<p style="margin:6px 0 0;">' + ctx.escHtml(tr('cmRemoteHelpText', 'If Windows Firewall blocks the connection, ask IT to allow port ' + (s.port || 8787) + ', or go back to Step 1 and switch to External Server.')) + '</p>' +
                                    '</details>';
                                container.querySelector('#cm-wiz-copy-url').addEventListener('click', function () {
                                    if (navigator.clipboard && navigator.clipboard.writeText) {
                                        navigator.clipboard.writeText(url).then(function () {
                                            if (typeof showToast === 'function') showToast(tr('copied', 'Link copied!'));
                                        });
                                    }
                                });
                            }
                        }
                    ],
                    finishLabel: tr('wizFinish', 'Done'),
                    finishIcon: 'check.svg'
                });

                if (window.Desktop && window.Desktop.isElectron() && wiz) {
                    var loadCfg = typeof Desktop.remoteConfigRead === 'function' ? Desktop.remoteConfigRead() : Promise.resolve({ ok: true, config: {} });
                    loadCfg.then(function (r) {
                        if (isClosed) return null;
                        var cfg = (r && r.config) || {};
                        if (wiz.getStepIndex() === 0) {
                            wiz.setState({
                                mode: cfg.mode === 'external' ? 'external' : 'local',
                                serverUrl: cfg.serverUrl || '',
                                hostSecret: cfg.hostSecret || ''
                            });
                        }
                        return Desktop.remoteStatus();
                    }).then(function (s) {
                        if (isClosed || !s) return;
                        if (s.running) {
                            wiz.setState({ status: s });
                            wiz.goTo(2);
                        } else if (wiz.getStepIndex() === 0) {
                            wiz.refresh();
                        }
                    }).catch(function () {});
                }
            }

            window.closeRemoteModal = function () {
                var overlay = document.getElementById('remote-overlay');
                if (overlay) overlay.style.display = 'none';
            };

            function _showServerOff() {
                document.getElementById('remote-server-off').style.display = 'block';
                document.getElementById('remote-server-on').style.display = 'none';
            }

            function _showServerOn(s) {
                document.getElementById('remote-server-off').style.display = 'none';
                document.getElementById('remote-server-on').style.display = 'block';

                var url;
                if (s.mode === 'external' && s.httpUrl) {
                    url = s.httpUrl.replace(/\/remote\.html$/, '') + '/?t=' + s.token;
                    var hintEl = document.getElementById('remote-local-hint');
                    if (hintEl) hintEl.style.display = 'none';
                } else {
                    url = 'http://' + s.ip + ':' + s.port + '/?t=' + s.token;
                    var hintEl2 = document.getElementById('remote-local-hint');
                    if (hintEl2) {
                        hintEl2.style.display = 'block';
                        var cmdEl = document.getElementById('remote-firewall-cmd');
                        if (cmdEl) cmdEl.textContent =
                            'netsh advfirewall firewall add rule name="CMT Classroom Server" dir=in action=allow protocol=TCP localport=' + s.port + ' profile=any';
                    }
                }

                document.getElementById('remote-url-display').textContent = url;
                document.getElementById('remote-token-display').textContent = s.token;
                var qrImg = document.getElementById('remote-qr-img');
                if (qrImg) {
                    var qrData = (window.CmtQrCode && typeof window.CmtQrCode.toDataUrl === 'function')
                        ? window.CmtQrCode.toDataUrl(url, 96)
                        : '';
                    qrImg.style.display = qrData ? 'block' : 'none';
                    if (qrData) qrImg.src = qrData;
                }
                window._cmsRemoteStatusUpdate(s.connected || 0);
                _remotePushStateDebounced();
            }

            // ── Start / stop server ────────────────────────────────────
            window._remoteStartServer = function () {
                if (!window.Desktop || !window.Desktop.isElectron()) { showToast('Desktop API not available.', true); return; }
                var cfg = _remoteGetConfig();
                // Save config before starting
                if (typeof Desktop.remoteConfigSave === 'function') Desktop.remoteConfigSave(cfg).catch(function () { });

                var opts = { mode: cfg.mode };
                if (cfg.mode === 'local') {
                    opts.port = parseInt((document.getElementById('remote-port-input') || {}).value, 10) || 8787;
                } else {
                    opts.serverUrl = cfg.serverUrl;
                    opts.hostSecret = cfg.hostSecret;
                }

                window.Desktop.remoteStart(opts).then(function (res) {
                    if (res && res.ok) {
                        _showServerOn(res);
                    } else {
                        showToast('Could not start remote server: ' + (res && res.error ? res.error : 'Unknown error'), true);
                    }
                }).catch(function (e) { showToast('Error: ' + (e && e.message ? e.message : String(e)), true); });
            };

            window._remoteStopServer = function () {
                if (!window.Desktop || !window.Desktop.isElectron()) return;
                window.Desktop.remoteStop().then(function () { _showServerOff(); }).catch(function () { });
            };

            window._remoteCopyUrl = function () {
                var url = document.getElementById('remote-url-display').textContent;
                if (url && navigator.clipboard) {
                    navigator.clipboard.writeText(url).then(function () {
                        var btn = document.querySelector('[data-cmev-436]');
                        if (btn) { btn.innerHTML = '<img src="../assets/icons/check.svg" class="btn-icon" alt="" style="width:13px;height:13px;" />'; setTimeout(function () { btn.innerHTML = '<img src="../assets/icons/copy.svg" class="btn-icon" alt="" style="width:13px;height:13px;" />'; }, 1500); }
                    }).catch(function () { });
                }
            };

            window._remoteNewToken = async function () {
                if (!window.Desktop || !window.Desktop.isElectron()) return;
                if (!await showConfirm('Generate a new token? Connected phones will be disconnected.')) return;
                window.Desktop.remoteNewToken().then(function (res) {
                    if (res && res.ok) {
                        var ip = res.ip || '';
                        var port = res.port || 8787;
                        var url = res.mode === 'external' && res.httpUrl
                            ? res.httpUrl.replace(/\/remote\.html$/, '') + '/?t=' + res.token
                            : 'http://' + ip + ':' + port + '/?t=' + res.token;
                        document.getElementById('remote-url-display').textContent = url;
                        document.getElementById('remote-token-display').textContent = res.token;
                        var qrImg = document.getElementById('remote-qr-img');
                        if (qrImg) {
                            var qrData = (window.CmtQrCode && typeof window.CmtQrCode.toDataUrl === 'function')
                                ? window.CmtQrCode.toDataUrl(url, 96)
                                : '';
                            qrImg.style.display = qrData ? 'block' : 'none';
                            if (qrData) qrImg.src = qrData;
                        }
                        window._cmsRemoteStatusUpdate(0);
                    }
                }).catch(function () { });
            };
        })();

        // u2500u2500 Cross-app data sync u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500u2500
        if (window.Desktop && typeof Desktop.onDataChanged === 'function') {
            window._cmtHotReload = async function (data) {
                if (!data) return;
                if (window.__cmAppInitPromise) {
                    try { await window.__cmAppInitPromise; } catch (_) { }
                }
                if (data.filename === 'class-groups.js' && typeof Desktop.readText === 'function') {
                    try {
                        var r = await Desktop.readText('user', 'class-groups.js');
                        if (r && r.ok && r.content) {
                            var fn = new Function(r.content + '\nreturn (typeof CLASS_GROUPS_DATA !== "undefined") ? CLASS_GROUPS_DATA : { classGroupsMeta: (typeof CLASS_GROUPS_META !== "undefined" ? CLASS_GROUPS_META : {}) };');
                            var parsed = fn();
                            if (parsed && (parsed.classGroupsMeta || parsed.classGroups)) {
                                rawData = parsed.classGroups || {};
                                rawMeta = parsed.classGroupsMeta || {};
                                window.CLASS_GROUPS = rawData;
                                window.CLASS_GROUPS_META = rawMeta;
                                studentGroups = {};
                                if (typeof buildStudentGroups === 'function') buildStudentGroups();
                                if (typeof renderGroupButtons === 'function') renderGroupButtons();
                            }
                        }
                    } catch (e) { location.reload(); }
                } else {
                    location.reload();
                }
            };
            Desktop.onDataChanged(function (data) {
                if (PRESENTATION_MODE) return;
                if (data && (data.filename === 'class-groups.js' || data.filename === 'config.js')) {
                    Promise.resolve(window.__cmAppInitPromise).then(function () {
                        showDataChangedBanner(data);
                    });
                }
            });
        }

        // ── Lesson Runner Integration (Lesson Creator) ───────────────────────────
        (function () {
            function escapeHtml(str) {
                if (typeof escapeSettingsHtml === 'function') return escapeSettingsHtml(str);
                return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
            }

            function getCmsClassDisplayName(cid) {
                if (!cid) return '';
                var meta = (loadedConfigCache && loadedConfigCache.classGroupsMeta) || (typeof CLASS_GROUPS_META !== 'undefined' ? CLASS_GROUPS_META : {}) || {};
                if (meta[cid] && meta[cid].name) return meta[cid].name;
                for (var k in meta) {
                    if (k === cid && meta[k].name) return meta[k].name;
                }
                return cid;
            }

            function isPlanMatchingClass(pClassId, targetClassId) {
                if (!pClassId || !targetClassId) return false;
                if (pClassId === targetClassId) return true;
                if (selectedGroupName && pClassId === selectedGroupName) return true;
                var nameA = getCmsClassDisplayName(pClassId);
                var nameB = getCmsClassDisplayName(targetClassId);
                if (nameA && nameB && nameA.toLowerCase() === nameB.toLowerCase()) return true;
                return false;
            }

            window.CmsLessonRunner = {
                activePlan: null,
                activePhaseIndex: 0,
                pendingDetectedPlan: null,

                init: async function () {
                    if (window.__cmAppInitPromise) {
                        try { await window.__cmAppInitPromise; } catch (_) { }
                    }
                    var params = new URLSearchParams(window.location.search);
                    var planId = params.get('loadLessonPlanId');
                    if (planId) {
                        await this.loadPlanById(planId);
                    } else if (typeof selectedGroupName !== 'undefined' && selectedGroupName) {
                        await this.checkClassPlanOnSelect(selectedGroupName);
                    }
                },

                checkClassPlanOnSelect: async function (classId) {
                    if (!classId || this.activePlan) return;
                    try {
                        var todayStr = new Date().toISOString().slice(0, 10);
                        var matchingPlans = [];

                        if (window.Desktop && Desktop.isElectron() && typeof Desktop.listByPath === 'function') {
                            var allFilesToScan = [];
                            var listRes = await Desktop.listByPath('user', 'lessons', { extensions: ['.json'] });
                            var files = (listRes && listRes.ok && Array.isArray(listRes.files)) ? listRes.files : [];
                            files.forEach(function (f) {
                                if (f && f.filename && f.filename.endsWith('.json')) {
                                    allFilesToScan.push({ target: 'user', relPath: f.relativePath || ('lessons/' + f.filename) });
                                }
                            });

                            var results = await Promise.all(allFilesToScan.map(function (item) {
                                return Desktop.readByPath(item.target, item.relPath).catch(function () { return null; });
                            }));
                            for (var i = 0; i < results.length; i++) {
                                var res = results[i];
                                if (res && res.ok && res.content) {
                                    try {
                                        var p = JSON.parse(res.content);
                                        if (p && isPlanMatchingClass(p.classId, classId)) {
                                            var planDate = p.date ? String(p.date).slice(0, 10) : '';
                                            if (planDate === todayStr) {
                                                matchingPlans.push(p);
                                            }
                                        }
                                    } catch (_) {}
                                }
                            }
                        } else {
                            for (var key in localStorage) {
                                if (key.startsWith('cmt-lesson-')) {
                                    try {
                                        var p = JSON.parse(localStorage.getItem(key));
                                        if (p && isPlanMatchingClass(p.classId, classId)) {
                                            var planDate = p.date ? String(p.date).slice(0, 10) : '';
                                            if (planDate === todayStr) {
                                                matchingPlans.push(p);
                                            }
                                        }
                                    } catch (_) {}
                                }
                            }
                        }

                        if (matchingPlans.length === 1) {
                            this.loadPlan(matchingPlans[0]);
                        } else if (matchingPlans.length > 1) {
                            this.showMultiplePlansChoice(matchingPlans);
                        }
                    } catch (e) {
                        console.warn('CmsLessonRunner checkClassPlanOnSelect:', e);
                    }
                },

                showMultiplePlansChoice: function (plans) {
                    var listContainer = document.getElementById('clr-multiple-plans-list');
                    if (!listContainer) return;
                    listContainer.innerHTML = '';
                    var self = this;
                    plans.forEach(function (plan) {
                        var card = document.createElement('div');
                        card.className = 'choice-plan-card';
                        card.style.cssText = 'border:2px solid #111; border-radius:6px; padding:10px 12px; cursor:pointer; background:#f8fafc; display:flex; justify-content:space-between; align-items:center;';
                        var clsName = getCmsClassDisplayName(plan.classId);
                        card.innerHTML = '<div>' +
                            '<div style="font-weight:800; font-size:0.92rem; color:#111;">' + escapeHtml(plan.title || 'Untitled') + '</div>' +
                            '<div style="font-size:0.78rem; color:#555; margin-top:2px;">' + (clsName ? '<strong>' + escapeHtml(clsName) + '</strong> &bull; ' : '') + (plan.sections || []).length + ' phases &bull; ' + (plan.totalDuration || plan.targetDuration || 60) + ' min' + (plan.unitTopic ? ' &bull; ' + escapeHtml(plan.unitTopic) : '') + '</div>' +
                            '</div>' +
                            '<span style="background:#111; color:#fff; font-size:0.75rem; font-weight:700; padding:4px 10px; border-radius:4px;">Load</span>';
                        
                        card.onmouseenter = function () { card.style.background = '#e0f2fe'; };
                        card.onmouseleave = function () { card.style.background = '#f8fafc'; };
                        card.onclick = function () {
                            self.loadPlan(plan);
                            self.dismissDetectedModal();
                        };
                        listContainer.appendChild(card);
                    });

                    var modal = document.getElementById('clr-plan-detected-modal');
                    if (modal) modal.style.display = 'flex';
                },

                dismissDetectedModal: function () {
                    this.pendingDetectedPlan = null;
                    var modal = document.getElementById('clr-plan-detected-modal');
                    if (modal) modal.style.display = 'none';
                },

                acceptDetectedPlan: function () {
                    if (this.pendingDetectedPlan) {
                        this.loadPlan(this.pendingDetectedPlan);
                    }
                    this.dismissDetectedModal();
                },

                loadPlanById: async function (planId) {
                    if (!planId) return;
                    try {
                        if (window.Desktop && Desktop.isElectron() && typeof Desktop.listByPath === 'function') {
                            var allFilesToScan = [];
                            
                            // 1. Scan user/lessons/ and user/ root concurrently
                            var listPair = await Promise.all([
                                Desktop.listByPath('user', 'lessons', { extensions: ['.json'] }).catch(function () { return null; }),
                                typeof Desktop.listFiles === 'function'
                                    ? Desktop.listFiles('user', { extensions: ['.json'] }).catch(function () { return null; })
                                    : Promise.resolve(null)
                            ]);
                            var listRes = listPair[0];
                            var files = (listRes && listRes.ok && Array.isArray(listRes.files)) ? listRes.files : [];
                            files.forEach(function (f) {
                                if (f && f.filename) {
                                    allFilesToScan.push({ target: 'user', relPath: f.relativePath || ('lessons/' + f.filename) });
                                }
                            });

                            var rootRes = listPair[1];
                            var rootFiles = (rootRes && rootRes.ok && Array.isArray(rootRes.files)) ? rootRes.files : [];
                            rootFiles.forEach(function (f) {
                                if (f && f.filename && f.filename.startsWith('lp_')) {
                                    allFilesToScan.push({ target: 'user', relPath: f.filename });
                                }
                            });

                            var results = await Promise.all(allFilesToScan.map(function (item) {
                                return Desktop.readByPath(item.target, item.relPath).catch(function () { return null; });
                            }));
                            for (var i = 0; i < results.length; i++) {
                                var res = results[i];
                                if (res && res.ok && res.content) {
                                    try {
                                        var p = JSON.parse(res.content);
                                        if (p && (p.id === planId || String(p.id) === String(planId))) {
                                            this.loadPlan(p);
                                            return;
                                        }
                                    } catch (_) {}
                                }
                            }
                        } else {
                            var stored = localStorage.getItem('cmt-lesson-' + planId);
                            if (stored) {
                                var p = JSON.parse(stored);
                                if (p) {
                                    this.loadPlan(p);
                                    return;
                                }
                            }
                        }
                    } catch (e) {
                        console.warn('CmsLessonRunner loadPlanById failed:', e);
                    }
                },

                lessonStartTime: null,

                setLessonStartTime: function (timeVal) {
                    if (timeVal instanceof Date && !isNaN(timeVal.getTime())) {
                        this.lessonStartTime = new Date(timeVal);
                    } else if (typeof timeVal === 'string' && timeVal.indexOf(':') !== -1) {
                        var parts = timeVal.trim().split(':');
                        var now = new Date();
                        now.setHours(parseInt(parts[0], 10) || 0, parseInt(parts[1], 10) || 0, 0, 0);
                        this.lessonStartTime = now;
                    } else {
                        this.lessonStartTime = new Date();
                    }
                },

                startActivityNow: function () {
                    this.lessonStartTime = new Date();
                    this.renderCurrentPhase();
                    
                    if (this.activePlan && Array.isArray(this.activePlan.sections) && this.activePlan.sections[this.activePhaseIndex]) {
                        var durMins = Number(this.activePlan.sections[this.activePhaseIndex].duration) || 5;
                        var minsInput = document.getElementById('overlay-timer-minutes');
                        var hrsInput = document.getElementById('overlay-timer-hours');
                        if (minsInput && hrsInput) {
                            hrsInput.value = 0;
                            minsInput.value = durMins;
                            if (typeof syncOverlaySettingsToPopup === 'function') syncOverlaySettingsToPopup();
                        }
                    }

                    if (typeof showToast === 'function') {
                        var timeSpan = this.getPhaseTimeSpan(this.activePhaseIndex);
                        showToast('Activity started at ' + timeSpan.startStr + '!');
                    }
                },

                formatTimeStr: function (dateObj) {
                    if (!dateObj || isNaN(dateObj.getTime())) return '--:--';
                    var hh = String(dateObj.getHours()).padStart(2, '0');
                    var mm = String(dateObj.getMinutes()).padStart(2, '0');
                    return hh + ':' + mm;
                },

                getPhaseTimeSpan: function (phaseIdx) {
                    if (!this.activePlan || !Array.isArray(this.activePlan.sections)) {
                        return { startStr: '--:--', endStr: '--:--' };
                    }
                    var baseTime = this.lessonStartTime || new Date();
                    var offsetMins = 0;
                    for (var i = 0; i < phaseIdx; i++) {
                        offsetMins += Number(this.activePlan.sections[i].duration) || 0;
                    }
                    var phaseDur = Number(this.activePlan.sections[phaseIdx].duration) || 0;
                    var startTime = new Date(baseTime.getTime() + offsetMins * 60000);
                    var endTime = new Date(startTime.getTime() + phaseDur * 60000);
                    return {
                        startStr: this.formatTimeStr(startTime),
                        endStr: this.formatTimeStr(endTime),
                        startTime: startTime,
                        endTime: endTime
                    };
                },

                toggleCollapse: function () {
                    lessonRunnerCollapsed = !lessonRunnerCollapsed;
                    var container = document.getElementById('cms-lesson-runner-container');
                    if (container) {
                        container.classList.toggle('is-collapsed', lessonRunnerCollapsed);
                    }
                    var btn = document.getElementById('clr-collapse-btn');
                    if (btn) {
                        btn.textContent = lessonRunnerCollapsed ? '▼' : '▲';
                    }
                    try { localStorage.setItem('cms-lr-collapsed', lessonRunnerCollapsed ? '1' : '0'); } catch (_) {}
                    if (!PRESENTATION_MODE && typeof _broadcastPresentationState === 'function') {
                        _broadcastPresentationState();
                    }
                },

                loadPlan: function (plan) {
                    if (!plan || !Array.isArray(plan.sections)) return;
                    this.activePlan = plan;
                    this.activePhaseIndex = 0;

                    // Initialize startTime from planner slot time, plan scheduled startTime, or current clock time
                    if (typeof selectedPlannerSlot !== 'undefined' && selectedPlannerSlot && selectedPlannerSlot.time) {
                        this.setLessonStartTime(selectedPlannerSlot.time);
                    } else if (plan.startTime) {
                        this.setLessonStartTime(plan.startTime);
                    } else {
                        this.setLessonStartTime(new Date());
                    }

                    var container = document.getElementById('cms-lesson-runner-container');
                    if (container) {
                        container.classList.remove('cms-lr-mode-compact', 'cms-lr-mode-collapsible', 'cms-lr-mode-single');
                        container.classList.add('cms-lr-mode-' + (lessonRunnerLayout || 'compact'));
                        container.classList.toggle('is-collapsed', !!lessonRunnerCollapsed);
                        container.style.display = '';
                    }

                    var cBtn = document.getElementById('clr-collapse-btn');
                    if (cBtn) cBtn.textContent = lessonRunnerCollapsed ? '▼' : '▲';

                    // Auto-select class group if specified in plan and available
                    if (plan.classId && typeof selectGroup === 'function' && selectedGroupName !== plan.classId) {
                        if (typeof studentGroups !== 'undefined' && studentGroups[plan.classId]) {
                            selectGroup(plan.classId);
                        }
                    }

                    this.renderCurrentPhase();
                    if (typeof window.refreshIntervalPlanImportBtn === 'function') {
                        window.refreshIntervalPlanImportBtn();
                    }
                    if (!PRESENTATION_MODE && typeof _broadcastPresentationState === 'function') {
                        _broadcastPresentationState();
                    }
                    if (typeof showToast === 'function') showToast('Lesson Plan Loaded: ' + (plan.title || 'Untitled'));
                },

                unloadPlan: function () {
                    this.activePlan = null;
                    this.activePhaseIndex = 0;
                    var container = document.getElementById('cms-lesson-runner-container');
                    if (container) container.style.display = 'none';
                    if (typeof window.refreshIntervalPlanImportBtn === 'function') {
                        window.refreshIntervalPlanImportBtn();
                    }
                    if (!PRESENTATION_MODE && typeof _broadcastPresentationState === 'function') {
                        _broadcastPresentationState();
                    }
                },

                sendToSequenceTimer: function (autoStart) {
                    if (!this.activePlan) return false;
                    if (typeof window.importLessonPlanToSequence === 'function') {
                        return window.importLessonPlanToSequence(this.activePlan, !!autoStart);
                    }
                    return false;
                },

                renderCurrentPhase: function (opts) {
                    opts = opts || {};
                    if (!this.activePlan || !this.activePlan.sections) return;
                    var phases = this.activePlan.sections;
                    var phase = phases[this.activePhaseIndex];
                    if (!phase) return;

                    var numEl = document.getElementById('clr-phase-num');
                    if (numEl) numEl.textContent = 'PHASE ' + (this.activePhaseIndex + 1) + ' / ' + phases.length;

                    var titleEl = document.getElementById('clr-phase-title');
                    if (titleEl) {
                        titleEl.textContent = (phase.title || 'Phase') + ' (' + (phase.duration || 0) + 'm)';
                        titleEl.title = 'Teacher: ' + (phase.teacherAction || phase.objective || '—') + '\nStudent: ' + (phase.studentAction || '—');
                    }

                    var badgeEl = document.getElementById('clr-phase-badge');
                    if (badgeEl) {
                        badgeEl.textContent = (phase.activityTypeId || 'ACTIVITY').replace(/_/g, ' ').toUpperCase();
                        badgeEl.title = 'Teacher: ' + (phase.teacherAction || phase.objective || '—') + '\nStudent: ' + (phase.studentAction || '—');
                    }

                    // Render start and end clock times badge
                    var currentSpan = this.getPhaseTimeSpan(this.activePhaseIndex);
                    var timesEl = document.getElementById('clr-phase-times');
                    if (timesEl) {
                        timesEl.textContent = '⏱ ' + currentSpan.startStr + ' – ' + currentSpan.endStr;
                    }

                    var boardBtn = document.getElementById('clr-phase-board-btn');
                    var boardText = document.getElementById('clr-phase-board-text');
                    if (boardBtn) {
                        if (phase.boardFile) {
                            boardBtn.style.display = 'inline-flex';
                            if (boardText) boardText.textContent = '[BOARD: ' + phase.boardFile.replace(/\.(js|json)$/i, '') + ']';
                            boardBtn.title = 'Open Board session: ' + phase.boardFile + (phase.boardNodeId ? (' (Focus: ' + phase.boardNodeId + ')') : '');
                            boardBtn.onclick = function () {
                                var bQuery = { file: phase.boardFile };
                                if (phase.boardNodeId) bQuery.focusNode = phase.boardNodeId;
                                if (window.Desktop && Desktop.isElectron() && typeof Desktop.openTool === 'function') {
                                    Desktop.openTool('board.html', { query: bQuery });
                                } else {
                                    window.open('board.html?file=' + encodeURIComponent(phase.boardFile) + (phase.boardNodeId ? ('&focusNode=' + encodeURIComponent(phase.boardNodeId)) : ''), '_blank');
                                }
                            };
                        } else {
                            boardBtn.style.display = 'none';
                        }
                    }

                    var tpEl = document.getElementById('clr-teacher-prompt');
                    if (tpEl) tpEl.textContent = phase.teacherAction || phase.objective || '—';

                    var spEl = document.getElementById('clr-student-prompt');
                    if (spEl) spEl.textContent = phase.studentAction || '—';

                    var teamsWrap = document.getElementById('clr-teams-wrap');
                    var teamsText = document.getElementById('clr-teams-text');
                    if (teamsWrap && teamsText) {
                        if (this.activePlan.teamConfig && this.activePlan.teamConfig.enabled) {
                            teamsWrap.style.display = 'inline-flex';
                            teamsText.textContent = 'Teams of ' + this.activePlan.teamConfig.teamSize;
                        } else {
                            teamsWrap.style.display = 'none';
                        }
                    }

                    // Render timeline schedule bar
                    var timelineEl = document.getElementById('clr-timeline-bar');
                    if (timelineEl) {
                        timelineEl.innerHTML = '';
                        var self = this;
                        phases.forEach(function (p, idx) {
                            var pSpan = self.getPhaseTimeSpan(idx);
                            var chip = document.createElement('div');
                            chip.className = 'clr-timeline-chip' + (idx === self.activePhaseIndex ? ' active' : '');
                            chip.title = (p.title || 'Phase') + ' (' + (p.duration || 0) + 'm)\n' + pSpan.startStr + ' – ' + pSpan.endStr + '\nT: ' + (p.teacherAction || p.objective || '—') + '\nS: ' + (p.studentAction || '—');
                            chip.innerHTML = (idx + 1) + '. ' + pSpan.startStr + '-' + pSpan.endStr + ' <span style="font-weight:400; opacity:0.85;">' + escapeHtml(p.title || 'Phase') + '</span>';
                            if (!PRESENTATION_MODE) {
                                chip.onclick = function () {
                                    self.activePhaseIndex = idx;
                                    self.renderCurrentPhase();
                                    if (typeof window.jumpIntervalToLessonPhase === 'function') {
                                        window.jumpIntervalToLessonPhase(idx);
                                    }
                                };
                            }
                            timelineEl.appendChild(chip);
                        });

                        if (!PRESENTATION_MODE) {
                            var activeChip = timelineEl.children[self.activePhaseIndex];
                            if (activeChip) {
                                activeChip.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
                            }
                        }
                    }

                    // Auto-preset timer duration (skip if driven by an active sequence step)
                    var durMins = Number(phase.duration) || 5;
                    if (!opts.skipTimerPreset) {
                        var minsInput = document.getElementById('overlay-timer-minutes');
                        var hrsInput = document.getElementById('overlay-timer-hours');
                        if (minsInput && hrsInput) {
                            hrsInput.value = 0;
                            minsInput.value = durMins;
                            if (typeof syncOverlaySettingsToPopup === 'function') syncOverlaySettingsToPopup();
                        }
                    }

                    // Broadcast to presentation window
                    if (_presChannel && !PRESENTATION_MODE) {
                        try {
                            const timelineEl = document.getElementById('clr-timeline-bar');
                            let timelineScrollLeft = null;
                            let timelineScrollRatio = null;
                            if (timelineEl && timelineEl.scrollWidth > timelineEl.clientWidth) {
                                const maxTimelineScroll = timelineEl.scrollWidth - timelineEl.clientWidth;
                                timelineScrollLeft = timelineEl.scrollLeft;
                                timelineScrollRatio = maxTimelineScroll > 0 ? (timelineEl.scrollLeft / maxTimelineScroll) : 0;
                            }
                            _presChannel.postMessage({
                                type: 'lesson-phase',
                                phaseIndex: this.activePhaseIndex,
                                totalPhases: phases.length,
                                title: phase.title || '',
                                duration: durMins,
                                startTimeStr: currentSpan.startStr,
                                endTimeStr: currentSpan.endStr,
                                studentPrompt: phase.studentAction || '',
                                activityType: phase.activityTypeId || '',
                                timelineScrollLeft: timelineScrollLeft != null ? Math.round(timelineScrollLeft) : null,
                                timelineScrollRatio: timelineScrollRatio
                            });
                        } catch (_) {}
                    }
                },

                nextPhase: function () {
                    if (!this.activePlan || !this.activePlan.sections) return;
                    if (this.activePhaseIndex < this.activePlan.sections.length - 1) {
                        this.activePhaseIndex++;
                        this.renderCurrentPhase();
                        if (typeof window.jumpIntervalToLessonPhase === 'function') {
                            window.jumpIntervalToLessonPhase(this.activePhaseIndex);
                        }
                    } else {
                        if (typeof showToast === 'function') showToast('All lesson phases completed!');
                    }
                },

                prevPhase: function () {
                    if (!this.activePlan || !this.activePlan.sections) return;
                    if (this.activePhaseIndex > 0) {
                        this.activePhaseIndex--;
                        this.renderCurrentPhase();
                        if (typeof window.jumpIntervalToLessonPhase === 'function') {
                            window.jumpIntervalToLessonPhase(this.activePhaseIndex);
                        }
                    }
                },

                completePhase: function () {
                    if (!this.activePlan || !this.activePlan.sections) return;
                    var phase = this.activePlan.sections[this.activePhaseIndex];
                    var sndPreset = (this.activePlan.soundAlert && this.activePlan.soundAlert.preset) || 'chime';
                    var sndVol = (this.activePlan.soundAlert && this.activePlan.soundAlert.volume) || 90;

                    if (typeof LessonCreatorService !== 'undefined' && LessonCreatorService.playPresetSound) {
                        LessonCreatorService.playPresetSound(sndPreset, sndVol);
                    }

                    var isLast = this.activePhaseIndex >= this.activePlan.sections.length - 1;
                    var nextTitle = !isLast ? this.activePlan.sections[this.activePhaseIndex + 1].title : '';

                    if (typeof showToast === 'function') {
                        showToast('Phase ' + (this.activePhaseIndex + 1) + ' completed!' + (nextTitle ? ' Ready for: ' + nextTitle : ''));
                    }

                    if (!isLast) {
                        this.nextPhase();
                    }
                },

                onTimerFinished: function () {
                    this.completePhase();
                }
            };

            // Listen for cross-window live plan execution broadcasts (no page reload)
            if (typeof BroadcastChannel !== 'undefined') {
                try {
                    var _runnerCh = new BroadcastChannel('cms-lesson-runner');
                    _runnerCh.onmessage = function (e) {
                        if (e.data && e.data.action === 'load-plan' && e.data.planId) {
                            var payload = e.data;
                            Promise.resolve(window.__cmAppInitPromise).then(function () {
                                if (payload.classId && typeof selectGroup === 'function' && selectedGroupName !== payload.classId) {
                                    if (typeof studentGroups !== 'undefined' && studentGroups[payload.classId]) {
                                        selectGroup(payload.classId);
                                    }
                                }
                                CmsLessonRunner.loadPlanById(payload.planId);
                            });
                        }
                    };

                    var _badgeCh = new BroadcastChannel('cmt-badgebanks');
                    _badgeCh.onmessage = function (e) {
                        if (e.data && e.data.type === 'badgebanks-updated') {
                            var payload = e.data;
                            Promise.resolve(window.__cmAppInitPromise).then(function () {
                                if (typeof BadgeSets !== 'undefined' && typeof BadgeSets.clearCache === 'function') {
                                    if (payload.filename) {
                                        BadgeSets.clearCache(payload.filename.replace(/\.(js|json)$/i, ''));
                                    } else {
                                        BadgeSets.clearCache();
                                    }
                                }
                                var modal = document.getElementById('edit-badges-modal');
                                if (modal && modal.style.display !== 'none' && typeof populateEditBadgesSetSelector === 'function') {
                                    populateEditBadgesSetSelector();
                                }
                                if (typeof applyBadgeSetForClass === 'function' && typeof selectedGroupName !== 'undefined' && selectedGroupName) {
                                    applyBadgeSetForClass(selectedGroupName).then(function () {
                                        if (typeof renderRoster === 'function') renderRoster();
                                    });
                                }
                            });
                        }
                    };

                    var _modeCh = new BroadcastChannel('cmt-modebanks');
                    _modeCh.onmessage = function (e) {
                        if (e.data && e.data.type === 'modebanks-updated') {
                            var payload = e.data;
                            Promise.resolve(window.__cmAppInitPromise).then(function () {
                                var settingsModal = document.getElementById('settings-modal') || document.getElementById('cms-settings-modal');
                                if (typeof refreshActiveModeSetFromDisk === 'function') {
                                    refreshActiveModeSetFromDisk(payload.filename || '').then(function () {
                                        if (settingsModal && settingsModal.style.display !== 'none' && typeof populateModeSetSelector === 'function') {
                                            populateModeSetSelector();
                                        }
                                    });
                                }
                            });
                        }
                    };

                    window.addEventListener('focus', function () {
                        if (!window.__cmAppInitialized) return;
                        if (typeof activeModeSetId !== 'undefined' && activeModeSetId && activeModeSetId !== 'default' && typeof refreshActiveModeSetFromDisk === 'function') {
                            refreshActiveModeSetFromDisk(activeModeSetId);
                        }
                    });

                    var _roleCh = new BroadcastChannel('cmt-rolebanks');
                    _roleCh.onmessage = function (e) {
                        if (e.data && e.data.type === 'rolebanks-updated') {
                            var payload = e.data;
                            Promise.resolve(window.__cmAppInitPromise).then(function () {
                                if (typeof RoleSets !== 'undefined' && typeof RoleSets.clearCache === 'function') {
                                    if (payload.filename) {
                                        RoleSets.clearCache(payload.filename.replace(/\.(js|json)$/i, ''));
                                    } else {
                                        RoleSets.clearCache();
                                    }
                                }
                                var modal = document.getElementById('cms-settings-modal');
                                if (modal && modal.style.display !== 'none' && typeof populateRoleSetSelector === 'function') {
                                    populateRoleSetSelector();
                                }
                                if (typeof applyRoleSetForClass === 'function' && typeof selectedGroupName !== 'undefined' && selectedGroupName) {
                                    applyRoleSetForClass(selectedGroupName).then(function () {
                                        if (typeof renderRolesLibraryInSettings === 'function' && modal && modal.style.display !== 'none') {
                                            renderRolesLibraryInSettings();
                                        }
                                        if (typeof renderRolesLibrary === 'function') {
                                            var rolesModal = document.getElementById('roles-modal');
                                            if (rolesModal && rolesModal.style.display !== 'none') renderRolesLibrary();
                                        }
                                        if (typeof renderRoster === 'function') renderRoster();
                                    });
                                }
                            });
                        }
                    };
                } catch (_) {}
            }

            // Initialize runner once app initialization finishes
            if (document.readyState === 'loading') {
                window.addEventListener('DOMContentLoaded', function () {
                    CmsLessonRunner.init();
                }, { once: true });
            } else {
                CmsLessonRunner.init();
            }
        })();
