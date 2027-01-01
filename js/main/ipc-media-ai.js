// Media converter, Whisper, and SLM IPC handlers extracted from electron-main.js
'use strict';

const os = require('os');
const { parseZipEntries, normalizeZipEntryPath } = require('./zip-utils');
const { extractTarGz } = require('./tar-utils');
const { getLlamaToolsDir, findLlamaServerExecutable, findGgufFileInDir, findMmprojFileInDir, detectMmprojModalities } = require('./llama-server-host');

function registerMediaAiIpc(ctx) {
  const {
    BrowserWindow,
    dialog,
    ipcMain,
    shell,
    fs,
    fsSync,
    path,
    http,
    https,
    spawn,
    ROOT_DIR,
    PAGE_FILES,
    getWritableRootDir
  } = ctx;

  const _activeMediaJobs = new Map(); // jobId -> { process, outputPath }

function _findFfmpegExecutable() {
  const isWin = process.platform === 'win32';
  const exeName = isWin ? 'ffmpeg.exe' : 'ffmpeg';
  const writableRoot = getWritableRootDir();

  // 1. Check user/tools/ffmpeg/
  const userToolPath = path.join(writableRoot, 'user', 'tools', 'ffmpeg', exeName);
  if (fsSync.existsSync(userToolPath)) {
    return { path: userToolPath, isUserTools: true };
  }

  // 2. Check ROOT_DIR/tools/ffmpeg/ or ROOT_DIR/bin/
  const appToolPath = path.join(ROOT_DIR, 'tools', 'ffmpeg', exeName);
  if (fsSync.existsSync(appToolPath)) {
    return { path: appToolPath, isUserTools: false };
  }
  const appBinPath = path.join(ROOT_DIR, 'bin', exeName);
  if (fsSync.existsSync(appBinPath)) {
    return { path: appBinPath, isUserTools: false };
  }

  // 3. Check system PATH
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

function _findFfprobeExecutable() {
  const isWin = process.platform === 'win32';
  const exeName = isWin ? 'ffprobe.exe' : 'ffprobe';
  const writableRoot = getWritableRootDir();

  const userToolPath = path.join(writableRoot, 'user', 'tools', 'ffmpeg', exeName);
  if (fsSync.existsSync(userToolPath)) return userToolPath;

  const appToolPath = path.join(ROOT_DIR, 'tools', 'ffmpeg', exeName);
  if (fsSync.existsSync(appToolPath)) return appToolPath;

  const appBinPath = path.join(ROOT_DIR, 'bin', exeName);
  if (fsSync.existsSync(appBinPath)) return appBinPath;

  const envPath = process.env.PATH || '';
  const pathDirs = envPath.split(path.delimiter);
  for (const dir of pathDirs) {
    if (!dir) continue;
    const candidate = path.join(dir, exeName);
    try {
      if (fsSync.existsSync(candidate)) return candidate;
    } catch (_) {}
  }
  return null;
}

function _downloadBufferWithRedirect(url, onProgress, maxRedirects = 5) {
  return new Promise((resolve, reject) => {
    if (maxRedirects <= 0) return reject(new Error('Too many redirects'));
    const client = url.startsWith('https:') ? https : http;
    const req = client.get(url, { headers: { 'User-Agent': 'ClassManagementTools/1.0' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        let nextUrl = res.headers.location;
        if (!nextUrl.startsWith('http://') && !nextUrl.startsWith('https://')) {
          const parsed = new URL(url);
          nextUrl = new URL(nextUrl, parsed.origin).href;
        }
        return resolve(_downloadBufferWithRedirect(nextUrl, onProgress, maxRedirects - 1));
      }
      if (res.statusCode !== 200) {
        return reject(new Error(`Download failed with HTTP ${res.statusCode}`));
      }

      const totalBytes = parseInt(res.headers['content-length'] || '0', 10);
      let loadedBytes = 0;
      const chunks = [];

      res.on('data', (chunk) => {
        chunks.push(chunk);
        loadedBytes += chunk.length;
        if (typeof onProgress === 'function') {
          const percent = totalBytes > 0 ? Math.min(100, Math.round((loadedBytes / totalBytes) * 1000) / 10) : 0;
          onProgress({ loadedBytes, totalBytes, percent });
        }
      });

      res.on('end', () => {
        resolve(Buffer.concat(chunks));
      });

      res.on('error', (err) => {
        reject(err);
      });
    });

    req.on('error', (err) => {
      reject(err);
    });
  });
}

function _fetchJsonWithRedirect(url, maxRedirects = 5) {
  return new Promise((resolve, reject) => {
    if (maxRedirects <= 0) return reject(new Error('Too many redirects'));
    const client = url.startsWith('https:') ? https : http;
    const req = client.get(url, { headers: { 'User-Agent': 'ClassManagementTools/1.0', 'Accept': 'application/json' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        let nextUrl = res.headers.location;
        if (!nextUrl.startsWith('http://') && !nextUrl.startsWith('https://')) {
          const parsed = new URL(url);
          nextUrl = new URL(nextUrl, parsed.origin).href;
        }
        res.resume();
        return resolve(_fetchJsonWithRedirect(nextUrl, maxRedirects - 1));
      }
      if (res.statusCode !== 200) {
        res.resume();
        const err = new Error(`HTTP ${res.statusCode}`);
        err.statusCode = res.statusCode;
        return reject(err);
      }
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
        } catch (parseErr) {
          reject(new Error('Invalid JSON response from Hugging Face'));
        }
      });
      res.on('error', reject);
    });
    req.setTimeout(12000, () => {
      req.destroy(new Error('Request timed out'));
    });
    req.on('error', reject);
  });
}

function _parseHfRepoInput(raw) {
  const input = String(raw || '').trim();
  if (!input) return '';
  let cleaned = input.replace(/^https?:\/\/(www\.)?(huggingface\.co|hf-mirror\.com)\//i, '');
  cleaned = cleaned.split(/[?#]/)[0].replace(/^\/+|\/+$/g, '');
  const parts = cleaned.split('/').filter(Boolean);
  if (parts.length < 2) return '';
  const owner = parts[0];
  const repo = parts[1];
  if (!/^[a-zA-Z0-9._-]+$/.test(owner) || !/^[a-zA-Z0-9._-]+$/.test(repo)) return '';
  if (owner === '..' || repo === '..') return '';
  return `${owner}/${repo}`;
}

function _parseOnnxVariantFromName(fname) {
  const base = fname.slice(0, -5);
  const suffixes = [
    ['_q4f16', 'q4f16'],
    ['_q4', 'q4'],
    ['_int8', 'int8'],
    ['_uint8', 'uint8'],
    ['_quantized', 'q8'],
    ['_fp16', 'fp16']
  ];
  for (const [suf, dt] of suffixes) {
    if (base.endsWith(suf)) {
      return { dtype: dt, modelFileName: base.slice(0, -suf.length) || 'model' };
    }
  }
  return { dtype: 'fp32', modelFileName: base || 'model' };
}

function _hasValidGgufMagic(filePath) {
  let fd = null;
  try {
    fd = fsSync.openSync(filePath, 'r');
    const buf = Buffer.alloc(4);
    const bytesRead = fsSync.readSync(fd, buf, 0, 4, 0);
    if (bytesRead < 4) return false;
    return buf[0] === 0x47 && buf[1] === 0x47 && buf[2] === 0x55 && buf[3] === 0x46; // 'GGUF'
  } catch (_) {
    return false;
  } finally {
    if (fd !== null) {
      try { fsSync.closeSync(fd); } catch (_) {}
    }
  }
}

function _downloadFileWithRedirect(url, destPath, onChunk, maxRedirects = 5, cancelState = null, startOffset = 0) {
  return new Promise((resolve, reject) => {
    if (cancelState && cancelState.cancelled) {
      const cancelErr = new Error(cancelState.paused ? 'Download paused' : 'Download cancelled');
      if (cancelState.paused) cancelErr.code = 'SLM_PAUSED';
      return reject(cancelErr);
    }
    if (maxRedirects <= 0) return reject(new Error('Too many redirects'));
    let settled = false;
    const finishOk = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const finishErr = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    const reqHeaders = { 'User-Agent': 'ClassManagementTools/1.0' };
    if (startOffset > 0) {
      reqHeaders['Range'] = `bytes=${startOffset}-`;
    }

    const client = url.startsWith('https:') ? https : http;
    const req = client.get(url, { headers: reqHeaders }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        let nextUrl = res.headers.location;
        if (!nextUrl.startsWith('http://') && !nextUrl.startsWith('https://')) {
          const parsed = new URL(url);
          nextUrl = new URL(nextUrl, parsed.origin).href;
        }
        res.resume();
        _downloadFileWithRedirect(nextUrl, destPath, onChunk, maxRedirects - 1, cancelState, startOffset).then(finishOk, finishErr);
        return;
      }
      if (res.statusCode === 416 && startOffset > 0) {
        res.resume();
        return finishOk();
      }
      if (res.statusCode !== 200 && res.statusCode !== 206) {
        res.resume();
        return finishErr(new Error(`Download failed with HTTP ${res.statusCode}`));
      }

      let isAppend = res.statusCode === 206 && startOffset > 0;
      if (isAppend && res.headers['content-range']) {
        const crMatch = /^bytes\s+(\d+)-/i.exec(String(res.headers['content-range']).trim());
        if (crMatch && Number(crMatch[1]) !== startOffset) {
          res.resume();
          return finishErr(new Error(`Resume offset mismatch (expected ${startOffset}, got ${crMatch[1]})`));
        }
      }
      if (!isAppend && startOffset > 0 && cancelState && typeof cancelState.onRangeIgnored === 'function') {
        cancelState.onRangeIgnored();
      }

      const contentLengthHeader = !res.headers['content-encoding'] ? Number(res.headers['content-length']) : NaN;
      const expectedContentLength = Number.isFinite(contentLengthHeader) && contentLengthHeader > 0 ? contentLengthHeader : 0;
      let receivedBytes = 0;

      fsSync.mkdirSync(path.dirname(destPath), { recursive: true });
      const fileStream = fsSync.createWriteStream(destPath, { flags: isAppend ? 'a' : 'w' });
      const cleanupAndFail = (err) => {
        try { fileStream.destroy(); } catch (_) {}
        if (!(cancelState && cancelState.paused)) {
          try { fsSync.unlinkSync(destPath); } catch (_) {}
        }
        finishErr(err);
      };

      res.on('data', (chunk) => {
        receivedBytes += chunk.length;
        if (typeof onChunk === 'function') {
          onChunk(chunk.length);
        }
      });
      res.pipe(fileStream);
      fileStream.on('finish', () => {
        fileStream.close((closeErr) => {
          if (closeErr) return cleanupAndFail(closeErr);
          if (expectedContentLength > 0 && receivedBytes < expectedContentLength) {
            return cleanupAndFail(new Error(`Download truncated (${receivedBytes}/${expectedContentLength} bytes)`));
          }
          finishOk();
        });
      });
      fileStream.on('error', cleanupAndFail);
      res.on('error', cleanupAndFail);
      res.on('aborted', () => {
        if (cancelState && cancelState.paused) {
          const pErr = new Error('Download paused');
          pErr.code = 'SLM_PAUSED';
          return cleanupAndFail(pErr);
        }
        cleanupAndFail(new Error('Download aborted by remote server'));
      });
    });
    req.setTimeout(30000, () => {
      req.destroy(new Error('Download request timed out'));
    });
    if (cancelState) {
      cancelState.abort = () => {
        const err = new Error(cancelState.paused ? 'Download paused' : 'Download cancelled');
        if (cancelState.paused) err.code = 'SLM_PAUSED';
        try { req.destroy(err); } catch (_) {}
      };
    }
    req.on('error', (err) => {
      if (cancelState && cancelState.paused) {
        const pErr = new Error('Download paused');
        pErr.code = 'SLM_PAUSED';
        return finishErr(pErr);
      }
      finishErr(err);
    });
  });
}

ipcMain.handle('media:check-engine', async () => {
  try {
    const found = _findFfmpegExecutable();
    return {
      ok: true,
      hasNative: !!found,
      enginePath: found ? found.path : '',
      isUserTools: found ? found.isUserTools : false
    };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle('media:download-engine', async (event) => {
  try {
    const isWin = process.platform === 'win32';
    const isMac = process.platform === 'darwin';
    const isLinux = process.platform === 'linux';
    const isArm64 = process.arch === 'arm64';

    let ffmpegUrl = '';
    if (isWin) {
      ffmpegUrl = 'https://github.com/ffbinaries/ffbinaries-prebuilt/releases/download/v4.4.1/ffmpeg-4.4.1-win-64.zip';
    } else if (isMac) {
      ffmpegUrl = 'https://github.com/ffbinaries/ffbinaries-prebuilt/releases/download/v4.4.1/ffmpeg-4.4.1-osx-64.zip';
    } else if (isLinux) {
      ffmpegUrl = isArm64
        ? 'https://github.com/ffbinaries/ffbinaries-prebuilt/releases/download/v4.4.1/ffmpeg-4.4.1-linux-arm-64.zip'
        : 'https://github.com/ffbinaries/ffbinaries-prebuilt/releases/download/v4.4.1/ffmpeg-4.4.1-linux-64.zip';
    } else {
      return { ok: false, error: 'Unsupported operating system for automated engine download.' };
    }

    const writableRoot = getWritableRootDir();
    const destDir = path.join(writableRoot, 'user', 'tools', 'ffmpeg');
    await fs.mkdir(destDir, { recursive: true });

    // Download with progress updates sent to renderer
    const zipBuf = await _downloadBufferWithRedirect(ffmpegUrl, (prog) => {
      if (event.sender && !event.sender.isDestroyed()) {
        try {
          event.sender.send('media:engine-download-progress', prog);
        } catch (_) {}
      }
    });

    // Extract entries
    const entries = await parseZipEntries(zipBuf);
    for (const ent of entries) {
      const baseName = path.basename(ent.name);
      if (baseName.toLowerCase().startsWith('ffmpeg')) {
        const targetFilePath = path.join(destDir, baseName);
        await fs.writeFile(targetFilePath, ent.data);
        if (!isWin) {
          await fs.chmod(targetFilePath, 0o755).catch(() => {});
        }
      }
    }

    const found = _findFfmpegExecutable();
    return {
      ok: !!found,
      hasNative: !!found,
      enginePath: found ? found.path : '',
      isUserTools: found ? found.isUserTools : true
    };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle('media:select-input-files', async (_event, request = {}) => {
  try {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      title: request.title || 'Select Media Files',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Media Files', extensions: ['mp4', 'mkv', 'avi', 'mov', 'webm', 'wmv', 'flv', 'mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'webp'] },
        { name: 'Video Files', extensions: ['mp4', 'mkv', 'avi', 'mov', 'webm', 'wmv', 'flv'] },
        { name: 'Audio Files', extensions: ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'] },
        { name: 'All Files', extensions: ['*'] }
      ]
    });
    if (canceled || !filePaths || !filePaths.length) return { ok: false, canceled: true, files: [] };

    const results = [];
    for (const fp of filePaths) {
      const stats = await fs.stat(fp).catch(() => null);
      results.push({
        path: fp,
        name: path.basename(fp),
        size: stats ? stats.size : 0,
        ext: path.extname(fp).replace('.', '').toLowerCase()
      });
    }
    return { ok: true, files: results };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle('media:select-output-folder', async () => {
  try {
    const { canceled, filePaths } = await dialog.showOpenDialog({
      title: 'Select Output Directory',
      properties: ['openDirectory', 'createDirectory']
    });
    if (canceled || !filePaths || !filePaths.length) return { ok: false, canceled: true };
    return { ok: true, folderPath: filePaths[0] };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle('media:probe', async (_event, request = {}) => {
  const filePath = request.filePath;
  if (!filePath) return { ok: false, error: 'No file path provided' };

  const ffprobePath = _findFfprobeExecutable();
  const ffmpegInfo = _findFfmpegExecutable();

  if (!ffprobePath && !ffmpegInfo) {
    return { ok: false, error: 'no-native-engine' };
  }

  const binary = ffprobePath || ffmpegInfo.path;
  const isFfprobe = !!ffprobePath;
  const args = isFfprobe
    ? ['-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', filePath]
    : ['-i', filePath];

  return new Promise((resolve) => {
    try {
      const proc = spawn(binary, args);
      let stdout = '';
      let stderr = '';

      proc.stdout.on('data', (d) => { stdout += d.toString(); });
      proc.stderr.on('data', (d) => { stderr += d.toString(); });

      proc.on('close', () => {
        if (isFfprobe && stdout) {
          try {
            const data = JSON.parse(stdout);
            const format = data.format || {};
            const streams = data.streams || [];
            const vStream = streams.find(s => s.codec_type === 'video');
            const aStream = streams.find(s => s.codec_type === 'audio');

            const duration = parseFloat(format.duration) || (vStream ? parseFloat(vStream.duration) : 0) || 0;
            const width = vStream ? parseInt(vStream.width, 10) || 0 : 0;
            const height = vStream ? parseInt(vStream.height, 10) || 0 : 0;
            const videoCodec = vStream ? (vStream.codec_name || '') : '';
            const audioCodec = aStream ? (aStream.codec_name || '') : '';
            const bitrate = parseInt(format.bit_rate, 10) || 0;
            const channels = aStream ? (parseInt(aStream.channels, 10) || 2) : 0;
            const sampleRate = aStream ? (parseInt(aStream.sample_rate, 10) || 44100) : 0;

            return resolve({
              ok: true,
              meta: { duration, width, height, videoCodec, audioCodec, bitrate, channels, sampleRate }
            });
          } catch (_) {}
        }

        // Fallback: parse duration and stream from stderr output
        const durMatch = stderr.match(/Duration:\s*(\d+):(\d+):(\d+\.\d+|\d+)/);
        let duration = 0;
        if (durMatch) {
          duration = (parseInt(durMatch[1], 10) * 3600) + (parseInt(durMatch[2], 10) * 60) + parseFloat(durMatch[3]);
        }
        const dimMatch = stderr.match(/(\d{2,5})x(\d{2,5})/);
        const width = dimMatch ? parseInt(dimMatch[1], 10) : 0;
        const height = dimMatch ? parseInt(dimMatch[2], 10) : 0;

        const hasVideo = /Video:/.test(stderr);
        const hasAudio = /Audio:/.test(stderr);

        resolve({
          ok: true,
          meta: { duration, width, height, hasVideo, hasAudio }
        });
      });

      proc.on('error', (err) => {
        resolve({ ok: false, error: err.message });
      });
    } catch (e) {
      resolve({ ok: false, error: e.message });
    }
  });
});

ipcMain.handle('media:convert', async (event, request = {}) => {
  const ffmpegInfo = _findFfmpegExecutable();
  if (!ffmpegInfo) {
    return { ok: false, error: 'no-native-engine' };
  }

  const {
    jobId = 'job_' + Date.now(),
    inputPath,
    outputPath,
    targetFormat = 'mp4',
    resolution,
    videoQuality = 'medium',
    audioBitrate = '192k',
    audioChannels,
    normalize = false,
    speed = 1.0,
    trimStart = 0,
    trimEnd = 0,
    losslessCut = false
  } = request;

  if (!inputPath || !fsSync.existsSync(inputPath)) {
    return { ok: false, error: 'Input file does not exist' };
  }

  // Ensure output directory exists
  const outDir = path.dirname(outputPath);
  if (!fsSync.existsSync(outDir)) {
    await fs.mkdir(outDir, { recursive: true }).catch(() => {});
  }

  const args = [];
  args.push('-hide_banner');

  // Input seek (fast seek before input if specified)
  if (trimStart > 0) {
    args.push('-ss', String(trimStart));
  }
  args.push('-i', inputPath);

  if (trimEnd > 0 && trimEnd > trimStart) {
    args.push('-to', String(trimEnd - (trimStart > 0 ? trimStart : 0)));
  }

  const audioFormats = ['mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac'];
  const isAudioTarget = audioFormats.includes(targetFormat.toLowerCase());
  const isWebpTarget = targetFormat.toLowerCase() === 'webp';

  if (losslessCut && !normalize && speed === 1.0) {
    // Lossless stream copy
    args.push('-c', 'copy');
  } else if (isAudioTarget) {
    args.push('-vn'); // No video
    const fmt = targetFormat.toLowerCase();
    if (fmt === 'mp3') {
      args.push('-c:a', 'libmp3lame', '-b:a', String(audioBitrate || '192k'));
    } else if (fmt === 'wav') {
      args.push('-c:a', 'pcm_s16le');
    } else if (fmt === 'ogg') {
      args.push('-c:a', 'libvorbis', '-q:a', '4');
    } else if (fmt === 'm4a' || fmt === 'aac') {
      args.push('-c:a', 'aac', '-b:a', String(audioBitrate || '192k'));
    } else if (fmt === 'flac') {
      args.push('-c:a', 'flac');
    }
  } else if (isWebpTarget) {
    args.push('-vcodec', 'libwebp', '-filter:v', 'fps=15', '-lossless', '0', '-compression_level', '4', '-q:v', '75', '-loop', '0', '-an');
  } else {
    // Video conversion
    const fmt = targetFormat.toLowerCase();
    if (fmt === 'mp4' || fmt === 'mov' || fmt === 'mkv') {
      args.push('-c:v', 'libx264', '-pix_fmt', 'yuv420p');
      if (videoQuality === 'high') args.push('-crf', '18', '-preset', 'slow');
      else if (videoQuality === 'low') args.push('-crf', '28', '-preset', 'fast');
      else args.push('-crf', '23', '-preset', 'medium');
      args.push('-c:a', 'aac', '-b:a', String(audioBitrate || '192k'));
    } else if (fmt === 'webm') {
      args.push('-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '32');
      args.push('-c:a', 'libopus', '-b:a', '128k');
    } else if (fmt === 'avi') {
      args.push('-c:v', 'mpeg4', '-qscale:v', '3');
      args.push('-c:a', 'libmp3lame', '-b:a', '192k');
    }

    // Video scale filter
    if (resolution && resolution !== 'original') {
      if (resolution === '1080p') args.push('-vf', 'scale=1920:-2:flags=lanczos');
      else if (resolution === '720p') args.push('-vf', 'scale=1280:-2:flags=lanczos');
      else if (resolution === '480p') args.push('-vf', 'scale=854:-2:flags=lanczos');
      else if (resolution === '360p') args.push('-vf', 'scale=640:-2:flags=lanczos');
    }
  }

  // Audio filter chain: normalization and tempo
  const audioFilters = [];
  if (normalize) {
    audioFilters.push('loudnorm=I=-16:TP=-1.5:LRA=11');
  }
  if (speed && speed !== 1.0) {
    const clampedSpeed = Math.max(0.5, Math.min(2.0, speed));
    audioFilters.push(`atempo=${clampedSpeed}`);
  }
  if (audioFilters.length > 0 && !losslessCut) {
    args.push('-af', audioFilters.join(','));
  }

  if (audioChannels === 1) {
    args.push('-ac', '1');
  } else if (audioChannels === 2) {
    args.push('-ac', '2');
  }

  args.push('-y', outputPath);

  return new Promise((resolve) => {
    try {
      const proc = spawn(ffmpegInfo.path, args);
      _activeMediaJobs.set(jobId, { process: proc, outputPath });

      let totalDurationSec = 0;
      let stderrText = '';

      proc.stderr.on('data', (data) => {
        const chunk = data.toString();
        stderrText += chunk;

        if (!totalDurationSec) {
          const durMatch = chunk.match(/Duration:\s*(\d+):(\d+):(\d+\.\d+|\d+)/);
          if (durMatch) {
            totalDurationSec = (parseInt(durMatch[1], 10) * 3600) + (parseInt(durMatch[2], 10) * 60) + parseFloat(durMatch[3]);
            if (trimEnd > 0 && trimEnd > trimStart) {
              totalDurationSec = trimEnd - trimStart;
            }
          }
        }

        const timeMatch = chunk.match(/time=(\d+):(\d+):(\d+\.\d+|\d+)/);
        if (timeMatch && totalDurationSec > 0) {
          const currentSec = (parseInt(timeMatch[1], 10) * 3600) + (parseInt(timeMatch[2], 10) * 60) + parseFloat(timeMatch[3]);
          const percent = Math.min(99.5, Math.max(0, (currentSec / totalDurationSec) * 100));
          const speedMatch = chunk.match(/speed=\s*([\d.]+x)/);
          const speedStr = speedMatch ? speedMatch[1] : '';

          try {
            if (event.sender && !event.sender.isDestroyed()) {
              event.sender.send('media:progress', {
                jobId,
                percent: Math.round(percent * 10) / 10,
                currentSec: Math.round(currentSec),
                totalSec: Math.round(totalDurationSec),
                speed: speedStr
              });
            }
          } catch (_) {}
        }
      });

      proc.on('close', (code) => {
        _activeMediaJobs.delete(jobId);
        if (code === 0) {
          if (event.sender && !event.sender.isDestroyed()) {
            try {
              event.sender.send('media:progress', { jobId, percent: 100, currentSec: totalDurationSec, totalSec: totalDurationSec, speed: '' });
            } catch (_) {}
          }
          resolve({ ok: true, outputPath, outputName: path.basename(outputPath) });
        } else {
          resolve({ ok: false, error: `Conversion exited with code ${code}`, stderr: stderrText.slice(-500) });
        }
      });

      proc.on('error', (err) => {
        _activeMediaJobs.delete(jobId);
        resolve({ ok: false, error: err.message });
      });
    } catch (e) {
      _activeMediaJobs.delete(jobId);
      resolve({ ok: false, error: e.message });
    }
  });
});

ipcMain.handle('media:cancel', async (_event, request = {}) => {
  const jobId = request.jobId;
  if (!jobId || !_activeMediaJobs.has(jobId)) {
    return { ok: false, error: 'Job not found or already finished' };
  }

  const job = _activeMediaJobs.get(jobId);
  try {
    if (job && job.process && !job.process.killed) {
      job.process.kill('SIGKILL');
    }
    _activeMediaJobs.delete(jobId);
    // Cleanup incomplete output file if exists
    if (job.outputPath && fsSync.existsSync(job.outputPath)) {
      await fs.unlink(job.outputPath).catch(() => {});
    }
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle('media:editor-render', async (event, request = {}) => {
  const ffmpegInfo = _findFfmpegExecutable();
  if (!ffmpegInfo) {
    return { ok: false, error: 'no-native-engine' };
  }

  const {
    jobId = 'editor_' + Date.now(),
    clips = [],
    outputPath,
    targetFormat = 'mp4',
    resolution = '720p',
    videoQuality = 'medium',
    audioBitrate = '192k'
  } = request;

  if (!clips || clips.length === 0) {
    return { ok: false, error: 'No clips provided for rendering' };
  }
  if (!outputPath) {
    return { ok: false, error: 'No output path specified' };
  }

  const outDir = path.dirname(outputPath);
  if (!fsSync.existsSync(outDir)) {
    await fs.mkdir(outDir, { recursive: true }).catch(() => {});
  }

  const isAudioTarget = ['mp3', 'wav', 'ogg', 'm4a', 'flac'].includes(targetFormat.toLowerCase());
  const args = ['-hide_banner'];

  // 1. Add inputs with initial seek/trim if applicable
  clips.forEach(clip => {
    if (clip.trimStart > 0) args.push('-ss', String(clip.trimStart));
    args.push('-i', clip.sourcePath);
    if (clip.trimEnd > 0 && clip.trimEnd > clip.trimStart) {
      args.push('-to', String(clip.trimEnd - (clip.trimStart > 0 ? clip.trimStart : 0)));
    }
  });

  // 2. Build filter_complex string
  const filterParts = [];
  const concatVideoLabels = [];
  const concatAudioLabels = [];

  const resMap = {
    '1080p': '1920:1080',
    '720p': '1280:720',
    '480p': '854:480',
    '360p': '640:360'
  };
  const targetDim = resMap[resolution] || '1280:720';
  const [targetW, targetH] = targetDim.split(':');

  clips.forEach((clip, idx) => {
    const vLabel = `v${idx}`;
    const aLabel = `a${idx}`;
    const effDur = Math.max(0.1, (clip.trimEnd > clip.trimStart ? clip.trimEnd - clip.trimStart : (clip.originalDuration || clip.duration || 10)));

    if (!isAudioTarget) {
      const vFilters = [
        `scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease`,
        `pad=${targetW}:${targetH}:(ow-iw)/2:(oh-ih)/2`,
        `setsar=1`
      ];
      if (clip.fadeIn > 0) {
        vFilters.push(`fade=t=in:st=0:d=${clip.fadeIn}`);
      }
      if (clip.fadeOut > 0) {
        const fadeStart = Math.max(0, effDur - clip.fadeOut);
        vFilters.push(`fade=t=out:st=${fadeStart.toFixed(2)}:d=${clip.fadeOut}`);
      }
      filterParts.push(`[${idx}:v]${vFilters.join(',')}[${vLabel}]`);
      concatVideoLabels.push(`[${vLabel}]`);
    }

    const aFilters = [];
    if (clip.fadeIn > 0) {
      aFilters.push(`afade=t=in:ss=0:d=${clip.fadeIn}`);
    }
    if (clip.fadeOut > 0) {
      const fadeStart = Math.max(0, effDur - clip.fadeOut);
      aFilters.push(`afade=t=out:st=${fadeStart.toFixed(2)}:d=${clip.fadeOut}`);
    }
    if (clip.volume && clip.volume !== 1.0) {
      aFilters.push(`volume=${clip.volume}`);
    }
    if (clip.speed && clip.speed !== 1.0) {
      aFilters.push(`atempo=${clip.speed}`);
    }

    if (aFilters.length > 0) {
      filterParts.push(`[${idx}:a]${aFilters.join(',')}[${aLabel}]`);
      concatAudioLabels.push(`[${aLabel}]`);
    } else {
      concatAudioLabels.push(`[${idx}:a]`);
    }
  });

  // Concat filter
  if (!isAudioTarget) {
    filterParts.push(
      `${concatVideoLabels.join('')}${concatAudioLabels.join('')}concat=n=${clips.length}:v=1:a=1[outv][outa]`
    );
    args.push('-filter_complex', filterParts.join('; '));
    args.push('-map', '[outv]', '-map', '[outa]');
    args.push('-c:v', 'libx264', '-pix_fmt', 'yuv420p');
    if (videoQuality === 'high') args.push('-crf', '18', '-preset', 'slow');
    else if (videoQuality === 'low') args.push('-crf', '28', '-preset', 'fast');
    else args.push('-crf', '23', '-preset', 'medium');
    args.push('-c:a', 'aac', '-b:a', String(audioBitrate || '192k'));
  } else {
    filterParts.push(`${concatAudioLabels.join('')}concat=n=${clips.length}:v=0:a=1[outa]`);
    args.push('-filter_complex', filterParts.join('; '));
    args.push('-map', '[outa]');
    const fmt = targetFormat.toLowerCase();
    if (fmt === 'mp3') {
      args.push('-c:a', 'libmp3lame', '-b:a', String(audioBitrate || '192k'));
    } else if (fmt === 'wav') {
      args.push('-c:a', 'pcm_s16le');
    } else if (fmt === 'ogg') {
      args.push('-c:a', 'libvorbis');
    } else if (fmt === 'm4a') {
      args.push('-c:a', 'aac', '-b:a', String(audioBitrate || '192k'));
    } else if (fmt === 'flac') {
      args.push('-c:a', 'flac');
    }
  }

  args.push('-y', outputPath);

  return new Promise((resolve) => {
    try {
      const proc = spawn(ffmpegInfo.path, args);
      _activeMediaJobs.set(jobId, { process: proc, outputPath });

      let stderrText = '';
      const totalDurationSec = clips.reduce((acc, c) => {
        const d = (c.trimEnd > c.trimStart) ? (c.trimEnd - c.trimStart) : (c.originalDuration || c.duration || 10);
        return acc + d;
      }, 0);

      proc.stderr.on('data', (chunk) => {
        const text = chunk.toString();
        stderrText += text;
        const timeMatch = text.match(/time=(\d+):(\d+):(\d+\.\d+)/);
        if (timeMatch && totalDurationSec > 0) {
          const currentSec = parseInt(timeMatch[1], 10) * 3600 + parseInt(timeMatch[2], 10) * 60 + parseFloat(timeMatch[3]);
          const percent = Math.min(99.5, Math.round((currentSec / totalDurationSec) * 1000) / 10);
          if (event.sender && !event.sender.isDestroyed()) {
            try {
              event.sender.send('media:progress', { jobId, percent, currentSec, totalSec: totalDurationSec });
            } catch (_) {}
          }
        }
      });

      proc.on('close', (code) => {
        _activeMediaJobs.delete(jobId);
        if (code === 0) {
          if (event.sender && !event.sender.isDestroyed()) {
            try {
              event.sender.send('media:progress', { jobId, percent: 100, currentSec: totalDurationSec, totalSec: totalDurationSec });
            } catch (_) {}
          }
          resolve({ ok: true, outputPath, outputName: path.basename(outputPath) });
        } else {
          resolve({ ok: false, error: 'FFmpeg editor process exited with code ' + code, stderr: stderrText.slice(-500) });
        }
      });

      proc.on('error', (err) => {
        _activeMediaJobs.delete(jobId);
        resolve({ ok: false, error: err.message });
      });
    } catch (e) {
      _activeMediaJobs.delete(jobId);
      resolve({ ok: false, error: e.message });
    }
  });
});

// ── Whisper Speech Recognition Models Manager ────────────────────────────────
const WHISPER_MODEL_FILES = [
  'config.json',
  'generation_config.json',
  'merges.txt',
  'normalizer.json',
  'preprocessor_config.json',
  'tokenizer.json',
  'tokenizer_config.json',
  'vocab.json',
  'special_tokens_map.json',
  'added_tokens.json',
  'onnx/decoder_model_merged_quantized.onnx',
  'onnx/encoder_model_quantized.onnx'
];

const WHISPER_MODEL_SPECS = {
  'whisper-tiny': {
    id: 'whisper-tiny',
    name: 'Whisper Tiny (Quantized)',
    tier: 'tiny',
    isBundled: true,
    speedRating: 'Fast',
    relativeSpeed: '1.0×',
    ramEstimate: '~180 MB',
    diskSize: '~41 MB',
    sizeBytes: 43336495,
    downloadSizeBytes: 43336495,
    huggingFaceRepo: 'Xenova/whisper-tiny',
    downloadUrl: '',
    descriptionKey: 'whisperTinyDesc'
  },
  'whisper-base': {
    id: 'whisper-base',
    name: 'Whisper Base (Quantized)',
    tier: 'base',
    isBundled: false,
    speedRating: 'Medium',
    relativeSpeed: '~1.8×',
    ramEstimate: '~350 MB',
    diskSize: '~78 MB',
    sizeBytes: 81261020,
    downloadSizeBytes: 81261020,
    huggingFaceRepo: 'Xenova/whisper-base',
    downloadUrl: '',
    descriptionKey: 'whisperBaseDesc'
  },
  'whisper-small': {
    id: 'whisper-small',
    name: 'Whisper Small (Quantized)',
    tier: 'small',
    isBundled: false,
    speedRating: 'Standard',
    relativeSpeed: '~3.5×',
    ramEstimate: '~850 MB',
    diskSize: '~242 MB',
    sizeBytes: 253458435,
    downloadSizeBytes: 253458435,
    huggingFaceRepo: 'Xenova/whisper-small',
    downloadUrl: '',
    descriptionKey: 'whisperSmallDesc'
  }
};

function getWhisperConfigPath() {
  return path.join(getWritableRootDir(), 'user', 'whisper-config.json');
}

async function loadWhisperConfig() {
  try {
    const raw = await fs.readFile(getWhisperConfigPath(), 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return {
        activeModel: parsed.activeModel || 'whisper-tiny'
      };
    }
  } catch (_) {}
  return { activeModel: 'whisper-tiny' };
}

async function saveWhisperConfig(cfg) {
  try {
    const cfgPath = getWhisperConfigPath();
    await fs.mkdir(path.dirname(cfgPath), { recursive: true });
    await fs.writeFile(cfgPath, JSON.stringify(cfg, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error('[WhisperModel] Failed to save whisper-config.json:', err);
    return false;
  }
}

function getUserWhisperModelsDir() {
  return path.join(getWritableRootDir(), 'user', 'models', 'whisper');
}

function getBundledWhisperDir() {
  return path.join(ROOT_DIR, 'modules', 'stt');
}

async function _getDirSizeBytes(dirPath) {
  let total = 0;
  try {
    const entries = await fs.readdir(dirPath, { withFileTypes: true });
    for (const ent of entries) {
      const full = path.join(dirPath, ent.name);
      if (ent.isDirectory()) {
        total += await _getDirSizeBytes(full);
      } else if (ent.isFile()) {
        const st = await fs.stat(full).catch(() => null);
        if (st) total += st.size;
      }
    }
  } catch (_) {}
  return total;
}

function _hasValidWhisperFiles(dirPath, allowFlatOnnx = false) {
  if (!dirPath) return false;
  const cfg = path.join(dirPath, 'config.json');
  if (!fsSync.existsSync(cfg)) return false;
  const encNested = path.join(dirPath, 'onnx', 'encoder_model_quantized.onnx');
  const decNested = path.join(dirPath, 'onnx', 'decoder_model_merged_quantized.onnx');
  if (fsSync.existsSync(encNested) && fsSync.existsSync(decNested)) return true;
  if (allowFlatOnnx) {
    const encFlat = path.join(dirPath, 'encoder_model_quantized.onnx');
    const decFlat = path.join(dirPath, 'decoder_model_merged_quantized.onnx');
    if (fsSync.existsSync(encFlat) && fsSync.existsSync(decFlat)) return true;
  }
  return false;
}

async function isWhisperModelInstalled(modelId) {
  if (modelId === 'whisper-tiny') {
    const bundledDir = path.join(getBundledWhisperDir(), 'whisper-tiny');
    if (_hasValidWhisperFiles(bundledDir, false)) {
      return { installed: true, isBundled: true, dir: bundledDir, basePath: getBundledWhisperDir() };
    }
    if (_hasValidWhisperFiles(getBundledWhisperDir(), true)) {
      return { installed: true, isBundled: true, dir: getBundledWhisperDir(), basePath: getBundledWhisperDir() };
    }
  }
  const userModelDir = path.join(getUserWhisperModelsDir(), modelId);
  if (_hasValidWhisperFiles(userModelDir, false)) {
    return { installed: true, isBundled: false, dir: userModelDir, basePath: getUserWhisperModelsDir() };
  }
  return { installed: false, isBundled: false, dir: '', basePath: '' };
}

ipcMain.handle('whisper:list-models', async () => {
  try {
    const config = await loadWhisperConfig();
    let activeModel = config.activeModel || 'whisper-tiny';
    const modelsList = [];

    for (const [modelId, spec] of Object.entries(WHISPER_MODEL_SPECS)) {
      const status = await isWhisperModelInstalled(modelId);
      let sizeBytes = spec.sizeBytes;
      if (status.installed && status.dir) {
        const calculatedSize = await _getDirSizeBytes(status.dir);
        if (calculatedSize > 0) sizeBytes = calculatedSize;
      }

      const meta = (status.installed && status.dir) ? _readCustomSlmMetaSync(status.dir) : {};
      const customName = (typeof meta.name === 'string' && meta.name.trim()) ? meta.name.trim() : '';
      modelsList.push({
        id: spec.id,
        name: customName || spec.name,
        defaultName: spec.name,
        hasCustomName: Boolean(customName),
        tier: spec.tier,
        isBundled: spec.isBundled,
        isInstalled: status.installed,
        isActive: activeModel === spec.id,
        speedRating: spec.speedRating,
        relativeSpeed: spec.relativeSpeed,
        ramEstimate: spec.ramEstimate,
        diskSize: spec.diskSize,
        downloadSizeBytes: spec.downloadSizeBytes,
        sizeBytes: sizeBytes,
        modelDir: status.dir,
        basePath: status.basePath,
        downloadUrl: spec.downloadUrl,
        descriptionKey: spec.descriptionKey
      });
    }

    const activeModelObj = modelsList.find(m => m.id === activeModel);
    if (!activeModelObj || !activeModelObj.isInstalled) {
      activeModel = 'whisper-tiny';
      await saveWhisperConfig({ activeModel });
      for (const m of modelsList) {
        m.isActive = (m.id === activeModel);
      }
    }
    const resolvedActiveObj = modelsList.find(m => m.id === activeModel);

    return {
      ok: true,
      activeModel: activeModel,
      activeModelBasePath: resolvedActiveObj ? resolvedActiveObj.basePath : '',
      models: modelsList,
      userModelsDir: getUserWhisperModelsDir(),
      bundledDir: getBundledWhisperDir()
    };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle('whisper:get-config', async () => {
  try {
    const config = await loadWhisperConfig();
    return { ok: true, config };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle('whisper:set-active-model', async (_event, request = {}) => {
  try {
    const modelId = request.modelId;
    if (!modelId || !WHISPER_MODEL_SPECS[modelId]) {
      return { ok: false, error: 'Invalid model ID' };
    }
    const status = await isWhisperModelInstalled(modelId);
    if (!status.installed) {
      return { ok: false, error: 'Model is not installed on this system' };
    }
    await saveWhisperConfig({ activeModel: modelId });
    try {
      for (const win of BrowserWindow.getAllWindows()) {
        if (win && !win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) {
          win.webContents.send('whisper:active-model-changed', {
            activeModel: modelId,
            basePath: status.basePath
          });
        }
      }
    } catch (_) {}
    return { ok: true, activeModel: modelId, basePath: status.basePath, modelDir: status.dir };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle('whisper:delete-model', async (_event, request = {}) => {
  try {
    const modelId = request.modelId;
    if (!modelId || !WHISPER_MODEL_SPECS[modelId]) {
      return { ok: false, error: 'Invalid model ID' };
    }
    if (WHISPER_MODEL_SPECS[modelId].isBundled || modelId === 'whisper-tiny') {
      return { ok: false, error: 'Cannot delete pre-bundled default model' };
    }

    const modelDir = path.join(getUserWhisperModelsDir(), modelId);
    if (fsSync.existsSync(modelDir)) {
      await fs.rm(modelDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 });
    }

    const config = await loadWhisperConfig();
    if (config.activeModel === modelId) {
      await saveWhisperConfig({ activeModel: 'whisper-tiny' });
    }

    return { ok: true, modelId };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

let _activeWhisperDownload = null;

ipcMain.handle('whisper:cancel-download', async (_event, request = {}) => {
  if (!_activeWhisperDownload) {
    return { ok: false, error: 'No active Whisper download' };
  }
  const targetModelId = request && request.modelId;
  if (targetModelId && _activeWhisperDownload.modelId !== targetModelId) {
    return { ok: false, error: 'Different model download is active' };
  }
  _activeWhisperDownload.cancelled = true;
  if (typeof _activeWhisperDownload.abort === 'function') {
    _activeWhisperDownload.abort();
  }
  return { ok: true, modelId: _activeWhisperDownload.modelId };
});

ipcMain.handle('whisper:download-model', async (event, request = {}) => {
  const modelId = request.modelId;
  if (!modelId || !WHISPER_MODEL_SPECS[modelId]) {
    return { ok: false, error: 'Invalid model specified' };
  }
  const spec = WHISPER_MODEL_SPECS[modelId];
  if (spec.isBundled) {
    return { ok: true, modelId, message: 'Model is pre-bundled' };
  }
  if (_activeWhisperDownload) {
    return { ok: false, error: `Another download (${_activeWhisperDownload.modelId}) is already in progress` };
  }

  const downloadState = { modelId, cancelled: false, abort: null };
  _activeWhisperDownload = downloadState;

  const userModelsDir = getUserWhisperModelsDir();
  const destDir = path.join(userModelsDir, modelId);
  const stageDir = path.join(userModelsDir, `.tmp-${modelId}-${Date.now()}`);

  const notifyProgress = (data) => {
    if (event.sender && !event.sender.isDestroyed()) {
      try {
        event.sender.send('whisper:download-progress', {
          modelId,
          ...data
        });
      } catch (_) {}
    }
  };

  try {
    await fs.mkdir(userModelsDir, { recursive: true });

    // Optional: If an explicit .zip archive download URL is supplied, attempt zip download first
    if (spec.downloadUrl && spec.downloadUrl.endsWith('.zip')) {
      try {
        notifyProgress({ phase: 'downloading', loadedBytes: 0, totalBytes: spec.downloadSizeBytes, percent: 0 });
        const zipBuf = await _downloadBufferWithRedirect(spec.downloadUrl, (prog) => {
          notifyProgress({
            phase: 'downloading',
            loadedBytes: prog.loadedBytes,
            totalBytes: prog.totalBytes || spec.downloadSizeBytes,
            percent: prog.percent
          });
        });

        notifyProgress({ phase: 'extracting', loadedBytes: zipBuf.length, totalBytes: zipBuf.length, percent: 100 });
        const entries = await parseZipEntries(zipBuf);
        if (entries && entries.length > 0) {
          let prefixToStrip = '';
          const nonDirEntries = entries.filter(e => !e.name.endsWith('/'));
          if (nonDirEntries.length > 0 && nonDirEntries.every(e => e.name.startsWith(modelId + '/') || e.name.startsWith(modelId + '\\'))) {
            prefixToStrip = modelId + '/';
          }

          await fs.mkdir(destDir, { recursive: true });
          for (const ent of entries) {
            let relName = normalizeZipEntryPath(ent.name) || ent.name;
            if (prefixToStrip && (relName.startsWith(prefixToStrip) || relName.startsWith(modelId + '/'))) {
              relName = relName.slice(prefixToStrip.length);
            }
            relName = relName.replace(/^[\/\\]+/, '');
            if (!relName || ent.name.endsWith('/')) continue;

            const targetFilePath = path.resolve(destDir, relName);
            if (!targetFilePath.startsWith(path.resolve(destDir) + path.sep)) continue;

            await fs.mkdir(path.dirname(targetFilePath), { recursive: true });
            await fs.writeFile(targetFilePath, ent.data);
          }

          const configPath = path.join(destDir, 'config.json');
          if (fsSync.existsSync(configPath)) {
            notifyProgress({ phase: 'complete', percent: 100 });
            return { ok: true, modelId, destDir };
          }
        }
      } catch (zipErr) {
        console.warn(`[WhisperModel] Zip archive download for ${modelId} failed (${zipErr.message}), falling back to direct model download.`);
      }
    }

    // Direct streaming download from Hugging Face repository
    const repo = spec.huggingFaceRepo || ('Xenova/' + modelId);
    const totalExpectedBytes = spec.downloadSizeBytes || 81261020;
    let overallLoaded = 0;

    await fs.mkdir(stageDir, { recursive: true });
    notifyProgress({ phase: 'downloading', loadedBytes: 0, totalBytes: totalExpectedBytes, percent: 0 });

    for (const file of WHISPER_MODEL_FILES) {
      if (downloadState.cancelled) {
        throw new Error('Download cancelled');
      }
      if (event.sender && event.sender.isDestroyed()) {
        throw new Error('Download aborted: window closed');
      }

      const targetFilePath = path.join(stageDir, file);
      const primaryUrl = `https://huggingface.co/${repo}/resolve/main/${file}`;
      const fallbackUrl = `https://hf-mirror.com/${repo}/resolve/main/${file}`;

      let downloaded = false;
      let lastErr = null;

      try {
        await _downloadFileWithRedirect(primaryUrl, targetFilePath, (chunkBytes) => {
          overallLoaded += chunkBytes;
          const pct = Math.min(99.9, Math.round((overallLoaded / totalExpectedBytes) * 1000) / 10);
          notifyProgress({
            phase: 'downloading',
            loadedBytes: overallLoaded,
            totalBytes: totalExpectedBytes,
            percent: pct,
            currentFile: file
          });
        }, 5, downloadState);
        downloaded = true;
      } catch (pErr) {
        lastErr = pErr;
      }

      if (!downloaded && !downloadState.cancelled) {
        try {
          await _downloadFileWithRedirect(fallbackUrl, targetFilePath, (chunkBytes) => {
            overallLoaded += chunkBytes;
            const pct = Math.min(99.9, Math.round((overallLoaded / totalExpectedBytes) * 1000) / 10);
            notifyProgress({
              phase: 'downloading',
              loadedBytes: overallLoaded,
              totalBytes: totalExpectedBytes,
              percent: pct,
              currentFile: file
            });
          }, 5, downloadState);
          downloaded = true;
        } catch (fErr) {
          lastErr = fErr;
        }
      }

      if (!downloaded) {
        if (file === 'added_tokens.json' || file === 'special_tokens_map.json' || file === 'normalizer.json') {
          console.warn(`[WhisperModel] Optional file ${file} skipped:`, lastErr?.message);
        } else {
          throw new Error(`Failed to download ${file}: ${lastErr?.message || 'Network error'}`);
        }
      }
    }

    notifyProgress({ phase: 'extracting', loadedBytes: overallLoaded, totalBytes: totalExpectedBytes, percent: 100 });

    const checkCfg = path.join(stageDir, 'config.json');
    const checkEnc = path.join(stageDir, 'onnx', 'encoder_model_quantized.onnx');
    const checkDec = path.join(stageDir, 'onnx', 'decoder_model_merged_quantized.onnx');

    if (!fsSync.existsSync(checkCfg) || !fsSync.existsSync(checkEnc) || !fsSync.existsSync(checkDec)) {
      throw new Error('Downloaded model is incomplete: missing required config or ONNX files');
    }

    await _replaceDirFromStage(stageDir, destDir);

    notifyProgress({ phase: 'complete', percent: 100 });
    return { ok: true, modelId, destDir };
  } catch (err) {
    try {
      if (fsSync.existsSync(stageDir)) {
        await fs.rm(stageDir, { recursive: true, force: true });
      }
    } catch (_) {}
    return { ok: false, cancelled: !!downloadState.cancelled, error: err?.message || String(err) };
  } finally {
    if (_activeWhisperDownload === downloadState) {
      _activeWhisperDownload = null;
    }
  }
});

// ── Small Language Models (SLM) Manager ──────────────────────────────────────
const SLM_TEXT_FILES = [
  { name: 'config.json', required: true },
  { name: 'generation_config.json', required: false },
  { name: 'tokenizer.json', required: true },
  { name: 'tokenizer_config.json', required: true },
  { name: 'special_tokens_map.json', required: false },
  { name: 'added_tokens.json', required: false },
  { name: 'vocab.json', required: false },
  { name: 'merges.txt', required: false }
];

const SLM_MODEL_SPECS = {
  'slm-ultra': {
    id: 'slm-ultra',
    name: 'SmolLM2 — 360M Instruct (Ultra Fast)',
    paramsB: 0.36,
    tier: 'ultra',
    isBundled: false,
    speedRating: '4/4',
    relativeSpeed: '0.6×',
    ramEstimate: '~450 MB',
    diskSize: '~370 MB',
    sizeBytes: 367000000,
    downloadSizeBytes: 367000000,
    huggingFaceRepo: 'onnx-community/SmolLM2-360M-Instruct-ONNX',
    onnxRemoteFile: 'onnx/model_quantized.onnx',
    onnxLocalFile: 'onnx/model_quantized.onnx',
    dtype: 'q8',
    modelFileName: 'model',
    descriptionKey: 'slmUltraFastDesc'
  },
  'slm-gemma3-270m': {
    id: 'slm-gemma3-270m',
    name: 'Gemma 3 — 270M Instruct (Ultra Fast)',
    paramsB: 0.27,
    tier: 'ultra',
    isBundled: false,
    speedRating: '4/4',
    relativeSpeed: '0.6×',
    ramEstimate: '~420 MB',
    diskSize: '~325 MB',
    sizeBytes: 323175770,
    downloadSizeBytes: 323175770,
    huggingFaceRepo: 'onnx-community/gemma-3-270m-it-ONNX',
    onnxRemoteFiles: ['onnx/model_q4.onnx', 'onnx/model_q4.onnx_data'],
    onnxLocalFile: 'onnx/model_q4.onnx',
    dtype: 'q4',
    modelFileName: 'model',
    useExternalData: true,
    descriptionKey: 'slmGemma3270mDesc'
  },
  'slm-fast': {
    id: 'slm-fast',
    name: 'Qwen 2.5 — 0.5B Instruct (Fast)',
    paramsB: 0.5,
    tier: 'fast',
    isBundled: false,
    speedRating: '3/3',
    relativeSpeed: '1.0×',
    ramEstimate: '~700 MB',
    diskSize: '~495 MB',
    sizeBytes: 523585050,
    downloadSizeBytes: 523585050,
    huggingFaceRepo: 'onnx-community/Qwen2.5-0.5B-Instruct',
    onnxRemoteFile: 'onnx/model_quantized.onnx',
    onnxLocalFile: 'onnx/model_quantized.onnx',
    dtype: 'q8',
    modelFileName: 'model',
    descriptionKey: 'slmFastDesc'
  },
  'slm-qwen3-0.6b': {
    id: 'slm-qwen3-0.6b',
    name: 'Qwen 3 — 0.6B Instruct (Fast)',
    paramsB: 0.6,
    tier: 'fast',
    isBundled: false,
    speedRating: '3/3',
    relativeSpeed: '1.1×',
    ramEstimate: '~800 MB',
    diskSize: '~590 MB',
    sizeBytes: 617687575,
    downloadSizeBytes: 617687575,
    huggingFaceRepo: 'onnx-community/Qwen3-0.6B-ONNX',
    onnxRemoteFile: 'onnx/model_quantized.onnx',
    onnxLocalFile: 'onnx/model_quantized.onnx',
    dtype: 'q8',
    modelFileName: 'model',
    descriptionKey: 'slmQwen306bDesc'
  },
  'slm-gemma3-1b': {
    id: 'slm-gemma3-1b',
    name: 'Gemma 3 — 1B Instruct (Balanced)',
    paramsB: 1.0,
    tier: 'balanced',
    isBundled: false,
    speedRating: '2/3',
    relativeSpeed: '~1.8×',
    ramEstimate: '~1.2 GB',
    diskSize: '~860 MB',
    sizeBytes: 859454179,
    downloadSizeBytes: 859454179,
    huggingFaceRepo: 'onnx-community/gemma-3-1b-it-ONNX',
    onnxRemoteFiles: ['onnx/model_q4.onnx', 'onnx/model_q4.onnx_data'],
    onnxLocalFile: 'onnx/model_q4.onnx',
    dtype: 'q4',
    modelFileName: 'model',
    useExternalData: true,
    descriptionKey: 'slmGemma31bDesc'
  },
  'slm-balanced': {
    id: 'slm-balanced',
    name: 'Qwen 2.5 — 1.5B Instruct (Balanced)',
    paramsB: 1.5,
    tier: 'balanced',
    isBundled: false,
    speedRating: '2/3',
    relativeSpeed: '~2.2×',
    ramEstimate: '~1.8 GB',
    diskSize: '~1.48 GB',
    sizeBytes: 1590442786,
    downloadSizeBytes: 1590442786,
    huggingFaceRepo: 'onnx-community/Qwen2.5-1.5B-Instruct',
    onnxRemoteFile: 'onnx/model_quantized.onnx',
    onnxLocalFile: 'onnx/model_quantized.onnx',
    dtype: 'q8',
    modelFileName: 'model',
    descriptionKey: 'slmBalancedDesc'
  },
  'slm-qwen3-1.7b': {
    id: 'slm-qwen3-1.7b',
    name: 'Qwen 3 — 1.7B Instruct (Quality)',
    paramsB: 1.7,
    tier: 'deep',
    isBundled: false,
    speedRating: '1/3',
    relativeSpeed: '~2.8×',
    ramEstimate: '~2.1 GB',
    diskSize: '~1.62 GB',
    sizeBytes: 1742387852,
    downloadSizeBytes: 1742387852,
    huggingFaceRepo: 'onnx-community/Qwen3-1.7B-ONNX',
    onnxRemoteFile: 'onnx/model_quantized.onnx',
    onnxLocalFile: 'onnx/model_quantized.onnx',
    dtype: 'q8',
    modelFileName: 'model',
    descriptionKey: 'slmQwen317bDesc'
  },
  'slm-smollm2-1.7b': {
    id: 'slm-smollm2-1.7b',
    name: 'SmolLM2 — 1.7B Instruct (Quality)',
    paramsB: 1.7,
    tier: 'deep',
    isBundled: false,
    speedRating: '2/3',
    relativeSpeed: '~2.1×',
    ramEstimate: '~1.7 GB',
    diskSize: '~1.31 GB',
    sizeBytes: 1411969607,
    downloadSizeBytes: 1411969607,
    huggingFaceRepo: 'HuggingFaceTB/SmolLM2-1.7B-Instruct',
    onnxRemoteFile: 'onnx/model_q4.onnx',
    onnxLocalFile: 'onnx/model_q4.onnx',
    dtype: 'q4',
    modelFileName: 'model',
    descriptionKey: 'slmSmolLm217bDesc'
  },
  'slm-deep': {
    id: 'slm-deep',
    name: 'Qwen 1.8B Deep Instruct (Quality)',
    paramsB: 1.8,
    tier: 'deep',
    isBundled: false,
    speedRating: '1/3',
    relativeSpeed: '~3.2×',
    ramEstimate: '~2.2 GB',
    diskSize: '~1.75 GB',
    sizeBytes: 1879360000,
    downloadSizeBytes: 1879360000,
    huggingFaceRepo: 'Xenova/Qwen1.5-1.8B-Chat',
    onnxRemoteFile: 'onnx/decoder_model_merged_quantized.onnx',
    onnxLocalFile: 'onnx/decoder_model_merged_quantized.onnx',
    dtype: 'q8',
    modelFileName: 'decoder_model_merged',
    descriptionKey: 'slmDeepDesc'
  },
  'slm-gguf-qwen25-1.5b': {
    id: 'slm-gguf-qwen25-1.5b',
    name: 'Qwen 2.5 — 1.5B Instruct (GGUF Q4_K_M)',
    paramsB: 1.5,
    tier: 'balanced',
    backend: 'llama.cpp',
    isBundled: false,
    speedRating: '3/3',
    relativeSpeed: 'Native',
    ramEstimate: '~1.4 GB',
    diskSize: '~1.05 GB',
    sizeBytes: 1117320704,
    downloadSizeBytes: 1117320704,
    huggingFaceRepo: 'Qwen/Qwen2.5-1.5B-Instruct-GGUF',
    ggufRemoteFile: 'qwen2.5-1.5b-instruct-q4_k_m.gguf',
    ggufLocalFile: 'qwen2.5-1.5b-instruct-q4_k_m.gguf',
    descriptionKey: 'slmGgufQwen2515bDesc'
  },
  'slm-gguf-qwen25-3b': {
    id: 'slm-gguf-qwen25-3b',
    name: 'Qwen 2.5 — 3B Instruct (GGUF Q4_K_M)',
    paramsB: 3.0,
    tier: 'deep',
    backend: 'llama.cpp',
    isBundled: false,
    speedRating: '2/3',
    relativeSpeed: 'Native',
    ramEstimate: '~2.5 GB',
    diskSize: '~1.95 GB',
    sizeBytes: 2104925184,
    downloadSizeBytes: 2104925184,
    huggingFaceRepo: 'Qwen/Qwen2.5-3B-Instruct-GGUF',
    ggufRemoteFile: 'qwen2.5-3b-instruct-q4_k_m.gguf',
    ggufLocalFile: 'qwen2.5-3b-instruct-q4_k_m.gguf',
    descriptionKey: 'slmGgufQwen253bDesc'
  },
  'slm-gguf-qwen3-4b': {
    id: 'slm-gguf-qwen3-4b',
    name: 'Qwen 3 — 4B Instruct (GGUF Q4_K_M)',
    paramsB: 4.0,
    tier: 'deep',
    backend: 'llama.cpp',
    isBundled: false,
    speedRating: '2/3',
    relativeSpeed: 'Native',
    ramEstimate: '~3.2 GB',
    diskSize: '~2.50 GB',
    sizeBytes: 2500000000,
    downloadSizeBytes: 2500000000,
    huggingFaceRepo: 'Qwen/Qwen3-4B-GGUF',
    ggufRemoteFile: 'Qwen3-4B-Q4_K_M.gguf',
    ggufLocalFile: 'Qwen3-4B-Q4_K_M.gguf',
    descriptionKey: 'slmGgufQwen34bDesc'
  },
  'slm-gguf-gemma3-4b': {
    id: 'slm-gguf-gemma3-4b',
    name: 'Gemma 3 — 4B Instruct (GGUF Q4_K_M)',
    paramsB: 4.0,
    tier: 'deep',
    backend: 'llama.cpp',
    isBundled: false,
    speedRating: '2/3',
    relativeSpeed: 'Native',
    ramEstimate: '~3.1 GB',
    diskSize: '~2.32 GB',
    sizeBytes: 2490000000,
    downloadSizeBytes: 2490000000,
    huggingFaceRepo: 'unsloth/gemma-3-4b-it-GGUF',
    ggufRemoteFile: 'gemma-3-4b-it-Q4_K_M.gguf',
    ggufLocalFile: 'gemma-3-4b-it-Q4_K_M.gguf',
    descriptionKey: 'slmGgufGemma34bDesc'
  },
  'slm-gguf-llama32-3b': {
    id: 'slm-gguf-llama32-3b',
    name: 'Llama 3.2 — 3B Instruct (GGUF Q4_K_M)',
    paramsB: 3.0,
    tier: 'deep',
    backend: 'llama.cpp',
    isBundled: false,
    speedRating: '2/3',
    relativeSpeed: 'Native',
    ramEstimate: '~2.6 GB',
    diskSize: '~2.02 GB',
    sizeBytes: 2020000000,
    downloadSizeBytes: 2020000000,
    huggingFaceRepo: 'bartowski/Llama-3.2-3B-Instruct-GGUF',
    ggufRemoteFile: 'Llama-3.2-3B-Instruct-Q4_K_M.gguf',
    ggufLocalFile: 'Llama-3.2-3B-Instruct-Q4_K_M.gguf',
    descriptionKey: 'slmGgufLlama323bDesc'
  },
  'slm-gguf-eurollm-1.7b': {
    id: 'slm-gguf-eurollm-1.7b',
    name: 'EuroLLM — 1.7B Instruct (GGUF Q4_K_M)',
    paramsB: 1.7,
    tier: 'balanced',
    backend: 'llama.cpp',
    isBundled: false,
    speedRating: '3/3',
    relativeSpeed: 'Native',
    ramEstimate: '~1.5 GB',
    diskSize: '~1.10 GB',
    sizeBytes: 1180000000,
    downloadSizeBytes: 1180000000,
    huggingFaceRepo: 'mradermacher/EuroLLM-1.7B-Instruct-GGUF',
    ggufRemoteFile: 'EuroLLM-1.7B-Instruct.Q4_K_M.gguf',
    ggufLocalFile: 'EuroLLM-1.7B-Instruct.Q4_K_M.gguf',
    descriptionKey: 'slmGgufEuroLlm17bDesc'
  }
};

function getSlmConfigPath() {
  return path.join(getWritableRootDir(), 'user', 'slm-config.json');
}

function normalizeSlmContextSize(raw) {
  const num = Number(raw);
  if (!Number.isFinite(num) || num <= 0) return 4096;
  return Math.max(512, Math.min(262144, Math.round(num)));
}

async function loadSlmConfig() {
  try {
    const raw = await fs.readFile(getSlmConfigPath(), 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      return {
        activeModel: parsed.activeModel || '',
        device: parsed.device || 'auto',
        contextSize: normalizeSlmContextSize(parsed.contextSize)
      };
    }
  } catch (_) {}
  return { activeModel: '', device: 'auto', contextSize: 4096 };
}

async function saveSlmConfig(cfg) {
  try {
    const cfgPath = getSlmConfigPath();
    await fs.mkdir(path.dirname(cfgPath), { recursive: true });
    await fs.writeFile(cfgPath, JSON.stringify(cfg, null, 2), 'utf8');
    return true;
  } catch (err) {
    console.error('[SlmModel] Failed to save slm-config.json:', err);
    return false;
  }
}

function getUserSlmModelsDir() {
  return path.join(getWritableRootDir(), 'user', 'models', 'slm');
}

/**
 * Ensures ONNX model files are compatible with the bundled onnxruntime-web WASM
 * by clamping the protobuf ir_version to <= 8 if it was exported with IR version 9 or 10.
 */
function patchOnnxIrVersionSync(filePath) {
  let fd = null;
  try {
    if (!fsSync.existsSync(filePath)) return false;
    fd = fsSync.openSync(filePath, 'r+');
    const buf = Buffer.alloc(4);
    fsSync.readSync(fd, buf, 0, 4, 0);
    // Protobuf field 1 is ir_version (varint, tag 0x08).
    // If greater than 8, clamp to 8 for onnxruntime-web session creation compatibility.
    if (buf[0] === 0x08 && buf[1] > 0x08 && buf[1] <= 0x10) {
      console.log(`[SlmModel] Clamping ONNX IR version from ${buf[1]} to 8 in ${path.basename(filePath)}`);
      buf[1] = 0x08;
      fsSync.writeSync(fd, buf, 0, 2, 0);
      return true;
    }
  } catch (err) {
    console.warn('[SlmModel] Could not inspect/patch ONNX IR version:', err?.message || err);
  } finally {
    if (fd !== null) {
      try { fsSync.closeSync(fd); } catch (_) {}
    }
  }
  return false;
}

/**
 * Ensures tokenizer.json is compatible with transformers.js v2 by converting
 * any array-based BPE merges (e.g. [["Ġ", "t"], ...]) into space-separated strings ("Ġ t").
 */
function patchTokenizerCompatibilitySync(filePath) {
  try {
    if (!fsSync.existsSync(filePath)) return false;
    const raw = fsSync.readFileSync(filePath, 'utf8');
    const tok = JSON.parse(raw);
    let modified = false;

    if (tok && tok.model && Array.isArray(tok.model.merges)) {
      if (tok.model.merges.length > 0 && Array.isArray(tok.model.merges[0])) {
        console.log(`[SlmModel] Converting array merges to space-delimited strings in ${path.basename(filePath)}`);
        tok.model.merges = tok.model.merges.map(m => Array.isArray(m) ? m.join(' ') : String(m));
        modified = true;
      }
    }

    if (modified) {
      fsSync.writeFileSync(filePath, JSON.stringify(tok), 'utf8');
      return true;
    }
  } catch (err) {
    console.warn('[SlmModel] Could not inspect/patch tokenizer compatibility:', err?.message || err);
  }
  return false;
}

function _isValidSlmFolderId(modelId) {
  if (!modelId || typeof modelId !== 'string') return false;
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(modelId)) return false;
  if (modelId.indexOf('..') !== -1) return false;
  return true;
}

function _formatSlmSizeLabel(bytes) {
  const num = Number(bytes) || 0;
  if (num <= 0) return '~? MB';
  if (num >= 1024 * 1024 * 1024) {
    return `~${(num / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  return `~${Math.max(1, Math.round(num / (1024 * 1024)))} MB`;
}

function _inferCustomOnnxSpec(userModelDir) {
  const onnxDir = path.join(userModelDir, 'onnx');
  if (!fsSync.existsSync(onnxDir)) return null;

  const preferred = [
    { rel: 'onnx/model_q4f16.onnx', dtype: 'q4f16', modelFileName: 'model' },
    { rel: 'onnx/model_q4.onnx', dtype: 'q4', modelFileName: 'model' },
    { rel: 'onnx/model_int8.onnx', dtype: 'int8', modelFileName: 'model' },
    { rel: 'onnx/model_uint8.onnx', dtype: 'uint8', modelFileName: 'model' },
    { rel: 'onnx/model_quantized.onnx', dtype: 'q8', modelFileName: 'model' },
    { rel: 'onnx/model_fp16.onnx', dtype: 'fp16', modelFileName: 'model' },
    { rel: 'onnx/model.onnx', dtype: 'fp32', modelFileName: 'model' },
    { rel: 'onnx/decoder_model_merged_q4.onnx', dtype: 'q4', modelFileName: 'decoder_model_merged' },
    { rel: 'onnx/decoder_model_merged_quantized.onnx', dtype: 'q8', modelFileName: 'decoder_model_merged' },
    { rel: 'onnx/decoder_model_merged.onnx', dtype: 'fp32', modelFileName: 'decoder_model_merged' }
  ];

  let matched = null;
  for (const cand of preferred) {
    if (fsSync.existsSync(path.join(userModelDir, cand.rel))) {
      matched = { ...cand };
      break;
    }
  }

  if (!matched) {
    try {
      const entries = fsSync.readdirSync(onnxDir, { withFileTypes: true });
      const onnxFile = entries.find(e => e.isFile() && e.name.toLowerCase().endsWith('.onnx'));
      if (onnxFile) {
        const fname = onnxFile.name;
        const base = fname.slice(0, -5);
        let dtype = 'fp32';
        let modelFileName = base;
        const suffixes = [
          ['_q4f16', 'q4f16'],
          ['_q4', 'q4'],
          ['_int8', 'int8'],
          ['_uint8', 'uint8'],
          ['_quantized', 'q8'],
          ['_fp16', 'fp16']
        ];
        for (const [suf, dt] of suffixes) {
          if (base.endsWith(suf)) {
            dtype = dt;
            modelFileName = base.slice(0, -suf.length) || 'model';
            break;
          }
        }
        matched = { rel: `onnx/${fname}`, dtype, modelFileName };
      }
    } catch (_) {}
  }

  if (!matched) return null;

  const fullOnnxPath = path.join(userModelDir, matched.rel);
  const useExternalData = fsSync.existsSync(`${fullOnnxPath}_data`);
  return {
    onnxPath: fullOnnxPath,
    onnxLocalFile: matched.rel,
    dtype: matched.dtype,
    modelFileName: matched.modelFileName,
    useExternalData
  };
}

function _readCustomSlmMetaSync(userModelDir) {
  try {
    const metaPath = path.join(userModelDir, 'slm-meta.json');
    if (!fsSync.existsSync(metaPath)) return {};
    const parsed = JSON.parse(fsSync.readFileSync(metaPath, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_) {
    return {};
  }
}

function inspectCustomSlmDir(modelId) {
  if (!_isValidSlmFolderId(modelId) || SLM_MODEL_SPECS[modelId]) {
    return { installed: false, dir: '', basePath: '' };
  }
  const userModelsDir = getUserSlmModelsDir();
  const resolvedRoot = path.resolve(userModelsDir);
  const userModelDir = path.resolve(userModelsDir, modelId);
  if (path.dirname(userModelDir) !== resolvedRoot || !fsSync.existsSync(userModelDir)) {
    return { installed: false, dir: '', basePath: '' };
  }

  const meta = _readCustomSlmMetaSync(userModelDir);
  const ggufPath = findGgufFileInDir(userModelDir, fsSync, path);
  if (ggufPath) {
    const mmprojPath = findMmprojFileInDir(userModelDir, fsSync, path, meta.mmprojFile);
    const modalities = detectMmprojModalities(mmprojPath, meta);
    return {
      installed: true,
      isCustom: true,
      backend: 'llama.cpp',
      ggufFile: path.basename(ggufPath),
      mmprojFile: mmprojPath ? path.basename(mmprojPath) : '',
      supportsVision: Boolean(modalities.vision),
      supportsAudio: Boolean(modalities.audio),
      dir: userModelDir,
      basePath: userModelsDir,
      meta
    };
  }

  const cfgPath = path.join(userModelDir, 'config.json');
  const tokPath = path.join(userModelDir, 'tokenizer.json');
  const tokCfgPath = path.join(userModelDir, 'tokenizer_config.json');
  if (!fsSync.existsSync(cfgPath) || !fsSync.existsSync(tokPath)) {
    return { installed: false, dir: '', basePath: '' };
  }
  if (!fsSync.existsSync(tokCfgPath)) {
    try { fsSync.writeFileSync(tokCfgPath, '{}', 'utf8'); } catch (_) {}
  }

  const onnxSpec = _inferCustomOnnxSpec(userModelDir);
  if (!onnxSpec) {
    return { installed: false, dir: '', basePath: '' };
  }

  patchOnnxIrVersionSync(onnxSpec.onnxPath);
  patchTokenizerCompatibilitySync(tokPath);

  return {
    installed: true,
    isCustom: true,
    backend: 'onnx',
    dir: userModelDir,
    basePath: userModelsDir,
    dtype: meta.dtype || onnxSpec.dtype,
    modelFileName: meta.modelFileName || onnxSpec.modelFileName,
    useExternalData: meta.useExternalData !== undefined ? Boolean(meta.useExternalData) : onnxSpec.useExternalData,
    meta
  };
}

async function discoverCustomSlmModels() {
  const userModelsDir = getUserSlmModelsDir();
  const customModels = [];
  if (!fsSync.existsSync(userModelsDir)) return customModels;

  try {
    const entries = await fs.readdir(userModelsDir, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const modelId = entry.name;
      if (SLM_MODEL_SPECS[modelId] || !_isValidSlmFolderId(modelId)) continue;

      const status = inspectCustomSlmDir(modelId);
      if (!status.installed) continue;

      const sizeBytes = await _getDirSizeBytes(status.dir);
      const diskLabel = _formatSlmSizeLabel(sizeBytes);
      const meta = status.meta || {};
      const customName = (typeof meta.name === 'string' && meta.name.trim()) ? meta.name.trim() : '';
      const defaultName = (typeof meta.huggingFaceRepo === 'string' && meta.huggingFaceRepo.trim())
        ? (meta.huggingFaceRepo.split('/')[1] || modelId)
        : modelId;
      customModels.push({
        id: modelId,
        name: customName || defaultName,
        defaultName: defaultName,
        hasCustomName: Boolean(customName),
        tier: 'custom',
        isCustom: true,
        isBundled: false,
        isInstalled: true,
        isActive: false,
        speedRating: meta.speedRating || 'Custom',
        relativeSpeed: meta.relativeSpeed || 'Local',
        ramEstimate: meta.ramEstimate || diskLabel,
        diskSize: diskLabel,
        downloadSizeBytes: sizeBytes,
        sizeBytes,
        modelDir: status.dir,
        basePath: status.basePath,
        backend: status.backend || meta.backend || 'onnx',
        ggufFile: status.ggufFile || meta.ggufFile || '',
        mmprojFile: status.mmprojFile || meta.mmprojFile || '',
        supportsVision: Boolean(status.supportsVision || (meta.modalities && meta.modalities.vision)),
        supportsAudio: Boolean(status.supportsAudio || (meta.modalities && meta.modalities.audio)),
        dtype: status.dtype || 'q8',
        modelFileName: status.modelFileName || 'model',
        useExternalData: Boolean(status.useExternalData),
        descriptionKey: 'slmCustomModelDesc',
        description: (typeof meta.description === 'string' && meta.description.trim()) ? meta.description.trim() : ''
      });
    }
  } catch (err) {
    console.warn('[SlmModel] Failed to scan custom SLM models:', err?.message || err);
  }

  customModels.sort((a, b) => String(a.name).localeCompare(String(b.name)));
  return customModels;
}

async function isSlmModelInstalled(modelId) {
  const spec = SLM_MODEL_SPECS[modelId];
  if (!spec) {
    return inspectCustomSlmDir(modelId);
  }
  const userModelsDir = getUserSlmModelsDir();
  const userModelDir = path.join(userModelsDir, modelId);

  if (spec.backend === 'llama.cpp') {
    const expectedPath = spec.ggufLocalFile ? path.join(userModelDir, spec.ggufLocalFile) : '';
    const ggufPath = (expectedPath && fsSync.existsSync(expectedPath))
      ? expectedPath
      : findGgufFileInDir(userModelDir, fsSync, path);
    if (ggufPath) {
      const specMeta = _readCustomSlmMetaSync(userModelDir);
      const mmprojPath = findMmprojFileInDir(userModelDir, fsSync, path, specMeta.mmprojFile || spec.mmprojLocalFile);
      const modalities = detectMmprojModalities(mmprojPath, Object.assign({}, spec, specMeta));
      return {
        installed: true,
        dir: userModelDir,
        basePath: userModelsDir,
        backend: 'llama.cpp',
        ggufFile: path.basename(ggufPath),
        mmprojFile: mmprojPath ? path.basename(mmprojPath) : '',
        supportsVision: Boolean(modalities.vision),
        supportsAudio: Boolean(modalities.audio)
      };
    }
    return { installed: false, dir: '', basePath: '', backend: 'llama.cpp' };
  }

  const cfgPath = path.join(userModelDir, 'config.json');
  const tokPath = path.join(userModelDir, 'tokenizer.json');
  const tokCfgPath = path.join(userModelDir, 'tokenizer_config.json');
  if (!fsSync.existsSync(cfgPath) || !fsSync.existsSync(tokPath)) {
    return { installed: false, dir: '', basePath: '' };
  }
  if (!fsSync.existsSync(tokCfgPath)) {
    try { fsSync.writeFileSync(tokCfgPath, '{}', 'utf8'); } catch (_) {}
  }

  const requiredOnnxFiles = Array.isArray(spec.onnxRemoteFiles) && spec.onnxRemoteFiles.length
    ? spec.onnxRemoteFiles
    : [spec.onnxLocalFile];

  let allOnnxExist = requiredOnnxFiles.every(rel => fsSync.existsSync(path.join(userModelDir, rel)));
  let resolvedModelFileName = spec.modelFileName || 'model';

  // Backward compatibility: older v2 downloads saved model_quantized.onnx as decoder_model_merged_quantized.onnx
  if (!allOnnxExist && spec.onnxLocalFile === 'onnx/model_quantized.onnx') {
    const legacyOnnxPath = path.join(userModelDir, 'onnx/decoder_model_merged_quantized.onnx');
    if (fsSync.existsSync(legacyOnnxPath)) {
      allOnnxExist = true;
      resolvedModelFileName = 'decoder_model_merged';
      patchOnnxIrVersionSync(legacyOnnxPath);
    }
  }

  if (allOnnxExist) {
    const primaryOnnxPath = path.join(userModelDir, spec.onnxLocalFile);
    if (fsSync.existsSync(primaryOnnxPath)) {
      patchOnnxIrVersionSync(primaryOnnxPath);
    }
    const tokCfgPath = path.join(userModelDir, 'tokenizer_config.json');
    if (!fsSync.existsSync(tokCfgPath)) {
      try { fsSync.writeFileSync(tokCfgPath, '{}', 'utf8'); } catch (_) {}
    }
    patchTokenizerCompatibilitySync(tokPath);
    return { installed: true, dir: userModelDir, basePath: userModelsDir, modelFileName: resolvedModelFileName };
  }
  return { installed: false, dir: '', basePath: '' };
}

ipcMain.handle('slm:list-models', async () => {
  try {
    const config = await loadSlmConfig();
    let activeModel = config.activeModel || '';
    const modelsList = [];

    for (const [modelId, spec] of Object.entries(SLM_MODEL_SPECS)) {
      const status = await isSlmModelInstalled(modelId);
      let sizeBytes = spec.sizeBytes;
      if (status.installed && status.dir) {
        const calculatedSize = await _getDirSizeBytes(status.dir);
        if (calculatedSize > 0) sizeBytes = calculatedSize;
      }

      const meta = (status.installed && status.dir) ? _readCustomSlmMetaSync(status.dir) : {};
      const customName = (typeof meta.name === 'string' && meta.name.trim()) ? meta.name.trim() : '';
      modelsList.push({
        id: spec.id,
        name: customName || spec.name,
        defaultName: spec.name,
        hasCustomName: Boolean(customName),
        tier: spec.tier,
        paramsB: typeof spec.paramsB === 'number' ? spec.paramsB : null,
        isCustom: false,
        isBundled: false,
        isInstalled: status.installed,
        isActive: activeModel === spec.id && status.installed,
        speedRating: spec.speedRating,
        relativeSpeed: spec.relativeSpeed,
        ramEstimate: spec.ramEstimate,
        diskSize: spec.diskSize,
        downloadSizeBytes: spec.downloadSizeBytes,
        sizeBytes: sizeBytes,
        modelDir: status.dir,
        basePath: status.basePath,
        backend: spec.backend || status.backend || 'onnx',
        ggufFile: status.ggufFile || spec.ggufLocalFile || '',
        mmprojFile: status.mmprojFile || meta.mmprojFile || '',
        supportsVision: Boolean(status.supportsVision || (meta.modalities && meta.modalities.vision)),
        supportsAudio: Boolean(status.supportsAudio || (meta.modalities && meta.modalities.audio)),
        dtype: spec.dtype || 'q8',
        modelFileName: status.modelFileName || spec.modelFileName || 'model',
        useExternalData: Boolean(spec.useExternalData),
        descriptionKey: spec.descriptionKey
      });
    }

    const customModels = await discoverCustomSlmModels();
    for (const customMod of customModels) {
      customMod.isActive = activeModel === customMod.id;
      modelsList.push(customMod);
    }

    const activeModelObj = modelsList.find(m => m.id === activeModel && m.isInstalled);
    if (!activeModelObj) {
      const firstInstalled = modelsList.find(m => m.isInstalled);
      activeModel = firstInstalled ? firstInstalled.id : '';
      await saveSlmConfig({ ...config, activeModel });
      for (const m of modelsList) {
        m.isActive = Boolean(activeModel && m.id === activeModel);
      }
    }

    return {
      ok: true,
      activeModel: activeModel,
      device: config.device || 'auto',
      contextSize: config.contextSize || 4096,
      models: modelsList,
      userModelsDir: getUserSlmModelsDir()
    };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle('slm:get-config', async () => {
  try {
    const config = await loadSlmConfig();
    return { ok: true, config, userModelsDir: getUserSlmModelsDir() };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle('slm:set-active-model', async (_event, request = {}) => {
  try {
    const modelId = request.modelId;
    if (!modelId || (!SLM_MODEL_SPECS[modelId] && !_isValidSlmFolderId(modelId))) {
      return { ok: false, error: 'Invalid SLM model ID' };
    }
    const status = await isSlmModelInstalled(modelId);
    if (!status.installed) {
      return { ok: false, error: 'Model is not installed on this system' };
    }
    const existing = await loadSlmConfig();
    const nextCfg = {
      ...existing,
      activeModel: modelId,
      device: request.device || existing.device || 'auto'
    };
    await saveSlmConfig(nextCfg);
    return { ok: true, activeModel: modelId, basePath: status.basePath, modelDir: status.dir };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle('slm:set-device', async (_event, request = {}) => {
  try {
    const rawDevice = request && typeof request.device === 'string' ? request.device.trim().toLowerCase() : 'auto';
    const device = rawDevice === 'cpu' ? 'cpu' : 'auto';
    const existing = await loadSlmConfig();
    const nextCfg = {
      ...existing,
      device
    };
    await saveSlmConfig(nextCfg);
    return { ok: true, device };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle('slm:set-context-size', async (_event, request = {}) => {
  try {
    const contextSize = normalizeSlmContextSize(request && request.contextSize);
    const existing = await loadSlmConfig();
    const nextCfg = {
      ...existing,
      contextSize
    };
    await saveSlmConfig(nextCfg);
    return { ok: true, contextSize };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle('slm:rename-model', async (_event, request = {}) => {
  try {
    const modelId = request.modelId;
    if (!modelId || (!SLM_MODEL_SPECS[modelId] && !_isValidSlmFolderId(modelId))) {
      return { ok: false, error: 'Invalid SLM model ID' };
    }
    const status = await isSlmModelInstalled(modelId);
    if (!status.installed || !status.dir) {
      return { ok: false, error: 'Model is not installed on this system' };
    }

    const trimmedName = String(request.name == null ? '' : request.name).trim().slice(0, 100);
    const metaPath = path.join(status.dir, 'slm-meta.json');
    const meta = _readCustomSlmMetaSync(status.dir);

    if (trimmedName) {
      meta.name = trimmedName;
    } else {
      delete meta.name;
    }

    if (Object.keys(meta).length > 0) {
      await fs.writeFile(metaPath, JSON.stringify(meta, null, 2), 'utf8');
    } else if (fsSync.existsSync(metaPath)) {
      await fs.rm(metaPath, { force: true });
    }

    const spec = SLM_MODEL_SPECS[modelId];
    const defaultName = spec
      ? spec.name
      : ((typeof meta.huggingFaceRepo === 'string' && meta.huggingFaceRepo.trim())
        ? (meta.huggingFaceRepo.split('/')[1] || modelId)
        : modelId);

    return {
      ok: true,
      modelId,
      name: trimmedName || defaultName,
      defaultName,
      hasCustomName: Boolean(trimmedName)
    };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle('slm:delete-model', async (_event, request = {}) => {
  try {
    const modelId = request.modelId;
    if (!modelId || (!SLM_MODEL_SPECS[modelId] && !_isValidSlmFolderId(modelId))) {
      return { ok: false, error: 'Invalid SLM model ID' };
    }

    const userModelsDir = getUserSlmModelsDir();
    const resolvedRoot = path.resolve(userModelsDir);
    const modelDir = path.resolve(userModelsDir, modelId);
    if (path.dirname(modelDir) !== resolvedRoot) {
      return { ok: false, error: 'Invalid SLM model path' };
    }
    if (fsSync.existsSync(modelDir)) {
      await fs.rm(modelDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 });
    }

    const config = await loadSlmConfig();
    if (config.activeModel === modelId) {
      let nextActive = '';
      for (const candidateId of Object.keys(SLM_MODEL_SPECS)) {
        if (candidateId === modelId) continue;
        const st = await isSlmModelInstalled(candidateId);
        if (st.installed) {
          nextActive = candidateId;
          break;
        }
      }
      if (!nextActive) {
        const remainingCustom = await discoverCustomSlmModels();
        if (remainingCustom.length > 0) {
          nextActive = remainingCustom[0].id;
        }
      }
      await saveSlmConfig({ ...config, activeModel: nextActive });
      return { ok: true, modelId, activeModel: nextActive };
    }

    return { ok: true, modelId, activeModel: config.activeModel };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle('slm:open-models-dir', async () => {
  try {
    const dir = getUserSlmModelsDir();
    await fs.mkdir(dir, { recursive: true });
    if (shell && typeof shell.openPath === 'function') {
      const openErr = await shell.openPath(dir);
      if (openErr) {
        return { ok: false, error: openErr, dir };
      }
    }
    return { ok: true, dir };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

const _activeSlmDownloads = new Map();
const _activeSlmCancelStates = new Map();
const SLM_DOWNLOAD_STATE_FILE = '.slm-download-state.json';

function _getSlmStageDir(userModelsDir, modelId) {
  return path.join(userModelsDir, `.tmp-${modelId}`);
}

function _getSlmStateFilePath(stageDir) {
  return path.join(stageDir, SLM_DOWNLOAD_STATE_FILE);
}

function _readSlmDownloadStateSync(userModelsDir, modelId) {
  if (!_isValidSlmFolderId(modelId)) return null;
  const stageDir = _getSlmStageDir(userModelsDir, modelId);
  const statePath = _getSlmStateFilePath(stageDir);
  try {
    if (!fsSync.existsSync(statePath)) return null;
    const raw = JSON.parse(fsSync.readFileSync(statePath, 'utf8'));
    if (!raw || typeof raw !== 'object' || !raw.repo || !Array.isArray(raw.filesToDownload)) return null;
    return raw;
  } catch (_) {
    return null;
  }
}

async function _writeSlmDownloadState(stageDir, stateObj) {
  try {
    await fs.mkdir(stageDir, { recursive: true });
    await fs.writeFile(_getSlmStateFilePath(stageDir), JSON.stringify(stateObj, null, 2), 'utf8');
  } catch (_) {}
}

function _computeStageLoadedBytesSync(stageDir, filesToDownload) {
  let total = 0;
  for (const f of filesToDownload) {
    if (!f || !f.local) continue;
    try {
      const p = path.join(stageDir, f.local);
      if (fsSync.existsSync(p)) {
        total += fsSync.statSync(p).size || 0;
      }
    } catch (_) {}
  }
  return total;
}

async function _replaceDirFromStage(stageDir, destDir) {
  if (fsSync.existsSync(destDir)) {
    try {
      await fs.rm(destDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 });
    } catch (rmErr) {
      if (fsSync.existsSync(destDir)) {
        const staleDir = `${destDir}.old-${Date.now()}`;
        try {
          await fs.rename(destDir, staleDir);
          fs.rm(staleDir, { recursive: true, force: true, maxRetries: 4, retryDelay: 150 }).catch(() => {});
        } catch (_) {
          throw rmErr;
        }
      }
    }
  }

  const retryableCodes = new Set(['ENOTEMPTY', 'EPERM', 'EBUSY', 'EACCES']);
  let lastRenameErr = null;
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      if (fsSync.existsSync(destDir)) {
        await fs.rm(destDir, { recursive: true, force: true, maxRetries: 4, retryDelay: 120 });
      }
      await fs.rename(stageDir, destDir);
      return;
    } catch (err) {
      lastRenameErr = err;
      if (!retryableCodes.has(err && err.code) || attempt === 4) {
        break;
      }
      await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
    }
  }

  if (lastRenameErr && (retryableCodes.has(lastRenameErr.code) || lastRenameErr.code === 'EXDEV')) {
    if (fsSync.existsSync(destDir)) {
      await fs.rm(destDir, { recursive: true, force: true, maxRetries: 6, retryDelay: 150 });
    }
    await fs.cp(stageDir, destDir, { recursive: true, force: true });
    await fs.rm(stageDir, { recursive: true, force: true, maxRetries: 4, retryDelay: 120 }).catch(() => {});
    return;
  }

  throw lastRenameErr;
}

async function _downloadSlmFilesFromRepo(event, opts) {
  const modelId = opts && opts.modelId;
  if (_activeSlmDownloads.has(modelId)) {
    return { ok: false, error: 'A download for this model is already in progress.' };
  }
  const cancelState = { cancelled: false, paused: false, abort: null, onRangeIgnored: null };
  _activeSlmCancelStates.set(modelId, cancelState);

  const runDownload = async () => {
    const {
      repo,
      filesToDownload,
      totalExpectedBytes,
      primaryOnnxRel,
      metaOverride
    } = opts;
    const userModelsDir = getUserSlmModelsDir();
    const destDir = path.join(userModelsDir, modelId);
    const stageDir = _getSlmStageDir(userModelsDir, modelId);

    const existingState = _readSlmDownloadStateSync(userModelsDir, modelId);
    const canResumeFromStage = Boolean(
      existingState &&
      existingState.repo === repo &&
      Array.isArray(existingState.completedFiles)
    );
    const completedFiles = new Set(canResumeFromStage ? existingState.completedFiles : []);

    const expectedBytes = Math.max(1, Number(totalExpectedBytes) || 523585050);
    let overallLoaded = 0;
    let currentFileRemote = '';
    let lastStatePersistAt = 0;

    const persistState = async (status = 'downloading') => {
      await _writeSlmDownloadState(stageDir, {
        modelId,
        repo,
        backend: opts.backend || 'onnx',
        filesToDownload,
        totalExpectedBytes: expectedBytes,
        primaryOnnxRel: primaryOnnxRel || '',
        metaOverride: metaOverride || null,
        displayName: (metaOverride && metaOverride.name) || (SLM_MODEL_SPECS[modelId] && SLM_MODEL_SPECS[modelId].name) || modelId,
        completedFiles: Array.from(completedFiles),
        loadedBytes: overallLoaded,
        currentFile: currentFileRemote,
        status,
        updatedAt: Date.now()
      });
    };

    const notifyProgress = (data) => {
      if (event.sender && !event.sender.isDestroyed()) {
        try {
          event.sender.send('slm:download-progress', {
            modelId,
            ...data
          });
        } catch (_) {}
      }
    };

    try {
      await fs.mkdir(userModelsDir, { recursive: true });
      if (!canResumeFromStage && fsSync.existsSync(stageDir)) {
        await fs.rm(stageDir, { recursive: true, force: true, maxRetries: 4, retryDelay: 120 }).catch(() => {});
      }
      await fs.mkdir(stageDir, { recursive: true });

      overallLoaded = _computeStageLoadedBytesSync(stageDir, filesToDownload);
      const initPct = Math.min(99.9, Math.round((overallLoaded / expectedBytes) * 1000) / 10);
      await persistState('downloading');
      notifyProgress({ phase: 'downloading', loadedBytes: overallLoaded, totalBytes: expectedBytes, percent: initPct });

      for (const fileSpec of filesToDownload) {
        if (cancelState.paused) {
          const pErr = new Error('Download paused');
          pErr.code = 'SLM_PAUSED';
          throw pErr;
        }
        if (event.sender && event.sender.isDestroyed()) {
          throw new Error('Download aborted: window closed');
        }

        const targetFilePath = path.join(stageDir, fileSpec.local);
        if (completedFiles.has(fileSpec.local) && fsSync.existsSync(targetFilePath)) {
          continue;
        }

        currentFileRemote = fileSpec.remote;
        const primaryUrl = `https://huggingface.co/${repo}/resolve/main/${fileSpec.remote}`;
        const fallbackUrl = `https://hf-mirror.com/${repo}/resolve/main/${fileSpec.remote}`;

        let existingFileBytes = 0;
        try {
          if (fsSync.existsSync(targetFilePath)) {
            existingFileBytes = fsSync.statSync(targetFilePath).size || 0;
          }
        } catch (_) {}

        let downloaded = false;
        let lastErr = null;
        const bytesBeforeFile = Math.max(0, overallLoaded - existingFileBytes);

        for (const candidateUrl of [primaryUrl, fallbackUrl]) {
          if (cancelState.paused) {
            const pErr = new Error('Download paused');
            pErr.code = 'SLM_PAUSED';
            throw pErr;
          }
          cancelState.onRangeIgnored = () => {
            existingFileBytes = 0;
            overallLoaded = bytesBeforeFile;
          };
          try {
            await _downloadFileWithRedirect(
              candidateUrl,
              targetFilePath,
              (chunkBytes) => {
                overallLoaded += chunkBytes;
                const pct = Math.min(99.9, Math.round((overallLoaded / expectedBytes) * 1000) / 10);
                notifyProgress({
                  phase: 'downloading',
                  loadedBytes: overallLoaded,
                  totalBytes: expectedBytes,
                  percent: pct,
                  currentFile: fileSpec.remote
                });
                const now = Date.now();
                if (now - lastStatePersistAt > 4000) {
                  lastStatePersistAt = now;
                  persistState('downloading').catch(() => {});
                }
              },
              5,
              cancelState,
              existingFileBytes
            );
            downloaded = true;
            completedFiles.add(fileSpec.local);
            await persistState('downloading');
            break;
          } catch (dlErr) {
            if (cancelState.paused || (dlErr && dlErr.code === 'SLM_PAUSED')) {
              throw dlErr;
            }
            lastErr = dlErr;
            try {
              existingFileBytes = fsSync.existsSync(targetFilePath) ? (fsSync.statSync(targetFilePath).size || 0) : 0;
            } catch (_) {
              existingFileBytes = 0;
            }
            overallLoaded = bytesBeforeFile + existingFileBytes;
          }
        }

        if (!downloaded) {
          if (!fileSpec.required) {
            console.warn(`[SlmModel] Optional file ${fileSpec.remote} skipped:`, lastErr?.message);
          } else {
            throw new Error(`Failed to download ${fileSpec.remote}: ${lastErr?.message || 'Network error'}`);
          }
        }
      }

      notifyProgress({ phase: 'extracting', loadedBytes: overallLoaded, totalBytes: expectedBytes, percent: 100 });

      const isLlamaBackend = Boolean(opts && opts.backend === 'llama.cpp');
      if (isLlamaBackend) {
        const requiredGgufEntries = filesToDownload.filter(f => f.isGguf && f.required);
        const allGgufPresent = requiredGgufEntries.length > 0 && requiredGgufEntries.every(entry => {
          const p = path.join(stageDir, entry.local);
          try {
            return fsSync.existsSync(p) && fsSync.statSync(p).size > 0;
          } catch (_) {
            return false;
          }
        });
        if (!allGgufPresent) {
          throw new Error('Downloaded GGUF model is incomplete or empty.');
        }
        const invalidGguf = requiredGgufEntries.find(entry => !_hasValidGgufMagic(path.join(stageDir, entry.local)));
        if (invalidGguf) {
          throw new Error(`Downloaded file "${invalidGguf.local}" is not a valid GGUF model (invalid header — file may be corrupt, truncated, or mis-offset). Please delete and re-download it.`);
        }
      } else {
        const checkCfg = path.join(stageDir, 'config.json');
        const checkTok = path.join(stageDir, 'tokenizer.json');
        const checkOnnx = path.join(stageDir, primaryOnnxRel);
        const requiredOnnxEntries = filesToDownload.filter(f => f.isOnnx && f.required);
        const allOnnxPresent = requiredOnnxEntries.every(entry => fsSync.existsSync(path.join(stageDir, entry.local)));

        if (!fsSync.existsSync(checkCfg) || !fsSync.existsSync(checkTok) || !allOnnxPresent) {
          throw new Error('Downloaded SLM model is incomplete: missing required config, tokenizer, or ONNX files');
        }

        patchOnnxIrVersionSync(checkOnnx);
        patchTokenizerCompatibilitySync(checkTok);
      }

      if (metaOverride && typeof metaOverride === 'object') {
        await fs.writeFile(path.join(stageDir, 'slm-meta.json'), JSON.stringify(metaOverride, null, 2), 'utf8');
      }

      try {
        const statePath = _getSlmStateFilePath(stageDir);
        if (fsSync.existsSync(statePath)) await fs.unlink(statePath);
      } catch (_) {}

      await _replaceDirFromStage(stageDir, destDir);

      const existingCfg = await loadSlmConfig();
      await saveSlmConfig({ ...existingCfg, activeModel: modelId });

      notifyProgress({ phase: 'complete', percent: 100 });
      return { ok: true, modelId, destDir, basePath: userModelsDir };
    } catch (err) {
      if (cancelState.paused || (err && err.code === 'SLM_PAUSED')) {
        const diskLoaded = _computeStageLoadedBytesSync(stageDir, filesToDownload);
        overallLoaded = Math.max(overallLoaded, diskLoaded);
        const pct = Math.min(99.9, Math.round((overallLoaded / expectedBytes) * 1000) / 10);
        await persistState('paused');
        notifyProgress({
          phase: 'paused',
          loadedBytes: overallLoaded,
          totalBytes: expectedBytes,
          percent: pct,
          currentFile: currentFileRemote
        });
        return {
          ok: false,
          paused: true,
          modelId,
          loadedBytes: overallLoaded,
          totalBytes: expectedBytes,
          percent: pct
        };
      }
      try {
        if (fsSync.existsSync(stageDir)) {
          await fs.rm(stageDir, { recursive: true, force: true, maxRetries: 4, retryDelay: 120 });
        }
      } catch (_) {}
      return { ok: false, error: err?.message || String(err) };
    }
  };

  const promise = runDownload().finally(() => {
    _activeSlmDownloads.delete(modelId);
    _activeSlmCancelStates.delete(modelId);
  });
  _activeSlmDownloads.set(modelId, promise);
  return promise;
}

ipcMain.handle('slm:pause-download', async (_event, request = {}) => {
  const modelId = String((request && request.modelId) || '').trim();
  if (!modelId) return { ok: false, error: 'Missing modelId' };
  const cancelState = _activeSlmCancelStates.get(modelId);
  if (!cancelState) {
    return { ok: false, error: 'No active download for this model' };
  }
  cancelState.paused = true;
  cancelState.cancelled = true;
  if (typeof cancelState.abort === 'function') {
    cancelState.abort();
  }
  return { ok: true, modelId };
});

ipcMain.handle('slm:list-paused-downloads', async () => {
  try {
    const userModelsDir = getUserSlmModelsDir();
    if (!fsSync.existsSync(userModelsDir)) return { ok: true, downloads: [] };
    const entries = await fs.readdir(userModelsDir, { withFileTypes: true });
    const list = [];
    for (const ent of entries) {
      if (!ent.isDirectory() || !ent.name.startsWith('.tmp-')) continue;
      const modelId = ent.name.slice(5);
      if (!_isValidSlmFolderId(modelId)) continue;
      if (_activeSlmDownloads.has(modelId)) continue;
      const st = _readSlmDownloadStateSync(userModelsDir, modelId);
      if (!st) continue;
      const stageDir = _getSlmStageDir(userModelsDir, modelId);
      const loadedBytes = _computeStageLoadedBytesSync(stageDir, st.filesToDownload);
      const totalBytes = Math.max(1, Number(st.totalExpectedBytes) || 1);
      const percent = Math.min(99.9, Math.round((loadedBytes / totalBytes) * 1000) / 10);
      list.push({
        modelId: st.modelId || modelId,
        displayName: st.displayName || (st.metaOverride && st.metaOverride.name) || modelId,
        repo: st.repo,
        backend: st.backend || 'onnx',
        loadedBytes,
        totalBytes,
        percent,
        currentFile: st.currentFile || '',
        updatedAt: st.updatedAt || 0
      });
    }
    list.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    return { ok: true, downloads: list };
  } catch (err) {
    return { ok: false, error: err?.message || String(err), downloads: [] };
  }
});

ipcMain.handle('slm:resume-download', async (event, request = {}) => {
  const modelId = String((request && request.modelId) || '').trim();
  if (!_isValidSlmFolderId(modelId)) {
    return { ok: false, error: 'Invalid modelId' };
  }
  const userModelsDir = getUserSlmModelsDir();
  const st = _readSlmDownloadStateSync(userModelsDir, modelId);
  if (!st) {
    return { ok: false, error: 'No paused download found for this model.' };
  }
  return _downloadSlmFilesFromRepo(event, {
    modelId,
    backend: st.backend || 'onnx',
    repo: st.repo,
    filesToDownload: st.filesToDownload,
    totalExpectedBytes: st.totalExpectedBytes,
    primaryOnnxRel: st.primaryOnnxRel || '',
    metaOverride: st.metaOverride || null
  });
});

ipcMain.handle('slm:discard-download', async (_event, request = {}) => {
  const modelId = String((request && request.modelId) || '').trim();
  if (!_isValidSlmFolderId(modelId)) {
    return { ok: false, error: 'Invalid modelId' };
  }
  if (_activeSlmDownloads.has(modelId)) {
    const cancelState = _activeSlmCancelStates.get(modelId);
    if (cancelState) {
      cancelState.paused = false;
      cancelState.cancelled = true;
      if (typeof cancelState.abort === 'function') cancelState.abort();
    }
  }
  const stageDir = _getSlmStageDir(getUserSlmModelsDir(), modelId);
  try {
    if (fsSync.existsSync(stageDir)) {
      await fs.rm(stageDir, { recursive: true, force: true, maxRetries: 4, retryDelay: 120 });
    }
    return { ok: true, modelId };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle('slm:download-model', async (event, request = {}) => {
  const modelId = request.modelId;
  if (!modelId || !SLM_MODEL_SPECS[modelId]) {
    return { ok: false, error: 'Invalid SLM model specified' };
  }
  const spec = SLM_MODEL_SPECS[modelId];
  if (spec.backend === 'llama.cpp') {
    const ggufLocal = spec.ggufLocalFile || path.posix.basename(spec.ggufRemoteFile || 'model.gguf');
    return _downloadSlmFilesFromRepo(event, {
      modelId,
      backend: 'llama.cpp',
      repo: spec.huggingFaceRepo,
      filesToDownload: [{ remote: spec.ggufRemoteFile, local: ggufLocal, required: true, isGguf: true }],
      totalExpectedBytes: spec.downloadSizeBytes || 1117320704,
      metaOverride: {
        name: spec.name,
        backend: 'llama.cpp',
        ggufFile: ggufLocal,
        huggingFaceRepo: spec.huggingFaceRepo
      }
    });
  }

  const onnxEntries = Array.isArray(spec.onnxRemoteFiles) && spec.onnxRemoteFiles.length
    ? spec.onnxRemoteFiles.map(f => ({ remote: f, local: f, required: true, isOnnx: true }))
    : [{ remote: spec.onnxRemoteFile, local: spec.onnxLocalFile, required: true, isOnnx: true }];

  const filesToDownload = [
    ...SLM_TEXT_FILES.map(f => ({ remote: f.name, local: f.name, required: f.required, isOnnx: false })),
    ...onnxEntries
  ];

  return _downloadSlmFilesFromRepo(event, {
    modelId,
    backend: 'onnx',
    repo: spec.huggingFaceRepo,
    filesToDownload,
    totalExpectedBytes: spec.downloadSizeBytes || 523585050,
    primaryOnnxRel: spec.onnxLocalFile
  });
});

function _parseGgufQuantFromName(fname) {
  const m = String(fname || '').match(/[-._]((?:I?Q\d+(?:_[A-Z0-9]+)*)|(?:F16|BF16|F32))\.gguf$/i);
  return m ? m[1].toUpperCase() : 'GGUF';
}

ipcMain.handle('slm:inspect-hf-repo', async (_event, request = {}) => {
  try {
    const repo = _parseHfRepoInput(request.repoOrUrl);
    if (!repo) {
      return { ok: false, error: 'Invalid Hugging Face repository ID or URL. Expected format: owner/model-name' };
    }

    let tree = null;
    let lastErr = null;
    for (const host of ['huggingface.co', 'hf-mirror.com']) {
      try {
        tree = await _fetchJsonWithRedirect(`https://${host}/api/models/${repo}/tree/main?recursive=true`);
        if (Array.isArray(tree)) break;
      } catch (err) {
        lastErr = err;
      }
    }

    if (!Array.isArray(tree)) {
      const msg = (lastErr && lastErr.statusCode === 404)
        ? `Repository "${repo}" was not found on Hugging Face (or is private).`
        : `Could not inspect "${repo}": ${lastErr?.message || 'Network error'}`;
      return { ok: false, error: msg };
    }

    const fileMap = new Map();
    for (const item of tree) {
      if (item && item.type === 'file' && item.path) {
        fileMap.set(item.path, Number(item.size) || 0);
      }
    }

    const hasOnnxMeta = fileMap.has('config.json') && fileMap.has('tokenizer.json');
    const onnxPaths = hasOnnxMeta
      ? Array.from(fileMap.keys()).filter(p => /^onnx\/[^/]+\.onnx$/i.test(p))
      : [];
    const ggufPaths = Array.from(fileMap.keys()).filter(p =>
      /\.gguf$/i.test(p) && !/(^|\/)mmproj/i.test(p) && !/-\d{5}-of-\d{5}\.gguf$/i.test(p)
    );
    const mmprojPaths = Array.from(fileMap.keys()).filter(p =>
      /(^|\/)mmproj.*\.gguf$/i.test(p)
    );
    const mmprojOptions = mmprojPaths.map((mp) => {
      const mpBytes = fileMap.get(mp) || 0;
      const mpMod = detectMmprojModalities(mp, { huggingFaceRepo: repo });
      return {
        file: mp,
        name: path.posix.basename(mp),
        totalBytes: mpBytes,
        sizeLabel: _formatSlmSizeLabel(mpBytes),
        vision: Boolean(mpMod.vision),
        audio: Boolean(mpMod.audio)
      };
    }).sort((a, b) => a.totalBytes - b.totalBytes);

    if (onnxPaths.length === 0 && ggufPaths.length === 0) {
      const errMsg = (!hasOnnxMeta)
        ? `Repository "${repo}" has no .gguf files and is missing config.json or tokenizer.json (required for Transformers.js ONNX).`
        : `No ONNX (under onnx/) or GGUF (.gguf) model files found in "${repo}".`;
      return { ok: false, error: errMsg };
    }

    const DTYPE_PRIORITY = { q4: 1, q4f16: 2, q8: 3, int8: 4, uint8: 5, fp16: 6, fp32: 7 };
    const onnxVariants = onnxPaths.map((onnxPath) => {
      const fname = path.posix.basename(onnxPath);
      const parsed = _parseOnnxVariantFromName(fname);
      const extraFiles = [];
      let totalBytes = fileMap.get(onnxPath) || 0;
      const dataCandidate = `${onnxPath}_data`;
      if (fileMap.has(dataCandidate)) {
        extraFiles.push(dataCandidate);
        totalBytes += fileMap.get(dataCandidate) || 0;
      }
      for (const f of SLM_TEXT_FILES) {
        if (fileMap.has(f.name)) {
          totalBytes += fileMap.get(f.name) || 0;
        }
      }
      const sizeLabel = _formatSlmSizeLabel(totalBytes);
      return {
        id: onnxPath,
        backend: 'onnx',
        label: `[ONNX] ${parsed.dtype.toUpperCase()} — ${fname} (${sizeLabel})`,
        onnxFile: onnxPath,
        extraFiles,
        dtype: parsed.dtype,
        modelFileName: parsed.modelFileName,
        useExternalData: extraFiles.length > 0,
        totalBytes,
        sizeLabel
      };
    });

    onnxVariants.sort((a, b) => {
      const pa = DTYPE_PRIORITY[a.dtype] || 99;
      const pb = DTYPE_PRIORITY[b.dtype] || 99;
      if (pa !== pb) return pa - pb;
      return a.totalBytes - b.totalBytes;
    });

    const GGUF_PRIORITY = { Q4_K_M: 1, Q4_K_S: 2, IQ4_XS: 3, Q5_K_M: 4, Q5_K_S: 5, Q6_K: 6, Q8_0: 7, Q3_K_M: 8 };
    const ggufVariants = ggufPaths.map((ggufPath) => {
      const fname = path.posix.basename(ggufPath);
      const quant = _parseGgufQuantFromName(fname);
      const totalBytes = fileMap.get(ggufPath) || 0;
      const sizeLabel = _formatSlmSizeLabel(totalBytes);
      return {
        id: ggufPath,
        backend: 'llama.cpp',
        label: `[GGUF] ${quant} — ${fname} (${sizeLabel})`,
        ggufFile: ggufPath,
        quant,
        totalBytes,
        sizeLabel
      };
    });

    ggufVariants.sort((a, b) => {
      const pa = GGUF_PRIORITY[a.quant] || 50;
      const pb = GGUF_PRIORITY[b.quant] || 50;
      if (pa !== pb) return pa - pb;
      return a.totalBytes - b.totalBytes;
    });

    const variants = [...ggufVariants, ...onnxVariants];

    const repoShort = repo.split('/')[1] || repo;
    let suggestedId = `hf-${repo.replace(/[^a-zA-Z0-9._-]+/g, '-').toLowerCase()}`;
    if (suggestedId.length > 80) suggestedId = suggestedId.slice(0, 80);

    return {
      ok: true,
      repo,
      displayName: repoShort,
      suggestedId,
      variants,
      mmprojOptions
    };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle('slm:import-hf-model', async (event, request = {}) => {
  const repo = _parseHfRepoInput(request.repo);
  const isGgufImport = request.backend === 'llama.cpp' || Boolean(request.ggufFile);

  let modelId = String(request.modelId || `hf-${repo.replace(/[^a-zA-Z0-9._-]+/g, '-').toLowerCase()}`).trim();
  modelId = modelId.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/^[-.]+/, '').slice(0, 100);
  if (!_isValidSlmFolderId(modelId) || SLM_MODEL_SPECS[modelId]) {
    modelId = `hf-${Date.now()}`;
  }
  const displayName = String(request.displayName || (repo ? repo.split('/')[1] : '') || modelId).trim() || modelId;

  if (isGgufImport) {
    const ggufFile = String(request.ggufFile || '').trim();
    if (!repo || !/\.gguf$/i.test(ggufFile) || ggufFile.indexOf('..') !== -1 || ggufFile.startsWith('/')) {
      return { ok: false, error: 'Invalid Hugging Face repository or GGUF file selection.' };
    }
    const localFileName = path.posix.basename(ggufFile);
    const quant = _parseGgufQuantFromName(localFileName);
    const filesToDownload = [{ remote: ggufFile, local: localFileName, required: true, isGguf: true }];
    let totalExpectedBytes = Number(request.totalBytes) || 1073741824;
    let mmprojLocalName = '';
    let modalities = null;
    const rawMmproj = String(request.mmprojFile || '').trim();
    if (rawMmproj && /\.gguf$/i.test(rawMmproj) && rawMmproj.indexOf('..') === -1 && !rawMmproj.startsWith('/')) {
      mmprojLocalName = path.posix.basename(rawMmproj);
      filesToDownload.push({ remote: rawMmproj, local: mmprojLocalName, required: false, isGguf: true });
      if (Number(request.mmprojBytes) > 0) totalExpectedBytes += Number(request.mmprojBytes);
      modalities = detectMmprojModalities(mmprojLocalName, { huggingFaceRepo: repo });
    }
    const metaOverride = {
      name: displayName,
      backend: 'llama.cpp',
      ggufFile: localFileName,
      huggingFaceRepo: repo,
      quant,
      description: `Imported GGUF from Hugging Face (${repo}, ${quant}${mmprojLocalName ? ' + mmproj' : ''}).`
    };
    if (mmprojLocalName) {
      metaOverride.mmprojFile = mmprojLocalName;
      metaOverride.modalities = modalities;
    }
    return _downloadSlmFilesFromRepo(event, {
      modelId,
      backend: 'llama.cpp',
      repo,
      filesToDownload,
      totalExpectedBytes,
      metaOverride
    });
  }

  const onnxFile = String(request.onnxFile || '').trim();
  if (!repo || !/^onnx\/[^/]+\.onnx$/i.test(onnxFile) || onnxFile.indexOf('..') !== -1) {
    return { ok: false, error: 'Invalid Hugging Face repository or ONNX file selection.' };
  }

  const extraFiles = Array.isArray(request.extraFiles)
    ? request.extraFiles.filter(f => typeof f === 'string' && /^onnx\/[^/]+$/i.test(f) && f.indexOf('..') === -1)
    : [];

  const filesToDownload = [
    ...SLM_TEXT_FILES.map(f => ({ remote: f.name, local: f.name, required: f.required, isOnnx: false })),
    { remote: onnxFile, local: onnxFile, required: true, isOnnx: true },
    ...extraFiles.map(f => ({ remote: f, local: f, required: true, isOnnx: true }))
  ];

  const parsed = _parseOnnxVariantFromName(path.posix.basename(onnxFile));
  const dtype = String(request.dtype || parsed.dtype || 'q8');
  const modelFileName = String(request.modelFileName || parsed.modelFileName || 'model');
  const useExternalData = Boolean(request.useExternalData || extraFiles.length > 0);

  return _downloadSlmFilesFromRepo(event, {
    modelId,
    backend: 'onnx',
    repo,
    filesToDownload,
    totalExpectedBytes: Number(request.totalBytes) || 523585050,
    primaryOnnxRel: onnxFile,
    metaOverride: {
      name: displayName,
      backend: 'onnx',
      huggingFaceRepo: repo,
      dtype,
      modelFileName,
      useExternalData,
      description: `Imported from Hugging Face (${repo}, ${dtype.toUpperCase()}).`
    }
  });
});

function _selectLlamaReleaseAsset(assets) {
  if (!Array.isArray(assets) || assets.length === 0) return null;
  const plat = process.platform;
  const arch = process.arch;
  const patterns = [];

  if (plat === 'win32' && arch === 'x64') {
    patterns.push(/win-vulkan-x64\.zip$/i, /win-cpu-x64\.zip$/i, /win-avx2-x64\.zip$/i);
  } else if (plat === 'win32' && arch === 'arm64') {
    patterns.push(/win-vulkan-arm64\.zip$/i, /win-cpu-arm64\.zip$/i);
  } else if (plat === 'linux' && arch === 'x64') {
    patterns.push(/ubuntu-vulkan-x64\.(tar\.gz|zip)$/i, /ubuntu-x64\.(tar\.gz|zip)$/i);
  } else if (plat === 'linux' && arch === 'arm64') {
    patterns.push(/ubuntu-vulkan-arm64\.(tar\.gz|zip)$/i, /ubuntu-arm64\.(tar\.gz|zip)$/i);
  } else if (plat === 'darwin' && arch === 'arm64') {
    patterns.push(/macos-arm64\.(tar\.gz|zip)$/i);
  } else if (plat === 'darwin' && arch === 'x64') {
    patterns.push(/macos-x64\.(tar\.gz|zip)$/i);
  }

  for (const re of patterns) {
    const match = assets.find(a => a && typeof a.name === 'string' && /^llama-/i.test(a.name) && re.test(a.name) && a.browser_download_url);
    if (match) return match;
  }
  return null;
}

ipcMain.handle('llama:get-status', async () => {
  try {
    const found = findLlamaServerExecutable({ ROOT_DIR, getWritableRootDir, fsSync, path });
    return {
      ok: true,
      installed: Boolean(found),
      executablePath: found ? found.path : '',
      isUserTools: found ? found.isUserTools : false,
      platform: process.platform,
      arch: process.arch
    };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle('llama:download-engine', async (event) => {
  const emitProgress = (prog) => {
    if (event.sender && !event.sender.isDestroyed()) {
      try {
        event.sender.send('llama:download-progress', prog);
      } catch (_) {}
    }
  };

  try {
    emitProgress({ phase: 'resolving', percent: 0 });
    const releases = await _fetchJsonWithRedirect('https://api.github.com/repos/ggml-org/llama.cpp/releases?per_page=10');
    let asset = null;
    if (Array.isArray(releases)) {
      for (const rel of releases) {
        if (!rel || rel.draft) continue;
        const candidate = _selectLlamaReleaseAsset(rel.assets);
        if (candidate) {
          asset = candidate;
          break;
        }
      }
    }
    if (!asset) {
      return {
        ok: false,
        error: `No prebuilt llama.cpp release asset found for ${process.platform}-${process.arch}.`
      };
    }

    const destDir = getLlamaToolsDir(getWritableRootDir, path);
    const stageDir = path.join(path.dirname(destDir), `.tmp-llama-${Date.now()}`);
    await fs.mkdir(stageDir, { recursive: true });

    const isZip = /\.zip$/i.test(asset.name);
    const archivePath = path.join(stageDir, asset.name);
    let downloadedBytes = 0;
    const totalBytes = Number(asset.size) || 1;
    emitProgress({ phase: 'downloading', assetName: asset.name, loadedBytes: 0, totalBytes, percent: 0 });

    await _downloadFileWithRedirect(asset.browser_download_url, archivePath, (delta) => {
      downloadedBytes += delta;
      const pct = Math.min(99, Math.round((downloadedBytes / totalBytes) * 1000) / 10);
      emitProgress({ phase: 'downloading', assetName: asset.name, loadedBytes: downloadedBytes, totalBytes, percent: pct });
    });

    emitProgress({ phase: 'extracting', assetName: asset.name, percent: 100 });
    const extractDir = path.join(stageDir, 'extracted');
    await fs.mkdir(extractDir, { recursive: true });

    if (isZip) {
      const zipBuf = await fs.readFile(archivePath);
      const entries = await parseZipEntries(zipBuf);
      for (const ent of entries) {
        const cleanRel = normalizeZipEntryPath(ent.name);
        if (!cleanRel || cleanRel.endsWith('/')) continue;
        const baseName = path.posix.basename(cleanRel);
        if (!baseName) continue;
        const outPath = path.join(extractDir, baseName);
        await fs.writeFile(outPath, ent.data);
        if (process.platform !== 'win32') {
          await fs.chmod(outPath, 0o755).catch(() => {});
        }
      }
    } else {
      await extractTarGz(archivePath, extractDir);
      // Flatten if extracted into a nested folder
      const topEntries = await fs.readdir(extractDir, { withFileTypes: true });
      if (topEntries.length === 1 && topEntries[0].isDirectory()) {
        const nestedDir = path.join(extractDir, topEntries[0].name);
        const nestedFiles = await fs.readdir(nestedDir, { withFileTypes: true });
        for (const nf of nestedFiles) {
          if (nf.isFile() || nf.isSymbolicLink()) {
            await fs.rename(path.join(nestedDir, nf.name), path.join(extractDir, nf.name)).catch(() => {});
          }
        }
        await fs.rm(nestedDir, { recursive: true, force: true }).catch(() => {});
      }
    }

    await fs.rm(archivePath, { force: true }).catch(() => {});
    await _replaceDirFromStage(extractDir, destDir);
    await fs.rm(stageDir, { recursive: true, force: true }).catch(() => {});

    if (process.platform === 'darwin') {
      await new Promise((resolve) => {
        const xProc = spawn('xattr', ['-dr', 'com.apple.quarantine', destDir], { windowsHide: true });
        xProc.on('error', () => resolve());
        xProc.on('exit', () => resolve());
      });
    }

    const found = findLlamaServerExecutable({ ROOT_DIR, getWritableRootDir, fsSync, path });
    emitProgress({ phase: 'complete', percent: 100 });
    return {
      ok: Boolean(found),
      installed: Boolean(found),
      executablePath: found ? found.path : '',
      isUserTools: found ? found.isUserTools : true,
      assetName: asset.name
    };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

ipcMain.handle('media:audio-to-wav-base64', async (_event, request = {}) => {
  const ffmpegInfo = _findFfmpegExecutable();
  if (!ffmpegInfo) {
    return { ok: false, error: 'no-native-engine' };
  }
  const tmpDir = os.tmpdir();
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const rawExt = String(request.ext || '.audio').replace(/[^a-zA-Z0-9.]/g, '');
  const ext = rawExt.startsWith('.') ? rawExt : ('.' + rawExt);
  let inputPath = '';
  let ownsInput = false;
  const outputPath = path.join(tmpDir, `cmt-ai-audio-${stamp}.wav`);
  try {
    if (request.filePath && fsSync.existsSync(request.filePath)) {
      inputPath = request.filePath;
    } else if (request.base64) {
      inputPath = path.join(tmpDir, `cmt-ai-in-${stamp}${ext || '.bin'}`);
      await fs.writeFile(inputPath, Buffer.from(String(request.base64), 'base64'));
      ownsInput = true;
    } else {
      return { ok: false, error: 'No audio input provided' };
    }
    const maxSeconds = Math.max(0, Number(request.maxSeconds) || 0);
    const args = ['-hide_banner', '-loglevel', 'error', '-y', '-i', inputPath];
    if (maxSeconds > 0) args.push('-t', String(maxSeconds));
    args.push('-vn', '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', outputPath);

    await new Promise((resolve, reject) => {
      const proc = spawn(ffmpegInfo.path, args, { windowsHide: true });
      let stderr = '';
      proc.stderr.on('data', (d) => { stderr += d.toString(); });
      proc.on('error', reject);
      proc.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`FFmpeg exited with code ${code}${stderr ? ': ' + stderr.slice(-300) : ''}`));
      });
    });

    const wavBuf = await fs.readFile(outputPath);
    // PCM16 mono 16kHz => 32000 bytes/sec after 44-byte header
    const durationSec = Math.max(0, (wavBuf.length - 44) / 32000);
    return {
      ok: true,
      base64: wavBuf.toString('base64'),
      format: 'wav',
      mimeType: 'audio/wav',
      sampleRate: 16000,
      durationSec: Math.round(durationSec * 100) / 100
    };
  } catch (err) {
    return { ok: false, error: err && err.message ? err.message : String(err) };
  } finally {
    if (ownsInput && inputPath) {
      await fs.unlink(inputPath).catch(() => {});
    }
    await fs.unlink(outputPath).catch(() => {});
  }
});

ipcMain.handle('llama:delete-engine', async () => {
  try {
    const destDir = getLlamaToolsDir(getWritableRootDir, path);
    if (fsSync.existsSync(destDir)) {
      await fs.rm(destDir, { recursive: true, force: true, maxRetries: 4, retryDelay: 120 });
    }
    const found = findLlamaServerExecutable({ ROOT_DIR, getWritableRootDir, fsSync, path });
    return {
      ok: true,
      installed: Boolean(found),
      executablePath: found ? found.path : ''
    };
  } catch (err) {
    return { ok: false, error: err?.message || String(err) };
  }
});

}

module.exports = { registerMediaAiIpc };
