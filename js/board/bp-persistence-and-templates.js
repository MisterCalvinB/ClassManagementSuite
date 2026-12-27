/**
 * Class Management Tools — Board Multi-Page & Snapshot Engine
 * Manages multi-page tabs, in-memory detached DOM cache, page navigation, merging, and snapshots.
 */
(function (global) {
  'use strict';
  var Board = global.Board = global.Board || {};

  var CON_PALETTES = global.CON_PALETTES = global.CON_PALETTES || [];
  var conDrawingSelected = global.conDrawingSelected = global.conDrawingSelected || new Set();
  var conMultiSelected = global.conMultiSelected = global.conMultiSelected || new Set();
  var conNoteSelected = global.conNoteSelected = global.conNoteSelected || new Set();
  var _conShapeSelected = global._conShapeSelected = global._conShapeSelected || new Set();
  var conTableSelected = global.conTableSelected = global.conTableSelected || new Set();
  // _conPageSnapshotPngs is shared globally via board-state.js descriptors
  var _conCopiedPages = global._conCopiedPages = global._conCopiedPages || [];
  var conDrawings = global.conDrawings = global.conDrawings || [];
  var conShapes = global.conShapes = global.conShapes || [];
  var conNotes = global.conNotes = global.conNotes || [];
  var conGroups = global.conGroups = global.conGroups || [];
  // Active session file and folder names are bound globally in board-state.js

  var boardEscapeHtml = global.boardEscapeHtml = window.boardEscapeHtml || function (text) {
    return String(text || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  };
  var escapeSearchHtml = global.escapeSearchHtml = window.escapeSearchHtml || boardEscapeHtml;
  var conEscapeSearchHtml = global.conEscapeSearchHtml = window.conEscapeSearchHtml || escapeSearchHtml;
  var conTitle = global.conTitle = window.conTitle = (typeof window.conTitle !== 'undefined' ? window.conTitle : '');
  var wnRenderMathHtml = global.wnRenderMathHtml = window.wnRenderMathHtml || function (html) { return html; };
  var boardBuildPersistedSessionData = function (...args) {
    if (typeof window !== 'undefined' && typeof window.boardBuildPersistedSessionData === 'function') {
      return window.boardBuildPersistedSessionData(...args);
    }
    return args[1] || {};
  };
  var boardSourceLabel = function (source) {
    if (typeof window !== 'undefined' && typeof window.boardSourceLabel === 'function') {
      return window.boardSourceLabel(source);
    }
    return source || '';
  };
  var boardFormatWhen = function (ts) {
    if (typeof window !== 'undefined' && typeof window.boardFormatWhen === 'function') {
      return window.boardFormatWhen(ts);
    }
    return String(ts || '');
  };
  var boardSectionLabel = function (section) {
    if (typeof window !== 'undefined' && typeof window.boardSectionLabel === 'function') {
      return window.boardSectionLabel(section);
    }
    return section || '';
  };
  var boardPersistLocalSession = function (...args) {
    if (typeof window !== 'undefined' && typeof window.boardPersistLocalSession === 'function') {
      return window.boardPersistLocalSession(...args);
    }
  };
  var boardSetAutosaveFingerprint = function (...args) {
    if (typeof window !== 'undefined' && typeof window.boardSetAutosaveFingerprint === 'function') {
      return window.boardSetAutosaveFingerprint(...args);
    }
  };

  var conResolvePdfBackgroundAttachment = global.conResolvePdfBackgroundAttachment || window.conResolvePdfBackgroundAttachment || function (bg) {
    if (typeof window !== 'undefined' && typeof window.conResolvePdfBackgroundAttachment === 'function' && window.conResolvePdfBackgroundAttachment !== conResolvePdfBackgroundAttachment) {
      return window.conResolvePdfBackgroundAttachment(bg);
    }
    return null;
  };
  var conRenderPagePdfBackground = global.conRenderPagePdfBackground || window.conRenderPagePdfBackground || function (opts) {
    if (typeof window !== 'undefined' && typeof window.conRenderPagePdfBackground === 'function' && window.conRenderPagePdfBackground !== conRenderPagePdfBackground) {
      return window.conRenderPagePdfBackground(opts);
    }
  };
  var conRenderBoardBg = global.conRenderBoardBg || window.conRenderBoardBg || function (opts) {
    if (typeof window !== 'undefined' && typeof window.conRenderBoardBg === 'function' && window.conRenderBoardBg !== conRenderBoardBg) {
      return window.conRenderBoardBg(opts);
    }
  };
  var conApplyBoardBgColor = global.conApplyBoardBgColor || window.conApplyBoardBgColor || function () {
    if (typeof window !== 'undefined' && typeof window.conApplyBoardBgColor === 'function' && window.conApplyBoardBgColor !== conApplyBoardBgColor) {
      return window.conApplyBoardBgColor();
    }
  };
  var conNormalizeColorHex = global.conNormalizeColorHex || window.conNormalizeColorHex || function (hex) {
    if (typeof window !== 'undefined' && typeof window.conNormalizeColorHex === 'function' && window.conNormalizeColorHex !== conNormalizeColorHex) {
      return window.conNormalizeColorHex(hex);
    }
    return String(hex || '');
  };

      // ---- Mini-Thumb context menu & Drag-and-Drop reorder ----
      let _conMiniThumbDragIdx = null;

    async function conSaveCurrentPageSnapshotPng(pageIndex, options = {}) {
      const idx = (typeof pageIndex === 'number') ? pageIndex : conCurrentPageIndex;
      if (typeof idx !== 'number' || idx < 0) return;
      let dataUrl = '';

      const isDetachedInCache = !!(window._conPageDomCache && typeof window._conPageDomCache.has === 'function' && window._conPageDomCache.has(idx));
      const snap = (options && options.snapshot)
        ? options.snapshot
        : ((idx === conCurrentPageIndex && !isDetachedInCache && typeof conBuildPageSnapshot === 'function')
          ? conBuildPageSnapshot()
          : (conPageSnapshots && conPageSnapshots[idx]));

      // Fast-path: use lightweight vector thumbnail renderer (sub-millisecond)
      if (options.fast && snap && typeof conBuildPageThumbnailDataUrl === 'function') {
        dataUrl = conBuildPageThumbnailDataUrl(snap, 480, 320);
      }

      // High-res path: only render full board canvas when not in fast mode
      if (!dataUrl && !options.fast && idx === conCurrentPageIndex && !isDetachedInCache && typeof _conBuildBoardCanvas === 'function') {
        try {
          const liveRes = await _conBuildBoardCanvas();
          if (liveRes && liveRes.canvas) {
            if (typeof _conBuildThumbnailDataUrl === 'function') {
              dataUrl = _conBuildThumbnailDataUrl(liveRes.canvas, 600);
            } else {
              let url = liveRes.canvas.toDataURL('image/webp', 0.82);
              if (!url || !url.startsWith('data:image/webp')) url = liveRes.canvas.toDataURL('image/png');
              dataUrl = url;
            }
          }
        } catch (_) {}
      }
      if (!dataUrl && snap) {
        dataUrl = (typeof conBuildPageThumbnailDataUrl === 'function')
          ? conBuildPageThumbnailDataUrl(snap, 480, 320)
          : '';
      }
      if (!dataUrl) return;

      if (!_conPageSnapshotPngs) _conPageSnapshotPngs = [];
      _conPageSnapshotPngs[idx] = dataUrl;

      // Update thumbnail image in mini-strip immediately in DOM
      const strip = document.getElementById('con-page-mini-strip');
      if (strip) {
        const thumbs = strip.querySelectorAll('.con-page-mini-thumb');
        if (thumbs[idx]) {
          const img = thumbs[idx].querySelector('img');
          const canvas = thumbs[idx].querySelector('canvas');
          if (img) {
            const applyImg = function () {
              if (canvas) canvas.style.display = 'none';
              img.style.display = 'block';
              img.dataset.pngLoaded = '1';
            };
            img.onload = applyImg;
            img.src = dataUrl;
            if (img.complete && img.naturalWidth > 0) {
              applyImg();
            }
          }
        }
      }
    }

    let _conPageSnapshotSaveTimer = null;
    let _conPageSnapshotSaveQueued = null;
    function conQueueCurrentPageSnapshotPng(pageIndex) {
      const targetIdx = (typeof pageIndex === 'number') ? pageIndex : conCurrentPageIndex;
      if (typeof targetIdx !== 'number' || targetIdx < 0) return;
      _conPageSnapshotSaveQueued = targetIdx;

      // Immediately produce fast vector thumbnail with zero lag
      try {
        conSaveCurrentPageSnapshotPng(targetIdx, { fast: true });
      } catch (_) {}

      // Debounce heavy raster canvas build to avoid freezing UI during active page navigation
      if (_conPageSnapshotSaveTimer) clearTimeout(_conPageSnapshotSaveTimer);
      _conPageSnapshotSaveTimer = setTimeout(async function () {
        _conPageSnapshotSaveTimer = null;
        const nextIndex = _conPageSnapshotSaveQueued;
        _conPageSnapshotSaveQueued = null;
        if (nextIndex === null || nextIndex === undefined) return;
        try {
          await conSaveCurrentPageSnapshotPng(nextIndex);
        } catch (_) { }
      }, 2500);
    }

    let _conLiveSnapshotDebounceTimer = null;
    function conTriggerLivePageSnapshot(delayMs = 1200) {
      if (typeof conCurrentPageIndex !== 'number') return;
      if (_conLiveSnapshotDebounceTimer) clearTimeout(_conLiveSnapshotDebounceTimer);
      _conLiveSnapshotDebounceTimer = setTimeout(() => {
        _conLiveSnapshotDebounceTimer = null;
        if (typeof conQueueCurrentPageSnapshotPng === 'function') {
          conQueueCurrentPageSnapshotPng(conCurrentPageIndex);
        }
      }, delayMs);
    }
    window.conTriggerLivePageSnapshot = conTriggerLivePageSnapshot;

    let _conSaveBundlePromise = Promise.resolve();

    async function conSaveSessionFolderBundle(sessionFilename, persistedData, options = {}) {
      const prevPromise = _conSaveBundlePromise;
      let currentResolve, currentReject;
      _conSaveBundlePromise = new Promise((resolve, reject) => {
        currentResolve = resolve;
        currentReject = reject;
      });

      try {
        await prevPromise.catch(() => {});
        const res = await _conSaveSessionFolderBundleImpl(sessionFilename, persistedData, options);
        currentResolve(res);
        return res;
      } catch (err) {
        currentReject(err);
        throw err;
      }
    }

    async function _conSaveSessionFolderBundleImpl(sessionFilename, persistedData, options = {}) {
      if (window.Desktop && Desktop.isElectron() && typeof Desktop.saveBoardArchive === 'function') {
        if (!options.isAutosave && !options.preserveCurrentSession && !options.skipHistorySnapshot) {
          conAppendEmbeddedHistoryVersion(persistedData);
        }
        const archiveBundle = await conBuildSessionArchiveBundle(sessionFilename, persistedData, options);
        let targetSubdir = '';
        if (typeof options.subdir === 'string') {
          targetSubdir = options.subdir.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
        } else if (options.useClassSubdir) {
          const cg = (persistedData && (persistedData._classGroup || persistedData.classGroup)) || (typeof activeClassGroup === 'string' ? activeClassGroup : '');
          targetSubdir = typeof boardGetClassSubdirForGroup === 'function' ? boardGetClassSubdirForGroup(cg) : '';
        } else {
          targetSubdir = String(_conCurrentFolderName || '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
        }
        const result = await Desktop.saveBoardArchive('mindmaps', archiveBundle.filename, archiveBundle.entries, targetSubdir || undefined);
        if (!result || !result.ok) {
          throw new Error(result && result.error ? result.error : 'Could not save Constellation archive.');
        }

        if (!options.preserveCurrentSession) {
          _conCurrentFileName = archiveBundle.filename;
          _conCurrentFolderName = targetSubdir || null;
          if (typeof conUpdateRenameButtonVisibility === 'function') conUpdateRenameButtonVisibility();
          conSetAttachmentsFromSession(archiveBundle.attachments);
          if (window.conUpdatePageBar) window.conUpdatePageBar();
        }
        if (typeof historyUpsertEntry === 'function') {
          const relPath = targetSubdir ? (targetSubdir + '/' + archiveBundle.filename) : archiveBundle.filename;
          historyUpsertEntry('mindmaps', archiveBundle.filename, relPath, archiveBundle.data, options);
        }
        return {
          filename: archiveBundle.filename,
          folderName: targetSubdir || null,
          data: archiveBundle.data
        };
      }

      const bundle = await conBuildSessionFolderBundle(sessionFilename, persistedData, options);

      const result = await Desktop.saveFiles('mindmaps', bundle.files);
      if (!result || !result.ok) {
        throw new Error(result && result.error ? result.error : 'Could not save Constellation bundle.');
      }

      if (!options.preserveCurrentSession) {
        _conCurrentFileName = bundle.filename;
        _conCurrentFolderName = bundle.folderName;
        if (typeof conUpdateRenameButtonVisibility === 'function') conUpdateRenameButtonVisibility();
        conSetAttachmentsFromSession(bundle.attachments);
        if (window.conUpdatePageBar) window.conUpdatePageBar();
      }
      if (typeof historyUpsertEntry === 'function') {
        const rel = bundle.folderName ? (bundle.folderName + '/' + bundle.filename) : bundle.filename;
        historyUpsertEntry('mindmaps', bundle.filename, rel, bundle.data, options);
      }
      return {
        filename: bundle.filename,
        folderName: bundle.folderName,
        data: bundle.data
      };
    }

    let _conSilentInitialSavePromise = null;
    function conTrySilentInitialSave() {
      if (new URLSearchParams(location.search).get('mirror') === '1' || window._isPageWindow || new URLSearchParams(location.search).get('pageWindow') === '1') return null;
      if (!(window.Desktop && Desktop.isElectron())) return null;
      if (!_conCurrentFileName && !_conCurrentFolderName) return null;
      if (_conSilentInitialSavePromise) return _conSilentInitialSavePromise;

      const data = conBuildSessionData();
      if (!conSessionHasMeaningfulContent(data)) return null;

      const titleVal = (window.conGetTitle ? window.conGetTitle() : '').trim();
      const requestedName = boardDefaultFileName('constellation', titleVal);
      const persistedData = boardBuildPersistedSessionData('constellation', data);

      boardShowAutosaveToast();
      _conSilentInitialSavePromise = conSaveSessionFolderBundle(requestedName, persistedData, { isAutosave: true, useClassSubdir: !_conCurrentFolderName })
        .then(saved => {
          boardPersistLocalSession('constellation', saved.data, {
            source: 'autosave',
            name: saved.filename
          });
          boardSetAutosaveFingerprint('constellation', saved.data);
          boardHideAutosaveToast(true);
          return saved;
        })
        .catch((err) => {
          boardHideAutosaveToast(false);
          return null;
        })
        .finally(() => {
          _conSilentInitialSavePromise = null;
        });

      return _conSilentInitialSavePromise;
    }

    function conSaveSession() {
      if (window._isPageWindow || new URLSearchParams(location.search).get('pageWindow') === '1') {
        const msg = (typeof t === 'function' ? t('conPageWindowSaveDisabled') : 'Saving is disabled in secondary page windows to prevent overwriting the main session.');
        if (typeof showToast === 'function') {
          showToast(msg, false);
        } else if (typeof mdbToast === 'function') {
          mdbToast(' ' + msg);
        }
        return;
      }
      const data = conBuildSessionData();
      if (!conSessionHasContent(data)) {
        mdbToast(' Nothing to save yet. Add at least one node, note, or title first.');
        return;
      }

      const now = Date.now();
      const fp = boardComputeFingerprint('constellation', data);
      const isRecentSave = (now - _conLastSaveTimestamp < 1500);

      // Cooldown / deduplication: if identical fingerprint and saved recently, acknowledge without duplicate disk I/O
      if (!_boardIsDirty && boardAutosaveFingerprint['constellation'] === fp && isRecentSave) {
        boardSetDirty(false, { justSaved: true });
        return;
      }

      // If a save is already in flight, flag a pending manual save to run after current one finishes
      if (_conIsSaving) {
        _conPendingManualSave = true;
        return;
      }

      _conIsSaving = true;
      if (global._boardMutationTimer) {
        clearTimeout(global._boardMutationTimer);
        global._boardMutationTimer = null;
      }
      _boardMutationFirstDirtyAt = 0;

      const persistedData = boardBuildPersistedSessionData('constellation', data);
      const blob = boardBuildSessionBlob(persistedData, 'CONSTELLATION_SESSION_EXPORT');
      const titleVal = window.conGetTitle ? window.conGetTitle() : '';
      const filename = boardDefaultFileName('constellation', titleVal);

      const _onSaveSuccess = (savedName, folderName, finalData) => {
        _conIsSaving = false;
        _conLastSaveTimestamp = Date.now();
        _boardMutationFirstDirtyAt = 0;
        if (global._boardMutationTimer) {
          clearTimeout(global._boardMutationTimer);
          global._boardMutationTimer = null;
        }
        boardAutosaveFingerprint['constellation'] = fp;
        if (savedName) _conCurrentFileName = savedName;
        _conCurrentFolderName = folderName || null;
        if (typeof conUpdateRenameButtonVisibility === 'function') conUpdateRenameButtonVisibility();
        boardPersistLocalSession('constellation', finalData || persistedData, { source: 'manual-save', name: savedName });
        boardSetDirty(false, { justSaved: true });
        mdbToast(' Saved: ' + savedName);
        if ((folderName || savedName) && !/\.(cstz|zip)$/i.test(String(savedName || ''))) {
          conSaveHistorySnapshot(folderName, savedName, finalData || persistedData);
        }
        if (typeof boardReportActiveFileContext === 'function') boardReportActiveFileContext();
        else if (typeof window.boardReportActiveFileContext === 'function') window.boardReportActiveFileContext();

        if (_conPendingManualSave) {
          _conPendingManualSave = false;
          setTimeout(() => conSaveSession(), 100);
        }
      };

      const _onSaveError = (err) => {
        _conIsSaving = false;
        _conPendingManualSave = false;
        mdbToast(' Could not save Constellation: ' + (err && err.message ? err.message : String(err)));
      };

      if (window.Desktop && Desktop.isElectron()) {
        if (_conCurrentFileName) {
          conSaveSessionFolderBundle(_conCurrentFileName, persistedData, { isManualSave: true })
            .then(saved => {
              _onSaveSuccess(saved.filename, saved.folderName, saved.data);
            })
            .catch(_onSaveError);
          return;
        }

        sfnOpen(filename, blob, 'mindmaps', savedName => {
          if (savedName) _conCurrentFileName = savedName;
        }, {
          customSave: async function (requestedName) {
            try {
              const saved = await conSaveSessionFolderBundle(requestedName, persistedData, { isManualSave: true, useClassSubdir: true });
              _onSaveSuccess(saved.filename, saved.folderName, saved.data);
              return saved.filename;
            } catch (err) {
              _onSaveError(err);
              throw err;
            }
          }
        });
        return;
      }

      if (_conCurrentFileName && window.Desktop && Desktop.isElectron()) {
        Desktop.saveBlob('mindmaps', _conCurrentFileName, blob)
          .then(() => {
            _onSaveSuccess(_conCurrentFileName, null, persistedData);
          })
          .catch(() => {
            _conIsSaving = false;
            sfnOpen(filename, blob, 'mindmaps', savedName => {
              if (savedName) {
                _conCurrentFileName = savedName;
                _onSaveSuccess(savedName, null, persistedData);
              }
            });
          });
        return;
      }

      sfnOpen(filename, blob, 'mindmaps', savedName => {
        if (savedName) {
          _conCurrentFileName = savedName;
          _onSaveSuccess(savedName, null, persistedData);
        } else {
          _conIsSaving = false;
        }
      });
    }

    async function conSuggestDuplicateFilename(baseName, targetSubdir = '') {
      const sourceBase = boardStripJsonExt(String(baseName || '').trim()) || 'constellation';
      const lowerBase = String(baseName || '').trim().toLowerCase();
      const ext = lowerBase.endsWith('.js') ? '.js'
        : lowerBase.endsWith('.json') ? '.json'
        : lowerBase.endsWith('.zip') ? '.zip'
        : '.cstz';
      const normalizedSubdir = String(targetSubdir || '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').toLowerCase();
      const takenBases = new Set();

      if (window.Desktop && Desktop.isElectron() && typeof Desktop.listByPath === 'function') {
        try {
          const listed = await Desktop.listByPath('mindmaps', '.', {
            extensions: ['.js', '.json', '.cstz', '.zip'],
            recursive: true,
            excludeDirs: ['archived', 'history', 'pics', 'sounds', 'videos', 'pdf', 'templates']
          });
          const files = (listed && listed.ok && Array.isArray(listed.files)) ? listed.files : [];
          files.forEach(file => {
            const rel = String((file && (file.relativePath || file.filename)) || '').replace(/\\/g, '/');
            if (!rel) return;
            const parts = rel.split('/').filter(Boolean);
            const leaf = parts.length ? parts[parts.length - 1] : '';
            const leafBase = boardStripJsonExt(leaf).toLowerCase();
            if (!leafBase) return;
            const parentDir = parts.length > 1 ? parts.slice(0, -1).join('/').toLowerCase() : '';
            if (normalizedSubdir) {
              if (parentDir === normalizedSubdir) {
                takenBases.add(leafBase);
              }
              return;
            }
            if (parts.length === 2 && boardStripJsonExt(parts[1]).toLowerCase() === parts[0].toLowerCase()) {
              takenBases.add(parts[0].toLowerCase());
              return;
            }
            if (parts.length === 1) {
              takenBases.add(leafBase);
            }
          });
        } catch (_) { }
      }

      const baseLower = sourceBase.toLowerCase();
      let candidate = sourceBase + ' (copy)';
      if (candidate.toLowerCase() === baseLower) candidate = sourceBase + ' (copy 2)';
      if (!takenBases.has(candidate.toLowerCase())) return candidate + ext;

      for (let i = 2; i <= 999; i++) {
        const numbered = sourceBase + ' (copy ' + i + ')';
        if (!takenBases.has(numbered.toLowerCase())) return numbered + ext;
      }

      return sourceBase + ' (copy ' + Date.now() + ')' + ext;
    }

    let _conDupChoiceResolver = null;
    function conCancelDuplicateChoiceModal() {
      const overlay = document.getElementById('con-duplicate-choice-overlay');
      if (overlay) overlay.style.display = 'none';
      if (typeof _conDupChoiceResolver === 'function') {
        const res = _conDupChoiceResolver;
        _conDupChoiceResolver = null;
        res(null);
      }
    }
    window.conCancelDuplicateChoiceModal = conCancelDuplicateChoiceModal;

    function conPromptDuplicateChoice(linkedLabel) {
      return new Promise((resolve) => {
        const overlay = document.getElementById('con-duplicate-choice-overlay');
        if (!overlay) {
          resolve('unlinked');
          return;
        }
        const titleEl = document.getElementById('con-dup-modal-title');
        const closeBtn = document.getElementById('con-dup-close-btn');
        const linkEl = document.getElementById('con-dup-current-link');
        const hintEl = document.getElementById('con-dup-hint');
        const assignLbl = document.getElementById('con-dup-assign-label');
        const unlinkedLbl = document.getElementById('con-dup-unlinked-label');
        const assignBtn = document.getElementById('con-dup-assign-btn');
        const unlinkedBtn = document.getElementById('con-dup-unlinked-btn');

        const tr = (key, fallback) => (typeof t === 'function' ? t(key) : (typeof i18n !== 'undefined' && typeof i18n.t === 'function' ? i18n.t(key) : fallback)) || fallback;

        if (titleEl) titleEl.textContent = tr('bpDupModalTitle', 'Duplicate board');
        if (closeBtn) closeBtn.textContent = tr('btnCancel', 'Cancel');
        if (hintEl) hintEl.textContent = tr('bpDupUnlinkedHint', 'Choose whether to assign the duplicate copy to a Planner timeslot or keep it unlinked.');
        if (assignLbl) assignLbl.textContent = tr('bpDupAssignSlot', 'Duplicate & assign slot');
        if (unlinkedLbl) unlinkedLbl.textContent = tr('bpDupKeepUnlinked', 'Duplicate unlinked');

        if (linkEl) {
          if (linkedLabel) {
            const fmt = (typeof tFmt === 'function')
              ? tFmt('bpDupCurrentLink', { label: linkedLabel })
              : tr('bpDupCurrentLink', 'Currently linked to: {label}').replace('{label}', linkedLabel);
            linkEl.textContent = fmt;
            linkEl.style.display = '';
          } else {
            linkEl.style.display = 'none';
          }
        }

        if (_conDupChoiceResolver) {
          _conDupChoiceResolver(null);
          _conDupChoiceResolver = null;
        }
        _conDupChoiceResolver = resolve;

        const finish = (choice) => {
          overlay.style.display = 'none';
          if (_conDupChoiceResolver === resolve) {
            _conDupChoiceResolver = null;
          }
          resolve(choice);
        };

        if (assignBtn) assignBtn.onclick = () => finish('relink');
        if (unlinkedBtn) unlinkedBtn.onclick = () => finish('unlinked');
        if (closeBtn) closeBtn.onclick = () => finish(null);
        overlay.onclick = (ev) => {
          if (ev.target === overlay) finish(null);
        };

        if (overlay.parentNode !== document.body) document.body.appendChild(overlay);
        overlay.style.zIndex = '100100';
        overlay.style.display = 'flex';
      });
    }
    window.conPromptDuplicateChoice = conPromptDuplicateChoice;

    async function conDuplicateCurrentFile() {
      if (!(window.Desktop && Desktop.isElectron())) {
        mdbToast(' Duplicating files requires the Electron desktop app.');
        return;
      }
      if (typeof Desktop.saveFiles !== 'function' && typeof Desktop.saveBoardArchive !== 'function') {
        mdbToast(' Duplicate is not available in this app version.');
        return;
      }

      const data = conBuildSessionData();
      if (!conSessionHasContent(data)) {
        mdbToast(' Nothing to duplicate yet. Add at least one node, note, or title first.');
        return;
      }

      if (!_conCurrentFileName && !_conCurrentFolderName) {
        mdbToast(' Save this board first, then duplicate the file.');
        return;
      }

      let linkedLabel = '';
      if (activePlannerEntryId && typeof bpGetAllEntries === 'function' && typeof bpBuildLabel === 'function') {
        const linkedEntry = bpGetAllEntries().find(e => e.id === activePlannerEntryId);
        if (linkedEntry) linkedLabel = bpBuildLabel(linkedEntry);
      }

      const dupChoice = await conPromptDuplicateChoice(linkedLabel);
      if (!dupChoice) return;
      const relinkAfterDuplicate = dupChoice === 'relink';

      try {
        const sourceName = _conCurrentFileName || (_conCurrentFolderName ? (_conCurrentFolderName + '.js') : (boardDefaultFileName('constellation', window.conGetTitle ? window.conGetTitle() : '') + '.cstz'));
        const dupSubdir = (typeof boardGetClassSubdirForGroup === 'function' ? boardGetClassSubdirForGroup(activeClassGroup) : '') || _conCurrentFolderName || '';
        const duplicateFilename = await conSuggestDuplicateFilename(sourceName, dupSubdir);

        const persistedData = boardBuildPersistedSessionData('constellation', data);
        delete persistedData._plannerEntryIds;
        delete persistedData.plannerEntryIds;
        delete persistedData._plannerEntryId;
        delete persistedData.plannerEntryId;

        const saved = await conSaveSessionFolderBundle(duplicateFilename, persistedData, {
          isManualSave: true,
          preserveCurrentSession: true,
          subdir: dupSubdir,
          embeddedHistory: []
        });

        if (typeof historyRenderList === 'function') historyRenderList();

        const toastMsg = (typeof i18n !== 'undefined' && typeof i18n.t === 'function' ? i18n.t('boardDuplicatedNewWindow') : 'Duplicated and opened in new window: ') + saved.filename;
        mdbToast(' ' + toastMsg);

        if (typeof boardOpenSessionInNewWindow === 'function') {
          const entry = {
            target: 'mindmaps',
            filename: saved.filename,
            relativePath: saved.folderName ? (saved.folderName + '/' + saved.filename) : saved.filename,
            section: 'constellation'
          };
          await boardOpenSessionInNewWindow({
            type: 'file',
            entry,
            openPlannerRelink: relinkAfterDuplicate
          });
        }
      } catch (error) {
        mdbToast(' Could not duplicate file: ' + (error && error.message ? error.message : String(error)));
      }
    }

    async function conOpenCurrentFileLocationFolder() {
      if (!(window.Desktop && Desktop.isElectron())) {
        mdbToast(' Opening file locations is only available in the Desktop application.');
        return;
      }
      try {
        if (_conCurrentFileName) {
          const rel = _conCurrentFolderName ? (_conCurrentFolderName + '/' + _conCurrentFileName) : _conCurrentFileName;
          await Desktop.showInFolder('mindmaps', rel);
        } else if (_conCurrentFolderName) {
          await Desktop.showInFolder('mindmaps', _conCurrentFolderName);
        } else {
          await Desktop.showInFolder('mindmaps', '');
        }
      } catch (err) {
        console.warn('[Board] Could not show in folder:', err);
        mdbToast(' Could not open location folder: ' + (err && err.message ? err.message : String(err)));
      }
    }
    window.conOpenCurrentFileLocationFolder = conOpenCurrentFileLocationFolder;

    async function conOpenCurrentFileNative() {
      if (!_conCurrentFileName && !_conCurrentFolderName) {
        const loadInput = document.getElementById('con-load-input');
        if (loadInput) {
          loadInput.click();
          return;
        }
        if (typeof openSessionLoadPopup === 'function') {
          openSessionLoadPopup('constellation');
          return;
        }
      }
      if (!(window.Desktop && Desktop.isElectron())) {
        mdbToast(' Opening files natively is only available in the Desktop application.');
        return;
      }
      try {
        if (!_conCurrentFileName && !_conCurrentFolderName) {
          const msg = typeof i18n !== 'undefined' && i18n.t ? (i18n.t('conSaveFirstToOpenFile') || 'Please save the board first to open the file.') : 'Please save the board first to open the file.';
          mdbToast(' ' + msg);
          return;
        }
        const rel = _conCurrentFolderName ? (_conCurrentFolderName + '/' + (_conCurrentFileName || 'index.html')) : _conCurrentFileName;
        const res = await Desktop.openNative('mindmaps', rel || _conCurrentFolderName);
        if (res && res.ok === false) {
          mdbToast(' Could not open file: ' + (res.error || ''));
        }
      } catch (err) {
        console.warn('[Board] Could not open file natively:', err);
        mdbToast(' Could not open file: ' + (err && err.message ? err.message : String(err)));
      }
    }
    window.conOpenCurrentFileNative = conOpenCurrentFileNative;

    function conOpenNewBoardWindow() {
      if (window.Desktop && Desktop.isElectron() && typeof Desktop.openTool === 'function') {
        Desktop.openTool('board.html', { forceNewWindow: true });
      } else {
        window.open('board.html', '_blank');
      }
    }
    window.conOpenNewBoardWindow = conOpenNewBoardWindow;

    function _conVersionTr(key, fallback) {
      if (typeof t === 'function') {
        const val = t(key);
        if (val && val !== key) return val;
      }
      if (typeof i18n !== 'undefined' && i18n && typeof i18n.t === 'function') {
        const val = i18n.t(key);
        if (val && val !== key) return val;
      }
      return fallback;
    }

    function conFormatVersionDate(filename) {
      const m = String(filename).match(/(?:^|\.)v(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})(?:-\d+)?\.(js|json)$/i);
      if (!m) return filename;
      const dt = new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}`);
      const loc = typeof getLocale === 'function' ? getLocale() : ((typeof getLang === 'function' && { en: 'en-GB', fr: 'fr-FR', de: 'de-DE', it: 'it-IT' }[getLang()]) || 'fr-FR');
      return dt.toLocaleDateString(loc, { day: '2-digit', month: 'short', year: 'numeric' })
        + ' — ' + dt.toLocaleTimeString(loc, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }

    function conAppendEmbeddedHistoryVersion(persistedData) {
      if (!persistedData || typeof persistedData !== 'object') return;
      if (!Array.isArray(window._conEmbeddedHistory)) {
        window._conEmbeddedHistory = [];
      }
      const now = new Date();
      const p = n => String(n).padStart(2, '0');
      const baseTs = `v${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`;
      const existingNames = new Set(window._conEmbeddedHistory.map(h => h && h.name));
      let histFilename = `${baseTs}.json`;
      if (existingNames.has(histFilename)) {
        let idx = 1;
        while (existingNames.has(`${baseTs}-${idx}.json`)) idx += 1;
        histFilename = `${baseTs}-${idx}.json`;
      }
      const snapshot = JSON.parse(JSON.stringify(persistedData));
      delete snapshot._mediaMap;
      delete snapshot._thumbnails;
      delete snapshot._embeddedHistory;
      delete snapshot._preserveEmbeddedHistory;
      window._conEmbeddedHistory.push({
        name: histFilename,
        data: snapshot,
        mtimeMs: now.getTime()
      });
      if (window._conEmbeddedHistory.length > 20) {
        window._conEmbeddedHistory = window._conEmbeddedHistory.slice(-20);
      }
    }

    async function conSaveHistorySnapshot(folderName, filename, data) {
      if (!(window.Desktop && Desktop.isElectron())) return;
      if (!filename) return;
      try {
        const base = boardStripJsonExt(filename);
        if (!base) return;
        const cleanFolder = String(folderName || '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
        const histSubdir = cleanFolder ? (cleanFolder + '/history') : 'history';
        const now = new Date();
        const p = n => String(n).padStart(2, '0');
        const ts = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}${p(now.getSeconds())}`;
        const histFilename = `${base}.v${ts}.js`;
        const content = boardBuildSessionFileContent(data, 'CONSTELLATION_SESSION_EXPORT');
        await Desktop.saveFiles('mindmaps', [{ filename: histFilename, subdir: histSubdir, content, encoding: 'utf8' }]);
        if (typeof Desktop.listByPath === 'function') {
          const listed = await Desktop.listByPath('mindmaps', histSubdir, { extensions: ['.js', '.json'], recursive: false });
          const allFiles = (listed && listed.ok && Array.isArray(listed.files)) ? listed.files : [];
          const prefix = base + '.v';
          const vFiles = allFiles.filter(f => {
            const fn = f.filename || (f.relativePath || '').split('/').pop() || '';
            return fn.startsWith(prefix);
          });
          if (vFiles.length > 20) {
            const sorted = vFiles.slice().sort((a, b) => (a.mtimeMs || 0) - (b.mtimeMs || 0));
            for (const f of sorted.slice(0, sorted.length - 20)) {
              await Desktop.deleteByPath('mindmaps', f.relativePath).catch(() => { });
            }
          }
        }
      } catch (e) { /* silent — history is best-effort */ }
    }

    /**
     * Rename version history files in `history/` when a board file is renamed.
     */
    async function conRenameVersionHistoryFiles(oldRelPath, newRelPath) {
      if (!(window.Desktop && Desktop.isElectron() && typeof Desktop.listByPath === 'function' && typeof Desktop.renameByPath === 'function')) return;
      const cleanOld = String(oldRelPath || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
      const cleanNew = String(newRelPath || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
      if (!cleanOld || !cleanNew) return;
      const oldDir = cleanOld.includes('/') ? cleanOld.slice(0, cleanOld.lastIndexOf('/')) : '';
      const newDir = cleanNew.includes('/') ? cleanNew.slice(0, cleanNew.lastIndexOf('/')) : '';
      const oldFname = cleanOld.includes('/') ? cleanOld.slice(cleanOld.lastIndexOf('/') + 1) : cleanOld;
      const newFname = cleanNew.includes('/') ? cleanNew.slice(cleanNew.lastIndexOf('/') + 1) : cleanNew;
      const oldBase = boardStripJsonExt(oldFname);
      const newBase = boardStripJsonExt(newFname);
      if (!oldBase || !newBase || (oldBase === newBase && oldDir === newDir)) return;
      const histPath = (newDir || oldDir) ? ((newDir || oldDir) + '/history') : 'history';
      try {
        const listed = await Desktop.listByPath('mindmaps', histPath, { extensions: ['.js', '.json', '.cstz', '.zip'], recursive: false });
        const vFiles = (listed && listed.ok && Array.isArray(listed.files)) ? listed.files : [];
        for (const vf of vFiles) {
          const vfname = (vf.relativePath || '').split('/').pop() || vf.filename || '';
          if (vfname.startsWith(oldBase + '.v')) {
            const suffix = vfname.slice(oldBase.length);
            await Desktop.renameByPath('mindmaps', histPath + '/' + vfname, histPath + '/' + newBase + suffix).catch(() => { });
          }
        }
      } catch (e) { /* version renames are best-effort */ }
    }

    function conGetVersionModal() {
      let modal = document.getElementById('con-version-history-modal');
      if (!modal) {
        modal = document.createElement('div');
        modal.id = 'con-version-history-modal';
        modal.style.cssText = 'display:none;position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:12000;align-items:center;justify-content:center;';
        modal.innerHTML = '<div style="background:#f5f5f0;border:2px solid #333333;border-radius:10px;max-width:540px;width:93%;max-height:78vh;display:flex;flex-direction:column;box-shadow:4px 4px 0 #555555;overflow:hidden;">'
          + '<div style="display:flex;align-items:center;padding:12px 16px;background:#ffffff;border-bottom:2px solid #333333;gap:8px;">'
          + '<img src="../assets/icons/history.svg" class="btn-icon" alt="" style="width:16px;height:16px;flex-shrink:0;" />'
          + '<span id="con-version-history-title" style="flex:1;font-size:.95rem;font-weight:800;color:#2b2b2b;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"></span>'
          + '<button type="button" id="con-version-history-close-btn" class="action-btn btn-grey" style="padding:4px 8px;min-width:0;line-height:1;"><img src="../assets/icons/close.svg" class="btn-icon" alt="" style="width:12px;height:12px;" /></button>'
          + '</div>'
          + '<div id="con-version-history-body" style="overflow-y:auto;flex:1;min-height:80px;background:#f5f5f0;"></div>'
          + '</div>';
        const closeBtn = modal.querySelector('#con-version-history-close-btn');
        if (closeBtn) {
          closeBtn.addEventListener('click', function () { modal.style.display = 'none'; });
        }
        modal.addEventListener('click', function (e) { if (e.target === modal) modal.style.display = 'none'; });
        document.addEventListener('keydown', function (e) {
          if (e.key === 'Escape' && modal.style.display === 'flex') {
            modal.style.display = 'none';
          }
        });
        document.body.appendChild(modal);
      }
      return modal;
    }

    async function conShowVersionHistory(entry) {
      if (!entry || entry.target !== 'mindmaps') return;
      if (!(window.Desktop && Desktop.isElectron())) {
        mdbToast(' ' + _conVersionTr('conVersionsDesktopOnly', 'Version history is only available in the Desktop application.'));
        return;
      }
      const rawRel = typeof historyEntryRelativePath === 'function' ? historyEntryRelativePath(entry) : (entry.relativePath || entry.filename || '');
      const normRel = String(rawRel || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
      const dir = normRel.includes('/') ? normRel.slice(0, normRel.lastIndexOf('/')) : '';
      const fname = normRel.includes('/') ? normRel.slice(normRel.lastIndexOf('/') + 1) : (entry.filename || '');
      const base = boardStripJsonExt(fname || entry.baseName || '');
      if (!base) return;

      const modal = conGetVersionModal();
      const title = document.getElementById('con-version-history-title');
      const body = document.getElementById('con-version-history-body');
      title.textContent = _conVersionTr('conVersionsModalTitle', 'Version History') + ' — ' + (entry.baseName || fname || base);
      body.innerHTML = '<div style="padding:24px;text-align:center;color:#555;font-size:.85rem;">' + boardEscapeHtml(_conVersionTr('conVersionsLoading', 'Loading versions…')) + '</div>';
      modal.style.display = 'flex';

      const isArchive = /\.(cstz|zip)$/i.test(fname);
      let loadedArch = null;
      let files = [];

      if (isArchive && typeof Desktop.readBoardArchive === 'function') {
        try {
          loadedArch = await Desktop.readBoardArchive('mindmaps', normRel);
          if (loadedArch && loadedArch.ok && Array.isArray(loadedArch.history)) {
            loadedArch.history.forEach(h => {
              if (!h || !h.name || !h.data) return;
              const vname = String(h.name).split('/').pop() || h.name;
              const approxSize = typeof h.data === 'string' ? h.data.length : JSON.stringify(h.data).length;
              files.push({
                _source: 'embedded',
                filename: vname,
                relativePath: 'history/' + vname,
                mtimeMs: Number(h.mtimeMs) || 0,
                size: approxSize,
                data: h.data
              });
            });
          }
        } catch (e) { }
      }

      const histSubdir = dir ? (dir + '/history') : 'history';
      const prefix = base + '.v';
      const listFilteredVersions = async (subdirPath) => {
        if (typeof Desktop.listByPath !== 'function') return [];
        const r = await Desktop.listByPath('mindmaps', subdirPath, { extensions: ['.js', '.json'], recursive: false });
        const rawFiles = (r && r.ok && Array.isArray(r.files)) ? r.files : [];
        return rawFiles.filter(f => {
          const fn = f.filename || (f.relativePath || '').split('/').pop() || '';
          return fn.startsWith(prefix);
        });
      };

      try {
        let extFiles = await listFilteredVersions(histSubdir);
        if (!extFiles.length && !dir) {
          // Legacy fallback: older versions stored under <base>/history/
          extFiles = await listFilteredVersions(base + '/history');
        }
        extFiles.forEach(ef => {
          files.push(Object.assign({}, ef, { _source: 'external' }));
        });
      } catch (e) { }

      files.sort((a, b) => (b.mtimeMs || 0) - (a.mtimeMs || 0) || String(b.filename || '').localeCompare(String(a.filename || '')));

      if (!files.length) {
        body.innerHTML = '<div style="padding:24px;text-align:center;color:#555;font-size:.85rem;line-height:1.5;">'
          + boardEscapeHtml(_conVersionTr('conVersionsEmpty', 'No saved versions yet. Versions are created on every manual save.'))
          + '</div>';
        return;
      }

      body.innerHTML = '';
      const list = document.createElement('div');
      list.style.cssText = 'display:flex;flex-direction:column;gap:8px;padding:12px;';

      files.forEach(f => {
        const rp = f.relativePath || '';
        const vfname = f.filename || rp.split('/').pop() || '';
        const isEmbedded = f._source === 'embedded';
        const row = document.createElement('div');
        row.style.cssText = 'display:flex;align-items:center;gap:8px;background:#ffffff;border:2px solid #333333;border-radius:6px;padding:8px 12px;box-shadow:2px 2px 0 #555555;';

        const label = document.createElement('span');
        label.style.cssText = 'flex:1;font-size:.83rem;font-weight:700;color:#2b2b2b;';
        label.textContent = conFormatVersionDate(vfname);

        const size = document.createElement('span');
        size.style.cssText = 'font-size:.72rem;color:#666;white-space:nowrap;flex-shrink:0;';
        size.textContent = f.size ? historyFormatSize(f.size) : '';

        const restoreBtn = document.createElement('button');
        restoreBtn.type = 'button';
        restoreBtn.className = 'action-btn btn-grey';
        restoreBtn.textContent = _conVersionTr('conVersionsRestoreBtn', 'Restore');
        restoreBtn.onclick = async () => {
          if (!await showConfirm(_conVersionTr('conVersionsRestoreConfirm', 'Restore this version? The current board content will be replaced.'))) return;
          try {
            let data = null;
            if (isEmbedded) {
              data = JSON.parse(JSON.stringify(f.data));
              if (loadedArch && loadedArch.media) {
                data._mediaMap = loadedArch.media;
              }
              if (loadedArch && Array.isArray(loadedArch.history)) {
                data._embeddedHistory = loadedArch.history.slice(-20);
              }
            } else {
              const r = await Desktop.readByPath('mindmaps', rp);
              if (!r || !r.ok || !r.content) throw new Error('Could not read version file.');
              data = boardParseSessionText(r.content);
            }
            if (!data || (data._type !== 'constellation' && !String(data._type || '').endsWith('-constellation'))) {
              throw new Error('File does not look like a Constellation session.');
            }
            // Preserve embedded media map from parent .cstz/.zip archive if available
            if (!isEmbedded && isArchive && typeof Desktop.readBoardArchive === 'function') {
              try {
                const arch = loadedArch || await Desktop.readBoardArchive('mindmaps', normRel);
                if (arch && arch.ok) {
                  if (arch.media) data._mediaMap = arch.media;
                  if (Array.isArray(arch.history)) data._embeddedHistory = arch.history.slice(-20);
                }
              } catch (_) { /* best-effort */ }
            }
            data._preserveEmbeddedHistory = true;
            _conRestoreSession(data);
            if (fname) {
              _conCurrentFileName = global._conCurrentFileName = fname;
              _conCurrentFolderName = global._conCurrentFolderName = dir || null;
              if (typeof conUpdateRenameButtonVisibility === 'function') conUpdateRenameButtonVisibility();
              if (typeof boardUpdateDocumentTitle === 'function') boardUpdateDocumentTitle();
            }
            boardSetSessionFileMetaFromData('constellation', data);
            setTimeout(() => {
              if (typeof boardSetDirty === 'function') boardSetDirty(true);
              else _boardIsDirty = true;
            }, 200);
            modal.style.display = 'none';
            mdbToast(' ' + _conVersionTr('conVersionsRestoredToast', 'Version restored — save to keep the changes.'));
          } catch (e) { mdbToast(' Could not restore: ' + (e && e.message ? e.message : String(e))); }
        };

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'action-btn btn-red';
        delBtn.textContent = _conVersionTr('conVersionsDeleteBtn', 'Delete');
        delBtn.onclick = async () => {
          if (!await showConfirm(_conVersionTr('conVersionsDeleteConfirm', 'Delete this version?'))) return;
          try {
            if (isEmbedded) {
              if (!(loadedArch && loadedArch.ok && typeof Desktop.saveBoardArchive === 'function')) {
                throw new Error('Could not update archive.');
              }
              loadedArch.history = (loadedArch.history || []).filter(h => (String(h.name || '').split('/').pop() || h.name) !== vfname);
              const entriesToSave = [
                { name: 'manifest.json', data: JSON.stringify(loadedArch.manifest || {}, null, 2), encoding: 'utf8', store: true },
                { name: 'board.json', data: JSON.stringify(loadedArch.boardData || {}, null, 2), encoding: 'utf8', store: true }
              ];
              if (loadedArch.thumbnails && typeof loadedArch.thumbnails === 'object') {
                for (const [tName, tDataUrl] of Object.entries(loadedArch.thumbnails)) {
                  if (tDataUrl && typeof tDataUrl === 'string') {
                    const cIdx = tDataUrl.indexOf(',');
                    const b64 = cIdx >= 0 ? tDataUrl.slice(cIdx + 1) : tDataUrl;
                    entriesToSave.push({ name: tName, data: b64, encoding: 'base64', store: true });
                  }
                }
              }
              if (loadedArch.media && typeof loadedArch.media === 'object') {
                const seenMedia = new Set();
                for (const mEntry of Object.values(loadedArch.media)) {
                  if (mEntry && mEntry.subPath && mEntry.base64 && !seenMedia.has(mEntry.subPath)) {
                    seenMedia.add(mEntry.subPath);
                    const zipPath = mEntry.subPath.startsWith('media/') ? mEntry.subPath : ('media/' + mEntry.subPath);
                    entriesToSave.push({ name: zipPath, data: mEntry.base64, encoding: 'base64', store: true });
                  }
                }
              }
              for (const h of loadedArch.history.slice(-20)) {
                if (!h || !h.name || !h.data) continue;
                const cleanHName = String(h.name).replace(/^history\//, '').replace(/^\/+/, '');
                entriesToSave.push({
                  name: 'history/' + cleanHName,
                  data: typeof h.data === 'string' ? h.data : JSON.stringify(h.data),
                  encoding: 'utf8',
                  store: false
                });
              }
              const saveRes = await Desktop.saveBoardArchive('mindmaps', fname, entriesToSave, dir || undefined);
              if (!saveRes || !saveRes.ok) {
                throw new Error(saveRes && saveRes.error ? saveRes.error : 'Could not save archive.');
              }
              if (_conCurrentFileName === fname && (_conCurrentFolderName || '') === dir && Array.isArray(window._conEmbeddedHistory)) {
                window._conEmbeddedHistory = window._conEmbeddedHistory.filter(h => (String(h.name || '').split('/').pop() || h.name) !== vfname);
              }
            } else {
              await Desktop.deleteByPath('mindmaps', rp);
            }
            row.remove();
            if (!list.children.length) {
              body.innerHTML = '<div style="padding:24px;text-align:center;color:#555;font-size:.85rem;">'
                + boardEscapeHtml(_conVersionTr('conVersionsEmptyShort', 'No saved versions.'))
                + '</div>';
            }
          } catch (e) { mdbToast(' Could not delete version.'); }
        };

        row.appendChild(label);
        row.appendChild(size);
        row.appendChild(restoreBtn);
        row.appendChild(delBtn);
        list.appendChild(row);
      });

      body.appendChild(list);
    }

    /**
     * Open the Version History modal directly for the currently opened board file.
     */
    async function conOpenCurrentFileVersions() {
      if (!_conCurrentFileName && !_conCurrentFolderName) {
        mdbToast(' ' + _conVersionTr('conSaveFirstToViewVersions', 'Please save or open a board file first to view its versions.'));
        return;
      }
      if (!(window.Desktop && Desktop.isElectron())) {
        mdbToast(' ' + _conVersionTr('conVersionsDesktopOnly', 'Version history is only available in the Desktop application.'));
        return;
      }
      const filename = _conCurrentFileName || (_conCurrentFolderName ? (_conCurrentFolderName + '.js') : '');
      const relPath = _conCurrentFolderName ? (_conCurrentFolderName + '/' + filename) : filename;
      await conShowVersionHistory({
        target: 'mindmaps',
        filename,
        relativePath: relPath,
        baseName: boardStripJsonExt(filename || _conCurrentFolderName || '')
      });
    }

    async function conLoadSession(event) {
      const file = event.target.files[0];
      event.target.value = '';
      if (!file) return;

      const isArchive = file.name.endsWith('.cstz') || file.name.endsWith('.zip');
      if (isArchive) {
        try {
          const arrayBuffer = await file.arrayBuffer();
          const parsed = await conParseBoardArchiveArrayBuffer(arrayBuffer);
          if (!parsed || !parsed.boardData) {
            mdbToast(' Could not read .cstz archive.');
            return;
          }
          const data = parsed.boardData;
          if (data._type !== 'constellation' && !String(data._type || '').endsWith('-constellation')) {
            mdbToast(' This file does not look like a Constellation save file.');
            return;
          }
          _conCurrentFileName = file.name;
          _conCurrentFolderName = null;
          data._mediaMap = parsed.media || null;
          data._thumbnails = parsed.thumbnails || null;
          if (Array.isArray(data.attachments)) {
            conSetAttachmentsFromSession(data.attachments, parsed.media);
          }
          boardSetSessionFileMetaFromData('constellation', data);
          _conRestoreSession(data);
          setActiveClassGroup(data._classGroup || '', { preserveBoardState: true });
          if (typeof bpSetFromEntryIds === 'function') {
            bpSetFromEntryIds((parsed.manifest && (parsed.manifest.plannerEntryIds || parsed.manifest.plannerEntryId)) || data._plannerEntryIds || data.plannerEntryIds || data._plannerEntryId || data.plannerEntryId || []);
          }
          const _conAutoTitle = boardStripJsonExt(file.name);
          if (window.conSetTitle) window.conSetTitle(_conAutoTitle);
          const _conTitleEl = document.getElementById('con-title-input');
          if (_conTitleEl) _conTitleEl.value = _conAutoTitle;
          boardPersistLocalSession('constellation', data, {
            source: 'file-load',
            name: _conAutoTitle
          });
          setTimeout(() => {
            boardSetAutosaveFingerprint('constellation', conBuildSessionData());
            if (typeof boardSetDirty === 'function') boardSetDirty(false);
            else _boardIsDirty = false;
            if (typeof conUpdateRenameButtonVisibility === 'function') conUpdateRenameButtonVisibility();
          }, 200);
          return;
        } catch (err) {
          mdbToast(' Could not parse .cstz archive: ' + (err && err.message ? err.message : String(err)));
          return;
        }
      }

      const reader = new FileReader();
      reader.onload = e => {
        let data;
        try { data = boardParseSessionText(e.target.result); }
        catch { mdbToast(' Could not read file — make sure it is a valid Constellation .js, .json, or .cstz file.'); return; }
        if (data && !data._type && (Array.isArray(data.nodes) || Array.isArray(data.pages))) {
          data._type = 'constellation';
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
        if (data._type !== 'constellation' && !String(data._type || '').endsWith('-constellation')) {
          mdbToast(' This file does not look like a Constellation save file.'); return;
        }
        _conCurrentFileName = file.name.endsWith('.js') ? file.name : boardStripJsonExt(file.name) + '.js';
        _conCurrentFolderName = null;
        boardSetSessionFileMetaFromData('constellation', data);
        _conRestoreSession(data);
        setActiveClassGroup(data._classGroup || '', { preserveBoardState: true });
        if (typeof bpSetFromEntryIds === 'function') {
          bpSetFromEntryIds(data._plannerEntryIds || data.plannerEntryIds || data._plannerEntryId || data.plannerEntryId || []);
        }
        // Always update title from the loaded filename (override what _conRestoreSession set from data.title)
        const _conAutoTitle = boardStripJsonExt(file.name);
        if (window.conSetTitle) window.conSetTitle(_conAutoTitle);
        const _conTitleEl = document.getElementById('con-title-input');
        if (_conTitleEl) _conTitleEl.value = _conAutoTitle;
        boardPersistLocalSession('constellation', data, {
          source: 'file-load',
          name: boardStripJsonExt(file.name)
        });
        setTimeout(() => {
          boardSetAutosaveFingerprint('constellation', conBuildSessionData());
          if (typeof boardSetDirty === 'function') boardSetDirty(false);
          else _boardIsDirty = false;
          if (typeof conUpdateRenameButtonVisibility === 'function') conUpdateRenameButtonVisibility();
        }, 200);
      };
      reader.readAsText(file);
    }

    // ── BOARD TEMPLATES ──────────────────────────────────────────────
    function conOpenTemplatePopup() {
      const nameInput = document.getElementById('con-template-name-input');
      if (nameInput) {
        const titleVal = window.conGetTitle ? window.conGetTitle() : '';
        nameInput.value = boardStripJsonExt(titleVal.trim());
      }
      if (typeof window.conOpenPremadeLibraryModal === 'function') {
        window.conOpenPremadeLibraryModal(null, null, 'templates');
        return;
      }
      conRenderTemplateList();
      const overlay = document.getElementById('con-premade-library-overlay');
      if (overlay) overlay.classList.add('active');
    }

    function conCloseTemplatePopup() {
      if (typeof window.conClosePremadeLibraryModal === 'function') {
        window.conClosePremadeLibraryModal();
        return;
      }
      const overlay = document.getElementById('con-premade-library-overlay');
      if (overlay) overlay.classList.remove('active');
    }

    async function conSaveTemplate() {
      const nameInput = document.getElementById('con-template-name-input');
      const name = (nameInput.value || '').trim();
      if (!name) { nameInput.focus(); return; }
      const data = conBuildSessionData();
      if (!conSessionHasContent(data)) {
        mdbToast(' Nothing to save as a template. Add at least one word first.');
        return;
      }
      const pageCount = Array.isArray(data.pages) && data.pages.length > 0 ? data.pages.length : 1;
      const templateData = Object.assign({}, data, { _type: 'constellation-template', _templateName: name });
      const filename = name.endsWith('.js') ? name : boardStripJsonExt(name) + '.js';
      const blob = boardBuildSessionBlob(templateData, 'CONSTELLATION_TEMPLATE_EXPORT');
      if (window.Desktop && Desktop.isElectron()) {
        await Desktop.saveBlob('constellationTemplates', filename, blob);
        conRenderTemplateList();
        if (typeof mdbToast === 'function') {
          mdbToast(pageCount > 1 ? `Template saved (${pageCount} pages)` : 'Template saved');
        }
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        a.click();
        URL.revokeObjectURL(a.href);
        if (typeof mdbToast === 'function') {
          mdbToast(pageCount > 1 ? `Template exported (${pageCount} pages)` : 'Template exported');
        }
      }
    }

    async function conRenderTemplateList() {
      const listEl = document.getElementById('con-template-list');
      listEl.innerHTML = '';
      if (!(window.Desktop && Desktop.isElectron())) {
        const note = document.createElement('div');
        note.className = 'session-load-empty';
        note.textContent = 'Open in Electron to browse saved templates. Use "Load from file" to load a template .js file.';
        listEl.appendChild(note);
        return;
      }
      let files = [];
      try {
        const r = await Desktop.listFiles('constellationTemplates', { extensions: ['.js', '.json'] });
        files = (r && Array.isArray(r.files)) ? r.files : [];
      } catch {
        const err = document.createElement('div');
        err.className = 'session-load-empty';
        err.textContent = 'Could not load template list.';
        listEl.appendChild(err);
        return;
      }
      if (!files.length) {
        const empty = document.createElement('div');
        empty.className = 'session-load-empty';
        empty.textContent = 'No templates saved yet. Save the current board as a template above.';
        listEl.appendChild(empty);
        return;
      }
      files.forEach(f => {
        const row = document.createElement('div');
        row.className = 'con-template-item';
        const nameEl = document.createElement('div');
        nameEl.className = 'con-template-item-name';
        nameEl.textContent = boardStripJsonExt(f.filename);
        const metaEl = document.createElement('div');
        metaEl.className = 'con-template-item-meta';
        metaEl.textContent = boardFormatWhen(f.mtimeMs);
        const loadBtn = document.createElement('button');
        loadBtn.type = 'button';
        loadBtn.className = 'action-btn btn-grey';
        loadBtn.style.cssText = 'font-size:0.72rem;padding:4px 9px;white-space:nowrap;';
        loadBtn.textContent = ' Load';
        loadBtn.onclick = () => conLoadTemplateByFilename(f.filename);
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'con-template-del-btn';
        delBtn.title = 'Delete template';
        delBtn.textContent = 'x';
        delBtn.onclick = () => conDeleteTemplate(f.filename);
        row.appendChild(nameEl);
        row.appendChild(metaEl);
        row.appendChild(loadBtn);
        row.appendChild(delBtn);
        listEl.appendChild(row);
      });
    }

    async function conLoadTemplateByFilename(filename) {
      if (!(window.Desktop && Desktop.isElectron())) return;
      const r = await Desktop.readText('constellationTemplates', filename);
      if (!r || !r.ok) { mdbToast(' Could not read template file.'); return; }
      let data;
      try { data = boardParseSessionText(r.content); }
      catch { mdbToast(' Template file is not valid session data.'); return; }
      if (data._type !== 'constellation-template' && data._type !== 'constellation' && !String(data._type || '').endsWith('-constellation')) {
        mdbToast(' This does not look like a valid Constellation template file.'); return;
      }
      conCloseTemplatePopup();
      _conRestoreSession(data);
      boardSetAutosaveFingerprint('constellation', data);
    }

    function conLoadTemplateFromFile(event) {
      const file = event.target.files[0];
      event.target.value = '';
      if (!file) return;
      const reader = new FileReader();
      reader.onload = e => {
        let data;
        try { data = boardParseSessionText(e.target.result); }
        catch { mdbToast(' Could not read file — make sure it is a valid template .js or .json file.'); return; }
        if (data && !data._type && (Array.isArray(data.nodes) || Array.isArray(data.pages))) {
          data._type = 'constellation';
        }
        if (data._type !== 'constellation-template' && data._type !== 'constellation' && !String(data._type || '').endsWith('-constellation')) {
          mdbToast(' This file does not look like a Constellation template or session file.'); return;
        }
        conCloseTemplatePopup();
        _conRestoreSession(data);
        boardSetAutosaveFingerprint('constellation', data);
      };
      reader.readAsText(file);
    }

    async function conDeleteTemplate(filename) {
      if (!await showConfirm('Delete template "' + boardStripJsonExt(filename) + '"?')) return;
      if (!(window.Desktop && Desktop.isElectron())) return;
      await Desktop.deleteFile('constellationTemplates', filename);
      conRenderTemplateList();
    }
    // ────────────────────────────────────────────────────────────────

    let _conLayoutRefreshRaf = null;
    function conScheduleLayoutRefresh() {
      const run = () => {
        if (typeof window.conGroupRefitAll === 'function') window.conGroupRefitAll();
        if (typeof window.conRedrawEdges === 'function') window.conRedrawEdges();
      };
      run();
      if (_conLayoutRefreshRaf) cancelAnimationFrame(_conLayoutRefreshRaf);
      _conLayoutRefreshRaf = requestAnimationFrame(() => {
        _conLayoutRefreshRaf = null;
        run();
      });
      if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
        document.fonts.ready.then(() => { run(); }).catch(() => {});
      }
    }
    window.conScheduleLayoutRefresh = conScheduleLayoutRefresh;

    if (typeof ResizeObserver !== 'undefined') {
      let _conLastObservedW = 0, _conLastObservedH = 0;
      const _conSectionObserver = new ResizeObserver(entries => {
        for (const entry of entries) {
          const cr = entry.contentRect;
          if (cr && cr.width > 0 && cr.height > 0 && (_conLastObservedW === 0 || _conLastObservedH === 0)) {
            _conLastObservedW = cr.width;
            _conLastObservedH = cr.height;
            conScheduleLayoutRefresh();
          } else if (cr) {
            _conLastObservedW = cr.width;
            _conLastObservedH = cr.height;
          }
        }
      });
      const _attachBoardSectionObserver = () => {
        const boardSection = document.getElementById('constellation-section');
        if (boardSection) _conSectionObserver.observe(boardSection);
      };
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', _attachBoardSectionObserver);
      } else {
        _attachBoardSectionObserver();
      }
    }

    function conGetBoardContentBottomFromData(data) {
      if (!data) return 0;
      let maxBottom = 0;
      (data.nodes || []).forEach(n => {
        const fs = parseFloat(n.fontSize) || 16;
        const h = fs * 2.5 + 20;
        const b = (Number(n.y) || 0) + h;
        if (b > maxBottom) maxBottom = b;
      });
      (data.notes || []).forEach(n => {
        const h = Number(n.height) || (Number(n.fontSize) || 14) * 4 + 30;
        const b = (Number(n.y) || 0) + h;
        if (b > maxBottom) maxBottom = b;
      });
      (data.media || []).forEach(m => {
        const b = (Number(m.y) || 0) + (Number(m.h) || 100);
        if (b > maxBottom) maxBottom = b;
      });
      (data.shapes || []).forEach(s => {
        const b = (Number(s.y) || 0) + (Number(s.h) || 50);
        if (b > maxBottom) maxBottom = b;
      });
      (data.drawings || []).forEach(d => {
        const b = (Number(d.y) || 0) + (Number(d.h) || 50);
        if (b > maxBottom) maxBottom = b;
      });
      return maxBottom;
    }

    // ── COMPETENCE TAGGING SYSTEM ────────────────────────────────────
  // Cross-module exports
  window.conQueueCurrentPageSnapshotPng = global.conQueueCurrentPageSnapshotPng = conQueueCurrentPageSnapshotPng;
  window.conTriggerLivePageSnapshot = global.conTriggerLivePageSnapshot = conTriggerLivePageSnapshot;
  window.conSaveSessionFolderBundle = global.conSaveSessionFolderBundle = conSaveSessionFolderBundle;
  window.conTrySilentInitialSave = global.conTrySilentInitialSave = conTrySilentInitialSave;
  window.conSaveSession = global.conSaveSession = conSaveSession;
  window.conSuggestDuplicateFilename = global.conSuggestDuplicateFilename = conSuggestDuplicateFilename;
  window.conDuplicateCurrentFile = global.conDuplicateCurrentFile = conDuplicateCurrentFile;
  window.conShowVersionHistory = global.conShowVersionHistory = conShowVersionHistory;
  window.conOpenCurrentFileVersions = global.conOpenCurrentFileVersions = conOpenCurrentFileVersions;
  window.conRenameVersionHistoryFiles = global.conRenameVersionHistoryFiles = conRenameVersionHistoryFiles;
  window.conLoadSession = global.conLoadSession = conLoadSession;
  window.conOpenTemplatePopup = global.conOpenTemplatePopup = conOpenTemplatePopup;
  window.conCloseTemplatePopup = global.conCloseTemplatePopup = conCloseTemplatePopup;
  window.conRenderTemplateList = global.conRenderTemplateList = conRenderTemplateList;
  window.conSaveTemplate = global.conSaveTemplate = conSaveTemplate;
  window.conLoadTemplateFromFile = global.conLoadTemplateFromFile = conLoadTemplateFromFile;
  window.conScheduleLayoutRefresh = global.conScheduleLayoutRefresh = conScheduleLayoutRefresh;
  window.conGetBoardContentBottomFromData = global.conGetBoardContentBottomFromData = conGetBoardContentBottomFromData;

})(typeof window !== "undefined" ? window : this);
