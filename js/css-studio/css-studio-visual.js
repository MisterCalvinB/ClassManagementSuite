/**
 * js/css-studio/css-studio-visual.js
 * Visual Designer controls for CSS Studio: syncs :root --exp-* variables,
 * metadata header, and @page rules two-way with CSS text.
 */
(function (global) {
  'use strict';

  var SHADOW_MAP = {
    'none': 'none',
    'soft': '0 2px 6px rgba(0,0,0,0.08)',
    'neo-sm': '2px 2px 0 #555555',
    'neo-md': '3px 3px 0 #555555',
    'neo-lg': '4px 4px 0 #333333'
  };

  var SHADOW_SM_MAP = {
    'none': 'none',
    'soft': '0 1px 3px rgba(0,0,0,0.06)',
    'neo-sm': '1px 1px 0 #555555',
    'neo-md': '2px 2px 0 #555555',
    'neo-lg': '3px 3px 0 #333333'
  };

  var _syncing = false;
  var _rafId = 0;
  var _pendingIds = Object.create(null);
  var _hasSpecificIds = false;

  function setVal(id, val) {
    var el = document.getElementById(id);
    if (!el) return;
    if (el.type === 'color') {
      var hex = toHex6(val);
      if (hex) el.value = hex;
    } else {
      el.value = val == null ? '' : String(val);
    }
  }

  function toHex6(colorStr) {
    var s = String(colorStr || '').trim();
    if (/^#[0-9a-f]{6}$/i.test(s)) return s;
    if (/^#[0-9a-f]{3}$/i.test(s)) {
      return '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
    }
    return null;
  }

  function detectShadowPreset(shadowVal) {
    var v = String(shadowVal || '').trim().toLowerCase();
    if (!v || v === 'none') return 'none';
    if (v.indexOf('rgba') !== -1 || v.indexOf('blur') !== -1) return 'soft';
    if (v.indexOf('4px') !== -1) return 'neo-lg';
    if (v.indexOf('2px') !== -1) return 'neo-sm';
    return 'neo-md';
  }

  function stripUnit(val, fallback) {
    var n = parseFloat(String(val || ''));
    return Number.isFinite(n) ? n : fallback;
  }

  function syncFromCss(cssText, isReadOnly) {
    if (!global.CssStudioParser) return;
    if (_rafId) {
      cancelAnimationFrame(_rafId);
      _rafId = 0;
    }
    _pendingIds = Object.create(null);
    _hasSpecificIds = false;
    _syncing = true;
    try {
      var meta = global.CssStudioParser.parseHeader(cssText);
      var vars = global.CssStudioParser.parseRootVars(cssText);
      var page = global.CssStudioParser.parsePageRule(cssText);

      setVal('csMetaName', meta.name);
      setVal('csMetaDesc', meta.description);
      setVal('csMetaTags', meta.tags);

      var ff = vars['--exp-font-family'] || '';
      var ffSelect = document.getElementById('csFontFamily');
      if (ffSelect) {
        var matched = false;
        for (var i = 0; i < ffSelect.options.length; i++) {
          if (ffSelect.options[i].value === ff) {
            ffSelect.selectedIndex = i;
            matched = true;
            break;
          }
        }
        if (!matched) {
          var lower = ff.toLowerCase();
          if (lower.indexOf('opendyslexic') !== -1) ffSelect.value = "'OpenDyslexic', 'Lexend', Verdana, sans-serif";
          else if (lower.indexOf('georgia') !== -1 || lower.indexOf('serif') !== -1) ffSelect.value = "'Georgia', 'Times New Roman', serif";
          else if (lower.indexOf('inter') !== -1) ffSelect.value = "'Inter', system-ui, sans-serif";
          else if (lower.indexOf('mono') !== -1 || lower.indexOf('courier') !== -1) ffSelect.value = "'Courier New', monospace";
          else ffSelect.value = "'Lexend', system-ui, -apple-system, sans-serif";
        }
      }

      var fs = stripUnit(vars['--exp-font-size'], 13);
      setVal('csFontSize', fs);
      var fsOut = document.getElementById('csFontSizeVal');
      if (fsOut) fsOut.textContent = fs + 'px';

      var lh = stripUnit(vars['--exp-line-height'], 1.5);
      setVal('csLineHeight', lh);
      var lhOut = document.getElementById('csLineHeightVal');
      if (lhOut) lhOut.textContent = String(lh);

      var ls = vars['--exp-letter-spacing'] === 'normal' ? 0 : stripUnit(vars['--exp-letter-spacing'], 0);
      setVal('csLetterSpacing', ls);
      var lsOut = document.getElementById('csLetterSpacingVal');
      if (lsOut) lsOut.textContent = ls === 0 ? 'normal' : (ls + 'em');

      setVal('csBgPage', vars['--exp-bg-page']);
      setVal('csBgSurface', vars['--exp-bg-surface']);
      setVal('csBgAlt', vars['--exp-bg-alt']);
      setVal('csTextColor', vars['--exp-text-color']);
      setVal('csTextMuted', vars['--exp-text-muted']);
      setVal('csBorderColor', vars['--exp-border-color']);

      var bw = stripUnit(vars['--exp-border-width'], 2);
      setVal('csBorderWidth', bw);
      var bwOut = document.getElementById('csBorderWidthVal');
      if (bwOut) bwOut.textContent = bw + 'px';

      var br = stripUnit(vars['--exp-border-radius'], 6);
      setVal('csBorderRadius', br);
      var brOut = document.getElementById('csBorderRadiusVal');
      if (brOut) brOut.textContent = br + 'px';

      setVal('csShadowPreset', detectShadowPreset(vars['--exp-shadow']));

      setVal('csAccentYellow', vars['--exp-accent-yellow']);
      setVal('csAccentGreen', vars['--exp-accent-green']);
      setVal('csAccentBlue', vars['--exp-accent-blue']);
      setVal('csAccentCoral', vars['--exp-accent-coral']);
      setVal('csAccentPurple', vars['--exp-accent-purple']);

      setVal('csTableThBg', vars['--exp-table-th-bg']);
      setVal('csTableRowEven', vars['--exp-table-row-even']);
      setVal('csTableCollapse', vars['--exp-table-border-collapse'] || 'collapse');

      setVal('csPageSize', page.size || 'A4');
      setVal('csPageOrientation', page.orientation || 'portrait');
      setVal('csPageMargin', page.margin || '14mm');

      var panel = document.getElementById('csVisualPane');
      if (panel) {
        var controls = panel.querySelectorAll('input, select, textarea');
        for (var j = 0; j < controls.length; j++) {
          controls[j].disabled = !!isReadOnly;
        }
      }
    } finally {
      _syncing = false;
    }
  }

  function readControlsIntoCss(currentCss, changedIds) {
    if (!global.CssStudioParser) return currentCss;
    var val = function (id, fb) {
      var el = document.getElementById(id);
      return el ? el.value : fb;
    };

    var hasFilter = Array.isArray(changedIds) && changedIds.length > 0;
    var changed = Object.create(null);
    if (hasFilter) {
      for (var i = 0; i < changedIds.length; i++) {
        changed[changedIds[i]] = true;
      }
    }
    var shouldUpdate = function (id) {
      return !hasFilter || !!changed[id];
    };

    var nextCss = currentCss || '';

    if (shouldUpdate('csMetaName') || shouldUpdate('csMetaDesc') || shouldUpdate('csMetaTags')) {
      var existingMeta = global.CssStudioParser.parseHeader(nextCss);
      nextCss = global.CssStudioParser.updateHeader(nextCss, {
        name: val('csMetaName', 'Custom Theme'),
        description: val('csMetaDesc', ''),
        category: existingMeta.category || 'Custom',
        tags: val('csMetaTags', 'custom')
      });
    }

    var nextVars = {};
    if (shouldUpdate('csFontFamily')) {
      nextVars['--exp-font-family'] = val('csFontFamily', "'Lexend', system-ui, sans-serif");
    }
    if (shouldUpdate('csFontSize')) {
      var fs = val('csFontSize', '13');
      nextVars['--exp-font-size'] = fs + 'px';
      var fsOut = document.getElementById('csFontSizeVal');
      if (fsOut) fsOut.textContent = fs + 'px';
    }
    if (shouldUpdate('csLineHeight')) {
      var lh = val('csLineHeight', '1.5');
      nextVars['--exp-line-height'] = lh;
      var lhOut = document.getElementById('csLineHeightVal');
      if (lhOut) lhOut.textContent = lh;
    }
    if (shouldUpdate('csLetterSpacing')) {
      var ls = parseFloat(val('csLetterSpacing', '0'));
      nextVars['--exp-letter-spacing'] = ls > 0 ? (ls + 'em') : 'normal';
      var lsOut = document.getElementById('csLetterSpacingVal');
      if (lsOut) lsOut.textContent = ls > 0 ? (ls + 'em') : 'normal';
    }
    if (shouldUpdate('csBgPage')) nextVars['--exp-bg-page'] = val('csBgPage', '#ffffff');
    if (shouldUpdate('csBgSurface')) nextVars['--exp-bg-surface'] = val('csBgSurface', '#ffffff');
    if (shouldUpdate('csBgAlt')) nextVars['--exp-bg-alt'] = val('csBgAlt', '#f8fafc');
    if (shouldUpdate('csTextColor')) nextVars['--exp-text-color'] = val('csTextColor', '#1e293b');
    if (shouldUpdate('csTextMuted')) nextVars['--exp-text-muted'] = val('csTextMuted', '#64748b');
    if (shouldUpdate('csBorderColor')) nextVars['--exp-border-color'] = val('csBorderColor', '#333333');
    if (shouldUpdate('csBorderWidth')) {
      var bw = val('csBorderWidth', '2');
      nextVars['--exp-border-width'] = bw + 'px';
      var bwOut = document.getElementById('csBorderWidthVal');
      if (bwOut) bwOut.textContent = bw + 'px';
    }
    if (shouldUpdate('csBorderRadius')) {
      var br = val('csBorderRadius', '6');
      nextVars['--exp-border-radius'] = br + 'px';
      nextVars['--exp-border-radius-sm'] = Math.max(0, Math.round(parseFloat(br) / 2)) + 'px';
      var brOut = document.getElementById('csBorderRadiusVal');
      if (brOut) brOut.textContent = br + 'px';
    }
    if (shouldUpdate('csShadowPreset')) {
      var shadowKey = val('csShadowPreset', 'neo-md');
      nextVars['--exp-shadow'] = SHADOW_MAP[shadowKey] || SHADOW_MAP['neo-md'];
      nextVars['--exp-shadow-sm'] = SHADOW_SM_MAP[shadowKey] || SHADOW_SM_MAP['neo-md'];
    }
    if (shouldUpdate('csAccentYellow')) nextVars['--exp-accent-yellow'] = val('csAccentYellow', '#e2c96e');
    if (shouldUpdate('csAccentGreen')) nextVars['--exp-accent-green'] = val('csAccentGreen', '#6abf8e');
    if (shouldUpdate('csAccentBlue')) nextVars['--exp-accent-blue'] = val('csAccentBlue', '#5b8fcc');
    if (shouldUpdate('csAccentCoral')) nextVars['--exp-accent-coral'] = val('csAccentCoral', '#c96b6b');
    if (shouldUpdate('csAccentPurple')) nextVars['--exp-accent-purple'] = val('csAccentPurple', '#8b7cc2');
    if (shouldUpdate('csTableThBg')) nextVars['--exp-table-th-bg'] = val('csTableThBg', '#f1f5f9');
    if (shouldUpdate('csTableRowEven')) nextVars['--exp-table-row-even'] = val('csTableRowEven', '#f8fafc');
    if (shouldUpdate('csTableCollapse')) nextVars['--exp-table-border-collapse'] = val('csTableCollapse', 'collapse');

    if (Object.keys(nextVars).length > 0) {
      nextCss = global.CssStudioParser.updateRootVars(nextCss, nextVars);
    }

    if (shouldUpdate('csPageSize') || shouldUpdate('csPageOrientation') || shouldUpdate('csPageMargin')) {
      nextCss = global.CssStudioParser.updatePageRule(nextCss, {
        size: val('csPageSize', 'A4'),
        orientation: val('csPageOrientation', 'portrait'),
        margin: val('csPageMargin', '14mm')
      });
    }

    return nextCss;
  }

  function scheduleUpdate(getCssFn, applyCssFn, controlId) {
    if (_syncing) return;
    if (controlId) {
      _pendingIds[controlId] = true;
      _hasSpecificIds = true;
    } else {
      _hasSpecificIds = false;
    }
    if (_rafId) cancelAnimationFrame(_rafId);
    _rafId = requestAnimationFrame(function () {
      _rafId = 0;
      var ids = _hasSpecificIds ? Object.keys(_pendingIds) : null;
      _pendingIds = Object.create(null);
      _hasSpecificIds = false;
      var updated = readControlsIntoCss(getCssFn(), ids);
      applyCssFn(updated, 'visual');
    });
  }

  global.CssStudioVisual = {
    syncFromCss: syncFromCss,
    readControlsIntoCss: readControlsIntoCss,
    scheduleUpdate: scheduleUpdate
  };
})(window);
