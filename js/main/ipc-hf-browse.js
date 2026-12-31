// Hugging Face model browser IPC handler for the SLM chooser modal
'use strict';

const ALLOWED_HF_HOSTS = new Set(['huggingface.co', 'hf-mirror.com']);
const ALLOWED_FORMATS = new Set(['all', 'gguf', 'onnx']);
const ALLOWED_SORTS = new Set(['downloads', 'likes', 'lastModified']);
const ALLOWED_SERVER_TASKS = new Set(['text-generation', 'feature-extraction']);
const ALLOWED_LANGUAGES = new Set(['en', 'fr', 'de', 'it', 'es', 'multilingual']);

function registerHfBrowseIpc(ctx) {
  const { ipcMain, https } = ctx;
  const fetchCtx = { https };

  async function _fetchWithHostFallback(buildUrlFn) {
    let lastErr = null;
    for (const host of ['huggingface.co', 'hf-mirror.com']) {
      try {
        const url = buildUrlFn(host);
        return await _fetchHfJsonWithHeaders.call(fetchCtx, url);
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('Could not reach Hugging Face');
  }

  ipcMain.handle('slm:search-hf-models', async (_event, request = {}) => {
    try {
      const query = String(request.query || '').trim().slice(0, 120);
      const rawFormat = String(request.format || 'gguf').toLowerCase();
      const format = ALLOWED_FORMATS.has(rawFormat) ? rawFormat : 'gguf';
      const rawSort = String(request.sort || 'downloads');
      const sort = ALLOWED_SORTS.has(rawSort) ? rawSort : 'downloads';
      const limitNum = Number(request.limit);
      const limit = Math.max(1, Math.min(40, Number.isFinite(limitNum) ? Math.floor(limitNum) : 20));
      const rawTask = String(request.task || '').toLowerCase();
      const serverTask = ALLOWED_SERVER_TASKS.has(rawTask) ? rawTask : '';
      const rawLang = String(request.language || '').toLowerCase();
      const serverLang = ALLOWED_LANGUAGES.has(rawLang) ? rawLang : '';
      const extraFilters = [];
      if (serverTask) extraFilters.push(serverTask);
      if (serverLang) extraFilters.push(serverLang);
      const cursorRaw = String(request.cursor || '').trim();

      // Pagination via validated next URL cursor (used for single-format queries)
      if (cursorRaw) {
        let parsedCursor = null;
        try {
          parsedCursor = new URL(cursorRaw);
        } catch (_) {}
        if (!parsedCursor || parsedCursor.protocol !== 'https:' || !ALLOWED_HF_HOSTS.has(parsedCursor.hostname)) {
          return { ok: false, error: 'Invalid pagination cursor', models: [] };
        }
        const res = await _fetchHfJsonWithHeaders.call(fetchCtx, parsedCursor.href);
        const list = Array.isArray(res.data) ? res.data.map(_normalizeHfModel).filter(Boolean) : [];
        return {
          ok: true,
          models: list,
          nextCursor: _parseNextLink(res.linkHeader),
          host: res.host
        };
      }

      if (format === 'all') {
        const half = Math.max(10, Math.ceil(limit / 2) + 4);
        const [ggufRes, onnxRes] = await Promise.allSettled([
          _fetchWithHostFallback((host) => _buildSearchUrl(host, { query, filter: 'gguf', extraFilters, sort, limit: half })),
          _fetchWithHostFallback((host) => _buildSearchUrl(host, { query, filter: 'onnx', extraFilters, sort, limit: half }))
        ]);

        const seen = new Set();
        const merged = [];
        let usedHost = 'huggingface.co';
        for (const r of [ggufRes, onnxRes]) {
          if (r.status === 'fulfilled' && r.value && Array.isArray(r.value.data)) {
            if (r.value.host) usedHost = r.value.host;
            for (const rawItem of r.value.data) {
              const norm = _normalizeHfModel(rawItem);
              if (norm && !seen.has(norm.id)) {
                seen.add(norm.id);
                merged.push(norm);
              }
            }
          }
        }
        if (ggufRes.status === 'rejected' && onnxRes.status === 'rejected') {
          throw ggufRes.reason || onnxRes.reason || new Error('Could not reach Hugging Face');
        }
        _sortModels(merged, sort);
        return {
          ok: true,
          models: merged.slice(0, limit),
          nextCursor: '',
          host: usedHost
        };
      }

      const filter = format === 'onnx' ? 'onnx' : 'gguf';
      const res = await _fetchWithHostFallback((host) => _buildSearchUrl(host, { query, filter, extraFilters, sort, limit }));
      const list = Array.isArray(res.data) ? res.data.map(_normalizeHfModel).filter(Boolean) : [];
      return {
        ok: true,
        models: list,
        nextCursor: _parseNextLink(res.linkHeader),
        host: res.host
      };
    } catch (err) {
      return {
        ok: false,
        error: err && err.message ? err.message : String(err),
        models: []
      };
    }
  });
}

function _fetchHfJsonWithHeaders(url, maxRedirects = 4) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch (_) {
      return reject(new Error('Invalid Hugging Face URL'));
    }
    if (parsed.protocol !== 'https:' || !ALLOWED_HF_HOSTS.has(parsed.hostname)) {
      return reject(new Error('Disallowed Hugging Face host'));
    }
    if (maxRedirects <= 0) return reject(new Error('Too many redirects'));

    const https = this.https;
    const req = https.get(parsed.href, {
      headers: {
        'User-Agent': 'ClassManagementTools/1.0',
        'Accept': 'application/json'
      }
    }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        let nextUrl = res.headers.location;
        try {
          nextUrl = new URL(nextUrl, parsed.origin).href;
        } catch (_) {
          res.resume();
          return reject(new Error('Invalid redirect URL'));
        }
        res.resume();
        return resolve(_fetchHfJsonWithHeaders.call(this, nextUrl, maxRedirects - 1));
      }
      if (res.statusCode !== 200) {
        res.resume();
        const err = new Error(`HTTP ${res.statusCode}`);
        err.statusCode = res.statusCode;
        return reject(err);
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        try {
          const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          resolve({
            data,
            linkHeader: String(res.headers.link || ''),
            host: parsed.hostname
          });
        } catch (_) {
          reject(new Error('Invalid JSON response from Hugging Face'));
        }
      });
      res.on('error', reject);
    });
    req.setTimeout(10000, () => {
      req.destroy(new Error('Request timed out'));
    });
    req.on('error', reject);
  });
}

function _parseNextLink(linkHeader) {
  if (!linkHeader) return '';
  const parts = linkHeader.split(',');
  for (const part of parts) {
    const match = part.match(/<([^>]+)>\s*;\s*rel="next"/i);
    if (match && match[1]) {
      try {
        const u = new URL(match[1]);
        if (u.protocol === 'https:' && ALLOWED_HF_HOSTS.has(u.hostname)) {
          return u.href;
        }
      } catch (_) {}
    }
  }
  return '';
}

function _extractParamsHint(repoId) {
  const m = String(repoId || '').match(/(?:^|[-_/.])(\d+(?:\.\d+)?[BM])(?:[-_/.]|$)/i);
  return m ? m[1].toUpperCase() : '';
}

function _extractParamsBillions(repoId) {
  const hint = _extractParamsHint(repoId);
  if (!hint) return null;
  const num = parseFloat(hint);
  if (!Number.isFinite(num) || num <= 0) return null;
  if (hint.endsWith('M')) return num / 1000;
  return num;
}

function _deriveFormats(item) {
  const id = String((item && item.id) || '').toLowerCase();
  const tags = Array.isArray(item && item.tags) ? item.tags.map((t) => String(t).toLowerCase()) : [];
  const formats = [];
  if (tags.includes('gguf') || id.includes('gguf')) formats.push('gguf');
  if (tags.includes('onnx') || tags.includes('transformers.js') || id.startsWith('onnx-community/') || id.startsWith('xenova/')) {
    formats.push('onnx');
  }
  return formats;
}

function _normalizeHfModel(item) {
  if (!item || typeof item !== 'object') return null;
  const id = String(item.id || item.modelId || '').trim();
  if (!id || id.indexOf('/') === -1) return null;
  const slashIdx = id.indexOf('/');
  const author = String(item.author || id.slice(0, slashIdx)).trim();
  const name = id.slice(slashIdx + 1);
  const rawTags = Array.isArray(item.tags) ? item.tags.slice(0, 24).map((t) => String(t)) : [];
  return {
    id,
    author,
    name,
    downloads: Number(item.downloads) || 0,
    likes: Number(item.likes) || 0,
    lastModified: String(item.lastModified || ''),
    gated: Boolean(item.gated),
    isPrivate: Boolean(item.private),
    formats: _deriveFormats(item),
    paramsHint: _extractParamsHint(id),
    paramsB: _extractParamsBillions(id),
    tags: rawTags
  };
}

function _buildSearchUrl(host, { query, filter, extraFilters, sort, limit }) {
  const params = new URLSearchParams();
  if (filter) params.append('filter', filter);
  if (Array.isArray(extraFilters)) {
    for (const f of extraFilters) {
      if (f) params.append('filter', f);
    }
  }
  params.set('sort', sort);
  params.set('direction', '-1');
  params.set('limit', String(limit));
  params.set('full', 'false');
  if (query) {
    params.set('search', query);
  }
  return `https://${host}/api/models?${params.toString()}`;
}

function _sortModels(models, sortKey) {
  return models.sort((a, b) => {
    if (sortKey === 'likes') return (b.likes - a.likes) || (b.downloads - a.downloads);
    if (sortKey === 'lastModified') {
      const ta = Date.parse(a.lastModified || '') || 0;
      const tb = Date.parse(b.lastModified || '') || 0;
      return (tb - ta) || (b.downloads - a.downloads);
    }
    return (b.downloads - a.downloads) || (b.likes - a.likes);
  });
}

module.exports = { registerHfBrowseIpc };
