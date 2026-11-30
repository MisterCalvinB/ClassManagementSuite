// Shared 3-way bidirectional cloud sync engine for FTP, Google Drive, and WebDAV.
'use strict';

const fs = require('fs').promises;
const path = require('path');
const os = require('os');

const BAK_FILE_RE = /\.\d{4}-\d{2}-\d{2}T\d{2}-\d{2}\.bak$/;
const REMOTE_MANIFEST_NAME = 'cmt-manifest.json';

function isIgnoredSyncFile(name) {
  if (!name) return true;
  if (name === REMOTE_MANIFEST_NAME) return true;
  if (name.endsWith('.tmp')) return true;
  if (BAK_FILE_RE.test(name)) return true;
  return false;
}

function normalizeRelPath(rel) {
  return String(rel || '').replace(/\\/g, '/').replace(/^\/+/, '');
}

function isSafeRelPath(rel) {
  const norm = normalizeRelPath(rel);
  if (!norm) return false;
  return !norm.split('/').some(seg => seg === '..' || seg === '.' || seg === '');
}

function normalizeManifest(raw) {
  const out = { version: 2, files: {} };
  if (!raw || typeof raw !== 'object' || !raw.files || typeof raw.files !== 'object') {
    return out;
  }
  for (const [k, v] of Object.entries(raw.files)) {
    const key = normalizeRelPath(k);
    if (!key) continue;
    if (typeof v === 'string') {
      out.files[key] = { localHash: v, remoteToken: null, mtimeMs: 0, size: 0 };
    } else if (v && typeof v === 'object') {
      out.files[key] = {
        localHash: v.localHash || null,
        remoteToken: v.remoteToken !== undefined ? v.remoteToken : null,
        mtimeMs: Number(v.mtimeMs) || 0,
        size: Number(v.size) || 0
      };
    }
  }
  return out;
}

/**
 * Checks whether a relative path inside user/ falls within the selected subfolders.
 * @param {string} relPath
 * @param {string[]|null|undefined} subfolders
 * @param {Array<{id:string, rel:string|null}>} folderMap
 */
function isRelPathInScope(relPath, subfolders, folderMap) {
  if (!Array.isArray(subfolders) || subfolders.length === 0) return true;
  const norm = normalizeRelPath(relPath);
  if (!norm) return false;
  const isRootFile = !norm.includes('/');
  for (const { id, rel } of folderMap) {
    if (!subfolders.includes(id)) continue;
    if (rel === null) {
      if (isRootFile && (norm.endsWith('.js') || norm.endsWith('.json'))) return true;
    } else if (norm === rel || norm.startsWith(rel + '/')) {
      return true;
    }
  }
  return false;
}

async function collectLocalFilesMap(fs, path, userDir, subfolders, folderMap) {
  const map = new Map();

  async function walk(dir, prefix) {
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (isIgnoredSyncFile(entry.name)) continue;
      const fullPath = path.join(dir, entry.name);
      const rel = prefix ? prefix + '/' + entry.name : entry.name;
      if (entry.isDirectory()) {
        await walk(fullPath, rel);
      } else if (entry.isFile()) {
        if (!isRelPathInScope(rel, subfolders, folderMap)) continue;
        try {
          const st = await fs.stat(fullPath);
          map.set(rel, { fullPath, size: st.size, mtimeMs: st.mtimeMs });
        } catch { /* skip unreadable */ }
      }
    }
  }

  await walk(userDir, '');
  return map;
}

async function deleteLocalAndPrune(fs, path, userDir, relPath) {
  const fullPath = path.resolve(path.join(userDir, relPath));
  const resolvedRoot = path.resolve(userDir);
  if (!fullPath.startsWith(resolvedRoot + path.sep)) return;
  try {
    await fs.unlink(fullPath);
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  let dir = path.dirname(fullPath);
  while (dir.startsWith(resolvedRoot + path.sep) && dir !== resolvedRoot) {
    try {
      const entries = await fs.readdir(dir);
      if (entries.length === 0) {
        await fs.rmdir(dir);
        dir = path.dirname(dir);
      } else {
        break;
      }
    } catch {
      break;
    }
  }
}

/**
 * Runs a 3-way bidirectional sync against a cloud provider adapter.
 *
 * Adapter contract:
 *  - provider: 'ftp' | 'drive' | 'webdav'
 *  - targetLabel: string
 *  - userDir: string
 *  - subfolders: string[] | undefined
 *  - folderMap: Array<{ id: string, rel: string | null }>
 *  - loadManifest(): Promise<object>
 *  - saveManifest(manifest): Promise<void>
 *  - listRemote(): Promise<Map<string, { remoteToken: string|null, size: number, mtimeMs: number }>>
 *  - uploadFile(relPath, localPath): Promise<{ remoteToken: string|null, size: number, mtimeMs: number }>
 *  - downloadFile(relPath, destPath): Promise<void>
 *  - deleteRemoteFile(relPath): Promise<void>
 *  - finalize?(manifest, didMutateRemote): Promise<void>
 */
async function runBidirectionalCloudSync(ctx, adapter) {
  const { fs, path, os, hashFile, bakIfExists, appendSyncLog, onDataChanged } = ctx;
  const { provider, targetLabel, userDir, subfolders, folderMap } = adapter;

  const manifest = normalizeManifest(await adapter.loadManifest());
  const localFiles = await collectLocalFilesMap(fs, path, userDir, subfolders, folderMap);
  const remoteFilesRaw = await adapter.listRemote();

  const remoteFiles = new Map();
  for (const [k, v] of remoteFilesRaw.entries()) {
    const norm = normalizeRelPath(k);
    if (!isSafeRelPath(norm) || isIgnoredSyncFile(path.basename(norm))) continue;
    if (!isRelPathInScope(norm, subfolders, folderMap)) continue;
    remoteFiles.set(norm, v);
  }

  const allPaths = new Set([
    ...localFiles.keys(),
    ...remoteFiles.keys(),
    ...Object.keys(manifest.files).filter(k => isRelPathInScope(k, subfolders, folderMap))
  ]);

  const stagingDir = path.join(os.tmpdir(), 'cmt-cloud-conflict', `${provider}-${Date.now()}`);
  const savedFiles = [];
  const deletedFiles = [];
  const conflicts = [];
  const errors = [];
  let copied = 0;
  let downloadedCount = 0;
  let mutatedRemote = false;

  async function stageRemoteToTemp(relPath) {
    const stagedPath = path.join(stagingDir, relPath);
    await fs.mkdir(path.dirname(stagedPath), { recursive: true });
    await adapter.downloadFile(relPath, stagedPath);
    return stagedPath;
  }

  async function downloadToLocal(relPath, remoteEntry) {
    const localPath = path.join(userDir, relPath);
    await fs.mkdir(path.dirname(localPath), { recursive: true });
    await bakIfExists(localPath);
    await adapter.downloadFile(relPath, localPath);
    const localHash = await hashFile(localPath);
    const st = await fs.stat(localPath);
    manifest.files[relPath] = {
      localHash,
      remoteToken: remoteEntry.remoteToken || localHash,
      mtimeMs: st.mtimeMs,
      size: st.size
    };
    savedFiles.push({ path: relPath, direction: 'to-source', action: 'copied', size: st.size });
    copied++;
    downloadedCount++;
  }

  async function uploadToRemote(relPath, localEntry) {
    const localHash = await hashFile(localEntry.fullPath);
    const upRes = await adapter.uploadFile(relPath, localEntry.fullPath);
    manifest.files[relPath] = {
      localHash,
      remoteToken: (upRes && upRes.remoteToken) || localHash,
      mtimeMs: localEntry.mtimeMs,
      size: localEntry.size
    };
    savedFiles.push({ path: relPath, direction: 'to-target', action: 'copied', size: localEntry.size });
    copied++;
    mutatedRemote = true;
  }

  for (const relPath of Array.from(allPaths).sort()) {
    const localEntry = localFiles.get(relPath);
    const remoteEntry = remoteFiles.get(relPath);
    const baseEntry = manifest.files[relPath] || null;

    try {
      if (localEntry && remoteEntry) {
        const localHash = await hashFile(localEntry.fullPath);

        if (!baseEntry) {
          // Never synced before, exists on both sides: check if identical
          const stagedPath = await stageRemoteToTemp(relPath);
          const remoteHash = await hashFile(stagedPath);
          if (remoteHash === localHash) {
            manifest.files[relPath] = {
              localHash,
              remoteToken: remoteEntry.remoteToken || remoteHash,
              mtimeMs: localEntry.mtimeMs,
              size: localEntry.size
            };
          } else {
            conflicts.push({
              relativePath: relPath,
              kind: 'conflict',
              sideChanged: 'both',
              srcSize: localEntry.size,
              srcMtimeMs: localEntry.mtimeMs,
              destSize: remoteEntry.size,
              destMtimeMs: remoteEntry.mtimeMs
            });
          }
          continue;
        }

        const localChanged = localHash !== baseEntry.localHash;
        let remoteChanged;
        if (baseEntry.remoteToken === null) {
          // Upgraded from v1 manifest: compare actual remote content
          const stagedPath = await stageRemoteToTemp(relPath);
          const remoteHash = await hashFile(stagedPath);
          remoteChanged = remoteHash !== baseEntry.localHash;
          if (!localChanged && !remoteChanged) {
            manifest.files[relPath] = {
              localHash,
              remoteToken: remoteEntry.remoteToken || remoteHash,
              mtimeMs: localEntry.mtimeMs,
              size: localEntry.size
            };
            continue;
          }
          if (localChanged && remoteChanged && remoteHash === localHash) {
            manifest.files[relPath] = {
              localHash,
              remoteToken: remoteEntry.remoteToken || remoteHash,
              mtimeMs: localEntry.mtimeMs,
              size: localEntry.size
            };
            continue;
          }
        } else {
          remoteChanged = remoteEntry.remoteToken !== baseEntry.remoteToken;
        }

        if (!localChanged && !remoteChanged) {
          continue;
        } else if (localChanged && !remoteChanged) {
          await uploadToRemote(relPath, localEntry);
        } else if (!localChanged && remoteChanged) {
          await downloadToLocal(relPath, remoteEntry);
        } else {
          // Both changed: verify actual SHA-256 before flagging conflict
          const stagedPath = path.join(stagingDir, relPath);
          const alreadyStaged = await fs.access(stagedPath).then(() => true).catch(() => false);
          if (!alreadyStaged) {
            await stageRemoteToTemp(relPath);
          }
          const remoteHash = await hashFile(stagedPath);
          if (remoteHash === localHash) {
            manifest.files[relPath] = {
              localHash,
              remoteToken: remoteEntry.remoteToken || remoteHash,
              mtimeMs: localEntry.mtimeMs,
              size: localEntry.size
            };
          } else {
            conflicts.push({
              relativePath: relPath,
              kind: 'conflict',
              sideChanged: 'both',
              srcSize: localEntry.size,
              srcMtimeMs: localEntry.mtimeMs,
              destSize: remoteEntry.size,
              destMtimeMs: remoteEntry.mtimeMs
            });
          }
        }
      } else if (localEntry && !remoteEntry) {
        const localHash = await hashFile(localEntry.fullPath);
        if (baseEntry) {
          // Deleted remotely
          if (localHash === baseEntry.localHash) {
            await bakIfExists(path.join(userDir, relPath));
            await deleteLocalAndPrune(fs, path, userDir, relPath);
            delete manifest.files[relPath];
            deletedFiles.push({ path: relPath, side: 'source' });
            downloadedCount++;
          } else {
            conflicts.push({
              relativePath: relPath,
              kind: 'conflict',
              sideChanged: 'src',
              srcSize: localEntry.size,
              srcMtimeMs: localEntry.mtimeMs,
              destSize: null,
              destMtimeMs: null
            });
          }
        } else {
          // New local file
          await uploadToRemote(relPath, localEntry);
        }
      } else if (!localEntry && remoteEntry) {
        if (baseEntry) {
          // Deleted locally
          const remoteUnchanged = baseEntry.remoteToken !== null && remoteEntry.remoteToken === baseEntry.remoteToken;
          if (remoteUnchanged) {
            await adapter.deleteRemoteFile(relPath);
            delete manifest.files[relPath];
            deletedFiles.push({ path: relPath, side: 'target' });
            mutatedRemote = true;
          } else {
            await stageRemoteToTemp(relPath);
            conflicts.push({
              relativePath: relPath,
              kind: 'conflict',
              sideChanged: 'dest',
              srcSize: null,
              srcMtimeMs: null,
              destSize: remoteEntry.size,
              destMtimeMs: remoteEntry.mtimeMs
            });
          }
        } else {
          // New remote file
          await downloadToLocal(relPath, remoteEntry);
        }
      } else {
        // Neither local nor remote exists, clean up stale baseline entry
        delete manifest.files[relPath];
      }
    } catch (err) {
      errors.push({ path: relPath, error: String(err && err.message ? err.message : err) });
    }
  }

  if (typeof adapter.finalize === 'function') {
    await adapter.finalize(manifest, mutatedRemote);
  }
  await adapter.saveManifest(manifest);

  if (conflicts.length === 0) {
    await fs.rm(stagingDir, { recursive: true, force: true }).catch(() => {});
  }

  if (savedFiles.length > 0 || deletedFiles.length > 0 || errors.length > 0) {
    await appendSyncLog({
      type: provider,
      mode: provider + '-sync',
      target: targetLabel,
      saved: savedFiles,
      deleted: deletedFiles,
      archived: [],
      errors
    });
  }

  if (downloadedCount > 0 && typeof onDataChanged === 'function') {
    onDataChanged(null, 'general-config.html', {
      action: 'sync-complete',
      target: 'user',
      provider,
      copied: downloadedCount
    });
  }

  return {
    ok: true,
    provider,
    copied,
    downloaded: downloadedCount,
    deleted: deletedFiles.length,
    deletedFiles,
    conflicts,
    newFiles: [],
    errors,
    pendingState: conflicts.length > 0 ? {
      provider,
      targetLabel,
      userDir,
      stagingDir,
      manifest
    } : null
  };
}

/**
 * Applies user conflict resolutions for a pending cloud sync session.
 */
async function resolveCloudSyncConflicts(ctx, pendingState, adapter, decisions) {
  const { fs, path, hashFile, bakIfExists, appendSyncLog, onDataChanged } = ctx;
  const { provider, targetLabel, userDir, stagingDir } = pendingState;
  const manifest = normalizeManifest(await adapter.loadManifest());

  let applied = 0;
  let downloadedCount = 0;
  let mutatedRemote = false;
  const errors = [];
  const savedFiles = [];
  const deletedFiles = [];
  const archivedFiles = [];

  for (const decision of (decisions || [])) {
    if (!decision || decision.action === 'skip') continue;
    const relPath = normalizeRelPath(decision.relativePath);
    if (!isSafeRelPath(relPath)) {
      errors.push({ relativePath: relPath, error: 'Invalid path.' });
      continue;
    }
    const localPath = path.resolve(path.join(userDir, relPath));
    const stagedPath = path.resolve(path.join(stagingDir, relPath));
    if (!localPath.startsWith(path.resolve(userDir) + path.sep)) {
      errors.push({ relativePath: relPath, error: 'Path is outside data root.' });
      continue;
    }

    try {
      const localExists = await fs.access(localPath).then(() => true).catch(() => false);
      const stagedExists = await fs.access(stagedPath).then(() => true).catch(() => false);

      if (decision.action === 'keep-source') {
        if (localExists) {
          const localHash = await hashFile(localPath);
          const st = await fs.stat(localPath);
          const upRes = await adapter.uploadFile(relPath, localPath);
          manifest.files[relPath] = {
            localHash,
            remoteToken: (upRes && upRes.remoteToken) || localHash,
            mtimeMs: st.mtimeMs,
            size: st.size
          };
          savedFiles.push({ path: relPath, direction: 'to-target', action: 'copied', size: st.size });
          mutatedRemote = true;
          applied++;
        } else {
          await adapter.deleteRemoteFile(relPath);
          delete manifest.files[relPath];
          deletedFiles.push({ path: relPath, side: 'target' });
          mutatedRemote = true;
          applied++;
        }
      } else if (decision.action === 'keep-target') {
        if (stagedExists) {
          await fs.mkdir(path.dirname(localPath), { recursive: true });
          await bakIfExists(localPath);
          await fs.copyFile(stagedPath, localPath);
          const localHash = await hashFile(localPath);
          const st = await fs.stat(localPath);
          manifest.files[relPath] = {
            localHash,
            remoteToken: (manifest.files[relPath] && manifest.files[relPath].remoteToken) || localHash,
            mtimeMs: st.mtimeMs,
            size: st.size
          };
          savedFiles.push({ path: relPath, direction: 'to-source', action: 'copied', size: st.size });
          downloadedCount++;
          applied++;
        } else {
          await bakIfExists(localPath);
          await deleteLocalAndPrune(fs, path, userDir, relPath);
          delete manifest.files[relPath];
          deletedFiles.push({ path: relPath, side: 'source' });
          downloadedCount++;
          applied++;
        }
      } else if (decision.action === 'delete-source') {
        await bakIfExists(localPath);
        await deleteLocalAndPrune(fs, path, userDir, relPath);
        delete manifest.files[relPath];
        deletedFiles.push({ path: relPath, side: 'source' });
        downloadedCount++;
        applied++;
      } else if (decision.action === 'delete-target') {
        await adapter.deleteRemoteFile(relPath);
        delete manifest.files[relPath];
        deletedFiles.push({ path: relPath, side: 'target' });
        mutatedRemote = true;
        applied++;
      } else if (decision.action === 'archive-older') {
        if (localExists && stagedExists) {
          const [locSt, remSt] = await Promise.all([fs.stat(localPath), fs.stat(stagedPath)]);
          if (locSt.mtimeMs < remSt.mtimeMs) {
            await bakIfExists(localPath);
            await fs.copyFile(stagedPath, localPath);
            const localHash = await hashFile(localPath);
            const st = await fs.stat(localPath);
            manifest.files[relPath] = { localHash, remoteToken: localHash, mtimeMs: st.mtimeMs, size: st.size };
            archivedFiles.push({ path: relPath, side: 'source' });
            savedFiles.push({ path: relPath, direction: 'to-source', action: 'copied', size: st.size });
            downloadedCount++;
            applied++;
          } else {
            const localHash = await hashFile(localPath);
            const upRes = await adapter.uploadFile(relPath, localPath);
            manifest.files[relPath] = {
              localHash,
              remoteToken: (upRes && upRes.remoteToken) || localHash,
              mtimeMs: locSt.mtimeMs,
              size: locSt.size
            };
            archivedFiles.push({ path: relPath, side: 'target' });
            savedFiles.push({ path: relPath, direction: 'to-target', action: 'copied', size: locSt.size });
            mutatedRemote = true;
            applied++;
          }
        }
      }
    } catch (err) {
      errors.push({ relativePath: relPath, error: String(err && err.message ? err.message : err) });
    }
  }

  if (typeof adapter.finalize === 'function') {
    await adapter.finalize(manifest, mutatedRemote);
  }
  await adapter.saveManifest(manifest);
  await fs.rm(stagingDir, { recursive: true, force: true }).catch(() => {});

  if (applied > 0 || errors.length > 0) {
    await appendSyncLog({
      type: provider,
      mode: provider + '-sync-resolved',
      target: targetLabel,
      saved: savedFiles,
      deleted: deletedFiles,
      archived: archivedFiles,
      errors
    });
  }

  if (downloadedCount > 0 && typeof onDataChanged === 'function') {
    onDataChanged(null, 'general-config.html', {
      action: 'sync-complete',
      target: 'user',
      provider,
      copied: downloadedCount
    });
  }

  return { ok: true, applied, errors };
}

module.exports = {
  runBidirectionalCloudSync,
  resolveCloudSyncConflicts,
  normalizeManifest,
  isRelPathInScope
};
