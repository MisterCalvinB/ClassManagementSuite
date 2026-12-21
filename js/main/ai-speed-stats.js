// Rolling token/second speed statistics store for local AI models
'use strict';

const SPEED_STATS_VERSION = 1;
const MAX_SAMPLES = 20;
const MIN_TOKENS = 5;

function createAiSpeedStatsStore({ fs, fsSync, path, getWritableRootDir }) {
  let cachedStats = null;
  let writeChain = Promise.resolve();

  function getFilePath() {
    return path.join(getWritableRootDir(), 'user', 'ai-speed-stats.json');
  }

  function normalizeStats(raw) {
    const out = createEmptyStats();
    if (!raw || typeof raw !== 'object' || !raw.models || typeof raw.models !== 'object') {
      return out;
    }
    const keys = Object.keys(raw.models);
    for (let i = 0; i < keys.length; i++) {
      const modelId = String(keys[i] || '').trim();
      if (!modelId) continue;
      const entry = raw.models[modelId];
      if (!entry || typeof entry !== 'object') continue;
      const summary = computeModelSummary(entry.samples, entry.updatedAt);
      if (summary) out.models[modelId] = summary;
    }
    return out;
  }

  function cloneStats(stats) {
    const src = stats || createEmptyStats();
    const models = {};
    const keys = Object.keys(src.models || {});
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const e = src.models[k];
      if (!e) continue;
      models[k] = Object.assign({}, e, { samples: Array.isArray(e.samples) ? e.samples.slice() : [] });
    }
    return {
      version: SPEED_STATS_VERSION,
      maxSamples: MAX_SAMPLES,
      minTokens: MIN_TOKENS,
      models
    };
  }

  function loadSyncIfNeeded() {
    if (cachedStats) return cachedStats;
    try {
      const filePath = getFilePath();
      if (fsSync.existsSync(filePath)) {
        const parsed = JSON.parse(fsSync.readFileSync(filePath, 'utf8'));
        cachedStats = normalizeStats(parsed);
        return cachedStats;
      }
    } catch (_) {}
    cachedStats = createEmptyStats();
    return cachedStats;
  }

  function persistAsync(snapshot) {
    const payload = JSON.stringify(snapshot, null, 2);
    writeChain = writeChain.then(async () => {
      try {
        const filePath = getFilePath();
        const dir = path.dirname(filePath);
        await fs.mkdir(dir, { recursive: true });
        await fs.writeFile(filePath, payload, 'utf8');
      } catch (_) {}
    });
    return writeChain;
  }

  function getStats() {
    return cloneStats(loadSyncIfNeeded());
  }

  function recordSample(modelId, tokenCount, tokensPerSec) {
    const id = String(modelId || '').trim();
    const count = Number(tokenCount) || 0;
    const speed = Number(tokensPerSec) || 0;
    if (!id || count < MIN_TOKENS || !Number.isFinite(speed) || speed <= 0) {
      return null;
    }
    const stats = loadSyncIfNeeded();
    const existing = stats.models[id];
    const nextSamples = existing && Array.isArray(existing.samples) ? existing.samples.slice() : [];
    nextSamples.push(_round1(speed));
    const trimmed = nextSamples.slice(-MAX_SAMPLES);
    const summary = computeModelSummary(trimmed, Date.now());
    if (!summary) return null;
    stats.models[id] = summary;
    const snapshot = cloneStats(stats);
    persistAsync(snapshot);
    return snapshot;
  }

  async function resetStats(modelId) {
    const stats = loadSyncIfNeeded();
    const id = String(modelId || '').trim();
    if (id) {
      delete stats.models[id];
    } else {
      stats.models = {};
    }
    const snapshot = cloneStats(stats);
    await persistAsync(snapshot);
    return snapshot;
  }

  return {
    getStats,
    recordSample,
    resetStats,
    MAX_SAMPLES,
    MIN_TOKENS
  };
}

function _round1(val) {
  return Math.round(val * 10) / 10;
}

function createEmptyStats() {
  return {
    version: SPEED_STATS_VERSION,
    maxSamples: MAX_SAMPLES,
    minTokens: MIN_TOKENS,
    models: {}
  };
}

function computeModelSummary(samples, updatedAt) {
  const clean = Array.isArray(samples)
    ? samples
        .map(v => Number(v))
        .filter(v => Number.isFinite(v) && v > 0)
        .slice(-MAX_SAMPLES)
    : [];
  if (clean.length === 0) return null;
  let sum = 0;
  let min = clean[0];
  let max = clean[0];
  for (let i = 0; i < clean.length; i++) {
    const v = clean[i];
    sum += v;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return {
    samples: clean,
    avg: _round1(sum / clean.length),
    min: _round1(min),
    max: _round1(max),
    last: _round1(clean[clean.length - 1]),
    count: clean.length,
    updatedAt: typeof updatedAt === 'number' && updatedAt > 0 ? updatedAt : Date.now()
  };
}

module.exports = {
  createAiSpeedStatsStore,
  computeModelSummary,
  createEmptyStats,
  MAX_SAMPLES,
  MIN_TOKENS
};
