// OpenDocument Text (.odt) Converter & Engine for Class Management Tools.
// Supports bidirectional conversion: Markdown/AST -> ODT Buffer and ODT Buffer -> Rich Markdown + Layout + Images.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    const JSZip = require('jszip');
    const { Marked } = require('marked');
    let htmlInlineParser = null;
    try { htmlInlineParser = require('./html-inline-parser.js'); } catch (_) {}
    module.exports = factory(JSZip, Marked, htmlInlineParser);
  } else {
    root.OdtConverter = factory(root.JSZip, root.marked ? (root.marked.Marked ? root.marked.Marked : null) : null, null);
  }
}(typeof self !== 'undefined' ? self : this, function (JSZip, MarkedClass, htmlInlineParser) {
  'use strict';

  function escapeXml(str) {
    if (str == null) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  // Encode text for ODT XML while preserving tabs, newlines, and consecutive spaces.
  function escapeOdtText(str) {
    if (str == null) return '';
    let out = '';
    const s = String(str);
    let i = 0;
    while (i < s.length) {
      const ch = s[i];
      if (ch === '\n') {
        out += '<text:line-break/>';
        i++;
      } else if (ch === '\t') {
        out += '<text:tab/>';
        i++;
      } else if (ch === ' ') {
        let count = 0;
        while (i + count < s.length && s[i + count] === ' ') count++;
        if (count === 1) {
          out += ' ';
        } else {
          out += ' <text:s text:c="' + (count - 1) + '"/>';
        }
        i += count;
      } else if (ch === '&') {
        out += '&amp;';
        i++;
      } else if (ch === '<') {
        out += '&lt;';
        i++;
      } else if (ch === '>') {
        out += '&gt;';
        i++;
      } else if (ch === '"') {
        out += '&quot;';
        i++;
      } else if (ch === "'") {
        out += '&apos;';
        i++;
      } else {
        out += ch;
        i++;
      }
    }
    return out;
  }

  function unescapeXml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
        try { return String.fromCodePoint(parseInt(hex, 16)); } catch (_) { return ''; }
      })
      .replace(/&#(\d+);/g, (_, dec) => {
        try { return String.fromCodePoint(parseInt(dec, 10)); } catch (_) { return ''; }
      })
      .replace(/&apos;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&gt;/g, '>')
      .replace(/&lt;/g, '<')
      .replace(/&amp;/g, '&');
  }

  const PAGE_SIZES_MM = {
    A4: { w: 210, h: 297 },
    A3: { w: 297, h: 420 },
    A5: { w: 148, h: 210 },
    Letter: { w: 215.9, h: 279.4 },
    Legal: { w: 215.9, h: 355.6 }
  };

  function parseMm(val, fallback) {
    if (val == null) return fallback;
    const n = parseFloat(String(val).replace(/[^0-9.-]/g, ''));
    return isNaN(n) ? fallback : n;
  }

  function parseLengthToMm(val) {
    if (val == null) return null;
    const m = String(val).trim().match(/^(-?[0-9.]+)\s*(mm|cm|in|pt|px)?$/i);
    if (!m) return null;
    const num = parseFloat(m[1]);
    if (isNaN(num)) return null;
    const unit = (m[2] || 'mm').toLowerCase();
    if (unit === 'cm') return num * 10;
    if (unit === 'in') return num * 25.4;
    if (unit === 'pt') return num * 25.4 / 72;
    if (unit === 'px') return num * 25.4 / 96;
    return num;
  }

  function buildFontFaceDecls(fonts) {
    const unique = [];
    const seen = new Set();
    for (const f of (fonts || [])) {
      const clean = String(f || '').split(',')[0].trim().replace(/^['"]|['"]$/g, '');
      if (!clean || seen.has(clean.toLowerCase())) continue;
      seen.add(clean.toLowerCase());
      unique.push(clean);
    }
    if (!unique.length) return '';
    const entries = unique.map(name => {
      const isMono = /mono|courier|consolas|menlo|fira code|source code/i.test(name);
      const isSerif = !isMono && /serif|times|georgia|garamond|palatino|cambria/i.test(name);
      const pitch = isMono ? 'fixed' : 'variable';
      const familyGeneric = isMono ? 'modern' : (isSerif ? 'roman' : 'swiss');
      return `<style:font-face style:name="${escapeXml(name)}" svg:font-family="&apos;${escapeXml(name)}&apos;" style:font-family-generic="${familyGeneric}" style:font-pitch="${pitch}"/>`;
    });
    return `<office:font-face-decls>\n    ${entries.join('\n    ')}\n  </office:font-face-decls>`;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // ZERO-DEPENDENCY XML TREE PARSER (ODF 1.2)
  // ───────────────────────────────────────────────────────────────────────────

  function parseXmlAttrs(attrStr) {
    const attrs = {};
    if (!attrStr) return attrs;
    const re = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let m;
    while ((m = re.exec(attrStr)) !== null) {
      attrs[m[1]] = unescapeXml(m[2] !== undefined ? m[2] : m[3]);
    }
    return attrs;
  }

  function parseXml(xml) {
    const root = { tag: '#root', attrs: {}, children: [] };
    if (!xml || typeof xml !== 'string') return root;
    const stack = [root];
    const len = xml.length;
    let pos = 0;

    while (pos < len) {
      const lt = xml.indexOf('<', pos);
      if (lt === -1) {
        if (pos < len) {
          const text = unescapeXml(xml.slice(pos));
          if (text) stack[stack.length - 1].children.push(text);
        }
        break;
      }
      if (lt > pos) {
        const text = unescapeXml(xml.slice(pos, lt));
        if (text) stack[stack.length - 1].children.push(text);
      }

      if (xml.startsWith('<!--', lt)) {
        const end = xml.indexOf('-->', lt + 4);
        pos = end === -1 ? len : end + 3;
        continue;
      }
      if (xml.startsWith('<![CDATA[', lt)) {
        const end = xml.indexOf(']]>', lt + 9);
        const raw = end === -1 ? xml.slice(lt + 9) : xml.slice(lt + 9, end);
        if (raw) stack[stack.length - 1].children.push(raw);
        pos = end === -1 ? len : end + 3;
        continue;
      }
      if (xml.startsWith('<?', lt)) {
        const end = xml.indexOf('?>', lt + 2);
        pos = end === -1 ? len : end + 2;
        continue;
      }
      if (xml.startsWith('<!', lt)) {
        const end = xml.indexOf('>', lt + 2);
        pos = end === -1 ? len : end + 1;
        continue;
      }

      // Find closing '>' outside quoted attribute values
      let gt = -1;
      let quote = '';
      for (let i = lt + 1; i < len; i++) {
        const c = xml[i];
        if (quote) {
          if (c === quote) quote = '';
        } else if (c === '"' || c === "'") {
          quote = c;
        } else if (c === '>') {
          gt = i;
          break;
        }
      }
      if (gt === -1) break;

      const rawTag = xml.slice(lt + 1, gt);
      pos = gt + 1;

      if (rawTag.startsWith('/')) {
        const closeName = rawTag.slice(1).trim();
        for (let i = stack.length - 1; i > 0; i--) {
          if (stack[i].tag === closeName) {
            stack.length = i;
            break;
          }
        }
        continue;
      }

      const selfClosing = rawTag.endsWith('/');
      const inner = selfClosing ? rawTag.slice(0, -1).trim() : rawTag.trim();
      const wsIdx = inner.search(/[\s\r\n]/);
      const tagName = wsIdx === -1 ? inner : inner.slice(0, wsIdx);
      const attrStr = wsIdx === -1 ? '' : inner.slice(wsIdx + 1);
      if (!tagName) continue;

      const node = { tag: tagName, attrs: parseXmlAttrs(attrStr), children: [] };
      stack[stack.length - 1].children.push(node);
      if (!selfClosing) stack.push(node);
    }

    return root;
  }

  function findChild(node, tag) {
    if (!node || !Array.isArray(node.children)) return null;
    for (const c of node.children) {
      if (c && typeof c === 'object' && c.tag === tag) return c;
    }
    return null;
  }

  function findChildren(node, tag) {
    const out = [];
    if (!node || !Array.isArray(node.children)) return out;
    for (const c of node.children) {
      if (c && typeof c === 'object' && c.tag === tag) out.push(c);
    }
    return out;
  }

  function getPlainNodeText(node) {
    if (node == null) return '';
    if (typeof node === 'string') return node;
    if (node.tag === 'text:line-break') return '\n';
    if (node.tag === 'text:tab') return '\t';
    if (node.tag === 'text:s') {
      const c = parseInt(node.attrs['text:c'], 10);
      return ' '.repeat(isNaN(c) || c < 1 ? 1 : c);
    }
    let out = '';
    for (const ch of (node.children || [])) out += getPlainNodeText(ch);
    return out;
  }

  // ───────────────────────────────────────────────────────────────────────────
  // MARKDOWN / AST TO ODT CONVERSION
  // ───────────────────────────────────────────────────────────────────────────

  function renderInlineTokens(tokens, imgContext, htmlStack) {
    if (!tokens || !tokens.length) return '';
    const stack = htmlStack || [];
    let xml = '';
    const wrapWithStack = (innerXml, extraStyle) => {
      if (!imgContext || typeof imgContext.getTextStyle !== 'function') return innerXml;
      const base = htmlInlineParser ? htmlInlineParser.mergeStyleStack(stack) : {};
      const merged = extraStyle ? Object.assign({}, base, extraStyle) : base;
      if (!Object.keys(merged).length) return innerXml;
      const stName = imgContext.getTextStyle(merged);
      return stName ? `<text:span text:style-name="${stName}">${innerXml}</text:span>` : innerXml;
    };
    const renderTextWithStack = (txt) => {
      const escaped = escapeOdtText(txt);
      const activeLink = stack.find(s => s.tag === 'a' && s.href);
      const styled = wrapWithStack(escaped);
      if (activeLink) {
        return `<text:a xlink:type="simple" xlink:href="${escapeXml(activeLink.href)}">${styled}</text:a>`;
      }
      return styled;
    };
    for (const t of tokens) {
      switch (t.type) {
        case 'text':
          if (t.tokens && t.tokens.length) {
            xml += renderInlineTokens(t.tokens, imgContext, stack);
          } else {
            xml += renderTextWithStack(t.text);
          }
          break;
        case 'escape':
          xml += renderTextWithStack(t.text);
          break;
        case 'strong':
          xml += `<text:span text:style-name="Bold">${renderInlineTokens(t.tokens, imgContext, stack)}</text:span>`;
          break;
        case 'em':
          xml += `<text:span text:style-name="Italic">${renderInlineTokens(t.tokens, imgContext, stack)}</text:span>`;
          break;
        case 'codespan':
          xml += `<text:span text:style-name="Source_Text">${escapeOdtText(t.text)}</text:span>`;
          break;
        case 'del':
          xml += `<text:span text:style-name="Strikethrough">${renderInlineTokens(t.tokens, imgContext, stack)}</text:span>`;
          break;
        case 'link':
          xml += `<text:a xlink:type="simple" xlink:href="${escapeXml(t.href)}">${renderInlineTokens(t.tokens || [{ type: 'text', text: t.text }], imgContext, stack)}</text:a>`;
          break;
        case 'image':
          if (imgContext && typeof imgContext.addImage === 'function') {
            const frameXml = imgContext.addImage(t.href, t.text);
            if (frameXml) {
              xml += frameXml;
              break;
            }
          }
          xml += `<text:span text:style-name="Italic">[Image: ${escapeOdtText(t.text || t.href)}]</text:span>`;
          break;
        case 'br':
          xml += '<text:line-break/>';
          break;
        case 'html': {
          const rawHtml = String(t.raw || t.text || '');
          if (htmlInlineParser) {
            const parsed = htmlInlineParser.parseSingleTag(rawHtml);
            if (parsed) {
              if (parsed.kind === 'comment') break;
              if (parsed.tag === 'br') {
                xml += '<text:line-break/>';
                break;
              }
              if (parsed.tag === 'img' && parsed.attrs && parsed.attrs.src) {
                if (imgContext && typeof imgContext.addImage === 'function') {
                  const fXml = imgContext.addImage(parsed.attrs.src, parsed.attrs.alt || '', parsed.attrs.width ? parseFloat(parsed.attrs.width) : undefined);
                  if (fXml) { xml += fXml; break; }
                }
                if (parsed.attrs.alt) xml += `<text:span text:style-name="Italic">[Image: ${escapeOdtText(parsed.attrs.alt)}]</text:span>`;
                break;
              }
              if (parsed.kind === 'open') {
                const entry = {
                  tag: parsed.tag,
                  style: htmlInlineParser.styleDeltaForInlineTag(parsed.tag, parsed.attrs || {})
                };
                if (parsed.tag === 'a' && parsed.attrs && parsed.attrs.href) entry.href = parsed.attrs.href;
                stack.push(entry);
                break;
              }
              if (parsed.kind === 'close') {
                for (let s = stack.length - 1; s >= 0; s--) {
                  if (stack[s].tag === parsed.tag) {
                    stack.splice(s, 1);
                    break;
                  }
                }
                break;
              }
              if (parsed.kind === 'self') break;
            }
            const stripped = htmlInlineParser.decodeHtmlEntities(rawHtml.replace(/<[^>]+>/g, ''));
            if (stripped) xml += renderTextWithStack(stripped);
          } else {
            const stripped = rawHtml.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '');
            if (stripped) xml += escapeOdtText(stripped);
          }
          break;
        }
        default:
          if (t.tokens) xml += renderInlineTokens(t.tokens, imgContext, stack);
          else if (t.text) xml += renderTextWithStack(t.text);
          break;
      }
    }
    return xml;
  }

  function renderBlockTokens(tokens, imgContext) {
    if (!tokens || !tokens.length) return '';
    let xml = '';
    for (const t of tokens) {
      switch (t.type) {
        case 'heading': {
          const lvl = Math.min(6, Math.max(1, t.depth || 1));
          xml += `<text:h text:outline-level="${lvl}" text:style-name="Heading_${lvl}">${renderInlineTokens(t.tokens, imgContext)}</text:h>`;
          break;
        }
        case 'paragraph': {
          xml += `<text:p text:style-name="Standard">${renderInlineTokens(t.tokens, imgContext)}</text:p>`;
          break;
        }
        case 'list': {
          const styleName = t.ordered ? 'List_Ordered' : 'List_Bullet';
          xml += `<text:list text:style-name="${styleName}">`;
          for (const item of (t.items || [])) {
            const taskPrefix = item.task ? (item.checked ? '[x] ' : '[ ] ') : '';
            let prefixUsed = false;
            xml += '<text:list-item>';
            if (item.tokens && item.tokens.length) {
              for (const it of item.tokens) {
                if (it.type === 'checkbox') continue;
                if (it.type === 'text') {
                  const pfx = (!prefixUsed && taskPrefix) ? (prefixUsed = true, escapeOdtText(taskPrefix)) : '';
                  const innerTokens = (it.tokens || [{ type: 'text', text: it.text }]).filter(st => st.type !== 'checkbox');
                  xml += `<text:p text:style-name="Standard">${pfx}${renderInlineTokens(innerTokens, imgContext)}</text:p>`;
                } else {
                  xml += renderBlockTokens([it], imgContext);
                }
              }
            } else {
              xml += `<text:p text:style-name="Standard">${escapeOdtText(taskPrefix + (item.text || ''))}</text:p>`;
            }
            xml += '</text:list-item>';
          }
          xml += '</text:list>';
          break;
        }
        case 'table': {
          if (!imgContext.tableCounter) imgContext.tableCounter = 0;
          imgContext.tableCounter++;
          const tableName = `Table_${imgContext.tableCounter}`;
          xml += `<table:table table:name="${tableName}" table:style-name="Table_Style">`;
          const colCount = (t.header || []).length || 1;
          xml += `<table:table-column table:number-columns-repeated="${colCount}"/>`;
          const hasRealHeader = t.header && t.header.length && t.header.some(c => (c.text && c.text.trim()) || (c.tokens && c.tokens.length));
          if (hasRealHeader) {
            xml += '<table:table-header-rows><table:table-row>';
            for (const cell of t.header) {
              xml += `<table:table-cell table:style-name="TableHeader" office:value-type="string"><text:p text:style-name="Table_Header_Text">${renderInlineTokens(cell.tokens, imgContext)}</text:p></table:table-cell>`;
            }
            xml += '</table:table-row></table:table-header-rows>';
          }
          if (t.rows && t.rows.length) {
            for (const row of t.rows) {
              xml += '<table:table-row>';
              for (const cell of row) {
                xml += `<table:table-cell table:style-name="TableCell" office:value-type="string"><text:p text:style-name="Standard">${renderInlineTokens(cell.tokens, imgContext)}</text:p></table:table-cell>`;
              }
              xml += '</table:table-row>';
            }
          }
          xml += '</table:table>';
          break;
        }
        case 'code': {
          const lines = (t.text || '').split('\n');
          for (const line of lines) {
            xml += `<text:p text:style-name="Preformatted_Text">${escapeOdtText(line)}</text:p>`;
          }
          break;
        }
        case 'blockquote': {
          if (Array.isArray(t.tokens) && t.tokens.length) {
            for (const sub of t.tokens) {
              if (sub.type === 'paragraph') {
                xml += `<text:p text:style-name="Blockquote">${renderInlineTokens(sub.tokens, imgContext)}</text:p>`;
              } else {
                xml += renderBlockTokens([sub], imgContext);
              }
            }
          } else {
            xml += `<text:p text:style-name="Blockquote">${escapeOdtText(t.text || '')}</text:p>`;
          }
          break;
        }
        case 'hr': {
          xml += '<text:p text:style-name="Horizontal_Line"/>';
          break;
        }
        case 'html': {
          const rawHtml = String(t.raw || t.text || '');
          if (htmlInlineParser ? htmlInlineParser.isPageBreakTag(rawHtml) : (rawHtml.includes('page-break') || rawHtml.includes('pagebreak') || rawHtml.includes('class-page-break'))) {
            xml += '<text:p text:style-name="PageBreak"/>';
            break;
          }
          if (htmlInlineParser) {
            const astBlocks = htmlInlineParser.parseHtmlFragmentToAst(rawHtml);
            if (astBlocks && astBlocks.length) {
              xml += renderAstBlocksToOdt(astBlocks, imgContext);
            }
          } else {
            const plain = rawHtml.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[1-6])>/gi, '\n').replace(/<[^>]+>/g, '').trim();
            if (plain) xml += `<text:p text:style-name="Standard">${escapeOdtText(plain)}</text:p>`;
          }
          break;
        }
        case 'space':
          break;
        default:
          if (t.tokens) xml += renderBlockTokens(t.tokens, imgContext);
          break;
      }
    }
    return xml;
  }

  function cssLineHeightToOdt(val) {
    if (!val) return '150%';
    const s = String(val).trim();
    if (s.endsWith('%')) return s;
    const num = parseFloat(s);
    if (!isNaN(num) && /^[0-9.]+$/.test(s)) {
      return `${Math.round(num * 100)}%`;
    }
    if (s.endsWith('pt') || s.endsWith('mm') || s.endsWith('cm')) return s;
    if (s.endsWith('px') && !isNaN(num)) return `${(num * 0.75).toFixed(1)}pt`;
    return '150%';
  }

  function cssAlignToOdt(align) {
    if (!align) return '';
    const a = String(align).toLowerCase();
    if (a === 'center') return 'center';
    if (a === 'right' || a === 'end') return 'end';
    if (a === 'justify') return 'justify';
    if (a === 'left' || a === 'start') return 'start';
    return '';
  }

  function renderAstRunsToOdt(runs, ctx) {
    if (!Array.isArray(runs) || runs.length === 0) return '';
    let out = '';
    for (const r of runs) {
      if (!r) continue;
      if (r.type === 'br') {
        out += '<text:line-break/>';
        continue;
      }
      if (r.type === 'image') {
        const imgXml = ctx.addImage(r.src, r.alt, r.width);
        if (imgXml) out += imgXml;
        else if (r.alt) out += escapeOdtText(r.alt);
        continue;
      }
      if (r.type === 'link') {
        const inner = Array.isArray(r.runs)
          ? renderAstRunsToOdt(r.runs, ctx)
          : escapeOdtText(r.text || r.href || '');
        const linkStyle = ctx.getLinkStyle();
        const styledInner = linkStyle ? `<text:span text:style-name="${linkStyle}">${inner}</text:span>` : inner;
        out += `<text:a xlink:type="simple" xlink:href="${escapeXml(r.href || '')}">${styledInner}</text:a>`;
        continue;
      }
      const text = r.text || '';
      if (!text) continue;
      const escaped = escapeOdtText(text);
      const styleName = ctx.getTextStyle(r);
      if (styleName) {
        out += `<text:span text:style-name="${styleName}">${escaped}</text:span>`;
      } else {
        out += escaped;
      }
    }
    return out;
  }

  function renderAstBlocksToOdt(blocks, ctx, listDepth = 0) {
    if (!Array.isArray(blocks) || blocks.length === 0) return '';
    let out = '';
    for (const b of blocks) {
      if (!b) continue;
      if (b.type === 'pagebreak') {
        out += '<text:p text:style-name="PageBreak"/>';
        continue;
      }
      if (b.type === 'hr') {
        out += '<text:p text:style-name="Horizontal_Line"/>';
        continue;
      }
      if (b.type === 'heading') {
        const lvl = Math.min(6, Math.max(1, parseInt(b.depth || b.level, 10) || 1));
        const pStyle = ctx.getParaStyle(`Heading_${lvl}`, b.align, b);
        out += `<text:h text:outline-level="${lvl}" text:style-name="${pStyle}">${renderAstRunsToOdt(b.runs, ctx)}</text:h>`;
        continue;
      }
      if (b.type === 'paragraph') {
        const pStyle = ctx.getParaStyle('Standard', b.align, b);
        out += `<text:p text:style-name="${pStyle}">${renderAstRunsToOdt(b.runs, ctx)}</text:p>`;
        continue;
      }
      if (b.type === 'blockquote') {
        if (Array.isArray(b.blocks) && b.blocks.length > 0) {
          for (const sub of b.blocks) {
            if (sub && (sub.type === 'paragraph' || sub.type === 'heading')) {
              const pStyle = ctx.getParaStyle('Blockquote', sub.align || b.align);
              out += `<text:p text:style-name="${pStyle}">${renderAstRunsToOdt(sub.runs, ctx)}</text:p>`;
            } else if (sub) {
              out += renderAstBlocksToOdt([sub], ctx, listDepth);
            }
          }
        } else if (Array.isArray(b.runs)) {
          const pStyle = ctx.getParaStyle('Blockquote', b.align);
          out += `<text:p text:style-name="${pStyle}">${renderAstRunsToOdt(b.runs, ctx)}</text:p>`;
        }
        continue;
      }
      if (b.type === 'code') {
        const lines = String(b.text || '').split('\n');
        for (const line of lines) {
          out += `<text:p text:style-name="Preformatted_Text">${escapeOdtText(line)}</text:p>`;
        }
        continue;
      }
      if (b.type === 'list') {
        const listStyle = b.ordered ? 'List_Ordered' : (b.bulletChar ? ctx.getCustomListStyle(b.bulletChar) : 'List_Bullet');
        out += `<text:list text:style-name="${listStyle}">`;
        for (const item of (b.items || [])) {
          out += '<text:list-item>';
          const prefix = item.checked === true ? '[x] ' : (item.checked === false ? '[ ] ' : '');
          const subLists = item.lists || item.children || [];
          if (Array.isArray(item.runs) && item.runs.length > 0) {
            const pStyle = ctx.getParaStyle('Standard', item.align);
            out += `<text:p text:style-name="${pStyle}">${escapeOdtText(prefix)}${renderAstRunsToOdt(item.runs, ctx)}</text:p>`;
          }
          if (Array.isArray(subLists) && subLists.length > 0) {
            out += renderAstBlocksToOdt(subLists, ctx, listDepth + 1);
          }
          if ((!item.runs || item.runs.length === 0) && subLists.length === 0) {
            out += `<text:p text:style-name="Standard">${escapeOdtText(prefix)}</text:p>`;
          }
          out += '</text:list-item>';
        }
        out += '</text:list>';
        continue;
      }
      if (b.type === 'table') {
        const headerRows = [];
        const bodyRows = [];
        if (Array.isArray(b.header) && b.header.length > 0) {
          headerRows.push(b.header.map(c => Object.assign({ header: true }, c)));
        }
        for (const row of (Array.isArray(b.rows) ? b.rows : [])) {
          if (Array.isArray(row)) bodyRows.push(row);
          else if (row && Array.isArray(row.cells)) bodyRows.push(row.cells);
        }
        const allRows = headerRows.concat(bodyRows);
        if (allRows.length === 0) continue;
        const colCount = Math.max(1, ...allRows.map(r => r.length));
        ctx.tableCounter++;
        out += `<table:table table:name="Table_${ctx.tableCounter}" table:style-name="Table_Style">`;
        out += `<table:table-column table:number-columns-repeated="${colCount}"/>`;
        const emitRow = (rowCells) => {
          let rXml = '<table:table-row>';
          for (let c = 0; c < colCount; c++) {
            const cell = rowCells[c] || { runs: [] };
            const isHeader = !!cell.header;
            const cellStyle = b.borderless ? 'TableCellBorderless' : (isHeader ? 'TableHeader' : 'TableCell');
            const baseTextPara = isHeader ? 'Table_Header_Text' : 'Standard';
            const paraStyle = ctx.getParaStyle(baseTextPara, cell.align);
            rXml += `<table:table-cell table:style-name="${cellStyle}" office:value-type="string">`;
            rXml += `<text:p text:style-name="${paraStyle}">${renderAstRunsToOdt(cell.runs || [], ctx)}</text:p>`;
            rXml += '</table:table-cell>';
          }
          rXml += '</table:table-row>';
          return rXml;
        };
        if (headerRows.length) {
          out += '<table:table-header-rows>';
          for (const hr of headerRows) out += emitRow(hr);
          out += '</table:table-header-rows>';
        }
        for (const br of bodyRows) out += emitRow(br);
        out += '</table:table>';
      }
    }
    return out;
  }

  async function markdownToOdtBuffer(options = {}) {
    if (!JSZip) throw new Error('JSZip library is required to create ODT files.');

    const markdown = String(options.markdown || '');
    const title = options.title || options.defaultName || 'Document';
    const orientation = options.orientation === 'landscape' ? 'landscape' : 'portrait';
    const paperName = options.size || 'A4';
    const pmm = paperName === 'Custom'
      ? { w: parseMm(options.customW, 210), h: parseMm(options.customH, 297) }
      : (PAGE_SIZES_MM[paperName] || PAGE_SIZES_MM.A4);
    const pageW = orientation === 'landscape' ? pmm.h : pmm.w;
    const pageH = orientation === 'landscape' ? pmm.w : pmm.h;

    const margins = options.margins || {};
    const mt = parseMm(margins.top, 15);
    const mr = parseMm(margins.right, 15);
    const mb = parseMm(margins.bottom, 15);
    const ml = parseMm(margins.left, 15);
    const textWidthMm = Math.max(20, pageW - ml - mr);

    const styles = options.styles || {};
    const rawFont = String(options.fontFamily || styles.fontFamily || 'Lexend, Segoe UI').split(',')[0].trim().replace(/^['"]|['"]$/g, '') || 'Lexend';
    const fontSizePt = parseFloat(options.fontSize || styles.fontSize) || 11;
    const bodyColor = options.color || styles.color || '#222222';
    const lineHeightOdt = cssLineHeightToOdt(options.lineHeight || styles.lineHeight || '1.6');

    const tblStyle = styles.table || {};
    const tableThBg = tblStyle.thBg || options.tableThBg || '#f6f8fa';
    const tableThColor = tblStyle.thColor || bodyColor;
    const borderColor = tblStyle.borderColor || options.borderColor || '#dfe2e5';

    const bqStyle = styles.blockquote || {};
    const bqBg = bqStyle.bg || '#fdfdf9';
    const bqColor = bqStyle.color || '#555555';
    const bqBorder = bqStyle.borderColor || '#dfe2e5';

    const codeStyle = styles.code || {};
    const codeBg = codeStyle.bg || '#f6f8fa';
    const codeColor = codeStyle.color || bodyColor;
    const codeFont = String(codeStyle.fontFamily || 'monospace').split(',')[0].trim().replace(/^['"]|['"]$/g, '') || 'monospace';

    const linkColor = (styles.link && styles.link.color) || '#5b8fcc';
    const hrColor = (styles.hr && styles.hr.color) || '#dfe2e5';
    const headingsMap = styles.headings || {};

    const usedFonts = new Set([rawFont, codeFont]);
    Object.values(headingsMap).forEach(h => {
      if (h && h.fontFamily) usedFonts.add(h.fontFamily);
    });

    // 1. mimetype (MUST be first and uncompressed)
    const zip = new JSZip();
    zip.file('mimetype', 'application/vnd.oasis.opendocument.text', { compression: 'STORE' });

    // Track embedded pictures
    const manifestEntries = [];
    let imgCounter = 0;
    const dynamicTextStyles = new Map();
    const dynamicParaStyles = new Map();
    const dynamicListStyles = new Map();

    const imgContext = {
      tableCounter: 0,
      getTextStyle: function (r) {
        const props = [];
        if (r.bold) props.push('fo:font-weight="bold"');
        if (r.italic) props.push('fo:font-style="italic"');
        if (r.underline) props.push('style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"');
        if (r.strike) props.push('style:text-line-through-style="solid"');
        if (r.sup) props.push('style:text-position="super 58%"');
        else if (r.sub) props.push('style:text-position="sub 58%"');
        if (r.code) {
          props.push(`fo:font-family="${escapeXml(codeFont)}"`);
          if (!r.bg) props.push(`fo:background-color="${escapeXml(codeBg)}"`);
          if (!r.color && codeColor) props.push(`fo:color="${escapeXml(codeColor)}"`);
        }
        if (r.color) props.push(`fo:color="${escapeXml(r.color)}"`);
        if (r.bg) props.push(`fo:background-color="${escapeXml(r.bg)}"`);
        if (r.font) {
          const fn = String(r.font).split(',')[0].trim().replace(/^['"]|['"]$/g, '');
          if (fn) {
            usedFonts.add(fn);
            props.push(`fo:font-family="${escapeXml(fn)}"`);
          }
        }
        if (r.fontSize) {
          const fsPt = parseFloat(r.fontSize);
          if (!isNaN(fsPt) && fsPt > 0) props.push(`fo:font-size="${fsPt}pt"`);
        }
        if (props.length === 0) return '';
        const key = props.join(' ');
        if (!dynamicTextStyles.has(key)) {
          const name = `DT_${dynamicTextStyles.size + 1}`;
          dynamicTextStyles.set(key, `<style:style style:name="${name}" style:family="text"><style:text-properties ${key}/></style:style>`);
        }
        return dynamicTextStyles.get(key).match(/style:name="([^"]+)"/)[1];
      },
      getLinkStyle: function () {
        const key = `fo:color="${escapeXml(linkColor)}" style:text-underline-style="solid" style:text-underline-width="auto" style:text-underline-color="font-color"`;
        if (!dynamicTextStyles.has(key)) {
          const name = `DT_${dynamicTextStyles.size + 1}`;
          dynamicTextStyles.set(key, `<style:style style:name="${name}" style:family="text"><style:text-properties ${key}/></style:style>`);
        }
        return dynamicTextStyles.get(key).match(/style:name="([^"]+)"/)[1];
      },
      getParaStyle: function (baseStyle, align, box) {
        const odtAlign = cssAlignToOdt(align);
        const pProps = [];
        if (odtAlign) pProps.push(`fo:text-align="${odtAlign}"`);
        if (box) {
          if (box.bg) pProps.push(`fo:background-color="${escapeXml(box.bg)}"`);
          if (box.borderBottom && box.borderBottom.widthPt > 0) {
            const bStyle = box.borderBottom.style === 'dashed' || box.borderBottom.style === 'dotted' ? box.borderBottom.style : 'solid';
            pProps.push(`fo:border-bottom="${box.borderBottom.widthPt}pt ${bStyle} ${escapeXml(box.borderBottom.color || '#888888')}"`);
          }
          if (box.marginTop > 0) pProps.push(`fo:margin-top="${box.marginTop}pt"`);
          if (box.marginBottom > 0) pProps.push(`fo:margin-bottom="${box.marginBottom}pt"`);
          if (box.marginLeft > 0) pProps.push(`fo:margin-left="${box.marginLeft}pt"`);
          if (box.marginRight > 0) pProps.push(`fo:margin-right="${box.marginRight}pt"`);
          if (box.padding) {
            if (box.padding.top > 0) pProps.push(`fo:padding-top="${box.padding.top}pt"`);
            if (box.padding.bottom > 0) pProps.push(`fo:padding-bottom="${box.padding.bottom}pt"`);
            if (box.padding.left > 0) pProps.push(`fo:padding-left="${box.padding.left}pt"`);
          }
        }
        if (pProps.length === 0) return baseStyle;
        const propsStr = pProps.join(' ');
        const key = `${baseStyle}|${propsStr}`;
        if (!dynamicParaStyles.has(key)) {
          const name = `DP_${dynamicParaStyles.size + 1}`;
          dynamicParaStyles.set(key, `<style:style style:name="${name}" style:family="paragraph" style:parent-style-name="${baseStyle}"><style:paragraph-properties ${propsStr}/></style:style>`);
        }
        return dynamicParaStyles.get(key).match(/style:name="([^"]+)"/)[1];
      },
      getCustomListStyle: function (bulletChar) {
        const ch = String(bulletChar || '•').trim() || '•';
        if (!dynamicListStyles.has(ch)) {
          const name = `DL_${dynamicListStyles.size + 1}`;
          dynamicListStyles.set(ch, `<text:list-style style:name="${name}">
      <text:list-level-style-bullet text:level="1" text:bullet-char="${escapeXml(ch)}"><style:list-level-properties text:space-before="6mm" text:min-label-width="4.5mm"/></text:list-level-style-bullet>
      <text:list-level-style-bullet text:level="2" text:bullet-char="${escapeXml(ch)}"><style:list-level-properties text:space-before="12mm" text:min-label-width="4.5mm"/></text:list-level-style-bullet>
      <text:list-level-style-bullet text:level="3" text:bullet-char="${escapeXml(ch)}"><style:list-level-properties text:space-before="18mm" text:min-label-width="4.5mm"/></text:list-level-style-bullet>
    </text:list-style>`);
        }
        return dynamicListStyles.get(ch).match(/style:name="([^"]+)"/)[1];
      },
      addImage: function (href, alt, reqWidthPx) {
        if (!href) return null;
        let imgData = null;
        let mime = 'image/png';
        let ext = 'png';
        let natW = 0;
        let natH = 0;

        const parseDataUrl = (dataUrl) => {
          const semiIdx = dataUrl.indexOf(';');
          const commaIdx = dataUrl.indexOf(',');
          if (semiIdx !== -1 && commaIdx !== -1) {
            mime = dataUrl.slice(5, semiIdx);
            ext = mime.split('/')[1] || 'png';
            if (ext === 'jpeg') ext = 'jpg';
            else if (ext.includes('svg')) ext = 'svg';
            return dataUrl.slice(commaIdx + 1);
          }
          return null;
        };

        if (typeof href === 'string' && href.startsWith('data:image/')) {
          imgData = parseDataUrl(href);
        } else if (options.images && options.images[href]) {
          const mapped = options.images[href];
          if (typeof mapped === 'string') {
            if (mapped.startsWith('data:image/')) {
              imgData = parseDataUrl(mapped);
            } else {
              imgData = mapped;
              if (href.match(/\.jpe?g$/i)) { mime = 'image/jpeg'; ext = 'jpg'; }
              else if (href.match(/\.webp$/i)) { mime = 'image/webp'; ext = 'webp'; }
              else if (href.match(/\.gif$/i)) { mime = 'image/gif'; ext = 'gif'; }
              else if (href.match(/\.svg$/i)) { mime = 'image/svg+xml'; ext = 'svg'; }
            }
          } else if (mapped && typeof mapped === 'object' && mapped.data) {
            if (typeof mapped.data === 'string' && mapped.data.startsWith('data:image/')) {
              imgData = parseDataUrl(mapped.data);
            } else {
              imgData = mapped.data;
              if (href.match(/\.jpe?g$/i)) { mime = 'image/jpeg'; ext = 'jpg'; }
              else if (href.match(/\.webp$/i)) { mime = 'image/webp'; ext = 'webp'; }
              else if (href.match(/\.gif$/i)) { mime = 'image/gif'; ext = 'gif'; }
              else if (href.match(/\.svg$/i)) { mime = 'image/svg+xml'; ext = 'svg'; }
            }
            natW = Number(mapped.width) || 0;
            natH = Number(mapped.height) || 0;
          }
        }

        if (imgData) {
          imgCounter++;
          const imgName = `image_${imgCounter}.${ext}`;
          zip.folder('Pictures').file(imgName, imgData, { base64: typeof imgData === 'string' });
          manifestEntries.push(`<manifest:file-entry manifest:full-path="Pictures/${imgName}" manifest:media-type="${mime}"/>`);

          const pxToMm = 25.4 / 96;
          let targetW = natW > 0 ? natW * pxToMm : 120;
          let targetH = natH > 0 ? natH * pxToMm : 80;
          const aspect = (natW > 0 && natH > 0) ? (natH / natW) : (targetH / targetW);

          if (reqWidthPx && Number(reqWidthPx) > 0) {
            targetW = Number(reqWidthPx) * pxToMm;
            targetH = targetW * aspect;
          } else if (options.imageWidth === '100%') {
            targetW = textWidthMm;
            targetH = targetW * aspect;
          } else if (typeof options.imageWidth === 'string' && options.imageWidth.endsWith('%')) {
            const pct = parseFloat(options.imageWidth);
            if (!isNaN(pct) && pct > 0) {
              targetW = textWidthMm * (pct / 100);
              targetH = targetW * aspect;
            }
          }

          if (targetW > textWidthMm) {
            targetW = textWidthMm;
            targetH = targetW * aspect;
          }
          const maxH = Math.max(30, pageH - mt - mb - 10);
          if (targetH > maxH) {
            targetH = maxH;
            targetW = targetH / aspect;
          }

          return `<draw:frame draw:style-name="Graphics" draw:name="Graphic_${imgCounter}" text:anchor-type="as-char" svg:width="${targetW.toFixed(2)}mm" svg:height="${targetH.toFixed(2)}mm" draw:z-index="0"><draw:image xlink:href="Pictures/${imgName}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame>`;
        }
        return null;
      }
    };

    let bodyContentXml = '';
    if (Array.isArray(options.blocks) && options.blocks.length > 0) {
      bodyContentXml = renderAstBlocksToOdt(options.blocks, imgContext);
    } else {
      let tokens = [];
      if (MarkedClass) {
        const m = new MarkedClass({ gfm: true, breaks: true });
        tokens = m.lexer(markdown);
      } else if (typeof marked !== 'undefined' && marked.lexer) {
        tokens = marked.lexer(markdown);
      } else {
        tokens = markdown.split(/\n\n+/).map(block => ({
          type: 'paragraph',
          tokens: [{ type: 'text', text: block.trim() }]
        }));
      }
      bodyContentXml = renderBlockTokens(tokens, imgContext);
    }

    const fontDeclsXml = buildFontFaceDecls(Array.from(usedFonts));

    // 2. META-INF/manifest.xml
    const manifestXml = `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.2">
  <manifest:file-entry manifest:full-path="/" manifest:version="1.2" manifest:media-type="application/vnd.oasis.opendocument.text"/>
  <manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
  <manifest:file-entry manifest:full-path="styles.xml" manifest:media-type="text/xml"/>
  <manifest:file-entry manifest:full-path="meta.xml" manifest:media-type="text/xml"/>
  ${manifestEntries.join('\n  ')}
</manifest:manifest>`;
    zip.folder('META-INF').file('manifest.xml', manifestXml);

    // 3. meta.xml
    const metaXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-meta xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" office:version="1.2">
  <office:meta>
    <meta:generator>ClassManagementTools</meta:generator>
    <dc:title>${escapeXml(title)}</dc:title>
    <dc:date>${new Date().toISOString()}</dc:date>
  </office:meta>
</office:document-meta>`;
    zip.file('meta.xml', metaXml);

    // Footer & page numbers
    const hasFooter = !!(options.footer && options.footerText);
    const hasPageNum = !!options.pageNumbers;
    let footerStyleXml = '';
    let masterFooterXml = '';
    if (hasFooter || hasPageNum) {
      const fAlign = cssAlignToOdt(options.footerAlign || options.pageNumbersPos || 'center') || 'center';
      footerStyleXml = `
    <style:style style:name="Footer_Style" style:family="paragraph">
      <style:paragraph-properties fo:text-align="${fAlign}" fo:margin-top="4pt"/>
      <style:text-properties fo:font-size="9pt" fo:color="#666666" style:font-name="${escapeXml(rawFont)}"/>
    </style:style>`;
      const parts = [];
      if (hasFooter) parts.push(escapeOdtText(String(options.footerText)));
      if (hasPageNum) parts.push('<text:page-number/> / <text:page-count/>');
      masterFooterXml = `<style:footer><text:p text:style-name="Footer_Style">${parts.join(' — ')}</text:p></style:footer>`;
    }

    // 4. styles.xml
    const stylesXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-styles xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" office:version="1.2">
  ${fontDeclsXml}
  <office:styles>
    <style:default-style style:family="paragraph">
      <style:paragraph-properties fo:line-height="${escapeXml(lineHeightOdt)}" fo:margin-bottom="6pt"/>
      <style:text-properties fo:font-size="${fontSizePt}pt" style:font-name="${escapeXml(rawFont)}" fo:color="${escapeXml(bodyColor)}"/>
    </style:default-style>
    <style:style style:name="PageBreak" style:family="paragraph">
      <style:paragraph-properties fo:break-before="page"/>
    </style:style>${footerStyleXml}
  </office:styles>
  <office:automatic-styles>
    <style:page-layout style:name="PM1">
      <style:page-layout-properties fo:page-width="${pageW}mm" fo:page-height="${pageH}mm" style:print-orientation="${orientation}" fo:margin-top="${mt}mm" fo:margin-bottom="${mb}mm" fo:margin-left="${ml}mm" fo:margin-right="${mr}mm"/>
    </style:page-layout>
  </office:automatic-styles>
  <office:master-styles>
    <style:master-page style:name="Standard" style:page-layout-name="PM1">${masterFooterXml}</style:master-page>
  </office:master-styles>
</office:document-styles>`;
    zip.file('styles.xml', stylesXml);

    const buildHeadingStyle = (lvl, defaultPt) => {
      const h = headingsMap[lvl] || {};
      const pt = h.fontSize ? parseFloat(h.fontSize) : defaultPt;
      const col = h.color || bodyColor;
      const fn = h.fontFamily ? String(h.fontFamily).split(',')[0].trim().replace(/^['"]|['"]$/g, '') : rawFont;
      const textProps = [`fo:font-size="${pt}pt"`, 'fo:font-weight="bold"', `fo:color="${escapeXml(col)}"`];
      if (fn) textProps.push(`style:font-name="${escapeXml(fn)}"`);
      const paraProps = [`fo:margin-top="${Math.max(4, Math.round(defaultPt * 0.6))}pt"`, `fo:margin-bottom="${Math.max(2, Math.round(defaultPt * 0.3))}pt"`];
      if (h.align && cssAlignToOdt(h.align)) paraProps.push(`fo:text-align="${cssAlignToOdt(h.align)}"`);
      if (h.borderBottom) paraProps.push(`fo:border-bottom="1pt solid ${escapeXml(borderColor)}" fo:padding-bottom="2pt"`);
      if (h.bg) paraProps.push(`fo:background-color="${escapeXml(h.bg)}"`);
      return `<style:style style:name="Heading_${lvl}" style:family="paragraph" style:default-outline-level="${lvl}"><style:text-properties ${textProps.join(' ')}/><style:paragraph-properties ${paraProps.join(' ')}/></style:style>`;
    };

    const listBulletStyle = `
    <text:list-style style:name="List_Bullet">
      <text:list-level-style-bullet text:level="1" text:bullet-char="•"><style:list-level-properties text:space-before="6mm" text:min-label-width="4mm"/></text:list-level-style-bullet>
      <text:list-level-style-bullet text:level="2" text:bullet-char="◦"><style:list-level-properties text:space-before="12mm" text:min-label-width="4mm"/></text:list-level-style-bullet>
      <text:list-level-style-bullet text:level="3" text:bullet-char="▪"><style:list-level-properties text:space-before="18mm" text:min-label-width="4mm"/></text:list-level-style-bullet>
    </text:list-style>`;
    const listOrderedStyle = `
    <text:list-style style:name="List_Ordered">
      <text:list-level-style-number text:level="1" style:num-format="1" style:num-suffix="."><style:list-level-properties text:space-before="6mm" text:min-label-width="5mm"/></text:list-level-style-number>
      <text:list-level-style-number text:level="2" style:num-format="a" style:num-suffix="."><style:list-level-properties text:space-before="12mm" text:min-label-width="5mm"/></text:list-level-style-number>
      <text:list-level-style-number text:level="3" style:num-format="i" style:num-suffix="."><style:list-level-properties text:space-before="18mm" text:min-label-width="5mm"/></text:list-level-style-number>
    </text:list-style>`;

    // 5. content.xml
    const contentXml = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0" xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0" xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink" office:version="1.2">
  ${fontDeclsXml}
  <office:automatic-styles>
    <style:style style:name="Standard" style:family="paragraph"/>
    <style:style style:name="Bold" style:family="text"><style:text-properties fo:font-weight="bold"/></style:style>
    <style:style style:name="Italic" style:family="text"><style:text-properties fo:font-style="italic"/></style:style>
    <style:style style:name="Strikethrough" style:family="text"><style:text-properties style:text-line-through-style="solid"/></style:style>
    <style:style style:name="Source_Text" style:family="text"><style:text-properties fo:font-family="${escapeXml(codeFont)}" fo:background-color="${escapeXml(codeBg)}" fo:color="${escapeXml(codeColor)}"/></style:style>
    <style:style style:name="PageBreak" style:family="paragraph"><style:paragraph-properties fo:break-before="page"/></style:style>
    <style:style style:name="Graphics" style:family="graphic"><style:graphic-properties svg:stroke-color="none" draw:fill="none"/></style:style>
    ${buildHeadingStyle(1, 20)}
    ${buildHeadingStyle(2, 16)}
    ${buildHeadingStyle(3, 13)}
    ${buildHeadingStyle(4, 11)}
    ${buildHeadingStyle(5, 10)}
    ${buildHeadingStyle(6, 9)}
    <style:style style:name="Preformatted_Text" style:family="paragraph"><style:text-properties fo:font-family="${escapeXml(codeFont)}" fo:font-size="9.5pt" fo:color="${escapeXml(codeColor)}"/><style:paragraph-properties fo:margin-top="2pt" fo:margin-bottom="2pt" fo:padding="4pt" fo:background-color="${escapeXml(codeBg)}"/></style:style>
    <style:style style:name="Horizontal_Line" style:family="paragraph"><style:paragraph-properties fo:border-bottom="1.5pt solid ${escapeXml(hrColor)}" fo:margin-top="8pt" fo:margin-bottom="12pt"/></style:style>
    <style:style style:name="Blockquote" style:family="paragraph"><style:paragraph-properties fo:margin-left="6pt" fo:margin-right="6pt" fo:margin-top="4pt" fo:margin-bottom="6pt" fo:border-left="3pt solid ${escapeXml(bqBorder)}" fo:padding-left="8pt" fo:background-color="${escapeXml(bqBg)}"/><style:text-properties fo:font-style="italic" fo:color="${escapeXml(bqColor)}"/></style:style>
    <style:style style:name="Table_Style" style:family="table"><style:table-properties style:width="100%" table:align="margins" fo:margin-top="4pt" fo:margin-bottom="8pt"/></style:style>
    <style:style style:name="TableHeader" style:family="table-cell"><style:table-cell-properties fo:border="1pt solid ${escapeXml(borderColor)}" fo:background-color="${escapeXml(tableThBg)}" fo:padding="5pt"/></style:style>
    <style:style style:name="TableCell" style:family="table-cell"><style:table-cell-properties fo:border="0.5pt solid ${escapeXml(borderColor)}" fo:padding="5pt"/></style:style>
    <style:style style:name="TableCellBorderless" style:family="table-cell"><style:table-cell-properties fo:border="none" fo:padding="2pt"/></style:style>
    <style:style style:name="Table_Header_Text" style:family="paragraph"><style:text-properties fo:font-weight="bold" fo:color="${escapeXml(tableThColor)}"/></style:style>
    ${listBulletStyle}
    ${listOrderedStyle}
    ${Array.from(dynamicListStyles.values()).join('\n    ')}
    ${Array.from(dynamicTextStyles.values()).join('\n    ')}
    ${Array.from(dynamicParaStyles.values()).join('\n    ')}
  </office:automatic-styles>
  <office:body>
    <office:text>
      ${bodyContentXml}
    </office:text>
  </office:body>
</office:document-content>`;
    zip.file('content.xml', contentXml);

    return await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  }

  // ───────────────────────────────────────────────────────────────────────────
  // ODT BUFFER TO RICH MARKDOWN + LAYOUT + IMAGES (OPEN & LIVE EDIT)
  // ───────────────────────────────────────────────────────────────────────────

  function inferImageMime(href) {
    const h = String(href || '').toLowerCase();
    if (h.endsWith('.jpg') || h.endsWith('.jpeg')) return 'image/jpeg';
    if (h.endsWith('.gif')) return 'image/gif';
    if (h.endsWith('.webp')) return 'image/webp';
    if (h.endsWith('.svg')) return 'image/svg+xml';
    if (h.endsWith('.bmp')) return 'image/bmp';
    return 'image/png';
  }

  function isMonoFont(name) {
    return /mono|courier|consolas|menlo|lucida console|source code|fira code|dejavu sans mono|liberation mono/i.test(String(name || ''));
  }

  function parseStyleMap(stylesRoot, contentRoot) {
    const textStyles = new Map();
    const paraStyles = new Map();
    const listStyles = new Map();

    const collectFromContainer = (container) => {
      if (!container) return;
      for (const node of (container.children || [])) {
        if (!node || typeof node !== 'object') continue;
        if (node.tag === 'style:style') {
          const name = node.attrs['style:name'];
          const family = node.attrs['style:family'];
          const parent = node.attrs['style:parent-style-name'] || null;
          if (!name) continue;
          const tp = findChild(node, 'style:text-properties');
          const pp = findChild(node, 'style:paragraph-properties');
          const entry = {
            name,
            parent,
            outlineLevel: node.attrs['style:default-outline-level'] ? parseInt(node.attrs['style:default-outline-level'], 10) : null,
            textProps: tp ? tp.attrs : {},
            paraProps: pp ? pp.attrs : {}
          };
          if (family === 'text') textStyles.set(name, entry);
          else if (family === 'paragraph') paraStyles.set(name, entry);
        } else if (node.tag === 'text:list-style') {
          const name = node.attrs['style:name'];
          if (!name) continue;
          const levels = {};
          for (const ch of (node.children || [])) {
            if (!ch || typeof ch !== 'object') continue;
            const lvl = parseInt(ch.attrs && ch.attrs['text:level'], 10) || 1;
            if (ch.tag === 'text:list-level-style-number') levels[lvl] = 'ordered';
            else if (ch.tag === 'text:list-level-style-bullet') levels[lvl] = 'bullet';
          }
          listStyles.set(name, levels);
        }
      }
    };

    for (const root of [stylesRoot, contentRoot]) {
      if (!root) continue;
      const docEl = root.children.find(c => c && typeof c === 'object');
      if (!docEl) continue;
      collectFromContainer(findChild(docEl, 'office:styles'));
      collectFromContainer(findChild(docEl, 'office:automatic-styles'));
    }

    function resolveProps(map, name, kind) {
      const merged = {};
      const chain = [];
      let cur = name;
      const visited = new Set();
      while (cur && !visited.has(cur)) {
        visited.add(cur);
        const entry = map.get(cur);
        if (!entry) break;
        chain.unshift(entry);
        cur = entry.parent;
      }
      for (const entry of chain) {
        const src = kind === 'text' ? entry.textProps : entry.paraProps;
        Object.assign(merged, src);
        if (kind === 'para' && entry.outlineLevel) merged._outlineLevel = entry.outlineLevel;
      }
      return merged;
    }

    function getTextStyleInfo(styleName) {
      const props = styleName ? resolveProps(textStyles, styleName, 'text') : {};
      const nm = String(styleName || '').toLowerCase();
      const fw = String(props['fo:font-weight'] || '').toLowerCase();
      const fs = String(props['fo:font-style'] || '').toLowerCase();
      const ul = String(props['style:text-underline-style'] || '').toLowerCase();
      const lt = String(props['style:text-line-through-style'] || '').toLowerCase();
      const pos = String(props['style:text-position'] || '').toLowerCase();
      const ff = props['fo:font-family'] || props['style:font-name'] || '';
      const color = props['fo:color'] || '';
      const bg = props['fo:background-color'] || '';

      return {
        bold: fw === 'bold' || parseInt(fw, 10) >= 600 || (!fw && /bold|strong/i.test(nm)),
        italic: fs === 'italic' || fs === 'oblique' || (!fs && /italic|emphasis|oblique/i.test(nm)),
        underline: (ul && ul !== 'none'),
        strike: (lt && lt !== 'none') || (!lt && /strike/i.test(nm)),
        sup: pos.startsWith('super') || (parseFloat(pos) > 0),
        sub: pos.startsWith('sub') || (parseFloat(pos) < 0),
        code: isMonoFont(ff) || /source|code|mono/i.test(nm),
        color: color && color.toLowerCase() !== 'transparent' ? color : '',
        bg: bg && bg.toLowerCase() !== 'transparent' ? bg : ''
      };
    }

    function getParaStyleInfo(styleName) {
      const pProps = styleName ? resolveProps(paraStyles, styleName, 'para') : {};
      const tProps = styleName ? resolveProps(paraStyles, styleName, 'text') : {};
      const nm = String(styleName || '');
      const decodedName = nm.replace(/_20_/g, ' ');
      const alignRaw = String(pProps['fo:text-align'] || '').toLowerCase();
      let align = '';
      if (alignRaw === 'center') align = 'center';
      else if (alignRaw === 'end' || alignRaw === 'right') align = 'right';
      else if (alignRaw === 'justify') align = 'justify';

      const breakBefore = String(pProps['fo:break-before'] || '').toLowerCase() === 'page';
      const hasBorderBottom = !!(pProps['fo:border-bottom'] && pProps['fo:border-bottom'] !== 'none');
      const hasBorderLeft = !!(pProps['fo:border-left'] && pProps['fo:border-left'] !== 'none');
      const isBlockquote = /blockquote|quotations|^quote$/i.test(decodedName) || hasBorderLeft;
      const isPreformatted = /preformatted|source.?code/i.test(decodedName) || isMonoFont(tProps['fo:font-family'] || tProps['style:font-name'] || '');

      let headingLevel = pProps._outlineLevel || null;
      if (!headingLevel) {
        const hm = decodedName.match(/^Heading[\s_]+([1-6])$/i);
        if (hm) headingLevel = parseInt(hm[1], 10);
      }

      return {
        align,
        breakBefore,
        hasBorderBottom,
        isBlockquote,
        isPreformatted,
        headingLevel
      };
    }

    function isListOrdered(styleName, depth = 1) {
      if (styleName && listStyles.has(styleName)) {
        const levels = listStyles.get(styleName);
        if (levels[depth]) return levels[depth] === 'ordered';
        if (levels[1]) return levels[1] === 'ordered';
      }
      return /number|ordered/i.test(String(styleName || ''));
    }

    return { getTextStyleInfo, getParaStyleInfo, isListOrdered };
  }

  function applyInlineFormat(text, info) {
    if (!text) return '';
    // Keep surrounding whitespace outside formatting markers so Markdown stays valid
    const leading = (text.match(/^\s*/) || [''])[0];
    const trailing = (text.match(/\s*$/) || [''])[0];
    const core = text.slice(leading.length, text.length - trailing.length);
    if (!core) return text;

    let out = core;
    if (info.code) {
      out = out.includes('`') ? '`` ' + out + ' ``' : '`' + out + '`';
    } else {
      if (info.bold && info.italic) out = '***' + out + '***';
      else if (info.bold) out = '**' + out + '**';
      else if (info.italic) out = '*' + out + '*';
      if (info.strike) out = '~~' + out + '~~';
      if (info.underline) out = '<u>' + out + '</u>';
      if (info.sup) out = '<sup>' + out + '</sup>';
      if (info.sub) out = '<sub>' + out + '</sub>';
      if (info.color || info.bg) {
        const styles = [];
        if (info.color && !/^#?(000000|000|222222|222)$/i.test(info.color)) styles.push('color:' + info.color);
        if (info.bg) styles.push('background-color:' + info.bg);
        if (styles.length) out = `<span style="${styles.join(';')}">${out}</span>`;
      }
    }
    return leading + out + trailing;
  }

  function renderOdtInlineChildren(children, ctx) {
    let out = '';
    for (const ch of (children || [])) {
      if (typeof ch === 'string') {
        out += ch;
        continue;
      }
      if (!ch || typeof ch !== 'object') continue;
      switch (ch.tag) {
        case 'text:line-break':
          out += '  \n';
          break;
        case 'text:tab':
          out += '\t';
          break;
        case 'text:s': {
          const cnt = parseInt(ch.attrs['text:c'], 10);
          out += ' '.repeat(isNaN(cnt) || cnt < 1 ? 1 : cnt);
          break;
        }
        case 'text:span': {
          const styleName = ch.attrs['text:style-name'] || '';
          const info = ctx.styles.getTextStyleInfo(styleName);
          const inner = renderOdtInlineChildren(ch.children, ctx);
          out += applyInlineFormat(inner, info);
          break;
        }
        case 'text:a': {
          const href = ch.attrs['xlink:href'] || '';
          const inner = renderOdtInlineChildren(ch.children, ctx).trim() || href;
          out += href ? `[${inner}](${href})` : inner;
          break;
        }
        case 'draw:frame': {
          const imgNode = findChild(ch, 'draw:image');
          if (imgNode && imgNode.attrs['xlink:href']) {
            const href = imgNode.attrs['xlink:href'];
            const dataUrl = ctx.images[href] || '';
            const alt = ch.attrs['draw:name'] || href.split('/').pop() || 'image';
            if (dataUrl) {
              out += `![${alt}](${dataUrl})`;
            } else {
              out += `*[Image: ${alt}]*`;
            }
          } else if (findChild(ch, 'draw:text-box')) {
            ctx.warnings.add('drawings');
            out += renderOdtInlineChildren(findChild(ch, 'draw:text-box').children, ctx);
          } else {
            ctx.warnings.add('drawings');
          }
          break;
        }
        case 'draw:object':
        case 'draw:object-ole':
          ctx.warnings.add('ole_objects');
          break;
        case 'office:annotation':
          ctx.warnings.add('comments');
          break;
        case 'text:change':
        case 'text:change-start':
        case 'text:change-end':
          ctx.warnings.add('tracked_changes');
          break;
        case 'text:note': {
          const body = findChild(ch, 'text:note-body');
          if (body) {
            const noteTxt = getPlainNodeText(body).trim();
            if (noteTxt) out += ` (${noteTxt})`;
          }
          break;
        }
        default:
          out += renderOdtInlineChildren(ch.children, ctx);
          break;
      }
    }
    return out;
  }

  function renderOdtList(listNode, ctx, depth = 0, inheritedStyle = '') {
    const styleName = listNode.attrs['text:style-name'] || inheritedStyle || '';
    const ordered = ctx.styles.isListOrdered(styleName, depth + 1);
    const lines = [];
    let idx = 1;
    const indent = '  '.repeat(depth);

    for (const item of findChildren(listNode, 'text:list-item')) {
      let emittedFirst = false;
      for (const ch of (item.children || [])) {
        if (!ch || typeof ch !== 'object') continue;
        if (ch.tag === 'text:p' || ch.tag === 'text:h') {
          const txt = renderOdtInlineChildren(ch.children, ctx).trim();
          if (!emittedFirst) {
            lines.push(`${indent}${ordered ? (idx++ + '.') : '-'} ${txt}`);
            emittedFirst = true;
          } else if (txt) {
            lines.push(`${indent}  ${txt}`);
          }
        } else if (ch.tag === 'text:list') {
          if (!emittedFirst) {
            lines.push(`${indent}${ordered ? (idx++ + '.') : '-'}`);
            emittedFirst = true;
          }
          const subLines = renderOdtList(ch, ctx, depth + 1, styleName);
          lines.push(...subLines);
        }
      }
    }
    return lines;
  }

  function renderOdtTable(tableNode, ctx) {
    const rawRows = [];
    const collectRows = (container) => {
      for (const ch of (container.children || [])) {
        if (!ch || typeof ch !== 'object') continue;
        if (ch.tag === 'table:table-header-rows' || ch.tag === 'table:table-rows') {
          collectRows(ch);
        } else if (ch.tag === 'table:table-row') {
          const repRow = Math.min(200, Math.max(1, parseInt(ch.attrs['table:number-rows-repeated'], 10) || 1));
          const cells = [];
          for (const cell of (ch.children || [])) {
            if (!cell || typeof cell !== 'object') continue;
            if (cell.tag === 'table:covered-table-cell') {
              cells.push('');
              continue;
            }
            if (cell.tag !== 'table:table-cell') continue;
            const repCol = Math.min(50, Math.max(1, parseInt(cell.attrs['table:number-columns-repeated'], 10) || 1));
            const cellParas = [];
            for (const cch of (cell.children || [])) {
              if (!cch || typeof cch !== 'object') continue;
              if (cch.tag === 'text:p' || cch.tag === 'text:h') {
                cellParas.push(renderOdtInlineChildren(cch.children, ctx).trim());
              } else if (cch.tag === 'text:list') {
                cellParas.push(renderOdtList(cch, ctx, 0, '').join(' '));
              }
            }
            const cellText = cellParas.filter(Boolean).join('<br>').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
            // Avoid expanding huge trailing empty repeated columns (common in LibreOffice)
            const expandCount = (!cellText && repCol > 8) ? 1 : repCol;
            for (let k = 0; k < expandCount; k++) cells.push(cellText);
          }
          const isEmptyRow = cells.every(c => !c);
          const actualRep = (isEmptyRow && repRow > 2) ? 0 : repRow;
          for (let r = 0; r < actualRep; r++) rawRows.push(cells.slice());
        }
      }
    };
    collectRows(tableNode);
    if (!rawRows.length) return [];

    // Trim trailing all-empty columns across table
    let maxCols = Math.max(...rawRows.map(r => r.length));
    while (maxCols > 1 && rawRows.every(r => !r[maxCols - 1])) maxCols--;

    const header = rawRows[0].slice(0, maxCols);
    while (header.length < maxCols) header.push('');

    const out = [
      '| ' + header.join(' | ') + ' |',
      '| ' + header.map(() => '---').join(' | ') + ' |'
    ];
    for (let i = 1; i < rawRows.length; i++) {
      const row = rawRows[i].slice(0, maxCols);
      while (row.length < maxCols) row.push('');
      out.push('| ' + row.join(' | ') + ' |');
    }
    return out;
  }

  function convertOdtBodyToMarkdown(textNode, ctx) {
    if (!textNode) return '';
    const blocks = [];
    let codeBuffer = null;

    const flushCode = () => {
      if (codeBuffer !== null) {
        blocks.push('```\n' + codeBuffer.join('\n') + '\n```');
        codeBuffer = null;
      }
    };

    for (const node of (textNode.children || [])) {
      if (!node || typeof node !== 'object') continue;
      if (node.tag === 'text:tracked-changes') {
        ctx.warnings.add('tracked_changes');
        continue;
      }
      if (node.tag === 'text:h') {
        flushCode();
        const styleName = node.attrs['text:style-name'] || '';
        const pInfo = ctx.styles.getParaStyleInfo(styleName);
        if (pInfo.breakBefore) blocks.push('<div class="page-break"></div>');
        const lvl = parseInt(node.attrs['text:outline-level'], 10) || pInfo.headingLevel || 1;
        const clamped = Math.max(1, Math.min(6, lvl));
        const txt = renderOdtInlineChildren(node.children, ctx).trim();
        if (txt) {
          const line = pInfo.align
            ? `<h${clamped} style="text-align:${pInfo.align}">${txt}</h${clamped}>`
            : `${'#'.repeat(clamped)} ${txt}`;
          blocks.push(line);
        }
      } else if (node.tag === 'text:p') {
        const styleName = node.attrs['text:style-name'] || '';
        const pInfo = ctx.styles.getParaStyleInfo(styleName);
        if (pInfo.breakBefore) {
          flushCode();
          blocks.push('<div class="page-break"></div>');
        }
        if (pInfo.isPreformatted) {
          if (codeBuffer === null) codeBuffer = [];
          codeBuffer.push(getPlainNodeText(node));
          continue;
        }
        flushCode();
        const txt = renderOdtInlineChildren(node.children, ctx);
        const trimmed = txt.trim();
        if (!trimmed) {
          if (pInfo.hasBorderBottom) blocks.push('---');
          continue;
        }
        if (pInfo.headingLevel && pInfo.headingLevel >= 1 && pInfo.headingLevel <= 6) {
          blocks.push(`${'#'.repeat(pInfo.headingLevel)} ${trimmed}`);
        } else if (pInfo.isBlockquote) {
          blocks.push(trimmed.split('\n').map(l => '> ' + l).join('\n'));
        } else if (pInfo.align) {
          blocks.push(`<p style="text-align:${pInfo.align}">${trimmed}</p>`);
        } else {
          blocks.push(trimmed);
        }
      } else if (node.tag === 'text:list') {
        flushCode();
        const listLines = renderOdtList(node, ctx, 0, '');
        if (listLines.length) blocks.push(listLines.join('\n'));
      } else if (node.tag === 'table:table') {
        flushCode();
        const tableLines = renderOdtTable(node, ctx);
        if (tableLines.length) blocks.push(tableLines.join('\n'));
      } else if (node.tag === 'text:section') {
        flushCode();
        const inner = convertOdtBodyToMarkdown(node, ctx);
        if (inner) blocks.push(inner);
      }
    }
    flushCode();
    return blocks.join('\n\n').trim();
  }

  async function odtBufferToMarkdown(buffer) {
    if (!JSZip) throw new Error('JSZip library is required to read ODT files.');

    const zip = await JSZip.loadAsync(buffer);
    const contentXmlFile = zip.file('content.xml');
    if (!contentXmlFile) {
      throw new Error('Invalid ODT file: content.xml not found.');
    }

    // 1. Read manifest MIME map
    const mimeByPath = {};
    const manifestFile = zip.file('META-INF/manifest.xml');
    if (manifestFile) {
      try {
        const mXml = await manifestFile.async('text');
        const mRoot = parseXml(mXml);
        const manifestEl = findChild(mRoot, 'manifest:manifest');
        if (manifestEl) {
          for (const entry of findChildren(manifestEl, 'manifest:file-entry')) {
            const fp = entry.attrs['manifest:full-path'];
            const mt = entry.attrs['manifest:media-type'];
            if (fp && mt) mimeByPath[fp] = mt;
          }
        }
      } catch (_) {}
    }

    // 2. Extract embedded images from Pictures/*
    const images = {};
    for (const fileName of Object.keys(zip.files)) {
      const f = zip.files[fileName];
      if (!f || f.dir) continue;
      if (/^Pictures\//i.test(fileName)) {
        try {
          const b64 = await f.async('base64');
          const mime = mimeByPath[fileName] || inferImageMime(fileName);
          if (mime.startsWith('image/')) {
            images[fileName] = `data:${mime};base64,${b64}`;
          }
        } catch (_) {}
      }
    }

    // 3. Parse XML trees & style maps
    const contentXml = await contentXmlFile.async('text');
    const contentRoot = parseXml(contentXml);

    let stylesRoot = null;
    const stylesXmlFile = zip.file('styles.xml');
    let stylesXml = '';
    if (stylesXmlFile) {
      try {
        stylesXml = await stylesXmlFile.async('text');
        stylesRoot = parseXml(stylesXml);
      } catch (e) {
        console.warn('Could not parse ODT styles.xml:', e);
      }
    }

    const styleResolver = parseStyleMap(stylesRoot, contentRoot);
    const warnings = new Set();
    const ctx = { styles: styleResolver, images, warnings };

    const docContent = findChild(contentRoot, 'office:document-content') || contentRoot;
    const bodyEl = findChild(docContent, 'office:body');
    const textEl = bodyEl ? findChild(bodyEl, 'office:text') : null;
    const markdown = convertOdtBodyToMarkdown(textEl || docContent, ctx);

    // 4. Extract layout & typography from styles.xml
    const layout = {
      size: 'A4',
      orientation: 'portrait',
      margins: { top: 25, right: 25, bottom: 25, left: 25 },
      fontFamily: 'Segoe UI',
      fontSize: 11,
      pageNumbers: false,
      footer: false,
      footerText: ''
    };

    if (stylesXml) {
      try {
        const widthMatch = stylesXml.match(/fo:page-width="([^"]+)"/i);
        const heightMatch = stylesXml.match(/fo:page-height="([^"]+)"/i);
        if (widthMatch && heightMatch) {
          const w = parseLengthToMm(widthMatch[1]);
          const h = parseLengthToMm(heightMatch[1]);
          if (w && h) {
            if (w > h) layout.orientation = 'landscape';
            let matched = false;
            for (const [name, dim] of Object.entries(PAGE_SIZES_MM)) {
              if ((Math.abs(dim.w - w) < 2 && Math.abs(dim.h - h) < 2) ||
                  (Math.abs(dim.h - w) < 2 && Math.abs(dim.w - h) < 2)) {
                layout.size = name;
                matched = true;
                break;
              }
            }
            if (!matched) {
              layout.size = 'Custom';
              layout.customW = Math.round(w);
              layout.customH = Math.round(h);
            }
          }
        }

        const mtMatch = stylesXml.match(/fo:margin-top="([^"]+)"/i);
        const mrMatch = stylesXml.match(/fo:margin-right="([^"]+)"/i);
        const mbMatch = stylesXml.match(/fo:margin-bottom="([^"]+)"/i);
        const mlMatch = stylesXml.match(/fo:margin-left="([^"]+)"/i);
        if (mtMatch) { const v = parseLengthToMm(mtMatch[1]); if (v != null) layout.margins.top = Math.round(v * 10) / 10; }
        if (mrMatch) { const v = parseLengthToMm(mrMatch[1]); if (v != null) layout.margins.right = Math.round(v * 10) / 10; }
        if (mbMatch) { const v = parseLengthToMm(mbMatch[1]); if (v != null) layout.margins.bottom = Math.round(v * 10) / 10; }
        if (mlMatch) { const v = parseLengthToMm(mlMatch[1]); if (v != null) layout.margins.left = Math.round(v * 10) / 10; }

        const defaultStyleMatch = stylesXml.match(/<style:default-style[^>]*style:family="paragraph"[^>]*>([\s\S]*?)<\/style:default-style>/i);
        const fontSrc = defaultStyleMatch ? defaultStyleMatch[1] : stylesXml;
        const fontMatch = fontSrc.match(/(?:style:font-name|fo:font-family)="([^"]+)"/i);
        if (fontMatch) layout.fontFamily = fontMatch[1].replace(/^['"]|['"]$/g, '');
        const sizeMatch = fontSrc.match(/fo:font-size="([0-9.]+)pt"/i);
        if (sizeMatch) layout.fontSize = parseFloat(sizeMatch[1]);

        if (/<text:page-number\s*\/?>/i.test(stylesXml)) {
          layout.pageNumbers = true;
        }
      } catch (e) {
        console.warn('Could not parse ODT styles.xml metadata:', e);
      }
    }

    // 5. Extract title metadata
    let title = '';
    const metaFile = zip.file('meta.xml');
    if (metaFile) {
      try {
        const metaXml = await metaFile.async('text');
        const tMatch = metaXml.match(/<dc:title>([\s\S]*?)<\/dc:title>/i);
        if (tMatch) title = unescapeXml(tMatch[1]).trim();
      } catch (_) {}
    }

    return {
      ok: true,
      markdown,
      layout,
      title,
      images,
      warnings: Array.from(warnings)
    };
  }

  return {
    markdownToOdtBuffer,
    odtBufferToMarkdown
  };
}));
