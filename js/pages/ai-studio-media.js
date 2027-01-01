/**
 * js/pages/ai-studio-media.js
 * Modular Image & Audio attachment handler for AI Studio:
 * - Images #1: Offline OCR via modules/ocr/tesseract.min.js + Desktop.ocrEnsureLang
 * - Images #2: Native Vision data URLs (downscaled to max 1280px) for llama-server --mmproj
 * - Sounds #1: Offline Whisper audio-file transcription via SpeechTranscriber
 * - Sounds #2: Native 16kHz mono PCM16 WAV base64 (input_audio) for llama-server --mmproj
 */
(function (global) {
  'use strict';

  var IMAGE_EXTS = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp'];
  var AUDIO_EXTS = ['.mp3', '.wav', '.m4a', '.ogg', '.flac', '.webm', '.aac'];
  var MAX_IMAGE_DIM = 1280;
  var AUDIO_NATIVE_WARN_SEC = 120;

  var _tesseractLoadPromise = null;
  var _ocrWorkerCache = {};
  var _attachments = []; // { id, kind, name, ext, file, blobUrl, mode, status, statusText, dataUrl, wavBase64, durationSec, extractedText }
  var _nextId = 1;

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback || key;
  }

  function _getExt(name) {
    var m = String(name || '').match(/(\.[^.\\/]+)$/);
    return m ? m[1].toLowerCase() : '';
  }

  function isImageFile(nameOrFile) {
    var name = typeof nameOrFile === 'string' ? nameOrFile : (nameOrFile && nameOrFile.name) || '';
    var mime = (nameOrFile && typeof nameOrFile === 'object' && nameOrFile.type) ? String(nameOrFile.type).toLowerCase() : '';
    return mime.indexOf('image/') === 0 || IMAGE_EXTS.indexOf(_getExt(name)) !== -1;
  }

  function isAudioFile(nameOrFile) {
    var name = typeof nameOrFile === 'string' ? nameOrFile : (nameOrFile && nameOrFile.name) || '';
    var mime = (nameOrFile && typeof nameOrFile === 'object' && nameOrFile.type) ? String(nameOrFile.type).toLowerCase() : '';
    return mime.indexOf('audio/') === 0 || AUDIO_EXTS.indexOf(_getExt(name)) !== -1;
  }

  function getActiveModalities() {
    if (global.SlmService && typeof global.SlmService.getModelModalities === 'function') {
      return global.SlmService.getModelModalities();
    }
    return { vision: false, audio: false, hasMmproj: false };
  }

  function _getTessLang() {
    var lang = 'en';
    try {
      if (global.i18n && typeof global.i18n.getLang === 'function') {
        lang = String(global.i18n.getLang() || 'en').toLowerCase();
      } else if (global.i18n && typeof global.i18n.getLanguage === 'function') {
        lang = String(global.i18n.getLanguage() || 'en').toLowerCase();
      }
    } catch (_) {}
    var map = { en: 'eng', fr: 'fra', de: 'deu', it: 'ita' };
    return map[lang] || 'eng';
  }

  function _loadTesseractScript() {
    if (global.Tesseract && typeof global.Tesseract.createWorker === 'function') {
      return Promise.resolve(global.Tesseract);
    }
    if (_tesseractLoadPromise) return _tesseractLoadPromise;
    _tesseractLoadPromise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = '../modules/ocr/tesseract.min.js';
      s.async = true;
      s.onload = function () {
        if (global.Tesseract && typeof global.Tesseract.createWorker === 'function') {
          resolve(global.Tesseract);
        } else {
          _tesseractLoadPromise = null;
          reject(new Error('Tesseract failed to initialize'));
        }
      };
      s.onerror = function () {
        _tesseractLoadPromise = null;
        reject(new Error('Failed to load modules/ocr/tesseract.min.js'));
      };
      document.head.appendChild(s);
    });
    return _tesseractLoadPromise;
  }

  async function _getOcrWorker(tessLang, onStatus) {
    if (_ocrWorkerCache[tessLang]) return _ocrWorkerCache[tessLang];
    _ocrWorkerCache[tessLang] = (async function () {
      var Tesseract = await _loadTesseractScript();
      var langPath;
      if (global.Desktop && typeof global.Desktop.isElectron === 'function' && global.Desktop.isElectron() && typeof global.Desktop.ocrEnsureLang === 'function') {
        if (onStatus) onStatus(_t('aisMediaOcrDownloading', 'Downloading OCR language pack...'));
        var res = await global.Desktop.ocrEnsureLang({ lang: tessLang });
        if (!res || !res.ok) {
          throw new Error((res && res.error) || 'Failed to prepare OCR language pack');
        }
        langPath = res.dirUrl;
      }
      if (onStatus) onStatus(_t('aisMediaOcrRunning', 'Running OCR...'));
      var opts = {
        workerPath: '../modules/ocr/worker.min.js',
        corePath: '../modules/ocr/',
        workerBlobURL: false
      };
      if (langPath) opts.langPath = langPath;
      return await Tesseract.createWorker(tessLang, 1, opts);
    })().catch(function (err) {
      delete _ocrWorkerCache[tessLang];
      throw err;
    });
    return _ocrWorkerCache[tessLang];
  }

  async function runImageOcr(fileOrBlob, onStatus) {
    var tessLang = _getTessLang();
    var worker = await _getOcrWorker(tessLang, onStatus);
    if (onStatus) onStatus(_t('aisMediaOcrRunning', 'Running OCR...'));
    var res = await worker.recognize(fileOrBlob);
    var text = (res && res.data && res.data.text) ? String(res.data.text).trim() : '';
    return { ok: true, text: text, engine: 'ocr' };
  }

  function _readBlobAsDataUrl(blob) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result || '')); };
      r.onerror = function () { reject(new Error('Failed to read image file')); };
      r.readAsDataURL(blob);
    });
  }

  function _readBlobAsBase64(blob) {
    return _readBlobAsDataUrl(blob).then(function (dataUrl) {
      var idx = dataUrl.indexOf(',');
      return idx !== -1 ? dataUrl.slice(idx + 1) : dataUrl;
    });
  }

  async function prepareImageDataUrl(fileOrBlob) {
    var rawUrl = await _readBlobAsDataUrl(fileOrBlob);
    var img = await new Promise(function (resolve, reject) {
      var el = new Image();
      el.onload = function () { resolve(el); };
      el.onerror = function () { reject(new Error('Failed to decode image')); };
      el.src = rawUrl;
    });
    var w = img.naturalWidth || img.width || 0;
    var h = img.naturalHeight || img.height || 0;
    if (w <= MAX_IMAGE_DIM && h <= MAX_IMAGE_DIM) {
      return { dataUrl: rawUrl, width: w, height: h };
    }
    var scale = MAX_IMAGE_DIM / Math.max(w, h);
    var tw = Math.max(1, Math.round(w * scale));
    var th = Math.max(1, Math.round(h * scale));
    var canvas = document.createElement('canvas');
    canvas.width = tw;
    canvas.height = th;
    var ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, tw, th);
    var mime = (fileOrBlob && fileOrBlob.type === 'image/png') ? 'image/png' : 'image/jpeg';
    var outUrl = canvas.toDataURL(mime, 0.85);
    return { dataUrl: outUrl, width: tw, height: th };
  }

  function _encodeFloat32ToWavBase64(pcm, sampleRate) {
    var sr = sampleRate || 16000;
    var numSamples = pcm.length;
    var buf = new ArrayBuffer(44 + numSamples * 2);
    var view = new DataView(buf);
    function writeStr(offset, str) {
      for (var i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
    }
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + numSamples * 2, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // mono
    view.setUint32(24, sr, true);
    view.setUint32(28, sr * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, numSamples * 2, true);
    var offset = 44;
    for (var i = 0; i < numSamples; i++) {
      var s = Math.max(-1, Math.min(1, pcm[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
      offset += 2;
    }
    var bytes = new Uint8Array(buf);
    var bin = '';
    var chunk = 0x8000;
    for (var j = 0; j < bytes.length; j += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(j, j + chunk));
    }
    return btoa(bin);
  }

  function _decodeWavBase64ToFloat32(base64) {
    var bin = atob(base64);
    var len = bin.length;
    var bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    var view = new DataView(bytes.buffer);
    var dataOffset = 44;
    var dataBytes = Math.max(0, len - dataOffset);
    var samples = Math.floor(dataBytes / 2);
    var pcm = new Float32Array(samples);
    for (var s = 0; s < samples; s++) {
      pcm[s] = view.getInt16(dataOffset + s * 2, true) / 32768;
    }
    return pcm;
  }

  async function _decodeAudioToPcm16k(fileOrBlob) {
    if (global.SpeechTranscriber && typeof global.SpeechTranscriber.decodeAudioToArrayBuffer === 'function') {
      try {
        var decoded = await global.SpeechTranscriber.decodeAudioToArrayBuffer(fileOrBlob);
        if (decoded && decoded.pcm) return decoded;
        if (decoded instanceof Float32Array) return { pcm: decoded, durationSec: decoded.length / 16000 };
      } catch (_) {}
    }
    var arrBuf = await fileOrBlob.arrayBuffer();
    try {
      var AudioCtx = global.AudioContext || global.webkitAudioContext;
      if (AudioCtx) {
        var ctx = new AudioCtx();
        var audioBuf = await ctx.decodeAudioData(arrBuf.slice(0));
        var targetSr = 16000;
        var length = Math.max(1, Math.ceil(audioBuf.duration * targetSr));
        var offCtx = new OfflineAudioContext(1, length, targetSr);
        var src = offCtx.createBufferSource();
        src.buffer = audioBuf;
        src.connect(offCtx.destination);
        src.start(0);
        var rendered = await offCtx.startRendering();
        if (typeof ctx.close === 'function') ctx.close().catch(function () {});
        return { pcm: rendered.getChannelData(0), durationSec: audioBuf.duration };
      }
    } catch (_) {}

    // Fallback: FFmpeg IPC in Electron desktop mode
    if (global.Desktop && typeof global.Desktop.mediaAudioToWavBase64 === 'function') {
      var b64 = await _readBlobAsBase64(fileOrBlob);
      var conv = await global.Desktop.mediaAudioToWavBase64({
        base64: b64,
        ext: _getExt(fileOrBlob.name || '') || '.audio'
      });
      if (conv && conv.ok && conv.base64) {
        return {
          pcm: _decodeWavBase64ToFloat32(conv.base64),
          wavBase64: conv.base64,
          durationSec: conv.durationSec || 0
        };
      }
    }
    throw new Error(_t('aisMediaAudioDecodeError', 'Could not decode this audio file.'));
  }

  async function transcribeAudioFile(fileOrBlob, onProgress) {
    if (!global.SpeechTranscriber || typeof global.SpeechTranscriber.transcribeAudio !== 'function') {
      throw new Error(_t('aisSttUnavailable', 'Speech-to-Text service is unavailable.'));
    }
    var decoded = await _decodeAudioToPcm16k(fileOrBlob);
    var res = await global.SpeechTranscriber.transcribeAudio(decoded.pcm, {
      onProgress: function (p) {
        if (typeof onProgress === 'function') onProgress(p);
      }
    });
    return {
      ok: true,
      text: (res && res.text) ? String(res.text).trim() : '',
      durationSec: (res && res.durationSec) || decoded.durationSec || 0,
      wavBase64: decoded.wavBase64 || '',
      engine: 'whisper'
    };
  }

  function _stripEl() {
    return document.getElementById('ais-media-strip');
  }

  function _formatDur(sec) {
    var s = Math.max(0, Math.round(Number(sec) || 0));
    var m = Math.floor(s / 60);
    var r = s % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }

  function _updateChipInPlace(item) {
    var strip = _stripEl();
    if (!strip) return;
    var chip = strip.querySelector('.ais-media-chip[data-media-id="' + item.id + '"]');
    if (!chip) {
      renderStrip();
      return;
    }
    chip.classList.toggle('is-loading', item.status === 'processing');
    chip.classList.toggle('is-error', item.status === 'error');
    var metaEl = chip.querySelector('.ais-media-chip-meta');
    if (metaEl) {
      if (item.statusText) {
        metaEl.textContent = item.statusText;
      } else if (item.kind === 'audio' && item.durationSec > 0) {
        metaEl.textContent = _formatDur(item.durationSec);
      } else if (item.mode === 'text' && item.extractedText) {
        metaEl.textContent = item.extractedText.length + ' chars';
      } else {
        metaEl.textContent = '';
      }
    }
    var modeBtn = chip.querySelector('.ais-media-mode-btn');
    if (modeBtn) {
      var lbl = item.kind === 'image'
        ? (item.mode === 'native' ? _t('aisMediaModeVision', 'Vision') : _t('aisMediaModeOcr', 'OCR'))
        : (item.mode === 'native' ? _t('aisMediaModeAudio', 'Audio') : _t('aisMediaModeTranscript', 'Transcript'));
      modeBtn.textContent = lbl;
      modeBtn.classList.toggle('is-native', item.mode === 'native');
    }
  }

  function renderStrip() {
    var strip = _stripEl();
    if (!strip) return;
    strip.hidden = _attachments.length === 0;
    strip.textContent = '';
    if (!_attachments.length) return;

    var mods = getActiveModalities();
    var frag = document.createDocumentFragment();
    _attachments.forEach(function (item) {
      var chip = document.createElement('div');
      chip.className = 'ais-media-chip' + (item.status === 'processing' ? ' is-loading' : '') + (item.status === 'error' ? ' is-error' : '');
      chip.setAttribute('data-media-id', item.id);

      if (item.kind === 'image' && item.blobUrl) {
        var img = document.createElement('img');
        img.className = 'ais-media-thumb';
        img.src = item.blobUrl;
        img.alt = item.name;
        chip.appendChild(img);
      } else {
        var icon = document.createElement('img');
        icon.className = 'ais-media-icon';
        icon.src = item.kind === 'audio' ? '../assets/icons/volume.svg' : '../assets/icons/image.svg';
        icon.width = 16;
        icon.height = 16;
        icon.alt = '';
        chip.appendChild(icon);
      }

      var info = document.createElement('div');
      info.className = 'ais-media-chip-info';
      var nameEl = document.createElement('span');
      nameEl.className = 'ais-media-chip-name';
      nameEl.textContent = item.name;
      nameEl.title = item.name;
      var metaEl = document.createElement('span');
      metaEl.className = 'ais-media-chip-meta';
      if (item.statusText) {
        metaEl.textContent = item.statusText;
      } else if (item.kind === 'audio' && item.durationSec > 0) {
        metaEl.textContent = _formatDur(item.durationSec);
      } else if (item.mode === 'text' && item.extractedText) {
        metaEl.textContent = item.extractedText.length + ' chars';
      }
      info.appendChild(nameEl);
      info.appendChild(metaEl);
      chip.appendChild(info);

      var modeBtn = document.createElement('button');
      modeBtn.type = 'button';
      modeBtn.className = 'ais-media-mode-btn' + (item.mode === 'native' ? ' is-native' : '');
      var canNative = item.kind === 'image' ? mods.vision : mods.audio;
      modeBtn.title = canNative
        ? _t('aisMediaToggleModeTip', 'Click to switch between native model input and text extraction')
        : _t('aisMediaNoNativeTip', 'Current model is text-only; using text extraction');
      modeBtn.textContent = item.kind === 'image'
        ? (item.mode === 'native' ? _t('aisMediaModeVision', 'Vision') : _t('aisMediaModeOcr', 'OCR'))
        : (item.mode === 'native' ? _t('aisMediaModeAudio', 'Audio') : _t('aisMediaModeTranscript', 'Transcript'));
      modeBtn.addEventListener('click', function () {
        toggleAttachmentMode(item.id);
      });
      chip.appendChild(modeBtn);

      var rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'ais-inline-chip-remove';
      rmBtn.setAttribute('aria-label', _t('aisMentionRemoveTitle', 'Remove attached file'));
      var rmImg = document.createElement('img');
      rmImg.src = '../assets/icons/close.svg';
      rmImg.width = 9;
      rmImg.height = 9;
      rmImg.alt = '';
      rmBtn.appendChild(rmImg);
      rmBtn.addEventListener('click', function () {
        removeAttachment(item.id);
      });
      chip.appendChild(rmBtn);

      frag.appendChild(chip);
    });
    strip.appendChild(frag);
  }

  async function _processAttachment(item) {
    item.status = 'processing';
    item.statusText = _t('aisMediaProcessing', 'Processing...');
    _updateChipInPlace(item);
    try {
      if (item.kind === 'image') {
        if (item.mode === 'native') {
          if (!item.dataUrl) {
            var imgData = await prepareImageDataUrl(item.file);
            item.dataUrl = imgData.dataUrl;
          }
          item.status = 'ready';
          item.statusText = '';
        } else {
          if (!item.extractedText) {
            var ocrRes = await runImageOcr(item.file, function (st) {
              item.statusText = st;
              _updateChipInPlace(item);
            });
            item.extractedText = ocrRes.text || '';
          }
          item.status = 'ready';
          item.statusText = item.extractedText
            ? (item.extractedText.length + ' chars')
            : _t('aisMediaOcrEmpty', 'No text found');
        }
      } else if (item.kind === 'audio') {
        if (item.mode === 'native') {
          if (!item.wavBase64) {
            var dec = await _decodeAudioToPcm16k(item.file);
            item.durationSec = dec.durationSec || 0;
            item.wavBase64 = dec.wavBase64 || _encodeFloat32ToWavBase64(dec.pcm, 16000);
          }
          if (item.durationSec > AUDIO_NATIVE_WARN_SEC && typeof global.showToast === 'function') {
            global.showToast(
              _t('aisMediaAudioLongWarn', 'Audio is over 2 minutes; Transcript mode may work faster.'),
              false
            );
          }
          item.status = 'ready';
          item.statusText = item.durationSec > 0 ? _formatDur(item.durationSec) : '';
        } else {
          if (!item.extractedText) {
            var trRes = await transcribeAudioFile(item.file, function (p) {
              var pct = (p && typeof p.percent === 'number') ? Math.round(p.percent) : 0;
              item.statusText = _t('aisMediaTranscribing', 'Transcribing') + ' ' + pct + '%';
              _updateChipInPlace(item);
            });
            item.extractedText = trRes.text || '';
            item.durationSec = trRes.durationSec || 0;
            if (trRes.wavBase64) item.wavBase64 = trRes.wavBase64;
          }
          item.status = 'ready';
          item.statusText = item.extractedText
            ? (item.extractedText.length + ' chars')
            : _t('aisMediaNoSpeech', 'No speech found');
        }
      }
    } catch (err) {
      item.status = 'error';
      item.statusText = (err && err.message) ? err.message : _t('aisCtxReadError', 'Could not read this file.');
      if (typeof global.showToast === 'function') {
        global.showToast(item.statusText, true);
      }
    }
    _updateChipInPlace(item);
  }

  async function attachFile(file, options) {
    if (!file) return null;
    var kind = isImageFile(file) ? 'image' : (isAudioFile(file) ? 'audio' : '');
    if (!kind) return null;

    var mods = getActiveModalities();
    var canNative = kind === 'image' ? mods.vision : mods.audio;
    var requestedMode = options && options.mode;
    var mode = (requestedMode === 'native' || requestedMode === 'text')
      ? requestedMode
      : (canNative ? 'native' : 'text');

    var blobUrl = '';
    if (kind === 'image') {
      try { blobUrl = URL.createObjectURL(file); } catch (_) {}
    }

    var item = {
      id: 'media-' + (_nextId++),
      kind: kind,
      name: file.name || (kind === 'image' ? 'image.png' : 'audio.wav'),
      ext: _getExt(file.name || ''),
      file: file,
      blobUrl: blobUrl,
      mode: mode,
      status: 'processing',
      statusText: '',
      dataUrl: '',
      wavBase64: '',
      durationSec: 0,
      extractedText: ''
    };
    _attachments.push(item);
    renderStrip();
    await _processAttachment(item);
    return item;
  }

  async function toggleAttachmentMode(id) {
    var item = _attachments.find(function (a) { return a.id === id; });
    if (!item) return;
    var mods = getActiveModalities();
    var canNative = item.kind === 'image' ? mods.vision : mods.audio;
    if (item.mode === 'text' && !canNative) {
      if (typeof global.showToast === 'function') {
        global.showToast(
          _t('aisMediaNativeUnavailable', 'Active model does not have a matching multimodal projector (mmproj).'),
          true
        );
      }
      return;
    }
    item.mode = item.mode === 'native' ? 'text' : 'native';
    await _processAttachment(item);
  }

  function removeAttachment(id) {
    var idx = _attachments.findIndex(function (a) { return a.id === id; });
    if (idx === -1) return;
    var item = _attachments[idx];
    if (item.blobUrl) {
      try { URL.revokeObjectURL(item.blobUrl); } catch (_) {}
    }
    _attachments.splice(idx, 1);
    renderStrip();
  }

  function clearAttachments() {
    _attachments.forEach(function (item) {
      if (item.blobUrl) {
        try { URL.revokeObjectURL(item.blobUrl); } catch (_) {}
      }
    });
    _attachments = [];
    renderStrip();
  }

  function getAttachments() {
    return _attachments.slice();
  }

  function hasNativeAttachments() {
    return _attachments.some(function (a) { return a.mode === 'native' && a.status === 'ready'; });
  }

  function getExtractedContextBlocks() {
    var blocks = [];
    _attachments.forEach(function (a) {
      if (a.mode === 'text' && a.status === 'ready' && a.extractedText) {
        var tag = a.kind === 'image' ? 'OCR' : 'Transcript';
        blocks.push('[' + tag + ': ' + a.name + ']\n' + a.extractedText);
      }
    });
    return blocks;
  }

  function buildMultimodalParts(baseText) {
    var parts = [];
    if (baseText) {
      parts.push({ type: 'text', text: String(baseText) });
    }
    _attachments.forEach(function (a) {
      if (a.mode !== 'native' || a.status !== 'ready') return;
      if (a.kind === 'image' && a.dataUrl) {
        parts.push({ type: 'image_url', image_url: { url: a.dataUrl } });
      } else if (a.kind === 'audio' && a.wavBase64) {
        parts.push({ type: 'input_audio', input_audio: { data: a.wavBase64, format: 'wav' } });
      }
    });
    return parts;
  }

  global.AiStudioMedia = {
    IMAGE_EXTS: IMAGE_EXTS,
    AUDIO_EXTS: AUDIO_EXTS,
    isImageFile: isImageFile,
    isAudioFile: isAudioFile,
    getActiveModalities: getActiveModalities,
    attachFile: attachFile,
    toggleAttachmentMode: toggleAttachmentMode,
    removeAttachment: removeAttachment,
    clearAttachments: clearAttachments,
    getAttachments: getAttachments,
    hasNativeAttachments: hasNativeAttachments,
    getExtractedContextBlocks: getExtractedContextBlocks,
    buildMultimodalParts: buildMultimodalParts,
    renderStrip: renderStrip,
    runImageOcr: runImageOcr,
    prepareImageDataUrl: prepareImageDataUrl,
    transcribeAudioFile: transcribeAudioFile
  };
})(typeof window !== 'undefined' ? window : this);
