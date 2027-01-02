/**
 * js/document-editor/augment/augment-store.js
 * State, Schema v2, v1 (cmt-gloss) migration, Handout Profiles,
 * document metadata serialization, and in-memory tag queue for Word Annotations.
 */
(function (global) {
  'use strict';

  const LAYER_KEYS = ['translation', 'definition', 'ipa', 'grammar'];
  const DISPLAY_MODES = ['interlinear', 'footnotes', 'margin', 'glossary'];

  const MD_AUGMENT_RE = /\n?<!--\s*cmt-augment:\s*(\{[\s\S]*?\})\s*-->\s*/gi;
  const HTML_AUGMENT_RE = /\n?<script\b[^>]*data-cmt-augment="true"[^>]*>([\s\S]*?)<\/script>\s*/gi;
  const MD_LEGACY_RE = /\n?<!--\s*cmt-gloss:\s*(\{[\s\S]*?\})\s*-->\s*/gi;
  const HTML_LEGACY_RE = /\n?<script\b[^>]*data-cmt-gloss="true"[^>]*>([\s\S]*?)<\/script>\s*/gi;

  const STYLE_PRESETS = {
    subtle: {
      fontFamily: 'inherit',
      fontSizeEm: 0.62,
      lineHeight: 2.05,
      offsetEm: 0.08,
      fontWeight: 'normal',
      fontStyle: 'normal',
      decoration: 'none',
      color: '#555555',
      opacity: 0.88
    },
    study: {
      fontFamily: 'Lexend',
      fontSizeEm: 0.68,
      lineHeight: 2.25,
      offsetEm: 0.12,
      fontWeight: '600',
      fontStyle: 'normal',
      decoration: 'dotted',
      color: '#2c5282',
      opacity: 0.96
    },
    contrast: {
      fontFamily: 'sans-serif',
      fontSizeEm: 0.72,
      lineHeight: 2.35,
      offsetEm: 0.12,
      fontWeight: 'bold',
      fontStyle: 'normal',
      decoration: 'none',
      color: '#111111',
      opacity: 1.0
    }
  };

  const HANDOUT_PROFILES = {
    clean: {
      enabled: false,
      layers: {
        translation: { enabled: false, display: 'interlinear' },
        definition: { enabled: false, display: 'footnotes' },
        ipa: { enabled: false, display: 'interlinear' },
        grammar: { enabled: false, display: 'footnotes' }
      },
      glossaryBox: { enabled: false }
    },
    scaffolded: {
      enabled: true,
      layers: {
        translation: { enabled: true, display: 'interlinear' },
        definition: { enabled: true, display: 'footnotes' },
        ipa: { enabled: false, display: 'interlinear' },
        grammar: { enabled: false, display: 'footnotes' }
      },
      glossaryBox: { enabled: false }
    },
    pronunciation: {
      enabled: true,
      layers: {
        translation: { enabled: false, display: 'interlinear' },
        definition: { enabled: false, display: 'footnotes' },
        ipa: { enabled: true, display: 'interlinear' },
        grammar: { enabled: false, display: 'footnotes' }
      },
      glossaryBox: { enabled: false }
    },
    glossary: {
      enabled: true,
      layers: {
        translation: { enabled: true, display: 'glossary' },
        definition: { enabled: true, display: 'glossary' },
        ipa: { enabled: false, display: 'glossary' },
        grammar: { enabled: true, display: 'glossary' }
      },
      glossaryBox: { enabled: true, position: 'end', sort: 'alpha' }
    },
    full: {
      enabled: true,
      layers: {
        translation: { enabled: true, display: 'interlinear' },
        definition: { enabled: true, display: 'footnotes' },
        ipa: { enabled: true, display: 'interlinear' },
        grammar: { enabled: true, display: 'margin' }
      },
      glossaryBox: { enabled: true, position: 'end', sort: 'alpha' }
    }
  };

  function _clamp(val, min, max, fallback) {
    const n = parseFloat(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  }

  function _safeColor(val, fallback) {
    return (typeof val === 'string' && /^#[0-9a-f]{3,8}$/i.test(val.trim())) ? val.trim() : fallback;
  }

  function cloneDefaultConfig() {
    return {
      v: 2,
      enabled: false,
      activeProfile: 'custom',
      wordbankUrn: '',
      sourceField: 'word',
      occurrenceMode: 'first-doc',
      style: Object.assign({ preset: 'subtle' }, STYLE_PRESETS.subtle),
      layers: {
        translation: { enabled: true, field: 'french', display: 'interlinear', color: '#475569' },
        definition: { enabled: false, field: 'definition', display: 'footnotes', color: '#334155' },
        ipa: { enabled: false, field: 'ipa', display: 'interlinear', color: '#5b8fcc' },
        grammar: { enabled: false, field: 'partOfSpeech', display: 'margin', color: '#8b7cc2' }
      },
      glossaryBox: {
        enabled: false,
        position: 'end',
        sort: 'alpha'
      },
      hiddenWords: [],
      items: {}
    };
  }

  function migrateV1ToV2(raw) {
    const base = cloneDefaultConfig();
    if (!raw || typeof raw !== 'object') return base;
    base.enabled = Boolean(raw.enabled);
    base.wordbankUrn = typeof raw.wordbankUrn === 'string' ? raw.wordbankUrn.trim() : '';
    const allowedSrc = ['word', 'english', 'french', 'german', 'italian'];
    if (allowedSrc.includes(raw.sourceField)) base.sourceField = raw.sourceField;
    if (['first-doc', 'first-para', 'all'].includes(raw.occurrenceMode)) {
      base.occurrenceMode = raw.occurrenceMode;
    }

    const legacyDisplay = raw.displayMode === 'footnotes' ? 'footnotes' : 'interlinear';
    const tgt = typeof raw.targetField === 'string' ? raw.targetField : 'french';
    if (tgt === 'definition') {
      base.layers.translation.enabled = false;
      base.layers.definition.enabled = true;
      base.layers.definition.display = legacyDisplay;
    } else {
      const allowedLang = ['french', 'english', 'german', 'italian'];
      base.layers.translation.field = allowedLang.includes(tgt) ? tgt : 'french';
      base.layers.translation.enabled = true;
      base.layers.translation.display = legacyDisplay;
    }

    if (raw.style && typeof raw.style === 'object') {
      const s = raw.style;
      base.style.preset = ['subtle', 'study', 'contrast', 'custom'].includes(s.preset) ? s.preset : 'custom';
      base.style.fontFamily = typeof s.fontFamily === 'string' && s.fontFamily ? s.fontFamily : 'inherit';
      base.style.fontSizeEm = _clamp(s.fontSizeEm, 0.45, 0.95, 0.62);
      base.style.lineHeight = _clamp(s.lineHeight, 1.4, 2.8, 2.05);
      base.style.offsetEm = _clamp(s.offsetEm, 0, 0.5, 0.08);
      base.style.fontWeight = ['normal', '600', 'bold'].includes(String(s.fontWeight)) ? String(s.fontWeight) : 'normal';
      base.style.fontStyle = s.fontStyle === 'italic' ? 'italic' : 'normal';
      base.style.decoration = ['none', 'underline', 'dotted', 'line-through'].includes(s.decoration) ? s.decoration : 'none';
      base.style.color = _safeColor(s.color, '#555555');
      base.style.opacity = _clamp(s.opacity, 0.25, 1.0, 0.88);
      base.layers.translation.color = base.style.color;
    }

    if (Array.isArray(raw.hiddenWords)) {
      base.hiddenWords = Array.from(new Set(raw.hiddenWords.map(w => String(w || '').trim().toLowerCase()).filter(Boolean)));
    }
    if (raw.overrides && typeof raw.overrides === 'object' && !Array.isArray(raw.overrides)) {
      Object.keys(raw.overrides).forEach(k => {
        const key = String(k || '').trim().toLowerCase();
        const val = String(raw.overrides[k] || '').trim();
        if (!key || !val) return;
        const entry = { display: key };
        if (tgt === 'definition') entry.definition = val;
        else entry.translation = val;
        base.items[key] = entry;
      });
    }
    return base;
  }

  function normalizeConfig(raw) {
    if (!raw || typeof raw !== 'object') return cloneDefaultConfig();
    if (raw.v !== 2 && (raw.targetField !== undefined || raw.displayMode !== undefined || raw.overrides !== undefined)) {
      return migrateV1ToV2(raw);
    }

    const base = cloneDefaultConfig();
    base.v = 2;
    base.enabled = Boolean(raw.enabled);
    base.activeProfile = (typeof raw.activeProfile === 'string' && (raw.activeProfile === 'custom' || HANDOUT_PROFILES[raw.activeProfile]))
      ? raw.activeProfile
      : 'custom';
    base.wordbankUrn = typeof raw.wordbankUrn === 'string' ? raw.wordbankUrn.trim() : '';
    const allowedSrc = ['word', 'english', 'french', 'german', 'italian'];
    if (allowedSrc.includes(raw.sourceField)) base.sourceField = raw.sourceField;
    if (['first-doc', 'first-para', 'all'].includes(raw.occurrenceMode)) {
      base.occurrenceMode = raw.occurrenceMode;
    }

    if (raw.style && typeof raw.style === 'object') {
      const s = raw.style;
      base.style.preset = ['subtle', 'study', 'contrast', 'custom'].includes(s.preset) ? s.preset : 'custom';
      base.style.fontFamily = typeof s.fontFamily === 'string' && s.fontFamily ? s.fontFamily : 'inherit';
      base.style.fontSizeEm = _clamp(s.fontSizeEm, 0.45, 0.95, 0.62);
      base.style.lineHeight = _clamp(s.lineHeight, 1.4, 2.8, 2.05);
      base.style.offsetEm = _clamp(s.offsetEm, 0, 0.5, 0.08);
      base.style.fontWeight = ['normal', '600', 'bold'].includes(String(s.fontWeight)) ? String(s.fontWeight) : 'normal';
      base.style.fontStyle = s.fontStyle === 'italic' ? 'italic' : 'normal';
      base.style.decoration = ['none', 'underline', 'dotted', 'line-through'].includes(s.decoration) ? s.decoration : 'none';
      base.style.color = _safeColor(s.color, '#555555');
      base.style.opacity = _clamp(s.opacity, 0.25, 1.0, 0.88);
    }

    if (raw.layers && typeof raw.layers === 'object') {
      LAYER_KEYS.forEach(k => {
        const src = raw.layers[k];
        if (!src || typeof src !== 'object') return;
        base.layers[k].enabled = Boolean(src.enabled);
        if (DISPLAY_MODES.includes(src.display)) base.layers[k].display = src.display;
        if (k === 'translation' && ['french', 'english', 'german', 'italian'].includes(src.field)) {
          base.layers[k].field = src.field;
        }
        base.layers[k].color = _safeColor(src.color, base.layers[k].color);
      });
    }

    if (raw.glossaryBox && typeof raw.glossaryBox === 'object') {
      base.glossaryBox.enabled = Boolean(raw.glossaryBox.enabled);
      base.glossaryBox.position = raw.glossaryBox.position === 'start' ? 'start' : 'end';
      base.glossaryBox.sort = raw.glossaryBox.sort === 'order' ? 'order' : 'alpha';
    }

    if (Array.isArray(raw.hiddenWords)) {
      base.hiddenWords = Array.from(new Set(raw.hiddenWords.map(w => String(w || '').trim().toLowerCase()).filter(Boolean)));
    }

    if (raw.items && typeof raw.items === 'object' && !Array.isArray(raw.items)) {
      Object.keys(raw.items).forEach(k => {
        const key = String(k || '').trim().toLowerCase();
        const obj = raw.items[k];
        if (!key || !obj || typeof obj !== 'object') return;
        const clean = { display: String(obj.display || key).trim() || key };
        LAYER_KEYS.forEach(lk => {
          const v = String(obj[lk] || '').trim();
          if (v) clean[lk] = v;
        });
        if (LAYER_KEYS.some(lk => Boolean(clean[lk]))) {
          base.items[key] = clean;
        }
      });
    }

    return base;
  }

  let _config = cloneDefaultConfig();
  let _taggedQueue = new Map(); // lower -> { word, lower, count, context }
  let _tagFilterLayer = 'all'; // 'all' | 'translation' | 'definition' | 'ipa' | 'grammar'
  let _interactionMode = 'none'; // 'none' | 'batch' | 'individual'
  let _renderRaf = 0;

  function parseConfigFromText(text) {
    const src = String(text || '');
    let found = null;
    const tryRegex = (re) => {
      re.lastIndex = 0;
      const m = re.exec(src);
      if (m && m[1]) {
        try { return JSON.parse(m[1]); } catch (_) {}
      }
      return null;
    };
    found = tryRegex(MD_AUGMENT_RE) || tryRegex(HTML_AUGMENT_RE) || tryRegex(MD_LEGACY_RE) || tryRegex(HTML_LEGACY_RE);
    return found ? normalizeConfig(found) : cloneDefaultConfig();
  }

  function stripMetaFromText(text) {
    return String(text || '')
      .replace(MD_AUGMENT_RE, '')
      .replace(HTML_AUGMENT_RE, '')
      .replace(MD_LEGACY_RE, '')
      .replace(HTML_LEGACY_RE, '');
  }

  function serializeMetaForDocType(cfg, docType) {
    const clean = normalizeConfig(cfg);
    const hasItems = Object.keys(clean.items).length > 0;
    const isDefaultOff = !clean.enabled && !clean.wordbankUrn && clean.hiddenWords.length === 0 && !hasItems && !clean.glossaryBox.enabled;
    if (isDefaultOff) return '';
    const json = JSON.stringify(clean);
    if (String(docType || '').toLowerCase() === 'html') {
      return '\n<script type="application/json" data-cmt-augment="true">' + json.replace(/<\/script>/gi, '<\\/script>') + '</script>\n';
    }
    return '\n<!-- cmt-augment: ' + json.replace(/-->/g, '--\\u003e') + ' -->\n';
  }

  function applyConfigToEditorText(text, docType) {
    const stripped = stripMetaFromText(text).replace(/\s+$/, '');
    const meta = serializeMetaForDocType(_config, docType);
    return meta ? (stripped + '\n' + meta) : stripped;
  }

  function persistConfigToEditor() {
    try {
      if (global.mdEditor && typeof global.mdEditor.getValue === 'function' && typeof global.mdEditor.setValue === 'function') {
        const cur = global.mdEditor.getValue();
        const docType = typeof global.currentDocType === 'string' ? global.currentDocType : 'md';
        const next = applyConfigToEditorText(cur, docType);
        if (next !== cur) {
          const pos = global.mdEditor.getPosition ? global.mdEditor.getPosition() : null;
          const model = global.mdEditor.getModel ? global.mdEditor.getModel() : null;
          if (model && global.mdEditor.executeEdits) {
            global.mdEditor.executeEdits('de-augment-meta', [{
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

  function applyProfile(name) {
    const prof = HANDOUT_PROFILES[name];
    if (!prof) return false;
    _config.activeProfile = name;
    _config.enabled = Boolean(prof.enabled);
    if (prof.layers) {
      LAYER_KEYS.forEach(k => {
        if (!prof.layers[k]) return;
        _config.layers[k].enabled = Boolean(prof.layers[k].enabled);
        if (DISPLAY_MODES.includes(prof.layers[k].display)) {
          _config.layers[k].display = prof.layers[k].display;
        }
      });
    }
    if (prof.glossaryBox) {
      _config.glossaryBox.enabled = Boolean(prof.glossaryBox.enabled);
      if (prof.glossaryBox.position) _config.glossaryBox.position = prof.glossaryBox.position;
      if (prof.glossaryBox.sort) _config.glossaryBox.sort = prof.glossaryBox.sort;
    }
    return true;
  }

  function getActiveLayers() {
    return LAYER_KEYS.filter(k => _config.layers[k] && _config.layers[k].enabled);
  }

  function getLegacyConfigShape() {
    const active = getActiveLayers();
    const transLayer = _config.layers.translation;
    const defLayer = _config.layers.definition;
    const overrides = {};
    Object.keys(_config.items).forEach(k => {
      const it = _config.items[k];
      if (it.translation) overrides[k] = it.translation;
      else if (it.definition) overrides[k] = it.definition;
    });
    return Object.assign(JSON.parse(JSON.stringify(_config)), {
      targetField: transLayer.enabled ? transLayer.field : (defLayer.enabled ? 'definition' : transLayer.field),
      displayMode: active.some(k => _config.layers[k].display === 'footnotes') && !active.some(k => _config.layers[k].display === 'interlinear')
        ? 'footnotes'
        : 'interlinear',
      overrides
    });
  }

  function schedulePreviewRender() {
    if (_renderRaf) cancelAnimationFrame(_renderRaf);
    _renderRaf = requestAnimationFrame(() => {
      _renderRaf = 0;
      if (typeof global.renderPreview === 'function') global.renderPreview();
    });
  }

  function t(key, fallback) {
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

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function tokenize(str) {
    const tokens = [];
    const re = /[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu;
    let m;
    while ((m = re.exec(String(str || ''))) !== null) {
      tokens.push({ word: m[0], lower: m[0].toLowerCase(), start: m.index, end: m.index + m[0].length });
    }
    return tokens;
  }

  global.DeAugmentStore = {
    LAYER_KEYS,
    DISPLAY_MODES,
    STYLE_PRESETS,
    HANDOUT_PROFILES,
    cloneDefaultConfig,
    migrateV1ToV2,
    normalizeConfig,
    getConfig: () => _config,
    getConfigSnapshot: () => JSON.parse(JSON.stringify(_config)),
    getLegacyConfigShape,
    setConfig: (next) => { _config = normalizeConfig(next); return _config; },
    applyProfile,
    getActiveLayers,
    parseConfigFromText,
    stripMetaFromText,
    serializeMetaForDocType,
    applyConfigToEditorText,
    persistConfigToEditor,
    schedulePreviewRender,
    getTaggedQueue: () => _taggedQueue,
    getTagFilterLayer: () => _tagFilterLayer,
    setTagFilterLayer: (l) => { _tagFilterLayer = (l === 'all' || LAYER_KEYS.includes(l)) ? l : 'all'; },
    getInteractionMode: () => _interactionMode,
    setInteractionModeState: (m) => { _interactionMode = m; },
    t,
    esc,
    tokenize
  };
})(typeof window !== 'undefined' ? window : this);
