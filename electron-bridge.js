(function () {
  function getDesktopApi() {
    if (typeof window !== 'undefined' && window.electronApi) {
      return window.electronApi;
    }
    try {
      if (typeof window !== 'undefined' && window.parent && window.parent !== window && window.parent.electronApi) {
        return window.parent.electronApi;
      }
    } catch (_) {}
    try {
      if (typeof window !== 'undefined' && window.top && window.top !== window && window.top.electronApi) {
        return window.top.electronApi;
      }
    } catch (_) {}
    return null;
  }

  function isElectron() {
    const desktopApi = getDesktopApi();
    return !!(desktopApi && desktopApi.isElectron);
  }

  async function saveText(target, filename, content, subdir = null) {
    if (!isElectron()) {
      return null;
    }
    const req = { target, filename, content, encoding: "utf8" };
    if (subdir) {
      req.subdir = subdir;
    } else if (typeof filename === 'string' && (filename.includes('/') || filename.includes('\\'))) {
      const parts = filename.replace(/\\/g, '/').split('/');
      const fn = parts.pop();
      const sd = parts.join('/');
      if (sd) {
        req.filename = fn;
        req.subdir = sd;
      }
    }
    return getDesktopApi().saveFile(req);
  }

  async function saveJson(target, filename, data) {
    return saveText(target, filename, JSON.stringify(data, null, 2));
  }

  async function saveBlob(target, filename, blob, subdir = null) {
    if (!isElectron()) {
      return null;
    }

    const buffer = await blob.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    let binary = "";
    const chunkSize = 0x8000;

    for (let index = 0; index < bytes.length; index += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(index, index + chunkSize));
    }

    const request = {
      target,
      filename,
      content: btoa(binary),
      encoding: "base64"
    };
    if (subdir) request.subdir = subdir;
    return getDesktopApi().saveFile(request);
  }

  function _pathToUrl(filePath) {
    if (!filePath) return "";
    let str = "";
    if (typeof filePath === "string") {
      str = filePath;
    } else if (typeof filePath === "object" && filePath !== null) {
      str = filePath.path || filePath.filepath || filePath.filename || "";
    } else {
      str = String(filePath);
    }
    if (!str) return "";
    if (str.startsWith("data:") || str.startsWith("http://") || str.startsWith("https://") || str.startsWith("file://")) {
      return str;
    }
    let p = str.replace(/\\/g, "/");
    if (!p.startsWith("/")) p = "/" + p;
    return "file://" + encodeURI(p).replace(/#/g, "%23").replace(/\?/g, "%3F");
  }

  async function resolvePath(target, relativePath) {
    if (!isElectron()) return null;
    try {
      const res = await getDesktopApi().resolvePath({ target, relativePath });
      return res?.path ? _pathToUrl(res.path) : null;
    } catch (_) {
      return null;
    }
  }

  async function saveFile(req) {
    if (!isElectron()) return null;
    let target = req.target || "user";
    let subdir = req.subdir || null;
    if (req.folder) {
      const parts = String(req.folder).replace(/\\/g, "/").split("/");
      if (parts[0] === "user") {
        target = "user";
        subdir = parts.slice(1).join("/");
      } else {
        subdir = req.folder;
      }
    }
    let content = req.content || "";
    let encoding = req.encoding || "utf8";
    if (typeof content === "string" && content.startsWith("data:")) {
      const commaIdx = content.indexOf(",");
      if (commaIdx !== -1) {
        content = content.substring(commaIdx + 1);
        encoding = "base64";
      }
    }
    const result = await getDesktopApi().saveFile({
      target,
      filename: req.filename,
      content,
      encoding,
      subdir
    });
    const savedAbsFile = result?.file || (result?.ok ? req.filename : null);
    const fileUrl = savedAbsFile ? _pathToUrl(savedAbsFile) : null;
    const relativeSavedPath = subdir ? `${target}/${subdir}/${req.filename}` : `${target}/${req.filename}`;
    return { ok: !!(result && result.ok !== false), path: relativeSavedPath, fileUrl, file: savedAbsFile, ...result };
  }

  async function saveFiles(target, files) {
    if (!isElectron()) {
      return null;
    }

    return getDesktopApi().saveFiles({
      target,
      files: files.map((file) => ({
        filename: file.filename,
        subdir: file.subdir || undefined,
        content: file.content,
        encoding: file.encoding || "utf8",
        mtimeMs: file.mtimeMs || undefined
      }))
    });
  }

  async function updateSessionContext(context) {
    if (!isElectron()) return null;
    return getDesktopApi().updateSessionContext(context);
  }

  async function checkBoardFileOpen(query) {
    if (!isElectron()) return { ok: true, isOpen: false };
    return getDesktopApi().checkBoardFileOpen(query);
  }

  async function checkFileOpen(request) {
    if (!isElectron()) return { ok: true, isOpen: false };
    const api = getDesktopApi();
    if (typeof api.checkFileOpen === 'function') {
      return api.checkFileOpen(request);
    }
    return { ok: true, isOpen: false };
  }

  async function getSessionState() {
    if (!isElectron()) return null;
    return getDesktopApi().getSessionState();
  }

  async function saveBoardArchive(target, filename, entries, subdir) {
    if (!isElectron()) return null;
    return getDesktopApi().saveBoardArchive({
      target: target || 'mindmaps',
      filename,
      subdir: subdir || undefined,
      entries: Array.isArray(entries) ? entries : []
    });
  }

  async function readBoardArchive(target, relativePath) {
    if (!isElectron()) return null;
    return getDesktopApi().readBoardArchive({
      target: target || 'mindmaps',
      relativePath
    });
  }

  async function inspectBoardArchive(target, relativePath) {
    if (!isElectron()) return null;
    return getDesktopApi().inspectBoardArchive({
      target: target || 'mindmaps',
      relativePath
    });
  }

  async function updateBoardArchiveMeta(target, relativePath, patch = {}) {
    if (!isElectron()) return null;
    return getDesktopApi().updateBoardArchiveMeta(Object.assign({
      target: target || 'mindmaps',
      relativePath
    }, patch || {}));
  }

  async function listFiles(target, options = {}) {
    if (!isElectron()) {
      return null;
    }

    return getDesktopApi().listFiles({
      target,
      extensions: Array.isArray(options.extensions) ? options.extensions : [".js", ".json"]
    });
  }

  async function listByPath(target, relativePath, options = {}) {
    if (!isElectron()) {
      return null;
    }

    return getDesktopApi().listByPath({
      target,
      relativePath,
      extensions: Array.isArray(options.extensions) ? options.extensions : [],
      recursive: options.recursive !== false,
      includeDirectories: options.includeDirectories === true,
      excludeDirs: Array.isArray(options.excludeDirs) ? options.excludeDirs : []
    });
  }

  async function createDirectoryByPath(target, relativePath) {
    if (!isElectron()) {
      return null;
    }

    return getDesktopApi().createDirectoryByPath({
      target,
      relativePath
    });
  }

  async function readText(target, filename) {
    if (!isElectron()) {
      return null;
    }

    return getDesktopApi().readFile({
      target,
      filename,
      encoding: "utf8"
    });
  }

  async function resolvePath(target, relativePath) {
    if (!isElectron()) {
      return null;
    }

    return getDesktopApi().resolvePath({
      target,
      relativePath
    });
  }

  async function readByPath(target, relativePath, options = {}) {
    if (!isElectron()) {
      return null;
    }

    return getDesktopApi().readByPath({
      target,
      relativePath,
      encoding: options.encoding || "utf8"
    });
  }

  async function openHtml(request) {
    if (!isElectron()) return null;
    return getDesktopApi().openHtml(request);
  }

  async function openDictionary(word) {
    var queryWord = typeof word === 'string' ? word.trim() : '';
    try {
      var bc = new BroadcastChannel('cmt-dictionary');
      bc.postMessage({ type: 'search', q: queryWord });
      bc.close();
    } catch (_) {}

    if (isElectron()) {
      return getDesktopApi().openHtml({
        file: 'dictionary.html',
        query: queryWord ? { q: queryWord } : undefined,
        width: 880,
        height: 680,
        reuseId: 'dictionary'
      });
    } else {
      var url = 'dictionary.html' + (queryWord ? '?q=' + encodeURIComponent(queryWord) : '');
      window.open(url, 'cmt_quick_dictionary');
      return { ok: true };
    }
  }

  function onDictionaryLookup(callback) {
    if (isElectron() && typeof getDesktopApi().onDictionaryLookup === 'function') {
      return getDesktopApi().onDictionaryLookup(callback);
    }
    return function () {};
  }

  async function setAlwaysOnTop(flag) {
    if (!isElectron()) return null;
    return getDesktopApi().setAlwaysOnTop(flag);
  }

  async function isAlwaysOnTop() {
    if (!isElectron()) return { ok: false, alwaysOnTop: false };
    return getDesktopApi().isAlwaysOnTop();
  }

  async function printHtml(request) {
    if (!isElectron()) return null;
    if (typeof request === 'string') {
      request = { html: request };
    }
    return getDesktopApi().printHtml(request);
  }

  async function migrateClassUuids() {
    if (!isElectron()) return null;
    return getDesktopApi().migrateClassUuids();
  }

  async function fetchUrl(urlOrOpts) {
    var req = (urlOrOpts && typeof urlOrOpts === 'object') ? urlOrOpts : { url: urlOrOpts };
    if (isElectron() && getDesktopApi() && typeof getDesktopApi().fetchUrl === 'function') {
      return getDesktopApi().fetchUrl(req);
    }
    // Web fallback
    try {
      let fetchUrl = String(req.url || '').trim();
      if (fetchUrl.startsWith('webcal://')) fetchUrl = 'https://' + fetchUrl.slice(9);
      const resp = await fetch(fetchUrl, { method: 'GET', cache: 'no-cache' });
      if (!resp.ok) return { ok: false, status: resp.status, error: `HTTP ${resp.status} ${resp.statusText || ''}` };
      const content = await resp.text();
      return { ok: true, content, status: resp.status };
    } catch (e) {
      return { ok: false, error: e.message || 'Fetch failed' };
    }
  }

  async function resetSyncBaseline() {
    if (!isElectron()) return null;
    return getDesktopApi().resetSyncBaseline();
  }

  async function getSyncLocation() {
    if (!isElectron()) return { ok: false, syncLocation: null, accessible: false };
    return getDesktopApi().getSyncLocation();
  }

  async function checkSyncAccessibility(request) {
    if (!isElectron()) return { ok: false, accessible: false };
    return getDesktopApi().checkSyncAccessibility(request);
  }

  async function setStartupSync(request) {
    if (!isElectron()) return { ok: false };
    return getDesktopApi().setStartupSync(request);
  }

  async function setUsbSync(request) {
    if (!isElectron()) return { ok: false };
    var api = getDesktopApi();
    if (!api || typeof api.setUsbSync !== 'function') return { ok: false };
    return api.setUsbSync(request);
  }

  async function dismissUsbSync() {
    if (!isElectron()) return { ok: false };
    var api = getDesktopApi();
    if (!api || typeof api.dismissUsbSync !== 'function') return { ok: false };
    return api.dismissUsbSync();
  }

  async function runSync(request) {
    if (!isElectron()) return null;
    return getDesktopApi().runSync(request);
  }

  async function readSyncPair(request) {
    if (!isElectron()) return { ok: false, error: 'Not running in Electron' };
    var api = getDesktopApi();
    if (!api || typeof api.readSyncPair !== 'function') {
      return { ok: false, error: 'readSyncPair API unavailable' };
    }
    return api.readSyncPair(request);
  }

  async function getSyncLog() {
    if (!isElectron()) return { ok: true, entries: [], logPath: null };
    var api = getDesktopApi();
    if (!api || typeof api.getSyncLog !== 'function') {
      return { ok: false, entries: [], error: 'getSyncLog API unavailable' };
    }
    return api.getSyncLog();
  }

  async function clearSyncLog() {
    if (!isElectron()) return { ok: true };
    var api = getDesktopApi();
    if (!api || typeof api.clearSyncLog !== 'function') {
      return { ok: false, error: 'clearSyncLog API unavailable' };
    }
    return api.clearSyncLog();
  }

  async function renameFile(target, oldFilename, newFilename) {
    if (!isElectron()) {
      return null;
    }

    return getDesktopApi().renameFile({ target, oldFilename, newFilename });
  }

  async function renameByPath(target, oldRelativePath, newRelativePath) {
    if (!isElectron()) {
      return null;
    }

    return getDesktopApi().renameByPath({ target, oldRelativePath, newRelativePath });
  }

  async function statByPath(target, relativePath) {
    if (!isElectron()) {
      return null;
    }

    var api = getDesktopApi();
    if (!api || typeof api.statByPath !== 'function') {
      return { ok: false, error: 'statByPath API unavailable' };
    }
    return api.statByPath({ target, relativePath });
  }

  async function copyByPath(sourceTarget, sourceRelativePath, destinationTarget, destinationRelativePath, options = {}) {
    if (!isElectron()) {
      return null;
    }

    var api = getDesktopApi();
    if (!api || typeof api.copyByPath !== 'function') {
      return { ok: false, error: 'copyByPath API unavailable' };
    }
    return api.copyByPath({
      sourceTarget,
      sourceRelativePath,
      destinationTarget,
      destinationRelativePath,
      replace: options.replace === true
    });
  }

  async function moveByPath(sourceTarget, sourceRelativePath, destinationTarget, destinationRelativePath, options = {}) {
    if (!isElectron()) {
      return null;
    }

    var api = getDesktopApi();
    if (!api || typeof api.moveByPath !== 'function') {
      return { ok: false, error: 'moveByPath API unavailable' };
    }
    return api.moveByPath({
      sourceTarget,
      sourceRelativePath,
      destinationTarget,
      destinationRelativePath,
      replace: options.replace === true
    });
  }

  async function deleteFile(target, filename, options = {}) {
    if (!isElectron()) {
      return null;
    }
    if (target && typeof target === 'object') {
      options = target;
      target = options.target;
      filename = options.filename;
    }

    return getDesktopApi().deleteFile({ target, filename, ...options });
  }

  async function deleteByPath(target, relativePath, options = {}) {
    if (!isElectron()) {
      return null;
    }
    if (target && typeof target === 'object') {
      options = target;
      target = options.target;
      relativePath = options.relativePath;
    }

    return getDesktopApi().deleteByPath({ target, relativePath, ...options });
  }

  function _normalizeNativeTarget(target, relativePath) {
    if (typeof target === 'object' && target !== null) {
      return target;
    }
    const tStr = String(target || '').replace(/\\/g, '/');
    if (!relativePath) {
      if (/^[a-zA-Z]:\//.test(tStr) || tStr.startsWith('/') || tStr.startsWith('\\\\')) {
        return { absolutePath: target };
      }
      const slashIdx = tStr.indexOf('/');
      if (slashIdx !== -1) {
        return { target: tStr.slice(0, slashIdx), relativePath: tStr.slice(slashIdx + 1) };
      }
      return { target: tStr, relativePath: '' };
    }
    return { target: tStr, relativePath: String(relativePath).replace(/\\/g, '/') };
  }

  async function openNative(target, relativePath) {
    if (!isElectron()) return null;
    return getDesktopApi().openNative(_normalizeNativeTarget(target, relativePath));
  }

  async function showInFolder(target, relativePath) {
    if (!isElectron()) return null;
    return getDesktopApi().showInFolder(_normalizeNativeTarget(target, relativePath));
  }

  async function duplicateByPath(target, relativePath) {
    if (!isElectron()) return null;
    return getDesktopApi().duplicateByPath({ target, relativePath });
  }

  async function pickAndReadFile(filters) {
    if (!isElectron()) return null;
    return getDesktopApi().pickAndReadFile({ filters: filters || [] });
  }

  /**
   * @param {string} absolutePath
   * @param {string | Record<string, any>} [encoding="utf8"]
   * @param {Record<string, any>} [options={}]
   */
  async function readDiskFile(absolutePath, encoding = "utf8", options = {}) {
    if (!isElectron()) return null;
    const req = (typeof encoding === 'object' && encoding !== null)
      ? { absolutePath, .../** @type {Record<string, any>} */ (encoding) }
      : { absolutePath, encoding, ...(options || {}) };
    return getDesktopApi().readDiskFile(req);
  }

  async function writeDiskFile(absolutePath, content, encoding = "utf8") {
    if (!isElectron()) return null;
    return getDesktopApi().writeDiskFile({ absolutePath, content, encoding });
  }

  async function statDiskFile(absolutePath) {
    if (!isElectron() || !absolutePath) return null;
    var api = getDesktopApi();
    if (!api || typeof api.statDiskFile !== 'function') {
      return { ok: false, exists: false, error: 'statDiskFile API unavailable' };
    }
    return api.statDiskFile({ absolutePath });
  }

  async function renameDiskFile(oldPath, newPath) {
    if (!isElectron() || !oldPath || !newPath) return null;
    var api = getDesktopApi();
    if (!api || typeof api.renameDiskFile !== 'function') {
      return { ok: false, error: 'renameDiskFile API unavailable' };
    }
    return api.renameDiskFile({ oldPath, newPath });
  }

  async function saveToDisk(request) {
    if (!isElectron()) return null;
    return getDesktopApi().saveToDisk(request || {});
  }

  async function pickFolder(options) {
    if (!isElectron()) return { ok: false, canceled: true };
    return getDesktopApi().pickFolder(options || {});
  }

  async function pickAndCopyFiles(target, options) {
    if (!isElectron()) return null;
    return getDesktopApi().pickAndCopyFiles({
      target,
      subdir: (options && options.subdir) || null,
      filters: (options && options.filters) || [],
      title: (options && options.title) || null
    });
  }

  async function zipAndDeleteArchived(target, items, zipFilename, subdir) {
    if (!isElectron()) return null;
    return getDesktopApi().zipAndDeleteArchived({
      target: target || 'mindmaps',
      items: Array.isArray(items) ? items : [],
      zipFilename,
      subdir: subdir || 'archived'
    });
  }

  function extractWrappedJsonValue(rawText) {
    const normalized = String(rawText || "");
    const assignmentMatch = normalized.match(/(?:window\.[A-Za-z_$][\w$]*\s*=\s*|const\s+[A-Za-z_$][\w$]*\s*=\s*|let\s+[A-Za-z_$][\w$]*\s*=\s*|var\s+[A-Za-z_$][\w$]*\s*=\s*|export\s+default\s+)/m);
    if (!assignmentMatch) {
      return null;
    }

    let start = assignmentMatch.index + assignmentMatch[0].length;
    while (/\s/.test(normalized[start] || "")) start += 1;

    const opener = normalized[start];
    const closer = opener === "{" ? "}" : opener === "[" ? "]" : null;
    if (!closer) {
      return null;
    }

    let depth = 0;
    let quote = "";
    let escaped = false;

    for (let index = start; index < normalized.length; index += 1) {
      const char = normalized[index];

      if (quote) {
        if (escaped) {
          escaped = false;
          continue;
        }
        if (char === "\\") {
          escaped = true;
          continue;
        }
        if (char === quote) {
          quote = "";
        }
        continue;
      }

      if (char === '"' || char === "'" || char === "`") {
        quote = char;
        continue;
      }

      if (char === opener) {
        depth += 1;
        continue;
      }

      if (char === closer) {
        depth -= 1;
        if (depth === 0) {
          return normalized.slice(start, index + 1);
        }
      }
    }

    return null;
  }

  function parseJsonLikeContent(rawContent, file) {
    const rawText = String(rawContent || "");
    const normalized = rawText.replace(/^\uFEFF/, "").trim();
    const hadNormalizationChanges = normalized !== rawText;

    const success = (data, reason = null) => ({
      ok: true,
      file,
      data,
      repair: reason || hadNormalizationChanges
        ? { recommended: true, reason: reason || "normalized-content" }
        : null
    });

    try {
      return success(JSON.parse(normalized));
    } catch (error) {
      if (normalized.startsWith('"') && normalized.endsWith('"') && normalized.length >= 2) {
        try {
          return success(JSON.parse(normalized.slice(1, -1)), "quoted-json-string");
        } catch {}
      }

      const wrappedValue = extractWrappedJsonValue(normalized);
      if (wrappedValue) {
        try {
          return success(JSON.parse(wrappedValue), "js-wrapper");
        } catch {}
      }

      return {
        ok: false,
        error: error && error.message ? error.message : "Invalid JSON content."
      };
    }
  }

  async function readJson(target, filename) {
    const result = await readText(target, filename);
    if (!result || !result.ok) {
      return result;
    }

    return parseJsonLikeContent(result.content, result.file);
  }

  async function openHtmlWindow(html, opts = {}) {
    if (!isElectron()) return null;
    return getDesktopApi().openHtml({ html, width: opts.width, height: opts.height });
  }

  async function printHtmlWindow(html) {
    if (!isElectron()) return null;
    return getDesktopApi().printHtml({ html });
  }

  async function openMirrorWindow(opts) {
    if (!isElectron()) return null;
    return getDesktopApi().openMirrorWindow(opts || {});
  }

  async function mirrorWindowCommand(command) {
    if (!isElectron()) return null;
    return getDesktopApi().mirrorWindowCommand(command);
  }

  async function hasSecondDisplay() {
    if (!isElectron()) return false;
    const api = getDesktopApi();
    if (api && typeof api.hasSecondDisplay === 'function') {
      return api.hasSecondDisplay();
    }
    return false;
  }

  function onDisplayChanged(callback) {
    if (!isElectron()) return;
    const api = getDesktopApi();
    if (api && typeof api.onDisplayChanged === 'function') {
      api.onDisplayChanged(callback);
    }
  }

  async function openCmsPresentation(opts) {
    if (!isElectron()) return null;
    return getDesktopApi().openCmsPresentation(opts || {});
  }

  async function isCmsPresentationOpen() {
    if (!isElectron()) return false;
    return getDesktopApi().isCmsPresentationOpen();
  }

  async function cmsPresentationCommand(command) {
    if (!isElectron()) return null;
    return getDesktopApi().cmsPresentationCommand(command);
  }

  async function learningToolsPresentationCommand(command) {
    if (!isElectron()) return null;
    const api = getDesktopApi();
    if (!api || typeof api.learningToolsPresentationCommand !== 'function') {
      return { ok: false, reason: 'unavailable' };
    }
    return api.learningToolsPresentationCommand(command);
  }

  async function openOralPresenter(opts) {
    if (!isElectron()) return null;
    return getDesktopApi().openOralPresenter(opts || {});
  }

  async function isOralPresenterOpen() {
    if (!isElectron()) return false;
    return getDesktopApi().isOralPresenterOpen();
  }

  async function oralPresenterCommand(command) {
    if (!isElectron()) return null;
    return getDesktopApi().oralPresenterCommand(command);
  }

  async function openDocPresentation(opts) {
    if (!isElectron()) return null;
    return getDesktopApi().openDocPresentation(opts || {});
  }

  async function isDocPresentationOpen() {
    if (!isElectron()) return false;
    return getDesktopApi().isDocPresentationOpen();
  }

  async function docPresentationCommand(command) {
    if (!isElectron()) return null;
    return getDesktopApi().docPresentationCommand(command);
  }

  async function openPdfPresentation(opts) {
    if (!isElectron()) return null;
    return getDesktopApi().openPdfPresentation(opts || {});
  }

  async function isPdfPresentationOpen() {
    if (!isElectron()) return false;
    return getDesktopApi().isPdfPresentationOpen();
  }

  async function pdfPresentationCommand(command) {
    if (!isElectron()) return null;
    return getDesktopApi().pdfPresentationCommand(command);
  }

  function onPdfPresentationClosed(callback) {
    if (!isElectron()) return;
    const api = getDesktopApi();
    if (typeof api.onPdfPresentationClosed === 'function') {
      api.onPdfPresentationClosed(callback);
    }
  }

  async function remoteStart(opts) {
    if (!isElectron()) return null;
    const req = (opts && typeof opts === 'object') ? opts : { port: opts };
    return getDesktopApi().remoteStart(req);
  }

  async function remoteStop() {
    if (!isElectron()) return null;
    return getDesktopApi().remoteStop();
  }

  async function remoteStatus() {
    if (!isElectron()) return null;
    return getDesktopApi().remoteStatus();
  }

  async function remotePushState(stateData) {
    if (!isElectron()) return null;
    return getDesktopApi().remotePushState(stateData);
  }

  async function remoteNewToken() {
    if (!isElectron()) return null;
    return getDesktopApi().remoteNewToken();
  }

  async function remoteConfigRead() {
    if (!isElectron()) return null;
    return getDesktopApi().remoteConfigRead();
  }

  async function remoteConfigSave(config) {
    if (!isElectron()) return null;
    return getDesktopApi().remoteConfigSave(config);
  }

  async function remoteRegisterHost(meta) {
    if (!isElectron()) return { ok: false };
    const api = getDesktopApi();
    return typeof api.remoteRegisterHost === 'function' ? api.remoteRegisterHost(meta) : { ok: false };
  }

  async function remoteUnregisterHost() {
    if (!isElectron()) return { ok: false };
    const api = getDesktopApi();
    return typeof api.remoteUnregisterHost === 'function' ? api.remoteUnregisterHost() : { ok: false };
  }

  async function remotePingTest() {
    if (!isElectron()) return { ok: false };
    const api = getDesktopApi();
    return typeof api.remotePingTest === 'function' ? api.remotePingTest() : { ok: false };
  }

  function onRemoteAction(callback) {
    if (!isElectron() || typeof callback !== 'function') return () => {};
    const api = getDesktopApi();
    return typeof api.onRemoteAction === 'function' ? api.onRemoteAction(callback) : () => {};
  }

  function onRemoteStatus(callback) {
    if (!isElectron() || typeof callback !== 'function') return () => {};
    const api = getDesktopApi();
    return typeof api.onRemoteStatus === 'function' ? api.onRemoteStatus(callback) : () => {};
  }

  function onRemoteRequestState(callback) {
    if (!isElectron() || typeof callback !== 'function') return () => {};
    const api = getDesktopApi();
    return typeof api.onRemoteRequestState === 'function' ? api.onRemoteRequestState(callback) : () => {};
  }

  async function quizSaveResult(payload) {
    if (!isElectron()) return null;
    return getDesktopApi().quizSaveResult(payload);
  }

  async function quizServerStart(port) {
    if (!isElectron()) return null;
    return getDesktopApi().quizServerStart({ port });
  }

  async function quizServerStop() {
    if (!isElectron()) return null;
    return getDesktopApi().quizServerStop();
  }

  async function quizServerStatus() {
    if (!isElectron()) return null;
    return getDesktopApi().quizServerStatus();
  }

  function getPdfExportSettings(overrides) {
    overrides = overrides || {};
    let exp = {};
    if (typeof window !== 'undefined' && window.CMT_EXPORT_CONFIG && typeof window.CMT_EXPORT_CONFIG === 'object') {
      exp = window.CMT_EXPORT_CONFIG;
    } else if (typeof CLASS_MANAGEMENT_CONFIG !== 'undefined' && CLASS_MANAGEMENT_CONFIG && CLASS_MANAGEMENT_CONFIG.export) {
      exp = CLASS_MANAGEMENT_CONFIG.export;
    } else if (typeof window !== 'undefined' && window.CLASS_MANAGEMENT_CONFIG && window.CLASS_MANAGEMENT_CONFIG.export) {
      exp = window.CLASS_MANAGEMENT_CONFIG.export;
    } else {
      try {
        const lsExp = JSON.parse(localStorage.getItem('cmt-pdf-export-config') || '{}');
        if (lsExp && Object.keys(lsExp).length) {
          exp = lsExp;
        } else {
          const genCfg = JSON.parse(localStorage.getItem('cmt-general-config') || '{}');
          if (genCfg && genCfg.export) exp = genCfg.export;
        }
      } catch (_) {}
    }

    let margin = overrides.margin || overrides.pdfMargin || '16mm 14mm';
    if (!overrides.margin && !overrides.pdfMargin && exp.pdfMargin) {
      if (typeof exp.pdfMargin === 'string') margin = exp.pdfMargin;
      else if (typeof exp.pdfMargin === 'number') margin = exp.pdfMargin + 'mm';
      else if (typeof exp.pdfMargin === 'object') {
        const t = exp.pdfMargin.top || '16mm';
        const r = exp.pdfMargin.right || '14mm';
        const b = exp.pdfMargin.bottom || '16mm';
        const l = exp.pdfMargin.left || '14mm';
        margin = `${t} ${r} ${b} ${l}`;
      }
    } else if (!overrides.margin && !overrides.pdfMargin && exp.margin) {
      if (typeof exp.margin === 'string') margin = exp.margin;
      else if (typeof exp.margin === 'number') margin = exp.margin + 'mm';
    }

    let orientation = (overrides.orientation || overrides.pdfOrientation || exp.orientation || exp.pdfOrientation || 'portrait').toLowerCase();
    if (orientation !== 'landscape' && orientation !== 'portrait') orientation = 'portrait';

    let pageSize = (overrides.pageSize || overrides.size || exp.pageSize || exp.size || 'A4').trim();

    return {
      margin: margin,
      orientation: orientation,
      isLandscape: orientation === 'landscape',
      pageSize: pageSize
    };
  }

  async function printPdf(request) {
    if (!isElectron()) return null;
    if (!request || typeof request !== 'object') request = {};
    const settings = getPdfExportSettings();
    if (!request.pdfOptions || typeof request.pdfOptions !== 'object') {
      request.pdfOptions = {};
    }
    if (!request.pdfOptions.pageSize) {
      request.pdfOptions.pageSize = settings.pageSize;
    }
    if (typeof request.pdfOptions.landscape !== 'boolean') {
      if (typeof request.landscape === 'boolean') {
        request.pdfOptions.landscape = request.landscape;
      } else {
        request.pdfOptions.landscape = settings.isLandscape;
      }
    }
    return getDesktopApi().printPdf(request);
  }

  async function exportDocx(request) {
    if (!isElectron()) return null;
    return getDesktopApi().exportDocx(request);
  }

  async function exportOdt(request) {
    if (!isElectron()) return null;
    return getDesktopApi().exportOdt(request);
  }

  async function exportEpub(request) {
    if (!isElectron()) return null;
    return getDesktopApi().exportEpub(request);
  }

  async function readOdtFile(absPathOrRequest) {
    if (!isElectron()) return null;
    const req = (absPathOrRequest && typeof absPathOrRequest === 'object')
      ? absPathOrRequest
      : { absPath: absPathOrRequest };
    return getDesktopApi().readOdt(req);
  }

  async function backupZip() {
    if (!isElectron()) {
      return null;
    }
    return getDesktopApi().backupZip();
  }

  async function restoreZip() {
    if (!isElectron()) {
      return null;
    }
    return getDesktopApi().restoreZip();
  }

  async function resetFolders(targets) {
    if (!isElectron()) return null;
    return getDesktopApi().resetFolders({ targets: Array.isArray(targets) ? targets : [] });
  }

  async function applyRestoreChoices(request) {
    if (!isElectron()) {
      return null;
    }
    return getDesktopApi().applyRestoreChoices(request);
  }

  async function exportFiles(files) {
    if (!isElectron()) {
      return null;
    }
    return getDesktopApi().exportFiles({ files: Array.isArray(files) ? files : [] });
  }

  async function openExternal(url) {
    if (!isElectron()) return null;
    return getDesktopApi().openExternal({ url });
  }

  async function openWebWindow(url, title = '') {
    const req = (typeof url === 'object' && url) ? url : { url, title };
    if (!isElectron()) {
      window.open(req.url, '_blank');
      return { ok: true, fallback: true };
    }
    const api = getDesktopApi();
    if (api && typeof api.openWebWindow === 'function') {
      return api.openWebWindow(req);
    }
    return openHtml({
      page: 'viewer.html',
      query: { url: req.url, title: req.title }
    });
  }

  async function getWebAdBlock() {
    if (!isElectron()) return { ok: true, enabled: false, fallback: true };
    const api = getDesktopApi();
    if (api && typeof api.getWebAdBlock === 'function') {
      return api.getWebAdBlock();
    }
    return { ok: false, enabled: false };
  }

  async function setWebAdBlock(enabled) {
    const req = (typeof enabled === 'object' && enabled !== null) ? enabled : { enabled: !!enabled };
    if (!isElectron()) return { ok: true, enabled: !!req.enabled, fallback: true };
    const api = getDesktopApi();
    if (api && typeof api.setWebAdBlock === 'function') {
      return api.setWebAdBlock(req);
    }
    return { ok: false, enabled: !!req.enabled };
  }

  async function goToLauncher() {
    if (!isElectron()) return null;
    return getDesktopApi().goToLauncher();
  }

  async function closeWindow() {
    if (!isElectron()) {
      try { window.close(); } catch (_) {}
      return null;
    }
    return getDesktopApi().closeWindow();
  }

  async function consumeCloseIntent() {
    if (!isElectron()) return null;
    const api = getDesktopApi();
    if (api && typeof api.consumeCloseIntent === 'function') {
      return api.consumeCloseIntent();
    }
    return null;
  }

  async function openTool(pageFile, opts) {
    let cleanPage = pageFile || '';
    const queryParams = {};
    if (typeof cleanPage === 'string' && cleanPage.includes('?')) {
      const qIdx = cleanPage.indexOf('?');
      const qs = cleanPage.slice(qIdx + 1);
      cleanPage = cleanPage.slice(0, qIdx);
      try {
        const sp = new URLSearchParams(qs);
        for (const [k, v] of sp.entries()) {
          queryParams[k] = v;
        }
      } catch (_) {}
    }
    if (opts && opts.query && typeof opts.query === 'object') {
      Object.assign(queryParams, opts.query);
    }
    const hasQuery = Object.keys(queryParams).length > 0;

    if (!isElectron()) {
      let url = cleanPage;
      if (hasQuery) {
        const params = new URLSearchParams();
        for (const [k, v] of Object.entries(queryParams)) {
          if (v !== undefined && v !== null) params.set(k, String(v));
        }
        const qs = params.toString();
        if (qs) url += (url.includes('?') ? '&' : '?') + qs;
      }
      try {
        window.open(url, '_blank');
      } catch (_) {}
      return null;
    }
    const req = { pageFile: cleanPage };
    if (hasQuery) {
      req.query = queryParams;
    }
    if (opts && (opts.newWindow || opts.forceNewWindow)) req.newWindow = true;
    if (opts && opts.noReload) req.noReload = true;
    if (opts && opts.sideBySide) {
      req.sideBySide = true;
      req.mainFraction = opts.mainFraction || 0.20;
      req.cmOnRight = opts.cmOnRight !== false;
    }
    if (opts && opts.maximize) req.maximize = true;
    if (opts && opts.windowSizeRatio) req.windowSizeRatio = opts.windowSizeRatio;
    if (opts && opts.windowPosition)  req.windowPosition  = opts.windowPosition;
    return getDesktopApi().openTool(req);
  }

  async function openSplit(opts) {
    if (!isElectron()) return null;
    return getDesktopApi().openSplit(opts || {});
  }

  async function arrangeSideBySide(opts) {
    if (!isElectron()) return null;
    return getDesktopApi().arrangeSideBySide(opts || {});
  }

  async function getWindowsState() {
    if (!isElectron()) return { ok: false, fallback: true, displays: [], windows: [] };
    const api = getDesktopApi();
    return typeof api.getWindowsState === 'function'
      ? api.getWindowsState()
      : { ok: false, displays: [], windows: [] };
  }

  async function reorderWindows(opts) {
    if (!isElectron()) return { ok: false, fallback: true };
    const api = getDesktopApi();
    return typeof api.reorderWindows === 'function' ? api.reorderWindows(opts || {}) : { ok: false };
  }

  async function applyWindowPreset(opts) {
    if (!isElectron()) return { ok: false, fallback: true };
    const api = getDesktopApi();
    return typeof api.applyWindowPreset === 'function' ? api.applyWindowPreset(opts || {}) : { ok: false };
  }

  async function windowAction(opts) {
    if (!isElectron()) return { ok: false, fallback: true };
    const api = getDesktopApi();
    return typeof api.windowAction === 'function' ? api.windowAction(opts || {}) : { ok: false };
  }

  async function getWindowPresets() {
    if (!isElectron()) return { ok: false, fallback: true, presets: [], routines: [] };
    const api = getDesktopApi();
    return typeof api.getWindowPresets === 'function' ? api.getWindowPresets() : { ok: false, presets: [], routines: [] };
  }

  async function saveWindowPresets(presetsOrPayload, routines) {
    if (!isElectron()) return { ok: false, fallback: true };
    const api = getDesktopApi();
    if (typeof api.saveWindowPresets !== 'function') return { ok: false };
    const payload = (presetsOrPayload && !Array.isArray(presetsOrPayload) && typeof presetsOrPayload === 'object')
      ? presetsOrPayload
      : {
          presets: Array.isArray(presetsOrPayload) ? presetsOrPayload : undefined,
          routines: Array.isArray(routines) ? routines : undefined
        };
    return api.saveWindowPresets(payload);
  }

  function onWindowsChanged(callback) {
    if (!isElectron() || typeof callback !== 'function') return function () {};
    const api = getDesktopApi();
    return typeof api.onWindowsChanged === 'function' ? api.onWindowsChanged(callback) : function () {};
  }

  function onRoutineOffer(callback) {
    if (!isElectron() || typeof callback !== 'function') return function () {};
    const api = getDesktopApi();
    return typeof api.onRoutineOffer === 'function' ? api.onRoutineOffer(callback) : function () {};
  }

  async function respondRoutineOffer(opts) {
    if (!isElectron()) return { ok: false, fallback: true };
    const api = getDesktopApi();
    return typeof api.respondRoutineOffer === 'function' ? api.respondRoutineOffer(opts || {}) : { ok: false };
  }

  async function timerCommand(request) {
    if (!isElectron()) return null;
    return getDesktopApi().timerCommand(request);
  }

  async function timerState() {
    if (!isElectron()) return null;
    return getDesktopApi().timerState();
  }

  async function openTimerWindow(html, opts) {
    if (!isElectron()) return null;
    return getDesktopApi().openTimerWindow({ html, width: opts && opts.width, height: opts && opts.height });
  }

  async function isTimerWindowOpen() {
    if (!isElectron()) return false;
    const res = await getDesktopApi().isTimerWindowOpen();
    return !!(res && res.open);
  }

  async function isToolOpen(request) {
    if (!isElectron()) return false;
    var api = getDesktopApi();
    if (!api || typeof api.isToolOpen !== 'function') return false;
    const res = await api.isToolOpen(request);
    return !!(res && res.open);
  }

  // ── Cross-app data change listener ─────────────────────────────────────────
  function onDataChanged(callback) {
    if (!isElectron()) return;
    var api = getDesktopApi();
    if (!api || typeof api.onDataChanged !== 'function') return;
    api.onDataChanged(callback);
  }

  function onUsbSyncDetected(callback) {
    if (!isElectron()) return function () {};
    var api = getDesktopApi();
    if (!api || typeof api.onUsbSyncDetected !== 'function') return function () {};
    return api.onUsbSyncDetected(callback);
  }

  function onUsbSyncDismissed(callback) {
    if (!isElectron()) return function () {};
    var api = getDesktopApi();
    if (!api || typeof api.onUsbSyncDismissed !== 'function') return function () {};
    return api.onUsbSyncDismissed(callback);
  }

  // ── Planner reminder toast ──────────────────────────────────────────────────
  function wireReminderToast() {
    if (!isElectron()) return;
    var api = getDesktopApi();
    if (!api || typeof api.onPlannerReminder !== 'function') return;

    var style = document.createElement('style');
    style.textContent = [
      '#planner-reminder-toast{',
        'position:fixed;bottom:24px;right:24px;z-index:99999;',
        'background:#ffffff;color:#000000;border:2px solid #000000;',
        'border-radius:4px;padding:12px 34px 12px 14px;max-width:320px;min-width:200px;',
        'font-family:inherit;font-size:.84rem;line-height:1.4;',
        'box-shadow:4px 4px 0 #000000;',
        'opacity:0;transform:translateY(8px);',
        'transition:opacity .15s ease, transform .15s ease;pointer-events:none;',
      '}',
      '#planner-reminder-toast.prt-show{opacity:1;transform:translateY(0);pointer-events:auto;}',
      '#planner-reminder-toast .prt-title{font-weight:800;font-size:.88rem;color:#000000;margin-bottom:4px;letter-spacing:-0.01em;}',
      '#planner-reminder-toast .prt-body{font-size:.78rem;font-weight:600;color:#374151;line-height:1.4;}',
      '#planner-reminder-toast .prt-close{',
        'position:absolute;top:8px;right:8px;',
        'width:20px;height:20px;display:flex;align-items:center;justify-content:center;',
        'background:#ffffff;border:1.5px solid #000000;color:#000000;font-size:.7rem;font-weight:800;',
        'border-radius:2px;box-shadow:1.5px 1.5px 0 #000000;cursor:pointer;padding:0;line-height:1;',
        'transition:background .1s ease, transform .1s ease, box-shadow .1s ease;',
      '}',
      '#planner-reminder-toast .prt-close:hover{background:#fef08a;transform:translate(-1px,-1px);box-shadow:2.5px 2.5px 0 #000000;}',
      '#planner-reminder-toast .prt-close:active{transform:translate(1px,1px);box-shadow:0 0 0 #000000;}'
    ].join('');
    document.head.appendChild(style);

    var toast = document.createElement('div');
    toast.id = 'planner-reminder-toast';
    toast.innerHTML = '<button class="prt-close" aria-label="Close">✕</button>' +
      '<div class="prt-title"></div><div class="prt-body"></div>';
    document.body.appendChild(toast);

    var hideTimer = null;

    function hideToast() {
      toast.classList.remove('prt-show');
      clearTimeout(hideTimer);
    }

    toast.querySelector('.prt-close').addEventListener('click', function () {
      hideToast();
      if (typeof api.dismissPlannerReminder === 'function') api.dismissPlannerReminder();
    });

    if (typeof api.onPlannerReminderDismiss === 'function') {
      api.onPlannerReminderDismiss(hideToast);
    }

    api.onPlannerReminder(function (data) {
      var rawTitle = data && data.title ? String(data.title) : '';
      var rawBody  = data && data.body  ? String(data.body)  : '';
      var cleanTitle = rawTitle.replace(/^[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{1F000}-\u{1F2FF}\u{2300}-\u{23FF}]\s*/u, '').trim();
      var cleanBody  = rawBody.replace(/^[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE00}-\u{FE0F}\u{1F000}-\u{1F2FF}\u{2300}-\u{23FF}]\s*/u, '').trim();
      toast.querySelector('.prt-title').textContent = cleanTitle;
      toast.querySelector('.prt-body').textContent  = cleanBody;
      toast.classList.add('prt-show');
      clearTimeout(hideTimer);
      hideTimer = setTimeout(hideToast, 300000);
    });
  }

  async function clipboardReadText() {
    const api = getDesktopApi();
    if (api && typeof api.clipboardReadText === 'function') {
      try {
        return await api.clipboardReadText();
      } catch (e) {}
    }
    return null;
  }

  async function clipboardReadHtml() {
    const api = getDesktopApi();
    if (api && typeof api.clipboardReadHtml === 'function') {
      try {
        return await api.clipboardReadHtml();
      } catch (e) {}
    }
    return null;
  }

  async function clipboardReadImage() {
    const api = getDesktopApi();
    if (api && typeof api.clipboardReadImage === 'function') {
      try {
        return await api.clipboardReadImage();
      } catch (e) {}
    }
    return null;
  }

  async function clipboardWriteText(text) {
    const api = getDesktopApi();
    if (api && typeof api.clipboardWriteText === 'function') {
      try {
        return await api.clipboardWriteText(text);
      } catch (e) {
        console.error('electron-bridge: clipboardWriteText error:', e);
      }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(String(text || ''));
        return true;
      } catch (e) {}
    }
    return false;
  }

  async function clipboardWriteImage(dataUrl) {
    const api = getDesktopApi();
    if (api && typeof api.clipboardWriteImage === 'function') {
      try {
        return await api.clipboardWriteImage(dataUrl);
      } catch (e) {
        console.error('electron-bridge: clipboardWriteImage error:', e);
      }
    }
    return false;
  }

  async function captureHtmlImage(request) {
    if (!isElectron()) return null;
    const api = getDesktopApi();
    if (api && typeof api.captureHtmlImage === 'function') {
      return api.captureHtmlImage(request);
    }
    return null;
  }

  async function getScreenSources(types) {
    const api = getDesktopApi();
    if (api && typeof api.getScreenSources === 'function') {
      try {
        return await api.getScreenSources({ types: types || ['screen', 'window'] });
      } catch (e) {
        return { ok: false, error: e?.message || String(e) };
      }
    }
    return { ok: false, error: 'Screen capture API unavailable' };
  }

  async function openDesktopOverlay(request) {
    const api = getDesktopApi();
    if (api && typeof api.openDesktopOverlay === 'function') {
      return await api.openDesktopOverlay(request || {});
    }
    return { ok: false, error: 'Desktop overlay unavailable outside Electron.' };
  }

  async function closeDesktopOverlay() {
    const api = getDesktopApi();
    if (api && typeof api.closeDesktopOverlay === 'function') {
      return await api.closeDesktopOverlay();
    }
    return { ok: false };
  }

  async function setOverlayPassthrough(ignore) {
    const api = getDesktopApi();
    if (api && typeof api.setOverlayPassthrough === 'function') {
      return await api.setOverlayPassthrough({ ignore: Boolean(ignore) });
    }
    return { ok: false };
  }

  async function startScreenRegionCapture(request) {
    const api = getDesktopApi();
    if (api && typeof api.startScreenRegionCapture === 'function') {
      return await api.startScreenRegionCapture(request || {});
    }
    return { ok: false, error: 'Region capture API unavailable' };
  }

  async function getCropperImage() {
    const api = getDesktopApi();
    if (api && typeof api.getCropperImage === 'function') {
      return await api.getCropperImage();
    }
    return { ok: false, error: 'Cropper API unavailable' };
  }

  async function completeScreenRegionCapture(payload) {
    const api = getDesktopApi();
    if (api && typeof api.completeScreenRegionCapture === 'function') {
      return await api.completeScreenRegionCapture(payload || {});
    }
    return { ok: false };
  }

  async function cancelScreenRegionCapture() {
    const api = getDesktopApi();
    if (api && typeof api.cancelScreenRegionCapture === 'function') {
      return await api.cancelScreenRegionCapture();
    }
    return { ok: false };
  }

  function onBoardInsertCapture(callback) {
    const api = getDesktopApi();
    if (api && typeof api.onBoardInsertCapture === 'function') {
      return api.onBoardInsertCapture(callback);
    }
    return () => {};
  }

  function onOverlayCaptureDone(callback) {
    const api = getDesktopApi();
    if (api && typeof api.onOverlayCaptureDone === 'function') {
      return api.onOverlayCaptureDone(callback);
    }
    return () => {};
  }

  async function getAppWindows() {
    const api = getDesktopApi();
    if (api && typeof api.getAppWindows === 'function') {
      try {
        return await api.getAppWindows();
      } catch (e) {
        return { ok: false, error: e?.message || String(e), windows: [] };
      }
    }
    return { ok: false, error: 'App windows API unavailable', windows: [] };
  }

  async function setDisplayCaptureTarget(target) {
    const api = getDesktopApi();
    if (api && typeof api.setDisplayCaptureTarget === 'function') {
      try {
        return await api.setDisplayCaptureTarget({ target: target || '' });
      } catch (e) {
        return { ok: false, error: e?.message || String(e) };
      }
    }
    return { ok: false, error: 'Capture target API unavailable' };
  }

  async function sendToDocumentEditor(options) {
    if (typeof window.sendToDocumentEditor === 'function') {
      return window.sendToDocumentEditor(options);
    }
    if (!options) return { ok: false, canceled: true };
    const content = options.content || '';
    let filename = options.filename;
    const format = options.format || (filename && filename.endsWith('.md') ? 'md' : 'html');
    if (!filename) {
      const ts = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const safeTitle = (options.title || 'document').toLowerCase().replace(/[^a-z0-9_\-]+/g, '_');
      filename = `${safeTitle}_${ts}.${format}`;
    }
    if (isElectron()) {
      const r = await saveText('docEditorDocs', filename, content);
      if (r && r.ok) {
        await openTool('document-editor.html', {
          query: { editTarget: 'docEditorDocs', editRelPath: filename }
        });
        return { ok: true, name: filename, target: 'docEditorDocs' };
      }
      return r;
    } else {
      try {
        sessionStorage.setItem('cmt_doc_editor_draft', JSON.stringify({ filename, content, format }));
        window.location.href = 'document-editor.html?importPending=draft';
        return { ok: true, name: filename, destination: 'doc-editor' };
      } catch (e) {
        return { ok: false, error: e.message };
      }
    }
  }

  function adjustZoom(delta) {
    const api = getDesktopApi();
    if (api && typeof api.adjustZoom === 'function') return api.adjustZoom(delta);
    return Promise.resolve({ ok: false });
  }

  function resetZoom() {
    const api = getDesktopApi();
    if (api && typeof api.resetZoom === 'function') return api.resetZoom();
    return Promise.resolve({ ok: false });
  }

  function setZoomFactor(factor) {
    const api = getDesktopApi();
    if (api && typeof api.setZoomFactor === 'function') return api.setZoomFactor(factor);
    return Promise.resolve({ ok: false });
  }

  function getZoomFactor() {
    const api = getDesktopApi();
    if (api && typeof api.getZoomFactor === 'function') return api.getZoomFactor();
    return 1.0;
  }

  async function archiveTimeData(options) {
    if (!isElectron()) {
      return { ok: false, error: "Desktop bridge unavailable in browser mode." };
    }
    const api = getDesktopApi();
    if (!api || typeof api.archiveTimeData !== 'function') {
      return { ok: false, error: 'archiveTimeData API unavailable' };
    }
    return api.archiveTimeData(options);
  }

  async function listArchives() {
    if (!isElectron()) {
      return { ok: true, archives: [] };
    }
    const api = getDesktopApi();
    if (!api || typeof api.listArchives !== 'function') {
      return { ok: false, error: 'listArchives API unavailable' };
    }
    return api.listArchives();
  }

  async function inspectArchive(request) {
    if (!isElectron()) {
      return { ok: false, error: "Desktop bridge unavailable in browser mode." };
    }
    const api = getDesktopApi();
    if (!api || typeof api.inspectArchive !== 'function') {
      return { ok: false, error: 'inspectArchive API unavailable' };
    }
    const payload = typeof request === 'string' ? { archiveId: request } : (request || {});
    return api.inspectArchive(payload);
  }

  async function restoreArchive(request) {
    if (!isElectron()) {
      return { ok: false, error: "Desktop bridge unavailable in browser mode." };
    }
    const api = getDesktopApi();
    if (!api || typeof api.restoreArchive !== 'function') {
      return { ok: false, error: 'restoreArchive API unavailable' };
    }
    const payload = typeof request === 'string' ? { archiveId: request } : (request || {});
    return api.restoreArchive(payload);
  }

  async function deleteArchive(request) {
    if (!isElectron()) {
      return { ok: false, error: "Desktop bridge unavailable in browser mode." };
    }
    const api = getDesktopApi();
    if (!api || typeof api.deleteArchive !== 'function') {
      return { ok: false, error: 'deleteArchive API unavailable' };
    }
    const payload = typeof request === 'string' ? { archiveId: request } : (request || {});
    return api.deleteArchive(payload);
  }

  async function getExportRoots() {
    if (!isElectron()) {
      try {
        const raw = window.localStorage ? window.localStorage.getItem('cmt-custom-export-roots') : null;
        const parsed = raw ? JSON.parse(raw) : [];
        return { ok: true, roots: Array.isArray(parsed) ? parsed : [] };
      } catch (_) {
        return { ok: true, roots: [] };
      }
    }
    const api = getDesktopApi();
    if (!api || typeof api.getExportRoots !== 'function') {
      return { ok: false, roots: [] };
    }
    return api.getExportRoots();
  }

  async function saveExportRoots(request) {
    const payload = Array.isArray(request) ? { roots: request } : (request || {});
    if (!isElectron()) {
      try {
        if (window.localStorage) {
          window.localStorage.setItem('cmt-custom-export-roots', JSON.stringify(payload.roots || []));
        }
        return { ok: true, roots: payload.roots || [] };
      } catch (err) {
        return { ok: false, error: err.message };
      }
    }
    const api = getDesktopApi();
    if (!api || typeof api.saveExportRoots !== 'function') {
      return { ok: false, error: 'saveExportRoots API unavailable' };
    }
    return api.saveExportRoots(payload);
  }

  function getAppTeacherName() {
    try {
      if (typeof window !== 'undefined') {
        if (window.CMT_APP_SETTINGS && window.CMT_APP_SETTINGS.teacherName) {
          return String(window.CMT_APP_SETTINGS.teacherName).trim();
        }
        var raw = window.localStorage ? window.localStorage.getItem('cmt-general-config') : null;
        if (raw) {
          var parsed = JSON.parse(raw);
          if (parsed && parsed.teacherName) return String(parsed.teacherName).trim();
        }
        if (typeof window.CLASS_MANAGEMENT_CONFIG !== 'undefined' && window.CLASS_MANAGEMENT_CONFIG) {
          if (window.CLASS_MANAGEMENT_CONFIG.launcherSettings && window.CLASS_MANAGEMENT_CONFIG.launcherSettings.teacherName) {
            return String(window.CLASS_MANAGEMENT_CONFIG.launcherSettings.teacherName).trim();
          }
          if (window.CLASS_MANAGEMENT_CONFIG.teacherName) {
            return String(window.CLASS_MANAGEMENT_CONFIG.teacherName).trim();
          }
        }
      }
    } catch (_) {}
    return '';
  }

  window.getAppTeacherName = getAppTeacherName;

  window.Desktop = Object.freeze({
    getTeacherName: getAppTeacherName,
    getExportRoots,
    saveExportRoots,
    adjustZoom,
    resetZoom,
    setZoomFactor,
    getZoomFactor,
    archiveTimeData,
    listArchives,
    inspectArchive,
    restoreArchive,
    deleteArchive,
    sendToDocumentEditor,
    applyRestoreChoices,
    arrangeSideBySide,
    getWindowsState,
    reorderWindows,
    applyWindowPreset,
    windowAction,
    getWindowPresets,
    saveWindowPresets,
    onWindowsChanged,
    onRoutineOffer,
    respondRoutineOffer,
    backupZip,
    clipboardReadText,
    clipboardReadHtml,
    clipboardReadImage,
    clipboardWriteText,
    duplicateByPath,
    exportFiles,
    getScreenSources,
    openDesktopOverlay,
    closeDesktopOverlay,
    setOverlayPassthrough,
    startScreenRegionCapture,
    getCropperImage,
    completeScreenRegionCapture,
    cancelScreenRegionCapture,
    onBoardInsertCapture,
    onOverlayCaptureDone,
    getAppWindows,
    setDisplayCaptureTarget,
    goToLauncher,
    closeWindow,
    consumeCloseIntent,
    isElectron,
    isTimerWindowOpen,
    isToolOpen,
    createDirectoryByPath,
    listByPath,
    listFiles,
    openExternal,
    openWebWindow,
    getWebAdBlock,
    setWebAdBlock,
    openNative,
    openPath: openNative,
    showInFolder,
    openTool,
    openSplit,
    openTimerWindow,
    readByPath,
    readJson,
    resolvePath,
    readText,
    migrateClassUuids,
    renameFile,
    renameByPath,
    resetSyncBaseline,
    getSyncLocation,
    checkSyncAccessibility,
    setStartupSync,
    setUsbSync,
    dismissUsbSync,
    runSync,
    readSyncPair,
    getSyncLog,
    clearSyncLog,
    statByPath,
    copyByPath,
    moveByPath,
    deleteFile,
    deleteByPath,
    openHtml,
    openDictionary,
    onDictionaryLookup,
    setAlwaysOnTop,
    isAlwaysOnTop,
    printHtml,
    printPdf,
    captureHtmlImage,
    clipboardWriteImage,
    getPdfExportSettings,
    exportDocx,
    exportOdt,
    exportEpub,
    readOdtFile,
    resetFolders,
    restoreZip,
    saveBlob,
    saveFile,
    saveFiles,
    updateSessionContext,
    checkBoardFileOpen,
    checkFileOpen,
    getSessionState,
    saveBoardArchive,
    readBoardArchive,
    inspectBoardArchive,
    updateBoardArchiveMeta,
    saveJson,
    saveText,
    timerCommand,
    timerState,
    openMirrorWindow,
    mirrorWindowCommand,
    hasSecondDisplay,
    onDisplayChanged,
    openCmsPresentation,
    isCmsPresentationOpen,
    cmsPresentationCommand,
    openOralPresenter,
    isOralPresenterOpen,
    oralPresenterCommand,
    openDocPresentation,
    isDocPresentationOpen,
    docPresentationCommand,
    openPdfPresentation,
    isPdfPresentationOpen,
    pdfPresentationCommand,
    onPdfPresentationClosed,
    remoteStart,
    remoteStop,
    remoteStatus,
    remotePushState,
    remoteNewToken,
    remoteConfigRead,
    remoteConfigSave,
    remoteRegisterHost,
    remoteUnregisterHost,
    remotePingTest,
    onRemoteAction,
    onRemoteStatus,
    onRemoteRequestState,
    quizSaveResult,
    quizServerStart,
    quizServerStop,
    quizServerStatus,
    onDataChanged,
    onUsbSyncDetected,
    onUsbSyncDismissed,
    learningToolsPresentationCommand,
    saveToDisk,
    pickFolder,
    pickAndReadFile,
    readDiskFile,
    writeDiskFile,
    statDiskFile,
    renameDiskFile,
    pickAndCopyFiles,
    zipAndDeleteArchived,
    fetchUrl,
    auditOpenConsole() {
      if (!isElectron()) return Promise.resolve({ ok: false, error: 'web-fallback' });
      var api = getDesktopApi();
      return (api && typeof api.auditOpenConsole === 'function') ? api.auditOpenConsole() : Promise.resolve({ ok: false });
    },
    auditGetSnapshot() {
      if (!isElectron()) return Promise.resolve({ ok: false, logs: [] });
      var api = getDesktopApi();
      return (api && typeof api.auditGetSnapshot === 'function') ? api.auditGetSnapshot() : Promise.resolve({ ok: false, logs: [] });
    },
    auditGetStats() {
      if (!isElectron()) return Promise.resolve({ ok: false });
      var api = getDesktopApi();
      return (api && typeof api.auditGetStats === 'function') ? api.auditGetStats() : Promise.resolve({ ok: false });
    },
    auditClear() {
      if (!isElectron()) return Promise.resolve({ ok: false });
      var api = getDesktopApi();
      return (api && typeof api.auditClear === 'function') ? api.auditClear() : Promise.resolve({ ok: false });
    },
    auditResetPeaks() {
      if (!isElectron()) return Promise.resolve({ ok: false });
      var api = getDesktopApi();
      return (api && typeof api.auditResetPeaks === 'function') ? api.auditResetPeaks() : Promise.resolve({ ok: false });
    },
    auditFreeMemory() {
      if (!isElectron()) return Promise.resolve({ ok: false });
      var api = getDesktopApi();
      return (api && typeof api.auditFreeMemory === 'function') ? api.auditFreeMemory() : Promise.resolve({ ok: false });
    },
    auditGetSystemInfo() {
      if (!isElectron()) return Promise.resolve({ ok: false });
      var api = getDesktopApi();
      return (api && typeof api.auditGetSystemInfo === 'function') ? api.auditGetSystemInfo() : Promise.resolve({ ok: false });
    },
    onAuditSpike(cb) {
      var api = getDesktopApi();
      return (api && typeof api.onAuditSpike === 'function') ? api.onAuditSpike(cb) : function () {};
    },
    auditSetEnabled(flag) {
      if (!isElectron()) return Promise.resolve({ ok: false });
      var api = getDesktopApi();
      return (api && typeof api.auditSetEnabled === 'function') ? api.auditSetEnabled(flag) : Promise.resolve({ ok: false });
    },
    auditSetStartOnLaunch(flag) {
      if (!isElectron()) return Promise.resolve({ ok: false });
      var api = getDesktopApi();
      return (api && typeof api.auditSetStartOnLaunch === 'function') ? api.auditSetStartOnLaunch(flag) : Promise.resolve({ ok: false });
    },
    auditSetAlwaysOnTop(flag) {
      if (!isElectron()) return Promise.resolve({ ok: false });
      var api = getDesktopApi();
      return (api && typeof api.auditSetAlwaysOnTop === 'function') ? api.auditSetAlwaysOnTop(flag) : Promise.resolve({ ok: false });
    },
    onAuditLogBatch(cb) {
      var api = getDesktopApi();
      return (api && typeof api.onAuditLogBatch === 'function') ? api.onAuditLogBatch(cb) : function () {};
    },
    onAuditModeChanged(cb) {
      var api = getDesktopApi();
      return (api && typeof api.onAuditModeChanged === 'function') ? api.onAuditModeChanged(cb) : function () {};
    },
    reloadPlannerReminders() {
      var api = getDesktopApi();
      if (api && typeof api.reloadPlannerReminders === 'function') api.reloadPlannerReminders();
    },
    async mediaCheckEngine() {
      if (!isElectron()) return { ok: true, hasNative: false, isWebFallback: true };
      var api = getDesktopApi();
      return (api && typeof api.mediaCheckEngine === 'function') ? api.mediaCheckEngine() : { ok: true, hasNative: false };
    },
    async mediaSelectInputFiles(request) {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.mediaSelectInputFiles === 'function') ? api.mediaSelectInputFiles(request) : { ok: false };
    },
    async mediaSelectOutputFolder() {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.mediaSelectOutputFolder === 'function') ? api.mediaSelectOutputFolder() : { ok: false };
    },
    async mediaProbe(request) {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.mediaProbe === 'function') ? api.mediaProbe(request) : { ok: false };
    },
    async mediaConvert(request) {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.mediaConvert === 'function') ? api.mediaConvert(request) : { ok: false };
    },
    async mediaCancel(request) {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.mediaCancel === 'function') ? api.mediaCancel(request) : { ok: false };
    },
    async mediaEditorRender(request) {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.mediaEditorRender === 'function') ? api.mediaEditorRender(request) : { ok: false, error: 'unavailable' };
    },
    async mediaDownloadEngine() {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.mediaDownloadEngine === 'function') ? api.mediaDownloadEngine() : { ok: false, error: 'unavailable' };
    },
    onMediaEngineDownloadProgress(callback) {
      if (!isElectron()) return () => {};
      var api = getDesktopApi();
      return (api && typeof api.onMediaEngineDownloadProgress === 'function') ? api.onMediaEngineDownloadProgress(callback) : () => {};
    },
    onMediaProgress(callback) {
      if (!isElectron()) return () => {};
      var api = getDesktopApi();
      return (api && typeof api.onMediaProgress === 'function') ? api.onMediaProgress(callback) : () => {};
    },
    async whisperListModels() {
      if (!isElectron()) {
        return {
          ok: true,
          activeModel: 'whisper-tiny',
          models: [
            {
              id: 'whisper-tiny',
              name: 'Whisper Tiny (Quantized)',
              tier: 'tiny',
              isBundled: true,
              isInstalled: true,
              isActive: true,
              speedRating: 'Fast',
              relativeSpeed: '1.0×',
              ramEstimate: '~180 MB',
              diskSize: '~41 MB',
              sizeBytes: 43336495,
              descriptionKey: 'whisperTinyDesc'
            },
            {
              id: 'whisper-base',
              name: 'Whisper Base (Quantized)',
              tier: 'base',
              isBundled: false,
              isInstalled: false,
              isActive: false,
              speedRating: 'Medium',
              relativeSpeed: '~1.8×',
              ramEstimate: '~350 MB',
              diskSize: '~75 MB',
              downloadSizeBytes: 78643200,
              descriptionKey: 'whisperBaseDesc',
              webDisabled: true
            },
            {
              id: 'whisper-small',
              name: 'Whisper Small (Quantized)',
              tier: 'small',
              isBundled: false,
              isInstalled: false,
              isActive: false,
              speedRating: 'Standard',
              relativeSpeed: '~3.5×',
              ramEstimate: '~850 MB',
              diskSize: '~245 MB',
              downloadSizeBytes: 256901120,
              descriptionKey: 'whisperSmallDesc',
              webDisabled: true
            }
          ]
        };
      }
      var api = getDesktopApi();
      return (api && typeof api.whisperListModels === 'function') ? api.whisperListModels() : { ok: false, error: 'unavailable' };
    },
    async whisperGetConfig() {
      if (!isElectron()) return { ok: true, config: { activeModel: 'whisper-tiny' } };
      var api = getDesktopApi();
      return (api && typeof api.whisperGetConfig === 'function') ? api.whisperGetConfig() : { ok: false, error: 'unavailable' };
    },
    async whisperSetActiveModel(modelId) {
      if (!isElectron()) return { ok: true, activeModel: modelId };
      var api = getDesktopApi();
      return (api && typeof api.whisperSetActiveModel === 'function') ? api.whisperSetActiveModel({ modelId: modelId }) : { ok: false, error: 'unavailable' };
    },
    async whisperDeleteModel(modelId) {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.whisperDeleteModel === 'function') ? api.whisperDeleteModel({ modelId: modelId }) : { ok: false, error: 'unavailable' };
    },
    async whisperDownloadModel(modelId) {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.whisperDownloadModel === 'function') ? api.whisperDownloadModel({ modelId: modelId }) : { ok: false, error: 'unavailable' };
    },
    async whisperCancelDownload(modelId) {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.whisperCancelDownload === 'function') ? api.whisperCancelDownload({ modelId: modelId }) : { ok: false, error: 'unavailable' };
    },
    onWhisperDownloadProgress(callback) {
      if (!isElectron()) return () => {};
      var api = getDesktopApi();
      return (api && typeof api.onWhisperDownloadProgress === 'function') ? api.onWhisperDownloadProgress(callback) : () => {};
    },
    onWhisperActiveModelChanged(callback) {
      if (!isElectron()) return () => {};
      var api = getDesktopApi();
      return (api && typeof api.onWhisperActiveModelChanged === 'function') ? api.onWhisperActiveModelChanged(callback) : () => {};
    },
    async slmListModels() {
      if (!isElectron()) {
        return {
          ok: true,
          activeModel: '',
          device: 'auto',
          models: [
            {
              id: 'slm-ultra',
              name: 'SmolLM2 — 360M Instruct (Ultra Fast)',
              tier: 'ultra',
              isBundled: false,
              isInstalled: false,
              isActive: false,
              speedRating: '4/4',
              relativeSpeed: '0.6×',
              ramEstimate: '~450 MB',
              diskSize: '~370 MB',
              downloadSizeBytes: 367000000,
              descriptionKey: 'slmUltraFastDesc',
              webDisabled: true
            },
            {
              id: 'slm-fast',
              name: 'Qwen 2.5 — 0.5B Instruct (Fast)',
              tier: 'fast',
              isBundled: false,
              isInstalled: false,
              isActive: false,
              speedRating: '3/3',
              relativeSpeed: '1.0×',
              ramEstimate: '~700 MB',
              diskSize: '~495 MB',
              downloadSizeBytes: 523585050,
              descriptionKey: 'slmFastDesc',
              webDisabled: true
            },
            {
              id: 'slm-balanced',
              name: 'Qwen 2.5 — 1.5B Instruct (Balanced)',
              tier: 'balanced',
              isBundled: false,
              isInstalled: false,
              isActive: false,
              speedRating: '2/3',
              relativeSpeed: '~2.2×',
              ramEstimate: '~1.8 GB',
              diskSize: '~1.48 GB',
              downloadSizeBytes: 1590442786,
              descriptionKey: 'slmBalancedDesc',
              webDisabled: true
            },
            {
              id: 'slm-deep',
              name: 'Qwen 1.8B Deep Instruct (Quality)',
              tier: 'deep',
              isBundled: false,
              isInstalled: false,
              isActive: false,
              speedRating: '1/3',
              relativeSpeed: '~3.2×',
              ramEstimate: '~2.2 GB',
              diskSize: '~1.75 GB',
              downloadSizeBytes: 1879360000,
              descriptionKey: 'slmDeepDesc',
              webDisabled: true
            }
          ]
        };
      }
      var api = getDesktopApi();
      return (api && typeof api.slmListModels === 'function') ? api.slmListModels() : { ok: false, error: 'unavailable' };
    },
    async slmGetConfig() {
      if (!isElectron()) return { ok: true, config: { activeModel: '', device: 'auto', contextSize: 4096 } };
      var api = getDesktopApi();
      return (api && typeof api.slmGetConfig === 'function') ? api.slmGetConfig() : { ok: false, error: 'unavailable' };
    },
    async slmSetActiveModel(modelId, device) {
      if (!isElectron()) return { ok: true, activeModel: modelId };
      var api = getDesktopApi();
      return (api && typeof api.slmSetActiveModel === 'function') ? api.slmSetActiveModel({ modelId: modelId, device: device }) : { ok: false, error: 'unavailable' };
    },
    async slmSetDevice(device) {
      if (!isElectron()) return { ok: true, device: device === 'cpu' ? 'cpu' : 'auto' };
      var api = getDesktopApi();
      return (api && typeof api.slmSetDevice === 'function') ? api.slmSetDevice({ device: device }) : { ok: false, error: 'unavailable' };
    },
    async slmSetContextSize(contextSize) {
      var n = Math.max(512, Math.min(262144, Math.round(Number(contextSize) || 4096)));
      if (!isElectron()) return { ok: true, contextSize: n };
      var api = getDesktopApi();
      return (api && typeof api.slmSetContextSize === 'function') ? api.slmSetContextSize({ contextSize: n }) : { ok: false, error: 'unavailable' };
    },
    async slmDeleteModel(modelId) {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.slmDeleteModel === 'function') ? api.slmDeleteModel({ modelId: modelId }) : { ok: false, error: 'unavailable' };
    },
    async slmRenameModel(modelId, name) {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.slmRenameModel === 'function') ? api.slmRenameModel({ modelId: modelId, name: name }) : { ok: false, error: 'unavailable' };
    },
    async slmDownloadModel(modelId) {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.slmDownloadModel === 'function') ? api.slmDownloadModel({ modelId: modelId }) : { ok: false, error: 'unavailable' };
    },
    async slmOpenModelsDir() {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.slmOpenModelsDir === 'function') ? api.slmOpenModelsDir() : { ok: false, error: 'unavailable' };
    },
    async slmInspectHfRepo(repoOrUrl) {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.slmInspectHfRepo === 'function') ? api.slmInspectHfRepo({ repoOrUrl: repoOrUrl }) : { ok: false, error: 'unavailable' };
    },
    async mediaAudioToWavBase64(request) {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.mediaAudioToWavBase64 === 'function') ? api.mediaAudioToWavBase64(request) : { ok: false, error: 'unavailable' };
    },
    async slmImportHfModel(request) {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.slmImportHfModel === 'function') ? api.slmImportHfModel(request) : { ok: false, error: 'unavailable' };
    },
    async slmSearchHfModels(request) {
      if (!isElectron()) return { ok: false, error: 'web-fallback', models: [] };
      var api = getDesktopApi();
      return (api && typeof api.slmSearchHfModels === 'function') ? api.slmSearchHfModels(request || {}) : { ok: false, error: 'unavailable', models: [] };
    },
    async slmPauseDownload(modelId) {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.slmPauseDownload === 'function') ? api.slmPauseDownload({ modelId: modelId }) : { ok: false, error: 'unavailable' };
    },
    async slmResumeDownload(modelId) {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.slmResumeDownload === 'function') ? api.slmResumeDownload({ modelId: modelId }) : { ok: false, error: 'unavailable' };
    },
    async slmListPausedDownloads() {
      if (!isElectron()) return { ok: true, downloads: [] };
      var api = getDesktopApi();
      return (api && typeof api.slmListPausedDownloads === 'function') ? api.slmListPausedDownloads() : { ok: true, downloads: [] };
    },
    async slmDiscardDownload(modelId) {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.slmDiscardDownload === 'function') ? api.slmDiscardDownload({ modelId: modelId }) : { ok: false, error: 'unavailable' };
    },
    onSlmDownloadProgress(callback) {
      if (!isElectron()) return () => {};
      var api = getDesktopApi();
      return (api && typeof api.onSlmDownloadProgress === 'function') ? api.onSlmDownloadProgress(callback) : () => {};
    },
    async slmHostWarmUp(request) {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.slmHostWarmUp === 'function') ? api.slmHostWarmUp(request) : { ok: false, error: 'unavailable' };
    },
    async slmHostRequest(request) {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.slmHostRequest === 'function') ? api.slmHostRequest(request) : { ok: false, error: 'unavailable' };
    },
    async slmHostAbort(requestId) {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.slmHostAbort === 'function') ? api.slmHostAbort(requestId) : { ok: false, error: 'unavailable' };
    },
    async slmHostGetState() {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.slmHostGetState === 'function') ? api.slmHostGetState() : { ok: false, error: 'unavailable' };
    },
    async slmSetSessionConcurrentChoice(choice) {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.slmSetSessionConcurrentChoice === 'function')
        ? api.slmSetSessionConcurrentChoice(typeof choice === 'string' ? choice : '')
        : { ok: false, error: 'unavailable' };
    },
    async slmGetSpeedStats() {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.slmGetSpeedStats === 'function') ? api.slmGetSpeedStats() : { ok: false, error: 'unavailable' };
    },
    async slmResetSpeedStats(modelId) {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.slmResetSpeedStats === 'function') ? api.slmResetSpeedStats(modelId || '') : { ok: false, error: 'unavailable' };
    },
    onSlmHostEvent(callback) {
      if (!isElectron()) return () => {};
      var api = getDesktopApi();
      return (api && typeof api.onSlmHostEvent === 'function') ? api.onSlmHostEvent(callback) : () => {};
    },
    async ocrEnsureLang(request) {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.ocrEnsureLang === 'function') ? api.ocrEnsureLang(request) : { ok: false, error: 'unavailable' };
    },
    async ttsGetConfig() {
      if (!isElectron()) {
        return {
          ok: true,
          config: {
            engine: 'system',
            rate: 1.0,
            voicesByLang: { en: '', fr: '', de: '', it: '' }
          }
        };
      }
      var api = getDesktopApi();
      return (api && typeof api.ttsGetConfig === 'function') ? api.ttsGetConfig() : { ok: false, error: 'unavailable' };
    },
    async ttsSetConfig(patch) {
      if (!isElectron()) return { ok: true, config: patch || {} };
      var api = getDesktopApi();
      return (api && typeof api.ttsSetConfig === 'function') ? api.ttsSetConfig(patch) : { ok: false, error: 'unavailable' };
    },
    async ttsListModels() {
      if (!isElectron()) {
        return {
          ok: true,
          hasEngine: false,
          enginePath: '',
          config: { engine: 'system', rate: 1.0, voicesByLang: { en: '', fr: '', de: '', it: '' } },
          models: []
        };
      }
      var api = getDesktopApi();
      return (api && typeof api.ttsListModels === 'function') ? api.ttsListModels() : { ok: false, error: 'unavailable' };
    },
    async ttsDownloadEngine() {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.ttsDownloadEngine === 'function') ? api.ttsDownloadEngine() : { ok: false, error: 'unavailable' };
    },
    async ttsDownloadModel(modelId) {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.ttsDownloadModel === 'function') ? api.ttsDownloadModel({ modelId: modelId }) : { ok: false, error: 'unavailable' };
    },
    async ttsDeleteModel(modelId) {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.ttsDeleteModel === 'function') ? api.ttsDeleteModel({ modelId: modelId }) : { ok: false, error: 'unavailable' };
    },
    async ttsSynthesize(request) {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.ttsSynthesize === 'function') ? api.ttsSynthesize(request) : { ok: false, error: 'unavailable' };
    },
    async ttsAbort(requestId) {
      if (!isElectron()) return { ok: true, aborted: false };
      var api = getDesktopApi();
      return (api && typeof api.ttsAbort === 'function') ? api.ttsAbort({ requestId: requestId || '' }) : { ok: false, error: 'unavailable' };
    },
    onTtsDownloadProgress(callback) {
      if (!isElectron()) return () => {};
      var api = getDesktopApi();
      return (api && typeof api.onTtsDownloadProgress === 'function') ? api.onTtsDownloadProgress(callback) : () => {};
    },
    onTtsSpeakSelection(callback) {
      if (!isElectron()) return () => {};
      var api = getDesktopApi();
      return (api && typeof api.onTtsSpeakSelection === 'function') ? api.onTtsSpeakSelection(callback) : () => {};
    },
    async slmGetStudioConfig() {
      if (!isElectron()) {
        try {
          var raw = localStorage.getItem('cmt-ai-studio-config');
          return { ok: true, config: raw ? JSON.parse(raw) : {} };
        } catch (_) {
          return { ok: true, config: {} };
        }
      }
      var api = getDesktopApi();
      return (api && typeof api.slmGetStudioConfig === 'function') ? api.slmGetStudioConfig() : { ok: false, error: 'unavailable' };
    },
    async slmSaveStudioConfig(config) {
      if (!isElectron()) {
        try { localStorage.setItem('cmt-ai-studio-config', JSON.stringify(config || {})); } catch (_) {}
        return { ok: true, config: config || {} };
      }
      var api = getDesktopApi();
      return (api && typeof api.slmSaveStudioConfig === 'function') ? api.slmSaveStudioConfig(config) : { ok: false, error: 'unavailable' };
    },
    async llamaGetStatus() {
      if (!isElectron()) return { ok: false, installed: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.llamaGetStatus === 'function') ? api.llamaGetStatus() : { ok: false, installed: false, error: 'unavailable' };
    },
    async llamaDownloadEngine() {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.llamaDownloadEngine === 'function') ? api.llamaDownloadEngine() : { ok: false, error: 'unavailable' };
    },
    async llamaDeleteEngine() {
      if (!isElectron()) return { ok: false, error: 'web-fallback' };
      var api = getDesktopApi();
      return (api && typeof api.llamaDeleteEngine === 'function') ? api.llamaDeleteEngine() : { ok: false, error: 'unavailable' };
    },
    onLlamaDownloadProgress(callback) {
      if (!isElectron()) return () => {};
      var api = getDesktopApi();
      return (api && typeof api.onLlamaDownloadProgress === 'function') ? api.onLlamaDownloadProgress(callback) : () => {};
    },
    getPathForFile(file) {
      var api = getDesktopApi();
      if (api && typeof api.getPathForFile === 'function' && file) {
        return api.getPathForFile(file);
      }
      return file ? (file.path || '') : '';
    }
  });

  if (typeof window !== 'undefined' && typeof window.getPdfExportSettings !== 'function') {
    window.getPdfExportSettings = getPdfExportSettings;
  }

  // Global interceptor for external hyperlinks (http://, https://, mailto:)
  // Ensures external websites always open in the user's default browser or a new tab
  // instead of navigating the current tool window away and losing active state.
  function wireExternalLinks() {
    document.addEventListener('click', function (event) {
      const target = /** @type {Element | null} */ (event.target);
      const anchor = target && typeof target.closest === 'function'
        ? target.closest('a[href]')
        : null;
      if (!anchor) return;

      // Ignore internal anchors (e.g. #section, javascript:, or nav-links handled by wireAppNav)
      if (anchor.classList && anchor.classList.contains('nav-link')) return;

      const rawHref = anchor.getAttribute('href');
      if (!rawHref) return;

      const trimmed = rawHref.trim();
      const isExternal = /^https?:\/\//i.test(trimmed) || /^mailto:/i.test(trimmed);
      if (!isExternal) return;

      if (isElectron()) {
        event.preventDefault();
        event.stopPropagation();
        if (window.Desktop && typeof window.Desktop.openExternal === 'function') {
          window.Desktop.openExternal(trimmed);
        }
      } else {
        // Standard browser fallback: ensure it opens in a new tab safely
        anchor.setAttribute('target', '_blank');
        anchor.setAttribute('rel', 'noopener noreferrer');
      }
    }, true);
  }

  // In Electron, intercept app-nav links so they open in a new tool window
  // instead of being blocked by setWindowOpenHandler.
  // Uses event delegation so dynamically-injected menu links are handled.
  function wireAppNav() {
    if (!isElectron()) return;
    const nav = document.getElementById('app-nav') || document.getElementById('menu');
    if (!nav) return;
    nav.addEventListener('click', function (event) {
      const target = /** @type {Element | null} */ (event.target);
      const link = target ? target.closest('a.nav-link[href], a.hm-item[href]') : null;
      if (!link) return;
      event.preventDefault();
      const rawHref = link.getAttribute('href') || '';
      const pageFile = rawHref.split('/').pop().split('?')[0];
      if (pageFile && window.Desktop && typeof window.Desktop.openTool === 'function') {
        window.Desktop.openTool(pageFile);
      }
    });
  }

  function wireHamburger() {
    const hm = document.getElementById('app-hamburger');
    if (!hm) return;
    document.addEventListener('click', function (e) {
      if (!hm.contains(/** @type {Node | null} */ (e.target))) hm.classList.remove('open');
    });
  }

  function isPdfViewerPage() {
    try {
      return /(?:^|[\\/])(?:pdf-)?viewer\.html(?:[?#]|$)/i.test(window.location.pathname || window.location.href || '');
    } catch (_) {
      return false;
    }
  }

  function wireCtrlWheelZoom() {
    if (isPdfViewerPage()) return;
    window.addEventListener('wheel', function (e) {
      if (!e.ctrlKey && !e.metaKey) return;
      if (isPdfViewerPage()) return;
      e.preventDefault();
      const desktopApi = getDesktopApi();
      if (!desktopApi || typeof desktopApi.adjustZoom !== 'function') return;
      const delta = e.deltaY < 0 ? 0.05 : -0.05;
      desktopApi.adjustZoom(delta);
    }, { passive: false });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      wireExternalLinks();
      wireAppNav();
      wireHamburger();
      wireReminderToast();
      wireCtrlWheelZoom();
    });
  } else {
    wireExternalLinks();
    wireAppNav();
    wireHamburger();
    wireReminderToast();
    wireCtrlWheelZoom();
  }

  try {
    if (isElectron()) {
      window.addEventListener('error', function(event) {
        try {
          const desktopApi = getDesktopApi();
          if (desktopApi && typeof desktopApi.reportRendererError === 'function') {
            desktopApi.reportRendererError({
              page: window.location.pathname.split('/').pop() || 'unknown',
              message: event.message,
              url: event.filename,
              line: event.lineno,
              col: event.colno,
              error: {
                message: event.error ? event.error.message : event.message,
                name: event.error ? event.error.name : 'Error',
                stack: event.error ? event.error.stack : ''
              }
            });
          }
        } catch (e) {}
      });

      window.addEventListener('unhandledrejection', function(event) {
        try {
          const desktopApi = getDesktopApi();
          if (desktopApi && typeof desktopApi.reportRendererError === 'function') {
            const reason = event.reason || {};
            desktopApi.reportRendererError({
              page: window.location.pathname.split('/').pop() || 'unknown',
              message: reason.message || String(reason),
              error: {
                message: reason.message || String(reason),
                name: reason.name || 'UnhandledRejection',
                stack: reason.stack || ''
              }
            });
          }
        } catch (e) {}
      });
    }
  } catch (e) {}

  // ── Live Audit Console Renderer Instrumentation ─────────────────────────────
  try {
    const _isAuditConsolePage = typeof location !== 'undefined' && /audit-console\.html$/i.test(location.pathname || '');
    if (isElectron() && desktopApi && typeof desktopApi.onAuditPurgeMemory === 'function') {
      desktopApi.onAuditPurgeMemory(function (payload) {
        let whisperStatus = 'not-loaded';
        try {
          if (typeof window !== 'undefined' && window.SpeechTranscriber && typeof window.SpeechTranscriber.purgeIdleWorker === 'function') {
            const res = window.SpeechTranscriber.purgeIdleWorker();
            if (res && res.status) whisperStatus = res.status;
          }
        } catch (_) {}
        if (typeof desktopApi.auditSendPurgeMemoryAck === 'function') {
          desktopApi.auditSendPurgeMemoryAck({
            requestId: payload && payload.requestId ? payload.requestId : '',
            whisper: whisperStatus
          });
        }
      });
    }
    if (isElectron() && !_isAuditConsolePage) {
      const desktopApi = getDesktopApi();
      let _auditActive = false;
      let _auditQueue = [];
      let _auditFlushTimer = null;
      const _pageName = (typeof location !== 'undefined' ? (location.pathname.split('/').pop() || 'renderer') : 'renderer');
      const _origConsole = {
        log: console.log.bind(console),
        info: console.info.bind(console),
        warn: console.warn.bind(console),
        error: console.error.bind(console)
      };

      const _flushAuditQueue = function () {
        _auditFlushTimer = null;
        if (!_auditQueue.length) return;
        const batch = _auditQueue.splice(0, _auditQueue.length);
        if (desktopApi && typeof desktopApi.auditSendRendererLogs === 'function') {
          desktopApi.auditSendRendererLogs(batch);
        }
      };

      const _pushAuditEntry = function (level, message, payload) {
        if (!_auditActive) return;
        _auditQueue.push({
          ts: Date.now(),
          level: level,
          source: _pageName,
          message: String(message || ''),
          payload: payload
        });
        if (_auditQueue.length >= 40) {
          if (_auditFlushTimer) { clearTimeout(_auditFlushTimer); _auditFlushTimer = null; }
          _flushAuditQueue();
        } else if (!_auditFlushTimer) {
          _auditFlushTimer = setTimeout(_flushAuditQueue, 60);
        }
      };

      const _formatConsoleArgs = function (args) {
        const parts = [];
        let payload;
        for (let i = 0; i < args.length; i++) {
          const a = args[i];
          if (typeof a === 'string') {
            parts.push(a);
          } else if (a instanceof Error) {
            parts.push(a.message || String(a));
            if (payload === undefined) payload = { name: a.name, message: a.message, stack: a.stack };
          } else if (typeof a === 'object' && a !== null) {
            try {
              const s = JSON.stringify(a);
              parts.push(s && s.length <= 120 ? s : '[Object]');
            } catch (_) {
              parts.push('[Object]');
            }
            if (payload === undefined) payload = a;
          } else {
            parts.push(String(a));
          }
        }
        return { message: parts.join(' '), payload: payload };
      };

      ['log', 'info', 'warn', 'error'].forEach(function (lvl) {
        console[lvl] = function () {
          _origConsole[lvl].apply(console, arguments);
          if (!_auditActive) return;
          try {
            const formatted = _formatConsoleArgs(arguments);
            const effectiveLvl = ((lvl === 'log' || lvl === 'info') && /^\[(SlmWorker|SlmService|SLM|Whisper|SpeechTranscriber|AiHost|AiStudio|AiStudioPopover|AiSystemPromptModal|BoardAI|DocEditorAI|AI)\]/i.test(formatted.message))
              ? 'ai'
              : lvl;
            _pushAuditEntry(effectiveLvl, formatted.message, formatted.payload);
          } catch (_) {}
        };
      });

      window.addEventListener('error', function (ev) {
        if (!_auditActive) return;
        _pushAuditEntry('error', ev.message || 'Uncaught error', {
          filename: ev.filename,
          lineno: ev.lineno,
          colno: ev.colno,
          stack: ev.error ? ev.error.stack : ''
        });
      });

      window.addEventListener('unhandledrejection', function (ev) {
        if (!_auditActive) return;
        const r = ev.reason;
        _pushAuditEntry('error', 'Unhandled rejection: ' + (r && r.message ? r.message : String(r)), r);
      });

      if (typeof window.BroadcastChannel === 'function') {
        const OrigBC = window.BroadcastChannel;
        window.BroadcastChannel = /** @type {typeof BroadcastChannel} */ (/** @type {unknown} */ (function (name) {
          const ch = new OrigBC(name);
          const origPost = ch.postMessage.bind(ch);
          ch.postMessage = function (msg) {
            if (_auditActive) {
              _pushAuditEntry('sync', 'BroadcastChannel[' + name + '] -> postMessage', msg);
            }
            return origPost(msg);
          };
          ch.addEventListener('message', function (ev) {
            if (_auditActive) {
              _pushAuditEntry('sync', 'BroadcastChannel[' + name + '] <- message', ev.data);
            }
          });
          return ch;
        }));
        window.BroadcastChannel.prototype = OrigBC.prototype;
      }

      if (desktopApi) {
        if (typeof desktopApi.onAuditModeChanged === 'function') {
          desktopApi.onAuditModeChanged(function (state) {
            _auditActive = !!(state && state.enabled);
            if (!_auditActive) _auditQueue.length = 0;
          });
        }
        if (typeof desktopApi.auditIsEnabled === 'function') {
          desktopApi.auditIsEnabled().then(function (res) {
            if (res && res.ok) _auditActive = !!res.enabled;
          }).catch(function () {});
        }
      }
    }
  } catch (e) {}
})();

