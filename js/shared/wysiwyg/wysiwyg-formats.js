(function (root) {
  'use strict';

  var modules = root.WysiwygModules = root.WysiwygModules || {};

  function applyWrapRule(value, start, end, openToken, closeToken, placeholder, altPairs) {
    var val = String(value == null ? '' : value);
    var s = typeof start === 'number' ? start : 0;
    var e = typeof end === 'number' ? end : s;
    var before = val.slice(0, s);
    var selected = val.slice(s, e);
    var after = val.slice(e);

    var open = String(openToken || '');
    var close = String(closeToken != null ? closeToken : open);
    var pairs = [[open, close]];
    if (Array.isArray(altPairs)) {
      altPairs.forEach(function (p) {
        if (Array.isArray(p) && p.length === 2) pairs.push(p);
      });
    }

    // 1. Check if selection itself is wrapped by open/close (or altPairs)
    for (var i = 0; i < pairs.length; i++) {
      var po = pairs[i][0];
      var pc = pairs[i][1];
      if (po && pc && selected.length >= po.length + pc.length && selected.startsWith(po) && selected.endsWith(pc)) {
        var unwrapped = selected.slice(po.length, selected.length - pc.length);
        return {
          value: before + unwrapped + after,
          selStart: s,
          selEnd: s + unwrapped.length
        };
      }
    }

    // 2. Check if surrounding text immediately wraps the selection
    for (var j = 0; j < pairs.length; j++) {
      var so = pairs[j][0];
      var sc = pairs[j][1];
      if (so && sc && before.endsWith(so) && after.startsWith(sc)) {
        return {
          value: before.slice(0, before.length - so.length) + selected + after.slice(sc.length),
          selStart: s - so.length,
          selEnd: e - so.length
        };
      }
    }

    var inner = selected || (placeholder != null ? String(placeholder) : '');
    var nextVal = before + open + inner + close + after;
    return {
      value: nextVal,
      selStart: s + open.length,
      selEnd: s + open.length + inner.length
    };
  }

  function getLineBounds(value, start, end) {
    var lineStart = value.lastIndexOf('\n', Math.max(0, start - 1));
    lineStart = lineStart === -1 ? 0 : lineStart + 1;
    var searchEnd = end > start && value[end - 1] === '\n' ? end - 1 : end;
    var lineEnd = value.indexOf('\n', searchEnd);
    if (lineEnd === -1) lineEnd = value.length;
    return { lineStart: lineStart, lineEnd: lineEnd };
  }

  function transformLines(value, start, end, fn) {
    var val = String(value == null ? '' : value);
    var s = typeof start === 'number' ? start : 0;
    var e = typeof end === 'number' ? end : s;
    var bounds = getLineBounds(val, s, e);
    var before = val.slice(0, bounds.lineStart);
    var block = val.slice(bounds.lineStart, bounds.lineEnd);
    var after = val.slice(bounds.lineEnd);
    var lines = block.split('\n');
    var transformed = fn(lines);
    var joined = transformed.join('\n');
    return {
      value: before + joined + after,
      selStart: bounds.lineStart,
      selEnd: bounds.lineStart + joined.length
    };
  }

  function indentLines(value, start, end, indentSize, syntax) {
    var size = Math.max(1, parseInt(indentSize, 10) || 2);
    if (syntax === 'html') {
      var val = String(value == null ? '' : value);
      var s = typeof start === 'number' ? start : 0;
      var e = typeof end === 'number' ? end : s;
      var sel = val.slice(s, e) || val.slice(getLineBounds(val, s, e).lineStart, getLineBounds(val, s, e).lineEnd);
      var bounds = s === e ? getLineBounds(val, s, e) : { lineStart: s, lineEnd: e };
      var open = '<div class="wy-indent">';
      var close = '</div>';
      var nextVal = val.slice(0, bounds.lineStart) + open + sel + close + val.slice(bounds.lineEnd);
      return {
        value: nextVal,
        selStart: bounds.lineStart + open.length,
        selEnd: bounds.lineStart + open.length + sel.length
      };
    }

    var pad = ' '.repeat(size);
    return transformLines(value, start, end, function (lines) {
      return lines.map(function (line) { return pad + line; });
    });
  }

  function outdentLines(value, start, end, indentSize, syntax) {
    var size = Math.max(1, parseInt(indentSize, 10) || 2);
    if (syntax === 'html') {
      var val = String(value == null ? '' : value);
      var s = typeof start === 'number' ? start : 0;
      var e = typeof end === 'number' ? end : s;
      var bounds = s === e ? getLineBounds(val, s, e) : { lineStart: s, lineEnd: e };
      var before = val.slice(0, bounds.lineStart);
      var chunk = val.slice(bounds.lineStart, bounds.lineEnd);
      var after = val.slice(bounds.lineEnd);
      var openTag = '<div class="wy-indent">';
      var closeTag = '</div>';
      if (chunk.startsWith(openTag) && chunk.endsWith(closeTag)) {
        var inner = chunk.slice(openTag.length, chunk.length - closeTag.length);
        return { value: before + inner + after, selStart: bounds.lineStart, selEnd: bounds.lineStart + inner.length };
      }
      if (before.endsWith(openTag) && after.startsWith(closeTag)) {
        return {
          value: before.slice(0, before.length - openTag.length) + chunk + after.slice(closeTag.length),
          selStart: bounds.lineStart - openTag.length,
          selEnd: bounds.lineEnd - openTag.length
        };
      }
      // Fallback: strip leading whitespace if present
    }

    var spaceRe = new RegExp('^(?:\\t| {1,' + size + '})');
    return transformLines(value, start, end, function (lines) {
      return lines.map(function (line) { return line.replace(spaceRe, ''); });
    });
  }

  function toggleHeading(value, start, end, tag, syntax) {
    var level = tag === 'h1' ? 1 : (tag === 'h2' ? 2 : (tag === 'h3' ? 3 : 0));
    if (syntax === 'html') {
      return transformLines(value, start, end, function (lines) {
        return lines.map(function (line) {
          var clean = line.replace(/^<\/?(?:h[1-6]|p|blockquote)>|<(?:h[1-6]|p|blockquote)>/gi, '').trim();
          clean = line.replace(/^\s*<(h[1-6]|p|blockquote)[^>]*>([\s\S]*?)<\/\1>\s*$/i, '$2');
          if (!level) {
            if (tag === 'blockquote') return '<blockquote>' + clean + '</blockquote>';
            return '<p>' + clean + '</p>';
          }
          return '<h' + level + '>' + clean + '</h' + level + '>';
        });
      });
    }

    return transformLines(value, start, end, function (lines) {
      return lines.map(function (line) {
        var stripped = line.replace(/^(?:#{1,6}\s+|>\s?)/, '');
        if (tag === 'p') return stripped;
        if (tag === 'blockquote') return '> ' + stripped;
        var hashes = '#'.repeat(level) + ' ';
        return line.startsWith(hashes) ? stripped : hashes + stripped;
      });
    });
  }

  function toggleList(value, start, end, listType, syntax) {
    if (syntax === 'html') {
      var val = String(value == null ? '' : value);
      var bounds = getLineBounds(val, start, end);
      var lines = val.slice(bounds.lineStart, bounds.lineEnd).split('\n').filter(function (l) { return l.trim().length > 0; });
      if (!lines.length) lines = ['Item'];
      var tag = listType === 'ol' ? 'ol' : 'ul';
      var html = '<' + tag + '>\n' + lines.map(function (l) {
        return '  <li>' + l.replace(/^\s*(?:[-*+]|\d+\.)\s+/, '') + '</li>';
      }).join('\n') + '\n</' + tag + '>';
      return {
        value: val.slice(0, bounds.lineStart) + html + val.slice(bounds.lineEnd),
        selStart: bounds.lineStart,
        selEnd: bounds.lineStart + html.length
      };
    }

    return transformLines(value, start, end, function (lines) {
      if (listType === 'ol') {
        var allOrdered = lines.every(function (l) { return /^\s*\d+\.\s+/.test(l); });
        return lines.map(function (l, i) {
          var indent = (l.match(/^\s*/) || [''])[0];
          var body = l.replace(/^\s*(?:[-*+]|\d+\.)\s+/, '');
          return allOrdered ? indent + body : indent + (i + 1) + '. ' + body;
        });
      }
      var allBullet = lines.every(function (l) { return /^\s*[-*+]\s+/.test(l); });
      return lines.map(function (l) {
        var indent = (l.match(/^\s*/) || [''])[0];
        var body = l.replace(/^\s*(?:[-*+]|\d+\.)\s+/, '');
        return allBullet ? indent + body : indent + '- ' + body;
      });
    });
  }

  function applyAlign(value, start, end, align) {
    var cls = 'wy-align-' + align;
    return applyWrapRule(value, start, end, '<div class="' + cls + '">', '</div>', 'aligned text');
  }

  function clearFormatting(value, start, end) {
    var val = String(value == null ? '' : value);
    var s = typeof start === 'number' ? start : 0;
    var e = typeof end === 'number' ? end : s;
    var target = s === e ? val : val.slice(s, e);
    var cleaned = target
      .replace(/\*\*([\s\S]*?)\*\*/g, '$1')
      .replace(/__([\s\S]*?)__/g, '$1')
      .replace(/~~([\s\S]*?)~~/g, '$1')
      .replace(/==([\s\S]*?)==/g, '$1')
      .replace(/\*([^*\n]+)\*/g, '$1')
      .replace(/`([^`\n]+)`/g, '$1')
      .replace(/<\/?(?:strong|b|em|i|u|s|del|mark|sup|sub|span|code|div)[^>]*>/gi, '')
      .replace(/^\s*#{1,6}\s+/gm, '')
      .replace(/^\s*>\s?/gm, '');
    if (s === e) {
      return { value: cleaned, selStart: 0, selEnd: cleaned.length };
    }
    return {
      value: val.slice(0, s) + cleaned + val.slice(e),
      selStart: s,
      selEnd: s + cleaned.length
    };
  }

  function buildTable(rows, cols, syntax) {
    var r = Math.max(1, Math.min(10, parseInt(rows, 10) || 2));
    var c = Math.max(1, Math.min(10, parseInt(cols, 10) || 2));
    if (syntax === 'html') {
      var ths = [];
      for (var hc = 0; hc < c; hc++) ths.push('      <th>Header ' + (hc + 1) + '</th>');
      var bodyRows = [];
      for (var br = 0; br < r; br++) {
        var tds = [];
        for (var bc = 0; bc < c; bc++) tds.push('      <td>Cell</td>');
        bodyRows.push('    <tr>\n' + tds.join('\n') + '\n    </tr>');
      }
      return '<table>\n  <thead>\n    <tr>\n' + ths.join('\n') + '\n    </tr>\n  </thead>\n  <tbody>\n' + bodyRows.join('\n') + '\n  </tbody>\n</table>';
    }

    var header = '| ' + Array.from({ length: c }, function (_, i) { return 'Header ' + (i + 1); }).join(' | ') + ' |';
    var sep = '| ' + Array.from({ length: c }, function () { return '---'; }).join(' | ') + ' |';
    var body = Array.from({ length: r }, function () {
      return '| ' + Array.from({ length: c }, function () { return 'Cell'; }).join(' | ') + ' |';
    }).join('\n');
    return header + '\n' + sep + '\n' + body;
  }

  function insertText(value, start, end, snippet) {
    var val = String(value == null ? '' : value);
    var s = typeof start === 'number' ? start : 0;
    var e = typeof end === 'number' ? end : s;
    var text = String(snippet == null ? '' : snippet);
    return {
      value: val.slice(0, s) + text + val.slice(e),
      selStart: s + text.length,
      selEnd: s + text.length
    };
  }

  function formatSelection(value, start, end, cmd, arg, options) {
    var opts = options || {};
    var syntax = opts.syntax || 'mixed';
    var indentSize = opts.indentSize || 2;
    var isHtml = syntax === 'html';

    switch (cmd) {
      case 'bold':
        return isHtml
          ? applyWrapRule(value, start, end, '<strong>', '</strong>', 'bold text', [['<b>', '</b>']])
          : applyWrapRule(value, start, end, '**', '**', 'bold text', [['__', '__'], ['<strong>', '</strong>'], ['<b>', '</b>']]);
      case 'italic':
        return isHtml
          ? applyWrapRule(value, start, end, '<em>', '</em>', 'italic text', [['<i>', '</i>']])
          : applyWrapRule(value, start, end, '*', '*', 'italic text', [['_', '_'], ['<em>', '</em>'], ['<i>', '</i>']]);
      case 'underline':
        return applyWrapRule(value, start, end, '<u>', '</u>', 'underlined text');
      case 'strike':
        return isHtml
          ? applyWrapRule(value, start, end, '<s>', '</s>', 'strikethrough', [['<del>', '</del>']])
          : applyWrapRule(value, start, end, '~~', '~~', 'strikethrough', [['<s>', '</s>'], ['<del>', '</del>']]);
      case 'sup':
        return applyWrapRule(value, start, end, '<sup>', '</sup>', '2', [['^', '^']]);
      case 'sub':
        return applyWrapRule(value, start, end, '<sub>', '</sub>', '2', [['~', '~']]);
      case 'code':
        return isHtml
          ? applyWrapRule(value, start, end, '<code>', '</code>', 'code')
          : applyWrapRule(value, start, end, '`', '`', 'code', [['<code>', '</code>']]);
      case 'mark':
        return isHtml
          ? applyWrapRule(value, start, end, '<mark>', '</mark>', 'highlight')
          : applyWrapRule(value, start, end, '==', '==', 'highlight', [['<mark>', '</mark>']]);
      case 'color': {
        if (!arg) {
          var val = String(value == null ? '' : value);
          var sel = val.slice(start, end).replace(/<span\s+style="color:[^"]+">([\s\S]*?)<\/span>/gi, '$1');
          return { value: val.slice(0, start) + sel + val.slice(end), selStart: start, selEnd: start + sel.length };
        }
        return applyWrapRule(value, start, end, '<span style="color:' + String(arg) + '">', '</span>', 'colored text');
      }
      case 'clear':
        return clearFormatting(value, start, end);
      case 'h1':
      case 'h2':
      case 'h3':
      case 'p':
      case 'blockquote':
        return toggleHeading(value, start, end, cmd, syntax);
      case 'ul':
      case 'ol':
        return toggleList(value, start, end, cmd, syntax);
      case 'listStyle': {
        var style = String(arg || 'disc');
        var isOrdered = ['decimal', 'lower-alpha', 'upper-alpha', 'lower-roman', 'upper-roman'].indexOf(style) !== -1;
        if (style === 'checklist') {
          if (isHtml) {
            return transformLines(value, start, end, function (lines) {
              return lines.map(function (l) {
                var body = l.replace(/^\s*(?:[-*+]|\d+\.)\s+(?:\[[ xX]\]\s+)?/, '');
                return '<li><input type="checkbox" /> ' + body + '</li>';
              });
            });
          }
          return transformLines(value, start, end, function (lines) {
            return lines.map(function (l) {
              var indent = (l.match(/^\s*/) || [''])[0];
              var body = l.replace(/^\s*(?:[-*+]|\d+\.)\s+(?:\[[ xX]\]\s+)?/, '');
              return indent + '- [ ] ' + body;
            });
          });
        }
        if (isHtml) {
          var valL = String(value == null ? '' : value);
          var bL = getLineBounds(valL, start, end);
          var items = valL.slice(bL.lineStart, bL.lineEnd).split('\n').filter(function (l) { return l.trim().length > 0; });
          if (!items.length) items = ['Item'];
          var lTag = isOrdered ? 'ol' : 'ul';
          var lHtml = '<' + lTag + ' class="wy-list-' + style + '" style="list-style-type:' + style + '">\n' +
            items.map(function (l) { return '  <li>' + l.replace(/^\s*(?:[-*+]|\d+\.)\s+/, '') + '</li>'; }).join('\n') +
            '\n</' + lTag + '>';
          return { value: valL.slice(0, bL.lineStart) + lHtml + valL.slice(bL.lineEnd), selStart: bL.lineStart, selEnd: bL.lineStart + lHtml.length };
        }
        return toggleList(value, start, end, isOrdered ? 'ol' : 'ul', syntax);
      }
      case 'indent':
        return indentLines(value, start, end, indentSize, syntax);
      case 'outdent':
        return outdentLines(value, start, end, indentSize, syntax);
      case 'alignLeft':
        return applyAlign(value, start, end, 'left');
      case 'alignCenter':
        return applyAlign(value, start, end, 'center');
      case 'alignRight':
        return applyAlign(value, start, end, 'right');
      case 'alignJustify':
        return applyAlign(value, start, end, 'justify');
      case 'blank':
        return applyWrapRule(value, start, end, '[', ']', 'answer');
      case 'katex':
      case 'katexInline':
        return applyWrapRule(value, start, end, '$', '$', arg || 'x^2');
      case 'katexBlock':
        return applyWrapRule(value, start, end, '$$\n', '\n$$', arg || 'x^2 + y^2 = z^2');
      case 'pagebreak':
        return insertText(value, start, end, isHtml ? '\n<div class="wy-page-break"></div>\n' : '\n\n---\n\n');
      case 'table':
        return insertText(value, start, end, buildTable((arg && arg.rows) || 3, (arg && arg.cols) || 3, syntax));
      case 'link': {
        var url = (arg && arg.url) || 'https://';
        var label = (arg && arg.text) || String(value || '').slice(start, end) || 'link';
        var linkStr = isHtml
          ? '<a href="' + url + '">' + label + '</a>'
          : '[' + label + '](' + url + ')';
        return insertText(value, start, end, linkStr);
      }
      case 'image': {
        var imgUrl = (arg && arg.url) || '';
        var alt = (arg && arg.alt) || 'image';
        var imgStr = isHtml
          ? '<img src="' + imgUrl + '" alt="' + alt + '" />'
          : '![' + alt + '](' + imgUrl + ')';
        return insertText(value, start, end, imgStr);
      }
      default:
        return { value: String(value == null ? '' : value), selStart: start, selEnd: end };
    }
  }

  modules.formats = {
    applyWrapRule: applyWrapRule,
    transformLines: transformLines,
    indentLines: indentLines,
    outdentLines: outdentLines,
    toggleHeading: toggleHeading,
    toggleList: toggleList,
    clearFormatting: clearFormatting,
    buildTable: buildTable,
    insertText: insertText,
    formatSelection: formatSelection
  };
})(typeof window !== 'undefined' ? window : globalThis);
