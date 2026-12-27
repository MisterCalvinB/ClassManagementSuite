(function (root) {
  'use strict';

  var modules = root.WysiwygModules = root.WysiwygModules || {};

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function sanitizeHtml(html) {
    if (!html) return '';
    return String(html)
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
      .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, '')
      .replace(/<object\b[^<]*(?:(?!<\/object>)<[^<]*)*<\/object>/gi, '')
      .replace(/<embed\b[^>]*>/gi, '')
      .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1=$2#$2');
  }

  function hasRichFormatting(str) {
    if (!str || typeof str !== 'string') return false;
    return (
      /(\*\*|__|\*|_|~~|==|\^|~|`|\[.+\]\(.+\)|<[a-z\/][\s\S]*>|\$\$[\s\S]*\$\$|\$[^$\n]+\$)/i.test(str) ||
      /^\s{0,3}#{1,6}\s+\S/m.test(str) ||
      /^\s*[-*+]\s+\S/m.test(str) ||
      /^\s*\d+\.\s+\S/m.test(str) ||
      /```[\s\S]*?```/.test(str) ||
      /^\s{0,3}(?:---|\*\*\*|___)\s*$/m.test(str) ||
      /^\s*\|.+\|\s*\n\s*\|[\s:\-|]+\|/m.test(str) ||
      /^\s*>\s+/m.test(str)
    );
  }

  function renderKatexPlaceholders(text) {
    var tokens = [];
    if (!root.katex || typeof root.katex.renderToString !== 'function') {
      return { text: text, tokens: tokens };
    }

    var out = text.replace(/\$\$([\s\S]+?)\$\$/g, function (_, expr) {
      var idx = tokens.length;
      try {
        tokens.push(root.katex.renderToString(expr.trim(), { displayMode: true, throwOnError: false }));
      } catch (_) {
        tokens.push('<code>' + escapeHtml(expr) + '</code>');
      }
      return '@@WY_KATEX_' + idx + '@@';
    });

    out = out.replace(/\$([^$\n]+?)\$/g, function (_, expr) {
      var idx = tokens.length;
      try {
        tokens.push(root.katex.renderToString(expr.trim(), { displayMode: false, throwOnError: false }));
      } catch (_) {
        tokens.push('<code>' + escapeHtml(expr) + '</code>');
      }
      return '@@WY_KATEX_' + idx + '@@';
    });

    return { text: out, tokens: tokens };
  }

  function restoreKatexPlaceholders(html, tokens) {
    if (!tokens || !tokens.length) return html;
    return html.replace(/@@WY_KATEX_(\d+)@@/g, function (_, idxStr) {
      var idx = parseInt(idxStr, 10);
      return tokens[idx] != null ? tokens[idx] : '';
    });
  }

  function renderPreview(raw, syntax, options) {
    var opts = options || {};
    var src = String(raw == null ? '' : raw);
    if (!src.trim()) return '';
    if (syntax === 'plain') {
      return escapeHtml(src).replace(/\n/g, '<br>');
    }
    if (syntax === 'html') {
      var sanitized = sanitizeHtml(src);
      return opts.highlightBlanks
        ? sanitized.replace(/\[([^\]]+)\]/g, '<span class="wy-preview-blank">[$1]</span>')
        : sanitized;
    }

    var processed = src;
    var katexData = renderKatexPlaceholders(processed);
    processed = katexData.text;

    // Extended inline syntax (highlight, blank pills)
    processed = processed.replace(/==([^=\n]+)==/g, '<mark>$1</mark>');
    if (opts.highlightBlanks) {
      processed = processed.replace(/\[([^\]]+)\](?!\()/g, '<span class="wy-preview-blank">[$1]</span>');
    }

    var html = '';
    if (root.marked && typeof root.marked.parse === 'function') {
      try {
        html = root.marked.parse(processed, { breaks: true, gfm: true });
      } catch (_) {
        html = escapeHtml(processed).replace(/\n/g, '<br>');
      }
    } else {
      html = escapeHtml(processed)
        .replace(/\*\*([\s\S]*?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*([^*\n]+)\*/g, '<em>$1</em>')
        .replace(/~~([\s\S]*?)~~/g, '<s>$1</s>')
        .replace(/`([^`\n]+)`/g, '<code>$1</code>')
        .replace(/\n/g, '<br>');
    }

    html = sanitizeHtml(html);
    return restoreKatexPlaceholders(html, katexData.tokens);
  }

  modules.preview = {
    escapeHtml: escapeHtml,
    sanitizeHtml: sanitizeHtml,
    hasRichFormatting: hasRichFormatting,
    renderPreview: renderPreview
  };
})(typeof window !== 'undefined' ? window : globalThis);
