'use strict';

/**
 * js/main/piper-tts-host.js
 * Manages local Piper TTS binary discovery, voice catalog, and WAV synthesis.
 */

const os = require('os');

const PIPER_RELEASE_VERSION = '2023.11.14-2';

const TTS_VOICE_CATALOG = [
  {
    id: 'en_GB-alba-medium',
    name: 'Alba (English UK)',
    lang: 'en',
    locale: 'en-GB',
    quality: 'medium',
    sizeMb: 63,
    onnxUrl: 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/en/en_GB/alba/medium/en_GB-alba-medium.onnx',
    jsonUrl: 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/en/en_GB/alba/medium/en_GB-alba-medium.onnx.json'
  },
  {
    id: 'en_US-lessac-medium',
    name: 'Lessac (English US)',
    lang: 'en',
    locale: 'en-US',
    quality: 'medium',
    sizeMb: 63,
    onnxUrl: 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/en/en_US/lessac/medium/en_US-lessac-medium.onnx',
    jsonUrl: 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/en/en_US/lessac/medium/en_US-lessac-medium.onnx.json'
  },
  {
    id: 'fr_FR-siwis-medium',
    name: 'Siwis (French)',
    lang: 'fr',
    locale: 'fr-FR',
    quality: 'medium',
    sizeMb: 63,
    onnxUrl: 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/fr/fr_FR/siwis/medium/fr_FR-siwis-medium.onnx',
    jsonUrl: 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/fr/fr_FR/siwis/medium/fr_FR-siwis-medium.onnx.json'
  },
  {
    id: 'de_DE-thorsten-medium',
    name: 'Thorsten (German)',
    lang: 'de',
    locale: 'de-DE',
    quality: 'medium',
    sizeMb: 63,
    onnxUrl: 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/de/de_DE/thorsten/medium/de_DE-thorsten-medium.onnx',
    jsonUrl: 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/de/de_DE/thorsten/medium/de_DE-thorsten-medium.onnx.json'
  },
  {
    id: 'it_IT-paola-medium',
    name: 'Paola (Italian)',
    lang: 'it',
    locale: 'it-IT',
    quality: 'medium',
    sizeMb: 63,
    onnxUrl: 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/it/it_IT/paola/medium/it_IT-paola-medium.onnx',
    jsonUrl: 'https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/it/it_IT/paola/medium/it_IT-paola-medium.onnx.json'
  }
];

function getPiperToolsDir(getWritableRootDir, path) {
  return path.join(getWritableRootDir(), 'user', 'tools', 'piper');
}

function getTtsModelsDir(getWritableRootDir, path) {
  return path.join(getWritableRootDir(), 'user', 'models', 'tts');
}

function getPiperDownloadSpec() {
  const platform = process.platform;
  const arch = process.arch;
  const base = `https://github.com/rhasspy/piper/releases/download/${PIPER_RELEASE_VERSION}`;
  if (platform === 'win32') {
    return {
      archiveType: 'zip',
      filename: 'piper_windows_amd64.zip',
      url: `${base}/piper_windows_amd64.zip`
    };
  }
  if (platform === 'darwin') {
    const fname = arch === 'arm64' ? 'piper_macos_aarch64.tar.gz' : 'piper_macos_x64.tar.gz';
    return {
      archiveType: 'tar.gz',
      filename: fname,
      url: `${base}/${fname}`
    };
  }
  const linuxFname = arch === 'arm64' ? 'piper_linux_aarch64.tar.gz' : 'piper_linux_x86_64.tar.gz';
  return {
    archiveType: 'tar.gz',
    filename: linuxFname,
    url: `${base}/${linuxFname}`
  };
}

function findPiperExecutable(opts) {
  const { ROOT_DIR, getWritableRootDir, path } = opts;
  const syncFs = opts.fsSync;
  const isWin = process.platform === 'win32';
  const exeName = isWin ? 'piper.exe' : 'piper';
  const toolsDir = getPiperToolsDir(getWritableRootDir, path);

  const candidates = [
    path.join(toolsDir, exeName),
    path.join(toolsDir, 'piper', exeName),
    path.join(ROOT_DIR, 'tools', 'piper', exeName),
    path.join(ROOT_DIR, 'bin', exeName)
  ];

  for (const candidate of candidates) {
    try {
      if (syncFs.existsSync(candidate)) {
        return {
          path: candidate,
          dir: path.dirname(candidate),
          isUserTools: candidate.startsWith(toolsDir)
        };
      }
    } catch (_) {}
  }

  const envPath = process.env.PATH || '';
  for (const dir of envPath.split(path.delimiter)) {
    if (!dir) continue;
    const candidate = path.join(dir, exeName);
    try {
      if (syncFs.existsSync(candidate)) {
        return { path: candidate, dir, isUserTools: false };
      }
    } catch (_) {}
  }
  return null;
}

function getVoiceModelPaths(modelId, getWritableRootDir, path) {
  const safeId = String(modelId || '').replace(/[^a-zA-Z0-9._-]/g, '');
  const modelsDir = getTtsModelsDir(getWritableRootDir, path);
  return {
    safeId,
    dir: modelsDir,
    onnxPath: path.join(modelsDir, `${safeId}.onnx`),
    jsonPath: path.join(modelsDir, `${safeId}.onnx.json`)
  };
}

function isVoiceInstalled(modelId, getWritableRootDir, syncFs, path) {
  const paths = getVoiceModelPaths(modelId, getWritableRootDir, path);
  if (!paths.safeId) return false;
  try {
    return syncFs.existsSync(paths.onnxPath) && syncFs.existsSync(paths.jsonPath);
  } catch (_) {
    return false;
  }
}

function createPiperTtsHost(ctx) {
  const { ROOT_DIR, getWritableRootDir, fs: fsAsync, path, spawn } = ctx;
  const syncFs = ctx.fsSync;
  const activeJobs = new Map();
  const IDLE_DISPOSE_MS = 10 * 60 * 1000;
  let supportsJsonInput = true;
  let warmWorker = null;

  function _disposeWarmWorker(reason) {
    if (!warmWorker) return;
    if (warmWorker.idleTimer) {
      clearTimeout(warmWorker.idleTimer);
      warmWorker.idleTimer = null;
    }
    if (warmWorker.pendingReject) {
      try { warmWorker.pendingReject(new Error(reason || 'Piper worker disposed')); } catch (_) {}
      warmWorker.pendingReject = null;
    }
    if (warmWorker.child) {
      try { warmWorker.child.kill(); } catch (_) {}
      warmWorker.child = null;
    }
    warmWorker = null;
  }

  function _resetWarmIdleTimer() {
    if (!warmWorker) return;
    if (warmWorker.idleTimer) clearTimeout(warmWorker.idleTimer);
    warmWorker.idleTimer = setTimeout(() => {
      _disposeWarmWorker('Piper worker idle');
    }, IDLE_DISPOSE_MS);
  }

  function abort(requestId) {
    if (requestId && activeJobs.has(requestId)) {
      const job = activeJobs.get(requestId);
      try { job.kill(); } catch (_) {}
      activeJobs.delete(requestId);
      return true;
    }
    if (requestId && warmWorker && (warmWorker.activeRequestId === requestId || (warmWorker.queuedIds && warmWorker.queuedIds.has(requestId)))) {
      _disposeWarmWorker('Piper worker aborted');
      return true;
    }
    if (!requestId) {
      for (const [, job] of activeJobs.entries()) {
        try { job.kill(); } catch (_) {}
      }
      activeJobs.clear();
      _disposeWarmWorker('Piper worker aborted');
      return true;
    }
    return false;
  }

  function _ensureWarmWorker(piperBin, modelPaths, modelId, lengthScale) {
    const key = `${piperBin.path}|${modelId}|${lengthScale}`;
    if (warmWorker && warmWorker.key === key && warmWorker.child && !warmWorker.child.killed) {
      _resetWarmIdleTimer();
      return warmWorker;
    }
    _disposeWarmWorker();
    const args = [
      '--model', modelPaths.onnxPath,
      '--config', modelPaths.jsonPath,
      '--json-input',
      '--length_scale', lengthScale
    ];
    const child = spawn(piperBin.path, args, {
      cwd: piperBin.dir,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true
    });
    const workerObj = {
      key,
      child,
      queue: Promise.resolve(),
      stderrText: '',
      stdoutBuf: '',
      onStdoutLine: null,
      pendingReject: null,
      activeRequestId: '',
      queuedIds: new Set(),
      idleTimer: null
    };
    child.stderr.on('data', (chunk) => {
      if (workerObj.stderrText.length < 2000) workerObj.stderrText += String(chunk);
    });
    child.stdout.on('data', (chunk) => {
      workerObj.stdoutBuf += String(chunk);
      const lines = workerObj.stdoutBuf.split(/\r?\n/);
      workerObj.stdoutBuf = lines.pop() || '';
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        if (line && typeof workerObj.onStdoutLine === 'function') {
          workerObj.onStdoutLine(line);
        }
      }
    });
    child.on('error', () => {
      if (warmWorker === workerObj) _disposeWarmWorker('Piper worker closed');
    });
    child.on('close', () => {
      if (warmWorker === workerObj) _disposeWarmWorker('Piper worker closed');
    });
    warmWorker = workerObj;
    _resetWarmIdleTimer();
    return workerObj;
  }

  async function _synthesizeWarm(piperBin, modelPaths, modelId, cleanText, lengthScale, outFile, requestId) {
    const workerObj = _ensureWarmWorker(piperBin, modelPaths, modelId, lengthScale);
    if (requestId && workerObj.queuedIds) workerObj.queuedIds.add(requestId);
    const runTask = () => new Promise((resolve, reject) => {
      if (requestId && workerObj.queuedIds) workerObj.queuedIds.delete(requestId);
      if (!workerObj.child || workerObj.child.killed || workerObj.child.exitCode !== null) {
        reject(new Error('WARM_DEAD'));
        return;
      }
      _resetWarmIdleTimer();
      workerObj.activeRequestId = requestId || '';
      let settled = false;
      let pollTimer = null;
      let timeoutId = null;
      let lastSize = -1;

      const cleanup = () => {
        if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
        if (timeoutId) { clearTimeout(timeoutId); timeoutId = null; }
        workerObj.onStdoutLine = null;
        workerObj.pendingReject = null;
        workerObj.activeRequestId = '';
      };

      const finishOk = async () => {
        if (settled) return;
        settled = true;
        cleanup();
        try {
          const wavBuffer = await fsAsync.readFile(outFile);
          if (!wavBuffer || wavBuffer.length <= 44) {
            reject(new Error('WARM_EMPTY'));
            return;
          }
          resolve({ ok: true, wavBase64: wavBuffer.toString('base64') });
        } catch (err) {
          reject(err);
        }
      };

      const finishErr = (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      };

      workerObj.pendingReject = finishErr;
      workerObj.onStdoutLine = () => {
        // Piper prints output path on stdout when WAV is flushed
        finishOk();
      };

      // Fallback poll in case a Piper build writes the file without flushing stdout
      pollTimer = setInterval(async () => {
        if (settled) return;
        try {
          const st = await fsAsync.stat(outFile);
          if (st && st.size > 44) {
            if (lastSize === st.size) {
              finishOk();
            } else {
              lastSize = st.size;
            }
          }
        } catch (_) {}
      }, 20);

      timeoutId = setTimeout(() => {
        finishErr(new Error('WARM_TIMEOUT'));
      }, 15000);

      try {
        const payload = JSON.stringify({ text: cleanText, output_file: outFile }) + '\n';
        workerObj.child.stdin.write(payload, 'utf8');
      } catch (err) {
        finishErr(err);
      }
    });

    const p = workerObj.queue.then(runTask, runTask);
    workerObj.queue = p.catch(() => {});
    try {
      return await p;
    } finally {
      try { await fsAsync.unlink(outFile); } catch (_) {}
    }
  }

  function _synthesizeOneShot(piperBin, modelPaths, cleanText, lengthScale, outFile, requestId) {
    const args = [
      '--model', modelPaths.onnxPath,
      '--config', modelPaths.jsonPath,
      '--output_file', outFile,
      '--length_scale', lengthScale
    ];

    return new Promise((resolve) => {
      let settled = false;
      let stderrText = '';
      const finish = async (result) => {
        if (settled) return;
        settled = true;
        if (requestId) activeJobs.delete(requestId);
        try { await fsAsync.unlink(outFile); } catch (_) {}
        resolve(result);
      };

      let child;
      try {
        child = spawn(piperBin.path, args, {
          cwd: piperBin.dir,
          stdio: ['pipe', 'ignore', 'pipe'],
          windowsHide: true
        });
      } catch (err) {
        finish({ ok: false, error: err?.message || String(err) });
        return;
      }

      if (requestId) activeJobs.set(requestId, child);

      const timeoutId = setTimeout(() => {
        try { child.kill(); } catch (_) {}
        finish({ ok: false, error: 'Piper synthesis timed out' });
      }, 30000);

      child.stderr.on('data', (chunk) => {
        if (stderrText.length < 2000) stderrText += String(chunk);
      });

      child.on('error', (err) => {
        clearTimeout(timeoutId);
        finish({ ok: false, error: err?.message || String(err) });
      });

      child.on('close', async (code) => {
        clearTimeout(timeoutId);
        if (code !== 0) {
          const msg = stderrText.includes('is not a single codepoint')
            ? 'Incompatible voice model version. Please delete and re-download this voice in TTS Voices.'
            : (stderrText.trim() || `Piper exited with code ${code}`);
          finish({ ok: false, error: msg });
          return;
        }
        try {
          const wavBuffer = await fsAsync.readFile(outFile);
          if (!wavBuffer || wavBuffer.length <= 44) {
            finish({ ok: false, error: stderrText.trim() || 'Piper produced an empty audio file' });
            return;
          }
          finish({ ok: true, wavBase64: wavBuffer.toString('base64') });
        } catch (err) {
          finish({ ok: false, error: err?.message || String(err) });
        }
      });

      try {
        child.stdin.write(cleanText + '\n', 'utf8');
        child.stdin.end();
      } catch (err) {
        clearTimeout(timeoutId);
        finish({ ok: false, error: err?.message || String(err) });
      }
    });
  }

  async function synthesizeToWavBuffer({ text, modelId, rate = 1.0, requestId = '' }) {
    const cleanText = String(text || '').trim();
    if (!cleanText) {
      return { ok: false, error: 'Empty text' };
    }

    const piperBin = findPiperExecutable({ ROOT_DIR, getWritableRootDir, fsSync: syncFs, path });
    if (!piperBin) {
      return { ok: false, error: 'Piper TTS engine is not installed', code: 'NO_ENGINE' };
    }

    const modelPaths = getVoiceModelPaths(modelId, getWritableRootDir, path);
    if (!isVoiceInstalled(modelId, getWritableRootDir, syncFs, path)) {
      return { ok: false, error: `TTS voice "${modelId}" is not installed`, code: 'NO_MODEL' };
    }

    const numericRate = Math.max(0.5, Math.min(2.0, Number(rate) || 1.0));
    const lengthScale = (1.0 / numericRate).toFixed(3);
    const outFile = path.join(os.tmpdir(), `cmt-tts-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.wav`);

    if (supportsJsonInput) {
      try {
        return await _synthesizeWarm(piperBin, modelPaths, modelId, cleanText, lengthScale, outFile, requestId);
      } catch (err) {
        const msg = err && err.message ? err.message : '';
        if (msg === 'Piper worker aborted') {
          return { ok: false, error: 'Aborted' };
        }
        // Disable warm mode if binary rejected --json-input or timed out on first use
        if (warmWorker && /json-input|unknown|unrecognized/i.test(warmWorker.stderrText || '')) {
          supportsJsonInput = false;
        }
        _disposeWarmWorker('Piper worker closed');
      }
    }

    return _synthesizeOneShot(piperBin, modelPaths, cleanText, lengthScale, outFile, requestId);
  }

  return {
    synthesizeToWavBuffer,
    abort
  };
}

module.exports = {
  TTS_VOICE_CATALOG,
  getPiperToolsDir,
  getTtsModelsDir,
  getPiperDownloadSpec,
  findPiperExecutable,
  getVoiceModelPaths,
  isVoiceInstalled,
  createPiperTtsHost
};
