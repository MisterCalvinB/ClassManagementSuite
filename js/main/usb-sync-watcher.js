// USB flash drive plug-in detector and marker-based sync location resolver
'use strict';

const { spawn } = require('child_process');
const os = require('os');

const USB_MARKER_FILENAME = '.cmt-sync-marker.json';

/**
 * Create a USB drive watcher that detects removable drive plug-ins on
 * Windows, macOS, and Linux, matches a marker file (.cmt-sync-marker.json),
 * updates the saved syncLocation if the drive letter/mount point changed,
 * and notifies open renderer windows to prompt the user to sync.
 */
function createUsbSyncWatcher(ctx) {
  const {
    app,
    BrowserWindow,
    fs,
    fsSync,
    path,
    crypto,
    loadSyncConfig,
    saveSyncConfig,
    saveSyncLocation
  } = ctx;

  let _running = false;
  let _winChild = null;
  let _macLinuxWatchers = [];
  let _knownMountDirs = new Set();
  let _scanTimer = null;
  let _lastPromptKey = '';
  let _lastPromptTime = 0;

  function getMarkerPath(syncLocation) {
    return path.join(path.resolve(syncLocation), USB_MARKER_FILENAME);
  }

  /**
   * Compute the relative path of targetDir from its mount/drive root.
   * On Windows: e.g. E:\ClassSync -> "ClassSync", E:\ -> "".
   * On macOS/Linux: e.g. /Volumes/USB/ClassSync -> "ClassSync".
   */
  function extractRelativePathFromMount(targetDir) {
    const resolved = path.resolve(targetDir);
    if (process.platform === 'win32') {
      const root = path.parse(resolved).root; // e.g. "E:\\"
      return path.relative(root, resolved);
    }
    const parts = resolved.split(path.sep).filter(Boolean);
    if (process.platform === 'darwin' && parts[0] === 'Volumes' && parts.length >= 2) {
      return parts.slice(2).join(path.sep);
    }
    if (process.platform === 'linux') {
      if (parts[0] === 'media' && parts.length >= 3) {
        return parts.slice(3).join(path.sep);
      }
      if (parts[0] === 'run' && parts[1] === 'media' && parts.length >= 4) {
        return parts.slice(4).join(path.sep);
      }
    }
    return path.basename(resolved);
  }

  async function readMarkerFile(dirPath) {
    try {
      const raw = await fs.readFile(getMarkerPath(dirPath), 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed.id === 'string' && parsed.id.trim()) {
        return parsed;
      }
    } catch { }
    return null;
  }

  /**
   * Ensure a marker file exists in syncLocation and its id/relativePath are
   * persisted in sync-location.json. Adopts an existing marker if present
   * (so multiple computers sharing one USB stick recognize the same marker).
   */
  async function ensureMarkerForSyncLocation(syncLocation) {
    if (!syncLocation) return null;
    const resolved = path.resolve(syncLocation);
    let marker = await readMarkerFile(resolved);
    if (!marker) {
      marker = {
        id: crypto.randomUUID(),
        createdAt: new Date().toISOString()
      };
      await fs.writeFile(getMarkerPath(resolved), JSON.stringify(marker, null, 2), 'utf8');
    }
    const relPath = extractRelativePathFromMount(resolved);
    await saveSyncConfig({
      usbMarkerId: marker.id,
      usbRelativePath: relPath
    });
    return { markerId: marker.id, relativePath: relPath };
  }

  function broadcastToWindows(channel, payload) {
    for (const win of BrowserWindow.getAllWindows()) {
      if (win && !win.isDestroyed() && win.webContents && !win.webContents.isDestroyed()) {
        try {
          win.webContents.send(channel, payload);
        } catch { }
      }
    }
  }

  async function findMatchingSyncDirOnMount(mountRoot, markerId, savedRelPath) {
    const candidates = [];
    if (savedRelPath) {
      candidates.push(path.join(mountRoot, savedRelPath));
    }
    candidates.push(mountRoot);

    for (const candidate of candidates) {
      const marker = await readMarkerFile(candidate);
      if (marker && marker.id === markerId) {
        return path.resolve(candidate);
      }
    }

    // Fallback: scan immediate subdirectories on the USB root in case the folder was moved or renamed
    try {
      const entries = await fs.readdir(mountRoot, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        if (entry.name.startsWith('.') || entry.name === 'System Volume Information' || entry.name === '$RECYCLE.BIN') continue;
        const subDir = path.join(mountRoot, entry.name);
        const marker = await readMarkerFile(subDir);
        if (marker && marker.id === markerId) {
          return path.resolve(subDir);
        }
      }
    } catch { }

    return null;
  }

  async function checkMountRootForMatch(mountRoot) {
    try {
      const cfg = await loadSyncConfig();
      if (!cfg.usbSyncPromptEnabled || !cfg.usbMarkerId) return;

      const matchedDir = await findMatchingSyncDirOnMount(mountRoot, cfg.usbMarkerId, cfg.usbRelativePath);
      if (!matchedDir) return;

      // Verify read + write accessibility
      try {
        await fs.access(matchedDir, fsSync.constants.R_OK | fsSync.constants.W_OK);
      } catch {
        return;
      }

      // Update syncLocation if the drive letter / mount point changed
      const prevLoc = cfg.syncLocation ? path.resolve(cfg.syncLocation) : '';
      if (prevLoc !== matchedDir) {
        await saveSyncLocation(matchedDir);
        const newRel = extractRelativePathFromMount(matchedDir);
        if (newRel !== cfg.usbRelativePath) {
          await saveSyncConfig({ usbRelativePath: newRel });
        }
      }

      // Deduplicate rapid duplicate OS events for the same mount
      const now = Date.now();
      if (_lastPromptKey === matchedDir && (now - _lastPromptTime) < 4000) return;
      _lastPromptKey = matchedDir;
      _lastPromptTime = now;

      broadcastToWindows('app:usb-sync-detected', {
        syncLocation: matchedDir,
        markerId: cfg.usbMarkerId,
        driveChanged: prevLoc !== matchedDir
      });
    } catch (err) {
      console.warn('[usb-sync-watcher] Error checking mount:', err && err.message ? err.message : err);
    }
  }

  async function handleMountRemoved(mountRoot) {
    try {
      const cfg = await loadSyncConfig();
      if (!cfg.syncLocation) return;
      const resolvedSync = path.resolve(cfg.syncLocation);
      const resolvedMount = path.resolve(mountRoot);
      const isUnderMount = resolvedSync === resolvedMount || resolvedSync.startsWith(
        resolvedMount.endsWith(path.sep) ? resolvedMount : resolvedMount + path.sep
      );
      if (isUnderMount) {
        broadcastToWindows('app:usb-sync-dismissed', { reason: 'drive-removed' });
      }
    } catch { }
  }

  function startWindowsWatcher() {
    if (_winChild) return;
    // WMI Win32_VolumeChangeEvent: EventType 2 = Arrival, 3 = Removal
    const psScript = [
      '$ErrorActionPreference = "SilentlyContinue"',
      '$watcher = New-Object System.Management.ManagementEventWatcher("SELECT * FROM Win32_VolumeChangeEvent WHERE EventType = 2 OR EventType = 3")',
      'while ($true) {',
      '  $ev = $watcher.WaitForNextEvent()',
      '  if ($ev) {',
      '    $et = $ev.Properties["EventType"].Value',
      '    $dn = $ev.Properties["DriveName"].Value',
      '    if ($dn) { [Console]::Out.WriteLine("$et|$dn"); [Console]::Out.Flush() }',
      '  }',
      '}'
    ].join('; ');

    try {
      const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', psScript], {
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'ignore']
      });
      _winChild = child;

      let buffer = '';
      child.stdout.on('data', (chunk) => {
        buffer += chunk.toString('utf8');
        let idx;
        while ((idx = buffer.indexOf('\n')) !== -1) {
          const line = buffer.slice(0, idx).trim();
          buffer = buffer.slice(idx + 1);
          if (!line) continue;
          const sep = line.indexOf('|');
          if (sep === -1) continue;
          const eventType = line.slice(0, sep).trim();
          const driveName = line.slice(sep + 1).trim();
          if (!driveName) continue;
          const mountRoot = driveName.endsWith('\\') ? driveName : driveName + '\\';
          if (eventType === '2') {
            // Brief delay to allow Windows to finish mounting the filesystem
            setTimeout(() => { checkMountRootForMatch(mountRoot); }, 400);
          } else if (eventType === '3') {
            handleMountRemoved(mountRoot);
          }
        }
      });

      child.on('exit', () => {
        if (_winChild === child) _winChild = null;
      });
      child.on('error', () => {
        if (_winChild === child) _winChild = null;
      });
    } catch (err) {
      console.warn('[usb-sync-watcher] Failed to start Windows volume watcher:', err && err.message ? err.message : err);
    }
  }

  function getUnixMountParents() {
    if (process.platform === 'darwin') return ['/Volumes'];
    if (process.platform === 'linux') {
      const user = os.userInfo().username;
      return ['/media', `/media/${user}`, `/run/media/${user}`];
    }
    return [];
  }

  function listCurrentMountDirs() {
    const dirs = new Set();
    for (const parent of getUnixMountParents()) {
      try {
        const entries = fsSync.readdirSync(parent, { withFileTypes: true });
        for (const entry of entries) {
          if (entry.isDirectory()) {
            dirs.add(path.join(parent, entry.name));
          }
        }
      } catch { }
    }
    return dirs;
  }

  function startUnixWatcher() {
    _knownMountDirs = listCurrentMountDirs();
    const parents = getUnixMountParents();
    for (const parent of parents) {
      try {
        if (!fsSync.existsSync(parent)) continue;
        const watcher = fsSync.watch(parent, () => {
          clearTimeout(_scanTimer);
          _scanTimer = setTimeout(() => {
            const current = listCurrentMountDirs();
            for (const dir of current) {
              if (!_knownMountDirs.has(dir)) {
                checkMountRootForMatch(dir);
              }
            }
            for (const oldDir of _knownMountDirs) {
              if (!current.has(oldDir)) {
                handleMountRemoved(oldDir);
              }
            }
            _knownMountDirs = current;
          }, 500);
        });
        watcher.on('error', () => { });
        _macLinuxWatchers.push(watcher);
      } catch { }
    }
  }

  function start() {
    if (_running) return;
    _running = true;
    if (process.platform === 'win32') {
      startWindowsWatcher();
    } else if (process.platform === 'darwin' || process.platform === 'linux') {
      startUnixWatcher();
    }
  }

  function stop() {
    _running = false;
    if (_winChild) {
      try { _winChild.kill(); } catch { }
      _winChild = null;
    }
    clearTimeout(_scanTimer);
    _scanTimer = null;
    for (const w of _macLinuxWatchers) {
      try { w.close(); } catch { }
    }
    _macLinuxWatchers = [];
  }

  function dismissAll() {
    broadcastToWindows('app:usb-sync-dismissed', { reason: 'user-action' });
  }

  if (app && typeof app.on === 'function') {
    app.on('before-quit', stop);
  }

  return {
    start,
    stop,
    dismissAll,
    ensureMarkerForSyncLocation
  };
}

module.exports = { createUsbSyncWatcher, USB_MARKER_FILENAME };
