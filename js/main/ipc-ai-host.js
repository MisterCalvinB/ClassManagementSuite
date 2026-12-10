// Shared AI Host window broker and AI Studio config IPC handlers
'use strict';

function registerAiHostIpc(ctx) {
  const {
    app,
    BrowserWindow,
    ipcMain,
    fs,
    fsSync,
    path,
    ROOT_DIR,
    getWritableRootDir
  } = ctx;

  let aiHostWindow = null;
  let aiHostReadyPromise = null;
  const requestTargets = new Map(); // requestId -> webContentsId
  let hostState = {
    isReady: false,
    isLoading: false,
    activeModelId: '',
    progress: 0
  };

  function getStudioConfigPath() {
    return path.join(getWritableRootDir(), 'user', 'ai-studio-config.json');
  }

  function getDefaultStudioConfig() {
    return {
      systemPrompt: '',
      variationMode: 'balanced',
      customPresets: [],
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
      if (aiHostWindow && !aiHostWindow.isDestroyed()) {
        try { aiHostWindow.destroy(); } catch (_) {}
        aiHostWindow = null;
        aiHostReadyPromise = null;
      }
    });
  }

  async function sendHostCommand(cmd) {
    const hostWin = await ensureAiHostWindow();
    if (!hostWin || hostWin.isDestroyed() || !hostWin.webContents || hostWin.webContents.isDestroyed()) {
      throw new Error('AI Host window is unavailable');
    }
    hostWin.webContents.send('slm:host-command', cmd);
  }

  ipcMain.on('slm:host-emit', (_event, payload) => {
    if (!payload || !payload.type) return;

    if (payload.type === 'model-loading') {
      hostState.isReady = false;
      hostState.isLoading = true;
      hostState.activeModelId = payload.modelId || hostState.activeModelId;
      hostState.progress = 0;
      broadcastToToolWindows(payload);
    } else if (payload.type === 'model-load-progress') {
      hostState.isLoading = true;
      hostState.progress = payload.progress || 0;
      broadcastToToolWindows(payload);
    } else if (payload.type === 'model-ready') {
      hostState.isReady = true;
      hostState.isLoading = false;
      hostState.activeModelId = payload.modelId || hostState.activeModelId;
      hostState.progress = 100;
      broadcastToToolWindows(payload);
    } else if (payload.type === 'model-error') {
      hostState.isReady = false;
      hostState.isLoading = false;
      broadcastToToolWindows(payload);
    } else if (payload.type === 'disposed') {
      hostState.isReady = false;
      hostState.isLoading = false;
      broadcastToToolWindows(payload);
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
      if (targetId) sendToTarget(targetId, payload);
    }
  });

  ipcMain.handle('slm:host-get-state', async () => {
    return Object.assign({ ok: true }, hostState);
  });

  ipcMain.handle('slm:host-warm-up', async (_event, request = {}) => {
    try {
      const reqId = request.modelId || '';
      if ((hostState.isReady || hostState.isLoading) && (!reqId || reqId === hostState.activeModelId)) {
        return { ok: true, modelId: hostState.activeModelId, alreadyReady: hostState.isReady, alreadyLoading: hostState.isLoading };
      }
      hostState.isLoading = true;
      if (reqId) hostState.activeModelId = reqId;
      await sendHostCommand({
        type: 'init',
        modelId: reqId,
        basePath: request.basePath || '',
        modelMeta: request.modelMeta || null
      });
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
      await sendHostCommand({
        type: 'abort',
        requestId: request.requestId || ''
      });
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
    if (!fsSync.existsSync(path.join(modelDir, 'config.json'))) return null;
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

  return {
    warmUpHost: async (opts = {}) => {
      try {
        const launchInfo = opts.modelId ? opts : resolveActiveSlmLaunchInfo();
        if (!launchInfo || !launchInfo.modelId) return { ok: false, reason: 'no-active-model' };
        if ((hostState.isReady || hostState.isLoading) && launchInfo.modelId === hostState.activeModelId) {
          return { ok: true, alreadyWarmingOrReady: true };
        }
        hostState.isLoading = true;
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
