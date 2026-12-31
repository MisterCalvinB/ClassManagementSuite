/**
 * js/pages/ai-studio-markdown.js
 * Lightweight, safe Markdown + KaTeX + Code + <think> renderer for AI Studio.
 */
(function (global) {
  'use strict';

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback || key;
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function _renderInline(text) {
    var s = escapeHtml(text);
    // Inline code
    var codeSlots = [];
    s = s.replace(/`([^`\n]+)`/g, function (_m, code) {
      var idx = codeSlots.length;
      codeSlots.push('<code class="ais-inline-code">' + code + '</code>');
      return '\u0001CODE' + idx + '\u0001';
    });

    // Inline math $...$ when KaTeX is loaded
    var mathSlots = [];
    if (global.katex && typeof global.katex.renderToString === 'function') {
      s = s.replace(/\$([^$\n]+)\$/g, function (m, tex) {
        try {
          var rawTex = tex.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
          var rendered = global.katex.renderToString(rawTex, { displayMode: false, throwOnError: false });
          var idx = mathSlots.length;
          mathSlots.push(rendered);
          return '\u0001MATH' + idx + '\u0001';
        } catch (_) {
          return m;
        }
      });
    }

    s = s.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
    s = s.replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s.,;:!?)]|$)/g, '$1<i>$2</i>');

    s = s.replace(/\u0001MATH(\d+)\u0001/g, function (_m, idx) {
      return mathSlots[Number(idx)] || '';
    });
    s = s.replace(/\u0001CODE(\d+)\u0001/g, function (_m, idx) {
      return codeSlots[Number(idx)] || '';
    });
    return s;
  }

  function _splitTableRow(line) {
    var s = String(line || '').trim();
    if (s.charAt(0) === '|') s = s.slice(1);
    if (s.length > 0 && s.charAt(s.length - 1) === '|' && (s.length < 2 || s.charAt(s.length - 2) !== '\\')) {
      s = s.slice(0, -1);
    }
    var cells = [];
    var current = '';
    var inCode = false;
    for (var i = 0; i < s.length; i++) {
      var ch = s.charAt(i);
      if (ch === '\\' && i + 1 < s.length && s.charAt(i + 1) === '|') {
        current += '|';
        i++;
        continue;
      }
      if (ch === '`') {
        inCode = !inCode;
        current += ch;
        continue;
      }
      if (ch === '|' && !inCode) {
        cells.push(current.trim());
        current = '';
        continue;
      }
      current += ch;
    }
    cells.push(current.trim());
    return cells;
  }

  function _parseTableSeparator(line, expectedCols) {
    if (!line || line.indexOf('|') === -1) return null;
    var cells = _splitTableRow(line);
    if (!cells.length) return null;
    if (expectedCols && cells.length !== expectedCols) return null;
    var aligns = [];
    for (var i = 0; i < cells.length; i++) {
      var c = cells[i].replace(/\s+/g, '');
      if (!/^:?-{1,}:?$/.test(c)) return null;
      var left = c.charAt(0) === ':';
      var right = c.charAt(c.length - 1) === ':';
      if (left && right) aligns.push('center');
      else if (right) aligns.push('right');
      else if (left) aligns.push('left');
      else aligns.push('');
    }
    return aligns;
  }

  function _renderTableHtml(headerCells, aligns, bodyRows) {
    var colCount = headerCells.length;
    var html = '<div class="ais-md-table-wrap"><table class="ais-md-table"><thead><tr>';
    for (var c = 0; c < colCount; c++) {
      var alignCls = aligns[c] ? ' class="ais-md-align-' + aligns[c] + '"' : '';
      html += '<th' + alignCls + '>' + _renderInline(headerCells[c]) + '</th>';
    }
    html += '</tr></thead>';
    if (bodyRows.length > 0) {
      html += '<tbody>';
      for (var r = 0; r < bodyRows.length; r++) {
        var row = bodyRows[r];
        html += '<tr>';
        for (var j = 0; j < colCount; j++) {
          var cellAlignCls = aligns[j] ? ' class="ais-md-align-' + aligns[j] + '"' : '';
          html += '<td' + cellAlignCls + '>' + _renderInline(j < row.length ? row[j] : '') + '</td>';
        }
        html += '</tr>';
      }
      html += '</tbody>';
    }
    html += '</table></div>';
    return html;
  }

  function _renderMarkdownBlocks(rawText) {
    var src = String(rawText || '').replace(/\r\n/g, '\n').trim();
    if (!src) return '';

    var slots = [];
    function putSlot(html) {
      var idx = slots.length;
      slots.push(html);
      return '\n\u0002BLOCK' + idx + '\u0002\n';
    }

    // 1. Extract <think>/<thinking>/<reasoning>/<thought> blocks (including unclosed while streaming)
    src = src.replace(/<(think|thinking|reasoning|thought)>([\s\S]*?)(?:<\/\1>|$)/gi, function (_m, _tag, inner) {
      var trimmed = String(inner || '').trim();
      if (!trimmed) return '';
      var label = escapeHtml(_t('aisThinkingBlockLabel', 'Reasoning'));
      return putSlot(
        '<details class="ais-think-box">' +
          '<summary>' + label + '</summary>' +
          '<div class="ais-think-body">' + escapeHtml(trimmed).replace(/\n/g, '<br>') + '</div>' +
        '</details>'
      );
    });

    // 2. Extract fenced code blocks ```lang ... ```
    var copyLbl = escapeHtml(_t('boardAiCopyAnswer', 'Copy'));
    src = src.replace(/```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g, function (_m, lang, code) {
      var cleanLang = escapeHtml((lang || '').trim());
      var cleanCode = escapeHtml(String(code || '').replace(/\n$/, ''));
      return putSlot(
        '<div class="ais-code-block">' +
          '<div class="ais-code-head">' +
            '<span class="ais-code-lang">' + (cleanLang || 'code') + '</span>' +
            '<button type="button" class="ais-code-copy-btn" title="' + copyLbl + '">' +
              '<img src="../assets/icons/copy.svg" width="11" height="11" alt="" />' +
              '<span>' + copyLbl + '</span>' +
            '</button>' +
          '</div>' +
          '<pre><code>' + cleanCode + '</code></pre>' +
        '</div>'
      );
    });

    // 3. Extract display math $$...$$
    if (global.katex && typeof global.katex.renderToString === 'function') {
      src = src.replace(/\$\$([\s\S]*?)\$\$/g, function (m, tex) {
        try {
          var rendered = global.katex.renderToString(String(tex || '').trim(), { displayMode: true, throwOnError: false });
          return putSlot('<div class="ais-math-block">' + rendered + '</div>');
        } catch (_) {
          return m;
        }
      });
    }

    // 4. Line-by-line block parsing (headings, tables, lists, blockquotes, paragraphs)
    var lines = src.split('\n');
    var out = [];
    var listType = null; // 'ul' | 'ol'

    function closeList() {
      if (listType) {
        out.push('</' + listType + '>');
        listType = null;
      }
    }

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var slotMatch = line.match(/^\u0002BLOCK(\d+)\u0002$/);
      if (slotMatch) {
        closeList();
        out.push(slots[Number(slotMatch[1])] || '');
        continue;
      }
      var trimmed = line.trim();
      if (!trimmed) {
        closeList();
        continue;
      }
      // GFM table: header row with '|' followed by separator row
      if (trimmed.indexOf('|') !== -1 && i + 1 < lines.length) {
        var headerCells = _splitTableRow(trimmed);
        var nextTrimmed = lines[i + 1].trim();
        var aligns = _parseTableSeparator(nextTrimmed, headerCells.length);
        if (aligns && headerCells.length > 0) {
          closeList();
          var bodyRows = [];
          i += 2;
          while (i < lines.length) {
            var rowLine = lines[i].trim();
            if (!rowLine || rowLine.indexOf('|') === -1 || /^\u0002BLOCK(\d+)\u0002$/.test(rowLine)) {
              i--;
              break;
            }
            bodyRows.push(_splitTableRow(rowLine));
            i++;
          }
          out.push(_renderTableHtml(headerCells, aligns, bodyRows));
          continue;
        }
      }
      var hMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
      if (hMatch) {
        closeList();
        var level = Math.min(4, hMatch[1].length + 1);
        out.push('<h' + level + ' class="ais-md-h">' + _renderInline(hMatch[2]) + '</h' + level + '>');
        continue;
      }
      var bqMatch = trimmed.match(/^>\s?(.*)$/);
      if (bqMatch) {
        closeList();
        out.push('<blockquote class="ais-md-quote">' + _renderInline(bqMatch[1]) + '</blockquote>');
        continue;
      }
      var ulMatch = trimmed.match(/^[-*]\s+(.+)$/);
      if (ulMatch) {
        if (listType !== 'ul') { closeList(); listType = 'ul'; out.push('<ul class="ais-md-list">'); }
        out.push('<li>' + _renderInline(ulMatch[1]) + '</li>');
        continue;
      }
      var olMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);
      if (olMatch) {
        if (listType !== 'ol') { closeList(); listType = 'ol'; out.push('<ol class="ais-md-list">'); }
        out.push('<li>' + _renderInline(olMatch[1]) + '</li>');
        continue;
      }
      closeList();
      out.push('<p class="ais-md-p">' + _renderInline(trimmed) + '</p>');
    }
    closeList();
    return out.join('');
  }

  global.AiStudioMarkdown = {
    escapeHtml: escapeHtml,
    formatAnswerHtml: _renderMarkdownBlocks
  };
})(typeof window !== 'undefined' ? window : this);
