/**
 * js/workers/speech-worker.js
 * Standalone Web Worker for Offline Whisper Speech Recognition
 * Uses Transformers.js with Quantized Whisper-Tiny for high-accuracy local transcription.
 */

/* global self, postMessage */

(function () {
  'use strict';

  var isInitialized = false;
  var activeLanguage = 'auto'; // 'en' | 'fr' | 'de' | 'it' | 'auto'
  var audioSampleRate = 16000;
  var vadThreshold = 0.010; // Base threshold; adapted dynamically by noiseFloor
  var noiseFloor = 0.004;

  // Sample-based VAD counters (independent of chunk sizes from AudioWorklet/ScriptProcessor)
  var speechSamples = 0;
  var silenceSamples = 0;
  var isSpeaking = false;
  var audioBufferQueue = [];
  var queuedSamples = 0;
  var preRollQueue = [];
  var preRollSamples = 0;
  var PRE_ROLL_MAX_SAMPLES = Math.floor(audioSampleRate * 0.32); // ~320ms pre-roll ring buffer
  var lastProcessTime = Date.now();

  var transcriber = null;
  var isModelLoading = false;
  var isProcessingAudio = false;
  var pendingProcess = false;
  var idleUnloadTimer = null;
  var IDLE_UNLOAD_MS = 20 * 60 * 1000;
  var cachedWasmPaths = null;
  var cachedWasmBasePath = '';
  var forceSingleThreadWasm = false;

  var LANG_MAP = {
    'fr': 'french',
    'en': 'english',
    'de': 'german',
    'it': 'italian',
    'auto': null
  };

  function getSttBasePath() {
    try {
      var href = self.location.href;
      var idx = href.indexOf('/js/workers/');
      if (idx !== -1) {
        return href.substring(0, idx) + '/modules/stt/';
      }
    } catch (_) {}
    return '../../modules/stt/';
  }

  /**
   * Resolve ONNX Runtime WASM/MJS paths.
   * Prefer the standard `ort-wasm-simd-threaded.{mjs,wasm}` pair (13.6 MB) over
   * `.asyncify.*` (25.6 MB) for faster load/compile and lower runtime overhead,
   * and cache the result so subsequent loads avoid HEAD requests.
   */
  async function resolveWasmPaths(wasmBasePath) {
    if (cachedWasmPaths && cachedWasmBasePath === wasmBasePath) {
      return cachedWasmPaths;
    }
    var stdMjs = wasmBasePath + 'ort-wasm-simd-threaded.mjs';
    var stdWasm = wasmBasePath + 'ort-wasm-simd-threaded.wasm';
    try {
      var stdResp = await fetch(stdMjs, { method: 'HEAD' });
      if (stdResp && stdResp.ok) {
        cachedWasmBasePath = wasmBasePath;
        cachedWasmPaths = { mjs: stdMjs, wasm: stdWasm };
        return cachedWasmPaths;
      }
    } catch (_) {}
    var asyncifyMjs = wasmBasePath + 'ort-wasm-simd-threaded.asyncify.mjs';
    var asyncifyWasm = wasmBasePath + 'ort-wasm-simd-threaded.asyncify.wasm';
    try {
      var resp = await fetch(asyncifyMjs, { method: 'HEAD' });
      if (resp && resp.ok) {
        cachedWasmBasePath = wasmBasePath;
        cachedWasmPaths = { mjs: asyncifyMjs, wasm: asyncifyWasm };
        return cachedWasmPaths;
      }
    } catch (_) {}
    cachedWasmBasePath = wasmBasePath;
    cachedWasmPaths = { mjs: stdMjs, wasm: stdWasm };
    return cachedWasmPaths;
  }

  var pipelinePromise = null;
  var currentModelId = 'whisper-tiny';
  var currentBasePath = '';

  /**
   * Free existing pipeline and ONNX sessions to prevent WebAssembly memory leaks
   */
  async function disposeCurrentTranscriber() {
    if (transcriber) {
      try {
        if (typeof transcriber.dispose === 'function') {
          await transcriber.dispose();
        } else if (transcriber.model) {
          if (transcriber.model.encoder && transcriber.model.encoder.session && typeof transcriber.model.encoder.session.release === 'function') {
            await transcriber.model.encoder.session.release();
          }
          if (transcriber.model.decoder && transcriber.model.decoder.session && typeof transcriber.model.decoder.session.release === 'function') {
            await transcriber.model.decoder.session.release();
          }
        }
      } catch (e) {
        console.warn('[SpeechWorker] Memory cleanup notice:', e);
      }
      transcriber = null;
    }
  }

  function scheduleIdleUnload() {
    if (idleUnloadTimer) {
      clearTimeout(idleUnloadTimer);
      idleUnloadTimer = null;
    }
    idleUnloadTimer = setTimeout(function () {
      idleUnloadTimer = null;
      if (!isSpeaking && !isProcessingAudio && !activeFileJob && !isModelLoading && transcriber) {
        disposeCurrentTranscriber();
        postMessage({ type: 'worker-log', message: 'Unloaded idle Whisper model to free memory.' });
      }
    }, IDLE_UNLOAD_MS);
  }

  function clearIdleUnload() {
    if (idleUnloadTimer) {
      clearTimeout(idleUnloadTimer);
      idleUnloadTimer = null;
    }
  }

  /**
   * Dynamically load requested Whisper model (tiny, base, small)
   */
  async function loadModel(modelId, customBasePath) {
    modelId = modelId || currentModelId || 'whisper-tiny';
    if (transcriber && currentModelId === modelId && (!customBasePath || customBasePath === currentBasePath)) {
      scheduleIdleUnload();
      return transcriber;
    }

    if (pipelinePromise) {
      try { await pipelinePromise; } catch (_) {}
      if (transcriber && currentModelId === modelId && (!customBasePath || customBasePath === currentBasePath)) {
        scheduleIdleUnload();
        return transcriber;
      }
    }

    clearIdleUnload();
    var failedWithFallback = false;

    pipelinePromise = (async function () {
      isModelLoading = true;
      var wasmBasePath = getSttBasePath();
      var modelBasePath = customBasePath || (modelId === 'whisper-tiny' ? getSttBasePath() : (wasmBasePath + '../../user/models/whisper/'));

      if (/^[a-zA-Z]:[\\\/]/.test(modelBasePath)) {
        modelBasePath = 'file:///' + modelBasePath.replace(/\\/g, '/');
      }

      if (!modelBasePath.endsWith('/') && !modelBasePath.endsWith('\\')) {
        modelBasePath += '/';
      }

      postMessage({
        type: 'worker-log',
        message: 'Initializing Whisper STT model [' + modelId + '] from: ' + modelBasePath
      });

      try {
        await disposeCurrentTranscriber();

        var tf = self.transformers;
        if (!tf) {
          var scriptUrl = wasmBasePath + 'transformers.min.js';
          try {
            tf = await import(scriptUrl);
            self.transformers = tf;
          } catch (e1) {
            try {
              tf = await import('../../modules/stt/transformers.min.js');
              self.transformers = tf;
            } catch (e2) {
              postMessage({ type: 'worker-log', message: 'Failed to import transformers: ' + (e2 && e2.message) });
            }
          }
        }

        if (tf) {
          var env = tf.env;
          env.allowRemoteModels = false;
          env.allowLocalModels = true;
          env.useBrowserCache = false;
          env.localModelPath = modelBasePath;
          if (env.backends && env.backends.onnx && env.backends.onnx.wasm) {
            env.backends.onnx.wasm.wasmPaths = await resolveWasmPaths(wasmBasePath);
            var hasSab = (typeof SharedArrayBuffer !== 'undefined');
            var canMultiThread = !forceSingleThreadWasm && Boolean(self.crossOriginIsolated || hasSab);
            var cores = (self.navigator && self.navigator.hardwareConcurrency) ? self.navigator.hardwareConcurrency : 2;
            env.backends.onnx.wasm.numThreads = canMultiThread ? Math.min(4, Math.max(2, cores)) : 1;
          }

          try {
            transcriber = await tf.pipeline('automatic-speech-recognition', modelId, {
              dtype: 'q8',
              local_files_only: true
            });
          } catch (pipeErr) {
            if (!forceSingleThreadWasm && env.backends && env.backends.onnx && env.backends.onnx.wasm && env.backends.onnx.wasm.numThreads > 1) {
              postMessage({ type: 'worker-log', message: 'Multi-threaded WASM unavailable, retrying with numThreads=1...' });
              forceSingleThreadWasm = true;
              env.backends.onnx.wasm.numThreads = 1;
              transcriber = await tf.pipeline('automatic-speech-recognition', modelId, {
                dtype: 'q8',
                local_files_only: true
              });
            } else {
              throw pipeErr;
            }
          }

          currentModelId = modelId;
          currentBasePath = modelBasePath;
          postMessage({ type: 'model-ready', modelId: modelId });
          postMessage({ type: 'worker-log', message: 'Whisper model [' + modelId + '] loaded and ready.' });
          scheduleIdleUnload();
          return transcriber;
        } else {
          postMessage({ type: 'worker-log', message: 'Error: transformers module undefined after import' });
        }
      } catch (err) {
        console.error('[SpeechWorker] Transformers pipeline loadModel error:', err);
        var errStr = String(err && (err.message || err));
        var isOom = /out of memory|wasm-out-of-bounds|maximum call stack|allocation failed/i.test(errStr);
        postMessage({
          type: 'model-error',
          modelId: modelId,
          error: errStr,
          oom: isOom
        });
        if (modelId !== 'whisper-tiny') {
          failedWithFallback = true;
        }
      } finally {
        isModelLoading = false;
        pipelinePromise = null;
      }
      return null;
    })();

    var loaded = await pipelinePromise;
    if (!loaded && failedWithFallback) {
      postMessage({ type: 'worker-log', message: 'Reverting to default whisper-tiny model after error...' });
      try {
        return await loadModel('whisper-tiny', getSttBasePath());
      } catch (_) {}
    }
    return loaded;
  }

  /**
   * Initialize or return current pipeline
   */
  async function initPipeline() {
    return loadModel(currentModelId, currentBasePath);
  }

  /**
   * Compute volume level (RMS) of a float32 PCM frame
   */
  function computeRms(float32Array) {
    var sum = 0;
    for (var i = 0; i < float32Array.length; i++) {
      sum += float32Array[i] * float32Array[i];
    }
    return Math.sqrt(sum / float32Array.length);
  }

  /**
   * Sample-Accurate Voice Activity Detection (VAD) with adaptive noise floor
   */
  function processVad(float32Array) {
    var energy = computeRms(float32Array);
    var effectiveThreshold = Math.max(vadThreshold, noiseFloor * 2.2);
    var speakingNow = energy > effectiveThreshold;

    if (!isSpeaking && !speakingNow && energy < vadThreshold * 3) {
      noiseFloor = Math.min(0.030, Math.max(0.002, noiseFloor * 0.96 + energy * 0.04));
    }

    if (speakingNow) {
      speechSamples += float32Array.length;
      silenceSamples = 0;

      // 120ms of sustained audio triggers speaking state
      if (!isSpeaking && speechSamples >= audioSampleRate * 0.12) {
        isSpeaking = true;
        lastProcessTime = Date.now();
        // Flush pre-roll buffer into active speech buffer so the first syllable is preserved
        if (preRollQueue.length > 0) {
          for (var p = 0; p < preRollQueue.length; p++) {
            audioBufferQueue.push(preRollQueue[p]);
            queuedSamples += preRollQueue[p].length;
          }
          preRollQueue = [];
          preRollSamples = 0;
        }
        postMessage({ type: 'vad-state', isSpeaking: true, energy: energy });
      }

      // Auto process if speaking continuously for > 4.5 seconds
      if (isSpeaking && (Date.now() - lastProcessTime > 4500)) {
        processAudioBuffer();
      }
    } else {
      silenceSamples += float32Array.length;

      // 500ms of sustained silence after speaking marks end of utterance
      if (isSpeaking && silenceSamples >= audioSampleRate * 0.50) {
        isSpeaking = false;
        speechSamples = 0;
        silenceSamples = 0;
        postMessage({ type: 'vad-state', isSpeaking: false, energy: energy });
        processAudioBuffer();
      }
    }

    return energy;
  }

  /**
   * Clean Whisper output and filter out hallucinations / non-speech tokens
   */
  function cleanTranscript(text) {
    if (!text) return '';
    // Strip Whisper special tokens <|...|>
    var cleaned = text.replace(/<\|[^|>]+\|>/g, ' ').trim();
    // Strip standalone subtitle / audio event artifacts e.g. (sous-titres), [music], (applause)
    if (/^[\(\[\{][^\)\]\}]+[\)\]\}]$/i.test(cleaned)) {
      return '';
    }
    cleaned = cleaned.replace(/[\(\[\{](?:sous-titres|musique|music|applause|rires|laughter|bruit|noise|silence|blank_audio)[\)\]\}]/gi, '').trim();
    // Filter common Whisper silence hallucinations (EN/FR/DE/IT)
    if (/^(?:sous-titres r[ée]alis[ée]s.*|amara\.org.*|merci d'avoir regard[ée].*|thank you for watching\.?!|thanks for watching\.?!|please subscribe.*|untertitel.*|sottotitoli.*|\.+|\*+)$/i.test(cleaned)) {
      return '';
    }
    return cleaned;
  }

  /**
   * Process accumulated audio chunks into neural transcription
   */
  async function processAudioBuffer() {
    if (audioBufferQueue.length === 0) return;
    if (isProcessingAudio) {
      pendingProcess = true;
      return;
    }
    lastProcessTime = Date.now();

    var totalLength = 0;
    for (var i = 0; i < audioBufferQueue.length; i++) {
      totalLength += audioBufferQueue[i].length;
    }

    // Require at least 400ms of audio
    if (totalLength < audioSampleRate * 0.4) {
      return;
    }

    var merged = new Float32Array(totalLength);
    var offset = 0;
    for (var j = 0; j < audioBufferQueue.length; j++) {
      merged.set(audioBufferQueue[j], offset);
      offset += audioBufferQueue[j].length;
    }
    audioBufferQueue = [];
    queuedSamples = 0;

    var rms = computeRms(merged);
    if (rms < vadThreshold * 0.5) {
      return;
    }

    clearIdleUnload();
    isProcessingAudio = true;
    postMessage({
      type: 'transcribe-status',
      status: 'processing',
      durationSec: merged.length / audioSampleRate
    });

    try {
      var pipe = await initPipeline();
      if (pipe) {
        var lang = LANG_MAP[activeLanguage] || null;
        var opts = {
          task: 'transcribe',
          return_timestamps: false
        };
        if (lang) opts.language = lang;

        var result = await pipe(merged, opts);
        var rawText = (result && result.text) ? result.text.trim() : '';
        var text = cleanTranscript(rawText);

        if (text && text.length > 0) {
          postMessage({
            type: 'transcribe-result',
            text: text,
            isFinal: true,
            durationSec: merged.length / audioSampleRate,
            language: activeLanguage
          });
        }
      }
    } catch (err) {
      console.error('[SpeechWorker] Transcription error:', err);
      postMessage({ type: 'worker-log', message: 'Inference error: ' + (err.message || err) });
    } finally {
      isProcessingAudio = false;
      postMessage({
        type: 'transcribe-status',
        status: 'listening'
      });
      scheduleIdleUnload();
      if (pendingProcess) {
        pendingProcess = false;
        processAudioBuffer();
      }
    }
  }

  var activeFileJob = null;

  /**
   * Process a complete audio file buffer (Float32 PCM at 16kHz)
   * Splits into 30s Whisper windows, performs inference, and reports progress.
   */
  async function handleTranscribeFile(jobId, pcm, lang) {
    if (!pcm || pcm.length === 0) {
      postMessage({ type: 'file-transcribe-complete', jobId: jobId, text: '', durationSec: 0 });
      return;
    }

    activeFileJob = { jobId: jobId, cancelled: false };

    postMessage({
      type: 'file-transcribe-status',
      jobId: jobId,
      status: 'loading-model'
    });

    var pipe = await initPipeline();
    if (!pipe) {
      postMessage({
        type: 'file-transcribe-error',
        jobId: jobId,
        error: 'Failed to initialize speech recognition pipeline'
      });
      activeFileJob = null;
      return;
    }

    if (activeFileJob && activeFileJob.cancelled) {
      postMessage({ type: 'file-transcribe-cancelled', jobId: jobId });
      activeFileJob = null;
      return;
    }

    var targetLang = LANG_MAP[lang] || LANG_MAP[activeLanguage] || null;
    var opts = {
      task: 'transcribe',
      return_timestamps: false,
      no_repeat_ngram_size: 3,
      repetition_penalty: 1.1
    };
    if (targetLang) opts.language = targetLang;

    // 30 seconds at 16000 Hz = 480000 samples; split at lowest-energy silence boundary in last 4s
    var windowSamples = 30 * audioSampleRate;
    var searchBackSamples = 4 * audioSampleRate;
    var winStep = Math.floor(audioSampleRate * 0.1); // 100ms
    var totalSamples = pcm.length;
    var totalDuration = totalSamples / audioSampleRate;

    var chunks = [];
    if (totalSamples <= windowSamples) {
      chunks.push(pcm);
    } else {
      var pos = 0;
      while (pos < totalSamples) {
        var maxEnd = Math.min(totalSamples, pos + windowSamples);
        if (maxEnd >= totalSamples) {
          chunks.push(pcm.subarray(pos, totalSamples));
          break;
        }
        var searchStart = Math.max(pos + audioSampleRate * 10, maxEnd - searchBackSamples);
        var bestSplit = maxEnd;
        var lowestRms = Infinity;
        for (var s = searchStart; s + winStep <= maxEnd; s += winStep) {
          var wRms = computeRms(pcm.subarray(s, s + winStep));
          if (wRms < lowestRms) {
            lowestRms = wRms;
            bestSplit = s + Math.floor(winStep / 2);
          }
        }
        chunks.push(pcm.subarray(pos, bestSplit));
        pos = bestSplit;
      }
    }

    var totalChunks = chunks.length;
    var fullTranscript = '';

    for (var i = 0; i < totalChunks; i++) {
      if (activeFileJob && activeFileJob.cancelled) {
        postMessage({ type: 'file-transcribe-cancelled', jobId: jobId });
        activeFileJob = null;
        return;
      }

      var currentChunk = chunks[i];
      var chunkRms = computeRms(currentChunk);

      var startPct = Math.min(99, Math.round((i / totalChunks) * 100));
      postMessage({
        type: 'file-transcribe-progress',
        jobId: jobId,
        percent: startPct,
        chunkIndex: i + 1,
        totalChunks: totalChunks,
        interimText: fullTranscript
      });

      // Skip silent chunks (RMS below 0.002)
      if (chunkRms >= 0.002) {
        try {
          var result = await pipe(currentChunk, opts);
          var rawText = (result && result.text) ? result.text.trim() : '';
          var cleaned = cleanTranscript(rawText);
          if (cleaned) {
            if (fullTranscript) {
              fullTranscript += ' ' + cleaned;
            } else {
              fullTranscript = cleaned;
            }
          }
        } catch (chunkErr) {
          console.warn('[SpeechWorker] Chunk inference notice:', chunkErr);
        }
      }

      var endPct = Math.min(99, Math.round(((i + 1) / totalChunks) * 100));
      postMessage({
        type: 'file-transcribe-progress',
        jobId: jobId,
        percent: endPct,
        chunkIndex: i + 1,
        totalChunks: totalChunks,
        interimText: fullTranscript
      });
    }

    postMessage({
      type: 'file-transcribe-complete',
      jobId: jobId,
      text: fullTranscript.trim(),
      durationSec: totalDuration,
      language: lang
    });
    activeFileJob = null;
  }

  /**
   * Worker Message Handler
   */
  self.onmessage = function (event) {
    var data = event.data;
    if (!data) return;

    switch (data.type) {
      case 'init':
        activeLanguage = data.language || 'auto';
        isInitialized = true;
        if (data.modelId) currentModelId = data.modelId;
        if (data.customBasePath) currentBasePath = data.customBasePath;
        loadModel(currentModelId, currentBasePath);
        postMessage({ type: 'init-ready', language: activeLanguage, modelId: currentModelId });
        break;

      case 'set-model':
        if (data.modelId) {
          currentModelId = data.modelId;
          currentBasePath = data.customBasePath || '';
          loadModel(currentModelId, currentBasePath);
        }
        break;

      case 'set-language':
        activeLanguage = data.language || 'auto';
        postMessage({ type: 'language-changed', language: activeLanguage });
        break;

      case 'audio-chunk':
        if (!data.chunk) return;
        var pcm = data.chunk;
        processVad(pcm);
        if (isSpeaking) {
          audioBufferQueue.push(pcm);
          queuedSamples += pcm.length;
          // Prevent unbounded queue growth while inference is running (cap ~8s = 128000 samples)
          var maxQueuedSamples = audioSampleRate * 8;
          if (isProcessingAudio && queuedSamples > maxQueuedSamples) {
            while (audioBufferQueue.length > 1 && queuedSamples > maxQueuedSamples) {
              var dropped = audioBufferQueue.shift();
              queuedSamples -= dropped.length;
            }
          }
        } else {
          // Keep only a short ~320ms pre-roll ring buffer during silence
          preRollQueue.push(pcm);
          preRollSamples += pcm.length;
          while (preRollQueue.length > 1 && preRollSamples > PRE_ROLL_MAX_SAMPLES) {
            var oldPre = preRollQueue.shift();
            preRollSamples -= oldPre.length;
          }
        }
        break;

      case 'set-vad-threshold':
        if (typeof data.threshold === 'number' && data.threshold > 0 && data.threshold < 0.5) {
          vadThreshold = data.threshold;
        }
        break;

      case 'unload-model':
        clearIdleUnload();
        disposeCurrentTranscriber();
        break;

      case 'flush':
        processAudioBuffer();
        break;

      case 'reset':
        audioBufferQueue = [];
        queuedSamples = 0;
        preRollQueue = [];
        preRollSamples = 0;
        pendingProcess = false;
        isSpeaking = false;
        speechSamples = 0;
        silenceSamples = 0;
        postMessage({ type: 'reset-complete' });
        break;

      case 'transcribe-file':
        handleTranscribeFile(data.jobId, data.pcm, data.language || activeLanguage);
        break;

      case 'cancel-file-transcription':
        if (activeFileJob && activeFileJob.jobId === data.jobId) {
          activeFileJob.cancelled = true;
        }
        break;

      default:
        break;
    }
  };

})();
