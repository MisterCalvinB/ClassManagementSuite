/**
 * js/document-editor/de-word-gloss.js
 * Interlinear word translations (<ruby>/<rt> glosses) for Document Editor.
 * - Non-destructive preview & export overlay driven by embedded document metadata
 * - Linked Manage Database wordbanks via LinksService (cmt:wordbank:*)
 * - Live 60fps CSS variable typography controls (font, size, offset, weight, italic, decoration, color, opacity)
 * - Occurrence modes: first-doc, first-para, all
 * - Inline click-to-edit popover for overrides & hiding words
 * - Gated behind DevFeatures key 'documentWordGloss'
 */
(function (global) {
  'use strict';

  const DEV_KEY = 'documentWordGloss';
  const MD_META_REGEX = /\n?<!--\s*cmt-gloss:\s*(\{[\s\S]*?\})\s*-->\s*/gi;
  const HTML_META_REGEX = /\n?<script\b[^>]*data-cmt-gloss="true"[^>]*>([\s\S]*?)<\/script>\s*/gi;

  const SKIP_TAGS = new Set([
    'CODE', 'PRE', 'SCRIPT', 'STYLE', 'RUBY', 'RT', 'RB', 'RP',
    'INPUT', 'TEXTAREA', 'SELECT', 'BUTTON', 'SVG', 'NOSCRIPT', 'OPTION',
    'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'A'
  ]);
  const BLOCK_TAGS = new Set(['P', 'LI', 'TD', 'TH', 'BLOCKQUOTE', 'DIV', 'SECTION', 'ARTICLE']);

  const STYLE_PRESETS = {
    subtle: {
      fontFamily: 'inherit',
      fontSizeEm: 0.60,
      lineHeight: 2.0,
      offsetEm: 0.08,
      fontWeight: 'normal',
      fontStyle: 'normal',
      decoration: 'none',
      color: '#555555',
      opacity: 0.85
    },
    study: {
      fontFamily: 'Lexend',
      fontSizeEm: 0.68,
      lineHeight: 2.2,
      offsetEm: 0.12,
      fontWeight: '600',
      fontStyle: 'normal',
      decoration: 'dotted',
      color: '#2c5282',
      opacity: 0.95
    },
    contrast: {
      fontFamily: 'sans-serif',
      fontSizeEm: 0.72,
      lineHeight: 2.3,
      offsetEm: 0.12,
      fontWeight: 'bold',
      fontStyle: 'normal',
      decoration: 'none',
      color: '#111111',
      opacity: 1.0
    }
  };

  function _cloneDefaultConfig() {
    return {
      enabled: false,
      wordbankUrn: '',
      sourceField: 'word',
      targetField: 'french',
      occurrenceMode: 'first-doc',
      displayMode: 'interlinear',
      style: Object.assign({ preset: 'subtle' }, STYLE_PRESETS.subtle),
      hiddenWords: [],
      overrides: {}
    };
  }

  let _config = _cloneDefaultConfig();
  let _linkedWordbanks = []; // [{ urn, fileName, relPath, label }]
  let _availableWordbanks = []; // [{ urn, fileName, relPath, label }]
  let _loadedEntries = []; // normalized wordbank entries
  let _loadedUrn = '';
  let _loadedRawVarName = 'customVocabBank';
  let _otherDbCache = new Map(); // urn -> normalized entries array for cross-DB Tag Mode lookup
  let _indexCache = null; // { single: Map, multi: Array<{tokens, canonical, translation, entry}>, maxLen }
  let _panelWired = false;
  let _popoverEl = null;
  let _interactionMode = 'none'; // 'none' | 'batch' | 'individual'
  let _taggedQueue = new Map(); // lower -> { word, lower, count, context }
  let _tagBannerEl = null;
  let _renderRaf = 0;

  function _t(key, fallback) {
    try {
      if (global.i18n && typeof global.i18n.t === 'function') {
        const v = global.i18n.t(key);
        if (v && v !== key) return v;
      }
      if (typeof global.t === 'function') {
        const v2 = global.t(key);
        if (v2 && v2 !== key) return v2;
      }
    } catch (_) {}
    return fallback !== undefined ? fallback : key;
  }

  function _esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function _clamp(val, min, max, fallback) {
    const n = parseFloat(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function _isFeatureEnabled() {
    if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function') {
      return global.DevFeatures.isEnabled(DEV_KEY);
    }
    return false;
  }

  function _normalizeConfig(raw) {
    const base = _cloneDefaultConfig();
    if (!raw || typeof raw !== 'object') return base;
    base.enabled = Boolean(raw.enabled);
    base.wordbankUrn = typeof raw.wordbankUrn === 'string' ? raw.wordbankUrn.trim() : '';
    const allowedFields = ['word', 'english', 'french', 'german', 'italian', 'definition'];
    if (allowedFields.includes(raw.sourceField)) base.sourceField = raw.sourceField;
    if (allowedFields.includes(raw.targetField)) base.targetField = raw.targetField;
    if (['first-doc', 'first-para', 'all'].includes(raw.occurrenceMode)) {
      base.occurrenceMode = raw.occurrenceMode;
    }
    if (raw.displayMode === 'footnotes' || raw.displayMode === 'interlinear') {
      base.displayMode = raw.displayMode;
    }
    if (raw.style && typeof raw.style === 'object') {
      const s = raw.style;
      base.style.preset = ['subtle', 'study', 'contrast', 'custom'].includes(s.preset) ? s.preset : 'custom';
      base.style.fontFamily = typeof s.fontFamily === 'string' && s.fontFamily ? s.fontFamily : 'inherit';
      base.style.fontSizeEm = _clamp(s.fontSizeEm, 0.45, 0.95, 0.60);
      base.style.lineHeight = _clamp(s.lineHeight, 1.4, 2.8, 2.0);
      base.style.offsetEm = _clamp(s.offsetEm, 0, 0.5, 0.08);
      base.style.fontWeight = ['normal', '600', 'bold'].includes(String(s.fontWeight)) ? String(s.fontWeight) : 'normal';
      base.style.fontStyle = s.fontStyle === 'italic' ? 'italic' : 'normal';
      base.style.decoration = ['none', 'underline', 'dotted', 'line-through'].includes(s.decoration) ? s.decoration : 'none';
      base.style.color = (typeof s.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(s.color.trim())) ? s.color.trim() : '#555555';
      base.style.opacity = _clamp(s.opacity, 0.25, 1.0, 0.85);
    }
    if (Array.isArray(raw.hiddenWords)) {
      base.hiddenWords = Array.from(new Set(raw.hiddenWords.map(w => String(w || '').trim().toLowerCase()).filter(Boolean)));
    }
    if (raw.overrides && typeof raw.overrides === 'object' && !Array.isArray(raw.overrides)) {
      Object.keys(raw.overrides).forEach(k => {
        const key = String(k || '').trim().toLowerCase();
        const val = String(raw.overrides[k] || '').trim();
        if (key && val) base.overrides[key] = val;
      });
    }
    return base;
  }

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

  // ── Document metadata serialization (non-destructive) ──────────────
  function parseConfigFromText(text) {
    const src = String(text || '');
    let found = null;
    MD_META_REGEX.lastIndex = 0;
    let m = MD_META_REGEX.exec(src);
    if (m && m[1]) {
      try { found = JSON.parse(m[1]); } catch (_) {}
    }
    if (!found) {
      HTML_META_REGEX.lastIndex = 0;
      m = HTML_META_REGEX.exec(src);
      if (m && m[1]) {
        try { found = JSON.parse(m[1]); } catch (_) {}
      }
    }
    return found ? _normalizeConfig(found) : _cloneDefaultConfig();
  }

  function stripMetaFromText(text) {
    return String(text || '')
      .replace(MD_META_REGEX, '')
      .replace(HTML_META_REGEX, '');
  }

  function serializeMetaForDocType(cfg, docType) {
    const clean = _normalizeConfig(cfg);
    const isDefaultOff = !clean.enabled && !clean.wordbankUrn && clean.hiddenWords.length === 0 && Object.keys(clean.overrides).length === 0;
    if (isDefaultOff) return '';
    const json = JSON.stringify(clean);
    if (String(docType || '').toLowerCase() === 'html') {
      return '\n<script type="application/json" data-cmt-gloss="true">' + json.replace(/<\/script>/gi, '<\\/script>') + '</script>\n';
    }
    return '\n<!-- cmt-gloss: ' + json.replace(/-->/g, '--\\u003e') + ' -->\n';
  }

  function applyConfigToEditorText(text, docType) {
    const stripped = stripMetaFromText(text).replace(/\s+$/, '');
    const meta = serializeMetaForDocType(_config, docType);
    return meta ? (stripped + '\n' + meta) : stripped;
  }

  function loadFromDocument(rawText) {
    _config = parseConfigFromText(rawText);
    _indexCache = null;
    refreshLinkedWordbanks().then(() => {
      syncPanelControls();
      if (_config.enabled && _isFeatureEnabled()) {
        _schedulePreviewRender();
      }
    }).catch(() => {});
    syncPanelControls();
  }

  function _persistConfigToEditor() {
    try {
      if (global.mdEditor && typeof global.mdEditor.getValue === 'function' && typeof global.mdEditor.setValue === 'function') {
        const cur = global.mdEditor.getValue();
        const docType = typeof global.currentDocType === 'string' ? global.currentDocType : 'md';
        const next = applyConfigToEditorText(cur, docType);
        if (next !== cur) {
          const pos = global.mdEditor.getPosition ? global.mdEditor.getPosition() : null;
          const model = global.mdEditor.getModel ? global.mdEditor.getModel() : null;
          if (model && global.mdEditor.executeEdits) {
            global.mdEditor.executeEdits('de-word-gloss-meta', [{
              range: model.getFullModelRange(),
              text: next,
              forceMoveMarkers: false
            }]);
          } else {
            global.mdEditor.setValue(next);
          }
          if (pos && global.mdEditor.setPosition) {
            try { global.mdEditor.setPosition(pos); } catch (_) {}
          }
        }
      }
      if (typeof global.docModified !== 'undefined') global.docModified = true;
      if (typeof global.updateDocIndicator === 'function') global.updateDocIndicator();
    } catch (_) {}
  }

  // ── Wordbank loading & LinksService integration ────────────────────
  function _getDocUrn() {
    return typeof global.getDeActiveDocUrn === 'function' ? global.getDeActiveDocUrn() : null;
  }

  function _fileNameFromUrn(urn) {
    const raw = String(urn || '');
    const parts = raw.split(':');
    const id = parts.length >= 3 ? parts.slice(2).join(':') : raw;
    return id.replace(/^customWordbanks\//i, '').replace(/\\/g, '/').trim();
  }

  function _parseWordbankPayload(rawText) {
    let source = String(rawText || '').replace(/^\uFEFF/, '').trim();
    if (!source) return { entries: [], varName: 'customVocabBank' };

    // Detect assigned variable name if present
    let varName = 'customVocabBank';
    const varMatch = source.match(/(?:window\.(\w+)|window\[['"](\w+)['"]\]|(?:const|let|var)\s+(\w+))\s*=/);
    if (varMatch) {
      varName = varMatch[1] || varMatch[2] || varMatch[3] || 'customVocabBank';
    }

    // Strip leading line/block comments
    let cm;
    while ((cm = /^\s*(?:\/\/[^\n]*|\/\*[\s\S]*?\*\/)/.exec(source))) {
      source = source.slice(cm[0].length);
    }

    // Direct JSON object/array
    if (source.startsWith('{')) {
      try {
        const parsed = JSON.parse(source);
        const list = Array.isArray(parsed.entries) ? parsed.entries
          : (Array.isArray(parsed.words) ? parsed.words
            : (Array.isArray(parsed.data) ? parsed.data : []));
        if (list.length) return { entries: list, varName };
      } catch (_) {}
    }

    // Extract outermost array literal (same proven strategy as dictionary-worker.js)
    const start = source.indexOf('[');
    const end = source.lastIndexOf(']');
    if (start >= 0 && end > start) {
      const slice = source.slice(start, end + 1);
      try {
        const parsed = JSON.parse(slice);
        if (Array.isArray(parsed)) return { entries: parsed, varName };
      } catch (_) {}
      try {
        const fn = new Function('"use strict"; return (' + slice + ');');
        const arr = fn();
        if (Array.isArray(arr)) return { entries: arr, varName };
      } catch (_) {}
    }

    return { entries: [], varName };
  }

  function _foldWord(str) {
    return String(str || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  }

  async function _readWordbankFile(target, relPath) {
    let rawText = '';
    const t = target || 'customWordbanks';
    try {
      if (global.Desktop && typeof global.Desktop.readByPath === 'function') {
        const r = await global.Desktop.readByPath(t, relPath);
        rawText = typeof r === 'string' ? r : (r && typeof r.content === 'string' ? r.content : '');
      }
      if (!rawText && global.Desktop && typeof global.Desktop.readText === 'function') {
        const r = await global.Desktop.readText(t, relPath);
        rawText = typeof r === 'string' ? r : (r && typeof r.content === 'string' ? r.content : '');
      }
    } catch (_) {}
    return rawText;
  }

  async function listAvailableWordbanks() {
    const out = [];
    const seen = new Set();
    const pushFiles = (res, target, prefixSubdir) => {
      const files = Array.isArray(res) ? res : (res && Array.isArray(res.files) ? res.files : []);
      files.forEach(f => {
        const rawRel = typeof f === 'string' ? f : (f && (f.relativePath || f.fileName || f.name));
        if (!rawRel || !/\.(js|json)$/i.test(rawRel)) return;
        let clean = String(rawRel).replace(/\\/g, '/').replace(/^\/+/, '');
        if (prefixSubdir && !clean.startsWith(prefixSubdir + '/')) {
          clean = prefixSubdir + '/' + clean;
        }
        const urn = target === 'data'
          ? ('cmt:wordbank:data/' + clean)
          : ('cmt:wordbank:' + clean);
        if (seen.has(urn)) return;
        seen.add(urn);
        out.push({
          urn,
          target,
          fileName: clean.split('/').pop(),
          relPath: clean,
          label: clean.split('/').pop().replace(/\.(js|json)$/i, '') + (target === 'data' ? ' (built-in)' : '')
        });
      });
    };

    try {
      if (global.Desktop && typeof global.Desktop.listFiles === 'function') {
        const userRes = await global.Desktop.listFiles('customWordbanks', { recursive: true });
        pushFiles(userRes, 'customWordbanks', '');
        try {
          const dataRes = await global.Desktop.listFiles('data', { subdir: 'wordbanks', recursive: true });
          pushFiles(dataRes, 'data', 'wordbanks');
        } catch (_) {}
      }
    } catch (_) {}
    _availableWordbanks = out;
    return out;
  }

  async function refreshLinkedWordbanks() {
    const linked = [];
    const docUrn = _getDocUrn();
    if (docUrn && global.LinksService && typeof global.LinksService.getLinksFor === 'function') {
      try {
        const links = await global.LinksService.getLinksFor(docUrn);
        links.forEach(l => {
          if (!l || !l.otherUrn) return;
          const u = String(l.otherUrn);
          if (u.startsWith('cmt:wordbank:') || u.startsWith('cmt:wordbanks:')) {
            const rel = _fileNameFromUrn(u);
            linked.push({
              urn: u.startsWith('cmt:wordbanks:') ? ('cmt:wordbank:' + rel) : u,
              fileName: rel.split('/').pop(),
              relPath: rel,
              label: (l.meta && l.meta.label) || rel.replace(/\.(js|json)$/i, '')
            });
          }
        });
      } catch (_) {}
    }
    _linkedWordbanks = linked;
    await listAvailableWordbanks();

    const targetUrn = getActiveWordbankUrn();
    if (targetUrn && targetUrn !== _loadedUrn) {
      await loadWordbankEntries(targetUrn, true);
    }
    return _linkedWordbanks;
  }

  function getActiveWordbankUrn() {
    if (_config.wordbankUrn) return _config.wordbankUrn;
    if (_linkedWordbanks.length > 0) return _linkedWordbanks[0].urn;
    return '';
  }

  async function loadWordbankEntries(urn, force) {
    const targetUrn = urn || getActiveWordbankUrn();
    if (!targetUrn) {
      _loadedEntries = [];
      _loadedUrn = '';
      _indexCache = null;
      return [];
    }
    if (!force && targetUrn === _loadedUrn && _loadedEntries.length > 0) {
      return _loadedEntries;
    }

    let relPath = _fileNameFromUrn(targetUrn);
    let target = 'customWordbanks';
    if (relPath.startsWith('data/')) {
      target = 'data';
      relPath = relPath.slice('data/'.length);
    }
    const rawText = await _readWordbankFile(target, relPath);

    const parsed = _parseWordbankPayload(rawText);
    _loadedRawVarName = parsed.varName || 'customVocabBank';
    let entries = Array.isArray(parsed.entries) ? parsed.entries : [];
    if (global.WordbankSchema && typeof global.WordbankSchema.normalizeWordbankArray === 'function') {
      entries = global.WordbankSchema.normalizeWordbankArray(entries, { inPlace: false });
    }
    _loadedEntries = entries;
    _loadedUrn = targetUrn;
    _indexCache = null;
    return _loadedEntries;
  }

  async function saveWordbankEntries(urn, entries) {
    const targetUrn = urn || getActiveWordbankUrn();
    if (!targetUrn) return { ok: false, error: 'No wordbank selected' };
    const relPath = _fileNameFromUrn(targetUrn);
    const outEntries = (global.WordbankSchema && typeof global.WordbankSchema.compactWordbankRecord === 'function')
      ? entries.map(e => global.WordbankSchema.compactWordbankRecord(e))
      : entries;
    const isJson = /\.json$/i.test(relPath);
    const payload = isJson
      ? JSON.stringify(outEntries, null, 2)
      : ('window.' + (_loadedRawVarName || 'customVocabBank') + ' = ' + JSON.stringify(outEntries, null, 2) + ';\n');

    try {
      if (global.Desktop && typeof global.Desktop.saveText === 'function') {
        await global.Desktop.saveText('customWordbanks', relPath, payload);
      } else {
        return { ok: false, error: 'File saving requires Electron desktop app' };
      }
      _loadedEntries = entries.slice();
      _loadedUrn = targetUrn;
      _indexCache = null;
      return { ok: true, urn: targetUrn, relPath };
    } catch (err) {
      return { ok: false, error: String(err && err.message || err) };
    }
  }

  async function linkWordbankToCurrentDoc(urn) {
    const docUrn = _getDocUrn();
    if (docUrn && urn && global.LinksService && typeof global.LinksService.addLink === 'function') {
      try {
        await global.LinksService.addLink(docUrn, urn, { kind: 'wordbank' });
      } catch (_) {}
    }
    _config.wordbankUrn = urn || '';
    _persistConfigToEditor();
    await refreshLinkedWordbanks();
    await loadWordbankEntries(urn, true);
    syncPanelControls();
    if (typeof global.updateDeDocLinksBadge === 'function') {
      try { global.updateDeDocLinksBadge(); } catch (_) {}
    }
    _schedulePreviewRender();
  }

  // ── Index builder & text matching ──────────────────────────────────
  function _fieldValue(entry, field) {
    if (!entry || !field) return '';
    const v = entry[field];
    if (v == null) return '';
    if (Array.isArray(v)) return v.filter(Boolean).map(String).join(', ').trim();
    return String(v).trim();
  }

  function _tokenize(str) {
    const tokens = [];
    const re = /[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu;
    let m;
    while ((m = re.exec(str)) !== null) {
      tokens.push({ word: m[0], lower: m[0].toLowerCase(), start: m.index, end: m.index + m[0].length });
    }
    return tokens;
  }

  function _buildIndex() {
    if (_indexCache) return _indexCache;
    const single = new Map();
    const multi = [];
    const hiddenSet = new Set(_config.hiddenWords);
    const srcField = _config.sourceField || 'word';
    const tgtField = _config.targetField || 'french';

    // Manual overrides always take precedence
    Object.keys(_config.overrides).forEach(k => {
      if (hiddenSet.has(k)) return;
      const trans = _config.overrides[k];
      if (!trans) return;
      const toks = _tokenize(k);
      if (toks.length === 1) {
        single.set(k, { canonical: k, translation: trans, overridden: true });
      } else if (toks.length > 1) {
        multi.push({ tokens: toks.map(t => t.lower), canonical: k, translation: trans, overridden: true });
      }
    });

    for (let i = 0; i < _loadedEntries.length; i++) {
      const entry = _loadedEntries[i];
      if (!entry || typeof entry !== 'object') continue;
      const primary = _fieldValue(entry, srcField) || _fieldValue(entry, 'word');
      const trans = _fieldValue(entry, tgtField);
      if (!primary || !trans) continue;

      const canonical = primary.toLowerCase();
      if (hiddenSet.has(canonical)) continue;

      const candidates = [primary];
      if (Array.isArray(entry.otherForms)) {
        entry.otherForms.forEach(f => {
          const s = String(f || '').trim();
          if (s) candidates.push(s);
        });
      }

      candidates.forEach(cand => {
        const lower = cand.toLowerCase();
        if (hiddenSet.has(lower)) return;
        const toks = _tokenize(cand);
        if (toks.length === 1) {
          if (!single.has(lower)) {
            single.set(lower, { canonical, translation: trans, overridden: false });
          }
        } else if (toks.length > 1) {
          multi.push({ tokens: toks.map(t => t.lower), canonical, translation: trans, overridden: false });
        }
      });
    }

    multi.sort((a, b) => b.tokens.length - a.tokens.length);
    const maxLen = multi.length ? multi[0].tokens.length : 1;
    _indexCache = { single, multi, maxLen };
    return _indexCache;
  }

  // ── CSS Variable Application (60fps, zero DOM rebuild) ─────────────
  function applyStyleVars(rootEl) {
    if (!rootEl) return;
    const s = _config.style;
    rootEl.style.setProperty('--cmt-gloss-font', _cssFontFamily(s.fontFamily));
    rootEl.style.setProperty('--cmt-gloss-size', s.fontSizeEm + 'em');
    rootEl.style.setProperty('--cmt-gloss-lh', String(s.lineHeight));
    rootEl.style.setProperty('--cmt-gloss-offset', s.offsetEm + 'em');
    rootEl.style.setProperty('--cmt-gloss-weight', s.fontWeight);
    rootEl.style.setProperty('--cmt-gloss-style', s.fontStyle);
    rootEl.style.setProperty('--cmt-gloss-decor', _cssDecoration(s.decoration));
    rootEl.style.setProperty('--cmt-gloss-color', s.color);
    rootEl.style.setProperty('--cmt-gloss-opacity', String(s.opacity));
  }

  function applyLiveStyleVarsAll() {
    const pc = document.getElementById('preview-content');
    const fpc = document.getElementById('full-preview-content');
    if (pc) applyStyleVars(pc);
    if (fpc) applyStyleVars(fpc);
  }

  function buildExportCss(cfg) {
    const c = cfg || _config;
    if (c && c.displayMode === 'footnotes') {
      return [
        '.cmt-gloss-word { font: inherit; color: inherit; }',
        '.de-fn-gloss-ref a { color: #2c5282; }',
        '.de-fn-list li[data-fn-source="gloss"] .de-fn-gloss-term { font-weight: 700; }'
      ].join('\n');
    }
    const s = c.style ? c.style : _config.style;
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
      '  line-height: 1.1;',
      '  padding-bottom: ' + s.offsetEm + 'em;',
      '}'
    ].join('\n');
  }

  // ── Safe DOM Text-Node Annotator ───────────────────────────────────
  function _shouldSkipNode(node) {
    let el = node.parentElement;
    while (el) {
      if (SKIP_TAGS.has(el.tagName)) return true;
      if (el.classList && (
        el.classList.contains('katex') ||
        el.classList.contains('de-gloss-skip') ||
        el.classList.contains('cmt-gloss-word') ||
        el.classList.contains('cmt-gloss-ruby') ||
        el.classList.contains('cmt-gloss-queued') ||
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

  async function annotateContainer(rootEl, opts) {
    if (!rootEl || !isEnabledForCurrentDoc()) return 0;
    const options = opts || {};
    const targetUrn = getActiveWordbankUrn();
    if (targetUrn && targetUrn !== _loadedUrn) {
      await loadWordbankEntries(targetUrn, false);
    }

    const idx = _buildIndex();
    if (idx.single.size === 0 && idx.multi.length === 0) {
      rootEl.classList.remove('cmt-gloss-active', 'cmt-gloss-interactive');
      return 0;
    }

    rootEl.classList.add('cmt-gloss-active');
    if (options.interactive) rootEl.classList.add('cmt-gloss-interactive');
    else rootEl.classList.remove('cmt-gloss-interactive');
    applyStyleVars(rootEl);

    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, null);
    const textNodes = [];
    let cur;
    while ((cur = walker.nextNode())) {
      if (!cur.nodeValue || !cur.nodeValue.trim()) continue;
      if (_shouldSkipNode(cur)) continue;
      textNodes.push(cur);
    }

    const seenDoc = new Set();
    const seenByBlock = new WeakMap();
    const occMode = _config.occurrenceMode;
    const isFootnotesMode = _config.displayMode === 'footnotes';
    const glossFnIdByWord = new Map();
    const glossFnNumByWord = new Map();
    const glossFnOccByWord = new Map();
    const glossFnEntries = [];
    let glossFnSeq = 0;
    let annotatedCount = 0;

    for (let n = 0; n < textNodes.length; n++) {
      const node = textNodes[n];
      const text = node.nodeValue;
      const tokens = _tokenize(text);
      if (!tokens.length) continue;

      let blockSet = null;
      if (occMode === 'first-para') {
        const blk = _nearestBlock(node);
        blockSet = seenByBlock.get(blk);
        if (!blockSet) {
          blockSet = new Set();
          seenByBlock.set(blk, blockSet);
        }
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
            if (ok) {
              matched = phrase;
              spanLen = phrase.tokens.length;
              break;
            }
          }
        }

        if (!matched) {
          const hit = idx.single.get(tokens[i].lower);
          if (hit) matched = hit;
        }

        if (matched) {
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
              translation: matched.translation,
              overridden: matched.overridden
            });
          }
        }
        i += spanLen;
      }

      if (!matches.length) continue;
      const frag = document.createDocumentFragment();
      let cursor = 0;
      for (let k = 0; k < matches.length; k++) {
        const hit = matches[k];
        if (hit.start > cursor) {
          frag.appendChild(document.createTextNode(text.slice(cursor, hit.start)));
        }
        const wordText = text.slice(hit.start, hit.end);
        if (isFootnotesMode) {
          let fnId = glossFnIdByWord.get(hit.canonical);
          let fnNum = glossFnNumByWord.get(hit.canonical);
          if (!fnId) {
            glossFnSeq++;
            fnId = 'wg-' + glossFnSeq;
            fnNum = glossFnSeq;
            glossFnIdByWord.set(hit.canonical, fnId);
            glossFnNumByWord.set(hit.canonical, fnNum);
            glossFnEntries.push({
              id: fnId,
              source: 'gloss',
              glossWord: hit.canonical,
              html: '<span class="de-fn-gloss-term">' + _esc(wordText) + '</span>: ' + _esc(hit.translation)
            });
          }
          const occ = (glossFnOccByWord.get(hit.canonical) || 0) + 1;
          glossFnOccByWord.set(hit.canonical, occ);
          const refDomId = occ === 1 ? 'fnref-' + fnId : 'fnref-' + fnId + '-' + occ;

          const wordSpan = document.createElement('span');
          wordSpan.className = 'cmt-gloss-word' + (hit.overridden ? ' cmt-gloss-overridden' : '');
          wordSpan.setAttribute('data-gloss-word', hit.canonical);
          wordSpan.textContent = wordText;
          frag.appendChild(wordSpan);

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
        } else {
          const ruby = document.createElement('ruby');
          ruby.className = 'cmt-gloss-ruby' + (hit.overridden ? ' cmt-gloss-overridden' : '');
          ruby.setAttribute('data-gloss-word', hit.canonical);
          const rb = document.createElement('rb');
          rb.className = 'cmt-gloss-rb';
          rb.textContent = wordText;
          const rt = document.createElement('rt');
          rt.className = 'cmt-gloss-rt';
          rt.textContent = hit.translation;
          ruby.appendChild(rb);
          ruby.appendChild(rt);
          frag.appendChild(ruby);
        }
        annotatedCount++;
        cursor = hit.end;
      }
      if (cursor < text.length) {
        frag.appendChild(document.createTextNode(text.slice(cursor)));
      }
      if (node.parentNode) {
        node.parentNode.replaceChild(frag, node);
      }
    }

    if (isFootnotesMode && glossFnEntries.length > 0 && global.DeFootnotes && typeof global.DeFootnotes.appendFootnoteEntries === 'function') {
      rootEl.classList.remove('cmt-gloss-active');
      global.DeFootnotes.appendFootnoteEntries(rootEl, glossFnEntries);
    }

    if (_taggedQueue.size > 0 && rootEl.id === 'preview-content') {
      _reapplyQueuedHighlights(rootEl);
    }

    return annotatedCount;
  }

  function isEnabledForCurrentDoc() {
    return _isFeatureEnabled() && Boolean(_config.enabled);
  }

  function _schedulePreviewRender() {
    if (_renderRaf) cancelAnimationFrame(_renderRaf);
    _renderRaf = requestAnimationFrame(() => {
      _renderRaf = 0;
      if (typeof global.renderPreview === 'function') global.renderPreview();
    });
  }

  // ── Interaction Modes (Batch Tag List & Individual Tags Edit) ──────
  function _ensureTagBanner() {
    if (_tagBannerEl) return _tagBannerEl;
    const banner = document.createElement('div');
    banner.id = 'de-gloss-tag-banner';
    banner.hidden = true;
    banner.innerHTML =
      '<img id="de-gloss-tag-banner-icon" src="../assets/icons/bookmark.svg" alt="" />' +
      '<span id="de-gloss-tag-banner-text"></span>' +
      '<span class="de-gloss-banner-actions" id="de-gloss-tag-batch-actions">' +
        '<button type="button" class="de-gloss-btn de-gloss-btn-sm" id="de-gloss-tag-fill-db">' +
          '<img src="../assets/icons/dictionary.svg" alt="" />' +
          '<span>' + _esc(_t('deGlossTagFillDb', 'Fill with DB')) + '</span>' +
        '</button>' +
        '<button type="button" class="de-gloss-btn de-gloss-btn-sm de-gloss-btn-accent" id="de-gloss-tag-fill-ai">' +
          '<img src="../assets/icons/sparkles.svg" alt="" />' +
          '<span>' + _esc(_t('deGlossTagFillAi', 'AI Autofill')) + '</span>' +
        '</button>' +
        '<button type="button" class="de-gloss-btn de-gloss-btn-sm de-gloss-btn-primary" id="de-gloss-tag-review">' +
          '<span>' + _esc(_t('deGlossTagReview', 'Review')) + '</span>' +
        '</button>' +
        '<button type="button" class="de-gloss-btn de-gloss-btn-sm" id="de-gloss-tag-clear">' +
          '<span>' + _esc(_t('deGlossTagClear', 'Clear')) + '</span>' +
        '</button>' +
      '</span>' +
      '<button type="button" class="de-gloss-btn de-gloss-btn-sm" id="de-gloss-tag-done">' + _esc(_t('deGlossTagModeDone', 'Done')) + '</button>';
    document.body.appendChild(banner);
    _tagBannerEl = banner;

    banner.querySelector('#de-gloss-tag-done').addEventListener('click', () => setInteractionMode('none'));
    banner.querySelector('#de-gloss-tag-clear').addEventListener('click', () => {
      clearTaggedQueue();
    });
    const openTaggedModal = (autoAction) => {
      if (_taggedQueue.size === 0) {
        if (typeof global.showToast === 'function') {
          global.showToast(_t('deGlossTagQueueEmptyToast', 'Click at least one word to add it to the list first.'), true);
        }
        return;
      }
      if (global.DeWordGlossModal && typeof global.DeWordGlossModal.open === 'function') {
        global.DeWordGlossModal.open({ source: 'tagged', autoAction: autoAction || null });
      }
    };
    banner.querySelector('#de-gloss-tag-fill-db').addEventListener('click', () => openTaggedModal('dict'));
    banner.querySelector('#de-gloss-tag-fill-ai').addEventListener('click', () => openTaggedModal('ai'));
    banner.querySelector('#de-gloss-tag-review').addEventListener('click', () => openTaggedModal(null));
    return banner;
  }

  function _updateTagBanner() {
    const banner = _ensureTagBanner();
    const iconEl = banner.querySelector('#de-gloss-tag-banner-icon');
    const textEl = banner.querySelector('#de-gloss-tag-banner-text');
    const batchActions = banner.querySelector('#de-gloss-tag-batch-actions');
    const fillDbBtn = banner.querySelector('#de-gloss-tag-fill-db');
    const fillAiBtn = banner.querySelector('#de-gloss-tag-fill-ai');
    const reviewBtn = banner.querySelector('#de-gloss-tag-review');
    const clearBtn = banner.querySelector('#de-gloss-tag-clear');

    if (_interactionMode === 'none') {
      banner.hidden = true;
      return;
    }

    banner.hidden = false;
    banner.classList.toggle('is-individual', _interactionMode === 'individual');

    if (_interactionMode === 'individual') {
      if (iconEl) iconEl.src = '../assets/icons/edit.svg';
      if (textEl) textEl.textContent = _t('deGlossIndividualBanner', 'Individual Tags Edit: Click a word to add, click a gloss to remove');
      if (batchActions) batchActions.hidden = true;
      return;
    }

    // Batch Tag Mode
    const count = _taggedQueue.size;
    if (iconEl) iconEl.src = '../assets/icons/bookmark.svg';
    if (textEl) {
      textEl.textContent = count > 0
        ? _t('deGlossTagBatchBanner', 'Tag Mode: Click words to add ({n} tagged)').replace('{n}', String(count))
        : _t('deGlossTagBatchEmpty', 'Tag Mode: Click words to add them to your list');
    }
    if (batchActions) batchActions.hidden = false;
    if (fillDbBtn) fillDbBtn.disabled = count === 0;
    if (fillAiBtn) {
      fillAiBtn.style.display = _aiEnabled() ? 'inline-flex' : 'none';
      fillAiBtn.disabled = count === 0;
    }
    if (reviewBtn) {
      reviewBtn.disabled = count === 0;
      const lbl = reviewBtn.querySelector('span');
      if (lbl) lbl.textContent = _t('deGlossTagReview', 'Review') + (count > 0 ? ' (' + count + ')' : '');
    }
    if (clearBtn) clearBtn.disabled = count === 0;
  }

  function setInteractionMode(mode) {
    const allowed = ['none', 'batch', 'individual'];
    const next = (_isFeatureEnabled() && allowed.includes(mode)) ? mode : 'none';
    _interactionMode = next;
    const previewEl = document.getElementById('preview-content');
    if (previewEl) {
      previewEl.classList.toggle('cmt-gloss-tag-mode', next === 'batch');
      previewEl.classList.toggle('cmt-gloss-individual-mode', next === 'individual');
    }
    const batchBtn = document.getElementById('de-gloss-tag-mode-btn');
    if (batchBtn) batchBtn.classList.toggle('active', next === 'batch');
    const indBtn = document.getElementById('de-gloss-individual-edit-btn');
    if (indBtn) indBtn.classList.toggle('active', next === 'individual');

    _updateTagBanner();

    if (next === 'individual' && !_config.enabled) {
      _config.enabled = true;
      _persistConfigToEditor();
      syncPanelControls();
      _schedulePreviewRender();
    }
    if (next !== 'individual') closePopover();
  }

  function setTagMode(on) {
    setInteractionMode(on ? 'batch' : 'none');
  }

  function toggleTagMode() {
    setInteractionMode(_interactionMode === 'batch' ? 'none' : 'batch');
  }

  function setIndividualEditMode(on) {
    setInteractionMode(on ? 'individual' : 'none');
  }

  function toggleIndividualEditMode() {
    setInteractionMode(_interactionMode === 'individual' ? 'none' : 'individual');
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

  function _reapplyQueuedHighlights(rootEl) {
    if (!rootEl || _taggedQueue.size === 0) return;

    // Build single-word set and multi-word phrase list (sorted longest first)
    const singleSet = new Set();
    const multiList = [];
    _taggedQueue.forEach((_, key) => {
      const toks = _tokenize(key);
      if (toks.length === 1) singleSet.add(toks[0].lower);
      else if (toks.length > 1) multiList.push({ lower: key, tokens: toks.map(t => t.lower) });
    });
    multiList.sort((a, b) => b.tokens.length - a.tokens.length);

    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, null);
    const textNodes = [];
    let cur;
    while ((cur = walker.nextNode())) {
      if (!cur.nodeValue || !cur.nodeValue.trim()) continue;
      if (_shouldSkipNode(cur)) continue;
      textNodes.push(cur);
    }
    for (let n = 0; n < textNodes.length; n++) {
      const node = textNodes[n];
      const text = node.nodeValue;
      const tokens = _tokenize(text);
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
    // Fast path: single text node
    if (range.startContainer === range.endContainer && range.startContainer.nodeType === Node.TEXT_NODE) {
      const node = range.startContainer;
      if (_shouldSkipNode(node)) return;
      const slice = (node.nodeValue || '').slice(range.startOffset, range.endOffset);
      const lead = slice.length - slice.replace(/^[^\p{L}\p{N}]+/u, '').length;
      const trail = slice.length - slice.replace(/[^\p{L}\p{N}]+$/u, '').length;
      const start = range.startOffset + lead;
      const end = range.endOffset - trail;
      if (end > start) {
        _wrapQueuedNodeInPlace({ node, start, end, lower });
      }
      return;
    }

    // Multi-node path: collect intersecting text nodes first, then wrap slices
    const walker = document.createTreeWalker(previewEl, NodeFilter.SHOW_TEXT, null);
    const segments = [];
    let cur;
    while ((cur = walker.nextNode())) {
      if (!cur.nodeValue || !cur.nodeValue.trim()) continue;
      if (_shouldSkipNode(cur)) continue;
      if (!range.intersectsNode(cur)) continue;
      const start = cur === range.startContainer ? range.startOffset : 0;
      const end = cur === range.endContainer ? range.endOffset : cur.nodeValue.length;
      if (end > start) segments.push({ node: cur, start, end });
    }
    for (let i = 0; i < segments.length; i++) {
      _wrapQueuedNodeInPlace({
        node: segments[i].node,
        start: segments[i].start,
        end: segments[i].end,
        lower
      });
    }
  }

  function _toggleQueuedSelectionInPlace(sel, previewEl) {
    if (!sel || sel.isCollapsed || !sel.rangeCount || !previewEl) return false;
    const range = sel.getRangeAt(0);
    if (!previewEl.contains(range.commonAncestorContainer)) return false;
    const raw = sel.toString().replace(/\s+/g, ' ').trim();
    const clean = raw.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').trim();
    if (!clean) return false;
    const lower = clean.toLowerCase();

    // Ignore selections overlapping already-glossed elements in Batch Tag Mode
    const anc = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
      ? range.commonAncestorContainer
      : range.commonAncestorContainer.parentElement;
    if (anc && anc.closest && anc.closest('.cmt-gloss-ruby, .cmt-gloss-word, .de-fn-gloss-ref')) {
      return true;
    }

    if (_taggedQueue.has(lower)) {
      _taggedQueue.delete(lower);
      _unwrapQueuedHighlights(previewEl, lower);
    } else {
      const ctxSource = anc ? (anc.textContent || '') : raw;
      _taggedQueue.set(lower, {
        word: clean,
        lower,
        count: 1,
        context: ctxSource.replace(/\s+/g, ' ').trim().slice(0, 220)
      });
      _wrapRangeInQueuedSpans(range, lower, previewEl);
    }
    try { sel.removeAllRanges(); } catch (_) {}
    _updateTagBanner();
    return true;
  }

  function _toggleQueuedWordInPlace(tok) {
    if (!tok || !tok.lower) return;
    const previewEl = document.getElementById('preview-content');
    if (_taggedQueue.has(tok.lower)) {
      _taggedQueue.delete(tok.lower);
      _unwrapQueuedHighlights(previewEl, tok.lower);
    } else {
      const context = (tok.node && tok.node.nodeValue) ? tok.node.nodeValue.trim().slice(0, 220) : '';
      _taggedQueue.set(tok.lower, {
        word: tok.word,
        lower: tok.lower,
        count: 1,
        context
      });
      _wrapQueuedNodeInPlace(tok);
    }
    _updateTagBanner();
  }

  function getTaggedQueue() {
    return Array.from(_taggedQueue.values()).map(item => Object.assign({}, item));
  }

  function removeFromTaggedQueue(lower) {
    const key = String(lower || '').trim().toLowerCase();
    if (!key || !_taggedQueue.has(key)) return;
    _taggedQueue.delete(key);
    _unwrapQueuedHighlights(null, key);
    if (_interactionMode !== 'none') _updateTagBanner();
  }

  function clearTaggedQueue() {
    if (_taggedQueue.size === 0) return;
    _taggedQueue.clear();
    _unwrapQueuedHighlights(null, '');
    if (_interactionMode !== 'none') _updateTagBanner();
  }

  function toggleWordInQueue(rawWord, context) {
    if (!_isFeatureEnabled()) return { ok: false, added: false };
    const clean = String(rawWord || '').trim().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    const lower = clean.toLowerCase();
    if (!lower) {
      if (typeof global.showToast === 'function') {
        global.showToast(_t('deGlossQuickTagEmptyToast', 'Place cursor on or select a word to tag.'), true);
      }
      return { ok: false, added: false };
    }
    const previewEl = document.getElementById('preview-content');
    let added = false;
    if (_taggedQueue.has(lower)) {
      _taggedQueue.delete(lower);
      _unwrapQueuedHighlights(previewEl, lower);
      if (typeof global.showToast === 'function') {
        global.showToast(_t('deGlossQuickTagRemovedToast', 'Removed "{w}" from tag list ({n} tagged).')
          .replace('{w}', clean).replace('{n}', String(_taggedQueue.size)));
      }
    } else {
      _taggedQueue.set(lower, {
        word: clean,
        lower,
        count: 1,
        context: String(context || '').trim().slice(0, 220)
      });
      added = true;
      if (_interactionMode === 'none') {
        setInteractionMode('batch');
      }
      if (previewEl) {
        _reapplyQueuedHighlights(previewEl);
      }
      if (typeof global.showToast === 'function') {
        global.showToast(_t('deGlossQuickTagAddedToast', 'Added "{w}" to tag list ({n} tagged).')
          .replace('{w}', clean).replace('{n}', String(_taggedQueue.size)));
      }
    }
    _updateTagBanner();
    return { ok: true, added, word: clean, lower, count: _taggedQueue.size };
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
    if (_shouldSkipNode(node)) return null;
    const text = node.nodeValue || '';
    const offset = range.startOffset;
    const tokens = _tokenize(text);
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

  function _lookupDbTranslation(lower) {
    if (!lower) return '';
    const srcField = _config.sourceField || 'word';
    const tgtField = _config.targetField || 'french';
    for (let i = 0; i < _loadedEntries.length; i++) {
      const e = _loadedEntries[i];
      if (!e || typeof e !== 'object') continue;
      const primary = (_fieldValue(e, srcField) || _fieldValue(e, 'word')).toLowerCase();
      const trans = _fieldValue(e, tgtField);
      if (!trans) continue;
      if (primary === lower) return trans;
      if (Array.isArray(e.otherForms) && e.otherForms.some(f => String(f || '').trim().toLowerCase() === lower)) {
        return trans;
      }
    }
    return '';
  }

  function _removeGlossInPlace(glossEl, word) {
    if (!glossEl || !word) return;
    if (!_config.hiddenWords.includes(word)) _config.hiddenWords.push(word);
    _indexCache = null;

    // Smooth in-place unwrap of the clicked ruby or footnote-mode word element
    const unwrapOne = (el) => {
      if (!el || !el.parentNode) return;
      if (el.classList.contains('cmt-gloss-ruby')) {
        const rb = el.querySelector('rb, .cmt-gloss-rb');
        el.parentNode.replaceChild(document.createTextNode(rb ? rb.textContent : ''), el);
      } else if (el.classList.contains('cmt-gloss-word')) {
        const next = el.nextSibling;
        if (next && next.nodeType === Node.ELEMENT_NODE && next.classList.contains('de-fn-gloss-ref') &&
            String(next.getAttribute('data-gloss-word') || '').toLowerCase() === word) {
          next.remove();
        }
        el.parentNode.replaceChild(document.createTextNode(el.textContent || ''), el);
      } else if (el.classList.contains('de-fn-gloss-ref')) {
        el.remove();
      }
    };

    unwrapOne(glossEl);

    // If occurrenceMode is 'all', unwrap any sibling occurrences of the same word in place
    const previewEl = document.getElementById('preview-content');
    if (previewEl && _config.occurrenceMode === 'all') {
      previewEl.querySelectorAll('.cmt-gloss-ruby, .cmt-gloss-word, .de-fn-gloss-ref').forEach(el => {
        if (String(el.getAttribute('data-gloss-word') || '').toLowerCase() === word) {
          unwrapOne(el);
        }
      });
    }

    _persistConfigToEditor();
    syncPanelControls();
    if (_config.displayMode === 'footnotes') {
      _schedulePreviewRender();
    }
    if (typeof global.showToast === 'function') {
      global.showToast(_t('deGlossTagRemovedToast', 'Removed translation for "{w}".').replace('{w}', word));
    }
  }

  function _wrapWordNodeInPlace(tok, translation, overridden) {
    const node = tok.node;
    if (!node || !node.parentNode) return;
    const text = node.nodeValue || '';
    const frag = document.createDocumentFragment();
    if (tok.start > 0) frag.appendChild(document.createTextNode(text.slice(0, tok.start)));
    const ruby = document.createElement('ruby');
    ruby.className = 'cmt-gloss-ruby' + (overridden ? ' cmt-gloss-overridden' : '');
    ruby.setAttribute('data-gloss-word', tok.lower);
    const rb = document.createElement('rb');
    rb.className = 'cmt-gloss-rb';
    rb.textContent = text.slice(tok.start, tok.end);
    const rt = document.createElement('rt');
    rt.className = 'cmt-gloss-rt';
    rt.textContent = translation;
    ruby.appendChild(rb);
    ruby.appendChild(rt);
    frag.appendChild(ruby);
    if (tok.end < text.length) frag.appendChild(document.createTextNode(text.slice(tok.end)));
    node.parentNode.replaceChild(frag, node);

    const previewEl = document.getElementById('preview-content');
    if (previewEl) {
      previewEl.classList.add('cmt-gloss-active', 'cmt-gloss-interactive');
      applyStyleVars(previewEl);
    }
  }

  function _aiEnabled() {
    if (!global.DevFeatures || typeof global.DevFeatures.isEnabled !== 'function') return false;
    return Boolean(global.DevFeatures.isEnabled('aiDocumentEditor') || global.DevFeatures.isEnabled('aiDocumentWordbank'));
  }

  async function _searchAllDatabasesForWord(lower, displayWord) {
    const results = [];
    const seenTrans = new Set();
    const srcField = _config.sourceField || 'word';
    const tgtField = _config.targetField || 'french';
    const activeUrn = getActiveWordbankUrn();
    const foldedQuery = _foldWord(lower);
    const pushResult = (translation, sourceLabel) => {
      const clean = String(translation || '').trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (seenTrans.has(key)) return;
      seenTrans.add(key);
      results.push({ translation: clean, sourceLabel: sourceLabel || '' });
    };

    if (!_availableWordbanks.length) {
      await listAvailableWordbanks();
    }

    const matchEntry = (e) => {
      const candidates = [
        _fieldValue(e, srcField),
        _fieldValue(e, 'word'),
        _fieldValue(e, 'english'),
        _fieldValue(e, 'french'),
        _fieldValue(e, 'german'),
        _fieldValue(e, 'italian')
      ];
      if (Array.isArray(e.otherForms)) {
        e.otherForms.forEach(f => candidates.push(String(f || '')));
      }
      return candidates.some(c => {
        if (!c) return false;
        const cl = c.trim().toLowerCase();
        return cl === lower || _foldWord(cl) === foldedQuery;
      });
    };

    for (let i = 0; i < _availableWordbanks.length; i++) {
      const wb = _availableWordbanks[i];
      if (!wb || wb.urn === activeUrn) continue;
      let entries = _otherDbCache.get(wb.urn);
      if (!entries) {
        try {
          const rawText = await _readWordbankFile(wb.target || 'customWordbanks', wb.relPath);
          const parsed = _parseWordbankPayload(rawText);
          entries = Array.isArray(parsed.entries) ? parsed.entries : [];
          if (global.WordbankSchema && typeof global.WordbankSchema.normalizeWordbankArray === 'function') {
            entries = global.WordbankSchema.normalizeWordbankArray(entries, { inPlace: false });
          }
          _otherDbCache.set(wb.urn, entries);
        } catch (_) {
          entries = [];
        }
      }
      const dbLabel = wb.label || wb.fileName;
      for (let j = 0; j < entries.length; j++) {
        const e = entries[j];
        if (!e || typeof e !== 'object') continue;
        if (!matchEntry(e)) continue;
        const trans = _fieldValue(e, tgtField);
        if (trans) {
          pushResult(trans, dbLabel);
        } else {
          // Fall back to other language fields or definition so user still gets a real match
          const alt = _fieldValue(e, 'definition');
          if (alt) pushResult(alt.slice(0, 80), dbLabel + ' (def)');
        }
      }
      if (results.length >= 8) break;
    }

    // Worker-thread Dictionary search across both user & bundled wordbanks (exact Electron IPC name)
    if (results.length < 8 && global.electronApi && typeof global.electronApi.dictionarySearch === 'function') {
      try {
        const dRes = await global.electronApi.dictionarySearch({ q: displayWord || lower, scope: 'word', limit: 6 });
        if (dRes && dRes.ok && Array.isArray(dRes.results)) {
          dRes.results.forEach(item => {
            if (!item || !item.definition) return;
            pushResult(String(item.definition).slice(0, 80), (item.bank || _t('deGlossAutofillDict', 'Dictionary')) + ' (def)');
          });
        }
      } catch (_) {}
    }

    return results;
  }

  async function _aiTranslateSingleWord(tok) {
    if (!_aiEnabled() || !global.SlmService || typeof global.SlmService.generateText !== 'function') {
      return { ok: false, error: _t('deGlossAiUnavailable', 'Local AI service is not available.') };
    }
    const FIELD_LANG = { english: 'English', french: 'French', german: 'German', italian: 'Italian', word: 'auto', definition: 'English' };
    const tgtLabel = FIELD_LANG[_config.targetField] || _config.targetField || 'French';
    const context = (tok.node && tok.node.nodeValue) ? tok.node.nodeValue.trim().slice(0, 220) : '';
    const prompt =
      'Give ONLY a concise 1 to 3 word ' + tgtLabel + ' translation (gloss) for the word "' + tok.word + '"' +
      (context ? (' in this context: "' + context + '"') : '') +
      '. Reply with the translation only, no quotes or explanation.';
    try {
      const res = await global.SlmService.generateText(prompt, {
        systemPrompt: 'You are a concise bilingual dictionary. Return only the short translated gloss.',
        temperature: 0.1,
        maxTokens: 24
      });
      const raw = typeof res === 'string' ? res : (res && (res.text || res.output || res.content) || '');
      const clean = String(raw || '').replace(/^["'«»“”\s]+|["'«»“”.,;:\s]+$/g, '').split(/\r?\n/)[0].trim();
      return clean ? { ok: true, translation: clean } : { ok: false, error: _t('deGlossNoSuggestions', 'No match found.') };
    } catch (err) {
      return { ok: false, error: String(err && err.message || err) };
    }
  }

  function openQuickAddPopover(tok) {
    if (!tok || !_isFeatureEnabled()) return;
    const pop = _ensurePopover();
    pop.querySelector('#de-gloss-pop-title').textContent = tok.word;
    const input = pop.querySelector('#de-gloss-pop-input');
    input.value = '';
    input.placeholder = _t('deGlossOverridePlaceholder', 'Translation…');
    const resetBtn = pop.querySelector('#de-gloss-pop-reset');
    const hideBtn = pop.querySelector('#de-gloss-pop-hide');
    const saveDbWrap = pop.querySelector('#de-gloss-pop-save-db-wrap');
    const suggBox = pop.querySelector('#de-gloss-pop-suggestions');
    const statusEl = pop.querySelector('#de-gloss-pop-status');
    const aiBtn = pop.querySelector('#de-gloss-pop-ai-btn');
    if (resetBtn) resetBtn.style.display = 'none';
    if (hideBtn) hideBtn.style.display = 'none';
    if (saveDbWrap) saveDbWrap.style.display = getActiveWordbankUrn() ? 'inline-flex' : 'none';
    if (suggBox) suggBox.innerHTML = '';
    if (statusEl) statusEl.textContent = _t('deGlossSearchingOtherDbs', 'Searching other databases…');
    if (aiBtn) aiBtn.style.display = _aiEnabled() ? 'inline-flex' : 'none';

    const rect = tok.rect || { left: window.innerWidth / 2 - 120, bottom: window.innerHeight / 2 };
    const left = Math.max(12, Math.min(window.innerWidth - 264, rect.left));
    const top = Math.max(12, Math.min(window.innerHeight - 230, rect.bottom + 6));
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
    pop.hidden = false;

    const tokenStamp = tok.lower + '_' + Date.now();
    pop.setAttribute('data-active-lookup', tokenStamp);

    const applyAdd = async (overrideVal) => {
      const val = String(overrideVal != null ? overrideVal : input.value).trim();
      if (!val) { closePopover(); return; }
      _config.overrides[tok.lower] = val;
      _config.hiddenWords = _config.hiddenWords.filter(w => w !== tok.lower);
      _indexCache = null;

      const saveDbChk = pop.querySelector('#de-gloss-pop-save-db');
      if (saveDbChk && saveDbChk.checked && getActiveWordbankUrn()) {
        const tgtField = _config.targetField || 'french';
        const srcField = _config.sourceField || 'word';
        const entries = _loadedEntries.slice();
        const existing = entries.find(e => e && String(e.word || '').trim().toLowerCase() === tok.lower);
        if (existing) {
          existing[tgtField] = val;
        } else {
          const rec = {
            id: 'wb_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7),
            word: tok.word
          };
          if (srcField !== 'word') rec[srcField] = tok.word;
          rec[tgtField] = val;
          entries.push(rec);
        }
        await saveWordbankEntries(getActiveWordbankUrn(), entries);
      }

      _wrapWordNodeInPlace(tok, val, true);
      _persistConfigToEditor();
      syncPanelControls();
      closePopover();
      if (typeof global.showToast === 'function') {
        global.showToast(_t('deGlossTagAddedToast', 'Added translation for "{w}".').replace('{w}', tok.word));
      }
    };

    pop.querySelector('#de-gloss-pop-save').onclick = () => applyAdd();
    if (aiBtn) {
      aiBtn.onclick = async () => {
        if (statusEl) statusEl.textContent = _t('deGlossAiBatchLabel', 'Translating…');
        aiBtn.disabled = true;
        const res = await _aiTranslateSingleWord(tok);
        aiBtn.disabled = false;
        if (pop.getAttribute('data-active-lookup') !== tokenStamp) return;
        if (res.ok) {
          input.value = res.translation;
          if (statusEl) statusEl.textContent = _t('deGlossAiReadyHint', 'Suggested by AI — press Enter to apply');
          input.focus();
          input.select();
        } else if (statusEl) {
          statusEl.textContent = res.error || _t('deGlossNoSuggestions', 'No match found.');
        }
      };
    }

    input.onkeydown = (ev) => {
      if (ev.key === 'Enter') { ev.preventDefault(); applyAdd(); }
      else if (ev.key === 'Escape') { ev.preventDefault(); closePopover(); }
    };

    // Async cross-database + dictionary lookup
    _searchAllDatabasesForWord(tok.lower, tok.word).then(matches => {
      if (pop.hidden || pop.getAttribute('data-active-lookup') !== tokenStamp) return;
      if (suggBox) {
        suggBox.innerHTML = matches.map(m =>
          '<button type="button" class="de-gloss-pop-chip" data-trans="' + _esc(m.translation) + '">' +
            '<span>' + _esc(m.translation) + '</span>' +
            '<span class="de-gloss-pop-chip-src">' + _esc(m.sourceLabel) + '</span>' +
          '</button>'
        ).join('');
        suggBox.querySelectorAll('.de-gloss-pop-chip').forEach(chip => {
          chip.addEventListener('click', () => applyAdd(chip.getAttribute('data-trans')));
        });
      }
      if (matches.length) {
        if (!input.value.trim()) input.value = matches[0].translation;
        if (statusEl) statusEl.textContent = _t('deGlossMatchesFound', '{n} match(es) found in other databases').replace('{n}', String(matches.length));
      } else if (statusEl) {
        statusEl.textContent = _t('deGlossNoOtherDbMatch', 'No match in other databases — try AI or type one.');
      }
    }).catch(() => {
      if (pop.getAttribute('data-active-lookup') === tokenStamp && statusEl) {
        statusEl.textContent = '';
      }
    });

    setTimeout(() => input.focus(), 15);
  }

  // ── Inline Click-to-Edit Popover ───────────────────────────────────
  function _ensurePopover() {
    if (_popoverEl) return _popoverEl;
    const pop = document.createElement('div');
    pop.id = 'de-gloss-popover';
    pop.hidden = true;
    pop.innerHTML =
      '<div class="de-gloss-pop-word">' +
        '<span id="de-gloss-pop-title"></span>' +
        '<button type="button" class="de-gloss-close-btn" id="de-gloss-pop-close" aria-label="Close">' +
          '<img src="../assets/icons/close.svg" alt="" />' +
        '</button>' +
      '</div>' +
      '<div class="de-gloss-pop-status" id="de-gloss-pop-status"></div>' +
      '<div class="de-gloss-pop-suggestions" id="de-gloss-pop-suggestions"></div>' +
      '<input type="text" class="de-gloss-input" id="de-gloss-pop-input" placeholder="" />' +
      '<label class="de-gloss-pop-save-db" id="de-gloss-pop-save-db-wrap" style="display:none">' +
        '<input type="checkbox" id="de-gloss-pop-save-db" checked />' +
        '<span>' + _esc(_t('deGlossSaveToDbCheckbox', 'Also save to wordbank')) + '</span>' +
      '</label>' +
      '<div class="de-gloss-row">' +
        '<button type="button" class="de-gloss-btn de-gloss-btn-sm de-gloss-btn-accent" id="de-gloss-pop-ai-btn" style="display:none"><img src="../assets/icons/sparkles.svg" alt="" />AI</button>' +
        '<button type="button" class="de-gloss-btn de-gloss-btn-sm de-gloss-btn-danger" id="de-gloss-pop-hide">' + _esc(_t('deGlossHideWord', 'Hide')) + '</button>' +
        '<button type="button" class="de-gloss-btn de-gloss-btn-sm" id="de-gloss-pop-reset" style="display:none">' + _esc(_t('deGlossResetWord', 'Reset')) + '</button>' +
        '<button type="button" class="de-gloss-btn de-gloss-btn-sm de-gloss-btn-primary" id="de-gloss-pop-save">' + _esc(_t('deGlossSaveWord', 'Apply')) + '</button>' +
      '</div>';
    document.body.appendChild(pop);
    _popoverEl = pop;

    pop.querySelector('#de-gloss-pop-close').addEventListener('click', closePopover);
    document.addEventListener('pointerdown', (e) => {
      if (!pop.hidden && !pop.contains(e.target) && !(e.target.closest && e.target.closest('.cmt-gloss-ruby'))) {
        closePopover();
      }
    });
    return pop;
  }

  function openPopoverForRuby(rubyEl) {
    if (!rubyEl || !_isFeatureEnabled()) return;
    const word = String(rubyEl.getAttribute('data-gloss-word') || '').trim().toLowerCase();
    if (!word) return;
    const rt = rubyEl.querySelector('rt');
    const currentTrans = rt ? rt.textContent : '';
    const pop = _ensurePopover();
    pop.querySelector('#de-gloss-pop-title').textContent = word;
    const input = pop.querySelector('#de-gloss-pop-input');
    input.value = currentTrans;
    input.placeholder = _t('deGlossOverridePlaceholder', 'Translation…');

    const resetBtn = pop.querySelector('#de-gloss-pop-reset');
    const hideBtn = pop.querySelector('#de-gloss-pop-hide');
    const saveDbWrap = pop.querySelector('#de-gloss-pop-save-db-wrap');
    const suggBox = pop.querySelector('#de-gloss-pop-suggestions');
    const statusEl = pop.querySelector('#de-gloss-pop-status');
    const aiBtn = pop.querySelector('#de-gloss-pop-ai-btn');
    if (hideBtn) hideBtn.style.display = 'inline-flex';
    if (saveDbWrap) saveDbWrap.style.display = 'none';
    if (suggBox) suggBox.innerHTML = '';
    if (statusEl) statusEl.textContent = '';
    if (aiBtn) aiBtn.style.display = 'none';
    const hasOverride = Object.prototype.hasOwnProperty.call(_config.overrides, word);
    resetBtn.style.display = hasOverride ? 'inline-flex' : 'none';

    const rect = rubyEl.getBoundingClientRect();
    const left = Math.max(12, Math.min(window.innerWidth - 264, rect.left));
    const top = Math.max(12, Math.min(window.innerHeight - 130, rect.bottom + 6));
    pop.style.left = left + 'px';
    pop.style.top = top + 'px';
    pop.hidden = false;

    pop.querySelector('#de-gloss-pop-save').onclick = () => {
      const val = input.value.trim();
      if (val) {
        _config.overrides[word] = val;
        _config.hiddenWords = _config.hiddenWords.filter(w => w !== word);
      } else {
        delete _config.overrides[word];
      }
      _indexCache = null;
      _persistConfigToEditor();
      syncPanelControls();
      closePopover();
      _schedulePreviewRender();
    };
    pop.querySelector('#de-gloss-pop-hide').onclick = () => {
      if (!_config.hiddenWords.includes(word)) _config.hiddenWords.push(word);
      _indexCache = null;
      _persistConfigToEditor();
      syncPanelControls();
      closePopover();
      _schedulePreviewRender();
    };
    resetBtn.onclick = () => {
      delete _config.overrides[word];
      _indexCache = null;
      _persistConfigToEditor();
      syncPanelControls();
      closePopover();
      _schedulePreviewRender();
    };
    setTimeout(() => input.focus(), 20);
  }

  function closePopover() {
    if (_popoverEl) _popoverEl.hidden = true;
  }

  // ── Side Panel Wiring & Controls ───────────────────────────────────
  function syncPanelControls() {
    const panel = document.getElementById('de-gloss-panel');
    const badge = document.getElementById('de-gloss-toggle-badge');
    if (badge) {
      badge.hidden = !_config.enabled;
      badge.textContent = _config.enabled ? 'ON' : '';
    }
    if (!panel) return;

    const enableChk = document.getElementById('de-gloss-enabled');
    if (enableChk) enableChk.checked = _config.enabled;

    const wbSel = document.getElementById('de-gloss-wordbank-select');
    if (wbSel) {
      const activeUrn = getActiveWordbankUrn();
      const opts = ['<option value="">' + _esc(_t('deGlossSelectWordbank', '-- Select wordbank --')) + '</option>'];
      const seen = new Set();
      if (_linkedWordbanks.length) {
        opts.push('<optgroup label="' + _esc(_t('deGlossLinkedGroup', 'Linked to document')) + '">');
        _linkedWordbanks.forEach(wb => {
          seen.add(wb.urn);
          opts.push('<option value="' + _esc(wb.urn) + '">' + _esc(wb.label) + '</option>');
        });
        opts.push('</optgroup>');
      }
      const others = _availableWordbanks.filter(wb => !seen.has(wb.urn));
      if (others.length) {
        opts.push('<optgroup label="' + _esc(_t('deGlossAllWordbanksGroup', 'All wordbanks')) + '">');
        others.forEach(wb => {
          opts.push('<option value="' + _esc(wb.urn) + '">' + _esc(wb.label) + '</option>');
        });
        opts.push('</optgroup>');
      }
      wbSel.innerHTML = opts.join('');
      wbSel.value = activeUrn;
    }

    const srcSel = document.getElementById('de-gloss-source-field');
    const tgtSel = document.getElementById('de-gloss-target-field');
    const occSel = document.getElementById('de-gloss-occurrence');
    const modeSel = document.getElementById('de-gloss-display-mode');
    if (srcSel) srcSel.value = _config.sourceField;
    if (tgtSel) tgtSel.value = _config.targetField;
    if (occSel) occSel.value = _config.occurrenceMode;
    if (modeSel) modeSel.value = _config.displayMode || 'interlinear';

    // Dim/disable interlinear-only sliders while in footnotes display mode
    const isFnMode = _config.displayMode === 'footnotes';
    ['de-gloss-font-size', 'de-gloss-line-height', 'de-gloss-offset'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.disabled = isFnMode;
    });

    const s = _config.style;
    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
    const setText = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
    setVal('de-gloss-font-family', s.fontFamily);
    setVal('de-gloss-font-size', String(s.fontSizeEm));
    setText('de-gloss-font-size-val', Math.round(s.fontSizeEm * 100) + '%');
    setVal('de-gloss-line-height', String(s.lineHeight));
    setText('de-gloss-line-height-val', s.lineHeight.toFixed(2));
    setVal('de-gloss-offset', String(s.offsetEm));
    setText('de-gloss-offset-val', s.offsetEm.toFixed(2) + 'em');
    setVal('de-gloss-color', s.color);
    setVal('de-gloss-opacity', String(s.opacity));
    setText('de-gloss-opacity-val', Math.round(s.opacity * 100) + '%');
    setVal('de-gloss-decor', s.decoration);

    const boldBtn = document.getElementById('de-gloss-btn-bold');
    const italicBtn = document.getElementById('de-gloss-btn-italic');
    if (boldBtn) boldBtn.classList.toggle('active', s.fontWeight === 'bold' || s.fontWeight === '600');
    if (italicBtn) italicBtn.classList.toggle('active', s.fontStyle === 'italic');

    panel.querySelectorAll('[data-gloss-preset]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-gloss-preset') === s.preset);
    });

    const statusEl = document.getElementById('de-gloss-status');
    if (statusEl) {
      const hiddenCount = _config.hiddenWords.length;
      const ovCount = Object.keys(_config.overrides).length;
      const entryCount = _loadedEntries.length;
      statusEl.textContent = entryCount
        ? (entryCount + ' entries' + (ovCount ? ' · ' + ovCount + ' edited' : '') + (hiddenCount ? ' · ' + hiddenCount + ' hidden' : ''))
        : _t('deGlossNoEntriesHint', 'Link a wordbank or identify words to get started.');
    }

    const resetBtn = document.getElementById('de-gloss-reset-overrides');
    if (resetBtn) {
      resetBtn.disabled = _config.hiddenWords.length === 0 && Object.keys(_config.overrides).length === 0;
    }
  }

  function wirePanel() {
    if (_panelWired) return;
    const panel = document.getElementById('de-gloss-panel');
    if (!panel) return;
    _panelWired = true;

    const toggleBtn = document.getElementById('btn-toggle-gloss-panel');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', () => {
        if (!_isFeatureEnabled()) return;
        togglePanel();
      });
    }
    const closeBtn = document.getElementById('de-gloss-close-btn');
    if (closeBtn) closeBtn.addEventListener('click', () => {
      panel.hidden = true;
      const tb = document.getElementById('btn-toggle-gloss-panel');
      if (tb) tb.classList.remove('active');
    });

    const enableChk = document.getElementById('de-gloss-enabled');
    if (enableChk) {
      enableChk.addEventListener('change', () => {
        _config.enabled = enableChk.checked;
        _persistConfigToEditor();
        syncPanelControls();
        _schedulePreviewRender();
      });
    }

    const wbSel = document.getElementById('de-gloss-wordbank-select');
    if (wbSel) {
      wbSel.addEventListener('change', async () => {
        const urn = wbSel.value;
        if (urn) await linkWordbankToCurrentDoc(urn);
        else {
          _config.wordbankUrn = '';
          _loadedEntries = [];
          _loadedUrn = '';
          _indexCache = null;
          _persistConfigToEditor();
          syncPanelControls();
          _schedulePreviewRender();
        }
      });
    }

    const bindConfigSelect = (id, key, rebuildIdx) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('change', () => {
        _config[key] = el.value;
        if (rebuildIdx) _indexCache = null;
        _persistConfigToEditor();
        _schedulePreviewRender();
      });
    };
    bindConfigSelect('de-gloss-source-field', 'sourceField', true);
    bindConfigSelect('de-gloss-target-field', 'targetField', true);
    bindConfigSelect('de-gloss-occurrence', 'occurrenceMode', false);
    const displayModeSel = document.getElementById('de-gloss-display-mode');
    if (displayModeSel) {
      displayModeSel.addEventListener('change', () => {
        _config.displayMode = displayModeSel.value === 'footnotes' ? 'footnotes' : 'interlinear';
        _persistConfigToEditor();
        syncPanelControls();
        _schedulePreviewRender();
      });
    }

    // Live style controls (smooth 60fps CSS var mutation, persist on change)
    const bindStyleRange = (id, styleKey, valId, fmt) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('input', () => {
        _config.style[styleKey] = parseFloat(el.value);
        _config.style.preset = 'custom';
        const valEl = document.getElementById(valId);
        if (valEl) valEl.textContent = fmt(_config.style[styleKey]);
        applyLiveStyleVarsAll();
      });
      el.addEventListener('change', () => {
        _persistConfigToEditor();
        syncPanelControls();
        if (styleKey === 'lineHeight' || styleKey === 'fontSizeEm' || styleKey === 'offsetEm') {
          _schedulePreviewRender();
        }
      });
    };
    bindStyleRange('de-gloss-font-size', 'fontSizeEm', 'de-gloss-font-size-val', v => Math.round(v * 100) + '%');
    bindStyleRange('de-gloss-line-height', 'lineHeight', 'de-gloss-line-height-val', v => Number(v).toFixed(2));
    bindStyleRange('de-gloss-offset', 'offsetEm', 'de-gloss-offset-val', v => Number(v).toFixed(2) + 'em');
    bindStyleRange('de-gloss-opacity', 'opacity', 'de-gloss-opacity-val', v => Math.round(v * 100) + '%');

    const fontSel = document.getElementById('de-gloss-font-family');
    if (fontSel) {
      fontSel.addEventListener('change', () => {
        _config.style.fontFamily = fontSel.value;
        _config.style.preset = 'custom';
        applyLiveStyleVarsAll();
        _persistConfigToEditor();
        syncPanelControls();
      });
    }
    const decorSel = document.getElementById('de-gloss-decor');
    if (decorSel) {
      decorSel.addEventListener('change', () => {
        _config.style.decoration = decorSel.value;
        _config.style.preset = 'custom';
        applyLiveStyleVarsAll();
        _persistConfigToEditor();
        syncPanelControls();
      });
    }
    const colorInput = document.getElementById('de-gloss-color');
    if (colorInput) {
      colorInput.addEventListener('input', () => {
        _config.style.color = colorInput.value;
        _config.style.preset = 'custom';
        applyLiveStyleVarsAll();
      });
      colorInput.addEventListener('change', () => {
        _persistConfigToEditor();
        syncPanelControls();
      });
    }
    const boldBtn = document.getElementById('de-gloss-btn-bold');
    if (boldBtn) {
      boldBtn.addEventListener('click', () => {
        _config.style.fontWeight = (_config.style.fontWeight === 'bold') ? 'normal' : 'bold';
        _config.style.preset = 'custom';
        applyLiveStyleVarsAll();
        _persistConfigToEditor();
        syncPanelControls();
      });
    }
    const italicBtn = document.getElementById('de-gloss-btn-italic');
    if (italicBtn) {
      italicBtn.addEventListener('click', () => {
        _config.style.fontStyle = (_config.style.fontStyle === 'italic') ? 'normal' : 'italic';
        _config.style.preset = 'custom';
        applyLiveStyleVarsAll();
        _persistConfigToEditor();
        syncPanelControls();
      });
    }

    panel.querySelectorAll('[data-gloss-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        const name = btn.getAttribute('data-gloss-preset');
        const preset = STYLE_PRESETS[name];
        if (!preset) return;
        _config.style = Object.assign({ preset: name }, preset);
        applyLiveStyleVarsAll();
        _persistConfigToEditor();
        syncPanelControls();
      });
    });

    const resetBtn = document.getElementById('de-gloss-reset-overrides');
    if (resetBtn) {
      resetBtn.addEventListener('click', () => {
        _config.hiddenWords = [];
        _config.overrides = {};
        _indexCache = null;
        _persistConfigToEditor();
        syncPanelControls();
        _schedulePreviewRender();
      });
    }

    const tagModeBtn = document.getElementById('de-gloss-tag-mode-btn');
    if (tagModeBtn) {
      tagModeBtn.addEventListener('click', () => {
        if (!_isFeatureEnabled()) return;
        toggleTagMode();
      });
    }

    const indEditBtn = document.getElementById('de-gloss-individual-edit-btn');
    if (indEditBtn) {
      indEditBtn.addEventListener('click', () => {
        if (!_isFeatureEnabled()) return;
        toggleIndividualEditMode();
      });
    }

    const identifyBtn = document.getElementById('de-gloss-identify-btn');
    if (identifyBtn) {
      identifyBtn.addEventListener('click', () => {
        if (global.DeWordGlossModal && typeof global.DeWordGlossModal.open === 'function') {
          global.DeWordGlossModal.open();
        }
      });
    }

    // Delegated click handler on preview words (Batch Tag, Individual Edit, or normal edit popover)
    const previewEl = document.getElementById('preview-content');
    if (previewEl) {
      previewEl.addEventListener('click', (e) => {
        if (!_isFeatureEnabled()) return;
        const queuedEl = e.target && e.target.closest ? e.target.closest('.cmt-gloss-queued') : null;
        const glossEl = e.target && e.target.closest ? e.target.closest('.cmt-gloss-ruby, .cmt-gloss-word, .de-fn-gloss-ref') : null;

        if (_interactionMode === 'batch') {
          const sel = window.getSelection ? window.getSelection() : null;
          if (sel && !sel.isCollapsed && _toggleQueuedSelectionInPlace(sel, previewEl)) {
            e.preventDefault();
            e.stopPropagation();
            return;
          }
          e.preventDefault();
          e.stopPropagation();
          // Ignore already-glossed words in Batch Tag Mode
          if (glossEl) return;
          // Toggle off if clicking an already-queued word/phrase
          if (queuedEl) {
            const qWord = String(queuedEl.getAttribute('data-gloss-queued') || '').trim().toLowerCase();
            removeFromTaggedQueue(qWord);
            return;
          }
          const tok = _getClickedWordAtPoint(e.clientX, e.clientY, previewEl);
          if (!tok) return;
          _toggleQueuedWordInPlace(tok);
          return;
        }

        if (_interactionMode === 'individual') {
          e.preventDefault();
          e.stopPropagation();
          if (glossEl) {
            const word = String(glossEl.getAttribute('data-gloss-word') || '').trim().toLowerCase();
            _removeGlossInPlace(glossEl, word);
            return;
          }
          const tok = _getClickedWordAtPoint(e.clientX, e.clientY, previewEl);
          if (!tok) return;
          const existingTrans = _config.overrides[tok.lower] || _lookupDbTranslation(tok.lower);
          if (existingTrans) {
            _config.hiddenWords = _config.hiddenWords.filter(w => w !== tok.lower);
            _indexCache = null;
            _wrapWordNodeInPlace(tok, existingTrans, Boolean(_config.overrides[tok.lower]));
            _persistConfigToEditor();
            syncPanelControls();
            if (typeof global.showToast === 'function') {
              global.showToast(_t('deGlossTagAddedToast', 'Added translation for "{w}".').replace('{w}', tok.word));
            }
          } else {
            openQuickAddPopover(tok);
          }
          return;
        }

        if (!isEnabledForCurrentDoc()) return;
        const ruby = e.target && e.target.closest ? e.target.closest('.cmt-gloss-ruby') : null;
        if (!ruby) return;
        e.preventDefault();
        e.stopPropagation();
        openPopoverForRuby(ruby);
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && _interactionMode !== 'none' && (!_popoverEl || _popoverEl.hidden)) {
        setInteractionMode('none');
      }
    });

    if (global.DevFeatures && typeof global.DevFeatures.onChange === 'function') {
      global.DevFeatures.onChange(() => {
        if (!_isFeatureEnabled()) {
          panel.hidden = true;
          setInteractionMode('none');
        }
        _schedulePreviewRender();
      });
    }
  }

  async function togglePanel() {
    wirePanel();
    const panel = document.getElementById('de-gloss-panel');
    if (!panel) return;
    const tb = document.getElementById('btn-toggle-gloss-panel');
    if (panel.hidden) {
      await refreshLinkedWordbanks();
      syncPanelControls();
      panel.hidden = false;
      if (tb) tb.classList.add('active');
    } else {
      panel.hidden = true;
      if (tb) tb.classList.remove('active');
    }
  }

  async function annotateHtmlString(html, opts) {
    if (!html || !isEnabledForCurrentDoc()) return html;
    const temp = document.createElement('div');
    temp.innerHTML = html;
    await annotateContainer(temp, opts);
    return temp.innerHTML;
  }

  global.DeWordGloss = {
    getConfig: () => JSON.parse(JSON.stringify(_config)),
    getLoadedEntries: () => _loadedEntries.slice(),
    getActiveWordbankUrn,
    getLinkedWordbanks: () => _linkedWordbanks.slice(),
    isFeatureEnabled: _isFeatureEnabled,
    isEnabledForCurrentDoc,
    parseConfigFromText,
    stripMetaFromText,
    serializeMetaForDocType,
    applyConfigToEditorText,
    loadFromDocument,
    refreshLinkedWordbanks,
    listAvailableWordbanks,
    loadWordbankEntries,
    saveWordbankEntries,
    linkWordbankToCurrentDoc,
    annotateContainer,
    annotateHtmlString,
    buildExportCss,
    applyStyleVars,
    openPopoverForRuby,
    openQuickAddPopover,
    closePopover,
    setTagMode,
    toggleTagMode,
    setIndividualEditMode,
    toggleIndividualEditMode,
    setInteractionMode,
    getInteractionMode: () => _interactionMode,
    isTagMode: () => _interactionMode === 'batch',
    getTaggedQueue,
    removeFromTaggedQueue,
    clearTaggedQueue,
    toggleWordInQueue,
    searchAllDatabasesForWord: _searchAllDatabasesForWord,
    syncPanelControls,
    wirePanel,
    togglePanel,
    enableAndRender: () => {
      _config.enabled = true;
      _indexCache = null;
      _persistConfigToEditor();
      syncPanelControls();
      _schedulePreviewRender();
    },
    onLinksChanged: () => {
      refreshLinkedWordbanks().then(() => {
        syncPanelControls();
        if (_config.enabled && _isFeatureEnabled()) _schedulePreviewRender();
      }).catch(() => {});
    },
    tokenize: _tokenize,
    fieldValue: _fieldValue
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', wirePanel);
  } else {
    wirePanel();
  }
})(typeof window !== 'undefined' ? window : this);
