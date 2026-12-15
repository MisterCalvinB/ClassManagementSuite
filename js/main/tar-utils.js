// Pure Node .tar.gz archive extraction utilities
'use strict';

const fs = require('fs/promises');
const path = require('path');
const zlib = require('zlib');
const { normalizeZipEntryPath } = require('./zip-utils');

function _readCString(buf, start, length) {
  const slice = buf.subarray(start, start + length);
  const zeroIdx = slice.indexOf(0);
  const end = zeroIdx === -1 ? slice.length : zeroIdx;
  return slice.subarray(0, end).toString('utf8');
}

function _parseTarNumber(buf, start, length) {
  const slice = buf.subarray(start, start + length);
  if (slice.length > 0 && (slice[0] & 0x80) !== 0) {
    let val = BigInt(slice[0] & 0x7f);
    for (let i = 1; i < slice.length; i++) {
      val = (val << 8n) | BigInt(slice[i]);
    }
    return Number(val);
  }
  const str = _readCString(buf, start, length).trim();
  if (!str) return 0;
  const parsed = parseInt(str, 8);
  return Number.isFinite(parsed) ? parsed : 0;
}

function _parsePaxRecords(buf) {
  const out = {};
  const text = buf.toString('utf8');
  let pos = 0;
  while (pos < text.length) {
    const spaceIdx = text.indexOf(' ', pos);
    if (spaceIdx === -1) break;
    const recLen = parseInt(text.slice(pos, spaceIdx), 10);
    if (!Number.isFinite(recLen) || recLen <= 0) break;
    const recEnd = pos + recLen;
    const record = text.slice(spaceIdx + 1, recEnd).replace(/\n$/, '');
    const eqIdx = record.indexOf('=');
    if (eqIdx > 0) {
      out[record.slice(0, eqIdx)] = record.slice(eqIdx + 1);
    }
    pos = recEnd;
  }
  return out;
}

function _gunzipBuffer(gzBuffer) {
  return new Promise((resolve, reject) => {
    zlib.gunzip(gzBuffer, (err, res) => {
      if (err) reject(err);
      else resolve(res);
    });
  });
}

function _isInsideDir(rootDir, targetPath) {
  const resolvedRoot = path.resolve(rootDir);
  const resolvedTarget = path.resolve(targetPath);
  return resolvedTarget === resolvedRoot || resolvedTarget.startsWith(resolvedRoot + path.sep);
}

/**
 * Extracts a .tar.gz archive into destDir using pure Node.js (no external tar binary).
 * Supports USTAR, PAX extended headers, GNU long names/links, and falls back to
 * copying link targets when the filesystem does not support POSIX symlinks/hardlinks.
 */
async function extractTarGz(archivePath, destDir) {
  const gzBuffer = await fs.readFile(archivePath);
  const tarBuffer = await _gunzipBuffer(gzBuffer);
  await fs.mkdir(destDir, { recursive: true });

  let offset = 0;
  let paxNext = null;
  let gnuLongName = null;
  let gnuLongLink = null;
  let loopCount = 0;

  const symlinks = [];
  const hardlinks = [];

  while (offset + 512 <= tarBuffer.length) {
    const header = tarBuffer.subarray(offset, offset + 512);
    offset += 512;

    let isZeroBlock = true;
    for (let i = 0; i < 512; i++) {
      if (header[i] !== 0) {
        isZeroBlock = false;
        break;
      }
    }
    if (isZeroBlock) break;

    const rawName = _readCString(header, 0, 100);
    const mode = _parseTarNumber(header, 100, 8);
    let size = _parseTarNumber(header, 124, 12);
    const typeByte = header[156];
    const typeFlag = typeByte === 0 ? '0' : String.fromCharCode(typeByte);
    const rawLink = _readCString(header, 157, 100);
    const prefix = _readCString(header, 345, 155);

    if (paxNext && paxNext.size !== undefined) {
      const paxSize = Number(paxNext.size);
      if (Number.isFinite(paxSize) && paxSize >= 0) size = paxSize;
    }

    const dataStart = offset;
    const dataEnd = Math.min(tarBuffer.length, dataStart + size);
    const paddedSize = Math.ceil(size / 512) * 512;
    offset = Math.min(tarBuffer.length, dataStart + paddedSize);

    if (typeFlag === 'x') {
      paxNext = _parsePaxRecords(tarBuffer.subarray(dataStart, dataEnd));
      continue;
    }
    if (typeFlag === 'g') {
      continue;
    }
    if (typeFlag === 'L') {
      gnuLongName = tarBuffer.subarray(dataStart, dataEnd).toString('utf8').replace(/\0+$/, '');
      continue;
    }
    if (typeFlag === 'K') {
      gnuLongLink = tarBuffer.subarray(dataStart, dataEnd).toString('utf8').replace(/\0+$/, '');
      continue;
    }

    const entryName = (paxNext && paxNext.path)
      || gnuLongName
      || (prefix ? `${prefix}/${rawName}` : rawName);
    const linkName = (paxNext && paxNext.linkpath) || gnuLongLink || rawLink;

    paxNext = null;
    gnuLongName = null;
    gnuLongLink = null;

    const cleanRel = normalizeZipEntryPath(entryName);
    if (!cleanRel) continue;

    const outPath = path.join(destDir, cleanRel);
    if (!_isInsideDir(destDir, outPath)) continue;

    if (typeFlag === '5') {
      await fs.mkdir(outPath, { recursive: true });
    } else if (typeFlag === '0') {
      await fs.mkdir(path.dirname(outPath), { recursive: true });
      await fs.writeFile(outPath, tarBuffer.subarray(dataStart, dataEnd));
      if (process.platform !== 'win32') {
        const fileMode = (mode & 0o777) || 0o755;
        await fs.chmod(outPath, fileMode).catch(() => {});
      }
    } else if (typeFlag === '2' && linkName) {
      symlinks.push({ outPath, linkName, mode });
    } else if (typeFlag === '1' && linkName) {
      hardlinks.push({ outPath, linkName, mode });
    }

    loopCount++;
    if (loopCount % 20 === 0) {
      await new Promise((r) => setImmediate(r));
    }
  }

  const symlinkMap = new Map();
  for (const sym of symlinks) {
    symlinkMap.set(path.resolve(sym.outPath), sym.linkName);
  }

  const resolveSymlinkTarget = (startPath) => {
    let current = path.resolve(startPath);
    for (let hop = 0; hop < 10; hop++) {
      const targetRel = symlinkMap.get(current);
      if (!targetRel) break;
      const next = path.resolve(path.dirname(current), targetRel);
      if (!_isInsideDir(destDir, next)) return null;
      current = next;
    }
    return current;
  };

  for (const hl of hardlinks) {
    const cleanTarget = normalizeZipEntryPath(hl.linkName);
    if (!cleanTarget) continue;
    const targetPath = path.join(destDir, cleanTarget);
    if (!_isInsideDir(destDir, targetPath)) continue;
    await fs.mkdir(path.dirname(hl.outPath), { recursive: true });
    try {
      await fs.rm(hl.outPath, { force: true }).catch(() => {});
      await fs.link(targetPath, hl.outPath);
    } catch (_) {
      await fs.copyFile(targetPath, hl.outPath).catch(() => {});
      if (process.platform !== 'win32') {
        await fs.chmod(hl.outPath, (hl.mode & 0o777) || 0o755).catch(() => {});
      }
    }
  }

  for (const sym of symlinks) {
    await fs.mkdir(path.dirname(sym.outPath), { recursive: true });
    const resolvedTarget = resolveSymlinkTarget(sym.outPath);
    let linked = false;
    if (process.platform !== 'win32') {
      try {
        await fs.rm(sym.outPath, { force: true }).catch(() => {});
        await fs.symlink(sym.linkName, sym.outPath);
        linked = true;
      } catch (_) {
        linked = false;
      }
    }
    if (!linked && resolvedTarget && _isInsideDir(destDir, resolvedTarget)) {
      await fs.copyFile(resolvedTarget, sym.outPath).catch(() => {});
      if (process.platform !== 'win32') {
        await fs.chmod(sym.outPath, (sym.mode & 0o777) || 0o755).catch(() => {});
      }
    }
  }
}

module.exports = {
  extractTarGz
};
