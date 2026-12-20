(function (root) {
  'use strict';

  var CRC32_TABLE = (function () {
    var t = new Uint32Array(256);
    for (var i = 0; i < 256; i++) {
      var c = i;
      for (var j = 0; j < 8; j++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      t[i] = c;
    }
    return t;
  })();

  function crc32(bytes) {
    var crc = 0xffffffff;
    for (var i = 0; i < bytes.length; i++) {
      crc = (crc >>> 8) ^ CRC32_TABLE[(crc ^ bytes[i]) & 0xff];
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function msToDosDateTime(ms) {
    var d = new Date(Number(ms) || Date.now());
    var year = d.getFullYear();
    if (year < 1980) year = 1980;
    if (year > 2107) year = 2107;
    var dosTime = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2);
    var dosDate = ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    return { dosTime: dosTime, dosDate: dosDate };
  }

  async function deflateRaw(bytes) {
    if (typeof CompressionStream === 'undefined') return null;
    var cs = new CompressionStream('deflate-raw');
    var writer = cs.writable.getWriter();
    writer.write(bytes);
    writer.close();
    var resp = new Response(cs.readable);
    var ab = await resp.arrayBuffer();
    return new Uint8Array(ab);
  }

  async function buildZipBlob(entries) {
    var encoder = new TextEncoder();
    var localParts = [];
    var centralParts = [];
    var offset = 0;
    var dos = msToDosDateTime(Date.now());

    for (var i = 0; i < entries.length; i++) {
      var entry = entries[i];
      var nameBytes = encoder.encode(entry.name);
      var raw = entry.data instanceof Uint8Array ? entry.data : encoder.encode(String(entry.data || ''));
      var method = 0;
      var payload = raw;

      if (!entry.store && raw.length > 0) {
        var compressed = await deflateRaw(raw);
        if (compressed && compressed.length < raw.length) {
          method = 8;
          payload = compressed;
        }
      }

      var crc = crc32(raw);

      var local = new Uint8Array(30 + nameBytes.length);
      var lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);
      lv.setUint16(6, 0x0800, true);
      lv.setUint16(8, method, true);
      lv.setUint16(10, dos.dosTime, true);
      lv.setUint16(12, dos.dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, payload.length, true);
      lv.setUint32(22, raw.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);

      localParts.push(local, payload);

      var central = new Uint8Array(46 + nameBytes.length);
      var cv = new DataView(central.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, method, true);
      cv.setUint16(12, dos.dosTime, true);
      cv.setUint16(14, dos.dosDate, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, payload.length, true);
      cv.setUint32(24, raw.length, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      central.set(nameBytes, 46);

      centralParts.push(central);
      offset += local.length + payload.length;
    }

    var cdSize = centralParts.reduce(function (sum, p) { return sum + p.length; }, 0);
    var eocd = new Uint8Array(22);
    var ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, cdSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    var totalSize = offset + cdSize + eocd.length;
    var out = new Uint8Array(totalSize);
    var cursor = 0;
    for (var l = 0; l < localParts.length; l++) {
      out.set(localParts[l], cursor);
      cursor += localParts[l].length;
    }
    for (var c = 0; c < centralParts.length; c++) {
      out.set(centralParts[c], cursor);
      cursor += centralParts[c].length;
    }
    out.set(eocd, cursor);
    return new Blob([out], { type: 'application/epub+zip' });
  }

  function escXml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function formatInlineMarkdown(text) {
    var s = escXml(text);
    s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/\*([^*]+)\*/g, '<em>$1</em>');
    return s;
  }

  function markdownToXhtml(title, markdown, cssHrefs) {
    var lines = String(markdown || '').replace(/\r\n/g, '\n').split('\n');
    var bodyParts = [];
    var inList = false;
    var inCode = false;
    var codeBuf = [];
    var paraBuf = [];

    function flushPara() {
      if (!paraBuf.length) return;
      bodyParts.push('<p>' + formatInlineMarkdown(paraBuf.join(' ')) + '</p>');
      paraBuf = [];
    }
    function closeList() {
      if (!inList) return;
      bodyParts.push('</ul>');
      inList = false;
    }

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var trimmed = line.trim();

      if (trimmed.indexOf('```') === 0) {
        flushPara();
        closeList();
        if (inCode) {
          bodyParts.push('<pre><code>' + escXml(codeBuf.join('\n')) + '</code></pre>');
          codeBuf = [];
          inCode = false;
        } else {
          inCode = true;
        }
        continue;
      }
      if (inCode) {
        codeBuf.push(line);
        continue;
      }

      if (!trimmed) {
        flushPara();
        closeList();
        continue;
      }

      var hMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
      if (hMatch) {
        flushPara();
        closeList();
        var lvl = hMatch[1].length;
        bodyParts.push('<h' + lvl + '>' + formatInlineMarkdown(hMatch[2]) + '</h' + lvl + '>');
        continue;
      }

      if (/^---+$/.test(trimmed)) {
        flushPara();
        closeList();
        bodyParts.push('<hr/>');
        continue;
      }

      if (trimmed.indexOf('> ') === 0) {
        flushPara();
        closeList();
        bodyParts.push('<blockquote><p>' + formatInlineMarkdown(trimmed.slice(2)) + '</p></blockquote>');
        continue;
      }

      if (/^[-*]\s+/.test(trimmed)) {
        flushPara();
        if (!inList) {
          bodyParts.push('<ul>');
          inList = true;
        }
        bodyParts.push('<li>' + formatInlineMarkdown(trimmed.replace(/^[-*]\s+/, '')) + '</li>');
        continue;
      }

      closeList();
      paraBuf.push(trimmed);
    }
    flushPara();
    closeList();
    if (inCode && codeBuf.length) {
      bodyParts.push('<pre><code>' + escXml(codeBuf.join('\n')) + '</code></pre>');
    }

    if (!bodyParts.length || !/^<h1\b/i.test(bodyParts[0])) {
      bodyParts.unshift('<h1>' + escXml(title || 'Chapter') + '</h1>');
    }

    var linksHtml = (cssHrefs || []).map(function (href) {
      return '  <link rel="stylesheet" type="text/css" href="' + escXml(href) + '"/>';
    }).join('\n');

    return (
      '<?xml version="1.0" encoding="utf-8"?>\n' +
      '<!DOCTYPE html>\n' +
      '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">\n' +
      '<head>\n' +
      '  <meta charset="utf-8"/>\n' +
      '  <title>' + escXml(title || 'Chapter') + '</title>\n' +
      (linksHtml ? linksHtml + '\n' : '') +
      '</head>\n' +
      '<body>\n' +
      bodyParts.join('\n') + '\n' +
      '</body>\n' +
      '</html>\n'
    );
  }

  function buildNavXhtml(bookTitle, chapterSpecs) {
    var items = chapterSpecs.map(function (ch) {
      return '      <li><a href="' + escXml(ch.href) + '">' + escXml(ch.title) + '</a></li>';
    }).join('\n');
    return (
      '<?xml version="1.0" encoding="utf-8"?>\n' +
      '<!DOCTYPE html>\n' +
      '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">\n' +
      '<head>\n' +
      '  <meta charset="utf-8"/>\n' +
      '  <title>' + escXml(bookTitle || 'Table of Contents') + '</title>\n' +
      '</head>\n' +
      '<body>\n' +
      '  <nav epub:type="toc" id="toc">\n' +
      '    <h1>' + escXml(bookTitle || 'Table of Contents') + '</h1>\n' +
      '    <ol>\n' +
      items + '\n' +
      '    </ol>\n' +
      '  </nav>\n' +
      '</body>\n' +
      '</html>\n'
    );
  }

  function buildTocNcx(bookTitle, chapterSpecs) {
    var navPoints = chapterSpecs.map(function (ch, idx) {
      var n = idx + 1;
      return (
        '    <navPoint id="navPoint-' + n + '" playOrder="' + n + '">\n' +
        '      <navLabel><text>' + escXml(ch.title) + '</text></navLabel>\n' +
        '      <content src="' + escXml(ch.href) + '"/>\n' +
        '    </navPoint>'
      );
    }).join('\n');
    return (
      '<?xml version="1.0" encoding="utf-8"?>\n' +
      '<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">\n' +
      '  <head>\n' +
      '    <meta name="dtb:uid" content="cmt-epub-uid"/>\n' +
      '    <meta name="dtb:depth" content="1"/>\n' +
      '  </head>\n' +
      '  <docTitle><text>' + escXml(bookTitle || 'Book') + '</text></docTitle>\n' +
      '  <navMap>\n' +
      navPoints + '\n' +
      '  </navMap>\n' +
      '</ncx>\n'
    );
  }

  function buildDefaultOpf(bookTitle, chapterSpecs, navHref, ncxHref) {
    var manifestItems = [
      '    <item id="cmt_nav" href="' + escXml(navHref) + '" media-type="application/xhtml+xml" properties="nav"/>',
      '    <item id="cmt_ncx" href="' + escXml(ncxHref) + '" media-type="application/x-dtbncx+xml"/>'
    ];
    var spineItems = [];
    chapterSpecs.forEach(function (ch) {
      manifestItems.push('    <item id="' + escXml(ch.id) + '" href="' + escXml(ch.href) + '" media-type="application/xhtml+xml"/>');
      spineItems.push('    <itemref idref="' + escXml(ch.id) + '"/>');
    });
    return (
      '<?xml version="1.0" encoding="utf-8"?>\n' +
      '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="BookId">\n' +
      '  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">\n' +
      '    <dc:identifier id="BookId">urn:uuid:' + escXml(Date.now()) + '</dc:identifier>\n' +
      '    <dc:title>' + escXml(bookTitle || 'Book') + '</dc:title>\n' +
      '    <dc:language>en</dc:language>\n' +
      '  </metadata>\n' +
      '  <manifest>\n' +
      manifestItems.join('\n') + '\n' +
      '  </manifest>\n' +
      '  <spine toc="cmt_ncx">\n' +
      spineItems.join('\n') + '\n' +
      '  </spine>\n' +
      '</package>\n'
    );
  }

  function updateExistingOpf(opfXml, oldSpineIds, chapterSpecs, navHref, ncxHref, hasNav, hasNcx) {
    var parser = new DOMParser();
    var doc = parser.parseFromString(opfXml, 'application/xml');
    var manifest = doc.querySelector('manifest');
    var spine = doc.querySelector('spine');
    if (!manifest || !spine) return null;

    var ns = doc.documentElement.namespaceURI || 'http://www.idpf.org/2007/opf';
    var items = manifest.querySelectorAll('item');
    for (var i = items.length - 1; i >= 0; i--) {
      var id = items[i].getAttribute('id') || '';
      if (oldSpineIds[id]) {
        manifest.removeChild(items[i]);
      }
    }

    if (!hasNav) {
      var navEl = doc.createElementNS(ns, 'item');
      navEl.setAttribute('id', 'cmt_nav');
      navEl.setAttribute('href', navHref);
      navEl.setAttribute('media-type', 'application/xhtml+xml');
      navEl.setAttribute('properties', 'nav');
      manifest.appendChild(navEl);
    }
    if (!hasNcx) {
      var ncxEl = doc.createElementNS(ns, 'item');
      ncxEl.setAttribute('id', 'cmt_ncx');
      ncxEl.setAttribute('href', ncxHref);
      ncxEl.setAttribute('media-type', 'application/x-dtbncx+xml');
      manifest.appendChild(ncxEl);
      spine.setAttribute('toc', 'cmt_ncx');
    }

    while (spine.firstChild) spine.removeChild(spine.firstChild);

    chapterSpecs.forEach(function (ch) {
      var itemEl = doc.createElementNS(ns, 'item');
      itemEl.setAttribute('id', ch.id);
      itemEl.setAttribute('href', ch.href);
      itemEl.setAttribute('media-type', 'application/xhtml+xml');
      manifest.appendChild(itemEl);

      var refEl = doc.createElementNS(ns, 'itemref');
      refEl.setAttribute('idref', ch.id);
      spine.appendChild(refEl);
    });

    return new XMLSerializer().serializeToString(doc);
  }

  async function buildEpubBlob(opts) {
    var bookTitle = opts.bookTitle || 'Book';
    var chapters = (opts.chapters || []).filter(function (c) { return c.selected && String(c.markdown || '').trim(); });
    var origEntries = opts.rawEntries || []; // [{ name, data: Uint8Array }]
    var opfPath = opts.opfPath || 'OEBPS/content.opf';
    var opfDir = opfPath.indexOf('/') !== -1 ? opfPath.slice(0, opfPath.lastIndexOf('/')) : '';
    var prefix = opfDir ? (opfDir + '/') : '';
    var navPath = opts.navPath || (prefix + 'nav.xhtml');
    var ncxPath = opts.ncxPath || (prefix + 'toc.ncx');
    var navHref = opfDir && navPath.indexOf(prefix) === 0 ? navPath.slice(prefix.length) : navPath;
    var ncxHref = opfDir && ncxPath.indexOf(prefix) === 0 ? ncxPath.slice(prefix.length) : ncxPath;
    var cssHrefs = opts.cssHrefs || [];
    var spinePathSet = opts.spinePathSet || {};
    var oldSpineIds = opts.oldSpineIds || {};

    var chapterSpecs = chapters.map(function (ch, idx) {
      var num = String(idx + 1).padStart(3, '0');
      var href = 'cmt_ch_' + num + '.xhtml';
      return {
        id: 'cmt_ch_' + num,
        href: href,
        fullPath: prefix + href,
        title: ch.title || ('Chapter ' + (idx + 1)),
        markdown: ch.markdown || ''
      };
    });

    var skipPaths = {};
    skipPaths['mimetype'] = true;
    skipPaths[opfPath] = true;
    skipPaths[navPath] = true;
    skipPaths[ncxPath] = true;
    Object.keys(spinePathSet).forEach(function (sp) { skipPaths[sp] = true; });
    chapterSpecs.forEach(function (cs) { skipPaths[cs.fullPath] = true; });

    var encoder = new TextEncoder();
    var outEntries = [];

    // 1. mimetype MUST be first and uncompressed
    outEntries.push({
      name: 'mimetype',
      data: encoder.encode('application/epub+zip'),
      store: true
    });

    // 2. Preserve untouched assets (images, fonts, CSS, META-INF/container.xml, etc.)
    var hasContainer = false;
    for (var i = 0; i < origEntries.length; i++) {
      var oe = origEntries[i];
      if (!oe || !oe.name || skipPaths[oe.name] || /\/$/.test(oe.name)) continue;
      if (oe.name === 'META-INF/container.xml') hasContainer = true;
      outEntries.push({ name: oe.name, data: oe.data, store: false });
    }

    if (!hasContainer) {
      var containerXml =
        '<?xml version="1.0" encoding="utf-8"?>\n' +
        '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">\n' +
        '  <rootfiles>\n' +
        '    <rootfile full-path="' + escXml(opfPath) + '" media-type="application/oebps-package+xml"/>\n' +
        '  </rootfiles>\n' +
        '</container>\n';
      outEntries.push({ name: 'META-INF/container.xml', data: encoder.encode(containerXml), store: false });
    }

    // 3. Updated OPF
    var updatedOpf = opts.opfXml
      ? updateExistingOpf(opts.opfXml, oldSpineIds, chapterSpecs, navHref, ncxHref, Boolean(opts.navPath), Boolean(opts.ncxPath))
      : null;
    if (!updatedOpf) {
      updatedOpf = buildDefaultOpf(bookTitle, chapterSpecs, navHref, ncxHref);
    }
    outEntries.push({ name: opfPath, data: encoder.encode(updatedOpf), store: false });

    // 4. Updated NAV & NCX
    outEntries.push({ name: navPath, data: encoder.encode(buildNavXhtml(bookTitle, chapterSpecs)), store: false });
    outEntries.push({ name: ncxPath, data: encoder.encode(buildTocNcx(bookTitle, chapterSpecs)), store: false });

    // 5. Chapter XHTML files
    chapterSpecs.forEach(function (ch) {
      var xhtml = markdownToXhtml(ch.title, ch.markdown, cssHrefs);
      outEntries.push({ name: ch.fullPath, data: encoder.encode(xhtml), store: false });
    });

    return await buildZipBlob(outEntries);
  }

  root.MdbEpubWriter = {
    buildEpubBlob: buildEpubBlob
  };
})(window);
