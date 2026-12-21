/**
 * db-verifier-store.js — Persistent issue store & reconciliation engine
 * for Manage Database "Verify Database".
 *
 * Stores issues in user/database-verification-report.json (with localStorage
 * fallback when running outside Electron).
 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.MdbVerifierStore = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (root) {
  'use strict';

  const REPORT_TARGET = 'user';
  const REPORT_FILENAME = 'database-verification-report.json';
  const LS_KEY = 'cmt-mdb-verification-report.v1';
  const SCHEMA_VERSION = 1;

  let _cache = null;
  let _loadPromise = null;
  const _listeners = new Set();

  function nowIso() {
    return new Date().toISOString();
  }

  function createEmptyReport() {
    return {
      version: SCHEMA_VERSION,
      updatedAt: nowIso(),
      lastFullScanAt: null,
      scans: [],
      issues: []
    };
  }

  function hashString(str) {
    const s = String(str == null ? '' : str);
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36);
  }

  function normalizeForHash(val) {
    if (val === undefined || val === null) return '';
    if (typeof val === 'string') return val.trim().toLowerCase().replace(/\s+/g, ' ');
    try {
      return JSON.stringify(val).trim().toLowerCase();
    } catch (_) {
      return String(val).trim().toLowerCase();
    }
  }

  /**
   * Build a deterministic fingerprint so re-scans reconcile with previous runs.
   * Key: typeKey | fileName | recordKey | field | ruleCode | normalizedValueHash
   */
  function buildFingerprint(issue) {
    const typeKey = String(issue.typeKey || '').trim().toLowerCase();
    const fileName = String(issue.fileName || '').trim().toLowerCase();
    const recordKey = String(issue.recordId || issue.recordKey || issue.recordIndex || 'file').trim().toLowerCase();
    const field = String(issue.field || '').trim().toLowerCase();
    const ruleCode = String(issue.ruleCode || '').trim().toLowerCase();
    const valHash = hashString(normalizeForHash(issue.currentValue));
    return [typeKey, fileName, recordKey, field, ruleCode, valHash].join('|');
  }

  function getDesktopApi() {
    if (root && root.Desktop && typeof root.Desktop.isElectron === 'function' && root.Desktop.isElectron()) {
      return root.Desktop;
    }
    if (root && root.electronApi && root.electronApi.isElectron) {
      return root.electronApi;
    }
    return null;
  }

  function sanitizeReport(raw) {
    if (!raw || typeof raw !== 'object') return createEmptyReport();
    return {
      version: SCHEMA_VERSION,
      updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : nowIso(),
      lastFullScanAt: typeof raw.lastFullScanAt === 'string' ? raw.lastFullScanAt : null,
      scans: Array.isArray(raw.scans) ? raw.scans.slice(-50) : [],
      issues: Array.isArray(raw.issues) ? raw.issues.filter(x => x && typeof x === 'object' && x.id) : []
    };
  }

  function notify() {
    const counts = getCounts(_cache || createEmptyReport());
    _listeners.forEach(function (fn) {
      try { fn(counts, _cache); } catch (_) {}
    });
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return function () {};
    _listeners.add(fn);
    return function () { _listeners.delete(fn); };
  }

  async function load(forceReload) {
    if (_cache && !forceReload) return _cache;
    if (_loadPromise && !forceReload) return _loadPromise;

    _loadPromise = (async function () {
      let data = null;
      const api = getDesktopApi();
      if (api && typeof api.readText === 'function') {
        try {
          const res = await api.readText(REPORT_TARGET, REPORT_FILENAME);
          if (res && res.ok && res.content) {
            data = JSON.parse(res.content);
          }
        } catch (_) {
          data = null;
        }
      }
      if (!data && root && root.localStorage) {
        try {
          const ls = root.localStorage.getItem(LS_KEY);
          if (ls) data = JSON.parse(ls);
        } catch (_) {
          data = null;
        }
      }
      _cache = sanitizeReport(data);
      _loadPromise = null;
      notify();
      return _cache;
    })();

    return _loadPromise;
  }

  function getCached() {
    return _cache || createEmptyReport();
  }

  async function save(report) {
    const next = sanitizeReport(report || _cache);
    next.updatedAt = nowIso();
    _cache = next;

    const json = JSON.stringify(next, null, 2);
    const api = getDesktopApi();
    let savedToDisk = false;
    if (api && typeof api.saveText === 'function') {
      try {
        const res = await api.saveText(REPORT_TARGET, REPORT_FILENAME, json);
        savedToDisk = !!(res && res.ok);
      } catch (_) {
        savedToDisk = false;
      }
    }
    if (root && root.localStorage) {
      try {
        root.localStorage.setItem(LS_KEY, json);
      } catch (_) {}
    }
    notify();
    return { ok: savedToDisk || !api, report: next, path: REPORT_FILENAME };
  }

  function normalizeIncomingIssue(raw) {
    const ts = nowIso();
    const issue = {
      id: raw.id || buildFingerprint(raw),
      typeKey: String(raw.typeKey || ''),
      fileName: String(raw.fileName || ''),
      recordId: raw.recordId != null ? String(raw.recordId) : '',
      recordKey: raw.recordKey != null ? String(raw.recordKey) : '',
      recordIndex: typeof raw.recordIndex === 'number' ? raw.recordIndex : -1,
      recordLabel: String(raw.recordLabel || raw.recordKey || ''),
      category: raw.category || 'schema', // schema | content | typo | duplicate
      severity: raw.severity || 'warning', // error | warning | info
      ruleCode: String(raw.ruleCode || 'unknown'),
      field: String(raw.field || ''),
      message: String(raw.message || ''),
      currentValue: raw.currentValue !== undefined ? raw.currentValue : '',
      suggestedValue: raw.suggestedValue !== undefined ? raw.suggestedValue : null,
      fixAction: raw.fixAction || null,
      fixable: Boolean(raw.fixable),
      source: raw.source || 'scan', // scan | import | create | edit | slm
      status: raw.status || 'pending', // pending | fixed | ignored
      firstSeenAt: raw.firstSeenAt || ts,
      lastSeenAt: ts,
      resolvedAt: null
    };
    return issue;
  }

  /**
   * Reconcile newly found issues against the persisted report within a scope.
   *
   * scope: {
   *   typeKey?: string,
   *   fileNames?: string[],
   *   recordIds?: string[],    // for single-record / new-word checks
   *   recordKeys?: string[],
   *   isFullTypeScan?: boolean,
   *   source?: string
   * }
   *
   * Rules:
   * - Existing 'ignored' issues stay 'ignored'.
   * - Existing issues still found stay 'pending' (or 'ignored') with refreshed lastSeenAt.
   * - Previously 'pending' issues inside the scanned scope that vanished are auto-marked 'fixed'.
   * - Previously 'fixed' issues that reappear are reopened as 'pending'.
   */
  async function reconcileIssues(foundIssues, scope) {
    const report = await load();
    const s = scope || {};
    const ts = nowIso();
    const fileSet = Array.isArray(s.fileNames) && s.fileNames.length
      ? new Set(s.fileNames.map(x => String(x).toLowerCase()))
      : null;
    const recIdSet = Array.isArray(s.recordIds) && s.recordIds.length
      ? new Set(s.recordIds.map(x => String(x).toLowerCase()))
      : null;
    const recKeySet = Array.isArray(s.recordKeys) && s.recordKeys.length
      ? new Set(s.recordKeys.map(x => String(x).toLowerCase()))
      : null;
    const includeSources = Array.isArray(s.sources) && s.sources.length
      ? new Set(s.sources.map(x => String(x).toLowerCase()))
      : null;
    const excludeSources = Array.isArray(s.excludeSources) && s.excludeSources.length
      ? new Set(s.excludeSources.map(x => String(x).toLowerCase()))
      : null;
    const scopeType = s.typeKey ? String(s.typeKey).toLowerCase() : null;

    function inScope(item) {
      if (scopeType && String(item.typeKey || '').toLowerCase() !== scopeType) return false;
      if (fileSet && !fileSet.has(String(item.fileName || '').toLowerCase())) return false;
      const itemSrc = String(item.source || 'scan').toLowerCase();
      if (includeSources && !includeSources.has(itemSrc)) return false;
      if (excludeSources && excludeSources.has(itemSrc)) return false;
      if (recIdSet || recKeySet) {
        const rid = String(item.recordId || '').toLowerCase();
        const rkey = String(item.recordKey || '').toLowerCase();
        const matchId = recIdSet && rid && recIdSet.has(rid);
        const matchKey = recKeySet && rkey && recKeySet.has(rkey);
        if (!matchId && !matchKey) return false;
      }
      return true;
    }

    const byId = new Map();
    for (let i = 0; i < report.issues.length; i++) {
      byId.set(report.issues[i].id, report.issues[i]);
    }

    const seenIds = new Set();
    let added = 0;
    let reopened = 0;
    let autoFixed = 0;

    for (let i = 0; i < foundIssues.length; i++) {
      const incoming = normalizeIncomingIssue(foundIssues[i]);
      seenIds.add(incoming.id);
      const existing = byId.get(incoming.id);
      if (existing) {
        existing.lastSeenAt = ts;
        existing.message = incoming.message;
        existing.recordIndex = incoming.recordIndex;
        existing.recordLabel = incoming.recordLabel || existing.recordLabel;
        existing.suggestedValue = incoming.suggestedValue !== null ? incoming.suggestedValue : existing.suggestedValue;
        existing.fixAction = incoming.fixAction || existing.fixAction;
        existing.fixable = incoming.fixable;
        existing.severity = incoming.severity;
        existing.category = incoming.category;
        if (existing.status === 'fixed') {
          existing.status = 'pending';
          existing.resolvedAt = null;
          reopened += 1;
        }
        // Keep 'ignored' status intact!
      } else {
        byId.set(incoming.id, incoming);
        added += 1;
      }
    }

    // Auto-mark vanished pending issues inside the scanned scope as fixed
    byId.forEach(function (item) {
      if (!inScope(item)) return;
      if (seenIds.has(item.id)) return;
      if (item.status === 'pending') {
        item.status = 'fixed';
        item.resolvedAt = ts;
        autoFixed += 1;
      }
    });

    report.issues = Array.from(byId.values());
    if (s.isFullTypeScan) {
      report.lastFullScanAt = ts;
    }
    report.scans.push({
      at: ts,
      typeKey: s.typeKey || 'all',
      files: s.fileNames ? s.fileNames.length : 0,
      source: s.source || 'scan',
      found: foundIssues.length,
      added: added,
      reopened: reopened,
      autoFixed: autoFixed
    });
    if (report.scans.length > 50) report.scans = report.scans.slice(-50);

    await save(report);
    return { added, reopened, autoFixed, found: foundIssues.length, counts: getCounts(report) };
  }

  async function setIssueStatus(issueId, status) {
    const report = await load();
    const valid = status === 'pending' || status === 'fixed' || status === 'ignored';
    if (!valid) return null;
    const item = report.issues.find(x => x.id === issueId);
    if (!item) return null;
    item.status = status;
    item.resolvedAt = (status === 'pending') ? null : nowIso();
    await save(report);
    return item;
  }

  async function bulkSetStatus(issueIds, status) {
    const report = await load();
    const valid = status === 'pending' || status === 'fixed' || status === 'ignored';
    if (!valid || !Array.isArray(issueIds) || !issueIds.length) return 0;
    const idSet = new Set(issueIds);
    const ts = nowIso();
    let changed = 0;
    for (let i = 0; i < report.issues.length; i++) {
      const it = report.issues[i];
      if (!idSet.has(it.id)) continue;
      if (it.status !== status) {
        it.status = status;
        it.resolvedAt = (status === 'pending') ? null : ts;
        changed += 1;
      }
    }
    if (changed > 0) await save(report);
    return changed;
  }

  async function clearResolved() {
    const report = await load();
    const before = report.issues.length;
    report.issues = report.issues.filter(x => x.status === 'pending');
    const removed = before - report.issues.length;
    if (removed > 0) await save(report);
    return removed;
  }

  function getCounts(report) {
    const r = report || getCached();
    const counts = { total: 0, pending: 0, fixed: 0, ignored: 0, errors: 0, warnings: 0, info: 0, fixable: 0 };
    for (let i = 0; i < r.issues.length; i++) {
      const it = r.issues[i];
      counts.total += 1;
      if (it.status === 'fixed') counts.fixed += 1;
      else if (it.status === 'ignored') counts.ignored += 1;
      else {
        counts.pending += 1;
        if (it.severity === 'error') counts.errors += 1;
        else if (it.severity === 'info') counts.info += 1;
        else counts.warnings += 1;
        if (it.fixable) counts.fixable += 1;
      }
    }
    return counts;
  }

  function queryIssues(filters) {
    const report = getCached();
    const f = filters || {};
    const search = String(f.search || '').trim().toLowerCase();
    const status = f.status || 'pending';
    const severity = f.severity || 'all';
    const category = f.category || 'all';
    const typeKey = f.typeKey || 'all';
    const fileName = f.fileName || 'all';

    return report.issues.filter(function (it) {
      if (status !== 'all' && it.status !== status) return false;
      if (severity !== 'all' && it.severity !== severity) return false;
      if (category !== 'all' && it.category !== category) return false;
      if (typeKey !== 'all' && it.typeKey !== typeKey) return false;
      if (fileName !== 'all' && it.fileName !== fileName) return false;
      if (search) {
        const hay = [it.recordLabel, it.fileName, it.field, it.message, it.ruleCode, String(it.currentValue || '')]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(search)) return false;
      }
      return true;
    }).sort(function (a, b) {
      const sevOrder = { error: 0, warning: 1, info: 2 };
      const sa = sevOrder[a.severity] != null ? sevOrder[a.severity] : 3;
      const sb = sevOrder[b.severity] != null ? sevOrder[b.severity] : 3;
      if (sa !== sb) return sa - sb;
      return String(a.fileName || '').localeCompare(String(b.fileName || '')) || (a.recordIndex - b.recordIndex);
    });
  }

  return {
    REPORT_TARGET,
    REPORT_FILENAME,
    buildFingerprint,
    load,
    save,
    getCached,
    getCounts,
    queryIssues,
    reconcileIssues,
    setIssueStatus,
    bulkSetStatus,
    clearResolved,
    subscribe
  };
});
