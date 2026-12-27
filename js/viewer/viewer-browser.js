/**
 * js/viewer/viewer-browser.js
 * Integrated in-app web browser module for Viewer (fuses legacy web-viewer.html).
 * Uses <webview> in Electron (with webviewTag: true) and sandboxed <iframe> in web fallback.
 */
(function (root) {
  'use strict';

  var DEFAULT_HOME_URL = 'https://www.google.com';
  var ADBLOCK_STORAGE_KEY = 'cmt_viewer_adblock';
  var BROWSER_PARTITION = 'persist:cmt-browser';
  var COSMETIC_AD_CSS = [
    'ins.adsbygoogle,',
    '[id^="google_ads_"],',
    '[id^="div-gpt-ad"],',
    '[data-ad-slot],',
    '[data-ad-client],',
    '[aria-label="Advertisement"],',
    '[aria-label="Sponsored"],',
    '.adsbygoogle,',
    '.ad-banner,',
    '.ad-container,',
    '.ad-wrapper,',
    '.ad-slot,',
    '.taboola-widget,',
    '.outbrain-widget,',
    'iframe[src*="doubleclick.net"],',
    'iframe[src*="googlesyndication.com"],',
    'iframe[src*="adnxs.com"] {',
    '  display: none !important;',
    '}'
  ].join('\n');

  var _els = null;
  var _opts = {};
  var _active = false;
  var _currentUrl = '';
  var _currentTitle = '';
  var _webview = null;
  var _iframe = null;
  var _initialized = false;
  var _aiPopover = null;
  var _aiContextCache = null;
  var _adBlockEnabled = _loadAdBlockPref();
  var _cosmeticCssKey = null;

  function _loadAdBlockPref() {
    try {
      var val = root.localStorage ? root.localStorage.getItem(ADBLOCK_STORAGE_KEY) : null;
      if (val === '0' || val === 'false') return false;
    } catch (_) {}
    return true;
  }

  function _saveAdBlockPref(enabled) {
    try {
      if (root.localStorage) {
        root.localStorage.setItem(ADBLOCK_STORAGE_KEY, enabled ? '1' : '0');
      }
    } catch (_) {}
  }

  function _updateAdBlockButton() {
    if (!_els || !_els.adBlockBtn) return;
    _els.adBlockBtn.classList.toggle('active', !!_adBlockEnabled);
    _els.adBlockBtn.setAttribute('aria-pressed', _adBlockEnabled ? 'true' : 'false');
    var label = _adBlockEnabled
      ? _t('viewerWebAdBlockOn', 'Anti-Ad: On (click to disable)')
      : _t('viewerWebAdBlockOff', 'Anti-Ad: Off (click to enable)');
    _els.adBlockBtn.setAttribute('data-hover-help', label);
    _els.adBlockBtn.title = label;
  }

  function _syncAdBlockToMain() {
    if (root.Desktop && typeof root.Desktop.setWebAdBlock === 'function') {
      root.Desktop.setWebAdBlock(_adBlockEnabled).catch(function () {});
    }
  }

  function _applyCosmeticCss() {
    if (!_webview) return;
    if (_adBlockEnabled) {
      if (typeof _webview.insertCSS === 'function') {
        _webview.insertCSS(COSMETIC_AD_CSS).then(function (key) {
          _cosmeticCssKey = key || null;
        }).catch(function () {});
      }
    } else if (_cosmeticCssKey && typeof _webview.removeInsertedCSS === 'function') {
      var keyToRemove = _cosmeticCssKey;
      _cosmeticCssKey = null;
      _webview.removeInsertedCSS(keyToRemove).catch(function () {});
    }
  }

  function _t(key, fallback) {
    if (root.i18n && typeof root.i18n.t === 'function') {
      var val = root.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback !== undefined ? fallback : key;
  }

  function _isElectron() {
    return !!(root.Desktop && typeof root.Desktop.isElectron === 'function' && root.Desktop.isElectron());
  }

  function _toast(msg, isError) {
    if (typeof root.showToast === 'function') {
      root.showToast(msg, !!isError);
    }
  }

  function normalizeUrl(raw) {
    var s = String(raw || '').trim();
    if (!s) return DEFAULT_HOME_URL;
    if (/^https?:\/\//i.test(s) || /^about:/i.test(s)) {
      return s;
    }
    // If it contains whitespace and doesn't look like a URL, search via Google
    if (/\s/.test(s) && !/^[^\s]+\.[^\s]+$/.test(s)) {
      return 'https://www.google.com/search?q=' + encodeURIComponent(s);
    }
    return 'https://' + s;
  }

  function _setLoading(loading) {
    if (!_els || !_els.statusDot) return;
    _els.statusDot.className = 'wv-status-indicator ' + (loading ? 'loading' : 'ready');
    var label = loading
      ? _t('viewerWebStatusLoading', 'Loading...')
      : _t('viewerWebStatusReady', 'Ready');
    _els.statusDot.setAttribute('data-hover-help', label);
    _els.statusDot.title = label;
  }

  function _updateNavState() {
    if (!_els) return;
    if (_webview) {
      try {
        if (_els.backBtn) _els.backBtn.disabled = !_webview.canGoBack();
        if (_els.forwardBtn) _els.forwardBtn.disabled = !_webview.canGoForward();
        var liveUrl = _webview.getURL();
        if (liveUrl) {
          _currentUrl = liveUrl;
          if (_els.urlInput && document.activeElement !== _els.urlInput) {
            _els.urlInput.value = liveUrl;
          }
        }
      } catch (_) {}
    } else if (_iframe) {
      if (_els.backBtn) _els.backBtn.disabled = true;
      if (_els.forwardBtn) _els.forwardBtn.disabled = true;
    }
  }

  function _notifyTitle(title) {
    _currentTitle = String(title || '').trim();
    if (typeof _opts.onTitleChange === 'function') {
      _opts.onTitleChange(_currentTitle, _currentUrl);
    }
  }

  function _destroyFrame() {
    if (_webview) {
      try {
        _webview.src = 'about:blank';
        if (_webview.parentNode) _webview.parentNode.removeChild(_webview);
      } catch (_) {}
      _webview = null;
    }
    if (_iframe) {
      try {
        _iframe.src = 'about:blank';
        if (_iframe.parentNode) _iframe.parentNode.removeChild(_iframe);
      } catch (_) {}
      _iframe = null;
    }
  }

  function _ensureFrame(url) {
    if (!_els || !_els.container) return;
    if (_isElectron()) {
      if (!_webview) {
        _webview = document.createElement('webview');
        _webview.id = 'wv-webview';
        _webview.setAttribute('allowpopups', 'true');
        _webview.setAttribute('partition', BROWSER_PARTITION);
        _webview.setAttribute('src', url);
        _els.container.appendChild(_webview);

        _webview.addEventListener('dom-ready', function () {
          _cosmeticCssKey = null;
          if (_adBlockEnabled) _applyCosmeticCss();
        });
        _webview.addEventListener('did-start-loading', function () {
          _setLoading(true);
        });
        _webview.addEventListener('did-stop-loading', function () {
          _setLoading(false);
          _updateNavState();
        });
        _webview.addEventListener('did-fail-load', function (e) {
          if (!e || e.errorCode === -3 || e.isMainFrame === false) return;
          _setLoading(false);
          var desc = e.errorDescription || ('Error ' + e.errorCode);
          _toast(desc, true);
        });
        _webview.addEventListener('did-navigate', function (e) {
          if (e && e.url) {
            _currentUrl = e.url;
            if (_els.urlInput && document.activeElement !== _els.urlInput) {
              _els.urlInput.value = e.url;
            }
          }
          _updateNavState();
        });
        _webview.addEventListener('did-navigate-in-page', function (e) {
          if (e && e.url) {
            _currentUrl = e.url;
            if (_els.urlInput && document.activeElement !== _els.urlInput) {
              _els.urlInput.value = e.url;
            }
          }
          _updateNavState();
        });
        _webview.addEventListener('page-title-updated', function (e) {
          if (e && e.title) {
            _notifyTitle(e.title);
          }
        });
        _webview.addEventListener('context-menu', function (e) {
          if (!e || !e.params) return;
          var sel = String(e.params.selectionText || '').trim();
          if (!sel) return;
          if (!root.SaveToDatabase || typeof root.SaveToDatabase.openContextMenu !== 'function') return;
          var rect = _webview.getBoundingClientRect();
          var cx = rect.left + (Number(e.params.x) || 0);
          var cy = rect.top + (Number(e.params.y) || 0);
          var extras = [
            {
              icon: 'sparkles.svg',
              label: _t('viewerWebAskAi', 'Ask AI Studio'),
              onClick: function (selectedText) {
                openAiStudio(null, selectedText);
              }
            },
            {
              icon: 'volume.svg',
              label: _t('viewerReadAloud', 'Read Aloud'),
              onClick: function (selectedText) {
                if (root.TtsMiniPlayer && typeof root.TtsMiniPlayer.speak === 'function') {
                  root.TtsMiniPlayer.speak(selectedText);
                } else if (root.TtsService && typeof root.TtsService.speak === 'function') {
                  root.TtsService.speak(selectedText);
                }
              }
            }
          ];
          root.SaveToDatabase.openContextMenu(sel, cx, cy, { extraActions: extras });
        });
      } else {
        _webview.src = url;
      }
    } else {
      if (!_iframe) {
        _iframe = document.createElement('iframe');
        _iframe.id = 'wv-iframe';
        _iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups');
        _iframe.addEventListener('load', function () {
          _setLoading(false);
        });
        _els.container.appendChild(_iframe);
      }
      _setLoading(true);
      _iframe.src = url;
      if (_els.backBtn) _els.backBtn.disabled = true;
      if (_els.forwardBtn) _els.forwardBtn.disabled = true;
    }
  }

  function init(options) {
    if (_initialized) return;
    _initialized = true;
    _opts = options || {};
    _els = {
      toolbar: document.getElementById('web-browser-toolbar'),
      container: document.getElementById('web-browser-container'),
      backBtn: document.getElementById('wv-back-btn'),
      forwardBtn: document.getElementById('wv-forward-btn'),
      reloadBtn: document.getElementById('wv-reload-btn'),
      copyBtn: document.getElementById('wv-copy-btn'),
      adBlockBtn: document.getElementById('wv-adblock-btn'),
      saveDbBtn: document.getElementById('wv-save-db-btn'),
      aiBtn: document.getElementById('wv-ai-btn'),
      bookmarkBtn: document.getElementById('wv-bookmark-btn'),
      externalBtn: document.getElementById('wv-external-btn'),
      urlForm: document.getElementById('wv-url-form'),
      urlInput: document.getElementById('wv-url-input'),
      statusDot: document.getElementById('wv-status-dot')
    };

    if (_els.backBtn) {
      _els.backBtn.addEventListener('click', goBack);
    }
    if (_els.forwardBtn) {
      _els.forwardBtn.addEventListener('click', goForward);
    }
    if (_els.reloadBtn) {
      _els.reloadBtn.addEventListener('click', reload);
    }
    if (_els.copyBtn) {
      _els.copyBtn.addEventListener('click', copyUrl);
    }
    if (_els.adBlockBtn) {
      _els.adBlockBtn.addEventListener('click', toggleAdBlock);
      _updateAdBlockButton();
    }
    _syncAdBlockToMain();
    if (_els.saveDbBtn) {
      _els.saveDbBtn.addEventListener('click', function () {
        openSaveToDatabase(_els.saveDbBtn);
      });
    }
    if (_els.aiBtn) {
      _els.aiBtn.addEventListener('click', function () {
        openAiStudio(_els.aiBtn);
      });
    }
    if (_els.bookmarkBtn) {
      _els.bookmarkBtn.addEventListener('click', bookmarkCurrent);
    }
    if (_els.externalBtn) {
      _els.externalBtn.addEventListener('click', openExternal);
    }
    if (_els.urlForm) {
      _els.urlForm.addEventListener('submit', function (e) {
        e.preventDefault();
        if (!_els.urlInput) return;
        var target = normalizeUrl(_els.urlInput.value);
        _els.urlInput.value = target;
        _currentUrl = target;
        _ensureFrame(target);
      });
    }
  }

  function open(url, title) {
    if (!_initialized) init(_opts);
    var target = normalizeUrl(url || DEFAULT_HOME_URL);
    _active = true;
    _currentUrl = target;
    _currentTitle = String(title || '').trim();

    if (_els.toolbar) _els.toolbar.style.display = 'flex';
    if (_els.container) _els.container.style.display = 'block';
    if (_els.urlInput) _els.urlInput.value = target;

    _setLoading(true);
    _ensureFrame(target);
    _notifyTitle(_currentTitle || target);
    return target;
  }

  function hide() {
    if (!_active && !_webview && !_iframe) return;
    _active = false;
    _aiContextCache = null;
    if (_aiPopover && typeof _aiPopover.closePopover === 'function') {
      try { _aiPopover.closePopover(); } catch (_) {}
    }
    _destroyFrame();
    if (_els) {
      if (_els.toolbar) _els.toolbar.style.display = 'none';
      if (_els.container) _els.container.style.display = 'none';
    }
    _setLoading(false);
  }

  function toggleAdBlock() {
    _adBlockEnabled = !_adBlockEnabled;
    _saveAdBlockPref(_adBlockEnabled);
    _updateAdBlockButton();
    _syncAdBlockToMain();
    _applyCosmeticCss();
    if (_webview && _active) {
      try { _webview.reload(); } catch (_) {}
    }
    _toast(_adBlockEnabled
      ? _t('viewerWebAdBlockOn', 'Anti-Ad: On')
      : _t('viewerWebAdBlockOff', 'Anti-Ad: Off'));
    return _adBlockEnabled;
  }

  function isAdBlockEnabled() {
    return !!_adBlockEnabled;
  }

  function goBack() {
    if (_webview) {
      try {
        if (_webview.canGoBack()) _webview.goBack();
      } catch (_) {}
    }
  }

  function goForward() {
    if (_webview) {
      try {
        if (_webview.canGoForward()) _webview.goForward();
      } catch (_) {}
    }
  }

  function reload() {
    if (_webview) {
      try { _webview.reload(); } catch (_) {}
    } else if (_iframe) {
      try { _iframe.src = _iframe.src; } catch (_) {}
    }
  }

  function copyUrl() {
    var cur = (_els && _els.urlInput ? _els.urlInput.value.trim() : '') || _currentUrl;
    if (!cur) return;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(cur).then(function () {
        _toast(_t('viewerWebUrlCopied', 'URL copied to clipboard'));
      }).catch(function () {});
    }
  }

  async function bookmarkCurrent() {
    var cur = (_els && _els.urlInput ? _els.urlInput.value.trim() : '') || _currentUrl;
    if (!cur) return;
    var pageTitle = _currentTitle || cur;
    if (typeof root.BookmarksService !== 'undefined' && typeof root.BookmarksService.add === 'function') {
      await root.BookmarksService.add({
        title: pageTitle,
        url: cur,
        tags: ['#web']
      });
      _toast(_t('viewerWebBookmarked', 'Saved to Bookmarks library'));
    }
  }

  async function getSelectionText() {
    if (_webview && typeof _webview.executeJavaScript === 'function') {
      try {
        var sel = await _webview.executeJavaScript(
          'String((window.getSelection && window.getSelection().toString()) || "").trim()',
          true
        );
        return String(sel || '').trim();
      } catch (_) {
        return '';
      }
    }
    if (_iframe) {
      try {
        var win = _iframe.contentWindow;
        if (win && typeof win.getSelection === 'function') {
          return String(win.getSelection().toString() || '').trim();
        }
      } catch (_) {}
    }
    return '';
  }

  async function getPageContext(selectionOverride) {
    var sel = selectionOverride !== undefined ? String(selectionOverride || '').trim() : '';
    var pageTitle = _currentTitle || '';
    var pageUrl = _currentUrl || '';
    var excerpt = '';

    if (_webview && typeof _webview.executeJavaScript === 'function') {
      try {
        var payload = await _webview.executeJavaScript(
          '(function(){return {' +
            'selection: String((window.getSelection && window.getSelection().toString()) || "").trim(),' +
            'title: String(document.title || "").trim(),' +
            'url: String(window.location.href || "").trim(),' +
            'excerpt: String((document.body && document.body.innerText) || "").replace(/\\s+/g, " ").trim().slice(0, 2000)' +
          '};})()',
          true
        );
        if (payload && typeof payload === 'object') {
          if (!sel && payload.selection) sel = String(payload.selection).trim();
          if (payload.title) pageTitle = String(payload.title).trim();
          if (payload.url) pageUrl = String(payload.url).trim();
          if (payload.excerpt) excerpt = String(payload.excerpt).trim();
        }
      } catch (_) {}
    } else if (_iframe) {
      try {
        var doc = _iframe.contentDocument;
        var win = _iframe.contentWindow;
        if (!sel && win && typeof win.getSelection === 'function') {
          sel = String(win.getSelection().toString() || '').trim();
        }
        if (doc) {
          if (doc.title) pageTitle = String(doc.title).trim();
          if (doc.body && doc.body.innerText) {
            excerpt = String(doc.body.innerText).replace(/\s+/g, ' ').trim().slice(0, 2000);
          }
        }
      } catch (_) {}
    }

    return {
      selection: sel,
      pageTitle: pageTitle,
      url: pageUrl,
      excerpt: excerpt
    };
  }

  async function openSaveToDatabase(triggerEl) {
    if (!root.SaveToDatabase) return;
    var ctx = await getPageContext();
    var text = ctx.selection;
    if (!text) {
      var parts = [];
      if (ctx.pageTitle) parts.push(ctx.pageTitle);
      if (ctx.url) parts.push(ctx.url);
      if (ctx.excerpt) parts.push(ctx.excerpt.slice(0, 500));
      text = parts.join('\n').trim();
    }
    if (!text) {
      _toast(_t('viewerWebNoContent', 'No text or page content available to save.'), true);
      return;
    }
    if (triggerEl && typeof root.SaveToDatabase.showSubmenuForTrigger === 'function') {
      root.SaveToDatabase.showSubmenuForTrigger(triggerEl, text);
    } else if (typeof root.SaveToDatabase.openContextMenu === 'function') {
      var rect = triggerEl ? triggerEl.getBoundingClientRect() : { left: 100, bottom: 100 };
      root.SaveToDatabase.openContextMenu(text, rect.left, rect.bottom + 4);
    }
  }

  function _ensureAiPopover() {
    if (_aiPopover) return _aiPopover;
    if (!root.AiStudioPopover || typeof root.AiStudioPopover.create !== 'function') return null;
    _aiPopover = root.AiStudioPopover.create({
      toolId: 'viewer-browser',
      popoverId: 'wv-ai-popover',
      resolveContext: function () {
        var ctx = _aiContextCache || { selection: '', pageTitle: _currentTitle, url: _currentUrl, excerpt: '' };
        var pills = [];
        var primaryWords = [];
        var textContext = '';

        if (ctx.selection) {
          var preview = ctx.selection.length > 36 ? (ctx.selection.slice(0, 34) + '...') : ctx.selection;
          pills.push({ label: preview, isNote: ctx.selection.indexOf(' ') !== -1 });
          if (ctx.selection.split(/\s+/).length <= 3) {
            primaryWords.push(ctx.selection);
            textContext = 'Selected word(s): "' + ctx.selection + '"';
          } else {
            textContext = 'Selected text from web page:\n"""\n' + ctx.selection.slice(0, 1400) + '\n"""';
          }
          if (ctx.url) textContext += '\nSource URL: ' + ctx.url;
        } else if (ctx.excerpt || ctx.pageTitle || ctx.url) {
          var label = ctx.pageTitle || ctx.url || 'Web Page';
          if (label.length > 36) label = label.slice(0, 34) + '...';
          pills.push({ label: label, isNote: true });
          var lines = [];
          if (ctx.pageTitle) lines.push('Page title: ' + ctx.pageTitle);
          if (ctx.url) lines.push('URL: ' + ctx.url);
          if (ctx.excerpt) lines.push('Page excerpt:\n"""\n' + ctx.excerpt.slice(0, 1600) + '\n"""');
          textContext = lines.join('\n');
        }

        return {
          text: ctx.selection || ctx.excerpt || ctx.pageTitle || ctx.url || '',
          pills: pills,
          primaryWords: primaryWords,
          textContext: textContext,
          hasContext: Boolean(ctx.selection || ctx.excerpt || ctx.pageTitle || ctx.url),
          anchorRect: ctx.anchorRect || null
        };
      },
      primaryAction: {
        label: _t('viewerWebSaveAnswer', 'Save to DB'),
        icon: '../assets/icons/add-db.svg',
        onClick: function (answerText) {
          if (!answerText || !root.SaveToDatabase) return;
          var anchor = (_els && _els.aiBtn) ? _els.aiBtn : null;
          if (anchor && typeof root.SaveToDatabase.showSubmenuForTrigger === 'function') {
            root.SaveToDatabase.showSubmenuForTrigger(anchor, answerText);
          } else if (typeof root.SaveToDatabase.openContextMenu === 'function') {
            root.SaveToDatabase.openContextMenu(answerText, Math.round(root.innerWidth / 2), 120);
          }
        }
      },
      toast: _toast
    });
    return _aiPopover;
  }

  async function openAiStudio(triggerEl, selectionOverride) {
    var popover = _ensureAiPopover();
    if (!popover || typeof popover.openPopover !== 'function') {
      _toast('AI Studio is unavailable.', true);
      return;
    }
    var ctx = await getPageContext(selectionOverride);
    ctx.anchorRect = triggerEl ? triggerEl.getBoundingClientRect() : null;
    _aiContextCache = ctx;
    popover.openPopover(triggerEl || null);
  }

  function openExternal() {
    var cur = (_els && _els.urlInput ? _els.urlInput.value.trim() : '') || _currentUrl;
    if (!cur) return;
    if (root.Desktop && typeof root.Desktop.openExternal === 'function') {
      root.Desktop.openExternal(cur);
    } else {
      root.open(cur, '_blank');
    }
  }

  function isActive() {
    return _active;
  }

  function getCurrentUrl() {
    return _currentUrl;
  }

  function getCurrentTitle() {
    return _currentTitle;
  }

  root.ViewerBrowser = {
    DEFAULT_HOME_URL: DEFAULT_HOME_URL,
    normalizeUrl: normalizeUrl,
    init: init,
    open: open,
    hide: hide,
    toggleAdBlock: toggleAdBlock,
    isAdBlockEnabled: isAdBlockEnabled,
    goBack: goBack,
    goForward: goForward,
    reload: reload,
    copyUrl: copyUrl,
    getSelectionText: getSelectionText,
    getPageContext: getPageContext,
    openSaveToDatabase: openSaveToDatabase,
    openAiStudio: openAiStudio,
    bookmarkCurrent: bookmarkCurrent,
    openExternal: openExternal,
    isActive: isActive,
    getCurrentUrl: getCurrentUrl,
    getCurrentTitle: getCurrentTitle
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
