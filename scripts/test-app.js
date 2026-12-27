'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function walkFiles(dir, ext) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, ext));
    } else if (entry.name.endsWith(ext)) {
      results.push(full);
    }
  }
  return results;
}

test('JS syntax check: root Electron files and all js/**/*.js parse cleanly', () => {
  const targets = [
    path.join(ROOT, 'electron-main.js'),
    path.join(ROOT, 'electron-preload.js'),
    path.join(ROOT, 'electron-bridge.js'),
    ...walkFiles(path.join(ROOT, 'js'), '.js')
  ];
  assert.ok(targets.length > 50, 'Expected at least 50 JS files to check');
  for (const file of targets) {
    const code = fs.readFileSync(file, 'utf8');
    assert.doesNotThrow(
      () => new vm.Script(code, { filename: file }),
      `Syntax error in ${path.relative(ROOT, file)}`
    );
  }
});

test('i18n 4-language parity: fr, de, it have zero missing keys vs en', () => {
  const i18n = require(path.join(ROOT, 'js', 'shared', 'i18n.js'));
  const S = i18n.STRINGS;
  assert.ok(S && S.en && S.fr && S.de && S.it, 'All 4 language dictionaries must load');
  const enKeys = Object.keys(S.en);
  assert.ok(enKeys.length > 9000, 'Expected >9000 English i18n keys');
  for (const lang of ['fr', 'de', 'it']) {
    const missing = enKeys.filter((k) => !(k in S[lang]));
    assert.equal(missing.length, 0, `${lang} is missing ${missing.length} keys (first: ${missing.slice(0, 5).join(', ')})`);
  }
});

test('i18n placeholder parity & runtime formatting (t / tFmt)', () => {
  const i18n = require(path.join(ROOT, 'js', 'shared', 'i18n.js'));
  const S = i18n.STRINGS;
  const extractVars = (str) => {
    const matches = String(str).match(/\{[a-zA-Z0-9_]+\}/g) || [];
    return [...new Set(matches)].sort();
  };

  for (const key of Object.keys(S.en)) {
    const enVars = extractVars(S.en[key]);
    if (enVars.length === 0) continue;
    for (const lang of ['fr', 'de', 'it']) {
      const langVars = extractVars(S[lang][key]);
      for (const v of enVars) {
        if (v === '{plural}' || v === '{s}') continue; // Grammatical plural suffixes vary by language
        assert.ok(
          langVars.includes(v),
          `Key "${key}" in ${lang} is missing placeholder ${v} (en has ${enVars.join(',')}, ${lang} has ${langVars.join(',')})`
        );
      }
    }
  }

  assert.equal(i18n.t('__nonexistent_key__', 'Fallback'), 'Fallback');
  assert.equal(
    i18n.tFmt('lcShowingCount', { count: 5, total: 20 }),
    i18n.t('lcShowingCount').replace('{count}', '5').replace('{total}', '20')
  );
});

test('i18n withExportLang temporarily overrides t, tFmt, getLang, and getLocale then restores', async () => {
  const i18n = require(path.join(ROOT, 'js', 'shared', 'i18n.js'));
  const origLang = i18n.getUiLang();
  const res = await i18n.withExportLang('de', async (resolved) => {
    assert.equal(resolved, 'de');
    assert.equal(i18n.getLang(), 'de');
    assert.equal(i18n.getLocale(), 'de-DE');
    assert.equal(i18n.t('exportLangLabel'), i18n.STRINGS.de.exportLangLabel);
    assert.equal(i18n.getUiLang(), origLang);
    return 'ok';
  });
  assert.equal(res, 'ok');
  assert.equal(i18n.getLang(), origLang);

  await assert.rejects(async () => {
    await i18n.withExportLang('it', async () => {
      assert.equal(i18n.getLang(), 'it');
      throw new Error('boom');
    });
  }, /boom/);
  assert.equal(i18n.getLang(), origLang);
});

test('HTML security: launcher.html and all pages/*.html include Content-Security-Policy (and unsafe-eval when needed)', () => {
  const htmlFiles = [
    path.join(ROOT, 'launcher.html'),
    ...walkFiles(path.join(ROOT, 'pages'), '.html')
  ];
  for (const file of htmlFiles) {
    const content = fs.readFileSync(file, 'utf8');
    const cspMatch = content.match(/<meta[^>]*Content-Security-Policy[^>]*content="([^"]+)"/i);
    assert.ok(cspMatch, `Missing Content-Security-Policy in ${path.relative(ROOT, file)}`);
    if (!cspMatch[1].includes('unsafe-eval')) {
      const srcs = [...content.matchAll(/<script[^>]+src="([^"]+)"/gi)].map((m) => m[1]);
      for (const src of srcs) {
        const resolved = path.normalize(path.join(path.dirname(file), src));
        if (fs.existsSync(resolved) && !resolved.includes(`${path.sep}modules${path.sep}`)) {
          const js = fs.readFileSync(resolved, 'utf8');
          assert.equal(
            /new Function|\beval\s*\(/.test(js),
            false,
            `${path.relative(ROOT, file)} loads ${src} (uses eval/new Function) without 'unsafe-eval' in CSP`
          );
        }
      }
    }
  }
});

test('package.json: node script targets exist on disk', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  for (const [name, cmd] of Object.entries(pkg.scripts || {})) {
    const m = cmd.match(/^node\s+(?:--test\s+)?([^\s]+\.js)\b/);
    if (m) {
      const target = path.join(ROOT, m[1]);
      assert.ok(fs.existsSync(target), `Script "${name}" targets missing file: ${m[1]}`);
    }
  }
});

test('Main IPC modules export registration functions and contain no emojis', () => {
  const mediaAi = require(path.join(ROOT, 'js', 'main', 'ipc-media-ai.js'));
  const ttsIpc = require(path.join(ROOT, 'js', 'main', 'ipc-tts.js'));
  const docExport = require(path.join(ROOT, 'js', 'main', 'ipc-doc-export.js'));
  const archives = require(path.join(ROOT, 'js', 'main', 'ipc-archives.js'));
  const backupBoard = require(path.join(ROOT, 'js', 'main', 'ipc-backup-board.js'));
  const printIpc = require(path.join(ROOT, 'js', 'main', 'ipc-print.js'));
  const remoteQuiz = require(path.join(ROOT, 'js', 'main', 'ipc-remote-quiz.js'));
  const cloudSync = require(path.join(ROOT, 'js', 'main', 'ipc-cloud-sync.js'));
  const zipUtils = require(path.join(ROOT, 'js', 'main', 'zip-utils.js'));
  const fileOps = require(path.join(ROOT, 'js', 'main', 'ipc-file-ops.js'));
  const plannerReminders = require(path.join(ROOT, 'js', 'main', 'ipc-planner-reminders.js'));
  const systemDict = require(path.join(ROOT, 'js', 'main', 'ipc-system-dict.js'));
  const presentation = require(path.join(ROOT, 'js', 'main', 'ipc-presentation.js'));
  const backupSync = require(path.join(ROOT, 'js', 'main', 'ipc-backup-sync.js'));
  assert.equal(typeof mediaAi.registerMediaAiIpc, 'function');
  assert.equal(typeof ttsIpc.registerTtsIpc, 'function');
  assert.equal(typeof docExport.registerDocExportIpc, 'function');
  assert.equal(typeof archives.registerArchiveIpc, 'function');
  assert.equal(typeof backupBoard.registerBackupBoardIpc, 'function');
  assert.equal(typeof printIpc.registerPrintIpc, 'function');
  assert.equal(typeof remoteQuiz.registerRemoteQuizIpc, 'function');
  assert.equal(typeof cloudSync.registerCloudSyncIpc, 'function');
  assert.equal(typeof zipUtils.buildZip, 'function');
  assert.equal(typeof fileOps.registerFileOpsIpc, 'function');
  assert.equal(typeof plannerReminders.registerPlannerRemindersIpc, 'function');
  assert.equal(typeof systemDict.registerSystemDictIpc, 'function');
  assert.equal(typeof presentation.registerPresentationIpc, 'function');
  assert.equal(typeof backupSync.registerBackupSyncIpc, 'function');

  const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
  const cleanFiles = [
    ...walkFiles(path.join(ROOT, 'js', 'main'), '.js'),
    ...walkFiles(path.join(ROOT, 'scripts'), '.js')
  ];
  for (const file of cleanFiles) {
    const content = fs.readFileSync(file, 'utf8');
    assert.equal(emojiRe.test(content), false, `Disallowed Unicode emoji/symbol in ${path.relative(ROOT, file)}`);
  }

  // Verify no js/main/*.js module uses an Electron/Node global without declaring/destructuring it
  const mainBuiltins = [
    'app', 'BrowserWindow', 'clipboard', 'desktopCapturer', 'dialog',
    'ipcMain', 'screen', 'shell', 'fs', 'fsSync', 'path', 'zlib',
    'os', 'http', 'https', 'crypto', 'spawn', 'ROOT_DIR', 'PAGE_FILES'
  ];
  for (const file of walkFiles(path.join(ROOT, 'js', 'main'), '.js')) {
    const content = fs.readFileSync(file, 'utf8');
    const fnIdx = content.indexOf('function ');
    const header = content.slice(0, fnIdx !== -1 ? fnIdx + 800 : 800);
    for (const g of mainBuiltins) {
      if (new RegExp(`\\b${g}\\.`).test(content)) {
        assert.ok(
          new RegExp(`\\b${g}\\b`).test(header),
          `${path.relative(ROOT, file)} accesses ${g}.* without declaring/destructuring ${g} in its header`
        );
      }
    }
  }

  // Deep cross-audit: verify no js/main/*.js references an electron-main.js top-level symbol without receiving/declaring it
  const mainSrc = fs.readFileSync(path.join(ROOT, 'electron-main.js'), 'utf8');
  const mainDefs = new Set();
  for (const m of mainSrc.matchAll(/^(?:async\s+)?function\s+([a-zA-Z_$][a-zA-Z0-9_$]*)/gm)) mainDefs.add(m[1]);
  for (const m of mainSrc.matchAll(/^(?:const|let|var)\s+([a-zA-Z_$][a-zA-Z0-9_$]*)/gm)) mainDefs.add(m[1]);

  for (const file of walkFiles(path.join(ROOT, 'js', 'main'), '.js')) {
    const content = fs.readFileSync(file, 'utf8');
    const fnIdx = content.indexOf('function ');
    const header = content.slice(0, fnIdx !== -1 ? fnIdx + 1200 : 1200);
    const innerDefs = new Set();
    for (const m of content.matchAll(/(?:async\s+)?function\s+([a-zA-Z_$][a-zA-Z0-9_$]*)/g)) innerDefs.add(m[1]);
    for (const m of content.matchAll(/(?:const|let|var)\s+([a-zA-Z_$][a-zA-Z0-9_$]*)/g)) innerDefs.add(m[1]);

    const fileLines = content.split(/\r?\n/);
    for (const def of mainDefs) {
      if (innerDefs.has(def) || def === 'https') continue;
      if (new RegExp(`\\b${def}\\b`).test(content) && !new RegExp(`\\b${def}\\b`).test(header)) {
        const realUse = fileLines.some((l) => !l.trim().startsWith('//') && new RegExp(`(?<![.\\w$:-])${def}(?![\\w$:-])`).test(l));
        assert.equal(
          realUse,
          false,
          `${path.relative(ROOT, file)} references electron-main.js symbol "${def}" without receiving/declaring it`
        );
      }
    }
  }
});

test('ImportUtils pure helpers: UUIDs, header normalization, and autoDetectMapping', () => {
  const code = fs.readFileSync(path.join(ROOT, 'js', 'shared', 'import-utils.js'), 'utf8');
  const ctx = { window: {} };
  vm.runInNewContext(code, ctx);
  const ImportUtils = ctx.window.ImportUtils;
  assert.ok(ImportUtils, 'ImportUtils should attach to window');

  assert.match(ImportUtils.generateStudentUuid(), /^st-[0-9a-f]{8}$/);
  assert.match(ImportUtils.generateGroupUuid(), /^ge-[0-9a-f]{8}$/);
  assert.equal(ImportUtils.normalizeHeader('  First_Name! '), 'first name');

  const mapping = ImportUtils.autoDetectMapping(
    ['Email Address', 'Nom', 'Prénom'],
    [
      { key: 'firstName', autoMatch: ['first name', 'prénom'] },
      { key: 'lastName', autoMatch: ['last name', 'nom'] },
      { key: 'email', autoMatch: ['email', 'email address'] }
    ]
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(mapping)),
    { firstName: 2, lastName: 1, email: 0 }
  );

  const mappedRows = ImportUtils.applyMapping(
    [['alice@school.org', 'Dupont', 'Alice']],
    ['Email', 'Nom', 'Prénom'],
    { firstName: 2, lastName: 1, email: 0, group: { type: 'manual', value: '3A' } },
    [
      { key: 'firstName' },
      { key: 'lastName' },
      { key: 'email' },
      { key: 'group' }
    ]
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(mappedRows)),
    [{ firstName: 'Alice', lastName: 'Dupont', email: 'alice@school.org', group: '3A' }]
  );
});

test('zip-utils: crc32, DOS timestamp round-trip, and buildZip output structure', async () => {
  const { crc32, msToDosDateTime, dosDateTimeToMs, buildZip } = require(path.join(ROOT, 'js', 'main', 'zip-utils.js'));

  assert.equal(crc32(Buffer.from('123456789')), 0xcbf43926);

  const sampleMs = new Date(2026, 4, 15, 14, 30, 10).getTime();
  const { dosTime, dosDate } = msToDosDateTime(sampleMs);
  const roundTripMs = dosDateTimeToMs(dosTime, dosDate);
  assert.equal(Math.abs(roundTripMs - sampleMs) <= 2000, true);

  const zipBuf = await buildZip([
    { name: 'hello.txt', data: Buffer.from('Hello Class Management Tools!'), mtimeMs: sampleMs }
  ]);
  assert.ok(Buffer.isBuffer(zipBuf));
  assert.equal(zipBuf.readUInt32LE(0), 0x04034b50);
  assert.ok(zipBuf.includes(Buffer.from('hello.txt')));
  assert.ok(zipBuf.includes(Buffer.from([0x50, 0x4b, 0x05, 0x06])));
});

test('tar-utils: extractTarGz extracts files, resolves chained symlinks, and blocks traversal', async () => {
  const os = require('os');
  const zlib = require('zlib');
  const { extractTarGz } = require(path.join(ROOT, 'js', 'main', 'tar-utils.js'));

  const makeTarHeader = (name, size, typeFlag = '0', linkName = '', mode = 0o755) => {
    const h = Buffer.alloc(512, 0);
    h.write(name, 0, Math.min(name.length, 100), 'utf8');
    h.write(mode.toString(8).padStart(7, '0') + '\0', 100, 8, 'ascii');
    h.write('0000000\0', 108, 8, 'ascii');
    h.write('0000000\0', 116, 8, 'ascii');
    h.write(size.toString(8).padStart(11, '0') + '\0', 124, 12, 'ascii');
    h.write('00000000000\0', 136, 12, 'ascii');
    h.fill(0x20, 148, 156);
    h.write(typeFlag, 156, 1, 'ascii');
    if (linkName) h.write(linkName, 157, Math.min(linkName.length, 100), 'utf8');
    h.write('ustar\0', 257, 6, 'ascii');
    h.write('00', 263, 2, 'ascii');
    let sum = 0;
    for (let i = 0; i < 512; i++) sum += h[i];
    h.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'ascii');
    return h;
  };

  const makeTarEntry = (name, contentBuf, typeFlag = '0', linkName = '') => {
    const hdr = makeTarHeader(name, contentBuf.length, typeFlag, linkName);
    const padLen = (512 - (contentBuf.length % 512)) % 512;
    return Buffer.concat([hdr, contentBuf, Buffer.alloc(padLen, 0)]);
  };

  const tarChunks = [
    makeTarEntry('llama-test/', Buffer.alloc(0), '5'),
    makeTarEntry('llama-test/llama-server', Buffer.from('BIN_SERVER')),
    makeTarEntry('llama-test/libllama.so.1.1.1', Buffer.from('SHARED_LIB')),
    makeTarEntry('llama-test/libllama.so.1', Buffer.alloc(0), '2', 'libllama.so.1.1.1'),
    makeTarEntry('llama-test/libllama.so', Buffer.alloc(0), '2', 'libllama.so.1'),
    makeTarEntry('../evil.txt', Buffer.from('NOPE')),
    Buffer.alloc(1024, 0)
  ];
  const gzBuf = zlib.gzipSync(Buffer.concat(tarChunks));

  const tmpBase = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'cmt-tar-test-'));
  try {
    const archivePath = path.join(tmpBase, 'test.tar.gz');
    const extractDir = path.join(tmpBase, 'out');
    await fs.promises.writeFile(archivePath, gzBuf);
    await extractTarGz(archivePath, extractDir);

    assert.equal(await fs.promises.readFile(path.join(extractDir, 'llama-test', 'llama-server'), 'utf8'), 'BIN_SERVER');
    assert.equal(await fs.promises.readFile(path.join(extractDir, 'llama-test', 'libllama.so'), 'utf8'), 'SHARED_LIB');
    assert.equal(fs.existsSync(path.join(tmpBase, 'evil.txt')), false);
  } finally {
    await fs.promises.rm(tmpBase, { recursive: true, force: true });
  }
});

test('backup-worker: zip, targz, and folder backups run off the main thread and produce valid output', async () => {
  const os = require('os');
  const zlib = require('zlib');
  const { runBackupWorker } = require(path.join(ROOT, 'js', 'main', 'backup-worker-client.js'));

  const tmpBase = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'cmt-backup-test-'));
  try {
    const srcDir = path.join(tmpBase, 'user');
    await fs.promises.mkdir(path.join(srcDir, 'nested'), { recursive: true });
    await fs.promises.mkdir(path.join(srcDir, 'tools', 'ffmpeg'), { recursive: true });
    await fs.promises.mkdir(path.join(srcDir, 'models', 'slm', 'qwen'), { recursive: true });
    await fs.promises.mkdir(path.join(srcDir, 'models', 'whisper', 'tiny'), { recursive: true });
    await fs.promises.writeFile(path.join(srcDir, 'a.txt'), 'Alpha backup content '.repeat(100), 'utf8');
    await fs.promises.writeFile(path.join(srcDir, 'nested', 'b.json'), JSON.stringify({ ok: true }), 'utf8');
    await fs.promises.writeFile(path.join(srcDir, 'tools', 'ffmpeg', 'ffmpeg.exe'), 'FAKE_FFMPEG', 'utf8');
    await fs.promises.writeFile(path.join(srcDir, 'models', 'slm', 'qwen', 'model.onnx'), 'FAKE_SLM', 'utf8');
    await fs.promises.writeFile(path.join(srcDir, 'models', 'whisper', 'tiny', 'model.onnx'), 'FAKE_WHISPER', 'utf8');

    const zipOut = path.join(tmpBase, 'out', 'backup.zip');
    const zipRes = await runBackupWorker({
      op: 'zip',
      sourceDir: srcDir,
      destFile: zipOut,
      rootPrefix: 'user',
      includeMeta: true
    });
    assert.equal(zipRes.ok, true);
    assert.equal(zipRes.copied, 2);
    assert.equal(zipRes.count, 3);
    const zipBytes = await fs.promises.readFile(zipOut);
    assert.equal(zipBytes.readUInt32LE(0), 0x04034b50);
    assert.ok(zipBytes.includes(Buffer.from('user/a.txt')));
    assert.ok(zipBytes.includes(Buffer.from('user/nested/b.json')));
    assert.ok(zipBytes.includes(Buffer.from('__backup_meta__.json')));
    assert.equal(zipBytes.includes(Buffer.from('ffmpeg.exe')), false);
    assert.equal(zipBytes.includes(Buffer.from('model.onnx')), false);
    assert.ok(zipBytes.includes(Buffer.from([0x50, 0x4b, 0x05, 0x06])));

    const tgzOut = path.join(tmpBase, 'out', 'backup.tar.gz');
    const tgzRes = await runBackupWorker({
      op: 'targz',
      sourceDir: srcDir,
      destFile: tgzOut,
      rootPrefix: 'user'
    });
    assert.equal(tgzRes.ok, true);
    assert.equal(tgzRes.copied, 2);
    const tgzBytes = await fs.promises.readFile(tgzOut);
    const tarBytes = zlib.gunzipSync(tgzBytes);
    assert.ok(tarBytes.includes(Buffer.from('user/a.txt')));
    assert.ok(tarBytes.includes(Buffer.from('user/nested/b.json')));
    assert.equal(tarBytes.includes(Buffer.from('ffmpeg.exe')), false);
    assert.equal(tarBytes.includes(Buffer.from('model.onnx')), false);

    const folderOut = path.join(tmpBase, 'out', 'folder', 'user');
    const folderRes = await runBackupWorker({
      op: 'folder',
      sourceDir: srcDir,
      destDir: folderOut,
      excludeRedownloadable: true
    });
    assert.equal(folderRes.ok, true);
    assert.equal(folderRes.copied, 2);
    assert.equal(
      await fs.promises.readFile(path.join(folderOut, 'nested', 'b.json'), 'utf8'),
      JSON.stringify({ ok: true })
    );
    assert.equal(fs.existsSync(path.join(folderOut, 'tools', 'ffmpeg', 'ffmpeg.exe')), false);
    assert.equal(fs.existsSync(path.join(folderOut, 'models', 'slm', 'qwen', 'model.onnx')), false);

    const cstzOut = path.join(tmpBase, 'out', 'board.cstz');
    const cstzRes = await runBackupWorker({
      op: 'zip-entries',
      destFile: cstzOut,
      entries: [
        { name: 'manifest.json', data: JSON.stringify({ version: 1 }), store: true },
        { name: 'media/pics/img.bin', data: 'data:image/png;base64,AQIDBA==', encoding: 'base64', store: true },
        { name: 'board.json', data: JSON.stringify({ nodes: [] }), compressionMethod: 8 }
      ]
    });
    assert.equal(cstzRes.ok, true);
    assert.equal(cstzRes.count, 3);
    assert.ok(cstzRes.size > 0);
    const cstzBytes = await fs.promises.readFile(cstzOut);
    assert.equal(cstzBytes.readUInt32LE(0), 0x04034b50);
    assert.ok(cstzBytes.includes(Buffer.from('manifest.json')));
    assert.ok(cstzBytes.includes(Buffer.from('media/pics/img.bin')));
    assert.ok(cstzBytes.includes(Buffer.from('board.json')));
  } finally {
    await fs.promises.rm(tmpBase, { recursive: true, force: true });
  }
});

test('DomSync helpers: setText, setClass, setAttr, and patchListByKey preserve DOM node identity', () => {
  const DomSync = require(path.join(ROOT, 'js', 'shared', 'dom-sync.js'));

  const makeEl = (tag) => {
    const classes = new Set();
    const attrs = new Map();
    const el = {
      tagName: tag,
      _text: '',
      get textContent() { return this._text; },
      set textContent(v) { this._text = String(v); },
      dataset: {},
      children: [],
      classList: {
        contains: (c) => classes.has(c),
        toggle: (c, force) => {
          if (force === undefined) force = !classes.has(c);
          if (force) classes.add(c); else classes.delete(c);
        }
      },
      hasAttribute: (k) => attrs.has(k),
      getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
      setAttribute: (k, v) => attrs.set(k, String(v)),
      removeAttribute: (k) => attrs.delete(k),
      appendChild: (c) => { el.children.push(c); return c; },
      removeChild: (c) => {
        const idx = el.children.indexOf(c);
        if (idx !== -1) el.children.splice(idx, 1);
        return c;
      },
      insertBefore: (node, ref) => {
        const oldIdx = el.children.indexOf(node);
        if (oldIdx !== -1) el.children.splice(oldIdx, 1);
        if (!ref) {
          el.children.push(node);
        } else {
          const refIdx = el.children.indexOf(ref);
          el.children.splice(refIdx === -1 ? el.children.length : refIdx, 0, node);
        }
        return node;
      }
    };
    return el;
  };

  const container = makeEl('div');
  const firstItems = [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }];
  DomSync.patchListByKey(
    container,
    firstItems,
    (x) => x.id,
    () => makeEl('span'),
    (node, x) => DomSync.setText(node, x.label)
  );
  assert.equal(container.children.length, 2);
  const nodeA = container.children[0];
  const nodeB = container.children[1];
  assert.equal(nodeA.textContent, 'Alpha');

  // Reorder + update + insert 'c' -> nodeA and nodeB must be the exact same object references
  const secondItems = [{ id: 'b', label: 'Beta-2' }, { id: 'c', label: 'Gamma' }, { id: 'a', label: 'Alpha' }];
  DomSync.patchListByKey(
    container,
    secondItems,
    (x) => x.id,
    () => makeEl('span'),
    (node, x) => DomSync.setText(node, x.label)
  );
  assert.equal(container.children.length, 3);
  assert.strictEqual(container.children[0], nodeB);
  assert.strictEqual(container.children[2], nodeA);
  assert.equal(nodeB.textContent, 'Beta-2');
  assert.equal(container.children[1].textContent, 'Gamma');
  assert.equal(DomSync.setText(nodeA, 'Alpha'), false);
  assert.equal(DomSync.setAttr(nodeA, 'data-test', '1'), true);
  assert.equal(DomSync.setAttr(nodeA, 'data-test', '1'), false);
  DomSync.setClass(nodeA, 'active', true);
  assert.equal(nodeA.classList.contains('active'), true);

  // Windowing math checks
  const emptyWin = DomSync.computeWindowRange(0, 0, 500, 40, 5);
  assert.deepEqual(emptyWin, { start: 0, end: 0, topHeight: 0, bottomHeight: 0 });

  const midWin = DomSync.computeWindowRange(200, 2000, 400, 40, 5);
  // firstVisible = 50, visibleCount = 10 -> start = 45, end = 65
  assert.equal(midWin.start, 45);
  assert.equal(midWin.end, 65);
  assert.equal(midWin.topHeight, 45 * 40);
  assert.equal(midWin.bottomHeight, (200 - 65) * 40);
});

test('StateStore: createStore, batch, computed, bindElements, readForm, and writeForm', () => {
  const StateStore = require(path.join(ROOT, 'js', 'shared', 'state-store.js'));

  const store = StateStore.createStore({ score: 10, weight: 2, label: 'Quiz' });
  let hits = 0;
  let lastKeys = [];
  const unsub = store.subscribe('score', (_s, keys) => {
    hits++;
    lastKeys = keys;
  });

  let computeRuns = 0;
  const weighted = store.computed(['score', 'weight'], (s) => {
    computeRuns++;
    return s.score * s.weight;
  });

  assert.equal(weighted.get(), 20);
  assert.equal(weighted.get(), 20);
  assert.equal(computeRuns, 1);

  assert.equal(store.set('score', 10), false);
  assert.equal(hits, 0);

  assert.equal(store.set('score', 15), true);
  assert.equal(hits, 1);
  assert.deepEqual(lastKeys, ['score']);
  assert.equal(weighted.get(), 30);
  assert.equal(computeRuns, 2);

  store.batch(() => {
    store.set('score', 20);
    store.set('weight', 3);
  });
  assert.equal(hits, 2);
  assert.equal(weighted.get(), 60);

  unsub();
  store.set('score', 25);
  assert.equal(hits, 2);

  // bindElements
  const bindNodes = [
    { getAttribute: (n) => (n === 'data-bind' ? 'avg' : null), textContent: '' },
    { getAttribute: (n) => (n === 'data-bind' ? 'count' : null), textContent: '3' }
  ];
  const mockRoot = { querySelectorAll: () => bindNodes };
  const changedCount = StateStore.bindElements(mockRoot, { avg: 5.5, count: 3 }, {
    formatters: { avg: (v) => v.toFixed(1) }
  });
  assert.equal(changedCount, 1);
  assert.equal(bindNodes[0].textContent, '5.5');

  // readForm & writeForm
  const controls = [
    { getAttribute: (n) => (n === 'name' ? 'title' : n === 'type' ? 'text' : null), value: '' },
    { getAttribute: (n) => (n === 'name' ? 'duration' : n === 'type' ? 'number' : null), value: '' },
    { getAttribute: (n) => (n === 'name' ? 'sen' : n === 'type' ? 'checkbox' : null), checked: false }
  ];
  const mockForm = { querySelectorAll: () => controls };
  const written = StateStore.writeForm(mockForm, { title: 'Oral 1', duration: 15, sen: true });
  assert.equal(written, 3);
  assert.deepEqual(StateStore.readForm(mockForm), { title: 'Oral 1', duration: 15, sen: true });
});

test('WordbankSchema: abbreviation expansion, compaction, round-trip, and safeguards', () => {
  const WS = require(path.join(ROOT, 'js', 'shared', 'wordbank-schema.js'));

  // 1. Expansion from abbreviated keys
  const expanded = WS.normalizeWordbankRecord({
    w: '  resilient ',
    lang: 'en',
    en: 'resilient',
    fr: 'résilient',
    de: 'belastbar',
    it: 'resiliente',
    ipa: '/rɪˈzɪliənt/',
    pos: 'adjective',
    lvl: 'B2',
    thm: 'character',
    def: 'Able to recover quickly.',
    ex: 'She is very resilient.',
    ety: 'From Latin resilire.',
    syn: 'tough, adaptable',
    ant: ['fragile'],
    frm: ['resilience'],
    hyper: ['trait'],
    hypo: ['hardy'],
    kw: ['mindset'],
    pic: 'resilient.png',
    customCol: 'keep-me'
  });
  assert.equal(expanded.word, 'resilient');
  assert.equal(expanded.sourceLanguage, 'en');
  assert.equal(expanded.english, 'resilient');
  assert.equal(expanded.french, 'résilient');
  assert.equal(expanded.german, 'belastbar');
  assert.equal(expanded.italian, 'resiliente');
  assert.equal(expanded.ipa, 'rɪˈzɪliənt');
  assert.equal(expanded.partOfSpeech, 'adjective');
  assert.equal(expanded.level, 'B2');
  assert.equal(expanded.theme, 'character');
  assert.equal(expanded.definition, 'Able to recover quickly.');
  assert.equal(expanded.exampleSentence, 'She is very resilient.');
  assert.equal(expanded.etymology, 'From Latin resilire.');
  assert.deepEqual(expanded.synonyms, ['tough', 'adaptable']);
  assert.deepEqual(expanded.antonyms, ['fragile']);
  assert.deepEqual(expanded.otherForms, ['resilience']);
  assert.deepEqual(expanded.hypernym, ['trait']);
  assert.deepEqual(expanded.hyponym, ['hardy']);
  assert.deepEqual(expanded.keywords, ['mindset']);
  assert.equal(expanded.picture, 'resilient.png');
  assert.equal(expanded.customCol, 'keep-me');
  assert.equal('def' in expanded, false);
  assert.equal('ant' in expanded, false);

  // 2. Safeguard: canonical key wins when non-empty, alias fills when canonical is empty
  const conflict = WS.normalizeWordbankRecord({
    word: 'fast',
    definition: 'Moving quickly',
    def: 'Stale alias',
    antonyms: [],
    ant: ['slow']
  });
  assert.equal(conflict.definition, 'Moving quickly');
  assert.deepEqual(conflict.antonyms, ['slow']);
  assert.equal('def' in conflict, false);
  assert.equal('ant' in conflict, false);

  // 3. Safeguard: compaction omits empty fields and transient UI keys, preserves _custom and unknown fields
  const compacted = WS.compactWordbankRecord({
    word: 'fast',
    definition: 'Moving quickly',
    synonyms: ['quick', ''],
    antonyms: [],
    etymology: '',
    _fi: 0,
    _ri: 2,
    _fKey: 'fast',
    _custom: true,
    customCol: 'keep-me'
  });
  assert.equal(compacted.w, 'fast');
  assert.equal(compacted.def, 'Moving quickly');
  assert.deepEqual(compacted.syn, ['quick']);
  assert.equal('ant' in compacted, false);
  assert.equal('ety' in compacted, false);
  assert.equal('_fi' in compacted, false);
  assert.equal('_fKey' in compacted, false);
  assert.equal(compacted._custom, true);
  assert.equal(compacted.customCol, 'keep-me');

  // 4. Lossless round-trip
  const roundTripped = WS.normalizeWordbankRecord(compacted);
  assert.equal(roundTripped.word, 'fast');
  assert.equal(roundTripped.definition, 'Moving quickly');
  assert.deepEqual(roundTripped.synonyms, ['quick']);
  assert.equal(roundTripped._custom, true);
  assert.equal(roundTripped.customCol, 'keep-me');

  // 5. Safeguard: malformed inputs & prototype pollution keys
  assert.equal(WS.normalizeWordbankRecord(null), null);
  assert.equal(WS.compactWordbankRecord('bad'), 'bad');
  const protoRaw = JSON.parse('{"w":"safe","__proto__":{"polluted":true}}');
  const protoClean = WS.normalizeWordbankRecord(protoRaw);
  assert.equal(protoClean.word, 'safe');
  assert.equal(({}).polluted, undefined);
});

test('DocumentWordbankFilters & Extractor: common-word tiers, inflection fold/filter, rules, and frequency range', async () => {
  require(path.join(ROOT, 'js', 'shared', 'document-wordbank-filters.js'));
  require(path.join(ROOT, 'js', 'shared', 'document-wordbank-extractor.js'));
  const Filters = globalThis.DocumentWordbankFilters;
  const Extractor = globalThis.DocumentWordbankExtractor;

  assert.ok(Filters && Extractor);
  assert.equal(Filters.getCommonWordSet('en', 'common').has('went'), true);
  assert.equal(Filters.normalizeInflection('books', 'en'), 'book');
  const matcher = Filters.compileExcludeRules('*ing, /^un/');
  assert.equal(matcher.match('running'), true);
  assert.equal(matcher.match('unhappy'), true);
  assert.equal(matcher.match('galaxy'), false);

  const sample = 'Walk walks walked walking. Book books. She went quickly and was making galaxies.';

  // 1. Fold inflections
  const folded = Extractor.analyzeTextToWordbank(sample, {
    sourceLanguage: 'en',
    commonWordTier: 'common',
    inflectionMode: 'fold',
    excludeRules: '*ly',
    includeExample: false
  });
  const walkEntry = folded.entries.find((e) => e.word === 'walk');
  const bookEntry = folded.entries.find((e) => e.word === 'book');
  assert.ok(walkEntry, 'walk should exist after folding');
  assert.equal(walkEntry.occurrences, 4);
  assert.ok(bookEntry, 'book should exist after folding');
  assert.equal(bookEntry.occurrences, 2);
  assert.equal(folded.entries.some((e) => e.word === 'went' || e.word === 'making' || e.word === 'quickly'), false);

  // 2. Filter inflections
  const filteredInf = Extractor.analyzeTextToWordbank(sample, {
    sourceLanguage: 'en',
    commonWordTier: 'basic',
    inflectionMode: 'filter',
    includeExample: false
  });
  assert.equal(filteredInf.entries.some((e) => e.word === 'walk'), true);
  assert.equal(filteredInf.entries.some((e) => e.word === 'walks' || e.word === 'walked' || e.word === 'walking'), false);

  // 3. Max occurrences & existing wordbank exclusion
  const ranged = Extractor.analyzeTextToWordbank('alpha alpha alpha beta beta gamma', {
    sourceLanguage: 'en',
    maxOccurrences: 2,
    excludeExistingWordsSet: new Set(['gamma']),
    includeExample: false
  });
  assert.deepEqual(ranged.entries.map((e) => e.word), ['beta']);

  // 4. Starts with / Ends with affix filters
  const affixFiltered = Extractor.analyzeTextToWordbank('unhappy rebuild running walked galaxy', {
    sourceLanguage: 'en',
    excludeStartsWith: 'un, re',
    excludeEndsWith: 'ing, ed',
    includeExample: false
  });
  assert.deepEqual(affixFiltered.entries.map((e) => e.word), ['galaxy']);

  // 5. Passage selection (passageStart / passageEnd)
  const bookSample = 'Preface intro words. Chapter 1: The brave fox jumped. Chapter 2: Epilogue extra words.';
  const passageOnly = Extractor.analyzeTextToWordbank(bookSample, {
    sourceLanguage: 'en',
    passageStart: 'chapter 1',
    passageEnd: 'jumped.',
    includeExample: false
  });
  const passageWords = passageOnly.entries.map((e) => e.word);
  assert.equal(passageWords.includes('brave'), true);
  assert.equal(passageWords.includes('fox'), true);
  assert.equal(passageWords.includes('preface'), false);
  assert.equal(passageWords.includes('epilogue'), false);
  assert.equal(passageOnly.passageInfo.startFound, true);
  assert.equal(passageOnly.passageInfo.endFound, true);

  const missingStart = Extractor.analyzeTextToWordbank(bookSample, {
    sourceLanguage: 'en',
    passageStart: 'Chapter 99',
    includeExample: false
  });
  assert.equal(missingStart.entries.length, 0);
  assert.equal(missingStart.passageInfo.startFound, false);

  // 6. Inflection folding preserves exampleSentence from inflected forms
  const foldedEx = Extractor.analyzeTextToWordbank('She wrote a letter yesterday. They walked home slowly. Walk now.', {
    sourceLanguage: 'en',
    inflectionMode: 'fold',
    includeExample: true,
    maxExamples: 2,
    commonWordTier: 'none'
  });
  const writeEntry = foldedEx.entries.find((e) => e.word === 'write');
  assert.ok(writeEntry, 'Expected irregular "wrote" to fold to "write"');
  assert.ok(writeEntry.exampleSentence, 'Expected folded lemma to preserve exampleSentence from inflected form');
  const walkExEntry = foldedEx.entries.find((e) => e.word === 'walk');
  assert.ok(walkExEntry && Array.isArray(walkExEntry.exampleSentence) && walkExEntry.exampleSentence.length === 2, 'Expected folded "walk" to merge exampleSentences from "walked" and "Walk"');

  // 7. Inflection folding must not mangle adjectives/nouns like "wholehearted" into "wholehearte"
  const noMangle = Extractor.analyzeTextToWordbank('She gave wholehearted support amid the chaos.', {
    sourceLanguage: 'en',
    inflectionMode: 'fold',
    includeExample: true,
    commonWordTier: 'none'
  });
  const whEntry = noMangle.entries.find((e) => e.word === 'wholehearted');
  assert.ok(whEntry, 'Expected "wholehearted" to remain intact without becoming "wholehearte"');
  assert.equal(noMangle.entries.some((e) => e.word === 'wholehearte'), false);
  assert.ok(noMangle.entries.find((e) => e.word === 'chaos'), 'Expected "chaos" to remain intact');

  // 8. DocumentWordbankAi.checkWordsSpelling filters out self-suggestions & valid-word false positives
  const prevSlm = globalThis.SlmService;
  try {
    globalThis.SlmService = {
      generateJson: async () => ({
        ok: true,
        data: {
          issues: [
            { word: 'bridge', reason: 'valid word', suggestions: ['bridge'] },
            { word: 'walk', reason: 'correct', suggestions: ['walk.'] },
            { word: 'wholehearte', reason: 'truncated stem', suggestions: ['wholehearte', 'wholehearted'] }
          ]
        }
      })
    };
    require(path.join(ROOT, 'js', 'shared', 'document-wordbank-ai.js'));
    const spellRes = await globalThis.DocumentWordbankAi.checkWordsSpelling(
      [{ word: 'bridge' }, { word: 'walk' }, { word: 'wholehearte' }],
      { sourceLanguage: 'en' }
    );
    assert.equal(spellRes.ok, true);
    assert.equal(spellRes.flaggedCount, 1);
    assert.equal(Boolean(spellRes.issuesByWord.bridge), false);
    assert.equal(Boolean(spellRes.issuesByWord.walk), false);
    assert.deepEqual(spellRes.issuesByWord.wholehearte.suggestions, ['wholehearted']);
  } finally {
    globalThis.SlmService = prevSlm;
  }
});

test('DistantReading modules: integrate DocumentWordbankFilters for themes, collocations, and compare', async () => {
  require(path.join(ROOT, 'js', 'shared', 'document-wordbank-filters.js'));
  const Themes = require(path.join(ROOT, 'js', 'board', 'distant-reading-themes.js'));
  const Collocations = require(path.join(ROOT, 'js', 'board', 'distant-reading-collocations.js'));
  const Compare = require(path.join(ROOT, 'js', 'board', 'distant-reading-compare.js'));

  const text = 'She went making galaxies quickly. Galaxies galaxies stars. Stars stars went making.';
  const kp = await Themes.extractKeyphrases(text, {
    lang: 'en',
    commonWordTier: 'common',
    inflectionMode: 'fold',
    excludeRules: '*ly',
    maxItems: 10
  });
  const terms = kp.keywords.map((k) => k.term);
  assert.equal(terms.includes('went'), false);
  assert.equal(terms.includes('making'), false);
  assert.equal(terms.includes('quickly'), false);
  assert.equal(terms.includes('star'), true);

  const col = await Collocations.extractCollocations(
    'bright stars shine, bright stars shine, bright stars shine, went making, went making, went making',
    { lang: 'en', commonWordTier: 'common', minFreq: 2 }
  );
  assert.equal(col.bigrams.some((b) => b.phrase === 'went making'), false);
  assert.equal(col.bigrams.some((b) => b.phrase === 'bright stars'), true);

  const cmp = Compare.computeDistinctiveAndOverlap(
    'galaxies galaxies galaxies went went went',
    'nebulae nebulae nebulae making making making',
    10,
    { lang: 'en', commonWordTier: 'common', inflectionMode: 'fold' }
  );
  assert.equal(cmp.distinctiveA.some((d) => d.term === 'went'), false);
  assert.equal(cmp.distinctiveB.some((d) => d.term === 'making'), false);
  assert.equal(cmp.distinctiveA.some((d) => d.term === 'galaxy' || d.term === 'galaxies'), true);

  // Verify inflectionMode: 'filter' and maxPercentage in Collocations & Compare
  const colFiltered = await Collocations.extractCollocations(
    'star shining, star shining, star shining, stars shining, stars shining, stars shining',
    { lang: 'en', commonWordTier: 'none', inflectionMode: 'filter', minFreq: 2 }
  );
  assert.equal(colFiltered.bigrams.some((b) => b.phrase.startsWith('stars ')), false);

  const colMaxPct = await Collocations.extractCollocations(
    'bright stars shine, bright stars shine, bright stars shine, silver moon glow, silver moon glow',
    { lang: 'en', commonWordTier: 'none', maxPercentage: 18, minFreq: 2 }
  );
  assert.equal(colMaxPct.bigrams.some((b) => b.phrase.includes('bright')), false);
  assert.equal(colMaxPct.bigrams.some((b) => b.phrase.includes('silver')), true);

  const cmpMaxPct = Compare.computeDistinctiveAndOverlap(
    'nebula nebula nebula nebula nebula nebula nebula nebula nebula nebula rare rare rare',
    'quasar quasar quasar',
    10,
    { lang: 'en', commonWordTier: 'none', maxPercentage: 30 }
  );
  assert.equal(cmpMaxPct.distinctiveA.some((d) => d.term === 'nebula'), false);
  assert.equal(cmpMaxPct.distinctiveA.some((d) => d.term === 'rare'), true);

  // Verify Passage Explorer (direct mention + implicit theme + co-occurrence)
  const passageRes = Themes.findWordAndThemePassages(
    'The king wore his golden crown in the hall. Later, the monarch ruled the empire with absolute power. A cold wind blew.',
    'crown',
    { lang: 'en', contextMode: 'sentence' }
  );
  assert.equal(passageRes.matchedThemes.some((t) => t.id === 'power_politics'), true);
  assert.equal(passageRes.passages.some((p) => p.matchType === 'direct' && /crown/i.test(p.text)), true);
  assert.equal(passageRes.passages.some((p) => p.matchType === 'theme' && /monarch|empire|power/i.test(p.text)), true);
});

test('SessionTags and PtTagRules: normalization, single-match multipliers, and exam inclusion overrides', () => {
  const SessionTags = require('../js/shared/session-tags.js');
  const PtTagRules = require('../js/participation-tracker/pt-tag-rules.js');

  assert.deepEqual(SessionTags.normalizeTags([' Lab ', 'lab', 'Quiz'], true), ['exam', 'Lab', 'Quiz']);
  assert.deepEqual(SessionTags.normalizeTags(['exam', 'Lab'], false), ['Lab']);
  assert.equal(SessionTags.hasExamTag(['Quiz', 'EXAM']), true);

  const rules = PtTagRules.normalizeTagRules([
    { tag: 'lab', posMultiplier: 2, negMultiplier: 0.5, includeInStats: true },
    { tag: 'oral', posMultiplier: 3, negMultiplier: 2, includeInStats: true },
    { tag: 'exam', posMultiplier: 1, negMultiplier: 1, includeInStats: true }
  ]);

  // Single matching rule: first matching rule ('lab') wins over 'oral'
  const sessionLabOral = { id: '2026-12-03T09:00:00', tags: ['oral', 'lab'] };
  const eff = PtTagRules.resolveSessionTagEffects(sessionLabOral, 'g1', rules);
  assert.equal(eff.matchedRule.tag, 'lab');
  assert.equal(eff.posMultiplier, 2);
  assert.equal(eff.negMultiplier, 0.5);
  assert.equal(eff.includeInStats, true);

  // Weighted student metrics preserve raw counts while weighting net
  const wm = PtTagRules.getWeightedStudentSessionMetrics(sessionLabOral, { pluses: 3, minuses: 2, teamPluses: 0, teamMinuses: 0, badges: [] }, 'g1', rules);
  assert.equal(wm.raw.pluses, 3);
  assert.equal(wm.raw.minuses, 2);
  assert.equal(wm.weighted.pluses, 6);
  assert.equal(wm.weighted.minuses, 1);
  assert.equal(wm.weighted.net, 5);

  // Exam session excluded by default, included when explicit rule overrides includeInStats
  const examSession = { id: '2026-12-03T10:00:00', isExam: true, tags: ['exam'] };
  assert.equal(PtTagRules.isSessionIncludedInStats(examSession, 'g1', []), false);
  assert.equal(PtTagRules.isSessionIncludedInStats(examSession, 'g1', rules), true);
});

test('CssCascadeInspector pure helpers: recursive @media parsing, specificity, and cascade override resolution', () => {
  const CssCascadeInspector = require(path.join(ROOT, 'js', 'shared', 'css-cascade-inspector.js'));

  const css = [
    '.card { color: #333; padding: 8px; }',
    '@media (min-width: 600px) {',
    '  .card > p.lead { color: #111 !important; font-size: 16px; }',
    '}'
  ].join('\n');

  const parsed = CssCascadeInspector.parseCssRulesRecursive(css);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].selector, '.card');
  assert.equal(parsed[0].atRule, '');
  assert.equal(parsed[0].startLine, 1);
  assert.equal(parsed[1].selector, '.card > p.lead');
  assert.equal(parsed[1].atRule, '@media (min-width: 600px)');
  assert.equal(parsed[1].startLine, 3);

  assert.deepEqual(CssCascadeInspector.computeSpecificity('#main .card:hover'), [1, 2, 0]);
  assert.deepEqual(CssCascadeInspector.computeSpecificity('p::before'), [0, 0, 2]);
  assert.deepEqual(CssCascadeInspector.computeSpecificity(':where(.ignored) p'), [0, 0, 1]);

  const direct = [
    {
      origin: 'base',
      specificity: [0, 1, 0],
      order: 1,
      declarations: [
        { prop: 'color', value: 'red', important: false, overridden: false },
        { prop: 'margin', value: '4px', important: true, overridden: false }
      ]
    },
    {
      origin: 'custom',
      specificity: [0, 1, 0],
      order: 2,
      declarations: [
        { prop: 'color', value: 'blue', important: false, overridden: false },
        { prop: 'margin', value: '10px', important: false, overridden: false }
      ]
    }
  ];
  const inherited = [
    {
      origin: 'custom',
      ancestorDistance: 1,
      specificity: [0, 1, 0],
      order: 3,
      declarations: [
        { prop: 'color', value: 'green', important: false, overridden: false },
        { prop: 'font-size', value: '14px', important: false, overridden: false }
      ]
    },
    {
      origin: 'custom',
      ancestorDistance: 2,
      specificity: [0, 0, 1],
      order: 4,
      declarations: [
        { prop: 'font-size', value: '18px', important: false, overridden: false }
      ]
    }
  ];
  CssCascadeInspector.markOverriddenDeclarations(direct, inherited);
  assert.equal(direct[0].declarations[0].overridden, true);
  assert.equal(direct[0].declarations[1].overridden, false);
  assert.equal(direct[1].declarations[0].overridden, false);
  assert.equal(direct[1].declarations[1].overridden, true);
  assert.equal(inherited[0].declarations[0].overridden, true);
  assert.equal(inherited[0].declarations[1].overridden, false);
  assert.equal(inherited[1].declarations[0].overridden, true);
});

test('CustomBankUtils preserves per-source snapshots without cross-list leakage', () => {
  const src = fs.readFileSync(path.join(ROOT, 'modules', 'custom-bank-utils.js'), 'utf8');
  const sandbox = {
    window: {},
    console,
    Array,
    Object,
    String,
    Set,
    Map,
    JSON
  };
  sandbox.window = sandbox;
  sandbox.window.vocabBank = [
    {
      word: 'happy',
      synonyms: ['joyful', 'ecstatic'],
      antonyms: ['sad', 'miserable'],
      definition: 'worddb def',
      _source: 'worddb'
    }
  ];
  vm.runInNewContext(src, sandbox, { filename: 'modules/custom-bank-utils.js' });

  sandbox.CustomBankUtils.mergeItemsIntoLiveBank('words', [
    {
      word: 'happy',
      synonyms: ['glad'],
      definition: 'unit3 def'
    },
    {
      word: 'brisk',
      synonyms: ['quick'],
      definition: 'unit3 brisk'
    }
  ], { sourceId: 'unit-3', customFile: 'unit-3.js' });

  sandbox.CustomBankUtils.mergeItemsIntoLiveBank('words', [
    {
      word: 'happy',
      synonyms: ['cheerful'],
      antonyms: ['gloomy'],
      definition: 'unit5 def'
    }
  ], { sourceId: 'unit-5', customFile: 'unit-5.js' });

  const happy = JSON.parse(JSON.stringify(sandbox.window.vocabBank.find(w => w.word === 'happy')));
  assert.ok(happy);
  assert.deepEqual(happy._sources, ['worddb', 'unit-3', 'unit-5']);
  assert.ok(happy._bySource);
  assert.deepEqual(happy._bySource['worddb'].synonyms, ['joyful', 'ecstatic']);
  assert.deepEqual(happy._bySource['worddb'].antonyms, ['sad', 'miserable']);
  assert.deepEqual(happy._bySource['unit-3'].synonyms, ['glad']);
  assert.equal(happy._bySource['unit-3'].antonyms, undefined);
  assert.equal(happy._bySource['unit-3'].definition, 'unit3 def');
  assert.deepEqual(happy._bySource['unit-5'].synonyms, ['cheerful']);
  assert.deepEqual(happy._bySource['unit-5'].antonyms, ['gloomy']);

  const stripped = sandbox.CustomBankUtils.stripMeta(happy);
  assert.equal(stripped._bySource, undefined);
  assert.equal(stripped._sources, undefined);
});

require('./test-data-integrity.js');
require('./test-ipc-server.js');

test('SlmService.resolveSystemPrompt: per-tool override falls back to global default', () => {
  const slmCode = fs.readFileSync(path.join(ROOT, 'js', 'shared', 'slm-service.js'), 'utf8');
  const sandbox = {
    window: {},
    console,
    setTimeout,
    clearTimeout,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} }
  };
  sandbox.window = sandbox;
  vm.runInNewContext(slmCode, sandbox);

  const cfg = {
    systemPrompt: 'Global default prompt.',
    toolOverrides: {
      board: { systemPrompt: 'Board override prompt.' },
      'document-editor': { systemPrompt: '' }
    }
  };
  assert.equal(sandbox.SlmService.resolveSystemPrompt('board', cfg), 'Board override prompt.');
  assert.equal(sandbox.SlmService.resolveSystemPrompt('document-editor', cfg), 'Global default prompt.');
  assert.equal(sandbox.SlmService.resolveSystemPrompt('ai-studio', cfg), 'Global default prompt.');
});

test('Piper TTS host catalog & TtsService text utilities', () => {
  const piperHost = require(path.join(ROOT, 'js', 'main', 'piper-tts-host.js'));
  assert.ok(Array.isArray(piperHost.TTS_VOICE_CATALOG) && piperHost.TTS_VOICE_CATALOG.length >= 4);
  const langs = new Set(piperHost.TTS_VOICE_CATALOG.map(v => v.lang));
  assert.ok(langs.has('en') && langs.has('fr') && langs.has('de') && langs.has('it'));

  const ttsCode = fs.readFileSync(path.join(ROOT, 'js', 'shared', 'tts-service.js'), 'utf8');
  const sandbox = {
    window: {},
    console,
    setTimeout,
    clearTimeout,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} }
  };
  sandbox.window = sandbox;
  vm.runInNewContext(ttsCode, sandbox);

  assert.equal(
    sandbox.TtsService.sanitizeText('# Title\n**Hello** [world](https://example.com) $x^2$!'),
    'Title\nHello world x^2!'
  );
  const lineItems = sandbox.TtsService.splitIntoChunkItems('Line one\nLine two\n\nParagraph two', 240);
  assert.equal(lineItems.length, 3);
  assert.ok(lineItems[0].pauseAfterMs > 0);
  assert.ok(lineItems[1].pauseAfterMs > lineItems[0].pauseAfterMs);
  assert.equal(lineItems[2].pauseAfterMs, 0);
  const chunks = sandbox.TtsService.splitIntoChunks('First sentence. Second sentence! Third sentence?', 25);
  assert.ok(chunks.length >= 2);
  assert.equal(sandbox.TtsService.detectLanguage('Bonjour, comment allez-vous ?'), 'fr');
  assert.equal(sandbox.TtsService.detectLanguage('Das ist ein schönes Haus.'), 'de');
  assert.equal(sandbox.TtsService.detectLanguage('Ciao, questa è una prova.'), 'it');
  assert.equal(sandbox.TtsService.detectLanguage('This is a non-linear model per student, not a roll of a die at a café.'), 'en');
});

test('TtsService.speak keeps using Piper when switching outputs mid-speech', async () => {
  const ttsCode = fs.readFileSync(path.join(ROOT, 'js', 'shared', 'tts-service.js'), 'utf8');
  let piperCalls = 0;
  let webSpeechCalls = 0;
  let abortedIds = [];
  const fakeWavB64 = Buffer.from('RIFF' + '\0'.repeat(48)).toString('base64');

  class FakeAudio {
    constructor() { this.paused = false; this.src = ''; }
    play() {
      if (this.onplay) this.onplay();
      return Promise.resolve();
    }
    pause() { this.paused = true; }
  }

  const sandbox = {
    window: {},
    console,
    setTimeout,
    clearTimeout,
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    Blob: class { constructor(parts, opts) { this.parts = parts; this.opts = opts; } },
    URL: { createObjectURL: () => 'blob:fake', revokeObjectURL: () => {} },
    Audio: FakeAudio,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    electronApi: {
      isElectron: true,
      ttsGetConfig: async () => ({ ok: true, config: { engine: 'auto', rate: 1.0, voicesByLang: { en: 'en_GB-alba-medium' } } }),
      ttsListModels: async () => ({ ok: true, hasEngine: true, models: [{ id: 'en_GB-alba-medium', lang: 'en', installed: true }] }),
      ttsSynthesize: async () => {
        piperCalls += 1;
        return { ok: true, wavBase64: fakeWavB64 };
      },
      ttsAbort: async (req) => {
        if (req && req.requestId) abortedIds.push(req.requestId);
        return { ok: true, aborted: true };
      }
    },
    SpeechSynthesisUtterance: function (t) { this.text = t; },
    speechSynthesis: {
      speaking: false,
      pending: false,
      paused: false,
      getVoices: () => [],
      cancel: () => {},
      speak: () => { webSpeechCalls += 1; }
    }
  };
  sandbox.window = sandbox;
  vm.runInNewContext(ttsCode, sandbox);

  // Start first output (will hang in FakeAudio playback since onended isn't fired yet)
  const p1 = sandbox.TtsService.speak('First output sentence.');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(piperCalls, 1);
  assert.equal(webSpeechCalls, 0);

  // Switch to a second output with words that previously triggered false language detection
  const p2 = sandbox.TtsService.speak('Second output with non-linear per-student café notes.');
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(piperCalls, 2);
  assert.equal(webSpeechCalls, 0);
  sandbox.TtsService.stop();
  await Promise.all([p1, p2]);
});

test('TtsService streaming speaks all queued lines sequentially even when speechSynthesis.speaking lags', async () => {
  const ttsCode = fs.readFileSync(path.join(ROOT, 'js', 'shared', 'tts-service.js'), 'utf8');
  const spoken = [];
  let cancelCount = 0;
  let activeUtter = null;
  const sandbox = {
    window: {},
    console,
    setTimeout,
    clearTimeout,
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    SpeechSynthesisUtterance: function (text) {
      this.text = text;
      this.lang = '';
      this.rate = 1;
      this.voice = null;
      this.onstart = null;
      this.onend = null;
      this.onerror = null;
    },
    speechSynthesis: {
      speaking: false,
      pending: false,
      paused: false,
      getVoices: () => [],
      cancel: () => {
        cancelCount += 1;
        if (activeUtter && typeof activeUtter.onerror === 'function') {
          const u = activeUtter;
          activeUtter = null;
          setTimeout(() => u.onerror({ error: 'canceled' }), 10);
        }
      },
      speak: (utter) => {
        activeUtter = utter;
        sandbox.speechSynthesis.speaking = true;
        setTimeout(() => {
          if (activeUtter !== utter) return;
          spoken.push(utter.text);
          if (typeof utter.onstart === 'function') utter.onstart();
          // Simulate Chromium/SAPI leaving `speaking = true` briefly when `onend` fires
          if (typeof utter.onend === 'function') utter.onend();
          setTimeout(() => {
            if (activeUtter === utter) {
              activeUtter = null;
              sandbox.speechSynthesis.speaking = false;
            }
          }, 15);
        }, 5);
      }
    }
  };
  sandbox.window = sandbox;
  vm.runInNewContext(ttsCode, sandbox);

  sandbox.TtsService.startStream();
  sandbox.TtsService.pushStreamText('First line.');
  sandbox.TtsService.pushStreamText('Second line.');
  sandbox.TtsService.pushStreamText('Third line.');
  sandbox.TtsService.pushStreamText('Fourth line.');
  await sandbox.TtsService.endStream();

  assert.deepEqual(spoken, ['First line.', 'Second line.', 'Third line.', 'Fourth line.']);
  assert.equal(cancelCount, 0);
});

test('LtAiGameSpecs: normalizers emit the exact schema each game reads, dedupe and sanitize filenames', () => {
  const S = require('../js/learning-tools/lt-ai-game-specs.js');
  const gap = S.normalizeItem('gap', { sentence: 'She ___ home.', answer: 'goes' }, 'A2');
  assert.equal(gap.sentence, 'She goes home.');
  assert.equal(gap.removedWord, 'goes');
  assert.equal(S.normalizeItem('gap', { sentence: 'No match here.', removedWord: 'xyz' }), null);
  const err = S.normalizeItem('error', { correct: 'He does.', incorrect: 'He do.' }, 'any');
  assert.equal(err.erroneous, 'He do.');
  const ord = S.normalizeItem('order', { title: 'T', sentences: ['a', 'b', 'c'] }, 'B1');
  assert.deepEqual([ord.part1, ord.part2, ord.part3, ord.part4], ['a', 'b', 'c', undefined]);
  assert.equal(S.normalizeItem('order', { title: 'T', sentences: ['only one'] }), null);
  assert.ok(/^ai-/.test(S.normalizeItem('dictation', { text: 'Hello.' }).id));
  assert.equal(S.resolveGame({ tab: 'banks', bankType: 'errors' }), 'error');
  assert.equal(S.sanitizeFilename('My Set! 1'), 'My-Set-1.js');
  assert.equal(S.sanitizeFilename('', 'ai-generated-gaps'), 'ai-generated-gaps.js');
  assert.deepEqual(S.dedupe('words', [{ word: 'A' }, { word: 'a' }, { word: 'b' }], [{ word: 'B' }]).map(w => w.word), ['A']);
});

test('MdbSchemaVerifier: parses .js/.json files, auto-detects type/app, validates tiered rules, and applies safe fixes', () => {
  const V = require('../js/manage-database/schema-verifier.js');

  // 1. Parse JS assignment & auto-detect wordbank
  const jsText = 'window.customVocabBank = [{"w":"apple","en":"apple","syn":"fruit"}];';
  const parsed = V.parseDatabaseFileContent(jsText, 'wordbanks');
  assert.equal(parsed.ok, true);
  assert.equal(parsed.varName, 'customVocabBank');
  assert.equal(parsed.records.length, 1);

  const detected = V.detectBestType(parsed.records, 'vocab.js', parsed.varName);
  assert.equal(detected[0].typeKey, 'wordbanks');
  assert.ok(detected[0].apps.includes('Learning Tools'));

  // 2. Verify legacy aliases & safe fixes
  const wbReport = V.verifyRecordsAgainstType(parsed.records, 'wordbanks', { varName: parsed.varName });
  assert.equal(wbReport.status, 'warnings');
  assert.ok(wbReport.fixableCount > 0);

  const fixRes = V.applySafeFixes(parsed.records, 'wordbanks');
  assert.ok(fixRes.fixedCount > 0);
  assert.equal(parsed.records[0].word, 'apple');
  assert.deepEqual(parsed.records[0].synonyms, ['fruit']);

  const wbAfter = V.verifyRecordsAgainstType(parsed.records, 'wordbanks', { varName: parsed.varName });
  assert.equal(wbAfter.status, 'valid');

  // 3. App-specific rule errors (criteria bounds + badge enum + hex color)
  const badCrit = V.verifyRecordsAgainstType([{ name: 'Speaking', minPoints: 10, maxPoints: 5 }], 'criteria');
  assert.equal(badCrit.status, 'invalid');
  assert.ok(badCrit.issues.some(i => i.code === 'criteria_bounds'));

  const badBadge = V.verifyRecordsAgainstType([{ label: 'Star', tone: 'invalid_tone' }], 'badgebanks');
  assert.equal(badBadge.status, 'invalid');
  assert.ok(badBadge.issues.some(i => i.code === 'invalid_enum'));

  const badChip = V.verifyRecordsAgainstType([{ type: 'Good', color: 'not-hex', items: ['Great'] }], 'chips');
  assert.equal(badChip.status, 'invalid');
  assert.ok(badChip.issues.some(i => i.code === 'invalid_hex_color'));

  // 4. Multi-type wordbank fields (array or string for translations/theme/pos)
  const arrTrans = V.verifyRecordsAgainstType([{ word: 'apple', french: ['pomme', 'fruit'], theme: ['food', 'nature'] }], 'wordbanks');
  assert.equal(arrTrans.status, 'valid');
});

test('MdbListMergeAnalyzer: detects exact dupes, complementary/conflicting fields, different senses, root overlaps, and builds merged output', () => {
  const Analyzer = require('../js/manage-database/list-merge-analyzer.js');

  const files = [
    {
      fi: 0,
      name: 'unit1.js',
      records: [
        { w: 'apple', fr: 'pomme', rt: 'pom', syn: ['pome'] },
        { w: 'bank', sns: 'financial', fr: 'banque', pos: 'noun' },
        { w: 'bright', fr: 'brillant', lvl: 'A2' },
        { w: 'act', rt: 'act', fr: 'agir' }
      ]
    },
    {
      fi: 1,
      name: 'unit2.js',
      records: [
        { w: 'apple', fr: 'pomme', rt: 'pom', syn: ['pome'] }, // exact dupe
        { w: 'bank', sns: 'river', fr: 'rive', pos: 'noun' }, // same word, different sense
        { w: 'bright', fr: 'lumineux', def: ['giving out light'] }, // same word+sense, conflict on fr + complementary def
        { w: 'action', rt: 'act', fr: 'action' }, // root overlap with 'act'
        { w: 'uniqueWord', fr: 'unique' }
      ]
    }
  ];

  const analysis = Analyzer.analyzeLists(files, 'wordbanks');
  assert.equal(analysis.stats.totalInputRecords, 9);
  assert.equal(analysis.stats.exactDupeGroups, 1);
  assert.equal(analysis.stats.exactDupeRecordsRemoved, 1);
  assert.equal(analysis.stats.sameWordSameSenseCount, 1);
  assert.equal(analysis.stats.conflictCount, 1);
  assert.equal(analysis.stats.sameWordDiffSenseCount, 1);
  assert.equal(analysis.stats.rootOverlapCount, 1);
  assert.equal(analysis.stats.uniqueCount, 3); // act, action, uniqueWord

  // Resolve conflict on 'bright' by picking 'lumineux'
  const brightGrp = analysis.sameWordSameSense[0];
  const resolutions = {
    [brightGrp.id]: {
      action: 'smart_merge',
      fieldOverrides: { french: 'lumineux' }
    }
  };

  const merged = Analyzer.buildMergedRecords(analysis, resolutions, 'wordbanks');
  // 1 apple + 2 bank senses + 1 bright + 1 act + 1 action + 1 uniqueWord = 7
  assert.equal(merged.length, 7);
  const brightRec = merged.find(r => r.w === 'bright');
  assert.ok(brightRec);
  assert.equal(brightRec.fr, 'lumineux');
  assert.equal(brightRec.lvl, 'A2');
  assert.deepEqual(brightRec.def, ['giving out light']);
  assert.equal(merged.filter(r => r.w === 'bank').length, 2);

  // AI prompt & parser smoke check
  const prompt = Analyzer.buildAiConflictPrompt([brightGrp], 'wordbanks');
  assert.ok(prompt.includes('bright'));
  const parsedAi = Analyzer.parseAiConflictResponse(
    JSON.stringify({ recommendations: [{ groupId: brightGrp.id, action: 'smart_merge', reason: 'Same meaning', resolvedFields: { french: 'lumineux' } }] })
  );
  assert.equal(parsedAi[brightGrp.id].action, 'smart_merge');
});

test('DeScheduleSort: parses schedules, computes timings, matches UUID-first, sorts chronologically', () => {
  const DeScheduleSort = require(path.join(ROOT, 'js', 'document-editor', 'de-schedule-sort.js'));

  const rawFile = '/* Schedule Maker */\nvar SCHEDULE_DATA = ' + JSON.stringify({
    title: 'Oral Exam B2',
    room: 'R101',
    date: '2026-06-12',
    startTime: '08:00',
    prepNormal: 10,
    prepSen: 20,
    examTime: 15,
    breakDuration: 15,
    multiMode: true,
    sessions: [
      {
        id: 's2',
        label: 'Day 2',
        date: '2026-06-13',
        startTime: '09:00',
        room: 'R202',
        items: [
          { type: 'student', uuid: 'st-3', name: 'CLARA ZOE', firstName: 'Clara', lastName: 'Zoe', sen: false },
          { type: 'break', duration: 15 },
          {
            type: 'group',
            label: 'Pair A',
            sen: false,
            members: ['DAVE LEE'],
            memberDetails: [{ uuid: 'st-4', name: 'DAVE LEE', firstName: 'Dave', lastName: 'Lee' }]
          }
        ]
      },
      {
        id: 's1',
        label: 'Day 1',
        date: '2026-06-12',
        startTime: '08:00',
        room: 'R101',
        items: [
          { type: 'student', uuid: 'st-1', name: 'ALICE DUPONT', firstName: 'Alice', lastName: 'Dupont', sen: true },
          { type: 'student', uuid: 'st-excl', name: 'SKIP ME', excluded: true },
          { type: 'student', uuid: '', name: 'ÉLODIE MARTIN', firstName: 'Élodie', lastName: 'Martin', sen: false }
        ]
      }
    ]
  }) + ';\n';

  const parsed = DeScheduleSort.parseScheduleFileContent(rawFile);
  assert.ok(parsed);
  assert.equal(parsed.title, 'Oral Exam B2');

  const entries = DeScheduleSort.computeScheduleEntries(parsed);
  assert.equal(entries.length, 4);
  // Day 1 Alice (SEN prep 20 -> exam 08:20-08:35), Day 1 Elodie (prep 08:20 -> exam 08:35-08:50), Day 2 Clara (09:10-09:25), Day 2 Dave (break 15 -> prep 09:40 -> exam 09:50-10:05)
  assert.equal(entries[0].index, 1);
  assert.equal(entries[0].uuid, 'st-1');
  assert.equal(entries[0].prepStartStr, '08:00');
  assert.equal(entries[0].examStartStr, '08:20');
  assert.equal(entries[0].examEndStr, '08:35');
  assert.equal(entries[1].index, 2);
  assert.equal(entries[1].examStartStr, '08:35');
  assert.equal(entries[2].index, 3);
  assert.equal(entries[2].date, '2026-06-13');
  assert.equal(entries[2].room, 'R202');
  assert.equal(entries[3].index, 4);
  assert.equal(entries[3].prepStartStr, '09:40');
  assert.equal(entries[3].examStartStr, '09:50');

  const inputStudents = [
    { id: 'st-unmatched-1', fullName: 'Zack First', _miniDbValues: { student_id: 'st-unmatched-1' } },
    { id: 'st-4', fullName: 'Dave Lee', _miniDbValues: { student_id: 'st-4' } },
    { id: 'legacy-row', fullName: 'Martin Elodie', _miniDbValues: { full_name: 'Martin Elodie' } }, // accent-insensitive reversed fallback
    { id: 'st-1', fullName: 'Different Display Name', _miniDbValues: { student_id: 'st-1' } }, // UUID-first overrides name!
    { id: 'st-unmatched-2', fullName: 'Yuki Second', _miniDbValues: { student_id: 'st-unmatched-2' } }
  ];

  const origOrderIds = inputStudents.map(s => s.id);
  const res = DeScheduleSort.applyScheduleToStudents(inputStudents, parsed);

  assert.equal(res.matchedCount, 3);
  assert.equal(res.unmatchedCount, 2);
  assert.equal(res.totalCount, 5);
  assert.deepEqual(inputStudents.map(s => s.id), origOrderIds); // input not mutated
  assert.deepEqual(res.students.map(s => s.id), ['st-1', 'legacy-row', 'st-4', 'st-unmatched-1', 'st-unmatched-2']);
  assert.equal(res.students[0]._scheduleValues.index, '1');
  assert.equal(res.students[0]._scheduleValues.room, 'R101');
  assert.equal(res.students[1]._scheduleValues.index, '2');
  assert.equal(res.students[2]._scheduleValues.index, '4');
  assert.equal(res.students[2]._scheduleValues.group, 'Pair A');
  assert.equal(res.students[3]._scheduleValues.index, '');
  assert.equal(res.students[4]._scheduleValues.index, '');
});

test('DeScheduleSort: merges multiple separate schedule files into one chronological index', () => {
  const DeScheduleSort = require(path.join(ROOT, 'js', 'document-editor', 'de-schedule-sort.js'));

  const schedClassA = {
    title: 'Class A Oral',
    date: '2026-06-15',
    startTime: '08:00',
    room: 'A1',
    prepNormal: 10,
    examTime: 15,
    items: [
      { type: 'student', uuid: 'st-a1', name: 'ANNA', firstName: 'Anna', lastName: 'A' },
      { type: 'student', uuid: 'st-a2', name: 'BEN', firstName: 'Ben', lastName: 'A' }
    ]
  };
  const schedClassB = {
    title: 'Class B Oral',
    date: '2026-06-14',
    startTime: '10:00',
    room: 'B2',
    prepNormal: 10,
    examTime: 15,
    items: [
      { type: 'student', uuid: 'st-b1', name: 'CARL', firstName: 'Carl', lastName: 'B' }
    ]
  };

  const students = [
    { id: 'st-a2', fullName: 'Ben A', _miniDbValues: { student_id: 'st-a2' } },
    { id: 'st-b1', fullName: 'Carl B', _miniDbValues: { student_id: 'st-b1' } },
    { id: 'st-a1', fullName: 'Anna A', _miniDbValues: { student_id: 'st-a1' } }
  ];

  const res = DeScheduleSort.applyScheduleToStudents(students, [schedClassA, schedClassB]);
  assert.equal(res.matchedCount, 3);
  assert.equal(res.unmatchedCount, 0);
  // Class B (2026-06-14) comes first (#1), then Class A (2026-06-15) Anna (#2), Ben (#3)
  assert.deepEqual(res.students.map(s => s.id), ['st-b1', 'st-a1', 'st-a2']);
  assert.equal(res.students[0]._scheduleValues.index, '1');
  assert.equal(res.students[0]._scheduleValues.title, 'Class B Oral');
  assert.equal(res.students[0]._scheduleValues.room, 'B2');
  assert.equal(res.students[1]._scheduleValues.index, '2');
  assert.equal(res.students[1]._scheduleValues.title, 'Class A Oral');
  assert.equal(res.students[2]._scheduleValues.index, '3');
});

test('OdtConverter: resolves LibreOffice automatic styles, nested lists, repeated table cells, and embedded images', async () => {
  const JSZip = require('jszip');
  const { odtBufferToMarkdown } = require(path.join(ROOT, 'js', 'main', 'odt-converter.js'));

  const zip = new JSZip();
  zip.file('mimetype', 'application/vnd.oasis.opendocument.text', { compression: 'STORE' });
  zip.folder('META-INF').file('manifest.xml', `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">
  <manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/>
  <manifest:file-entry manifest:full-path="Pictures/logo.png" manifest:media-type="image/png"/>
</manifest:manifest>`);
  const tinyPngB64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  zip.folder('Pictures').file('logo.png', tinyPngB64, { base64: true });
  zip.file('meta.xml', `<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <office:meta><dc:title>LO Sample</dc:title></office:meta>
</office:document-meta>`);
  zip.file('styles.xml', `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0">
  <office:styles>
    <style:default-style style:family="paragraph">
      <style:text-properties style:font-name="Liberation Serif" fo:font-size="12pt"/>
    </style:default-style>
  </office:styles>
  <office:automatic-styles>
    <style:page-layout style:name="PM1">
      <style:page-layout-properties fo:page-width="297mm" fo:page-height="210mm" fo:margin-top="2cm" fo:margin-right="2cm" fo:margin-bottom="2cm" fo:margin-left="2cm"/>
    </style:page-layout>
  </office:automatic-styles>
  <office:master-styles>
    <style:master-page style:name="Standard" style:page-layout-name="PM1"><style:footer><text:p><text:page-number/></text:p></style:footer></style:master-page>
  </office:master-styles>
</office:document-styles>`);
  zip.file('content.xml', `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink">
  <office:automatic-styles>
    <style:style style:name="T1" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style>
    <style:style style:name="T2" style:family="text"><style:text-properties fo:font-style="italic"/></style:style>
    <style:style style:name="T3" style:family="text"><style:text-properties style:text-underline-style="solid"/></style:style>
    <style:style style:name="P1" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:text-align="center"/></style:style>
    <text:list-style style:name="L1">
      <text:list-level-style-number text:level="1" style:num-format="1"/>
      <text:list-level-style-bullet text:level="2" text:bullet-char="•"/>
    </text:list-style>
  </office:automatic-styles>
  <office:body>
    <office:text>
      <text:h text:outline-level="1">Main Title</text:h>
      <text:p>Hello <text:span text:style-name="T1">bold</text:span>, <text:span text:style-name="T2">italic</text:span>, <text:span text:style-name="T3">under</text:span>, and <text:s text:c="2"/>spaced<text:tab/>tab.</text:p>
      <text:p text:style-name="P1">Centered text</text:p>
      <text:p><draw:frame draw:name="Logo"><draw:image xlink:href="Pictures/logo.png"/></draw:frame></text:p>
      <text:list text:style-name="L1">
        <text:list-item>
          <text:p>First</text:p>
          <text:list>
            <text:list-item><text:p>Sub A</text:p></text:list-item>
            <text:list-item><text:p>Sub B</text:p></text:list-item>
          </text:list>
        </text:list-item>
        <text:list-item><text:p>Second</text:p></text:list-item>
      </text:list>
      <table:table table:name="Table1">
        <table:table-column table:number-columns-repeated="3"/>
        <table:table-header-rows>
          <table:table-row>
            <table:table-cell><text:p>H1</text:p></table:table-cell>
            <table:table-cell table:number-columns-repeated="2"><text:p>H2</text:p></table:table-cell>
          </table:table-row>
        </table:table-header-rows>
        <table:table-row>
          <table:table-cell><text:p>A</text:p></table:table-cell>
          <table:table-cell><text:p>B</text:p></table:table-cell>
          <table:table-cell><text:p>C</text:p></table:table-cell>
        </table:table-row>
      </table:table>
    </office:text>
  </office:body>
</office:document-content>`);

  const buf = await zip.generateAsync({ type: 'nodebuffer' });
  const res = await odtBufferToMarkdown(buf);

  assert.equal(res.ok, true);
  assert.equal(res.title, 'LO Sample');
  assert.equal(res.layout.size, 'A4');
  assert.equal(res.layout.orientation, 'landscape');
  assert.equal(res.layout.margins.top, 20);
  assert.equal(res.layout.fontFamily, 'Liberation Serif');
  assert.equal(res.layout.fontSize, 12);
  assert.equal(res.layout.pageNumbers, true);
  assert.ok(res.markdown.includes('# Main Title'));
  assert.ok(res.markdown.includes('**bold**'));
  assert.ok(res.markdown.includes('*italic*'));
  assert.ok(res.markdown.includes('<u>under</u>'));
  assert.ok(res.markdown.includes('1. First'));
  assert.ok(res.markdown.includes('  - Sub A'));
  assert.ok(res.markdown.includes('2. Second'));
  assert.ok(res.markdown.includes('| H1 | H2 | H2 |'));
  assert.ok(res.markdown.includes('| A | B | C |'));
  assert.ok(res.markdown.includes('text-align:center'));
  assert.ok(res.markdown.includes('![Logo](data:image/png;base64,'));
  assert.ok(res.images['Pictures/logo.png']);
});

test('OdtConverter: AST export emits outline headings, table-header-rows, font-face-decls, and preserves spaces/tabs', async () => {
  const JSZip = require('jszip');
  const { markdownToOdtBuffer, odtBufferToMarkdown } = require(path.join(ROOT, 'js', 'main', 'odt-converter.js'));
  const tinyPngB64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

  const buf = await markdownToOdtBuffer({
    defaultName: 'Roundtrip',
    fontFamily: 'Lexend',
    fontSize: 11,
    margins: { top: 15, right: 15, bottom: 15, left: 15 },
    size: 'A4',
    orientation: 'portrait',
    pageNumbers: true,
    footer: true,
    footerText: 'Class Note',
    blocks: [
      { type: 'heading', depth: 2, runs: [{ text: 'Section A' }] },
      { type: 'paragraph', runs: [{ text: 'Two  spaces\tand ' }, { text: 'bold', bold: true }] },
      {
        type: 'table',
        header: [{ runs: [{ text: 'Name' }] }, { runs: [{ text: 'Score' }] }],
        rows: [[{ runs: [{ text: 'Alice' }] }, { runs: [{ text: '18' }] }]]
      },
      { type: 'paragraph', runs: [{ type: 'image', src: `data:image/png;base64,${tinyPngB64}`, alt: 'dot' }] }
    ]
  });

  const zip = await JSZip.loadAsync(buf);
  const contentXml = await zip.file('content.xml').async('text');
  const stylesXml = await zip.file('styles.xml').async('text');

  assert.ok(contentXml.includes('<text:h text:outline-level="2"'), 'heading must use text:h with outline-level');
  assert.ok(contentXml.includes('<table:table-header-rows>'), 'table must wrap header rows');
  assert.ok(contentXml.includes('<text:s text:c="1"/>'), 'consecutive spaces must be encoded with text:s');
  assert.ok(contentXml.includes('<text:tab/>'), 'tab must be encoded with text:tab');
  assert.ok(stylesXml.includes('<office:font-face-decls>'), 'styles.xml must include font-face-decls');
  assert.ok(stylesXml.includes('Class Note'), 'footer text must be present in styles.xml');

  const rt = await odtBufferToMarkdown(buf);
  assert.equal(rt.ok, true);
  assert.ok(rt.markdown.includes('## Section A'));
  assert.ok(rt.markdown.includes('| Name | Score |'));
  assert.ok(rt.markdown.includes('| Alice | 18 |'));
  assert.ok(rt.markdown.includes('data:image/png;base64,'));
});
