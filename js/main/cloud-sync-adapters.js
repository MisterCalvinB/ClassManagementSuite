// Provider adapters (FTP, Google Drive, WebDAV) and session coordinator for the shared 3-way cloud sync engine.
'use strict';

const os = require('os');
const { runBidirectionalCloudSync, resolveCloudSyncConflicts } = require('./cloud-sync-engine');
const { readSyncPair } = require('./sync-diff-merge');

const BAK_RE = /\.\d{4}-\d{2}-\d{2}T\d{2}-\d{2}\.bak$/;

function createCloudSyncCoordinator(deps) {
  const {
    fs,
    fsSync,
    path,
    crypto,
    getWritableRootDir,
    hashFile,
    bakIfExists,
    appendSyncLog,
    _broadcastDataChanged,
    REMOTE_SYNC_FOLDERS,
    loadFtpConfig,
    loadFtpManifest,
    saveFtpManifest,
    loadDriveConfig,
    saveDriveConfig,
    getDriveApiClient,
    driveEnsureFolder,
    escapeDriveQueryVal,
    loadDriveManifest,
    saveDriveManifest,
    loadWebdavConfig,
    loadWebdavManifest,
    saveWebdavManifest,
    webdavEnsureDir,
    webdavBakRemote,
  } = deps;

  const _running = { ftp: false, drive: false, webdav: false };
  let _pendingCloudSync = null;

  async function buildFtpAdapter() {
    const cfg = await loadFtpConfig();
    if (!cfg.host) throw new Error('No FTP host configured.');
    const { Client } = require('basic-ftp');
    const ftp = new Client(60000);
    await ftp.access({
      host: cfg.host,
      port: cfg.port || 21,
      user: cfg.user || '',
      password: cfg.password || '',
      secure: cfg.secure === true,
    });
    const remoteBase = ((cfg.remotePath || '/').replace(/\\/g, '/').replace(/\/+$/, '') || '/');
    let remoteManifest = { version: 1, files: {} };

    const adapter = {
      provider: 'ftp',
      targetLabel: cfg.host,
      userDir: path.join(getWritableRootDir(), 'user'),
      subfolders: cfg.subfolders,
      folderMap: REMOTE_SYNC_FOLDERS,
      loadManifest: loadFtpManifest,
      saveManifest: saveFtpManifest,
      async listRemote() {
        try {
          const { Writable } = require('stream');
          const chunks = [];
          const ws = new Writable({ write(c, _, cb) { chunks.push(c); cb(); } });
          await ftp.cd(remoteBase);
          await ftp.downloadTo(ws, 'cmt-manifest.json');
          const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          if (parsed && parsed.files) remoteManifest = parsed;
        } catch { /* no remote manifest yet */ }

        const map = new Map();
        async function walkFtp(remoteDir, prefix) {
          let list = [];
          try { list = await ftp.list(remoteDir); } catch { return; }
          for (const entry of list) {
            if (entry.name === '.' || entry.name === '..') continue;
            if (entry.name === 'cmt-manifest.json' || entry.name.endsWith('.tmp') || BAK_RE.test(entry.name)) continue;
            const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
            const fullRemote = (remoteDir === '/' ? '' : remoteDir) + '/' + entry.name;
            if (entry.isDirectory) {
              await walkFtp(fullRemote, rel);
            } else if (entry.isFile) {
              const mtimeMs = entry.modifiedAt ? new Date(entry.modifiedAt).getTime() : 0;
              const mHash = remoteManifest.files && remoteManifest.files[rel];
              const remoteToken = typeof mHash === 'string' ? mHash : `size:${entry.size || 0}|mtime:${mtimeMs}`;
              map.set(rel, { remoteToken, size: entry.size || 0, mtimeMs });
            }
          }
        }
        await walkFtp(remoteBase, '');
        return map;
      },
      async uploadFile(relPath, localPath) {
        const remoteDest = (remoteBase === '/' ? '' : remoteBase) + '/' + relPath;
        const remoteDir = remoteDest.substring(0, remoteDest.lastIndexOf('/')) || '/';
        await ftp.ensureDir(remoteDir);
        await ftp.cd(remoteDir);
        await ftp.uploadFrom(localPath, path.basename(remoteDest));
        const h = await hashFile(localPath);
        remoteManifest.files[relPath] = h;
        const st = await fs.stat(localPath);
        return { remoteToken: h, size: st.size, mtimeMs: st.mtimeMs };
      },
      async downloadFile(relPath, destPath) {
        const remoteDest = (remoteBase === '/' ? '' : remoteBase) + '/' + relPath;
        const remoteDir = remoteDest.substring(0, remoteDest.lastIndexOf('/')) || '/';
        await ftp.cd(remoteDir);
        await ftp.downloadTo(destPath, path.basename(remoteDest));
      },
      async deleteRemoteFile(relPath) {
        const remoteDest = (remoteBase === '/' ? '' : remoteBase) + '/' + relPath;
        await ftp.remove(remoteDest);
        delete remoteManifest.files[relPath];
      },
      async finalize(manifest, didMutateRemote) {
        if (didMutateRemote) {
          const outManifest = { version: 1, files: {} };
          for (const [k, v] of Object.entries(manifest.files || {})) {
            outManifest.files[k] = (v && v.localHash) ? v.localHash : (typeof v === 'string' ? v : '');
          }
          const { Readable } = require('stream');
          await ftp.ensureDir(remoteBase);
          await ftp.cd(remoteBase);
          await ftp.uploadFrom(Readable.from([JSON.stringify(outManifest, null, 2)]), 'cmt-manifest.json');
        }
      },
      close() {
        try { ftp.close(); } catch { }
      }
    };
    return adapter;
  }

  async function buildDriveAdapter() {
    const cfg = await loadDriveConfig();
    if (!cfg.tokens) throw new Error('Not connected to Google Drive.');
    const folderName = cfg.driveFolderName || 'Class Management Tools';
    const drive = await getDriveApiClient(cfg);
    const rootId = await driveEnsureFolder(drive, folderName, null);
    const userFolderId = await driveEnsureFolder(drive, 'user', rootId);
    const folderIdCache = new Map([['', userFolderId]]);
    const fileIdCache = new Map();

    async function ensureDriveSubdir(relDir) {
      if (!relDir) return userFolderId;
      if (folderIdCache.has(relDir)) return folderIdCache.get(relDir);
      const parts = relDir.split('/').filter(Boolean);
      let parentId = userFolderId;
      let acc = '';
      for (const part of parts) {
        acc = acc ? `${acc}/${part}` : part;
        if (folderIdCache.has(acc)) {
          parentId = folderIdCache.get(acc);
        } else {
          parentId = await driveEnsureFolder(drive, part, parentId);
          folderIdCache.set(acc, parentId);
        }
      }
      return parentId;
    }

    const adapter = {
      provider: 'drive',
      targetLabel: folderName,
      userDir: path.join(getWritableRootDir(), 'user'),
      subfolders: cfg.subfolders,
      folderMap: REMOTE_SYNC_FOLDERS,
      loadManifest: loadDriveManifest,
      saveManifest: saveDriveManifest,
      async listRemote() {
        const map = new Map();
        async function walkDrive(folderId, prefix) {
          let pageToken = null;
          do {
            const res = await drive.files.list({
              q: `'${escapeDriveQueryVal(folderId)}' in parents and trashed=false`,
              fields: 'nextPageToken, files(id, name, mimeType, md5Checksum, modifiedTime, size)',
              pageSize: 1000,
              pageToken: pageToken || undefined,
            });
            for (const f of (res.data.files || [])) {
              if (f.name === 'cmt-manifest.json' || f.name.endsWith('.tmp') || BAK_RE.test(f.name)) continue;
              const rel = prefix ? `${prefix}/${f.name}` : f.name;
              if (f.mimeType === 'application/vnd.google-apps.folder') {
                folderIdCache.set(rel, f.id);
                await walkDrive(f.id, rel);
              } else {
                fileIdCache.set(rel, f.id);
                const mtimeMs = f.modifiedTime ? new Date(f.modifiedTime).getTime() : 0;
                const size = Number(f.size) || 0;
                const remoteToken = f.md5Checksum || f.modifiedTime || String(size);
                map.set(rel, { remoteToken, size, mtimeMs });
              }
            }
            pageToken = res.data.nextPageToken || null;
          } while (pageToken);
        }
        await walkDrive(userFolderId, '');
        return map;
      },
      async uploadFile(relPath, localPath) {
        const idx = relPath.lastIndexOf('/');
        const relDir = idx >= 0 ? relPath.slice(0, idx) : '';
        const fileName = idx >= 0 ? relPath.slice(idx + 1) : relPath;
        const parentId = await ensureDriveSubdir(relDir);

        let fileId = fileIdCache.get(relPath);
        if (!fileId) {
          const existing = await drive.files.list({
            q: `name='${escapeDriveQueryVal(fileName)}' and '${escapeDriveQueryVal(parentId)}' in parents and trashed=false`,
            fields: 'files(id)',
          });
          if (existing.data.files && existing.data.files.length > 0) {
            fileId = existing.data.files[0].id;
          }
        }

        let res;
        if (fileId) {
          res = await drive.files.update({
            fileId,
            media: { body: fsSync.createReadStream(localPath) },
            fields: 'id, md5Checksum, modifiedTime, size',
          });
        } else {
          res = await drive.files.create({
            requestBody: { name: fileName, parents: [parentId] },
            media: { body: fsSync.createReadStream(localPath) },
            fields: 'id, md5Checksum, modifiedTime, size',
          });
        }
        fileIdCache.set(relPath, res.data.id);
        const mtimeMs = res.data.modifiedTime ? new Date(res.data.modifiedTime).getTime() : Date.now();
        const size = Number(res.data.size) || 0;
        const remoteToken = res.data.md5Checksum || res.data.modifiedTime || String(size);
        return { remoteToken, size, mtimeMs };
      },
      async downloadFile(relPath, destPath) {
        let fileId = fileIdCache.get(relPath);
        if (!fileId) {
          const idx = relPath.lastIndexOf('/');
          const relDir = idx >= 0 ? relPath.slice(0, idx) : '';
          const fileName = idx >= 0 ? relPath.slice(idx + 1) : relPath;
          const parentId = await ensureDriveSubdir(relDir);
          const existing = await drive.files.list({
            q: `name='${escapeDriveQueryVal(fileName)}' and '${escapeDriveQueryVal(parentId)}' in parents and trashed=false`,
            fields: 'files(id)',
          });
          if (!existing.data.files || existing.data.files.length === 0) {
            throw new Error(`Remote file not found on Drive: ${relPath}`);
          }
          fileId = existing.data.files[0].id;
          fileIdCache.set(relPath, fileId);
        }
        const dest = fsSync.createWriteStream(destPath);
        const dl = await drive.files.get({ fileId, alt: 'media' }, { responseType: 'stream' });
        await new Promise((resolve, reject) => {
          dl.data.pipe(dest);
          dest.on('finish', resolve);
          dest.on('error', reject);
        });
      },
      async deleteRemoteFile(relPath) {
        const fileId = fileIdCache.get(relPath);
        if (!fileId) return;
        await drive.files.update({ fileId, requestBody: { trashed: true } });
        fileIdCache.delete(relPath);
      },
      async finalize() {
        await saveDriveConfig({ ...cfg, driveFolderId: rootId });
      },
      close() { }
    };
    return adapter;
  }

  async function buildWebdavAdapter() {
    const cfg = await loadWebdavConfig();
    if (!cfg.serverUrl) throw new Error('No WebDAV server URL configured.');
    const { createClient } = require('webdav');
    const client = createClient(cfg.serverUrl, {
      username: cfg.username || '',
      password: cfg.password || '',
    });
    const remoteBase = (cfg.remotePath || '/classtools').replace(/\/+$/, '') || '/classtools';

    const adapter = {
      provider: 'webdav',
      targetLabel: cfg.serverUrl,
      userDir: path.join(getWritableRootDir(), 'user'),
      subfolders: cfg.subfolders,
      folderMap: REMOTE_SYNC_FOLDERS,
      loadManifest: loadWebdavManifest,
      saveManifest: saveWebdavManifest,
      async listRemote() {
        const map = new Map();
        async function walkWebdav(remoteDir, prefix) {
          let items = [];
          try {
            items = await client.getDirectoryContents(remoteDir, { details: false });
          } catch (e) {
            if (String(e.message).includes('404') || String(e.message).includes('Not Found')) return;
            throw e;
          }
          for (const item of items) {
            const name = item.basename || path.basename(item.filename);
            if (name === 'cmt-manifest.json' || name.endsWith('.tmp') || BAK_RE.test(name)) continue;
            const rel = prefix ? `${prefix}/${name}` : name;
            const fullRemote = remoteDir.replace(/\/+$/, '') + '/' + name;
            if (item.type === 'directory') {
              await walkWebdav(fullRemote, rel);
            } else {
              const mtimeMs = item.lastmod ? new Date(item.lastmod).getTime() : 0;
              const remoteToken = item.etag || item.lastmod || String(item.size || 0);
              map.set(rel, { remoteToken, size: Number(item.size) || 0, mtimeMs });
            }
          }
        }
        await walkWebdav(remoteBase, '');
        return map;
      },
      async uploadFile(relPath, localPath) {
        const remoteDest = `${remoteBase}/${relPath}`.replace(/\/+/g, '/');
        const remoteDir = remoteDest.substring(0, remoteDest.lastIndexOf('/')) || '/';
        await webdavEnsureDir(client, remoteDir);
        await webdavBakRemote(client, remoteDest);
        const content = await fs.readFile(localPath);
        await client.putFileContents(remoteDest, content, { overwrite: true });
        let remoteToken = null;
        try {
          const stat = await client.stat(remoteDest);
          if (stat) remoteToken = stat.etag || stat.lastmod || null;
        } catch { }
        const st = await fs.stat(localPath);
        return { remoteToken: remoteToken || (await hashFile(localPath)), size: st.size, mtimeMs: st.mtimeMs };
      },
      async downloadFile(relPath, destPath) {
        const remoteDest = `${remoteBase}/${relPath}`.replace(/\/+/g, '/');
        const content = await client.getFileContents(remoteDest);
        await fs.writeFile(destPath, Buffer.isBuffer(content) ? content : Buffer.from(content));
      },
      async deleteRemoteFile(relPath) {
        const remoteDest = `${remoteBase}/${relPath}`.replace(/\/+/g, '/');
        try {
          await client.deleteFile(remoteDest);
        } catch (e) {
          if (!String(e.message).includes('404') && !String(e.message).includes('Not Found')) throw e;
        }
      },
      close() { }
    };
    return adapter;
  }

  async function buildAdapter(provider) {
    if (provider === 'ftp') return buildFtpAdapter();
    if (provider === 'drive') return buildDriveAdapter();
    if (provider === 'webdav') return buildWebdavAdapter();
    throw new Error(`Unsupported cloud provider: ${provider}`);
  }

  async function runCloudSync(provider) {
    if (_running[provider]) {
      return { ok: false, error: `${provider} sync already in progress.` };
    }
    _running[provider] = true;
    let adapter = null;
    try {
      adapter = await buildAdapter(provider);
      const res = await runBidirectionalCloudSync(
        { fs, path, os, hashFile, bakIfExists, appendSyncLog, onDataChanged: _broadcastDataChanged },
        adapter
      );
      _pendingCloudSync = res.pendingState || null;
      const { pendingState: _drop, ...publicRes } = res;
      return publicRes;
    } catch (err) {
      return { ok: false, error: String(err && err.message ? err.message : err) };
    } finally {
      if (adapter && typeof adapter.close === 'function') adapter.close();
      _running[provider] = false;
    }
  }

  async function readCloudSyncPair(relativePath) {
    if (!_pendingCloudSync) {
      return { ok: false, error: 'No pending cloud sync conflict session.' };
    }
    const relPath = String(relativePath || '').replace(/\\/g, '/').replace(/^\/+/, '');
    if (!relPath || relPath.split('/').some(seg => seg === '..' || seg === '.')) {
      return { ok: false, error: 'Invalid path.' };
    }
    const localPath = path.resolve(path.join(_pendingCloudSync.userDir, relPath));
    const stagedPath = path.resolve(path.join(_pendingCloudSync.stagingDir, relPath));
    if (!localPath.startsWith(path.resolve(_pendingCloudSync.userDir) + path.sep)) {
      return { ok: false, error: 'Path is outside data root.' };
    }
    if (!stagedPath.startsWith(path.resolve(_pendingCloudSync.stagingDir) + path.sep)) {
      return { ok: false, error: 'Path is outside staging root.' };
    }
    try {
      const pair = await readSyncPair({ fs, path, crypto }, localPath, stagedPath);
      return { ...pair, relativePath: relPath };
    } catch (err) {
      return { ok: false, error: String(err && err.message ? err.message : err) };
    }
  }

  async function applyCloudSyncChoices(decisions = []) {
    if (!_pendingCloudSync) {
      return { ok: false, error: 'No pending cloud sync conflict session.' };
    }
    const pending = _pendingCloudSync;
    let adapter = null;
    try {
      adapter = await buildAdapter(pending.provider);
      const res = await resolveCloudSyncConflicts(
        { fs, path, hashFile, bakIfExists, appendSyncLog, onDataChanged: _broadcastDataChanged },
        pending,
        adapter,
        decisions
      );
      _pendingCloudSync = null;
      return res;
    } catch (err) {
      return { ok: false, error: String(err && err.message ? err.message : err) };
    } finally {
      if (adapter && typeof adapter.close === 'function') adapter.close();
    }
  }

  return {
    runCloudSync,
    readCloudSyncPair,
    applyCloudSyncChoices,
  };
}

module.exports = { createCloudSyncCoordinator };
