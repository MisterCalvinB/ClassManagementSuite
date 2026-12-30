/**
 * js/manage-database/word-list-parser.js
 * Shared word-list separator parser and website HTML word extractor for Manage Database.
 * Used by both Quick Word List Creator (qwl-words-input) and Add Record -> Words tab (ff-_wordLines).
 */
(function (root) {
  'use strict';

  var VALID_SEPARATORS = ['auto', 'newline', 'comma', 'semicolon', 'space', 'all', 'custom'];

  var BLOCK_TAGS = new Set([
    'address', 'article', 'aside', 'blockquote', 'br', 'dd', 'details', 'div', 'dl', 'dt',
    'fieldset', 'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    'header', 'hgroup', 'hr', 'li', 'main', 'nav', 'ol', 'p', 'pre', 'section', 'summary',
    'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'ul', 'caption', 'option'
  ]);

  var STRIP_TAGS = new Set([
    'script', 'style', 'noscript', 'svg', 'template', 'iframe', 'head', 'meta', 'link',
    'object', 'embed', 'canvas', 'audio', 'video'
  ]);

  function normalizeSeparator(sep) {
    var s = String(sep || 'auto').toLowerCase();
    return VALID_SEPARATORS.indexOf(s) !== -1 ? s : 'auto';
  }

  function escapeRegExp(str) {
    return String(str || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function stripLeadingBullet(item) {
    return String(item || '').replace(/^\s*(?:[-*\u2022]|\d+[.)])\s+/, '');
  }

  var OUTER_PUNCT_RE = null;
  try {
    OUTER_PUNCT_RE = new RegExp('^[^\\p{L}\\p{M}\\p{N}]+|[^\\p{L}\\p{M}\\p{N}]+$', 'gu');
  } catch (_) {
    OUTER_PUNCT_RE = /^[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~«»“”‘’„…—–·•\s]+|[!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~«»“”‘’„…—–·•\s]+$/g;
  }

  function stripOuterPunctuation(item) {
    return String(item || '').replace(OUTER_PUNCT_RE, '');
  }

  /**
   * Parse raw text into words according to the chosen separator.
   * Returns { words: string[], mode: string }.
   */
  function parseWords(rawText, options) {
    var text = String(rawText || '');
    if (!text.trim()) return { words: [], mode: 'line' };

    var opts = (typeof options === 'string') ? { separator: options } : (options || {});
    var sep = normalizeSeparator(opts.separator);
    var customSep = typeof opts.customSeparator === 'string' ? opts.customSeparator : '';
    var stripBullets = opts.stripBullets !== false;

    var parts = [];
    var mode = 'line';

    if (sep === 'newline') {
      parts = text.split(/\r?\n+/);
      mode = 'line';
    } else if (sep === 'comma') {
      parts = text.split(/,+/);
      mode = 'comma';
    } else if (sep === 'semicolon') {
      parts = text.split(/;+/);
      mode = 'semicolon';
    } else if (sep === 'space') {
      parts = text.split(/\s+/);
      mode = 'space';
      stripBullets = false;
    } else if (sep === 'all') {
      parts = text.split(/[\r\n,;\s]+/);
      mode = 'mixed';
      stripBullets = false;
    } else if (sep === 'custom') {
      if (customSep) {
        parts = text.split(new RegExp(escapeRegExp(customSep), 'g'));
        mode = 'custom';
      } else {
        parts = text.split(/[\r\n,;]+/);
        mode = 'mixed';
      }
    } else {
      // 'auto': newlines, commas, semicolons (preserves multi-word phrases)
      var hasNewline = /\r?\n/.test(text);
      var hasComma = text.indexOf(',') !== -1;
      var hasSemi = text.indexOf(';') !== -1;
      var kindCount = (hasNewline ? 1 : 0) + (hasComma ? 1 : 0) + (hasSemi ? 1 : 0);
      if (kindCount > 1) mode = 'mixed';
      else if (hasComma) mode = 'comma';
      else if (hasSemi) mode = 'semicolon';
      else mode = 'line';
      parts = text.split(/[\r\n,;]+/);
    }

    var out = [];
    var stripPunct = opts.stripPunctuation !== false;
    for (var i = 0; i < parts.length; i++) {
      var item = String(parts[i] || '');
      if (stripBullets && (sep === 'auto' || sep === 'newline')) {
        item = stripLeadingBullet(item);
      }
      if (stripPunct) {
        item = stripOuterPunctuation(item);
      }
      item = item.replace(/\s+/g, ' ').trim();
      if (item) out.push(item);
    }
    return { words: out, mode: mode };
  }

  /**
   * Join an array of words using the delimiter matching the selected separator.
   */
  function joinWords(words, separator, customSeparator) {
    var list = Array.isArray(words) ? words : [];
    var sep = normalizeSeparator(separator);
    if (sep === 'comma') return list.join(', ');
    if (sep === 'semicolon') return list.join('; ');
    if (sep === 'space') return list.join(' ');
    if (sep === 'custom' && typeof customSeparator === 'string' && customSeparator.length > 0) {
      return list.join(customSeparator);
    }
    return list.join('\n');
  }

  /**
   * Walk DOM node and collect visible text with whitespace inserted at block boundaries.
   */
  function collectVisibleText(node, chunks) {
    if (!node) return;
    if (node.nodeType === 3) {
      var txt = node.nodeValue;
      if (txt && txt.trim()) chunks.push(txt);
      return;
    }
    if (node.nodeType !== 1) return;
    var tag = node.tagName ? node.tagName.toLowerCase() : '';
    if (STRIP_TAGS.has(tag)) return;
    var isBlock = BLOCK_TAGS.has(tag);
    if (isBlock) chunks.push(' ');
    var child = node.firstChild;
    while (child) {
      collectVisibleText(child, chunks);
      child = child.nextSibling;
    }
    if (isBlock) chunks.push(' ');
  }

  function stripAngleBracketTags(text) {
    if (!text) return '';
    return String(text)
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&lt;[^&\r\n]*?&gt;/gi, ' ');
  }

  /**
   * Extract visible words from raw HTML safely (no scripts executed).
   * Returns { words: string[], totalFound: number, uniqueCount: number, title: string }.
   */
  function extractWordsFromHtml(html, options) {
    var opts = options || {};
    var minLength = (typeof opts.minLength === 'number' && opts.minLength >= 1) ? opts.minLength : 2;
    var dedupe = opts.dedupe !== false;

    var raw = String(html || '');
    if (!raw.trim()) {
      return { words: [], totalFound: 0, uniqueCount: 0, title: '' };
    }

    var cleanedRaw = raw
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|noscript|svg|template|iframe)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ');

    var text = '';
    var title = '';
    if (typeof DOMParser === 'function') {
      var parser = new DOMParser();
      var doc = parser.parseFromString(cleanedRaw, 'text/html');
      title = stripAngleBracketTags(doc && doc.title ? String(doc.title) : '').trim();
      var chunks = [];
      collectVisibleText(doc && doc.body ? doc.body : doc && doc.documentElement, chunks);
      text = stripAngleBracketTags(chunks.join(' '));
    } else {
      text = stripAngleBracketTags(cleanedRaw);
    }

    var matches;
    try {
      var wordRe = new RegExp("[\\p{L}\\p{M}]+(?:['’\\-][\\p{L}\\p{M}]+)*", 'gu');
      matches = text.match(wordRe) || [];
    } catch (_) {
      matches = text.match(/[A-Za-zÀ-ÖØ-öø-ÿ]+(?:['’\-][A-Za-zÀ-ÖØ-öø-ÿ]+)*/g) || [];
    }

    var totalFound = 0;
    var seen = new Set();
    var words = [];
    for (var i = 0; i < matches.length; i++) {
      var w = String(matches[i] || '').replace(/^['’\-]+|['’\-]+$/g, '').trim();
      if (!w || w.length < minLength) continue;
      totalFound++;
      if (dedupe) {
        var key = w.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
      }
      words.push(w);
    }

    return {
      words: words,
      totalFound: totalFound,
      uniqueCount: words.length,
      title: title
    };
  }

  function normalizeWebsiteUrl(rawUrl) {
    var u = String(rawUrl || '').trim();
    if (!u) return '';
    if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(u)) {
      u = 'https://' + u;
    }
    return u;
  }

  /**
   * Fetch a website's HTML via Electron bridge (bypasses CORS safely) or browser fetch fallback,
   * and extract its visible words.
   */
  async function fetchWebsiteWords(rawUrl, options) {
    var url = normalizeWebsiteUrl(rawUrl);
    if (!url) {
      return { ok: false, errorKey: 'mdbUrlErrEmpty', error: 'Please enter a website URL.' };
    }

    var parsed;
    try {
      parsed = new URL(url);
    } catch (_) {
      return { ok: false, errorKey: 'mdbUrlErrInvalid', error: 'Invalid URL format.' };
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, errorKey: 'mdbUrlErrProtocol', error: 'Only http:// and https:// URLs are supported.' };
    }

    var res = null;
    try {
      var desktop = root.Desktop || root.electronBridge || null;
      if (desktop && typeof desktop.fetchUrl === 'function') {
        res = await desktop.fetchUrl({ url: parsed.href, mode: 'html' });
      } else {
        var resp = await fetch(parsed.href, { method: 'GET', cache: 'no-cache' });
        if (!resp.ok) {
          return { ok: false, error: 'HTTP ' + resp.status + (resp.statusText ? ' ' + resp.statusText : '') };
        }
        var htmlText = await resp.text();
        res = { ok: true, content: htmlText, status: resp.status };
      }
    } catch (err) {
      return { ok: false, error: (err && err.message) ? err.message : String(err) };
    }

    if (!res || !res.ok) {
      if (res && res.status === 403) {
        return {
          ok: false,
          status: 403,
          errorKey: 'mdbUrlErrForbidden',
          error: 'HTTP 403 Forbidden: this site blocks automated requests or requires sign-in. Copy and paste the text from your browser instead.'
        };
      }
      return { ok: false, error: (res && res.error) ? res.error : 'Failed to fetch website.' };
    }

    var content = typeof res.content === 'string' ? res.content : (typeof res.data === 'string' ? res.data : '');
    var extracted = extractWordsFromHtml(content, options);
    if (!extracted.words.length) {
      return { ok: false, errorKey: 'mdbUrlErrNoWords', error: 'No readable words found on this page.', url: parsed.href, title: extracted.title };
    }

    return {
      ok: true,
      url: parsed.href,
      title: extracted.title,
      words: extracted.words,
      totalFound: extracted.totalFound,
      uniqueCount: extracted.uniqueCount
    };
  }

  /**
   * Build localized <option> markup for separator <select> elements.
   */
  function buildSeparatorOptionsHtml(selected, trFn) {
    var sel = normalizeSeparator(selected);
    var t = typeof trFn === 'function' ? trFn : function (_k, fb) { return fb; };
    var defs = [
      { value: 'auto', label: t('mdbSepAuto', 'Auto (lines, commas, ;)') },
      { value: 'newline', label: t('mdbSepNewline', 'New line') },
      { value: 'comma', label: t('mdbSepComma', 'Comma (,)') },
      { value: 'semicolon', label: t('mdbSepSemicolon', 'Semicolon (;)') },
      { value: 'space', label: t('mdbSepSpace', 'Space') },
      { value: 'all', label: t('mdbSepAll', 'All (lines, , ; space)') },
      { value: 'custom', label: t('mdbSepCustom', 'Custom...') }
    ];
    return defs.map(function (d) {
      return '<option value="' + d.value + '"' + (d.value === sel ? ' selected' : '') + '>'
        + d.label.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
        + '</option>';
    }).join('');
  }

  root.MdbWordListParser = {
    VALID_SEPARATORS: VALID_SEPARATORS,
    normalizeSeparator: normalizeSeparator,
    parseWords: parseWords,
    joinWords: joinWords,
    extractWordsFromHtml: extractWordsFromHtml,
    fetchWebsiteWords: fetchWebsiteWords,
    buildSeparatorOptionsHtml: buildSeparatorOptionsHtml
  };
})(typeof window !== 'undefined' ? window : globalThis);
