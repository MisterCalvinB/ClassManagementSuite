// EPUB 3 Exporter for Class Management Tools Document Editor.
// Builds a valid EPUB 3 archive (ZIP with uncompressed mimetype, container.xml,
// content.opf, nav.xhtml, toc.ncx, styles.css, embedded images, and XHTML5 chapters).
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    const JSZip = require('jszip');
    module.exports = factory(JSZip);
  } else {
    root.EpubConverter = factory(root.JSZip);
  }
}(typeof self !== 'undefined' ? self : this, function (JSZip) {
  'use strict';

  const MIME_TO_EXT = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/jpg': 'jpg',
    'image/gif': 'gif',
    'image/webp': 'webp',
    'image/svg+xml': 'svg',
    'image/bmp': 'bmp'
  };

  function escapeXml(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function stripTags(html) {
    return String(html || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/\s+/g, ' ')
      .trim();
  }

  function generateUuid() {
    const hex = '0123456789abcdef';
    const parts = [8, 4, 4, 4, 12];
    return parts.map((len, idx) => {
      let s = '';
      for (let i = 0; i < len; i++) {
        if (idx === 2 && i === 0) s += '4';
        else s += hex[Math.floor(Math.random() * 16)];
      }
      return s;
    }).join('-');
  }

  // Convert common HTML fragments into well-formed XHTML5 body markup.
  function sanitizeToXhtml(html) {
    let out = String(html || '');
    // Strip scripts, iframes, and interactive form controls that break e-readers.
    out = out.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '');
    out = out.replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '');
    out = out.replace(/<noscript\b[^>]*>[\s\S]*?<\/noscript>/gi, '');
    out = out.replace(/<iframe\b[^>]*>[\s\S]*?<\/iframe>/gi, '');
    // Normalize HTML named entities not valid in XML to numeric character references.
    out = out.replace(/&nbsp;/gi, '&#160;');
    out = out.replace(/&mdash;/gi, '&#8212;');
    out = out.replace(/&ndash;/gi, '&#8211;');
    out = out.replace(/&hellip;/gi, '&#8230;');
    out = out.replace(/&laquo;/gi, '&#171;');
    out = out.replace(/&raquo;/gi, '&#187;');
    out = out.replace(/&lsquo;/gi, '&#8216;');
    out = out.replace(/&rsquo;/gi, '&#8217;');
    out = out.replace(/&ldquo;/gi, '&#8220;');
    out = out.replace(/&rdquo;/gi, '&#8221;');
    out = out.replace(/&copy;/gi, '&#169;');
    out = out.replace(/&reg;/gi, '&#174;');
    out = out.replace(/&trade;/gi, '&#8482;');
    out = out.replace(/&times;/gi, '&#215;');
    out = out.replace(/&divide;/gi, '&#247;');
    out = out.replace(/&euro;/gi, '&#8364;');
    // Self-close HTML void elements for strict XHTML5 parsing.
    out = out.replace(/<(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)\b([^>]*?)(?<!\/)>/gi,
      (_, tag, attrs) => '<' + tag.toLowerCase() + attrs + '/>');
    // Fix boolean attributes without values (e.g., disabled, checked, controls) for XML.
    out = out.replace(/\s(checked|disabled|readonly|required|multiple|autofocus|controls|loop|muted|open|selected)(?=[\s/>])/gi,
      (_, attr) => ' ' + attr.toLowerCase() + '="' + attr.toLowerCase() + '"');
    // Escape bare ampersands not starting a valid XML entity reference.
    out = out.replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;');
    return out;
  }

  // Split HTML body into chapters based on heading level ('h1', 'h2', or 'none').
  function splitHtmlIntoChapters(html, splitMode, fallbackTitle) {
    const content = String(html || '').trim();
    const defaultTitle = String(fallbackTitle || 'Document').trim() || 'Document';
    if (!content) {
      return [{ title: defaultTitle, html: '<p></p>' }];
    }
    if (splitMode === 'none') {
      return [{ title: defaultTitle, html: content }];
    }

    const headingRegex = splitMode === 'h1'
      ? /<h1\b[^>]*>[\s\S]*?<\/h1>/gi
      : /<h[12]\b[^>]*>[\s\S]*?<\/h[12]>/gi;

    const matches = [];
    let m;
    while ((m = headingRegex.exec(content)) !== null) {
      matches.push({ index: m.index, raw: m[0] });
    }

    if (matches.length === 0) {
      return [{ title: defaultTitle, html: content }];
    }

    const chapters = [];
    const preamble = content.slice(0, matches[0].index).trim();
    if (preamble && stripTags(preamble)) {
      chapters.push({ title: defaultTitle, html: preamble });
    }

    for (let i = 0; i < matches.length; i++) {
      const start = matches[i].index;
      const end = (i + 1 < matches.length) ? matches[i + 1].index : content.length;
      const chunk = content.slice(start, end).trim();
      const chTitle = stripTags(matches[i].raw) || (defaultTitle + ' ' + (i + 1));
      if (chunk) {
        chapters.push({ title: chTitle, html: chunk });
      }
    }

    return chapters.length > 0 ? chapters : [{ title: defaultTitle, html: content }];
  }

  // Build default clean stylesheet for EPUB readers.
  function buildEpubCss(customCss) {
    const base = [
      'body {',
      '  font-family: Georgia, "Times New Roman", serif;',
      '  line-height: 1.55;',
      '  margin: 1em;',
      '  color: #1f1f1f;',
      '}',
      'h1, h2, h3, h4, h5, h6 {',
      '  font-family: "Helvetica Neue", Arial, sans-serif;',
      '  line-height: 1.25;',
      '  page-break-after: avoid;',
      '  break-after: avoid;',
      '}',
      'h1 { font-size: 1.6em; margin-top: 0.6em; margin-bottom: 0.5em; }',
      'h2 { font-size: 1.3em; margin-top: 1.1em; margin-bottom: 0.4em; }',
      'h3 { font-size: 1.1em; margin-top: 0.9em; margin-bottom: 0.35em; }',
      'p { margin: 0.55em 0; }',
      'img { max-width: 100%; height: auto; }',
      'pre, code { font-family: "Courier New", monospace; font-size: 0.9em; }',
      'pre { background: #f4f4f4; border: 1px solid #d4d4d4; padding: 0.6em; overflow-x: auto; white-space: pre-wrap; }',
      'blockquote { border-left: 3px solid #999; margin: 0.8em 0; padding-left: 0.9em; color: #444; }',
      'table { border-collapse: collapse; width: 100%; margin: 0.8em 0; }',
      'th, td { border: 1px solid #999; padding: 0.35em 0.5em; text-align: left; vertical-align: top; }',
      'th { background: #efefef; font-weight: bold; }',
      'hr { border: none; border-top: 1px solid #bbb; margin: 1.2em 0; }',
      '.page-break, .de-page-break { page-break-after: always; break-after: page; }'
    ].join('\n');

    const extra = String(customCss || '')
      .replace(/@page\s*\{[^}]*\}/gi, '')
      .trim();

    return extra ? (base + '\n\n/* Document styles */\n' + extra + '\n') : (base + '\n');
  }

  function detectImageMime(src, entry) {
    if (entry && entry.mime) return entry.mime;
    if (src && src.startsWith('data:')) {
      const m = src.match(/^data:([^;]+);base64,/);
      if (m) return m[1].toLowerCase();
    }
    const clean = String(src || '').split('?')[0].toLowerCase();
    if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg';
    if (clean.endsWith('.gif')) return 'image/gif';
    if (clean.endsWith('.webp')) return 'image/webp';
    if (clean.endsWith('.svg')) return 'image/svg+xml';
    if (clean.endsWith('.bmp')) return 'image/bmp';
    return 'image/png';
  }

  async function htmlToEpubBuffer(options) {
    const opts = options || {};
    const title = String(opts.title || opts.defaultName || 'Untitled Document').trim() || 'Untitled Document';
    const author = String(opts.author || '').trim();
    const language = String(opts.language || 'en').trim().slice(0, 10) || 'en';
    const splitMode = ['h1', 'h2', 'none'].includes(opts.splitMode) ? opts.splitMode : 'h2';
    const identifier = String(opts.identifier || ('urn:uuid:' + generateUuid()));
    const modified = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');

    const zip = new JSZip();
    // EPUB requires mimetype to be the first entry and stored uncompressed.
    zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });

    zip.file('META-INF/container.xml',
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">\n' +
      '  <rootfiles>\n' +
      '    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>\n' +
      '  </rootfiles>\n' +
      '</container>\n'
    );

    const oebps = zip.folder('OEBPS');
    oebps.file('styles.css', buildEpubCss(opts.css || ''));

    // Collect and embed images from the images map and inline data URIs.
    const rawImages = (opts.images && typeof opts.images === 'object') ? opts.images : {};
    const imgManifest = [];
    const srcToEpubPath = new Map();
    let imgCounter = 1;

    function registerImage(src, base64Data, mime) {
      if (srcToEpubPath.has(src)) return srcToEpubPath.get(src);
      const normMime = (mime || 'image/png').toLowerCase();
      const ext = MIME_TO_EXT[normMime] || 'png';
      const id = 'img-' + String(imgCounter).padStart(3, '0');
      const filename = 'images/' + id + '.' + ext;
      imgCounter++;
      srcToEpubPath.set(src, filename);
      imgManifest.push({ id, href: filename, mediaType: normMime });
      oebps.file(filename, base64Data, { base64: true });
      return filename;
    }

    for (const [src, entry] of Object.entries(rawImages)) {
      if (!entry || !entry.data) continue;
      registerImage(src, entry.data, detectImageMime(src, entry));
    }

    // Extract inline data URIs in HTML and rewrite image src attributes to local EPUB paths.
    let processedHtml = String(opts.html || '');
    processedHtml = processedHtml.replace(/(<img\b[^>]*?\bsrc\s*=\s*)(["'])([^"']+)\2/gi, (full, prefix, quote, src) => {
      if (srcToEpubPath.has(src)) {
        return prefix + quote + srcToEpubPath.get(src) + quote;
      }
      if (src.startsWith('data:')) {
        const match = src.match(/^data:([^;]+);base64,(.+)$/);
        if (match) {
          const epubPath = registerImage(src, match[2], match[1]);
          return prefix + quote + epubPath + quote;
        }
      }
      return full;
    });

    const chapters = splitHtmlIntoChapters(processedHtml, splitMode, title);
    const chapterItems = chapters.map((ch, idx) => {
      const num = String(idx + 1).padStart(3, '0');
      const id = 'chapter-' + num;
      const href = id + '.xhtml';
      const bodyXhtml = sanitizeToXhtml(ch.html);
      const xhtml =
        '<?xml version="1.0" encoding="UTF-8"?>\n' +
        '<!DOCTYPE html>\n' +
        '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="' + escapeXml(language) + '" lang="' + escapeXml(language) + '">\n' +
        '<head>\n' +
        '  <meta charset="UTF-8"/>\n' +
        '  <title>' + escapeXml(ch.title) + '</title>\n' +
        '  <link rel="stylesheet" type="text/css" href="styles.css"/>\n' +
        '</head>\n' +
        '<body>\n' +
        bodyXhtml + '\n' +
        '</body>\n' +
        '</html>\n';
      oebps.file(href, xhtml);
      return { id, href, title: ch.title };
    });

    // EPUB 3 Navigation Document (nav.xhtml).
    const navItemsXml = chapterItems.map(ch =>
      '      <li><a href="' + escapeXml(ch.href) + '">' + escapeXml(ch.title) + '</a></li>'
    ).join('\n');
    const navXhtml =
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<!DOCTYPE html>\n' +
      '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="' + escapeXml(language) + '" lang="' + escapeXml(language) + '">\n' +
      '<head>\n' +
      '  <meta charset="UTF-8"/>\n' +
      '  <title>' + escapeXml(title) + '</title>\n' +
      '  <link rel="stylesheet" type="text/css" href="styles.css"/>\n' +
      '</head>\n' +
      '<body>\n' +
      '  <nav epub:type="toc" id="toc">\n' +
      '    <h1>' + escapeXml(title) + '</h1>\n' +
      '    <ol>\n' +
      navItemsXml + '\n' +
      '    </ol>\n' +
      '  </nav>\n' +
      '</body>\n' +
      '</html>\n';
    oebps.file('nav.xhtml', navXhtml);

    // EPUB 2 NCX fallback for legacy e-readers.
    const ncxPoints = chapterItems.map((ch, idx) =>
      '    <navPoint id="navPoint-' + (idx + 1) + '" playOrder="' + (idx + 1) + '">\n' +
      '      <navLabel><text>' + escapeXml(ch.title) + '</text></navLabel>\n' +
      '      <content src="' + escapeXml(ch.href) + '"/>\n' +
      '    </navPoint>'
    ).join('\n');
    const ncxXml =
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">\n' +
      '  <head>\n' +
      '    <meta name="dtb:uid" content="' + escapeXml(identifier) + '"/>\n' +
      '    <meta name="dtb:depth" content="1"/>\n' +
      '    <meta name="dtb:totalPageCount" content="0"/>\n' +
      '    <meta name="dtb:maxPageNumber" content="0"/>\n' +
      '  </head>\n' +
      '  <docTitle><text>' + escapeXml(title) + '</text></docTitle>\n' +
      '  <navMap>\n' +
      ncxPoints + '\n' +
      '  </navMap>\n' +
      '</ncx>\n';
    oebps.file('toc.ncx', ncxXml);

    // Package document (content.opf).
    const manifestLines = [
      '    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>',
      '    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>',
      '    <item id="css" href="styles.css" media-type="text/css"/>',
      ...chapterItems.map(ch =>
        '    <item id="' + escapeXml(ch.id) + '" href="' + escapeXml(ch.href) + '" media-type="application/xhtml+xml"/>'
      ),
      ...imgManifest.map(img =>
        '    <item id="' + escapeXml(img.id) + '" href="' + escapeXml(img.href) + '" media-type="' + escapeXml(img.mediaType) + '"/>'
      )
    ];
    const spineLines = chapterItems.map(ch =>
      '    <itemref idref="' + escapeXml(ch.id) + '"/>'
    );
    const opfXml =
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">\n' +
      '  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">\n' +
      '    <dc:identifier id="uid">' + escapeXml(identifier) + '</dc:identifier>\n' +
      '    <dc:title>' + escapeXml(title) + '</dc:title>\n' +
      (author ? '    <dc:creator>' + escapeXml(author) + '</dc:creator>\n' : '') +
      '    <dc:language>' + escapeXml(language) + '</dc:language>\n' +
      '    <meta property="dcterms:modified">' + escapeXml(modified) + '</meta>\n' +
      '  </metadata>\n' +
      '  <manifest>\n' +
      manifestLines.join('\n') + '\n' +
      '  </manifest>\n' +
      '  <spine toc="ncx">\n' +
      spineLines.join('\n') + '\n' +
      '  </spine>\n' +
      '</package>\n';
    oebps.file('content.opf', opfXml);

    return zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 }
    });
  }

  return {
    htmlToEpubBuffer,
    splitHtmlIntoChapters,
    sanitizeToXhtml
  };
}));
