/**
 * js/document-editor/augment/augment-panel.js
 * Side panel UI controller for Word Annotations:
 * - Handout Profile quick-switch pills (Clean / Scaffolded / IPA / Glossary / Full)
 * - 4 Layer cards (Translation, Definition, IPA, Grammar Form)
 * - Global spacing & typography controls
 * - Auto-generated Glossary Box settings
 * - Tag Mode, Individual Tags Edit, and Identify & Autofill buttons
 */
(function (global) {
  'use strict';

  const Store = () => global.DeAugmentStore;
  const Db = () => global.DeAugmentDb;
  const Render = () => global.DeAugmentRender;
  const Tag = () => global.DeAugmentTag;

  const SP_APP_ID = 'document-editor-annotations';
  const SP_PANEL_ID = 'annotations';

  let _wired = false;

  function _getEl(id) {
    if (global.SidePanelController && typeof global.SidePanelController.getEl === 'function') {
      const el = global.SidePanelController.getEl(id);
      if (el) return el;
    }
    return document.getElementById(id);
  }

  function _getOverlay() {
    return document.getElementById('de-gloss-modal') || _getEl('de-gloss-panel');
  }

  function _isDetached() {
    return Boolean(
      global.SidePanelController &&
      typeof global.SidePanelController.isDetached === 'function' &&
      global.SidePanelController.isDetached(SP_APP_ID + ':' + SP_PANEL_ID)
    );
  }

  function syncControls() {
    const cfg = Store().getConfig();
    const t = Store().t;
    const esc = Store().esc;
    const panel = _getEl('de-gloss-panel');
    const badge = document.getElementById('de-gloss-toggle-badge');
    if (badge) {
      badge.hidden = !cfg.enabled;
      const n = Store().getActiveLayers().length;
      badge.textContent = cfg.enabled ? (n > 0 ? String(n) : 'ON') : '';
    }
    if (!panel) return;

    const enableChk = _getEl('de-gloss-enabled');
    if (enableChk) enableChk.checked = cfg.enabled;

    panel.querySelectorAll('[data-aug-profile]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-aug-profile') === cfg.activeProfile);
    });

    const wbSel = _getEl('de-gloss-wordbank-select');
    if (wbSel) {
      const activeUrn = Db().getActiveWordbankUrn();
      const linked = Db().getLinkedWordbanks();
      const avail = Db().getAvailableWordbanks();
      const opts = ['<option value="">' + esc(t('deGlossSelectWordbank', '-- Select wordbank --')) + '</option>'];
      const seen = new Set();
      if (linked.length) {
        opts.push('<optgroup label="' + esc(t('deGlossLinkedGroup', 'Linked to document')) + '">');
        linked.forEach(wb => { seen.add(wb.urn); opts.push('<option value="' + esc(wb.urn) + '">' + esc(wb.label) + '</option>'); });
        opts.push('</optgroup>');
      }
      const others = avail.filter(wb => !seen.has(wb.urn));
      if (others.length) {
        opts.push('<optgroup label="' + esc(t('deGlossAllWordbanksGroup', 'All wordbanks')) + '">');
        others.forEach(wb => { opts.push('<option value="' + esc(wb.urn) + '">' + esc(wb.label) + '</option>'); });
        opts.push('</optgroup>');
      }
      wbSel.innerHTML = opts.join('');
      wbSel.value = activeUrn;
    }

    const srcSel = _getEl('de-gloss-source-field');
    const occSel = _getEl('de-gloss-occurrence');
    if (srcSel) srcSel.value = cfg.sourceField;
    if (occSel) occSel.value = cfg.occurrenceMode;

    // 4 Layer Cards
    Store().LAYER_KEYS.forEach(k => {
      const layer = cfg.layers[k];
      if (!layer) return;
      const chk = _getEl('de-aug-layer-' + k + '-on');
      const disp = _getEl('de-aug-layer-' + k + '-display');
      const color = _getEl('de-aug-layer-' + k + '-color');
      const card = panel.querySelector('[data-aug-layer-card="' + k + '"]');
      if (chk) chk.checked = Boolean(layer.enabled);
      if (disp) disp.value = layer.display;
      if (color) color.value = layer.color;
      if (card) card.classList.toggle('is-enabled', Boolean(layer.enabled));
    });
    const transFieldSel = _getEl('de-aug-layer-translation-field');
    if (transFieldSel) transFieldSel.value = cfg.layers.translation.field || 'french';

    // Glossary box
    const glOn = _getEl('de-aug-glossary-enabled');
    const glPos = _getEl('de-aug-glossary-position');
    const glSort = _getEl('de-aug-glossary-sort');
    if (glOn) glOn.checked = Boolean(cfg.glossaryBox.enabled);
    if (glPos) glPos.value = cfg.glossaryBox.position;
    if (glSort) glSort.value = cfg.glossaryBox.sort;

    // Style & typography
    const s = cfg.style;
    const setVal = (id, v) => { const el = _getEl(id); if (el) el.value = v; };
    const setText = (id, txt) => { const el = _getEl(id); if (el) el.textContent = txt; };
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
    const boldBtn = _getEl('de-gloss-btn-bold');
    const italicBtn = _getEl('de-gloss-btn-italic');
    if (boldBtn) boldBtn.classList.toggle('active', s.fontWeight === 'bold' || s.fontWeight === '600');
    if (italicBtn) italicBtn.classList.toggle('active', s.fontStyle === 'italic');
    panel.querySelectorAll('[data-gloss-preset]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-gloss-preset') === s.preset);
    });

    const statusEl = _getEl('de-gloss-status');
    if (statusEl) {
      const entryCount = Db().getLoadedEntries().length;
      const itemCount = Object.keys(cfg.items || {}).length;
      const hiddenCount = cfg.hiddenWords.length;
      const parts = [];
      if (entryCount) parts.push(entryCount + ' DB');
      if (itemCount) parts.push(itemCount + ' doc');
      if (hiddenCount) parts.push(hiddenCount + ' hidden');
      statusEl.textContent = parts.length ? parts.join(' · ') : t('deGlossNoEntriesHint', 'Tag words or link a wordbank to get started.');
    }

    const resetBtn = _getEl('de-gloss-reset-overrides');
    if (resetBtn) {
      resetBtn.disabled = cfg.hiddenWords.length === 0 && Object.keys(cfg.items || {}).length === 0;
    }
  }

  function wire() {
    if (_wired) return;
    const panel = _getEl('de-gloss-panel');
    if (!panel) return;
    _wired = true;

    const persistAndRender = () => {
      Db().invalidateIndex();
      Store().persistConfigToEditor();
      syncControls();
      Store().schedulePreviewRender();
    };

    const toggleBtn = document.getElementById('btn-toggle-gloss-panel');
    if (toggleBtn) toggleBtn.addEventListener('click', togglePanel);

    const overlay = document.getElementById('de-gloss-modal');
    if (overlay) {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay && overlay.classList.contains('cmt-sp-mode-modal')) {
          closePanel();
        }
      });
    }

    const closeBtn = _getEl('de-gloss-close-btn');
    if (closeBtn) closeBtn.addEventListener('click', closePanel);

    const enableChk = _getEl('de-gloss-enabled');
    if (enableChk) {
      enableChk.addEventListener('change', () => {
        Store().getConfig().enabled = enableChk.checked;
        Store().getConfig().activeProfile = 'custom';
        persistAndRender();
      });
    }

    // Handout profile pills
    panel.querySelectorAll('[data-aug-profile]').forEach(btn => {
      btn.addEventListener('click', () => {
        const name = btn.getAttribute('data-aug-profile');
        if (Store().applyProfile(name)) persistAndRender();
      });
    });

    // Wordbank & source
    const wbSel = _getEl('de-gloss-wordbank-select');
    if (wbSel) {
      wbSel.addEventListener('change', async () => {
        const urn = wbSel.value;
        if (urn) await Db().linkWordbankToCurrentDoc(urn);
        else {
          Store().getConfig().wordbankUrn = '';
          Db().clearLoadedState();
          persistAndRender();
        }
      });
    }
    const srcSel = _getEl('de-gloss-source-field');
    if (srcSel) srcSel.addEventListener('change', () => { Store().getConfig().sourceField = srcSel.value; persistAndRender(); });
    const occSel = _getEl('de-gloss-occurrence');
    if (occSel) occSel.addEventListener('change', () => { Store().getConfig().occurrenceMode = occSel.value; persistAndRender(); });

    // 4 Layer controls
    Store().LAYER_KEYS.forEach(k => {
      const chk = _getEl('de-aug-layer-' + k + '-on');
      const disp = _getEl('de-aug-layer-' + k + '-display');
      const color = _getEl('de-aug-layer-' + k + '-color');
      if (chk) chk.addEventListener('change', () => {
        const cfg = Store().getConfig();
        cfg.layers[k].enabled = chk.checked;
        if (chk.checked && !cfg.enabled) cfg.enabled = true;
        cfg.activeProfile = 'custom';
        persistAndRender();
      });
      if (disp) disp.addEventListener('change', () => {
        Store().getConfig().layers[k].display = disp.value;
        Store().getConfig().activeProfile = 'custom';
        persistAndRender();
      });
      if (color) {
        color.addEventListener('input', () => {
          Store().getConfig().layers[k].color = color.value;
          Render().applyLiveStyleVarsAll();
        });
        color.addEventListener('change', () => {
          Store().getConfig().activeProfile = 'custom';
          Store().persistConfigToEditor();
        });
      }
    });
    const transFieldSel = _getEl('de-aug-layer-translation-field');
    if (transFieldSel) transFieldSel.addEventListener('change', () => {
      Store().getConfig().layers.translation.field = transFieldSel.value;
      persistAndRender();
    });

    // Glossary Box controls
    const glOn = _getEl('de-aug-glossary-enabled');
    const glPos = _getEl('de-aug-glossary-position');
    const glSort = _getEl('de-aug-glossary-sort');
    if (glOn) glOn.addEventListener('change', () => {
      const cfg = Store().getConfig();
      cfg.glossaryBox.enabled = glOn.checked;
      if (glOn.checked && !cfg.enabled) cfg.enabled = true;
      cfg.activeProfile = 'custom';
      persistAndRender();
    });
    if (glPos) glPos.addEventListener('change', () => { Store().getConfig().glossaryBox.position = glPos.value; persistAndRender(); });
    if (glSort) glSort.addEventListener('change', () => { Store().getConfig().glossaryBox.sort = glSort.value; persistAndRender(); });

    // Typography sliders & presets
    const bindStyleRange = (id, styleKey, valId, fmt) => {
      const el = _getEl(id);
      if (!el) return;
      el.addEventListener('input', () => {
        const s = Store().getConfig().style;
        s[styleKey] = parseFloat(el.value);
        s.preset = 'custom';
        const valEl = _getEl(valId);
        if (valEl) valEl.textContent = fmt(s[styleKey]);
        Render().applyLiveStyleVarsAll();
      });
      el.addEventListener('change', () => {
        Store().persistConfigToEditor();
        syncControls();
        if (styleKey === 'lineHeight' || styleKey === 'fontSizeEm' || styleKey === 'offsetEm') Store().schedulePreviewRender();
      });
    };
    bindStyleRange('de-gloss-font-size', 'fontSizeEm', 'de-gloss-font-size-val', v => Math.round(v * 100) + '%');
    bindStyleRange('de-gloss-line-height', 'lineHeight', 'de-gloss-line-height-val', v => Number(v).toFixed(2));
    bindStyleRange('de-gloss-offset', 'offsetEm', 'de-gloss-offset-val', v => Number(v).toFixed(2) + 'em');
    bindStyleRange('de-gloss-opacity', 'opacity', 'de-gloss-opacity-val', v => Math.round(v * 100) + '%');

    const fontSel = _getEl('de-gloss-font-family');
    if (fontSel) fontSel.addEventListener('change', () => {
      Store().getConfig().style.fontFamily = fontSel.value;
      Store().getConfig().style.preset = 'custom';
      Render().applyLiveStyleVarsAll();
      Store().persistConfigToEditor();
      syncControls();
    });
    const decorSel = _getEl('de-gloss-decor');
    if (decorSel) decorSel.addEventListener('change', () => {
      Store().getConfig().style.decoration = decorSel.value;
      Store().getConfig().style.preset = 'custom';
      Render().applyLiveStyleVarsAll();
      Store().persistConfigToEditor();
      syncControls();
    });
    const colorInput = _getEl('de-gloss-color');
    if (colorInput) {
      colorInput.addEventListener('input', () => {
        Store().getConfig().style.color = colorInput.value;
        Store().getConfig().style.preset = 'custom';
        Render().applyLiveStyleVarsAll();
      });
      colorInput.addEventListener('change', () => { Store().persistConfigToEditor(); syncControls(); });
    }
    const boldBtn = _getEl('de-gloss-btn-bold');
    if (boldBtn) boldBtn.addEventListener('click', () => {
      const s = Store().getConfig().style;
      s.fontWeight = (s.fontWeight === 'bold') ? 'normal' : 'bold';
      s.preset = 'custom';
      Render().applyLiveStyleVarsAll();
      Store().persistConfigToEditor();
      syncControls();
    });
    const italicBtn = _getEl('de-gloss-btn-italic');
    if (italicBtn) italicBtn.addEventListener('click', () => {
      const s = Store().getConfig().style;
      s.fontStyle = (s.fontStyle === 'italic') ? 'normal' : 'italic';
      s.preset = 'custom';
      Render().applyLiveStyleVarsAll();
      Store().persistConfigToEditor();
      syncControls();
    });
    panel.querySelectorAll('[data-gloss-preset]').forEach(btn => {
      btn.addEventListener('click', () => {
        const name = btn.getAttribute('data-gloss-preset');
        const preset = Store().STYLE_PRESETS[name];
        if (!preset) return;
        Store().getConfig().style = Object.assign({ preset: name }, preset);
        Render().applyLiveStyleVarsAll();
        Store().persistConfigToEditor();
        syncControls();
      });
    });

    // Action buttons
    const tagModeBtn = _getEl('de-gloss-tag-mode-btn');
    if (tagModeBtn) tagModeBtn.addEventListener('click', () => Tag().toggleTagMode());
    const indEditBtn = _getEl('de-gloss-individual-edit-btn');
    if (indEditBtn) indEditBtn.addEventListener('click', () => Tag().toggleIndividualEditMode());
    const identifyBtn = _getEl('de-gloss-identify-btn');
    if (identifyBtn) identifyBtn.addEventListener('click', () => {
      if (global.DeAugmentModal && typeof global.DeAugmentModal.open === 'function') global.DeAugmentModal.open({ source: 'scan' });
    });
    const resetBtn = _getEl('de-gloss-reset-overrides');
    if (resetBtn) resetBtn.addEventListener('click', () => {
      Store().getConfig().hiddenWords = [];
      Store().getConfig().items = {};
      persistAndRender();
    });

    Tag().bindPreviewEvents();
  }

  async function openPanel() {
    wire();
    if (_isDetached()) {
      global.SidePanelController.detach(SP_APP_ID, SP_PANEL_ID);
      return;
    }
    const overlay = _getOverlay();
    if (!overlay) return;
    await Db().refreshLinkedWordbanks();
    syncControls();
    overlay.hidden = false;
    const tb = document.getElementById('btn-toggle-gloss-panel');
    if (tb) tb.classList.add('active');
  }

  function closePanel() {
    if (_isDetached()) {
      global.SidePanelController.reattach(SP_APP_ID, SP_PANEL_ID, true);
    }
    const overlay = _getOverlay();
    if (overlay) overlay.hidden = true;
    const tb = document.getElementById('btn-toggle-gloss-panel');
    if (tb) tb.classList.remove('active');
  }

  async function togglePanel() {
    wire();
    if (_isDetached()) {
      global.SidePanelController.detach(SP_APP_ID, SP_PANEL_ID);
      return;
    }
    const overlay = _getOverlay();
    if (!overlay) return;
    if (overlay.hidden) {
      await openPanel();
    } else {
      closePanel();
    }
  }

  global.DeAugmentPanel = { syncControls, wire, openPanel, closePanel, togglePanel };
})(typeof window !== 'undefined' ? window : this);
