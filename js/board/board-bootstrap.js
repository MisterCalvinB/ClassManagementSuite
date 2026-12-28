/**
 * Class Management Tools — Board Bootstrap & Data Loader
 * Manages asynchronous user data bootstrapping (class groups, students, planner entries,
 * config files), word database lazy-loading, and CMS timer presentation mirror synchronization.
 *
 * Exposes methods on window.Board.bootstrap while maintaining backward-compatible
 * globals on window (__boardUserBootstrapPromise, ensureWordDbLoaded, boardInitCmsTimerMirror).
 */
(function (global) {
  'use strict';

  var Board = global.Board = global.Board || {};

  // =========================================================================
  // 1. CMS TIMER MIRROR SUBSYSTEM (Live sync from Class Management tool)
  // =========================================================================
  var boardCmsTimerChannel = null;
  var boardCmsTimerUiState = {
    timerActive: false,
    collapsed: false,
    hidden: false,
    x: 10,
    y: 10,
    fontPx: 28
  };

  function boardApplyCmsTimerUiFromRemote() { }
  function boardApplyCmsTimerData() { }
  function boardRenderCmsTimerUi() { }
  function boardBroadcastCmsTimerUi() { }

  function boardInitCmsTimerMirror() {
    if (typeof BroadcastChannel === 'undefined') return;
    try {
      boardCmsTimerChannel = new BroadcastChannel('cms-presentation');
      global.boardCmsTimerChannel = boardCmsTimerChannel;
    } catch (_) {
      return;
    }

    boardCmsTimerChannel.addEventListener('message', function (event) {
      var data = event && event.data;
      if (!data) return;
      if (data.type === 'timer-tick' || data.type === 'state') {
        if (typeof global.conSyncCmsTimerDataToNodes === 'function') {
          global.conSyncCmsTimerDataToNodes(data);
        }
      }
    });

    global.addEventListener('beforeunload', function () {
      try { if (boardCmsTimerChannel) boardCmsTimerChannel.close(); } catch (_) { }
      try { if (global._conTimerIntervalId) clearInterval(global._conTimerIntervalId); } catch (_) { }
    }, { once: true });
  }

  // =========================================================================
  // 2. USER SCRIPT & DATA LOADER (class-groups, config, planner files)
  // =========================================================================
  function injectClassicScript(source, name) {
    var s = document.createElement('script');
    s.text = String(source || '') + '\n//# sourceURL=' + name;
    document.head.appendChild(s);
    if (s.parentNode) s.parentNode.removeChild(s);
  }

  function loadScriptBySrc(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src;
      s.onload = function () { resolve(true); };
      s.onerror = function () { reject(new Error('Failed to load ' + src)); };
      document.head.appendChild(s);
    });
  }

  async function loadUserScript(relPath) {
    if (global.Desktop && global.Desktop.isElectron() && typeof global.Desktop.readText === 'function') {
      var result = await global.Desktop.readText('user', relPath);
      if (!result || !result.ok) {
        throw new Error((result && result.error) || ('Missing user/' + relPath));
      }
      injectClassicScript(result.content || '', 'user/' + relPath);
      return;
    }
    await loadScriptBySrc('../user/' + relPath);
  }

  var bootstrapPromise = (async function () {
    var hasDesktop = !!(global.Desktop && global.Desktop.isElectron());
    var hasReadText = hasDesktop && typeof global.Desktop.readText === 'function';
    var hasReadJson = hasDesktop && typeof global.Desktop.readJson === 'function';

    // Kick off all independent user-data IPC reads in parallel
    var pCg = hasReadText
      ? global.Desktop.readText('user', 'class-groups.js').catch(function () { return null; })
      : Promise.resolve(null);
    var pCfg = hasReadText
      ? global.Desktop.readText('user', 'config.js').catch(function () { return null; })
      : Promise.resolve(null);
    var pStu = hasReadText
      ? global.Desktop.readText('user', 'students.js').catch(function () { return null; })
      : Promise.resolve(null);
    var pBcJson = hasReadJson
      ? global.Desktop.readJson('user', 'board-config.json').catch(function () { return null; })
      : Promise.resolve(null);
    var pPlannerCfg = hasReadText
      ? global.Desktop.readText('user', 'planner-config.js').catch(function () { return null; })
      : Promise.resolve(null);
    var pPlannerList = (hasDesktop && typeof global.Desktop.listByPath === 'function')
      ? global.Desktop.listByPath('user', 'planner', { recursive: false, extensions: ['.js'] }).catch(function () { return null; })
      : Promise.resolve(null);

    var results = await Promise.all([pCg, pCfg, pStu, pBcJson, pPlannerCfg, pPlannerList]);
    var _cgr = results[0];
    var _cfgr = results[1];
    var _stur = results[2];
    var bcRes = results[3];
    var _plCfgRes = results[4];
    var _plr = results[5];

    // 1. class-groups.js
    try {
      var _hasCgContent = false;
      if (_cgr && _cgr.ok && _cgr.content) {
        _hasCgContent = true;
        try {
          var _cgFn = new Function('window', _cgr.content + '\nif (typeof CLASS_GROUPS !== "undefined") window.CLASS_GROUPS = CLASS_GROUPS;\nif (typeof CLASS_GROUPS_META !== "undefined") window.CLASS_GROUPS_META = CLASS_GROUPS_META;\nif (typeof CLASS_GROUPS_DATA !== "undefined") window.CLASS_GROUPS_DATA = CLASS_GROUPS_DATA;');
          _cgFn(global);
        } catch (_pe) {
          injectClassicScript(_cgr.content, 'user/class-groups.js');
        }
      }
      if (!_hasCgContent && !hasReadText) {
        await loadUserScript('class-groups.js');
      }
      try {
        if (typeof CLASS_GROUPS_META !== 'undefined') global.CLASS_GROUPS_META = CLASS_GROUPS_META;
      } catch (_) {}
      try {
        if (typeof CLASS_GROUPS !== 'undefined') global.CLASS_GROUPS = CLASS_GROUPS;
      } catch (_) {}
      try {
        if (typeof CLASS_GROUPS_DATA !== 'undefined') global.CLASS_GROUPS_DATA = CLASS_GROUPS_DATA;
      } catch (_) {}
    } catch (e) {
      console.warn('Failed to load user/class-groups.js:', e);
    }

    // 2. config.js
    try {
      if (_cfgr && _cfgr.ok) {
        injectClassicScript(_cfgr.content || '', 'user/config.js');
      } else if (!hasReadText) {
        await loadUserScript('config.js');
      }
    } catch (e) {
      console.warn('Failed to load user/config.js:', e);
    }

    // 3. students.js
    try {
      if (_stur && _stur.ok) {
        injectClassicScript(_stur.content || '', 'user/students.js');
      } else if (!hasReadText) {
        await loadUserScript('students.js');
      }
    } catch (e) { /* students.js may not exist yet */ }

    // 4. board-config.json (fallback to board-config.js)
    try {
      var bcLoaded = false;
      if (bcRes && bcRes.ok && bcRes.data && typeof bcRes.data === 'object') {
        global.BOARD_CONFIG = bcRes.data;
        bcLoaded = true;
      }
      if (!bcLoaded) {
        try { await loadUserScript('board-config.js'); } catch (_) {}
      }
    } catch (e) { console.warn('Failed to load user/board-config.json:', e); }

    // 5. Load planner config + entries in parallel for timeslot picker
    global.PLANNER_ENTRIES_BY_CLASS = global.PLANNER_ENTRIES_BY_CLASS || {};
    try {
      if (hasDesktop) {
        if (_plCfgRes && _plCfgRes.ok) {
          injectClassicScript(_plCfgRes.content || '', 'user/planner-config.js');
        }
        if (_plr && _plr.ok && Array.isArray(_plr.files) && _plr.files.length) {
          var _plannerReads = await Promise.all(_plr.files.map(function (f) {
            return global.Desktop.readByPath('user', f.relativePath).catch(function () { return null; });
          }));
          for (var _pi = 0; _pi < _plannerReads.length; _pi++) {
            try {
              var _pc = _plannerReads[_pi];
              if (_pc && _pc.ok) injectClassicScript(_pc.content || '', 'user/' + _plr.files[_pi].relativePath);
            } catch (_pe) { }
          }
        }
      }
    } catch (_pe) { }

    return true;
  })();

  global.__boardUserBootstrapPromise = bootstrapPromise;

  // =========================================================================
  // 3. WORD DATABASE LAZY LOADER
  // =========================================================================
  var _wordDbLoadPromise = null;

  async function ensureWordDbLoaded() {
    if (_wordDbLoadPromise) return _wordDbLoadPromise;

    _wordDbLoadPromise = (async function () {
      try {
        var source = '';

        if (global.Desktop && global.Desktop.isElectron() && typeof global.Desktop.readText === 'function') {
          var hasWordDb = true;
          var matchedWordDbRel = null;
          if (typeof global.Desktop.listFiles === 'function') {
            try {
              var listRes = await global.Desktop.listFiles('customWordbanks', { extensions: ['.js'] });
              if (listRes && listRes.ok && Array.isArray(listRes.files)) {
                var found = listRes.files.find(function (f) {
                  var fn = String((f && (f.filename || f.name || f)) || '').replace(/\\/g, '/');
                  var low = fn.toLowerCase();
                  return low === 'worddb.js' || low.endsWith('/worddb.js');
                });
                hasWordDb = Boolean(found);
                if (found) matchedWordDbRel = String((found && (found.filename || found.name || found)) || '').replace(/\\/g, '/');
              }
            } catch (_) {}
          }
          if (hasWordDb) {
            var candidates = [
              ['customWordbanks', 'wordDb.js'],
              ['customData', 'wordbanks/wordDb.js'],
              ['data', 'wordDb.js']
            ];
            if (matchedWordDbRel) {
              candidates.unshift(['customWordbanks', matchedWordDbRel]);
            }
            for (var i = 0; i < candidates.length; i++) {
              var base = candidates[i][0];
              var rel = candidates[i][1];
              var r = await global.Desktop.readText(base, rel);
              if (r && r.ok && r.content) {
                source = String(r.content || '');
                break;
              }
            }
          }
        } else {
          var webCandidates = [
            'user/custom-data/wordbanks/wordDb.js',
            'data/wordDb.js'
          ];
          for (var j = 0; j < webCandidates.length; j++) {
            try {
              var url = webCandidates[j];
              var res = await fetch(url, { cache: 'no-store' });
              if (res.ok) {
                source = await res.text();
                break;
              }
            } catch (_) {}
          }
        }

        if (source) {
          var loaded = (new Function(source + '\n; return (typeof vocabBank !== "undefined" ? vocabBank : []);'))();
          var baseEntries = Array.isArray(loaded) ? loaded : [];
          if (global.WordbankSchema && typeof global.WordbankSchema.normalizeWordbankArray === 'function') {
            global.WordbankSchema.normalizeWordbankArray(baseEntries, { inPlace: true });
          }
          // Preserve any custom/local entries that were already pushed into global.vocabBank
          var prevEntries = Array.isArray(global.vocabBank) ? global.vocabBank : [];
          if (prevEntries.length) {
            var baseKeySet = new Set();
            for (var bi = 0; bi < baseEntries.length; bi++) {
              var be = baseEntries[bi];
              if (!be) continue;
              if (!be._source) be._source = 'worddb';
              if (!Array.isArray(be._sources)) be._sources = [be._source];
              if (be.word) baseKeySet.add(String(be.word).toLowerCase());
            }
            for (var pi = 0; pi < prevEntries.length; pi++) {
              var pe = prevEntries[pi];
              if (!pe || !pe.word) continue;
              var isNonWordDb = (pe._source && pe._source !== 'worddb') ||
                (Array.isArray(pe._sources) && pe._sources.some(function (s) { return s && s !== 'worddb'; }));
              if (isNonWordDb || !baseKeySet.has(String(pe.word).toLowerCase())) {
                baseEntries.push(pe);
                baseKeySet.add(String(pe.word).toLowerCase());
              }
            }
          }
          global.vocabBank = baseEntries;
        } else if (!Array.isArray(global.vocabBank)) {
          global.vocabBank = [];
        }
      } catch (err) {
        if (!Array.isArray(global.vocabBank)) global.vocabBank = [];
      }

      return global.vocabBank;
    })();

    return _wordDbLoadPromise;
  }

  // =========================================================================
  // 4. MODULE EXPORTS & BACKWARD COMPATIBILITY
  // =========================================================================
  Board.bootstrap = {
    ensureWordDbLoaded: ensureWordDbLoaded,
    loadUserScript: loadUserScript,
    initCmsTimerMirror: boardInitCmsTimerMirror,
    whenReady: function (callback) {
      if (typeof callback !== 'function') return Promise.resolve();
      return bootstrapPromise.catch(function () {}).then(function () {
        if (document.readyState === 'loading') {
          return new Promise(function (resolve) {
            document.addEventListener('DOMContentLoaded', function () {
              resolve(callback());
            }, { once: true });
          });
        }
        return callback();
      });
    }
  };

  // Shared string and timestamp formatting helpers
  function boardEscapeHtml(text) {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function escapeSearchHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function conMakeTimestampTitle() {
    var d = new Date();
    return d.getFullYear()
      + '-' + String(d.getMonth() + 1).padStart(2, '0')
      + '-' + String(d.getDate()).padStart(2, '0')
      + ' ' + String(d.getHours()).padStart(2, '0')
      + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  global.boardEscapeHtml = window.boardEscapeHtml = boardEscapeHtml;
  global.escapeHtml = window.escapeHtml = window.escapeHtml || boardEscapeHtml;
  global.escapeSearchHtml = window.escapeSearchHtml = escapeSearchHtml;
  global.conEscapeSearchHtml = window.conEscapeSearchHtml = escapeSearchHtml;
  global.conMakeTimestampTitle = window.conMakeTimestampTitle = conMakeTimestampTitle;

  // Vocabulary Themes Indexing & Lookup Helpers
  function _buildThemeIndex() {
    var idx = {};
    if (typeof vocabThemes === 'undefined' || !Array.isArray(vocabThemes)) return idx;
    for (var i = 0; i < vocabThemes.length; i++) {
      var entry = vocabThemes[i];
      if (!entry || typeof entry !== 'object') continue;
      var keys = Object.keys(entry);
      for (var k = 0; k < keys.length; k++) {
        var theme = keys[k];
        var words = entry[theme];
        if (!Array.isArray(words)) continue;
        for (var w = 0; w < words.length; w++) {
          var word = words[w];
          if (!word) continue;
          var key = String(word).trim().toLowerCase();
          if (!idx[key]) idx[key] = [];
          if (!idx[key].includes(theme)) idx[key].push(theme);
        }
      }
    }
    return idx;
  }

  var _themeIndex = null;
  function getThemeIndex() {
    if (!_themeIndex) _themeIndex = _buildThemeIndex();
    return _themeIndex;
  }
  function invalidateThemeIndex() { _themeIndex = null; }

  function getItemThemes(item) {
    if (typeof window !== 'undefined' && typeof window.getItemThemes === 'function' && window.getItemThemes !== getItemThemes) {
      return window.getItemThemes(item);
    }
    if (!item || !item.word) return [];
    if (typeof vocabThemes !== 'undefined' && Array.isArray(vocabThemes) && vocabThemes.length) {
      return getThemeIndex()[String(item.word).trim().toLowerCase()] || [];
    }
    var t = item.theme;
    if (!t) return [];
    return Array.isArray(t) ? t : String(t).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  }

  global._buildThemeIndex = window._buildThemeIndex = _buildThemeIndex;
  global.getThemeIndex = window.getThemeIndex = getThemeIndex;
  global.invalidateThemeIndex = window.invalidateThemeIndex = invalidateThemeIndex;
  global.getItemThemes = window.getItemThemes = getItemThemes;

  // Centralized Quick Dictionary opener
  function boardOpenDictionary(word) {
    if (!word || typeof word !== 'string') return Promise.resolve();
    var raw = String(word).trim();
    if (!raw) return Promise.resolve();
    var clean = raw;
    if (typeof window.stripParens === 'function') {
      clean = window.stripParens(clean);
    }
    clean = clean.replace(/^[«"'({\[\s\.,;:!?\/]+|[»"')}\]\s\.,;:!?\/]+$/g, '').trim();
    if (!clean) return Promise.resolve();

    // 1. Send BroadcastChannel for instant search if dictionary window is already open
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        var bc = new BroadcastChannel('cmt-dictionary');
        bc.postMessage({ action: 'search', word: clean, q: clean });
        setTimeout(function () { try { bc.close(); } catch (_) {} }, 800);
      }
    } catch (_) {}

    // 2. Open / focus via Desktop.openTool
    if (window.Desktop && typeof Desktop.openTool === 'function') {
      return Desktop.openTool('dictionary.html', {
        query: { q: clean },
        noReload: false
      }).catch(function (err) {
        console.warn('Desktop.openTool failed, falling back to window.open', err);
        window.open('dictionary.html?q=' + encodeURIComponent(clean), 'cmt-quick-dictionary');
      });
    }

    // 3. Web fallback
    try {
      window.open('dictionary.html?q=' + encodeURIComponent(clean), 'cmt-quick-dictionary');
    } catch (_) {}
    return Promise.resolve();
  }

  global.boardOpenDictionary = window.boardOpenDictionary = boardOpenDictionary;

  // Legacy Global Aliases
  global.boardCmsTimerChannel = boardCmsTimerChannel;
  global.boardCmsTimerUiState = boardCmsTimerUiState;
  global.boardApplyCmsTimerUiFromRemote = boardApplyCmsTimerUiFromRemote;
  global.boardApplyCmsTimerData = boardApplyCmsTimerData;
  global.boardRenderCmsTimerUi = boardRenderCmsTimerUi;
  global.boardBroadcastCmsTimerUi = boardBroadcastCmsTimerUi;
  global.boardInitCmsTimerMirror = boardInitCmsTimerMirror;
  global.ensureWordDbLoaded = ensureWordDbLoaded;

})(typeof window !== 'undefined' ? window : this);
