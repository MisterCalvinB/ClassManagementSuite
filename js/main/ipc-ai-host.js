// Shared AI Host window broker, llama.cpp sidecar router, and AI Studio config IPC handlers
'use strict';

const { createLlamaServerHost, findGgufFileInDir } = require('./llama-server-host');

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
  let activeBackend = 'onnx'; // 'onnx' | 'llama.cpp'
  const requestTargets = new Map(); // requestId -> webContentsId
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
  const llamaHost = createLlamaServerHost(ctx);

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

  async function readStudioConfig() {
    const cfgPath = getStudioConfigPath();
    try {
      if (fsSync.existsSync(cfgPath)) {
        const raw = await fs.readFile(cfgPath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return Object.assign(getDefaultStudioConfig(), parsed);
        }
      }
    } catch (_) {}
    return getDefaultStudioConfig();
  }

  async function writeStudioConfig(nextConfig) {
    const cfgPath = getStudioConfigPath();
    const merged = Object.assign(getDefaultStudioConfig(), nextConfig || {});
    await fs.mkdir(path.dirname(cfgPath), { recursive: true });
    await fs.writeFile(cfgPath, JSON.stringify(merged, null, 2), 'utf8');
    return merged;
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
          hostState = { isReady: false, isLoading: false, activeModelId: '', progress: 0 };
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
      llamaHost.stopServer(null).catch(() => {});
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
    const targetBackend = (cmd && cmd.type === 'terminate')
      ? activeBackend
      : resolveBackendForModel(modelId, cmd && cmd.basePath, cmd && cmd.modelMeta);

    if (cmd && cmd.type === 'terminate') {
      await llamaHost.stopServer(null);
      if (aiHostWindow && !aiHostWindow.isDestroyed() && aiHostWindow.webContents && !aiHostWindow.webContents.isDestroyed()) {
        aiHostWindow.webContents.send('slm:host-command', cmd);
      }
      return;
    }

    await ensureExclusiveBackend(targetBackend);

    if (targetBackend === 'llama.cpp') {
      const forceCpu = resolveSlmDevice() === 'cpu';
      if (cmd.type === 'init' || cmd.type === 'switch-model') {
        try {
          await llamaHost.ensureServer(modelId, cmd.basePath || '', cmd.modelMeta || null, handleHostPayload, { forceCpu });
          return { ok: true };
        } catch (err) {
          return { ok: false, error: err && err.message ? err.message : String(err) };
        }
      } else if (cmd.type === 'generate') {
        llamaHost.generate(Object.assign({}, cmd, { forceCpu }), handleHostPayload).catch((err) => {
          handleHostPayload({
            type: 'generate-error',
            requestId: cmd.requestId,
            error: err && err.message ? err.message : String(err)
          });
        });
      } else if (cmd.type === 'abort') {
        llamaHost.abort(cmd.requestId || '');
      }
      return { ok: true };
    }

    const hostWin = await ensureAiHostWindow();
    if (!hostWin || hostWin.isDestroyed() || !hostWin.webContents || hostWin.webContents.isDestroyed()) {
      throw new Error('AI Host window is unavailable');
    }
    hostWin.webContents.send('slm:host-command', cmd);
  }

  function handleHostPayload(payload) {
    if (!payload || !payload.type) return;

    if (payload.type === 'model-loading') {
      hostState.isReady = false;
      hostState.isLoading = true;
      if (!hostState.loadStartedAt) hostState.loadStartedAt = Date.now();
      hostState.activeModelId = payload.modelId || hostState.activeModelId;
      hostState.progress = 0;
      hostState.gpu = null;
      _logAi('ai', 'ai-host', `Loading SLM model: ${hostState.activeModelId || 'unknown'}`);
      broadcastToToolWindows(Object.assign({}, payload, { backend: activeBackend, loadStartedAt: hostState.loadStartedAt }));
    } else if (payload.type === 'model-load-progress') {
      hostState.isLoading = true;
      hostState.progress = payload.progress || 0;
      broadcastToToolWindows(Object.assign({}, payload, { backend: activeBackend, loadStartedAt: hostState.loadStartedAt }));
    } else if (payload.type === 'model-ready') {
      hostState.isReady = true;
      hostState.isLoading = false;
      if (hostState.loadStartedAt) {
        hostState.lastLoadDurationMs = Math.max(0, Date.now() - hostState.loadStartedAt);
        hostState.loadStartedAt = 0;
      }
      hostState.activeModelId = payload.modelId || hostState.activeModelId;
      hostState.progress = 100;
      hostState.gpu = payload.gpu || null;
      _logAi(
        'ai',
        'ai-host',
        `SLM model ready: ${hostState.activeModelId || 'unknown'}${hostState.lastLoadDurationMs ? ` (${hostState.lastLoadDurationMs}ms)` : ''}`,
        hostState.lastLoadDurationMs ? { durationMs: hostState.lastLoadDurationMs } : undefined
      );
      broadcastToToolWindows(Object.assign({}, payload, { backend: activeBackend, loadDurationMs: hostState.lastLoadDurationMs }));
    } else if (payload.type === 'model-error') {
      hostState.isReady = false;
      hostState.isLoading = false;
      hostState.loadStartedAt = 0;
      hostState.gpu = null;
      _logAi('error', 'ai-host', `SLM model error (${payload.modelId || hostState.activeModelId || 'unknown'}): ${payload.error || 'Unknown error'}`, { payload });
      broadcastToToolWindows(Object.assign({}, payload, { backend: activeBackend }));
    } else if (payload.type === 'disposed') {
      hostState.isReady = false;
      hostState.isLoading = false;
      hostState.loadStartedAt = 0;
      hostState.gpu = null;
      _logAi('ai', 'ai-host', 'SLM worker disposed / unloaded');
      broadcastToToolWindows(Object.assign({}, payload, { backend: activeBackend }));
    } else if (payload.type === 'worker-log') {
      _logAi('ai', 'slm-worker', payload.message || '');
    } else if (payload.type === 'worker-error') {
      _logAi('error', 'slm-worker', `SLM worker error: ${payload.error || 'Unknown error'}`, { payload });
    } else if (payload.type === 'generate-token') {
      const targetId = payload.requestId ? requestTargets.get(payload.requestId) : null;
      if (targetId) sendToTarget(targetId, payload);
    } else if (
      payload.type === 'generate-result' ||
      payload.type === 'generate-aborted' ||
      payload.type === 'generate-error'
    ) {
      const targetId = payload.requestId ? requestTargets.get(payload.requestId) : null;
      if (payload.requestId) requestTargets.delete(payload.requestId);
      if (payload.type === 'generate-result') {
        _logAi(
          'ai',
          'ai-host',
          `SLM generated ${payload.tokenCount || 0} tokens (${payload.tokensPerSec || 0} tok/s, ${payload.durationMs || 0}ms)`,
          {
            durationMs: typeof payload.durationMs === 'number' ? payload.durationMs : undefined,
            payload: {
              requestId: payload.requestId,
              modelId: payload.modelId || hostState.activeModelId,
              tokenCount: payload.tokenCount || 0,
              tokensPerSec: payload.tokensPerSec || 0
            }
          }
        );
      } else if (payload.type === 'generate-aborted') {
        _logAi('ai', 'ai-host', `SLM generation aborted (${payload.requestId || 'unknown'})`);
      } else {
        _logAi('error', 'ai-host', `SLM generation error: ${payload.error || 'Unknown error'}`, { payload });
      }
      if (targetId) sendToTarget(targetId, payload);
    }
  }

  ipcMain.on('slm:host-emit', (_event, payload) => {
    handleHostPayload(payload);
  });

  function buildHostStateSnapshot() {
    const llamaState = typeof llamaHost.getState === 'function' ? llamaHost.getState() : null;
    let resolvedBackend = activeBackend;
    let configuredGgufFile = '';
    if (!hostState.isReady && !hostState.isLoading && !(llamaState && llamaState.running)) {
      const launchInfo = resolveActiveSlmLaunchInfo();
      if (launchInfo && launchInfo.modelId) {
        resolvedBackend = resolveBackendForModel(launchInfo.modelId, launchInfo.basePath, launchInfo.modelMeta);
        if (resolvedBackend === 'llama.cpp') {
          const ggufPath = findGgufFileInDir(path.join(launchInfo.basePath, launchInfo.modelId), fsSync, path);
          configuredGgufFile = (launchInfo.modelMeta && launchInfo.modelMeta.ggufFile) || (ggufPath ? path.basename(ggufPath) : '');
        }
      }
    }
    const snapshot = Object.assign({
      hostWindowOpen: Boolean(aiHostWindow && !aiHostWindow.isDestroyed()),
      activeRequests: Math.max(requestTargets.size, llamaState ? llamaState.activeGenerations : 0),
      llamaServer: llamaState,
      configuredGgufFile
    }, hostState, {
      activeBackend: resolvedBackend,
      gpu: (llamaState && llamaState.gpu) || hostState.gpu || null
    });
    if (resolvedBackend === 'llama.cpp' && llamaState && !llamaState.running && !llamaState.isLoading) {
      snapshot.isReady = false;
    }
    return snapshot;
  }

  ipcMain.handle('slm:host-get-state', async () => {
    return Object.assign({ ok: true }, buildHostStateSnapshot());
  });

  ipcMain.handle('slm:host-warm-up', async (_event, request = {}) => {
    try {
      const reqId = request.modelId || '';
      if ((hostState.isReady || hostState.isLoading) && (!reqId || reqId === hostState.activeModelId)) {
        return { ok: true, modelId: hostState.activeModelId, alreadyReady: hostState.isReady, alreadyLoading: hostState.isLoading };
      }
      hostState.isLoading = true;
      if (!hostState.loadStartedAt) hostState.loadStartedAt = Date.now();
      if (reqId) hostState.activeModelId = reqId;
      const res = await sendHostCommand({
        type: 'init',
        modelId: reqId,
        basePath: request.basePath || '',
        modelMeta: request.modelMeta || null
      });
      if (res && res.ok === false) {
        hostState.isLoading = false;
        return { ok: false, error: res.error || 'Failed to warm up model' };
      }
      return { ok: true };
    } catch (err) {
      hostState.isLoading = false;
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });

  ipcMain.handle('slm:host-request', async (event, request = {}) => {
    try {
      if (request && request.requestId && event && event.sender) {
        requestTargets.set(request.requestId, event.sender.id);
      }
      await sendHostCommand(request);
      return { ok: true };
    } catch (err) {
      if (request && request.requestId) requestTargets.delete(request.requestId);
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });

  ipcMain.handle('slm:host-abort', async (_event, request = {}) => {
    try {
      const reqId = request.requestId || '';
      llamaHost.abort(reqId);
      if (activeBackend !== 'llama.cpp') {
        await sendHostCommand({
          type: 'abort',
          requestId: reqId
        });
      }
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });

  ipcMain.handle('slm:get-studio-config', async () => {
    try {
      const config = await readStudioConfig();
      return { ok: true, config };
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
      const llamaState = typeof llamaHost.getState === 'function' ? llamaHost.getState() : null;
      if (llamaState && llamaState.running) {
        if (llamaState.isLoading || llamaState.activeGenerations > 0) {
          result.slmLlama = 'busy';
        } else {
          await llamaHost.stopServer(handleHostPayload);
          result.slmLlama = 'purged';
        }
      }
    } catch (_) {
      result.slmLlama = 'error';
    }

    if (aiHostWindow && !aiHostWindow.isDestroyed()) {
      if (hostState.isLoading || hostState.isGenerating || activeRequests.size > 0) {
        result.slmOnnx = 'busy';
      } else {
        try {
          aiHostWindow.destroy();
        } catch (_) {}
        aiHostWindow = null;
        aiHostReadyPromise = null;
        hostState = { isReady: false, isLoading: false, activeModelId: '', progress: 0 };
        broadcastHostEvent({ type: 'disposed', reason: 'memory-purge' });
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
        if ((hostState.isReady || hostState.isLoading) && launchInfo.modelId === hostState.activeModelId) {
          return { ok: true, alreadyWarmingOrReady: true };
        }
        hostState.isLoading = true;
        if (!hostState.loadStartedAt) hostState.loadStartedAt = Date.now();
        hostState.activeModelId = launchInfo.modelId;
        await sendHostCommand({
          type: 'init',
          modelId: launchInfo.modelId,
          basePath: launchInfo.basePath || '',
          modelMeta: launchInfo.modelMeta || null
        });
        return { ok: true };
      } catch (_) {
        hostState.isLoading = false;
        return { ok: false };
      }
    }
  };
}

module.exports = { registerAiHostIpc };
