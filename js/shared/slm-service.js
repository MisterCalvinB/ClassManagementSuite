/**
 * js/slm-service.js
 * Unified Offline Small Language Model (SLM) Renderer Service
 * Manages the Web Worker lifecycle, model switching, token streaming,
 * cancellation, and resilient JSON extraction for Board and Manage Database.
 */

(function (global) {
  'use strict';

  var worker = null;
  var electronHostBound = false;
  var activeModelId = '';
  var activeModelBasePath = '';
  var isModelReady = false;
  var isModelLoading = false;
  var loadStartedAt = 0;
  var lastLoadDurationMs = 0;
  var lastProgressNotifyAt = 0;
  var pendingRequests = {};
  var modelSwitchResolvers = [];
  var statusListeners = [];
  var studioConfigListeners = [];
  var studioConfigCache = null;
  var speedStatsListeners = [];
  var speedStatsCache = null;
  var SPEED_STATS_STORAGE_KEY = 'cmt-ai-speed-stats';
  var SPEED_STATS_MAX_SAMPLES = 20;
  var SPEED_STATS_MIN_TOKENS = 5;
  var modelMetaMap = {};
  var loadedModelsMap = {}; // modelId -> { modelId, backend, isReady, isLoading, progress, activeGenerations }

  function _syncLoadedModels(list) {
    if (!Array.isArray(list)) return;
    var next = {};
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item || !item.modelId) continue;
      next[item.modelId] = Object.assign({}, item);
    }
    loadedModelsMap = next;
  }

  function _isModelReadyById(modelId) {
    if (!modelId) return isModelReady;
    var entry = loadedModelsMap[modelId];
    if (entry) return Boolean(entry.isReady);
    return Boolean(isModelReady && activeModelId === modelId);
  }

  function _isModelLoadingById(modelId) {
    if (!modelId) return isModelLoading;
    var entry = loadedModelsMap[modelId];
    if (entry) return Boolean(entry.isLoading);
    return Boolean(isModelLoading && activeModelId === modelId);
  }

  function _pickActiveRunningModelId(excludeModelId) {
    var list = _getLoadedModels().filter(function (m) {
      return m && m.modelId && m.modelId !== excludeModelId && (m.isReady || m.isLoading || m.activeGenerations > 0);
    });
    for (var i = 0; i < list.length; i++) {
      if (list[i].isReady) return list[i].modelId;
    }
    return list.length ? list[0].modelId : '';
  }

  function _getLoadedModels() {
    return Object.keys(loadedModelsMap).map(function (k) { return Object.assign({}, loadedModelsMap[k]); });
  }

  function _ensureConcurrentModalScript() {
    if (global.SlmConcurrentModal) return Promise.resolve(global.SlmConcurrentModal);
    if (typeof document === 'undefined' || !document.head) return Promise.resolve(null);
    return new Promise(function (resolve) {
      var existing = document.getElementById('slm-concurrent-modal-script');
      if (existing) {
        existing.addEventListener('load', function () { resolve(global.SlmConcurrentModal || null); }, { once: true });
        existing.addEventListener('error', function () { resolve(null); }, { once: true });
        return;
      }
      var prefix = '';
      try {
        var pathName = global.location && global.location.pathname ? global.location.pathname : '';
        if (pathName.indexOf('/pages/') !== -1 || pathName.indexOf('\\pages\\') !== -1) prefix = '../';
      } catch (_) {}
      var s = document.createElement('script');
      s.id = 'slm-concurrent-modal-script';
      s.src = prefix + 'js/shared/slm-concurrent-modal.js';
      s.onload = function () { resolve(global.SlmConcurrentModal || null); };
      s.onerror = function () { resolve(null); };
      document.head.appendChild(s);
    });
  }

  async function _checkConcurrentModelPrompt(targetModelId, options) {
    options = options || {};
    if (options.skipConcurrentPrompt || !_useElectronHost() || typeof global.Desktop.slmHostGetState !== 'function') {
      return 'concurrent';
    }
    if (!targetModelId) return 'concurrent';
    var st = null;
    try {
      st = await global.Desktop.slmHostGetState();
    } catch (_) {}
    if (!st || !st.ok || !Array.isArray(st.loadedModels)) return 'concurrent';
    _syncLoadedModels(st.loadedModels);

    // If the target model is already loaded or loading, no new model is being added.
    var alreadyLoaded = st.loadedModels.some(function (m) {
      return m && m.modelId === targetModelId && (m.isReady || m.isLoading);
    });
    if (alreadyLoaded) return 'concurrent';

    var others = st.loadedModels.filter(function (m) {
      return m && m.modelId && m.modelId !== targetModelId && (m.isReady || m.isLoading || m.activeGenerations > 0);
    });
    if (others.length === 0) return 'concurrent';

    var runningDecorated = others.map(function (m) {
      var info = getModelInfo(m.modelId);
      return Object.assign({}, m, {
        name: (info && info.name) ? info.name : m.modelId,
        backend: m.backend || (info && info.backend) || 'onnx'
      });
    });
    var reqInfo = getModelInfo(targetModelId);
    var requestedDecorated = {
      modelId: targetModelId,
      name: (reqInfo && reqInfo.name) ? reqInfo.name : targetModelId,
      backend: (reqInfo && reqInfo.backend) ? reqInfo.backend : 'onnx'
    };

    var modal = await _ensureConcurrentModalScript();
    if (modal && typeof modal.confirm === 'function') {
      return await modal.confirm({
        runningModels: runningDecorated,
        requestedModel: requestedDecorated,
        sessionChoice: st.sessionConcurrentChoice || ''
      });
    }
    if (typeof global.showConfirm === 'function') {
      var ok = await global.showConfirm(
        _t('slmConcurrentFallbackConfirm', 'Another local AI model is already active. Run both at the same time? This increases RAM/VRAM usage and may slow generation.')
      );
      return ok ? 'concurrent' : 'cancel';
    }
    return 'concurrent';
  }

  try {
    var storedModel = localStorage.getItem('cmt-active-slm-model');
    if (storedModel) activeModelId = storedModel;
  } catch (_) {}

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback || key;
  }

  function _notifyStatus(statusObj) {
    for (var i = 0; i < statusListeners.length; i++) {
      try {
        statusListeners[i](statusObj);
      } catch (_) {}
    }
  }

  function _resolveWorkerUrl() {
    var workerUrl = '../js/workers/slm-worker.js';
    try {
      var pathName = global.location && global.location.pathname ? global.location.pathname : '';
      if (pathName.indexOf('/pages/') === -1 && pathName.indexOf('\\pages\\') === -1) {
        workerUrl = 'js/workers/slm-worker.js';
      }
    } catch (_) {}
    return workerUrl;
  }

  function _useElectronHost() {
    return Boolean(
      global.Desktop &&
      typeof global.Desktop.isElectron === 'function' &&
      global.Desktop.isElectron() &&
      typeof global.Desktop.slmHostRequest === 'function'
    );
  }

  function _handleWorkerEvent(data) {
    if (!data || !data.type) return;

    if (Array.isArray(data.loadedModels)) {
      _syncLoadedModels(data.loadedModels);
    }

    if (data.type === 'worker-log') {
      console.log('[SlmWorker]', data.message);
    } else if (data.type === 'studio-config-updated') {
      studioConfigCache = data.config || null;
      for (var sci = 0; sci < studioConfigListeners.length; sci++) {
        try { studioConfigListeners[sci](studioConfigCache); } catch (_) {}
      }
    } else if (data.type === 'speed-stats-updated') {
      speedStatsCache = data.stats || null;
      _notifySpeedStats(speedStatsCache);
    } else if (data.type === 'model-loading') {
      isModelReady = false;
      isModelLoading = true;
      loadStartedAt = data.loadStartedAt || loadStartedAt || Date.now();
      _notifyStatus({ state: 'loading', modelId: data.modelId, message: data.message, loadStartedAt: loadStartedAt });
    } else if (data.type === 'model-load-progress') {
      loadStartedAt = data.loadStartedAt || loadStartedAt || Date.now();
      var nowProg = Date.now();
      if (nowProg - lastProgressNotifyAt < 250 && (data.progress || 0) < 99) {
        return;
      }
      lastProgressNotifyAt = nowProg;
      _notifyStatus({
        state: 'loading',
        modelId: data.modelId,
        file: data.file,
        progress: data.progress,
        loadStartedAt: loadStartedAt
      });
    } else if (data.type === 'model-ready') {
      activeModelId = data.modelId || activeModelId;
      isModelReady = true;
      isModelLoading = false;
      if (typeof data.loadDurationMs === 'number' && data.loadDurationMs > 0) {
        lastLoadDurationMs = data.loadDurationMs;
      } else if (loadStartedAt) {
        lastLoadDurationMs = Math.max(0, Date.now() - loadStartedAt);
      }
      loadStartedAt = 0;
      _notifyStatus({ state: 'ready', modelId: activeModelId, loadDurationMs: lastLoadDurationMs });
      var resolvers = modelSwitchResolvers.slice(0);
      modelSwitchResolvers = [];
      for (var r = 0; r < resolvers.length; r++) {
        resolvers[r].resolve({ ok: true, modelId: activeModelId });
      }
    } else if (data.type === 'model-error') {
      isModelReady = false;
      isModelLoading = false;
      loadStartedAt = 0;
      _notifyStatus({ state: 'error', modelId: data.modelId, error: data.error, oom: data.oom });
      if (data.oom && typeof global.showToast === 'function') {
        global.showToast(_t('slmOomError', 'SLM ran out of memory. Try switching to the Fast (0.5B) model tier.'), true);
      }
      var errResolvers = modelSwitchResolvers.slice(0);
      modelSwitchResolvers = [];
      for (var er = 0; er < errResolvers.length; er++) {
        errResolvers[er].reject(new Error(data.error || 'Failed to load SLM model'));
      }
    } else if (data.type === 'generate-progress') {
      var progReq = pendingRequests[data.requestId];
      if (progReq && typeof progReq.onProgress === 'function') {
        try {
          progReq.onProgress({
            phase: data.phase || 'reading',
            promptTokens: data.promptTokens || 0,
            promptProcessed: data.promptProcessed || 0,
            promptCached: data.promptCached || 0,
            promptTimeMs: data.promptTimeMs || 0
          });
        } catch (_) {}
      }
      _notifyStatus({
        state: 'reading',
        modelId: activeModelId,
        requestId: data.requestId,
        promptTokens: data.promptTokens || 0,
        promptProcessed: data.promptProcessed || 0,
        promptCached: data.promptCached || 0
      });
    } else if (data.type === 'generate-token') {
      var req = pendingRequests[data.requestId];
      if (req && typeof req.onToken === 'function') {
        try {
          req.onToken(data.token, data.partialText, {
            tokenCount: data.tokenCount || 0,
            tokensPerSec: data.tokensPerSec || 0
          });
        } catch (_) {}
      }
      _notifyStatus({
        state: 'generating',
        modelId: activeModelId,
        requestId: data.requestId,
        tokenCount: data.tokenCount,
        tokensPerSec: data.tokensPerSec
      });
    } else if (data.type === 'generate-result') {
      var doneReq = pendingRequests[data.requestId];
      var resModelId = data.modelId || activeModelId;
      if (!_useElectronHost()) {
        _recordLocalSpeedSample(resModelId, data.tokenCount || 0, data.tokensPerSec || 0);
      }
      if (doneReq) {
        delete pendingRequests[data.requestId];
        doneReq.resolve({
          ok: true,
          text: data.text || '',
          modelId: resModelId,
          aborted: false,
          tokenCount: data.tokenCount || 0,
          promptTokens: data.promptTokens || 0,
          promptCached: data.promptCached || 0,
          promptDurationMs: data.promptDurationMs || 0,
          tokensPerSec: data.tokensPerSec || 0,
          durationMs: data.durationMs || 0
        });
      }
      _notifyStatus({ state: 'ready', modelId: activeModelId });
    } else if (data.type === 'generate-aborted') {
      var abortReq = pendingRequests[data.requestId];
      if (abortReq) {
        delete pendingRequests[data.requestId];
        abortReq.resolve({
          ok: false,
          text: data.partialText || '',
          aborted: true
        });
      }
      _notifyStatus({ state: 'ready', modelId: activeModelId });
    } else if (data.type === 'generate-error') {
      var failReq = pendingRequests[data.requestId];
      if (failReq) {
        delete pendingRequests[data.requestId];
        failReq.reject(new Error(data.error || 'SLM generation error'));
      }
      _notifyStatus({ state: 'error', error: data.error, oom: data.oom });
    } else if (data.type === 'disposed') {
      if (!data.modelId || data.modelId === activeModelId) {
        isModelReady = false;
        isModelLoading = false;
      }
      _notifyStatus({ state: 'idle', modelId: data.modelId || activeModelId });
    }
  }

  function _ensureElectronHostSync() {
    if (!_useElectronHost() || electronHostBound) return;
    electronHostBound = true;
    global.Desktop.onSlmHostEvent(_handleWorkerEvent);
    if (typeof global.Desktop.slmHostGetState === 'function') {
      global.Desktop.slmHostGetState().then(function (st) {
        if (!st || !st.ok) return;
        if (st.activeModelId) activeModelId = st.activeModelId;
        if (Array.isArray(st.loadedModels)) _syncLoadedModels(st.loadedModels);
        isModelReady = Boolean(st.isReady);
        isModelLoading = Boolean(st.isLoading);
        loadStartedAt = st.loadStartedAt || 0;
        lastLoadDurationMs = st.lastLoadDurationMs || 0;
        if (isModelReady) {
          _notifyStatus({ state: 'ready', modelId: activeModelId, loadDurationMs: lastLoadDurationMs });
        } else if (isModelLoading) {
          _notifyStatus({ state: 'loading', modelId: activeModelId, progress: st.progress || 0, loadStartedAt: loadStartedAt });
        }
      }).catch(function () {});
    }
  }

  function initWorker() {
    if (_useElectronHost()) {
      _ensureElectronHostSync();
      return {
        postMessage: function (msg) {
          global.Desktop.slmHostRequest(msg);
        }
      };
    }
    if (worker) return worker;
    try {
      worker = new Worker(_resolveWorkerUrl());
      worker.onmessage = function (e) {
        _handleWorkerEvent(e.data);
      };

      worker.onerror = function (err) {
        console.error('[SlmService] Worker error:', err);
      };
    } catch (err) {
      console.error('[SlmService] Failed to create SLM Web Worker:', err);
    }
    return worker;
  }

  if (typeof global !== 'undefined') {
    if (typeof global.addEventListener === 'function') {
      global.addEventListener('DOMContentLoaded', _ensureElectronHostSync, { once: true });
    }
  }

  async function listAvailableModels() {
    if (global.Desktop && typeof global.Desktop.slmListModels === 'function') {
      try {
        var res = await global.Desktop.slmListModels();
        if (res && res.ok) {
          if (res.activeModel) {
            activeModelId = res.activeModel;
            try { localStorage.setItem('cmt-active-slm-model', activeModelId); } catch (_) {}
          }
          if (res.userModelsDir) {
            activeModelBasePath = res.userModelsDir;
          }
          if (Array.isArray(res.models)) {
            for (var mi = 0; mi < res.models.length; mi++) {
              var mod = res.models[mi];
              if (mod && mod.id) {
                var parsedParams = typeof mod.paramsB === 'number'
                  ? mod.paramsB
                  : parseParamsBillions((mod.name || '') + ' ' + (mod.id || ''));
                modelMetaMap[mod.id] = {
                  id: mod.id,
                  name: mod.name || mod.id,
                  tier: mod.tier || '',
                  paramsB: parsedParams,
                  backend: mod.backend || 'onnx',
                  ggufFile: mod.ggufFile || '',
                  mmprojFile: mod.mmprojFile || '',
                  supportsVision: Boolean(mod.supportsVision),
                  supportsAudio: Boolean(mod.supportsAudio),
                  dtype: mod.dtype || 'q8',
                  modelFileName: mod.modelFileName || 'model',
                  useExternalData: Boolean(mod.useExternalData)
                };
              }
            }
          }
          return res;
        }
      } catch (err) {
        console.warn('[SlmService] slmListModels error:', err);
      }
    }
    return {
      ok: true,
      activeModel: activeModelId,
      models: []
    };
  }

  async function setActiveModel(modelId) {
    if (!modelId) return { ok: false, error: 'Missing modelId' };

    if (!modelMetaMap[modelId]) {
      try { await listAvailableModels(); } catch (_) {}
    }

    var basePath = activeModelBasePath;
    if (global.Desktop && typeof global.Desktop.slmSetActiveModel === 'function') {
      var res = await global.Desktop.slmSetActiveModel(modelId);
      if (!res || !res.ok) {
        throw new Error((res && res.error) || 'Could not activate SLM model');
      }
      if (res.basePath) basePath = res.basePath;
    }

    activeModelId = modelId;
    activeModelBasePath = basePath || activeModelBasePath;
    try {
      localStorage.setItem('cmt-active-slm-model', modelId);
    } catch (_) {}

    if (_useElectronHost() || worker) {
      var target = initWorker();
      return new Promise(function (resolve, reject) {
        modelSwitchResolvers.push({ resolve: resolve, reject: reject });
        target.postMessage({
          type: 'switch-model',
          modelId: modelId,
          basePath: activeModelBasePath,
          modelMeta: modelMetaMap[modelId] || null
        });
      });
    }

    return { ok: true, modelId: modelId };
  }

  async function downloadModel(modelId, onProgress) {
    if (!global.Desktop || typeof global.Desktop.slmDownloadModel !== 'function') {
      throw new Error('SLM downloads require the Electron desktop app.');
    }

    var unsub = null;
    if (typeof onProgress === 'function' && typeof global.Desktop.onSlmDownloadProgress === 'function') {
      unsub = global.Desktop.onSlmDownloadProgress(function (prog) {
        if (prog && prog.modelId === modelId) {
          onProgress(prog);
        }
      });
    }

    try {
      var res = await global.Desktop.slmDownloadModel(modelId);
      if (res && res.paused) {
        return res;
      }
      if (!res || !res.ok) {
        throw new Error((res && res.error) || 'Download failed');
      }
      if (res.basePath) activeModelBasePath = res.basePath;
      activeModelId = modelId;
      try { localStorage.setItem('cmt-active-slm-model', modelId); } catch (_) {}
      return res;
    } finally {
      if (typeof unsub === 'function') unsub();
    }
  }

  async function pauseDownload(modelId) {
    if (!global.Desktop || typeof global.Desktop.slmPauseDownload !== 'function') {
      return { ok: false, error: 'Pause unavailable in web mode.' };
    }
    return await global.Desktop.slmPauseDownload(modelId);
  }

  async function listPausedDownloads() {
    if (!global.Desktop || typeof global.Desktop.slmListPausedDownloads !== 'function') {
      return [];
    }
    try {
      var res = await global.Desktop.slmListPausedDownloads();
      return (res && res.ok && Array.isArray(res.downloads)) ? res.downloads : [];
    } catch (_) {
      return [];
    }
  }

  async function resumeDownload(modelId, onProgress) {
    if (!global.Desktop || typeof global.Desktop.slmResumeDownload !== 'function') {
      throw new Error('SLM downloads require the Electron desktop app.');
    }
    var unsub = null;
    if (typeof onProgress === 'function' && typeof global.Desktop.onSlmDownloadProgress === 'function') {
      unsub = global.Desktop.onSlmDownloadProgress(function (prog) {
        if (prog && prog.modelId === modelId) onProgress(prog);
      });
    }
    try {
      var res = await global.Desktop.slmResumeDownload(modelId);
      if (res && res.paused) return res;
      if (!res || !res.ok) {
        throw new Error((res && res.error) || 'Resume failed');
      }
      if (res.basePath) activeModelBasePath = res.basePath;
      activeModelId = modelId;
      try { localStorage.setItem('cmt-active-slm-model', modelId); } catch (_) {}
      return res;
    } finally {
      if (typeof unsub === 'function') unsub();
    }
  }

  async function discardDownload(modelId) {
    if (!global.Desktop || typeof global.Desktop.slmDiscardDownload !== 'function') {
      return { ok: false, error: 'Discard unavailable in web mode.' };
    }
    return await global.Desktop.slmDiscardDownload(modelId);
  }

  async function deleteModel(modelId) {
    if (!global.Desktop || typeof global.Desktop.slmDeleteModel !== 'function') {
      throw new Error('Delete unavailable in web mode.');
    }
    var res = await global.Desktop.slmDeleteModel(modelId);
    if (!res || !res.ok) {
      throw new Error((res && res.error) || 'Failed to delete model');
    }
    if (activeModelId === modelId) {
      activeModelId = res.activeModel || '';
      try { localStorage.setItem('cmt-active-slm-model', activeModelId); } catch (_) {}
      dispose();
    }
    return res;
  }

  async function renameModel(modelId, name) {
    if (!global.Desktop || typeof global.Desktop.slmRenameModel !== 'function') {
      throw new Error('Rename unavailable in web mode.');
    }
    var res = await global.Desktop.slmRenameModel(modelId, name);
    if (!res || !res.ok) {
      throw new Error((res && res.error) || 'Failed to rename model');
    }
    await listAvailableModels();
    return res;
  }

  /**
   * Ensure an SLM model is installed and ready.
   * If no model is installed, opens the SLM Model Manager Modal so the teacher can 1-click download one.
   */
  async function ensureReady(options) {
    options = options || {};
    var listRes = await listAvailableModels();
    var models = (listRes && listRes.models) || [];
    var installed = models.filter(function (m) { return m.isInstalled; });

    if (installed.length === 0) {
      if (options.promptDownloadIfMissing !== false && typeof global.openSlmModelManager === 'function') {
        if (typeof global.showToast === 'function') {
          global.showToast(_t('slmDownloadRequiredToast', 'Please download an offline AI model to use this feature.'));
        }
        return new Promise(function (resolve) {
          global.openSlmModelManager({
            highlightModelId: 'slm-fast',
            onModelChanged: function (newModelId) {
              if (typeof global.closeSlmModelManager === 'function') {
                global.closeSlmModelManager();
              }
              resolve({
                ok: Boolean(newModelId),
                modelId: newModelId || activeModelId,
                basePath: activeModelBasePath
              });
            },
            onClose: function () {
              resolve({ ok: false, cancelled: true });
            }
          });
        });
      }
      return { ok: false, error: 'no-model-installed' };
    }

    if (options.modelId) {
      var reqModelObj = installed.find(function (m) { return m.id === options.modelId; });
      if (!reqModelObj) {
        return { ok: false, error: 'Selected AI model is not installed: ' + options.modelId };
      }
      return {
        ok: true,
        modelId: reqModelObj.id,
        basePath: reqModelObj.basePath || listRes.userModelsDir || activeModelBasePath
      };
    }

    var activeObj = installed.find(function (m) { return m.id === activeModelId; }) || installed[0];
    activeModelId = activeObj.id;
    activeModelBasePath = activeObj.basePath || listRes.userModelsDir || activeModelBasePath;

    return {
      ok: true,
      modelId: activeModelId,
      basePath: activeModelBasePath
    };
  }

  function _isWarmupTransientError(errMsg) {
    if (!errMsg) return false;
    return /not ready|not loaded|warm\s*up|failed to warm|not initialized|still loading|econnrefused|fetch failed|server.*(not running|exited|closed|unavailable)|tokenizer failed to initialize|host window is unavailable/i.test(String(errMsg));
  }

  function _clearLocalReadyState(targetModelId) {
    if (targetModelId && loadedModelsMap[targetModelId]) {
      loadedModelsMap[targetModelId].isReady = false;
    }
    if (!targetModelId || targetModelId === activeModelId) {
      isModelReady = false;
    }
  }

  function _dispatchGenerateAttempt(w, targetModelId, requestId, options, onTokenTracked) {
    return new Promise(function (resolve, reject) {
      pendingRequests[requestId] = {
        resolve: resolve,
        reject: reject,
        onProgress: function (prog) {
          if (typeof options.onProgress === 'function') options.onProgress(prog);
        },
        onToken: function (delta, partialText, meta) {
          if (typeof onTokenTracked === 'function') onTokenTracked(delta, partialText, meta);
          if (typeof options.onToken === 'function') options.onToken(delta, partialText, meta);
        }
      };

      if (options.signal && typeof options.signal.addEventListener === 'function') {
        if (options.signal.aborted) {
          delete pendingRequests[requestId];
          resolve({ ok: false, aborted: true, error: 'Aborted' });
          return;
        }
        options.signal.addEventListener('abort', function () {
          abort(requestId);
        }, { once: true });
      }

      w.postMessage({
        type: 'generate',
        requestId: requestId,
        modelId: targetModelId,
        basePath: activeModelBasePath,
        modelMeta: modelMetaMap[targetModelId] || null,
        messages: options.messages || null,
        systemPrompt: options.systemPrompt || '',
        userPrompt: options.userPrompt || options.prompt || '',
        userContent: Array.isArray(options.userContent) ? options.userContent : null,
        maxNewTokens: options.maxNewTokens || 384,
        temperature: typeof options.temperature === 'number' ? options.temperature : 0.35,
        doSample: options.doSample,
        topK: options.topK || 40,
        repetitionPenalty: options.repetitionPenalty || 1.1,
        enableThinking: Boolean(options.enableThinking),
        assistantPrefix: options.assistantPrefix || '',
        stopOnJsonComplete: Boolean(options.stopOnJsonComplete),
        stopSequences: Array.isArray(options.stopSequences) ? options.stopSequences : null,
        jsonSchema: (options.jsonSchema && typeof options.jsonSchema === 'object') ? options.jsonSchema : null
      });
    });
  }

  /**
   * Stream or generate text with the active SLM.
   * Returns a Promise augmented with `.requestId` and `.abort()`.
   */
  function generateText(options) {
    options = options || {};
    var requestId = 'slm-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
    var abortedByCaller = false;

    var promise = (async function () {
      var ready = await ensureReady({
        modelId: options.modelId || undefined,
        promptDownloadIfMissing: options.promptDownloadIfMissing !== false
      });
      if (!ready || !ready.ok) {
        return {
          ok: false,
          aborted: Boolean(ready && ready.cancelled),
          error: (ready && ready.error) || 'SLM model not ready'
        };
      }

      var targetModelId = options.modelId || activeModelId;
      if (!_isModelReadyById(targetModelId) || _isModelLoadingById(targetModelId)) {
        var wuRes = await warmUp(targetModelId, {
          skipConcurrentPrompt: Boolean(options.skipConcurrentPrompt)
        });
        if (!wuRes || !wuRes.ok) {
          return {
            ok: false,
            aborted: Boolean(wuRes && wuRes.aborted),
            error: (wuRes && wuRes.error) || 'SLM model failed to warm up'
          };
        }
        if (wuRes.modelId && wuRes.modelId !== targetModelId) {
          targetModelId = wuRes.modelId;
        }
      }

      var w = initWorker();
      if (!w) {
        return { ok: false, error: 'Could not initialize SLM Web Worker' };
      }

      var tokensReceived = 0;
      var trackToken = function () { tokensReceived++; };

      _notifyStatus({ state: 'generating', modelId: targetModelId || activeModelId, requestId: requestId });

      try {
        var firstRes = await _dispatchGenerateAttempt(w, targetModelId, requestId, options, trackToken);
        return firstRes;
      } catch (firstErr) {
        var firstMsg = (firstErr && firstErr.message) ? firstErr.message : String(firstErr || '');
        var isAborted = abortedByCaller || Boolean(options.signal && options.signal.aborted);
        if (isAborted || tokensReceived > 0 || !_isWarmupTransientError(firstMsg)) {
          throw firstErr;
        }
        // Guard against cold/stale model state: force a single re-warmup and retry once.
        _clearLocalReadyState(targetModelId);
        _notifyStatus({ state: 'loading', modelId: targetModelId || activeModelId, message: 'Warming up AI model…' });
        var retryWarm = await warmUp(targetModelId, {
          force: true,
          skipConcurrentPrompt: true
        });
        if (!retryWarm || !retryWarm.ok) {
          throw new Error((retryWarm && retryWarm.error) || firstMsg || 'SLM model failed to warm up');
        }
        if (abortedByCaller || Boolean(options.signal && options.signal.aborted)) {
          return { ok: false, aborted: true, error: 'Aborted' };
        }
        _notifyStatus({ state: 'generating', modelId: targetModelId || activeModelId, requestId: requestId });
        return await _dispatchGenerateAttempt(w, targetModelId, requestId, options, trackToken);
      }
    })();

    promise.requestId = requestId;
    promise.abort = function () {
      abortedByCaller = true;
      abort(requestId);
    };
    return promise;
  }

  /**
   * Extract and repair JSON object or array from raw SLM output text
   */
  function extractJsonFromText(rawText) {
    if (!rawText || typeof rawText !== 'string') return null;

    var cleaned = rawText.trim();

    // 1. Try direct parse first
    try {
      return JSON.parse(cleaned);
    } catch (_) {}

    // 2. Check for markdown code fences anywhere in the string
    var fenceMatch = cleaned.match(/```(?:json|javascript|js)?\s*([\s\S]*?)\s*```/i);
    if (fenceMatch && fenceMatch[1]) {
      try {
        return JSON.parse(fenceMatch[1].trim());
      } catch (_) {
        cleaned = fenceMatch[1].trim();
      }
    } else {
      // Strip leading/trailing partial fences
      cleaned = cleaned.replace(/^[\s\S]*?```(?:json|javascript|js)?\s*/i, '').replace(/\s*```[\s\S]*$/i, '').trim();
    }

    // Try again after fence stripping
    try {
      return JSON.parse(cleaned);
    } catch (_) {}

    // 3. Locate first '{' or '[' and matching closing bracket
    var firstBrace = cleaned.indexOf('{');
    var firstBracket = cleaned.indexOf('[');
    var startIdx = -1;
    var isObj = true;

    if (firstBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) {
      startIdx = firstBrace;
      isObj = true;
    } else if (firstBracket !== -1) {
      startIdx = firstBracket;
      isObj = false;
    }

    if (startIdx !== -1) {
      var lastIdx = isObj ? cleaned.lastIndexOf('}') : cleaned.lastIndexOf(']');
      var candidate = lastIdx > startIdx ? cleaned.slice(startIdx, lastIdx + 1) : cleaned.slice(startIdx);

      // Repair trailing commas before } or ]
      var repaired = candidate.replace(/,\s*([}\]])/g, '$1');

      try {
        return JSON.parse(repaired);
      } catch (_) {}

      // Repair unquoted keys: e.g. { word: "..." } -> { "word": "..." }
      var quotedKeys = repaired.replace(/([{,]\s*)([a-zA-Z0-9_]+)\s*:/g, '$1"$2":');
      try {
        return JSON.parse(quotedKeys);
      } catch (_) {}

      // Repair single-quoted JSON keys/values only if double quotes are absent
      // so contractions/apostrophes (e.g. "It's", "l'élève") are never corrupted.
      var doubleQuoted = quotedKeys.indexOf('"') !== -1
        ? quotedKeys
        : quotedKeys.replace(/'([^'\\]*(?:\\.[^'\\]*)*)'/g, '"$1"');
      try {
        return JSON.parse(doubleQuoted);
      } catch (_) {}

      // Attempt auto-closing truncated JSON brackets
      var openBraces = 0;
      var openBrackets = 0;
      var inString = false;
      var escaped = false;
      for (var i = 0; i < doubleQuoted.length; i++) {
        var ch = doubleQuoted[i];
        if (escaped) {
          escaped = false;
          continue;
        }
        if (ch === '\\') {
          escaped = true;
          continue;
        }
        if (ch === '"') {
          inString = !inString;
          continue;
        }
        if (!inString) {
          if (ch === '{') openBraces++;
          else if (ch === '}') openBraces = Math.max(0, openBraces - 1);
          else if (ch === '[') openBrackets++;
          else if (ch === ']') openBrackets = Math.max(0, openBrackets - 1);
        }
      }

      var closed = doubleQuoted.replace(/,\s*$/, '');
      if (inString) closed += '"';
      while (openBrackets > 0) { closed += ']'; openBrackets--; }
      while (openBraces > 0) { closed += '}'; openBraces--; }
      closed = closed.replace(/,\s*([}\]])/g, '$1');

      try {
        return JSON.parse(closed);
      } catch (_) {}
    }

    // 3b. Robust Item-by-Item JSON Object Extraction from Array
    var recoveredList = [];
    var seenKeys = new Set();
    var objMatches = cleaned.match(/\{[^{}]*\}/g);
    var METADATA_KEYS = new Set([
      'width', 'height', 'style', 'title', 'version', 'viewbox', 'database', 'system', 'status',
      'english', 'german', 'french', 'italian', 'spanish', 'portuguese', 'russian', 'chinese', 'japanese', 'latin',
      'examplesentence', 'sentence', 'sentences', 'translation', 'translations', 'equivalent',
      'topic', 'theme', 'concept', 'concepts', 'definition', 'definitions', 'meaning',
      'synonym', 'synonyms', 'antonym', 'antonyms', 'hypernym', 'hyponym', 'partofspeech'
    ]);

    if (objMatches && objMatches.length > 0) {
      for (var om = 0; om < objMatches.length; om++) {
        var objStr = objMatches[om];
        objStr = objStr.replace(/,\s*\}/g, '}');
        objStr = objStr.replace(/([{,]\s*)([a-zA-Z0-9_]+)\s*:/g, '$1"$2":');
        objStr = objStr.replace(/'([^'\\]*(?:\\.[^'\\]*)*)'/g, '"$1"');
        try {
          var parsedObj = JSON.parse(objStr);
          if (parsedObj && typeof parsedObj === 'object') {
            var keys = Object.keys(parsedObj).filter(function (k) { return !k.startsWith('_'); });
            if (keys.length === 0) continue;

            // Reject metadata-only objects like { "width": 800, "height": 600 }
            var isMetaOnly = keys.every(function (k) { return METADATA_KEYS.has(k.toLowerCase()); });
            if (isMetaOnly) continue;

            // Reject hallucinated metadata words like word: "title" with def: "educational database" or instruction phrases
            var rawWord = String(parsedObj.word || parsedObj.term || parsedObj.concept || parsedObj.label || parsedObj.name || '').trim().toLowerCase();
            if (METADATA_KEYS.has(rawWord) || rawWord.length > 35 || rawWord.split(/\s+/).length > 4 || /example\s*sentence|illustrat|translation|equivalent/i.test(rawWord)) {
              continue;
            }

            var primaryVal = String(parsedObj.word || parsedObj.term || parsedObj.concept || parsedObj.label || parsedObj.name || parsedObj.id || parsedObj.code || parsedObj.quote || parsedObj.sentence || parsedObj.rule || JSON.stringify(parsedObj)).trim();
            var primaryLower = primaryVal.toLowerCase();
            if (primaryVal && !seenKeys.has(primaryLower)) {
              seenKeys.add(primaryLower);
              recoveredList.push(parsedObj);
            } else if (!primaryVal) {
              recoveredList.push(parsedObj);
            }
          }
        } catch (_) {}
      }
    }
    if (recoveredList.length > 0) {
      return recoveredList;
    }

    // 3c. Direct Regex scan for word keys and array lists in malformed JSON
    var wordRegex = /"(?:word|words|substitute|substitutes|term|concept|label|name)"\s*:\s*(?:\[([^\]]+)\]|"([^"]+)")/gi;
    var wMatch;
    while ((wMatch = wordRegex.exec(cleaned)) !== null) {
      if (wMatch[2]) {
        var foundWord = wMatch[2].trim();
        var lowerWord = foundWord.toLowerCase();
        if (foundWord.length >= 2 && foundWord.length <= 35 && foundWord.split(/\s+/).length <= 4 && !seenKeys.has(lowerWord) && !METADATA_KEYS.has(lowerWord)) {
          if (!/example\s*sentence|illustrat|translation|equivalent/i.test(foundWord)) {
            seenKeys.add(lowerWord);
            recoveredList.push({
              word: foundWord,
              relation: 'related',
              pos: 'noun',
              def: ''
            });
          }
        }
      } else if (wMatch[1]) {
        var innerArr = wMatch[1];
        var innerRegex = /"([^"]+)"/g;
        var inMatch;
        while ((inMatch = innerRegex.exec(innerArr)) !== null) {
          var strItem = inMatch[1].trim();
          var lowerItem = strItem.toLowerCase();
          if (strItem.length >= 2 && strItem.length <= 35 && strItem.split(/\s+/).length <= 4 && !seenKeys.has(lowerItem) && !METADATA_KEYS.has(lowerItem)) {
            if (!/example\s*sentence|illustrat|translation|equivalent/i.test(strItem)) {
              seenKeys.add(lowerItem);
              recoveredList.push({
                word: strItem,
                relation: 'related',
                pos: 'noun',
                def: ''
              });
            }
          }
        }
      }
    }
    if (recoveredList.length > 0) {
      return recoveredList;
    }

    console.warn('[SlmService] Failed to extract JSON from raw SLM output:\n', rawText);
    return null;
  }

  /**
   * Generate structured JSON from the SLM with automatic parsing and repair
   */
  async function generateJson(options) {
    options = options || {};
    var sys = (options.systemPrompt || 'You are a helpful educational AI assistant.') +
      '\nIMPORTANT: Respond ONLY with valid JSON. Do not include markdown explanations or prose outside the JSON.';

    var prefix = options.assistantPrefix !== undefined
      ? options.assistantPrefix
      : (options.expectObject ? '{' : '[');

    var res = await generateText({
      modelId: options.modelId,
      systemPrompt: sys,
      userPrompt: options.userPrompt || options.prompt || '',
      messages: options.messages || null,
      maxNewTokens: options.maxNewTokens || 512,
      temperature: typeof options.temperature === 'number' ? options.temperature : 0.2,
      doSample: options.doSample !== undefined ? options.doSample : false,
      topK: options.topK,
      repetitionPenalty: options.repetitionPenalty,
      stopOnJsonComplete: options.stopOnJsonComplete !== false,
      stopSequences: options.stopSequences || null,
      jsonSchema: options.jsonSchema || null,
      enableThinking: Boolean(options.enableThinking),
      onToken: options.onToken,
      signal: options.signal,
      assistantPrefix: prefix,
      promptDownloadIfMissing: options.promptDownloadIfMissing
    });

    if (!res || !res.ok) {
      return {
        ok: false,
        aborted: Boolean(res && res.aborted),
        rawText: (res && res.text) || '',
        error: (res && res.error) || 'Generation failed'
      };
    }

    var parsed = extractJsonFromText(res.text);
    if (!parsed) {
      return {
        ok: false,
        rawText: res.text,
        error: 'Failed to parse JSON from SLM response'
      };
    }

    return {
      ok: true,
      data: parsed,
      rawText: res.text,
      modelId: res.modelId
    };
  }

  function abort(requestId) {
    if (_useElectronHost() && typeof global.Desktop.slmHostAbort === 'function') {
      if (requestId) {
        global.Desktop.slmHostAbort(requestId);
      } else {
        Object.keys(pendingRequests).forEach(function (id) {
          global.Desktop.slmHostAbort(id);
        });
      }
      return;
    }
    if (!worker) return;
    if (requestId) {
      worker.postMessage({ type: 'abort', requestId: requestId });
    } else {
      Object.keys(pendingRequests).forEach(function (id) {
        worker.postMessage({ type: 'abort', requestId: id });
      });
    }
  }

  function dispose() {
    if (_useElectronHost()) {
      initWorker().postMessage({ type: 'dispose' });
      return;
    }
    if (worker) {
      worker.postMessage({ type: 'dispose' });
    }
  }

  function onStatusChange(listener) {
    if (typeof listener !== 'function') return function () {};
    statusListeners.push(listener);
    return function () {
      var idx = statusListeners.indexOf(listener);
      if (idx !== -1) statusListeners.splice(idx, 1);
    };
  }

  if (typeof global.addEventListener === 'function') {
    global.addEventListener('beforeunload', function () {
      if (worker) {
        try {
          worker.terminate();
        } catch (_) {}
        worker = null;
      }
    });
  }

  async function getStatus() {
    var info = await listAvailableModels();
    var activeId = (info && (info.activeModel || info.activeModelId)) || activeModelId;
    var models = ((info && info.models) || []).map(function (m) {
      var inst = Boolean(m.isInstalled || m.installed);
      return Object.assign({}, m, {
        isInstalled: inst,
        installed: inst
      });
    });
    return {
      ok: Boolean(info && info.ok !== false),
      activeModel: activeId,
      activeModelId: activeId,
      isReady: isModelReady,
      models: models
    };
  }

  function getTeacherPresets() {
    return [
      {
        id: 'rubric',
        label: _t('slmPresetRubric', 'Grading Rubric'),
        prompt: 'Create a 4-level analytic grading rubric (Emerging, Developing, Proficient, Exemplary) with clear criteria for: '
      },
      {
        id: 'differentiation',
        label: _t('slmPresetDiff', 'Differentiated Reading'),
        prompt: 'Adapt the following topic into three scaffolded reading levels (Support, Core, Extension) with key vocabulary: '
      },
      {
        id: 'oral',
        label: _t('slmPresetOral', 'Oral Exam Prompts'),
        prompt: 'Generate 5 progressive oral exam questions (warm-up, comprehension, analysis, real-world transfer) for: '
      },
      {
        id: 'quiz',
        label: _t('slmPresetQuiz', 'Quick Formative Quiz'),
        prompt: 'Write 6 formative check-for-understanding questions with answer key and common misconceptions for: '
      },
      {
        id: 'feedback',
        label: _t('slmPresetFeedback', 'Constructive Feedback'),
        prompt: 'Draft concise, actionable student feedback (strengths, next step, encouragement) for: '
      }
    ];
  }

  function mountStatusBanner(containerEl) {
    if (!containerEl) return function () {};
    containerEl.style.display = 'flex';
    containerEl.style.alignItems = 'center';
    containerEl.style.gap = '8px';
    containerEl.style.padding = '7px 10px';
    containerEl.style.marginBottom = '8px';
    containerEl.style.border = '2px solid #333333';
    containerEl.style.borderRadius = '6px';
    containerEl.style.background = '#fafaf7';
    containerEl.style.fontSize = '0.78rem';
    containerEl.style.fontWeight = '700';

    var dot = document.createElement('span');
    dot.style.cssText = 'width:10px;height:10px;border-radius:50%;border:1.5px solid #333333;flex-shrink:0;';
    var txt = document.createElement('span');
    txt.style.flex = '1';
    containerEl.innerHTML = '';
    containerEl.appendChild(dot);
    containerEl.appendChild(txt);

    function paint(st) {
      var state = (st && st.state) || (isModelReady ? 'ready' : 'idle');
      if (state === 'ready') {
        dot.style.background = '#6abf8e';
        txt.textContent = _t('slmStatusReady', 'Local AI ready') + (activeModelId ? ' (' + activeModelId + ')' : '');
      } else if (state === 'loading') {
        dot.style.background = '#e2c96e';
        var pct = (st && typeof st.progress === 'number') ? ' ' + Math.round(st.progress) + '%' : '';
        txt.textContent = _t('slmStatusLoading', 'Loading local AI model...') + pct;
      } else if (state === 'error') {
        dot.style.background = '#c96b6b';
        txt.textContent = _t('slmStatusError', 'Local AI unavailable or out of memory. Try switching to Fast (0.5B) in General Config.');
      } else {
        dot.style.background = '#94a3b8';
        txt.textContent = _t('slmStatusIdle', 'Local AI model not loaded yet (loads automatically on first generation).');
      }
    }

    paint({ state: isModelReady ? 'ready' : 'idle' });
    return onStatusChange(paint);
  }

  var _warmUpPromises = {}; // modelId -> Promise

  function _createModelReadyWaiter(targetId, timeoutMs, force) {
    var settled = false;
    var unsub = null;
    var timer = null;
    var resolveFn = null;

    function cleanup() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (typeof unsub === 'function') {
        unsub();
        unsub = null;
      }
    }

    var promise = new Promise(function (resolve) {
      resolveFn = resolve;
      if (!force && _isModelReadyById(targetId)) {
        settled = true;
        return resolve({ ok: true, modelId: targetId || activeModelId });
      }
      timer = setTimeout(function () {
        if (settled) return;
        settled = true;
        cleanup();
        var okNow = _isModelReadyById(targetId);
        resolve({ ok: okNow, modelId: targetId || activeModelId, error: okNow ? '' : 'Model warmup timed out' });
      }, timeoutMs || 120000);
      unsub = onStatusChange(function (st) {
        if (settled || !st) return;
        if (st.state === 'ready' && (!targetId || !st.modelId || st.modelId === targetId)) {
          settled = true;
          cleanup();
          resolve({ ok: true, modelId: st.modelId || targetId || activeModelId });
        } else if (st.state === 'error' && (!targetId || !st.modelId || st.modelId === targetId)) {
          settled = true;
          cleanup();
          resolve({ ok: false, error: st.error || 'Model failed to load' });
        }
      });
    });

    return {
      promise: promise,
      cancel: function () {
        if (settled) return;
        settled = true;
        cleanup();
        if (resolveFn) resolveFn({ ok: false, aborted: true, error: 'Cancelled' });
      }
    };
  }

  function _waitForModelReadyEvent(targetId, timeoutMs) {
    return _createModelReadyWaiter(targetId, timeoutMs).promise;
  }

  async function warmUp(modelId, options) {
    options = options || {};
    var force = Boolean(options.force);
    var reqId = modelId || activeModelId || '';
    if (!force && _isModelReadyById(reqId) && !options.unloadOthers) {
      return { ok: true, modelId: reqId || activeModelId };
    }
    var promiseKey = reqId || '__default__';
    if (!force && _warmUpPromises[promiseKey]) {
      return _warmUpPromises[promiseKey];
    }
    var p = (async function () {
      try {
        var ready = await ensureReady({ promptDownloadIfMissing: false });
        if (!ready || !ready.ok) {
          return { ok: false, error: (ready && ready.error) || 'No AI model installed' };
        }
        var targetId = modelId || ready.modelId || activeModelId;
        if (force) {
          _clearLocalReadyState(targetId);
        }
        if (!modelMetaMap[targetId]) {
          try { await listAvailableModels(); } catch (_) {}
        }

        var unloadOthers = Boolean(options.unloadOthers);
        if (!unloadOthers) {
          var choice = await _checkConcurrentModelPrompt(targetId, options);
          var choiceAction = (choice && typeof choice === 'object') ? choice.action : choice;
          var chosenActiveId = (choice && typeof choice === 'object' && choice.modelId) ? choice.modelId : '';
          if (choiceAction === 'cancel') {
            return { ok: false, aborted: true, error: 'Cancelled by user' };
          }
          if (choiceAction === 'use-active') {
            var useId = chosenActiveId || _pickActiveRunningModelId(targetId);
            if (useId) {
              if (_isModelReadyById(useId)) {
                return { ok: true, modelId: useId, usedActiveModel: true };
              }
              var activeWaiter = _createModelReadyWaiter(useId, 120000, false);
              var activeReadyRes = await activeWaiter.promise;
              if (activeReadyRes && activeReadyRes.ok) {
                return { ok: true, modelId: useId, usedActiveModel: true };
              }
              return activeReadyRes || { ok: false, error: 'Active model failed to become ready' };
            }
          }
          if (choiceAction === 'replace') {
            unloadOthers = true;
          }
        }

        if (_useElectronHost() && typeof global.Desktop.slmHostWarmUp === 'function') {
          _ensureElectronHostSync();
          var readyWaiter = _createModelReadyWaiter(targetId, 120000, force);
          var hostRes = await global.Desktop.slmHostWarmUp({
            modelId: targetId,
            basePath: activeModelBasePath,
            modelMeta: modelMetaMap[targetId] || null,
            unloadOthers: unloadOthers
          });
          if (!hostRes || hostRes.ok === false) {
            readyWaiter.cancel();
            return { ok: false, error: (hostRes && hostRes.error) || 'Failed to warm up model' };
          }
          if (Array.isArray(hostRes.loadedModels)) {
            _syncLoadedModels(hostRes.loadedModels);
          }
          if (hostRes.alreadyReady && !hostRes.alreadyLoading) {
            readyWaiter.cancel();
            if (targetId === activeModelId) {
              isModelReady = true;
              isModelLoading = false;
            }
            _notifyStatus({ state: 'ready', modelId: targetId });
            return { ok: true, modelId: targetId };
          }
          if (hostRes.alreadyLoading || !_isModelReadyById(targetId) || force) {
            return await readyWaiter.promise;
          }
          readyWaiter.cancel();
          return { ok: true, modelId: targetId };
        }
        var w = initWorker();
        if (!w) return { ok: false, error: 'Could not initialize SLM Web Worker' };
        var workerWait = _createModelReadyWaiter(targetId, 120000, force).promise;
        w.postMessage({
          type: 'init',
          modelId: targetId,
          basePath: activeModelBasePath,
          modelMeta: modelMetaMap[targetId] || null
        });
        return await workerWait;
      } catch (err) {
        return { ok: false, error: (err && err.message) ? err.message : String(err || 'Warmup failed') };
      }
    })();
    _warmUpPromises[promiseKey] = p;
    p.then(function () {
      if (_warmUpPromises[promiseKey] === p) {
        delete _warmUpPromises[promiseKey];
      }
    });
    return p;
  }

  var DEFAULT_PROMPT_PILLS = [
    { id: 'pill-no-md', label: 'No markdown', text: 'Use plain text only with no markdown formatting.' },
    { id: 'pill-comma', label: 'Comma-separated', text: 'Output as a comma-separated list only.' },
    { id: 'pill-bullets', label: 'Bullet list', text: 'Format the answer as concise bullet points.' },
    { id: 'pill-b1', label: 'Simple English', text: 'Use clear, simple CEFR B1-level language.' }
  ];

  function _normalizeStudioConfig(raw) {
    var cfg = (raw && typeof raw === 'object') ? raw : {};
    var pills = Array.isArray(cfg.promptPills)
      ? cfg.promptPills.filter(function (p) { return p && typeof p.label === 'string' && typeof p.text === 'string'; }).map(function (p, i) {
          return { id: String(p.id || ('pill-' + i)), label: p.label, text: p.text };
        })
      : DEFAULT_PROMPT_PILLS.map(function (p) { return Object.assign({}, p); });
    var presetGroups = Array.isArray(cfg.presetGroups)
      ? cfg.presetGroups.filter(function (g) { return g && typeof g.id === 'string' && typeof g.name === 'string' && g.name.trim(); }).map(function (g) {
          return {
            id: String(g.id),
            name: g.name.trim(),
            commonPrompt: typeof g.commonPrompt === 'string' ? g.commonPrompt.trim() : '',
            collapsed: Boolean(g.collapsed)
          };
        })
      : [];
    return {
      systemPrompt: typeof cfg.systemPrompt === 'string' ? cfg.systemPrompt : '',
      systemPrompts: Array.isArray(cfg.systemPrompts) ? cfg.systemPrompts : [],
      activeSystemPromptId: typeof cfg.activeSystemPromptId === 'string' ? cfg.activeSystemPromptId : '',
      toolActiveSystemPromptIds: (cfg.toolActiveSystemPromptIds && typeof cfg.toolActiveSystemPromptIds === 'object') ? cfg.toolActiveSystemPromptIds : {},
      variationMode: (cfg.variationMode === 'focused' || cfg.variationMode === 'balanced' || cfg.variationMode === 'creative') ? cfg.variationMode : 'balanced',
      enableThinking: Boolean(cfg.enableThinking),
      customPresets: Array.isArray(cfg.customPresets) ? cfg.customPresets : [],
      presetGroups: presetGroups,
      promptPills: pills,
      toolOverrides: (cfg.toolOverrides && typeof cfg.toolOverrides === 'object') ? cfg.toolOverrides : {},
      history: Array.isArray(cfg.history) ? cfg.history : []
    };
  }

  var _studioConfigReadOnly = false;

  async function getStudioConfig(forceRefresh) {
    if (studioConfigCache && !forceRefresh) {
      return studioConfigCache;
    }
    if (global.Desktop && typeof global.Desktop.slmGetStudioConfig === 'function') {
      try {
        var res = await global.Desktop.slmGetStudioConfig();
        if (res && res.ok) {
          _studioConfigReadOnly = false;
          studioConfigCache = _normalizeStudioConfig(res.config);
          return studioConfigCache;
        }
        if (res && res.ok === false) {
          _studioConfigReadOnly = true;
          console.warn('[SlmService] Failed to read ai-studio-config.json; refusing overwrites:', res.error || 'unknown error');
          if (studioConfigCache) return studioConfigCache;
        }
      } catch (err) {
        _studioConfigReadOnly = true;
        console.warn('[SlmService] Error reading ai-studio-config.json; refusing overwrites:', (err && err.message) || err);
        if (studioConfigCache) return studioConfigCache;
      }
    }
    try {
      var localRaw = localStorage.getItem('cmt-ai-studio-config');
      studioConfigCache = _normalizeStudioConfig(localRaw ? JSON.parse(localRaw) : {});
    } catch (_) {
      studioConfigCache = _normalizeStudioConfig({});
    }
    return studioConfigCache;
  }

  async function saveStudioConfig(nextConfig) {
    if (_studioConfigReadOnly) {
      console.warn('[SlmService] Skipping saveStudioConfig because ai-studio-config.json could not be read cleanly.');
      return studioConfigCache || _normalizeStudioConfig(nextConfig);
    }
    var normalized = _normalizeStudioConfig(nextConfig);
    studioConfigCache = normalized;
    try { localStorage.setItem('cmt-ai-studio-config', JSON.stringify(normalized)); } catch (_) {}
    if (global.Desktop && typeof global.Desktop.slmSaveStudioConfig === 'function') {
      try {
        var res = await global.Desktop.slmSaveStudioConfig(normalized);
        if (res && res.ok && res.config) {
          studioConfigCache = _normalizeStudioConfig(res.config);
        }
      } catch (_) {}
    } else {
      for (var i = 0; i < studioConfigListeners.length; i++) {
        try { studioConfigListeners[i](studioConfigCache); } catch (_) {}
      }
    }
    return studioConfigCache;
  }

  function onStudioConfigChange(listener) {
    if (typeof listener !== 'function') return function () {};
    studioConfigListeners.push(listener);
    return function () {
      var idx = studioConfigListeners.indexOf(listener);
      if (idx !== -1) studioConfigListeners.splice(idx, 1);
    };
  }

  function resolveSystemPrompt(toolId, configOverride) {
    var cfg = _normalizeStudioConfig(configOverride || studioConfigCache || {});
    var findById = function (id) {
      if (!id) return null;
      return cfg.systemPrompts.find(function (sp) { return sp && sp.id === id; }) || null;
    };
    if (toolId && cfg.toolActiveSystemPromptIds && cfg.toolActiveSystemPromptIds[toolId]) {
      var toolProfile = findById(cfg.toolActiveSystemPromptIds[toolId]);
      if (toolProfile && typeof toolProfile.prompt === 'string') return toolProfile.prompt.trim();
    }
    if (toolId && cfg.toolOverrides && cfg.toolOverrides[toolId] && typeof cfg.toolOverrides[toolId].systemPrompt === 'string') {
      var toolSys = cfg.toolOverrides[toolId].systemPrompt.trim();
      if (toolSys) return toolSys;
    }
    if (cfg.activeSystemPromptId) {
      var globalProfile = findById(cfg.activeSystemPromptId);
      if (globalProfile && typeof globalProfile.prompt === 'string') return globalProfile.prompt.trim();
    }
    return String(cfg.systemPrompt || '').trim();
  }

  function composePresetPrompt(preset, groups) {
    if (!preset) return '';
    var own = String(preset.prompt || '').trim();
    var groupId = preset.groupId || '';
    if (!groupId || !Array.isArray(groups)) return own;
    var grp = groups.find(function (g) { return g && g.id === groupId; });
    var common = grp && typeof grp.commonPrompt === 'string' ? grp.commonPrompt.trim() : '';
    if (!common) return own;
    return own ? (common + '\n\n' + own) : common;
  }

  function resolveGenerationProfile(options) {
    var opts = options || {};
    var isLong = opts.answerLength === 'long';
    var enableThinking = Boolean(opts.enableThinking);
    var limitWords = Math.max(0, Number(opts.limitWords) || 0);
    var unlimitedWords = Boolean(opts.unlimitedWords) && limitWords <= 0;
    var mode = opts.variationMode || 'balanced';

    var sampling;
    if (mode === 'focused') {
      sampling = { temperature: 0.1, doSample: false, topK: 20 };
    } else if (mode === 'creative') {
      sampling = { temperature: isLong ? 0.8 : 0.7, doSample: true, topK: 50 };
    } else {
      sampling = { temperature: isLong ? 0.55 : 0.4, doSample: true, topK: 40 };
    }

    var maxTokens = isLong
      ? (enableThinking ? 1024 : 680)
      : (enableThinking ? 512 : 240);

    // Detect explicit word count requested inside the user prompt (EN/FR/DE/IT)
    // so the hidden Brief system hint does not contradict it and token budget fits.
    var promptWordTarget = 0;
    if (opts.userPrompt) {
      var wm = String(opts.userPrompt).match(/\b(\d{1,4})\s*(?:words?|mots?|w[öo]rter|worte?|parole|parola)\b/i);
      if (wm) {
        var parsedTarget = parseInt(wm[1], 10);
        if (parsedTarget >= 5 && parsedTarget <= 2000) promptWordTarget = parsedTarget;
      }
    }

    if (unlimitedWords) {
      maxTokens = 4096 + (enableThinking ? 256 : 0);
    } else if (limitWords > 0) {
      maxTokens = Math.max(80, Math.ceil(limitWords * 2.4) + 40) + (enableThinking ? 256 : 0);
    } else if (promptWordTarget > 0) {
      var targetTokens = Math.max(120, Math.ceil(promptWordTarget * 2.4) + 60) + (enableThinking ? 256 : 0);
      if (targetTokens > maxTokens) maxTokens = targetTokens;
    }

    var sysPrompt = String(opts.baseSystemPrompt || '').trim();
    if (unlimitedWords) {
      // User explicitly requested unlimited length; do not inject length hints.
    } else if (limitWords > 0) {
      if (sysPrompt.indexOf(limitWords + ' words') === -1) {
        sysPrompt = (sysPrompt ? sysPrompt + ' ' : '') +
          'Keep your response under ' + limitWords + ' words.';
      }
    } else if (promptWordTarget > 0) {
      // User already specified a word count in the prompt; don't inject the conflicting Brief hint.
    } else if (!isLong && !opts.skipLengthHint) {
      if (sysPrompt.indexOf('under ~85 words') === -1) {
        sysPrompt = (sysPrompt ? sysPrompt + ' ' : '') +
          'Be concise (2-4 short sentences, under ~85 words).';
      }
    }
    if (enableThinking && !isLong && !unlimitedWords && !promptWordTarget && sysPrompt.indexOf('reasoning very brief') === -1) {
      sysPrompt = (sysPrompt ? sysPrompt + ' ' : '') + 'Keep your reasoning very brief.';
    }

    return {
      maxNewTokens: maxTokens,
      temperature: sampling.temperature,
      doSample: sampling.doSample,
      topK: sampling.topK,
      systemPrompt: sysPrompt
    };
  }

  function trimToCompleteSentence(rawText, maxTokens, tokenCount) {
    var text = String(rawText || '').trim();
    if (!text) return { text: text, truncated: false };
    var hitCeiling = Boolean(maxTokens && tokenCount && tokenCount >= maxTokens);
    if (!hitCeiling) return { text: text, truncated: false };
    // Already ends cleanly (punctuation, quote/paren after punctuation, or closed code fence)
    if (/[.!?…]["')\]]*$/.test(text) || /```\s*$/.test(text)) {
      return { text: text, truncated: false };
    }
    // Find last sentence boundary retaining >= 55% of text
    var minIdx = Math.floor(text.length * 0.55);
    var bestEnd = -1;
    var re = /[.!?…]["')\]]*(?=\s|$)/g;
    var m;
    while ((m = re.exec(text)) !== null) {
      var endPos = m.index + m[0].length;
      if (endPos >= minIdx) bestEnd = endPos;
    }
    if (bestEnd > 0) {
      return { text: text.slice(0, bestEnd).trim(), truncated: true };
    }
    return { text: text, truncated: true };
  }

  var KNOWN_MODEL_PARAMS_B = {
    'slm-ultra': 0.36,
    'slm-gemma3-270m': 0.27,
    'slm-fast': 0.5,
    'slm-qwen3-0.6b': 0.6,
    'slm-gemma3-1b': 1.0,
    'slm-balanced': 1.5,
    'slm-qwen3-1.7b': 1.7,
    'slm-smollm2-1.7b': 1.7,
    'slm-deep': 1.8,
    'slm-gguf-qwen25-1.5b': 1.5,
    'slm-gguf-qwen25-3b': 3.0,
    'slm-gguf-qwen3-4b': 4.0,
    'slm-gguf-gemma3-4b': 4.0,
    'slm-gguf-llama32-3b': 3.0,
    'slm-gguf-eurollm-1.7b': 1.7
  };

  /**
   * Parse parameter count in billions (e.g. "1.5B" -> 1.5, "360M" -> 0.36) from a model ID or name.
   */
  function parseParamsBillions(raw) {
    if (!raw || typeof raw !== 'string') return null;
    if (Object.prototype.hasOwnProperty.call(KNOWN_MODEL_PARAMS_B, raw)) {
      return KNOWN_MODEL_PARAMS_B[raw];
    }
    var bMatch = raw.match(/(?:^|[^0-9a-zA-Z])(\d+(?:\.\d+)?)\s*b(?=$|[^0-9a-zA-Z])/i);
    if (bMatch) {
      var valB = parseFloat(bMatch[1]);
      if (!isNaN(valB) && valB > 0 && valB < 1000) return valB;
    }
    var mMatch = raw.match(/(?:^|[^0-9a-zA-Z])(\d+(?:\.\d+)?)\s*m(?=$|[^0-9a-zA-Z])/i);
    if (mMatch) {
      var valM = parseFloat(mMatch[1]);
      if (!isNaN(valM) && valM > 0 && valM < 10000) return Math.round((valM / 1000) * 1000) / 1000;
    }
    return null;
  }

  function getModelInfo(modelId) {
    var id = modelId || activeModelId || '';
    if (!id) return null;
    var meta = modelMetaMap[id] || null;
    var paramsB = (meta && typeof meta.paramsB === 'number')
      ? meta.paramsB
      : (Object.prototype.hasOwnProperty.call(KNOWN_MODEL_PARAMS_B, id)
        ? KNOWN_MODEL_PARAMS_B[id]
        : parseParamsBillions((meta && meta.name) ? meta.name : id));
    return {
      id: id,
      name: (meta && meta.name) ? meta.name : id,
      tier: (meta && meta.tier) ? meta.tier : '',
      paramsB: paramsB,
      backend: (meta && meta.backend) ? meta.backend : 'onnx'
    };
  }

  function _roundSpeed1(val) {
    return Math.round(val * 10) / 10;
  }

  function _notifySpeedStats(stats) {
    for (var i = 0; i < speedStatsListeners.length; i++) {
      try { speedStatsListeners[i](stats); } catch (_) {}
    }
  }

  function _readLocalSpeedStats() {
    var empty = { version: 1, maxSamples: SPEED_STATS_MAX_SAMPLES, minTokens: SPEED_STATS_MIN_TOKENS, models: {} };
    try {
      var raw = localStorage.getItem(SPEED_STATS_STORAGE_KEY);
      if (!raw) return empty;
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed.models && typeof parsed.models === 'object') {
        return {
          version: 1,
          maxSamples: SPEED_STATS_MAX_SAMPLES,
          minTokens: SPEED_STATS_MIN_TOKENS,
          models: parsed.models
        };
      }
    } catch (_) {}
    return empty;
  }

  function _computeLocalSummary(samples, updatedAt) {
    var clean = Array.isArray(samples)
      ? samples.map(Number).filter(function (v) { return isFinite(v) && v > 0; }).slice(-SPEED_STATS_MAX_SAMPLES)
      : [];
    if (clean.length === 0) return null;
    var sum = 0;
    var min = clean[0];
    var max = clean[0];
    for (var i = 0; i < clean.length; i++) {
      sum += clean[i];
      if (clean[i] < min) min = clean[i];
      if (clean[i] > max) max = clean[i];
    }
    return {
      samples: clean,
      avg: _roundSpeed1(sum / clean.length),
      min: _roundSpeed1(min),
      max: _roundSpeed1(max),
      last: _roundSpeed1(clean[clean.length - 1]),
      count: clean.length,
      updatedAt: updatedAt || Date.now()
    };
  }

  function _recordLocalSpeedSample(modelId, tokenCount, tokensPerSec) {
    var id = String(modelId || '').trim();
    var count = Number(tokenCount) || 0;
    var speed = Number(tokensPerSec) || 0;
    if (!id || count < SPEED_STATS_MIN_TOKENS || !isFinite(speed) || speed <= 0) return null;
    var stats = _readLocalSpeedStats();
    var existing = stats.models[id];
    var nextSamples = existing && Array.isArray(existing.samples) ? existing.samples.slice() : [];
    nextSamples.push(_roundSpeed1(speed));
    var summary = _computeLocalSummary(nextSamples, Date.now());
    if (!summary) return null;
    stats.models[id] = summary;
    try { localStorage.setItem(SPEED_STATS_STORAGE_KEY, JSON.stringify(stats)); } catch (_) {}
    speedStatsCache = stats;
    _notifySpeedStats(stats);
    return stats;
  }

  async function getSpeedStats() {
    if (_useElectronHost() && typeof global.Desktop.slmGetSpeedStats === 'function') {
      try {
        var res = await global.Desktop.slmGetSpeedStats();
        if (res && res.ok && res.stats) {
          speedStatsCache = res.stats;
          return res.stats;
        }
      } catch (_) {}
    }
    var local = _readLocalSpeedStats();
    speedStatsCache = local;
    return local;
  }

  async function resetSpeedStats(modelId) {
    var id = String(modelId || '').trim();
    if (_useElectronHost() && typeof global.Desktop.slmResetSpeedStats === 'function') {
      try {
        var res = await global.Desktop.slmResetSpeedStats(id);
        if (res && res.ok && res.stats) {
          speedStatsCache = res.stats;
          return res.stats;
        }
      } catch (_) {}
    }
    var local = _readLocalSpeedStats();
    if (id) {
      delete local.models[id];
    } else {
      local.models = {};
    }
    try { localStorage.setItem(SPEED_STATS_STORAGE_KEY, JSON.stringify(local)); } catch (_) {}
    speedStatsCache = local;
    _notifySpeedStats(local);
    return local;
  }

  function onSpeedStatsChange(cb) {
    if (typeof cb !== 'function') return function () {};
    speedStatsListeners.push(cb);
    return function () {
      var idx = speedStatsListeners.indexOf(cb);
      if (idx !== -1) speedStatsListeners.splice(idx, 1);
    };
  }

  function getModelModalities(modelId) {
    var id = modelId || activeModelId;
    var meta = id ? modelMetaMap[id] : null;
    if (!meta) return { vision: false, audio: false, hasMmproj: false };
    var hasMmproj = Boolean(meta.mmprojFile);
    return {
      vision: Boolean(meta.supportsVision),
      audio: Boolean(meta.supportsAudio),
      hasMmproj: hasMmproj,
      mmprojFile: meta.mmprojFile || ''
    };
  }

  global.SlmService = {
    listAvailableModels: listAvailableModels,
    getStatus: getStatus,
    getActiveModel: function () { return activeModelId; },
    getModelInfo: getModelInfo,
    getModelModalities: getModelModalities,
    parseParamsBillions: parseParamsBillions,
    isReady: function (modelId) { return modelId ? _isModelReadyById(modelId) : isModelReady; },
    isLoading: function (modelId) { return modelId ? _isModelLoadingById(modelId) : isModelLoading; },
    getLoadedModels: _getLoadedModels,
    getLoadTiming: function () { return { loadStartedAt: loadStartedAt, lastLoadDurationMs: lastLoadDurationMs }; },
    setActiveModel: setActiveModel,
    downloadModel: downloadModel,
    pauseDownload: pauseDownload,
    resumeDownload: resumeDownload,
    listPausedDownloads: listPausedDownloads,
    discardDownload: discardDownload,
    deleteModel: deleteModel,
    renameModel: renameModel,
    ensureReady: ensureReady,
    warmUp: warmUp,
    generateText: generateText,
    generateStream: generateText,
    generateJson: generateJson,
    extractJsonFromText: extractJsonFromText,
    abort: abort,
    dispose: dispose,
    onStatusChange: onStatusChange,
    onProgress: onStatusChange,
    getTeacherPresets: getTeacherPresets,
    mountStatusBanner: mountStatusBanner,
    getStudioConfig: getStudioConfig,
    saveStudioConfig: saveStudioConfig,
    onStudioConfigChange: onStudioConfigChange,
    getSpeedStats: getSpeedStats,
    resetSpeedStats: resetSpeedStats,
    onSpeedStatsChange: onSpeedStatsChange,
    composePresetPrompt: composePresetPrompt,
    resolveSystemPrompt: resolveSystemPrompt,
    resolveGenerationProfile: resolveGenerationProfile,
    trimToCompleteSentence: trimToCompleteSentence
  };

})(typeof window !== 'undefined' ? window : this);
