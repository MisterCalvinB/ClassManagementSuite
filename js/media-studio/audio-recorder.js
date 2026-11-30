/**
 * js/media-studio/audio-recorder.js
 * Standalone Audio Recorder module for Media Studio.
 * Features microphone selection, live VU meter & waveform canvas, pause/resume,
 * WAV/MP3/WebM saving, and 1-click Send to Converter / Timeline Editor.
 */
(function (global) {
  'use strict';

  var _initialized = false;
  var _state = 'idle'; // 'idle' | 'recording' | 'paused'
  var _mediaStream = null;
  var _mediaRecorder = null;
  var _chunks = [];
  var _mimeType = 'audio/webm';
  var _audioCtx = null;
  var _analyser = null;
  var _rafId = null;
  var _timerInterval = null;
  var _startTime = 0;
  var _pausedAt = 0;
  var _totalPausedMs = 0;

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

  async function refreshMicDevices() {
    var sel = document.getElementById('arMicSelect');
    if (!sel || !navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;

    var prevVal = sel.value;
    try {
      // Request temporary permission if labels are empty
      var devices = await navigator.mediaDevices.enumerateDevices();
      var inputs = devices.filter(function (d) { return d.kind === 'audioinput'; });
      if (inputs.length && !inputs.some(function (d) { return d.label; })) {
        try {
          var tmp = await navigator.mediaDevices.getUserMedia({ audio: true });
          tmp.getTracks().forEach(function (t) { t.stop(); });
          devices = await navigator.mediaDevices.enumerateDevices();
          inputs = devices.filter(function (d) { return d.kind === 'audioinput'; });
        } catch (_) {}
      }

      sel.innerHTML = '';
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
      }
    } catch (err) {
      console.warn('[AudioRecorder] Could not enumerate microphones:', err);
    }
  }

  function updateUIState() {
    var startBtn = document.getElementById('arStartBtn');
    var pauseBtn = document.getElementById('arPauseBtn');
    var pauseText = document.getElementById('arPauseBtnText');
    var stopBtn = document.getElementById('arStopBtn');
    var badge = document.getElementById('arStatusBadge');
    var previewCard = document.getElementById('arPreviewCard');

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

    if (previewCard) {
      previewCard.style.display = (_state === 'idle' && _currentBlob) ? 'block' : 'none';
    }
  }

  function drawMeterAndWaveform() {
    if (_state === 'idle' || !_analyser) return;

    var vuFill = document.getElementById('arVuFill');
    var canvas = document.getElementById('arWaveformCanvas');

    if (_state === 'paused') {
      if (vuFill) vuFill.style.width = '0%';
      _rafId = requestAnimationFrame(drawMeterAndWaveform);
      return;
    }

    var freqData = new Uint8Array(_analyser.frequencyBinCount);
    _analyser.getByteFrequencyData(freqData);
    var sum = 0;
    for (var i = 0; i < freqData.length; i++) sum += freqData[i];
    var avg = sum / (freqData.length || 1);
    var pct = Math.min(100, Math.round((avg / 128) * 160));
    if (vuFill) vuFill.style.width = pct + '%';

    if (canvas) {
      var ctx = canvas.getContext('2d');
      var w = canvas.width;
      var h = canvas.height;
      var timeData = new Uint8Array(_analyser.fftSize);
      _analyser.getByteTimeDomainData(timeData);

      ctx.fillStyle = '#f5f5f0';
      ctx.fillRect(0, 0, w, h);

      ctx.lineWidth = 2;
      ctx.strokeStyle = '#333333';
      ctx.beginPath();
      var sliceWidth = w / timeData.length;
      var x = 0;
      for (var j = 0; j < timeData.length; j++) {
        var v = timeData[j] / 128.0;
        var y = (v * h) / 2;
        if (j === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
        x += sliceWidth;
      }
      ctx.lineTo(w, h / 2);
      ctx.stroke();
    }

    _rafId = requestAnimationFrame(drawMeterAndWaveform);
  }

  function clearIdleCanvas() {
    var canvas = document.getElementById('arWaveformCanvas');
    if (!canvas) return;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#f5f5f0';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#cccccc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, canvas.height / 2);
    ctx.lineTo(canvas.width, canvas.height / 2);
    ctx.stroke();
  }

  async function startRecording() {
    if (_state !== 'idle') return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      notify(tr('arNoMicApi', 'Microphone recording is not supported in this browser.'), true);
      return;
    }

    var micSelect = document.getElementById('arMicSelect');
    var micId = micSelect ? micSelect.value : 'default';
    var audioConstraints = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true
    };
    if (micId && micId !== 'default') {
      audioConstraints.deviceId = { exact: micId };
    }

    try {
      _mediaStream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints, video: false });
      _chunks = [];
      _currentBlob = null;
      if (_currentBlobUrl) {
        try { URL.revokeObjectURL(_currentBlobUrl); } catch (_) {}
        _currentBlobUrl = null;
      }

      var AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (AudioCtx) {
        _audioCtx = new AudioCtx();
        _analyser = _audioCtx.createAnalyser();
        _analyser.fftSize = 1024;
        _analyser.smoothingTimeConstant = 0.35;
        _audioCtx.createMediaStreamSource(_mediaStream).connect(_analyser);
      }

      _mimeType = (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported('audio/webm;codecs=opus'))
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';
      _mediaRecorder = new MediaRecorder(_mediaStream, { mimeType: _mimeType });
      _mediaRecorder.ondataavailable = function (e) {
        if (e.data && e.data.size > 0) _chunks.push(e.data);
      };
      _mediaRecorder.onstop = finalizeRecording;
      _mediaRecorder.start(250);

      _state = 'recording';
      _startTime = Date.now();
      _pausedAt = 0;
      _totalPausedMs = 0;

      var timerEl = document.getElementById('arTimerDisplay');
      if (timerEl) timerEl.textContent = '00:00';
      _timerInterval = setInterval(function () {
        if (_state !== 'recording') return;
        var elapsed = Date.now() - _startTime - _totalPausedMs;
        if (timerEl) timerEl.textContent = formatDuration(elapsed);
      }, 250);

      updateUIState();
      drawMeterAndWaveform();
    } catch (err) {
      cleanupStream();
      notify(tr('arMicDenied', 'Could not access microphone: ') + (err && err.message ? err.message : String(err)), true);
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
    if (_rafId) {
      cancelAnimationFrame(_rafId);
      _rafId = null;
    }
    var vuFill = document.getElementById('arVuFill');
    if (vuFill) vuFill.style.width = '0%';
    clearIdleCanvas();

    if (_mediaRecorder && _mediaRecorder.state !== 'inactive') {
      _mediaRecorder.stop();
    } else {
      cleanupStream();
      updateUIState();
    }
  }

  function cleanupStream() {
    if (_mediaStream) {
      _mediaStream.getTracks().forEach(function (t) { t.stop(); });
      _mediaStream = null;
    }
    try { if (_analyser) _analyser.disconnect(); } catch (_) {}
    try { if (_audioCtx) _audioCtx.close(); } catch (_) {}
    _analyser = null;
    _audioCtx = null;
  }

  function toFileUrl(filePath) {
    if (!filePath) return '';
    var norm = String(filePath).replace(/\\/g, '/');
    if (!norm.startsWith('/')) norm = '/' + norm;
    return 'file://' + encodeURI(norm).replace(/#/g, '%23').replace(/\?/g, '%3F');
  }

  async function finalizeRecording() {
    cleanupStream();
    var rawBlob = new Blob(_chunks, { type: _mimeType });
    _chunks = [];

    var formatSel = document.getElementById('arFormatSelect');
    var desiredFmt = (formatSel ? formatSel.value : 'wav').toLowerCase();
    var ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);

    if (desiredFmt === 'wav' && global.MediaAudioEncoder && typeof global.MediaAudioEncoder.encodeWav === 'function') {
      try {
        var arrayBuf = await rawBlob.arrayBuffer();
        var AudioCtx = global.AudioContext || global.webkitAudioContext;
        var ctx = new AudioCtx();
        var decoded = await ctx.decodeAudioData(arrayBuf);
        _currentBlob = global.MediaAudioEncoder.encodeWav(decoded);
        await ctx.close();
        _currentFilename = 'audio_recording_' + ts + '.wav';
      } catch (err) {
        console.warn('[AudioRecorder] WAV encode fallback to WebM:', err);
        _currentBlob = rawBlob;
        _currentFilename = 'audio_recording_' + ts + '.webm';
      }
    } else if (['ogg', 'mp3', 'm4a', 'flac'].indexOf(desiredFmt) !== -1) {
      var converted = false;
      if (global.Desktop && typeof global.Desktop.saveFile === 'function' && typeof global.Desktop.mediaConvert === 'function') {
        var badge = document.getElementById('arStatusBadge');
        if (badge) {
          badge.className = 'rec-status-badge paused';
          badge.textContent = tr('arStatusEncoding', 'ENCODING...');
        }
        try {
          var base64 = await blobToBase64(rawBlob);
          var rawName = 'rec_raw_' + ts + '.webm';
          var stageRes = await global.Desktop.saveFile({
            target: 'user',
            subdir: 'temp_media',
            filename: rawName,
            content: base64,
            encoding: 'base64'
          });
          var stagedPath = stageRes && stageRes.ok ? ((typeof stageRes.file === 'string') ? stageRes.file : (stageRes.file && stageRes.file.path ? stageRes.file.path : '')) : '';
          if (stagedPath) {
            var outName = 'audio_recording_' + ts + '.' + desiredFmt;
            var outPath = stagedPath.replace(/rec_raw_[^/\\]+\.webm$/i, outName);
            var convRes = await global.Desktop.mediaConvert({
              jobId: 'ar_' + Date.now(),
              inputPath: stagedPath,
              outputPath: outPath,
              targetFormat: desiredFmt,
              audioBitrate: '192k'
            });
            if (convRes && convRes.ok) {
              var finalPath = convRes.outputPath || outPath;
              var resp = await fetch(toFileUrl(finalPath));
              var outBlob = await resp.blob();
              var mimeMap = {
                ogg: 'audio/ogg',
                mp3: 'audio/mpeg',
                m4a: 'audio/mp4',
                flac: 'audio/flac'
              };
              _currentBlob = new Blob([outBlob], { type: mimeMap[desiredFmt] || 'application/octet-stream' });
              _currentFilename = outName;
              converted = true;
            }
          }
        } catch (convErr) {
          console.warn('[AudioRecorder] Transcode error:', convErr);
        }
      }
      if (!converted) {
        notify(tr('arTranscodeFallback', 'FFmpeg engine is required for this format; kept as WebM instead.'), false);
        _currentBlob = rawBlob;
        _currentFilename = 'audio_recording_' + ts + '.webm';
      }
    } else {
      _currentBlob = rawBlob;
      _currentFilename = 'audio_recording_' + ts + '.webm';
    }

    _currentBlobUrl = URL.createObjectURL(_currentBlob);
    var player = document.getElementById('arPreviewPlayer');
    var infoEl = document.getElementById('arPreviewMeta');
    if (player) player.src = _currentBlobUrl;
    if (infoEl) infoEl.textContent = _currentFilename + ' (' + formatBytes(_currentBlob.size) + ')';

    updateUIState();
  }

  async function saveRecording() {
    if (!_currentBlob) return;
    if (typeof global.saveExportWithDestination === 'function') {
      try {
        await global.saveExportWithDestination({
          filename: _currentFilename,
          content: _currentBlob,
          mimeType: _currentBlob.type || 'audio/wav',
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

    // Standard browser download fallback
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
    var player = document.getElementById('arPreviewPlayer');
    if (player) { player.pause(); player.src = ''; }
    var timerEl = document.getElementById('arTimerDisplay');
    if (timerEl) timerEl.textContent = '00:00';
    updateUIState();
  }

  function init() {
    if (_initialized) {
      refreshMicDevices();
      return;
    }
    _initialized = true;

    var startBtn = document.getElementById('arStartBtn');
    var pauseBtn = document.getElementById('arPauseBtn');
    var stopBtn = document.getElementById('arStopBtn');
    var refreshBtn = document.getElementById('arRefreshMicBtn');
    var saveBtn = document.getElementById('arSaveBtn');
    var toConvBtn = document.getElementById('arToConverterBtn');
    var toEditBtn = document.getElementById('arToEditorBtn');
    var discardBtn = document.getElementById('arDiscardBtn');

    if (startBtn) startBtn.addEventListener('click', startRecording);
    if (pauseBtn) pauseBtn.addEventListener('click', togglePause);
    if (stopBtn) stopBtn.addEventListener('click', stopRecording);
    if (refreshBtn) refreshBtn.addEventListener('click', refreshMicDevices);
    if (saveBtn) saveBtn.addEventListener('click', saveRecording);
    if (toConvBtn) toConvBtn.addEventListener('click', sendToConverter);
    if (toEditBtn) toEditBtn.addEventListener('click', sendToEditor);
    if (discardBtn) discardBtn.addEventListener('click', discardRecording);

    clearIdleCanvas();
    updateUIState();
    refreshMicDevices();
  }

  global.MediaStudioAudioRecorder = {
    init: init,
    stop: stopRecording,
    getState: function () { return _state; }
  };
})(window);
