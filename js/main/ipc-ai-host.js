// Shared AI Host window broker, multi-model llama.cpp sidecar pool, and AI Studio config IPC handlers
'use strict';

const { createLlamaServerHost, findGgufFileInDir } = require('./llama-server-host');
const { createAiSpeedStatsStore } = require('./ai-speed-stats');

function registerAiHostIpc(ctx) {
  const {
    app,
    BrowserWindow,
    ipcMain,
    fs,
    fsSync,
    path,
    ROOT_DIR,
    getWritableRootDir,
    auditLog
  } = ctx;

  function _logAi(level, source, message, extra) {
    if (typeof auditLog !== 'function') return;
    try {
      auditLog(Object.assign({
        level: level || 'ai',
        source: source || 'ai-host',
        message: String(message || '')
      }, extra || {}));
    } catch (_) {}
  }

  let aiHostWindow = null;
  let aiHostReadyPromise = null;
  let activeBackend = 'onnx'; // 'onnx' | 'llama.cpp' (primary/most-recent backend for compat)
  const requestTargets = new Map(); // requestId -> webContentsId
  const requestModels = new Map(); // requestId -> modelId
  const llamaHosts = new Map(); // modelId -> llamaServerHost instance
  const modelStates = new Map(); // modelId -> per-model status object
  const speedStatsStore = createAiSpeedStatsStore({ fs, fsSync, path, getWritableRootDir });
  let sessionConcurrentChoice = ''; // '' | 'concurrent' | 'replace' (app-session scoped, shared across windows)

  let hostState = {
    isReady: false,
    isLoading: false,
    activeModelId: '',
    activeBackend: 'onnx',
    progress: 0,
    loadStartedAt: 0,
    lastLoadDurationMs: 0,
    gpu: null
  };

  function getOrCreateModelState(modelId, backend) {
    const key = String(modelId || '').trim();
    if (!key) return null;
    let st = modelStates.get(key);
    if (!st) {
      st = {
        modelId: key,
        backend: backend || 'onnx',
        isReady: false,
        isLoading: false,
        progress: 0,
        loadStartedAt: 0,
        lastLoadDurationMs: 0,
        gpu: null,
        activeGenerations: 0
      };
      modelStates.set(key, st);
    } else if (backend) {
      st.backend = backend;
    }
    return st;
  }

  function countActiveGenerationsForModel(modelId) {
    let count = 0;
    for (const [, mId] of requestModels.entries()) {
      if (mId === modelId) count++;
    }
    const lh = llamaHosts.get(modelId);
    if (lh && typeof lh.getState === 'function') {
      const ls = lh.getState();
      if (ls && typeof ls.activeGenerations === 'number') {
        count = Math.max(count, ls.activeGenerations);
      }
    }
    return count;
  }

  function getLoadedModelsList() {
    const list = [];
    for (const [mId, st] of modelStates.entries()) {
      const lh = llamaHosts.get(mId);
      const ls = (lh && typeof lh.getState === 'function') ? lh.getState() : null;
      const isLlama = st.backend === 'llama.cpp';
      const activeGens = countActiveGenerationsForModel(mId);
      const alive = isLlama
        ? Boolean(ls && (ls.running || ls.isLoading))
        : Boolean(st.isReady || st.isLoading || activeGens > 0);
      if (!alive) continue;
      list.push({
        modelId: mId,
        backend: st.backend || 'onnx',
        isReady: isLlama ? Boolean(ls && ls.isReady) : Boolean(st.isReady),
        isLoading: isLlama ? Boolean(ls && ls.isLoading) : Boolean(st.isLoading),
        progress: st.progress || 0,
        loadStartedAt: st.loadStartedAt || 0,
        lastLoadDurationMs: st.lastLoadDurationMs || 0,
        gpu: (ls && ls.gpu) || st.gpu || null,
        activeGenerations: activeGens
      });
    }
    return list;
  }

  function syncPrimaryHostState(preferredModelId) {
    const loaded = getLoadedModelsList();
    let pick = null;
    if (preferredModelId) {
      pick = loaded.find(m => m.modelId === preferredModelId) || null;
    }
    if (!pick && hostState.activeModelId) {
      pick = loaded.find(m => m.modelId === hostState.activeModelId) || null;
    }
    if (!pick && loaded.length > 0) {
      pick = loaded[loaded.length - 1];
    }
    if (pick) {
      activeBackend = pick.backend || activeBackend;
      hostState.activeModelId = pick.modelId;
      hostState.activeBackend = pick.backend || 'onnx';
      hostState.isReady = Boolean(pick.isReady);
      hostState.isLoading = Boolean(pick.isLoading);
      hostState.progress = pick.progress || 0;
      hostState.loadStartedAt = pick.loadStartedAt || 0;
      if (pick.lastLoadDurationMs) hostState.lastLoadDurationMs = pick.lastLoadDurationMs;
      hostState.gpu = pick.gpu || null;
    } else {
      hostState.isReady = false;
      hostState.isLoading = false;
      hostState.progress = 0;
      hostState.loadStartedAt = 0;
      hostState.gpu = null;
    }
  }

  function getOrCreateLlamaHost(modelId) {
    const key = String(modelId || '').trim();
    if (!key) return null;
    let host = llamaHosts.get(key);
    if (!host) {
      host = createLlamaServerHost(ctx);
      llamaHosts.set(key, host);
    }
    return host;
  }

  async function stopLlamaHostForModel(modelId, emitFn) {
    const lh = llamaHosts.get(modelId);
    if (!lh) return;
    try {
      await lh.stopServer(emitFn || null);
    } catch (_) {}
    llamaHosts.delete(modelId);
    modelStates.delete(modelId);
  }

  async function stopAllLlamaHosts(emitFn) {
    const keys = Array.from(llamaHosts.keys());
    await Promise.all(keys.map(k => stopLlamaHostForModel(k, emitFn)));
  }

  async function unloadOtherModels(keepModelId) {
    const loaded = getLoadedModelsList();
    for (const item of loaded) {
      if (item.modelId === keepModelId) continue;
      if (item.backend === 'llama.cpp') {
        await stopLlamaHostForModel(item.modelId, handleHostPayload);
      } else {
        if (aiHostWindow && !aiHostWindow.isDestroyed() && aiHostWindow.webContents && !aiHostWindow.webContents.isDestroyed()) {
          try {
            aiHostWindow.webContents.send('slm:host-command', { type: 'terminate', modelId: item.modelId });
          } catch (_) {}
        }
        modelStates.delete(item.modelId);
      }
      broadcastToToolWindows({
        type: 'disposed',
        modelId: item.modelId,
        backend: item.backend,
        reason: 'replaced',
        loadedModels: getLoadedModelsList()
      });
    }
    syncPrimaryHostState(keepModelId);
  }

  function getStudioConfigPath() {
    return path.join(getWritableRootDir(), 'user', 'ai-studio-config.json');
  }

  function getDefaultStudioConfig() {
    return {
      systemPrompt: '',
      variationMode: 'balanced',
      enableThinking: false,
      customPresets: [],
      presetGroups: [],
      toolOverrides: {},
      history: []
    };
  }

  let _studioConfigWriteChain = Promise.resolve();

  async function readStudioConfig() {
    const cfgPath = getStudioConfigPath();
    if (!fsSync.existsSync(cfgPath)) {
      return { ok: true, config: getDefaultStudioConfig(), exists: false };
    }
    try {
      const raw = await fs.readFile(cfgPath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return { ok: true, config: Object.assign(getDefaultStudioConfig(), parsed), exists: true };
      }
      return { ok: false, error: 'AI Studio config file is not a valid JSON object' };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }

  function writeStudioConfig(nextConfig) {
    const cfgPath = getStudioConfigPath();
    const merged = Object.assign(getDefaultStudioConfig(), nextConfig || {});
    const run = _studioConfigWriteChain.then(async () => {
      await fs.mkdir(path.dirname(cfgPath), { recursive: true });
      const tmpPath = cfgPath + '.tmp-' + process.pid + '-' + Date.now();
      const payload = JSON.stringify(merged, null, 2);
      try {
        await fs.writeFile(tmpPath, payload, 'utf8');
        await fs.rename(tmpPath, cfgPath);
      } catch (err) {
        try { await fs.unlink(tmpPath); } catch (_) {}
        throw err;
      }
      return merged;
    });
    _studioConfigWriteChain = run.catch(() => {});
    return run;
  }

  function isAiHostWindow(win) {
    return Boolean(aiHostWindow && !aiHostWindow.isDestroyed() && win === aiHostWindow);
  }

  function broadcastToToolWindows(payload) {
    const allWins = BrowserWindow.getAllWindows();
    for (let i = 0; i < allWins.length; i++) {
      const w = allWins[i];
      if (!w || w.isDestroyed() || isAiHostWindow(w)) continue;
      if (w.webContents && !w.webContents.isDestroyed()) {
        try {
          w.webContents.send('slm:host-event', payload);
        } catch (_) {}
      }
    }
  }

  function sendToTarget(webContentsId, payload) {
    const allWins = BrowserWindow.getAllWindows();
    for (let i = 0; i < allWins.length; i++) {
      const w = allWins[i];
      if (!w || w.isDestroyed() || !w.webContents || w.webContents.isDestroyed()) continue;
      if (w.webContents.id === webContentsId) {
        try {
          w.webContents.send('slm:host-event', payload);
        } catch (_) {}
        return;
      }
    }
  }

  function ensureAiHostWindow() {
    if (aiHostWindow && !aiHostWindow.isDestroyed() && aiHostReadyPromise) {
      return aiHostReadyPromise;
    }

    aiHostReadyPromise = new Promise((resolve, reject) => {
      const hostWin = new BrowserWindow({
        show: false,
        width: 320,
        height: 240,
        skipTaskbar: true,
        webPreferences: {
          preload: path.join(ROOT_DIR, 'electron-preload.js'),
          contextIsolation: true,
          nodeIntegration: false,
          sandbox: false,
          backgroundThrottling: false
        }
      });

      aiHostWindow = hostWin;
      hostWin._isAiHostWindow = true;
      _logAi('ai', 'ai-host', 'Spawned shared AI Host window (id=' + hostWin.id + ')');

      hostWin.webContents.once('did-finish-load', () => {
        resolve(hostWin);
      });

      hostWin.webContents.once('did-fail-load', (_e, _code, desc) => {
        reject(new Error('AI Host failed to load: ' + (desc || 'unknown error')));
      });

      hostWin.on('closed', () => {
        if (aiHostWindow === hostWin) {
          aiHostWindow = null;
          aiHostReadyPromise = null;
          for (const [mId, st] of modelStates.entries()) {
            if (st.backend !== 'llama.cpp') {
              modelStates.delete(mId);
            }
          }
          syncPrimaryHostState('');
        }
      });

      hostWin.loadFile(path.join(ROOT_DIR, 'pages', 'ai-host.html')).catch(reject);
    });

    return aiHostReadyPromise;
  }

  function destroyAiHostIfOnlyWindow() {
    if (!aiHostWindow || aiHostWindow.isDestroyed()) return;
    const remaining = BrowserWindow.getAllWindows().filter(w => w && !w.isDestroyed() && w !== aiHostWindow);
    if (remaining.length === 0) {
      try {
        aiHostWindow.destroy();
      } catch (_) {}
      aiHostWindow = null;
      aiHostReadyPromise = null;
    }
  }

  if (app && typeof app.on === 'function') {
    app.on('browser-window-created', (_event, win) => {
      if (!win || win._isAiHostWindow) return;
      win.on('closed', () => {
        setTimeout(destroyAiHostIfOnlyWindow, 50);
      });
    });

    app.on('before-quit', () => {
      stopAllLlamaHosts(null).catch(() => {});
      if (aiHostWindow && !aiHostWindow.isDestroyed()) {
        try { aiHostWindow.destroy(); } catch (_) {}
        aiHostWindow = null;
        aiHostReadyPromise = null;
      }
    });
  }

  function resolveBackendForModel(modelId, basePath, modelMeta) {
    if (modelMeta && modelMeta.backend === 'llama.cpp') return 'llama.cpp';
    if (modelMeta && (modelMeta.ggufFile || modelMeta.ggufPath)) return 'llama.cpp';
    if (!modelId) return activeBackend || 'onnx';
    const rootDir = basePath || path.join(getWritableRootDir(), 'user', 'models', 'slm');
    const modelDir = path.join(rootDir, modelId);
    try {
      const metaPath = path.join(modelDir, 'slm-meta.json');
      if (fsSync.existsSync(metaPath)) {
        const meta = JSON.parse(fsSync.readFileSync(metaPath, 'utf8'));
        if (meta && (meta.backend === 'llama.cpp' || meta.ggufFile || meta.ggufPath)) return 'llama.cpp';
      }
    } catch (_) {}
    if (findGgufFileInDir(modelDir, fsSync, path)) return 'llama.cpp';
    return 'onnx';
  }

  async function ensureExclusiveBackend(targetBackend) {
    if (targetBackend === 'llama.cpp') {
      if (aiHostWindow && !aiHostWindow.isDestroyed() && aiHostWindow.webContents && !aiHostWindow.webContents.isDestroyed()) {
        try { aiHostWindow.webContents.send('slm:host-command', { type: 'terminate' }); } catch (_) {}
      }
      activeBackend = 'llama.cpp';
      hostState.activeBackend = 'llama.cpp';
    } else {
      if (llamaHost.isRunning()) {
        await llamaHost.stopServer(null);
      }
      activeBackend = 'onnx';
      hostState.activeBackend = 'onnx';
    }
  }

  async function sendHostCommand(cmd) {
    const modelId = (cmd && cmd.modelId) || hostState.activeModelId || '';
    const targetBackend = resolveBackendForModel(modelId, cmd && cmd.basePath, cmd && cmd.modelMeta);

    if (cmd && cmd.type === 'terminate') {
      if (cmd.modelId) {
        if (targetBackend === 'llama.cpp' || llamaHosts.has(cmd.modelId)) {
          await stopLlamaHostForModel(cmd.modelId, handleHostPayload);
        }
        if (aiHostWindow && !aiHostWindow.isDestroyed() && aiHostWindow.webContents && !aiHostWindow.webContents.isDestroyed()) {
          aiHostWindow.webContents.send('slm:host-command', cmd);
        }
        modelStates.delete(cmd.modelId);
        syncPrimaryHostState('');
      } else {
        await stopAllLlamaHosts(null);
        if (aiHostWindow && !aiHostWindow.isDestroyed() && aiHostWindow.webContents && !aiHostWindow.webContents.isDestroyed()) {
          aiHostWindow.webContents.send('slm:host-command', cmd);
        }
        modelStates.clear();
        syncPrimaryHostState('');
      }
      return { ok: true };
    }

    if (cmd && cmd.type === 'dispose') {
      if (cmd.modelId && llamaHosts.has(cmd.modelId)) {
        await stopLlamaHostForModel(cmd.modelId, handleHostPayload);
        broadcastToToolWindows({
          type: 'disposed',
          modelId: cmd.modelId,
          backend: 'llama.cpp',
          loadedModels: getLoadedModelsList()
        });
        syncPrimaryHostState('');
        return { ok: true };
      }
      if (!cmd.modelId) {
        await stopAllLlamaHosts(handleHostPayload);
        if (aiHostWindow && !aiHostWindow.isDestroyed() && aiHostWindow.webContents && !aiHostWindow.webContents.isDestroyed()) {
          aiHostWindow.webContents.send('slm:host-command', cmd);
        }
        modelStates.clear();
        syncPrimaryHostState('');
        return { ok: true };
      }
    }

    if (cmd && cmd.unloadOthers && modelId) {
      await unloadOtherModels(modelId);
    }

    const modelState = getOrCreateModelState(modelId, targetBackend);
    activeBackend = targetBackend;
    if (modelId) {
      hostState.activeModelId = modelId;
      hostState.activeBackend = targetBackend;
    }

    if (targetBackend === 'llama.cpp') {
      const forceCpu = resolveSlmDevice() === 'cpu';
      const ctxSize = resolveSlmContextSize();
      const lh = getOrCreateLlamaHost(modelId);
      if (!lh) {
        return { ok: false, error: 'Missing modelId for llama.cpp backend' };
      }
      const wrappedEmit = (payload) => {
        if (!payload || !payload.type) return;
        const tagged = Object.assign({}, payload);
        if (!tagged.modelId && modelId) tagged.modelId = modelId;
        if (!tagged.backend) tagged.backend = 'llama.cpp';
        handleHostPayload(tagged);
      };
      if (cmd.type === 'init' || cmd.type === 'switch-model') {
        try {
          if (modelState) {
            modelState.isLoading = true;
            if (!modelState.loadStartedAt) modelState.loadStartedAt = Date.now();
          }
          await lh.ensureServer(modelId, cmd.basePath || '', cmd.modelMeta || null, wrappedEmit, { forceCpu, ctxSize });
          syncPrimaryHostState(modelId);
          return { ok: true };
        } catch (err) {
          if (modelState) {
            modelState.isLoading = false;
            modelState.loadStartedAt = 0;
          }
          syncPrimaryHostState(modelId);
          return { ok: false, error: err && err.message ? err.message : String(err) };
        }
      } else if (cmd.type === 'generate') {
        lh.generate(Object.assign({}, cmd, { forceCpu, ctxSize }), wrappedEmit).catch((err) => {
          wrappedEmit({
            type: 'generate-error',
            requestId: cmd.requestId,
            modelId,
            error: err && err.message ? err.message : String(err)
          });
        });
      } else if (cmd.type === 'abort') {
        lh.abort(cmd.requestId || '');
      }
      return { ok: true };
    }

    const hostWin = await ensureAiHostWindow();
    if (!hostWin || hostWin.isDestroyed() || !hostWin.webContents || hostWin.webContents.isDestroyed()) {
      throw new Error('AI Host window is unavailable');
    }
    const forwardCmd = Object.assign({}, cmd);
    if (forwardCmd.type === 'switch-model' && forwardCmd.keepExisting === undefined) {
      forwardCmd.keepExisting = !forwardCmd.unloadOthers;
    }
    hostWin.webContents.send('slm:host-command', forwardCmd);
    return { ok: true };
  }

  function handleHostPayload(payload) {
    if (!payload || !payload.type) return;

    const pModelId = payload.modelId || hostState.activeModelId || '';
    const pBackend = payload.backend || (pModelId && modelStates.get(pModelId) ? modelStates.get(pModelId).backend : activeBackend) || 'onnx';
    const mState = pModelId ? getOrCreateModelState(pModelId, pBackend) : null;

    if (payload.type === 'model-loading') {
      if (mState) {
        mState.isReady = false;
        mState.isLoading = true;
        if (!mState.loadStartedAt) mState.loadStartedAt = Date.now();
        mState.progress = 0;
        mState.gpu = null;
      }
      syncPrimaryHostState(pModelId);
      _logAi('ai', 'ai-host', `Loading SLM model: ${pModelId || 'unknown'} (${pBackend})`);
      broadcastToToolWindows(Object.assign({}, payload, {
        modelId: pModelId,
        backend: pBackend,
        loadStartedAt: mState ? mState.loadStartedAt : hostState.loadStartedAt,
        loadedModels: getLoadedModelsList()
      }));
    } else if (payload.type === 'model-load-progress') {
      if (mState) {
        mState.isLoading = true;
        mState.progress = payload.progress || 0;
      }
      syncPrimaryHostState(pModelId);
      broadcastToToolWindows(Object.assign({}, payload, {
        modelId: pModelId,
        backend: pBackend,
        loadStartedAt: mState ? mState.loadStartedAt : hostState.loadStartedAt,
        loadedModels: getLoadedModelsList()
      }));
    } else if (payload.type === 'model-ready') {
      let durMs = 0;
      if (mState) {
        mState.isReady = true;
        mState.isLoading = false;
        if (mState.loadStartedAt) {
          mState.lastLoadDurationMs = Math.max(0, Date.now() - mState.loadStartedAt);
          mState.loadStartedAt = 0;
        }
        durMs = mState.lastLoadDurationMs || 0;
        mState.progress = 100;
        mState.gpu = payload.gpu || null;
      }
      syncPrimaryHostState(pModelId);
      _logAi(
        'ai',
        'ai-host',
        `SLM model ready: ${pModelId || 'unknown'} (${pBackend})${durMs ? ` (${durMs}ms)` : ''}`,
        durMs ? { durationMs: durMs } : undefined
      );
      broadcastToToolWindows(Object.assign({}, payload, {
        modelId: pModelId,
        backend: pBackend,
        loadDurationMs: durMs,
        loadedModels: getLoadedModelsList()
      }));
    } else if (payload.type === 'model-error') {
      if (mState) {
        mState.isReady = false;
        mState.isLoading = false;
        mState.loadStartedAt = 0;
        mState.gpu = null;
      }
      syncPrimaryHostState(pModelId);
      _logAi('error', 'ai-host', `SLM model error (${pModelId || 'unknown'}): ${payload.error || 'Unknown error'}`, { payload });
      broadcastToToolWindows(Object.assign({}, payload, {
        modelId: pModelId,
        backend: pBackend,
        loadedModels: getLoadedModelsList()
      }));
    } else if (payload.type === 'disposed') {
      if (pModelId && modelStates.has(pModelId)) {
        const st = modelStates.get(pModelId);
        st.isReady = false;
        st.isLoading = false;
        st.loadStartedAt = 0;
        st.gpu = null;
        if (payload.reason === 'terminated' || payload.reason === 'replaced' || payload.reason === 'memory-purge') {
          modelStates.delete(pModelId);
        }
      }
      syncPrimaryHostState('');
      _logAi('ai', 'ai-host', `SLM worker disposed / unloaded${pModelId ? ` (${pModelId})` : ''}`);
      broadcastToToolWindows(Object.assign({}, payload, {
        modelId: pModelId,
        backend: pBackend,
        loadedModels: getLoadedModelsList()
      }));
    } else if (payload.type === 'worker-log') {
      _logAi('ai', 'slm-worker', payload.message || '');
    } else if (payload.type === 'worker-error') {
      _logAi('error', 'slm-worker', `SLM worker error: ${payload.error || 'Unknown error'}`, { payload });
    } else if (payload.type === 'generate-token' || payload.type === 'generate-progress') {
      const targetId = payload.requestId ? requestTargets.get(payload.requestId) : null;
      if (targetId) sendToTarget(targetId, Object.assign({}, payload, { modelId: pModelId }));
    } else if (
      payload.type === 'generate-result' ||
      payload.type === 'generate-aborted' ||
      payload.type === 'generate-error'
    ) {
      const targetId = payload.requestId ? requestTargets.get(payload.requestId) : null;
      const reqModel = payload.requestId ? (requestModels.get(payload.requestId) || pModelId) : pModelId;
      if (payload.requestId) {
        requestTargets.delete(payload.requestId);
        requestModels.delete(payload.requestId);
      }
      if (payload.type === 'generate-result') {
        _logAi(
          'ai',
          'ai-host',
          `SLM generated ${payload.tokenCount || 0} tokens (${payload.tokensPerSec || 0} tok/s, ${payload.durationMs || 0}ms) [${reqModel || 'unknown'}]`,
          {
            durationMs: typeof payload.durationMs === 'number' ? payload.durationMs : undefined,
            payload: {
              requestId: payload.requestId,
              modelId: reqModel,
              tokenCount: payload.tokenCount || 0,
              tokensPerSec: payload.tokensPerSec || 0
            }
          }
        );
        const updatedStats = speedStatsStore.recordSample(reqModel, payload.tokenCount, payload.tokensPerSec);
        if (updatedStats) {
          broadcastToToolWindows({ type: 'speed-stats-updated', stats: updatedStats, modelId: reqModel });
        }
      } else if (payload.type === 'generate-aborted') {
        _logAi('ai', 'ai-host', `SLM generation aborted (${payload.requestId || 'unknown'})`);
      } else {
        _logAi('error', 'ai-host', `SLM generation error: ${payload.error || 'Unknown error'}`, { payload });
      }
      if (targetId) sendToTarget(targetId, Object.assign({}, payload, { modelId: reqModel }));
    }
  }

  ipcMain.on('slm:host-emit', (_event, payload) => {
    handleHostPayload(payload);
  });

  function buildHostStateSnapshot() {
    const loadedModels = getLoadedModelsList();
    let totalLlamaActive = 0;
    let firstLlamaState = null;
    for (const [, lh] of llamaHosts.entries()) {
      const ls = typeof lh.getState === 'function' ? lh.getState() : null;
      if (!ls) continue;
      if (!firstLlamaState && (ls.running || ls.isLoading)) firstLlamaState = ls;
      if (typeof ls.activeGenerations === 'number') totalLlamaActive += ls.activeGenerations;
    }

    let resolvedBackend = activeBackend;
    let configuredGgufFile = '';
    if (loadedModels.length === 0) {
      const launchInfo = resolveActiveSlmLaunchInfo();
      if (launchInfo && launchInfo.modelId) {
        resolvedBackend = resolveBackendForModel(launchInfo.modelId, launchInfo.basePath, launchInfo.modelMeta);
        if (resolvedBackend === 'llama.cpp') {
          const ggufPath = findGgufFileInDir(path.join(launchInfo.basePath, launchInfo.modelId), fsSync, path);
          configuredGgufFile = (launchInfo.modelMeta && launchInfo.modelMeta.ggufFile) || (ggufPath ? path.basename(ggufPath) : '');
        }
      }
    } else if (firstLlamaState && !configuredGgufFile) {
      configuredGgufFile = firstLlamaState.ggufFile || '';
    }

    const snapshot = Object.assign({
      hostWindowOpen: Boolean(aiHostWindow && !aiHostWindow.isDestroyed()),
      activeRequests: Math.max(requestTargets.size, totalLlamaActive),
      llamaServer: firstLlamaState,
      configuredGgufFile,
      loadedModels,
      sessionConcurrentChoice
    }, hostState, {
      activeBackend: resolvedBackend,
      gpu: (firstLlamaState && firstLlamaState.gpu) || hostState.gpu || null
    });
    if (resolvedBackend === 'llama.cpp' && !firstLlamaState && loadedModels.length === 0) {
      snapshot.isReady = false;
    }
    return snapshot;
  }

  ipcMain.handle('slm:host-get-state', async () => {
    return Object.assign({ ok: true }, buildHostStateSnapshot());
  });

  ipcMain.handle('slm:set-session-concurrent-choice', async (_event, request = {}) => {
    const raw = (request && typeof request.choice === 'string') ? request.choice.trim() : '';
    if (raw === 'concurrent' || raw === 'replace' || raw === 'use-active' || raw === '') {
      sessionConcurrentChoice = raw;
      return { ok: true, choice: sessionConcurrentChoice };
    }
    return { ok: false, error: 'Invalid session concurrent choice' };
  });

  ipcMain.handle('slm:host-warm-up', async (_event, request = {}) => {
    try {
      const reqId = request.modelId || hostState.activeModelId || '';
      const existing = reqId ? modelStates.get(reqId) : null;
      if (existing && (existing.isReady || existing.isLoading) && !request.unloadOthers) {
        return {
          ok: true,
          modelId: reqId,
          alreadyReady: existing.isReady,
          alreadyLoading: existing.isLoading,
          loadedModels: getLoadedModelsList()
        };
      }
      const targetBackend = resolveBackendForModel(reqId, request.basePath || '', request.modelMeta || null);
      const mState = reqId ? getOrCreateModelState(reqId, targetBackend) : null;
      if (mState) {
        mState.isLoading = true;
        if (!mState.loadStartedAt) mState.loadStartedAt = Date.now();
      }
      syncPrimaryHostState(reqId);
      const res = await sendHostCommand({
        type: 'init',
        modelId: reqId,
        basePath: request.basePath || '',
        modelMeta: request.modelMeta || null,
        unloadOthers: Boolean(request.unloadOthers)
      });
      if (res && res.ok === false) {
        if (mState) mState.isLoading = false;
        syncPrimaryHostState('');
        return { ok: false, error: res.error || 'Failed to warm up model' };
      }
      return { ok: true, loadedModels: getLoadedModelsList() };
    } catch (err) {
      syncPrimaryHostState('');
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });

  ipcMain.handle('slm:host-request', async (event, request = {}) => {
    try {
      if (request && request.requestId && event && event.sender) {
        requestTargets.set(request.requestId, event.sender.id);
        if (request.modelId) {
          requestModels.set(request.requestId, request.modelId);
        }
      }
      await sendHostCommand(request);
      return { ok: true };
    } catch (err) {
      if (request && request.requestId) {
        requestTargets.delete(request.requestId);
        requestModels.delete(request.requestId);
      }
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });

  ipcMain.handle('slm:host-abort', async (event, request = {}) => {
    try {
      const reqId = request.requestId || '';
      if (reqId) {
        const mId = requestModels.get(reqId) || '';
        const lh = mId ? llamaHosts.get(mId) : null;
        if (lh) {
          lh.abort(reqId);
        } else {
          for (const [, h] of llamaHosts.entries()) {
            h.abort(reqId);
          }
          if (aiHostWindow && !aiHostWindow.isDestroyed() && aiHostWindow.webContents && !aiHostWindow.webContents.isDestroyed()) {
            aiHostWindow.webContents.send('slm:host-command', {
              type: 'abort',
              requestId: reqId,
              modelId: mId
            });
          }
        }
      } else {
        // Scope blank abort to the calling window so stopping one tool does not kill another tool's generation.
        const senderId = (event && event.sender) ? event.sender.id : 0;
        const senderReqIds = [];
        for (const [rId, wId] of requestTargets.entries()) {
          if (!senderId || wId === senderId) senderReqIds.push(rId);
        }
        for (const rId of senderReqIds) {
          const mId = requestModels.get(rId) || '';
          const lh = mId ? llamaHosts.get(mId) : null;
          if (lh) {
            lh.abort(rId);
          } else {
            for (const [, h] of llamaHosts.entries()) {
              h.abort(rId);
            }
            if (aiHostWindow && !aiHostWindow.isDestroyed() && aiHostWindow.webContents && !aiHostWindow.webContents.isDestroyed()) {
              aiHostWindow.webContents.send('slm:host-command', {
                type: 'abort',
                requestId: rId,
                modelId: mId
              });
            }
          }
        }
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });

  ipcMain.handle('slm:get-studio-config', async () => {
    try {
      const result = await readStudioConfig();
      if (!result || !result.ok) {
        return { ok: false, error: (result && result.error) || 'Failed to read AI Studio config' };
      }
      return { ok: true, config: result.config };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });

  ipcMain.handle('slm:save-studio-config', async (_event, nextConfig = {}) => {
    try {
      const saved = await writeStudioConfig(nextConfig);
      broadcastToToolWindows({ type: 'studio-config-updated', config: saved });
      return { ok: true, config: saved };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });

  ipcMain.handle('slm:get-speed-stats', async () => {
    try {
      return { ok: true, stats: speedStatsStore.getStats() };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });

  ipcMain.handle('slm:reset-speed-stats', async (_event, request = {}) => {
    try {
      const modelId = (request && typeof request.modelId === 'string') ? request.modelId.trim() : '';
      const stats = await speedStatsStore.resetStats(modelId);
      broadcastToToolWindows({ type: 'speed-stats-updated', stats, modelId });
      return { ok: true, stats };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });

  function resolveSlmDevice() {
    try {
      const cfgPath = path.join(getWritableRootDir(), 'user', 'slm-config.json');
      if (fsSync.existsSync(cfgPath)) {
        const parsed = JSON.parse(fsSync.readFileSync(cfgPath, 'utf8'));
        if (parsed && typeof parsed.device === 'string' && parsed.device.trim()) {
          return parsed.device.trim();
        }
      }
    } catch (_) {}
    return 'auto';
  }

  function resolveSlmContextSize() {
    try {
      const cfgPath = path.join(getWritableRootDir(), 'user', 'slm-config.json');
      if (fsSync.existsSync(cfgPath)) {
        const parsed = JSON.parse(fsSync.readFileSync(cfgPath, 'utf8'));
        const num = Number(parsed && parsed.contextSize);
        if (Number.isFinite(num) && num > 0) {
          return Math.max(512, Math.min(262144, Math.round(num)));
        }
      }
    } catch (_) {}
    return 4096;
  }

  function resolveActiveSlmLaunchInfo() {
    const writable = getWritableRootDir();
    const userDir = path.join(writable, 'user');
    const slmDir = path.join(userDir, 'models', 'slm');
    let activeModel = '';
    try {
      const cfgPath = path.join(userDir, 'slm-config.json');
      if (fsSync.existsSync(cfgPath)) {
        const parsed = JSON.parse(fsSync.readFileSync(cfgPath, 'utf8'));
        if (parsed && typeof parsed.activeModel === 'string') {
          activeModel = parsed.activeModel.trim();
        }
      }
    } catch (_) {}
    if (!activeModel) return null;
    const modelDir = path.join(slmDir, activeModel);
    const hasConfig = fsSync.existsSync(path.join(modelDir, 'config.json'));
    const hasGguf = Boolean(findGgufFileInDir(modelDir, fsSync, path));
    if (!hasConfig && !hasGguf) return null;
    let modelMeta = null;
    try {
      const metaPath = path.join(modelDir, 'slm-meta.json');
      if (fsSync.existsSync(metaPath)) {
        modelMeta = JSON.parse(fsSync.readFileSync(metaPath, 'utf8'));
      }
    } catch (_) {}
    return {
      modelId: activeModel,
      basePath: slmDir,
      modelMeta
    };
  }

  async function purgeIdleAi() {
    const result = {
      slmLlama: 'not-loaded',
      slmOnnx: 'not-loaded'
    };

    try {
      let purgedLlama = 0;
      let busyLlama = 0;
      for (const [mId, lh] of Array.from(llamaHosts.entries())) {
        const llamaState = typeof lh.getState === 'function' ? lh.getState() : null;
        if (llamaState && llamaState.running) {
          if (llamaState.isLoading || llamaState.activeGenerations > 0) {
            busyLlama++;
          } else {
            await stopLlamaHostForModel(mId, handleHostPayload);
            purgedLlama++;
          }
        }
      }
      if (busyLlama > 0 && purgedLlama === 0) result.slmLlama = 'busy';
      else if (purgedLlama > 0) result.slmLlama = 'purged';
    } catch (_) {
      result.slmLlama = 'error';
    }

    if (aiHostWindow && !aiHostWindow.isDestroyed()) {
      let onnxBusy = false;
      for (const [mId, st] of modelStates.entries()) {
        if (st.backend !== 'llama.cpp' && (st.isLoading || countActiveGenerationsForModel(mId) > 0)) {
          onnxBusy = true;
          break;
        }
      }
      if (onnxBusy) {
        result.slmOnnx = 'busy';
      } else {
        try {
          aiHostWindow.destroy();
        } catch (_) {}
        aiHostWindow = null;
        aiHostReadyPromise = null;
        for (const [mId, st] of Array.from(modelStates.entries())) {
          if (st.backend !== 'llama.cpp') modelStates.delete(mId);
        }
        syncPrimaryHostState('');
        broadcastToToolWindows({ type: 'disposed', reason: 'memory-purge', loadedModels: getLoadedModelsList() });
        _logAi('ai', 'ai-host', 'Destroyed idle AI Host window during memory purge');
        result.slmOnnx = 'purged';
      }
    }

    return result;
  }

  return {
    getHostState: () => buildHostStateSnapshot(),
    purgeIdleAi,
    warmUpHost: async (opts = {}) => {
      try {
        const launchInfo = opts.modelId ? opts : resolveActiveSlmLaunchInfo();
        if (!launchInfo || !launchInfo.modelId) return { ok: false, reason: 'no-active-model' };
        const existing = modelStates.get(launchInfo.modelId);
        if (existing && (existing.isReady || existing.isLoading)) {
          return { ok: true, alreadyWarmingOrReady: true };
        }
        await sendHostCommand({
          type: 'init',
          modelId: launchInfo.modelId,
          basePath: launchInfo.basePath || '',
          modelMeta: launchInfo.modelMeta || null
        });
        return { ok: true };
      } catch (_) {
        syncPrimaryHostState('');
        return { ok: false };
      }
    }
  };
}

module.exports = { registerAiHostIpc };
