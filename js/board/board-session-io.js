/**
 * Class Management Tools — Board Session I/O & History Browser
 * Handles file saving, loading, .cstz archives, history browser, preview, and dropzones.
 */
(function (global) {
  'use strict';
  var Board = global.Board = global.Board || {};

  // Active session file and folder names are bound globally in board-state.js
  var BOARD_SAVED_SESSIONS_KEY = global.BOARD_SAVED_SESSIONS_KEY || 'board_saved_sessions_v1';

    // ================================================================
    // CONSTELLATION — SAVE / LOAD SESSION
    // ================================================================

    let _noteCurrentFileName = null; // set when a .js file is loaded; enables direct overwrite on Save

    function boardReportActiveFileContext() {
      if (_conCurrentFileName) {
        const rel = _conCurrentFolderName ? (_conCurrentFolderName + '/' + _conCurrentFileName) : _conCurrentFileName;
        try {
          sessionStorage.setItem('cmt-board-active-open-request', JSON.stringify({
            target: 'mindmaps',
            filename: _conCurrentFileName,
            relativePath: rel,
            section: 'constellation'
          }));
        } catch (_) { }
        if (window.Desktop && typeof Desktop.updateSessionContext === 'function') {
          Desktop.updateSessionContext({
            target: 'mindmaps',
            filename: _conCurrentFileName,
            relativePath: rel,
            section: 'constellation'
          }).catch(() => {});
        }
      } else {
        try { sessionStorage.removeItem('cmt-board-active-open-request'); } catch (_) { }
        if (window.Desktop && typeof Desktop.updateSessionContext === 'function') {
          Desktop.updateSessionContext(null).catch(() => {});
        }
      }
    }

    BOARD_SAVED_SESSIONS_KEY = global.BOARD_SAVED_SESSIONS_KEY || 'board_saved_sessions_v1';
    function boardGetAutosaveDebounceMs() {
      const cfg = (typeof BOARD_CONFIG !== 'undefined' && BOARD_CONFIG) ? BOARD_CONFIG : {};
      if (typeof cfg.autosaveDebounceSec === 'number') {
        if (cfg.autosaveDebounceSec <= 0) return 0; // Disabled
        return Math.max(5000, cfg.autosaveDebounceSec * 1000);
      }
      return 45000;
    }
    function boardGetAutosaveMaxWaitMs(debounceMs) {
      if (debounceMs <= 0) return 0;
      return Math.max(debounceMs + 10000, Math.round(debounceMs * 1.33));
    }
    const BOARD_AUTOSAVE_DEBOUNCE_MS = 45000;
    const BOARD_AUTOSAVE_MAX_WAIT_MS = 60000;
    const BOARD_MAX_SESSIONS_PER_CLASS = 12;
    const BOARD_MAX_SESSIONS_PER_SECTION = 50;
    let _conUserPointerDown = false;
    let _conLastKeyInteractionTime = 0;

    window.addEventListener('pointerdown', () => { _conUserPointerDown = true; }, { passive: true, capture: true });
    window.addEventListener('pointerup', () => { _conUserPointerDown = false; }, { passive: true, capture: true });
    window.addEventListener('pointercancel', () => { _conUserPointerDown = false; }, { passive: true, capture: true });
    window.addEventListener('keydown', () => { _conLastKeyInteractionTime = Date.now(); }, { passive: true, capture: true });

    function boardIsUserInteracting() {
      if (_conUserPointerDown) return true;
      if (typeof _recIsRecording !== 'undefined' && _recIsRecording) return true;
      if (Date.now() - _conLastKeyInteractionTime < 1500) return true;
      const activeOverlay = document.querySelector('.con-sp-overlay.active, .modal.active, #save-filename-overlay.active, #con-close-overlay.active, #new-session-overlay.active, #con-merge-choice-overlay.active, #con-img-convert-overlay.active');
      if (activeOverlay) return true;
      return false;
    }

    let sessionLoadMode = null;
    let boardSessionCreationCounter = 0;
    const boardAutosaveFingerprint = global.boardAutosaveFingerprint || {
      constellation: '',
      textanalysis: '',
      notes: ''
    };
    const boardSessionDateCreated = {
      constellation: '',
      textanalysis: '',
      notes: ''
    };
    const boardSessionFileMeta = {
      constellation: { createdAt: 0, savedAt: 0 },
      textanalysis: { createdAt: 0, savedAt: 0 },
      notes: { createdAt: 0, savedAt: 0 }
    };

    function boardGenerateUniqueDateCreated() {
      boardSessionCreationCounter += 1;
      return new Date().toISOString() + '_' + boardSessionCreationCounter.toString(36);
    }

    function boardNormalizeDateCreated(section, value) {
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
        const iso = new Date(value).toISOString();
        boardSessionDateCreated[section] = iso;
        return iso;
      }
      const trimmed = typeof value === 'string' ? value.trim() : '';
      if (trimmed) {
        boardSessionDateCreated[section] = trimmed;
        return trimmed;
      }
      const generated = boardGenerateUniqueDateCreated();
      boardSessionDateCreated[section] = generated;
      return generated;
    }

    function boardStartNewSessionDate(section) {
      boardSessionDateCreated[section] = boardGenerateUniqueDateCreated();
      return boardSessionDateCreated[section];
    }

    function boardSessionMeta(section) {
      return boardSessionFileMeta[section] || { createdAt: 0, savedAt: 0 };
    }

    function boardResetSessionFileMeta(section) {
      if (!boardSessionFileMeta[section]) return;
      boardSessionFileMeta[section] = { createdAt: 0, savedAt: 0 };
    }

    function boardSetSessionFileMeta(section, createdAt, savedAt) {
      if (!boardSessionFileMeta[section]) return;
      boardSessionFileMeta[section] = {
        createdAt: Number(createdAt) || 0,
        savedAt: Number(savedAt) || 0
      };
    }

    function boardSetSessionFileMetaFromData(section, data) {
      if (!data || typeof data !== 'object') {
        boardResetSessionFileMeta(section);
        return;
      }
      const createdAt = Number(data._createdAt || data.createdAt)
        || (data.dateCreated ? Date.parse(String(data.dateCreated).replace(/_\d+$/, '')) : 0)
        || 0;
      const savedAt = Number(data._savedAt || data.savedAt || data.updatedAt) || 0;
      boardSetSessionFileMeta(section, createdAt, savedAt);
    }

    function _boardGetActivePlannerIds() {
      if (typeof bpGetEntryIds === 'function') return bpGetEntryIds();
      if (Array.isArray(window.activePlannerEntryIds) && window.activePlannerEntryIds.length) return window.activePlannerEntryIds.slice();
      return activePlannerEntryId ? [String(activePlannerEntryId)] : [];
    }

    function _boardExtractPlannerIdsFromObj(obj) {
      if (!obj || typeof obj !== 'object') return [];
      const out = [];
      const seen = new Set();
      const addVal = (v) => {
        if (Array.isArray(v)) { v.forEach(addVal); return; }
        if (typeof v !== 'string' && typeof v !== 'number') return;
        String(v).split(',').map(s => s.trim()).filter(Boolean).forEach(p => {
          if (!seen.has(p)) { seen.add(p); out.push(p); }
        });
      };
      addVal(obj._plannerEntryIds);
      addVal(obj.plannerEntryIds);
      addVal(obj._plannerEntryId);
      addVal(obj.plannerEntryId);
      if (obj.manifest && typeof obj.manifest === 'object') {
        addVal(obj.manifest.plannerEntryIds);
        addVal(obj.manifest._plannerEntryIds);
        addVal(obj.manifest.plannerEntryId);
      }
      return out;
    }

    function boardBuildPersistedSessionData(section, data, now = Date.now()) {
      const meta = boardSessionMeta(section);
      const createdAt = Number(data && (data._createdAt || data.createdAt))
        || Number(meta.createdAt)
        || ((data && data.dateCreated) ? Date.parse(String(data.dateCreated).replace(/_\d+$/, '')) : 0)
        || (boardSessionDateCreated[section] ? Date.parse(String(boardSessionDateCreated[section]).replace(/_\d+$/, '')) : 0)
        || now;
      const savedAt = Number(now) || Date.now();
      const activePids = _boardGetActivePlannerIds();
      const primaryPid = activePids[0] || activePlannerEntryId || undefined;
      const activeTags = (typeof global.boardGetSessionTags === 'function') ? global.boardGetSessionTags() : [];
      const persisted = Object.assign({
        _type: boardSessionType(section),
        _classGroup: activeClassGroup || undefined,
        _plannerEntryIds: activePids.length ? activePids : undefined,
        _plannerEntryId: primaryPid,
        _sessionTags: activeTags.length ? activeTags : undefined,
        _createdAt: createdAt,
        _savedAt: savedAt
      }, data, {
        _createdAt: createdAt,
        _savedAt: savedAt,
        _plannerEntryIds: activePids.length ? activePids : undefined,
        _plannerEntryId: primaryPid,
        _sessionTags: activeTags.length ? activeTags : undefined,
        _classGroup: activeClassGroup || undefined
      });
      boardSetSessionFileMeta(section, createdAt, savedAt);
      return persisted;
    }

    boardStartNewSessionDate('constellation');
    boardStartNewSessionDate('textanalysis');
    boardStartNewSessionDate('notes');

    function boardSessionType(section) {
      if (section === 'constellation') return 'constellation';
      if (section === 'notes') return 'notes';
      return 'textanalysis';
    }

    function boardSectionLabel(section) {
      if (section === 'constellation') return 'Constellation';
      if (section === 'notes') return 'Notes';
      return 'Textual Analysis';
    }

    function boardEscapeHtml(text) {
      return String(text || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }
    global.boardEscapeHtml = window.boardEscapeHtml = boardEscapeHtml;

    function wnRenderMathFragment(text) {
      const frag = document.createDocumentFragment();
      const source = String(text || '');
      const pattern = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$/g;
      let lastIndex = 0;
      let match;

      while ((match = pattern.exec(source))) {
        if (match.index > lastIndex) {
          frag.appendChild(document.createTextNode(source.slice(lastIndex, match.index)));
        }

        const displayMode = !!match[1];
        const tex = String(match[1] || match[2] || '');
        const span = document.createElement('span');
        span.className = displayMode ? 'wn-katex-display' : 'wn-katex-inline';
        span.dataset.katexTex = tex;
        span.dataset.katexDisplayMode = displayMode ? '1' : '0';

        try {
          if (typeof katex !== 'undefined' && katex && typeof katex.renderToString === 'function') {
            span.innerHTML = katex.renderToString(tex, {
              displayMode,
              throwOnError: false
            });
          } else {
            span.textContent = tex;
          }
        } catch (err) {
          span.className = 'wn-katex-error';
          span.textContent = tex;
        }

        frag.appendChild(span);
        lastIndex = pattern.lastIndex;
      }

      if (lastIndex < source.length) {
        frag.appendChild(document.createTextNode(source.slice(lastIndex)));
      }

      return frag;
    }

    function wnRenderMathHtml(html) {
      const source = String(html || '');
      if (!source || typeof document === 'undefined') return source;
      if (typeof katex === 'undefined' || !katex || typeof katex.renderToString !== 'function') return source;

      const root = document.createElement('div');
      root.innerHTML = source;

      const walk = node => {
        Array.from(node.childNodes).forEach(child => {
          if (child.nodeType === Node.TEXT_NODE) {
            child.replaceWith(wnRenderMathFragment(child.nodeValue));
            return;
          }
          if (child.nodeType !== Node.ELEMENT_NODE) return;
          if (child.classList.contains('katex')) return;
          const tag = child.tagName;
          if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA' || tag === 'CODE' || tag === 'PRE') return;
          walk(child);
        });
      };

      walk(root);
      return root.innerHTML;
    }
    global.wnRenderMathFragment = window.wnRenderMathFragment = wnRenderMathFragment;
    global.wnRenderMathHtml = window.wnRenderMathHtml = wnRenderMathHtml;

    function wnShowKatexHelp() {
      if (typeof ShortcutsModal === 'undefined') return;
      const rows = [
        { section: t('katexHelpSecUsage') },
        { keys: ['$', '...', '$'], desc: t('katexHelpInlineDesc') },
        { keys: ['$$', '...', '$$'], desc: t('katexHelpBlockDesc') },
        { section: t('katexHelpSecExamples') },
        { keys: ['a^b'], desc: t('katexHelpExponent') },
        { keys: ['a_b'], desc: t('katexHelpSubscript') },
        { keys: ['\\frac{a}{b}'], desc: t('katexHelpFraction') },
        { keys: ['\\sqrt{x}'], desc: t('katexHelpSqrt') },
        { keys: ['\\sum'], desc: t('katexHelpSum') },
        { keys: ['\\alpha', '\\beta', '\\pi'], desc: t('katexHelpGreek') },
        { keys: ['\\times', '\\pm', '\\neq'], desc: t('katexHelpSymbols') }
      ];
      ShortcutsModal.open({
        title: t('katexHelpTitle'),
        rows: rows
      });
    }

    function boardMakeSessionId(section) {
      return section + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
    }

    function boardStripJsonExt(name) {
      return String(name || '').replace(/\.(json|js|cstz|zip)$/i, '');
    }

    function boardSanitizeFilenameKeepSpaces(raw) {
      return String(raw || '')
        .trim()
        .replace(/[\\/:*?"<>|]/g, '');
    }

    function boardNormalizeNameForDedup(name) {
      return boardStripJsonExt(String(name || ''))
        .toLowerCase()
        .replace(/[_\s]+/g, ' ')
        .trim();
    }

    function boardBuildSessionFileContent(data, exportName = 'BOARD_SESSION_EXPORT') {
      const safeName = String(exportName || 'BOARD_SESSION_EXPORT').replace(/[^A-Za-z0-9_$]/g, '_') || 'BOARD_SESSION_EXPORT';
      return 'window.' + safeName + ' = ' + JSON.stringify(data, null, 2) + ';\n';
    }

    function boardBuildSessionBlob(data, exportName = 'BOARD_SESSION_EXPORT') {
      return new Blob([boardBuildSessionFileContent(data, exportName)], { type: 'text/javascript;charset=utf-8' });
    }

    function boardParseSessionText(rawText) {
      const raw = String(rawText || '').replace(/^\uFEFF/, '').trim();
      if (!raw) throw new Error('Empty file.');
      try { return JSON.parse(raw); } catch (e) { }

      // Strip leading comment lines safely without catastrophic regex backtracking
      let src = raw;
      while (src.startsWith('//')) {
        const nextLine = src.indexOf('\n');
        if (nextLine === -1) { src = ''; break; }
        src = src.slice(nextLine + 1).trimStart();
      }
      src = src.trim();
      if (!src) throw new Error('Empty file.');
      try { return JSON.parse(src); } catch (e) { }

      // Check JS assignment safely without regular expression backtracking
      const eqIdx = src.indexOf('=');
      if (eqIdx !== -1 && (src.startsWith('window.') || src.startsWith('const ') || src.startsWith('let ') || src.startsWith('var '))) {
        let jsonStr = src.slice(eqIdx + 1).trim();
        if (jsonStr.endsWith(';')) jsonStr = jsonStr.slice(0, -1).trim();
        try { return JSON.parse(jsonStr); } catch (_) { }
      }
      if (src.startsWith('export default')) {
        let jsonStr = src.slice('export default'.length).trim();
        if (jsonStr.endsWith(';')) jsonStr = jsonStr.slice(0, -1).trim();
        try { return JSON.parse(jsonStr); } catch (_) { }
      }

      throw new Error('Invalid session file.');
    }

    function boardDefaultSessionName(section) {
      if (section === 'constellation') return 'constellation_session';
      if (section === 'notes') return 'notes_session';
      return 'textanalysis_session';
    }

    function boardDefaultFileName(section, preferredName = '') {
      const cleanName = boardStripJsonExt(String(preferredName || '').trim());
      const safeName = boardSanitizeFilenameKeepSpaces(cleanName);
      if (safeName) return safeName;
      if (section === 'constellation') return 'constellation';
      if (section === 'notes') return 'notes';
      return 'textanalysis';
    }

    function boardAutosaveName(section, data, classGroup = activeClassGroup) {
      const groupLabel = getClassGroupLabel(classGroup);
      if (section === 'constellation') {
        const title = boardStripJsonExt(data && data.title ? String(data.title).trim() : '');
        return title ? (groupLabel + ' - ' + title + ' - Autosave') : (groupLabel + ' - Constellation Autosave');
      }
      if (section === 'notes') {
        const title = boardStripJsonExt(data && data.title ? String(data.title).trim() : '');
        return title ? (groupLabel + ' - ' + title + ' - Autosave') : (groupLabel + ' - Notes Autosave');
      }
      if (section === 'textanalysis') {
        const title = boardStripJsonExt(data && data.title ? String(data.title).trim() : '');
        return title ? (groupLabel + ' - ' + title + ' - Autosave') : (groupLabel + ' - Textual Analysis Autosave');
      }
      return groupLabel + ' - Textual Analysis Autosave';
    }

    function boardSourceLabel(source) {
      if (source === 'autosave') return 'Autosave';
      if (source === 'manual-save') return 'Manual save';
      if (source === 'file-load') return 'Loaded from file';
      if (source === 'drag-drop') return 'Loaded by drag and drop';
      return 'Saved session';
    }

    function boardFormatWhen(ts) {
      const d = new Date(Number(ts) || Date.now());
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      const h = String(d.getHours()).padStart(2, '0');
      const min = String(d.getMinutes()).padStart(2, '0');
      return y + '-' + m + '-' + day + ' ' + h + ':' + min;
    }

    function boardEmptyStore() {
      return { constellation: [], textanalysis: [], notes: [] };
    }

    function boardNormalizeEntry(section, entry) {
      if (!entry || typeof entry !== 'object') return null;
      const expectedType = boardSessionType(section);
      if (!entry.data || entry.data._type !== expectedType) return null;
      const savedAt = Number(entry.savedAt) || Date.now();
      const pids = _boardExtractPlannerIdsFromObj(entry);
      return {
        id: String(entry.id || boardMakeSessionId(section)),
        classGroup: String(entry.classGroup || ''),
        plannerEntryIds: pids,
        plannerEntryId: String(pids[0] || entry.plannerEntryId || ''),
        source: String(entry.source || 'manual-save'),
        name: String(entry.name || boardDefaultSessionName(section)),
        savedAt,
        createdAt: Number(entry.createdAt) || savedAt,
        data: entry.data
      };
    }

    function boardGetSaveEntriesForExport(store = boardReadStore()) {
      const out = [];
      ['constellation', 'textanalysis', 'notes'].forEach(section => {
        const list = Array.isArray(store[section]) ? store[section] : [];
        list.forEach(entry => {
          if (!entry || entry.source !== 'manual-save') return;
          out.push({ section, entry });
        });
      });
      return out;
    }

    function boardGetClassSubdirForGroup(classGroup = activeClassGroup) {
      const groupKey = String(classGroup || '').trim();
      if (!groupKey) return '';
      const displayName = (typeof _cgDisplayName === 'function' ? _cgDisplayName(groupKey) : '') || groupKey;
      if (typeof sanitizeFilenamePart === 'function') {
        return sanitizeFilenamePart(displayName);
      }
      return String(displayName || '').trim().replace(/[\\/:*?"<>|]/g, '').replace(/\s+/g, '_');
    }

    function boardApplyClassPrefixForGroup(name, classGroup) {
      const clean = String(name || '').trim() || 'session';
      const displayName = _cgDisplayName(classGroup) || classGroup;
      const safeGroup = sanitizeFilenamePart(displayName);
      if (!safeGroup) return clean;
      const prefix = safeGroup + '_';
      return clean.startsWith(prefix) ? clean : (prefix + clean);
    }

    function boardBuildExportBaseName(section, entry) {
      const rawName = boardStripJsonExt(String(entry && entry.name ? entry.name : boardDefaultSessionName(section)));
      if (entry && entry.source === 'autosave') {
        return sanitizeFilenamePart(rawName) || boardDefaultSessionName(section);
      }
      const prefixed = boardApplyClassPrefixForGroup(rawName, entry && entry.classGroup ? entry.classGroup : '');
      return boardSanitizeFilenameKeepSpaces(prefixed) || boardDefaultSessionName(section);
    }

    function boardExportTargetForSection(section) {
      if (section === 'textanalysis') return 'textualAnalyses';
      if (section === 'notes') return 'notes';
      return 'mindmaps';
    }

    function boardBuildExportFiles(store = boardReadStore()) {
      const entries = boardGetSaveEntriesForExport(store)
        .sort((a, b) => (Number(b.entry.savedAt) || 0) - (Number(a.entry.savedAt) || 0));
      const byTarget = {
        mindmaps: [],
        textualAnalyses: [],
        notes: []
      };
      const usedNamesByTarget = {
        mindmaps: new Set(),
        textualAnalyses: new Set(),
        notes: new Set()
      };

      entries.forEach(({ section, entry }) => {
        const target = boardExportTargetForSection(section);
        const usedNames = usedNamesByTarget[target];
        const candidate = boardBuildExportBaseName(section, entry);
        const dedupKey = boardNormalizeNameForDedup(candidate);
        if (usedNames.has(dedupKey)) return;
        usedNames.add(dedupKey);
        const exportData = Object.assign({}, entry.data, {
          _createdAt: Number(entry.createdAt) || Number(entry.savedAt) || Date.now(),
          _savedAt: Number(entry.savedAt) || Date.now()
        });
        const exportFileEntry = {
          filename: candidate + '.js',
          content: boardBuildSessionFileContent(exportData, 'BOARD_SESSION_EXPORT'),
          encoding: 'utf8',
          mtimeMs: Number(entry.savedAt) || Date.now()
        };
        if (section === 'constellation') {
          exportFileEntry.subdir = candidate;
        }
        byTarget[target].push(exportFileEntry);
      });

      return byTarget;
    }

    async function boardExportSessionsBeforeQuit() {
      return { ok: true };
    }

    window.boardExportSessionsBeforeQuit = boardExportSessionsBeforeQuit;

    function boardReadStore() {
      let raw = '';
      try { raw = localStorage.getItem(BOARD_SAVED_SESSIONS_KEY) || ''; } catch (e) { }
      if (!raw) return boardEmptyStore();
      let parsed;
      try { parsed = JSON.parse(raw); }
      catch (e) { return boardEmptyStore(); }
      const out = boardEmptyStore();
      ['constellation', 'textanalysis'].forEach(section => {
        const list = Array.isArray(parsed && parsed[section]) ? parsed[section] : [];
        out[section] = list
          .map(entry => boardNormalizeEntry(section, entry))
          .filter(Boolean)
          .sort((a, b) => b.savedAt - a.savedAt);
      });
      return out;
    }

    function boardTryWriteStore(store) {
      try {
        localStorage.setItem(BOARD_SAVED_SESSIONS_KEY, JSON.stringify(store));
        return true;
      } catch (e) {
        return false;
      }
    }

    function boardTrimSectionEntries(entries) {
      const byClass = {};
      const out = [];
      const sorted = [...entries].sort((a, b) => b.savedAt - a.savedAt);
      sorted.forEach(entry => {
        const key = entry.classGroup || '';
        if (!byClass[key]) byClass[key] = { autosaveKept: false, kept: 0 };
        const bucket = byClass[key];
        if (entry.source === 'autosave') {
          if (bucket.autosaveKept) return;
          bucket.autosaveKept = true;
          out.push(entry);
          return;
        }
        if (bucket.kept >= BOARD_MAX_SESSIONS_PER_CLASS) return;
        bucket.kept += 1;
        out.push(entry);
      });
      return out.slice(0, BOARD_MAX_SESSIONS_PER_SECTION);
    }

    function boardSanitizeForLocalStorage(data) {
      if (!data || typeof data !== 'object') return data;
      try {
        const clean = Object.assign({}, data);
        delete clean._mediaMap;
        delete clean._thumbnails;
        delete clean._embeddedHistory;
        delete clean._preserveEmbeddedHistory;
        if (Array.isArray(clean.pages)) {
          clean.pages = clean.pages.map(p => {
            if (!p || typeof p !== 'object') return p;
            const pClean = Object.assign({}, p);
            if (Array.isArray(pClean.media)) {
              pClean.media = pClean.media.map(m => {
                if (!m || typeof m !== 'object') return m;
                const mClean = Object.assign({}, m);
                delete mClean.dataUrl;
                delete mClean.base64;
                delete mClean._resolvedDataUrl;
                return mClean;
              });
            }
            return pClean;
          });
        }
        if (Array.isArray(clean.attachments)) {
          clean.attachments = clean.attachments.map(a => {
            if (!a || typeof a !== 'object') return a;
            const aClean = Object.assign({}, a);
            delete aClean.base64;
            delete aClean._cachedDataUrl;
            return aClean;
          });
        }
        return clean;
      } catch (_) {
        return data;
      }
    }

    function boardWriteStoreWithFallback(store) {
      if (boardTryWriteStore(store)) return true;
      let guard = 0;
      while (guard < 25) {
        guard += 1;
        let candidate = null;
        ['constellation', 'textanalysis'].forEach(section => {
          const list = store[section] || [];
          list.forEach((entry, idx) => {
            const item = {
              section,
              idx,
              savedAt: Number(entry.savedAt) || 0,
              autosave: entry.source === 'autosave'
            };
            if (!candidate) {
              candidate = item;
              return;
            }
            if (item.autosave !== candidate.autosave) {
              if (item.autosave) candidate = item;
              return;
            }
            if (item.savedAt < candidate.savedAt) candidate = item;
          });
        });
        if (!candidate) break;
        store[candidate.section].splice(candidate.idx, 1);
        if (boardTryWriteStore(store)) return true;
      }
      return false;
    }

    function boardPersistLocalSession(section, data, options = {}) {
      const expectedType = boardSessionType(section);
      if (!data || data._type !== expectedType) return;
      const sanitizedData = boardSanitizeForLocalStorage(data);
      const store = boardReadStore();
      const list = Array.isArray(store[section]) ? store[section] : [];
      const classGroup = typeof options.classGroup === 'string' ? options.classGroup : (activeClassGroup || '');
      const source = options.source || 'manual-save';
      const name = String(options.name || boardDefaultSessionName(section));
      const now = Date.now();

      const activePids = _boardGetActivePlannerIds();
      const primaryPid = activePids[0] || activePlannerEntryId || '';
      if (source === 'autosave') {
        const existingIdx = list.findIndex(e => e.classGroup === classGroup && e.source === 'autosave');
        const id = existingIdx >= 0 ? list[existingIdx].id : boardMakeSessionId(section);
        const createdAt = existingIdx >= 0 ? (Number(list[existingIdx].createdAt) || now) : now;
        const autosaveEntry = { id, classGroup, plannerEntryIds: activePids, plannerEntryId: primaryPid, source, name, savedAt: now, createdAt, data: sanitizedData };
        if (existingIdx >= 0) list.splice(existingIdx, 1, autosaveEntry);
        else list.push(autosaveEntry);
      } else if (source === 'manual-save') {
        const normalizedName = boardNormalizeNameForDedup(name);
        const existingIdx = list.findIndex(e =>
          e &&
          e.source === 'manual-save' &&
          e.classGroup === classGroup &&
          boardNormalizeNameForDedup(e.name) === normalizedName
        );
        const id = existingIdx >= 0 ? list[existingIdx].id : boardMakeSessionId(section);
        const createdAt = existingIdx >= 0 ? (Number(list[existingIdx].createdAt) || now) : now;
        const manualEntry = { id, classGroup, plannerEntryIds: activePids, plannerEntryId: primaryPid, source, name, savedAt: now, createdAt, data: sanitizedData };
        if (existingIdx >= 0) list.splice(existingIdx, 1, manualEntry);
        else list.push(manualEntry);
      } else {
        list.push({
          id: boardMakeSessionId(section),
          classGroup,
          plannerEntryIds: activePids,
          plannerEntryId: primaryPid,
          source,
          name,
          savedAt: now,
          createdAt: now,
          data: sanitizedData
        });
      }

      store[section] = boardTrimSectionEntries(
        list
          .map(entry => boardNormalizeEntry(section, entry))
          .filter(Boolean)
      );
      boardWriteStoreWithFallback(store);

      if (sessionLoadMode === section) renderSessionLoadPopup();
    }

    function boardComputeFingerprint(section, data) {
      if (section !== 'constellation') return '';
      try {
        const sessionData = (data && !data._isPageRestore) ? data : (typeof conBuildSessionData === 'function' ? conBuildSessionData() : null);
        if (!sessionData) return '';
        const clean = JSON.parse(JSON.stringify(sessionData));
        delete clean._savedAt;
        delete clean.savedAt;
        delete clean._createdAt;
        delete clean.dateCreated;
        delete clean._version;
        delete clean._revision;
        delete clean.currentPage;
        delete clean._mediaMap;
        delete clean._thumbnails;
        delete clean._embeddedHistory;
        delete clean._preserveEmbeddedHistory;

        function cleanPageData(page) {
          if (!page || typeof page !== 'object') return;
          delete page._revision;
          if (Array.isArray(page.notes)) {
            page.notes.forEach(n => {
              if (n) {
                delete n.liveBaseWidth;
                delete n.liveBaseHeight;
              }
            });
          }
        }
        cleanPageData(clean);
        if (Array.isArray(clean.pages)) {
          clean.pages.forEach(cleanPageData);
        }

        const classGroup = typeof activeClassGroup === 'string' ? activeClassGroup : '';
        const plannerIds = _boardGetActivePlannerIds().join(',');
        return JSON.stringify(clean) + '|' + classGroup + '|' + plannerIds;
      } catch (e) {
        return String(Date.now());
      }
    }

    function boardSetAutosaveFingerprint(section, data) {
      if (typeof boardSetDirty === 'function') {
        boardSetDirty(false);
      } else if (typeof _boardIsDirty !== 'undefined') {
        _boardIsDirty = false;
      }
      boardAutosaveFingerprint[section] = boardComputeFingerprint(section, data);
      if (typeof boardResetAutosaveInterval === 'function') {
        boardResetAutosaveInterval();
      }
    }



    // ================================================================
    // HISTORY BROWSER (ELECTRON SAVED FILES)
    // ================================================================

    var historyEntries = [];
    var historyLoading = false;
    var historyEnriching = false;
    var historyHasLoaded = false;
    var _historyNeedsRender = false;
    var historySelectedKeys = new Set();
    var historyFilterDateFrom = '';
    var historyFilterDateTo = '';
    var historyFilterClass = '';
    var historyFilterText = '';
    var historyContentCache = new Map();
    var historyContentSearchTimer = null;

    var boardHistoryMetaCacheKey = 'board_history_meta_cache_v1';
    var boardHistoryMetaCache = {};
    try {
      boardHistoryMetaCache = JSON.parse(localStorage.getItem(boardHistoryMetaCacheKey) || '{}') || {};
    } catch (_) { boardHistoryMetaCache = {}; }

    function historySaveMetaCache() {
      try {
        localStorage.setItem(boardHistoryMetaCacheKey, JSON.stringify(boardHistoryMetaCache));
      } catch (_) { }
    }

    function historyUpdateSpinnerUi() {
      const slot = document.getElementById('history-spinner-slot');
      const isBusy = historyLoading || historyEnriching;
      if (slot) {
        slot.innerHTML = isBusy ? '<span class="history-hourglass-spinner" title="Loading history files...">⏳</span>' : '';
      }
    }

    var _historyAutoLoadTimer = null;

    function historyOnSectionHover() {
      if (_historyAutoLoadTimer) {
        clearTimeout(_historyAutoLoadTimer);
        _historyAutoLoadTimer = null;
      }
      if (!historyHasLoaded && !historyLoading && typeof historyRefreshList === 'function') {
        historyRefreshList();
      }
    }
    window.historyOnSectionHover = historyOnSectionHover;

    var _historyModalKeyHandler = null;

    function openHistoryModal() {
      if (typeof closeVocabSearchModal === 'function') closeVocabSearchModal();
      const overlay = document.getElementById('history-modal-overlay');
      if (!overlay) return;
      overlay.style.display = 'flex';
      overlay.classList.add('active');
      overlay.setAttribute('aria-hidden', 'false');
      const tabHistory = document.getElementById('bst-tab-history');
      if (tabHistory) tabHistory.classList.add('bst-active');

      if (!historyHasLoaded && !historyLoading && typeof historyRefreshList === 'function') {
        historyRefreshList();
      } else if (_historyNeedsRender && typeof historyRenderList === 'function') {
        _historyNeedsRender = false;
        historyRenderList();
      }

      if (!_historyModalKeyHandler) {
        _historyModalKeyHandler = function (e) {
          if (e.key === 'Escape') {
            closeHistoryModal();
          }
        };
        document.addEventListener('keydown', _historyModalKeyHandler);
      }

      const filterInput = document.getElementById('history-filter-text');
      if (filterInput) {
        setTimeout(() => {
          try { filterInput.focus(); } catch (_) {}
        }, 40);
      }
    }

    function closeHistoryModal() {
      const overlay = document.getElementById('history-modal-overlay');
      if (overlay) {
        overlay.classList.remove('active');
        overlay.style.display = 'none';
        overlay.setAttribute('aria-hidden', 'true');
      }
      const tabHistory = document.getElementById('bst-tab-history');
      if (tabHistory) tabHistory.classList.remove('bst-active');
      if (_historyModalKeyHandler) {
        document.removeEventListener('keydown', _historyModalKeyHandler);
        _historyModalKeyHandler = null;
      }
    }

    var _vocabSearchModalKeyHandler = null;

    function openVocabSearchModal() {
      if (typeof closeHistoryModal === 'function') closeHistoryModal();
      const overlay = document.getElementById('search-modal-overlay');
      if (!overlay) return;
      overlay.style.display = 'flex';
      overlay.classList.add('active');
      overlay.setAttribute('aria-hidden', 'false');
      const tabSearch = document.getElementById('bst-tab-search');
      if (tabSearch) tabSearch.classList.add('bst-active');

      if (!_vocabSearchModalKeyHandler) {
        _vocabSearchModalKeyHandler = function (e) {
          if (e.key === 'Escape') {
            const taImp = document.getElementById('ta-import-overlay');
            if (taImp && taImp.classList.contains('active')) return;
            const charNet = document.getElementById('character-network-overlay');
            if (charNet && charNet.style.display !== 'none' && charNet.classList.contains('active')) return;
            closeVocabSearchModal();
          }
        };
        document.addEventListener('keydown', _vocabSearchModalKeyHandler);
      }

      const wordInput = document.getElementById('search-word');
      if (wordInput) {
        setTimeout(() => {
          try { wordInput.focus(); } catch (_) {}
        }, 40);
      }
    }

    function closeVocabSearchModal() {
      const overlay = document.getElementById('search-modal-overlay');
      if (overlay) {
        overlay.classList.remove('active');
        overlay.style.display = 'none';
        overlay.setAttribute('aria-hidden', 'true');
      }
      const tabSearch = document.getElementById('bst-tab-search');
      if (tabSearch) tabSearch.classList.remove('bst-active');
      if (typeof searchCtxClose === 'function') searchCtxClose();
      if (typeof wfaClose === 'function') wfaClose();
      if (_vocabSearchModalKeyHandler) {
        document.removeEventListener('keydown', _vocabSearchModalKeyHandler);
        _vocabSearchModalKeyHandler = null;
      }
    }

    function historyEntryRelativePath(entry) {
      const raw = String((entry && (entry.relativePath || entry.filename)) || '');
      return raw.replace(/\\/g, '/');
    }

    function historyEntryIsNestedPath(entry) {
      return historyEntryRelativePath(entry).includes('/');
    }

    function historyNormalizeRelativePath(value) {
      return String(value || '').replace(/\\/g, '/').replace(/^\/+/, '').toLowerCase();
    }

    function historyCurrentConstellationPathCandidates() {
      const out = new Set();
      const file = String(_conCurrentFileName || '').trim();
      const folder = String(_conCurrentFolderName || '').trim();
      if (!file) return out;

      if (folder) {
        out.add(historyNormalizeRelativePath(folder + '/' + file));
      } else {
        out.add(historyNormalizeRelativePath(file));
      }
      return out;
    }

    function historyUnlinkDeletedCurrentConstellation(entry) {
      if (!(entry && entry.target === 'mindmaps')) return;
      if (!_conCurrentFileName) return;

      const deletedRel = historyNormalizeRelativePath(historyEntryRelativePath(entry));
      if (!deletedRel) return;

      const candidates = historyCurrentConstellationPathCandidates();
      if (!candidates.has(deletedRel)) return;

      _conCurrentFileName = null;
      _conCurrentFolderName = null;
      global._conCurrentFileName = null;
      global._conCurrentFolderName = null;
      boardResetSessionFileMeta('constellation');
      boardAutosaveFingerprint.constellation = '';
      boardReportActiveFileContext();
      if (window.conUpdatePageBar) window.conUpdatePageBar();
      mdbToast('ℹ Current board unlinked from deleted file. It will not be recreated on close.');
    }

    function historyEntryKey(entry) {
      if (!(entry && entry.target)) return null;
      const rel = historyEntryRelativePath(entry);
      return rel ? (entry.target + ':' + rel) : null;
    }

    function historyArchiveMovePaths(entry, mode) {
      if (!entry) return null;
      const rel = historyEntryRelativePath(entry);
      if (!rel) return null;
      const prefix = 'archived/';

      if (mode === 'archive') {
        if (rel.startsWith(prefix)) return null;
        if (entry.target === 'mindmaps' && historyEntryIsNestedPath(entry)) {
          const parts = rel.split('/').filter(Boolean);
          if (parts.length === 2) {
            return { from: parts[0], to: prefix + parts[0] };
          }
        }
        return { from: rel, to: prefix + rel };
      }

      if (mode === 'unarchive') {
        if (!rel.startsWith(prefix)) return null;
        if (entry.target === 'mindmaps' && historyEntryIsNestedPath(entry)) {
          const parts = rel.split('/').filter(Boolean);
          if (parts.length === 3 && parts[0] === 'archived') {
            return { from: parts[0] + '/' + parts[1], to: parts[1] };
          }
        }
        return { from: rel, to: rel.slice(prefix.length) };
      }

      return null;
    }

    function historyUpdateSelectionUI() {
      const exportBtn = document.getElementById('history-export-btn');
      const deleteSelectedBtn = document.getElementById('history-delete-selected-btn');
      const archiveSelectedBtn = document.getElementById('history-archive-selected-btn');
      const unarchiveSelectedBtn = document.getElementById('history-unarchive-selected-btn');
      const hasSelection = historySelectedKeys.size > 0;
      if (exportBtn) exportBtn.classList.toggle('visible', hasSelection);
      if (deleteSelectedBtn) deleteSelectedBtn.classList.toggle('visible', hasSelection);
      if (archiveSelectedBtn) archiveSelectedBtn.classList.toggle('visible', hasSelection && historyViewTab !== 'archived');
      if (unarchiveSelectedBtn) unarchiveSelectedBtn.classList.toggle('visible', hasSelection && historyViewTab === 'archived');
      const zipSelectedBtn = document.getElementById('history-zip-selected-btn');
      if (zipSelectedBtn) zipSelectedBtn.classList.toggle('visible', hasSelection && historyViewTab === 'archived');

      const allChk = document.getElementById('history-select-all');
      if (allChk) {
        const visibleEntries = historyGetSortedEntries();
        const total = visibleEntries.length;
        const selectedCount = visibleEntries.filter(e => historySelectedKeys.has(historyEntryKey(e))).length;
        allChk.checked = total > 0 && selectedCount === total;
        allChk.indeterminate = selectedCount > 0 && selectedCount < total;
      }
    }

    function historyToggleSelect(key, checked) {
      if (!key) return;
      if (checked) {
        historySelectedKeys.add(key);
      } else {
        historySelectedKeys.delete(key);
      }
      historyUpdateSelectionUI();
    }

    function historySelectAll(checked) {
      const visibleEntries = historyGetSortedEntries();
      visibleEntries.forEach(entry => {
        const key = historyEntryKey(entry);
        if (!key) return;
        if (checked) {
          historySelectedKeys.add(key);
        } else {
          historySelectedKeys.delete(key);
        }
      });
      historyRenderList();
    }
    var historySortKey = 'modified';
    var historySortDir = 'desc';
    var historyViewTab = 'manual';

    function historySetFilterDate(which, value) {
      if (which === 'from') historyFilterDateFrom = value || '';
      else historyFilterDateTo = value || '';
      historyRenderList();
    }

    function historySetFilterClass(value) {
      historyFilterClass = value || '';
      historyRenderList();
    }

    function historyNormalizeText(str) {
      if (!str) return '';
      return String(str).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    }

    function historyGetSnippet(text, query) {
      if (!text || !query) return '';
      const normText = historyNormalizeText(text);
      const normQuery = historyNormalizeText(query);
      let idx = text.toLowerCase().indexOf(query.toLowerCase());
      if (idx === -1) idx = normText.indexOf(normQuery);
      if (idx === -1) return '';
      const ctx = 55;
      const start = Math.max(0, idx - ctx);
      const end = Math.min(text.length, idx + query.length + ctx);
      let snippet = text.slice(start, end).trim();
      if (start > 0) snippet = '[…] ' + snippet;
      if (end < text.length) snippet += ' […]';
      return snippet;
    }

    function historyExtractSearchText(rawContent) {
      var parts = [];
      var re = /"(?:baseWord|text|label|title|notes|comment|dbWord|sourceWord)"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
      var m;
      var totalLen = 0;
      while ((m = re.exec(rawContent)) !== null && totalLen < 50000) {
        if (m[1]) {
          var clean = m[1].replace(/\\n/g, ' ').replace(/\\r/g, ' ').replace(/\\"/g, '"').trim();
          if (clean) {
            parts.push(clean);
            totalLen += clean.length + 1;
          }
        }
      }
      return parts.join(' ').toLowerCase();
    }

    var historyContentSearchGen = 0;

    function historySetFilterText(value) {
      historyFilterText = (value || '').trim().toLowerCase();
      if (historyContentSearchTimer) clearTimeout(historyContentSearchTimer);
      if (!historyFilterText) { historyRenderList(); return; }
      historyContentSearchTimer = setTimeout(historyRunContentSearch, 300);
    }

    async function historyRunContentSearch() {
      historyContentSearchTimer = null;
      if (!historyFilterText) { historyRenderList(); return; }
      if (!(window.Desktop && Desktop.isElectron() && typeof Desktop.readByPath === 'function')) {
        historyRenderList(); return;
      }
      const currentGen = ++historyContentSearchGen;
      const toRead = historyEntries.filter(e => {
        const key = historyEntryKey(e);
        return key && !historyContentCache.has(key);
      });
      if (toRead.length > 0) {
        historySetStatus('Searching content… (0/' + toRead.length + ')');
        let done = 0;
        const BATCH = 8;
        for (let i = 0; i < toRead.length; i += BATCH) {
          if (historyContentSearchGen !== currentGen) return;
          const batch = toRead.slice(i, i + BATCH);
          await Promise.all(batch.map(async entry => {
            const key = historyEntryKey(entry);
            const rel = historyEntryRelativePath(entry);
            const isArchive = rel && (rel.endsWith('.cstz') || rel.endsWith('.zip'));
            try {
              if (isArchive) {
                if (entry.searchText) {
                  historyContentCache.set(key, entry.searchText);
                } else if (typeof Desktop.inspectBoardArchive === 'function') {
                  const inspectRes = await Desktop.inspectBoardArchive(entry.target, rel);
                  const st = (inspectRes && (inspectRes.searchText || (inspectRes.manifest && inspectRes.manifest.searchText))) || '';
                  entry.searchText = st;
                  historyContentCache.set(key, st);
                } else {
                  historyContentCache.set(key, '');
                }
              } else {
                const result = await Desktop.readByPath(entry.target, entry.relativePath);
                historyContentCache.set(key, historyExtractSearchText(result && result.content ? result.content : ''));
              }
            } catch (e) {
              historyContentCache.set(key, '');
            }
          }));
          if (historyContentSearchGen !== currentGen) return;
          done = Math.min(i + BATCH, toRead.length);
          if (historyFilterText) historySetStatus('Searching content… (' + done + '/' + toRead.length + ')');
          // Yield to event loop to keep UI thread fluid at 60fps
          await new Promise(r => setTimeout(r, 0));
        }
      }
      if (historyContentSearchGen === currentGen) {
        historyRenderList();
      }
    }

    function historyClearFilters() {
      historyFilterDateFrom = '';
      historyFilterDateTo = '';
      historyFilterClass = '';
      historyFilterText = '';
      if (historyContentSearchTimer) { clearTimeout(historyContentSearchTimer); historyContentSearchTimer = null; }
      const fromEl = document.getElementById('history-filter-date-from');
      const toEl = document.getElementById('history-filter-date-to');
      const classEl = document.getElementById('history-filter-class');
      const textEl = document.getElementById('history-filter-text');
      if (fromEl) fromEl.value = '';
      if (toEl) toEl.value = '';
      if (classEl) classEl.value = '';
      if (textEl) textEl.value = '';
      historyRenderList();
    }

    function historyRenderFilters() {
      const classEl = document.getElementById('history-filter-class');
      if (!classEl) return;
      // Collect unique class groups from non-archived entries
      const groups = new Map();
      historyEntries.forEach(entry => {
        if (!entry || entry.source === 'archived') return;
        const key = entry.classGroup || '';
        const label = entry.classLabel || '';
        if (!groups.has(key)) groups.set(key, label || key || '(No class)');
      });
      // Rebuild options preserving current selection
      const current = historyFilterClass;
      classEl.innerHTML = '<option value="">All classes</option>';
      Array.from(groups.entries())
        .sort((a, b) => a[1].localeCompare(b[1], undefined, { sensitivity: 'base' }))
        .forEach(([key, label]) => {
          const opt = document.createElement('option');
          opt.value = key;
          opt.textContent = label;
          opt.selected = key === current;
          classEl.appendChild(opt);
        });
    }

    async function historyExecuteArchiveMove(entry, mode) {
      if (!entry || !entry.target) throw new Error('Invalid history entry.');
      const rel = historyEntryRelativePath(entry);
      if (!rel) throw new Error('Archive path could not be resolved.');

      if (mode === 'archive') {
        if (rel.startsWith('archived/')) return;
        if (entry.target === 'mindmaps') {
          const parts = rel.split('/').filter(Boolean);
          const baseName = boardStripJsonExt(entry.filename || (parts.length ? parts[parts.length - 1] : ''));

          if (parts.length === 2) {
            const folderName = parts[0];
            const res = await Desktop.renameByPath('mindmaps', folderName, 'archived/' + folderName);
            if (!res || !res.ok) throw new Error((res && res.error) ? res.error : 'Could not archive session folder.');

            const rootFile = baseName + '.js';
            try {
              const stat = await Desktop.statByPath('mindmaps', rootFile);
              if (stat && stat.ok && stat.exists && stat.isFile) {
                await Desktop.renameByPath('mindmaps', rootFile, 'archived/' + rootFile);
              }
            } catch (_) { }
          } else {
            const res = await Desktop.renameByPath('mindmaps', rel, 'archived/' + rel);
            if (!res || !res.ok) throw new Error((res && res.error) ? res.error : 'Could not archive file.');

            if (baseName) {
              try {
                const stat = await Desktop.statByPath('mindmaps', baseName);
                if (stat && stat.ok && stat.exists && stat.isDirectory) {
                  await Desktop.renameByPath('mindmaps', baseName, 'archived/' + baseName);
                }
              } catch (_) { }
            }
          }
        } else {
          const res = await Desktop.renameByPath(entry.target, rel, 'archived/' + rel);
          if (!res || !res.ok) throw new Error((res && res.error) ? res.error : 'Could not archive file.');
        }
      } else if (mode === 'unarchive') {
        if (!rel.startsWith('archived/')) return;
        const unarchivedRel = rel.slice('archived/'.length);

        if (entry.target === 'mindmaps') {
          const parts = rel.split('/').filter(Boolean);
          const baseName = boardStripJsonExt(entry.filename || (parts.length ? parts[parts.length - 1] : ''));

          if (parts.length === 3 && parts[0] === 'archived') {
            const folderName = parts[1];
            const res = await Desktop.renameByPath('mindmaps', 'archived/' + folderName, folderName);
            if (!res || !res.ok) throw new Error((res && res.error) ? res.error : 'Could not unarchive session folder.');

            const rootFile = 'archived/' + baseName + '.js';
            try {
              const stat = await Desktop.statByPath('mindmaps', rootFile);
              if (stat && stat.ok && stat.exists && stat.isFile) {
                await Desktop.renameByPath('mindmaps', rootFile, baseName + '.js');
              }
            } catch (_) { }
          } else {
            const res = await Desktop.renameByPath('mindmaps', rel, unarchivedRel);
            if (!res || !res.ok) throw new Error((res && res.error) ? res.error : 'Could not unarchive file.');

            if (baseName) {
              try {
                const stat = await Desktop.statByPath('mindmaps', 'archived/' + baseName);
                if (stat && stat.ok && stat.exists && stat.isDirectory) {
                  await Desktop.renameByPath('mindmaps', 'archived/' + baseName, baseName);
                }
              } catch (_) { }
            }
          }
        } else {
          const res = await Desktop.renameByPath(entry.target, rel, unarchivedRel);
          if (!res || !res.ok) throw new Error((res && res.error) ? res.error : 'Could not unarchive file.');
        }
      }
    }

    async function historyArchiveEntry(entry) {
      if (!entry || !entry.target) return;
      if (!(window.Desktop && Desktop.isElectron() && typeof Desktop.renameByPath === 'function')) {
        mdbToast(' Archiving requires the Electron desktop app.');
        return;
      }
      try {
        await historyExecuteArchiveMove(entry, 'archive');
        mdbToast(' Archived.');
        historyUpdateArchiveState(entry, 'archive');
      } catch (error) {
        mdbToast(' Could not archive: ' + (error && error.message ? error.message : String(error)));
      }
    }

    async function historyUnarchiveEntry(entry) {
      if (!entry || !entry.target) return;
      if (!(window.Desktop && Desktop.isElectron() && typeof Desktop.renameByPath === 'function')) {
        mdbToast(' Unarchiving requires the Electron desktop app.');
        return;
      }
      try {
        await historyExecuteArchiveMove(entry, 'unarchive');
        mdbToast(' Unarchived.');
        historyUpdateArchiveState(entry, 'unarchive');
      } catch (error) {
        mdbToast(' Could not unarchive: ' + (error && error.message ? error.message : String(error)));
      }
    }

    async function historyArchiveSelected() {
      if (!(window.Desktop && Desktop.isElectron() && typeof Desktop.renameByPath === 'function')) {
        mdbToast(' Archiving requires the Electron desktop app.');
        return;
      }
      const toArchive = historyGetSortedEntries().filter(e => historySelectedKeys.has(historyEntryKey(e)));
      if (!toArchive.length) { mdbToast('No files selected.'); return; }
      let done = 0; let failed = 0;
      const succeeded = [];
      for (const entry of toArchive) {
        try {
          await historyExecuteArchiveMove(entry, 'archive');
          done++;
          succeeded.push(entry);
        } catch (e) {
          console.warn('Archive failed for entry:', entry, e);
          failed++;
        }
      }
      mdbToast(failed ? ' Archived ' + done + ', ' + failed + ' failed.' : ' Archived ' + done + ' file(s).');
      if (succeeded.length) {
        historyUpdateArchiveState(succeeded, 'archive');
      }
    }

    async function historyUnarchiveSelected() {
      if (!(window.Desktop && Desktop.isElectron() && typeof Desktop.renameByPath === 'function')) {
        mdbToast(' Unarchiving requires the Electron desktop app.');
        return;
      }
      const toUnarchive = historyGetSortedEntries().filter(e => historySelectedKeys.has(historyEntryKey(e)));
      if (!toUnarchive.length) { mdbToast('No files selected.'); return; }
      let done = 0; let failed = 0;
      const succeeded = [];
      for (const entry of toUnarchive) {
        try {
          await historyExecuteArchiveMove(entry, 'unarchive');
          done++;
          succeeded.push(entry);
        } catch (e) {
          console.warn('Unarchive failed for entry:', entry, e);
          failed++;
        }
      }
      mdbToast(failed ? ' Unarchived ' + done + ', ' + failed + ' failed.' : ' Unarchived ' + done + ' file(s).');
      if (succeeded.length) {
        historyUpdateArchiveState(succeeded, 'unarchive');
      }
    }

    async function historyZipSingleEntry(entry) {
      if (!entry) return;
      await historyZipArchivedEntries([entry]);
    }

    async function historyZipSelected() {
      const toZip = historyGetSortedEntries().filter(e => e && e.source === 'archived' && historySelectedKeys.has(historyEntryKey(e)));
      if (!toZip.length) {
        mdbToast('No archived files selected.');
        return;
      }
      await historyZipArchivedEntries(toZip);
    }

    async function historyZipArchivedEntries(entries) {
      if (!Array.isArray(entries) || !entries.length) return;
      if (!(window.Desktop && Desktop.isElectron() && typeof Desktop.zipAndDeleteArchived === 'function')) {
        mdbToast(' Zipping archived files requires the Electron desktop app.');
        return;
      }

      let defaultZipName = '';
      if (entries.length === 1) {
        const base = entries[0].baseName || boardStripJsonExt(entries[0].filename) || 'archive';
        defaultZipName = base + '.zip';
      } else {
        const dateStr = new Date().toISOString().slice(0, 10);
        defaultZipName = 'archived_sessions_' + dateStr + '.zip';
      }

      const promptMsg = (typeof i18n !== 'undefined' && i18n.t)
        ? i18n.t('historyZipPrompt')
        : 'Enter name for the ZIP archive (files will be zipped and originals deleted):';

      let requestedName = defaultZipName;
      if (typeof window.showPrompt === 'function') {
        const entered = await window.showPrompt(promptMsg, defaultZipName);
        if (entered === null || entered === undefined) return;
        requestedName = String(entered).trim();
      }

      if (!requestedName) requestedName = defaultZipName;
      if (!requestedName.toLowerCase().endsWith('.zip')) {
        requestedName += '.zip';
      }

      const target = entries[0].target || 'mindmaps';
      const items = entries.map(e => ({
        target: e.target || target,
        filename: e.filename,
        relativePath: historyEntryRelativePath(e)
      }));

      try {
        const res = await Desktop.zipAndDeleteArchived(target, items, requestedName, 'archived');
        if (!res || !res.ok) {
          throw new Error(res && res.error ? res.error : 'Zip creation failed.');
        }

        const count = res.deletedCount || res.count || entries.length;
        mdbToast(' Created ' + res.zipFilename + ' and deleted ' + count + ' original file(s).');
        historySelectedKeys.clear();
        historyRecordZipped(entries, res.zipFilename || requestedName, 'archived/' + (res.zipFilename || requestedName), target);
      } catch (error) {
        mdbToast(' Could not zip files: ' + (error && error.message ? error.message : String(error)));
      }
    }

    function historyInit() {
      historyRenderViewTabs();
      historyRenderList();

      if (!_historyAutoLoadTimer && !historyHasLoaded) {
        _historyAutoLoadTimer = setTimeout(() => {
          _historyAutoLoadTimer = null;
          if (!historyHasLoaded && !historyLoading && typeof historyRefreshList === 'function') {
            historyRefreshList();
          }
        }, 1200);
      }
    }

    async function historySetViewTab(tab) {
      const next = tab === 'archived' ? 'archived' : 'manual';
      historyViewTab = next;
      historyRenderViewTabs();
      if (next === 'archived' && !historyArchivedLoaded && !historyArchivedLoading) {
        await historyLoadArchivedFiles();
      } else {
        historyRenderList();
      }
    }

    function historyRenderViewTabs() {
      const manualBtn = document.getElementById('history-tab-manual');
      const archivedBtn = document.getElementById('history-tab-archived');
      if (manualBtn) manualBtn.classList.toggle('btn-grey', historyViewTab !== 'manual');
      if (archivedBtn) archivedBtn.classList.toggle('btn-grey', historyViewTab !== 'archived');
      const filterBar = document.getElementById('history-filter-bar');
      if (filterBar) filterBar.style.display = historyViewTab === 'archived' ? 'none' : '';
    }

    function historySectionFromTarget(target) {
      if (target === 'mindmaps') return 'constellation';
      if (target === 'notes') return 'notes';
      return 'textanalysis';
    }

    function historySectionLabel(section) {
      if (section === 'constellation') return 'Constellation';
      if (section === 'notes') return 'Notes';
      return 'Textual Analysis';
    }

    function historyDateKeyFromTimestamp(ts) {
      const d = new Date(Number(ts) || Date.now());
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return y + '-' + m + '-' + day;
    }

    function historyExtractDateKey(baseName, fallbackTs) {
      const m = String(baseName || '').match(/(20\d{2})[-_](\d{2})[-_](\d{2})/);
      if (m) {
        return m[1] + '-' + m[2] + '-' + m[3];
      }
      return historyDateKeyFromTimestamp(fallbackTs);
    }

    function historyNormalizeForCompare(value) {
      return sanitizeFilenamePart(value).toLowerCase();
    }

    function historyInferClassGroup(baseName) {
      const name = String(baseName || '').trim();
      if (!name) return '';
      const nameLower = name.toLowerCase();
      const noneSafe = historyNormalizeForCompare('No class prefix');
      if (nameLower === noneSafe || nameLower.startsWith(noneSafe + '_') || nameLower.startsWith(noneSafe + ' - ')) {
        return '';
      }

      const meta = (typeof CLASS_GROUPS_META !== 'undefined' && CLASS_GROUPS_META)
        ? CLASS_GROUPS_META
        : (typeof CLASS_GROUPS_DATA !== 'undefined' && CLASS_GROUPS_DATA && CLASS_GROUPS_DATA.classGroupsMeta)
          ? CLASS_GROUPS_DATA.classGroupsMeta
          : (typeof CLASS_GROUPS !== 'undefined' && CLASS_GROUPS ? CLASS_GROUPS : null);

      if (meta) {
        const groupCandidates = Object.keys(meta).map(key => {
          const m = meta[key];
          const dispName = (m && m.name) ? m.name : (typeof _cgDisplayName === 'function' ? _cgDisplayName(key) : key);
          return {
            key,
            dispName: String(dispName || ''),
            dispLower: String(dispName || '').toLowerCase(),
            safe: historyNormalizeForCompare(dispName || key)
          };
        }).filter(item => !!item.dispLower)
          .sort((a, b) => b.dispLower.length - a.dispLower.length);

        // Check hyphen-separated slot filename tokens: e.g. "2026-08-21 - 5B - 08-30 - Topic"
        const parts = name.split(/\s*-\s*/);
        for (const part of parts) {
          const partLower = part.trim().toLowerCase();
          for (const item of groupCandidates) {
            if (partLower === item.dispLower || partLower === item.key.toLowerCase()) {
              return item.key;
            }
          }
        }

        // Check prefix matches (e.g. "5B_Topic", "5B - Topic")
        for (const item of groupCandidates) {
          if (nameLower === item.safe || nameLower.startsWith(item.safe + '_') || nameLower.startsWith(item.dispLower + ' - ') || nameLower.startsWith(item.dispLower + '_')) {
            return item.key;
          }
        }
      }

      const autosaveMatch = name.match(/^(.*)_-_.*_Autosave$/i) || name.match(/^(.*)\s+-\s+.*Autosave$/i);
      if (autosaveMatch && autosaveMatch[1]) {
        const autosaveGroup = autosaveMatch[1].replace(/_/g, ' ').trim();
        if (!autosaveGroup || autosaveGroup.toLowerCase() === 'no class prefix') {
          return '';
        }
        return autosaveGroup;
      }

      return '';
    }

    function historyBuildEntry(target, file) {
      const filename = String((file && file.filename) || '');
      const relativePath = String((file && (file.relativePath || file.filename)) || filename).replace(/\\/g, '/');
      const baseName = boardStripJsonExt(filename);
      const fallbackMs = Date.now();
      const modifiedAt = Number(file && (file.savedAt || file.updatedAt || file.mtimeMs || file.ctimeMs || file.birthtimeMs)) || fallbackMs;
      const fsCreatedAt = Number(file && (file.birthtimeMs || file.ctimeMs)) || 0;
      const metaCreatedAt = Number(file && (file.createdAt || file._createdAt))
        || (file && file.dateCreated ? Date.parse(String(file.dateCreated).replace(/_\d+$/, '')) : 0)
        || 0;
      let createdAt = metaCreatedAt || fsCreatedAt;
      if (createdAt && modifiedAt && createdAt === modifiedAt && fsCreatedAt && fsCreatedAt !== modifiedAt) {
        createdAt = fsCreatedAt;
      }
      const cached = boardHistoryMetaCache[relativePath];
      let classGroup = (file && file.classGroup) || (cached && cached.classGroup) || historyInferClassGroup(baseName);
      let plannerEntryIds = _boardExtractPlannerIdsFromObj(file || {});
      if (!plannerEntryIds.length && cached) plannerEntryIds = _boardExtractPlannerIdsFromObj(cached);
      let plannerEntryId = plannerEntryIds[0] || '';
      let competences = (file && file.competences) || (cached && cached.competences) || (file && file.data && file.data.competences) || [];
      if (!classGroup && plannerEntryIds.length && window.PLANNER_ENTRIES_BY_CLASS) {
        const byClass = window.PLANNER_ENTRIES_BY_CLASS || {};
        for (const cid of Object.keys(byClass)) {
          const arr = Array.isArray(byClass[cid]) ? byClass[cid] : [];
          if (arr.some(e => plannerEntryIds.includes(e.id))) {
            classGroup = cid;
            break;
          }
        }
      }
      const isArchived = relativePath.startsWith('archived/');
      const source = isArchived ? 'archived'
        : ((file && file.source === 'autosave') || /autosave/i.test(baseName))
          ? 'autosave'
          : 'manual-save';
      const entry = {
        target,
        section: historySectionFromTarget(target),
        source,
        filename,
        relativePath,
        baseName,
        classGroup,
        plannerEntryIds,
        plannerEntryId,
        competences: Array.isArray(competences) ? competences : [],
        classLabel: getClassGroupLabel(classGroup),
        dateKey: historyExtractDateKey(baseName, createdAt || modifiedAt),
        createdAt,
        modifiedAt,
        size: Number(file && file.size) || 0
      };
      if (classGroup) entry._enrichAttempted = true;
      return entry;
    }

    function historyFindEntryIndex(target, relOrFilename) {
      if (!relOrFilename) return -1;
      target = target || 'mindmaps';
      const normRel = historyNormalizeRelativePath(relOrFilename);
      const normBase = boardStripJsonExt(relOrFilename).toLowerCase();
      const normFile = String(relOrFilename || '').replace(/\\/g, '/').split('/').pop().toLowerCase();
      return historyEntries.findIndex(e => {
        if (!e || e.target !== target) return false;
        const eRel = historyNormalizeRelativePath(historyEntryRelativePath(e));
        if (eRel === normRel) return true;
        const eFile = String(e.filename || '').toLowerCase();
        if (eFile === normFile) return true;
        const eBase = String(e.baseName || '').toLowerCase();
        if (eBase === normBase) return true;
        return false;
      });
    }

    function historyUpsertEntry(target, filename, relativePath, sessionData, options = {}) {
      if (!filename) return;
      target = target || 'mindmaps';
      const rel = String(relativePath || filename).replace(/\\/g, '/');
      const baseName = boardStripJsonExt(filename);
      const existingIdx = historyFindEntryIndex(target, rel);

      const now = Date.now();
      let classGroup = (sessionData && (sessionData._classGroup || sessionData.classGroup)) || historyInferClassGroup(baseName);
      let plannerEntryIds = _boardExtractPlannerIdsFromObj(sessionData || {});
      let plannerEntryId = plannerEntryIds[0] || '';
      if (!classGroup && plannerEntryIds.length && window.PLANNER_ENTRIES_BY_CLASS) {
        const byClass = window.PLANNER_ENTRIES_BY_CLASS || {};
        for (const cid of Object.keys(byClass)) {
          const arr = Array.isArray(byClass[cid]) ? byClass[cid] : [];
          if (arr.some(e => plannerEntryIds.includes(e.id))) {
            classGroup = cid;
            break;
          }
        }
      }
      const isArchived = rel.startsWith('archived/');
      const source = isArchived ? 'archived' : (options.isAutosave ? 'autosave' : 'manual-save');
      const createdAt = (sessionData && Number(sessionData._createdAt || sessionData.createdAt)) || now;

      const entryData = {
        target,
        section: historySectionFromTarget(target),
        source,
        filename,
        relativePath: rel,
        baseName,
        classGroup,
        plannerEntryIds,
        plannerEntryId,
        competences: (sessionData && (sessionData.competences || sessionData.competenceTags)) || (Array.isArray(_conCurrentCompetences) ? _conCurrentCompetences.slice() : []),
        classLabel: getClassGroupLabel(classGroup),
        dateKey: historyExtractDateKey(baseName, createdAt),
        createdAt,
        modifiedAt: now,
        size: Number(options.size) || 0
      };

      if (existingIdx !== -1) {
        const existing = historyEntries[existingIdx];
        entryData.createdAt = existing.createdAt || entryData.createdAt;
        entryData.size = (options.size !== undefined && options.size !== null && Number(options.size) > 0) ? Number(options.size) : (existing.size || 0);
        historyEntries[existingIdx] = Object.assign(existing, entryData);
        const key = historyEntryKey(existing);
        if (key) historyContentCache.delete(key);
      } else {
        historyEntries.unshift(entryData);
      }

      if (rel && (classGroup || plannerEntryIds.length || (entryData.competences && entryData.competences.length))) {
        const lessonId = (sessionData && (sessionData._lessonId || sessionData.lessonId)) || '';
        boardHistoryMetaCache[rel] = {
          classGroup: classGroup || '',
          plannerEntryIds: plannerEntryIds,
          plannerEntryId: plannerEntryId || '',
          lessonId: lessonId || '',
          competences: Array.isArray(entryData.competences) ? entryData.competences : [],
          createdAt: entryData.createdAt || 0,
          modifiedAt: now
        };
        historySaveMetaCache();

        if (typeof LinksService !== 'undefined' && typeof LinksService.addLink === 'function') {
          const bUrn = LinksService.makeUrn('board', rel);
          if (plannerEntryIds.length) {
            plannerEntryIds.forEach(pid => {
              LinksService.addLink(bUrn, LinksService.makeUrn('planner', pid), {
                relation: 'planner_slot',
                sourceMeta: { title: baseName, relativePath: rel, target },
                targetMeta: { classId: classGroup || '' }
              }).catch(() => {});
            });
          }
          if (classGroup) {
            LinksService.addLink(bUrn, LinksService.makeUrn('class', classGroup), {
              relation: 'class_session',
              sourceMeta: { title: baseName, relativePath: rel, target }
            }).catch(() => {});
          }
          if (lessonId) {
            LinksService.addLink(bUrn, LinksService.makeUrn('lesson', lessonId), {
              relation: 'lesson_plan',
              sourceMeta: { title: baseName, relativePath: rel, target }
            }).catch(() => {});
          }
        }
      }

      _historyNeedsRender = true;
      const historyOverlay = document.getElementById('history-modal-overlay');
      const historyOpen = !!(historyOverlay && historyOverlay.style.display !== 'none' && historyOverlay.classList.contains('active'));
      if (historyOpen) {
        if (typeof window.requestIdleCallback === 'function') {
          window.requestIdleCallback(() => {
            if (_historyNeedsRender) {
              _historyNeedsRender = false;
              historyRenderList();
            }
          });
        } else {
          setTimeout(() => {
            if (_historyNeedsRender) {
              _historyNeedsRender = false;
              historyRenderList();
            }
          }, 50);
        }
      }
    }

    function historyRemoveEntry(target, relOrFilename) {
      const idx = historyFindEntryIndex(target, relOrFilename);
      if (idx !== -1) {
        const entry = historyEntries[idx];
        const key = historyEntryKey(entry);
        if (key) {
          historySelectedKeys.delete(key);
          historyContentCache.delete(key);
        }
        const rel = historyEntryRelativePath(entry);
        if (rel && boardHistoryMetaCache[rel]) {
          delete boardHistoryMetaCache[rel];
          historySaveMetaCache();
        }
        historyEntries.splice(idx, 1);
        historyRenderList();
      }
    }

    function historyRemoveEntries(entries) {
      if (!Array.isArray(entries) || !entries.length) return;
      const toRemoveKeys = new Set(entries.map(e => historyEntryKey(e)).filter(Boolean));
      historyEntries = historyEntries.filter(e => {
        const k = historyEntryKey(e);
        if (k && toRemoveKeys.has(k)) {
          historySelectedKeys.delete(k);
          historyContentCache.delete(k);
          return false;
        }
        return true;
      });
      historyRenderList();
    }

    function historyUpdateRenamedEntry(target, oldRelOrFilename, newFilename, newRelativePath) {
      const idx = historyFindEntryIndex(target, oldRelOrFilename);
      if (idx === -1) return;
      const entry = historyEntries[idx];
      const oldKey = historyEntryKey(entry);
      if (oldKey) {
        historySelectedKeys.delete(oldKey);
        historyContentCache.delete(oldKey);
      }
      const rel = (newRelativePath || newFilename).replace(/\\/g, '/');
      entry.filename = newFilename;
      entry.relativePath = rel;
      entry.baseName = boardStripJsonExt(newFilename);
      entry.classGroup = historyInferClassGroup(entry.baseName) || entry.classGroup;
      entry.classLabel = getClassGroupLabel(entry.classGroup);
      entry.dateKey = historyExtractDateKey(entry.baseName, entry.createdAt || entry.modifiedAt);
      entry.modifiedAt = Date.now();
      historyRenderList();
    }

    function historyUpdateArchiveState(entries, mode) {
      if (!Array.isArray(entries)) entries = [entries];
      entries.forEach(entry => {
        if (!entry) return;
        const oldKey = historyEntryKey(entry);
        if (oldKey) {
          historySelectedKeys.delete(oldKey);
          historyContentCache.delete(oldKey);
        }
        const rel = historyEntryRelativePath(entry);
        if (mode === 'archive') {
          if (!rel.startsWith('archived/')) {
            entry.relativePath = 'archived/' + rel;
            entry.source = 'archived';
          }
        } else if (mode === 'unarchive') {
          if (rel.startsWith('archived/')) {
            entry.relativePath = rel.slice('archived/'.length);
            entry.source = 'manual-save';
          }
        }
      });
      historyRenderList();
    }

    function historyRecordZipped(deletedEntries, zipFilename, zipRelativePath, target) {
      historyRemoveEntries(deletedEntries);
      target = target || 'mindmaps';
      const rel = (zipRelativePath || ('archived/' + zipFilename)).replace(/\\/g, '/');
      const baseName = boardStripJsonExt(zipFilename);
      const now = Date.now();
      historyEntries.unshift({
        target,
        section: historySectionFromTarget(target),
        source: 'archived',
        filename: zipFilename,
        relativePath: rel,
        baseName,
        classGroup: '',
        plannerEntryId: '',
        classLabel: '',
        dateKey: historyExtractDateKey(baseName, now),
        createdAt: now,
        modifiedAt: now,
        size: 0
      });
      historyRenderList();
    }

    function historySetStatus(text) {
      const status = document.getElementById('history-status');
      if (!status) return;
      const textStr = String(text || '');
      if (historyLoading || historyEnriching) {
        status.innerHTML = '<span class="history-hourglass-spinner">⏳</span>' + boardEscapeHtml(textStr);
      } else {
        status.textContent = textStr;
      }
      historyUpdateSpinnerUi();
    }

    function historyFormatSize(size) {
      const bytes = Number(size) || 0;
      if (bytes < 1024) return bytes + ' B';
      if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
      return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    }

    function historyCompareText(a, b) {
      return String(a || '').localeCompare(String(b || ''), undefined, { sensitivity: 'base' });
    }

    function historyGetSortedEntries() {
      const q = historyFilterText;
      const entries = historyEntries.filter(entry => {
        if (!entry) return false;
        if (q) {
          // Text search: include all sources (including archived), filter by filename, extension, relative path, class label, or cached content
          const normQ = historyNormalizeText(q);
          const fn = (entry.filename || '').toLowerCase();
          if (fn.indexOf(q) !== -1 || historyNormalizeText(fn).indexOf(normQ) !== -1) return true;
          const base = (entry.baseName || '').toLowerCase();
          if (base.indexOf(q) !== -1 || historyNormalizeText(base).indexOf(normQ) !== -1) return true;
          const rel = (entry.relativePath || '').toLowerCase();
          if (rel.indexOf(q) !== -1 || historyNormalizeText(rel).indexOf(normQ) !== -1) return true;
          const classLbl = (entry.classLabel || '').toLowerCase();
          if (classLbl.indexOf(q) !== -1 || historyNormalizeText(classLbl).indexOf(normQ) !== -1) return true;
          const key = historyEntryKey(entry);
          if (key && historyContentCache.has(key)) {
            const content = historyContentCache.get(key) || '';
            if (content.indexOf(q) !== -1 || historyNormalizeText(content).indexOf(normQ) !== -1) return true;
          }
          return false;
        }
        if (historyViewTab === 'archived') return entry.source === 'archived';
        if (entry.source === 'archived') return false;
        if (historyFilterDateFrom && entry.dateKey < historyFilterDateFrom) return false;
        if (historyFilterDateTo && entry.dateKey > historyFilterDateTo) return false;
        if (historyFilterClass && entry.classGroup !== historyFilterClass) return false;
        return true;
      });
      const dir = historySortDir === 'asc' ? 1 : -1;
      entries.sort((a, b) => {
        let cmp = 0;
        if (historySortKey === 'name') {
          cmp = historyCompareText(a.baseName || a.filename, b.baseName || b.filename);
        } else if (historySortKey === 'classGroup') {
          cmp = historyCompareText(a.classLabel, b.classLabel);
        } else if (historySortKey === 'date') {
          cmp = (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0);
        } else if (historySortKey === 'size') {
          cmp = (Number(a.size) || 0) - (Number(b.size) || 0);
        } else {
          cmp = (Number(a.modifiedAt) || 0) - (Number(b.modifiedAt) || 0);
        }

        if (cmp === 0) {
          cmp = historyCompareText(a.baseName || a.filename, b.baseName || b.filename);
        }
        return cmp * dir;
      });
      return entries;
    }

    function historyRenderSortIndicators() {
      ['name', 'classGroup', 'date', 'modified', 'size'].forEach(key => {
        const el = document.getElementById('history-sort-' + key);
        if (!el) return;
        el.textContent = key === historySortKey ? (historySortDir === 'asc' ? '↑' : '↓') : '';
      });
    }

    function historySetSort(key) {
      if (historySortKey === key) {
        historySortDir = historySortDir === 'asc' ? 'desc' : 'asc';
      } else {
        historySortKey = key;
        historySortDir = key === 'name' || key === 'classGroup' ? 'asc' : 'desc';
      }
      historyRenderList();
    }

    function historyDisplayBaseName(entry) {
      const base = String(entry.baseName || entry.filename || '');
      const cg = entry.classGroup || '';
      if (!cg) return base;
      const safePrefix = sanitizeFilenamePart(cg) + '_';
      if (base.toLowerCase().startsWith(safePrefix.toLowerCase())) {
        return base.slice(safePrefix.length) || base;
      }
      return base;
    }

    function historyRenderList() {
      const list = document.getElementById('history-list');
      if (!list) return;
      historyRenderViewTabs();
      historyRenderFilters();

      if (!(window.Desktop && Desktop.isElectron())) {
        historySetStatus('History browsing is available in the Electron desktop app.');
        list.innerHTML = '<div class="history-empty">Open this board in Electron to browse files in the mindmaps and textual analyses folders.</div>';
        return;
      }

      if (historyLoading) {
        historySetStatus('Loading saved files...');
        list.innerHTML = '<tr><td class="history-empty" colspan="7">Loading...</td></tr>';
        historyRenderSortIndicators();
        return;
      }

      const entries = historyGetSortedEntries();
      const allArchived = historyEntries.filter(entry => entry && entry.source === 'archived').length;
      const allManual = historyEntries.length - allArchived;
      if (historyFilterText) {
        historySetStatus(
          entries.length + ' result' + (entries.length === 1 ? '' : 's') + ' for "' + historyFilterText + '" (all files searched, including archived)'
        );
      } else {
        const currentLabel = historyViewTab === 'archived' ? 'archived' : 'saved files';
        historySetStatus(
          entries.length + ' ' + currentLabel + ' shown · '
          + allManual + ' active · '
          + allArchived + ' archived'
        );
      }
      historyRenderSortIndicators();

      list.innerHTML = '';
      if (!entries.length) {
        const emptyText = historyFilterText
          ? 'No files match "' + historyFilterText + '". Content search is loading — try again in a moment if results seem incomplete.'
          : historyViewTab === 'archived'
            ? 'No archived files. Use the Archive button on a file to move it here.'
            : 'No saved files found.';
        list.innerHTML = '<tr><td class="history-empty" colspan="7">' + emptyText + '</td></tr>';
        historyUpdateSelectionUI();
        return;
      }

      const frag = document.createDocumentFragment();
      entries.forEach(entry => {
        const row = document.createElement('tr');
        const key = historyEntryKey(entry);

        const checkTd = document.createElement('td');
        checkTd.className = 'history-row-check';
        const chk = document.createElement('input');
        chk.type = 'checkbox';
        chk.checked = !!(key && historySelectedKeys.has(key));
        chk.onchange = () => historyToggleSelect(key, chk.checked);
        checkTd.appendChild(chk);

        const nameTd = document.createElement('td');
        nameTd.className = 'history-row-name history-row-name-clickable';
        nameTd.textContent = historyDisplayBaseName(entry);
        nameTd.onclick = () => historyLoadSavedFile(entry);
        if (historyFilterText) {
          const cacheKey = historyEntryKey(entry);
          const cached = historyContentCache.get(cacheKey);
          if (cached) {
            const snippet = historyGetSnippet(cached, historyFilterText);
            if (snippet) {
              const snEl = document.createElement('div');
              snEl.style.cssText = 'font-size:0.73rem;color:#555;font-style:italic;margin-top:3px;white-space:normal;max-width:400px;';
              snEl.textContent = snippet;
              nameTd.appendChild(snEl);
            }
          }
        }

        const classTd = document.createElement('td');
        classTd.className = 'history-row-class';
        classTd.textContent = entry.classLabel;

        const dateTd = document.createElement('td');
        dateTd.className = 'history-row-date';
        dateTd.textContent = entry.createdAt ? boardFormatWhen(entry.createdAt) : 'Unknown';

        const modifiedTd = document.createElement('td');
        modifiedTd.className = 'history-row-date';
        modifiedTd.textContent = boardFormatWhen(entry.modifiedAt);

        const sizeTd = document.createElement('td');
        sizeTd.className = 'history-row-size';
        sizeTd.textContent = historyFormatSize(entry.size);

        const actionTd = document.createElement('td');
        actionTd.className = 'history-row-actions';

        const actionsWrap = document.createElement('div');
        actionsWrap.className = 'history-actions-wrap';

        const actionsBtn = document.createElement('button');
        actionsBtn.className = 'action-btn btn-grey';
        actionsBtn.textContent = 'Actions ▾';

        function openActionsMenu(ev) {
          if (ev) ev.stopPropagation();
          const isOpen = menu.classList.contains('open');
          document.querySelectorAll('.history-actions-menu.open').forEach(m => m.classList.remove('open'));
          if (!isOpen) {
            menu.classList.add('open');
            setTimeout(() => document.addEventListener('click', function _close() {
              menu.classList.remove('open');
              document.removeEventListener('click', _close);
            }), 0);
          }
        }

        actionsBtn.onclick = openActionsMenu;

        row.addEventListener('contextmenu', (ev) => {
          ev.preventDefault();
          openActionsMenu(ev);
        });

        const menu = document.createElement('div');
        menu.className = 'history-actions-menu';

        function menuItem(label, action, danger, iconSvg) {
          const btn = document.createElement('button');
          if (iconSvg) {
            const img = document.createElement('img');
            img.src = iconSvg;
            img.className = 'btn-icon';
            img.alt = '';
            btn.appendChild(img);
            btn.appendChild(document.createTextNode(' ' + label));
          } else {
            btn.textContent = label;
          }
          if (danger) btn.className = 'danger';
          btn.onclick = (ev) => {
            if (ev) { ev.preventDefault(); ev.stopPropagation(); }
            menu.classList.remove('open');
            setTimeout(() => { action(); }, 0);
          };
          menu.appendChild(btn);
        }

        menuItem('Open', () => historyLoadSavedFile(entry), false, '../assets/icons/board.svg');
        menuItem('Open in New Window', () => boardOpenSessionInNewWindow({ type: 'file', entry }), false, '../assets/icons/external-link.svg');
        if (window.Desktop && Desktop.isElectron()) {
          menuItem('Show in Folder', () => {
            const rel = historyEntryRelativePath(entry);
            const folderPath = historyEntryIsNestedPath(entry) ? rel.split('/')[0] : rel;
            Desktop.showInFolder(entry.target, folderPath);
          }, false, '../assets/icons/file-manager.svg');
        }

        if (entry.source === 'archived') {
          menuItem('Unarchive', () => historyUnarchiveEntry(entry), false, '../assets/icons/unarchive.svg');
          menuItem(typeof i18n !== 'undefined' && i18n.t ? i18n.t('historyZipSingle') : 'Zip to Archive', () => historyZipSingleEntry(entry), false, '../assets/icons/zip.svg');
        } else {
          if (entry.target === 'mindmaps') {
            menuItem('Versions', () => conShowVersionHistory(entry), false, '../assets/icons/history.svg');
          }
          menuItem('Preview', () => historyPreviewEntry(entry), false, '../assets/icons/search.svg');
          menuItem('Rename', () => historyRenameEntry(entry), false, '../assets/icons/general-config.svg');
          menuItem('Duplicate', () => historyDuplicateEntry(entry), false, '../assets/icons/duplicate.svg');
          menuItem('Archive', () => historyArchiveEntry(entry), false, '../assets/icons/archive.svg');
        }

        const hr = document.createElement('hr');
        menu.appendChild(hr);
        menuItem('Delete', () => historyDeleteEntry(entry), true, '../assets/icons/delete.svg');

        actionsWrap.appendChild(actionsBtn);
        actionsWrap.appendChild(menu);
        actionTd.appendChild(actionsWrap);
        row.appendChild(checkTd);
        row.appendChild(nameTd);
        row.appendChild(classTd);
        row.appendChild(dateTd);
        row.appendChild(modifiedTd);
        row.appendChild(sizeTd);
        row.appendChild(actionTd);
        frag.appendChild(row);
      });
      list.appendChild(frag);
      historyUpdateSelectionUI();
    }

    let historyArchivedLoaded = false;
    let historyArchivedLoading = false;

    async function historyLoadArchivedFiles() {
      if (!(window.Desktop && Desktop.isElectron() && typeof Desktop.listByPath === 'function')) {
        historyArchivedLoaded = true;
        historyRenderList();
        return;
      }
      historyArchivedLoading = true;
      historySetStatus('Scanning archived files…');
      historyUpdateSpinnerUi();
      try {
        const res = await Desktop.listByPath('mindmaps', 'archived', {
          extensions: ['.js', '.json', '.cstz', '.zip'],
          recursive: true,
          excludeDirs: ['history', 'pics', 'sounds', 'videos', 'pdf', 'templates']
        });
        const files = Array.isArray(res && res.files) ? res.files : [];
        const filtered = files.filter(file => {
          const rel = String((file && (file.relativePath || file.filename)) || '').replace(/\\/g, '/');
          const parts = rel.split('/').filter(Boolean);
          const filename = String((file && file.filename) || (parts.length ? parts[parts.length - 1] : ''));
          if (!filename) return false;
          if (filename.toLowerCase().endsWith('.cstz') || filename.toLowerCase().endsWith('.zip')) return true;
          if (parts.length === 3 && parts[0] === 'archived') {
            return boardStripJsonExt(filename).toLowerCase() === parts[1].toLowerCase();
          }
          if (parts.length === 2 && parts[0] === 'archived') return true;
          if (parts.length === 1) return true;
          if (parts.length === 2) {
            return boardStripJsonExt(filename).toLowerCase() === parts[0].toLowerCase();
          }
          return false;
        });

        historyEntries = historyEntries.filter(e => e && e.source !== 'archived');
        const newArchivedEntries = filtered.map(file => {
          const rawRel = String((file && (file.relativePath || file.filename)) || '').replace(/\\/g, '/');
          const normRel = rawRel.startsWith('archived/') ? rawRel : ('archived/' + rawRel);
          return historyBuildEntry('mindmaps', Object.assign({}, file, { relativePath: normRel, source: 'archived' }));
        });

        historyEntries = historyEntries.concat(newArchivedEntries);
        historyArchivedLoaded = true;
      } catch (e) {
        console.warn('Could not scan archived files:', e);
      } finally {
        historyArchivedLoading = false;
        historyRenderList();
        setTimeout(() => { historyEnrichEntryClassGroups(); }, 60);
      }
    }

    async function historyRefreshList() {
      if (_historyAutoLoadTimer) {
        clearTimeout(_historyAutoLoadTimer);
        _historyAutoLoadTimer = null;
      }

      if (!(window.Desktop && Desktop.isElectron() && typeof Desktop.listFiles === 'function')) {
        historyEntries = [];
        historySelectedKeys.clear();
        historyRenderList();
        return;
      }

      historyContentCache.clear();
      historySelectedKeys.clear();
      historyLoading = true;
      historyRenderList();

      try {
        const mindmapsRes = (typeof Desktop.listByPath === 'function')
          ? await Desktop.listByPath('mindmaps', '.', {
              extensions: ['.js', '.json', '.cstz', '.zip'],
              recursive: true,
              excludeDirs: ['archived', 'history', 'pics', 'sounds', 'videos', 'pdf', 'templates']
            })
          : await Desktop.listFiles('mindmaps', { extensions: ['.js', '.json', '.cstz', '.zip'] });

        const mindmapsFiles = Array.isArray(mindmapsRes && mindmapsRes.files) ? mindmapsRes.files : [];

        const filteredMindmapsFiles = mindmapsFiles.filter(file => {
          const rel = String((file && (file.relativePath || file.filename)) || '').replace(/\\/g, '/');
          const parts = rel.split('/').filter(Boolean);
          const filename = String((file && file.filename) || (parts.length ? parts[parts.length - 1] : ''));
          if (!filename) return false;
          if (filename.toLowerCase().endsWith('.cstz') || filename.toLowerCase().endsWith('.zip')) return true;
          if (parts.length <= 1) return true;
          if (parts.length === 2) {
            const folder = parts[0];
            return boardStripJsonExt(filename).toLowerCase() === folder.toLowerCase();
          }
          return false;
        });

        const existingArchived = historyArchivedLoaded ? historyEntries.filter(e => e && e.source === 'archived') : [];
        const activeEntries = filteredMindmapsFiles.map(file => historyBuildEntry('mindmaps', file));
        historyEntries = activeEntries.concat(existingArchived);

        if (historyViewTab === 'archived' && !historyArchivedLoaded && !historyArchivedLoading) {
          setTimeout(() => { historyLoadArchivedFiles(); }, 0);
        }
      } catch (error) {
        historyEntries = [];
        historySetStatus('Could not load history files.');
        const list = document.getElementById('history-list');
        if (list) {
          list.innerHTML = '<tr><td class="history-empty" colspan="7">Failed to read saved files: '
            + boardEscapeHtml(error && error.message ? error.message : String(error))
            + '</td></tr>';
        }
      } finally {
        historyLoading = false;
        historyHasLoaded = true;
        historyRenderList();
        setTimeout(() => { historyEnrichEntryClassGroups(); }, 60);
      }
    }

    async function historyEnrichEntryClassGroups() {
      if (!(window.Desktop && Desktop.isElectron())) return;
      const toEnrich = historyEntries.filter(e => !e.classGroup && !e._enrichAttempted);
      if (!toEnrich.length) return;
      toEnrich.forEach(e => { e._enrichAttempted = true; });
      historyEnriching = true;
      historyUpdateSpinnerUi();
      const BATCH = 6;
      let changed = false;
      try {
        for (let i = 0; i < toEnrich.length; i += BATCH) {
          const batch = toEnrich.slice(i, i + BATCH);
          await Promise.all(batch.map(async entry => {
            try {
              const rel = historyEntryRelativePath(entry);
              const isArchive = rel.endsWith('.cstz') || rel.endsWith('.zip');
              if (isArchive && typeof Desktop.inspectBoardArchive === 'function') {
                const inspectRes = await Desktop.inspectBoardArchive(entry.target, rel);
                if (inspectRes && inspectRes.ok) {
                  const cg = inspectRes.classGroup || (inspectRes.manifest && inspectRes.manifest.classGroup);
                  if (cg) {
                    entry.classGroup = cg;
                    entry.classLabel = getClassGroupLabel(cg);
                    changed = true;
                  }
                  const inspCreatedAt = Number(inspectRes.createdAt || (inspectRes.manifest && (inspectRes.manifest.createdAt || inspectRes.manifest._createdAt))) || 0;
                  if (inspCreatedAt) {
                    entry.createdAt = inspCreatedAt;
                    entry.dateKey = historyExtractDateKey(entry.baseName, inspCreatedAt);
                    changed = true;
                  }
                  const inspSavedAt = Number(inspectRes.savedAt || inspectRes.mtimeMs || (inspectRes.manifest && (inspectRes.manifest.updatedAt || inspectRes.manifest.savedAt))) || 0;
                  if (inspSavedAt) {
                    entry.modifiedAt = inspSavedAt;
                    changed = true;
                  }
                  const inspPids = _boardExtractPlannerIdsFromObj(inspectRes);
                  if (inspPids.length) {
                    const pid = inspPids[0];
                    entry.plannerEntryIds = inspPids;
                    entry.plannerEntryId = pid;
                    const byClass = window.PLANNER_ENTRIES_BY_CLASS || {};
                    for (const cid of Object.keys(byClass)) {
                      const arr = Array.isArray(byClass[cid]) ? byClass[cid] : [];
                      if (arr.some(e => inspPids.includes(e.id))) {
                        entry.classGroup = cid;
                        entry.classLabel = getClassGroupLabel(cid);
                        changed = true;
                        break;
                      }
                    }
                  }
                  if (entry.classGroup || (entry.plannerEntryIds && entry.plannerEntryIds.length) || entry.plannerEntryId) {
                    boardHistoryMetaCache[rel] = {
                      classGroup: entry.classGroup || '',
                      plannerEntryIds: entry.plannerEntryIds || (entry.plannerEntryId ? [entry.plannerEntryId] : []),
                      plannerEntryId: entry.plannerEntryId || '',
                      createdAt: entry.createdAt || 0,
                      modifiedAt: entry.modifiedAt || 0
                    };
                    historySaveMetaCache();
                  }
                  const st = inspectRes.searchText || (inspectRes.manifest && inspectRes.manifest.searchText) || '';
                  if (st) {
                    entry.searchText = st;
                    const eKey = historyEntryKey(entry);
                    if (eKey) historyContentCache.set(eKey, st);
                  }
                  return;
                }
                return;
              }

              if (typeof Desktop.readByPath !== 'function') return;
              const result = await Desktop.readByPath(entry.target, rel, { encoding: 'utf8' });
              if (!(result && result.ok && result.content)) return;
              const content = result.content;
              const cgMatch = content.match(/"_classGroup"\s*:\s*"([^"]*)"/);
              if (cgMatch && cgMatch[1]) {
                entry.classGroup = cgMatch[1];
                entry.classLabel = getClassGroupLabel(cgMatch[1]);
                changed = true;
              }
              const pidsArrMatch = content.match(/"_?plannerEntryIds"\s*:\s*\[([^\]]*)\]/);
              let parsedPids = [];
              if (pidsArrMatch && pidsArrMatch[1]) {
                const strMatches = pidsArrMatch[1].match(/"([^"]+)"/g) || [];
                parsedPids = strMatches.map(s => s.slice(1, -1).trim()).filter(Boolean);
              }
              const pidMatch = content.match(/"_plannerEntryId"\s*:\s*"([^"]*)"/);
              if (pidMatch && pidMatch[1] && !parsedPids.includes(pidMatch[1])) {
                parsedPids.push(pidMatch[1]);
              }
              if (parsedPids.length) {
                const pid = parsedPids[0];
                entry.plannerEntryIds = parsedPids;
                entry.plannerEntryId = pid;
                const byClass = window.PLANNER_ENTRIES_BY_CLASS || {};
                for (const cid of Object.keys(byClass)) {
                  const arr = Array.isArray(byClass[cid]) ? byClass[cid] : [];
                  if (arr.some(e => parsedPids.includes(e.id))) {
                    entry.classGroup = cid;
                    entry.classLabel = getClassGroupLabel(cid);
                    changed = true;
                    break;
                  }
                }
              }
              if (entry.classGroup || (entry.plannerEntryIds && entry.plannerEntryIds.length) || entry.plannerEntryId) {
                boardHistoryMetaCache[rel] = {
                  classGroup: entry.classGroup || '',
                  plannerEntryIds: entry.plannerEntryIds || (entry.plannerEntryId ? [entry.plannerEntryId] : []),
                  plannerEntryId: entry.plannerEntryId || '',
                  createdAt: entry.createdAt || 0,
                  modifiedAt: entry.modifiedAt || 0
                };
                historySaveMetaCache();
              }
            } catch { }
          }));
          await new Promise(r => setTimeout(r, 16));
        }
      } finally {
        historyEnriching = false;
        historyUpdateSpinnerUi();
      }
      if (changed) {
        historyRenderFilters();
        historyRenderList();
      }
    }

    async function historyReadEntryText(entry) {
      if (!entry || !entry.target) {
        return { ok: false, error: 'Invalid history entry.' };
      }

      if (historyEntryIsNestedPath(entry) && typeof Desktop.readByPath === 'function') {
        return Desktop.readByPath(entry.target, historyEntryRelativePath(entry), { encoding: 'utf8' });
      }

      return Desktop.readText(entry.target, entry.filename);
    }

    async function historyReadEntryJson(entry) {
      if (!entry || !entry.target) {
        return { ok: false, error: 'Invalid history entry.' };
      }

      const rel = historyEntryRelativePath(entry) || entry.filename || '';
      const isArchive = rel.endsWith('.cstz') || rel.endsWith('.zip');

      if (isArchive && window.Desktop && typeof Desktop.readBoardArchive === 'function') {
        const r = await Desktop.readBoardArchive(entry.target, rel);
        if (r && r.ok && r.boardData) {
          r.boardData._mediaMap = r.media || null;
          r.boardData._thumbnails = r.thumbnails || null;
          r.boardData._embeddedHistory = Array.isArray(r.history) ? r.history.slice(-20) : [];
          if (r.manifest) {
            if (!r.boardData._createdAt && (r.manifest.createdAt || r.manifest._createdAt)) {
              r.boardData._createdAt = Number(r.manifest.createdAt || r.manifest._createdAt);
            }
            if (!r.boardData._savedAt && (r.manifest.updatedAt || r.manifest.savedAt || r.manifest._savedAt)) {
              r.boardData._savedAt = Number(r.manifest.updatedAt || r.manifest.savedAt || r.manifest._savedAt);
            }
            if (!r.boardData.dateCreated && r.manifest.dateCreated) {
              r.boardData.dateCreated = r.manifest.dateCreated;
            }
          }
          if (Array.isArray(r.boardData.attachments)) {
            conSetAttachmentsFromSession(r.boardData.attachments, r.media);
          }
          return { ok: true, data: r.boardData, file: rel, repair: null, isArchive: true };
        }
      }

      if (!historyEntryIsNestedPath(entry)) {
        return Desktop.readJson(entry.target, entry.filename);
      }

      const readResult = await historyReadEntryText(entry);
      if (!readResult || !readResult.ok) {
        return readResult;
      }

      try {
        const data = boardParseSessionText(readResult.content || '');
        return { ok: true, data, file: readResult.file || historyEntryRelativePath(entry), repair: null };
      } catch (error) {
        return { ok: false, error: error && error.message ? error.message : String(error) };
      }
    }

    async function historyExportSelected() {
      if (historySelectedKeys.size === 0) return;
      if (!(window.Desktop && Desktop.isElectron() && typeof Desktop.exportFiles === 'function')) {
        mdbToast(' Exporting files requires the Electron desktop app.');
        return;
      }

      const files = [];
      for (const entry of historyEntries) {
        if (!(entry && historySelectedKeys.has(historyEntryKey(entry)))) continue;
        const relPath = historyEntryRelativePath(entry);
        files.push({
          target: entry.target,
          filename: entry.filename,
          relativePath: relPath,
          relativeExportPath: relPath
        });
        // For mindmap sessions stored in a subfolder, include all companion folder contents
        if (entry.target === 'mindmaps' && historyEntryIsNestedPath(entry) && typeof Desktop.listByPath === 'function') {
          const folderPath = relPath.includes('/') ? relPath.substring(0, relPath.lastIndexOf('/')) : null;
          if (folderPath) {
            try {
              const folderRes = await Desktop.listByPath(entry.target, folderPath, { recursive: true });
              const folderFiles = Array.isArray(folderRes && folderRes.files) ? folderRes.files : [];
              for (const f of folderFiles) {
                const fRelPath = String((f.relativePath || f.filename) || '').replace(/\\/g, '/');
                if (!fRelPath || fRelPath === relPath) continue;
                files.push({
                  target: entry.target,
                  filename: f.filename,
                  relativePath: fRelPath,
                  relativeExportPath: fRelPath
                });
              }
            } catch { }
          }
        }
      }

      if (!files.length) return;

      try {
        const result = await Desktop.exportFiles(files);
        if (!result) return;
        if (result.canceled) return;
        if (!result.ok) {
          throw new Error(result.error || 'Export failed.');
        }
        const count = Array.isArray(result.exported) ? result.exported.length : 0;
        const errCount = Array.isArray(result.errors) ? result.errors.length : 0;
        if (errCount > 0) {
          mdbToast(' Exported ' + count + ' file(s) with ' + errCount + ' error(s).');
        } else {
          mdbToast(' Exported ' + count + ' file(s) to folder.');
        }
        historySelectedKeys.clear();
        historyRenderList();
      } catch (error) {
        mdbToast(' Could not export files: ' + (error && error.message ? error.message : String(error)));
      }
    }

    async function historyDeleteSelected() {
      if (historySelectedKeys.size === 0) return;
      if (!(window.Desktop && Desktop.isElectron() && typeof Desktop.deleteFile === 'function')) {
        mdbToast(' Deleting files requires the Electron desktop app.');
        return;
      }

      const entriesToDelete = historyEntries.filter(entry => entry && historySelectedKeys.has(historyEntryKey(entry)));
      if (!entriesToDelete.length) return;

      historyBulkDeleteOpen('Delete ' + entriesToDelete.length + ' selected file(s)? This cannot be undone.', async () => {
        let deleted = 0;
        let failed = 0;
        const deletedEntries = [];
        for (const entry of entriesToDelete) {
          try {
            const result = await historyDeleteSavedEntry(entry);
            if (result && result.ok) {
              deleted += 1;
              deletedEntries.push(entry);
            } else {
              failed += 1;
            }
          } catch {
            failed += 1;
          }
        }
        if (failed > 0) {
          mdbToast(' Deleted ' + deleted + ' file(s), ' + failed + ' failed.');
        } else {
          mdbToast(' Deleted ' + deleted + ' selected file(s).');
        }
        historyRemoveEntries(deletedEntries);
      });
    }

    async function historyDeleteAll() {
      if (!(window.Desktop && Desktop.isElectron() && typeof Desktop.deleteFile === 'function')) {
        mdbToast(' Deleting files requires the Electron desktop app.');
        return;
      }

      const entriesToDelete = historyGetSortedEntries();
      if (!entriesToDelete.length) {
        mdbToast('No files to delete in this view.');
        return;
      }

      const scopeLabel = historyViewTab === 'archived' ? 'all archived files' : 'all saved files';
      historyBulkDeleteOpen('Delete ' + entriesToDelete.length + ' file(s) in this view (' + scopeLabel + ')? This cannot be undone.', async () => {
        let deleted = 0;
        let failed = 0;
        const deletedEntries = [];
        for (const entry of entriesToDelete) {
          try {
            const result = await historyDeleteSavedEntry(entry);
            if (result && result.ok) {
              deleted += 1;
              deletedEntries.push(entry);
            } else {
              failed += 1;
            }
          } catch {
            failed += 1;
          }
        }
        if (failed > 0) {
          mdbToast(' Deleted ' + deleted + ' file(s), ' + failed + ' failed.');
        } else {
          mdbToast(' Deleted ' + deleted + ' file(s).');
        }
        historyRemoveEntries(deletedEntries);
      });
    }

    async function historyDeleteSavedEntry(entry) {
      if (!entry || !entry.target || !entry.filename) {
        return { ok: false, error: 'Invalid history entry.' };
      }

      if (historyEntryIsNestedPath(entry) && typeof Desktop.deleteByPath === 'function') {
        const rel = historyEntryRelativePath(entry);
        const result = await Desktop.deleteByPath(entry.target, rel, { recursive: false, force: true });

        if (entry.target === 'mindmaps') {
          const parts = rel.split('/').filter(Boolean);
          if (parts.length >= 2) {
            try {
              const folderToDelete = (parts[0] === 'archived' && parts.length >= 3)
                ? (parts[0] + '/' + parts[1])
                : parts[0];
              await Desktop.deleteByPath(entry.target, folderToDelete, { recursive: true, force: true });
            } catch { }
          }
        }

        if (result && result.ok) {
          historyUnlinkDeletedCurrentConstellation(entry);
        }
        return result;
      }

      const shouldDeleteCompanionFolder = entry.target === 'mindmaps';
      const result = await Desktop.deleteFile(
        entry.target,
        entry.filename,
        { deleteCompanionFolder: shouldDeleteCompanionFolder }
      );

      // Fallback for older desktop builds that do not support deleteCompanionFolder.
      if (shouldDeleteCompanionFolder
        && result && result.ok
        && window.Desktop
        && typeof Desktop.deleteByPath === 'function') {
        const companionPath = boardStripJsonExt(entry.filename);
        if (companionPath) {
          try {
            await Desktop.deleteByPath(entry.target, companionPath, { recursive: true, force: true });
          } catch { }
        }
      }

      if (result && result.ok) {
        historyUnlinkDeletedCurrentConstellation(entry);
      }

      return result;
    }

    async function boardOpenSessionInNewWindow(request = {}) {
      if (!(window.Desktop && Desktop.isElectron() && typeof Desktop.openTool === 'function')) {
        mdbToast(' Opening in a new window requires the Electron desktop app.');
        return false;
      }

      const query = {};

      if (request.type === 'local') {
        const mode = request.mode === 'constellation' || request.mode === 'notes' || request.mode === 'textanalysis'
          ? request.mode
          : '';
        const entryId = String(request.entryId || '').trim();
        if (!mode || !entryId) {
          mdbToast(' Could not open this session in a new window.');
          return false;
        }
        query.openLocalSession = '1';
        query.openLocalMode = mode;
        query.openLocalEntryId = entryId;
      } else {
        const entry = request.entry;
        if (!(entry && entry.target && entry.filename)) {
          mdbToast(' Could not open this file in a new window.');
          return false;
        }
        query.openSession = '1';
        query.openTarget = entry.target;
        query.openFilename = entry.filename;
        query.openRelPath = historyEntryRelativePath(entry);
        query.openSection = entry.section || historySectionFromTarget(entry.target);
      }
      if (request.openPlannerRelink) {
        query.openPlannerRelink = '1';
      }

      try {
        if (typeof closeSessionLoadPopup === 'function') closeSessionLoadPopup();
        const result = await Desktop.openTool('board.html', { query, newWindow: true });
        if (result && result.alreadyOpen) {
          const msg = (typeof i18n !== 'undefined' && typeof i18n.t === 'function')
            ? i18n.t('boardFileAlreadyOpenToast')
            : 'This file is already open in another window.';
          mdbToast(msg);
          return true;
        }
        if (!result || !result.ok) {
          throw new Error(result && result.error ? result.error : 'Could not open a new board window.');
        }
        return true;
      } catch (error) {
        mdbToast(' Could not open new window: ' + (error && error.message ? error.message : String(error)));
        return false;
      }
    }

    function boardClearPendingOpenQueryParams(params) {
      const search = params instanceof URLSearchParams ? params : new URLSearchParams(location.search);
      [
        'openSession', 'openTarget', 'openFilename', 'openRelPath', 'openSection',
        'openLocalSession', 'openLocalMode', 'openLocalEntryId', 'openPlannerRelink'
      ].forEach(key => search.delete(key));
      const nextQuery = search.toString();
      const nextUrl = location.pathname + (nextQuery ? ('?' + nextQuery) : '') + (location.hash || '');
      history.replaceState(null, '', nextUrl);
    }

    async function boardConsumePageWindowPayload() {
      const params = new URLSearchParams(location.search);
      const token = params.get('pwToken');
      const targetPageIdx = Math.max(0, parseInt(params.get('viewPage') || '0', 10) || 0);
      let payload = null;
      if (token) {
        try {
          const raw = localStorage.getItem('cmt_board_pw_' + token);
          if (raw) {
            payload = JSON.parse(raw);
            localStorage.removeItem('cmt_board_pw_' + token);
          }
        } catch (e) {
          console.warn('Could not read page window payload from localStorage', e);
        }
        if (!payload && window.Desktop && Desktop.isElectron() && typeof Desktop.readJson === 'function') {
          try {
            const res = await Desktop.readJson('mindmaps', '.cmt_board_pw_' + token + '.json');
            if (res && res.ok && res.data) {
              payload = res.data;
              if (typeof Desktop.deleteFile === 'function') {
                Desktop.deleteFile('mindmaps', '.cmt_board_pw_' + token + '.json').catch(() => {});
              }
            }
          } catch (_) {}
        }
      }

      window._isPageWindow = true;
      _boardIsDirty = false;

      // Switch view directly to constellation section so the board appears immediately
      if (typeof navTo === 'function') {
        navTo('constellation-section');
      }

      if (payload && (payload.sourceFileName || payload.sourceFolderName)) {
        window._conPageWindowSourceFile = payload.sourceFileName || '';
        window._conPageWindowSourceFolder = payload.sourceFolderName || '';
      }

      if (payload && payload.attachmentDataUrls && typeof window.conSetAttachmentPreloadMap === 'function') {
        window.conSetAttachmentPreloadMap(payload.attachmentDataUrls);
      }

      if (payload && payload.session) {
        try {
          if (typeof _conRestoreSession === 'function') {
            _conRestoreSession(payload.session);
          }
          if (payload.attachmentDataUrls && typeof window.conSetAttachmentPreloadMap === 'function') {
            window.conSetAttachmentPreloadMap(payload.attachmentDataUrls);
          }
          if (typeof window.conGoToPage === 'function') {
            window.conGoToPage(targetPageIdx);
          }
          if (payload.sourceTitle && typeof window.conSetTitle === 'function') {
            window.conSetTitle(payload.sourceTitle);
          }
        } catch (err) {
          console.warn('Error restoring page window payload', err);
        }
      } else {
        if (typeof window.conGoToPage === 'function') {
          window.conGoToPage(targetPageIdx);
        }
      }

      // Detach active file references so no background autosave or close save can target the file
      _conCurrentFileName = '';
      _conCurrentFolderName = '';
      global._conCurrentFileName = '';
      global._conCurrentFolderName = '';
      _boardIsDirty = false;

      boardUpdateDocumentTitle();
      boardRenderPageWindowBadge(targetPageIdx);

      if (typeof window.conScheduleLayoutRefresh === 'function') {
        window.conScheduleLayoutRefresh();
      }

      setTimeout(() => {
        const saveBtn = document.querySelector('button[onclick*="conSaveSession"]');
        if (saveBtn) {
          saveBtn.style.opacity = '0.6';
          saveBtn.title = typeof t === 'function' ? t('conPageWindowSaveDisabled') : 'Saving is disabled in secondary page windows to prevent overwriting the main session.';
        }
      }, 100);
    }

    function boardRenderPageWindowBadge(pageIndex) {
      if (document.getElementById('con-page-window-badge')) return;
      const badge = document.createElement('div');
      badge.id = 'con-page-window-badge';
      badge.style.cssText = 'display:inline-flex;align-items:center;gap:6px;padding:3px 10px;background:#fef08a;color:#111;border:2px solid #000;box-shadow:2px 2px 0 #000;font-size:0.75rem;font-weight:800;border-radius:4px;margin-left:8px;flex-shrink:0;user-select:none;';
      const label = typeof t === 'function' ? t('conPageWindowBadge') : 'Secondary Window (Saving Disabled)';
      badge.innerHTML = `<img src="../assets/icons/monitor.svg" style="width:13px;height:13px;flex-shrink:0;" alt="" /> <span id="con-page-window-badge-text">Page ${pageIndex + 1} • ${escapeSearchHtml(label)}</span>`;
      const titleWrap = document.getElementById('con-title-input')?.parentElement;
      if (titleWrap) {
        titleWrap.appendChild(badge);
      } else {
        const tbLeft = document.querySelector('.con-tb-left');
        if (tbLeft) tbLeft.appendChild(badge);
      }
    }

    async function boardConsumePendingOpenRequestFromQuery() {
      if (new URLSearchParams(location.search).get('mirror') === '1') return;
      if (new URLSearchParams(location.search).get('pageWindow') === '1') {
        await boardConsumePageWindowPayload();
        return;
      }

      const params = new URLSearchParams(location.search);
      const pendingNodeId = params.get('nodeId');
      const wantsFile = params.get('openSession') === '1' || params.has('open') || params.has('file');
      const wantsLocal = params.get('openLocalSession') === '1';
      if (!wantsFile && !wantsLocal) {
        if (pendingNodeId) {
          setTimeout(() => {
            if (typeof conFocusAndHighlightNode === 'function') {
              conFocusAndHighlightNode(pendingNodeId);
            }
          }, 400);
        }
        try {
          const raw = sessionStorage.getItem('cmt-board-active-open-request');
          if (raw) {
            const req = JSON.parse(raw);
            if (req && req.target && req.filename) {
              await historyLoadSavedFile(req);
              if (pendingNodeId || req.nodeId) {
                setTimeout(() => {
                  if (typeof conFocusAndHighlightNode === 'function') {
                    conFocusAndHighlightNode(pendingNodeId || req.nodeId);
                  }
                }, 350);
              }
              return;
            }
          }
        } catch (_) { }

        try {
          const savedH = parseInt(sessionStorage.getItem('cmt-board-expanded-height-0') || sessionStorage.getItem('cmt-board-expanded-height'), 10);
          if (savedH && savedH > 0) {
            const b = document.getElementById('constellation-board');
            if (b) b.style.height = savedH + 'px';
            if (typeof conPageSnapshots !== 'undefined' && conPageSnapshots[0]) {
              conPageSnapshots[0].boardHeight = savedH;
            }
          }
        } catch (_) { }
        if (window.BoardWelcomeShowcase && typeof window.BoardWelcomeShowcase.checkAndAutoLoadOnFirstOpen === 'function') {
          await window.BoardWelcomeShowcase.checkAndAutoLoadOnFirstOpen();
        }
        return;
      }

      if (wantsFile) {
        const target = params.get('openTarget') || (params.has('open') || params.has('file') ? 'mindmaps' : '');
        const filename = params.get('openFilename') || params.get('open') || params.get('file') || '';
        const relativePath = params.get('openRelPath') || filename;
        const section = params.get('openSection') || historySectionFromTarget(target);
        const wantsRelink = params.get('openPlannerRelink') === '1';
        boardClearPendingOpenQueryParams(params);
        if (!target || !filename) {
          mdbToast(' Missing file details for opening this session.');
          return;
        }
        try {
          sessionStorage.setItem('cmt-board-active-open-request', JSON.stringify({ target, filename, relativePath, section, nodeId: pendingNodeId }));
        } catch (_) { }
        await historyLoadSavedFile({ target, filename, relativePath, section });
        if (wantsRelink) {
          setTimeout(() => {
            _conPendingDuplicateRelinkRename = true;
            if (typeof bpShowAll === 'function') {
              bpShowAll({ relinkMode: true });
            }
          }, 400);
        }
        if (pendingNodeId) {
          setTimeout(() => {
            if (typeof conFocusAndHighlightNode === 'function') {
              conFocusAndHighlightNode(pendingNodeId);
            }
          }, 350);
        }
        return;
      }

      const mode = params.get('openLocalMode') || '';
      const entryId = params.get('openLocalEntryId') || '';
      boardClearPendingOpenQueryParams(params);
      if (!(mode === 'constellation' || mode === 'notes' || mode === 'textanalysis') || !entryId) {
        mdbToast(' Missing local session details for opening this session.');
        return;
      }

      const store = boardReadStore();
      const entries = Array.isArray(store[mode]) ? store[mode] : [];
      const entry = entries.find(e => String(e && e.id) === String(entryId));
      if (!entry) {
        mdbToast(' This saved session is no longer available.');
        return;
      }
      boardRestoreLocalSessionEntry(mode, entry, { closePopup: false });
    }

    let _boardLoadGen = 0;

    async function historyLoadSavedFile(entry) {
      if (!entry || !entry.target || !entry.filename) return;
      const gen = ++_boardLoadGen;

      if (window.Desktop && Desktop.isElectron() && typeof Desktop.checkBoardFileOpen === 'function') {
        try {
          const check = await Desktop.checkBoardFileOpen({
            openTarget: entry.target,
            openFilename: entry.filename,
            openRelPath: entry.relativePath || entry.filename
          });
          if (gen !== _boardLoadGen) return;
          if (check && check.isOpen) {
            const msg = (typeof i18n !== 'undefined' && typeof i18n.t === 'function')
              ? i18n.t('boardFileAlreadyOpenToast')
              : 'This file is already open in another window.';
            mdbToast(msg);
            if (typeof closeSessionLoadPopup === 'function') closeSessionLoadPopup();
            return;
          }
        } catch (_) {}
      }

      if (!(window.Desktop && Desktop.isElectron() && typeof Desktop.readJson === 'function')) {
        mdbToast(' Opening history files requires the Electron desktop app.');
        return;
      }

      try {
        const result = await historyReadEntryJson(entry);
        if (gen !== _boardLoadGen) return;
        if (!result || !result.ok || !result.data) {
          throw new Error(result && result.error ? result.error : 'Could not parse file.');
        }

        const data = result.data;
        const hadLegacyTypeKey = !!(data && !data._type && data._typ);
        if (hadLegacyTypeKey) {
          data._type = data._typ;
          delete data._typ;
        }
        let sessionType = data && data._type;
        if (!sessionType && data && (Array.isArray(data.nodes) || Array.isArray(data.pages))) {
          data._type = 'constellation';
          sessionType = 'constellation';
        }
        if (data && Array.isArray(data.links) && !Array.isArray(data.edges)) {
          data.edges = data.links.map(l => ({
            id: l.id,
            a: l.a || l.from,
            b: l.b || l.to,
            type: l.type || 'none',
            label: l.label || '',
            thickness: l.thickness || 2,
            strokeType: l.strokeType || 'solid'
          }));
        }
        const isConstellationCompatible = sessionType === 'constellation'
          || sessionType === 'constellation-template'
          || String(sessionType || '').endsWith('-constellation');
        const shouldRepairAndResave = !!(hadLegacyTypeKey || (result.repair && result.repair.recommended));

        async function maybeRepairAndResave() {
          if (!shouldRepairAndResave) return;
          if (historyEntryIsNestedPath(entry)) return;
          if (!(window.Desktop && typeof Desktop.saveJson === 'function')) return;
          try {
            await Desktop.saveJson(entry.target, entry.filename, data);
          } catch { }
        }

        if (entry.section === 'constellation') {
          if (!data || !isConstellationCompatible) {
            throw new Error('This file is not a valid Constellation session.');
          }
          await maybeRepairAndResave();
          if (gen !== _boardLoadGen) return;
          try {
            sessionStorage.setItem('cmt-board-active-open-request', JSON.stringify({
              target: entry.target,
              filename: entry.filename,
              relativePath: entry.relativePath || entry.filename,
              section: entry.section || 'constellation'
            }));
          } catch (_) { }
          const relPathVal = historyEntryRelativePath(entry) || entry.filename || '';
          const isArchiveFile = relPathVal.endsWith('.cstz') || relPathVal.endsWith('.zip');
          const archiveParentDir = isArchiveFile && relPathVal.includes('/')
            ? relPathVal.slice(0, relPathVal.lastIndexOf('/'))
            : null;
          _conCurrentFileName = global._conCurrentFileName = entry.filename ? (isArchiveFile ? entry.filename : (entry.filename.endsWith('.js') ? entry.filename : boardStripJsonExt(entry.filename) + '.js')) : null;
          _conCurrentFolderName = global._conCurrentFolderName = isArchiveFile
            ? (archiveParentDir || null)
            : (historyEntryIsNestedPath(entry)
              ? (historyEntryRelativePath(entry).split('/')[0] || null)
              : (entry.filename ? boardStripJsonExt(entry.filename) : null));
          boardReportActiveFileContext();
          boardSetSessionFileMetaFromData('constellation', data);
          _conRestoreSession(data);
          setActiveClassGroup(data._classGroup || '', { preserveBoardState: true });
          const loadedPlannerIds = _boardExtractPlannerIdsFromObj(data);
          if (typeof bpSetFromEntryIds === 'function') {
            bpSetFromEntryIds(loadedPlannerIds);
          } else {
            bpSetFromEntryId(loadedPlannerIds[0] || '');
          }
          // Always update title from loaded filename
          const _conHAutoTitle = boardStripJsonExt(entry.filename || '');
          if (_conHAutoTitle) {
            if (window.conSetTitle) window.conSetTitle(_conHAutoTitle);
            const _conHTitleEl = document.getElementById('con-title-input');
            if (_conHTitleEl) _conHTitleEl.value = _conHAutoTitle;
          }
          boardPersistLocalSession('constellation', data, {
            source: 'file-load',
            name: boardStripJsonExt(entry.filename)
          });
          setTimeout(() => {
            if (gen !== _boardLoadGen) return;
            boardSetAutosaveFingerprint('constellation', conBuildSessionData());
            if (typeof boardSetDirty === 'function') boardSetDirty(false);
            else if (typeof window.boardSetDirty === 'function') window.boardSetDirty(false);
            else _boardIsDirty = false;
            if (typeof conUpdateRenameButtonVisibility === 'function') conUpdateRenameButtonVisibility();
            else if (typeof window.conUpdateRenameButtonVisibility === 'function') window.conUpdateRenameButtonVisibility();
            if (typeof boardUpdateToolbarLinksCount === 'function') boardUpdateToolbarLinksCount();
            if (typeof conUpdateAllNodeLinkBadges === 'function') conUpdateAllNodeLinkBadges();
            if (typeof LinksService !== 'undefined' && typeof LinksService.cascadeLessonCompetencesToBoardAndPlanner === 'function') {
              const bUrn = (typeof boardGetActiveSessionUrn === 'function') ? boardGetActiveSessionUrn() : null;
              if (bUrn) {
                LinksService.cascadeLessonCompetencesToBoardAndPlanner(bUrn, bUrn).then(res => {
                  if (res && res.success && res.linkedCount > 0) {
                    if (typeof conRenderHeaderCompetenceBar === 'function') conRenderHeaderCompetenceBar();
                    if (typeof boardUpdateLinkedLessonBadge === 'function') boardUpdateLinkedLessonBadge();
                    if (typeof boardUpdateToolbarLinksCount === 'function') boardUpdateToolbarLinksCount();
                  }
                }).catch(() => {});
              }
            }
          }, 200);
          closeHistoryModal();
          navTo('constellation-section');
          return;
        }

        mdbToast(' This section is no longer available.');
      } catch (error) {
        mdbToast(' Could not load saved file: ' + (error && error.message ? error.message : String(error)));
      }
    }

    let _historyRenameEntry = null;

    async function historyRenameEntry(entry) {
      if (!entry) return;
      _historyRenameEntry = entry;
      const oldName = entry.baseName || boardStripJsonExt(entry.filename);

      if (typeof window.showPrompt === 'function') {
        const result = await window.showPrompt('Rename session:', oldName);
        if (result === null) return;
        const input = document.getElementById('history-rename-input');
        if (input) input.value = result;
        await historyRenameCommit();
        return;
      }

      const input = document.getElementById('history-rename-input');
      if (input) input.value = oldName;
      const overlay = document.getElementById('history-rename-overlay');
      if (overlay) {
        if (overlay.parentNode !== document.body) document.body.appendChild(overlay);
        overlay.classList.add('active');
        overlay.style.display = 'flex';
        overlay.style.zIndex = '999999';
      }
      if (input) { input.focus(); input.select(); }
    }

    function historyRenameCancel() {
      _historyRenameEntry = null;
      const overlay = document.getElementById('history-rename-overlay');
      if (overlay) {
        overlay.classList.remove('active');
        overlay.style.display = 'none';
      }
    }

    async function historyRenameCommit() {
      const entry = _historyRenameEntry;
      if (!entry) return;
      const input = document.getElementById('history-rename-input');
      if (!input) return;
      const rawName = String(input.value || '').trim();
      if (!rawName) { input.focus(); return; }
      // Keep the .js extension for saved sessions
      const newFilename = rawName.endsWith('.js') ? rawName : boardStripJsonExt(rawName) + '.js';
      if (newFilename === entry.filename) { historyRenameCancel(); return; }

      if (!(window.Desktop && Desktop.isElectron() && typeof Desktop.renameFile === 'function')) {
        mdbToast(' Renaming files requires the Electron desktop app.');
        return;
      }

      historyRenameCancel();
      try {
        let result;
        const isArchiveRename = /\.(cstz|zip)$/i.test(String(entry.filename || newFilename || ''));
        if (historyEntryIsNestedPath(entry) && typeof Desktop.renameByPath === 'function') {
          const rel = historyEntryRelativePath(entry);
          const parts = rel.split('/').filter(Boolean);
          if (!isArchiveRename && entry.target === 'mindmaps' && parts.length === 2) {
            const oldFolder = parts[0];
            const oldInnerFile = parts[1];
            const newFolder = boardStripJsonExt(newFilename);
            if (newFolder && newFolder !== oldFolder) {
              await Desktop.renameByPath(entry.target, oldFolder, newFolder);
            }
            if (oldInnerFile !== newFilename) {
              const fromRel = (newFolder || oldFolder) + '/' + oldInnerFile;
              const toRel = (newFolder || oldFolder) + '/' + newFilename;
              await Desktop.renameByPath(entry.target, fromRel, toRel);
            }
            // Rename version history files that carry the old base name
            const activeFolder = newFolder || oldFolder;
            if (typeof window.conRenameVersionHistoryFiles === 'function') {
              await window.conRenameVersionHistoryFiles(activeFolder + '/' + oldInnerFile, activeFolder + '/' + newFilename);
            }
            result = { ok: true };
          } else {
            const parent = parts.length > 1 ? parts.slice(0, -1).join('/') : '';
            const toRel = parent ? (parent + '/' + newFilename) : newFilename;
            result = await Desktop.renameByPath(entry.target, rel, toRel);
            if (result && result.ok && entry.target === 'mindmaps' && typeof window.conRenameVersionHistoryFiles === 'function') {
              await window.conRenameVersionHistoryFiles(rel, toRel);
            }
          }
        } else {
          result = await Desktop.renameFile(entry.target, entry.filename, newFilename);
          if (result && result.ok && entry.target === 'mindmaps' && typeof window.conRenameVersionHistoryFiles === 'function') {
            await window.conRenameVersionHistoryFiles(entry.filename, newFilename);
          }
        }
        if (!result || !result.ok) {
          throw new Error(result && result.error ? result.error : 'Rename failed.');
        }
        let newRelPath = newFilename;
        if (historyEntryIsNestedPath(entry)) {
          const rel = historyEntryRelativePath(entry);
          const parts = rel.split('/').filter(Boolean);
          if (!isArchiveRename && entry.target === 'mindmaps' && parts.length === 2) {
            const newFolder = boardStripJsonExt(newFilename);
            newRelPath = (newFolder || parts[0]) + '/' + newFilename;
          } else {
            const parent = parts.length > 1 ? parts.slice(0, -1).join('/') : '';
            newRelPath = parent ? (parent + '/' + newFilename) : newFilename;
          }
        }
        historyUpdateRenamedEntry(entry.target, historyEntryRelativePath(entry), newFilename, newRelPath);
      } catch (error) {
        mdbToast(' Could not rename file: ' + (error && error.message ? error.message : String(error)));
      }
    }

    let _historyDeleteEntry = null;
    let _historyDeleteBulkFn = null;

    async function historyBulkDeleteOpen(msg, fn) {
      _historyDeleteBulkFn = fn;
      if (typeof window.showConfirm === 'function') {
        const confirmed = await window.showConfirm(msg);
        if (confirmed && fn) {
          await fn();
        }
        return;
      }
      const label = document.getElementById('history-delete-label');
      if (label) label.textContent = msg;
      const overlay = document.getElementById('history-delete-overlay');
      if (overlay) {
        if (overlay.parentNode !== document.body) document.body.appendChild(overlay);
        overlay.classList.add('active');
        overlay.style.display = 'flex';
        overlay.style.zIndex = '999999';
      }
    }

    async function historyDeleteEntry(entry) {
      if (!entry) return;
      _historyDeleteEntry = entry;
      const msg = 'Delete "' + (entry.baseName || entry.filename) + '"? This cannot be undone.';
      if (typeof window.showConfirm === 'function') {
        const confirmed = await window.showConfirm(msg);
        if (confirmed) {
          await historyDeleteConfirm();
        }
        return;
      }
      const label = document.getElementById('history-delete-label');
      if (label) label.textContent = msg;
      const overlay = document.getElementById('history-delete-overlay');
      if (overlay) {
        if (overlay.parentNode !== document.body) document.body.appendChild(overlay);
        overlay.classList.add('active');
        overlay.style.display = 'flex';
        overlay.style.zIndex = '999999';
      }
    }

    function historyDeleteCancel() {
      _historyDeleteEntry = null;
      _historyDeleteBulkFn = null;
      const overlay = document.getElementById('history-delete-overlay');
      if (overlay) {
        overlay.classList.remove('active');
        overlay.style.display = 'none';
      }
    }

    async function historyDeleteConfirm() {
      const entry = _historyDeleteEntry;
      const bulkFn = _historyDeleteBulkFn;
      historyDeleteCancel();
      if (bulkFn) { await bulkFn(); return; }
      if (!entry) return;

      if (!(window.Desktop && Desktop.isElectron() && typeof Desktop.deleteFile === 'function')) {
        mdbToast(' Deleting files requires the Electron desktop app.');
        return;
      }

      try {
        const result = await historyDeleteSavedEntry(entry);
        if (!result || !result.ok) {
          throw new Error(result && result.error ? result.error : 'Delete failed.');
        }
        historyRemoveEntry(entry.target, historyEntryRelativePath(entry));
      } catch (error) {
        mdbToast(' Could not delete file: ' + (error && error.message ? error.message : String(error)));
      }
    }

    function historyDuplicateFilename(entry) {
      const baseName = boardStripJsonExt(entry && entry.filename ? entry.filename : 'session') || 'session';
      const extension = (entry && entry.filename && entry.filename.endsWith('.cstz')) ? '.cstz'
        : (entry && entry.filename && entry.filename.endsWith('.zip')) ? '.zip'
        : (entry && entry.filename && entry.filename.endsWith('.json')) ? '.json'
        : '.js';
      const lowerTaken = new Set(
        historyEntries
          .filter(item => item && item.target === entry.target)
          .map(item => String(item.filename || '').toLowerCase())
      );

      let candidate = baseName + ' (copy)' + extension;
      if (!lowerTaken.has(candidate.toLowerCase())) {
        return candidate;
      }

      for (let i = 2; i <= 999; i++) {
        candidate = baseName + ' (copy ' + i + ')' + extension;
        if (!lowerTaken.has(candidate.toLowerCase())) {
          return candidate;
        }
      }

      return baseName + ' (copy ' + Date.now() + ')' + extension;
    }

    let _historyDuplicateEntry = null;

    async function historyDuplicateConstellationEntry(entry) {
      if (!(window.Desktop && Desktop.isElectron())) {
        mdbToast(' Duplicating files requires the Electron desktop app.');
        return;
      }
      const isArchive = String(entry.filename || '').endsWith('.cstz') || String(entry.filename || '').endsWith('.zip');
      if (isArchive && (typeof Desktop.readBoardArchive !== 'function' || typeof Desktop.saveBoardArchive !== 'function')) {
        mdbToast(' Duplicate is not available in this app version.');
        return;
      }
      if (!isArchive && typeof Desktop.saveFiles !== 'function' && typeof Desktop.saveText !== 'function') {
        mdbToast(' Duplicate is not available in this app version.');
        return;
      }

      try {
        const rel = historyEntryRelativePath(entry) || entry.filename;
        let readArch = null;
        let readResult = null;
        let parsedData = null;

        if (isArchive) {
          readArch = await Desktop.readBoardArchive(entry.target, rel);
          if (!readArch || !readArch.ok || !readArch.boardData) {
            throw new Error(readArch && readArch.error ? readArch.error : 'Could not read archive.');
          }
          parsedData = readArch.boardData;
        } else {
          readResult = await historyReadEntryText(entry);
          if (!readResult || !readResult.ok) {
            throw new Error(readResult && readResult.error ? readResult.error : 'Could not read file.');
          }
          try {
            parsedData = boardParseSessionText(String(readResult.content || ''));
          } catch (_) {
            parsedData = null;
          }
        }

        const linkedId = String(
          (parsedData && (parsedData._plannerEntryId || parsedData.plannerEntryId))
          || entry.plannerEntryId
          || ''
        ).trim();
        let linkedLabel = '';
        if (linkedId && typeof bpGetAllEntries === 'function' && typeof bpBuildLabel === 'function') {
          const linkedEntry = bpGetAllEntries().find(e => e.id === linkedId);
          if (linkedEntry) linkedLabel = bpBuildLabel(linkedEntry);
        }

        const dupChoice = typeof window.conPromptDuplicateChoice === 'function'
          ? await window.conPromptDuplicateChoice(linkedLabel)
          : 'unlinked';
        if (!dupChoice) return;
        const relinkAfterDuplicate = dupChoice === 'relink';

        const relParentDir = rel.includes('/') ? rel.split('/').slice(0, -1).join('/') : '';
        const effectiveClassGroup = (parsedData && (parsedData._classGroup || parsedData.classGroup)) || entry.classGroup || '';
        const groupSubdir = (effectiveClassGroup && typeof boardGetClassSubdirForGroup === 'function')
          ? boardGetClassSubdirForGroup(effectiveClassGroup)
          : '';
        const dupSubdir = isArchive ? (groupSubdir || relParentDir || '') : '';

        const duplicateFilename = typeof window.conSuggestDuplicateFilename === 'function'
          ? await window.conSuggestDuplicateFilename(entry.filename, dupSubdir)
          : historyDuplicateFilename(entry);

        if (parsedData && typeof parsedData === 'object') {
          delete parsedData._plannerEntryIds;
          delete parsedData.plannerEntryIds;
          delete parsedData._plannerEntryId;
          delete parsedData.plannerEntryId;
        }

        if (isArchive) {
          const baseName = boardStripJsonExt(duplicateFilename);
          const manifest = Object.assign({}, readArch.manifest || {}, {
            title: baseName,
            classGroup: effectiveClassGroup || '',
            plannerEntryIds: [],
            plannerEntryId: '',
            updatedAt: Date.now(),
            savedAt: Date.now()
          });

          const entriesToSave = [
            { name: 'manifest.json', data: JSON.stringify(manifest, null, 2), encoding: 'utf8', store: true },
            { name: 'board.json', data: JSON.stringify(parsedData, null, 2), encoding: 'utf8', store: true }
          ];

          if (readArch.thumbnails && typeof readArch.thumbnails === 'object') {
            for (const [tName, tDataUrl] of Object.entries(readArch.thumbnails)) {
              if (tDataUrl && typeof tDataUrl === 'string') {
                const cIdx = tDataUrl.indexOf(',');
                const b64 = cIdx >= 0 ? tDataUrl.slice(cIdx + 1) : tDataUrl;
                entriesToSave.push({ name: tName, data: b64, encoding: 'base64', store: true });
              }
            }
          }

          if (readArch.media && typeof readArch.media === 'object') {
            const seenMedia = new Set();
            for (const mEntry of Object.values(readArch.media)) {
              if (mEntry && mEntry.subPath && mEntry.base64 && !seenMedia.has(mEntry.subPath)) {
                seenMedia.add(mEntry.subPath);
                const zipPath = mEntry.subPath.startsWith('media/') ? mEntry.subPath : ('media/' + mEntry.subPath);
                entriesToSave.push({ name: zipPath, data: mEntry.base64, encoding: 'base64', store: true });
              }
            }
          }

          const saveArchResult = await Desktop.saveBoardArchive(entry.target, duplicateFilename, entriesToSave, dupSubdir || undefined);
          if (!saveArchResult || !saveArchResult.ok) {
            throw new Error(saveArchResult && saveArchResult.error ? saveArchResult.error : 'Duplicate archive failed.');
          }
        } else {
          const duplicateContent = (parsedData && typeof parsedData === 'object')
            ? boardBuildSessionFileContent(parsedData, 'CONSTELLATION_SESSION_EXPORT')
            : String(readResult.content || '');
          let saveResult;
          if (entry.target === 'mindmaps' && historyEntryIsNestedPath(entry) && typeof Desktop.saveFiles === 'function') {
            saveResult = await Desktop.saveFiles(entry.target, [{
              filename: duplicateFilename,
              subdir: boardStripJsonExt(duplicateFilename),
              content: duplicateContent,
              encoding: 'utf8'
            }]);
          } else {
            saveResult = await Desktop.saveText(entry.target, duplicateFilename, duplicateContent);
          }
          if (!saveResult || !saveResult.ok) {
            throw new Error(saveResult && saveResult.error ? saveResult.error : 'Duplicate failed.');
          }
        }

        const dupRelPath = isArchive
          ? (dupSubdir ? (dupSubdir + '/' + duplicateFilename) : duplicateFilename)
          : ((entry.target === 'mindmaps' && historyEntryIsNestedPath(entry))
            ? (boardStripJsonExt(duplicateFilename) + '/' + duplicateFilename)
            : duplicateFilename);
        historyUpsertEntry(entry.target, duplicateFilename, dupRelPath, parsedData || {});
        if (typeof historyRenderList === 'function') historyRenderList();

        const toastMsg = (typeof i18n !== 'undefined' && typeof i18n.t === 'function' ? i18n.t('boardDuplicatedNewWindow') : 'Duplicated and opened in new window: ') + duplicateFilename;
        mdbToast(' ' + toastMsg);

        if (typeof boardOpenSessionInNewWindow === 'function') {
          const dupEntry = {
            target: entry.target,
            filename: duplicateFilename,
            relativePath: dupRelPath,
            section: 'constellation'
          };
          await boardOpenSessionInNewWindow({
            type: 'file',
            entry: dupEntry,
            openPlannerRelink: relinkAfterDuplicate
          });
        }
      } catch (error) {
        mdbToast(' Could not duplicate file: ' + (error && error.message ? error.message : String(error)));
      }
    }

    async function historyDuplicateEntry(entry) {
      if (!entry || !entry.target || !entry.filename) return;
      if (entry.section === 'constellation' || entry.target === 'mindmaps') {
        await historyDuplicateConstellationEntry(entry);
        return;
      }
      _historyDuplicateEntry = entry;

      // Show just the bare session title (no class prefix) in the name input
      const rawBase = boardStripJsonExt(entry.filename || '');
      const bareTitle = historyDisplayBaseName({ baseName: rawBase, classGroup: entry.classGroup });

      const input = document.getElementById('history-duplicate-input');
      if (input) input.value = bareTitle;

      // Populate class selector
      const sel = document.getElementById('history-duplicate-class');
      if (sel) {
        sel.innerHTML = '<option value="">— No class —</option>';
        const groupKeys = (typeof CLASS_GROUPS_META !== 'undefined' && CLASS_GROUPS_META)
          ? Object.keys(CLASS_GROUPS_META)
            .filter(k => !(CLASS_GROUPS_META[k] && CLASS_GROUPS_META[k].archived))
            .sort((a, b) => _cgDisplayName(a).localeCompare(_cgDisplayName(b)))
          : [];
        groupKeys.forEach(key => {
          const opt = document.createElement('option');
          opt.value = key;
          opt.textContent = _cgDisplayName(key);
          sel.appendChild(opt);
        });
        sel.value = entry.classGroup || '';
      }

      const overlay = document.getElementById('history-duplicate-overlay');
      if (overlay) {
        if (overlay.parentNode !== document.body) document.body.appendChild(overlay);
        overlay.classList.add('active');
        overlay.style.display = 'flex';
        overlay.style.zIndex = '999999';
      }
      if (input) { input.focus(); input.select(); }
    }

    function historyDuplicateCancel() {
      _historyDuplicateEntry = null;
      const overlay = document.getElementById('history-duplicate-overlay');
      if (overlay) {
        overlay.classList.remove('active');
        overlay.style.display = 'none';
      }
    }

    async function historyDuplicateCommit() {
      const entry = _historyDuplicateEntry;
      historyDuplicateCancel();
      if (!entry || !entry.target || !entry.filename) return;

      if (!(window.Desktop && Desktop.isElectron())) {
        mdbToast(' Duplicating files requires the Electron desktop app.');
        return;
      }

      const input = document.getElementById('history-duplicate-input');
      const sel = document.getElementById('history-duplicate-class');
      const newClassGroup = sel ? (sel.value || '') : '';

      // bare title from input (strip any accidental prefix the user may have typed)
      let bareTitle = input ? input.value.trim() : '';
      if (!bareTitle) {
        bareTitle = historyDisplayBaseName({ baseName: boardStripJsonExt(entry.filename || ''), classGroup: entry.classGroup });
      }
      bareTitle = boardStripJsonExt(bareTitle);

      // Apply the new class display-name prefix
      const newDisplayName = _cgDisplayName(newClassGroup) || '';
      const safePrefix = sanitizeFilenamePart(newDisplayName);
      const prefixedName = safePrefix ? (safePrefix + '_' + bareTitle) : bareTitle;
      const isArchive = String(entry.filename || '').endsWith('.cstz') || String(entry.filename || '').endsWith('.zip');
      const ext = isArchive ? (entry.filename.endsWith('.zip') ? '.zip' : '.cstz') : (entry.filename.endsWith('.json') ? '.json' : '.js');
      const duplicateFilename = (prefixedName || 'session') + ext;

      try {
        let relinkAfterDuplicate = false;
        let parsedData = null;
        let dupArchiveSubdir = '';

        if (isArchive && typeof Desktop.readBoardArchive === 'function' && typeof Desktop.saveBoardArchive === 'function') {
          const rel = historyEntryRelativePath(entry) || entry.filename;
          dupArchiveSubdir = newClassGroup
            ? (typeof boardGetClassSubdirForGroup === 'function' ? boardGetClassSubdirForGroup(newClassGroup) : safePrefix)
            : '';
          const readArch = await Desktop.readBoardArchive(entry.target, rel);
          if (!readArch || !readArch.ok || !readArch.boardData) {
            throw new Error(readArch && readArch.error ? readArch.error : 'Could not read archive.');
          }

          parsedData = readArch.boardData;
          if (entry.section === 'constellation') {
            const linkedId = String(parsedData._plannerEntryId || parsedData.plannerEntryId || '').trim();
            if (linkedId) {
              const linkedEntry = bpGetAllEntries().find(e => e.id === linkedId);
              const linkedLabel = linkedEntry ? ('\n\nCurrent link: ' + bpBuildLabel(linkedEntry)) : '';
              const proceed = await showConfirm(
                'This file is linked to a Planner class timeslot.'
                + '\nDuplicating it will break that link in the duplicate file.'
                + linkedLabel
                + '\n\nContinue with duplication?'
              );
              if (!proceed) return;

              relinkAfterDuplicate = await showConfirm(
                'After duplicating, do you want to create a new Planner link for the duplicate file?'
                + '\n\nOK = open class timeslot picker'
                + '\nCancel = keep duplicate unlinked'
              );
            }
            delete parsedData._plannerEntryIds;
            delete parsedData.plannerEntryIds;
            delete parsedData._plannerEntryId;
            delete parsedData.plannerEntryId;
          }
          if (newClassGroup) {
            parsedData._classGroup = newClassGroup;
            parsedData.classGroup = newClassGroup;
          } else {
            delete parsedData._classGroup;
            delete parsedData.classGroup;
          }

          // Build archive entries from the read archive components
          const baseName = boardStripJsonExt(duplicateFilename);
          const manifest = Object.assign({}, readArch.manifest || {}, {
            title: baseName,
            classGroup: newClassGroup || '',
            plannerEntryIds: [],
            plannerEntryId: '',
            updatedAt: Date.now(),
            savedAt: Date.now()
          });

          const entriesToSave = [
            { name: 'manifest.json', data: JSON.stringify(manifest, null, 2), encoding: 'utf8', store: true },
            { name: 'board.json', data: JSON.stringify(parsedData, null, 2), encoding: 'utf8', store: true }
          ];

          if (readArch.thumbnails && typeof readArch.thumbnails === 'object') {
            for (const [tName, tDataUrl] of Object.entries(readArch.thumbnails)) {
              if (tDataUrl && typeof tDataUrl === 'string') {
                const cIdx = tDataUrl.indexOf(',');
                const b64 = cIdx >= 0 ? tDataUrl.slice(cIdx + 1) : tDataUrl;
                entriesToSave.push({ name: tName, data: b64, encoding: 'base64', store: true });
              }
            }
          }

          if (readArch.media && typeof readArch.media === 'object') {
            const seenMedia = new Set();
            for (const [mKey, mEntry] of Object.entries(readArch.media)) {
              if (mEntry && mEntry.subPath && mEntry.base64 && !seenMedia.has(mEntry.subPath)) {
                seenMedia.add(mEntry.subPath);
                const zipPath = mEntry.subPath.startsWith('media/') ? mEntry.subPath : ('media/' + mEntry.subPath);
                entriesToSave.push({ name: zipPath, data: mEntry.base64, encoding: 'base64', store: true });
              }
            }
          }

          const saveArchResult = await Desktop.saveBoardArchive(entry.target, duplicateFilename, entriesToSave, dupArchiveSubdir || undefined);
          if (!saveArchResult || !saveArchResult.ok) {
            throw new Error(saveArchResult && saveArchResult.error ? saveArchResult.error : 'Duplicate archive failed.');
          }
        } else {
          const readResult = await historyReadEntryText(entry);
          if (!readResult || !readResult.ok) {
            throw new Error(readResult && readResult.error ? readResult.error : 'Could not read file.');
          }

          let duplicateContent = String(readResult.content || '');
          if (entry.section === 'constellation') {
            let parsed = null;
            try { parsed = boardParseSessionText(duplicateContent); } catch (e) { }
            if (parsed && typeof parsed === 'object') {
              parsedData = parsed;
              const linkedId = String(parsed._plannerEntryId || parsed.plannerEntryId || '').trim();
              if (linkedId) {
                const linkedEntry = bpGetAllEntries().find(e => e.id === linkedId);
                const linkedLabel = linkedEntry ? bpBuildLabel(linkedEntry) : '';
                if (typeof window.conPromptDuplicateChoice === 'function') {
                  const choice = await window.conPromptDuplicateChoice(linkedLabel);
                  if (!choice) return;
                  relinkAfterDuplicate = choice === 'relink';
                } else {
                  const proceed = await showConfirm(
                    'This file is linked to a Planner class timeslot.'
                    + (linkedLabel ? ('\n\nCurrent link: ' + linkedLabel) : '')
                    + '\n\nContinue with duplication?'
                  );
                  if (!proceed) return;
                }
              }
              delete parsed._plannerEntryIds;
              delete parsed.plannerEntryIds;
              delete parsed._plannerEntryId;
              delete parsed.plannerEntryId;
              if (newClassGroup) {
                parsed._classGroup = newClassGroup;
                parsed.classGroup = newClassGroup;
              } else {
                delete parsed._classGroup;
                delete parsed.classGroup;
              }
              duplicateContent = boardBuildSessionFileContent(parsed, 'CONSTELLATION_SESSION_EXPORT');
            }
          }

          let saveResult;
          if (entry.target === 'mindmaps' && historyEntryIsNestedPath(entry) && typeof Desktop.saveFiles === 'function') {
            saveResult = await Desktop.saveFiles(entry.target, [{
              filename: duplicateFilename,
              subdir: boardStripJsonExt(duplicateFilename),
              content: duplicateContent,
              encoding: 'utf8'
            }]);
          } else {
            saveResult = await Desktop.saveText(entry.target, duplicateFilename, duplicateContent);
          }
          if (!saveResult || !saveResult.ok) {
            throw new Error(saveResult && saveResult.error ? saveResult.error : 'Duplicate failed.');
          }
        }

        const dupRelPath = isArchive
          ? (dupArchiveSubdir ? (dupArchiveSubdir + '/' + duplicateFilename) : duplicateFilename)
          : ((entry.target === 'mindmaps' && historyEntryIsNestedPath(entry))
            ? (boardStripJsonExt(duplicateFilename) + '/' + duplicateFilename)
            : duplicateFilename);
        historyUpsertEntry(entry.target, duplicateFilename, dupRelPath, parsedData || {});

        mdbToast(' Duplicated: ' + duplicateFilename);

        if (entry.section === 'constellation' && relinkAfterDuplicate) {
          const relPath = dupRelPath;
          await historyLoadSavedFile({
            target: entry.target,
            filename: duplicateFilename,
            relativePath: relPath,
            section: 'constellation'
          });
          _conPendingDuplicateRelinkRename = true;
          bpShowAll({ relinkMode: true });
        }
      } catch (error) {
        mdbToast(' Could not duplicate file: ' + (error && error.message ? error.message : String(error)));
      }
    }

    // ================================================================
    // HISTORY PREVIEW
    // ================================================================

    let _historyPreviewEntry = null;

    async function historyPreviewEntry(entry) {
      if (!entry || !entry.target || !entry.filename) return;
      _historyPreviewEntry = entry;

      if (!(window.Desktop && Desktop.isElectron() && typeof Desktop.readJson === 'function')) {
        mdbToast(' Preview requires the Electron desktop app.');
        return;
      }

      const content = document.getElementById('history-preview-content');
      if (!content) return;

      content.innerHTML = '<div style="padding:20px;color:#888;font-size:0.82rem;">Loading preview…</div>';

      // Open the pane immediately so the user sees the loading state
      let backdrop = document.getElementById('history-preview-backdrop');
      if (!backdrop) {
        backdrop = document.createElement('div');
        backdrop.id = 'history-preview-backdrop';
        backdrop.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.35);z-index:999998;display:none;';
        backdrop.onclick = historyPreviewClose;
        document.body.appendChild(backdrop);
      }
      backdrop.style.display = 'block';
      const pane = document.getElementById('history-preview-pane');
      if (pane) {
        if (pane.parentNode !== document.body) document.body.appendChild(pane);
        pane.style.zIndex = '999999';
        pane.style.display = 'flex';
        pane.style.right = '0';
      }

      try {
        const result = await historyReadEntryJson(entry);
        if (!result || !result.ok || !result.data) {
          throw new Error(result && result.error ? result.error : 'Could not parse file.');
        }

        const data = result.data;
        content.innerHTML = '';

        // ── Meta header ────────────────────────────────────────────
        const meta = document.createElement('div');
        meta.style.cssText = 'padding-bottom:10px;border-bottom:1px solid #eee;margin-bottom:10px;';

        const titleEl = document.createElement('div');
        titleEl.style.cssText = 'font-weight:700;font-size:0.88rem;margin-bottom:3px;word-break:break-word;';
        titleEl.textContent = entry.baseName || entry.filename;
        meta.appendChild(titleEl);

        const datesEl = document.createElement('div');
        datesEl.style.cssText = 'font-size:0.72rem;color:#999;';
        datesEl.textContent =
          (entry.createdAt ? 'Created: ' + boardFormatWhen(entry.createdAt) + ' · ' : '') +
          'Saved: ' + boardFormatWhen(entry.modifiedAt);
        meta.appendChild(datesEl);
        content.appendChild(meta);

        // ── Thumbnails / content ────────────────────────────────────
        if (entry.section === 'constellation') {
          // Collect pages: multi-page uses data.pages, single-page uses the root object
          const pages = (data.pages && Array.isArray(data.pages) && data.pages.length > 0)
            ? data.pages
            : [data];

          // Derive the session folder name from the relativePath (e.g. "mySession/mySession.js" → "mySession")
          const relParts = (entry.relativePath || '').replace(/\\/g, '/').split('/').filter(Boolean);
          const folderName = relParts.length >= 2 ? relParts[0] : null;

          // Try to load real WebP / PNG snapshots saved under page-snapshots/
          const pngDataUrls = new Array(pages.length).fill(null);
          if (folderName && window.Desktop && Desktop.isElectron() && typeof Desktop.readByPath === 'function') {
            await Promise.all(pages.map(async (_, idx) => {
              const padded = String(idx + 1).padStart(3, '0');
              const webpPath = folderName + '/page-snapshots/page-' + padded + '.webp';
              const pngPath = folderName + '/page-snapshots/page-' + padded + '.png';
              try {
                let res = await Desktop.readByPath('mindmaps', webpPath, { encoding: 'base64' });
                let mime = 'image/webp';
                if (!(res && res.ok && res.content)) {
                  res = await Desktop.readByPath('mindmaps', pngPath, { encoding: 'base64' });
                  mime = 'image/png';
                }
                if (res && res.ok && res.content) {
                  pngDataUrls[idx] = 'data:' + mime + ';base64,' + res.content;
                }
              } catch { }
            }));
          }

          const pageCountEl = document.createElement('div');
          pageCountEl.style.cssText = 'font-size:0.72rem;color:#999;margin-bottom:8px;';
          pageCountEl.textContent = pages.length + ' page' + (pages.length !== 1 ? 's' : '');
          content.appendChild(pageCountEl);

          const grid = document.createElement('div');
          grid.style.cssText = 'display:grid;grid-template-columns:repeat(2,1fr);gap:8px;';

          pages.forEach((snap, idx) => {
            const cell = document.createElement('div');
            cell.style.cssText = 'display:flex;flex-direction:column;align-items:center;';

            if (pngDataUrls[idx]) {
              // Real PNG screenshot
              const img = document.createElement('img');
              img.src = pngDataUrls[idx];
              img.style.cssText = 'width:100%;display:block;border:1px solid #ddd;border-radius:3px;background:#fff;';
              cell.appendChild(img);
            } else {
              // Fallback: canvas thumbnail drawn from snapshot data
              const canvas = document.createElement('canvas');
              canvas.width = 360;
              canvas.height = 240;
              canvas.style.cssText = 'width:100%;aspect-ratio:3/2;display:block;border:1px solid #ddd;border-radius:3px;background:#fff;';
              if (typeof window.conRenderPageThumbnail === 'function') {
                window.conRenderPageThumbnail(snap, canvas);
              } else {
                const ctx = canvas.getContext('2d');
                ctx.fillStyle = '#f5f5f5';
                ctx.fillRect(0, 0, 360, 240);
                ctx.fillStyle = '#bbb';
                ctx.font = '20px sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText('Page ' + (idx + 1), 180, 125);
              }
              cell.appendChild(canvas);
            }

            const lbl = document.createElement('div');
            lbl.style.cssText = 'font-size:0.68rem;color:#888;margin-top:3px;';
            lbl.textContent = 'Page ' + (idx + 1);

            cell.appendChild(lbl);
            grid.appendChild(cell);
          });

          content.appendChild(grid);

        } else if (entry.section === 'textanalysis') {
          const textContent = String(data.text || data.rawText || '');
          const paper = document.createElement('div');
          paper.style.cssText = 'background:#fafafa;border:1px solid #e0e0e0;border-radius:4px;padding:10px 12px;font-size:0.75rem;line-height:1.55;color:#444;max-height:320px;overflow:hidden;position:relative;white-space:pre-wrap;word-wrap:break-word;user-select:text;';
          paper.textContent = textContent.substring(0, 900) || '(no text content)';
          if (textContent.length > 900) {
            const fade = document.createElement('div');
            fade.style.cssText = 'position:absolute;bottom:0;left:0;right:0;height:40px;background:linear-gradient(transparent,#fafafa);pointer-events:none;';
            paper.appendChild(fade);
          }
          content.appendChild(paper);
          if (textContent.length > 0) {
            const wc = textContent.trim().split(/\s+/).filter(Boolean).length;
            const wcEl = document.createElement('div');
            wcEl.style.cssText = 'font-size:0.7rem;color:#aaa;margin-top:5px;';
            wcEl.textContent = wc.toLocaleString() + ' word' + (wc !== 1 ? 's' : '');
            content.appendChild(wcEl);
          }

        } else if (entry.section === 'notes') {
          const htmlContent = String(data.html || '');
          const paper = document.createElement('div');
          paper.style.cssText = 'background:#fffde7;border:1px solid #e8e0a0;border-radius:4px;padding:10px 12px;font-size:0.8rem;line-height:1.55;color:#444;max-height:320px;overflow:hidden;position:relative;';
          if (htmlContent) {
            // Strip scripts/styles before rendering HTML
            const sanitized = htmlContent
              .replace(new RegExp('<script[\\s\\S]*?<\\/script>', 'gi'), '')
              .replace(new RegExp('<style[\\s\\S]*?<\\/style>', 'gi'), '');
            paper.innerHTML = sanitized;
            const plainLen = htmlContent.replace(/<[^>]*>/g, '').trim().length;
            if (plainLen > 400) {
              const fade = document.createElement('div');
              fade.style.cssText = 'position:absolute;bottom:0;left:0;right:0;height:40px;background:linear-gradient(transparent,#fffde7);pointer-events:none;';
              paper.appendChild(fade);
            }
          } else {
            paper.style.fontStyle = 'italic';
            paper.style.color = '#bbb';
            paper.textContent = '(empty notes)';
          }
          content.appendChild(paper);

        } else {
          // Generic fallback
          const jsonStr = JSON.stringify(data, null, 2);
          const pre = document.createElement('div');
          pre.style.cssText = 'font-family:monospace;font-size:0.72rem;color:#333;white-space:pre-wrap;word-wrap:break-word;user-select:text;';
          pre.textContent = jsonStr.substring(0, 4000);
          if (jsonStr.length > 4000) pre.textContent += '\n\n[… truncated …]';
          content.appendChild(pre);
        }

        // ── Open button ─────────────────────────────────────────────
        const loadRow = document.createElement('div');
        loadRow.style.cssText = 'margin-top:14px;';
        const loadBtn = document.createElement('button');
        loadBtn.className = 'action-btn';
        loadBtn.textContent = ' Open Session';
        loadBtn.onclick = () => { historyPreviewClose(); historyLoadSavedFile(entry); };
        loadRow.appendChild(loadBtn);
        content.appendChild(loadRow);

      } catch (error) {
        content.innerHTML = '';
        const errDiv = document.createElement('div');
        errDiv.style.cssText = 'color:#c00;font-size:0.8rem;padding:8px 0;';
        errDiv.textContent = ' Error loading preview: ' + (error && error.message ? error.message : String(error));
        content.appendChild(errDiv);
      }
    }

    function historyPreviewClose() {
      const pane = document.getElementById('history-preview-pane');
      if (pane) {
        pane.style.right = '-400px';
      }
      const backdrop = document.getElementById('history-preview-backdrop');
      if (backdrop) backdrop.style.display = 'none';
      _historyPreviewEntry = null;
    }

    // ================================================================
    // SEARCH
    // ================================================================



    let searchBookText = ''; // The full text of the imported book
    let searchParagraphs = [];
    let searchResults = []; // Array of search result objects
    let searchAvailableBooks = [];

    function searchBuildParagraphs(text) {
      const paragraphs = [];

      function pushParagraph(start, end) {
        while (start < end && /\s/.test(text[start])) start++;
        while (end > start && /\s/.test(text[end - 1])) end--;
        if (end > start) paragraphs.push({ start, end });
      }

      let cursor = 0;
      let match;
      const newlineSeparator = /\r?\n+/g;
      while ((match = newlineSeparator.exec(text)) !== null) {
        pushParagraph(cursor, match.index);
        cursor = newlineSeparator.lastIndex;
      }
      pushParagraph(cursor, text.length);

      return paragraphs;
    }

    function searchFindParagraphIndex(position) {
      if (!searchParagraphs.length) return -1;
      const clamped = Math.max(0, Math.min(position, Math.max(0, searchBookText.length - 1)));
      for (let i = 0; i < searchParagraphs.length; i++) {
        const para = searchParagraphs[i];
        if (clamped < para.start) return Math.max(0, i - 1);
        if (clamped >= para.start && clamped < para.end) return i;
      }
      return searchParagraphs.length - 1;
    }

    function searchFindParagraphIndexForRangeStart(position) {
      let pos = Math.max(0, position);
      while (pos < searchBookText.length && /\s/.test(searchBookText[pos])) pos++;
      return searchFindParagraphIndex(pos);
    }

    function searchFindParagraphIndexForRangeEnd(position) {
      let pos = Math.max(0, position - 1);
      while (pos > 0 && /\s/.test(searchBookText[pos])) pos--;
      return searchFindParagraphIndex(pos);
    }

    function searchUpdateResultParagraphWindow(result, startIndex, endIndex) {
      if (!searchParagraphs.length || startIndex < 0 || endIndex < 0) return;
      result.paragraphStartIndex = startIndex;
      result.paragraphEndIndex = endIndex;
      result.contextStart = searchParagraphs[startIndex].start;
      result.contextEnd = searchParagraphs[endIndex].end;
      result.contextText = searchBookText.slice(result.contextStart, result.contextEnd);
    }

    function searchEscapeHtml(text) {
      return text
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function searchEscapeRegExp(text) {
      return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    function searchRenderContextHtml(text, searchWord) {
      if (!text) return '';
      const lowerSearch = searchWord ? searchWord.trim().toLowerCase() : '';
      const matches = [];
      if (lowerSearch) {
        const lowerText = text.toLowerCase();
        let idx = lowerText.indexOf(lowerSearch);
        while (idx !== -1) {
          matches.push([idx, idx + lowerSearch.length]);
          idx = lowerText.indexOf(lowerSearch, idx + lowerSearch.length);
        }
      }

      // Tokenise into words and non-words, wrap words in spans for WFA hover
      const chunks = text.match(/[\p{L}\p{N}_\u2018\u2019'''\-]+|[^\p{L}\p{N}_]+/gu) || [];
      let offset = 0;
      let matchIdx = 0;

      return chunks.map(chunk => {
        const chunkStart = offset;
        const chunkEnd = offset + chunk.length;
        offset = chunkEnd;

        while (matchIdx < matches.length && matches[matchIdx][1] <= chunkStart) {
          matchIdx++;
        }

        let innerHtml = '';
        let pos = chunkStart;
        let mi = matchIdx;
        while (mi < matches.length && matches[mi][0] < chunkEnd) {
          const mStart = Math.max(pos, matches[mi][0]);
          const mEnd = Math.min(chunkEnd, matches[mi][1]);
          if (mStart > pos) {
            innerHtml += searchEscapeHtml(text.slice(pos, mStart));
          }
          if (mEnd > mStart) {
            innerHtml += `<mark class="search-match-mark">${searchEscapeHtml(text.slice(mStart, mEnd))}</mark>`;
          }
          pos = mEnd;
          if (matches[mi][1] <= chunkEnd) {
            mi++;
          } else {
            break;
          }
        }
        if (pos < chunkEnd) {
          innerHtml += searchEscapeHtml(text.slice(pos, chunkEnd));
        }

        if (!/[\p{L}\p{N}_]/u.test(chunk)) return innerHtml;
        const lower = chunk.toLowerCase().replace(/['''\u2018\u2019]/g, '');
        if (typeof wfaStem === 'function' && typeof WFA_STOPWORDS !== 'undefined' && !WFA_STOPWORDS.has(lower) && lower.length > 1) {
          return `<span class="wfa-tok" data-stem="${searchEscapeHtml(wfaStem(lower))}">${innerHtml}</span>`;
        }
        return innerHtml;
      }).join('');
    }

    function searchExpandResultParagraph(index, direction) {
      const result = searchResults[index];
      if (!result || !searchParagraphs.length) return;

      if (direction < 0) {
        if (result.paragraphStartIndex <= 0) return;
        searchUpdateResultParagraphWindow(result, result.paragraphStartIndex - 1, result.paragraphEndIndex);
      } else {
        if (result.paragraphEndIndex >= searchParagraphs.length - 1) return;
        searchUpdateResultParagraphWindow(result, result.paragraphStartIndex, result.paragraphEndIndex + 1);
      }

      searchRenderResults(document.getElementById('search-word').value.trim());
    }

    async function searchInitShortcutMenu() {
      const select = document.getElementById('search-book-select');
      if (!select) return;

      const previousValue = select.value;
      searchAvailableBooks.length = 0;
      window.searchAvailableBooks = global.searchAvailableBooks = searchAvailableBooks;

      const canList = !!(
        window.Desktop &&
        Desktop.isElectron &&
        Desktop.isElectron() &&
        typeof Desktop.listFiles === 'function'
      );

      if (canList) {
        try {
          const result = (typeof Desktop.listByPath === 'function')
            ? await Desktop.listByPath('customBooks', '', {
                extensions: ['.epub', '.mobi', '.docx', '.odt', '.pdf', '.html', '.htm', '.xhtml', '.txt'],
                recursive: true
              })
            : await Desktop.listFiles('customBooks', {
                extensions: ['.epub', '.mobi', '.docx', '.odt', '.pdf', '.html', '.htm', '.xhtml', '.txt']
              });
          const files = result && result.ok && Array.isArray(result.files) ? result.files : [];
          files.forEach(file => {
            if (file.isDirectory) return;
            const relPath = (file.relativePath || file.filename || '').replace(/\\/g, '/');
            const pathParts = relPath.split('/');
            const baseFileName = pathParts.pop();
            const folder = pathParts.join('/');
            const label = String(baseFileName || '').replace(/\.(epub|mobi|docx|odt|pdf|html?|xhtml|txt)$/i, '');
            searchAvailableBooks.push({
              id: 'customBooks:' + relPath,
              label: label || baseFileName,
              fileName: baseFileName,
              path: relPath,
              folder: folder || '',
              target: 'customBooks',
              isCustom: true
            });
          });
        } catch (e) {
          console.warn('Could not list customBooks for search menu:', e);
        }
      }

      select.innerHTML = '<option value="">' + (typeof i18n !== 'undefined' ? i18n.t('taImpBooksFolderPrompt') : 'Books folder…') + '</option>';

      if (searchAvailableBooks.length > 0) {
        const allOpt = document.createElement('option');
        allOpt.value = '__all_books__';
        allOpt.textContent = typeof i18n !== 'undefined' ? i18n.t('taImpScopeAllBooks') : ' All Books';
        select.appendChild(allOpt);
      }

      // Group books by subfolder if subfolders exist
      const folders = {};
      searchAvailableBooks.forEach(book => {
        const f = book.folder || '';
        if (!folders[f]) folders[f] = [];
        folders[f].push(book);
      });

      const folderKeys = Object.keys(folders).sort((a, b) => {
        if (!a) return -1;
        if (!b) return 1;
        return a.localeCompare(b);
      });

      folderKeys.forEach(fKey => {
        if (!fKey) {
          folders[fKey].forEach(book => {
            const opt = document.createElement('option');
            opt.value = book.id;
            opt.textContent = book.label;
            select.appendChild(opt);
          });
        } else {
          const grp = document.createElement('optgroup');
          grp.label = ' ' + fKey;
          folders[fKey].forEach(book => {
            const opt = document.createElement('option');
            opt.value = book.id;
            opt.textContent = book.label;
            grp.appendChild(opt);
          });
          select.appendChild(grp);
        }
      });

      if (previousValue && searchAvailableBooks.some(b => b.id === previousValue)) {
        select.value = previousValue;
      }

      if (!searchBookText) {
        searchSetBookStatus('No book loaded.');
      }
    }

    function searchSetBookStatus(message, state = '') {
      const status = document.getElementById('search-book-status');
      if (!status) return;
      status.textContent = message;
      status.className = state;
    }

    function searchResetResults() {
      document.getElementById('search-results').innerHTML = '';
      searchResults = [];
      searchCtxClose();
      if (global.SearchAiReport && typeof global.SearchAiReport.resetReport === 'function') {
        global.SearchAiReport.resetReport();
      }
    }

    function searchSyncShortcutSelection(path = '') {
      const select = document.getElementById('search-book-select');
      if (!select) return;
      const match = searchAvailableBooks.find(b => b.path === path || b.id === path);
      select.value = match ? match.id : '';
    }

    function searchApplyBookText(text, label, sourcePath = '') {
      searchBookText = text;
      window.searchBookText = global.searchBookText = searchBookText;
      searchParagraphs = searchBuildParagraphs(text);
      searchResetResults();
      searchSyncShortcutSelection(sourcePath);
      searchSetBookStatus(`Loaded: ${label}`, 'is-ready');
    }

    async function searchReadShortcutBook(relativePath, target = 'customBooks') {
      const normalizedPath = relativePath.replace(/\\/g, '/');
      const lowerPath = normalizedPath.toLowerCase();
      const canReadViaDesktop = !!(
        window.Desktop &&
        Desktop.isElectron &&
        Desktop.isElectron() &&
        typeof Desktop.readByPath === 'function'
      );

      if (canReadViaDesktop) {
        const readTarget = target || (normalizedPath.startsWith('books/') ? 'data' : 'customBooks');
        const result = await Desktop.readByPath(readTarget, normalizedPath, {
          encoding: 'base64'
        });
        if (!result || !result.ok || !result.content) {
          throw new Error(result && result.error ? result.error : 'Could not read book file.');
        }

        const binary = atob(result.content);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) {
          bytes[i] = binary.charCodeAt(i);
        }

        if (lowerPath.endsWith('.epub')) {
          return taEpubExtractTextAsync(bytes.buffer);
        }

        if (lowerPath.endsWith('.mobi')) {
          return taMobiExtractTextAsync(bytes.buffer);
        }

        if (lowerPath.endsWith('.docx')) {
          return taDocxExtractTextAsync(bytes.buffer);
        }

        if (lowerPath.endsWith('.odt')) {
          return taOdtExtractTextAsync(bytes.buffer);
        }

        if (lowerPath.endsWith('.pdf')) {
          return taPdfExtractTextAsync(bytes.buffer);
        }

        const rawText = new TextDecoder('utf-8').decode(bytes);
        if (lowerPath.endsWith('.html') || lowerPath.endsWith('.htm') || lowerPath.endsWith('.xhtml')) {
          return taImportHtmlToText(rawText);
        }
        return rawText.trim();
      }

      const requestPath = normalizedPath.split('/').map(encodeURIComponent).join('/');
      const response = await fetch(requestPath);
      if (!response.ok) {
        throw new Error(`Could not load file (${response.status}).`);
      }

      if (lowerPath.endsWith('.epub')) {
        return taEpubExtractTextAsync(await response.arrayBuffer());
      }

      if (lowerPath.endsWith('.mobi')) {
        return taMobiExtractTextAsync(await response.arrayBuffer());
      }

      if (lowerPath.endsWith('.docx')) {
        return taDocxExtractTextAsync(await response.arrayBuffer());
      }

      if (lowerPath.endsWith('.odt')) {
        return taOdtExtractTextAsync(await response.arrayBuffer());
      }

      if (lowerPath.endsWith('.pdf')) {
        return taPdfExtractTextAsync(await response.arrayBuffer());
      }

      const rawText = await response.text();
      if (lowerPath.endsWith('.html') || lowerPath.endsWith('.htm') || lowerPath.endsWith('.xhtml')) {
        return taImportHtmlToText(rawText);
      }
      return rawText.trim();
    }

    async function searchLoadShortcutBook() {
      const select = document.getElementById('search-book-select');
      if (!select || !select.value) {
        searchSetBookStatus(searchBookText ? 'Book still loaded. Choose another book to replace it.' : 'No book loaded.');
        return;
      }

      if (select.value === '__all_books__') {
        searchSetBookStatus(' All Books mode: searches will query across all library books.');
        return;
      }

      const item = searchAvailableBooks.find(b => b.id === select.value);
      const label = item ? item.label : select.options[select.selectedIndex].textContent;
      const relPath = item ? item.path : select.value;
      const target = item ? item.target : (relPath.startsWith('books/') ? 'data' : 'customBooks');

      try {
        select.disabled = true;
        searchSetBookStatus(`Loading ${label}…`, 'is-loading');
        const text = await searchReadShortcutBook(relPath, target);
        if (!text) throw new Error('The selected file did not produce readable text.');
        searchApplyBookText(text, label, select.value);
      } catch (err) {
        console.error(err);
        const blockedByRuntime = window.location.protocol === 'file:';
        const message = blockedByRuntime
          ? `Could not load ${label}. Use Import Book if local-file loading is blocked.`
          : `Could not load ${label}. Use Import Book if needed.`;
        searchSetBookStatus(message, 'is-error');
      } finally {
        select.disabled = false;
      }
    }

    // ---- HTML / EPUB / MOBI Import core ----
    // ---- HTML / EPUB / MOBI / DOCX / ODT / PDF Import core ----
    let _taImportRawText = '';
    let _taImportBooks = [];
    let _taImportFolders = [];
    let _taImportCurrentFolder = '';
    let _taImportPageMap = [];
    let _taImportTotalPages = 1;
    let _taImportIsEstimatedPages = false;
    let _taImportSearchScope = 'this_book';
    let _taImportCurrentBookId = '';
    let _taImportSearchAllMatches = [];
    let _taImportIsSearchingAll = false;
    window._taBookTextCache = window._taBookTextCache || new Map();
    window._conImportTextCallback = null;
    let _taImportSearchMatches = [];
    let _taImportSearchIdx = -1;
    let _taImportLowerText = '';
    let _taImportSearchTimer = null;
    let _taImportSearchTokenSeq = 0;
    let _taImportCurrentSearchToken = 0;

    function taApplySyntheticPagination(text, charsPerPage = 1750) {
      if (!text || text.length <= charsPerPage) {
        return '[p. 1]\n\n' + (text || '');
      }
      if (/\[p\.\s*\d+\]/i.test(text)) return text;

      let result = '';
      let pageNum = 1;
      let pos = 0;
      const len = text.length;

      while (pos < len) {
        result += (result ? '\n\n' : '') + `[p. ${pageNum}]\n\n`;
        let nextPos = pos + charsPerPage;
        if (nextPos >= len) {
          result += text.slice(pos).trim();
          break;
        }
        let splitIdx = text.lastIndexOf('\n\n', nextPos);
        if (splitIdx < pos + charsPerPage * 0.6) {
          splitIdx = text.lastIndexOf('\n', nextPos);
        }
        if (splitIdx < pos + charsPerPage * 0.6) {
          splitIdx = text.lastIndexOf('. ', nextPos);
          if (splitIdx !== -1) splitIdx += 1;
        }
        if (splitIdx < pos + charsPerPage * 0.6) {
          splitIdx = text.lastIndexOf(' ', nextPos);
        }
        if (splitIdx <= pos) {
          splitIdx = nextPos;
        }
        result += text.slice(pos, splitIdx).trim();
        pos = splitIdx;
        pageNum++;
      }
      return result;
    }

    function taImportProcessBookText(text) {
      let processedText = String(text || '');
      let isEstimated = false;
      const hasPageMarkers = /\[p\.\s*\d+\]/i.test(processedText);
      if (!hasPageMarkers) {
        processedText = taApplySyntheticPagination(processedText, 1750);
        isEstimated = true;
      } else {
        isEstimated = false;
      }

      // Build page map
      const pageMap = [];
      const pageRe = /\[p\.\s*(\d+)\]/gi;
      let m;
      while ((m = pageRe.exec(processedText)) !== null) {
        pageMap.push({
          page: parseInt(m[1], 10),
          offset: m.index,
          length: m[0].length
        });
      }
      if (pageMap.length === 0) {
        pageMap.push({ page: 1, offset: 0, length: 0 });
      }
      const totalPages = Math.max(...pageMap.map(p => p.page), 1);
      pageMap._totalPages = totalPages;
      return { text: processedText, pageMap, totalPages, isEstimated };
    }

    function taImportApplyText(text, fileLabel, options = {}) {
      if (options && options.bookId) {
        _taImportCurrentBookId = options.bookId;
      }
      const proc = taImportProcessBookText(text);
      _taImportIsEstimatedPages = proc.isEstimated;
      _taImportRawText = proc.text;
      _taImportLowerText = proc.text.toLowerCase();
      _taImportPageMap = proc.pageMap;
      _taImportTotalPages = proc.totalPages;

      if (_taImportCurrentBookId) {
        window._taBookTextCache = window._taBookTextCache || new Map();
        window._taBookTextCache.set(_taImportCurrentBookId, {
          id: _taImportCurrentBookId,
          label: fileLabel,
          fileName: fileLabel,
          text: proc.text,
          lowerText: _taImportLowerText,
          pageMap: proc.pageMap,
          totalPages: proc.totalPages,
          isEstimated: proc.isEstimated
        });
      }

      const titleEl = document.getElementById('ta-imp-title');
      if (titleEl) titleEl.textContent = ' ' + (fileLabel || 'Imported book');

      const ta = document.getElementById('ta-imp-text');
      if (ta) {
        ta.value = proc.text;
        ta.onselect = ta.onmouseup = ta.onkeyup = function () {
          taImportUpdateInsertBtn();
          taImportUpdatePageIndicator();
        };
        ta.onscroll = function () {
          const hl = document.getElementById('ta-imp-highlights');
          if (hl) {
            hl.scrollTop = ta.scrollTop;
            hl.scrollLeft = ta.scrollLeft;
          }
          taImportUpdatePageIndicator();
        };
        ta.onkeydown = function (e) {
          if (e.key === 'Enter') { e.preventDefault(); taImportSearchStep(e.shiftKey ? -1 : 1); }
        };
      }

      if (!options.preserveSearch) {
        _taImportSearchScope = 'this_book';
        taImportUpdateSearchScopeUI();

        const searchInput = document.getElementById('ta-imp-search-input');
        if (searchInput) searchInput.value = '';

        const searchCount = document.getElementById('ta-imp-search-count');
        if (searchCount) searchCount.textContent = '';

        const prevBtn = document.getElementById('ta-imp-search-prev');
        if (prevBtn) prevBtn.disabled = true;

        const nextBtn = document.getElementById('ta-imp-search-next');
        if (nextBtn) nextBtn.disabled = true;

        const toggleBtn = document.getElementById('ta-imp-search-toggle-btn');
        if (toggleBtn) {
          toggleBtn.disabled = true;
          toggleBtn.textContent = '☰ ' + (typeof i18n !== 'undefined' ? i18n.t('taImpToggleResults') || 'Results' : 'Results') + ' (0)';
          toggleBtn.classList.remove('is-active');
        }

        const panel = document.getElementById('ta-imp-search-results-panel');
        if (panel) panel.style.display = 'none';

        const listEl = document.getElementById('ta-imp-search-results-list');
        if (listEl) listEl.innerHTML = '';

        const hl = document.getElementById('ta-imp-highlights');
        if (hl) hl.innerHTML = '';

        _taImportSearchMatches = [];
        _taImportSearchAllMatches = [];
        _taImportSearchIdx = -1;
      } else {
        taImportUpdateHighlights();
      }

      taImportUpdateInsertBtn();
      taImportUpdatePageIndicator(1);
    }

    function taImportGetPageFromMap(pageMap, charOffset) {
      if (!pageMap || pageMap.length === 0) {
        return { page: 1, total: 1, isEstimated: false };
      }
      let low = 0;
      let high = pageMap.length - 1;
      let best = 0;
      while (low <= high) {
        const mid = (low + high) >> 1;
        if (pageMap[mid].offset <= charOffset) {
          best = mid;
          low = mid + 1;
        } else {
          high = mid - 1;
        }
      }
      const total = pageMap._totalPages || (pageMap[pageMap.length - 1] ? pageMap[pageMap.length - 1].page : 1);
      return {
        page: pageMap[best] ? pageMap[best].page : 1,
        total: total,
        isEstimated: false
      };
    }

    function taImportGetPageAtOffset(charOffset) {
      const res = taImportGetPageFromMap(_taImportPageMap, charOffset);
      res.total = _taImportTotalPages;
      res.isEstimated = _taImportIsEstimatedPages;
      return res;
    }

    function taImportUpdatePageIndicator(forcedPage) {
      const ind = document.getElementById('ta-imp-page-indicator');
      const input = document.getElementById('ta-imp-page-input');
      const ta = document.getElementById('ta-imp-text');
      if (!ind || !ta) return;

      let pageNum = forcedPage;
      if (!pageNum) {
        const offset = ta.selectionStart || 0;
        const info = taImportGetPageAtOffset(offset);
        pageNum = info.page;
      }

      const estLabel = _taImportIsEstimatedPages ? ' ~' : '';
      ind.textContent = `p. ${pageNum} / ${_taImportTotalPages}${estLabel}`;
      if (input && document.activeElement !== input) {
        input.value = pageNum;
        input.max = _taImportTotalPages;
      }
    }

    function taImportJumpToPageInput() {
      const input = document.getElementById('ta-imp-page-input');
      if (!input || !input.value) return;
      const targetPage = parseInt(input.value, 10);
      if (isNaN(targetPage) || targetPage < 1) return;
      taImportJumpToPage(targetPage);
    }

    function taImportJumpToPage(targetPage) {
      if (!_taImportPageMap || !_taImportPageMap.length) return;
      let match = _taImportPageMap.find(item => item.page === targetPage);
      if (!match) {
        match = _taImportPageMap.reduce((prev, curr) => Math.abs(curr.page - targetPage) < Math.abs(prev.page - targetPage) ? curr : prev);
      }
      if (match) {
        const ta = document.getElementById('ta-imp-text');
        if (ta) {
          ta.focus();
          ta.setSelectionRange(match.offset, match.offset + match.length);
          taImportScrollToPos(match.offset);
          taImportUpdateInsertBtn();
          taImportUpdatePageIndicator(match.page);
        }
      }
    }

    function taImportUpdateInsertBtn() {
      const ta = document.getElementById('ta-imp-text');
      const btn = document.getElementById('ta-imp-confirm-btn');
      if (!ta || !btn) return;
      if (!_taImportRawText) {
        btn.disabled = true;
        btn.textContent = typeof i18n !== 'undefined' ? (i18n.t('taImpImportBtn') || 'Import') : 'Import';
        return;
      }
      btn.disabled = false;
      if (ta.selectionStart === ta.selectionEnd) {
        btn.textContent = typeof i18n !== 'undefined' ? (i18n.t('taImpImportAll') || 'Import all') : 'Import all';
      } else {
        btn.textContent = typeof i18n !== 'undefined' ? (i18n.t('taImpImportSelection') || 'Import selection') : 'Import selection';
      }
    }

    function taImportToggleSearchScope() {
      _taImportSearchScope = (_taImportSearchScope === 'all_books') ? 'this_book' : 'all_books';
      taImportUpdateSearchScopeUI();
      taImportSearchRun(true);
    }

    function taImportUpdateSearchScopeUI() {
      const scopeBtn = document.getElementById('ta-imp-scope-btn');
      const searchInput = document.getElementById('ta-imp-search-input');
      const isAll = (_taImportSearchScope === 'all_books');
      if (scopeBtn) {
        scopeBtn.classList.toggle('is-all-books', isAll);
        scopeBtn.textContent = isAll
          ? (typeof i18n !== 'undefined' ? i18n.t('taImpScopeAllBooks') || ' All Books' : ' All Books')
          : (typeof i18n !== 'undefined' ? i18n.t('taImpScopeThisBook') || ' This Book' : ' This Book');
      }
      if (searchInput) {
        searchInput.placeholder = isAll
          ? (typeof i18n !== 'undefined' ? i18n.t('taImpSearchAllPlaceholder') || 'Search all books in library… (↵ to search)' : 'Search all books in library… (↵ to search)')
          : (typeof i18n !== 'undefined' ? i18n.t('taImpSearchPlaceholder') || 'Search in book… (↵ or click Search)' : 'Search in book… (↵ or click Search)');
      }
    }

    async function taImportPopulateBookShortcuts() {
      const select = document.getElementById('ta-imp-book-shortcut');
      const folderSelect = document.getElementById('ta-imp-folder-select');
      if (!select) return;

      _taImportBooks = [];
      _taImportFolders = [];
      _taImportCurrentFolder = '';
      select.innerHTML = '<option value="">' + (typeof i18n !== 'undefined' ? i18n.t('taImpBooksFolderPrompt') : 'Books folder…') + '</option>';
      select.style.display = 'none';

      const canList = !!(window.Desktop && Desktop.isElectron && Desktop.isElectron() && typeof (Desktop.listByPath || Desktop.listFiles) === 'function');
      if (!canList) return;

      try {
        const result = (typeof Desktop.listByPath === 'function')
          ? await Desktop.listByPath('customBooks', '', {
              extensions: ['.epub', '.mobi', '.docx', '.odt', '.pdf', '.html', '.htm', '.xhtml', '.txt'],
              recursive: true,
              includeDirectories: true
            })
          : await Desktop.listFiles('customBooks', {
              extensions: ['.epub', '.mobi', '.docx', '.odt', '.pdf', '.html', '.htm', '.xhtml', '.txt']
            });

        const files = result && result.ok && Array.isArray(result.files) ? result.files : [];
        if (!files.length) return;

        const folderSet = new Set();
        files.forEach(file => {
          if (file.isDirectory) {
            const dirRel = (file.relativePath || file.filename || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
            if (dirRel) folderSet.add(dirRel);
            return;
          }
          const relPath = (file.relativePath || file.filename || '').replace(/\\/g, '/');
          const pathParts = relPath.split('/');
          const baseName = pathParts.pop();
          const folder = pathParts.join('/');
          if (folder) folderSet.add(folder);

          _taImportBooks.push({
            id: 'customBooks:' + relPath,
            fileName: baseName,
            relativePath: relPath,
            folder: folder || '',
            target: 'customBooks',
            label: String(baseName || '').replace(/\.(epub|mobi|docx|odt|pdf|html?|xhtml|txt)$/i, '')
          });
        });

        _taImportFolders = Array.from(folderSet).sort();

        if (folderSelect) {
          folderSelect.innerHTML = '';
          const optAll = document.createElement('option');
          optAll.value = '';
          optAll.textContent = typeof i18n !== 'undefined' ? i18n.t('taImpAllFolders') : ' All Folders';
          folderSelect.appendChild(optAll);

          const optRoot = document.createElement('option');
          optRoot.value = '/';
          optRoot.textContent = typeof i18n !== 'undefined' ? i18n.t('taImpRootFolder') : ' / (Root)';
          folderSelect.appendChild(optRoot);

          _taImportFolders.forEach(f => {
            const opt = document.createElement('option');
            opt.value = f;
            opt.textContent = ' ' + f;
            folderSelect.appendChild(opt);
          });
          folderSelect.value = '';
        }

        taImportRenderBooksForCurrentFolder();
        select.style.display = 'block';
      } catch (error) {
        console.warn('Could not list customBooks for import shortcuts:', error);
      }
    }

    function taImportRenderBooksForCurrentFolder() {
      const select = document.getElementById('ta-imp-book-shortcut');
      const folderSelect = document.getElementById('ta-imp-folder-select');
      const upBtn = document.getElementById('ta-imp-folder-up-btn');
      const breadcrumbsEl = document.getElementById('ta-imp-breadcrumbs');
      const countEl = document.getElementById('ta-imp-book-count');
      if (!select) return;

      const promptText = typeof i18n !== 'undefined' ? i18n.t('taImpBooksFolderPrompt') : 'Books folder…';
      select.innerHTML = '<option value="">' + promptText + '</option>';

      let filteredBooks = [];
      if (_taImportCurrentFolder === '') {
        filteredBooks = _taImportBooks;
      } else if (_taImportCurrentFolder === '/') {
        filteredBooks = _taImportBooks.filter(b => !b.folder);
      } else {
        filteredBooks = _taImportBooks.filter(b => b.folder === _taImportCurrentFolder || b.folder.startsWith(_taImportCurrentFolder + '/'));
      }

      if (filteredBooks.length > 0 || _taImportBooks.length > 0) {
        const optAll = document.createElement('option');
        optAll.value = '__all_books__';
        optAll.textContent = typeof i18n !== 'undefined' ? i18n.t('taImpScopeAllBooks') : ' All Books';
        select.appendChild(optAll);
      }

      if (_taImportCurrentFolder === '') {
        const groups = {};
        _taImportBooks.forEach(b => {
          const k = b.folder || '';
          if (!groups[k]) groups[k] = [];
          groups[k].push(b);
        });
        const gKeys = Object.keys(groups).sort((a, b) => (!a ? -1 : !b ? 1 : a.localeCompare(b)));
        gKeys.forEach(k => {
          if (!k) {
            groups[k].forEach(book => {
              const opt = document.createElement('option');
              opt.value = book.relativePath;
              opt.textContent = book.label || book.fileName;
              select.appendChild(opt);
            });
          } else {
            const grp = document.createElement('optgroup');
            grp.label = ' ' + k;
            groups[k].forEach(book => {
              const opt = document.createElement('option');
              opt.value = book.relativePath;
              opt.textContent = book.label || book.fileName;
              grp.appendChild(opt);
            });
            select.appendChild(grp);
          }
        });
      } else if (_taImportCurrentFolder === '/') {
        filteredBooks = _taImportBooks.filter(b => !b.folder);
        filteredBooks.forEach(book => {
          const opt = document.createElement('option');
          opt.value = book.relativePath;
          opt.textContent = book.label || book.fileName;
          select.appendChild(opt);
        });
      } else {
        filteredBooks = _taImportBooks.filter(b => b.folder === _taImportCurrentFolder || b.folder.startsWith(_taImportCurrentFolder + '/'));
        filteredBooks.forEach(book => {
          const opt = document.createElement('option');
          opt.value = book.relativePath;
          opt.textContent = book.label || book.fileName;
          select.appendChild(opt);
        });
      }

      if (countEl) {
        countEl.textContent = filteredBooks.length + ' book' + (filteredBooks.length !== 1 ? 's' : '');
      }

      if (breadcrumbsEl) {
        breadcrumbsEl.innerHTML = '';
        const rootCrumb = document.createElement('span');
        rootCrumb.className = 'ta-imp-crumb ta-imp-crumb-root';
        rootCrumb.textContent = 'Books';
        rootCrumb.onclick = () => taImportSelectFolder('');
        breadcrumbsEl.appendChild(rootCrumb);

        if (_taImportCurrentFolder && _taImportCurrentFolder !== '/') {
          const parts = _taImportCurrentFolder.split('/');
          let acc = '';
          parts.forEach((p, idx) => {
            acc += (acc ? '/' : '') + p;
            const sep = document.createTextNode(' > ');
            breadcrumbsEl.appendChild(sep);
            const crumb = document.createElement('span');
            crumb.className = 'ta-imp-crumb';
            crumb.textContent = p;
            const targetAcc = acc;
            crumb.onclick = () => taImportSelectFolder(targetAcc);
            breadcrumbsEl.appendChild(crumb);
          });
        }
      }

      if (folderSelect) {
        folderSelect.value = _taImportCurrentFolder;
      }

      if (upBtn) {
        upBtn.disabled = !_taImportCurrentFolder || _taImportCurrentFolder === '/';
      }
    }

    function taImportSelectFolder(folderPath) {
      _taImportCurrentFolder = folderPath || '';
      taImportRenderBooksForCurrentFolder();
    }

    function taImportFolderUp() {
      if (!_taImportCurrentFolder || _taImportCurrentFolder === '/') {
        _taImportCurrentFolder = '';
      } else {
        const parts = _taImportCurrentFolder.split('/');
        parts.pop();
        _taImportCurrentFolder = parts.length > 0 ? parts.join('/') : '/';
      }
      taImportRenderBooksForCurrentFolder();
    }

    async function taImportLoadShortcutBook() {
      const select = document.getElementById('ta-imp-book-shortcut');
      if (!select || !select.value) return;
      const selectedPath = select.value;

      if (selectedPath === '__all_books__') {
        _taImportSearchScope = 'all_books';
        taImportUpdateSearchScopeUI();
        const searchInput = document.getElementById('ta-imp-search-input');
        if (searchInput) searchInput.focus();
        return;
      }

      const selectedBook = _taImportBooks.find(book => book.relativePath === selectedPath);
      const label = selectedBook ? selectedBook.label : select.options[select.selectedIndex].textContent;
      const bookId = 'customBooks:' + selectedPath;

      if (window._taBookTextCache && window._taBookTextCache.has(bookId)) {
        const cached = window._taBookTextCache.get(bookId);
        _taImportCurrentBookId = cached.id;
        taImportApplyText(cached.text, cached.fileName || cached.label);
        return;
      }

      try {
        select.disabled = true;
        const fileInput = document.getElementById('ta-imp-file-input');
        if (fileInput) fileInput.value = '';

        const ta = document.getElementById('ta-imp-text');
        if (ta) ta.value = 'Loading ' + label + '…';

        const titleEl = document.getElementById('ta-imp-title');
        if (titleEl) titleEl.textContent = ' Loading…';

        const lowerPath = selectedPath.toLowerCase();
        const result = await Desktop.readByPath('customBooks', selectedPath, { encoding: 'base64' });
        if (!result || !result.ok || !result.content) throw new Error(result && result.error ? result.error : 'Could not read book file.');
        const binary = atob(result.content);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        let text;
        if (lowerPath.endsWith('.epub')) {
          text = await taEpubExtractTextAsync(bytes.buffer);
        } else if (lowerPath.endsWith('.mobi')) {
          text = await taMobiExtractTextAsync(bytes.buffer);
        } else if (lowerPath.endsWith('.docx')) {
          text = await taDocxExtractTextAsync(bytes.buffer);
        } else if (lowerPath.endsWith('.odt')) {
          text = await taOdtExtractTextAsync(bytes.buffer);
        } else if (lowerPath.endsWith('.pdf')) {
          text = await taPdfExtractTextAsync(bytes.buffer);
        } else {
          text = taImportHtmlToText(new TextDecoder('utf-8').decode(bytes));
        }
        if (!text) throw new Error('The selected book did not produce readable text.');
        _taImportCurrentBookId = bookId;
        taImportApplyText(text, selectedBook ? selectedBook.fileName : label);
      } catch (error) {
        const ta = document.getElementById('ta-imp-text');
        if (ta) ta.value = ' Could not load book: ' + (error && error.message ? error.message : String(error));
      } finally {
        select.disabled = false;
      }
    }

    function taOpenImport() {
      searchOpenImport();
    }

    function taCloseImport() {
      if (_taImportSearchTimer) {
        clearTimeout(_taImportSearchTimer);
        _taImportSearchTimer = null;
      }
      _taImportCurrentSearchToken = ++_taImportSearchTokenSeq;
      const overlay = document.getElementById('ta-import-overlay');
      if (overlay) overlay.classList.remove('active');
      if (typeof window.taImportDocClose === 'function') window.taImportDocClose();
      window._conImportTextCallback = null;
    }

    function taImportFileLoaded(evt) {
      const file = evt.target.files[0];
      if (!file) return;

      const shortcutSelect = document.getElementById('ta-imp-book-shortcut');
      if (shortcutSelect) shortcutSelect.value = '';

      const ta = document.getElementById('ta-imp-text');
      if (ta) ta.value = 'Reading file…';

      const titleEl = document.getElementById('ta-imp-title');
      if (titleEl) titleEl.textContent = ' Reading…';

      const lowerName = file.name.toLowerCase();
      const isEpub = lowerName.endsWith('.epub');
      const isMobi = lowerName.endsWith('.mobi');
      const isDocx = lowerName.endsWith('.docx');
      const isOdt = lowerName.endsWith('.odt');
      const isPdf = lowerName.endsWith('.pdf');
      const isBinary = isEpub || isMobi || isDocx || isOdt || isPdf;
      const reader = new FileReader();
      reader.onload = e => {
        try {
          if (isEpub) {
            taEpubExtractTextAsync(e.target.result).then(text => {
              _taImportCurrentBookId = 'file:' + file.name;
              taImportApplyText(text, file.name);
            }).catch(err => {
              if (ta) ta.value = ' EPUB error: ' + err.message;
            });
          } else if (isMobi) {
            taMobiExtractTextAsync(e.target.result).then(text => {
              _taImportCurrentBookId = 'file:' + file.name;
              taImportApplyText(text, file.name);
            }).catch(err => {
              if (ta) ta.value = ' MOBI error: ' + err.message;
            });
          } else if (isDocx) {
            taDocxExtractTextAsync(e.target.result).then(text => {
              _taImportCurrentBookId = 'file:' + file.name;
              taImportApplyText(text, file.name);
            }).catch(err => {
              if (ta) ta.value = ' DOCX error: ' + err.message;
            });
          } else if (isOdt) {
            taOdtExtractTextAsync(e.target.result).then(text => {
              _taImportCurrentBookId = 'file:' + file.name;
              taImportApplyText(text, file.name);
            }).catch(err => {
              if (ta) ta.value = ' ODT error: ' + err.message;
            });
          } else if (isPdf) {
            taPdfExtractTextAsync(e.target.result).then(text => {
              _taImportCurrentBookId = 'file:' + file.name;
              taImportApplyText(text, file.name);
            }).catch(err => {
              if (ta) ta.value = ' PDF error: ' + err.message;
            });
          } else {
            _taImportCurrentBookId = 'file:' + file.name;
            taImportApplyText(taImportHtmlToText(e.target.result), file.name);
          }
        } catch (err) {
          if (ta) ta.value = ' Could not read file: ' + err.message;
        }
      };
      if (isBinary) reader.readAsArrayBuffer(file);
      else reader.readAsText(file, 'UTF-8');
    }

    // ---- PalmDOC LZ77 & MOBI extraction ----
    function taMobiDecompressPalmDoc(buf) {
      const out = [];
      let i = 0;
      const len = buf.length;
      while (i < len) {
        const byte = buf[i++];
        if (byte === 0x00) {
          out.push(0x00);
        } else if (byte >= 0x01 && byte <= 0x08) {
          for (let j = 0; j < byte && i < len; j++) {
            out.push(buf[i++]);
          }
        } else if (byte >= 0x09 && byte <= 0x7f) {
          out.push(byte);
        } else if (byte >= 0x80 && byte <= 0xbf) {
          if (i >= len) break;
          const byte2 = buf[i++];
          const distance = (((byte & 0x1f) << 8) | byte2) >> 3;
          const count = (byte2 & 0x07) + 3;
          const start = out.length - distance;
          for (let j = 0; j < count; j++) {
            out.push(out[start + j]);
          }
        } else {
          out.push(0x20);
          out.push(byte ^ 0x80);
        }
      }
      return new Uint8Array(out);
    }

    async function taMobiExtractTextAsync(arrayBuffer) {
      const view = new DataView(arrayBuffer);
      const buf = new Uint8Array(arrayBuffer);
      if (buf.length < 78) throw new Error('File too small to be a valid MOBI book.');

      const numRecords = view.getUint16(76, false);
      if (numRecords === 0 || buf.length < 78 + numRecords * 8) {
        throw new Error('Invalid Palm database header in MOBI file.');
      }

      const recordOffsets = [];
      for (let r = 0; r < numRecords; r++) {
        recordOffsets.push(view.getUint32(78 + r * 8, false));
      }

      // Check for embedded EPUB in records (KF8 hybrid)
      for (let r = 1; r < numRecords; r++) {
        const off = recordOffsets[r];
        if (off + 4 <= buf.length) {
          if (buf[off] === 0x50 && buf[off + 1] === 0x4b && buf[off + 2] === 0x03 && buf[off + 3] === 0x04) {
            try {
              return await taEpubExtractTextAsync(arrayBuffer.slice(off));
            } catch (_) {}
          }
        }
      }

      const r0Offset = recordOffsets[0];
      const r0End = numRecords > 1 ? recordOffsets[1] : buf.length;
      const r0View = new DataView(arrayBuffer, r0Offset, r0End - r0Offset);

      const compression = r0View.getUint16(0, false);
      const textRecordCount = r0View.getUint16(8, false);

      if (compression !== 1 && compression !== 2) {
        throw new Error('Unsupported MOBI compression scheme (' + compression + ').');
      }

      const textChunks = [];
      const maxRecords = Math.min(textRecordCount, numRecords - 1);
      for (let r = 1; r <= maxRecords; r++) {
        const start = recordOffsets[r];
        const end = r + 1 < numRecords ? recordOffsets[r + 1] : buf.length;
        if (start >= buf.length || end <= start) continue;
        const recordBytes = buf.slice(start, end);
        if (compression === 1) {
          textChunks.push(recordBytes);
        } else if (compression === 2) {
          textChunks.push(taMobiDecompressPalmDoc(recordBytes));
        }
      }

      const totalLen = textChunks.reduce((acc, c) => acc + c.length, 0);
      const merged = new Uint8Array(totalLen);
      let offset = 0;
      for (const c of textChunks) {
        merged.set(c, offset);
        offset += c.length;
      }

      let rawHtml = '';
      try {
        rawHtml = new TextDecoder('utf-8').decode(merged);
      } catch (_) {
        rawHtml = new TextDecoder('windows-1252').decode(merged);
      }

      return taImportHtmlToText(rawHtml);
    }

    // ---- ZIP / EPUB extraction ----
    function taZipParse(arrayBuffer) {
      const buf = new Uint8Array(arrayBuffer);
      const view = new DataView(arrayBuffer);
      const u16 = o => view.getUint16(o, true);
      const u32 = o => view.getUint32(o, true);
      let eocd = -1;
      for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65558); i--) {
        if (u32(i) === 0x06054b50) { eocd = i; break; }
      }
      if (eocd === -1) throw new Error('Not a valid ZIP/EPUB file.');
      const cdOffset = u32(eocd + 16);
      const cdCount = u16(eocd + 10);
      const entries = [];
      let pos = cdOffset;
      for (let i = 0; i < cdCount; i++) {
        if (u32(pos) !== 0x02014b50) break;
        const compMethod = u16(pos + 10);
        const compSize = u32(pos + 20);
        const nameLen = u16(pos + 28);
        const extraLen = u16(pos + 30);
        const commentLen = u16(pos + 32);
        const localOffset = u32(pos + 42);
        const name = new TextDecoder('utf-8').decode(buf.slice(pos + 46, pos + 46 + nameLen));
        entries.push({ name, compMethod, compSize, localOffset });
        pos += 46 + nameLen + extraLen + commentLen;
      }
      return { entries, buf, view, u16, u32 };
    }

    async function taDecompressDeflate(compressedBytes) {
      const ds = new DecompressionStream('deflate-raw');
      const writer = ds.writable.getWriter();
      const reader = ds.readable.getReader();
      writer.write(compressedBytes);
      writer.close();
      const chunks = [];
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
      }
      const total = chunks.reduce((s, c) => s + c.length, 0);
      const out = new Uint8Array(total);
      let off = 0;
      for (const c of chunks) { out.set(c, off); off += c.length; }
      return out;
    }

    async function taEpubExtractTextAsync(arrayBuffer) {
      const zip = taZipParse(arrayBuffer);
      const { buf, view, u16, u32 } = zip;
      async function extractBytes(entry) {
        const lh = entry.localOffset;
        const lNameLen = u16(lh + 26);
        const lExtraLen = u16(lh + 28);
        const dataStart = lh + 30 + lNameLen + lExtraLen;
        const compressed = buf.slice(dataStart, dataStart + entry.compSize);
        if (entry.compMethod === 0) return compressed;
        if (entry.compMethod === 8) return await taDecompressDeflate(compressed);
        throw new Error('Unsupported compression: ' + entry.compMethod);
      }
      async function extractText(entry) {
        return new TextDecoder('utf-8').decode(await extractBytes(entry));
      }
      const containerEntry = zip.entries.find(e => e.name === 'META-INF/container.xml');
      let opfPath = null;
      if (containerEntry) {
        const m = (await extractText(containerEntry)).match(/full-path="([^"]+\.opf)"/i);
        if (m) opfPath = m[1];
      }
      let orderedHtmlEntries = [];
      if (opfPath) {
        const opfEntry = zip.entries.find(e => e.name === opfPath);
        if (opfEntry) {
          const opfXml = await extractText(opfEntry);
          const manifest = {};
          const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
          let mm;
          const manifestRe = /<item[^>]+id="([^"]+)"[^>]+href="([^"]+)"[^>]*>/gi;
          while ((mm = manifestRe.exec(opfXml)) !== null) manifest[mm[1]] = opfDir + mm[2];
          const spineRe = /<itemref[^>]+idref="([^"]+)"/gi;
          let sm;
          while ((sm = spineRe.exec(opfXml)) !== null) {
            const href = manifest[sm[1]];
            if (href) {
              const e = zip.entries.find(en => en.name === href || en.name === href.replace(/^\//, ''));
              if (e) orderedHtmlEntries.push(e);
            }
          }
        }
      }
      if (!orderedHtmlEntries.length) {
        orderedHtmlEntries = zip.entries.filter(e =>
          /\.(xhtml|html|htm)$/i.test(e.name) && !e.name.includes('toc') && !e.name.includes('nav')
        ).sort((a, b) => a.name.localeCompare(b.name));
      }
      const parts = [];
      for (const entry of orderedHtmlEntries) parts.push(taImportHtmlToText(await extractText(entry)));
      return parts.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
    }

    function taEpubExtractText(arrayBuffer) {
      taEpubExtractTextAsync(arrayBuffer).then(text => {
        const titleEl = document.getElementById('ta-imp-title');
        const fileLabel = titleEl ? titleEl.textContent.replace(' ', '') : 'Book';
        taImportApplyText(text, fileLabel);
      }).catch(err => {
        const ta = document.getElementById('ta-imp-text');
        if (ta) ta.value = ' EPUB error: ' + err.message;
      });
      return '';
    }

    function taUnescapeXml(str) {
      return String(str || '')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'");
    }

    async function taDocxExtractTextAsync(arrayBuffer) {
      const zip = taZipParse(arrayBuffer);
      const docEntry = zip.entries.find(e => e.name === 'word/document.xml');
      if (!docEntry) throw new Error('Invalid DOCX file: word/document.xml not found.');

      async function extractBytes(entry) {
        const lh = entry.localOffset;
        const lNameLen = zip.u16(lh + 26);
        const lExtraLen = zip.u16(lh + 28);
        const dataStart = lh + 30 + lNameLen + lExtraLen;
        const compressed = zip.buf.slice(dataStart, dataStart + entry.compSize);
        if (entry.compMethod === 0) return compressed;
        if (entry.compMethod === 8) return await taDecompressDeflate(compressed);
        throw new Error('Unsupported compression: ' + entry.compMethod);
      }

      const xmlBytes = await extractBytes(docEntry);
      const xml = new TextDecoder('utf-8').decode(xmlBytes);

      let pageNum = 1;
      let pageBreakFound = false;
      const paragraphs = [];

      const pRegex = /<w:p\b[\s\S]*?<\/w:p>/gi;
      let pMatch;
      while ((pMatch = pRegex.exec(xml)) !== null) {
        const pXml = pMatch[0];
        const hasBreak = /<w:pageBreakBefore\b/i.test(pXml) ||
          /<w:br\b[^>]*w:type="page"/i.test(pXml) ||
          /<w:lastRenderedPageBreak\b/i.test(pXml);

        if (hasBreak) {
          pageBreakFound = true;
          pageNum++;
          paragraphs.push(`[p. ${pageNum}]`);
        }

        let pText = '';
        const runRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\/>|<w:br\b(?![^>]*w:type="page")[^>]*\/>/gi;
        let rMatch;
        while ((rMatch = runRegex.exec(pXml)) !== null) {
          if (rMatch[1] !== undefined) {
            pText += taUnescapeXml(rMatch[1]);
          } else if (rMatch[0].includes('w:tab')) {
            pText += '\t';
          } else if (rMatch[0].includes('w:br')) {
            pText += '\n';
          }
        }
        if (pText.trim().length > 0) {
          paragraphs.push(pText.trim());
        }
      }

      let text = paragraphs.join('\n\n');
      if (pageBreakFound) {
        text = `[p. 1]\n\n` + text;
      }
      return text.replace(/\n{3,}/g, '\n\n').trim();
    }

    async function taOdtExtractTextAsync(arrayBuffer) {
      const zip = taZipParse(arrayBuffer);
      const contentEntry = zip.entries.find(e => e.name === 'content.xml');
      if (!contentEntry) throw new Error('Invalid ODT file: content.xml not found.');

      async function extractBytes(entry) {
        const lh = entry.localOffset;
        const lNameLen = zip.u16(lh + 26);
        const lExtraLen = zip.u16(lh + 28);
        const dataStart = lh + 30 + lNameLen + lExtraLen;
        const compressed = zip.buf.slice(dataStart, dataStart + entry.compSize);
        if (entry.compMethod === 0) return compressed;
        if (entry.compMethod === 8) return await taDecompressDeflate(compressed);
        throw new Error('Unsupported compression: ' + entry.compMethod);
      }

      const xmlBytes = await extractBytes(contentEntry);
      const xml = new TextDecoder('utf-8').decode(xmlBytes);

      let pageNum = 1;
      let pageBreakFound = false;
      const paragraphs = [];

      const pRegex = /<text:(p|h)\b[\s\S]*?<\/text:\1>/gi;
      let pMatch;
      while ((pMatch = pRegex.exec(xml)) !== null) {
        const pXml = pMatch[0];
        const hasBreak = /<text:soft-page-break\b/i.test(pXml) ||
          /fo:break-before="page"/i.test(pXml) ||
          /fo:break-after="page"/i.test(pXml);

        if (hasBreak) {
          pageBreakFound = true;
          pageNum++;
          paragraphs.push(`[p. ${pageNum}]`);
        }

        let pText = pXml
          .replace(/<text:s\b[^>]*text:c="(\d+)"[^>]*\/>/gi, (_, count) => ' '.repeat(parseInt(count, 10) || 1))
          .replace(/<text:s\b[^>]*\/>/gi, ' ')
          .replace(/<text:tab\b[^>]*\/>/gi, '\t')
          .replace(/<text:line-break\b[^>]*\/>/gi, '\n')
          .replace(/<[^>]+>/g, '');
        pText = taUnescapeXml(pText).trim();
        if (pText.length > 0) {
          paragraphs.push(pText);
        }
      }

      let text = paragraphs.join('\n\n');
      if (pageBreakFound) {
        text = `[p. 1]\n\n` + text;
      }
      return text.replace(/\n{3,}/g, '\n\n').trim();
    }

    async function taPdfExtractTextAsync(arrayBuffer) {
      const ensurePdf = (typeof window !== 'undefined' && typeof window.conEnsurePdfjsLib === 'function')
        ? window.conEnsurePdfjsLib
        : (typeof conEnsurePdfjsLib === 'function' ? conEnsurePdfjsLib : null);
      if (!ensurePdf) throw new Error('PDF.js library is not available.');
      const pdfjsLib = await ensurePdf();
      const loadingTask = pdfjsLib.getDocument(
        (typeof window.conPdfGetDocumentParams === 'function')
          ? window.conPdfGetDocumentParams({ data: arrayBuffer })
          : {
              data: arrayBuffer,
              standardFontDataUrl: new URL('../modules/standard_fonts/', location.href).href,
              wasmUrl: new URL('../modules/wasm/', location.href).href
            }
      );
      const pdfDoc = await loadingTask.promise;
      const numPages = pdfDoc.numPages;
      const pageTexts = [];

      for (let p = 1; p <= numPages; p++) {
        const page = await pdfDoc.getPage(p);
        const content = await page.getTextContent();
        const strings = [];
        for (const item of content.items) {
          if (item.str !== undefined) {
            strings.push(item.str);
            if (item.hasEOL) strings.push('\n');
          }
        }
        const pageStr = strings.join(' ').replace(/[ \t]+/g, ' ').replace(/\n /g, '\n').trim();
        pageTexts.push(`[p. ${p}]\n\n${pageStr}`);
      }

      return pageTexts.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
    }

    function taImportHtmlToText(html) {
      // Strip <img> and <source> tags before parsing to avoid browser ERR_FILE_NOT_FOUND for relative book images
      const sanitizedHtml = String(html || '')
        .replace(/<img\b[^>]*>/gi, '')
        .replace(/<source\b[^>]*>/gi, '');
      const tmp = document.createElement('div');
      tmp.innerHTML = sanitizedHtml;

      // Extract explicit page breaks: epub:type="pagebreak", role="doc-pagebreak", .pagebreak, etc.
      tmp.querySelectorAll('[epub\\:type="pagebreak"], [role="doc-pagebreak"], .pagebreak, .page-break, .pagenumber, [data-page]').forEach(el => {
        let pNum = el.getAttribute('title') || el.getAttribute('aria-label') || el.getAttribute('data-page') || (el.textContent || '').trim();
        if (!pNum && el.id) {
          const m = el.id.match(/(?:page|p)[-_]?(\d+)/i);
          if (m) pNum = m[1];
        }
        if (pNum) {
          el.insertAdjacentText('afterend', `\n\n[p. ${pNum}]\n\n`);
        }
      });

      // Anchors with page id e.g. <a id="page12"/>
      tmp.querySelectorAll('a[id^="page"], a[id^="p_"], a[id^="p-"]').forEach(el => {
        const m = (el.id || '').match(/^(?:page|p)[-_]?(\d+)$/i);
        if (m && !el.dataset.pageHandled) {
          el.dataset.pageHandled = '1';
          el.insertAdjacentText('afterend', `\n\n[p. ${m[1]}]\n\n`);
        }
      });

      tmp.querySelectorAll('p, div, br, h1, h2, h3, h4, h5, h6, li, tr, blockquote').forEach(el => {
        el.insertAdjacentText('afterend', '\n');
      });
      tmp.querySelectorAll('script, style, noscript').forEach(el => el.remove());
      return tmp.innerText
        .replace(/\r\n/g, '\n')
        .replace(/[ \t]+/g, ' ')
        .replace(/\n{3,}/g, '\n\n')
        .trim();
    }

    function searchOpenImport() {
      const fileInput = document.getElementById('ta-imp-file-input');
      if (fileInput) fileInput.value = '';

      const bsEl = document.getElementById('ta-imp-book-shortcut');
      if (bsEl) { bsEl.value = ''; bsEl.style.display = 'none'; }

      const ta = document.getElementById('ta-imp-text');
      if (ta) ta.value = '';

      const searchInput = document.getElementById('ta-imp-search-input');
      if (searchInput) searchInput.value = '';

      const searchCount = document.getElementById('ta-imp-search-count');
      if (searchCount) searchCount.textContent = '';

      const titleEl = document.getElementById('ta-imp-title');
      if (titleEl) titleEl.textContent = ' Import Book';

      const prevBtn = document.getElementById('ta-imp-search-prev');
      if (prevBtn) prevBtn.disabled = true;

      const nextBtn = document.getElementById('ta-imp-search-next');
      if (nextBtn) nextBtn.disabled = true;

      const toggleBtn = document.getElementById('ta-imp-search-toggle-btn');
      if (toggleBtn) {
        toggleBtn.disabled = true;
        toggleBtn.textContent = '☰ ' + (typeof i18n !== 'undefined' ? i18n.t('taImpToggleResults') || 'Results' : 'Results') + ' (0)';
        toggleBtn.classList.remove('is-active');
      }

      const panel = document.getElementById('ta-imp-search-results-panel');
      if (panel) panel.style.display = 'none';

      const listEl = document.getElementById('ta-imp-search-results-list');
      if (listEl) listEl.innerHTML = '';

      const pageInd = document.getElementById('ta-imp-page-indicator');
      if (pageInd) pageInd.textContent = 'p. - / -';

      const pageInput = document.getElementById('ta-imp-page-input');
      if (pageInput) pageInput.value = '';

      const hl = document.getElementById('ta-imp-highlights');
      if (hl) hl.innerHTML = '';

      if (_taImportSearchTimer) {
        clearTimeout(_taImportSearchTimer);
        _taImportSearchTimer = null;
      }
      _taImportCurrentSearchToken = ++_taImportSearchTokenSeq;
      _taImportRawText = '';
      _taImportLowerText = '';
      _taImportCurrentBookId = '';
      _taImportSearchMatches = [];
      _taImportSearchAllMatches = [];
      _taImportSearchIdx = -1;
      _taImportPageMap = [];
      _taImportTotalPages = 1;
      _taImportIsEstimatedPages = false;

      _taImportSearchScope = 'all_books';
      taImportUpdateSearchScopeUI();

      taImportUpdateInsertBtn();

      const overlay = document.getElementById('ta-import-overlay');
      if (overlay) overlay.classList.add('active');

      taImportPopulateBookShortcuts();

      if (searchInput) searchInput.focus();
    }

    function taImportSearchRun(immediate) {
      if (_taImportSearchTimer) {
        clearTimeout(_taImportSearchTimer);
        _taImportSearchTimer = null;
      }

      if (!immediate) {
        _taImportSearchTimer = setTimeout(() => {
          _taImportSearchTimer = null;
          taImportSearchRun(true);
        }, 150);
        return;
      }

      const queryInput = document.getElementById('ta-imp-search-input');
      const query = queryInput ? queryInput.value : '';
      const countEl = document.getElementById('ta-imp-search-count');
      const toggleBtn = document.getElementById('ta-imp-search-toggle-btn');
      const panel = document.getElementById('ta-imp-search-results-panel');
      const listEl = document.getElementById('ta-imp-search-results-list');
      const prevBtn = document.getElementById('ta-imp-search-prev');
      const nextBtn = document.getElementById('ta-imp-search-next');

      _taImportCurrentSearchToken = ++_taImportSearchTokenSeq;
      const token = _taImportCurrentSearchToken;

      _taImportSearchMatches = [];
      _taImportSearchAllMatches = [];
      _taImportSearchIdx = -1;

      if (!query || !query.trim()) {
        if (countEl) countEl.textContent = '';
        if (toggleBtn) {
          toggleBtn.disabled = true;
          toggleBtn.textContent = '☰ ' + (typeof i18n !== 'undefined' ? i18n.t('taImpToggleResults') || 'Results' : 'Results') + ' (0)';
          toggleBtn.classList.remove('is-active');
        }
        if (panel) panel.style.display = 'none';
        if (listEl) listEl.innerHTML = '';
        const hl = document.getElementById('ta-imp-highlights');
        if (hl) hl.innerHTML = '';
        if (prevBtn) prevBtn.disabled = true;
        if (nextBtn) nextBtn.disabled = true;
        return;
      }

      const q = query.trim();
      if (_taImportSearchScope === 'all_books' || (!_taImportRawText && (_taImportBooks.length > 0 || searchAvailableBooks.length > 0))) {
        taImportExecuteAllBooksSearch(q, token);
        return;
      }

      taImportExecuteSingleBookSearch(q);
    }

    function taImportExecuteSingleBookSearch(query) {
      const ta = document.getElementById('ta-imp-text');
      const countEl = document.getElementById('ta-imp-search-count');
      const toggleBtn = document.getElementById('ta-imp-search-toggle-btn');
      const panel = document.getElementById('ta-imp-search-results-panel');
      const listEl = document.getElementById('ta-imp-search-results-list');
      const prevBtn = document.getElementById('ta-imp-search-prev');
      const nextBtn = document.getElementById('ta-imp-search-next');

      if (!ta || !ta.value || !_taImportRawText) return;

      if (!_taImportLowerText || _taImportLowerText.length !== _taImportRawText.length) {
        _taImportLowerText = _taImportRawText.toLowerCase();
      }

      const lower = _taImportLowerText;
      const q = query.toLowerCase();
      const qLen = query.length;
      let pos = 0;
      const MAX_MATCHES = 5000;
      while (pos < lower.length) {
        const idx = lower.indexOf(q, pos);
        if (idx === -1) break;
        _taImportSearchMatches.push(idx);
        pos = idx + 1;
        if (_taImportSearchMatches.length >= MAX_MATCHES) break;
      }

      const totalMatches = _taImportSearchMatches.length;
      const hasMatches = totalMatches > 0;
      if (prevBtn) prevBtn.disabled = !hasMatches;
      if (nextBtn) nextBtn.disabled = !hasMatches;

      if (toggleBtn) {
        toggleBtn.disabled = !hasMatches;
        toggleBtn.textContent = '☰ ' + (typeof i18n !== 'undefined' ? i18n.t('taImpToggleResults') || 'Results' : 'Results') + ' (' + totalMatches + ')';
      }

      if (listEl) {
        if (panel && panel.style.display !== 'none') {
          taImportRenderSearchResultsList();
        } else {
          listEl.dataset.dirty = 'true';
        }
      }

      if (hasMatches) {
        _taImportSearchIdx = -1;
        const hl = document.getElementById('ta-imp-highlights');
        if (hl) hl.innerHTML = '';
        if (countEl) {
          const matchPrompt = (totalMatches === 1)
            ? (typeof i18n !== 'undefined' && i18n.t('taImpMatchFoundPrompt') ? i18n.t('taImpMatchFoundPrompt') : '1 match — press Enter ↵')
            : (typeof i18n !== 'undefined' && i18n.t('taImpMatchesFoundPrompt') ? i18n.t('taImpMatchesFoundPrompt').replace('{count}', totalMatches) : `${totalMatches} matches — press Enter ↵`);
          countEl.textContent = matchPrompt;
        }
      } else {
        _taImportSearchIdx = -1;
        if (countEl) countEl.textContent = typeof i18n !== 'undefined' ? i18n.t('taImpNoResults') || 'No matches found' : 'No matches found';
        if (panel) panel.style.display = 'none';
        if (toggleBtn) toggleBtn.classList.remove('is-active');
        const hl = document.getElementById('ta-imp-highlights');
        if (hl) hl.innerHTML = '';
      }
    }

    function taImportRenderSearchResultsList() {
      const listEl = document.getElementById('ta-imp-search-results-list');
      if (!listEl) return;
      listEl.dataset.dirty = 'false';

      if (!listEl.dataset.delegationAttached) {
        listEl.dataset.delegationAttached = 'true';
        listEl.addEventListener('click', function (e) {
          const item = e.target.closest('.ta-imp-search-item');
          if (!item) return;
          if (item.dataset.allMatchIdx !== undefined) {
            const idx = parseInt(item.dataset.allMatchIdx, 10);
            if (!isNaN(idx)) taImportSelectAllBooksMatch(idx, { focusTa: true });
          } else if (item.dataset.matchIdx !== undefined) {
            const idx = parseInt(item.dataset.matchIdx, 10);
            if (!isNaN(idx)) taImportSelectSearchResult(idx, { focusTa: true });
          }
        });
      }

      const totalMatches = _taImportSearchMatches.length;
      if (!totalMatches) {
        listEl.innerHTML = `<div style="padding:10px 12px;color:#888;font-size:0.85rem;">${typeof i18n !== 'undefined' ? i18n.t('taImpNoResults') || 'No matches found.' : 'No matches found.'}</div>`;
        return;
      }

      const queryInput = document.getElementById('ta-imp-search-input');
      const q = queryInput ? queryInput.value.trim() : '';
      const qLen = q.length || 1;
      const MAX_PREVIEW = 100;
      const countToRender = Math.min(totalMatches, MAX_PREVIEW);
      const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
      const text = _taImportRawText;
      const textLen = text.length;

      let html = '';
      for (let idx = 0; idx < countToRender; idx++) {
        const offset = _taImportSearchMatches[idx];
        const pageInfo = taImportGetPageAtOffset(offset);
        const beforeStart = offset > 45 ? offset - 45 : 0;
        const afterEnd = (offset + qLen + 45 < textLen) ? offset + qLen + 45 : textLen;
        const rawBefore = text.substring(beforeStart, offset).replace(/[\r\n]+/g, ' ');
        const rawMatch = text.substring(offset, offset + qLen).replace(/[\r\n]+/g, ' ');
        const rawAfter = text.substring(offset + qLen, afterEnd).replace(/[\r\n]+/g, ' ');

        html += `<div class="ta-imp-search-item${idx === _taImportSearchIdx ? ' is-active' : ''}" data-match-idx="${idx}">` +
          `<span class="ta-imp-search-badge">#${idx + 1}</span>` +
          `<span class="ta-imp-search-page">p. ${pageInfo.page}${pageInfo.isEstimated ? '~' : ''}</span>` +
          `<span class="ta-imp-search-snippet">…${esc(rawBefore)}<mark class="ta-search-mark">${esc(rawMatch)}</mark>${esc(rawAfter)}…</span>` +
        `</div>`;
      }
      if (totalMatches > MAX_PREVIEW) {
        const moreLabel = typeof i18n !== 'undefined' && i18n.t
          ? (i18n.t('taImpShowingFirstMatches') || 'Showing first {shown} of {total} matches').replace('{shown}', MAX_PREVIEW).replace('{total}', totalMatches)
          : `Showing first ${MAX_PREVIEW} of ${totalMatches} matches`;
        html += `<div style="padding:6px 10px;font-size:0.75rem;color:#666;font-style:italic;background:#f9f9f6;border-radius:4px;border:1px dashed #ccc;">` +
          esc(moreLabel) + ' (↵ / ▲ / ▼)' +
        `</div>`;
      }
      listEl.innerHTML = html;
    }

    async function taImportExecuteAllBooksSearch(query, token) {
      if (_taImportIsSearchingAll) return;
      _taImportIsSearchingAll = true;

      const countEl = document.getElementById('ta-imp-search-count');
      const toggleBtn = document.getElementById('ta-imp-search-toggle-btn');
      const panel = document.getElementById('ta-imp-search-results-panel');
      const listEl = document.getElementById('ta-imp-search-results-list');
      const prevBtn = document.getElementById('ta-imp-search-prev');
      const nextBtn = document.getElementById('ta-imp-search-next');

      if (query.length < 2) {
        _taImportIsSearchingAll = false;
        const minPrompt = typeof i18n !== 'undefined' ? (i18n.t('taImpMinCharsPrompt') || 'Type at least 2 characters…') : 'Type at least 2 characters…';
        if (countEl) countEl.textContent = minPrompt;
        if (toggleBtn) {
          toggleBtn.disabled = true;
          toggleBtn.textContent = '☰ ' + (typeof i18n !== 'undefined' ? i18n.t('taImpToggleResults') || 'Results' : 'Results') + ' (0)';
          toggleBtn.classList.remove('is-active');
        }
        if (panel) panel.style.display = 'none';
        if (listEl) listEl.innerHTML = '';
        const hl = document.getElementById('ta-imp-highlights');
        if (hl) hl.innerHTML = '';
        if (prevBtn) prevBtn.disabled = true;
        if (nextBtn) nextBtn.disabled = true;
        return;
      }

      if (countEl) countEl.textContent = typeof i18n !== 'undefined' ? i18n.t('taImpSearchingAll') || 'Searching all books…' : 'Searching all books…';
      if (listEl) listEl.innerHTML = '<div style="padding:12px;color:#666;font-size:0.85rem;">⏳ Searching library…</div>';
      if (panel) panel.style.display = 'block';
      if (toggleBtn) toggleBtn.classList.add('is-active');

      _taImportSearchAllMatches = [];
      _taImportSearchIdx = -1;

      const booksSource = (_taImportBooks && _taImportBooks.length > 0) ? _taImportBooks : searchAvailableBooks;
      const booksToSearch = _taImportCurrentFolder
        ? booksSource.filter(b => b.folder === _taImportCurrentFolder || (b.folder && b.folder.startsWith(_taImportCurrentFolder + '/')))
        : booksSource.filter(b => b.id !== '__all_books__');

      const lowerQ = query.toLowerCase();
      const qLen = query.length;
      const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

      try {
        window._taBookTextCache = window._taBookTextCache || new Map();
        const booksWithMatches = new Set();

        for (let i = 0; i < booksToSearch.length; i += 4) {
          if (token !== _taImportCurrentSearchToken) return;
          const chunk = booksToSearch.slice(i, i + 4);
          await Promise.all(chunk.map(async book => {
            if (token !== _taImportCurrentSearchToken) return;
            const bookId = book.id || ('customBooks:' + (book.relativePath || book.path));
            const relPath = book.relativePath || book.path;
            const target = book.target || 'customBooks';
            let cached = window._taBookTextCache.get(bookId);

            if (!cached) {
              try {
                const raw = await searchReadShortcutBook(relPath, target);
                if (raw) {
                  const proc = taImportProcessBookText(raw);
                  cached = {
                    id: bookId,
                    label: book.label,
                    fileName: book.fileName,
                    path: relPath,
                    folder: book.folder,
                    text: proc.text,
                    lowerText: proc.text.toLowerCase(),
                    pageMap: proc.pageMap,
                    totalPages: proc.totalPages,
                    isEstimated: proc.isEstimated
                  };
                  window._taBookTextCache.set(bookId, cached);
                }
              } catch (e) {
                console.warn('Could not read book during all-books search:', relPath, e);
              }
            }

            if (!cached || !cached.text) return;
            if (!cached.lowerText) cached.lowerText = cached.text.toLowerCase();

            const bLower = cached.lowerText;
            let idx = bLower.indexOf(lowerQ);
            while (idx !== -1) {
              _taImportSearchAllMatches.push({
                bookId: cached.id,
                bookLabel: cached.label,
                bookFileName: cached.fileName,
                offset: idx,
                isEstimated: cached.isEstimated
              });
              booksWithMatches.add(cached.id);
              if (_taImportSearchAllMatches.length >= 500) break;
              idx = bLower.indexOf(lowerQ, idx + 1);
            }
          }));
        }

        if (token !== _taImportCurrentSearchToken) return;

        const matchCount = _taImportSearchAllMatches.length;
        if (toggleBtn) {
          toggleBtn.textContent = '☰ ' + (typeof i18n !== 'undefined' ? i18n.t('taImpToggleResults') || 'Results' : 'Results') + ` (${matchCount})`;
          toggleBtn.disabled = matchCount === 0;
        }

        if (listEl) {
          if (!listEl.dataset.delegationAttached) {
            listEl.dataset.delegationAttached = 'true';
            listEl.addEventListener('click', function (e) {
              const item = e.target.closest('.ta-imp-search-item');
              if (!item) return;
              if (item.dataset.allMatchIdx !== undefined) {
                const idx = parseInt(item.dataset.allMatchIdx, 10);
                if (!isNaN(idx)) taImportSelectAllBooksMatch(idx);
              } else if (item.dataset.matchIdx !== undefined) {
                const idx = parseInt(item.dataset.matchIdx, 10);
                if (!isNaN(idx)) taImportSelectSearchResult(idx);
              }
            });
          }

          if (matchCount === 0) {
            listEl.innerHTML = `<div style="padding:12px;color:#888;font-size:0.85rem;">${typeof i18n !== 'undefined' ? i18n.t('taImpNoResults') || 'No matches found.' : 'No matches found.'}</div>`;
            if (countEl) countEl.textContent = typeof i18n !== 'undefined' ? i18n.t('taImpNoResults') || 'No matches' : 'No matches';
            if (prevBtn) prevBtn.disabled = true;
            if (nextBtn) nextBtn.disabled = true;
            return;
          }

          const MAX_PREVIEW = 100;
          const countToRender = Math.min(matchCount, MAX_PREVIEW);
          let html = '';

          for (let idx = 0; idx < countToRender; idx++) {
            const m = _taImportSearchAllMatches[idx];
            const cached = window._taBookTextCache.get(m.bookId);
            const bText = cached ? cached.text : '';
            const bTextLen = bText.length;
            const pageInfo = cached ? taImportGetPageFromMap(cached.pageMap, m.offset) : { page: 1, isEstimated: false };

            const beforeStart = m.offset > 45 ? m.offset - 45 : 0;
            const afterEnd = (m.offset + qLen + 45 < bTextLen) ? m.offset + qLen + 45 : bTextLen;
            const rawBefore = bText.substring(beforeStart, m.offset).replace(/[\r\n]+/g, ' ');
            const rawMatch = bText.substring(m.offset, m.offset + qLen).replace(/[\r\n]+/g, ' ');
            const rawAfter = bText.substring(m.offset + qLen, afterEnd).replace(/[\r\n]+/g, ' ');

            html += `<div class="ta-imp-search-item${idx === 0 ? ' is-active' : ''}" data-all-match-idx="${idx}">` +
              `<span class="ta-imp-search-badge">#${idx + 1}</span>` +
              `<span class="ta-imp-search-book-tag" title="${esc(m.bookLabel)}"> ${esc(m.bookLabel)}</span>` +
              `<span class="ta-imp-search-page">p. ${pageInfo.page}${m.isEstimated ? '~' : ''}</span>` +
              `<span class="ta-imp-search-snippet">…${esc(rawBefore)}<mark class="ta-search-mark">${esc(rawMatch)}</mark>${esc(rawAfter)}…</span>` +
            `</div>`;
          }

          if (matchCount > MAX_PREVIEW) {
            const moreLabel = typeof i18n !== 'undefined' && i18n.t
              ? (i18n.t('taImpShowingFirstMatches') || 'Showing first {shown} of {total} matches').replace('{shown}', MAX_PREVIEW).replace('{total}', matchCount)
              : `Showing first ${MAX_PREVIEW} of ${matchCount} matches`;
            html += `<div style="padding:6px 10px;font-size:0.75rem;color:#666;font-style:italic;background:#f9f9f6;border-radius:4px;border:1px dashed #ccc;">` +
              esc(moreLabel) + ' (↵ / ▲ / ▼)' +
            `</div>`;
          }

          listEl.innerHTML = html;
        }

        if (countEl) {
          const bookWord = booksWithMatches.size !== 1 ? 'books' : 'book';
          const matchWord = matchCount !== 1 ? 'matches' : 'match';
          countEl.textContent = `${matchCount} ${matchWord} in ${booksWithMatches.size} ${bookWord} — press Enter ↵`;
        }

        if (prevBtn) prevBtn.disabled = matchCount === 0;
        if (nextBtn) nextBtn.disabled = matchCount === 0;

        _taImportSearchIdx = -1;
        const hl = document.getElementById('ta-imp-highlights');
        if (hl) hl.innerHTML = '';
      } finally {
        _taImportIsSearchingAll = false;
      }
    }

    function taImportSelectAllBooksMatch(idx, options = {}) {
      if (idx < 0 || idx >= _taImportSearchAllMatches.length) return;
      _taImportSearchIdx = idx;
      const match = _taImportSearchAllMatches[idx];
      const queryInput = document.getElementById('ta-imp-search-input');
      const query = queryInput ? queryInput.value.trim() : '';

      const activeItem = document.querySelector('#ta-imp-search-results-list .ta-imp-search-item.is-active');
      if (activeItem) activeItem.classList.remove('is-active');
      const targetItem = document.querySelector(`#ta-imp-search-results-list .ta-imp-search-item[data-all-match-idx="${idx}"]`);
      if (targetItem) targetItem.classList.add('is-active');
      taImportScrollActiveSearchResultIntoView();

      if (_taImportCurrentBookId !== match.bookId) {
        const cached = window._taBookTextCache ? window._taBookTextCache.get(match.bookId) : null;
        if (cached) {
          _taImportCurrentBookId = cached.id;
          taImportApplyText(cached.text, cached.fileName || cached.label, { preserveSearch: true });
          const sel = document.getElementById('ta-imp-book-shortcut');
          if (sel) {
            const rel = cached.path || cached.id.replace('customBooks:', '');
            sel.value = rel;
          }
        }
      }

      const ta = document.getElementById('ta-imp-text');
      if (ta) {
        if (options && options.focusTa) {
          ta.focus();
        }
        ta.setSelectionRange(match.offset, match.offset + query.length);
      }
      taImportUpdateInsertBtn();
      taImportUpdatePageIndicator();

      const countEl = document.getElementById('ta-imp-search-count');
      if (countEl) {
        countEl.textContent = `${idx + 1} / ${_taImportSearchAllMatches.length} (${match.bookLabel})`;
      }
      taImportUpdateHighlights();
      taImportScrollToActiveMatch();
    }

    function taImportToggleSearchResults() {
      const panel = document.getElementById('ta-imp-search-results-panel');
      const toggleBtn = document.getElementById('ta-imp-search-toggle-btn');
      const listEl = document.getElementById('ta-imp-search-results-list');
      const totalMatches = (_taImportSearchScope === 'all_books') ? _taImportSearchAllMatches.length : _taImportSearchMatches.length;
      if (!panel || !toggleBtn || !totalMatches) return;
      const isHidden = panel.style.display === 'none';
      if (isHidden) {
        if (_taImportSearchScope !== 'all_books' && listEl && listEl.dataset.dirty === 'true') {
          taImportRenderSearchResultsList();
        }
        panel.style.display = 'block';
        toggleBtn.classList.add('is-active');
        taImportScrollActiveSearchResultIntoView();
      } else {
        panel.style.display = 'none';
        toggleBtn.classList.remove('is-active');
      }
    }

    function taImportSelectSearchResult(idx, options = {}) {
      if (idx < 0 || idx >= _taImportSearchMatches.length) return;
      _taImportSearchIdx = idx;
      const queryInput = document.getElementById('ta-imp-search-input');
      const query = queryInput ? queryInput.value.trim() : '';
      taImportSearchHighlight(query.length, options);
      taImportUpdateActiveSearchResultCard();
      if (options && options.focusTa) {
        const ta = document.getElementById('ta-imp-text');
        if (ta) ta.focus();
      }
    }

    function taImportUpdateActiveSearchResultCard() {
      const activeItem = document.querySelector('#ta-imp-search-results-list .ta-imp-search-item.is-active');
      if (activeItem) activeItem.classList.remove('is-active');
      const targetItem = document.querySelector(`#ta-imp-search-results-list .ta-imp-search-item[data-match-idx="${_taImportSearchIdx}"]`);
      if (targetItem) targetItem.classList.add('is-active');
      taImportScrollActiveSearchResultIntoView();
    }

    function taImportScrollActiveSearchResultIntoView() {
      const panel = document.getElementById('ta-imp-search-results-panel');
      const active = panel ? panel.querySelector('.ta-imp-search-item.is-active') : null;
      if (active && panel && panel.style.display !== 'none') {
        active.scrollIntoView({ block: 'nearest' });
      }
    }

    function taImportSearchStep(dir) {
      if (_taImportSearchScope === 'all_books') {
        if (!_taImportSearchAllMatches || !_taImportSearchAllMatches.length) return;
        const total = _taImportSearchAllMatches.length;
        let newIdx;
        if (_taImportSearchIdx === -1) {
          newIdx = dir >= 0 ? 0 : total - 1;
        } else {
          newIdx = (_taImportSearchIdx + dir + total) % total;
        }
        taImportSelectAllBooksMatch(newIdx);
        return;
      }
      if (!_taImportSearchMatches || !_taImportSearchMatches.length) return;
      const total = _taImportSearchMatches.length;
      let newIdx;
      if (_taImportSearchIdx === -1) {
        newIdx = dir >= 0 ? 0 : total - 1;
      } else {
        newIdx = (_taImportSearchIdx + dir + total) % total;
      }
      taImportSelectSearchResult(newIdx);
    }

    function taImportScrollToPos(pos) {
      const ta = document.getElementById('ta-imp-text');
      const hl = document.getElementById('ta-imp-highlights');
      if (!ta) return;
      const textLen = (_taImportRawText || ta.value || '').length || 1;
      const ratio = Math.min(1, Math.max(0, pos / textLen));
      const maxScroll = Math.max(0, ta.scrollHeight - ta.clientHeight);
      const targetScroll = Math.round(ratio * maxScroll);
      ta.scrollTop = targetScroll;
      if (hl) hl.scrollTop = targetScroll;
    }

    function taImportScrollToActiveMatch() {
      const ta = document.getElementById('ta-imp-text');
      const hl = document.getElementById('ta-imp-highlights');
      if (!ta) return;

      if (hl) {
        const activeMark = hl.querySelector('.ta-match-active');
        if (activeMark) {
          const markRect = activeMark.getBoundingClientRect();
          const hlRect = hl.getBoundingClientRect();
          // Exact pixel distance from top of the scroll container to the mark
          const markAbsoluteTop = (markRect.top - hlRect.top) + hl.scrollTop;
          const targetScroll = Math.max(0, Math.round(markAbsoluteTop - (ta.clientHeight / 2) + 20));
          ta.scrollTop = targetScroll;
          hl.scrollTop = targetScroll;
          return;
        }
      }

      // Fallback: character-length proportional calculation
      let start = -1;
      if (_taImportSearchScope === 'all_books') {
        if (_taImportSearchAllMatches && _taImportSearchAllMatches[_taImportSearchIdx]) {
          start = _taImportSearchAllMatches[_taImportSearchIdx].offset;
        }
      } else {
        if (_taImportSearchMatches && _taImportSearchMatches[_taImportSearchIdx] !== undefined) {
          start = _taImportSearchMatches[_taImportSearchIdx];
        }
      }
      if (start >= 0) {
        taImportScrollToPos(start);
      }
    }

    function taImportSearchHighlight(len, options = {}) {
      const ta = document.getElementById('ta-imp-text');
      if (!ta) return;
      const start = _taImportSearchMatches[_taImportSearchIdx];
      if (typeof start !== 'number') return;
      if (options && options.focusTa) {
        ta.focus();
      }
      ta.setSelectionRange(start, start + len);
      taImportUpdateInsertBtn();
      const countEl = document.getElementById('ta-imp-search-count');
      if (countEl) countEl.textContent = (_taImportSearchIdx + 1) + ' / ' + _taImportSearchMatches.length;
      taImportUpdatePageIndicator();
      taImportUpdateHighlights();
      taImportScrollToActiveMatch();
    }

    function taImportUpdateHighlights() {
      const hl = document.getElementById('ta-imp-highlights');
      if (!hl) return;

      const queryInput = document.getElementById('ta-imp-search-input');
      const q = queryInput ? queryInput.value.trim() : '';

      if (!q || !_taImportRawText) {
        hl.innerHTML = '';
        return;
      }

      const text = _taImportRawText;
      const qLen = q.length;
      const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

      let activeOffset = -1;
      let matchesToMark = [];

      if (_taImportSearchScope === 'all_books') {
        if (!_taImportSearchAllMatches || !_taImportSearchAllMatches.length || _taImportSearchIdx < 0) {
          hl.innerHTML = '';
          return;
        }
        const activeMatch = _taImportSearchAllMatches[_taImportSearchIdx];
        if (!activeMatch) {
          hl.innerHTML = '';
          return;
        }
        activeOffset = activeMatch.offset;
        const targetBookId = activeMatch.bookId || _taImportCurrentBookId;
        matchesToMark = _taImportSearchAllMatches
          .filter(m => m.bookId === targetBookId || (!m.bookId && !targetBookId))
          .map(m => m.offset)
          .sort((a, b) => a - b);
      } else {
        if (!_taImportSearchMatches || !_taImportSearchMatches.length || _taImportSearchIdx < 0) {
          hl.innerHTML = '';
          return;
        }
        activeOffset = _taImportSearchMatches[_taImportSearchIdx];
        matchesToMark = _taImportSearchMatches;
      }

      if (!matchesToMark.length) {
        hl.innerHTML = '';
        return;
      }

      if (activeOffset >= 0 && matchesToMark.indexOf(activeOffset) === -1) {
        matchesToMark.push(activeOffset);
        matchesToMark.sort((a, b) => a - b);
      }

      if (matchesToMark.length > 500) {
        const actPos = matchesToMark.indexOf(activeOffset);
        const center = actPos >= 0 ? actPos : 0;
        const startI = Math.max(0, center - 250);
        const endI = Math.min(matchesToMark.length, startI + 500);
        matchesToMark = matchesToMark.slice(startI, endI);
      }

      const parts = [];
      let last = 0;
      for (let i = 0; i < matchesToMark.length; i++) {
        const m = matchesToMark[i];
        if (m < last || m + qLen > text.length) continue;
        parts.push(esc(text.substring(last, m)));
        const isActive = (m === activeOffset);
        const cls = isActive ? 'ta-match-active' : 'ta-match-subtle';
        parts.push('<mark class="' + cls + '">' + esc(text.substring(m, m + qLen)) + '</mark>');
        last = m + qLen;
      }
      parts.push(esc(text.substring(last)));
      hl.innerHTML = parts.join('');

      const ta = document.getElementById('ta-imp-text');
      if (ta) {
        hl.scrollTop = ta.scrollTop;
        hl.scrollLeft = ta.scrollLeft;
      }
    }

    function taImportSearchKey(e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (_taImportSearchTimer) {
          clearTimeout(_taImportSearchTimer);
          _taImportSearchTimer = null;
          taImportSearchRun(true);
        }
        taImportSearchStep(e.shiftKey ? -1 : 1);
      } else if (e.key === 'Escape') {
        const queryInput = document.getElementById('ta-imp-search-input');
        if (queryInput && queryInput.value) {
          queryInput.value = '';
          taImportSearchRun(true);
        }
      }
    }

    function taImportConfirm() {
      const ta = document.getElementById('ta-imp-text');
      if (!ta || !_taImportRawText) return;

      let text = ta.value.substring(ta.selectionStart, ta.selectionEnd).trim();
      // If nothing selected, import all text
      if (!text) {
        text = _taImportRawText.trim();
      }

      if (!text) return;

      if (window._conImportTextCallback) {
        window._conImportTextCallback(text);
        taCloseImport();
        mdbToast(' Text imported into Constellation.');
      } else {
        const titleEl = document.getElementById('ta-imp-title');
        const fileLabel = titleEl ? titleEl.textContent.replace(' ', '') : 'Book';
        searchApplyBookText(text, fileLabel, '');
        taCloseImport();
        searchInitShortcutMenu();
        mdbToast(' Book imported. You can now search for words.');
      }
    }

    async function searchPerform() {
      const wordInput = document.getElementById('search-word');
      const word = wordInput ? wordInput.value.trim().toLowerCase() : '';
      if (!word) {
        mdbToast(' Please enter a word to search.');
        return;
      }

      const bookSelect = document.getElementById('search-book-select');
      if (bookSelect && bookSelect.value === '__all_books__') {
        await searchPerformAllBooks(word);
        return;
      }

      if (!searchBookText) {
        mdbToast(' Please import a book first.');
        return;
      }

      const scope = document.querySelector('input[name="search-scope"]:checked').value;
      searchResults = searchFindOccurrences(word, scope);
      searchRenderResults(word);
    }

    function searchFindOccurrencesInText(text, word, scope, bookTitle) {
      if (!word || !word.trim() || !text) return [];
      const results = [];
      const seenContexts = new Set();
      const lowerText = text.toLowerCase();
      const lowerWord = word.trim().toLowerCase();
      if (!lowerWord) return [];
      let index = lowerText.indexOf(lowerWord);

      while (index !== -1) {
        const actualWord = text.substring(index, index + word.length);
        let contextStart, contextEnd, contextText;

        if (scope === 'paragraph') {
          let pStart = text.lastIndexOf('\n\n', index);
          pStart = pStart === -1 ? 0 : pStart + 2;
          let pEnd = text.indexOf('\n\n', index + word.length);
          pEnd = pEnd === -1 ? text.length : pEnd;
          contextStart = pStart;
          contextEnd = pEnd;
          contextText = text.substring(pStart, pEnd);
        } else {
          const ctxWordLimit = (typeof getSearchContextWordLimit === 'function') ? getSearchContextWordLimit() : 200;
          let wordCount = 0;
          let startPos = index;
          while (startPos > 0 && wordCount < ctxWordLimit) {
            startPos--;
            if (text[startPos] === ' ' || text[startPos] === '\n') wordCount++;
          }
          wordCount = 0;
          let endPos = index + word.length;
          while (endPos < text.length && wordCount < ctxWordLimit) {
            endPos++;
            if (text[endPos] === ' ' || text[endPos] === '\n') wordCount++;
          }
          contextStart = startPos;
          contextEnd = endPos;
          contextText = text.substring(startPos, endPos);
        }

        if (!seenContexts.has(contextText.trim())) {
          seenContexts.add(contextText.trim());
          results.push({
            word: actualWord,
            startIndex: index,
            contextStart,
            contextEnd,
            contextText,
            paragraphStartIndex: 0,
            paragraphEndIndex: 0,
            bookTitle: bookTitle || ''
          });
        }
        index = lowerText.indexOf(lowerWord, index + Math.max(1, lowerWord.length));
      }
      return results;
    }

    async function searchPerformAllBooks(word) {
      const scopeEl = document.querySelector('input[name="search-scope"]:checked');
      const scope = scopeEl ? scopeEl.value : 'paragraph';
      searchSetBookStatus('Searching all library books…', 'is-loading');

      const allResults = [];
      window._taBookTextCache = window._taBookTextCache || new Map();

      for (const book of searchAvailableBooks) {
        if (book.id === '__all_books__') continue;
        let bookText = '';
        if (window._taBookTextCache.has(book.id)) {
          bookText = window._taBookTextCache.get(book.id).text;
        } else {
          try {
            const raw = await searchReadShortcutBook(book.path, book.target);
            if (raw) {
              const proc = taImportProcessBookText(raw);
              bookText = proc.text;
              window._taBookTextCache.set(book.id, {
                id: book.id,
                label: book.label,
                fileName: book.fileName,
                path: book.path,
                folder: book.folder,
                text: proc.text,
                pageMap: proc.pageMap,
                totalPages: proc.totalPages,
                isEstimated: proc.isEstimated
              });
            }
          } catch (e) {
            console.warn('Failed loading book for search:', book.path, e);
          }
        }
        if (bookText) {
          const occs = searchFindOccurrencesInText(bookText, word, scope, book.label);
          allResults.push(...occs);
        }
      }

      searchResults = allResults;
      searchRenderResults(word);
      searchSetBookStatus(`Found ${allResults.length} match${allResults.length !== 1 ? 'es' : ''} across ${searchAvailableBooks.length - 1} books.`);
    }

    function searchFindOccurrences(word, scope) {
      if (!word || !word.trim() || !searchBookText) return [];
      const results = [];
      const seenContexts = new Set();
      const lowerText = searchBookText.toLowerCase();
      const lowerWord = word.trim().toLowerCase();
      if (!lowerWord) return [];
      let index = lowerText.indexOf(lowerWord);

      while (index !== -1) {
        const actualWord = searchBookText.substring(index, index + word.length);
        let contextStart, contextEnd, contextText;

        if (scope === 'paragraph') {
          const paragraphIndex = searchFindParagraphIndex(index);
          if (paragraphIndex === -1) break;
          contextStart = searchParagraphs[paragraphIndex].start;
          contextEnd = searchParagraphs[paragraphIndex].end;
          contextText = searchBookText.substring(contextStart, contextEnd);
        } else { // within user-configured context word limit
          const ctxWordLimit = (typeof getSearchContextWordLimit === 'function') ? getSearchContextWordLimit() : 200;
          // Count words backwards
          let wordCount = 0;
          let startPos = index;
          while (startPos > 0 && wordCount < ctxWordLimit) {
            startPos--;
            if (searchBookText[startPos] === ' ' || searchBookText[startPos] === '\n') wordCount++;
          }

          // Count words forwards
          wordCount = 0;
          let endPos = index + word.length;
          while (endPos < searchBookText.length && wordCount < ctxWordLimit) {
            endPos++;
            if (searchBookText[endPos] === ' ' || searchBookText[endPos] === '\n') wordCount++;
          }

          contextStart = startPos;
          contextEnd = endPos;
          contextText = searchBookText.substring(startPos, endPos);
        }

        // Check if this context has already been seen
        if (!seenContexts.has(contextText.trim())) {
          seenContexts.add(contextText.trim());
          const paragraphStartIndex = searchFindParagraphIndexForRangeStart(contextStart);
          const paragraphEndIndex = searchFindParagraphIndexForRangeEnd(contextEnd);
          results.push({
            word: actualWord,
            startIndex: index,
            contextStart,
            contextEnd,
            contextText,
            paragraphStartIndex,
            paragraphEndIndex
          });
        }

        index = lowerText.indexOf(lowerWord, index + Math.max(1, lowerWord.length));
      }

      return results;
    }

    function searchGetParagraphPositionPercent(result) {
      if (!result || !searchParagraphs.length) return null;
      if (searchParagraphs.length === 1) return 0;
      const startIdx = Number.isFinite(result.paragraphStartIndex) ? result.paragraphStartIndex : 0;
      const endIdx = Number.isFinite(result.paragraphEndIndex) ? result.paragraphEndIndex : startIdx;
      const midIdx = (startIdx + endIdx) / 2;
      const ratio = midIdx / (searchParagraphs.length - 1);
      return Math.max(0, Math.min(100, Math.round(ratio * 100)));
    }

    function searchRenderResults(searchWord) {
      const resultsDiv = document.getElementById('search-results');
      resultsDiv.innerHTML = '';

      if (searchResults.length === 0) {
        resultsDiv.innerHTML = '<p>No results found.</p>';
        return;
      }

      searchResults.forEach((result, index) => {
        const div = document.createElement('div');
        div.className = 'search-result';
        div.dataset.searchIndex = String(index);
        const paraPct = searchGetParagraphPositionPercent(result);
        const paraInfo = paraPct === null ? '' : ` · Paragraph: ${paraPct}%`;
        const bookTag = result.bookTitle ? ` · ${result.bookTitle}` : '';
        const canAddPrevious = result.paragraphStartIndex > 0;
        const canAddNext = result.paragraphEndIndex < searchParagraphs.length - 1;
        div.innerHTML = `
          <div class="search-result-header">Result ${index + 1}: "${result.word}"${bookTag}${paraInfo}</div>
          <div class="search-result-context">
            <button class="search-result-expand" onclick="searchExpandResultParagraph(${index}, -1)" ${canAddPrevious ? '' : 'disabled'} title="Add previous paragraph">+</button>
            <div class="search-result-text">${searchRenderContextHtml(result.contextText, searchWord)}</div>
            <button class="search-result-expand" onclick="searchExpandResultParagraph(${index}, 1)" ${canAddNext ? '' : 'disabled'} title="Add next paragraph">+</button>
          </div>
        `;
        resultsDiv.appendChild(div);
      });
    }

    function searchClear() {
      document.getElementById('search-word').value = '';
      searchResetResults();
    }

    // ---- Search Context Menu ----
    let searchCtxIndex = -1;

    function searchCtxShow(e, index) {
      e.preventDefault();
      e.stopPropagation();
      searchCtxIndex = index;
      const menu = document.getElementById('search-ctx-menu');
      menu.dataset.searchIndex = String(index);
      menu.style.display = 'block';

      // Fixed-position menu should use viewport coordinates (clientX/clientY),
      // then clamp so it always stays visible.
      let x = typeof e.clientX === 'number' ? e.clientX : 0;
      let y = typeof e.clientY === 'number' ? e.clientY : 0;
      if ((x === 0 && y === 0) && e.target && e.target.getBoundingClientRect) {
        const r = e.target.getBoundingClientRect();
        x = r.left + 12;
        y = r.top + 12;
      }
      const pad = 8;
      const mw = menu.offsetWidth || 220;
      const mh = menu.offsetHeight || 120;
      x = Math.max(pad, Math.min(x, window.innerWidth - mw - pad));
      y = Math.max(pad, Math.min(y, window.innerHeight - mh - pad));
      menu.style.left = x + 'px';
      menu.style.top = y + 'px';
      menu.style.display = 'block';
    }

    function searchCtxClose() {
      const menu = document.getElementById('search-ctx-menu');
      if (menu) {
        menu.style.display = 'none';
        delete menu.dataset.searchIndex;
      }
      searchCtxIndex = -1;
    }

    // Delegated right-click handler (survives result re-renders)
    document.addEventListener('contextmenu', function (e) {
      const resultsContainer = e.target.closest('#search-results');
      if (!resultsContainer) return;
      const card = e.target.closest('.search-result');
      if (!card) return;
      const idx = parseInt(card.dataset.searchIndex, 10);
      if (Number.isNaN(idx)) return;
      searchCtxShow(e, idx);
    });

    // Close context menu when clicking elsewhere
    document.addEventListener('click', function (e) {
      if (!e.target.closest('#search-ctx-menu')) {
        searchCtxClose();
      }
    });


    // ================================================================
    // NEW SESSION — save-then-clear flow for all three sections
    // ================================================================
    let _newSection = null, _newData = null, _newBlob = null, _newTarget = null, _newFilename = null;

    function boardNewSession(section, options = {}) {
      let data, hasContent, blob, target, filename;

      if (section === 'constellation') {
        data = conBuildSessionData();
        hasContent = conSessionHasContent(data);
        const titleVal = window.conGetTitle ? window.conGetTitle() : '';
        filename = boardDefaultFileName('constellation', titleVal);
        data = boardBuildPersistedSessionData('constellation', data);
        blob = boardBuildSessionBlob(data, 'CONSTELLATION_SESSION_EXPORT');
        target = 'mindmaps';
      } else if (section === 'textanalysis') {
        data = taBuildSessionData();
        hasContent = taSessionHasContent(data);
        filename = boardDefaultFileName('textanalysis', taGetTitle() || _taCurrentFileName);
        data = boardBuildPersistedSessionData('textanalysis', data);
        blob = boardBuildSessionBlob(data, 'TEXTANALYSIS_SESSION_EXPORT');
        target = 'textualAnalyses';
      } else if (section === 'notes') {
        data = noteBuildSessionData();
        hasContent = noteSessionHasContent(data);
        filename = boardDefaultFileName('notes', data.title);
        blob = boardBuildSessionBlob(data, 'NOTES_SESSION_EXPORT');
        target = 'notes';
      } else { return; }

      const skipPrompt = options && (options.force || options.skipPrompt || options.skipConfirm);
      if (!hasContent || skipPrompt) { _boardNewSessionClear(section); return; }

      _newSection = section; _newData = data; _newBlob = blob;
      _newTarget = target; _newFilename = filename;
      const sectionName = section === 'constellation' ? 'Constellation'
        : section === 'textanalysis' ? 'Textual Analysis' : 'Notes';
      document.getElementById('new-session-label').textContent =
        'Save current ' + sectionName + ' before creating a new one?';
      document.getElementById('new-session-overlay').classList.add('active');
    }

    function conCloseSession() {
      const data = conBuildSessionData();
      if (!conSessionHasContent(data)) {
        _boardNewSessionClear('constellation');
        return;
      }
      document.getElementById('con-close-overlay').classList.add('active');
    }

    function conCloseCancel() {
      document.getElementById('con-close-overlay').classList.remove('active');
    }

    function conCloseDiscard() {
      document.getElementById('con-close-overlay').classList.remove('active');
      _boardNewSessionClear('constellation');
    }

    function conCloseSave() {
      document.getElementById('con-close-overlay').classList.remove('active');
      conSaveSession();
      _boardNewSessionClear('constellation');
    }

    function _boardNewSessionClear(section) {
      if (section === 'constellation') {
        if (typeof window.conClearAll === 'function') {
          window.conClearAll({ skipConfirm: true, resetTitle: true });
        } else if (typeof conClearAll === 'function') {
          conClearAll({ skipConfirm: true, resetTitle: true });
        }
        _conCurrentFileName = null;
        _conCurrentFolderName = null;
        global._conCurrentFileName = null;
        global._conCurrentFolderName = null;
        if (typeof bpSetFromEntryIds === 'function') bpSetFromEntryIds([]);
        else if (typeof bpSetFromEntryId === 'function') bpSetFromEntryId('');
        if (typeof boardResetSessionFileMeta === 'function') boardResetSessionFileMeta('constellation');
        if (typeof boardReportActiveFileContext === 'function') boardReportActiveFileContext();
      } else if (section === 'textanalysis') {
        if (typeof window.taClear === 'function') window.taClear();
        else if (typeof taClear === 'function') taClear();
      } else if (section === 'notes') {
        if (typeof window.noteClear === 'function') window.noteClear({ skipConfirm: true });
        else if (typeof noteClear === 'function') noteClear({ skipConfirm: true });
        _noteCurrentFileName = null;
      }
      boardStartNewSessionDate(section);
    }

    function _boardNewSessionReset() {
      _newSection = null; _newData = null; _newBlob = null;
      _newTarget = null; _newFilename = null;
      document.getElementById('new-session-overlay').classList.remove('active');
    }

    function newSessionConfirmSave() {
      const section = _newSection, data = _newData, blob = _newBlob,
        target = _newTarget, filename = _newFilename;
      _boardNewSessionReset();
      boardPersistLocalSession(section, data, { source: 'manual-save', name: filename });
      boardSetAutosaveFingerprint(section, data);
      if (section === 'constellation' && window.Desktop && Desktop.isElectron()) {
        sfnOpen(filename, blob, target, () => _boardNewSessionClear(section), {
          customSave: async function (requestedName) {
            const saved = await conSaveSessionFolderBundle(requestedName, data);
            mdbToast(' Saved: ' + saved.folderName + '/' + saved.filename);
            return saved.filename;
          }
        });
        return;
      }
      sfnOpen(filename, blob, target, () => _boardNewSessionClear(section));
    }

    function newSessionConfirmDiscard() {
      const section = _newSection;
      _boardNewSessionReset();
      _boardNewSessionClear(section);
    }

    function newSessionConfirmCancel() {
      _boardNewSessionReset();
    }

    // ================================================================
    // SHARED SAVE FILENAME DIALOG
    // ================================================================
    let _sfnBlob = null;
    let _sfnTarget = null;
    let _sfnOnDone = null;
    let _sfnCustomSave = null;

    function sfnOpen(defaultName, blob, target, onDone, options = {}) {
      _sfnBlob = blob;
      _sfnTarget = target || null;
      _sfnOnDone = (typeof onDone === 'function') ? onDone : null;
      _sfnCustomSave = options && typeof options.customSave === 'function' ? options.customSave : null;
      const input = document.getElementById('save-filename-input');
      input.value = defaultName;
      document.getElementById('save-filename-overlay').classList.add('active');
      setTimeout(() => {
        input.focus();
        input.select();
      }, 30);
    }

    async function sfnConfirm() {
      if (!_sfnBlob) return;
      let name = (document.getElementById('save-filename-input').value || 'session').trim();
      if (!name.endsWith('.js')) name = boardStripJsonExt(name) + '.js';

      if (_sfnCustomSave) {
        const saveFn = _sfnCustomSave;
        const resolvedName = await saveFn(name);
        _sfnBlob = null;
        _sfnCustomSave = null;
        const cb = _sfnOnDone; _sfnOnDone = null;
        sfnCancel();
        if (cb) cb(resolvedName || name);
        return;
      }

      if (_sfnTarget && window.Desktop && Desktop.isElectron()) {
        await Desktop.saveBlob(_sfnTarget, name, _sfnBlob);
        _sfnBlob = null;
        const cb = _sfnOnDone; _sfnOnDone = null;
        sfnCancel();
        if (cb) cb(name);
        return;
      }

      // Try File System API first (if available)
      if (window.showSaveFilePicker) {
        try {
          const handle = await window.showSaveFilePicker({
            suggestedName: name,
            types: [{
              description: 'JavaScript Files',
              accept: { 'text/javascript': ['.js'] }
            }]
          });
          const writable = await handle.createWritable();
          await writable.write(_sfnBlob);
          await writable.close();
          _sfnBlob = null;
          const cb = _sfnOnDone; _sfnOnDone = null;
          sfnCancel();
          if (cb) cb(name);
          return;
        } catch (err) {
          // User cancelled or error occurred, fall through to download
          if (err.name !== 'AbortError') {
            console.error('File System API error:', err);
          }
        }
      }

      // Fallback to standard download
      const a = document.createElement('a');
      a.href = URL.createObjectURL(_sfnBlob);
      a.download = name;
      a.click();
      URL.revokeObjectURL(a.href);
      _sfnBlob = null;
      const cb = _sfnOnDone; _sfnOnDone = null;
      sfnCancel();
      if (cb) cb(name);
    }

    function sfnCancel() {
      _sfnBlob = null;
      _sfnTarget = null;
      _sfnOnDone = null;
      _sfnCustomSave = null;
      document.getElementById('save-filename-overlay').classList.remove('active');
    }

    // ================================================================
    // SESSION DROP ZONES — drag & drop .json to load
    // ================================================================
    (function () {
      function initDropzone(zoneId, loadFn) {
        const zone = document.getElementById(zoneId);
        if (!zone) return;

        zone.addEventListener('dragenter', e => {
          e.preventDefault();
          zone.classList.add('drag-over');
        });
        zone.addEventListener('dragover', e => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          zone.classList.add('drag-over');
        });
        zone.addEventListener('dragleave', e => {
          // Only remove if leaving the zone itself, not a child
          if (!zone.contains(e.relatedTarget)) zone.classList.remove('drag-over');
        });
        zone.addEventListener('drop', e => {
          e.preventDefault();
          zone.classList.remove('drag-over');
          const file = e.dataTransfer.files[0];
          if (!file) return;
          if (!/\.(js|json)$/i.test(file.name || '')) {
            mdbToast(' Please drop a .js or .json session file.'); return;
          }
          const reader = new FileReader();
          reader.onload = ev => {
            let data;
            try { data = boardParseSessionText(ev.target.result); }
            catch { mdbToast(' Could not read file — make sure it is a valid session .js or .json file.'); return; }
            loadFn(data, file);
          };
          reader.readAsText(file);
        });
      }

      initDropzone('con-dropzone', (data, file) => {
        if (data._type !== 'constellation' && !String(data._type || '').endsWith('-constellation')) {
          mdbToast(' This file does not look like a Constellation save file.'); return;
        }
        _conCurrentFileName = global._conCurrentFileName = file && file.name ? (file.name.endsWith('.js') ? file.name : boardStripJsonExt(file.name) + '.js') : null;
        _conCurrentFolderName = global._conCurrentFolderName = null;
        _conRestoreSession(data);
        // Always update title from dropped filename
        const _conDAutoTitle = boardStripJsonExt((file && file.name) || '');
        if (_conDAutoTitle) {
          if (window.conSetTitle) window.conSetTitle(_conDAutoTitle);
          const _conDTitleEl = document.getElementById('con-title-input');
          if (_conDTitleEl) _conDTitleEl.value = _conDAutoTitle;
        }
        boardPersistLocalSession('constellation', data, {
          name: boardStripJsonExt(file && file.name)
        });
        boardSetAutosaveFingerprint('constellation', data);
        if (typeof boardReportActiveFileContext === 'function') boardReportActiveFileContext();
      });

      initDropzone('ta-dropzone', (data, file) => {
        if (data._type !== 'textanalysis') {
          mdbToast(' This file does not look like a Textual Analysis save file.'); return;
        }
        _taCurrentFileName = file && file.name ? (file.name.endsWith('.js') ? file.name : boardStripJsonExt(file.name) + '.js') : null;
        _taRestoreSession(data);
        // Always update title from dropped filename
        const _taDAutoTitle = boardStripJsonExt((file && file.name) || '');
        if (_taDAutoTitle) taSetTitle(_taDAutoTitle);
        boardPersistLocalSession('textanalysis', data, {
          name: boardStripJsonExt(file && file.name)
        });
        boardSetAutosaveFingerprint('textanalysis', data);
      });
    })();


  Board.io = Board.io || {};

  // Backward compatibility exports for HTML attributes & cross-module calls
  window.historySelectAll = global.historySelectAll = historySelectAll;
  window.historySetFilterDate = global.historySetFilterDate = historySetFilterDate;
  window.historySetFilterClass = global.historySetFilterClass = historySetFilterClass;
  window.historySetFilterText = global.historySetFilterText = historySetFilterText;
  window.historyClearFilters = global.historyClearFilters = historyClearFilters;
  window.historyArchiveSelected = global.historyArchiveSelected = historyArchiveSelected;
  window.historyUnarchiveSelected = global.historyUnarchiveSelected = historyUnarchiveSelected;
  window.historyZipSelected = global.historyZipSelected = historyZipSelected;
  window.historySetViewTab = global.historySetViewTab = historySetViewTab;
  window.historySetSort = global.historySetSort = historySetSort;
  window.historyRefreshList = global.historyRefreshList = historyRefreshList;
  window.openHistoryModal = global.openHistoryModal = openHistoryModal;
  window.closeHistoryModal = global.closeHistoryModal = closeHistoryModal;
  window.openVocabSearchModal = global.openVocabSearchModal = openVocabSearchModal;
  window.closeVocabSearchModal = global.closeVocabSearchModal = closeVocabSearchModal;
  window.historyExportSelected = global.historyExportSelected = historyExportSelected;
  window.historyDeleteSelected = global.historyDeleteSelected = historyDeleteSelected;
  window.historyDeleteAll = global.historyDeleteAll = historyDeleteAll;
  window.historyRenameCancel = global.historyRenameCancel = historyRenameCancel;
  window.historyRenameCommit = global.historyRenameCommit = historyRenameCommit;
  window.historyDeleteCancel = global.historyDeleteCancel = historyDeleteCancel;
  window.historyDeleteConfirm = global.historyDeleteConfirm = historyDeleteConfirm;
  window.historyDuplicateCancel = global.historyDuplicateCancel = historyDuplicateCancel;
  window.historyDuplicateCommit = global.historyDuplicateCommit = historyDuplicateCommit;
  window.historyPreviewClose = global.historyPreviewClose = historyPreviewClose;
  window.historyPreviewEntry = global.historyPreviewEntry = historyPreviewEntry;
  window.searchInitShortcutMenu = global.searchInitShortcutMenu = searchInitShortcutMenu;
  window.searchLoadShortcutBook = global.searchLoadShortcutBook = searchLoadShortcutBook;
  window.taImportLoadShortcutBook = global.taImportLoadShortcutBook = taImportLoadShortcutBook;
  window.taImportApplyText = global.taImportApplyText = taImportApplyText;
  window.taImportHtmlToText = global.taImportHtmlToText = taImportHtmlToText;
  window.taCloseImport = global.taCloseImport = taCloseImport;
  window.taImportFileLoaded = global.taImportFileLoaded = taImportFileLoaded;
  window.searchOpenImport = global.searchOpenImport = searchOpenImport;
  window.taImportSearchRun = global.taImportSearchRun = taImportSearchRun;
  window.taImportSearchStep = global.taImportSearchStep = taImportSearchStep;
  window.taImportSearchKey = global.taImportSearchKey = taImportSearchKey;
  window.taImportConfirm = global.taImportConfirm = taImportConfirm;
  window.taImportSelectFolder = global.taImportSelectFolder = taImportSelectFolder;
  window.taImportFolderUp = global.taImportFolderUp = taImportFolderUp;
  window.taImportToggleSearchResults = global.taImportToggleSearchResults = taImportToggleSearchResults;
  window.taImportRenderSearchResultsList = global.taImportRenderSearchResultsList = taImportRenderSearchResultsList;
  window.taImportSelectSearchResult = global.taImportSelectSearchResult = taImportSelectSearchResult;
  window.taImportUpdateHighlights = global.taImportUpdateHighlights = taImportUpdateHighlights;
  window.taImportScrollToActiveMatch = global.taImportScrollToActiveMatch = taImportScrollToActiveMatch;
  window.taImportJumpToPageInput = global.taImportJumpToPageInput = taImportJumpToPageInput;
  window.taImportJumpToPage = global.taImportJumpToPage = taImportJumpToPage;
  window.taMobiExtractTextAsync = global.taMobiExtractTextAsync = taMobiExtractTextAsync;
  window.taDocxExtractTextAsync = global.taDocxExtractTextAsync = taDocxExtractTextAsync;
  window.taOdtExtractTextAsync = global.taOdtExtractTextAsync = taOdtExtractTextAsync;
  window.taPdfExtractTextAsync = global.taPdfExtractTextAsync = taPdfExtractTextAsync;
  window.taImportToggleSearchScope = global.taImportToggleSearchScope = taImportToggleSearchScope;
  window.taImportSelectAllBooksMatch = global.taImportSelectAllBooksMatch = taImportSelectAllBooksMatch;
  window.searchPerformAllBooks = global.searchPerformAllBooks = searchPerformAllBooks;
  window.searchPerform = global.searchPerform = searchPerform;
  window.searchClear = global.searchClear = searchClear;
  window.searchCtxClose = global.searchCtxClose = searchCtxClose;
  window.boardNewSession = global.boardNewSession = boardNewSession;
  window.conCloseSession = global.conCloseSession = conCloseSession;
  window.conCloseCancel = global.conCloseCancel = conCloseCancel;
  window.conCloseDiscard = global.conCloseDiscard = conCloseDiscard;
  window.conCloseSave = global.conCloseSave = conCloseSave;
  window.newSessionConfirmSave = global.newSessionConfirmSave = newSessionConfirmSave;
  window.newSessionConfirmDiscard = global.newSessionConfirmDiscard = newSessionConfirmDiscard;
  window.newSessionConfirmCancel = global.newSessionConfirmCancel = newSessionConfirmCancel;
  window.sfnConfirm = global.sfnConfirm = sfnConfirm;
  window.sfnCancel = global.sfnCancel = sfnCancel;
  window.boardReportActiveFileContext = global.boardReportActiveFileContext = boardReportActiveFileContext;
  window.boardDefaultSessionName = global.boardDefaultSessionName = boardDefaultSessionName;
  window.boardDefaultFileName = global.boardDefaultFileName = boardDefaultFileName;
  window.boardBuildPersistedSessionData = global.boardBuildPersistedSessionData = boardBuildPersistedSessionData;
  window.boardPersistLocalSession = global.boardPersistLocalSession = boardPersistLocalSession;
  window.boardSetAutosaveFingerprint = global.boardSetAutosaveFingerprint = boardSetAutosaveFingerprint;
  window.boardSessionType = global.boardSessionType = boardSessionType;
  window.boardSectionLabel = global.boardSectionLabel = boardSectionLabel;
  window.boardSourceLabel = global.boardSourceLabel = boardSourceLabel;
  window.boardFormatWhen = global.boardFormatWhen = boardFormatWhen;
  window.boardConsumePendingOpenRequestFromQuery = global.boardConsumePendingOpenRequestFromQuery = boardConsumePendingOpenRequestFromQuery;
  window.historyInit = global.historyInit = historyInit;
  window.boardResetSessionFileMeta = global.boardResetSessionFileMeta = boardResetSessionFileMeta;
  window.boardMakeSessionId = global.boardMakeSessionId = boardMakeSessionId;
  window.boardSanitizeFilenameKeepSpaces = global.boardSanitizeFilenameKeepSpaces = boardSanitizeFilenameKeepSpaces;
  window.boardGetClassSubdirForGroup = global.boardGetClassSubdirForGroup = boardGetClassSubdirForGroup;

  window.historyUpsertEntry = global.historyUpsertEntry = historyUpsertEntry;
  window.historyBuildEntry = global.historyBuildEntry = historyBuildEntry;
  window.historyLoadSavedFile = global.historyLoadSavedFile = historyLoadSavedFile;
  window.historyRenderList = global.historyRenderList = historyRenderList;
  window.historyRefreshList = global.historyRefreshList = historyRefreshList;
  window.openHistoryModal = global.openHistoryModal = openHistoryModal;
  window.closeHistoryModal = global.closeHistoryModal = closeHistoryModal;
  window.openVocabSearchModal = global.openVocabSearchModal = openVocabSearchModal;
  window.closeVocabSearchModal = global.closeVocabSearchModal = closeVocabSearchModal;
  window.historyEntryRelativePath = global.historyEntryRelativePath = historyEntryRelativePath;
  window.historyFormatSize = global.historyFormatSize = historyFormatSize;
  window.historyHasLoaded = global.historyHasLoaded = historyHasLoaded;
  window._historyNeedsRender = global._historyNeedsRender = _historyNeedsRender;
  window.historyUpdateRenamedEntry = global.historyUpdateRenamedEntry = historyUpdateRenamedEntry;
  window.boardOpenSessionInNewWindow = global.boardOpenSessionInNewWindow = boardOpenSessionInNewWindow;
  window.boardSetSessionFileMeta = global.boardSetSessionFileMeta = boardSetSessionFileMeta;
  window.boardSetSessionFileMetaFromData = global.boardSetSessionFileMetaFromData = boardSetSessionFileMetaFromData;
  window.boardParseSessionText = global.boardParseSessionText = boardParseSessionText;
  window.boardReadStore = global.boardReadStore = boardReadStore;
  window.boardWriteStoreWithFallback = global.boardWriteStoreWithFallback = boardWriteStoreWithFallback;
  window.boardStartNewSessionDate = global.boardStartNewSessionDate = boardStartNewSessionDate;
  window.boardSessionDateCreated = global.boardSessionDateCreated = boardSessionDateCreated;
  window.boardNormalizeDateCreated = global.boardNormalizeDateCreated = boardNormalizeDateCreated;
  window.boardSessionMeta = global.boardSessionMeta = boardSessionMeta;
  window.boardAutosaveFingerprint = global.boardAutosaveFingerprint = boardAutosaveFingerprint;
  window.boardGetAutosaveDebounceMs = global.boardGetAutosaveDebounceMs = boardGetAutosaveDebounceMs;
  window._boardMutationFirstDirtyAt = global._boardMutationFirstDirtyAt = _boardMutationFirstDirtyAt;
  window.boardGetAutosaveMaxWaitMs = global.boardGetAutosaveMaxWaitMs = boardGetAutosaveMaxWaitMs;
  window.boardIsUserInteracting = global.boardIsUserInteracting = boardIsUserInteracting;
  window._conIsSaving = global._conIsSaving = _conIsSaving;
  window.boardComputeFingerprint = global.boardComputeFingerprint = boardComputeFingerprint;
  window._conLastSaveTimestamp = global._conLastSaveTimestamp = _conLastSaveTimestamp;
  window.boardExportTargetForSection = global.boardExportTargetForSection = boardExportTargetForSection;
  window.boardAutosaveName = global.boardAutosaveName = boardAutosaveName;
  window.boardBuildSessionFileContent = global.boardBuildSessionFileContent = boardBuildSessionFileContent;
  window.boardBuildSessionBlob = global.boardBuildSessionBlob = boardBuildSessionBlob;
  window._conPendingManualSave = global._conPendingManualSave = _conPendingManualSave;
  window.wnShowKatexHelp = global.wnShowKatexHelp = wnShowKatexHelp;
  window.taOpenImport = global.taOpenImport = taOpenImport;
  window.sessionLoadMode = global.sessionLoadMode = sessionLoadMode;
  window.sfnOpen = global.sfnOpen = sfnOpen;
  window.searchBookText = global.searchBookText = searchBookText;
  window.searchAvailableBooks = global.searchAvailableBooks = searchAvailableBooks;
  window.searchReadShortcutBook = global.searchReadShortcutBook = searchReadShortcutBook;
  window.searchExpandResultParagraph = global.searchExpandResultParagraph = searchExpandResultParagraph;
  function getSearchContextWordLimit() {
    var input = document.getElementById('search-context-words');
    var raw = input ? parseInt(input.value, 10) : NaN;
    if (!Number.isFinite(raw)) {
      try { raw = parseInt(localStorage.getItem('cmt-board-search-context-words'), 10); } catch (_) {}
    }
    if (!Number.isFinite(raw)) return 200;
    return Math.max(10, Math.min(5000, raw));
  }
  window.getSearchContextWordLimit = global.getSearchContextWordLimit = getSearchContextWordLimit;

  (function _initSearchContextWordLimit() {
    function _bind() {
      var input = document.getElementById('search-context-words');
      if (!input) return;
      try {
        var saved = parseInt(localStorage.getItem('cmt-board-search-context-words'), 10);
        if (Number.isFinite(saved) && saved >= 10 && saved <= 5000) input.value = String(saved);
      } catch (_) {}
      input.addEventListener('change', function () {
        var val = Math.max(10, Math.min(5000, parseInt(input.value, 10) || 200));
        input.value = String(val);
        try { localStorage.setItem('cmt-board-search-context-words', String(val)); } catch (_) {}
        var radio = document.querySelector('input[name="search-scope"][value="context"]');
        if (radio) radio.checked = true;
      });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', _bind);
    else _bind();
  })();

  window.getVocabSearchResults = global.getVocabSearchResults = function () {
    var wordEl = document.getElementById('search-word');
    var scopeEl = document.querySelector('input[name="search-scope"]:checked');
    var statusEl = document.getElementById('search-book-status');
    return {
      query: wordEl ? wordEl.value.trim() : '',
      scope: scopeEl ? scopeEl.value : 'paragraph',
      bookStatus: statusEl ? statusEl.textContent : '',
      totalParagraphs: Array.isArray(searchParagraphs) ? searchParagraphs.length : 0,
      results: Array.isArray(searchResults) ? searchResults.slice() : []
    };
  };

})(typeof window !== "undefined" ? window : this);