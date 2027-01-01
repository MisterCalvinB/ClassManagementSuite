// Main-process llama.cpp (llama-server) sidecar host & OpenAI-compatible SSE adapter
'use strict';

const http = require('http');
const net = require('net');
const crypto = require('crypto');
const { spawn: nodeSpawn } = require('child_process');

const IDLE_DISPOSE_MS = 10 * 60 * 1000; // 10 minutes (matches slm-worker.js)

function getLlamaToolsDir(getWritableRootDir, path) {
  return path.join(getWritableRootDir(), 'user', 'tools', 'llama');
}

function findLlamaServerExecutable({ ROOT_DIR, getWritableRootDir, fsSync, path }) {
  const isWin = process.platform === 'win32';
  const exeName = isWin ? 'llama-server.exe' : 'llama-server';

  // 1. user/tools/llama/
  const userToolPath = path.join(getLlamaToolsDir(getWritableRootDir, path), exeName);
  if (fsSync.existsSync(userToolPath)) {
    return { path: userToolPath, isUserTools: true };
  }

  // 2. ROOT_DIR/tools/llama/ or ROOT_DIR/bin/
  const appToolPath = path.join(ROOT_DIR, 'tools', 'llama', exeName);
  if (fsSync.existsSync(appToolPath)) {
    return { path: appToolPath, isUserTools: false };
  }
  const appBinPath = path.join(ROOT_DIR, 'bin', exeName);
  if (fsSync.existsSync(appBinPath)) {
    return { path: appBinPath, isUserTools: false };
  }

  // 3. System PATH
  const envPath = process.env.PATH || '';
  const pathDirs = envPath.split(path.delimiter);
  for (const dir of pathDirs) {
    if (!dir) continue;
    const candidate = path.join(dir, exeName);
    try {
      if (fsSync.existsSync(candidate)) {
        return { path: candidate, isUserTools: false };
      }
    } catch (_) {}
  }

  return null;
}

function findGgufFileInDir(dirPath, fsSync, path) {
  if (!dirPath || !fsSync.existsSync(dirPath)) return '';
  try {
    const entries = fsSync.readdirSync(dirPath, { withFileTypes: true });
    const isMainGguf = (name) => {
      const low = String(name || '').toLowerCase();
      return low.endsWith('.gguf') && !low.startsWith('mmproj');
    };
    const topMatches = entries.filter(e => e.isFile() && isMainGguf(e.name));
    if (topMatches.length > 0) {
      const preferred = topMatches.find(e => !/-\d{5}-of-\d{5}\.gguf$/i.test(e.name))
        || topMatches.find(e => /-00001-of-\d{5}\.gguf$/i.test(e.name))
        || topMatches[0];
      return path.join(dirPath, preferred.name);
    }
    for (const sub of entries) {
      if (!sub.isDirectory()) continue;
      const subDir = path.join(dirPath, sub.name);
      try {
        const subEntries = fsSync.readdirSync(subDir, { withFileTypes: true });
        const subMatch = subEntries.find(e => e.isFile() && isMainGguf(e.name));
        if (subMatch) return path.join(subDir, subMatch.name);
      } catch (_) {}
    }
    return '';
  } catch (_) {
    return '';
  }
}

function findMmprojFileInDir(dirPath, fsSync, path, preferredName) {
  if (!dirPath || !fsSync.existsSync(dirPath)) return '';
  try {
    if (preferredName) {
      const safeName = path.basename(String(preferredName));
      const direct = path.join(dirPath, safeName);
      if (fsSync.existsSync(direct)) return direct;
    }
    const entries = fsSync.readdirSync(dirPath, { withFileTypes: true });
    const isMmproj = (name) => {
      const low = String(name || '').toLowerCase();
      return low.endsWith('.gguf') && low.startsWith('mmproj');
    };
    const topMatches = entries.filter(e => e.isFile() && isMmproj(e.name));
    if (topMatches.length > 0) {
      const preferred = topMatches.find(e => /f16|bf16/i.test(e.name))
        || topMatches.find(e => /q8_0/i.test(e.name))
        || topMatches[0];
      return path.join(dirPath, preferred.name);
    }
    for (const sub of entries) {
      if (!sub.isDirectory()) continue;
      const subDir = path.join(dirPath, sub.name);
      try {
        const subEntries = fsSync.readdirSync(subDir, { withFileTypes: true });
        const subMatch = subEntries.find(e => e.isFile() && isMmproj(e.name));
        if (subMatch) return path.join(subDir, subMatch.name);
      } catch (_) {}
    }
    return '';
  } catch (_) {
    return '';
  }
}

function detectMmprojModalities(mmprojPath, modelMeta) {
  const result = { vision: false, audio: false };
  if (modelMeta && modelMeta.modalities && typeof modelMeta.modalities === 'object') {
    if (modelMeta.modalities.vision) result.vision = true;
    if (modelMeta.modalities.audio) result.audio = true;
    if (result.vision || result.audio) return result;
  }
  if (!mmprojPath) return result;
  const low = String(mmprojPath || '').toLowerCase();
  const repoLow = String((modelMeta && (modelMeta.huggingFaceRepo || modelMeta.name)) || '').toLowerCase();
  const combined = low + ' ' + repoLow;
  const hasAudioHint = /audio|whisper|sound|voice|ultravox|qwen2-audio|gemma-?3n|gemma-?4-?e[24]b|omni|speech/.test(combined);
  const hasVisionHint = /vision|vl\b|-vl-|llava|gemma-?3|gemma-?4|minicpm-v|smolvlm|internvl|pixtral|qwen.*vl|image|omni|multimodal/.test(combined);
  if (hasAudioHint) result.audio = true;
  if (hasVisionHint) result.vision = true;
  // Most mmproj files without an explicit audio-only marker are vision projectors
  if (!result.vision && !result.audio) {
    result.vision = true;
  }
  return result;
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = addr && typeof addr === 'object' ? addr.port : 0;
      srv.close(() => {
        if (port) resolve(port);
        else reject(new Error('Failed to allocate local port for llama-server'));
      });
    });
  });
}

function checkBalancedJsonEnd(trimmed) {
  if (trimmed.startsWith('[')) {
    let arrDepth = 0;
    let inStr = false;
    let esc = false;
    let opened = false;
    for (let i = 0; i < trimmed.length; i++) {
      const ch = trimmed[i];
      if (esc) { esc = false; continue; }
      if (ch === '\\') { esc = true; continue; }
      if (ch === '"') { inStr = !inStr; continue; }
      if (!inStr) {
        if (ch === '[') { arrDepth++; opened = true; }
        else if (ch === ']') {
          arrDepth--;
          if (opened && arrDepth === 0) return i + 1;
        }
      }
    }
  } else if (trimmed.startsWith('{')) {
    let depth = 0;
    let inStr = false;
    let esc = false;
    let opened = false;
    for (let i = 0; i < trimmed.length; i++) {
      const ch = trimmed[i];
      if (esc) { esc = false; continue; }
      if (ch === '\\') { esc = true; continue; }
      if (ch === '"') { inStr = !inStr; continue; }
      if (!inStr) {
        if (ch === '{') { depth++; opened = true; }
        else if (ch === '}') {
          depth--;
          if (opened && depth === 0) return i + 1;
        }
      }
    }
  }
  return -1;
}

function createLlamaServerHost(ctx) {
  const {
    fsSync,
    path,
    spawn,
    ROOT_DIR,
    getWritableRootDir,
    auditLog
  } = ctx;
  const spawnFn = typeof spawn === 'function' ? spawn : nodeSpawn;

  let proc = null;
  let port = 0;
  let apiKey = '';
  let activeModelId = '';
  let activeModelPath = '';
  let activeForceCpu = false;
  let activeCtxSize = 4096;
  const createEmptyGpuStatus = (forceCpu = false) => ({
    mode: forceCpu ? 'cpu' : 'unknown', // 'gpu' | 'partial' | 'cpu' | 'unknown'
    backend: forceCpu ? 'CPU' : '',
    deviceName: '',
    offloadedLayers: null,
    totalLayers: null,
    vramMB: null,
    forceCpu: Boolean(forceCpu),
    fallbackReason: ''
  });
  let gpuStatus = createEmptyGpuStatus(false);
  const vulkanFailedKeys = new Set();
  let isReady = false;
  let isLoading = false;
  let startPromise = null;
  let startingKey = '';
  let idleTimer = null;
  let activeGenerations = 0;
  let lastEmit = null;
  const activeControllers = new Map(); // requestId -> AbortController
  const abortedRequests = new Set();

  function getGpuCachePath() {
    return path.join(getWritableRootDir(), 'user', 'llama-gpu-cache.json');
  }

  function readGpuCache() {
    try {
      const cachePath = getGpuCachePath();
      if (fsSync.existsSync(cachePath)) {
        const parsed = JSON.parse(fsSync.readFileSync(cachePath, 'utf8'));
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (_) {}
    return {};
  }

  function writeGpuCacheEntry(cacheKey, entry) {
    if (!cacheKey) return;
    try {
      const cachePath = getGpuCachePath();
      const cache = readGpuCache();
      cache[cacheKey] = Object.assign({ updatedAt: Date.now() }, entry);
      const dir = path.dirname(cachePath);
      if (!fsSync.existsSync(dir)) {
        fsSync.mkdirSync(dir, { recursive: true });
      }
      fsSync.writeFileSync(cachePath, JSON.stringify(cache, null, 2), 'utf8');
    } catch (_) {}
  }

  function clearGpuCache(modelId) {
    try {
      const cachePath = getGpuCachePath();
      if (!modelId) {
        if (fsSync.existsSync(cachePath)) fsSync.unlinkSync(cachePath);
        vulkanFailedKeys.clear();
        return;
      }
      const cache = readGpuCache();
      let changed = false;
      const prefix = `${modelId}|`;
      for (const k of Object.keys(cache)) {
        if (k.startsWith(prefix)) {
          delete cache[k];
          changed = true;
        }
      }
      for (const k of Array.from(vulkanFailedKeys)) {
        if (k.startsWith(prefix)) vulkanFailedKeys.delete(k);
      }
      if (changed) {
        fsSync.writeFileSync(cachePath, JSON.stringify(cache, null, 2), 'utf8');
      }
    } catch (_) {}
  }

  function _log(level, message, extra) {
    if (typeof auditLog !== 'function') return;
    try {
      auditLog(Object.assign({
        level: level || 'ai',
        source: 'llama-server',
        message: String(message || '')
      }, extra || {}));
    } catch (_) {}
  }

  function resetIdleTimer() {
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
    idleTimer = setTimeout(() => {
      if (activeGenerations > 0) {
        resetIdleTimer();
        return;
      }
      stopServer(lastEmit).then(() => {
        _log('ai', 'llama-server disposed after idle timeout to free RAM.');
      }).catch(() => {});
    }, IDLE_DISPOSE_MS);
  }

  async function stopServer(emit) {
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
    for (const [reqId, ctrl] of activeControllers.entries()) {
      abortedRequests.add(reqId);
      try { ctrl.abort(); } catch (_) {}
    }
    activeControllers.clear();

    const oldProc = proc;
    proc = null;
    port = 0;
    apiKey = '';
    isReady = false;
    isLoading = false;
    startPromise = null;
    startingKey = '';
    activeModelId = '';
    activeModelPath = '';
    activeForceCpu = false;
    gpuStatus = createEmptyGpuStatus(false);

    if (oldProc) {
      await new Promise((resolve) => {
        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        const forceTimer = setTimeout(() => {
          try { oldProc.kill('SIGKILL'); } catch (_) {}
          done();
        }, 1500);
        oldProc.once('exit', () => {
          clearTimeout(forceTimer);
          done();
        });
        try {
          oldProc.kill('SIGTERM');
        } catch (_) {
          clearTimeout(forceTimer);
          done();
        }
      });
    }

    if (typeof emit === 'function') {
      emit({ type: 'disposed' });
    }
  }

  function waitForHealth(targetPort, token, childProc, stderrTail, timeoutMs = 120000) {
    const startedAt = Date.now();
    return new Promise((resolve, reject) => {
      let finished = false;
      const fail = (err) => {
        if (finished) return;
        finished = true;
        reject(err);
      };
      const onExit = (code, signal) => {
        const tail = stderrTail.slice(-8).join('\n').trim();
        fail(new Error(`llama-server exited prematurely (code=${code}, signal=${signal})${tail ? ': ' + tail : ''}`));
      };
      childProc.once('exit', onExit);

      const poll = () => {
        if (finished) return;
        if (Date.now() - startedAt > timeoutMs) {
          childProc.removeListener('exit', onExit);
          const tail = Array.isArray(stderrTail) ? stderrTail.slice(-8).join('\n').trim() : '';
          return fail(new Error(`llama-server health check timed out${tail ? ': ' + tail : ''}`));
        }
        const req = http.get({
          hostname: '127.0.0.1',
          port: targetPort,
          path: '/health',
          headers: { Authorization: `Bearer ${token}` },
          timeout: 2000
        }, (res) => {
          let body = '';
          res.on('data', (c) => { body += c; });
          res.on('end', () => {
            if (finished) return;
            if (res.statusCode === 200) {
              childProc.removeListener('exit', onExit);
              finished = true;
              return resolve();
            }
            setTimeout(poll, 250);
          });
        });
        req.on('error', () => {
          if (!finished) setTimeout(poll, 250);
        });
        req.on('timeout', () => {
          req.destroy();
        });
      };
      poll();
    });
  }

  function resolveModelGgufPath(modelId, basePath, modelMeta) {
    if (modelMeta && modelMeta.ggufPath && fsSync.existsSync(modelMeta.ggufPath)) {
      return modelMeta.ggufPath;
    }
    const rootDir = basePath || path.join(getWritableRootDir(), 'user', 'models', 'slm');
    const modelDir = path.join(rootDir, modelId);
    if (modelMeta && modelMeta.ggufFile) {
      const candidate = path.join(modelDir, modelMeta.ggufFile);
      if (fsSync.existsSync(candidate)) return candidate;
    }
    return findGgufFileInDir(modelDir, fsSync, path);
  }

  function resolveModelMmprojPath(modelId, basePath, modelMeta) {
    if (modelMeta && modelMeta.mmprojPath && fsSync.existsSync(modelMeta.mmprojPath)) {
      return modelMeta.mmprojPath;
    }
    const rootDir = basePath || path.join(getWritableRootDir(), 'user', 'models', 'slm');
    const modelDir = path.join(rootDir, modelId);
    return findMmprojFileInDir(modelDir, fsSync, path, modelMeta && modelMeta.mmprojFile);
  }

  async function ensureServer(modelId, basePath, modelMeta, emit, options = {}) {
    if (typeof emit === 'function') lastEmit = emit;
    const ggufPath = resolveModelGgufPath(modelId, basePath, modelMeta);
    const mmprojPath = resolveModelMmprojPath(modelId, basePath, modelMeta);
    if (!ggufPath) {
      const err = new Error(`No .gguf model file found for [${modelId}].`);
      if (typeof emit === 'function') {
        emit({ type: 'model-error', modelId, error: err.message, oom: false });
      }
      throw err;
    }

    const hasExplicitGpuLayers = modelMeta && modelMeta.gpuLayers !== undefined && modelMeta.gpuLayers !== null && modelMeta.gpuLayers !== '';
    const explicitGpuLayers = hasExplicitGpuLayers ? String(modelMeta.gpuLayers) : '';
    const requestedCpuOnly = Boolean((options && options.forceCpu) || (modelMeta && modelMeta.forceCpu) || explicitGpuLayers === '0');
    const rawCtxSize = Number((options && options.ctxSize) || (modelMeta && modelMeta.ctxSize)) || 4096;
    const ctxSize = Math.max(512, Math.min(262144, Math.round(rawCtxSize)));
    const modelBaseKey = `${modelId}|${ggufPath}`;
    const cacheKey = `${modelId}|${path.basename(ggufPath)}|${ctxSize}`;
    const gpuCache = options && options.retryGpu ? {} : readGpuCache();
    const cachedEntry = (!requestedCpuOnly && !hasExplicitGpuLayers && gpuCache[cacheKey]) ? gpuCache[cacheKey] : null;
    const shouldUseCpu = requestedCpuOnly || vulkanFailedKeys.has(modelBaseKey) || Boolean(cachedEntry && cachedEntry.mode === 'cpu');
    const cachedPartialLayers = (!shouldUseCpu && cachedEntry && cachedEntry.mode === 'partial' && Number(cachedEntry.gpuLayers) > 0)
      ? Number(cachedEntry.gpuLayers)
      : 0;

    if (isReady && proc && !proc.killed && activeModelId === modelId && activeModelPath === ggufPath && activeCtxSize === ctxSize && (!requestedCpuOnly || activeForceCpu)) {
      resetIdleTimer();
      return { port, apiKey };
    }

    const targetKey = `${modelId}|${ggufPath}|${ctxSize}|${shouldUseCpu ? 'cpu' : 'auto'}`;
    if (startPromise && startingKey === targetKey) {
      return startPromise;
    }

    const exe = findLlamaServerExecutable({ ROOT_DIR, getWritableRootDir, fsSync, path });
    if (!exe) {
      const err = new Error('LLAMA_ENGINE_MISSING: llama.cpp engine (llama-server) is not installed. Download it from the SLM Model Manager.');
      if (typeof emit === 'function') {
        emit({ type: 'model-error', modelId, error: err.message, oom: false });
      }
      throw err;
    }

    startingKey = targetKey;
    startPromise = (async () => {
      await stopServer(null);
      isLoading = true;
      isReady = false;
      activeModelId = modelId;
      activeModelPath = ggufPath;
      activeForceCpu = shouldUseCpu;
      activeCtxSize = ctxSize;

      if (typeof emit === 'function') {
        const modeHint = shouldUseCpu
          ? ' (CPU-only)'
          : (cachedPartialLayers > 0 ? ` (GPU partial: ${cachedPartialLayers} layers)` : '');
        emit({
          type: 'model-loading',
          modelId,
          message: `Starting llama.cpp server [${modelId}]${modeHint}...`
        });
      }

      const parseGpuDiagnosticLine = (rawLine, targetGpu) => {
        if (!rawLine || !targetGpu) return;
        const trimmed = String(rawLine).replace(/\x1b\[[0-9;]*m/g, '').trim();
        if (!trimmed) return;

        const isDiagLine = /ggml_vulkan|ggml_cuda|ggml_metal|load_backend:|using device|offloaded\s+\d+\s*\/\s*\d+|buffer\s+size\s*=/i.test(trimmed);
        if (isDiagLine) {
          _log('ai', trimmed);
        }

        if (targetGpu.forceCpu) return;

        // Modern llama.cpp: "load_backend: loaded Vulkan backend from ..."
        const loadBackendMatch = trimmed.match(/load_backend:\s*loaded\s+([A-Za-z0-9_+-]+)\s+backend/i);
        if (loadBackendMatch) {
          const bName = loadBackendMatch[1];
          if (!/cpu/i.test(bName) && !targetGpu.backend) {
            targetGpu.backend = bName;
          }
        }

        // Modern llama.cpp: "using device Vulkan0 (NVIDIA GeForce RTX 3060) - 8191 MiB free"
        const usingDevMatch = trimmed.match(/using\s+device\s+(Vulkan\d*|CUDA\d*|Metal|MTL\d*|ROCm\d*|SYCL\d*|CPU)\s*\(([^)]+)\)/i);
        if (usingDevMatch) {
          const rawBackend = usingDevMatch[1].toUpperCase();
          const devName = usingDevMatch[2].trim();
          if (rawBackend === 'CPU') {
            if (!targetGpu.backend) targetGpu.backend = 'CPU';
          } else {
            if (rawBackend.startsWith('VULKAN')) targetGpu.backend = 'Vulkan';
            else if (rawBackend.startsWith('CUDA')) targetGpu.backend = 'CUDA';
            else if (rawBackend.startsWith('METAL') || rawBackend.startsWith('MTL')) targetGpu.backend = 'Metal';
            else if (rawBackend.startsWith('ROCM')) targetGpu.backend = 'ROCm';
            else if (rawBackend.startsWith('SYCL')) targetGpu.backend = 'SYCL';
            if (devName && (!targetGpu.deviceName || /llvmpipe|swiftshader|basic render/i.test(targetGpu.deviceName))) {
              targetGpu.deviceName = devName;
            }
          }
        }

        // Vulkan device discovery: e.g. "ggml_vulkan: 0 = NVIDIA GeForce RTX 3060 (NVIDIA) | uma: 0 ..."
        const vkMatch = trimmed.match(/ggml_vulkan:\s*\d+\s*=\s*([^|(\r\n]+(?:\([^)]*\))?)/i);
        if (vkMatch) {
          const devName = vkMatch[1].trim();
          if (!targetGpu.backend) targetGpu.backend = 'Vulkan';
          if (!targetGpu.deviceName || /llvmpipe|swiftshader|basic render/i.test(targetGpu.deviceName)) {
            targetGpu.deviceName = devName;
          }
        }

        // CUDA device discovery
        if (/ggml_cuda_init:\s*found\s+\d+\s+CUDA\s+devices/i.test(trimmed)) {
          if (!targetGpu.backend) targetGpu.backend = 'CUDA';
        }
        const cudaDevMatch = trimmed.match(/\bDevice\s+\d+:\s*([^,\r\n]+)/i);
        if (cudaDevMatch && (!targetGpu.backend || targetGpu.backend === 'CUDA')) {
          targetGpu.backend = 'CUDA';
          if (!targetGpu.deviceName) targetGpu.deviceName = cudaDevMatch[1].trim();
        }

        // Metal device discovery
        const metalMatch = trimmed.match(/ggml_metal[^:]*:.*GPU name:\s*(.+)$/i);
        if (metalMatch) {
          targetGpu.backend = 'Metal';
          if (!targetGpu.deviceName) targetGpu.deviceName = metalMatch[1].trim();
        }

        // Model layer count: e.g. "print_info: n_layer = 42"
        const nLayerMatch = trimmed.match(/\bn_layer\s*=\s*(\d+)/i);
        if (nLayerMatch && targetGpu.totalLayers === null) {
          targetGpu.totalLayers = Number(nLayerMatch[1]);
        }

        // Layer offloading: e.g. "llm_load_tensors: offloaded 33/33 layers to GPU"
        const offloadMatch = trimmed.match(/offloaded\s+(\d+)\s*\/\s*(\d+)\s+layers\s+to\s+GPU/i);
        if (offloadMatch) {
          const offloaded = Number(offloadMatch[1]);
          const total = Number(offloadMatch[2]);
          targetGpu.offloadedLayers = offloaded;
          targetGpu.totalLayers = total;
          if (offloaded > 0) {
            targetGpu.mode = (total > 0 && offloaded < total) ? 'partial' : 'gpu';
            if (!targetGpu.backend) targetGpu.backend = 'GPU';
          } else {
            targetGpu.mode = 'cpu';
            targetGpu.backend = 'CPU';
          }
        }

        // GPU buffer allocation: e.g. "Vulkan0 buffer size = 2145.32 MiB" or "CUDA0 model buffer size = 2.10 GiB"
        const bufMatch = trimmed.match(/\b(Vulkan\d*|CUDA\d*|Metal|MTL\d*|ROCm\d*|SYCL\d*)\s+(?:model\s+|kv\s+|compute\s+)?buffer\s+size\s*=\s*([\d.]+)\s*(MiB|GiB|MB|GB)/i);
        if (bufMatch) {
          const rawBackend = bufMatch[1].toUpperCase();
          const val = parseFloat(bufMatch[2]);
          const unit = bufMatch[3].toLowerCase();
          if (Number.isFinite(val) && val > 0) {
            const mb = (unit === 'gib' || unit === 'gb') ? val * 1024 : val;
            targetGpu.vramMB = Math.round(((targetGpu.vramMB || 0) + mb) * 10) / 10;
          }
          if (rawBackend.startsWith('VULKAN')) targetGpu.backend = 'Vulkan';
          else if (rawBackend.startsWith('CUDA')) targetGpu.backend = 'CUDA';
          else if (rawBackend.startsWith('METAL') || rawBackend.startsWith('MTL')) targetGpu.backend = 'Metal';
          else if (rawBackend.startsWith('ROCM')) targetGpu.backend = 'ROCm';
          else if (rawBackend.startsWith('SYCL')) targetGpu.backend = 'SYCL';
          if (targetGpu.mode === 'unknown') targetGpu.mode = 'gpu';
        }
      };

      const spawnAndWait = async (forceCpu, healthTimeoutMs = 120000, fallbackReason = '', overrideGpuLayers = 0) => {
        const nextPort = await getFreePort();
        const nextKey = crypto.randomBytes(24).toString('hex');
        const nextGpu = createEmptyGpuStatus(forceCpu);
        if (fallbackReason) nextGpu.fallbackReason = fallbackReason;
        gpuStatus = nextGpu;

        const args = [
          '-m', ggufPath,
          '--host', '127.0.0.1',
          '--port', String(nextPort),
          '--api-key', nextKey,
          '-c', String(ctxSize),
          '--no-webui'
        ];
        if (mmprojPath) {
          args.push('--mmproj', mmprojPath);
        }
        if (forceCpu) {
          args.push('-ngl', '0', '--device', 'none');
        } else if (overrideGpuLayers > 0) {
          args.push('-ngl', String(overrideGpuLayers));
        } else if (hasExplicitGpuLayers) {
          args.push('-ngl', explicitGpuLayers);
        }

        const exeDir = path.dirname(exe.path);
        const env = Object.assign({}, process.env);
        if (process.platform === 'linux') {
          env.LD_LIBRARY_PATH = env.LD_LIBRARY_PATH ? `${exeDir}:${env.LD_LIBRARY_PATH}` : exeDir;
        } else if (process.platform === 'darwin') {
          env.DYLD_LIBRARY_PATH = env.DYLD_LIBRARY_PATH ? `${exeDir}:${env.DYLD_LIBRARY_PATH}` : exeDir;
        }

        const stderrTail = [];
        const child = spawnFn(exe.path, args, {
          cwd: exeDir,
          env,
          stdio: ['ignore', 'pipe', 'pipe'],
          windowsHide: true
        });

        proc = child;
        port = nextPort;
        apiKey = nextKey;
        isLoading = true;
        isReady = false;

        let stdoutBuf = '';
        let stderrBuf = '';
        child.stdout.on('data', (chunk) => {
          stdoutBuf += String(chunk || '');
          const lines = stdoutBuf.split(/\r?\n/);
          stdoutBuf = lines.pop() || '';
          for (const line of lines) {
            if (line) parseGpuDiagnosticLine(line, nextGpu);
          }
        });

        child.stderr.on('data', (chunk) => {
          stderrBuf += String(chunk || '');
          const lines = stderrBuf.split(/\r?\n/);
          stderrBuf = lines.pop() || '';
          for (const line of lines) {
            if (!line) continue;
            stderrTail.push(line);
            if (stderrTail.length > 40) stderrTail.shift();
            parseGpuDiagnosticLine(line, nextGpu);
          }
        });

        child.on('exit', (code) => {
          if (proc === child) {
            proc = null;
            isReady = false;
            isLoading = false;
            if (code && code !== 0) {
              _log('error', `llama-server exited unexpectedly with code ${code}`);
            }
            if (typeof lastEmit === 'function') {
              try { lastEmit({ type: 'disposed' }); } catch (_) {}
            }
          }
        });

        try {
          await waitForHealth(nextPort, nextKey, child, stderrTail, healthTimeoutMs);
          return { port: nextPort, apiKey: nextKey, startupLogTail: stderrTail.slice(-15) };
        } catch (err) {
          if (proc === child) {
            proc = null;
          }
          try {
            if (!child.killed) child.kill('SIGTERM');
          } catch (_) {}
          throw err;
        }
      };

      try {
        let result;
        if (shouldUseCpu) {
          const reason = requestedCpuOnly
            ? 'CPU-only mode configured'
            : 'Bypassed GPU (cached CPU fallback from previous GPU failure)';
          if (!requestedCpuOnly) {
            _log('ai', `Bypassing GPU activation for [${modelId}]; using cached CPU-only mode.`);
          }
          result = await spawnAndWait(true, 120000, reason);
        } else if (cachedPartialLayers > 0) {
          _log('ai', `Using cached partial GPU offload (${cachedPartialLayers} layers) for [${modelId}].`);
          try {
            result = await spawnAndWait(false, 45000, `Cached partial GPU offload (${cachedPartialLayers} layers)`, cachedPartialLayers);
          } catch (partialCachedErr) {
            const errMsg = String(partialCachedErr && (partialCachedErr.message || partialCachedErr));
            _log('error', `Cached partial GPU offload (${cachedPartialLayers} layers) failed for [${modelId}]: ${errMsg}`);
            _log('ai', `Falling back to CPU-only mode for [${modelId}] and saving to cache.`);
            vulkanFailedKeys.add(modelBaseKey);
            writeGpuCacheEntry(cacheKey, { mode: 'cpu', reason: 'Cached partial GPU offload failed' });
            if (typeof emit === 'function') {
              emit({
                type: 'model-loading',
                modelId,
                message: `GPU offload failed for [${modelId}]; falling back to CPU-only mode...`
              });
            }
            activeForceCpu = true;
            result = await spawnAndWait(true, 120000, 'Partial GPU offload failed; fell back to CPU-only');
          }
        } else {
          try {
            result = await spawnAndWait(false, 45000);
          } catch (firstErr) {
            const firstErrStr = String(firstErr && (firstErr.message || firstErr));
            _log('error', `llama-server GPU/Vulkan startup failed for [${modelId}]: ${firstErrStr}`);

            const observedTotal = gpuStatus && typeof gpuStatus.totalLayers === 'number' && gpuStatus.totalLayers > 0
              ? gpuStatus.totalLayers
              : 0;
            const partialLayers = !hasExplicitGpuLayers
              ? (observedTotal > 0 ? Math.max(4, Math.floor(observedTotal * 0.5)) : 16)
              : 0;

            if (partialLayers > 0) {
              _log('ai', `Retrying llama-server for [${modelId}] with partial GPU offload (-ngl ${partialLayers})...`);
              if (typeof emit === 'function') {
                emit({
                  type: 'model-loading',
                  modelId,
                  message: `Full GPU offload failed for [${modelId}]; retrying with ${partialLayers} GPU layers...`
                });
              }
              try {
                result = await spawnAndWait(false, 45000, `Reduced to ${partialLayers} GPU layers after full GPU failure`, partialLayers);
                writeGpuCacheEntry(cacheKey, { mode: 'partial', gpuLayers: partialLayers, reason: 'Full GPU offload failed' });
                _log('ai', `Saved partial GPU offload (-ngl ${partialLayers}) for [${modelId}] to persistent cache.`);
              } catch (partialErr) {
                const partialErrStr = String(partialErr && (partialErr.message || partialErr));
                _log('error', `Partial GPU offload (-ngl ${partialLayers}) also failed for [${modelId}]: ${partialErrStr}`);
                _log('ai', `Falling back to CPU-only mode (-ngl 0 --device none) for [${modelId}] and saving to cache.`);
                vulkanFailedKeys.add(modelBaseKey);
                writeGpuCacheEntry(cacheKey, { mode: 'cpu', reason: 'Full and partial GPU offload failed' });
                if (typeof emit === 'function') {
                  emit({
                    type: 'model-loading',
                    modelId,
                    message: `GPU offload failed for [${modelId}]; retrying in CPU-only mode...`
                  });
                }
                activeForceCpu = true;
                result = await spawnAndWait(true, 120000, 'GPU and partial offload failed; fell back to CPU-only');
              }
            } else {
              _log('ai', `Retrying llama-server for [${modelId}] in CPU-only mode (-ngl 0 --device none) and saving to cache.`);
              vulkanFailedKeys.add(modelBaseKey);
              writeGpuCacheEntry(cacheKey, { mode: 'cpu', reason: 'GPU startup failed' });
              if (typeof emit === 'function') {
                emit({
                  type: 'model-loading',
                  modelId,
                  message: `Vulkan/GPU startup failed for [${modelId}]; retrying in CPU-only mode...`
                });
              }
              activeForceCpu = true;
              result = await spawnAndWait(true, 120000, 'Vulkan/GPU startup failed; fell back to CPU-only');
            }
          }
        }

        isLoading = false;
        isReady = true;
        startPromise = null;
        startingKey = '';
        resetIdleTimer();
        const gpuSnapshot = Object.assign({}, gpuStatus);
        let execSummary = 'CPU-only';
        if (gpuSnapshot.mode === 'gpu' || gpuSnapshot.mode === 'partial') {
          const prefix = gpuSnapshot.mode === 'partial' ? 'Partial GPU' : 'GPU';
          const backendPart = gpuSnapshot.backend || 'GPU';
          const devPart = gpuSnapshot.deviceName ? ` (${gpuSnapshot.deviceName})` : '';
          const layersPart = gpuSnapshot.totalLayers !== null ? `, ${gpuSnapshot.offloadedLayers}/${gpuSnapshot.totalLayers} layers` : '';
          const vramPart = gpuSnapshot.vramMB ? `, ~${Math.round(gpuSnapshot.vramMB)} MB VRAM` : '';
          execSummary = `${prefix}: ${backendPart}${devPart}${layersPart}${vramPart}`;
        } else if (gpuSnapshot.mode === 'unknown') {
          execSummary = gpuSnapshot.backend ? `${gpuSnapshot.backend} (unverified)` : 'Compute mode unknown';
        }
        _log('ai', `llama-server ready for [${modelId}] on 127.0.0.1:${result.port} [${execSummary}]`, { payload: { gpu: gpuSnapshot, startupLogTail: result.startupLogTail || [] } });
        if (typeof emit === 'function') {
          emit({ type: 'model-ready', modelId, gpu: gpuSnapshot });
        }
        return result;
      } catch (err) {
        const errStr = String(err && (err.message || err));
        const isOom = /out of memory|failed to allocate|cuda_error_out_of_memory|vk::outofdevicememory|bad_alloc/i.test(errStr);
        await stopServer(null);
        if (typeof emit === 'function') {
          emit({ type: 'model-error', modelId, error: errStr, oom: isOom });
        }
        throw err;
      }
    })();

    return startPromise;
  }

  function buildChatMessages(data) {
    if (Array.isArray(data.messages) && data.messages.length > 0) {
      return data.messages.map(m => ({
        role: m.role || 'user',
        content: Array.isArray(m.content) ? m.content : String(m.content || '')
      }));
    }
    const msgs = [];
    if (data.systemPrompt) {
      msgs.push({ role: 'system', content: String(data.systemPrompt) });
    }
    const userContent = Array.isArray(data.userContent)
      ? data.userContent
      : String(data.userPrompt || data.prompt || '');
    msgs.push({ role: 'user', content: userContent });
    return msgs;
  }

  async function generate(data, emit) {
    const requestId = data.requestId || (`req-${Date.now()}`);
    const modelId = data.modelId || activeModelId;
    activeGenerations++;

    try {
      const serverInfo = await ensureServer(modelId, data.basePath, data.modelMeta, emit, { forceCpu: Boolean(data.forceCpu), ctxSize: data.ctxSize });
      if (abortedRequests.has(requestId)) {
        abortedRequests.delete(requestId);
        emit({ type: 'generate-aborted', requestId });
        return;
      }

      const messages = buildChatMessages(data);
      const assistantPrefix = String(data.assistantPrefix || '');
      const maxTokens = Number(data.maxNewTokens) || 384;
      const temperature = typeof data.temperature === 'number' ? data.temperature : 0.35;
      const topK = Number(data.topK) || 40;
      const repeatPenalty = Number(data.repetitionPenalty) || 1.1;
      const stopSequences = Array.isArray(data.stopSequences) ? data.stopSequences.filter(Boolean) : [];
      const stopOnJsonComplete = Boolean(data.stopOnJsonComplete || (assistantPrefix && (assistantPrefix.includes('[') || assistantPrefix.includes('{'))));
      const enableThinking = Boolean(data.enableThinking);

      const bodyObj = {
        messages,
        stream: true,
        return_progress: true,
        stream_options: {
          include_usage: true
        },
        max_tokens: maxTokens,
        temperature,
        top_k: topK,
        repeat_penalty: repeatPenalty,
        chat_template_kwargs: {
          enable_thinking: enableThinking
        }
      };
      if (stopSequences.length > 0) {
        bodyObj.stop = stopSequences;
      }
      if (data.jsonSchema && typeof data.jsonSchema === 'object') {
        bodyObj.response_format = {
          type: 'json_schema',
          json_schema: { schema: data.jsonSchema }
        };
      } else if (assistantPrefix.trim() === '{') {
        bodyObj.response_format = { type: 'json_object' };
      }

      const controller = new AbortController();
      activeControllers.set(requestId, controller);

      const genStartTime = Date.now();
      let firstTokenTime = 0;
      let tokenCount = 0;
      let promptTokens = 0;
      let promptProcessed = 0;
      let promptCached = 0;
      let promptDurationMs = 0;
      let lastProgressEmitAt = 0;
      let partialText = '';
      let reasoningText = '';
      let hasStreamedReasoning = false;
      let hasStreamedContent = false;
      let earlyStopped = false;

      const sendCompletionRequest = (reqBodyObj) => {
        const payloadStr = JSON.stringify(reqBodyObj);
        return new Promise((resolve, reject) => {
          const req = http.request({
            hostname: '127.0.0.1',
            port: serverInfo.port,
            path: '/v1/chat/completions',
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Content-Length': Buffer.byteLength(payloadStr),
              Authorization: `Bearer ${serverInfo.apiKey}`
            }
          }, (res) => {
            if (res.statusCode && res.statusCode >= 400) {
              let errBody = '';
              res.on('data', c => { errBody += c; });
              res.on('end', () => {
                const err = new Error(`llama-server HTTP ${res.statusCode}: ${errBody.slice(0, 300)}`);
                err.statusCode = res.statusCode;
                reject(err);
              });
              return;
            }

            let sseBuffer = '';
            res.on('data', (chunk) => {
              if (abortedRequests.has(requestId) || earlyStopped) return;
              sseBuffer += chunk.toString('utf8');
              const lines = sseBuffer.split(/\r?\n/);
              sseBuffer = lines.pop() || '';

              for (const line of lines) {
                const trimmedLine = line.trim();
                if (!trimmedLine || !trimmedLine.startsWith('data:')) continue;
                const dataPart = trimmedLine.slice(5).trim();
                if (dataPart === '[DONE]') continue;

                let parsed;
                try {
                  parsed = JSON.parse(dataPart);
                } catch (_) {
                  continue;
                }
                if (parsed && parsed.usage && Number(parsed.usage.prompt_tokens) > 0) {
                  promptTokens = Math.round(Number(parsed.usage.prompt_tokens));
                }
                if (parsed && parsed.timings && typeof parsed.timings === 'object') {
                  const tn = Number(parsed.timings.prompt_n) || 0;
                  const tc = Number(parsed.timings.cache_n) || 0;
                  if (tc > promptCached) promptCached = Math.round(tc);
                  if (tn + tc > promptTokens) promptTokens = Math.round(tn + tc);
                  if (Number(parsed.timings.prompt_ms) > 0) promptDurationMs = Math.round(Number(parsed.timings.prompt_ms));
                }
                if (parsed && parsed.prompt_progress && typeof parsed.prompt_progress === 'object') {
                  const pp = parsed.prompt_progress;
                  const total = Math.max(0, Math.round(Number(pp.total) || 0));
                  const processed = Math.max(0, Math.round(Number(pp.processed) || 0));
                  const cache = Math.max(0, Math.round(Number(pp.cache) || 0));
                  const timeMs = Math.max(0, Math.round(Number(pp.time_ms) || 0));
                  if (total > 0) promptTokens = total;
                  if (processed > promptProcessed) promptProcessed = processed;
                  if (cache > promptCached) promptCached = cache;
                  if (timeMs > promptDurationMs) promptDurationMs = timeMs;
                  const nowTs = Date.now();
                  if (nowTs - lastProgressEmitAt >= 100 || (total > 0 && processed >= total)) {
                    lastProgressEmitAt = nowTs;
                    emit({
                      type: 'generate-progress',
                      requestId,
                      phase: 'reading',
                      promptTokens: promptTokens || total,
                      promptProcessed: promptProcessed || processed,
                      promptCached: promptCached || cache,
                      promptTimeMs: timeMs
                    });
                  }
                }
                const choice = parsed && parsed.choices && parsed.choices[0];
                const deltaObj = choice && choice.delta ? choice.delta : null;
                let delta = (deltaObj && typeof deltaObj.content === 'string')
                  ? deltaObj.content
                  : (choice && choice.message && typeof choice.message.content === 'string' ? choice.message.content : '');
                const reasoningDelta = (deltaObj && typeof deltaObj.reasoning_content === 'string')
                  ? deltaObj.reasoning_content
                  : (choice && choice.message && typeof choice.message.reasoning_content === 'string' ? choice.message.reasoning_content : '');
                if (reasoningDelta && enableThinking) {
                  reasoningText += reasoningDelta;
                  if (delta) {
                    const open = hasStreamedReasoning ? '' : '<think>';
                    delta = open + reasoningDelta + '</think>\n\n' + delta;
                    hasStreamedReasoning = true;
                    hasStreamedContent = true;
                  } else {
                    delta = hasStreamedReasoning ? reasoningDelta : ('<think>' + reasoningDelta);
                    hasStreamedReasoning = true;
                  }
                } else {
                  if (reasoningDelta) reasoningText += reasoningDelta;
                  if (delta) {
                    if (enableThinking && hasStreamedReasoning && !hasStreamedContent) {
                      delta = '</think>\n\n' + delta;
                    }
                    hasStreamedContent = true;
                  }
                }
                if (!delta) continue;

                tokenCount++;
                if (!firstTokenTime) firstTokenTime = Date.now();
                partialText += delta;

                let effectiveText = partialText;
                if (stopOnJsonComplete && effectiveText.length > 8) {
                  const jsonEnd = checkBalancedJsonEnd(effectiveText.trimStart());
                  if (jsonEnd > 0) {
                    const leadingWs = effectiveText.length - effectiveText.trimStart().length;
                    effectiveText = effectiveText.slice(0, leadingWs + jsonEnd);
                    partialText = effectiveText;
                    earlyStopped = true;
                  }
                }

                const curSpeed = firstTokenTime
                  ? (tokenCount / Math.max(0.05, (Date.now() - firstTokenTime) / 1000))
                  : 0;
                emit({
                  type: 'generate-token',
                  requestId,
                  token: delta,
                  partialText: effectiveText,
                  tokenCount,
                  tokensPerSec: Math.round(curSpeed * 10) / 10
                });

                if (earlyStopped) {
                  req.destroy();
                  resolve();
                  return;
                }
              }
            });

            res.on('end', () => resolve());
            res.on('error', (err) => {
              if (earlyStopped || abortedRequests.has(requestId)) resolve();
              else reject(err);
            });
          });

          controller.signal.addEventListener('abort', () => {
            req.destroy();
            resolve();
          }, { once: true });

          req.on('error', (err) => {
            if (earlyStopped || abortedRequests.has(requestId)) resolve();
            else reject(err);
          });

          req.write(payloadStr);
          req.end();
        });
      };

      try {
        await sendCompletionRequest(bodyObj);
      } catch (reqErr) {
        const sc = reqErr && reqErr.statusCode;
        if (!abortedRequests.has(requestId) && (sc === 400 || sc === 422 || sc === 500) && (bodyObj.chat_template_kwargs || bodyObj.response_format || bodyObj.return_progress || bodyObj.stream_options || (bodyObj.messages && bodyObj.messages.some(m => m && m.role === 'system')))) {
          const fallbackBody = Object.assign({}, bodyObj);
          delete fallbackBody.chat_template_kwargs;
          delete fallbackBody.response_format;
          delete fallbackBody.return_progress;
          delete fallbackBody.stream_options;
          if (Array.isArray(fallbackBody.messages) && fallbackBody.messages.some(m => m && m.role === 'system')) {
            const sysParts = [];
            const folded = [];
            for (const m of fallbackBody.messages) {
              if (!m) continue;
              if (m.role === 'system') {
                if (m.content) sysParts.push(String(m.content).trim());
              } else {
                folded.push({ role: m.role, content: m.content });
              }
            }
            if (sysParts.length > 0 && folded.length > 0 && folded[0].role === 'user') {
              folded[0].content = sysParts.join('\n') + '\n\n' + String(folded[0].content || '');
            }
            fallbackBody.messages = folded;
          }
          partialText = '';
          reasoningText = '';
          hasStreamedReasoning = false;
          hasStreamedContent = false;
          tokenCount = 0;
          promptTokens = 0;
          promptProcessed = 0;
          promptCached = 0;
          promptDurationMs = 0;
          lastProgressEmitAt = 0;
          await sendCompletionRequest(fallbackBody);
        } else {
          throw reqErr;
        }
      }

      resetIdleTimer();

      if (abortedRequests.has(requestId)) {
        abortedRequests.delete(requestId);
        emit({ type: 'generate-aborted', requestId, partialText });
        return;
      }

      if (enableThinking && hasStreamedReasoning && !hasStreamedContent && !/<\/think>/i.test(partialText)) {
        partialText += '\n</think>';
      }
      let finalText = String(partialText || '').trim();
      if (!finalText && reasoningText) {
        finalText = String(reasoningText).trim();
        _log('ai', `llama-server produced reasoning_content without content for [${modelId}]; returning reasoning fallback.`);
      }
      if (!finalText) {
        _log('error', `llama-server returned empty output for [${modelId}] (tokenCount=${tokenCount}).`);
      }
      const totalDurationMs = Math.max(1, Date.now() - genStartTime);
      const genSeconds = firstTokenTime
        ? Math.max(0.05, (Date.now() - firstTokenTime) / 1000)
        : (totalDurationMs / 1000);
      const finalSpeed = tokenCount > 0 ? Math.round((tokenCount / genSeconds) * 10) / 10 : 0;

      emit({
        type: 'generate-result',
        requestId,
        modelId,
        text: finalText,
        tokenCount,
        promptTokens,
        promptCached,
        promptDurationMs,
        tokensPerSec: finalSpeed,
        durationMs: totalDurationMs
      });
    } catch (err) {
      if (abortedRequests.has(requestId)) {
        abortedRequests.delete(requestId);
        emit({ type: 'generate-aborted', requestId });
      } else {
        emit({
          type: 'generate-error',
          requestId,
          error: (err && err.message) ? err.message : String(err)
        });
      }
    } finally {
      activeControllers.delete(requestId);
      activeGenerations = Math.max(0, activeGenerations - 1);
      resetIdleTimer();
    }
  }

  function abort(requestId) {
    if (!requestId) return;
    abortedRequests.add(requestId);
    const ctrl = activeControllers.get(requestId);
    if (ctrl) {
      try { ctrl.abort(); } catch (_) {}
    }
  }

  return {
    ensureServer,
    stopServer,
    generate,
    abort,
    clearGpuCache,
    isRunning: () => Boolean(proc && !proc.killed),
    getActiveModelId: () => activeModelId,
    getState: () => ({
      running: Boolean(proc && !proc.killed),
      pid: proc && !proc.killed && proc.pid ? proc.pid : 0,
      port: proc && !proc.killed ? port : 0,
      isReady: Boolean(isReady && proc && !proc.killed),
      isLoading: Boolean(isLoading),
      modelId: activeModelId || '',
      ggufFile: activeModelPath ? path.basename(activeModelPath) : '',
      activeGenerations,
      gpu: Object.assign({}, gpuStatus)
    })
  };
}

module.exports = {
  getLlamaToolsDir,
  findLlamaServerExecutable,
  findGgufFileInDir,
  findMmprojFileInDir,
  detectMmprojModalities,
  createLlamaServerHost
};
