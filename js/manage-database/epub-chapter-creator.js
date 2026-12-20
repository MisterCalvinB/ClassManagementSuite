(function (root) {
  'use strict';

  var _state = {
    sourceRelPath: '',
    bookTitle: '',
    copyFilename: '',
    epubMeta: null,
    wizardStep: 1,
    mode: 'toc', // 'toc' | 'pattern' | 'manual'
    customPattern: '',
    caseSensitive: false,
    includeKeyword: true,
    includeNumberOnly: false,
    includeNumberSpace: false,
    includeHeadings: false,
    spineDocs: [], // [{ path, title, markdown }]
    fullMarkdown: '',
    chapters: [], // [{ id, title, markdown, selected, wordCount }]
    activeIdx: 0,
    searchMatches: [], // [{ chIdx, start, end }]
    searchIdx: -1,
    lastAiRegex: '',
    onSaved: null,
    saving: false
  };

  var _idCounter = 1;
  function nextId() {
    return 'ch_' + (_idCounter++);
  }

  function tr(key, fallback, vars) {
    var out = fallback !== undefined ? fallback : key;
    try {
      if (root.i18n && typeof root.i18n.t === 'function') {
        var v = root.i18n.t(key);
        if (v && v !== key) out = v;
      }
    } catch (_) {}
    if (vars && typeof vars === 'object') {
      Object.keys(vars).forEach(function (k) {
        out = out.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      });
    }
    return out;
  }

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function sanitizeFilename(name, fallback) {
    var clean = String(name || '')
      .replace(/[\\/:*?"<>|\x00-\x1f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^\.+|\.+$/g, '');
    if (!clean) clean = fallback || 'Untitled';
    if (clean.length > 90) clean = clean.slice(0, 90).trim();
    return clean;
  }

  function countWords(text) {
    var t = String(text || '').trim();
    if (!t) return 0;
    return t.split(/\s+/).length;
  }

  // ── Zero-dependency ZIP / EPUB parser ────────────────────────────────────
  function parseZipEntries(arrayBuffer) {
    var bytes = new Uint8Array(arrayBuffer);
    var view = new DataView(arrayBuffer);
    var eocdOffset = -1;
    var minOffset = Math.max(0, bytes.length - 65557);
    for (var i = bytes.length - 22; i >= minOffset; i--) {
      if (view.getUint32(i, true) === 0x06054b50) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset === -1) throw new Error(tr('mdbEpubErrInvalid', 'Invalid EPUB/ZIP archive.'));

    var cdSize = view.getUint32(eocdOffset + 12, true);
    var cdOffset = view.getUint32(eocdOffset + 16, true);
    var entries = {};
    var decoder = new TextDecoder('utf-8');
    var pos = cdOffset;
    var end = cdOffset + cdSize;

    while (pos < end && pos + 46 <= bytes.length) {
      if (view.getUint32(pos, true) !== 0x02014b50) break;
      var method = view.getUint16(pos + 10, true);
      var compSize = view.getUint32(pos + 20, true);
      var nameLen = view.getUint16(pos + 28, true);
      var extraLen = view.getUint16(pos + 30, true);
      var commentLen = view.getUint16(pos + 32, true);
      var localHeaderOffset = view.getUint32(pos + 42, true);
      var name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
      entries[name] = {
        name: name,
        method: method,
        compSize: compSize,
        localHeaderOffset: localHeaderOffset
      };
      pos += 46 + nameLen + extraLen + commentLen;
    }
    return { bytes: bytes, view: view, entries: entries };
  }

  async function decompressDeflateRaw(compressed) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('DecompressionStream is not available in this runtime.');
    }
    var ds = new DecompressionStream('deflate-raw');
    var writer = ds.writable.getWriter();
    writer.write(compressed);
    writer.close();
    var resp = new Response(ds.readable);
    var ab = await resp.arrayBuffer();
    return new Uint8Array(ab);
  }

  async function readZipEntryBytes(zip, entry) {
    var lh = entry.localHeaderOffset;
    if (zip.view.getUint32(lh, true) !== 0x04034b50) {
      throw new Error('Invalid local file header in EPUB.');
    }
    var nameLen = zip.view.getUint16(lh + 26, true);
    var extraLen = zip.view.getUint16(lh + 28, true);
    var dataStart = lh + 30 + nameLen + extraLen;
    var compressed = zip.bytes.subarray(dataStart, dataStart + entry.compSize);
    if (entry.method === 0) {
      return compressed;
    }
    if (entry.method === 8) {
      return await decompressDeflateRaw(compressed);
    }
    throw new Error('Unsupported EPUB compression method: ' + entry.method);
  }

  async function readZipEntryText(zip, entry) {
    var outBytes = await readZipEntryBytes(zip, entry);
    return new TextDecoder('utf-8').decode(outBytes);
  }

  function resolveZipPath(baseDir, relPath) {
    var cleanRel = String(relPath || '').split('#')[0].split('?')[0];
    try { cleanRel = decodeURIComponent(cleanRel); } catch (_) {}
    if (!baseDir) return cleanRel.replace(/^\/+/, '');
    var combined = baseDir.replace(/\/+$/, '') + '/' + cleanRel;
    var parts = combined.split('/');
    var stack = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (!p || p === '.') continue;
      if (p === '..') stack.pop();
      else stack.push(p);
    }
    return stack.join('/');
  }

  function findEntry(entries, targetPath) {
    if (!targetPath) return null;
    if (entries[targetPath]) return entries[targetPath];
    var clean = targetPath.replace(/^\/+/, '');
    if (entries[clean]) return entries[clean];
    var keys = Object.keys(entries);
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].toLowerCase() === clean.toLowerCase()) return entries[keys[i]];
    }
    return null;
  }

  // ── HTML / XHTML -> Clean Markdown ───────────────────────────────────────
  function htmlToMarkdown(htmlString) {
    var parser = new DOMParser();
    var doc = parser.parseFromString(String(htmlString || ''), 'text/html');
    if (!doc || !doc.body) return '';

    var removeSel = 'script, style, svg, noscript, nav[epub\\:type="landmarks"], nav[epub\\:type="page-list"]';
    try {
      var junk = doc.body.querySelectorAll(removeSel);
      for (var j = 0; j < junk.length; j++) {
        if (junk[j].parentNode) junk[j].parentNode.removeChild(junk[j]);
      }
    } catch (_) {}

    function inlineText(node) {
      if (!node) return '';
      if (node.nodeType === 3) {
        return node.nodeValue.replace(/\s+/g, ' ');
      }
      if (node.nodeType !== 1) return '';
      var tag = node.tagName.toLowerCase();
      if (tag === 'br') return '\n';
      var inner = '';
      for (var i = 0; i < node.childNodes.length; i++) {
        inner += inlineText(node.childNodes[i]);
      }
      if (tag === 'strong' || tag === 'b') {
        var b = inner.trim();
        return b ? ' **' + b + '** ' : '';
      }
      if (tag === 'em' || tag === 'i') {
        var em = inner.trim();
        return em ? ' *' + em + '* ' : '';
      }
      if (tag === 'code') {
        var c = inner.trim();
        return c ? '`' + c + '`' : '';
      }
      return inner;
    }

    function normalizeInline(str) {
      return String(str || '')
        .replace(/[ \t]+/g, ' ')
        .replace(/ +\n/g, '\n')
        .replace(/\n +/g, '\n')
        .trim();
    }

    var blocks = [];
    function walk(node) {
      if (!node) return;
      if (node.nodeType === 3) {
        var txt = normalizeInline(node.nodeValue);
        if (txt) blocks.push(txt);
        return;
      }
      if (node.nodeType !== 1) return;
      var tag = node.tagName.toLowerCase();

      if (/^h[1-6]$/.test(tag)) {
        var level = Number(tag.charAt(1));
        var hText = normalizeInline(inlineText(node));
        if (hText) blocks.push(new Array(level + 1).join('#') + ' ' + hText);
        return;
      }
      if (tag === 'p') {
        var pText = normalizeInline(inlineText(node));
        if (pText) blocks.push(pText);
        return;
      }
      if (tag === 'blockquote') {
        var qText = normalizeInline(inlineText(node));
        if (qText) {
          blocks.push(qText.split('\n').map(function (l) { return '> ' + l; }).join('\n'));
        }
        return;
      }
      if (tag === 'li') {
        var liText = normalizeInline(inlineText(node));
        if (liText) blocks.push('- ' + liText);
        return;
      }
      if (tag === 'hr') {
        blocks.push('---');
        return;
      }
      if (tag === 'pre') {
        var preText = (node.textContent || '').trim();
        if (preText) blocks.push('```\n' + preText + '\n```');
        return;
      }
      for (var i = 0; i < node.childNodes.length; i++) {
        walk(node.childNodes[i]);
      }
    }

    walk(doc.body);
    return blocks
      .join('\n\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  async function parseEpubToDocs(arrayBuffer, fallbackTitle) {
    var zip = parseZipEntries(arrayBuffer);
    var entries = zip.entries;
    var parser = new DOMParser();
    var bookTitle = fallbackTitle || 'Book';
    var spinePaths = [];
    var tocByPath = {};
    var opfPath = '';
    var opfXml = '';
    var navPath = '';
    var ncxPath = '';
    var cssHrefs = [];
    var oldSpineIds = {};
    var spinePathSet = {};

    var containerEntry = findEntry(entries, 'META-INF/container.xml');
    if (containerEntry) {
      var containerXml = await readZipEntryText(zip, containerEntry);
      var cDoc = parser.parseFromString(containerXml, 'application/xml');
      var rootFile = cDoc.querySelector('rootfile[full-path]');
      opfPath = rootFile ? rootFile.getAttribute('full-path') : '';
      var opfEntry = findEntry(entries, opfPath);

      if (opfEntry) {
        var opfDir = opfPath.indexOf('/') !== -1 ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';
        opfXml = await readZipEntryText(zip, opfEntry);
        var opfDoc = parser.parseFromString(opfXml, 'application/xml');

        var titleEl = opfDoc.querySelector('metadata title, dc\\:title');
        if (titleEl && titleEl.textContent && titleEl.textContent.trim()) {
          bookTitle = titleEl.textContent.trim();
        }

        var manifestById = {};
        var items = opfDoc.querySelectorAll('manifest > item');
        for (var i = 0; i < items.length; i++) {
          var id = items[i].getAttribute('id') || '';
          var href = items[i].getAttribute('href') || '';
          var media = items[i].getAttribute('media-type') || '';
          var props = items[i].getAttribute('properties') || '';
          var resolved = resolveZipPath(opfDir, href);
          if (id && href) {
            manifestById[id] = { path: resolved, media: media, props: props };
          }
          if (/\bnav\b/i.test(props)) navPath = resolved;
          if (/dtbncx/i.test(media) || /\.ncx$/i.test(href)) ncxPath = resolved;
          if (/text\/css/i.test(media) || /\.css$/i.test(href)) {
            cssHrefs.push(href);
          }
        }

        // Parse EPUB3 nav
        if (navPath) {
          var navEntry = findEntry(entries, navPath);
          if (navEntry) {
            var navHtml = await readZipEntryText(zip, navEntry);
            var navDoc = parser.parseFromString(navHtml, 'text/html');
            var navDir = navPath.indexOf('/') !== -1 ? navPath.slice(0, navPath.lastIndexOf('/')) : '';
            var links = navDoc.querySelectorAll('nav a[href]');
            for (var l = 0; l < links.length; l++) {
              var lHref = links[l].getAttribute('href') || '';
              var lText = (links[l].textContent || '').replace(/\s+/g, ' ').trim();
              var lPath = resolveZipPath(navDir, lHref);
              if (lPath && lText && !tocByPath[lPath]) {
                tocByPath[lPath] = lText;
              }
            }
          }
        }

        // Parse EPUB2 toc.ncx fallback
        if (Object.keys(tocByPath).length === 0 && ncxPath) {
          var ncxEntry = findEntry(entries, ncxPath);
          if (ncxEntry) {
            var ncxXml = await readZipEntryText(zip, ncxEntry);
            var ncxDoc = parser.parseFromString(ncxXml, 'application/xml');
            var ncxDir = ncxPath.indexOf('/') !== -1 ? ncxPath.slice(0, ncxPath.lastIndexOf('/')) : '';
            var navPoints = ncxDoc.querySelectorAll('navPoint');
            for (var np = 0; np < navPoints.length; np++) {
              var lbl = navPoints[np].querySelector('navLabel > text');
              var content = navPoints[np].querySelector('content[src]');
              if (lbl && content) {
                var nText = (lbl.textContent || '').replace(/\s+/g, ' ').trim();
                var nPath = resolveZipPath(ncxDir, content.getAttribute('src') || '');
                if (nPath && nText && !tocByPath[nPath]) {
                  tocByPath[nPath] = nText;
                }
              }
            }
          }
        }

        var itemrefs = opfDoc.querySelectorAll('spine > itemref');
        for (var s = 0; s < itemrefs.length; s++) {
          var idref = itemrefs[s].getAttribute('idref');
          if (idref && manifestById[idref] && findEntry(entries, manifestById[idref].path)) {
            spinePaths.push(manifestById[idref].path);
            oldSpineIds[idref] = true;
            spinePathSet[manifestById[idref].path] = true;
          }
        }
      }
    }

    if (!spinePaths.length) {
      spinePaths = Object.keys(entries).filter(function (k) {
        return /\.(x?html?|htm)$/i.test(k) && !/(^|\/)(toc|nav)\.(x?html?)$/i.test(k);
      }).sort();
      spinePaths.forEach(function (sp) { spinePathSet[sp] = true; });
    }

    var rawEntries = [];
    var allKeys = Object.keys(entries);
    for (var k = 0; k < allKeys.length; k++) {
      var eName = allKeys[k];
      if (/\/$/.test(eName)) continue;
      if (eName === 'mimetype' || eName === opfPath || eName === navPath || eName === ncxPath || spinePathSet[eName]) continue;
      try {
        rawEntries.push({ name: eName, data: await readZipEntryBytes(zip, entries[eName]) });
      } catch (_) {}
    }

    var spineDocs = [];
    for (var idx = 0; idx < spinePaths.length; idx++) {
      var p = spinePaths[idx];
      var ent = findEntry(entries, p);
      if (!ent) continue;
      var html = await readZipEntryText(zip, ent);
      var md = htmlToMarkdown(html);
      if (!md) continue;

      var title = tocByPath[p] || '';
      if (!title) {
        var firstHeading = md.match(/^#{1,3}\s+(.+)$/m);
        if (firstHeading) {
          title = firstHeading[1].trim();
        }
      }
      if (!title) {
        var baseName = p.split('/').pop().replace(/\.(x?html?|htm)$/i, '');
        title = baseName || ('Section ' + (spineDocs.length + 1));
      }
      spineDocs.push({ path: p, title: title, markdown: md });
    }

    if (!spineDocs.length) {
      throw new Error(tr('mdbEpubErrNoText', 'No readable text found in this EPUB.'));
    }

    return {
      bookTitle: bookTitle,
      spineDocs: spineDocs,
      fullMarkdown: spineDocs.map(function (d) { return d.markdown; }).join('\n\n'),
      epubMeta: {
        rawEntries: rawEntries,
        opfPath: opfPath,
        opfXml: opfXml,
        navPath: navPath,
        ncxPath: ncxPath,
        cssHrefs: cssHrefs,
        spinePathSet: spinePathSet,
        oldSpineIds: oldSpineIds
      }
    };
  }

  // ── Chapter Detection Engines ────────────────────────────────────────────
  function buildChaptersFromToc() {
    return _state.spineDocs.map(function (doc) {
      return {
        id: nextId(),
        title: doc.title,
        markdown: doc.markdown,
        selected: true,
        wordCount: countWords(doc.markdown)
      };
    });
  }

  function buildChaptersFromPattern() {
    var text = _state.fullMarkdown || '';
    var lines = text.split('\n');
    var flags = _state.caseSensitive ? '' : 'i';
    var custom = String(_state.customPattern || '').trim();
    var customRegex = null;

    if (custom) {
      if (custom.length >= 2 && custom.charAt(0) === '/' && custom.lastIndexOf('/') > 0) {
        var lastSlash = custom.lastIndexOf('/');
        var body = custom.slice(1, lastSlash);
        var userFlags = custom.slice(lastSlash + 1).replace(/g/g, '');
        customRegex = new RegExp(body, userFlags || flags);
      } else if (/[\\^$.*+?()[\]{}|]/.test(custom)) {
        customRegex = new RegExp(custom, flags);
      } else {
        var escaped = custom.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        customRegex = new RegExp('^(?:#{1,6}\\s*)?' + escaped + '(?:\\s+(?:\\d+|[IVXLCDM]+|\\w+))?\\b[^\\n]*$', flags);
      }
    }

    var kwRegex = new RegExp('^(?:#{1,6}\\s*)?(?:chapter|chapitre|kapitel|capitolo|part|partie|teil|parte|ch\\.?)\\s+(?:\\d+|[IVXLCDM]+|one|two|three|four|five|six|seven|eight|nine|ten|un|deux|trois|quatre|cinq)\\b[^\\n]*$', flags);
    var numOnlyRegex = /^(?:#{1,6}\s*)?(?:\d{1,4}|[IVXLCDM]{1,7})[.\-:—]?$/i;
    var numSpaceRegex = /^(?:#{1,6}\s*)?(?:\d{1,4}|[IVXLCDM]{2,7})(?:[.\-:)]?\s+)\S.*$/;
    var headingRegex = /^#{1,2}\s+.+$/;

    function matchChapterHeading(trimmed, idx) {
      if (!trimmed || trimmed.length > 140) return null;
      if (customRegex) {
        return customRegex.test(trimmed) ? trimmed.replace(/^#{1,6}\s*/, '').trim() : null;
      }
      if (_state.includeKeyword && kwRegex.test(trimmed)) {
        return trimmed.replace(/^#{1,6}\s*/, '').trim();
      }
      if (_state.includeHeadings && headingRegex.test(trimmed)) {
        return trimmed.replace(/^#{1,6}\s*/, '').trim();
      }
      if (_state.includeNumberOnly && numOnlyRegex.test(trimmed)) {
        var prevBlank = idx === 0 || lines[idx - 1].trim() === '';
        var nextBlank = idx === lines.length - 1 || lines[idx + 1].trim() === '';
        var hasHash = /^#{1,6}\s*/.test(trimmed);
        if ((prevBlank && nextBlank) || hasHash) {
          var bare = trimmed.replace(/^#{1,6}\s*/, '').replace(/[.\-:—]+$/, '').trim();
          return tr('mdbEpubChapterN', 'Chapter {n}', { n: bare });
        }
      }
      if (_state.includeNumberSpace && trimmed.length <= 100 && !/[,;]$/.test(trimmed) && numSpaceRegex.test(trimmed)) {
        var prevOk = idx === 0 || lines[idx - 1].trim() === '' || /^#{1,6}\s*/.test(trimmed);
        if (prevOk) {
          return trimmed.replace(/^#{1,6}\s*/, '').trim();
        }
      }
      return null;
    }

    var chapters = [];
    var currentTitle = tr('mdbEpubFrontMatter', 'Front Matter');
    var currentLines = [];

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var trimmed = line.trim();
      var detectedTitle = matchChapterHeading(trimmed, i);
      if (detectedTitle !== null) {
        var prevBody = currentLines.join('\n').trim();
        if (prevBody) {
          chapters.push({
            id: nextId(),
            title: currentTitle,
            markdown: prevBody,
            selected: chapters.length > 0 || !/front matter|avant-propos/i.test(currentTitle),
            wordCount: countWords(prevBody)
          });
        }
        currentTitle = detectedTitle;
        currentLines = [];
      } else {
        currentLines.push(line);
      }
    }

    var tailBody = currentLines.join('\n').trim();
    if (tailBody) {
      chapters.push({
        id: nextId(),
        title: currentTitle,
        markdown: tailBody,
        selected: true,
        wordCount: countWords(tailBody)
      });
    }

    if (!chapters.length && text.trim()) {
      chapters.push({
        id: nextId(),
        title: _state.bookTitle || 'Chapter 1',
        markdown: text.trim(),
        selected: true,
        wordCount: countWords(text)
      });
    }
    return chapters;
  }

  function buildManualBase() {
    if (_state.chapters && _state.chapters.length) return _state.chapters;
    return [{
      id: nextId(),
      title: _state.bookTitle || 'Chapter 1',
      markdown: _state.fullMarkdown || '',
      selected: true,
      wordCount: countWords(_state.fullMarkdown || '')
    }];
  }

  // ── UI Rendering & Interactions ──────────────────────────────────────────
  function getModalEls() {
    return {
      bg: document.getElementById('epub-chapter-modal-bg'),
      title: document.getElementById('epub-ch-modal-title'),
      copyFilename: document.getElementById('epub-ch-filename'),
      modeRadios: document.querySelectorAll('input[name="epub-ch-mode"]'),
      patternBox: document.getElementById('epub-ch-pattern-box'),
      patternInput: document.getElementById('epub-ch-pattern-input'),
      kwChk: document.getElementById('epub-ch-kw-chk'),
      numOnlyChk: document.getElementById('epub-ch-num-only-chk'),
      numSpaceChk: document.getElementById('epub-ch-num-space-chk'),
      caseChk: document.getElementById('epub-ch-case-chk'),
      headingsChk: document.getElementById('epub-ch-headings-chk'),
      searchInput: document.getElementById('epub-ch-search-input'),
      searchRegexChk: document.getElementById('epub-ch-search-regex-chk'),
      searchCount: document.getElementById('epub-ch-search-count'),
      searchPrev: document.getElementById('epub-ch-search-prev'),
      searchNext: document.getElementById('epub-ch-search-next'),
      aiRegexBtn: document.getElementById('epub-ch-ai-regex-btn'),
      aiBar: document.getElementById('epub-ch-ai-bar'),
      aiInput: document.getElementById('epub-ch-ai-input'),
      aiGenBtn: document.getElementById('epub-ch-ai-gen-btn'),
      aiApplySplitBtn: document.getElementById('epub-ch-ai-apply-split-btn'),
      list: document.getElementById('epub-ch-list'),
      summary: document.getElementById('epub-ch-summary'),
      editorTitle: document.getElementById('epub-ch-edit-title'),
      editorText: document.getElementById('epub-ch-edit-text'),
      highlightBackdrop: document.getElementById('epub-ch-highlight-backdrop'),
      splitBtn: document.getElementById('epub-ch-split-btn'),
      mergeBtn: document.getElementById('epub-ch-merge-btn'),
      saveCopyBtn: document.getElementById('epub-ch-save-copy-btn'),
      replaceBtn: document.getElementById('epub-ch-replace-btn')
    };
  }

  function renderChapterList() {
    var els = getModalEls();
    if (!els.list) return;

    if (!_state.chapters.length) {
      els.list.innerHTML = '<div class="epub-ch-empty">' + esc(tr('mdbEpubNoChapters', 'No chapters detected.')) + '</div>';
      updateSummaryAndEditor();
      return;
    }

    els.list.innerHTML = _state.chapters.map(function (ch, idx) {
      var isActive = idx === _state.activeIdx;
      return (
        '<div class="epub-ch-item' + (isActive ? ' active' : '') + (!ch.selected ? ' excluded' : '') + '" data-ch-idx="' + idx + '">' +
          '<input type="checkbox" class="epub-ch-chk" data-ch-chk="' + idx + '" ' + (ch.selected ? 'checked' : '') + ' />' +
          '<span class="epub-ch-num">' + String(idx + 1).padStart(2, '0') + '</span>' +
          '<span class="epub-ch-name">' + esc(ch.title) + '</span>' +
          '<span class="epub-ch-words">' + esc(ch.wordCount) + 'w</span>' +
        '</div>'
      );
    }).join('');

    var step1List = document.getElementById('epub-ch-step1-list');
    if (step1List) {
      step1List.innerHTML = _state.chapters.map(function (ch, idx) {
        var isActive = idx === _state.activeIdx;
        return (
          '<div class="epub-ch-item' + (isActive ? ' active' : '') + (!ch.selected ? ' excluded' : '') + '" data-step1-ch-idx="' + idx + '">' +
            '<span class="epub-ch-num">' + String(idx + 1).padStart(2, '0') + '</span>' +
            '<span class="epub-ch-name">' + esc(ch.title) + '</span>' +
            '<span class="epub-ch-words">' + esc(ch.wordCount) + 'w</span>' +
          '</div>'
        );
      }).join('');
    }

    updateSummaryAndEditor();
  }

  function updateSummaryAndEditor() {
    var els = getModalEls();
    var selectedCount = _state.chapters.filter(function (c) { return c.selected; }).length;
    var summaryText = tr(
      'mdbEpubSummary',
      '{selected} of {total} chapters selected',
      { selected: selectedCount, total: _state.chapters.length }
    );
    if (els.summary) els.summary.textContent = summaryText;
    var step1Sum = document.getElementById('epub-ch-step1-summary');
    if (step1Sum) step1Sum.textContent = summaryText;
    var step3Sum = document.getElementById('epub-ch-step3-summary');
    if (step3Sum) step3Sum.textContent = summaryText;
    if (els.saveCopyBtn) {
      els.saveCopyBtn.disabled = selectedCount === 0 || _state.saving;
    }
    if (els.replaceBtn) {
      els.replaceBtn.disabled = selectedCount === 0 || _state.saving || !_state.sourceRelPath;
    }

    var ch = _state.chapters[_state.activeIdx];
    if (els.editorTitle) {
      els.editorTitle.value = ch ? ch.title : '';
      els.editorTitle.disabled = !ch;
    }
    if (els.editorText) {
      els.editorText.value = ch ? ch.markdown : '';
      els.editorText.disabled = !ch;
    }
    var step1Text = document.getElementById('epub-ch-step1-text');
    if (step1Text) {
      step1Text.textContent = ch ? ch.markdown.slice(0, 4000) : '';
    }
    renderSearchHighlights();
    if (els.splitBtn) els.splitBtn.disabled = !ch;
    if (els.mergeBtn) els.mergeBtn.disabled = !ch || _state.activeIdx >= _state.chapters.length - 1;
  }

  function applyDetectionMode(mode) {
    _state.mode = mode;
    var els = getModalEls();
    if (els.patternBox) {
      els.patternBox.classList.toggle('hidden', mode !== 'pattern');
    }
    if (mode === 'toc') {
      _state.chapters = buildChaptersFromToc();
    } else if (mode === 'pattern') {
      try {
        _state.chapters = buildChaptersFromPattern();
      } catch (err) {
        if (typeof root.showToast === 'function') {
          root.showToast(tr('mdbEpubErrRegex', 'Invalid pattern: ') + err.message, true);
        }
        return;
      }
    } else {
      _state.chapters = buildManualBase();
    }
    _state.activeIdx = 0;
    renderChapterList();
  }

  function splitActiveAtCursor() {
    var els = getModalEls();
    var ch = _state.chapters[_state.activeIdx];
    if (!ch || !els.editorText) return;
    var text = els.editorText.value;
    var pos = els.editorText.selectionStart || 0;
    if (pos <= 0 || pos >= text.length) {
      if (typeof root.showToast === 'function') {
        root.showToast(tr('mdbEpubSplitCursorHint', 'Place the cursor inside the chapter text where you want to split.'), true);
      }
      return;
    }

    var before = text.slice(0, pos).trim();
    var after = text.slice(pos).trim();
    if (!before || !after) return;

    var firstLine = after.split('\n')[0].replace(/^#{1,6}\s*/, '').trim();
    var newTitle = firstLine && firstLine.length <= 80
      ? firstLine
      : tr('mdbEpubChapterN', 'Chapter {n}', { n: _state.activeIdx + 2 });

    ch.markdown = before;
    ch.wordCount = countWords(before);

    var newCh = {
      id: nextId(),
      title: newTitle,
      markdown: after,
      selected: true,
      wordCount: countWords(after)
    };
    _state.chapters.splice(_state.activeIdx + 1, 0, newCh);
    _state.activeIdx = _state.activeIdx + 1;
    renderChapterList();
  }

  function mergeActiveWithNext() {
    var idx = _state.activeIdx;
    if (idx < 0 || idx >= _state.chapters.length - 1) return;
    var cur = _state.chapters[idx];
    var nxt = _state.chapters[idx + 1];
    cur.markdown = (cur.markdown + '\n\n' + nxt.markdown).trim();
    cur.wordCount = countWords(cur.markdown);
    _state.chapters.splice(idx + 1, 1);
    renderChapterList();
  }

  async function saveEpub(replaceOriginal) {
    var els = getModalEls();
    if (_state.saving) return;
    var selected = _state.chapters.filter(function (c) { return c.selected && c.markdown.trim(); });
    if (!selected.length) return;
    if (!root.MdbEpubWriter || typeof root.MdbEpubWriter.buildEpubBlob !== 'function') return;

    var targetSubdir = null;
    var targetFileName = '';
    if (replaceOriginal && _state.sourceRelPath) {
      var parts = String(_state.sourceRelPath).replace(/\\/g, '/').split('/');
      targetFileName = parts.pop();
      targetSubdir = parts.join('/') || null;
      var confirmMsg = tr('mdbEpubConfirmReplace', 'Replace original EPUB "{name}" with {count} chapters?', {
        name: targetFileName,
        count: selected.length
      });
      var ok = typeof root.showConfirm === 'function' ? await root.showConfirm(confirmMsg) : true;
      if (!ok) return;
    } else {
      var rawName = els.copyFilename ? els.copyFilename.value : _state.copyFilename;
      var cleanBase = sanitizeFilename(String(rawName || '').replace(/\.epub$/i, ''), _state.bookTitle + ' (Chapters)');
      targetFileName = cleanBase + '.epub';
      if (_state.sourceRelPath && _state.sourceRelPath.indexOf('/') !== -1) {
        var srcParts = String(_state.sourceRelPath).replace(/\\/g, '/').split('/');
        srcParts.pop();
        targetSubdir = srcParts.join('/') || null;
      }
    }

    _state.saving = true;
    if (els.saveCopyBtn) els.saveCopyBtn.disabled = true;
    if (els.replaceBtn) els.replaceBtn.disabled = true;

    try {
      var meta = _state.epubMeta || {};
      var blob = await root.MdbEpubWriter.buildEpubBlob({
        bookTitle: _state.bookTitle,
        chapters: selected,
        rawEntries: meta.rawEntries || [],
        opfPath: meta.opfPath || 'OEBPS/content.opf',
        opfXml: meta.opfXml || '',
        navPath: meta.navPath || '',
        ncxPath: meta.ncxPath || '',
        cssHrefs: meta.cssHrefs || [],
        spinePathSet: meta.spinePathSet || {},
        oldSpineIds: meta.oldSpineIds || {}
      });

      if (root.Desktop && typeof root.Desktop.isElectron === 'function' && root.Desktop.isElectron() && typeof root.Desktop.saveBlob === 'function') {
        var res = await root.Desktop.saveBlob('customBooks', targetFileName, blob, targetSubdir);
        if (res && res.ok === false) {
          throw new Error(res.error || 'Failed to save ' + targetFileName);
        }
      } else {
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = targetFileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      }

      closeModal();
      if (typeof root.showToast === 'function') {
        root.showToast(tr('mdbEpubSavedFileToast', 'Saved "{name}" ({count} chapters).', {
          name: targetFileName,
          count: selected.length
        }));
      }
      if (typeof _state.onSaved === 'function') {
        await _state.onSaved(targetSubdir || '');
      }
    } catch (err) {
      if (typeof root.showToast === 'function') {
        root.showToast(tr('mdbEpubSaveErr', 'Could not save EPUB: ') + err.message, true);
      }
    } finally {
      _state.saving = false;
      if (els.saveCopyBtn) els.saveCopyBtn.disabled = false;
      if (els.replaceBtn) els.replaceBtn.disabled = !_state.sourceRelPath;
    }
  }

  function closeModal() {
    var els = getModalEls();
    if (els.bg) els.bg.classList.add('hidden');
  }

  async function openWithBuffer(arrayBuffer, displayName, relPath, onSaved) {
    try {
      bindEvents();
      var fallbackTitle = String(displayName || 'Book').replace(/\.epub$/i, '');
      var parsed = await parseEpubToDocs(arrayBuffer, fallbackTitle);

      _state.sourceRelPath = relPath || '';
      _state.bookTitle = parsed.bookTitle || fallbackTitle;
      _state.copyFilename = sanitizeFilename(_state.bookTitle, fallbackTitle) + ' (Chapters).epub';
      _state.epubMeta = parsed.epubMeta || null;
      _state.spineDocs = parsed.spineDocs;
      _state.fullMarkdown = parsed.fullMarkdown;
      _state.onSaved = onSaved || null;
      _state.mode = 'toc';
      _state.customPattern = '';
      _state.caseSensitive = false;
      _state.includeKeyword = true;
      _state.includeNumberOnly = false;
      _state.includeNumberSpace = false;
      _state.includeHeadings = false;

      var els = getModalEls();
      if (!els.bg) return;
      if (els.title) {
        els.title.textContent = tr('mdbEpubModalTitle', 'EPUB Chapter Creator') + ' — ' + _state.bookTitle;
      }
      if (els.copyFilename) els.copyFilename.value = _state.copyFilename;
      if (els.replaceBtn) els.replaceBtn.classList.toggle('hidden', !_state.sourceRelPath);
      if (els.patternInput) els.patternInput.value = '';
      if (els.kwChk) els.kwChk.checked = true;
      if (els.numOnlyChk) els.numOnlyChk.checked = false;
      if (els.numSpaceChk) els.numSpaceChk.checked = false;
      if (els.caseChk) els.caseChk.checked = false;
      if (els.headingsChk) els.headingsChk.checked = false;
      if (els.modeRadios) {
        for (var i = 0; i < els.modeRadios.length; i++) {
          els.modeRadios[i].checked = els.modeRadios[i].value === 'toc';
        }
      }

      applyDetectionMode('toc');
      goToStep(1);
      els.bg.classList.remove('hidden');
    } catch (err) {
      if (typeof root.showToast === 'function') {
        root.showToast(tr('mdbEpubOpenErr', 'Could not parse EPUB: ') + err.message, true);
      }
    }
  }

  async function openFromBook(relPath, onSaved) {
    if (!root.Desktop || typeof root.Desktop.readByPath !== 'function') {
      if (typeof root.showToast === 'function') {
        root.showToast(tr('mdbRequiresElectron', 'Requires Electron desktop app.'), true);
      }
      return;
    }
    try {
      var res = await root.Desktop.readByPath('customBooks', relPath, { encoding: 'base64' });
      if (!res || !res.ok || !res.content) {
        throw new Error((res && res.error) || 'Could not read EPUB file.');
      }
      var binary = atob(res.content);
      var bytes = new Uint8Array(binary.length);
      for (var i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      var name = String(relPath).split('/').pop();
      await openWithBuffer(bytes.buffer, name, relPath, onSaved);
    } catch (err) {
      if (typeof root.showToast === 'function') {
        root.showToast(tr('mdbEpubOpenErr', 'Could not parse EPUB: ') + err.message, true);
      }
    }
  }

  function goToStep(step) {
    var s = Math.max(1, Math.min(3, Number(step) || 1));
    _state.wizardStep = s;
    for (var i = 1; i <= 3; i++) {
      var panel = document.getElementById('epub-step-' + i);
      if (panel) panel.classList.toggle('hidden', i !== s);
    }
    var pills = document.querySelectorAll('#epub-ch-stepper .epub-step-pill');
    for (var p = 0; p < pills.length; p++) {
      var pStep = Number(pills[p].getAttribute('data-epub-step'));
      pills[p].classList.toggle('active', pStep === s);
      pills[p].classList.toggle('done', pStep < s);
    }
    var prevBtn = document.getElementById('epub-ch-prev-step-btn');
    var nextBtn = document.getElementById('epub-ch-next-step-btn');
    var copyBtn = document.getElementById('epub-ch-save-copy-btn');
    var repBtn = document.getElementById('epub-ch-replace-btn');
    if (prevBtn) prevBtn.classList.toggle('hidden', s === 1);
    if (nextBtn) nextBtn.classList.toggle('hidden', s === 3);
    if (copyBtn) copyBtn.classList.toggle('hidden', s !== 3);
    if (repBtn) repBtn.classList.toggle('hidden', s !== 3 || !_state.sourceRelPath);
    if (s === 2) {
      renderSearchHighlights();
    }
  }

  function bindEvents() {
    var els = getModalEls();
    if (!els.bg || els.bg.dataset.epubBound === '1') return;
    els.bg.dataset.epubBound = '1';

    var stepper = document.getElementById('epub-ch-stepper');
    if (stepper) {
      stepper.addEventListener('click', function (e) {
        var pill = e.target.closest('.epub-step-pill[data-epub-step]');
        if (pill) goToStep(Number(pill.getAttribute('data-epub-step')));
      });
    }
    var prevStepBtn = document.getElementById('epub-ch-prev-step-btn');
    var nextStepBtn = document.getElementById('epub-ch-next-step-btn');
    if (prevStepBtn) prevStepBtn.addEventListener('click', function () { goToStep(_state.wizardStep - 1); });
    if (nextStepBtn) nextStepBtn.addEventListener('click', function () { goToStep(_state.wizardStep + 1); });

    els.bg.addEventListener('click', function (e) {
      if (e.target === els.bg) closeModal();
    });

    var closeBtn = document.getElementById('epub-ch-close-btn');
    var cancelBtn = document.getElementById('epub-ch-cancel-btn');
    if (closeBtn) closeBtn.addEventListener('click', closeModal);
    if (cancelBtn) cancelBtn.addEventListener('click', closeModal);

    if (els.modeRadios) {
      for (var i = 0; i < els.modeRadios.length; i++) {
        els.modeRadios[i].addEventListener('change', function (e) {
          if (e.target.checked) applyDetectionMode(e.target.value);
        });
      }
    }

    function syncAndRescanPattern(showFeedback) {
      var curEls = getModalEls();
      if (curEls.patternInput) _state.customPattern = curEls.patternInput.value;
      if (curEls.kwChk) _state.includeKeyword = curEls.kwChk.checked;
      if (curEls.numOnlyChk) _state.includeNumberOnly = curEls.numOnlyChk.checked;
      if (curEls.numSpaceChk) _state.includeNumberSpace = curEls.numSpaceChk.checked;
      if (curEls.caseChk) _state.caseSensitive = curEls.caseChk.checked;
      if (curEls.headingsChk) _state.includeHeadings = curEls.headingsChk.checked;
      if (curEls.modeRadios) {
        for (var r = 0; r < curEls.modeRadios.length; r++) {
          curEls.modeRadios[r].checked = curEls.modeRadios[r].value === 'pattern';
        }
      }
      applyDetectionMode('pattern');
      if (showFeedback && typeof root.showToast === 'function') {
        root.showToast(tr('mdbEpubDetectedToast', 'Detected {count} chapter(s).', { count: _state.chapters.length }));
      }
    }

    var rescanBtn = document.getElementById('epub-ch-rescan-btn');
    if (rescanBtn) rescanBtn.addEventListener('click', function () { syncAndRescanPattern(true); });
    if (els.patternInput) {
      els.patternInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          syncAndRescanPattern(true);
        }
      });
    }
    [els.kwChk, els.numOnlyChk, els.numSpaceChk, els.headingsChk, els.caseChk].forEach(function (chk) {
      if (chk) chk.addEventListener('change', function () { syncAndRescanPattern(false); });
    });

    var selAllBtn = document.getElementById('epub-ch-sel-all-btn');
    var selNoneBtn = document.getElementById('epub-ch-sel-none-btn');
    if (selAllBtn) {
      selAllBtn.addEventListener('click', function () {
        _state.chapters.forEach(function (c) { c.selected = true; });
        renderChapterList();
      });
    }
    if (selNoneBtn) {
      selNoneBtn.addEventListener('click', function () {
        _state.chapters.forEach(function (c) { c.selected = false; });
        renderChapterList();
      });
    }

    var step1ListEl = document.getElementById('epub-ch-step1-list');
    if (step1ListEl) {
      step1ListEl.addEventListener('click', function (e) {
        var item = e.target.closest('.epub-ch-item[data-step1-ch-idx]');
        if (!item) return;
        var idx = Number(item.getAttribute('data-step1-ch-idx'));
        if (isNaN(idx) || !_state.chapters[idx]) return;
        _state.activeIdx = idx;
        var prev = step1ListEl.querySelector('.epub-ch-item.active');
        if (prev) prev.classList.remove('active');
        item.classList.add('active');
        if (els.list) {
          var prev2 = els.list.querySelector('.epub-ch-item.active');
          if (prev2) prev2.classList.remove('active');
          var next2 = els.list.querySelector('.epub-ch-item[data-ch-idx="' + idx + '"]');
          if (next2) next2.classList.add('active');
        }
        updateSummaryAndEditor();
      });
    }

    if (els.list) {
      els.list.addEventListener('click', function (e) {
        var chk = e.target.closest('.epub-ch-chk');
        if (chk) {
          var cIdx = Number(chk.getAttribute('data-ch-chk'));
          if (!isNaN(cIdx) && _state.chapters[cIdx]) {
            _state.chapters[cIdx].selected = chk.checked;
            var row = chk.closest('.epub-ch-item');
            if (row) row.classList.toggle('excluded', !chk.checked);
            updateSummaryAndEditor();
          }
          return;
        }
        var item = e.target.closest('.epub-ch-item');
        if (item) {
          var idx = Number(item.getAttribute('data-ch-idx'));
          if (!isNaN(idx) && _state.chapters[idx]) {
            _state.activeIdx = idx;
            var prev = els.list.querySelector('.epub-ch-item.active');
            if (prev) prev.classList.remove('active');
            item.classList.add('active');
            updateSummaryAndEditor();
          }
        }
      });
    }

    if (els.editorTitle) {
      els.editorTitle.addEventListener('input', function () {
        var ch = _state.chapters[_state.activeIdx];
        if (!ch) return;
        ch.title = els.editorTitle.value;
        var rowName = els.list && els.list.querySelector('.epub-ch-item[data-ch-idx="' + _state.activeIdx + '"] .epub-ch-name');
        if (rowName) rowName.textContent = ch.title;
      });
    }

    if (els.editorText) {
      els.editorText.addEventListener('input', function () {
        var ch = _state.chapters[_state.activeIdx];
        if (!ch) return;
        ch.markdown = els.editorText.value;
        ch.wordCount = countWords(ch.markdown);
        var rowWords = els.list && els.list.querySelector('.epub-ch-item[data-ch-idx="' + _state.activeIdx + '"] .epub-ch-words');
        if (rowWords) rowWords.textContent = ch.wordCount + 'w';
        renderSearchHighlights();
      });
      els.editorText.addEventListener('scroll', function () {
        if (els.highlightBackdrop) {
          els.highlightBackdrop.scrollTop = els.editorText.scrollTop;
        }
      });
    }

    if (els.splitBtn) els.splitBtn.addEventListener('click', splitActiveAtCursor);
    if (els.mergeBtn) els.mergeBtn.addEventListener('click', mergeActiveWithNext);
    if (els.saveCopyBtn) els.saveCopyBtn.addEventListener('click', function () { saveEpub(false); });
    if (els.replaceBtn) els.replaceBtn.addEventListener('click', function () { saveEpub(true); });

    if (els.searchInput) {
      els.searchInput.addEventListener('input', runEpubSearch);
      els.searchInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          stepEpubSearch(e.shiftKey ? -1 : 1);
        }
      });
    }
    if (els.searchRegexChk) {
      els.searchRegexChk.addEventListener('change', runEpubSearch);
    }
    if (els.searchPrev) {
      els.searchPrev.addEventListener('click', function () { stepEpubSearch(-1); });
    }
    if (els.searchNext) {
      els.searchNext.addEventListener('click', function () { stepEpubSearch(1); });
    }
    if (els.aiRegexBtn && els.aiBar) {
      els.aiRegexBtn.addEventListener('click', function () {
        els.aiBar.classList.toggle('hidden');
        if (!els.aiBar.classList.contains('hidden') && els.aiInput) {
          els.aiInput.focus();
        }
      });
    }
    if (els.aiGenBtn) {
      els.aiGenBtn.addEventListener('click', generateAiRegex);
    }
    if (els.aiInput) {
      els.aiInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          generateAiRegex();
        }
      });
    }
    if (els.aiApplySplitBtn) {
      els.aiApplySplitBtn.addEventListener('click', function () {
        if (!_state.lastAiRegex) return;
        var elsNow = getModalEls();
        if (elsNow.modeRadios) {
          for (var r = 0; r < elsNow.modeRadios.length; r++) {
            elsNow.modeRadios[r].checked = elsNow.modeRadios[r].value === 'pattern';
          }
        }
        if (elsNow.patternInput) elsNow.patternInput.value = _state.lastAiRegex;
        _state.customPattern = _state.lastAiRegex;
        applyDetectionMode('pattern');
      });
    }
  }

  // ── Cross-Chapter Search & AI Regex Helper ───────────────────────────────
  function buildSearchRegex(query, forceRegex) {
    var q = String(query || '').trim();
    if (!q) return null;
    if (q.length >= 2 && q.charAt(0) === '/' && q.lastIndexOf('/') > 0) {
      var lastSlash = q.lastIndexOf('/');
      var body = q.slice(1, lastSlash);
      var flags = q.slice(lastSlash + 1).replace(/g/g, '');
      return new RegExp(body, flags + 'g');
    }
    if (forceRegex) {
      return new RegExp(q, 'gim');
    }
    var escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(escaped, 'gi');
  }

  function runEpubSearch() {
    var els = getModalEls();
    var q = els.searchInput ? els.searchInput.value : '';
    var useRegex = !!(els.searchRegexChk && els.searchRegexChk.checked);
    _state.searchMatches = [];
    _state.searchIdx = -1;

    if (!q || !q.trim()) {
      if (els.searchCount) els.searchCount.textContent = '';
      if (els.searchPrev) els.searchPrev.disabled = true;
      if (els.searchNext) els.searchNext.disabled = true;
      renderSearchHighlights();
      return;
    }

    var re;
    try {
      re = buildSearchRegex(q, useRegex);
    } catch (err) {
      if (els.searchCount) els.searchCount.textContent = tr('mdbEpubSearchBadRegex', 'Invalid regex');
      if (els.searchPrev) els.searchPrev.disabled = true;
      if (els.searchNext) els.searchNext.disabled = true;
      renderSearchHighlights();
      return;
    }
    if (!re) return;

    for (var c = 0; c < _state.chapters.length; c++) {
      var txt = _state.chapters[c].markdown || '';
      re.lastIndex = 0;
      var m;
      var guard = 0;
      while ((m = re.exec(txt)) !== null && guard < 2000) {
        guard++;
        var len = m[0].length;
        _state.searchMatches.push({ chIdx: c, start: m.index, end: m.index + Math.max(len, 1) });
        if (len === 0) re.lastIndex = m.index + 1;
        if (_state.searchMatches.length >= 5000) break;
      }
      if (_state.searchMatches.length >= 5000) break;
    }

    var has = _state.searchMatches.length > 0;
    if (els.searchPrev) els.searchPrev.disabled = !has;
    if (els.searchNext) els.searchNext.disabled = !has;

    if (has) {
      _state.searchIdx = 0;
      jumpToSearchMatch(0, false);
    } else {
      renderSearchHighlights();
      if (els.searchCount) {
        els.searchCount.textContent = tr('mdbEpubSearchNone', '0 matches');
      }
    }
  }

  function stepEpubSearch(dir) {
    if (!_state.searchMatches.length) return;
    _state.searchIdx = (_state.searchIdx + dir + _state.searchMatches.length) % _state.searchMatches.length;
    jumpToSearchMatch(_state.searchIdx, true);
  }

  function renderSearchHighlights() {
    var els = getModalEls();
    if (!els.highlightBackdrop || !els.editorText) return;
    var text = els.editorText.value || '';
    var activeMatches = [];
    for (var i = 0; i < _state.searchMatches.length; i++) {
      var m = _state.searchMatches[i];
      if (m.chIdx === _state.activeIdx) {
        activeMatches.push({ start: m.start, end: m.end, isCurrent: i === _state.searchIdx });
      }
    }
    if (!activeMatches.length) {
      els.highlightBackdrop.textContent = '';
      return;
    }
    var parts = [];
    var cursor = 0;
    for (var j = 0; j < activeMatches.length; j++) {
      var am = activeMatches[j];
      if (am.start < cursor || am.start > text.length) continue;
      if (am.start > cursor) {
        parts.push(esc(text.slice(cursor, am.start)));
      }
      var end = Math.min(am.end, text.length);
      parts.push('<mark class="epub-hl' + (am.isCurrent ? ' active' : '') + '">' + esc(text.slice(am.start, end)) + '</mark>');
      cursor = end;
    }
    if (cursor < text.length) {
      parts.push(esc(text.slice(cursor)));
    }
    if (text.endsWith('\n')) parts.push('\n');
    els.highlightBackdrop.innerHTML = parts.join('');
    els.highlightBackdrop.scrollTop = els.editorText.scrollTop;
  }

  function scrollTextareaToPos(ta, pos) {
    if (!ta) return;
    var style = window.getComputedStyle(ta);
    var mirror = document.createElement('div');
    mirror.style.cssText =
      'position:absolute;visibility:hidden;overflow:hidden;white-space:pre-wrap;word-wrap:break-word;box-sizing:border-box;' +
      'width:' + ta.clientWidth + 'px;' +
      'padding:' + style.padding + ';' +
      'font:' + style.font + ';' +
      'line-height:' + style.lineHeight + ';';
    mirror.textContent = ta.value.slice(0, pos);
    document.body.appendChild(mirror);
    var top = mirror.scrollHeight;
    document.body.removeChild(mirror);
    var targetScroll = Math.max(0, top - ta.clientHeight / 3);
    ta.scrollTop = targetScroll;
    var els = getModalEls();
    if (els.highlightBackdrop) {
      els.highlightBackdrop.scrollTop = targetScroll;
    }
  }

  function jumpToSearchMatch(idx, shouldFocusEditor) {
    var match = _state.searchMatches[idx];
    if (!match) return;
    var els = getModalEls();

    if (_state.activeIdx !== match.chIdx) {
      _state.activeIdx = match.chIdx;
      var step1ListEl = document.getElementById('epub-ch-step1-list');
    if (step1ListEl) {
      step1ListEl.addEventListener('click', function (e) {
        var item = e.target.closest('.epub-ch-item[data-step1-ch-idx]');
        if (!item) return;
        var idx = Number(item.getAttribute('data-step1-ch-idx'));
        if (isNaN(idx) || !_state.chapters[idx]) return;
        _state.activeIdx = idx;
        var prev = step1ListEl.querySelector('.epub-ch-item.active');
        if (prev) prev.classList.remove('active');
        item.classList.add('active');
        if (els.list) {
          var prev2 = els.list.querySelector('.epub-ch-item.active');
          if (prev2) prev2.classList.remove('active');
          var next2 = els.list.querySelector('.epub-ch-item[data-ch-idx="' + idx + '"]');
          if (next2) next2.classList.add('active');
        }
        updateSummaryAndEditor();
      });
    }

    if (els.list) {
        var prev = els.list.querySelector('.epub-ch-item.active');
        if (prev) prev.classList.remove('active');
        var next = els.list.querySelector('.epub-ch-item[data-ch-idx="' + match.chIdx + '"]');
        if (next) {
          next.classList.add('active');
          next.scrollIntoView({ block: 'nearest' });
        }
      }
      updateSummaryAndEditor();
    } else {
      renderSearchHighlights();
    }

    if (els.editorText) {
      if (shouldFocusEditor) {
        els.editorText.focus();
      }
      els.editorText.setSelectionRange(match.start, match.end);
      scrollTextareaToPos(els.editorText, match.start);
    }
    if (els.searchCount) {
      els.searchCount.textContent = (idx + 1) + ' / ' + _state.searchMatches.length;
    }
  }

  function extractRegexLiteral(raw) {
    var s = String(raw || '').trim();
    s = s.replace(/^```(?:regex|javascript|js)?\s*/i, '').replace(/```$/i, '').trim();
    var firstLine = s.split('\n')[0].trim();
    var slashMatch = firstLine.match(/\/((?:\\\/|[^/])+)\/([gimsuy]*)/);
    if (slashMatch) {
      return '/' + slashMatch[1] + '/' + slashMatch[2];
    }
    var cleaned = firstLine.replace(/^["'`]|["'`]$/g, '').trim();
    return cleaned ? ('/' + cleaned + '/im') : '';
  }

  async function generateAiRegex() {
    var els = getModalEls();
    var desc = els.aiInput ? els.aiInput.value.trim() : '';
    if (!desc) return;

    if (!root.SlmService || typeof root.SlmService.generateText !== 'function') {
      if (typeof root.showToast === 'function') {
        root.showToast(tr('mdbEpubAiUnavailable', 'Local AI (SlmService) is not available here.'), true);
      }
      return;
    }

    var btn = els.aiGenBtn;
    var origHtml = btn ? btn.innerHTML : '';
    if (btn) {
      btn.disabled = true;
      btn.textContent = tr('mdbEpubAiGenerating', 'Generating…');
    }

    try {
      var res = await root.SlmService.generateText({
        systemPrompt: 'You are a JavaScript RegExp generator. Output ONLY a single valid JavaScript regex literal like /pattern/flags (for example /^(?:PART|Part)\\s+[IVXLCDM]+/im). No explanation, no markdown, no extra text.',
        userPrompt: 'Create a JavaScript regex to match: ' + desc,
        temperature: 0.1,
        doSample: false,
        maxNewTokens: 96,
        promptDownloadIfMissing: true
      });
      if (!res || !res.ok || !res.text) {
        throw new Error((res && res.error) || 'Empty AI response');
      }
      var literal = extractRegexLiteral(res.text);
      if (!literal) throw new Error('Could not parse regex from AI output');
      buildSearchRegex(literal, true); // validate

      _state.lastAiRegex = literal;
      if (els.searchInput) els.searchInput.value = literal;
      if (els.searchRegexChk) els.searchRegexChk.checked = true;
      if (els.aiApplySplitBtn) els.aiApplySplitBtn.classList.remove('hidden');
      runEpubSearch();
    } catch (err) {
      if (typeof root.showToast === 'function') {
        root.showToast(tr('mdbEpubAiErr', 'AI regex error: ') + err.message, true);
      }
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = origHtml;
      }
    }
  }

  document.addEventListener('DOMContentLoaded', bindEvents);

  root.MdbEpubChapterCreator = {
    openFromBook: openFromBook,
    openWithBuffer: openWithBuffer,
    close: closeModal
  };
})(window);
