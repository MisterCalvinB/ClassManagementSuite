/**
 * js/document-editor/augment/augment-render.js
 * Multi-layer non-destructive renderer for Word Annotations:
 * - Stacked interlinear <ruby>/<rt> layers
 * - Deduplicated footnotes (via DeFootnotes)
 * - Right-margin callout cards (wide pages, graceful footnote fallback on narrow)
 * - Auto-generated semantic Glossary Box (start/end, alpha/order)
 * - 60fps CSS variable updates & semantic export CSS generator (no inline styles)
 */
(function (global) {
  'use strict';

  const Store = () => global.DeAugmentStore;
  const Db = () => global.DeAugmentDb;

  const SKIP_TAGS = new Set([
    'CODE', 'PRE', 'SCRIPT', 'STYLE', 'RUBY', 'RT', 'RB', 'RP',
    'INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'SVG', 'NOSCRIPT', 'OPTION',
    'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'A'
  ]);
  const BLOCK_TAGS = new Set(['P', 'LI', 'TD', 'TH', 'BLOCKQUOTE', 'DIV', 'SECTION', 'ARTICLE']);

  function _cssDecoration(decor) {
    if (decor === 'dotted') return 'underline dotted';
    if (decor === 'underline') return 'underline';
    if (decor === 'line-through') return 'line-through';
    return 'none';
  }

  function _cssFontFamily(ff) {
    if (!ff || ff === 'inherit') return 'inherit';
    if (ff === 'Lexend') return "'Lexend', sans-serif";
    if (ff === 'cursive') return 'cursive, sans-serif';
    return ff;
  }

  function shouldSkipNode(node) {
    let el = node.parentElement;
    while (el) {
      if (SKIP_TAGS.has(el.tagName)) return true;
      if (el.classList && (
        el.classList.contains('katex') ||
        el.classList.contains('de-gloss-skip') ||
        el.classList.contains('cmt-gloss-word') ||
        el.classList.contains('cmt-gloss-ruby') ||
        el.classList.contains('cmt-gloss-queued') ||
        el.classList.contains('cmt-aug-glossary') ||
        el.classList.contains('cmt-aug-margin-col') ||
        el.classList.contains('cmt-aug-margin-note') ||
        el.classList.contains('de-footnotes') ||
        el.classList.contains('doc-page-footnotes') ||
        el.classList.contains('de-fn-ref') ||
        el.classList.contains('de-fn-backref')
      )) return true;
      el = el.parentElement;
    }
    return false;
  }

  function _nearestBlock(node) {
    let el = node.parentElement;
    while (el) {
      if (BLOCK_TAGS.has(el.tagName)) return el;
      el = el.parentElement;
    }
    return document.body;
  }

  function applyStyleVars(rootEl) {
    if (!rootEl) return;
    const cfg = Store().getConfig();
    const s = cfg.style;
    rootEl.style.setProperty('--cmt-gloss-font', _cssFontFamily(s.fontFamily));
    rootEl.style.setProperty('--cmt-gloss-size', s.fontSizeEm + 'em');
    rootEl.style.setProperty('--cmt-gloss-lh', String(s.lineHeight));
    rootEl.style.setProperty('--cmt-gloss-offset', s.offsetEm + 'em');
    rootEl.style.setProperty('--cmt-gloss-weight', s.fontWeight);
    rootEl.style.setProperty('--cmt-gloss-style', s.fontStyle);
    rootEl.style.setProperty('--cmt-gloss-decor', _cssDecoration(s.decoration));
    rootEl.style.setProperty('--cmt-gloss-color', s.color);
    rootEl.style.setProperty('--cmt-gloss-opacity', String(s.opacity));
    Store().LAYER_KEYS.forEach(k => {
      if (cfg.layers[k] && cfg.layers[k].color) {
        rootEl.style.setProperty('--cmt-aug-color-' + k, cfg.layers[k].color);
      }
    });
  }

  function applyLiveStyleVarsAll() {
    const pc = document.getElementById('preview-content');
    const fpc = document.getElementById('full-preview-content');
    if (pc) applyStyleVars(pc);
    if (fpc) applyStyleVars(fpc);
  }

  function _formatLayerText(layerKey, val) {
    if (!val) return '';
    if (layerKey === 'ipa') {
      const trimmed = val.trim();
      return (trimmed.startsWith('/') || trimmed.startsWith('[')) ? trimmed : ('/' + trimmed + '/');
    }
    return val.trim();
  }

  function _layerLabel(layerKey) {
    const t = Store().t;
    if (layerKey === 'translation') return t('deAugLayerTranslation', 'Translation');
    if (layerKey === 'definition') return t('deAugLayerDefinition', 'Definition');
    if (layerKey === 'ipa') return t('deAugLayerIpa', 'IPA');
    if (layerKey === 'grammar') return t('deAugLayerGrammar', 'Grammar');
    return layerKey;
  }

  function buildExportCss(cfgInput) {
    const cfg = cfgInput && cfgInput.layers ? cfgInput : Store().getConfig();
    const s = cfg.style || Store().STYLE_PRESETS.subtle;
    return [
      '.cmt-gloss-active { line-height: ' + s.lineHeight + '; }',
      '.cmt-gloss-ruby { ruby-position: over; ruby-align: center; line-height: 1; }',
      '.cmt-gloss-rb { font: inherit; color: inherit; }',
      '.cmt-gloss-rt {',
      '  font-family: ' + _cssFontFamily(s.fontFamily) + ';',
      '  font-size: ' + s.fontSizeEm + 'em;',
      '  font-weight: ' + s.fontWeight + ';',
      '  font-style: ' + s.fontStyle + ';',
      '  text-decoration: ' + _cssDecoration(s.decoration) + ';',
      '  color: ' + s.color + ';',
      '  opacity: ' + s.opacity + ';',
      '  line-height: 1.15;',
      '  padding-bottom: ' + s.offsetEm + 'em;',
      '}',
      '.cmt-aug-rt-stack { display: inline-flex; flex-direction: column; align-items: center; line-height: 1.05; }',
      '.cmt-aug-rt-translation { color: ' + (cfg.layers.translation ? cfg.layers.translation.color : '#475569') + '; }',
      '.cmt-aug-rt-ipa { color: ' + (cfg.layers.ipa ? cfg.layers.ipa.color : '#5b8fcc') + '; font-family: monospace; font-size: 0.92em; }',
      '.cmt-aug-rt-definition { color: ' + (cfg.layers.definition ? cfg.layers.definition.color : '#334155') + '; font-size: 0.9em; }',
      '.cmt-aug-rt-grammar { color: ' + (cfg.layers.grammar ? cfg.layers.grammar.color : '#8b7cc2') + '; font-style: italic; font-size: 0.9em; }',
      '.de-fn-list li[data-fn-source="gloss"] .de-fn-gloss-term { font-weight: 700; }',
      '.de-fn-aug-ipa { color: ' + (cfg.layers.ipa ? cfg.layers.ipa.color : '#5b8fcc') + '; font-family: monospace; }',
      '.de-fn-aug-grammar { color: ' + (cfg.layers.grammar ? cfg.layers.grammar.color : '#8b7cc2') + '; font-style: italic; }',
      '.cmt-aug-margin-note { border-left: 3px solid #8b7cc2; background: #f8f8f5; padding: 4px 8px; margin: 4px 0; font-size: 0.78em; color: #333; border-radius: 0 6px 6px 0; }',
      '.cmt-aug-glossary { margin: 18px 0; padding: 12px 14px; border: 2px solid #333; border-radius: 8px; background: #f5f5f0; break-inside: avoid; }',
      '.cmt-aug-glossary-title { margin: 0 0 8px 0; font-size: 0.95em; font-weight: 800; text-transform: uppercase; letter-spacing: 0.04em; color: #222; }',
      '.cmt-aug-glossary-table { width: 100%; border-collapse: collapse; font-size: 0.82em; background: #fff; }',
      '.cmt-aug-glossary-table th, .cmt-aug-glossary-table td { border: 1px solid #d4d4cc; padding: 5px 8px; text-align: left; vertical-align: top; }',
      '.cmt-aug-glossary-table th { background: #e2c96e; color: #222; font-weight: 700; border-bottom: 2px solid #333; }',
      '@media (min-width: 900px), print {',
      '  .cmt-aug-has-margin { position: relative; padding-right: 185px; }',
      '  .cmt-aug-margin-note { float: right; clear: right; width: 165px; margin: 2px -180px 6px 10px; }',
      '}'
    ].join('\n');
  }

  function _clearPreviousArtifacts(rootEl) {
    if (!rootEl) return;
    rootEl.querySelectorAll('.cmt-aug-glossary, .cmt-aug-margin-note').forEach(el => el.remove());
    rootEl.classList.remove('cmt-aug-has-margin');
  }

  function _buildGlossarySection(entries, cfg, activeLayers) {
    const esc = Store().esc;
    const t = Store().t;
    const sorted = entries.slice();
    if (cfg.glossaryBox.sort === 'alpha') {
      sorted.sort((a, b) => a.canonical.localeCompare(b.canonical));
    }

    const sec = document.createElement('section');
    sec.className = 'cmt-aug-glossary';
    sec.setAttribute('data-cmt-glossary', 'true');

    const h = document.createElement('h3');
    h.className = 'cmt-aug-glossary-title';
    h.textContent = t('deAugGlossaryTitle', 'Glossary');
    sec.appendChild(h);

    const table = document.createElement('table');
    table.className = 'cmt-aug-glossary-table';
    const thead = document.createElement('thead');
    const headRow = document.createElement('tr');
    headRow.innerHTML = '<th>' + esc(t('deGlossColWord', 'Word')) + '</th>' +
      activeLayers.map(k => '<th>' + esc(_layerLabel(k)) + '</th>').join('');
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    sorted.forEach(item => {
      const tr = document.createElement('tr');
      let cells = '<td class="cmt-aug-gl-term"><strong>' + esc(item.display) + '</strong></td>';
      activeLayers.forEach(k => {
        const rawVal = item.values[k] || '';
        const formatted = rawVal ? _formatLayerText(k, rawVal) : '';
        cells += '<td class="cmt-aug-gl-' + k + '">' + esc(formatted) + '</td>';
      });
      tr.innerHTML = cells;
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    sec.appendChild(table);
    return sec;
  }

  async function annotateContainer(rootEl, opts) {
    const store = Store();
    const db = Db();
    const cfg = store.getConfig();
    if (!rootEl || !cfg.enabled) return 0;

    _clearPreviousArtifacts(rootEl);

    const options = opts || {};
    const targetUrn = db.getActiveWordbankUrn();
    if (targetUrn) {
      await db.loadWordbankEntries(targetUrn, false);
    }

    const activeLayers = store.getActiveLayers();
    if (!activeLayers.length) {
      rootEl.classList.remove('cmt-gloss-active', 'cmt-gloss-interactive');
      return 0;
    }

    const interlinearLayers = activeLayers.filter(k => cfg.layers[k].display === 'interlinear');
    const footnoteLayers = activeLayers.filter(k => cfg.layers[k].display === 'footnotes');
    const marginLayers = activeLayers.filter(k => cfg.layers[k].display === 'margin');
    const glossaryLayers = cfg.glossaryBox.enabled
      ? activeLayers.filter(k => cfg.layers[k].display === 'glossary' || cfg.glossaryBox.enabled)
      : [];

    const idx = db.buildIndex();
    if (idx.single.size === 0 && idx.multi.length === 0) {
      rootEl.classList.remove('cmt-gloss-active', 'cmt-gloss-interactive');
      return 0;
    }

    if (interlinearLayers.length > 0) rootEl.classList.add('cmt-gloss-active');
    else rootEl.classList.remove('cmt-gloss-active');
    if (options.interactive) rootEl.classList.add('cmt-gloss-interactive');
    else rootEl.classList.remove('cmt-gloss-interactive');
    if (marginLayers.length > 0) rootEl.classList.add('cmt-aug-has-margin');
    applyStyleVars(rootEl);

    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, null);
    const textNodes = [];
    let cur;
    while ((cur = walker.nextNode())) {
      if (!cur.nodeValue || !cur.nodeValue.trim()) continue;
      if (shouldSkipNode(cur)) continue;
      textNodes.push(cur);
    }

    const seenDoc = new Set();
    const seenByBlock = new WeakMap();
    const seenMargin = new Set();
    const glossFnIdByWord = new Map();
    const glossFnNumByWord = new Map();
    const glossFnOccByWord = new Map();
    const glossFnEntries = [];
    const glossaryCollected = [];
    const glossarySeen = new Set();
    const marginQueue = []; // { blockEl, display, parts }
    let glossFnSeq = 0;
    let annotatedCount = 0;
    const esc = store.esc;
    const occMode = cfg.occurrenceMode;

    for (let n = 0; n < textNodes.length; n++) {
      const node = textNodes[n];
      const text = node.nodeValue;
      const tokens = store.tokenize(text);
      if (!tokens.length) continue;

      const blk = _nearestBlock(node);
      let blockSet = null;
      if (occMode === 'first-para') {
        blockSet = seenByBlock.get(blk);
        if (!blockSet) { blockSet = new Set(); seenByBlock.set(blk, blockSet); }
      }

      const matches = [];
      let i = 0;
      while (i < tokens.length) {
        let matched = null;
        let spanLen = 1;
        if (idx.multi.length > 0) {
          for (let m = 0; m < idx.multi.length; m++) {
            const phrase = idx.multi[m];
            if (i + phrase.tokens.length > tokens.length) continue;
            let ok = true;
            for (let p = 0; p < phrase.tokens.length; p++) {
              if (tokens[i + p].lower !== phrase.tokens[p]) { ok = false; break; }
            }
            if (ok) { matched = phrase; spanLen = phrase.tokens.length; break; }
          }
        }
        if (!matched) {
          const hit = idx.single.get(tokens[i].lower);
          if (hit) matched = hit;
        }
        if (matched) {
          const hasVisibleVal = activeLayers.some(k => Boolean(matched[k]));
          if (hasVisibleVal) {
            const seenKey = matched.canonical;
            const alreadySeen = (occMode === 'first-doc' && seenDoc.has(seenKey)) ||
              (occMode === 'first-para' && blockSet && blockSet.has(seenKey));
            if (!alreadySeen) {
              if (occMode === 'first-doc') seenDoc.add(seenKey);
              if (occMode === 'first-para' && blockSet) blockSet.add(seenKey);
              matches.push({
                start: tokens[i].start,
                end: tokens[i + spanLen - 1].end,
                canonical: seenKey,
                display: matched.display || seenKey,
                values: matched,
                overridden: Boolean(matched.overridden)
              });
            }
          }
        }
        i += spanLen;
      }

      if (!matches.length) continue;
      const frag = document.createDocumentFragment();
      let cursor = 0;
      for (let k = 0; k < matches.length; k++) {
        const hit = matches[k];
        if (hit.start > cursor) frag.appendChild(document.createTextNode(text.slice(cursor, hit.start)));
        const wordText = text.slice(hit.start, hit.end);

        if (glossaryLayers.length > 0 && !glossarySeen.has(hit.canonical)) {
          glossarySeen.add(hit.canonical);
          glossaryCollected.push({ canonical: hit.canonical, display: wordText, values: hit.values });
        }

        const interVals = interlinearLayers
          .map(lk => ({ key: lk, text: _formatLayerText(lk, hit.values[lk]) }))
          .filter(x => x.text);

        const fnVals = footnoteLayers
          .map(lk => ({ key: lk, text: _formatLayerText(lk, hit.values[lk]) }))
          .filter(x => x.text);

        const marginVals = marginLayers
          .map(lk => ({ key: lk, text: _formatLayerText(lk, hit.values[lk]) }))
          .filter(x => x.text);

        if (interVals.length > 0) {
          const ruby = document.createElement('ruby');
          ruby.className = 'cmt-gloss-ruby' + (hit.overridden ? ' cmt-gloss-overridden' : '');
          ruby.setAttribute('data-gloss-word', hit.canonical);
          const rb = document.createElement('rb');
          rb.className = 'cmt-gloss-rb';
          rb.textContent = wordText;
          const rt = document.createElement('rt');
          rt.className = 'cmt-gloss-rt';
          if (interVals.length === 1) {
            const span = document.createElement('span');
            span.className = 'cmt-aug-rt-layer cmt-aug-rt-' + interVals[0].key;
            span.textContent = interVals[0].text;
            rt.appendChild(span);
          } else {
            const stack = document.createElement('span');
            stack.className = 'cmt-aug-rt-stack';
            interVals.forEach(iv => {
              const s = document.createElement('span');
              s.className = 'cmt-aug-rt-layer cmt-aug-rt-' + iv.key;
              s.textContent = iv.text;
              stack.appendChild(s);
            });
            rt.appendChild(stack);
          }
          ruby.appendChild(rb);
          ruby.appendChild(rt);
          frag.appendChild(ruby);
        } else {
          const wordSpan = document.createElement('span');
          wordSpan.className = 'cmt-gloss-word' + (hit.overridden ? ' cmt-gloss-overridden' : '');
          wordSpan.setAttribute('data-gloss-word', hit.canonical);
          wordSpan.textContent = wordText;
          frag.appendChild(wordSpan);
        }

        if (fnVals.length > 0) {
          let fnId = glossFnIdByWord.get(hit.canonical);
          let fnNum = glossFnNumByWord.get(hit.canonical);
          if (!fnId) {
            glossFnSeq++;
            fnId = 'wg-' + glossFnSeq;
            fnNum = glossFnSeq;
            glossFnIdByWord.set(hit.canonical, fnId);
            glossFnNumByWord.set(hit.canonical, fnNum);
            const partsHtml = fnVals.map(fv => {
              if (fv.key === 'ipa') return '<span class="de-fn-aug-ipa">' + esc(fv.text) + '</span>';
              if (fv.key === 'grammar') return '<span class="de-fn-aug-grammar">' + esc(fv.text) + '</span>';
              return '<span class="de-fn-aug-' + fv.key + '">' + esc(fv.text) + '</span>';
            }).join(' · ');
            glossFnEntries.push({
              id: fnId,
              source: 'gloss',
              glossWord: hit.canonical,
              html: '<span class="de-fn-gloss-term">' + esc(wordText) + '</span>: ' + partsHtml
            });
          }
          const occ = (glossFnOccByWord.get(hit.canonical) || 0) + 1;
          glossFnOccByWord.set(hit.canonical, occ);
          const refDomId = occ === 1 ? 'fnref-' + fnId : 'fnref-' + fnId + '-' + occ;
          const sup = document.createElement('sup');
          sup.className = 'de-fn-ref de-fn-gloss-ref';
          sup.setAttribute('data-fn-id', fnId);
          sup.setAttribute('data-fn-source', 'gloss');
          sup.setAttribute('data-gloss-word', hit.canonical);
          const a = document.createElement('a');
          a.id = refDomId;
          a.href = '#fn-' + fnId;
          a.setAttribute('role', 'doc-noteref');
          a.textContent = String(fnNum);
          sup.appendChild(a);
          frag.appendChild(sup);
        }

        if (marginVals.length > 0 && !seenMargin.has(hit.canonical)) {
          seenMargin.add(hit.canonical);
          marginQueue.push({ blockEl: blk, display: wordText, canonical: hit.canonical, parts: marginVals });
        }

        annotatedCount++;
        cursor = hit.end;
      }
      if (cursor < text.length) frag.appendChild(document.createTextNode(text.slice(cursor)));
      if (node.parentNode) node.parentNode.replaceChild(frag, node);
    }

    // Insert margin notes right before each anchor block so CSS float aligns them cleanly
    marginQueue.forEach(item => {
      if (!item.blockEl || !item.blockEl.parentNode || item.blockEl === document.body) return;
      const note = document.createElement('aside');
      note.className = 'cmt-aug-margin-note';
      note.setAttribute('data-gloss-word', item.canonical);
      note.innerHTML = '<strong class="cmt-aug-margin-term">' + esc(item.display) + '</strong>: ' +
        item.parts.map(p => '<span class="cmt-aug-margin-' + p.key + '">' + esc(p.text) + '</span>').join(' · ');
      item.blockEl.parentNode.insertBefore(note, item.blockEl);
    });

    // Append deduplicated footnotes
    if (glossFnEntries.length > 0 && global.DeFootnotes && typeof global.DeFootnotes.appendFootnoteEntries === 'function') {
      global.DeFootnotes.appendFootnoteEntries(rootEl, glossFnEntries);
    }

    // Insert auto-generated Glossary Box
    if (cfg.glossaryBox.enabled && glossaryCollected.length > 0) {
      const box = _buildGlossarySection(glossaryCollected, cfg, glossaryLayers);
      if (cfg.glossaryBox.position === 'start' && rootEl.firstChild) {
        rootEl.insertBefore(box, rootEl.firstChild);
      } else {
        rootEl.appendChild(box);
      }
    }

    // Keep queued highlights visible in live preview
    if (store.getTaggedQueue().size > 0 && rootEl.id === 'preview-content' &&
        global.DeAugmentTag && typeof global.DeAugmentTag.reapplyQueuedHighlights === 'function') {
      global.DeAugmentTag.reapplyQueuedHighlights(rootEl);
    }

    return annotatedCount;
  }

  async function annotateHtmlString(html, opts) {
    if (!html || !Store().getConfig().enabled) return html;
    const temp = document.createElement('div');
    temp.innerHTML = html;
    await annotateContainer(temp, opts);
    return temp.innerHTML;
  }

  global.DeAugmentRender = {
    shouldSkipNode,
    applyStyleVars,
    applyLiveStyleVarsAll,
    buildExportCss,
    annotateContainer,
    annotateHtmlString,
    formatLayerText: _formatLayerText
  };
})(typeof window !== 'undefined' ? window : this);
