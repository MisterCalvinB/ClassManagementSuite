// Offline OCR language model downloader & cache manager (user/ocr-models/)
'use strict';

const { pathToFileURL } = require('url');

const ALLOWED_OCR_LANGS = new Set(['eng', 'fra', 'deu', 'ita']);

function registerOcrIpc(ctx) {
  const {
    ipcMain,
    fs,
    fsSync,
    path,
    http,
    https,
    getWritableRootDir
  } = ctx;

  function _getOcrModelsDir() {
    const writableRoot = getWritableRootDir();
    return path.join(writableRoot, 'user', 'ocr-models');
  }

  function _downloadFileWithRedirects(urlStr, destPath, redirectsLeft) {
    if (redirectsLeft === undefined) redirectsLeft = 5;
    return new Promise((resolve, reject) => {
      let parsed;
      try {
        parsed = new URL(urlStr);
      } catch (err) {
        return reject(new Error('Invalid OCR model URL: ' + urlStr));
      }
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        return reject(new Error('Unsupported protocol: ' + parsed.protocol));
      }
      const client = parsed.protocol === 'https:' ? https : http;
      const req = client.get(urlStr, { headers: { 'User-Agent': 'ClassManagementTools-OCR/1.0' } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers && res.headers.location) {
          res.resume();
          if (redirectsLeft <= 0) return reject(new Error('Too many redirects downloading OCR language pack'));
          const nextUrl = new URL(res.headers.location, urlStr).toString();
          return resolve(_downloadFileWithRedirects(nextUrl, destPath, redirectsLeft - 1));
        }
        if (res.statusCode !== 200) {
          res.resume();
          return reject(new Error('HTTP ' + res.statusCode + ' downloading OCR language pack'));
        }
        const tmpPath = destPath + '.tmp-' + Date.now();
        const out = fsSync.createWriteStream(tmpPath);
        res.pipe(out);
        out.on('finish', () => {
          out.close((closeErr) => {
            if (closeErr) {
              try { fsSync.unlinkSync(tmpPath); } catch (_) {}
              return reject(closeErr);
            }
            try {
              fsSync.renameSync(tmpPath, destPath);
              resolve(destPath);
            } catch (renameErr) {
              try { fsSync.unlinkSync(tmpPath); } catch (_) {}
              reject(renameErr);
            }
          });
        });
        out.on('error', (err) => {
          try { fsSync.unlinkSync(tmpPath); } catch (_) {}
          reject(err);
        });
      });
      req.on('error', reject);
      req.setTimeout(30000, () => {
        req.destroy(new Error('Timed out downloading OCR language pack'));
      });
    });
  }

  ipcMain.handle('ocr:ensure-lang', async (_event, request) => {
    const rawLang = (request && typeof request === 'object') ? request.lang : request;
    const lang = String(rawLang || 'eng').trim().toLowerCase();
    if (!ALLOWED_OCR_LANGS.has(lang)) {
      return { ok: false, error: 'Unsupported OCR language: ' + lang };
    }
    const modelsDir = _getOcrModelsDir();
    await fs.mkdir(modelsDir, { recursive: true });
    const fileName = lang + '.traineddata.gz';
    const destPath = path.join(modelsDir, fileName);

    let cached = false;
    try {
      const st = await fs.stat(destPath);
      if (st && st.isFile() && st.size > 50000) {
        cached = true;
      }
    } catch (_) {}

    if (!cached) {
      const urls = [
        'https://cdn.jsdelivr.net/npm/@tesseract.js-data/' + lang + '/4.0.0_best_int/' + fileName,
        'https://tessdata.projectnaptha.com/4.0.0/' + fileName
      ];
      let lastErr = null;
      for (let i = 0; i < urls.length; i++) {
        try {
          await _downloadFileWithRedirects(urls[i], destPath, 5);
          lastErr = null;
          break;
        } catch (err) {
          lastErr = err;
        }
      }
      if (lastErr) {
        return { ok: false, error: lastErr.message || String(lastErr) };
      }
    }

    const bytes = await fs.readFile(destPath);
    return {
      ok: true,
      lang,
      cached,
      dirUrl: pathToFileURL(modelsDir).href,
      bytes: new Uint8Array(bytes)
    };
  });
}

module.exports = { registerOcrIpc };
