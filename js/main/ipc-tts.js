'use strict';

/**
 * js/main/ipc-tts.js
 * Electron Main-process IPC handlers for Hybrid Text-to-Speech (Piper TTS + config).
 */

const { parseZipEntries, normalizeZipEntryPath } = require('./zip-utils');
const {
  TTS_VOICE_CATALOG,
  getPiperToolsDir,
  getTtsModelsDir,
  getPiperDownloadSpec,
  findPiperExecutable,
  getVoiceModelPaths,
  isVoiceInstalled,
  createPiperTtsHost
} = require('./piper-tts-host');

function registerTtsIpc(ctx) {
  const {
    app,
    ipcMain,
    Menu,
    fs,
    fsSync,
    path,
    http,
    https,
    spawn,
    ROOT_DIR,
    getWritableRootDir
  } = ctx;

  const piperHost = createPiperTtsHost({
    ROOT_DIR,
    getWritableRootDir,
    fs,
    fsSync,
    path,
    spawn
  });

  if (app && typeof app.on === 'function') {
    app.on('before-quit', () => {
      try { piperHost.abort(); } catch (_) {}
    });
    if (Menu && typeof Menu.buildFromTemplate === 'function') {
      app.on('web-contents-created', (_ev, contents) => {
        if (!contents || typeof contents.on !== 'function') return;
        contents.on('context-menu', (_menuEvent, params) => {
          try {
            if (!params || !contents || contents.isDestroyed()) return;
            const selected = String(params.selectionText || '').trim();
            if (!selected) return;
            const isEditable = Boolean(params.isEditable);
            const editFlags = params.editFlags || {};
            const template = [
              {
                label: 'Read Aloud',
                click: () => {
                  try {
                    if (!contents.isDestroyed()) {
                      contents.send('tts:speak-selection', { text: selected });
                    }
                  } catch (_) {}
                }
              },
              { type: 'separator' }
            ];
            if (isEditable) {
              template.push({ role: 'cut', enabled: Boolean(editFlags.canCut) });
            }
            template.push({ role: 'copy', enabled: editFlags.canCopy !== false });
            if (isEditable) {
              template.push({ role: 'paste', enabled: Boolean(editFlags.canPaste) });
            }
            template.push({ role: 'selectAll', enabled: editFlags.canSelectAll !== false });
            const menu = Menu.buildFromTemplate(template);
            menu.popup({});
          } catch (_) {}
        });
      });
    }
  }

  function _sendProgress(sender, payload) {
    try {
      if (sender && !sender.isDestroyed()) {
        sender.send('tts:download-progress', payload);
      }
    } catch (_) {}
  }

  function _getConfigPath() {
    return path.join(getWritableRootDir(), 'user', 'tts-config.json');
  }

  function _defaultConfig() {
    return {
      engine: 'auto', // 'auto' | 'piper' | 'system'
      rate: 1.0,
      voicesByLang: {
        en: 'en_GB-alba-medium',
        fr: 'fr_FR-siwis-medium',
        de: 'de_DE-thorsten-medium',
        it: 'it_IT-paola-medium'
      }
    };
  }

  function _readConfig() {
    const def = _defaultConfig();
    try {
      const cfgPath = _getConfigPath();
      if (fsSync.existsSync(cfgPath)) {
        const raw = JSON.parse(fsSync.readFileSync(cfgPath, 'utf8'));
        return {
          engine: ['auto', 'piper', 'system'].includes(raw.engine) ? raw.engine : def.engine,
          rate: typeof raw.rate === 'number' ? Math.max(0.5, Math.min(2.0, raw.rate)) : def.rate,
          voicesByLang: Object.assign({}, def.voicesByLang, raw.voicesByLang || {})
        };
      }
    } catch (_) {}
    return def;
  }

  function _writeConfig(cfg) {
    const cfgPath = _getConfigPath();
    fsSync.mkdirSync(path.dirname(cfgPath), { recursive: true });
    fsSync.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2), 'utf8');
  }

  function _downloadFile(url, destPath, onProgress, maxRedirects = 6) {
    return new Promise((resolve, reject) => {
      if (maxRedirects <= 0) return reject(new Error('Too many redirects'));
      let settled = false;
      const doneOk = () => { if (!settled) { settled = true; resolve(); } };
      const doneErr = (err) => { if (!settled) { settled = true; reject(err); } };

      const client = url.startsWith('https:') ? https : http;
      const req = client.get(url, { headers: { 'User-Agent': 'ClassManagementTools/1.0' } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          let nextUrl = res.headers.location;
          if (!nextUrl.startsWith('http://') && !nextUrl.startsWith('https://')) {
            nextUrl = new URL(nextUrl, new URL(url).origin).href;
          }
          res.resume();
          _downloadFile(nextUrl, destPath, onProgress, maxRedirects - 1).then(doneOk, doneErr);
          return;
        }
        if (res.statusCode !== 200) {
          res.resume();
          return doneErr(new Error(`Download failed with HTTP ${res.statusCode}`));
        }

        const totalBytes = parseInt(res.headers['content-length'] || '0', 10) || 0;
        let receivedBytes = 0;

        fsSync.mkdirSync(path.dirname(destPath), { recursive: true });
        const fileStream = fsSync.createWriteStream(destPath);
        const fail = (err) => {
          try { fileStream.destroy(); } catch (_) {}
          try { fsSync.unlinkSync(destPath); } catch (_) {}
          doneErr(err);
        };

        res.on('data', (chunk) => {
          receivedBytes += chunk.length;
          if (typeof onProgress === 'function') {
            onProgress({ receivedBytes, totalBytes });
          }
        });
        res.pipe(fileStream);
        fileStream.on('finish', () => {
          fileStream.close((err) => (err ? fail(err) : doneOk()));
        });
        fileStream.on('error', fail);
        res.on('error', fail);
        res.on('aborted', () => fail(new Error('Download aborted by remote server')));
      });
      req.setTimeout(30000, () => req.destroy(new Error('Download timed out')));
      req.on('error', doneErr);
    });
  }

  function _listModelsWithStatus() {
    const cfg = _readConfig();
    const piperBin = findPiperExecutable({ ROOT_DIR, getWritableRootDir, fsSync, path });
    const models = TTS_VOICE_CATALOG.map((v) => ({
      ...v,
      installed: isVoiceInstalled(v.id, getWritableRootDir, fsSync, path),
      isActiveForLang: cfg.voicesByLang[v.lang] === v.id
    }));
    return {
      ok: true,
      hasEngine: !!piperBin,
      enginePath: piperBin ? piperBin.path : '',
      config: cfg,
      models
    };
  }

  ipcMain.handle('tts:get-config', async () => {
    try {
      return { ok: true, config: _readConfig() };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('tts:set-config', async (_event, patch = {}) => {
    try {
      const current = _readConfig();
      const next = {
        engine: ['auto', 'piper', 'system'].includes(patch.engine) ? patch.engine : current.engine,
        rate: typeof patch.rate === 'number' ? Math.max(0.5, Math.min(2.0, patch.rate)) : current.rate,
        voicesByLang: Object.assign({}, current.voicesByLang, patch.voicesByLang || {})
      };
      _writeConfig(next);
      return { ok: true, config: next };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('tts:list-models', async () => {
    try {
      return _listModelsWithStatus();
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('tts:download-engine', async (event) => {
    const toolsDir = getPiperToolsDir(getWritableRootDir, path);
    const spec = getPiperDownloadSpec();
    const archivePath = path.join(toolsDir, spec.filename);
    try {
      await fs.mkdir(toolsDir, { recursive: true });
      _sendProgress(event.sender, { target: 'engine', stage: 'downloading', progress: 0 });

      await _downloadFile(spec.url, archivePath, ({ receivedBytes, totalBytes }) => {
        const pct = totalBytes > 0 ? Math.min(90, Math.round((receivedBytes / totalBytes) * 90)) : 35;
        _sendProgress(event.sender, {
          target: 'engine',
          stage: 'downloading',
          progress: pct,
          receivedBytes,
          totalBytes
        });
      });

      _sendProgress(event.sender, { target: 'engine', stage: 'extracting', progress: 92 });

      if (spec.archiveType === 'zip') {
        const zipBuf = await fs.readFile(archivePath);
        const entries = await parseZipEntries(zipBuf);
        const resolvedTools = path.resolve(toolsDir);
        for (const entry of entries) {
          if (!entry || !entry.name || entry.name.endsWith('/')) continue;
          const norm = normalizeZipEntryPath(entry.name);
          if (!norm) continue;
          const dest = path.resolve(toolsDir, norm);
          if (!dest.startsWith(resolvedTools + path.sep) && dest !== resolvedTools) continue;
          await fs.mkdir(path.dirname(dest), { recursive: true });
          await fs.writeFile(dest, entry.data);
        }
      } else {
        await new Promise((resolve, reject) => {
          const proc = spawn('tar', ['-xzf', archivePath, '-C', toolsDir], { windowsHide: true });
          proc.on('error', reject);
          proc.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`tar exited with code ${code}`))));
        });
      }

      try { await fs.unlink(archivePath); } catch (_) {}

      const piperBin = findPiperExecutable({ ROOT_DIR, getWritableRootDir, fsSync, path });
      if (piperBin && process.platform !== 'win32') {
        try { await fs.chmod(piperBin.path, 0o755); } catch (_) {}
      }

      _sendProgress(event.sender, { target: 'engine', stage: 'done', progress: 100 });
      return { ok: !!piperBin, hasEngine: !!piperBin, enginePath: piperBin ? piperBin.path : '' };
    } catch (err) {
      try { await fs.unlink(archivePath); } catch (_) {}
      _sendProgress(event.sender, { target: 'engine', stage: 'error', progress: 0, error: err?.message || String(err) });
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('tts:download-model', async (event, request = {}) => {
    const modelId = String(request.modelId || '').trim();
    const meta = TTS_VOICE_CATALOG.find((v) => v.id === modelId);
    if (!meta) {
      return { ok: false, error: `Unknown TTS voice: ${modelId}` };
    }
    const paths = getVoiceModelPaths(modelId, getWritableRootDir, path);
    const modelsDir = getTtsModelsDir(getWritableRootDir, path);
    try {
      await fs.mkdir(modelsDir, { recursive: true });
      _sendProgress(event.sender, { target: modelId, stage: 'downloading', progress: 0 });

      await _downloadFile(meta.jsonUrl, paths.jsonPath);
      await _downloadFile(meta.onnxUrl, paths.onnxPath, ({ receivedBytes, totalBytes }) => {
        const pct = totalBytes > 0 ? Math.min(99, Math.round((receivedBytes / totalBytes) * 100)) : 50;
        _sendProgress(event.sender, {
          target: modelId,
          stage: 'downloading',
          progress: pct,
          receivedBytes,
          totalBytes
        });
      });

      const cfg = _readConfig();
      cfg.voicesByLang[meta.lang] = modelId;
      _writeConfig(cfg);

      _sendProgress(event.sender, { target: modelId, stage: 'done', progress: 100 });
      return _listModelsWithStatus();
    } catch (err) {
      try { await fs.unlink(paths.onnxPath); } catch (_) {}
      try { await fs.unlink(paths.jsonPath); } catch (_) {}
      _sendProgress(event.sender, { target: modelId, stage: 'error', progress: 0, error: err?.message || String(err) });
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('tts:delete-model', async (_event, request = {}) => {
    const modelId = String(request.modelId || '').trim();
    const paths = getVoiceModelPaths(modelId, getWritableRootDir, path);
    try {
      try { await fs.unlink(paths.onnxPath); } catch (_) {}
      try { await fs.unlink(paths.jsonPath); } catch (_) {}
      return _listModelsWithStatus();
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('tts:synthesize', async (_event, request = {}) => {
    try {
      const cfg = _readConfig();
      const lang = String(request.lang || 'en').toLowerCase().slice(0, 2);
      const requestedModelId = request.modelId || cfg.voicesByLang[lang] || cfg.voicesByLang.en;
      const rate = typeof request.rate === 'number' ? request.rate : cfg.rate;
      return await piperHost.synthesizeToWavBuffer({
        text: request.text,
        modelId: requestedModelId,
        rate,
        requestId: request.requestId || ''
      });
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });

  ipcMain.handle('tts:abort', async (_event, request = {}) => {
    try {
      const aborted = piperHost.abort(request && request.requestId ? request.requestId : '');
      return { ok: true, aborted };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  });
}

module.exports = {
  registerTtsIpc
};
