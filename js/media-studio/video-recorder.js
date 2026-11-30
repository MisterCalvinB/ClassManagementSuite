/**
 * js/media-studio/video-recorder.js
 * Standalone Video Recorder module for Media Studio.
 * Supports recording any open Class Management Tools window (via direct WebContents compositor capture),
 * entire screens, or external windows, with optional microphone audio, live preview,
 * pause/resume, MP4/WebM recording, and 1-click Send to Converter / Timeline Editor.
 */
(function (global) {
  'use strict';

  var _initialized = false;
  var _state = 'idle'; // 'idle' | 'recording' | 'paused'
  var _selectedSource = null; // { kind: 'app-window'|'desktop'|'browser', webContentsId, sourceId, name }
  var _videoStream = null;
  var _micStream = null;
  var _combinedStream = null;
  var _mediaRecorder = null;
  var _chunks = [];
  var _mimeType = 'video/webm';
  var _desiredFormat = 'mp4';

  var _audioCtx = null;
  var _analyser = null;
  var _micRaf = null;
  var _timerInterval = null;
  var _startTime = 0;
  var _pausedAt = 0;
  var _totalPausedMs = 0;

  var _keepaliveCanvas = null;
  var _keepaliveRaf = null;

  var _currentBlob = null;
  var _currentBlobUrl = null;
  var _currentFilename = '';

  function tr(key, fallback) {
    try {
      if (global.i18n && typeof global.i18n.t === 'function') {
        var v = global.i18n.t(key);
        if (v && v !== key) return v;
      }
    } catch (_) {}
    return fallback !== undefined ? fallback : key;
  }

  function notify(msg, isErr) {
    if (typeof global.showToast === 'function') {
      global.showToast(msg, !!isErr);
    }
  }

  function escHtml(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function formatDuration(ms) {
    var totalSec = Math.max(0, Math.floor((ms || 0) / 1000));
    var mins = Math.floor(totalSec / 60);
    var secs = totalSec % 60;
    return String(mins).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
  }

  function formatBytes(bytes) {
    if (!bytes) return '0 B';
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / 1048576).toFixed(2) + ' MB';
  }

  async function blobToBase64(blob) {
    var buf = await blob.arrayBuffer();
    var bytes = new Uint8Array(buf);
    var chunkSize = 0x8000;
    var parts = [];
    for (var i = 0; i < bytes.length; i += chunkSize) {
      parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize)));
    }
    return btoa(parts.join(''));
  }

  function getPreferredMimeType(format) {
    if (typeof MediaRecorder === 'undefined') return 'video/webm';
    if (format === 'mp4') {
      var mp4Types = [
        'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
        'video/mp4;codecs=avc1,mp4a.40.2',
        'video/mp4'
      ];
      for (var i = 0; i < mp4Types.length; i++) {
        if (MediaRecorder.isTypeSupported(mp4Types[i])) return mp4Types[i];
      }
    }
    var webmTypes = [
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm'
    ];
    for (var j = 0; j < webmTypes.length; j++) {
      if (MediaRecorder.isTypeSupported(webmTypes[j])) return webmTypes[j];
    }
    return 'video/webm';
  }

  function startKeepaliveTicker(fps) {
    stopKeepaliveTicker();
    if (!_keepaliveCanvas) {
      _keepaliveCanvas = document.createElement('canvas');
      _keepaliveCanvas.width = 2;
      _keepaliveCanvas.height = 2;
      _keepaliveCanvas.style.cssText = 'position:fixed;bottom:0;right:0;width:2px;height:2px;pointer-events:none;z-index:2147483647;opacity:0.01;';
      document.body.appendChild(_keepaliveCanvas);
    }
    var ctx = _keepaliveCanvas.getContext('2d');
    var flip = false;
    var interval = 1000 / (fps || 30);
    var last = 0;

    function tick(now) {
      if (_state !== 'recording') return;
      if (now - last >= interval) {
        last = now;
        flip = !flip;
        if (ctx) {
          ctx.clearRect(0, 0, 2, 2);
          ctx.fillStyle = flip ? 'rgba(0,0,0,0.02)' : 'rgba(255,255,255,0.02)';
          ctx.fillRect(0, 0, 1, 1);
        }
      }
      _keepaliveRaf = requestAnimationFrame(tick);
    }
    _keepaliveRaf = requestAnimationFrame(tick);
  }

  function stopKeepaliveTicker() {
    if (_keepaliveRaf) {
      cancelAnimationFrame(_keepaliveRaf);
      _keepaliveRaf = null;
    }
    if (_keepaliveCanvas && _keepaliveCanvas.parentNode) {
      _keepaliveCanvas.remove();
      _keepaliveCanvas = null;
    }
  }

  async function refreshMicDevices() {
    var sel = document.getElementById('vrMicSelect');
    if (!sel || !navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
    var prevVal = sel.value;

    try {
      var devices = await navigator.mediaDevices.enumerateDevices();
      var inputs = devices.filter(function (d) { return d.kind === 'audioinput'; });

      sel.innerHTML = '';
      var noneOpt = document.createElement('option');
      noneOpt.value = 'none';
      noneOpt.textContent = tr('vrNoMic', 'No Microphone (Video Only)');
      sel.appendChild(noneOpt);

      var defOpt = document.createElement('option');
      defOpt.value = 'default';
      defOpt.textContent = tr('arDefaultMic', 'Default Microphone');
      sel.appendChild(defOpt);

      inputs.forEach(function (dev, idx) {
        if (!dev.deviceId || dev.deviceId === 'default') return;
        var opt = document.createElement('option');
        opt.value = dev.deviceId;
        opt.textContent = dev.label || (tr('arMicLabel', 'Microphone') + ' ' + (idx + 1));
        sel.appendChild(opt);
      });

      if (prevVal && Array.from(sel.options).some(function (o) { return o.value === prevVal; })) {
        sel.value = prevVal;
      } else {
        sel.value = 'default';
      }
    } catch (err) {
      console.warn('[VideoRecorder] Mic enumeration error:', err);
    }
  }

  async function refreshSources() {
    var grid = document.getElementById('vrSourcesGrid');
    if (!grid) return;

    var isElectron = global.Desktop && typeof global.Desktop.isElectron === 'function' && global.Desktop.isElectron();
    if (!isElectron) {
      // Browser mode: single card that triggers native getDisplayMedia picker
      _selectedSource = { kind: 'browser', name: tr('vrBrowserPicker', 'Browser Screen / Window Picker') };
      grid.innerHTML =
        '<button type="button" class="vr-source-card active" data-vr-kind="browser">' +
          '<div class="vr-source-thumb vr-source-thumb-placeholder">' +
            '<img src="../assets/icons/presentation.svg" alt="" />' +
          '</div>' +
          '<div class="vr-source-meta">' +
            '<span class="vr-source-badge">' + escHtml(tr('vrBadgeBrowser', 'Browser')) + '</span>' +
            '<div class="vr-source-title">' + escHtml(tr('vrBrowserPicker', 'Choose Screen or Window on Record')) + '</div>' +
          '</div>' +
        '</button>';
      return;
    }

    grid.innerHTML = '<div class="vr-loading">' + escHtml(tr('vrLoadingSources', 'Scanning open app windows and screens...')) + '</div>';

    try {
      var appWinRes = (typeof global.Desktop.getAppWindows === 'function')
        ? await global.Desktop.getAppWindows()
        : { ok: false, windows: [] };
      var screenRes = (typeof global.Desktop.getScreenSources === 'function')
        ? await global.Desktop.getScreenSources(['screen', 'window'])
        : { ok: false, sources: [] };

      var desktopSources = (screenRes && screenRes.ok && Array.isArray(screenRes.sources)) ? screenRes.sources : [];
      var appWindows = (appWinRes && appWinRes.ok && Array.isArray(appWinRes.windows)) ? appWinRes.windows : [];

      var thumbByMediaId = {};
      desktopSources.forEach(function (s) {
        if (s && s.id) thumbByMediaId[s.id] = s.thumbnail || '';
      });

      var cards = [];
      var matchedMediaIds = new Set();

      // 1. App Windows (prefer non-self windows first)
      appWindows.sort(function (a, b) {
        if (a.isSelf !== b.isSelf) return a.isSelf ? 1 : -1;
        return 0;
      });

      appWindows.forEach(function (w) {
        if (w.mediaSourceId) matchedMediaIds.add(w.mediaSourceId);
        var thumb = (w.mediaSourceId && thumbByMediaId[w.mediaSourceId]) ? thumbByMediaId[w.mediaSourceId] : '';
        var badge = w.isSelf
          ? tr('vrBadgeThisWindow', 'Media Studio')
          : (w.isMirror ? tr('vrBadgePresentation', 'Presentation') : tr('vrBadgeAppWindow', 'App Window'));
        cards.push({
          kind: 'app-window',
          webContentsId: w.webContentsId,
          sourceId: w.mediaSourceId || '',
          name: w.title || 'App Window',
          badge: badge,
          thumbnail: thumb,
          isApp: true,
          isSelf: !!w.isSelf
        });
      });

      // 2. Screens & Other External Windows
      desktopSources.forEach(function (s) {
        if (matchedMediaIds.has(s.id)) return;
        var isScreen = String(s.id || '').startsWith('screen:');
        cards.push({
          kind: 'desktop',
          webContentsId: null,
          sourceId: s.id,
          name: s.name || 'Display',
          badge: isScreen ? tr('vrBadgeScreen', 'Screen') : tr('vrBadgeExternalWin', 'Window'),
          thumbnail: s.thumbnail || '',
          isApp: false,
          isSelf: false
        });
      });

      if (!cards.length) {
        grid.innerHTML = '<div class="vr-loading">' + escHtml(tr('vrNoSources', 'No capture sources found.')) + '</div>';
        return;
      }

      // Preserve previous selection if still present, else pick first non-self app window or first card
      var prevKey = _selectedSource ? (_selectedSource.webContentsId || _selectedSource.sourceId) : null;
      var activeIdx = cards.findIndex(function (c) { return (c.webContentsId || c.sourceId) === prevKey; });
      if (activeIdx < 0) {
        activeIdx = cards.findIndex(function (c) { return c.isApp && !c.isSelf; });
      }
      if (activeIdx < 0) activeIdx = 0;
      _selectedSource = cards[activeIdx];

      grid.innerHTML = cards.map(function (c, idx) {
        var isActive = idx === activeIdx;
        var thumbHtml = c.thumbnail
          ? '<img src="' + escHtml(c.thumbnail) + '" class="vr-source-thumb-img" alt="" />'
          : '<div class="vr-source-thumb-placeholder"><img src="../assets/icons/presentation.svg" alt="" /></div>';
        return (
          '<button type="button" class="vr-source-card' + (isActive ? ' active' : '') + (c.isApp ? ' is-app' : '') + '" data-vr-idx="' + idx + '">' +
            '<div class="vr-source-thumb">' + thumbHtml + '</div>' +
            '<div class="vr-source-meta">' +
              '<span class="vr-source-badge' + (c.isApp ? ' app' : '') + '">' + escHtml(c.badge) + '</span>' +
              '<div class="vr-source-title" title="' + escHtml(c.name) + '">' + escHtml(c.name) + '</div>' +
            '</div>' +
          '</button>'
        );
      }).join('');

      grid.querySelectorAll('.vr-source-card').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var i = parseInt(btn.getAttribute('data-vr-idx'), 10);
          if (isNaN(i) || !cards[i]) return;
          _selectedSource = cards[i];
          grid.querySelectorAll('.vr-source-card').forEach(function (el) { el.classList.remove('active'); });
          btn.classList.add('active');
        });
      });
    } catch (err) {
      console.error('[VideoRecorder] refreshSources error:', err);
      grid.innerHTML = '<div class="vr-loading">' + escHtml(tr('vrSourcesError', 'Could not list windows/screens.')) + '</div>';
    }
  }

  function updateUIState() {
    var startBtn = document.getElementById('vrStartBtn');
    var pauseBtn = document.getElementById('vrPauseBtn');
    var pauseText = document.getElementById('vrPauseBtnText');
    var stopBtn = document.getElementById('vrStopBtn');
    var badge = document.getElementById('vrStatusBadge');
    var previewCard = document.getElementById('vrPreviewCard');
    var liveMonitor = document.getElementById('vrLiveMonitorBox');

    if (startBtn) startBtn.disabled = _state !== 'idle';
    if (pauseBtn) pauseBtn.disabled = _state === 'idle';
    if (stopBtn) stopBtn.disabled = _state === 'idle';

    if (pauseText) {
      pauseText.textContent = _state === 'paused'
        ? tr('arResumeBtn', 'Resume')
        : tr('arPauseBtn', 'Pause');
    }

    if (badge) {
      badge.className = 'rec-status-badge ' + _state;
      badge.textContent = _state === 'recording'
        ? tr('arStatusRecording', 'RECORDING')
        : (_state === 'paused' ? tr('arStatusPaused', 'PAUSED') : tr('arStatusReady', 'READY'));
    }

    if (liveMonitor) liveMonitor.style.display = _state !== 'idle' ? 'block' : 'none';
    if (previewCard) previewCard.style.display = (_state === 'idle' && _currentBlob) ? 'block' : 'none';
  }

  async function startRecording() {
    if (_state !== 'idle') return;
    if (!_selectedSource) {
      notify(tr('vrSelectSourceFirst', 'Please select a window or screen to record.'), true);
      return;
    }

    var formatSel = document.getElementById('vrFormatSelect');
    var fpsSel = document.getElementById('vrFpsSelect');
    var micSel = document.getElementById('vrMicSelect');

    _desiredFormat = formatSel ? formatSel.value : 'mp4';
    var targetFps = Math.max(1, Math.min(60, parseInt(fpsSel ? fpsSel.value : '30', 10) || 30));
    var micId = micSel ? micSel.value : 'none';

    _chunks = [];
    _currentBlob = null;
    if (_currentBlobUrl) {
      try { URL.revokeObjectURL(_currentBlobUrl); } catch (_) {}
      _currentBlobUrl = null;
    }

    try {
      // 1. Acquire Video Stream
      if (_selectedSource.kind === 'app-window' && _selectedSource.webContentsId &&
          global.Desktop && typeof global.Desktop.setDisplayCaptureTarget === 'function' &&
          navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) {
        try {
          var targetRes = await global.Desktop.setDisplayCaptureTarget('wc:' + _selectedSource.webContentsId);
          if (targetRes && targetRes.ok) {
            _videoStream = await navigator.mediaDevices.getDisplayMedia({
              video: { frameRate: { ideal: targetFps, max: targetFps } },
              audio: false
            });
          }
        } catch (wcErr) {
          console.warn('[VideoRecorder] WebContents capture failed, trying desktop source fallback:', wcErr);
          _videoStream = null;
        } finally {
          try { await global.Desktop.setDisplayCaptureTarget(''); } catch (_) {}
        }
      }

      if (!_videoStream && _selectedSource.sourceId && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        _videoStream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            mandatory: {
              chromeMediaSource: 'desktop',
              chromeMediaSourceId: _selectedSource.sourceId,
              maxFrameRate: targetFps
            }
          }
        });
      }

      if (!_videoStream && navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) {
        _videoStream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: targetFps, max: targetFps } },
          audio: false
        });
      }

      if (!_videoStream) {
        throw new Error(tr('vrCaptureUnavailable', 'Screen/window capture is not available.'));
      }

      var vTrack = _videoStream.getVideoTracks()[0];
      if (vTrack) {
        vTrack.onended = function () {
          if (_state === 'recording' || _state === 'paused') stopRecording();
        };
      }

      // Live monitor preview (muted)
      var liveVid = document.getElementById('vrLiveVideo');
      if (liveVid) {
        liveVid.srcObject = _videoStream;
        liveVid.play().catch(function () {});
      }

      // 2. Acquire Microphone Audio (optional)
      var audioTracks = [];
      if (micId && micId !== 'none') {
        try {
          var audioConstraints = {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
          };
          if (micId !== 'default') audioConstraints.deviceId = { exact: micId };
          _micStream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
          audioTracks = _micStream.getAudioTracks();

          var AudioCtx = global.AudioContext || global.webkitAudioContext;
          if (AudioCtx) {
            _audioCtx = new AudioCtx();
            _analyser = _audioCtx.createAnalyser();
            _analyser.fftSize = 256;
            _analyser.smoothingTimeConstant = 0.3;
            _audioCtx.createMediaStreamSource(_micStream).connect(_analyser);

            var dataArr = new Uint8Array(_analyser.frequencyBinCount);
            var updateVu = function () {
              if (_state === 'idle' || !_analyser) return;
              var vuEl = document.getElementById('vrVuFill');
              if (_state === 'paused') {
                if (vuEl) vuEl.style.width = '0%';
              } else {
                _analyser.getByteFrequencyData(dataArr);
                var sum = 0;
                for (var i = 0; i < dataArr.length; i++) sum += dataArr[i];
                var pct = Math.min(100, Math.round(((sum / dataArr.length) / 128) * 150));
                if (vuEl) vuEl.style.width = pct + '%';
              }
              _micRaf = requestAnimationFrame(updateVu);
            };
            updateVu();
          }
        } catch (micErr) {
          console.warn('[VideoRecorder] Mic unavailable, continuing video only:', micErr);
          notify(tr('vrMicFallbackWarn', 'Microphone unavailable; recording video only.'), false);
        }
      }

      // 3. Combine & Start MediaRecorder
      _combinedStream = new MediaStream([].concat(_videoStream.getVideoTracks(), audioTracks));
      _mimeType = getPreferredMimeType(_desiredFormat);
      var videoBits = Math.max(600000, Math.min(4000000, Math.round(targetFps * 90000)));
      _mediaRecorder = new MediaRecorder(_combinedStream, {
        mimeType: _mimeType,
        videoBitsPerSecond: videoBits
      });
      _mediaRecorder.ondataavailable = function (e) {
        if (e.data && e.data.size > 0) _chunks.push(e.data);
      };
      _mediaRecorder.onstop = finalizeRecording;
      _mediaRecorder.start(1000);

      _state = 'recording';
      _startTime = Date.now();
      _pausedAt = 0;
      _totalPausedMs = 0;
      startKeepaliveTicker(targetFps);

      var timerEl = document.getElementById('vrTimerDisplay');
      if (timerEl) timerEl.textContent = '00:00';
      _timerInterval = setInterval(function () {
        if (_state !== 'recording') return;
        var elapsed = Date.now() - _startTime - _totalPausedMs;
        if (timerEl) timerEl.textContent = formatDuration(elapsed);
      }, 250);

      updateUIState();
    } catch (err) {
      cleanupStreams();
      notify(tr('vrStartFailed', 'Could not start video recording: ') + (err && err.message ? err.message : String(err)), true);
      updateUIState();
    }
  }

  function togglePause() {
    if (!_mediaRecorder) return;
    if (_state === 'recording' && _mediaRecorder.state === 'recording') {
      _mediaRecorder.pause();
      _pausedAt = Date.now();
      _state = 'paused';
      updateUIState();
    } else if (_state === 'paused' && _mediaRecorder.state === 'paused') {
      _mediaRecorder.resume();
      _totalPausedMs += (Date.now() - _pausedAt);
      _pausedAt = 0;
      _state = 'recording';
      updateUIState();
    }
  }

  function stopRecording() {
    if (_state === 'idle') return;
    _state = 'idle';
    clearInterval(_timerInterval);
    _timerInterval = null;
    stopKeepaliveTicker();
    if (_micRaf) { cancelAnimationFrame(_micRaf); _micRaf = null; }
    var vuEl = document.getElementById('vrVuFill');
    if (vuEl) vuEl.style.width = '0%';

    var liveVid = document.getElementById('vrLiveVideo');
    if (liveVid) { liveVid.pause(); liveVid.srcObject = null; }

    if (_mediaRecorder && _mediaRecorder.state !== 'inactive') {
      _mediaRecorder.stop();
    } else {
      cleanupStreams();
      updateUIState();
    }
  }

  function cleanupStreams() {
    if (_videoStream) { _videoStream.getTracks().forEach(function (t) { t.stop(); }); _videoStream = null; }
    if (_micStream) { _micStream.getTracks().forEach(function (t) { t.stop(); }); _micStream = null; }
    _combinedStream = null;
    try { if (_analyser) _analyser.disconnect(); } catch (_) {}
    try { if (_audioCtx) _audioCtx.close(); } catch (_) {}
    _analyser = null;
    _audioCtx = null;
  }

  async function finalizeRecording() {
    var durationMs = Math.max(0, Date.now() - _startTime - _totalPausedMs);
    cleanupStreams();

    var rawBlob = new Blob(_chunks, { type: _mimeType });
    _chunks = [];

    var isMp4 = _mimeType.indexOf('mp4') !== -1;
    if (!isMp4 && global.BoardVideoRecorder && typeof global.BoardVideoRecorder.fixWebmDurationAndCues === 'function') {
      try {
        rawBlob = await global.BoardVideoRecorder.fixWebmDurationAndCues(rawBlob, durationMs);
      } catch (_) {}
    }

    var ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    var ext = isMp4 ? 'mp4' : 'webm';
    _currentBlob = rawBlob;
    _currentFilename = 'video_recording_' + ts + '.' + ext;
    _currentBlobUrl = URL.createObjectURL(_currentBlob);

    var previewVid = document.getElementById('vrPreviewPlayer');
    var metaEl = document.getElementById('vrPreviewMeta');
    if (previewVid) previewVid.src = _currentBlobUrl;
    if (metaEl) metaEl.textContent = _currentFilename + ' (' + formatBytes(_currentBlob.size) + ')';

    updateUIState();
  }

  async function saveRecording() {
    if (!_currentBlob) return;
    if (typeof global.saveExportWithDestination === 'function') {
      try {
        await global.saveExportWithDestination({
          filename: _currentFilename,
          content: _currentBlob,
          mimeType: _currentBlob.type || 'video/webm',
          allowDocEditor: false,
          showLangSelector: false,
          toolKey: 'mediaStudio'
        });
        return;
      } catch (err) {
        notify(tr('arSaveFailed', 'Failed to save recording: ') + (err && err.message ? err.message : String(err)), true);
        return;
      }
    }

    if (global.Desktop && typeof global.Desktop.saveFile === 'function') {
      try {
        var base64 = await blobToBase64(_currentBlob);
        var res = await global.Desktop.saveFile({
          target: 'user',
          subdir: 'media_studio',
          filename: _currentFilename,
          content: base64,
          encoding: 'base64'
        });
        var savedPath = res && res.ok ? ((typeof res.file === 'string') ? res.file : (res.file && res.file.path ? res.file.path : '')) : '';
        if (savedPath) {
          if (typeof global.showExportSuccessPopup === 'function') {
            global.showExportSuccessPopup(savedPath);
          } else {
            notify(tr('arSavedToast', 'Recording saved: ') + savedPath);
          }
          return;
        }
      } catch (err) {
        notify(tr('arSaveFailed', 'Failed to save recording: ') + (err && err.message ? err.message : String(err)), true);
        return;
      }
    }

    var a = document.createElement('a');
    a.href = _currentBlobUrl || URL.createObjectURL(_currentBlob);
    a.download = _currentFilename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    notify(tr('arSavedToast', 'Recording saved: ') + _currentFilename);
  }

  async function sendToConverter() {
    if (!_currentBlob || !global.mediaConverter) return;
    if (typeof global.mediaConverter.addRecordedBlobToQueue === 'function') {
      await global.mediaConverter.addRecordedBlobToQueue(_currentBlob, _currentFilename);
      global.mediaConverter.setMode('converter');
    }
  }

  async function sendToEditor() {
    if (!_currentBlob || !global.mediaConverter) return;
    if (typeof global.mediaConverter.addRecordedBlobToTimeline === 'function') {
      await global.mediaConverter.addRecordedBlobToTimeline(_currentBlob, _currentFilename);
    }
  }

  function discardRecording() {
    if (_currentBlobUrl) {
      try { URL.revokeObjectURL(_currentBlobUrl); } catch (_) {}
      _currentBlobUrl = null;
    }
    _currentBlob = null;
    _currentFilename = '';
    var previewVid = document.getElementById('vrPreviewPlayer');
    if (previewVid) { previewVid.pause(); previewVid.src = ''; }
    var timerEl = document.getElementById('vrTimerDisplay');
    if (timerEl) timerEl.textContent = '00:00';
    updateUIState();
  }

  function init() {
    if (_initialized) {
      refreshSources();
      refreshMicDevices();
      return;
    }
    _initialized = true;

    var refreshSrcBtn = document.getElementById('vrRefreshSourcesBtn');
    var startBtn = document.getElementById('vrStartBtn');
    var pauseBtn = document.getElementById('vrPauseBtn');
    var stopBtn = document.getElementById('vrStopBtn');
    var saveBtn = document.getElementById('vrSaveBtn');
    var toConvBtn = document.getElementById('vrToConverterBtn');
    var toEditBtn = document.getElementById('vrToEditorBtn');
    var discardBtn = document.getElementById('vrDiscardBtn');

    if (refreshSrcBtn) refreshSrcBtn.addEventListener('click', refreshSources);
    if (startBtn) startBtn.addEventListener('click', startRecording);
    if (pauseBtn) pauseBtn.addEventListener('click', togglePause);
    if (stopBtn) stopBtn.addEventListener('click', stopRecording);
    if (saveBtn) saveBtn.addEventListener('click', saveRecording);
    if (toConvBtn) toConvBtn.addEventListener('click', sendToConverter);
    if (toEditBtn) toEditBtn.addEventListener('click', sendToEditor);
    if (discardBtn) discardBtn.addEventListener('click', discardRecording);

    updateUIState();
    refreshMicDevices();
    refreshSources();
  }

  global.MediaStudioVideoRecorder = {
    init: init,
    stop: stopRecording,
    refreshSources: refreshSources,
    getState: function () { return _state; }
  };
})(window);
