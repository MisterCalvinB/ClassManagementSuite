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

  var _syncing = false;
  var _rafId = 0;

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

  function readControlsIntoCss(currentCss) {
    if (!global.CssStudioParser) return currentCss;
    var val = function (id, fb) {
      var el = document.getElementById(id);
      return el ? el.value : fb;
    };

    var fs = val('csFontSize', '13');
    var lh = val('csLineHeight', '1.5');
    var ls = parseFloat(val('csLetterSpacing', '0'));
    var bw = val('csBorderWidth', '2');
    var br = val('csBorderRadius', '6');
    var shadowKey = val('csShadowPreset', 'neo-md');
    var shadow = SHADOW_MAP[shadowKey] || SHADOW_MAP['neo-md'];

    var nextCss = global.CssStudioParser.updateHeader(currentCss, {
      name: val('csMetaName', 'Custom Theme'),
      description: val('csMetaDesc', ''),
      category: 'Custom',
      tags: val('csMetaTags', 'custom')
    });

    nextCss = global.CssStudioParser.updateRootVars(nextCss, {
      '--exp-font-family': val('csFontFamily', "'Lexend', system-ui, sans-serif"),
      '--exp-font-size': fs + 'px',
      '--exp-line-height': lh,
      '--exp-letter-spacing': ls > 0 ? (ls + 'em') : 'normal',
      '--exp-bg-page': val('csBgPage', '#ffffff'),
      '--exp-bg-surface': val('csBgSurface', '#ffffff'),
      '--exp-bg-alt': val('csBgAlt', '#f8fafc'),
      '--exp-text-color': val('csTextColor', '#1e293b'),
      '--exp-text-muted': val('csTextMuted', '#64748b'),
      '--exp-border-color': val('csBorderColor', '#333333'),
      '--exp-border-width': bw + 'px',
      '--exp-border-radius': br + 'px',
      '--exp-border-radius-sm': Math.max(0, Math.round(parseFloat(br) / 2)) + 'px',
      '--exp-shadow': shadow,
      '--exp-shadow-sm': shadow === 'none' ? 'none' : '2px 2px 0 #555555',
      '--exp-accent-yellow': val('csAccentYellow', '#e2c96e'),
      '--exp-accent-green': val('csAccentGreen', '#6abf8e'),
      '--exp-accent-blue': val('csAccentBlue', '#5b8fcc'),
      '--exp-accent-coral': val('csAccentCoral', '#c96b6b'),
      '--exp-accent-purple': val('csAccentPurple', '#8b7cc2'),
      '--exp-table-th-bg': val('csTableThBg', '#f1f5f9'),
      '--exp-table-row-even': val('csTableRowEven', '#f8fafc'),
      '--exp-table-border-collapse': val('csTableCollapse', 'collapse')
    });

    nextCss = global.CssStudioParser.updatePageRule(nextCss, {
      size: val('csPageSize', 'A4'),
      orientation: val('csPageOrientation', 'portrait'),
      margin: val('csPageMargin', '14mm')
    });

    // Update live range value badges
    var fsOut = document.getElementById('csFontSizeVal');
    if (fsOut) fsOut.textContent = fs + 'px';
    var lhOut = document.getElementById('csLineHeightVal');
    if (lhOut) lhOut.textContent = lh;
    var lsOut = document.getElementById('csLetterSpacingVal');
    if (lsOut) lsOut.textContent = ls > 0 ? (ls + 'em') : 'normal';
    var bwOut = document.getElementById('csBorderWidthVal');
    if (bwOut) bwOut.textContent = bw + 'px';
    var brOut = document.getElementById('csBorderRadiusVal');
    if (brOut) brOut.textContent = br + 'px';

    return nextCss;
  }

  function scheduleUpdate(getCssFn, applyCssFn) {
    if (_syncing) return;
    if (_rafId) cancelAnimationFrame(_rafId);
    _rafId = requestAnimationFrame(function () {
      _rafId = 0;
      var updated = readControlsIntoCss(getCssFn());
      applyCssFn(updated, 'visual');
    });
  }

  global.CssStudioVisual = {
    syncFromCss: syncFromCss,
    readControlsIntoCss: readControlsIntoCss,
    scheduleUpdate: scheduleUpdate
  };
})(window);
