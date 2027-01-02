/**
 * js/document-editor/augment/augment-tag.js
 * Interaction modes for Word Annotations:
 * - Batch Tag Mode: click words / drag-select phrases into in-memory queue
 * - Individual Tags Edit: click word for quick-add popover / click annotation to remove
 * - Floating banner with layer pills (All | Gloss | Def | IPA | Grammar)
 * - Ctrl+Shift+G quick-tag helper & right-click word lookup
 * - 4-field inline edit popover for existing annotations
 */
(function (global) {
  'use strict';

  const Store = () => global.DeAugmentStore;
  const Db = () => global.DeAugmentDb;
  const Render = () => global.DeAugmentRender;

  let _popoverEl = null;
  let _tagBannerEl = null;

  function _aiEnabled() {
    if (!global.DevFeatures || typeof global.DevFeatures.isEnabled !== 'function') return false;
    return Boolean(global.DevFeatures.isEnabled('aiDocumentEditor') || global.DevFeatures.isEnabled('aiDocumentWordbank'));
  }

  function _getClickedWordAtPoint(clientX, clientY, previewEl) {
    let range = null;
    if (document.caretRangeFromPoint) {
      range = document.caretRangeFromPoint(clientX, clientY);
    } else if (document.caretPositionFromPoint) {
      const pos = document.caretPositionFromPoint(clientX, clientY);
      if (pos && pos.offsetNode) {
        range = document.createRange();
        range.setStart(pos.offsetNode, pos.offset);
        range.collapse(true);
      }
    }
    if (!range) return null;
    const node = range.startContainer;
    if (!node || node.nodeType !== Node.TEXT_NODE) return null;
    if (previewEl && !previewEl.contains(node)) return null;
    if (Render().shouldSkipNode(node)) return null;
    const text = node.nodeValue || '';
    const offset = range.startOffset;
    const tokens = Store().tokenize(text);
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      if (offset >= tok.start && offset <= tok.end) {
        let rect = null;
        try {
          const wr = document.createRange();
          wr.setStart(node, tok.start);
          wr.setEnd(node, tok.end);
          rect = wr.getBoundingClientRect();
        } catch (_) {}
        return { word: tok.word, lower: tok.lower, start: tok.start, end: tok.end, node, rect };
      }
    }
    return null;
  }

  function _unwrapQueuedHighlights(previewEl, onlyLower) {
    const root = previewEl || document.getElementById('preview-content');
    if (!root) return;
    const sel = onlyLower
      ? '.cmt-gloss-queued[data-gloss-queued="' + onlyLower.replace(/"/g, '\\"') + '"]'
      : '.cmt-gloss-queued';
    root.querySelectorAll(sel).forEach(el => {
      const parent = el.parentNode;
      if (!parent) return;
      parent.replaceChild(document.createTextNode(el.textContent || ''), el);
      parent.normalize();
    });
  }

  function _wrapQueuedNodeInPlace(tok) {
    const node = tok.node;
    if (!node || !node.parentNode) return;
    const text = node.nodeValue || '';
    const frag = document.createDocumentFragment();
    if (tok.start > 0) frag.appendChild(document.createTextNode(text.slice(0, tok.start)));
    const span = document.createElement('span');
    span.className = 'cmt-gloss-queued';
    span.setAttribute('data-gloss-queued', tok.lower);
    span.textContent = text.slice(tok.start, tok.end);
    frag.appendChild(span);
    if (tok.end < text.length) frag.appendChild(document.createTextNode(text.slice(tok.end)));
    node.parentNode.replaceChild(frag, node);
  }

  function reapplyQueuedHighlights(rootEl) {
    const queue = Store().getTaggedQueue();
    if (!rootEl || queue.size === 0) return;

    const singleSet = new Set();
    const multiList = [];
    queue.forEach((_, key) => {
      const toks = Store().tokenize(key);
      if (toks.length === 1) singleSet.add(toks[0].lower);
      else if (toks.length > 1) multiList.push({ lower: key, tokens: toks.map(t => t.lower) });
    });
    multiList.sort((a, b) => b.tokens.length - a.tokens.length);

    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, null);
    const textNodes = [];
    let cur;
    while ((cur = walker.nextNode())) {
      if (!cur.nodeValue || !cur.nodeValue.trim()) continue;
      if (Render().shouldSkipNode(cur)) continue;
      textNodes.push(cur);
    }

    for (let n = 0; n < textNodes.length; n++) {
      const node = textNodes[n];
      const text = node.nodeValue;
      const tokens = Store().tokenize(text);
      if (!tokens.length) continue;
      const hits = [];
      let idx = 0;
      while (idx < tokens.length) {
        let matched = null;
        let spanLen = 1;
        if (multiList.length > 0) {
          for (let m = 0; m < multiList.length; m++) {
            const phrase = multiList[m];
            if (idx + phrase.tokens.length > tokens.length) continue;
            let ok = true;
            for (let p = 0; p < phrase.tokens.length; p++) {
              if (tokens[idx + p].lower !== phrase.tokens[p]) { ok = false; break; }
            }
            if (ok) {
              matched = { start: tokens[idx].start, end: tokens[idx + phrase.tokens.length - 1].end, lower: phrase.lower };
              spanLen = phrase.tokens.length;
              break;
            }
          }
        }
        if (!matched && singleSet.has(tokens[idx].lower)) {
          matched = { start: tokens[idx].start, end: tokens[idx].end, lower: tokens[idx].lower };
        }
        if (matched) hits.push(matched);
        idx += spanLen;
      }
      if (!hits.length) continue;
      const frag = document.createDocumentFragment();
      let cursor = 0;
      for (let i = 0; i < hits.length; i++) {
        const h = hits[i];
        if (h.start > cursor) frag.appendChild(document.createTextNode(text.slice(cursor, h.start)));
        const span = document.createElement('span');
        span.className = 'cmt-gloss-queued';
        span.setAttribute('data-gloss-queued', h.lower);
        span.textContent = text.slice(h.start, h.end);
        frag.appendChild(span);
        cursor = h.end;
      }
      if (cursor < text.length) frag.appendChild(document.createTextNode(text.slice(cursor)));
      if (node.parentNode) node.parentNode.replaceChild(frag, node);
    }
  }

  function _wrapRangeInQueuedSpans(range, lower, previewEl) {
    if (!range || !lower || !previewEl) return;
    if (range.startContainer === range.endContainer && range.startContainer.nodeType === Node.TEXT_NODE) {
      const node = range.startContainer;
      if (Render().shouldSkipNode(node)) return;
      const slice = (node.nodeValue || '').slice(range.startOffset, range.endOffset);
      const lead = slice.length - slice.replace(/^[^\p{L}\p{N}]+/u, '').length;
      const trail = slice.length - slice.replace(/[^\p{L}\p{N}]+$/u, '').length;
      const start = range.startOffset + lead;
      const end = range.endOffset - trail;
      if (end > start) _wrapQueuedNodeInPlace({ node, start, end, lower });
      return;
    }
    const walker = document.createTreeWalker(previewEl, NodeFilter.SHOW_TEXT, null);
    const segments = [];
    let cur;
    while ((cur = walker.nextNode())) {
      if (!cur.nodeValue || !cur.nodeValue.trim()) continue;
      if (Render().shouldSkipNode(cur)) continue;
      if (!range.intersectsNode(cur)) continue;
      const start = cur === range.startContainer ? range.startOffset : 0;
      const end = cur === range.endContainer ? range.endOffset : cur.nodeValue.length;
      if (end > start) segments.push({ node: cur, start, end });
    }
    for (let i = 0; i < segments.length; i++) {
      _wrapQueuedNodeInPlace({ node: segments[i].node, start: segments[i].start, end: segments[i].end, lower });
    }
  }

  function _ensureTagBanner() {
    if (_tagBannerEl) return _tagBannerEl;
    const t = Store().t;
    const esc = Store().esc;
    const banner = document.createElement('div');
    banner.id = 'de-gloss-tag-banner';
    banner.hidden = true;
    banner.innerHTML =
      '<img id="de-gloss-tag-banner-icon" src="../assets/icons/bookmark.svg" alt="" />' +
      '<span id="de-gloss-tag-banner-text"></span>' +
      '<span class="de-aug-banner-pills" id="de-aug-banner-pills">' +
        '<button type="button" class="de-aug-pill-btn active" data-aug-pill="all">' + esc(t('deAugPillAll', 'All')) + '</button>' +
        '<button type="button" class="de-aug-pill-btn" data-aug-pill="translation">' + esc(t('deAugLayerTranslationShort', 'Gloss')) + '</button>' +
        '<button type="button" class="de-aug-pill-btn" data-aug-pill="definition">' + esc(t('deAugLayerDefShort', 'Def')) + '</button>' +
        '<button type="button" class="de-aug-pill-btn" data-aug-pill="ipa">' + esc(t('deAugLayerIpa', 'IPA')) + '</button>' +
        '<button type="button" class="de-aug-pill-btn" data-aug-pill="grammar">' + esc(t('deAugLayerGrammarShort', 'Gram')) + '</button>' +
      '</span>' +
      '<span class="de-gloss-banner-actions" id="de-gloss-tag-batch-actions">' +
        '<button type="button" class="de-gloss-btn de-gloss-btn-sm" id="de-gloss-tag-fill-db">' +
          '<img src="../assets/icons/dictionary.svg" alt="" />' +
          '<span>' + esc(t('deGlossTagFillDb', 'Fill with DB')) + '</span>' +
        '</button>' +
        '<button type="button" class="de-gloss-btn de-gloss-btn-sm de-gloss-btn-accent" id="de-gloss-tag-fill-ai">' +
          '<img src="../assets/icons/sparkles.svg" alt="" />' +
          '<span>' + esc(t('deGlossTagFillAi', 'AI Autofill')) + '</span>' +
        '</button>' +
        '<button type="button" class="de-gloss-btn de-gloss-btn-sm de-gloss-btn-primary" id="de-gloss-tag-review">' +
          '<span>' + esc(t('deGlossTagReview', 'Review')) + '</span>' +
        '</button>' +
        '<button type="button" class="de-gloss-btn de-gloss-btn-sm" id="de-gloss-tag-clear">' +
          '<span>' + esc(t('deGlossTagClear', 'Clear')) + '</span>' +
        '</button>' +
      '</span>' +
      '<button type="button" class="de-gloss-btn de-gloss-btn-sm" id="de-gloss-tag-done">' + esc(t('deGlossTagModeDone', 'Done')) + '</button>';
    document.body.appendChild(banner);
    _tagBannerEl = banner;

    banner.querySelector('#de-gloss-tag-done').addEventListener('click', () => setInteractionMode('none'));
    banner.querySelector('#de-gloss-tag-clear').addEventListener('click', () => clearTaggedQueue());
    banner.querySelector('#de-aug-banner-pills').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-aug-pill]');
      if (!btn) return;
      const layer = btn.getAttribute('data-aug-pill');
      Store().setTagFilterLayer(layer);
      banner.querySelectorAll('[data-aug-pill]').forEach(b => b.classList.toggle('active', b === btn));
    });

    const openTagged = (autoAction) => {
      if (Store().getTaggedQueue().size === 0) {
        if (typeof global.showToast === 'function') {
          global.showToast(Store().t('deGlossTagQueueEmptyToast', 'Click at least one word to add it to the list first.'), true);
        }
        return;
      }
      if (global.DeAugmentModal && typeof global.DeAugmentModal.open === 'function') {
        const filterLayer = Store().getTagFilterLayer();
        const layers = filterLayer === 'all' ? null : [filterLayer];
        global.DeAugmentModal.open({ source: 'tagged', autoAction: autoAction || null, focusLayers: layers });
      }
    };
    banner.querySelector('#de-gloss-tag-fill-db').addEventListener('click', () => openTagged('dict'));
    banner.querySelector('#de-gloss-tag-fill-ai').addEventListener('click', () => openTagged('ai'));
    banner.querySelector('#de-gloss-tag-review').addEventListener('click', () => openTagged(null));
    return banner;
  }

  function updateTagBanner() {
    const banner = _ensureTagBanner();
    const mode = Store().getInteractionMode();
    if (mode === 'none') { banner.hidden = true; return; }
    banner.hidden = false;
    banner.classList.toggle('is-individual', mode === 'individual');

    const iconEl = banner.querySelector('#de-gloss-tag-banner-icon');
    const textEl = banner.querySelector('#de-gloss-tag-banner-text');
    const pillsEl = banner.querySelector('#de-aug-banner-pills');
    const batchActions = banner.querySelector('#de-gloss-tag-batch-actions');
    const fillDbBtn = banner.querySelector('#de-gloss-tag-fill-db');
    const fillAiBtn = banner.querySelector('#de-gloss-tag-fill-ai');
    const reviewBtn = banner.querySelector('#de-gloss-tag-review');
    const clearBtn = banner.querySelector('#de-gloss-tag-clear');
    const t = Store().t;

    if (mode === 'individual') {
      if (iconEl) iconEl.src = '../assets/icons/edit.svg';
      if (textEl) textEl.textContent = t('deGlossIndividualBanner', 'Individual Tags Edit: Click a word to edit, click an annotation to remove');
      if (pillsEl) pillsEl.hidden = true;
      if (batchActions) batchActions.hidden = true;
      return;
    }

    const count = Store().getTaggedQueue().size;
    if (iconEl) iconEl.src = '../assets/icons/bookmark.svg';
    if (textEl) {
      textEl.textContent = count > 0
        ? t('deGlossTagBatchBanner', 'Tag Mode: Click or select text ({n} tagged)').replace('{n}', String(count))
        : t('deGlossTagBatchEmpty', 'Tag Mode: Click words or drag-select phrases');
    }
    if (pillsEl) pillsEl.hidden = false;
    if (batchActions) batchActions.hidden = false;
    if (fillDbBtn) fillDbBtn.disabled = count === 0;
    if (fillAiBtn) {
      fillAiBtn.style.display = _aiEnabled() ? 'inline-flex' : 'none';
      fillAiBtn.disabled = count === 0;
    }
    if (reviewBtn) {
      reviewBtn.disabled = count === 0;
      const lbl = reviewBtn.querySelector('span');
      if (lbl) lbl.textContent = t('deGlossTagReview', 'Review') + (count > 0 ? ' (' + count + ')' : '');
    }
    if (clearBtn) clearBtn.disabled = count === 0;
  }

  function setInteractionMode(mode) {
    const allowed = ['none', 'batch', 'individual'];
    const next = allowed.includes(mode) ? mode : 'none';
    Store().setInteractionModeState(next);
    const previewEl = document.getElementById('preview-content');
    if (previewEl) {
      previewEl.classList.toggle('cmt-gloss-tag-mode', next === 'batch');
      previewEl.classList.toggle('cmt-gloss-individual-mode', next === 'individual');
    }
    const batchBtn = document.getElementById('de-gloss-tag-mode-btn');
    if (batchBtn) batchBtn.classList.toggle('active', next === 'batch');
    const indBtn = document.getElementById('de-gloss-individual-edit-btn');
    if (indBtn) indBtn.classList.toggle('active', next === 'individual');
    updateTagBanner();
    if (next === 'individual' && !Store().getConfig().enabled) {
      Store().getConfig().enabled = true;
      Store().persistConfigToEditor();
      if (global.DeAugmentPanel) global.DeAugmentPanel.syncControls();
      Store().schedulePreviewRender();
    }
    if (next !== 'individual') closePopover();
  }

  function getTaggedQueue() {
    return Array.from(Store().getTaggedQueue().values()).map(item => Object.assign({}, item));
  }

  function removeFromTaggedQueue(lower) {
    const key = String(lower || '').trim().toLowerCase();
    const q = Store().getTaggedQueue();
    if (!key || !q.has(key)) return;
    q.delete(key);
    _unwrapQueuedHighlights(null, key);
    if (Store().getInteractionMode() !== 'none') updateTagBanner();
  }

  function clearTaggedQueue() {
    const q = Store().getTaggedQueue();
    if (q.size === 0) return;
    q.clear();
    _unwrapQueuedHighlights(null, '');
    if (Store().getInteractionMode() !== 'none') updateTagBanner();
  }

  function toggleWordInQueue(rawWord, context) {
    const clean = String(rawWord || '').trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    const lower = clean.toLowerCase();
    const t = Store().t;
    if (!lower) {
      if (typeof global.showToast === 'function') {
        global.showToast(t('deGlossQuickTagEmptyToast', 'Place cursor on or select a word to tag.'), true);
      }
      return { ok: false, added: false };
    }
    const previewEl = document.getElementById('preview-content');
    const q = Store().getTaggedQueue();
    let added = false;
    if (q.has(lower)) {
      q.delete(lower);
      _unwrapQueuedHighlights(previewEl, lower);
      if (typeof global.showToast === 'function') {
        global.showToast(t('deGlossQuickTagRemovedToast', 'Removed "{w}" from tag list ({n} tagged).')
          .replace('{w}', clean).replace('{n}', String(q.size)));
      }
    } else {
      q.set(lower, { word: clean, lower, count: 1, context: String(context || '').trim().slice(0, 220) });
      added = true;
      if (Store().getInteractionMode() === 'none') setInteractionMode('batch');
      if (previewEl) reapplyQueuedHighlights(previewEl);
      if (typeof global.showToast === 'function') {
        global.showToast(t('deGlossQuickTagAddedToast', 'Added "{w}" to tag list ({n} tagged).')
          .replace('{w}', clean).replace('{n}', String(q.size)));
      }
    }
    updateTagBanner();
    return { ok: true, added, word: clean, lower, count: q.size };
  }

  function _toggleQueuedWordInPlace(tok) {
    if (!tok || !tok.lower) return;
    const previewEl = document.getElementById('preview-content');
    const q = Store().getTaggedQueue();
    if (q.has(tok.lower)) {
      q.delete(tok.lower);
      _unwrapQueuedHighlights(previewEl, tok.lower);
    } else {
      const context = (tok.node && tok.node.nodeValue) ? tok.node.nodeValue.trim().slice(0, 220) : '';
      q.set(tok.lower, { word: tok.word, lower: tok.lower, count: 1, context });
      _wrapQueuedNodeInPlace(tok);
    }
    updateTagBanner();
  }

  function _toggleQueuedSelectionInPlace(sel, previewEl) {
    if (!sel || sel.isCollapsed || !sel.rangeCount || !previewEl) return false;
    const range = sel.getRangeAt(0);
    if (!previewEl.contains(range.commonAncestorContainer)) return false;
    const raw = sel.toString().replace(/\s+/g, ' ').trim();
    const clean = raw.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').trim();
    if (!clean) return false;
    const lower = clean.toLowerCase();
    const anc = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
      ? range.commonAncestorContainer
      : range.commonAncestorContainer.parentElement;
    if (anc && anc.closest && anc.closest('.cmt-gloss-ruby, .cmt-gloss-word, .de-fn-gloss-ref')) return true;
    const q = Store().getTaggedQueue();
    if (q.has(lower)) {
      q.delete(lower);
      _unwrapQueuedHighlights(previewEl, lower);
    } else {
      const ctx = anc ? (anc.textContent || '') : raw;
      q.set(lower, { word: clean, lower, count: 1, context: ctx.replace(/\s+/g, ' ').trim().slice(0, 220) });
      _wrapRangeInQueuedSpans(range, lower, previewEl);
    }
    try { sel.removeAllRanges(); } catch (_) {}
    updateTagBanner();
    return true;
  }

  function _removeAnnotationInPlace(el, word) {
    if (!el || !word) return;
    const cfg = Store().getConfig();
    if (!cfg.hiddenWords.includes(word)) cfg.hiddenWords.push(word);
    Db().invalidateIndex();
    const unwrapOne = (target) => {
      if (!target || !target.parentNode) return;
      if (target.classList.contains('cmt-gloss-ruby')) {
        const rb = target.querySelector('rb, .cmt-gloss-rb');
        target.parentNode.replaceChild(document.createTextNode(rb ? rb.textContent : ''), target);
      } else if (target.classList.contains('cmt-gloss-word')) {
        const next = target.nextSibling;
        if (next && next.nodeType === Node.ELEMENT_NODE && next.classList.contains('de-fn-gloss-ref') &&
            String(next.getAttribute('data-gloss-word') || '').toLowerCase() === word) next.remove();
        target.parentNode.replaceChild(document.createTextNode(target.textContent || ''), target);
      } else if (target.classList.contains('de-fn-gloss-ref') || target.classList.contains('cmt-aug-margin-note')) {
        target.remove();
      }
    };
    unwrapOne(el);
    Store().persistConfigToEditor();
    if (global.DeAugmentPanel) global.DeAugmentPanel.syncControls();
    Store().schedulePreviewRender();
    if (typeof global.showToast === 'function') {
      global.showToast(Store().t('deGlossTagRemovedToast', 'Removed annotation for "{w}".').replace('{w}', word));
    }
  }

  function _ensurePopover() {
    if (_popoverEl) return _popoverEl;
    const t = Store().t;
    const esc = Store().esc;
    const pop = document.createElement('div');
    pop.id = 'de-gloss-popover';
    pop.className = 'de-aug-popover';
    pop.hidden = true;
    pop.innerHTML =
      '<div class="de-gloss-pop-word">' +
        '<span id="de-gloss-pop-title"></span>' +
        '<button type="button" class="de-gloss-close-btn" id="de-gloss-pop-close" aria-label="Close"><img src="../assets/icons/close.svg" alt="" /></button>' +
      '</div>' +
      '<div class="de-gloss-pop-status" id="de-gloss-pop-status"></div>' +
      '<div class="de-aug-pop-fields">' +
        '<label class="de-aug-pop-field"><span>' + esc(t('deAugLayerTranslation', 'Translation')) + '</span><input type="text" class="de-gloss-input" id="de-aug-pop-translation" /></label>' +
        '<label class="de-aug-pop-field"><span>' + esc(t('deAugLayerDefinition', 'Definition')) + '</span><input type="text" class="de-gloss-input" id="de-aug-pop-definition" /></label>' +
        '<label class="de-aug-pop-field"><span>' + esc(t('deAugLayerIpa', 'IPA')) + '</span><input type="text" class="de-gloss-input" id="de-aug-pop-ipa" placeholder="/.../" /></label>' +
        '<label class="de-aug-pop-field"><span>' + esc(t('deAugLayerGrammar', 'Grammar')) + '</span><input type="text" class="de-gloss-input" id="de-aug-pop-grammar" placeholder="n., v. irr., ..." /></label>' +
      '</div>' +
      '<label class="de-gloss-pop-save-db" id="de-gloss-pop-save-db-wrap" style="display:none">' +
        '<input type="checkbox" id="de-gloss-pop-save-db" checked />' +
        '<span>' + esc(t('deGlossSaveToDbCheckbox', 'Also save to wordbank')) + '</span>' +
      '</label>' +
      '<div class="de-gloss-row">' +
        '<button type="button" class="de-gloss-btn de-gloss-btn-sm de-gloss-btn-danger" id="de-gloss-pop-hide">' + esc(t('deGlossHideWord', 'Hide')) + '</button>' +
        '<button type="button" class="de-gloss-btn de-gloss-btn-sm" id="de-gloss-pop-reset" style="display:none">' + esc(t('deGlossResetWord', 'Reset')) + '</button>' +
        '<button type="button" class="de-gloss-btn de-gloss-btn-sm de-gloss-btn-primary" id="de-gloss-pop-save">' + esc(t('deGlossSaveWord', 'Apply')) + '</button>' +
      '</div>';
    document.body.appendChild(pop);
    _popoverEl = pop;
    pop.querySelector('#de-gloss-pop-close').addEventListener('click', closePopover);
    document.addEventListener('pointerdown', (e) => {
      if (!pop.hidden && !pop.contains(e.target) && !(e.target.closest && e.target.closest('.cmt-gloss-ruby, .cmt-gloss-word'))) {
        closePopover();
      }
    });
    return pop;
  }

  function openPopoverForWord(word, displayWord, rect, isNew) {
    const lower = String(word || '').trim().toLowerCase();
    if (!lower) return;
    const cfg = Store().getConfig();
    const pop = _ensurePopover();
    pop.querySelector('#de-gloss-pop-title').textContent = displayWord || lower;

    const item = cfg.items[lower] || {};
    const dbHit = Db().lookupItemInActiveDb(lower);
    const dbVals = (dbHit && dbHit.values) || {};

    const inputs = {
      translation: pop.querySelector('#de-aug-pop-translation'),
      definition: pop.querySelector('#de-aug-pop-definition'),
      ipa: pop.querySelector('#de-aug-pop-ipa'),
      grammar: pop.querySelector('#de-aug-pop-grammar')
    };
    Store().LAYER_KEYS.forEach(k => {
      inputs[k].value = item[k] || dbVals[k] || '';
    });

    const resetBtn = pop.querySelector('#de-gloss-pop-reset');
    const hideBtn = pop.querySelector('#de-gloss-pop-hide');
    const saveDbWrap = pop.querySelector('#de-gloss-pop-save-db-wrap');
    const statusEl = pop.querySelector('#de-gloss-pop-status');
    resetBtn.style.display = cfg.items[lower] ? 'inline-flex' : 'none';
    hideBtn.style.display = isNew ? 'none' : 'inline-flex';
    saveDbWrap.style.display = Db().getActiveWordbankUrn() ? 'inline-flex' : 'none';
    statusEl.textContent = isNew ? Store().t('deGlossSearchingOtherDbs', 'Searching databases…') : '';

    const r = rect || { left: window.innerWidth / 2 - 140, bottom: window.innerHeight / 2 };
    pop.style.left = Math.max(12, Math.min(window.innerWidth - 312, r.left)) + 'px';
    pop.style.top = Math.max(12, Math.min(window.innerHeight - 280, r.bottom + 6)) + 'px';
    pop.hidden = false;

    if (isNew) {
      Db().searchAllDatabasesForItem(lower, displayWord).then(res => {
        if (pop.hidden) return;
        Store().LAYER_KEYS.forEach(k => {
          if (!inputs[k].value.trim() && res.values[k]) inputs[k].value = res.values[k];
        });
        statusEl.textContent = res.sources && res.sources.length ? ('Loaded from: ' + res.sources.join(', ')) : '';
      }).catch(() => {});
    }

    pop.querySelector('#de-gloss-pop-save').onclick = async () => {
      const next = { display: displayWord || lower };
      let hasAny = false;
      Store().LAYER_KEYS.forEach(k => {
        const v = inputs[k].value.trim();
        if (v) { next[k] = v; hasAny = true; }
      });
      if (hasAny) {
        cfg.items[lower] = next;
        cfg.hiddenWords = cfg.hiddenWords.filter(w => w !== lower);
      } else {
        delete cfg.items[lower];
      }

      const saveDbChk = pop.querySelector('#de-gloss-pop-save-db');
      if (hasAny && saveDbChk && saveDbChk.checked && Db().getActiveWordbankUrn()) {
        const entries = Db().getLoadedEntries();
        const transField = cfg.layers.translation.field || 'french';
        const hit = Db().lookupItemInActiveDb(lower);
        const rec = hit ? hit.entry : {
          id: 'wb_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7),
          word: displayWord || lower
        };
        if (next.translation) rec[transField] = next.translation;
        if (next.definition) rec.definition = next.definition;
        if (next.ipa) rec.ipa = next.ipa;
        if (next.grammar) rec.partOfSpeech = next.grammar;
        if (!hit) entries.push(rec);
        await Db().saveWordbankEntries(Db().getActiveWordbankUrn(), entries);
      }

      Db().invalidateIndex();
      Store().persistConfigToEditor();
      if (global.DeAugmentPanel) global.DeAugmentPanel.syncControls();
      closePopover();
      Store().schedulePreviewRender();
    };

    hideBtn.onclick = () => {
      if (!cfg.hiddenWords.includes(lower)) cfg.hiddenWords.push(lower);
      Db().invalidateIndex();
      Store().persistConfigToEditor();
      if (global.DeAugmentPanel) global.DeAugmentPanel.syncControls();
      closePopover();
      Store().schedulePreviewRender();
    };

    resetBtn.onclick = () => {
      delete cfg.items[lower];
      Db().invalidateIndex();
      Store().persistConfigToEditor();
      if (global.DeAugmentPanel) global.DeAugmentPanel.syncControls();
      closePopover();
      Store().schedulePreviewRender();
    };

    setTimeout(() => inputs.translation.focus(), 15);
  }

  function closePopover() {
    if (_popoverEl) _popoverEl.hidden = true;
  }

  function bindPreviewEvents() {
    const previewEl = document.getElementById('preview-content');
    if (!previewEl || previewEl.dataset.deAugBound === '1') return;
    previewEl.dataset.deAugBound = '1';

    previewEl.addEventListener('click', (e) => {
      const mode = Store().getInteractionMode();
      const queuedEl = e.target && e.target.closest ? e.target.closest('.cmt-gloss-queued') : null;
      const annEl = e.target && e.target.closest ? e.target.closest('.cmt-gloss-ruby, .cmt-gloss-word, .de-fn-gloss-ref') : null;

      if (mode === 'batch') {
        const sel = window.getSelection ? window.getSelection() : null;
        if (sel && !sel.isCollapsed && _toggleQueuedSelectionInPlace(sel, previewEl)) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        if (annEl) return; // Ignore already-annotated words in Batch Tag Mode
        if (queuedEl) {
          removeFromTaggedQueue(String(queuedEl.getAttribute('data-gloss-queued') || '').trim().toLowerCase());
          return;
        }
        const tok = _getClickedWordAtPoint(e.clientX, e.clientY, previewEl);
        if (tok) _toggleQueuedWordInPlace(tok);
        return;
      }

      if (mode === 'individual') {
        e.preventDefault();
        e.stopPropagation();
        if (annEl) {
          const w = String(annEl.getAttribute('data-gloss-word') || '').trim().toLowerCase();
          _removeAnnotationInPlace(annEl, w);
          return;
        }
        const tok = _getClickedWordAtPoint(e.clientX, e.clientY, previewEl);
        if (tok) openPopoverForWord(tok.lower, tok.word, tok.rect, true);
        return;
      }

      if (!Store().getConfig().enabled || !annEl) return;
      e.preventDefault();
      e.stopPropagation();
      const w = String(annEl.getAttribute('data-gloss-word') || '').trim().toLowerCase();
      openPopoverForWord(w, w, annEl.getBoundingClientRect(), false);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && Store().getInteractionMode() !== 'none' && (!_popoverEl || _popoverEl.hidden)) {
        setInteractionMode('none');
      }
    });
  }

  global.DeAugmentTag = {
    setInteractionMode,
    setTagMode: (on) => setInteractionMode(on ? 'batch' : 'none'),
    toggleTagMode: () => setInteractionMode(Store().getInteractionMode() === 'batch' ? 'none' : 'batch'),
    setIndividualEditMode: (on) => setInteractionMode(on ? 'individual' : 'none'),
    toggleIndividualEditMode: () => setInteractionMode(Store().getInteractionMode() === 'individual' ? 'none' : 'individual'),
    getTaggedQueue,
    removeFromTaggedQueue,
    clearTaggedQueue,
    toggleWordInQueue,
    reapplyQueuedHighlights,
    getWordAtPoint: (x, y) => _getClickedWordAtPoint(x, y, document.getElementById('preview-content')),
    openPopoverForWord,
    closePopover,
    updateTagBanner,
    bindPreviewEvents
  };
})(typeof window !== 'undefined' ? window : this);
