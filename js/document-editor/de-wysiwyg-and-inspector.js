// ── WYSIWYG View Controller ──────────────────────────────
function deHtmlToMarkdown(root) {
  function inline(node) {
    if (!node) return '';
    if (node.nodeType === Node.TEXT_NODE) return node.nodeValue || '';
    if (node.nodeType === Node.COMMENT_NODE) {
      return /^page[-_ ]*break$/i.test((node.nodeValue || '').trim()) ? '\n<!-- pagebreak -->\n' : '';
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const tag = node.tagName.toLowerCase();
    const inner = Array.from(node.childNodes).map(inline).join('');
    if (tag === 'strong' || tag === 'b') return '**' + inner + '**';
    if (tag === 'em' || tag === 'i') return '*' + inner + '*';
    if (tag === 'del' || tag === 's') return '~~' + inner + '~~';
    if (tag === 'code') return '`' + inner + '`';
    if (tag === 'br') return '\n';
    if (tag === 'a') return '[' + inner + '](' + (node.getAttribute('href') || '') + ')';
    if (tag === 'img') return '![' + (node.getAttribute('alt') || '') + '](' + (node.getAttribute('src') || '') + ')';
    return inner;
  }

  function block(node) {
    if (!node) return '';
    if (node.nodeType === Node.TEXT_NODE) return (node.nodeValue || '').trim();
    if (node.nodeType === Node.COMMENT_NODE) {
      return /^page[-_ ]*break$/i.test((node.nodeValue || '').trim()) ? '<!-- pagebreak -->' : '';
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const tag = node.tagName.toLowerCase();
    if (node.classList.contains('de-page-break') || node.classList.contains('page-break')) {
      return '<!-- pagebreak -->';
    }
    if (/^h[1-6]$/.test(tag)) {
      return '#'.repeat(parseInt(tag[1], 10)) + ' ' + inline(node).trim();
    }
    if (tag === 'p') return inline(node).trim();
    if (tag === 'hr') return '---';
    if (tag === 'blockquote') {
      const inner = Array.from(node.childNodes).map(block).filter(Boolean).join('\n');
      return inner.split('\n').map(l => '> ' + l).join('\n');
    }
    if (tag === 'pre') {
      return '```\n' + (node.textContent || '').replace(/\n$/, '') + '\n```';
    }
    if (tag === 'ul') {
      return Array.from(node.children).filter(c => c.tagName.toLowerCase() === 'li')
        .map(li => '- ' + inline(li).trim()).join('\n');
    }
    if (tag === 'ol') {
      return Array.from(node.children).filter(c => c.tagName.toLowerCase() === 'li')
        .map((li, i) => (i + 1) + '. ' + inline(li).trim()).join('\n');
    }
    if (tag === 'table') {
      const rows = Array.from(node.querySelectorAll('tr')).map(tr =>
        Array.from(tr.children).map(cell => inline(cell).replace(/\n/g, ' ').trim())
      );
      if (!rows.length) return '';
      const head = '| ' + rows[0].join(' | ') + ' |';
      const sep = '| ' + rows[0].map(() => '---').join(' | ') + ' |';
      const body = rows.slice(1).map(r => '| ' + r.join(' | ') + ' |');
      return [head, sep, ...body].join('\n');
    }
    return Array.from(node.childNodes).map(block).filter(Boolean).join('\n\n');
  }

  return Array.from(root.childNodes).map(block).filter(Boolean).join('\n\n');
}

function deSupportsWysiwyg() {
  return currentDocType === 'html' || currentDocType === 'md';
}

function deUpdateViewSwitcherState() {
  const wysiwygBtn = document.getElementById('btn-view-wysiwyg');
  if (!wysiwygBtn) return;
  const supported = deSupportsWysiwyg();
  wysiwygBtn.disabled = !supported;
  if (!supported) {
    wysiwygBtn.title = (window.t ? t('deWysiwygOnlyHtmlMdTooltip') : 'WYSIWYG editing is available for HTML and Markdown documents');
    if (currentViewMode === 'wysiwyg') {
      deSetViewMode('split');
    }
  } else {
    wysiwygBtn.title = (window.t ? t('deViewWysiwyg') : 'WYSIWYG');
  }
}

function deSetViewMode(mode) {
  if (mode === 'wysiwyg' && !deSupportsWysiwyg()) {
    showToast(window.t ? t('deWysiwygOnlyHtmlMdTooltip') : 'WYSIWYG editing is available for HTML and Markdown documents', true);
    return;
  }
  const prevMode = currentViewMode;
  currentViewMode = mode;
  deClearInspectorHighlights();

  document.querySelectorAll('.de-view-btn').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-mode') === mode);
  });

  const tb = document.getElementById('de-wysiwyg-toolbar');
  const pc = document.getElementById('preview-content');

  if (prevMode === 'wysiwyg' && mode !== 'wysiwyg') {
    deSyncWysiwygToEditor();
  }

  applySplit();

  if (tb) tb.classList.toggle('visible', mode === 'wysiwyg');
  if (pc) pc.contentEditable = (mode === 'wysiwyg') ? 'true' : 'false';

  if (mode === 'code') {
    if (mdEditor) {
      requestAnimationFrame(() => {
        mdEditor.layout();
        setTimeout(() => mdEditor && mdEditor.layout(), 50);
      });
    }
  } else if (mode === 'split') {
    if (mdEditor) {
      requestAnimationFrame(() => {
        mdEditor.layout();
        setTimeout(() => mdEditor && mdEditor.layout(), 50);
      });
    }
    renderPreview();
  } else if (mode === 'wysiwyg') {
    if (pc) {
      pc.classList.remove('paged-mode', 'doc-pages-container');
      const raw = mdEditor ? mdEditor.getValue() : '';
      pc.innerHTML = (currentDocType === 'md' && typeof marked !== 'undefined' && typeof marked.parse === 'function')
        ? marked.parse(raw)
        : raw;
      _deUnwrapPagedWrappers(pc);
      _deExpandPageBreakComments(pc);
      fixPreviewImages(pc);
    }
  }
}

function deSyncWysiwygToEditor() {
  if (!mdEditor || !deSupportsWysiwyg() || currentViewMode !== 'wysiwyg') return;
  const pc = document.getElementById('preview-content');
  if (!pc || pc.classList.contains('paged-mode')) return;

  const clone = pc.cloneNode(true);
  _deUnwrapPagedWrappers(clone);
  clone.querySelectorAll('.de-page-break, .page-break').forEach(el => {
    const comment = document.createComment(' pagebreak ');
    el.replaceWith(comment);
  });
  clone.querySelectorAll('.mp-token-chip').forEach(el => {
    const token = el.getAttribute('data-token') || el.textContent;
    const textNode = document.createTextNode(token);
    el.replaceWith(textNode);
  });

  const nextValue = (currentDocType === 'md') ? deHtmlToMarkdown(clone) : clone.innerHTML;
  if (nextValue !== mdEditor.getValue()) {
    wysiwygIsUpdatingFromEditor = true;
    const pos = mdEditor.getPosition();
    mdEditor.setValue(nextValue);
    if (pos) mdEditor.setPosition(pos);
    wysiwygIsUpdatingFromEditor = false;
    docModified = true;
    updateDocIndicator();
  }
}

function deExecCmd(cmd, value = null) {
  const pc = document.getElementById('preview-content');
  if (pc && currentViewMode === 'wysiwyg') {
    pc.focus();
  }
  const wyCmdMap = {
    strikeThrough: 'strike',
    justifyLeft: 'alignLeft',
    justifyCenter: 'alignCenter',
    justifyRight: 'alignRight',
    justifyFull: 'alignJustify',
    insertUnorderedList: 'ul',
    insertOrderedList: 'ol'
  };
  if (window.WysiwygModules && window.WysiwygModules.visual && pc && wyCmdMap[cmd]) {
    window.WysiwygModules.visual.execVisualCommand(pc, wyCmdMap[cmd], value);
  } else if (window.WysiwygModules && window.WysiwygModules.visual && pc && (cmd === 'indent' || cmd === 'outdent' || cmd === 'bold' || cmd === 'italic' || cmd === 'underline' || cmd === 'undo' || cmd === 'redo')) {
    window.WysiwygModules.visual.execVisualCommand(pc, cmd, value);
  } else {
    document.execCommand(cmd, false, value);
  }
  if (currentViewMode === 'wysiwyg') {
    docModified = true;
    updateDocIndicator();
    if (wysiwygSyncTimer) clearTimeout(wysiwygSyncTimer);
    wysiwygSyncTimer = setTimeout(deSyncWysiwygToEditor, 250);
  }
}

function deFormatBlock(tag) {
  if (!tag) return;
  deExecCmd('formatBlock', '<' + tag + '>');
}

function deInsertPageBreakAtCursor() {
  const pbHtml = '<div class="de-page-break" contenteditable="false"></div><p><br></p>';
  deExecCmd('insertHTML', pbHtml);
}

function updateWysiwygToolbarState() {
  if (currentViewMode !== 'wysiwyg' || currentDocType !== 'html') return;
  try {
    const isBold = document.queryCommandState('bold');
    const isItalic = document.queryCommandState('italic');
    const isUnderline = document.queryCommandState('underline');
    const isStrike = document.queryCommandState('strikeThrough');

    const btnB = document.getElementById('tb-bold');
    const btnI = document.getElementById('tb-italic');
    const btnU = document.getElementById('tb-underline');
    const btnS = document.getElementById('tb-strike');

    if (btnB) btnB.classList.toggle('active', !!isBold);
    if (btnI) btnI.classList.toggle('active', !!isItalic);
    if (btnU) btnU.classList.toggle('active', !!isUnderline);
    if (btnS) btnS.classList.toggle('active', !!isStrike);

    const sel = window.getSelection();
    if (sel && sel.anchorNode) {
      let node = sel.anchorNode;
      if (node.nodeType === Node.TEXT_NODE) node = node.parentNode;
      const heading = node.closest('h1, h2, h3, blockquote, p');
      const fmtSelect = document.getElementById('tb-format-block');
      if (fmtSelect && heading) {
        fmtSelect.value = heading.tagName.toLowerCase();
      }
    }
  } catch (e) { }
}

function initWysiwygListeners() {
  const pc = document.getElementById('preview-content');
  if (!pc) return;

  pc.addEventListener('input', function () {
    if (currentViewMode !== 'wysiwyg' || currentDocType !== 'html') return;
    docModified = true;
    updateDocIndicator();
    if (wysiwygSyncTimer) clearTimeout(wysiwygSyncTimer);
    wysiwygSyncTimer = setTimeout(() => {
      deSyncWysiwygToEditor();
    }, 300);
  });

  pc.addEventListener('keydown', function (e) {
    if (currentViewMode !== 'wysiwyg' || currentDocType !== 'html') return;
    if (e.ctrlKey || e.metaKey) {
      if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        deSyncWysiwygToEditor();
        saveDoc();
      }
    }
  });

  document.addEventListener('selectionchange', function () {
    if (currentViewMode === 'wysiwyg') {
      updateWysiwygToolbarState();
    }
  });

  document.querySelectorAll('.de-view-btn').forEach(btn => {
    btn.addEventListener('click', function () {
      const mode = this.getAttribute('data-mode');
      if (mode) deSetViewMode(mode);
    });
  });

  const bindBtn = (id, fn) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', fn);
  };

  bindBtn('tb-undo', () => deExecCmd('undo'));
  bindBtn('tb-redo', () => deExecCmd('redo'));
  bindBtn('tb-bold', () => deExecCmd('bold'));
  bindBtn('tb-italic', () => deExecCmd('italic'));
  bindBtn('tb-underline', () => deExecCmd('underline'));
  bindBtn('tb-strike', () => deExecCmd('strikeThrough'));
  bindBtn('tb-align-left', () => deExecCmd('justifyLeft'));
  bindBtn('tb-align-center', () => deExecCmd('justifyCenter'));
  bindBtn('tb-align-right', () => deExecCmd('justifyRight'));
  bindBtn('tb-align-justify', () => deExecCmd('justifyFull'));
  bindBtn('tb-list-ul', () => deExecCmd('insertUnorderedList'));
  bindBtn('tb-list-ol', () => deExecCmd('insertOrderedList'));
  const listStyleBtn = document.getElementById('tb-list-style');
  if (listStyleBtn) {
    listStyleBtn.addEventListener('mousedown', (e) => {
      e.preventDefault();
      const pc = document.getElementById('preview-content');
      if (window.WysiwygModules && window.WysiwygModules.inserts && window.WysiwygModules.visual && pc) {
        window.WysiwygModules.inserts.openListStylePopover(listStyleBtn, (style) => {
          window.WysiwygModules.visual.execVisualCommand(pc, 'listStyle', style);
          if (currentViewMode === 'wysiwyg') {
            docModified = true;
            updateDocIndicator();
            if (wysiwygSyncTimer) clearTimeout(wysiwygSyncTimer);
            wysiwygSyncTimer = setTimeout(deSyncWysiwygToEditor, 250);
          }
        });
      }
    });
  }
  bindBtn('tb-outdent', () => deExecCmd('outdent'));
  bindBtn('tb-indent', () => deExecCmd('indent'));
  bindBtn('tb-insert-table', () => insertTable(3, 3));
  bindBtn('tb-insert-img', () => document.getElementById('image-file-input').click());
  bindBtn('tb-insert-pagebreak', () => deInsertPageBreakAtCursor());
  bindBtn('tb-insert-field', () => mpOpenFieldPickerModal());

  const fmtBlock = document.getElementById('tb-format-block');
  if (fmtBlock) {
    fmtBlock.addEventListener('change', function () {
      deFormatBlock(this.value);
    });
  }
}

// ── Stylesheet Panel toggle ────────────────────────────────
function deToggleCssPanel(forceState) {
  const panel = document.getElementById('css-panel');
  if (!panel) return;
  const isOpen = typeof forceState === 'boolean' ? forceState : !panel.classList.contains('open');
  panel.classList.toggle('open', isOpen);
  const navBtn = document.getElementById('btn-toggle-css-panel');
  if (navBtn) navBtn.classList.toggle('active', isOpen);
  if (isOpen && cssEditorVisible && cssEditor) {
    setTimeout(() => cssEditor.layout(), 30);
  }
  if (isOpen && scriptEditorVisible && scriptEditor) {
    setTimeout(() => scriptEditor.layout(), 30);
  }
}
window.deToggleCssPanel = deToggleCssPanel;

// ── CSS Panel toggle ──────────────────────────────────────
function toggleCssEditor() {
  cssEditorVisible = !cssEditorVisible;
  const wrapper = document.getElementById('css-editor-wrapper');
  const btn = document.getElementById('btn-toggle-css-editor');
  wrapper.classList.toggle('visible', cssEditorVisible);
  btn.classList.toggle('active', cssEditorVisible);
  if (cssEditorVisible && cssEditor) {
    setTimeout(() => cssEditor.layout(), 30);
  }
}

function toggleScriptEditor() {
  scriptEditorVisible = !scriptEditorVisible;
  document.getElementById('script-editor-wrapper').classList.toggle('visible', scriptEditorVisible);
  document.getElementById('btn-toggle-script-editor').classList.toggle('active', scriptEditorVisible);
  if (scriptEditorVisible && scriptEditor) setTimeout(() => scriptEditor.layout(), 30);
}

async function deRunScriptInSandbox() {
  const frame = document.getElementById('script-run-frame');
  if (!frame || !mdEditor) return;
  const raw = mdEditor.getValue();
  const extracted = deExtractStyleBlocks(raw);
  dePendingScriptText = '';
  const css = deStripManagedLayoutCss(cssEditor ? cssEditor.getValue() : '');
  const extCss = (window.DeExternalAssets && typeof DeExternalAssets.resolveAllExternalCss === 'function')
    ? await DeExternalAssets.resolveAllExternalCss(raw)
    : '';
  const combinedCss = [extCss, css].filter(s => String(s).trim()).join('\n\n');
  let html = extracted.content;
  if (combinedCss.trim()) html = '<style>\n' + combinedCss + '\n</style>\n' + html;
  const extJs = (window.DeExternalAssets && typeof DeExternalAssets.resolveAllExternalJs === 'function')
    ? await DeExternalAssets.resolveAllExternalJs(raw)
    : '';
  const combinedJs = [extJs, scriptEditor ? scriptEditor.getValue() : ''].filter(s => String(s).trim()).join('\n\n');
  html = deInjectInlineScript(html, combinedJs);
  frame.classList.add('visible');
  frame.srcdoc = html;
}

function deBuildScriptHelperSnippet(preset, triggerSel, targetSel) {
  const trig = JSON.stringify(triggerSel || '#my-btn');
  const targ = JSON.stringify(targetSel || '#my-box');
  switch (preset) {
    case 'toggle':
      return `document.querySelector(${trig})?.addEventListener('click', () => {\n const el = document.querySelector(${targ});\n if (!el) return;\n el.style.display = el.style.display === 'none' ? '' : 'none';\n});`;
    case 'toggleClass':
      return `document.querySelector(${trig})?.addEventListener('click', () => {\n document.querySelector(${targ})?.classList.toggle('active');\n});`;
    case 'fadeIn':
      return `document.querySelector(${targ})?.animate(\n [{ opacity: 0 }, { opacity: 1 }],\n { duration: 400, easing: 'ease-out', fill: 'forwards' }\n);`;
    case 'slideDown':
      return `document.querySelector(${targ})?.animate(\n [{ opacity: 0, transform: 'translateY(-12px)' }, { opacity: 1, transform: 'translateY(0)' }],\n { duration: 350, easing: 'ease-out', fill: 'forwards' }\n);`;
    case 'pulse':
      return `document.querySelector(${trig})?.addEventListener('click', () => {\n document.querySelector(${targ})?.animate(\n [{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }],\n { duration: 300, easing: 'ease-in-out' }\n );\n});`;
    case 'countdown':
      return `(() => {\n const el = document.querySelector(${targ});\n if (!el) return;\n let sec = 60;\n el.textContent = sec;\n const id = setInterval(() => {\n sec -= 1;\n el.textContent = sec;\n if (sec <= 0) clearInterval(id);\n }, 1000);\n})();`;
    case 'clickMessage':
      return `document.querySelector(${trig})?.addEventListener('click', () => {\n const el = document.querySelector(${targ});\n if (el) el.textContent = 'Clicked!';\n});`;
    default:
      return '';
  }
}

function deInsertScriptHelperSnippet() {
  if (!scriptEditor) return;
  const preset = document.getElementById('script-helper-preset')?.value || 'toggle';
  const triggerVal = (document.getElementById('script-helper-trigger')?.value || '').trim();
  const targetVal = (document.getElementById('script-helper-target')?.value || '').trim();
  const snippet = deBuildScriptHelperSnippet(preset, triggerVal, targetVal);
  if (!snippet) return;
  const current = scriptEditor.getValue();
  const next = current.trim() ? current.replace(/\s+$/, '') + '\n\n' + snippet + '\n' : snippet + '\n';
  scriptEditor.setValue(next);
  scriptEditor.focus();
  const model = scriptEditor.getModel();
  if (model) {
    const lastLine = model.getLineCount();
    scriptEditor.setPosition({ lineNumber: lastLine, column: model.getLineMaxColumn(lastLine) });
  }
}

// ── Preview-to-Code & CSS Inspector ──────────────────────
function deParseCssRules(cssText) {
  if (!cssText) return [];
  const blocks = [];
  let i = 0;
  const len = cssText.length;
  let line = 1;
  let col = 1;

  let currentSelector = '';
  let selectorStartLine = 1;
  let selectorStartCol = 1;
  let inComment = false;
  let inString = false;
  let stringChar = '';
  let braceDepth = 0;
  let blockStartLine = 1;
  let blockStartCol = 1;
  let blockBody = '';

  while (i < len) {
    const ch = cssText[i];
    const nextCh = i + 1 < len ? cssText[i + 1] : '';

    if (inComment) {
      if (ch === '*' && nextCh === '/') {
        inComment = false;
        i += 2;
        col += 2;
        continue;
      }
      if (ch === '\n') {
        line++;
        col = 1;
      } else {
        col++;
      }
      i++;
      continue;
    }

    if (!inString && ch === '/' && nextCh === '*') {
      inComment = true;
      i += 2;
      col += 2;
      continue;
    }

    if (inString) {
      if (ch === stringChar && cssText[i - 1] !== '\\') {
        inString = false;
      }
      if (braceDepth > 0) blockBody += ch;
      else currentSelector += ch;
      if (ch === '\n') {
        line++;
        col = 1;
      } else {
        col++;
      }
      i++;
      continue;
    }

    if (ch === '"' || ch === "'") {
      inString = true;
      stringChar = ch;
      if (braceDepth > 0) blockBody += ch;
      else {
        if (!currentSelector.trim()) {
          selectorStartLine = line;
          selectorStartCol = col;
        }
        currentSelector += ch;
      }
      col++;
      i++;
      continue;
    }

    if (ch === '{') {
      if (braceDepth === 0) {
        blockStartLine = line;
        blockStartCol = col;
        blockBody = '';
      } else {
        blockBody += ch;
      }
      braceDepth++;
      col++;
      i++;
      continue;
    }

    if (ch === '}') {
      braceDepth--;
      if (braceDepth === 0) {
        const trimmedSelector = currentSelector.trim();
        if (trimmedSelector &&
          !trimmedSelector.startsWith('@keyframes') &&
          !trimmedSelector.startsWith('@font-face') &&
          !trimmedSelector.startsWith('@import')) {
          blocks.push({
            selector: trimmedSelector,
            startLine: selectorStartLine,
            startCol: selectorStartCol,
            endLine: line,
            endCol: col,
            body: blockBody.trim()
          });
        }
        currentSelector = '';
      } else {
        blockBody += ch;
      }
      col++;
      i++;
      continue;
    }

    if (braceDepth === 0) {
      if (!currentSelector.trim() && ch !== ' ' && ch !== '\t' && ch !== '\r' && ch !== '\n') {
        selectorStartLine = line;
        selectorStartCol = col;
      }
      currentSelector += ch;
    } else {
      blockBody += ch;
    }

    if (ch === '\n') {
      line++;
      col = 1;
    } else {
      col++;
    }
    i++;
  }

  return blocks;
}

function deFindMatchingCssRules(targetElement, cssText) {
  if (!targetElement || !cssText) return [];
  const allRules = (window.CssCascadeInspector && typeof window.CssCascadeInspector.parseCssRulesRecursive === 'function')
    ? window.CssCascadeInspector.parseCssRulesRecursive(cssText)
    : deParseCssRules(cssText);
  const matched = [];

  for (let i = 0; i < allRules.length; i++) {
    const rule = allRules[i];
    const subSelectors = rule.selector.split(',').map(s => s.trim()).filter(Boolean);
    let isMatched = false;
    let isDirect = false;
    let matchedSelector = '';

    for (let j = 0; j < subSelectors.length; j++) {
      let sel = subSelectors[j];
      let testSel = sel.replace(/^(?:#preview-content|\.doc-preview)\s*/g, '').trim();
      if (!testSel) testSel = sel;
      const cleanSel = testSel.replace(/::?[a-zA-Z-]+(?:\([^)]*\))?/g, '').trim();

      // 1. Direct match on target element
      try {
        if (targetElement.matches(testSel) || (cleanSel && targetElement.matches(cleanSel))) {
          isMatched = true;
          isDirect = true;
          matchedSelector = sel;
          break;
        }
      } catch (e) { }

      // 2. Inherited match on parent elements up to preview container
      if (!isMatched) {
        let parent = targetElement.parentElement;
        while (parent &&
          !parent.classList.contains('doc-preview') &&
          !parent.classList.contains('doc-pages-container') &&
          parent !== document.body) {
          try {
            if (parent.matches(testSel) || (cleanSel && parent.matches(cleanSel))) {
              isMatched = true;
              isDirect = false;
              matchedSelector = sel;
              break;
            }
          } catch (e) { }
          parent = parent.parentElement;
        }
      }

      if (isMatched) break;
    }

    if (isMatched) {
      matched.push({
        ...rule,
        isDirect,
        matchedSelector
      });
    }
  }

  return matched;
}

const DE_VOID_HTML_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input',
  'link', 'meta', 'param', 'source', 'track', 'wbr'
]);

function deParseHtmlElementSpans(htmlText) {
  const spans = [];
  const stack = [];
  const len = htmlText.length;
  let i = 0;

  while (i < len) {
    const lt = htmlText.indexOf('<', i);
    if (lt === -1) break;

    if (htmlText.startsWith('<!--', lt)) {
      const endComment = htmlText.indexOf('-->', lt + 4);
      i = endComment === -1 ? len : endComment + 3;
      continue;
    }
    if (htmlText[lt + 1] === '!' || htmlText[lt + 1] === '?') {
      const gt = htmlText.indexOf('>', lt + 2);
      i = gt === -1 ? len : gt + 1;
      continue;
    }

    // Find tag end '>' respecting quoted attribute values
    let j = lt + 1;
    let quote = '';
    while (j < len) {
      const ch = htmlText[j];
      if (quote) {
        if (ch === quote) quote = '';
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        break;
      }
      j++;
    }
    if (j >= len) break;

    const rawTag = htmlText.slice(lt + 1, j).trim();
    const tagEndOffset = j + 1;

    if (rawTag.startsWith('/')) {
      const closeName = rawTag.slice(1).trim().split(/\s+/)[0].toLowerCase();
      for (let s = stack.length - 1; s >= 0; s--) {
        if (stack[s].tag === closeName) {
          const popped = stack.splice(s);
          popped[0].endOffset = tagEndOffset;
          for (let k = 1; k < popped.length; k++) {
            popped[k].endOffset = lt;
          }
          break;
        }
      }
      i = tagEndOffset;
      continue;
    }

    const nameMatch = rawTag.match(/^([a-zA-Z][a-zA-Z0-9:-]*)/);
    if (!nameMatch) {
      i = tagEndOffset;
      continue;
    }
    const tagName = nameMatch[1].toLowerCase();
    const selfClosing = rawTag.endsWith('/') || DE_VOID_HTML_TAGS.has(tagName);
    const attrsStr = rawTag.slice(nameMatch[0].length, rawTag.endsWith('/') ? -1 : undefined);

    const node = {
      tag: tagName,
      attrsStr,
      startOffset: lt,
      endOffset: tagEndOffset,
      parent: stack.length > 0 ? stack[stack.length - 1] : null
    };
    spans.push(node);

    if (tagName === 'script' || tagName === 'style') {
      if (!selfClosing) {
        const closeRe = new RegExp(`</${tagName}\\s*>`, 'i');
        const rest = htmlText.slice(tagEndOffset);
        const m = closeRe.exec(rest);
        if (m) {
          node.endOffset = tagEndOffset + m.index + m[0].length;
          i = node.endOffset;
          continue;
        }
      }
      i = tagEndOffset;
      continue;
    }

    if (!selfClosing) {
      stack.push(node);
    }
    i = tagEndOffset;
  }

  for (let s = 0; s < stack.length; s++) {
    stack[s].endOffset = len;
  }

  return spans;
}

function deExtractHtmlAttr(attrsStr, attrName) {
  if (!attrsStr) return '';
  const re = new RegExp(`(?:^|\\s)${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i');
  const m = attrsStr.match(re);
  return m ? (m[1] ?? m[2] ?? m[3] ?? '') : '';
}

function deNormalizeHtmlInnerText(htmlSlice) {
  return htmlSlice
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function deLocateHtmlElementInCode(element, model, minLine = 1, maxLine = null) {
  if (!element || !model) return null;

  const targetTag = element.tagName.toLowerCase();
  const fullText = model.getValue();
  const spans = deParseHtmlElementSpans(fullText);

  const clampedMin = Math.max(1, minLine || 1);
  const clampedMax = Math.min(model.getLineCount(), maxLine || model.getLineCount());
  const minOffset = model.getOffsetAt({ lineNumber: clampedMin, column: 1 });
  const maxOffset = model.getOffsetAt({ lineNumber: clampedMax, column: model.getLineMaxColumn(clampedMax) });

  const candidates = spans.filter(
    s => s.tag === targetTag && s.startOffset >= minOffset && s.endOffset <= maxOffset
  );

  if (candidates.length > 0) {
    const targetId = element.id || '';
    const targetSrc = targetTag === 'img' ? (element.getAttribute('src') || '') : '';
    const targetClasses = (typeof element.className === 'string' ? element.className : '')
      .split(/\s+/)
      .filter(c => c && !c.startsWith('cmt-'));
    const targetText = element.textContent.replace(/\s+/g, ' ').trim();
    const parentTag = element.parentElement ? element.parentElement.tagName.toLowerCase() : '';

    const previewRoot = element.closest('#preview-content, #full-preview-content') ||
      document.getElementById('preview-content');
    let domIdx = 0;
    let totalDom = 1;
    if (previewRoot) {
      const sameTagEls = Array.from(previewRoot.querySelectorAll(targetTag))
        .filter(el => !el.closest('.doc-page-footer'));
      const foundIdx = sameTagEls.indexOf(element);
      if (foundIdx !== -1) {
        domIdx = foundIdx;
        totalDom = Math.max(1, sameTagEls.length);
      }
    }

    let bestCand = null;
    let bestScore = -Infinity;

    for (let idx = 0; idx < candidates.length; idx++) {
      const cand = candidates[idx];
      let score = 0;

      const candId = deExtractHtmlAttr(cand.attrsStr, 'id');
      if (targetId && candId === targetId) {
        score += 1000;
      } else if (targetId && candId && candId !== targetId) {
        score -= 500;
      }

      if (targetSrc) {
        const candSrc = deExtractHtmlAttr(cand.attrsStr, 'src');
        if (candSrc === targetSrc) score += 800;
        else if (candSrc && (candSrc.endsWith(targetSrc) || targetSrc.endsWith(candSrc))) score += 400;
      }

      if (targetClasses.length > 0) {
        const candClasses = deExtractHtmlAttr(cand.attrsStr, 'class').split(/\s+/).filter(Boolean);
        let matches = 0;
        for (const c of targetClasses) {
          if (candClasses.includes(c)) matches++;
        }
        score += matches * 50;
        if (matches === targetClasses.length && candClasses.length === targetClasses.length) {
          score += 60;
        }
      }

      if (targetText.length > 0) {
        const candText = deNormalizeHtmlInnerText(fullText.slice(cand.startOffset, cand.endOffset));
        if (candText === targetText) {
          score += 400;
        } else if (candText.length > 0) {
          const snippet = targetText.slice(0, 35);
          if (candText.startsWith(snippet) || candText.includes(snippet)) {
            score += 150;
          }
        }
      }

      if (parentTag && cand.parent && cand.parent.tag === parentTag) {
        score += 25;
      }

      // Tie-breaker based on relative occurrence order
      const expectedRatio = domIdx / totalDom;
      const candRatio = idx / candidates.length;
      score -= Math.abs(expectedRatio - candRatio) * 10;
      if (idx === domIdx) score += 15;

      if (score > bestScore) {
        bestScore = score;
        bestCand = cand;
      }
    }

    if (bestCand) {
      const startPos = model.getPositionAt(bestCand.startOffset);
      const endPos = model.getPositionAt(bestCand.endOffset);
      return new monaco.Range(
        startPos.lineNumber,
        startPos.column,
        endPos.lineNumber,
        endPos.column
      );
    }
  }

  // Fallback if HTML could not be parsed cleanly
  if (element.id) {
    const idMatches = model.findMatches(`id="${element.id}"`, false, false, false, null, true);
    if (idMatches && idMatches.length > 0) return idMatches[0].range;
    const idMatchesSingle = model.findMatches(`id='${element.id}'`, false, false, false, null, true);
    if (idMatchesSingle && idMatchesSingle.length > 0) return idMatchesSingle[0].range;
  }

  if (targetTag === 'img') {
    const src = element.getAttribute('src');
    if (src) {
      const srcMatches = model.findMatches(src, false, false, false, null, true);
      if (srcMatches && srcMatches.length > 0) return srcMatches[0].range;
    }
  }

  const text = element.textContent.trim();
  if (text.length > 0) {
    const snippet = text.slice(0, Math.min(35, text.length)).replace(/\s+/g, ' ');
    const textMatches = model.findMatches(snippet, false, false, false, null, true);
    if (textMatches && textMatches.length > 0) {
      const preview = document.getElementById('preview-content');
      const allMatching = Array.from((preview || document).querySelectorAll(targetTag))
        .filter(el => el.textContent.includes(snippet));
      const idx = Math.max(0, allMatching.indexOf(element));
      return textMatches[Math.min(idx, textMatches.length - 1)].range;
    }
  }

  return null;
}

function deLocateTypstElementInCode(element, model) {
  if (!element || !model) return null;
  const text = element.textContent.trim();
  if (text.length > 0) {
    const snippet = text.slice(0, 30);
    const matches = model.findMatches(snippet, false, false, false, null, true);
    if (matches && matches.length > 0) return matches[0].range;
  }
  return null;
}

function deClearInspectorHighlights() {
  if (lastInspectedPreviewEl) {
    lastInspectedPreviewEl.classList.remove('cmt-inspected-preview-elem');
    lastInspectedPreviewEl = null;
  }
  if (mdEditor && mdHighlightDecorations.length > 0) {
    mdHighlightDecorations = mdEditor.deltaDecorations(mdHighlightDecorations, []);
  }
  if (cssEditor && cssHighlightDecorations.length > 0) {
    cssHighlightDecorations = cssEditor.deltaDecorations(cssHighlightDecorations, []);
  }
  const pill = document.getElementById('de-inspector-pill');
  if (pill) pill.style.display = 'none';
  lastInspectedCodeRange = null;
  lastInspectedCssRange = null;
}

function deHandlePreviewElementClick(e) {
  if (currentViewMode === 'wysiwyg' || previewExactPdfMode) return;

  let target = e.target;
  const previewContainer = document.getElementById('preview-content');
  const fullPreviewContainer = document.getElementById('full-preview-content');
  if (!target || target === previewContainer || target === fullPreviewContainer) return;
  if (target.closest && target.closest('.full-preview-pdf-pages')) return;

  // Ignore page sheet container margins/footers
  if (target.classList.contains('doc-pages-container') ||
    target.classList.contains('doc-page-sheet') ||
    target.classList.contains('doc-page-body') ||
    target.classList.contains('doc-page-footer') ||
    target.id === 'preview-scroll') {
    return;
  }

  if (target.nodeType === Node.TEXT_NODE) target = target.parentElement;
  if (!target || target === previewContainer || target === fullPreviewContainer) return;

  // Prevent link navigation in preview when inspecting
  if (target.closest('a')) e.preventDefault();

  const el = target;

  // 1. Highlight clicked element in preview
  if (lastInspectedPreviewEl && lastInspectedPreviewEl !== el) {
    lastInspectedPreviewEl.classList.remove('cmt-inspected-preview-elem');
  }
  el.classList.add('cmt-inspected-preview-elem');
  lastInspectedPreviewEl = el;

  // 2. Suggest selector in Quick Rule input
  const ruleSelectorInput = document.getElementById('rule-selector');
  if (ruleSelectorInput) {
    let suggestedSelector = el.tagName.toLowerCase();
    if (el.id) {
      suggestedSelector = '#' + el.id;
    } else if (el.className && typeof el.className === 'string') {
      const cleanClasses = el.className.split(/\s+/).filter(c => c && !c.startsWith('cmt-'));
      if (cleanClasses.length > 0) {
        suggestedSelector = '.' + cleanClasses[0];
      }
    }
    ruleSelectorInput.value = suggestedSelector;
  }

  // 3. Locate & highlight in Monaco Code Editor
  let codeRange = null;
  if (mdEditor) {
    const model = mdEditor.getModel();
    if (currentDocType === 'md') {
      const sourceBlock = el.closest('[data-source-line]');
      if (sourceBlock) {
        const sLine = parseInt(sourceBlock.getAttribute('data-source-line'), 10);
        const eLine = parseInt(sourceBlock.getAttribute('data-source-end-line') || sLine, 10);
        const maxLine = model.getLineCount();
        const clampedStart = Math.max(1, Math.min(sLine, maxLine));
        const clampedEnd = Math.max(clampedStart, Math.min(eLine, maxLine));

        if (el !== sourceBlock) {
          codeRange = deLocateHtmlElementInCode(el, model, clampedStart, clampedEnd);
        }

        const clickedText = el.textContent.trim();
        if (!codeRange && el !== sourceBlock && clickedText.length > 0) {
          for (let l = clampedStart; l <= clampedEnd; l++) {
            const lineStr = model.getLineContent(l);
            const idx = lineStr.indexOf(clickedText);
            if (idx !== -1) {
              codeRange = new monaco.Range(l, idx + 1, l, idx + 1 + clickedText.length);
              break;
            }
          }
        }

        if (!codeRange) {
          const mathDisplay = el.closest('.math-display');
          if (mathDisplay && mathDisplay.getAttribute('data-math')) {
            const mathFormula = mathDisplay.getAttribute('data-math');
            for (let l = clampedStart; l <= clampedEnd; l++) {
              const lineStr = model.getLineContent(l);
              const idx = lineStr.indexOf(mathFormula);
              if (idx !== -1) {
                codeRange = new monaco.Range(l, idx + 1, l, idx + 1 + mathFormula.length);
                break;
              }
            }
          }
        }

        if (!codeRange && el.tagName === 'IMG') {
          const src = el.getAttribute('src');
          if (src) {
            for (let l = clampedStart; l <= clampedEnd; l++) {
              const lineStr = model.getLineContent(l);
              const idx = lineStr.indexOf(src);
              if (idx !== -1) {
                codeRange = new monaco.Range(l, 1, l, lineStr.length + 1);
                break;
              }
            }
          }
        }

        if (!codeRange) {
          const endLineContent = model.getLineContent(clampedEnd);
          codeRange = new monaco.Range(clampedStart, 1, clampedEnd, endLineContent.length + 1);
        }
      } else {
        const text = el.textContent.trim();
        if (text.length > 0) {
          const matches = model.findMatches(text.slice(0, 30), false, false, false, null, true);
          if (matches && matches.length > 0) {
            codeRange = matches[0].range;
          }
        }
      }
    } else if (currentDocType === 'html') {
      codeRange = deLocateHtmlElementInCode(el, model);
    } else if (currentDocType === 'typ') {
      codeRange = deLocateTypstElementInCode(el, model);
    }

    if (codeRange) {
      lastInspectedCodeRange = codeRange;
      if (window.DeCodePreviewSync) DeCodePreviewSync.suppressNext(500);
      mdEditor.revealRangeInCenter(codeRange, monaco.editor.ScrollType.Smooth);
      mdEditor.setSelection(codeRange);
      mdHighlightDecorations = mdEditor.deltaDecorations(mdHighlightDecorations, [
        {
          range: codeRange,
          options: {
            isWholeLine: codeRange.startLineNumber !== codeRange.endLineNumber || codeRange.startColumn === 1,
            className: 'cmt-editor-highlight-line',
            inlineClassName: 'cmt-editor-highlight-inline',
            overviewRuler: {
              color: '#eab308',
              position: monaco.editor.OverviewRulerLane.Full
            }
          }
        }
      ]);
    }
  }

  // 4. Locate & highlight associated CSS in Monaco CSS Editor (without auto-opening cssEditor)
  const customCss = cssEditor ? cssEditor.getValue() : '';
  const matchingRules = deFindMatchingCssRules(el, customCss);
  let cssRange = null;

  if (matchingRules.length > 0) {
    const decs = matchingRules.map(r => ({
      range: new monaco.Range(r.startLine, 1, r.endLine, 999),
      options: {
        isWholeLine: true,
        className: 'cmt-css-highlight-line',
        inlineClassName: 'cmt-css-highlight-inline',
        overviewRuler: {
          color: '#0284c7',
          position: monaco.editor.OverviewRulerLane.Full
        }
      }
    }));
    if (cssEditor) {
      cssHighlightDecorations = cssEditor.deltaDecorations(cssHighlightDecorations, decs);
      const bestRule = matchingRules.find(r => r.isDirect) || matchingRules[0];
      cssRange = new monaco.Range(
        bestRule.startLine || 1,
        bestRule.startCol || 1,
        bestRule.endLine || bestRule.startLine || 1,
        bestRule.endCol || 1
      );
      lastInspectedCssRange = cssRange;
      cssEditor.revealRangeInCenter(cssRange, monaco.editor.ScrollType.Smooth);
      cssEditor.setSelection(cssRange);
    }
  } else {
    lastInspectedCssRange = null;
    if (cssEditor && cssHighlightDecorations.length > 0) {
      cssHighlightDecorations = cssEditor.deltaDecorations(cssHighlightDecorations, []);
    }
  }

  // 5. Update Floating Inspector Pill & Style Drawer
  deUpdateInspectorPillUI(el, codeRange, matchingRules, customCss);
}

const deInspectorState = {
  selector: '',
  candidates: [],
  commitTimer: null,
  liveCssText: null,
  important: false,
  remoteCss: '',
  tagDesc: '<elem>',
  codeLineText: 'Line —',
  matchingRules: [],
  activeRuleIndex: 0,
  computedColors: null,
  influences: null,
  activeTab: 'edit',
  computedFilter: ''
};

function deIsDetachedInspector() {
  return !!(window.DeDetach && window.DeDetach.isDetached() && window.DeDetach.getPanel() === 'inspector');
}

function deGetInspectorCssText() {
  if (deIsDetachedInspector()) return deInspectorState.remoteCss || '';
  return (typeof cssEditor !== 'undefined' && cssEditor) ? cssEditor.getValue() : '';
}

function deStripImportant(val) {
  if (!val || typeof val !== 'string') return { value: '', isImportant: false };
  const isImportant = /\s*!important\s*$/i.test(val);
  const cleaned = val.replace(/\s*!important\s*$/i, '').trim();
  return { value: cleaned, isImportant };
}

function deFormatPropValueWithImportant(val, makeImportant) {
  const cleaned = deStripImportant(val).value;
  if (!cleaned) return '';
  return makeImportant ? cleaned + ' !important' : cleaned;
}

function deNormalizeHexColor(val) {
  if (!val || typeof val !== 'string') return null;
  const v = val.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(v)) return v;
  if (/^#[0-9a-f]{3}$/.test(v)) {
    return '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
  }
  const m = v.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (m) {
    const r = Math.max(0, Math.min(255, parseInt(m[1], 10))).toString(16).padStart(2, '0');
    const g = Math.max(0, Math.min(255, parseInt(m[2], 10))).toString(16).padStart(2, '0');
    const b = Math.max(0, Math.min(255, parseInt(m[3], 10))).toString(16).padStart(2, '0');
    return '#' + r + g + b;
  }
  return null;
}

function deParseCssDeclarations(bodyStr) {
  const decls = new Map();
  if (!bodyStr) return decls;
  const cleaned = bodyStr.replace(/\/\*[\s\S]*?\*\//g, '');
  const parts = cleaned.split(';');
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i].trim();
    if (!part) continue;
    const colonIdx = part.indexOf(':');
    if (colonIdx <= 0) continue;
    const prop = part.slice(0, colonIdx).trim().toLowerCase();
    const value = part.slice(colonIdx + 1).trim();
    if (prop) decls.set(prop, value);
  }
  return decls;
}

function deFindExactCssRule(selector, cssText) {
  if (!selector || !cssText) return null;
  const target = selector.trim();
  const rules = deParseCssRules(cssText);
  for (let i = 0; i < rules.length; i++) {
    if (rules[i].selector.trim() === target) {
      return rules[i];
    }
  }
  return null;
}

function deUpdateCssRuleInText(cssText, selector, prop, value, makeImportant) {
  const sel = (selector || '').trim();
  if (!sel) return cssText;
  const existing = deFindExactCssRule(sel, cssText);
  const lines = cssText ? cssText.split('\n') : [''];

  if (existing) {
    const startIdx = existing.startLine - 1;
    const endIdx = existing.endLine - 1;
    if (prop === null && value === null) {
      // Remove entire rule block
      lines.splice(startIdx, endIdx - startIdx + 1);
      return lines.join('\n').replace(/\n{3,}/g, '\n\n');
    }
    const decls = deParseCssDeclarations(existing.body);
    if (value === '' || value === null || value === undefined) {
      decls.delete(prop.toLowerCase());
    } else {
      decls.set(prop.toLowerCase(), deFormatPropValueWithImportant(String(value), !!makeImportant));
    }
    if (decls.size === 0) {
      lines.splice(startIdx, endIdx - startIdx + 1);
      return lines.join('\n').replace(/\n{3,}/g, '\n\n');
    }
    const bodyLines = [];
    decls.forEach((v, k) => {
      bodyLines.push(' ' + k + ': ' + v + ';');
    });
    const replacement = sel + ' {\n' + bodyLines.join('\n') + '\n}';
    lines.splice(startIdx, endIdx - startIdx + 1, replacement);
    return lines.join('\n');
  }

  if (prop === null || value === '' || value === null || value === undefined) {
    return cssText;
  }
  const formattedVal = deFormatPropValueWithImportant(String(value), !!makeImportant);
  const prefix = cssText && !cssText.endsWith('\n') ? '\n\n' : (cssText ? '\n' : '');
  return (cssText || '') + prefix + sel + ' {\n ' + prop.toLowerCase() + ': ' + formattedVal + ';\n}\n';
}

function deToggleRuleImportantInText(cssText, selector, makeImportant) {
  const sel = (selector || '').trim();
  if (!sel || !cssText) return cssText;
  const existing = deFindExactCssRule(sel, cssText);
  if (!existing) return cssText;
  const decls = deParseCssDeclarations(existing.body);
  if (decls.size === 0) return cssText;
  const bodyLines = [];
  decls.forEach((v, k) => {
    bodyLines.push(' ' + k + ': ' + deFormatPropValueWithImportant(v, makeImportant) + ';');
  });
  const lines = cssText.split('\n');
  const startIdx = existing.startLine - 1;
  const endIdx = existing.endLine - 1;
  lines.splice(startIdx, endIdx - startIdx + 1, sel + ' {\n' + bodyLines.join('\n') + '\n}');
  return lines.join('\n');
}

function deBuildSelectorCandidates(el, matchingRules) {
  const candidates = [];
  const addCandidate = (sel) => {
    if (sel && !candidates.includes(sel)) candidates.push(sel);
  };
  if (matchingRules && matchingRules.length > 0) {
    const direct = matchingRules.find(r => r.isDirect);
    if (direct) addCandidate(direct.matchedSelector || direct.selector);
    matchingRules.forEach(r => {
      if (r.isDirect && r.matchedSelector) addCandidate(r.matchedSelector);
    });
  }
  if (el.id) addCandidate('#' + el.id);
  if (el.className && typeof el.className === 'string') {
    const classes = el.className.split(/\s+/).filter(c => c && !c.startsWith('cmt-'));
    for (let i = 0; i < classes.length; i++) {
      addCandidate('.' + classes[i]);
    }
  }
  addCandidate(el.tagName.toLowerCase());
  return candidates;
}

function deRefreshInspectorCssBadge(matchingRules, activeIdx) {
  const cssItem = document.getElementById('de-pill-css');
  const cssTextEl = document.getElementById('de-pill-css-text');
  const prevBtn = document.getElementById('de-pill-css-prev');
  const nextBtn = document.getElementById('de-pill-css-next');
  if (!cssItem || !cssTextEl) return;
  if (matchingRules && matchingRules.length > 0) {
    const idx = Math.max(0, Math.min(typeof activeIdx === 'number' ? activeIdx : 0, matchingRules.length - 1));
    const curRule = matchingRules[idx];
    const cssLabel = typeof t === 'function' ? t('deInspectorCssRules') : 'CSS';
    cssItem.classList.remove('de-pill-no-css');
    cssItem.classList.add('de-pill-css');
    if (matchingRules.length > 1) {
      cssTextEl.textContent = (idx + 1) + '/' + matchingRules.length + ' ' + cssLabel + ' (L' + curRule.startLine + ')';
      if (prevBtn) prevBtn.hidden = false;
      if (nextBtn) nextBtn.hidden = false;
    } else {
      cssTextEl.textContent = '1 ' + cssLabel + ' (L' + curRule.startLine + ')';
      if (prevBtn) prevBtn.hidden = true;
      if (nextBtn) nextBtn.hidden = true;
    }
  } else {
    cssItem.classList.remove('de-pill-css');
    cssItem.classList.add('de-pill-no-css');
    cssTextEl.textContent = typeof t === 'function' ? t('deInspectorNoCss') : 'No custom CSS';
    if (prevBtn) prevBtn.hidden = true;
    if (nextBtn) nextBtn.hidden = true;
  }
}

function deCycleInspectorCssRule(delta) {
  const rules = deInspectorState.matchingRules;
  if (!Array.isArray(rules) || rules.length === 0) return;
  const len = rules.length;
  const nextIdx = ((deInspectorState.activeRuleIndex || 0) + delta + len) % len;
  deInspectorState.activeRuleIndex = nextIdx;
  const rule = rules[nextIdx];
  deRefreshInspectorCssBadge(rules, nextIdx);
  if (rule.matchedSelector || rule.selector) {
    deSetInspectorSelector(rule.matchedSelector || rule.selector);
  }
  if (deIsDetachedInspector() && window.DeDetach) {
    window.DeDetach.sendInspectorAction('jump-to-css', { line: rule.startLine || 1 });
    return;
  }
  if (typeof monaco !== 'undefined') {
    lastInspectedCssRange = new monaco.Range(
      rule.startLine || 1,
      rule.startCol || 1,
      rule.endLine || rule.startLine || 1,
      rule.endCol || 1
    );
  }
  if (cssEditor) {
    if (!cssEditorVisible && typeof toggleCssEditor === 'function') toggleCssEditor();
    if (lastInspectedCssRange) {
      cssEditor.revealRangeInCenter(lastInspectedCssRange, monaco.editor.ScrollType.Smooth);
      cssEditor.setSelection(lastInspectedCssRange);
    }
  }
}

function dePopulateInspectorDrawerFromRule(selector, cssText) {
  const rule = deFindExactCssRule(selector, cssText);
  const decls = rule ? deParseCssDeclarations(rule.body) : new Map();
  const computed = lastInspectedPreviewEl ? window.getComputedStyle(lastInspectedPreviewEl) : deInspectorState.computedColors;

  let anyImportant = false;
  decls.forEach((v) => {
    if (deStripImportant(v).isImportant) anyImportant = true;
  });
  deInspectorState.important = anyImportant;
  const impBtn = document.getElementById('de-insp-important-btn');
  if (impBtn) {
    impBtn.classList.toggle('active', anyImportant);
    impBtn.setAttribute('aria-pressed', String(anyImportant));
  }

  const getClean = (prop) => deStripImportant(decls.get(prop) || '').value;

  const setVal = (id, prop) => {
    const inp = document.getElementById(id);
    if (inp) inp.value = getClean(prop);
  };

  setVal('de-insp-color', 'color');
  setVal('de-insp-bg', 'background-color');
  setVal('de-insp-font-size', 'font-size');
  setVal('de-insp-font-weight', 'font-weight');
  setVal('de-insp-line-height', 'line-height');
  setVal('de-insp-padding', 'padding');
  setVal('de-insp-margin', 'margin');
  setVal('de-insp-border', 'border');
  setVal('de-insp-radius', 'border-radius');

  const colorPicker = document.getElementById('de-insp-color-picker');
  if (colorPicker) {
    const hex = deNormalizeHexColor(getClean('color')) || (computed ? deNormalizeHexColor(computed.color) : null) || '#222222';
    colorPicker.value = hex;
  }

  const bgPicker = document.getElementById('de-insp-bg-picker');
  if (bgPicker) {
    const bgHex = deNormalizeHexColor(getClean('background-color')) || (computed ? deNormalizeHexColor(computed.backgroundColor) : null) || '#ffffff';
    bgPicker.value = bgHex;
  }

  const alignVal = getClean('text-align').toLowerCase();
  document.querySelectorAll('#de-insp-align-group .de-insp-seg-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.align === alignVal);
  });

  const italicBtn = document.getElementById('de-insp-italic-btn');
  if (italicBtn) {
    italicBtn.classList.toggle('active', getClean('font-style').toLowerCase() === 'italic');
  }

  const dynContainer = document.getElementById('de-insp-dynamic-props');
  if (dynContainer) {
    const fixedProps = new Set([
      'color', 'background-color', 'font-size', 'font-weight', 'line-height',
      'padding', 'margin', 'border', 'border-radius', 'text-align', 'font-style'
    ]);
    const activeProp = (document.activeElement && dynContainer.contains(document.activeElement))
      ? document.activeElement.getAttribute('data-dyn-prop')
      : null;
    if (!activeProp) {
      dynContainer.innerHTML = '';
      const frag = document.createDocumentFragment();
      decls.forEach((rawVal, prop) => {
        if (fixedProps.has(prop)) return;
        const field = document.createElement('div');
        field.className = 'de-insp-field';

        const lbl = document.createElement('label');
        lbl.className = 'de-insp-label';
        lbl.textContent = prop;

        const wrap = document.createElement('div');
        wrap.className = 'de-insp-dyn-wrap';

        const inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'de-insp-input';
        inp.spellcheck = false;
        inp.value = deStripImportant(rawVal).value;
        inp.setAttribute('data-dyn-prop', prop);
        inp.addEventListener('input', () => {
          deApplyInspectorStyle(prop, inp.value.trim(), false);
        });
        inp.addEventListener('change', () => {
          deApplyInspectorStyle(prop, inp.value.trim(), true);
        });

        const clr = document.createElement('button');
        clr.type = 'button';
        clr.className = 'de-insp-mini-clear';
        clr.title = 'Clear';
        const img = document.createElement('img');
        img.src = '../assets/icons/close.svg';
        img.className = 'btn-icon';
        img.alt = '';
        clr.appendChild(img);
        clr.addEventListener('click', (e) => {
          e.stopPropagation();
          deApplyInspectorStyle(prop, '', true);
          dePopulateInspectorDrawerFromRule(deInspectorState.selector, deGetInspectorCssText());
        });

        wrap.appendChild(inp);
        wrap.appendChild(clr);
        field.appendChild(lbl);
        field.appendChild(wrap);
        frag.appendChild(field);
      });
      dynContainer.appendChild(frag);
    }
  }
}

function deRenderSelectorChips() {
  const container = document.getElementById('de-insp-selector-chips');
  if (!container) return;
  container.innerHTML = '';
  deInspectorState.candidates.forEach(sel => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'de-insp-chip' + (sel === deInspectorState.selector ? ' active' : '');
    chip.textContent = sel;
    chip.addEventListener('click', (e) => {
      e.stopPropagation();
      deSetInspectorSelector(sel);
    });
    container.appendChild(chip);
  });
}

function deSetInspectorSelector(newSelector) {
  deInspectorState.selector = (newSelector || '').trim();
  const selInput = document.getElementById('de-insp-selector');
  if (selInput && selInput.value !== deInspectorState.selector) {
    selInput.value = deInspectorState.selector;
  }
  const ruleSelInput = document.getElementById('rule-selector');
  if (ruleSelInput && deInspectorState.selector) {
    ruleSelInput.value = deInspectorState.selector;
  }
  deRenderSelectorChips();
  const cssText = deGetInspectorCssText();
  dePopulateInspectorDrawerFromRule(deInspectorState.selector, cssText);
}

function deCommitCssTextToEditor(nextCss) {
  if (deIsDetachedInspector()) {
    deInspectorState.remoteCss = String(nextCss || '');
    if (window.DeDetach) window.DeDetach.notifyCssChanged(deInspectorState.remoteCss);
    return;
  }
  if (!cssEditor) return;
  const model = cssEditor.getModel();
  if (!model) return;
  if (model.getValue() === nextCss) return;
  window._deInspectorApplyingCss = true;
  try {
    cssEditor.executeEdits('de-inspector', [{
      range: model.getFullModelRange(),
      text: nextCss,
      forceMoveMarkers: true
    }]);
  } finally {
    window._deInspectorApplyingCss = false;
  }
  if (lastInspectedPreviewEl) {
    const matchingRules = deFindMatchingCssRules(lastInspectedPreviewEl, nextCss);
    deRefreshInspectorCssBadge(matchingRules);
    deInspectorState.influences = deCollectDocumentInfluences(lastInspectedPreviewEl, nextCss);
    deRenderInspectorInfluences();
    if (matchingRules.length > 0) {
      const bestRule = matchingRules.find(r => r.isDirect) || matchingRules[0];
      lastInspectedCssRange = new monaco.Range(
        bestRule.startLine || 1,
        bestRule.startCol || 1,
        bestRule.endLine || bestRule.startLine || 1,
        bestRule.endCol || 1
      );
    } else {
      lastInspectedCssRange = null;
    }
    if (window.DeDetach && !window.DeDetach.isDetached()) {
      window.DeDetach.notifyInspectorSelect(deGetInspectorSnapshot(), nextCss);
    }
  }
}

function deApplyInspectorStyle(prop, value, commitNow) {
  const sel = (document.getElementById('de-insp-selector')?.value || deInspectorState.selector || '').trim();
  if (!sel) return;
  deInspectorState.selector = sel;

  const baseCss = deInspectorState.liveCssText !== null
    ? deInspectorState.liveCssText
    : deGetInspectorCssText();
  const nextCss = deUpdateCssRuleInText(baseCss, sel, prop, value, deInspectorState.important);
  deInspectorState.liveCssText = nextCss;

  if (deIsDetachedInspector()) {
    deInspectorState.remoteCss = nextCss;
    if (window.DeDetach) window.DeDetach.notifyCssChanged(nextCss);
  } else {
    // Immediate 60fps preview CSS update without DOM teardown
    const customStyleEl = document.getElementById('custom-css-style');
    if (customStyleEl) customStyleEl.textContent = deBuildScopedPreviewCss(nextCss, '#preview-content');
    const fpCss = document.getElementById('full-preview-custom-css');
    if (fpCss) fpCss.textContent = deBuildScopedPreviewCss(nextCss, '#full-preview-content');
    if (lastInspectedPreviewEl) {
      deInspectorState.influences = deCollectDocumentInfluences(lastInspectedPreviewEl, nextCss);
      deRenderInspectorInfluences();
    }
  }

  if (deInspectorState.commitTimer) {
    clearTimeout(deInspectorState.commitTimer);
    deInspectorState.commitTimer = null;
  }

  if (commitNow) {
    deInspectorState.liveCssText = null;
    deCommitCssTextToEditor(nextCss);
  } else {
    deInspectorState.commitTimer = setTimeout(() => {
      const pending = deInspectorState.liveCssText;
      deInspectorState.liveCssText = null;
      deInspectorState.commitTimer = null;
      if (pending !== null) deCommitCssTextToEditor(pending);
    }, 160);
  }
}

function deSwitchInspectorTab(tab) {
  deInspectorState.activeTab = (tab === 'cascade' || tab === 'computed') ? tab : 'edit';
  document.querySelectorAll('#de-insp-tabs .de-insp-tab').forEach(btn => {
    const active = btn.dataset.inspTab === deInspectorState.activeTab;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  const pEdit = document.getElementById('de-insp-tab-edit');
  const pCas = document.getElementById('de-insp-tab-cascade');
  const pComp = document.getElementById('de-insp-tab-computed');
  if (pEdit) pEdit.hidden = deInspectorState.activeTab !== 'edit';
  if (pCas) pCas.hidden = deInspectorState.activeTab !== 'cascade';
  if (pComp) pComp.hidden = deInspectorState.activeTab !== 'computed';
}

function deSelectInspectorAncestor(dist) {
  const d = parseInt(dist, 10);
  if (!d || d <= 0) return;
  if (deIsDetachedInspector() && window.DeDetach) {
    window.DeDetach.sendInspectorAction('select-ancestor', { distance: d });
    return;
  }
  let cur = lastInspectedPreviewEl;
  for (let i = 0; i < d && cur; i++) {
    cur = cur.parentElement;
  }
  const pc = document.getElementById('preview-content');
  const fullPc = document.getElementById('full-preview-content');
  if (cur && cur.tagName && cur !== pc && cur !== fullPc && cur.tagName.toLowerCase() !== 'html' && cur.tagName.toLowerCase() !== 'body') {
    deHandlePreviewElementClick({ target: cur, preventDefault: function () {} });
  }
}
window.deSelectInspectorAncestor = deSelectInspectorAncestor;

function deCollectDocumentInfluences(el, customCss) {
  if (!el || !window.CssCascadeInspector) return null;
  const inFull = !!(el.closest && el.closest('#full-preview-content'));
  const rootEl = document.getElementById(inFull ? 'full-preview-content' : 'preview-content') || document.body;
  return window.CssCascadeInspector.collectElementInfluences(el, {
    doc: document,
    win: window,
    rootEl,
    customCssText: customCss || '',
    customStyleId: 'custom-css-style',
    ignoreStyleIds: ['full-preview-custom-css'],
    scopePrefix: inFull ? '#full-preview-content' : '#preview-content'
  });
}

function deRenderInspectorInfluences() {
  const inf = deInspectorState.influences;
  const countEl = document.getElementById('de-insp-cascade-count');
  if (countEl) countEl.textContent = inf ? String(inf.totalRuleCount || 0) : '0';
  if (!window.CssCascadeInspector) return;

  window.CssCascadeInspector.renderBreadcrumbInto(
    document.getElementById('de-insp-breadcrumb'),
    inf ? inf.ancestors : [],
    deSelectInspectorAncestor
  );

  window.CssCascadeInspector.renderCascadeInto(
    document.getElementById('de-insp-cascade-list'),
    inf,
    {
      onSelectRule: (sel) => {
        deSetInspectorSelector(sel);
        deSwitchInspectorTab('edit');
      },
      onJumpToLine: (line) => {
        if (deIsDetachedInspector() && window.DeDetach) {
          window.DeDetach.sendInspectorAction('jump-to-css', { line });
          return;
        }
        if (!cssEditorVisible) toggleCssEditor();
        if (cssEditor && line) {
          const r = new monaco.Range(line, 1, line, 1);
          cssEditor.revealRangeInCenter(r, monaco.editor.ScrollType.Smooth);
          cssEditor.setSelection(r);
          cssEditor.focus();
        }
      },
      onSelectAncestor: deSelectInspectorAncestor
    }
  );

  window.CssCascadeInspector.renderComputedInto(
    document.getElementById('de-insp-computed-list'),
    inf ? inf.computed : [],
    deInspectorState.computedFilter
  );
}

function deUpdateInspectorPillUI(el, codeRange, matchingRules, customCss) {
  const pill = document.getElementById('de-inspector-pill');
  if (!pill) return;

  const tagEl = document.getElementById('de-pill-tag');
  const codeTextEl = document.getElementById('de-pill-code-text');
  const cleanClasses = (el.className || '').split(/\s+/).filter(c => c && !c.startsWith('cmt-'));
  const tagDesc = '<' + el.tagName.toLowerCase() + (cleanClasses.length > 0 ? '.' + cleanClasses[0] : '') + '>';
  if (tagEl) tagEl.textContent = tagDesc;

  if (codeTextEl) {
    codeTextEl.textContent = (typeof t === 'function' ? t('deInspectorCodeLine') : 'Line') + ' ' + (codeRange ? codeRange.startLineNumber : '—');
  }

  deRefreshInspectorCssBadge(matchingRules);

  deInspectorState.liveCssText = null;
  deInspectorState.influences = deCollectDocumentInfluences(el, customCss);
  deInspectorState.candidates = deBuildSelectorCandidates(el, matchingRules);
  deInspectorState.selector = deInspectorState.candidates[0] || el.tagName.toLowerCase();
  deInspectorState.tagDesc = tagDesc;
  deInspectorState.codeLineText = codeTextEl ? codeTextEl.textContent : 'Line —';
  deInspectorState.matchingRules = Array.isArray(matchingRules) ? matchingRules.map(r => ({
    selector: r.selector,
    matchedSelector: r.matchedSelector || '',
    startLine: r.startLine,
    startCol: r.startCol || 1,
    endLine: r.endLine,
    endCol: r.endCol || 1,
    isDirect: !!r.isDirect
  })) : [];
  const bestIdx = deInspectorState.matchingRules.findIndex(r => r.isDirect);
  deInspectorState.activeRuleIndex = bestIdx >= 0 ? bestIdx : 0;
  deRefreshInspectorCssBadge(deInspectorState.matchingRules, deInspectorState.activeRuleIndex);
  try {
    const cs = window.getComputedStyle(el);
    deInspectorState.computedColors = { color: cs.color, backgroundColor: cs.backgroundColor };
  } catch (_) {
    deInspectorState.computedColors = null;
  }

  const selInput = document.getElementById('de-insp-selector');
  if (selInput) selInput.value = deInspectorState.selector;
  deRenderSelectorChips();
  dePopulateInspectorDrawerFromRule(deInspectorState.selector, customCss);
  deRenderInspectorInfluences();

  pill.style.display = 'flex';
  if (window.DeDetach && !window.DeDetach.isDetached()) {
    window.DeDetach.notifyInspectorSelect(deGetInspectorSnapshot(), customCss);
  }
}

function deGetInspectorSnapshot() {
  if (!deInspectorState.selector && !deInspectorState.candidates.length) return null;
  return {
    tagDesc: deInspectorState.tagDesc,
    codeLineText: deInspectorState.codeLineText,
    selector: deInspectorState.selector,
    candidates: deInspectorState.candidates.slice(),
    matchingRules: deInspectorState.matchingRules.slice(),
    computedColors: deInspectorState.computedColors,
    influences: deInspectorState.influences || null
  };
}

function deApplyRemoteInspectorSnapshot(snapshot, cssText) {
  if (typeof cssText === 'string') {
    deInspectorState.remoteCss = cssText;
  }
  const pill = document.getElementById('de-inspector-pill');
  const drawer = document.getElementById('de-inspector-drawer');
  const tagEl = document.getElementById('de-pill-tag');
  const codeTextEl = document.getElementById('de-pill-code-text');
  if (!snapshot) {
    deInspectorState.selector = '';
    deInspectorState.candidates = [];
    deInspectorState.matchingRules = [];
    deInspectorState.influences = null;
    if (tagEl) tagEl.textContent = '<elem>';
    if (codeTextEl) codeTextEl.textContent = 'Line —';
    deRefreshInspectorCssBadge([]);
    deRenderSelectorChips();
    dePopulateInspectorDrawerFromRule('', deInspectorState.remoteCss);
    deRenderInspectorInfluences();
  } else {
    deInspectorState.tagDesc = snapshot.tagDesc || '<elem>';
    deInspectorState.codeLineText = snapshot.codeLineText || 'Line —';
    deInspectorState.candidates = Array.isArray(snapshot.candidates) ? snapshot.candidates : [];
    deInspectorState.matchingRules = Array.isArray(snapshot.matchingRules) ? snapshot.matchingRules : [];
    deInspectorState.computedColors = snapshot.computedColors || null;
    deInspectorState.influences = snapshot.influences || null;
    deInspectorState.selector = snapshot.selector || deInspectorState.candidates[0] || '';
    if (tagEl) tagEl.textContent = deInspectorState.tagDesc;
    if (codeTextEl) codeTextEl.textContent = deInspectorState.codeLineText;
    deRefreshInspectorCssBadge(deInspectorState.matchingRules);
    const selInput = document.getElementById('de-insp-selector');
    if (selInput) selInput.value = deInspectorState.selector;
    deRenderSelectorChips();
    dePopulateInspectorDrawerFromRule(deInspectorState.selector, deInspectorState.remoteCss);
    deRenderInspectorInfluences();
  }
  if (pill) pill.style.display = 'flex';
  if (drawer) drawer.hidden = false;
}

function deApplyRemoteInspectorCss(cssText) {
  deInspectorState.remoteCss = String(cssText || '');
  if (deInspectorState.selector) {
    dePopulateInspectorDrawerFromRule(deInspectorState.selector, deInspectorState.remoteCss);
  }
}

window.deGetInspectorSnapshot = deGetInspectorSnapshot;
window.deApplyRemoteInspectorSnapshot = deApplyRemoteInspectorSnapshot;
window.deApplyRemoteInspectorCss = deApplyRemoteInspectorCss;

function initDocumentInspector() {
  const pc = document.getElementById('preview-content');
  if (pc) {
    pc.addEventListener('click', deHandlePreviewElementClick);
  }
  const fullPc = document.getElementById('full-preview-content');
  if (fullPc) {
    fullPc.addEventListener('click', deHandlePreviewElementClick);
  }

  const pill = document.getElementById('de-inspector-pill');
  if (pill) {
    pill.addEventListener('click', (e) => e.stopPropagation());
  }

  const pillClose = document.getElementById('de-pill-close');
  if (pillClose) {
    pillClose.addEventListener('click', (e) => {
      e.stopPropagation();
      deClearInspectorHighlights();
    });
  }

  const pillCode = document.getElementById('de-pill-code');
  if (pillCode) {
    pillCode.addEventListener('click', (e) => {
      e.stopPropagation();
      if (deIsDetachedInspector() && window.DeDetach) {
        window.DeDetach.sendInspectorAction('jump-to-code');
        return;
      }
      if (lastInspectedCodeRange && mdEditor) {
        mdEditor.revealRangeInCenter(lastInspectedCodeRange, monaco.editor.ScrollType.Smooth);
        mdEditor.setSelection(lastInspectedCodeRange);
        mdEditor.focus();
      }
    });
  }

  const pillCss = document.getElementById('de-pill-css');
  if (pillCss) {
    pillCss.addEventListener('click', (e) => {
      e.stopPropagation();
      if (deIsDetachedInspector() && window.DeDetach) {
        window.DeDetach.sendInspectorAction('jump-to-css');
        return;
      }
      if (!cssEditorVisible) toggleCssEditor();
      if (lastInspectedCssRange && cssEditor) {
        cssEditor.revealRangeInCenter(lastInspectedCssRange, monaco.editor.ScrollType.Smooth);
        cssEditor.setSelection(lastInspectedCssRange);
        cssEditor.focus();
      }
    });
  }

  const pillCssPrev = document.getElementById('de-pill-css-prev');
  if (pillCssPrev) {
    pillCssPrev.addEventListener('click', (e) => {
      e.stopPropagation();
      deCycleInspectorCssRule(-1);
    });
  }

  const pillCssNext = document.getElementById('de-pill-css-next');
  if (pillCssNext) {
    pillCssNext.addEventListener('click', (e) => {
      e.stopPropagation();
      deCycleInspectorCssRule(1);
    });
  }

  const styleToggle = document.getElementById('de-pill-style-toggle');
  const drawer = document.getElementById('de-inspector-drawer');
  if (styleToggle && drawer) {
    styleToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = !drawer.hidden;
      drawer.hidden = isOpen;
      styleToggle.setAttribute('aria-expanded', String(!isOpen));
      styleToggle.classList.toggle('active', !isOpen);
    });
  }

  const selInput = document.getElementById('de-insp-selector');
  if (selInput) {
    selInput.addEventListener('input', () => {
      deSetInspectorSelector(selInput.value);
    });
  }

  const tabsWrap = document.getElementById('de-insp-tabs');
  if (tabsWrap) {
    tabsWrap.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-insp-tab]');
      if (btn) {
        e.stopPropagation();
        deSwitchInspectorTab(btn.dataset.inspTab);
      }
    });
  }

  const compFilter = document.getElementById('de-insp-computed-filter');
  if (compFilter) {
    compFilter.addEventListener('input', () => {
      deInspectorState.computedFilter = compFilter.value || '';
      if (window.CssCascadeInspector) {
        window.CssCascadeInspector.renderComputedInto(
          document.getElementById('de-insp-computed-list'),
          deInspectorState.influences ? deInspectorState.influences.computed : [],
          deInspectorState.computedFilter
        );
      }
    });
  }

  const clearRuleBtn = document.getElementById('de-insp-clear-rule');
  if (clearRuleBtn) {
    clearRuleBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      deApplyInspectorStyle(null, null, true);
      dePopulateInspectorDrawerFromRule(deInspectorState.selector, cssEditor ? cssEditor.getValue() : '');
    });
  }

  const importantBtn = document.getElementById('de-insp-important-btn');
  if (importantBtn) {
    importantBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const nextImportant = !deInspectorState.important;
      deInspectorState.important = nextImportant;
      importantBtn.classList.toggle('active', nextImportant);
      importantBtn.setAttribute('aria-pressed', String(nextImportant));

      const sel = (document.getElementById('de-insp-selector')?.value || deInspectorState.selector || '').trim();
      const currentCss = deGetInspectorCssText();
      if (sel && (cssEditor || deIsDetachedInspector())) {
        const updatedCss = deToggleRuleImportantInText(currentCss, sel, nextImportant);
        if (updatedCss !== currentCss) {
          deInspectorState.liveCssText = null;
          if (deInspectorState.commitTimer) {
            clearTimeout(deInspectorState.commitTimer);
            deInspectorState.commitTimer = null;
          }
          deCommitCssTextToEditor(updatedCss);
        }
      }
    });
  }

  // Color pickers <-> text inputs
  const bindColorPair = (pickerId, textId, prop) => {
    const picker = document.getElementById(pickerId);
    const text = document.getElementById(textId);
    if (picker && text) {
      picker.addEventListener('input', () => {
        const val = window.UnifiedColorPicker ? window.UnifiedColorPicker.getValue(picker) : picker.value;
        text.value = val;
        deApplyInspectorStyle(prop, val, false);
      });
      picker.addEventListener('change', () => {
        const val = window.UnifiedColorPicker ? window.UnifiedColorPicker.getValue(picker) : picker.value;
        text.value = val;
        deApplyInspectorStyle(prop, val, true);
      });
      text.addEventListener('input', () => {
        const raw = text.value.trim();
        if (window.UnifiedColorPicker && window.UnifiedColorPicker.isValidColor(raw)) {
          window.UnifiedColorPicker.setValue(picker, raw);
        } else {
          const hex = deNormalizeHexColor(raw);
          if (hex) picker.value = hex;
        }
        deApplyInspectorStyle(prop, raw, false);
      });
      text.addEventListener('change', () => {
        deApplyInspectorStyle(prop, text.value.trim(), true);
      });
    }
  };
  bindColorPair('de-insp-color-picker', 'de-insp-color', 'color');
  bindColorPair('de-insp-bg-picker', 'de-insp-bg', 'background-color');

  // Mini clear buttons for color inputs
  document.querySelectorAll('.de-insp-mini-clear').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const prop = btn.dataset.prop;
      if (prop === 'color') {
        const inp = document.getElementById('de-insp-color');
        if (inp) inp.value = '';
      } else if (prop === 'background-color') {
        const inp = document.getElementById('de-insp-bg');
        if (inp) inp.value = '';
      }
      deApplyInspectorStyle(prop, '', true);
    });
  });

  // Text/select property inputs
  const bindTextProp = (id, prop) => {
    const el = document.getElementById(id);
    if (!el) return;
    const evt = el.tagName === 'SELECT' ? 'change' : 'input';
    el.addEventListener(evt, () => {
      deApplyInspectorStyle(prop, el.value.trim(), el.tagName === 'SELECT');
    });
    if (el.tagName !== 'SELECT') {
      el.addEventListener('change', () => {
        deApplyInspectorStyle(prop, el.value.trim(), true);
      });
    }
  };
  bindTextProp('de-insp-font-size', 'font-size');
  bindTextProp('de-insp-font-weight', 'font-weight');
  bindTextProp('de-insp-line-height', 'line-height');
  bindTextProp('de-insp-padding', 'padding');
  bindTextProp('de-insp-margin', 'margin');
  bindTextProp('de-insp-border', 'border');
  bindTextProp('de-insp-radius', 'border-radius');

  // Text-align segmented buttons
  document.querySelectorAll('#de-insp-align-group .de-insp-seg-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const wasActive = btn.classList.contains('active');
      document.querySelectorAll('#de-insp-align-group .de-insp-seg-btn').forEach(b => b.classList.remove('active'));
      if (wasActive) {
        deApplyInspectorStyle('text-align', '', true);
      } else {
        btn.classList.add('active');
        deApplyInspectorStyle('text-align', btn.dataset.align, true);
      }
    });
  });

  // Italic toggle button
  const italicBtn = document.getElementById('de-insp-italic-btn');
  if (italicBtn) {
    italicBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const next = !italicBtn.classList.contains('active');
      italicBtn.classList.toggle('active', next);
      deApplyInspectorStyle('font-style', next ? 'italic' : '', true);
    });
  }

  // Custom property row
  const customProp = document.getElementById('de-insp-custom-prop');
  const customVal = document.getElementById('de-insp-custom-val');
  const customAdd = document.getElementById('de-insp-custom-add');
  const propsList = document.getElementById('de-insp-css-props-list');
  const valsList = document.getElementById('de-insp-css-vals-list');
  const cssHelperBtn = document.getElementById('de-insp-css-helper-btn');

  if (propsList && !propsList.childElementCount) {
    const propSet = new Set([
      'margin', 'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
      'padding', 'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
      'border', 'border-top', 'border-right', 'border-bottom', 'border-left', 'border-radius',
      'background', 'background-color', 'color', 'font', 'font-family', 'font-size', 'font-weight', 'font-style',
      'line-height', 'letter-spacing', 'text-align', 'text-decoration', 'text-transform',
      'display', 'flex', 'flex-direction', 'flex-wrap', 'justify-content', 'align-items', 'gap', 'row-gap', 'column-gap',
      'grid', 'grid-template-columns', 'grid-template-rows',
      'width', 'min-width', 'max-width', 'height', 'min-height', 'max-height',
      'position', 'top', 'right', 'bottom', 'left', 'inset', 'z-index',
      'overflow', 'box-shadow', 'opacity', 'outline', 'list-style', 'border-collapse',
      'break-before', 'break-after', 'break-inside', 'page-break-before', 'page-break-after', 'page-break-inside'
    ]);
    if (window.DeCssHelper && typeof window.DeCssHelper.getPropertyNames === 'function') {
      window.DeCssHelper.getPropertyNames().forEach(p => propSet.add(p));
    }
    try {
      const cs = window.getComputedStyle(document.documentElement);
      for (let i = 0; i < cs.length; i++) {
        const p = cs[i];
        if (p && !p.startsWith('-')) propSet.add(p);
      }
    } catch (_) {}
    const frag = document.createDocumentFragment();
    Array.from(propSet).sort().forEach(p => {
      const opt = document.createElement('option');
      opt.value = p;
      frag.appendChild(opt);
    });
    propsList.appendChild(frag);
  }

  const updateValSuggestions = () => {
    if (!valsList) return;
    const p = (customProp?.value || '').trim().toLowerCase();
    const opts = (window.DeCssHelper && typeof window.DeCssHelper.getPropertyOptions === 'function')
      ? window.DeCssHelper.getPropertyOptions(p)
      : [];
    valsList.innerHTML = '';
    opts.forEach(v => {
      const opt = document.createElement('option');
      opt.value = v;
      valsList.appendChild(opt);
    });
  };
  if (customProp) {
    customProp.addEventListener('input', updateValSuggestions);
    customProp.addEventListener('change', updateValSuggestions);
  }

  if (cssHelperBtn) {
    cssHelperBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const typedProp = (customProp?.value || '').trim();
      if (deIsDetachedInspector() && window.DeDetach) {
        window.DeDetach.sendInspectorAction('open-css-helper', { query: typedProp });
        return;
      }
      if (window.DeCssHelper && typeof window.DeCssHelper.open === 'function') {
        window.DeCssHelper.open('properties', typedProp);
      }
    });
  }

  const applyCustom = () => {
    const p = (customProp?.value || '').trim().toLowerCase();
    const v = (customVal?.value || '').trim();
    if (!p) return;
    deApplyInspectorStyle(p, v, true);
    if (customProp) customProp.value = '';
    if (customVal) customVal.value = '';
    dePopulateInspectorDrawerFromRule(deInspectorState.selector, deGetInspectorCssText());
  };
  if (customAdd) customAdd.addEventListener('click', applyCustom);
  if (customVal) {
    customVal.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        applyCustom();
      }
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && lastInspectedPreviewEl) {
      deClearInspectorHighlights();
    }
  });

  initPreviewDictionaryLookup();
}

// ── Quick Dictionary Lookup ──────────────────────────────────
