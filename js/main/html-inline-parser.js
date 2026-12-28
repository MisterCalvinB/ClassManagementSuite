// Shared lightweight HTML fragment parser for ODT and DOCX export converters.
// Converts inline HTML tags, inline CSS styles, and block HTML fragments into the
// common block/run AST already understood by odt-converter.js and ipc-doc-export.js.
'use strict';

function decodeHtmlEntities(str) {
  if (!str) return '';
  return String(str)
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      try { return String.fromCodePoint(parseInt(hex, 16)); } catch (_) { return ''; }
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      try { return String.fromCodePoint(parseInt(dec, 10)); } catch (_) { return ''; }
    })
    .replace(/&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&gt;/gi, '>')
    .replace(/&lt;/gi, '<')
    .replace(/&amp;/gi, '&');
}

function parseCssLengthToPt(val) {
  if (!val) return null;
  const m = String(val).trim().match(/^(-?[0-9.]+)\s*(pt|px|em|rem|mm|cm|in)?$/i);
  if (!m) return null;
  const num = parseFloat(m[1]);
  if (isNaN(num)) return null;
  const unit = (m[2] || 'pt').toLowerCase();
  if (unit === 'pt') return num;
  if (unit === 'px') return +(num * 0.75).toFixed(2);
  if (unit === 'mm') return +(num * 2.83465).toFixed(2);
  if (unit === 'cm') return +(num * 28.3465).toFixed(2);
  if (unit === 'in') return +(num * 72).toFixed(2);
  if (unit === 'em' || unit === 'rem') return +(num * 11).toFixed(2);
  return num;
}

function parseInlineCssStyle(styleStr) {
  const out = {};
  if (!styleStr || typeof styleStr !== 'string') return out;
  const decls = styleStr.split(';');
  for (let i = 0; i < decls.length; i++) {
    const colon = decls[i].indexOf(':');
    if (colon === -1) continue;
    const prop = decls[i].slice(0, colon).trim().toLowerCase();
    const val = decls[i].slice(colon + 1).trim();
    if (!prop || !val) continue;
    const valLower = val.toLowerCase();
    switch (prop) {
      case 'font-weight':
        if (valLower === 'bold' || valLower === 'bolder' || parseInt(valLower, 10) >= 600) out.bold = true;
        else if (valLower === 'normal' || parseInt(valLower, 10) <= 400) out.bold = false;
        break;
      case 'font-style':
        if (valLower === 'italic' || valLower === 'oblique') out.italic = true;
        else if (valLower === 'normal') out.italic = false;
        break;
      case 'text-decoration':
      case 'text-decoration-line':
        if (valLower.includes('underline')) out.underline = true;
        if (valLower.includes('line-through')) out.strike = true;
        break;
      case 'color':
        if (valLower !== 'inherit' && valLower !== 'initial') out.color = val;
        break;
      case 'background':
      case 'background-color': {
        if (valLower !== 'transparent' && valLower !== 'none' && valLower !== 'inherit') {
          const colorMatch = val.match(/(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)|[a-zA-Z]+)/);
          if (colorMatch && colorMatch[1].toLowerCase() !== 'transparent' && colorMatch[1].toLowerCase() !== 'none') {
            out.bg = colorMatch[1];
          }
        }
        break;
      }
      case 'font-family':
        out.font = val;
        break;
      case 'font-size': {
        const pt = parseCssLengthToPt(val);
        if (pt && pt > 0) out.fontSize = pt + 'pt';
        break;
      }
      case 'text-align':
        if (/^(left|right|center|justify|start|end)$/.test(valLower)) out.align = valLower;
        break;
      case 'vertical-align':
        if (valLower === 'super') out.sup = true;
        else if (valLower === 'sub') out.sub = true;
        break;
      case 'border-bottom': {
        const bm = val.match(/([0-9.]+(?:px|pt|mm|cm)?)\s+(solid|dashed|dotted)\s+(#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)|[a-zA-Z]+)/i);
        if (bm) {
          out.borderBottom = {
            widthPt: parseCssLengthToPt(bm[1]) || 0.75,
            style: bm[2].toLowerCase(),
            color: bm[3]
          };
        }
        break;
      }
      case 'margin-top': {
        const mt = parseCssLengthToPt(val);
        if (mt != null && mt > 0) out.marginTop = mt;
        break;
      }
      case 'margin-bottom': {
        const mb = parseCssLengthToPt(val);
        if (mb != null && mb > 0) out.marginBottom = mb;
        break;
      }
      case 'margin-left': {
        const ml = parseCssLengthToPt(val);
        if (ml != null && ml > 0) out.marginLeft = ml;
        break;
      }
      case 'margin-right': {
        const mr = parseCssLengthToPt(val);
        if (mr != null && mr > 0) out.marginRight = mr;
        break;
      }
      case 'padding': {
        const p = parseCssLengthToPt(val.split(/\s+/)[0]);
        if (p != null && p > 0) out.padding = { top: p, right: p, bottom: p, left: p };
        break;
      }
    }
  }
  return out;
}

function parseHtmlAttrs(attrStr) {
  const attrs = {};
  if (!attrStr) return attrs;
  const re = /([A-Za-z_][\w:.-]*)\s*(?:=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let m;
  while ((m = re.exec(attrStr)) !== null) {
    const key = m[1].toLowerCase();
    const val = m[2] !== undefined ? m[2] : (m[3] !== undefined ? m[3] : (m[4] !== undefined ? m[4] : ''));
    attrs[key] = decodeHtmlEntities(val);
  }
  return attrs;
}

function parseSingleTag(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s.startsWith('<') || !s.endsWith('>')) return null;
  if (s.startsWith('<!--') || s.startsWith('<!') || s.startsWith('<?')) return { kind: 'comment' };
  const isClose = s[1] === '/';
  const selfClosing = !isClose && s.endsWith('/>');
  const inner = s.slice(isClose ? 2 : 1, selfClosing ? -2 : -1).trim();
  const ws = inner.search(/[\s\r\n]/);
  const tag = (ws === -1 ? inner : inner.slice(0, ws)).toLowerCase();
  if (!tag || !/^[a-z][a-z0-9:-]*$/.test(tag)) return null;
  const attrs = isClose ? {} : parseHtmlAttrs(ws === -1 ? '' : inner.slice(ws + 1));
  return {
    kind: isClose ? 'close' : (selfClosing ? 'self' : 'open'),
    tag,
    attrs
  };
}

function styleDeltaForInlineTag(tag, attrs) {
  const delta = {};
  switch (tag) {
    case 'b':
    case 'strong':
      delta.bold = true;
      break;
    case 'i':
    case 'em':
    case 'cite':
    case 'var':
    case 'dfn':
      delta.italic = true;
      break;
    case 'u':
    case 'ins':
      delta.underline = true;
      break;
    case 's':
    case 'del':
    case 'strike':
      delta.strike = true;
      break;
    case 'mark':
      delta.bg = '#fff3a3';
      break;
    case 'sup':
      delta.sup = true;
      break;
    case 'sub':
      delta.sub = true;
      break;
    case 'code':
    case 'kbd':
    case 'samp':
    case 'tt':
      delta.code = true;
      break;
    case 'font':
      if (attrs.color) delta.color = attrs.color;
      if (attrs.face) delta.font = attrs.face;
      break;
  }
  if (attrs && attrs.style) {
    Object.assign(delta, parseInlineCssStyle(attrs.style));
  }
  return delta;
}

const RUN_STYLE_KEYS = ['bold', 'italic', 'underline', 'strike', 'sup', 'sub', 'code', 'color', 'bg', 'font', 'fontSize'];

function pickRunStyle(obj) {
  const out = {};
  if (!obj) return out;
  for (let i = 0; i < RUN_STYLE_KEYS.length; i++) {
    const k = RUN_STYLE_KEYS[i];
    if (obj[k] !== undefined) out[k] = obj[k];
  }
  return out;
}

function mergeStyleStack(stack) {
  const merged = {};
  for (let i = 0; i < stack.length; i++) {
    const item = stack[i] && stack[i].style;
    if (!item) continue;
    for (let j = 0; j < RUN_STYLE_KEYS.length; j++) {
      const k = RUN_STYLE_KEYS[j];
      if (item[k] !== undefined) merged[k] = item[k];
    }
  }
  return merged;
}

function isPageBreakTag(rawHtml) {
  return /class-page-break|page-break-before\s*:\s*always|break-before\s*:\s*page|<!--\s*pagebreak\s*-->/i.test(String(rawHtml || ''));
}

const BLOCK_TAGS = new Set([
  'div', 'p', 'section', 'article', 'header', 'footer', 'main', 'aside', 'figure', 'figcaption',
  'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'pre', 'ul', 'ol', 'li',
  'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'hr', 'details', 'summary'
]);

const VOID_TAGS = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'col', 'area', 'base', 'embed', 'param', 'source', 'track', 'wbr']);

function tokenizeHtml(html) {
  const tokens = [];
  const s = String(html || '');
  let pos = 0;
  while (pos < s.length) {
    const lt = s.indexOf('<', pos);
    if (lt === -1) {
      if (pos < s.length) tokens.push({ kind: 'text', text: decodeHtmlEntities(s.slice(pos)) });
      break;
    }
    if (lt > pos) {
      tokens.push({ kind: 'text', text: decodeHtmlEntities(s.slice(pos, lt)) });
    }
    if (s.startsWith('<!--', lt)) {
      const end = s.indexOf('-->', lt + 4);
      const raw = end === -1 ? s.slice(lt) : s.slice(lt, end + 3);
      tokens.push({ kind: 'comment', raw });
      pos = end === -1 ? s.length : end + 3;
      continue;
    }
    let gt = -1;
    let quote = '';
    for (let i = lt + 1; i < s.length; i++) {
      const c = s[i];
      if (quote) {
        if (c === quote) quote = '';
      } else if (c === '"' || c === "'") {
        quote = c;
      } else if (c === '>') {
        gt = i;
        break;
      }
    }
    if (gt === -1) {
      tokens.push({ kind: 'text', text: decodeHtmlEntities(s.slice(lt)) });
      break;
    }
    const rawTag = s.slice(lt, gt + 1);
    const parsed = parseSingleTag(rawTag);
    if (!parsed) {
      tokens.push({ kind: 'text', text: rawTag });
    } else if (parsed.kind !== 'comment') {
      if (VOID_TAGS.has(parsed.tag) && parsed.kind === 'open') parsed.kind = 'self';
      tokens.push(Object.assign(parsed, { raw: rawTag }));
    }
    pos = gt + 1;
  }
  return tokens;
}

function parseHtmlFragmentToAst(html) {
  const tokens = tokenizeHtml(html);
  const blocks = [];
  const styleStack = [];
  let currentRuns = [];
  let currentBox = null;
  let listStack = [];
  let currentTable = null;
  let currentRow = null;
  let currentCell = null;
  let inPre = false;
  let preLines = [];
  let inBq = false;
  let bqBlocks = [];
  let currentHeadingLevel = 0;

  function pushTarget(block) {
    if (currentCell) {
      // Flatten into cell runs with line breaks
      if (Array.isArray(block.runs)) {
        if (currentCell.runs.length > 0 && block.runs.length > 0) currentCell.runs.push({ type: 'br' });
        for (let i = 0; i < block.runs.length; i++) currentCell.runs.push(block.runs[i]);
      }
      return;
    }
    if (inBq) {
      bqBlocks.push(block);
      return;
    }
    blocks.push(block);
  }

  function flushParagraph() {
    if (currentCell) {
      if (currentRuns.length) {
        for (let i = 0; i < currentRuns.length; i++) currentCell.runs.push(currentRuns[i]);
        currentRuns = [];
      }
      return;
    }
    if (currentHeadingLevel > 0) {
      const hBlock = Object.assign(
        { type: 'heading', depth: currentHeadingLevel, runs: currentRuns },
        currentBox ? { align: currentBox.align, bg: currentBox.bg, borderBottom: currentBox.borderBottom } : {}
      );
      pushTarget(hBlock);
      currentHeadingLevel = 0;
      currentRuns = [];
      currentBox = null;
      return;
    }
    const hasBorderLine = !!(currentBox && currentBox.borderBottom && currentBox.borderBottom.widthPt > 0);
    const hasContent = hasBorderLine || currentRuns.some(r => r.type === 'br' || r.type === 'image' || r.type === 'link' || (r.text && r.text.trim().length > 0));
    if (hasContent) {
      if (listStack.length > 0) {
        const list = listStack[listStack.length - 1];
        if (!list.items.length) list.items.push({ runs: [] });
        const item = list.items[list.items.length - 1];
        for (let i = 0; i < currentRuns.length; i++) item.runs.push(currentRuns[i]);
      } else {
        const p = { type: 'paragraph', runs: currentRuns };
        if (currentBox) {
          if (currentBox.align) p.align = currentBox.align;
          if (currentBox.bg) p.bg = currentBox.bg;
          if (currentBox.borderBottom) p.borderBottom = currentBox.borderBottom;
          if (currentBox.marginTop) p.marginTop = currentBox.marginTop;
          if (currentBox.marginBottom) p.marginBottom = currentBox.marginBottom;
          if (currentBox.marginLeft) p.marginLeft = currentBox.marginLeft;
          if (currentBox.marginRight) p.marginRight = currentBox.marginRight;
          if (currentBox.padding) p.padding = currentBox.padding;
        }
        pushTarget(p);
      }
    }
    currentRuns = [];
    currentBox = null;
  }

  for (let i = 0; i < tokens.length; i++) {
    const tk = tokens[i];
    if (tk.kind === 'comment') {
      if (isPageBreakTag(tk.raw)) {
        flushParagraph();
        pushTarget({ type: 'pagebreak' });
      }
      continue;
    }
    if (tk.kind === 'text') {
      if (inPre) {
        preLines.push(tk.text);
        continue;
      }
      const normalized = tk.text.replace(/[\r\n]+/g, ' ').replace(/\s{2,}/g, ' ');
      if (!normalized) continue;
      if (!currentRuns.length && !normalized.trim()) continue;
      const activeStyle = mergeStyleStack(styleStack);
      const run = Object.assign({ type: 'text', text: normalized }, activeStyle);
      const activeLink = styleStack.find(s => s.tag === 'a' && s.href);
      if (activeLink) {
        currentRuns.push({ type: 'link', href: activeLink.href, runs: [run] });
      } else {
        currentRuns.push(run);
      }
      continue;
    }

    if (tk.tag === 'style' || tk.tag === 'script') {
      if (tk.kind === 'open') {
        const closeTag = tk.tag;
        while (i + 1 < tokens.length && !(tokens[i + 1].kind === 'close' && tokens[i + 1].tag === closeTag)) i++;
      }
      continue;
    }

    if (tk.tag === 'br') {
      if (inPre) preLines.push('\n');
      else currentRuns.push({ type: 'br' });
      continue;
    }
    if (tk.tag === 'hr') {
      flushParagraph();
      pushTarget({ type: 'hr' });
      continue;
    }
    if (tk.tag === 'img') {
      if (tk.attrs && tk.attrs.src) {
        currentRuns.push({
          type: 'image',
          src: tk.attrs.src,
          alt: tk.attrs.alt || '',
          width: tk.attrs.width ? parseFloat(tk.attrs.width) : undefined
        });
      }
      continue;
    }

    if (tk.tag === 'pre') {
      if (tk.kind === 'open') {
        flushParagraph();
        inPre = true;
        preLines = [];
      } else if (tk.kind === 'close' && inPre) {
        pushTarget({ type: 'code', text: preLines.join('') });
        inPre = false;
        preLines = [];
      }
      continue;
    }

    if (/^h[1-6]$/.test(tk.tag)) {
      if (tk.kind === 'open') {
        flushParagraph();
        currentHeadingLevel = parseInt(tk.tag[1], 10);
        currentBox = tk.attrs && tk.attrs.style ? parseInlineCssStyle(tk.attrs.style) : null;
      } else if (tk.kind === 'close') {
        flushParagraph();
      }
      continue;
    }

    if (tk.tag === 'blockquote') {
      if (tk.kind === 'open') {
        flushParagraph();
        inBq = true;
        bqBlocks = [];
      } else if (tk.kind === 'close' && inBq) {
        flushParagraph();
        if (bqBlocks.length) blocks.push({ type: 'blockquote', blocks: bqBlocks });
        inBq = false;
        bqBlocks = [];
      }
      continue;
    }

    if (tk.tag === 'ul' || tk.tag === 'ol') {
      if (tk.kind === 'open') {
        flushParagraph();
        listStack.push({ type: 'list', ordered: tk.tag === 'ol', items: [] });
      } else if (tk.kind === 'close' && listStack.length > 0) {
        flushParagraph();
        const done = listStack.pop();
        if (listStack.length > 0) {
          const parentList = listStack[listStack.length - 1];
          if (!parentList.items.length) parentList.items.push({ runs: [] });
          const pItem = parentList.items[parentList.items.length - 1];
          if (!pItem.children) pItem.children = [];
          pItem.children.push(done);
        } else {
          pushTarget(done);
        }
      }
      continue;
    }

    if (tk.tag === 'li') {
      if (tk.kind === 'open') {
        flushParagraph();
        if (listStack.length > 0) listStack[listStack.length - 1].items.push({ runs: [] });
      } else if (tk.kind === 'close') {
        flushParagraph();
      }
      continue;
    }

    if (tk.tag === 'table') {
      if (tk.kind === 'open') {
        flushParagraph();
        currentTable = { type: 'table', header: [], rows: [] };
      } else if (tk.kind === 'close' && currentTable) {
        flushParagraph();
        pushTarget(currentTable);
        currentTable = null;
        currentRow = null;
        currentCell = null;
      }
      continue;
    }
    if (tk.tag === 'tr' && currentTable) {
      if (tk.kind === 'open') {
        currentRow = { isHeader: false, cells: [] };
      } else if (tk.kind === 'close' && currentRow) {
        if (currentRow.isHeader && !currentTable.header.length) currentTable.header = currentRow.cells;
        else currentTable.rows.push(currentRow.cells);
        currentRow = null;
      }
      continue;
    }
    if ((tk.tag === 'th' || tk.tag === 'td') && currentRow) {
      if (tk.kind === 'open') {
        const st = tk.attrs && tk.attrs.style ? parseInlineCssStyle(tk.attrs.style) : {};
        currentCell = { runs: [], align: st.align || tk.attrs.align || '', bg: st.bg || '' };
        if (tk.tag === 'th') currentRow.isHeader = true;
      } else if (tk.kind === 'close' && currentCell) {
        flushParagraph();
        currentRow.cells.push(currentCell);
        currentCell = null;
      }
      continue;
    }

    if (BLOCK_TAGS.has(tk.tag)) {
      if (tk.kind === 'open') {
        if (isPageBreakTag(tk.raw)) {
          flushParagraph();
          pushTarget({ type: 'pagebreak' });
        } else {
          flushParagraph();
          const st = tk.attrs && tk.attrs.style ? parseInlineCssStyle(tk.attrs.style) : {};
          if (Object.keys(st).length) {
            currentBox = st;
            const runSt = pickRunStyle(st);
            if (Object.keys(runSt).length) styleStack.push({ tag: tk.tag, style: runSt });
          }
        }
      } else if (tk.kind === 'close') {
        flushParagraph();
        for (let s = styleStack.length - 1; s >= 0; s--) {
          if (styleStack[s].tag === tk.tag) {
            styleStack.splice(s, 1);
            break;
          }
        }
      }
      continue;
    }

    // Inline tag
    if (tk.kind === 'open') {
      const entry = {
        tag: tk.tag,
        style: styleDeltaForInlineTag(tk.tag, tk.attrs || {})
      };
      if (tk.tag === 'a' && tk.attrs && tk.attrs.href) entry.href = tk.attrs.href;
      styleStack.push(entry);
    } else if (tk.kind === 'close') {
      for (let s = styleStack.length - 1; s >= 0; s--) {
        if (styleStack[s].tag === tk.tag) {
          styleStack.splice(s, 1);
          break;
        }
      }
    }
  }

  flushParagraph();
  if (inBq && bqBlocks.length) blocks.push({ type: 'blockquote', blocks: bqBlocks });
  if (inPre && preLines.length) blocks.push({ type: 'code', text: preLines.join('') });
  while (listStack.length > 0) blocks.push(listStack.pop());
  if (currentTable) blocks.push(currentTable);
  return blocks;
}

module.exports = {
  decodeHtmlEntities,
  parseInlineCssStyle,
  parseSingleTag,
  styleDeltaForInlineTag,
  mergeStyleStack,
  isPageBreakTag,
  parseHtmlFragmentToAst
};
