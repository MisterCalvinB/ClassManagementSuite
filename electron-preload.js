let contextBridge = null;
let ipcRenderer = null;
let webFrame = null;
let webUtils = null;

try {
  const electronApi = /** @type {any} */ (require('electron') || {});
  contextBridge = electronApi.contextBridge || null;
  ipcRenderer = electronApi.ipcRenderer || null;
  webFrame = electronApi.webFrame || null;
  webUtils = electronApi.webUtils || null;
} catch (error) {
  // Keep preload alive so renderer can still boot even if Electron internals fail.
  console.error('Failed to initialize Electron preload bridge:', error);
}

const bridgeUnavailableError = {
  ok: false,
  error: 'Electron desktop bridge is unavailable in this renderer context.'
};

function unavailable() {
  return Promise.resolve(bridgeUnavailableError);
}

function invoke(channel, request) {
  if (!ipcRenderer || typeof ipcRenderer.invoke !== 'function') {
    return unavailable();
  }
  return ipcRenderer.invoke(channel, request);
}

const exposedApi = {
  isElectron: !!(contextBridge && ipcRenderer),
  reportRendererError(data) {
    return invoke('app:report-renderer-error', data);
  },
  getCrashDumps() {
    return invoke('app:get-crash-dumps');
  },
  getSystemFonts() {
    return invoke('app:get-system-fonts');
  },
  openCrashDumpsDir() {
    return invoke('app:open-crash-dumps-dir');
  },
  getLatestCrashDump() {
    return invoke('app:get-latest-crash-dump');
  },
  getScreenSources(request) {
    return invoke('app:get-screen-sources', request);
  },
  getAppWindows() {
    return invoke('app:get-app-windows');
  },
  setDisplayCaptureTarget(request) {
    return invoke('app:set-display-capture-target', request);
  },
  openDesktopOverlay(request) {
    return invoke('app:open-desktop-overlay', request);
  },
  closeDesktopOverlay() {
    return invoke('app:close-desktop-overlay');
  },
  setOverlayPassthrough(request) {
    return invoke('app:set-overlay-passthrough', request);
  },
  startScreenRegionCapture(request) {
    return invoke('app:start-screen-region-capture', request);
  },
  getCropperImage() {
    return invoke('app:get-cropper-image');
  },
  completeScreenRegionCapture(payload) {
    return invoke('app:complete-screen-region-capture', payload);
  },
  cancelScreenRegionCapture() {
    return invoke('app:cancel-screen-region-capture');
  },
  onBoardInsertCapture(callback) {
    if (!ipcRenderer || typeof callback !== 'function') return () => {};
    const sub = (_event, data) => callback(data);
    ipcRenderer.on('app:board-insert-capture', sub);
    return () => ipcRenderer.removeListener('app:board-insert-capture', sub);
  },
  onOverlayCaptureDone(callback) {
    if (!ipcRenderer || typeof callback !== 'function') return () => {};
    const sub = (_event, data) => callback(data);
    ipcRenderer.on('app:overlay-capture-done', sub);
    return () => ipcRenderer.removeListener('app:overlay-capture-done', sub);
  },
  saveFile(request) {
    return invoke('app:save-file', request);
  },
  saveFiles(request) {
    return invoke('app:save-files', request);
  },
  updateSessionContext(context) {
    return invoke('app:update-session-context', context);
  },
  checkBoardFileOpen(query) {
    return invoke('app:check-board-file-open', query);
  },
  checkFileOpen(request) {
    return invoke('app:check-file-open', request);
  },
  getSessionState() {
    return invoke('app:get-session-state');
  },
  saveBoardArchive(request) {
    return invoke('app:save-board-archive', request);
  },
  readBoardArchive(request) {
    return invoke('app:read-board-archive', request);
  },
  inspectBoardArchive(request) {
    return invoke('app:inspect-board-archive', request);
  },
  updateBoardArchiveMeta(request) {
    return invoke('app:update-board-archive-meta', request);
  },
  listFiles(request) {
    return invoke('app:list-files', request);
  },
  listByPath(request) {
    return invoke('app:list-by-path', request);
  },
  quickSwitcherIndex() {
    return invoke('app:quick-switcher-index');
  },
  createDirectoryByPath(request) {
    return invoke('app:create-directory-by-path', request);
  },
  readFile(request) {
    return invoke('app:read-file', request);
  },
  resolvePath(request) {
    return invoke('app:resolve-path', request);
  },
  readByPath(request) {
    return invoke('app:read-by-path', request);
  },
  openHtml(request) {
    return invoke('app:open-html', request);
  },
  setAlwaysOnTop(flag) {
    return invoke('app:set-always-on-top', flag);
  },
  isAlwaysOnTop() {
    return invoke('app:is-always-on-top');
  },
  printHtml(request) {
    return invoke('app:print-html', request);
  },
  printPdf(request) {
    return invoke('app:print-pdf', request);
  },
  exportDocx(request) {
    return invoke('app:export-docx', request);
  },
  exportOdt(request) {
    return invoke('app:export-odt', request);
  },
  exportEpub(request) {
    return invoke('app:export-epub', request);
  },
  readOdt(request) {
    return invoke('app:read-odt', request);
  },
  renameFile(request) {
    return invoke('app:rename-file', request);
  },
  renameByPath(request) {
    return invoke('app:rename-by-path', request);
  },
  statByPath(request) {
    return invoke('app:stat-by-path', request);
  },
  copyByPath(request) {
    return invoke('app:copy-by-path', request);
  },
  moveByPath(request) {
    return invoke('app:move-by-path', request);
  },
  deleteFile(request) {
    return invoke('app:delete-file', request);
  },
  deleteByPath(request) {
    return invoke('app:delete-by-path', request);
  },
  openExternal(request) {
    return invoke('app:open-external', request);
  },
  openWebWindow(request) {
    return invoke('app:open-web-window', request);
  },
  getWebAdBlock() {
    return invoke('app:get-web-adblock');
  },
  setWebAdBlock(request) {
    return invoke('app:set-web-adblock', request);
  },
  fetchUrl(request) {
    return invoke('app:fetch-url', request);
  },
  openNative(request) {
    return invoke('app:open-native', request);
  },
  showInFolder(request) {
    return invoke('app:show-in-folder', request);
  },
  duplicateByPath(request) {
    return invoke('app:duplicate-by-path', request);
  },
  backupZip() {
    return invoke('app:backup-zip');
  },
  restoreZip() {
    return invoke('app:restore-zip');
  },
  applyRestoreChoices(request) {
    return invoke('app:apply-restore-choices', request);
  },
  resetFolders(request) {
    return invoke('app:reset-folders', request);
  },
  getExportRoots() {
    return invoke('app:get-export-roots');
  },
  saveExportRoots(request) {
    return invoke('app:save-export-roots', request);
  },
  getDataLocation() {
    return invoke('app:get-data-location');
  },
  pickDataLocation() {
    return invoke('app:pick-data-location');
  },
  confirmDefaultDataLocation() {
    return invoke('app:confirm-default-data-location');
  },
  resetDataLocation() {
    return invoke('app:reset-data-location');
  },
  migrateDataLocation(request) {
    return invoke('app:migrate-data-location', request);
  },
  getBackupLocation() {
    return invoke('app:get-backup-location');
  },
  setBackupFormat(format) {
    return invoke('app:set-backup-format', { format });
  },
  setBackupSchedule(request) {
    return invoke('app:set-backup-schedule', request);
  },
  checkScheduledBackup() {
    return invoke('app:check-scheduled-backup');
  },
  pickBackupLocation() {
    return invoke('app:pick-backup-location');
  },
  runBackup(request) {
    return invoke('app:run-backup', request);
  },
  getSyncLocation() {
    return invoke('app:get-sync-location');
  },
  checkSyncAccessibility(request) {
    return invoke('app:check-sync-accessibility', request);
  },
  setStartupSync(request) {
    return invoke('app:set-startup-sync', request);
  },
  pickSyncLocation() {
    return invoke('app:pick-sync-location');
  },
  runSync(request) {
    return invoke('app:run-sync', request);
  },
  readSyncPair(request) {
    return invoke('app:read-sync-pair', request);
  },
  applySyncChoices(request) {
    return invoke('app:apply-sync-choices', request);
  },
  resetSyncBaseline() {
    return invoke('app:reset-sync-baseline');
  },
  getSyncLog() {
    return invoke('app:get-sync-log');
  },
  clearSyncLog() {
    return invoke('app:clear-sync-log');
  },
  getAutoSync() {
    return invoke('app:get-auto-sync');
  },
  setAutoSync(request) {
    return invoke('app:set-auto-sync', request);
  },
  setUsbSync(request) {
    return invoke('app:set-usb-sync', request);
  },
  dismissUsbSync() {
    return invoke('app:dismiss-usb-sync');
  },
  getSeedConflicts() {
    return invoke('app:get-seed-conflicts');
  },
  applyMergeChoices(request) {
    return invoke('app:apply-merge-choices', request);
  },
  exportFiles(request) {
    return invoke('app:export-files', request);
  },
  zipAndDeleteArchived(request) {
    return invoke('app:zip-and-delete-archived', request);
  },
  saveToDisk(request) {
    return invoke('app:save-to-disk', request);
  },
  pickFolder(request) {
    return invoke('app:pick-folder', request);
  },
  pickAndReadFile(request) {
    return invoke('app:pick-and-read-file', request);
  },
  readDiskFile(request) {
    return invoke('app:read-disk-file', request);
  },
  writeDiskFile(request) {
    return invoke('app:write-disk-file', request);
  },
  statDiskFile(request) {
    return invoke('app:stat-disk-file', request);
  },
  renameDiskFile(request) {
    return invoke('app:rename-disk-file', request);
  },
  pickAndCopyFiles(request) {
    return invoke('app:pick-and-copy-files', request);
  },
  migrateClassUuids() {
    return invoke('app:migrate-class-uuids');
  },
  openTool(request) {
    return invoke('app:open-tool', request);
  },
  openSplit(request) {
    return invoke('app:open-split', request);
  },
  arrangeSideBySide(request) {
    return invoke('app:arrange-side-by-side', request);
  },
  getWindowsState() {
    return invoke('app:get-windows-state');
  },
  reorderWindows(request) {
    return invoke('app:reorder-windows', request);
  },
  applyWindowPreset(request) {
    return invoke('app:apply-window-preset', request);
  },
  windowAction(request) {
    return invoke('app:window-action', request);
  },
  getWindowPresets() {
    return invoke('app:get-window-presets');
  },
  saveWindowPresets(request) {
    return invoke('app:save-window-presets', request);
  },
  onWindowsChanged(callback) {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('app:windows-changed', handler);
    return () => {
      try { ipcRenderer.removeListener('app:windows-changed', handler); } catch (_) {}
    };
  },
  onRoutineOffer(callback) {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('app:routine-offer', handler);
    return () => {
      try { ipcRenderer.removeListener('app:routine-offer', handler); } catch (_) {}
    };
  },
  respondRoutineOffer(request) {
    return invoke('app:respond-routine-offer', request);
  },
  goToLauncher() {
    return invoke('app:go-to-launcher');
  },
  closeWindow() {
    return invoke('app:close-window');
  },
  consumeCloseIntent() {
    return invoke('app:consume-close-intent');
  },
  loadPage(request) {
    return invoke('app:load-page', request);
  },
  isTimerWindowOpen() {
    return invoke('app:is-timer-window-open');
  },
  isToolOpen(request) {
    return invoke('app:is-tool-open', request);
  },
  timerCommand(request) {
    return invoke('app:timer-command', request);
  },
  timerState() {
    return invoke('app:timer-state');
  },
  openTimerWindow(request) {
    return invoke('app:open-timer-window', request);
  },
  openMirrorWindow(request) {
    return invoke('app:open-mirror-window', request);
  },
  mirrorWindowCommand(command) {
    return invoke('app:mirror-window-command', command);
  },
  openCmsPresentation(request) {
    return invoke('app:open-cms-presentation', request);
  },
  isCmsPresentationOpen() {
    return invoke('app:cms-presentation-open');
  },
  cmsPresentationCommand(command) {
    return invoke('app:cms-presentation-command', command);
  },
  learningToolsPresentationCommand(command) {
    return invoke('app:learning-tools-presentation-command', command);
  },
  openOralPresenter(request) {
    return invoke('app:open-oral-presenter', request);
  },
  isOralPresenterOpen() {
    return invoke('app:oral-presenter-open');
  },
  oralPresenterCommand(command) {
    return invoke('app:oral-presenter-command', command);
  },
  openDocPresentation(request) {
    return invoke('app:open-doc-presentation', request);
  },
  isDocPresentationOpen() {
    return invoke('app:doc-presentation-open');
  },
  docPresentationCommand(command) {
    return invoke('app:doc-presentation-command', command);
  },
  openPdfPresentation(request) {
    return invoke('app:open-pdf-presentation', request);
  },
  isPdfPresentationOpen() {
    return invoke('app:pdf-presentation-open');
  },
  pdfPresentationCommand(command) {
    return invoke('app:pdf-presentation-command', command);
  },
  onPdfPresentationClosed(callback) {
    if (!ipcRenderer) return;
    ipcRenderer.on('app:pdf-presentation-closed', function () { callback(); });
  },
  setZoomFactor(factor) {
    if (webFrame && typeof webFrame.setZoomFactor === 'function') {
      webFrame.setZoomFactor(factor);
    }
    return invoke('app:set-zoom-factor', factor);
  },
  getZoomFactor() {
    if (webFrame && typeof webFrame.getZoomFactor === 'function') {
      return webFrame.getZoomFactor();
    }
    return 1;
  },
  adjustZoom(delta) {
    return invoke('app:adjust-zoom', delta);
  },
  resetZoom() {
    return invoke('app:reset-zoom');
  },
  disableVisualZoom() {
    if (webFrame && typeof webFrame.setVisualZoomLevelLimits === 'function') {
      webFrame.setVisualZoomLevelLimits(1, 1);
    }
  },
  onPdfZoom(callback) {
    if (!ipcRenderer || typeof callback !== 'function') return () => {};
    const handler = function (_event, action) { callback(action); };
    ipcRenderer.on('app:pdf-zoom', handler);
    return () => {
      try { ipcRenderer.removeListener('app:pdf-zoom', handler); } catch (_) {}
    };
  },
  remoteStart(request) {
    return invoke('app:remote-start', request);
  },
  remoteStop() {
    return invoke('app:remote-stop');
  },
  remoteStatus() {
    return invoke('app:remote-status');
  },
  remotePushState(stateData) {
    return invoke('app:remote-push-state', stateData);
  },
  remoteNewToken() {
    return invoke('app:remote-new-token');
  },
  remoteConfigRead() {
    return invoke('app:remote-config-read');
  },
  remoteConfigSave(config) {
    return invoke('app:remote-config-save', config);
  },
  remoteRegisterHost(meta) {
    return invoke('app:remote-register-host', meta);
  },
  remoteUnregisterHost() {
    return invoke('app:remote-unregister-host');
  },
  remotePingTest() {
    return invoke('app:remote-ping-test');
  },
  onRemoteAction(callback) {
    if (!ipcRenderer || typeof callback !== 'function') return () => {};
    const sub = (_event, data) => callback(data);
    ipcRenderer.on('remote:action', sub);
    return () => {
      try { ipcRenderer.removeListener('remote:action', sub); } catch (_) {}
    };
  },
  onRemoteStatus(callback) {
    if (!ipcRenderer || typeof callback !== 'function') return () => {};
    const sub = (_event, data) => callback(data);
    ipcRenderer.on('remote:status', sub);
    return () => {
      try { ipcRenderer.removeListener('remote:status', sub); } catch (_) {}
    };
  },
  onRemoteRequestState(callback) {
    if (!ipcRenderer || typeof callback !== 'function') return () => {};
    const sub = (_event, data) => callback(data);
    ipcRenderer.on('remote:request-state', sub);
    return () => {
      try { ipcRenderer.removeListener('remote:request-state', sub); } catch (_) {}
    };
  },
  quizSaveResult(payload) {
    return invoke('app:quiz-save-result', payload);
  },
  quizServerStart(request) {
    return invoke('app:quiz-server-start', request);
  },
  quizServerStop() {
    return invoke('app:quiz-server-stop');
  },
  quizServerStatus() {
    return invoke('app:quiz-server-status');
  },
  onPlannerReminder(callback) {
    if (!ipcRenderer) return;
    ipcRenderer.on('planner:reminder', function (_event, data) { callback(data); });
  },
  dismissPlannerReminder() {
    if (!ipcRenderer) return;
    ipcRenderer.send('planner:reminder-dismiss');
  },
  reloadPlannerReminders() {
    if (!ipcRenderer) return;
    ipcRenderer.send('planner:reload-entries');
  },
  onPlannerReminderDismiss(callback) {
    if (!ipcRenderer) return;
    ipcRenderer.on('planner:reminder-dismiss', function () { callback(); });
  },
  onDataChanged(callback) {
    if (!ipcRenderer) return;
    ipcRenderer.on('app:data-changed', function (_event, data) { callback(data); });
  },
  onUsbSyncDetected(callback) {
    if (!ipcRenderer) return () => {};
    const sub = (_event, data) => callback(data);
    ipcRenderer.on('app:usb-sync-detected', sub);
    return () => ipcRenderer.removeListener('app:usb-sync-detected', sub);
  },
  onUsbSyncDismissed(callback) {
    if (!ipcRenderer) return () => {};
    const sub = (_event, data) => callback(data);
    ipcRenderer.on('app:usb-sync-dismissed', sub);
    return () => ipcRenderer.removeListener('app:usb-sync-dismissed', sub);
  },
  hasSecondDisplay() {
    return invoke('app:has-second-display');
  },
  onDisplayChanged(callback) {
    if (!ipcRenderer) return;
    ipcRenderer.on('display-changed', function (_event, data) { callback(data); });
  },

  // ── FTP Sync ────────────────────────────────────────────────────────────────
  ftpGetConfig()         { return invoke('app:ftp-get-config'); },
  ftpSaveConfig(request) { return invoke('app:ftp-save-config', request); },
  ftpTest()              { return invoke('app:ftp-test'); },
  ftpUpload()            { return invoke('app:ftp-upload'); },
  ftpDownload()          { return invoke('app:ftp-download'); },
  ftpSync()              { return invoke('app:ftp-sync'); },

  // ── Google Drive Sync ───────────────────────────────────────────────────────
  driveGetConfig()                  { return invoke('app:drive-get-config'); },
  driveSaveCredentials(request)     { return invoke('app:drive-save-credentials', request); },
  driveAuthStart()                  { return invoke('app:drive-auth-start'); },
  driveDisconnect()                 { return invoke('app:drive-disconnect'); },
  driveUpload()                     { return invoke('app:drive-upload'); },
  driveDownload()                   { return invoke('app:drive-download'); },
  driveSync()                       { return invoke('app:drive-sync'); },

  // ── WebDAV Sync ─────────────────────────────────────────────────────────────
  webdavGetConfig()         { return invoke('app:webdav-get-config'); },
  webdavSaveConfig(request) { return invoke('app:webdav-save-config', request); },
  webdavTest()              { return invoke('app:webdav-test'); },
  webdavUpload()            { return invoke('app:webdav-upload'); },
  webdavDownload()          { return invoke('app:webdav-download'); },
  webdavSync()              { return invoke('app:webdav-sync'); },

  // ── Cloud Bidirectional Conflict Resolution ─────────────────────────────────
  cloudReadSyncPair(request)     { return invoke('app:cloud-read-sync-pair', request); },
  cloudApplySyncChoices(request) { return invoke('app:cloud-apply-sync-choices', request); },

  // ── Backup file management ──────────────────────────────────────────────────
  listBakFiles()              { return invoke('app:list-bak-files'); },
  deleteBakFiles(request)     { return invoke('app:delete-bak-files', request); },
  restoreBakFile(request)     { return invoke('app:restore-bak-file', request); },

  // ── Batch Time-Related Archiving & Rollover ─────────────────────────────────
  archiveTimeData(options)    { return invoke('app:archive-time-data', options); },
  listArchives()              { return invoke('app:list-archives'); },
  inspectArchive(request)     { return invoke('app:inspect-archive', request); },
  restoreArchive(request)     { return invoke('app:restore-archive', request); },
  deleteArchive(request)      { return invoke('app:delete-archive', request); },

  // ── Clipboard (Desktop native via IPC) ──────────────────────────────────────
  clipboardReadText() {
    return invoke('app:clipboard-read-text');
  },
  clipboardReadHtml() {
    return invoke('app:clipboard-read-html');
  },
  clipboardReadImage() {
    return invoke('app:clipboard-read-image');
  },
  clipboardWriteText(text) {
    return invoke('app:clipboard-write-text', text);
  },
  clipboardWriteImage(dataUrl) {
    return invoke('app:clipboard-write-image', dataUrl);
  },
  captureHtmlImage(request) {
    return invoke('app:capture-html-image', request);
  },

  // ── Media Converter Engine ──────────────────────────────────────────────────
  mediaCheckEngine() {
    return invoke('media:check-engine');
  },
  mediaSelectInputFiles(request) {
    return invoke('media:select-input-files', request);
  },
  mediaSelectOutputFolder() {
    return invoke('media:select-output-folder');
  },
  mediaProbe(request) {
    return invoke('media:probe', request);
  },
  mediaConvert(request) {
    return invoke('media:convert', request);
  },
  mediaCancel(request) {
    return invoke('media:cancel', request);
  },
  mediaEditorRender(request) {
    return invoke('media:editor-render', request);
  },
  mediaDownloadEngine() {
    return invoke('media:download-engine');
  },
  mediaAudioToWavBase64(request) {
    return invoke('media:audio-to-wav-base64', request);
  },
  dictionaryListBanks() {
    return invoke('dictionary:list-banks');
  },
  dictionarySetBanks(request) {
    return invoke('dictionary:set-banks', request);
  },
  dictionarySearch(request) {
    return invoke('dictionary:search', request);
  },
  dictionaryStatus() {
    return invoke('dictionary:status');
  },
  dictionaryDispose() {
    return invoke('dictionary:dispose');
  },
  onDictionaryLookup(callback) {
    if (!ipcRenderer || typeof ipcRenderer.on !== 'function') return () => {};
    const listener = (_event, data) => {
      try { callback(data); } catch (e) { console.error('Dictionary lookup listener error:', e); }
    };
    ipcRenderer.on('cmt:dictionary-search', listener);
    return () => {
      try { ipcRenderer.removeListener('cmt:dictionary-search', listener); } catch (_) {}
    };
  },
  onMediaEngineDownloadProgress(callback) {
    if (!ipcRenderer || typeof ipcRenderer.on !== 'function') return () => {};
    const listener = (_event, data) => {
      try { callback(data); } catch (e) { console.error('Media download progress listener error:', e); }
    };
    ipcRenderer.on('media:engine-download-progress', listener);
    return () => {
      try { ipcRenderer.removeListener('media:engine-download-progress', listener); } catch (_) {}
    };
  },
  onMediaProgress(callback) {
    if (!ipcRenderer || typeof ipcRenderer.on !== 'function') return () => {};
    const listener = (_event, data) => {
      try { callback(data); } catch (e) { console.error('Media progress listener error:', e); }
    };
    ipcRenderer.on('media:progress', listener);
    return () => {
      try { ipcRenderer.removeListener('media:progress', listener); } catch (_) {}
    };
  },
  // ── Whisper Speech Recognition Models ──────────────────────────────────────
  whisperListModels() {
    return invoke('whisper:list-models');
  },
  whisperGetConfig() {
    return invoke('whisper:get-config');
  },
  whisperSetActiveModel(request) {
    return invoke('whisper:set-active-model', request);
  },
  whisperDeleteModel(request) {
    return invoke('whisper:delete-model', request);
  },
  whisperDownloadModel(request) {
    return invoke('whisper:download-model', request);
  },
  whisperCancelDownload(request) {
    return invoke('whisper:cancel-download', request);
  },
  onWhisperDownloadProgress(callback) {
    if (!ipcRenderer || typeof ipcRenderer.on !== 'function') return () => {};
    const listener = (_event, data) => {
      try { callback(data); } catch (e) { console.error('Whisper download progress listener error:', e); }
    };
    ipcRenderer.on('whisper:download-progress', listener);
    return () => {
      try { ipcRenderer.removeListener('whisper:download-progress', listener); } catch (_) {}
    };
  },
  onWhisperActiveModelChanged(callback) {
    if (!ipcRenderer || typeof ipcRenderer.on !== 'function') return () => {};
    const listener = (_event, data) => {
      try { callback(data); } catch (e) { console.error('Whisper active model listener error:', e); }
    };
    ipcRenderer.on('whisper:active-model-changed', listener);
    return () => {
      try { ipcRenderer.removeListener('whisper:active-model-changed', listener); } catch (_) {}
    };
  },
  // ── Offline Small Language Models (SLM) ────────────────────────────────────
  slmListModels() {
    return invoke('slm:list-models');
  },
  slmGetConfig() {
    return invoke('slm:get-config');
  },
  slmSetActiveModel(request) {
    return invoke('slm:set-active-model', request);
  },
  slmSetDevice(request) {
    return invoke('slm:set-device', request);
  },
  slmSetContextSize(request) {
    return invoke('slm:set-context-size', request);
  },
  slmDeleteModel(request) {
    return invoke('slm:delete-model', request);
  },
  slmRenameModel(request) {
    return invoke('slm:rename-model', request);
  },
  slmDownloadModel(request) {
    return invoke('slm:download-model', request);
  },
  slmOpenModelsDir() {
    return invoke('slm:open-models-dir');
  },
  slmInspectHfRepo(request) {
    return invoke('slm:inspect-hf-repo', request);
  },
  slmImportHfModel(request) {
    return invoke('slm:import-hf-model', request);
  },
  slmSearchHfModels(request) {
    return invoke('slm:search-hf-models', request);
  },
  slmPauseDownload(request) {
    return invoke('slm:pause-download', request);
  },
  slmResumeDownload(request) {
    return invoke('slm:resume-download', request);
  },
  slmListPausedDownloads() {
    return invoke('slm:list-paused-downloads');
  },
  slmDiscardDownload(request) {
    return invoke('slm:discard-download', request);
  },
  onSlmDownloadProgress(callback) {
    if (!ipcRenderer || typeof ipcRenderer.on !== 'function') return () => {};
    const listener = (_event, data) => {
      try { callback(data); } catch (e) { console.error('SLM download progress listener error:', e); }
    };
    ipcRenderer.on('slm:download-progress', listener);
    return () => {
      try { ipcRenderer.removeListener('slm:download-progress', listener); } catch (_) {}
    };
  },
  slmHostWarmUp(request) {
    return invoke('slm:host-warm-up', request);
  },
  slmHostRequest(request) {
    return invoke('slm:host-request', request);
  },
  slmHostAbort(requestId) {
    return invoke('slm:host-abort', { requestId });
  },
  slmHostGetState() {
    return invoke('slm:host-get-state');
  },
  slmSetSessionConcurrentChoice(choice) {
    return invoke('slm:set-session-concurrent-choice', { choice: typeof choice === 'string' ? choice : '' });
  },
  slmGetSpeedStats() {
    return invoke('slm:get-speed-stats');
  },
  slmResetSpeedStats(modelId) {
    return invoke('slm:reset-speed-stats', { modelId: modelId || '' });
  },
  ocrEnsureLang(request) {
    return invoke('ocr:ensure-lang', request);
  },
  slmHostEmit(payload) {
    if (ipcRenderer && typeof ipcRenderer.send === 'function') {
      ipcRenderer.send('slm:host-emit', payload);
    }
  },
  onSlmHostCommand(callback) {
    if (!ipcRenderer || typeof ipcRenderer.on !== 'function') return () => {};
    const listener = (_event, data) => {
      try { callback(data); } catch (e) { console.error('SLM host command listener error:', e); }
    };
    ipcRenderer.on('slm:host-command', listener);
    return () => {
      try { ipcRenderer.removeListener('slm:host-command', listener); } catch (_) {}
    };
  },
  onSlmHostEvent(callback) {
    if (!ipcRenderer || typeof ipcRenderer.on !== 'function') return () => {};
    const listener = (_event, data) => {
      try { callback(data); } catch (e) { console.error('SLM host event listener error:', e); }
    };
    ipcRenderer.on('slm:host-event', listener);
    return () => {
      try { ipcRenderer.removeListener('slm:host-event', listener); } catch (_) {}
    };
  },
  slmGetStudioConfig() {
    return invoke('slm:get-studio-config');
  },
  slmSaveStudioConfig(config) {
    return invoke('slm:save-studio-config', config);
  },
  // ── Text-to-Speech (Piper TTS) ────────────────────────────────────────────
  ttsGetConfig() {
    return invoke('tts:get-config');
  },
  ttsSetConfig(patch) {
    return invoke('tts:set-config', patch);
  },
  ttsListModels() {
    return invoke('tts:list-models');
  },
  ttsDownloadEngine() {
    return invoke('tts:download-engine');
  },
  ttsDownloadModel(request) {
    return invoke('tts:download-model', request);
  },
  ttsDeleteModel(request) {
    return invoke('tts:delete-model', request);
  },
  ttsSynthesize(request) {
    return invoke('tts:synthesize', request);
  },
  ttsAbort(request) {
    return invoke('tts:abort', request);
  },
  onTtsDownloadProgress(callback) {
    if (!ipcRenderer || typeof ipcRenderer.on !== 'function') return () => {};
    const listener = (_event, data) => {
      try { callback(data); } catch (e) { console.error('TTS download progress listener error:', e); }
    };
    ipcRenderer.on('tts:download-progress', listener);
    return () => {
      try { ipcRenderer.removeListener('tts:download-progress', listener); } catch (_) {}
    };
  },
  onTtsSpeakSelection(callback) {
    if (!ipcRenderer || typeof ipcRenderer.on !== 'function') return () => {};
    const listener = (_event, data) => {
      try { callback(data); } catch (e) { console.error('TTS speak selection listener error:', e); }
    };
    ipcRenderer.on('tts:speak-selection', listener);
    return () => {
      try { ipcRenderer.removeListener('tts:speak-selection', listener); } catch (_) {}
    };
  },
  llamaGetStatus() {
    return invoke('llama:get-status');
  },
  llamaDownloadEngine() {
    return invoke('llama:download-engine');
  },
  llamaDeleteEngine() {
    return invoke('llama:delete-engine');
  },
  onLlamaDownloadProgress(callback) {
    if (!ipcRenderer || typeof ipcRenderer.on !== 'function') return () => {};
    const listener = (_event, data) => {
      try { callback(data); } catch (e) { console.error('Llama download progress listener error:', e); }
    };
    ipcRenderer.on('llama:download-progress', listener);
    return () => {
      try { ipcRenderer.removeListener('llama:download-progress', listener); } catch (_) {}
    };
  },
  getPathForFile(file) {
    if (webUtils && typeof webUtils.getPathForFile === 'function' && file) {
      try {
        return webUtils.getPathForFile(file);
      } catch (_) {}
    }
    return file ? (file.path || '') : '';
  },
  // ── Audit Console & Diagnostic Logging ─────────────────────────────────────
  auditOpenConsole() {
    return invoke('audit:open-console');
  },
  auditGetSnapshot() {
    return invoke('audit:get-snapshot');
  },
  auditGetStats() {
    return invoke('audit:get-stats');
  },
  auditClear() {
    return invoke('audit:clear');
  },
  auditResetPeaks() {
    return invoke('audit:reset-peaks');
  },
  auditFreeMemory() {
    return invoke('audit:free-memory');
  },
  auditGetSystemInfo() {
    return invoke('audit:get-system-info');
  },
  onAuditPurgeMemory(callback) {
    if (!ipcRenderer || typeof callback !== 'function') return () => {};
    const listener = (_event, payload) => {
      try {
        if (webFrame && typeof webFrame.clearCache === 'function') {
          webFrame.clearCache();
        }
      } catch (_) {}
      try { callback(payload); } catch (e) { console.error(e); }
    };
    ipcRenderer.on('audit:purge-renderer-memory', listener);
    return () => {
      try { ipcRenderer.removeListener('audit:purge-renderer-memory', listener); } catch (_) {}
    };
  },
  auditSendPurgeMemoryAck(payload) {
    try { ipcRenderer.send('audit:purge-renderer-memory-ack', payload); } catch (_) {}
  },
  onAuditSpike(callback) {
    if (!ipcRenderer || typeof ipcRenderer.on !== 'function') return () => {};
    const listener = (_event, spike) => {
      try { callback(spike); } catch (e) { console.error('Audit spike listener error:', e); }
    };
    ipcRenderer.on('audit:spike', listener);
    return () => {
      try { ipcRenderer.removeListener('audit:spike', listener); } catch (_) {}
    };
  },
  auditSetEnabled(flag) {
    return invoke('audit:set-enabled', !!flag);
  },
  auditSetStartOnLaunch(flag) {
    return invoke('audit:set-start-on-launch', !!flag);
  },
  auditSetAlwaysOnTop(flag) {
    return invoke('audit:set-always-on-top', !!flag);
  },
  auditIsEnabled() {
    return invoke('audit:is-enabled');
  },
  auditSendRendererLogs(entries) {
    if (!ipcRenderer || typeof ipcRenderer.send !== 'function') return;
    try { ipcRenderer.send('audit:renderer-log', entries); } catch (_) {}
  },
  onAuditLogBatch(callback) {
    if (!ipcRenderer || typeof ipcRenderer.on !== 'function') return () => {};
    const listener = (_event, batch) => {
      try { callback(batch); } catch (e) { console.error('Audit log batch listener error:', e); }
    };
    ipcRenderer.on('audit:log-batch', listener);
    return () => {
      try { ipcRenderer.removeListener('audit:log-batch', listener); } catch (_) {}
    };
  },
  onAuditModeChanged(callback) {
    if (!ipcRenderer || typeof ipcRenderer.on !== 'function') return () => {};
    const listener = (_event, state) => {
      try { callback(state); } catch (e) { console.error('Audit mode listener error:', e); }
    };
    ipcRenderer.on('audit:mode-changed', listener);
    return () => {
      try { ipcRenderer.removeListener('audit:mode-changed', listener); } catch (_) {}
    };
  }
};

if (contextBridge && typeof contextBridge.exposeInMainWorld === 'function') {
  try {
    contextBridge.exposeInMainWorld('electronApi', exposedApi);
  } catch (error) {
    // contextBridge throws when contextIsolation is disabled.
    globalThis.electronApi = exposedApi;
  }
} else {
  // Fallback for unexpected contexts; avoids total renderer failure.
  globalThis.electronApi = exposedApi;
}
