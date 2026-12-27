/**
 * js/main/ipc-web-adblock.js
 * Lightweight offline ad/tracker blocker for the integrated Viewer web browser (<webview>).
 * Attaches a request filter to the dedicated 'persist:cmt-browser' session partition only.
 */
'use strict';

const BROWSER_PARTITION = 'persist:cmt-browser';

const AD_DOMAINS = [
  'doubleclick.net',
  'googlesyndication.com',
  'googleadservices.com',
  'google-analytics.com',
  'googletagmanager.com',
  'googletagservices.com',
  'adservice.google.com',
  'pagead2.googlesyndication.com',
  'tpc.googlesyndication.com',
  'adnxs.com',
  'adsrvr.org',
  'advertising.com',
  'adform.net',
  'adcolony.com',
  'admob.com',
  'adsafeprotected.com',
  'amazon-adsystem.com',
  'appnexus.com',
  'bat.bing.com',
  'bidswitch.net',
  'casalemedia.com',
  'chartbeat.com',
  'clarity.ms',
  'criteo.com',
  'criteo.net',
  'exoclick.com',
  'flashtalking.com',
  'hotjar.com',
  'indexww.com',
  'innovid.com',
  'media.net',
  'mgid.com',
  'mixpanel.com',
  'moatads.com',
  'openx.net',
  'optimizely.com',
  'outbrain.com',
  'popads.net',
  'popcash.net',
  'propellerads.com',
  'pubmatic.com',
  'quantserve.com',
  'revcontent.com',
  'rubiconproject.com',
  'scorecardresearch.com',
  'serving-sys.com',
  'sharethrough.com',
  'smartadserver.com',
  'spotxchange.com',
  'taboola.com',
  'teads.tv',
  'trafficjunky.com',
  'yieldmanager.com',
  'zedo.com',
  '33across.com'
];

const AD_DOMAIN_SET = new Set(AD_DOMAINS);

const AD_URL_PATTERNS = [
  /\/pagead\//i,
  /\/adsbygoogle/i,
  /\/ads\/ga-audiences/i,
  /\/fbevents\.js/i,
  /static\.ads-twitter\.com/i,
  /\/prebid(\.min)?\.js/i
];

function registerWebAdBlockIpc(ctx) {
  const { ipcMain, session } = ctx;
  let enabled = true;
  let blockedCount = 0;
  let hooked = false;

  function ensureHook() {
    if (hooked || !session || typeof session.fromPartition !== 'function') return;
    hooked = true;
    try {
      const browserSession = session.fromPartition(BROWSER_PARTITION);
      browserSession.webRequest.onBeforeRequest({ urls: ['*://*/*'] }, (details, callback) => {
        if (enabled && isAdRequest(details.url, details.resourceType)) {
          blockedCount += 1;
          callback({ cancel: true });
          return;
        }
        callback({ cancel: false });
      });
    } catch (err) {
      console.error('Failed to attach web ad-block hook:', err);
    }
  }

  ensureHook();

  ipcMain.handle('app:get-web-adblock', () => {
    ensureHook();
    return {
      ok: true,
      enabled,
      blockedCount,
      partition: BROWSER_PARTITION
    };
  });

  ipcMain.handle('app:set-web-adblock', (_event, request = {}) => {
    ensureHook();
    enabled = !!request.enabled;
    return {
      ok: true,
      enabled,
      blockedCount,
      partition: BROWSER_PARTITION
    };
  });

  return {
    getEnabled: () => enabled,
    getBlockedCount: () => blockedCount
  };
}

function _hostMatchesBlocklist(hostname) {
  let host = String(hostname || '').toLowerCase();
  if (!host) return false;
  while (host) {
    if (AD_DOMAIN_SET.has(host)) return true;
    const dot = host.indexOf('.');
    if (dot === -1) break;
    host = host.slice(dot + 1);
  }
  return false;
}

function isAdRequest(urlStr, resourceType) {
  if (!urlStr || resourceType === 'mainFrame') return false;
  const raw = String(urlStr);
  if (!/^https?:\/\//i.test(raw)) return false;
  try {
    const parsed = new URL(raw);
    if (_hostMatchesBlocklist(parsed.hostname)) return true;
  } catch (_) {
    return false;
  }
  for (let i = 0; i < AD_URL_PATTERNS.length; i++) {
    if (AD_URL_PATTERNS[i].test(raw)) return true;
  }
  return false;
}

module.exports = {
  BROWSER_PARTITION,
  isAdRequest,
  registerWebAdBlockIpc
};
