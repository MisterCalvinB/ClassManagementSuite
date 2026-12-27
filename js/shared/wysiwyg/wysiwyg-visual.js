(function (root) {
  'use strict';

  var modules = root.WysiwygModules = root.WysiwygModules || {};

  function execVisualCommand(surfaceEl, cmd, arg) {
    if (!surfaceEl) return false;
    if (document.activeElement !== surfaceEl && !surfaceEl.contains(document.activeElement)) {
      surfaceEl.focus();
    }

    switch (cmd) {
      case 'undo': return document.execCommand('undo', false, null);
      case 'redo': return document.execCommand('redo', false, null);
      case 'bold': return document.execCommand('bold', false, null);
      case 'italic': return document.execCommand('italic', false, null);
      case 'underline': return document.execCommand('underline', false, null);
      case 'strike': return document.execCommand('strikeThrough', false, null);
      case 'sup': return document.execCommand('superscript', false, null);
      case 'sub': return document.execCommand('subscript', false, null);
      case 'mark': return document.execCommand('hiliteColor', false, arg || '#fef08a');
      case 'color': return arg ? document.execCommand('foreColor', false, arg) : document.execCommand('removeFormat', false, null);
      case 'clear': return document.execCommand('removeFormat', false, null);
      case 'h1':
      case 'h2':
      case 'h3':
      case 'p':
      case 'blockquote':
        return document.execCommand('formatBlock', false, '<' + cmd + '>');
      case 'ul': return document.execCommand('insertUnorderedList', false, null);
      case 'ol': return document.execCommand('insertOrderedList', false, null);
      case 'listStyle': {
        var style = String(arg || 'disc');
        var orderedStyles = ['decimal', 'lower-alpha', 'upper-alpha', 'lower-roman', 'upper-roman'];
        var wantTag = orderedStyles.indexOf(style) !== -1 ? 'OL' : 'UL';
        var selObj = window.getSelection();
        var node = selObj && selObj.anchorNode ? (selObj.anchorNode.nodeType === 3 ? selObj.anchorNode.parentNode : selObj.anchorNode) : null;
        var listEl = node && node.closest ? node.closest('ul, ol') : null;
        if (listEl && !surfaceEl.contains(listEl)) listEl = null;

        if (!listEl) {
          document.execCommand(wantTag === 'OL' ? 'insertOrderedList' : 'insertUnorderedList', false, null);
          selObj = window.getSelection();
          node = selObj && selObj.anchorNode ? (selObj.anchorNode.nodeType === 3 ? selObj.anchorNode.parentNode : selObj.anchorNode) : null;
          listEl = node && node.closest ? node.closest('ul, ol') : null;
          if (listEl && !surfaceEl.contains(listEl)) listEl = null;
        } else if (listEl.tagName !== wantTag) {
          var replacement = document.createElement(wantTag.toLowerCase());
          while (listEl.firstChild) replacement.appendChild(listEl.firstChild);
          listEl.parentNode.replaceChild(replacement, listEl);
          listEl = replacement;
        }

        if (listEl) {
          listEl.classList.remove(
            'wy-list-disc', 'wy-list-circle', 'wy-list-square', 'wy-list-none',
            'wy-list-decimal', 'wy-list-lower-alpha', 'wy-list-upper-alpha',
            'wy-list-lower-roman', 'wy-list-upper-roman'
          );
          if (style === 'checklist') {
            listEl.classList.add('wy-list-none');
            listEl.style.listStyleType = 'none';
            Array.prototype.forEach.call(listEl.querySelectorAll('li'), function (li) {
              if (!li.querySelector('input[type="checkbox"]')) {
                var chk = document.createElement('input');
                chk.type = 'checkbox';
                chk.style.marginRight = '6px';
                li.insertBefore(chk, li.firstChild);
              }
            });
          } else {
            listEl.classList.add('wy-list-' + style);
            listEl.style.listStyleType = style;
          }
          return true;
        }
        return false;
      }
      case 'indent': return document.execCommand('indent', false, null);
      case 'outdent': return document.execCommand('outdent', false, null);
      case 'alignLeft': return document.execCommand('justifyLeft', false, null);
      case 'alignCenter': return document.execCommand('justifyCenter', false, null);
      case 'alignRight': return document.execCommand('justifyRight', false, null);
      case 'alignJustify': return document.execCommand('justifyFull', false, null);
      case 'pagebreak':
        return document.execCommand('insertHTML', false, '<div class="wy-page-break" contenteditable="false"></div><p><br></p>');
      case 'code': {
        var sel = window.getSelection();
        var text = sel ? sel.toString() : '';
        var safe = (modules.preview ? modules.preview.escapeHtml(text || 'code') : (text || 'code'));
        return document.execCommand('insertHTML', false, '<code>' + safe + '</code>');
      }
      case 'table': {
        var rows = (arg && arg.rows) || 3;
        var cols = (arg && arg.cols) || 3;
        var html = modules.formats ? modules.formats.buildTable(rows, cols, 'html') : '';
        return document.execCommand('insertHTML', false, html);
      }
      case 'link': {
        var url = (arg && arg.url) || 'https://';
        if (arg && arg.text) {
          var esc = modules.preview ? modules.preview.escapeHtml(arg.text) : arg.text;
          var escUrl = modules.preview ? modules.preview.escapeHtml(url) : url;
          return document.execCommand('insertHTML', false, '<a href="' + escUrl + '">' + esc + '</a>');
        }
        return document.execCommand('createLink', false, url);
      }
      case 'image': {
        var imgUrl = (arg && arg.url) || '';
        if (!imgUrl) return false;
        var alt = modules.preview ? modules.preview.escapeHtml((arg && arg.alt) || 'image') : ((arg && arg.alt) || 'image');
        var src = modules.preview ? modules.preview.escapeHtml(imgUrl) : imgUrl;
        return document.execCommand('insertHTML', false, '<img src="' + src + '" alt="' + alt + '" />');
      }
      case 'katex':
      case 'katexInline': {
        var expr = (arg && typeof arg === 'object' ? arg.expr : arg) || 'x^2';
        return document.execCommand('insertText', false, '$' + expr + '$');
      }
      case 'katexBlock': {
        var bexpr = (arg && typeof arg === 'object' ? arg.expr : arg) || 'x^2';
        return document.execCommand('insertText', false, '$$\n' + bexpr + '\n$$');
      }
      case 'blank': {
        var s = window.getSelection();
        var t = (s && s.toString()) || 'answer';
        return document.execCommand('insertText', false, '[' + t + ']');
      }
      default:
        return false;
    }
  }

  function queryVisualState(surfaceEl) {
    var state = { bold: false, italic: false, underline: false, strike: false, block: 'p' };
    if (!surfaceEl) return state;
    try {
      state.bold = !!document.queryCommandState('bold');
      state.italic = !!document.queryCommandState('italic');
      state.underline = !!document.queryCommandState('underline');
      state.strike = !!document.queryCommandState('strikeThrough');
      var sel = window.getSelection();
      if (sel && sel.anchorNode && surfaceEl.contains(sel.anchorNode)) {
        var node = sel.anchorNode.nodeType === 3 ? sel.anchorNode.parentNode : sel.anchorNode;
        var heading = node && node.closest ? node.closest('h1,h2,h3,blockquote,p') : null;
        if (heading) state.block = heading.tagName.toLowerCase();
      }
    } catch (_) {}
    return state;
  }

  function sourceToVisualHtml(raw, syntax) {
    if (!raw) return '';
    if (syntax === 'html') {
      return modules.preview ? modules.preview.sanitizeHtml(raw) : String(raw);
    }
    return modules.preview ? modules.preview.renderPreview(raw, syntax) : String(raw);
  }

  function visualToSource(surfaceEl, targetSyntax) {
    if (!surfaceEl) return '';
    var html = modules.preview ? modules.preview.sanitizeHtml(surfaceEl.innerHTML) : surfaceEl.innerHTML;
    if (targetSyntax === 'html') return html;

    // Lightweight HTML -> Markdown conversion for visual round-trips
    return html
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<h1[^>]*>([\s\S]*?)<\/h1>/gi, '# $1\n\n')
      .replace(/<h2[^>]*>([\s\S]*?)<\/h2>/gi, '## $1\n\n')
      .replace(/<h3[^>]*>([\s\S]*?)<\/h3>/gi, '### $1\n\n')
      .replace(/<strong[^>]*>([\s\S]*?)<\/strong>/gi, '**$1**')
      .replace(/<b[^>]*>([\s\S]*?)<\/b>/gi, '**$1**')
      .replace(/<em[^>]*>([\s\S]*?)<\/em>/gi, '*$1*')
      .replace(/<i[^>]*>([\s\S]*?)<\/i>/gi, '*$1*')
      .replace(/<s[^>]*>([\s\S]*?)<\/s>/gi, '~~$1~~')
      .replace(/<del[^>]*>([\s\S]*?)<\/del>/gi, '~~$1~~')
      .replace(/<mark[^>]*>([\s\S]*?)<\/mark>/gi, '==$1==')
      .replace(/<code[^>]*>([\s\S]*?)<\/code>/gi, '`$1`')
      .replace(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/gi, function (_, inner) {
        return inner.trim().split('\n').map(function (l) { return '> ' + l; }).join('\n') + '\n\n';
      })
      .replace(/<li[^>]*>([\s\S]*?)<\/li>/gi, '- $1\n')
      .replace(/<\/?(?:ul|ol)[^>]*>/gi, '\n')
      .replace(/<p[^>]*>([\s\S]*?)<\/p>/gi, '$1\n\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  modules.visual = {
    execVisualCommand: execVisualCommand,
    queryVisualState: queryVisualState,
    sourceToVisualHtml: sourceToVisualHtml,
    visualToSource: visualToSource
  };
})(typeof window !== 'undefined' ? window : globalThis);
