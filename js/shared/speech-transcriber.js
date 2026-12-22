/**
 * js/speech-transcriber.js
 * Offline & Hybrid Speech-to-Text (Voice Recognition) Service
 * For Class Management Tools (Board & Visual Tools)
 */

(function (global) {
  'use strict';

  var state = 'idle'; // 'idle' | 'listening' | 'processing' | 'error'
  var audioStream = null;
  var audioCtx = null;
  var sourceNode = null;
  var processorNode = null;
  var worker = null;
  var recognition = null;
  var activeLanguage = 'auto'; // 'en' | 'fr' | 'de' | 'it' | 'auto'
  var isSpeechRecognitionActive = false;
  var currentTranscript = '';
  var interimTranscript = '';
  var silenceTimer = null;
  var micLevelRaf = null;
  var pendingMicLevel = 0;
  var fileTranscriptionCallbacks = {};
  var activeModelId = 'whisper-tiny';
  var activeModelBasePath = '';
  var modelSwitchResolvers = [];
  var configResolvePromise = null;
  var activeModelUnsub = null;

  try {
    var storedModel = localStorage.getItem('cmt-active-whisper-model');
    if (storedModel) activeModelId = storedModel;
  } catch (_) {}

  function ensureModelConfigResolved() {
    if (configResolvePromise) return configResolvePromise;
    configResolvePromise = (async function () {
      if (global.Desktop && typeof global.Desktop.whisperListModels === 'function') {
        try {
          var res = await global.Desktop.whisperListModels();
          if (res && res.ok) {
            if (res.activeModel) {
              activeModelId = res.activeModel;
              try { localStorage.setItem('cmt-active-whisper-model', activeModelId); } catch (_) {}
            }
            if (res.activeModelBasePath) {
              activeModelBasePath = res.activeModelBasePath;
            }
          }
        } catch (_) {}
      }
      return { modelId: activeModelId, basePath: activeModelBasePath };
    })();
    return configResolvePromise;
  }

  function subscribeCrossWindowModelSync() {
    if (activeModelUnsub) return;
    if (global.Desktop && typeof global.Desktop.onWhisperActiveModelChanged === 'function') {
      activeModelUnsub = global.Desktop.onWhisperActiveModelChanged(function (data) {
        if (!data || !data.activeModel) return;
        var nextId = data.activeModel;
        var nextBase = data.basePath || '';
        if (nextId === activeModelId && nextBase === activeModelBasePath) return;
        activeModelId = nextId;
        activeModelBasePath = nextBase;
        try { localStorage.setItem('cmt-active-whisper-model', activeModelId); } catch (_) {}
        if (worker) {
          worker.postMessage({
            type: 'set-model',
            modelId: activeModelId,
            customBasePath: activeModelBasePath
          });
        }
        if (typeof callbacks.onModelChange === 'function') {
          callbacks.onModelChange(activeModelId);
        }
      });
    }
  }

  var callbacks = {
    onStateChange: null,
    onInterimResult: null,
    onFinalResult: null,
    onMicLevel: null,
    onError: null,
    onModelChange: null
  };

  /**
   * Map short language codes to BCP 47 tags for Speech Recognition
   */
  var LANG_MAP = {
    'en': 'en-US',
    'fr': 'fr-FR',
    'de': 'de-DE',
    'it': 'it-IT',
    'auto': ''
  };

  /**
   * Resolve best BCP-47 language tag based on active app language or override
   */
  function resolveLanguageTag(lang) {
    if (lang && LANG_MAP[lang]) return LANG_MAP[lang];
    if (lang && lang.length > 2) return lang;
    
    // Auto-detect from app i18n
    var appLang = 'fr';
    try {
      if (global.i18n && typeof global.i18n.getLanguage === 'function') {
        appLang = global.i18n.getLanguage();
      } else if (localStorage.getItem('cmt-lang-board')) {
        appLang = localStorage.getItem('cmt-lang-board');
      } else {
        var cfg = JSON.parse(localStorage.getItem('cmt-general-config') || '{}');
        if (cfg.language) appLang = cfg.language;
      }
    } catch (_) {}

    return LANG_MAP[appLang] || 'fr-FR';
  }

  /**
   * Update internal state and fire callback
   */
  function setState(newState) {
    if (state === newState) return;
    state = newState;
    if (typeof callbacks.onStateChange === 'function') {
      callbacks.onStateChange(state);
    }
  }

  /**
   * Initialize Web Worker for audio processing
   */
  function initWorker() {
    if (worker) return;
    try {
      try {
        worker = new Worker('../js/workers/speech-worker.js', { type: 'module' });
      } catch (_) {
        worker = new Worker('../js/workers/speech-worker.js');
      }

      worker.onmessage = function (e) {
        var data = e.data;
        if (!data) return;

        if (data.type === 'mic-level' && typeof callbacks.onMicLevel === 'function') {
          callbacks.onMicLevel(data.level);
        } else if (data.type === 'vad-state') {
          // Voice activity state updated
        } else if (data.type === 'transcribe-status') {
          if (data.status === 'processing') {
            setState('processing');
          } else if (data.status === 'listening') {
            if (state === 'processing') {
              setState('listening');
            }
          }
        } else if (data.type === 'worker-log') {
          console.log('[SpeechWorker]', data.message);
        } else if (data.type === 'model-ready') {
          activeModelId = data.modelId || activeModelId;
          console.log('[SpeechTranscriber] Whisper offline model ready [' + activeModelId + ']');
          var remaining = [];
          for (var mr = 0; mr < modelSwitchResolvers.length; mr++) {
            var entry = modelSwitchResolvers[mr];
            if (!entry.modelId || entry.modelId === activeModelId) {
              entry.resolve({ ok: true, modelId: activeModelId });
            } else {
              remaining.push(entry);
            }
          }
          modelSwitchResolvers = remaining;
          if (typeof callbacks.onModelChange === 'function') {
            callbacks.onModelChange(activeModelId);
          }
        } else if (data.type === 'model-error') {
          console.warn('[SpeechWorker] Model error notice:', data.error);
          if (data.oom) {
            if (typeof global.showToast === 'function') {
              global.showToast((global.i18n && typeof global.i18n.t === 'function')
                ? global.i18n.t('whisperOomError')
                : 'Whisper model memory exceeded. Reverting to Whisper Tiny.', true);
            }
            activeModelId = 'whisper-tiny';
            activeModelBasePath = '';
          }
          var errRemaining = [];
          for (var mer = 0; mer < modelSwitchResolvers.length; mer++) {
            var errEntry = modelSwitchResolvers[mer];
            if (!errEntry.modelId || !data.modelId || errEntry.modelId === data.modelId) {
              errEntry.reject(new Error(data.error || 'Failed to load model'));
            } else {
              errRemaining.push(errEntry);
            }
          }
          modelSwitchResolvers = errRemaining;
        } else if (data.type === 'transcribe-result') {
          if (data.text) {
            if (currentTranscript) {
              currentTranscript += ' ' + data.text;
            } else {
              currentTranscript = data.text;
            }
            if (typeof callbacks.onFinalResult === 'function') {
              callbacks.onFinalResult(currentTranscript.trim(), data.text);
            }
            if (typeof callbacks.onInterimResult === 'function') {
              callbacks.onInterimResult(currentTranscript.trim(), data.text);
            }
          }
          if (state === 'processing') setState('listening');
        } else if (data.type === 'file-transcribe-progress') {
          var pCb = fileTranscriptionCallbacks[data.jobId];
          if (pCb && typeof pCb.onProgress === 'function') {
            pCb.onProgress({
              percent: data.percent,
              chunkIndex: data.chunkIndex,
              totalChunks: data.totalChunks,
              interimText: data.interimText
            });
          }
        } else if (data.type === 'file-transcribe-status') {
          var sCb = fileTranscriptionCallbacks[data.jobId];
          if (sCb && typeof sCb.onStatus === 'function') {
            sCb.onStatus(data.status);
          }
        } else if (data.type === 'file-transcribe-complete') {
          var cCb = fileTranscriptionCallbacks[data.jobId];
          if (cCb) {
            cCb.resolve({
              text: data.text,
              durationSec: data.durationSec || cCb.durationSec,
              language: data.language
            });
            delete fileTranscriptionCallbacks[data.jobId];
          }
        } else if (data.type === 'file-transcribe-error') {
          var eCb = fileTranscriptionCallbacks[data.jobId];
          if (eCb) {
            eCb.reject(new Error(data.error || 'Audio transcription failed'));
            delete fileTranscriptionCallbacks[data.jobId];
          }
        } else if (data.type === 'file-transcribe-cancelled') {
          var xCb = fileTranscriptionCallbacks[data.jobId];
          if (xCb) {
            xCb.reject(new Error('Audio transcription cancelled'));
            delete fileTranscriptionCallbacks[data.jobId];
          }
        }
      };

      subscribeCrossWindowModelSync();
      ensureModelConfigResolved().then(function () {
        if (worker) {
          worker.postMessage({
            type: 'init',
            language: activeLanguage,
            modelId: activeModelId,
            customBasePath: activeModelBasePath
          });
        }
      });
    } catch (err) {
      console.warn('[SpeechTranscriber] Web Worker initialization notice:', err);
    }
  }

  /**
   * Setup Web Speech Recognition API if available (browser online mode only)
   */
  function setupSpeechRecognition() {
    var isElectron = typeof window !== 'undefined' && (!!window.electronApi || navigator.userAgent.includes('Electron'));
    if (isElectron) {
      // In Electron desktop, always use 100% offline Web Worker and models
      return null;
    }

    var SpeechRecognition = global.SpeechRecognition || global.webkitSpeechRecognition;
    if (!SpeechRecognition) return null;

    try {
      var sr = new SpeechRecognition();
      sr.continuous = true;
      sr.interimResults = true;
      sr.maxAlternatives = 1;
      sr.lang = resolveLanguageTag(activeLanguage);

      sr.onstart = function () {
        isSpeechRecognitionActive = true;
        setState('listening');
      };

      sr.onresult = function (event) {
        var interim = '';
        var finalChunk = '';

        for (var i = event.resultIndex; i < event.results.length; ++i) {
          var res = event.results[i];
          if (res.isFinal) {
            finalChunk += res[0].transcript + ' ';
          } else {
            interim += res[0].transcript;
          }
        }

        if (finalChunk.trim()) {
          currentTranscript += finalChunk;
          if (typeof callbacks.onFinalResult === 'function') {
            callbacks.onFinalResult(currentTranscript.trim(), finalChunk.trim());
          }
        }

        interimTranscript = interim;
        if (typeof callbacks.onInterimResult === 'function') {
          var preview = (currentTranscript + ' ' + interim).trim();
          callbacks.onInterimResult(preview, interim);
        }
      };

      sr.onerror = function (event) {
        if (event.error === 'network' || event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          // Cloud recognition unavailable: silently disable to let offline worker handle audio
          try { sr.stop(); } catch (_) {}
          isSpeechRecognitionActive = false;
          recognition = null;
          return;
        }
      };

      sr.onend = function () {
        isSpeechRecognitionActive = false;
      };

      return sr;
    } catch (err) {
      return null;
    }
  }

  /**
   * Start live microphone capture and speech recognition
   */
  async function start(options) {
    if (state === 'listening' || state === 'processing') return true;

    options = options || {};
    if (options.language) {
      activeLanguage = options.language;
    } else if (activeLanguage === 'auto') {
      // Default to active app UI language to avoid per-chunk language detection overhead
      var detectedTag = resolveLanguageTag('auto');
      var shortAppLang = detectedTag ? detectedTag.slice(0, 2).toLowerCase() : 'auto';
      if (shortAppLang === 'fr' || shortAppLang === 'en' || shortAppLang === 'de' || shortAppLang === 'it') {
        activeLanguage = shortAppLang;
      }
    }
    currentTranscript = '';
    interimTranscript = '';

    initWorker();
    if (worker) {
      worker.postMessage({ type: 'set-language', language: activeLanguage });
    }

    try {
      // 1. Request microphone stream
      audioStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        },
        video: false
      });

      // 2. Setup Web Audio API with AudioWorklet (or fallback to ScriptProcessor)
      var AudioContextClass = global.AudioContext || global.webkitAudioContext;
      audioCtx = new AudioContextClass();
      sourceNode = audioCtx.createMediaStreamSource(audioStream);

      function handleRawAudio(inputData) {
        if (state !== 'listening' && state !== 'processing') return;

        // Linear resampling to 16,000 Hz if necessary
        var sourceSampleRate = audioCtx.sampleRate;
        var targetSampleRate = 16000;
        var resampled;

        if (sourceSampleRate === targetSampleRate) {
          resampled = new Float32Array(inputData);
        } else {
          var ratio = sourceSampleRate / targetSampleRate;
          var newLength = Math.round(inputData.length / ratio);
          resampled = new Float32Array(newLength);
          if (ratio >= 2) {
            // Anti-aliased box-average downsampling for 44.1/48 kHz -> 16 kHz
            for (var i = 0; i < newLength; i++) {
              var startIdx = Math.floor(i * ratio);
              var endIdx = Math.min(inputData.length, Math.floor((i + 1) * ratio));
              if (endIdx <= startIdx) {
                resampled[i] = inputData[startIdx] || 0;
              } else {
                var acc = 0;
                for (var k = startIdx; k < endIdx; k++) acc += inputData[k];
                resampled[i] = acc / (endIdx - startIdx);
              }
            }
          } else {
            // Linear interpolation for closer sample rates
            for (var i2 = 0; i2 < newLength; i2++) {
              var pos = i2 * ratio;
              var lo = Math.floor(pos);
              var hi = Math.min(inputData.length - 1, lo + 1);
              var frac = pos - lo;
              resampled[i2] = (inputData[lo] || 0) * (1 - frac) + (inputData[hi] || 0) * frac;
            }
          }
        }

        // Calculate RMS for live meter (throttled via requestAnimationFrame)
        var sum = 0;
        for (var j = 0; j < inputData.length; j += 4) {
          sum += inputData[j] * inputData[j];
        }
        var rms = Math.sqrt(sum / Math.max(1, inputData.length / 4));
        pendingMicLevel = Math.min(1, rms * 6);
        if (typeof callbacks.onMicLevel === 'function' && !micLevelRaf) {
          micLevelRaf = requestAnimationFrame(function () {
            micLevelRaf = null;
            if (typeof callbacks.onMicLevel === 'function') {
              callbacks.onMicLevel(pendingMicLevel);
            }
          });
        }

        // Send PCM chunk to worker
        if (worker) {
          worker.postMessage({ type: 'audio-chunk', chunk: resampled }, [resampled.buffer]);
        }
      }

      var workletLoaded = false;
      if (audioCtx.audioWorklet && typeof audioCtx.audioWorklet.addModule === 'function') {
        try {
          var workletCode = "class SpeechAudioProcessor extends AudioWorkletProcessor { constructor() { super(); this._buf = new Float32Array(2048); this._off = 0; } process(inputs) { const input = inputs[0]; if (input && input[0]) { const ch = input[0]; let i = 0; while (i < ch.length) { const take = Math.min(ch.length - i, this._buf.length - this._off); this._buf.set(ch.subarray(i, i + take), this._off); this._off += take; i += take; if (this._off >= this._buf.length) { const out = this._buf; this._buf = new Float32Array(2048); this._off = 0; this.port.postMessage(out, [out.buffer]); } } } return true; } } registerProcessor('speech-audio-processor', SpeechAudioProcessor);";
          var blob = new Blob([workletCode], { type: 'application/javascript' });
          var workletUrl = URL.createObjectURL(blob);
          await audioCtx.audioWorklet.addModule(workletUrl);
          processorNode = new AudioWorkletNode(audioCtx, 'speech-audio-processor');
          processorNode.port.onmessage = function (e) {
            handleRawAudio(e.data);
          };
          sourceNode.connect(processorNode);
          processorNode.connect(audioCtx.destination);
          workletLoaded = true;
          URL.revokeObjectURL(workletUrl);
        } catch (_) {
          workletLoaded = false;
        }
      }

      if (!workletLoaded) {
        processorNode = audioCtx.createScriptProcessor(4096, 1, 1);
        processorNode.onaudioprocess = function (e) {
          handleRawAudio(e.inputBuffer.getChannelData(0));
        };
        sourceNode.connect(processorNode);
        processorNode.connect(audioCtx.destination);
      }

      // 3. Start speech recognition engine
      recognition = setupSpeechRecognition();
      if (recognition) {
        try {
          recognition.start();
        } catch (srErr) {
          console.warn('[SpeechTranscriber] SR start notice:', srErr);
          setState('listening');
        }
      } else {
        setState('listening');
      }

      return true;
    } catch (err) {
      console.error('[SpeechTranscriber] Failed to start microphone:', err);
      setState('error');
      if (typeof callbacks.onError === 'function') {
        callbacks.onError(err.message || 'Microphone access failed');
      }
      stop();
      return false;
    }
  }

  /**
   * Stop speech recognition and release microphone resources
   */
  function stop() {
    if (silenceTimer) {
      clearTimeout(silenceTimer);
      silenceTimer = null;
    }

    if (recognition) {
      try {
        recognition.stop();
      } catch (_) {}
      recognition = null;
    }

    if (processorNode) {
      try {
        processorNode.disconnect();
      } catch (_) {}
      processorNode = null;
    }

    if (sourceNode) {
      try {
        sourceNode.disconnect();
      } catch (_) {}
      sourceNode = null;
    }

    if (audioCtx) {
      try {
        audioCtx.close();
      } catch (_) {}
      audioCtx = null;
    }

    if (audioStream) {
      try {
        audioStream.getTracks().forEach(function (track) { track.stop(); });
      } catch (_) {}
      audioStream = null;
    }

    if (worker) {
      worker.postMessage({ type: 'flush' });
    }

    if (micLevelRaf) {
      cancelAnimationFrame(micLevelRaf);
      micLevelRaf = null;
    }
    pendingMicLevel = 0;

    if (typeof callbacks.onMicLevel === 'function') {
      callbacks.onMicLevel(0);
    }

    setState('idle');
    return currentTranscript.trim();
  }

  /**
   * Set speech recognition language
   */
  function setLanguage(lang) {
    activeLanguage = lang || 'auto';
    if (worker) {
      worker.postMessage({ type: 'set-language', language: activeLanguage });
    }
    if (recognition && state === 'listening') {
      recognition.lang = resolveLanguageTag(activeLanguage);
    }
  }

  /**
   * Register event callbacks
   */
  function on(eventName, fn) {
    if (callbacks.hasOwnProperty(eventName)) {
      callbacks[eventName] = fn;
    }
  }

  function reset() {
    currentTranscript = '';
    interimTranscript = '';
    if (worker) {
      worker.postMessage({ type: 'reset' });
    }
  }

  /**
   * Decode an Audio ArrayBuffer and resample to 16,000 Hz mono PCM Float32Array
   */
  async function decodeAudioToArrayBuffer(arrayBuffer) {
    var AudioCtxClass = global.AudioContext || global.webkitAudioContext;
    var OfflineCtxClass = global.OfflineAudioContext || global.webkitOfflineAudioContext;
    if (!AudioCtxClass || !OfflineCtxClass) {
      throw new Error('Web Audio API is not supported in this environment');
    }

    var tempCtx = new AudioCtxClass();
    var decoded;
    try {
      decoded = await tempCtx.decodeAudioData(arrayBuffer.slice(0));
    } finally {
      try { tempCtx.close(); } catch (_) {}
    }

    var targetSampleRate = 16000;
    var targetLength = Math.max(1, Math.ceil(decoded.duration * targetSampleRate));
    var offlineCtx = new OfflineCtxClass(1, targetLength, targetSampleRate);

    var source = offlineCtx.createBufferSource();
    source.buffer = decoded;
    source.connect(offlineCtx.destination);
    source.start(0);

    var rendered = await offlineCtx.startRendering();
    return {
      pcm: rendered.getChannelData(0),
      durationSec: decoded.duration
    };
  }

  /**
   * Transcribe an audio source (ArrayBuffer, Blob, File, or URL) offline via Whisper Web Worker
   */
  async function transcribeAudio(source, options) {
    initWorker();
    options = options || {};
    var jobId = 'stt_job_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6);

    var arrayBuffer;
    if (source instanceof ArrayBuffer) {
      arrayBuffer = source;
    } else if (source instanceof Blob) {
      arrayBuffer = await source.arrayBuffer();
    } else if (typeof source === 'string') {
      if (source.indexOf('data:') === 0) {
        var base64Idx = source.indexOf(';base64,');
        if (base64Idx !== -1) {
          var b64Data = source.substring(base64Idx + 8);
          var binaryStr = atob(b64Data);
          var len = binaryStr.length;
          var bytes = new Uint8Array(len);
          for (var i = 0; i < len; i++) {
            bytes[i] = binaryStr.charCodeAt(i);
          }
          arrayBuffer = bytes.buffer;
        } else {
          var resp = await fetch(source);
          arrayBuffer = await resp.arrayBuffer();
        }
      } else {
        try {
          var resp = await fetch(source);
          arrayBuffer = await resp.arrayBuffer();
        } catch (fetchErr) {
          arrayBuffer = await new Promise(function (resolve, reject) {
            var xhr = new XMLHttpRequest();
            xhr.open('GET', source, true);
            xhr.responseType = 'arraybuffer';
            xhr.onload = function () {
              if (xhr.status === 200 || (xhr.status === 0 && xhr.response)) {
                resolve(xhr.response);
              } else {
                reject(fetchErr || new Error('Failed to load audio from source'));
              }
            };
            xhr.onerror = function () {
              reject(fetchErr || new Error('Network error loading audio source'));
            };
            xhr.send();
          });
        }
      }
    } else if (source && typeof source.arrayBuffer === 'function') {
      arrayBuffer = await source.arrayBuffer();
    } else {
      throw new Error('Unsupported audio source format');
    }

    if (typeof options.onStatus === 'function') {
      options.onStatus('decoding');
    }

    var decoded = await decodeAudioToArrayBuffer(arrayBuffer);
    var pcm = decoded.pcm;

    return new Promise(function (resolve, reject) {
      fileTranscriptionCallbacks[jobId] = {
        resolve: resolve,
        reject: reject,
        onProgress: options.onProgress,
        onStatus: options.onStatus,
        durationSec: decoded.durationSec
      };

      if (!worker) {
        delete fileTranscriptionCallbacks[jobId];
        return reject(new Error('Speech recognition worker unavailable'));
      }

      worker.postMessage({
        type: 'transcribe-file',
        jobId: jobId,
        pcm: pcm,
        language: options.language || activeLanguage || 'auto'
      }, [pcm.buffer]);
    });
  }

  /**
   * Cancel an in-progress file transcription job
   */
  function cancelFileTranscription(jobId) {
    if (worker && jobId) {
      worker.postMessage({
        type: 'cancel-file-transcription',
        jobId: jobId
      });
    }
    if (fileTranscriptionCallbacks[jobId]) {
      fileTranscriptionCallbacks[jobId].reject(new Error('Transcription cancelled'));
      delete fileTranscriptionCallbacks[jobId];
    }
  }

  /**
   * Get active Whisper Model ID
   */
  function getActiveModel() {
    return activeModelId || 'whisper-tiny';
  }

  /**
   * List available Whisper models and their installed status
   */
  async function listAvailableModels() {
    if (global.Desktop && typeof global.Desktop.whisperListModels === 'function') {
      return await global.Desktop.whisperListModels();
    }
    return {
      ok: true,
      activeModel: activeModelId,
      models: [
        {
          id: 'whisper-tiny',
          name: 'Whisper Tiny (Quantized)',
          tier: 'tiny',
          isBundled: true,
          isInstalled: true,
          isActive: activeModelId === 'whisper-tiny',
          speedRating: 'Fast',
          relativeSpeed: '1.0×',
          ramEstimate: '~180 MB',
          diskSize: '~41 MB',
          descriptionKey: 'whisperTinyDesc'
        },
        {
          id: 'whisper-base',
          name: 'Whisper Base (Quantized)',
          tier: 'base',
          isBundled: false,
          isInstalled: false,
          isActive: activeModelId === 'whisper-base',
          speedRating: 'Medium',
          relativeSpeed: '~1.8×',
          ramEstimate: '~350 MB',
          diskSize: '~75 MB',
          downloadSizeBytes: 78643200,
          descriptionKey: 'whisperBaseDesc',
          webDisabled: true
        },
        {
          id: 'whisper-small',
          name: 'Whisper Small (Quantized)',
          tier: 'small',
          isBundled: false,
          isInstalled: false,
          isActive: activeModelId === 'whisper-small',
          speedRating: 'Standard',
          relativeSpeed: '~3.5×',
          ramEstimate: '~850 MB',
          diskSize: '~245 MB',
          downloadSizeBytes: 256901120,
          descriptionKey: 'whisperSmallDesc',
          webDisabled: true
        }
      ]
    };
  }

  /**
   * Switch the active Whisper Model
   */
  async function setActiveModel(modelId, customBasePath) {
    if (!modelId) return { ok: false, error: 'No model ID provided' };

    activeModelId = modelId;
    if (customBasePath) activeModelBasePath = customBasePath;

    try {
      localStorage.setItem('cmt-active-whisper-model', modelId);
    } catch (_) {}

    if (global.Desktop && typeof global.Desktop.whisperSetActiveModel === 'function') {
      try {
        var setRes = await global.Desktop.whisperSetActiveModel(modelId);
        if (setRes && setRes.basePath && !customBasePath) {
          activeModelBasePath = setRes.basePath;
        }
      } catch (_) {}
    }

    configResolvePromise = Promise.resolve({ modelId: activeModelId, basePath: activeModelBasePath });
    var wasUninitialized = !worker;
    initWorker();

    return new Promise(function (resolve, reject) {
      modelSwitchResolvers.push({ modelId: modelId, resolve: resolve, reject: reject });

      if (worker) {
        if (!wasUninitialized) {
          worker.postMessage({
            type: 'set-model',
            modelId: modelId,
            customBasePath: customBasePath || activeModelBasePath
          });
        }
      } else {
        resolve({ ok: true, modelId: modelId });
      }
    });
  }

  /**
   * Download a Whisper model with live progress callback
   */
  async function downloadModel(modelId, onProgress) {
    if (!global.Desktop || typeof global.Desktop.whisperDownloadModel !== 'function') {
      throw new Error('Automated model downloading is only supported in Desktop Electron mode');
    }

    var unsub = null;
    if (typeof onProgress === 'function' && typeof global.Desktop.onWhisperDownloadProgress === 'function') {
      unsub = global.Desktop.onWhisperDownloadProgress(function (data) {
        if (data && data.modelId === modelId) {
          onProgress(data);
        }
      });
    }

    try {
      var res = await global.Desktop.whisperDownloadModel(modelId);
      if (!res || !res.ok) {
        var dlErr = new Error((res && res.error) || 'Failed to download model');
        if (res && res.cancelled) dlErr.cancelled = true;
        throw dlErr;
      }
      return res;
    } finally {
      if (typeof unsub === 'function') {
        try { unsub(); } catch (_) {}
      }
    }
  }

  /**
   * Cancel an active Whisper model download
   */
  async function cancelDownload(modelId) {
    if (!global.Desktop || typeof global.Desktop.whisperCancelDownload !== 'function') {
      return { ok: false, error: 'Unavailable' };
    }
    return await global.Desktop.whisperCancelDownload(modelId);
  }

  /**
   * Adjust live VAD sensitivity threshold
   */
  function setVadThreshold(threshold) {
    if (worker && typeof threshold === 'number') {
      worker.postMessage({ type: 'set-vad-threshold', threshold: threshold });
    }
  }

  /**
   * Unload Whisper model from worker memory
   */
  function unloadModel() {
    if (worker) {
      worker.postMessage({ type: 'unload-model' });
    }
  }

  /**
   * Terminate an idle Whisper worker to immediately reclaim WASM/ONNX memory.
   * Skips if actively listening, processing, or transcribing a file.
   */
  function purgeIdleWorker() {
    if (!worker) return { status: 'not-loaded' };
    if (state === 'listening' || state === 'processing' || Object.keys(fileTranscriptionCallbacks).length > 0) {
      return { status: 'busy', state: state };
    }
    try { worker.postMessage({ type: 'unload-model' }); } catch (_) {}
    try { worker.terminate(); } catch (_) {}
    worker = null;
    return { status: 'purged' };
  }

  /**
   * Delete an installed Whisper model
   */
  async function deleteModel(modelId) {
    if (!global.Desktop || typeof global.Desktop.whisperDeleteModel !== 'function') {
      throw new Error('Deleting models is only supported in Desktop Electron mode');
    }
    var res = await global.Desktop.whisperDeleteModel(modelId);
    if (!res || !res.ok) {
      throw new Error((res && res.error) || 'Failed to delete model');
    }
    if (activeModelId === modelId) {
      await setActiveModel('whisper-tiny');
    }
    return res;
  }

  /**
   * Warm up the speech worker and active Whisper model in the background
   */
  function preload() {
    initWorker();
  }

  /**
   * Public API
   */
  global.SpeechTranscriber = {
    start: start,
    stop: stop,
    reset: reset,
    preload: preload,
    setLanguage: setLanguage,
    on: on,
    getState: function () { return state; },
    getTranscript: function () { return currentTranscript.trim(); },
    isSupported: function () {
      return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
    },
    transcribeAudio: transcribeAudio,
    cancelFileTranscription: cancelFileTranscription,
    decodeAudioToArrayBuffer: decodeAudioToArrayBuffer,
    getActiveModel: getActiveModel,
    setActiveModel: setActiveModel,
    listAvailableModels: listAvailableModels,
    downloadModel: downloadModel,
    cancelDownload: cancelDownload,
    deleteModel: deleteModel,
    setVadThreshold: setVadThreshold,
    unloadModel: unloadModel,
    purgeIdleWorker: purgeIdleWorker
  };

})(typeof window !== 'undefined' ? window : this);
