/**
 * js/css-studio/css-studio-inspector.js
 * Interactive preview element picker, highlighter, and live CSS rule inspector
 * for CSS Studio (#csPreviewIframe).
 */
(function (global) {
  'use strict';

  var _state = {
    iframe: null,
    selectedEl: null,
    hoveredEl: null,
    tagLabel: '<elem>',
    computedColors: null,
    selector: '',
    candidates: [],
    matchingRules: [],
    influences: null,
    activeTab: 'edit',
    computedFilter: '',
    important: false,
    drawerOpen: true,
    getCss: null,
    isCustom: null,
    onApplyCss: null,
    onJumpToCss: null,
    onToast: null
  };

  function tr(key, fallback) {
    if (typeof global.t === 'function') {
      var v = global.t(key);
      if (v && v !== key) return v;
    }
    return fallback !== undefined ? fallback : key;
  }

  function stripImportant(val) {
    if (!val || typeof val !== 'string') return { value: '', isImportant: false };
    var isImp = /\s*!important\s*$/i.test(val);
    return { value: val.replace(/\s*!important\s*$/i, '').trim(), isImportant: isImp };
  }

  function formatWithImportant(val, makeImportant) {
    var cleaned = stripImportant(val).value;
    if (!cleaned) return '';
    return makeImportant ? (cleaned + ' !important') : cleaned;
  }

  function normalizeHexColor(val) {
    if (!val || typeof val !== 'string') return null;
    var v = val.trim().toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(v)) return v;
    if (/^#[0-9a-f]{3}$/.test(v)) {
      return '#' + v[1] + v[1] + v[2] + v[2] + v[3] + v[3];
    }
    var m = v.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
    if (m) {
      var r = Math.max(0, Math.min(255, parseInt(m[1], 10))).toString(16).padStart(2, '0');
      var g = Math.max(0, Math.min(255, parseInt(m[2], 10))).toString(16).padStart(2, '0');
      var b = Math.max(0, Math.min(255, parseInt(m[3], 10))).toString(16).padStart(2, '0');
      return '#' + r + g + b;
    }
    return null;
  }

  function parseCssRules(cssText) {
    var rules = [];
    if (!cssText) return rules;
    var clean = String(cssText).replace(/\/\*[\s\S]*?\*\//g, function (m) {
      return m.replace(/[^\n]/g, ' ');
    });
    var len = clean.length;
    var i = 0;
    var line = 1;

    while (i < len) {
      while (i < len && /\s/.test(clean[i])) {
        if (clean[i] === '\n') line++;
        i++;
      }
      if (i >= len) break;

      var selStartLine = line;
      var braceIdx = clean.indexOf('{', i);
      if (braceIdx === -1) break;

      var selector = clean.slice(i, braceIdx).trim();
      for (var k = i; k < braceIdx; k++) {
        if (clean[k] === '\n') line++;
      }

      if (selector.charAt(0) === '@') {
        var depth = 1;
        var j = braceIdx + 1;
        while (j < len && depth > 0) {
          if (clean[j] === '\n') line++;
          else if (clean[j] === '{') depth++;
          else if (clean[j] === '}') depth--;
          j++;
        }
        i = j;
        continue;
      }

      var bodyStart = braceIdx + 1;
      var bodyEnd = bodyStart;
      var d = 1;
      while (bodyEnd < len && d > 0) {
        if (clean[bodyEnd] === '\n') line++;
        else if (clean[bodyEnd] === '{') d++;
        else if (clean[bodyEnd] === '}') d--;
        bodyEnd++;
      }
      var endLine = line;
      var body = cssText.slice(bodyStart, Math.max(bodyStart, bodyEnd - 1));
      if (selector) {
        rules.push({
          selector: selector,
          body: body,
          startLine: selStartLine,
          endLine: endLine
        });
      }
      i = bodyEnd;
    }
    return rules;
  }

  function parseDeclarations(bodyStr) {
    var decls = new Map();
    if (!bodyStr) return decls;
    var cleaned = bodyStr.replace(/\/\*[\s\S]*?\*\//g, '');
    var parts = cleaned.split(';');
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i].trim();
      if (!part) continue;
      var colonIdx = part.indexOf(':');
      if (colonIdx <= 0) continue;
      var prop = part.slice(0, colonIdx).trim().toLowerCase();
      var value = part.slice(colonIdx + 1).trim();
      if (prop) decls.set(prop, value);
    }
    return decls;
  }

  function findExactRule(selector, cssText) {
    var target = String(selector || '').trim();
    if (!target || !cssText) return null;
    var rules = parseCssRules(cssText);
    for (var i = 0; i < rules.length; i++) {
      if (rules[i].selector.trim() === target) return rules[i];
    }
    return null;
  }

  function findMatchingRules(el, cssText) {
    if (!el || !cssText) return [];
    var rules = (global.CssCascadeInspector && typeof global.CssCascadeInspector.parseCssRulesRecursive === 'function')
      ? global.CssCascadeInspector.parseCssRulesRecursive(cssText)
      : parseCssRules(cssText);
    var matched = [];
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i];
      var sels = r.selector.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      for (var j = 0; j < sels.length; j++) {
        var matchedSel = false;
        try {
          if (el.matches(sels[j])) {
            matchedSel = true;
          } else {
            var clean = sels[j].replace(/::?[a-zA-Z-]+(?:\([^)]*\))?/g, '').trim();
            if (clean && el.matches(clean)) {
              matchedSel = true;
            }
          }
          if (matchedSel) {
            matched.push({
              selector: r.selector,
              matchedSelector: sels[j],
              body: r.body,
              startLine: r.startLine,
              endLine: r.endLine,
              isDirect: sels[j] === _state.selector
            });
            break;
          }
        } catch (_) {}
      }
    }
    return matched;
  }

  function updateCssRuleInText(cssText, selector, prop, value, makeImportant) {
    var sel = String(selector || '').trim();
    if (!sel) return cssText;
    var existing = findExactRule(sel, cssText);
    var lines = cssText ? cssText.split('\n') : [''];

    if (existing) {
      var startIdx = existing.startLine - 1;
      var endIdx = existing.endLine - 1;
      var decls = parseDeclarations(existing.body);
      if (value === '' || value === null || value === undefined) {
        decls.delete(prop.toLowerCase());
      } else {
        decls.set(prop.toLowerCase(), formatWithImportant(String(value), !!makeImportant));
      }
      if (decls.size === 0) {
        lines.splice(startIdx, endIdx - startIdx + 1);
        return lines.join('\n').replace(/\n{3,}/g, '\n\n');
      }
      var bodyLines = [];
      decls.forEach(function (v, k) {
        bodyLines.push('  ' + k + ': ' + v + ';');
      });
      var replacement = sel + ' {\n' + bodyLines.join('\n') + '\n}';
      lines.splice(startIdx, endIdx - startIdx + 1, replacement);
      return lines.join('\n');
    }

    if (value === '' || value === null || value === undefined) return cssText;
    var formattedVal = formatWithImportant(String(value), !!makeImportant);
    var prefix = cssText && !cssText.endsWith('\n') ? '\n\n' : (cssText ? '\n' : '');
    return (cssText || '') + prefix + sel + ' {\n  ' + prop.toLowerCase() + ': ' + formattedVal + ';\n}\n';
  }

  function toggleRuleImportantInText(cssText, selector, makeImportant) {
    var sel = String(selector || '').trim();
    if (!sel || !cssText) return cssText;
    var existing = findExactRule(sel, cssText);
    if (!existing) return cssText;
    var decls = parseDeclarations(existing.body);
    if (decls.size === 0) return cssText;
    var lines = cssText.split('\n');
    var bodyLines = [];
    decls.forEach(function (v, k) {
      bodyLines.push('  ' + k + ': ' + formatWithImportant(v, !!makeImportant) + ';');
    });
    var replacement = sel + ' {\n' + bodyLines.join('\n') + '\n}';
    lines.splice(existing.startLine - 1, existing.endLine - existing.startLine + 1, replacement);
    return lines.join('\n');
  }

  function _specificityScore(sel) {
    if (global.CssCascadeInspector && typeof global.CssCascadeInspector.computeSpecificity === 'function') {
      var sp = global.CssCascadeInspector.computeSpecificity(sel);
      if (Array.isArray(sp)) return (sp[0] * 10000) + (sp[1] * 100) + sp[2];
    }
    var s = String(sel || '');
    var ids = (s.match(/#[a-zA-Z_-][\w-]*/g) || []).length;
    var cls = (s.match(/\.[a-zA-Z_-][\w-]*/g) || []).length;
    return (ids * 10000) + (cls * 100) + 1;
  }

  function buildSelectorCandidates(el, matchingRules) {
    var candidates = [];
    var seen = new Set();
    function add(s) {
      if (s && !seen.has(s)) {
        seen.add(s);
        candidates.push(s);
      }
    }
    if (!el || !el.tagName) return candidates;
    var tag = el.tagName.toLowerCase();
    var isHtml = tag === 'html';

    if (Array.isArray(matchingRules)) {
      var sortedRules = matchingRules.filter(function (r) {
        var ms = (r.matchedSelector || '').trim();
        if (!ms || ms === '*') return false;
        if (!isHtml && (ms === ':root' || ms === 'html')) return false;
        return true;
      }).slice().sort(function (a, b) {
        var sa = _specificityScore(a.matchedSelector);
        var sb = _specificityScore(b.matchedSelector);
        if (sb !== sa) return sb - sa;
        return (b.startLine || 0) - (a.startLine || 0);
      });
      sortedRules.forEach(function (r) {
        add(r.matchedSelector);
      });
    }
    if (el.id) add('#' + el.id);
    var classes = Array.from(el.classList || []).filter(function (c) {
      return c && c.indexOf('cs-') !== 0 && c.indexOf('cmt-') !== 0;
    });

    if (classes.length > 0) {
      classes.forEach(function (c) { add('.' + c); });
      if (classes.length > 1) add('.' + classes.join('.'));
      add(tag + '.' + classes[0]);
    }

    var parent = el.parentElement;
    if (parent && parent.tagName && parent.tagName.toLowerCase() !== 'body' && parent.tagName.toLowerCase() !== 'html') {
      var pClasses = Array.from(parent.classList || []).filter(function (c) {
        return c && c.indexOf('cs-') !== 0 && c.indexOf('cmt-') !== 0;
      });
      if (pClasses.length > 0) {
        if (classes.length > 0) add('.' + pClasses[0] + ' .' + classes[0]);
        else add('.' + pClasses[0] + ' ' + tag);
      }
    }

    add(tag);
    return candidates;
  }

  function ensureOverlayStyle(doc) {
    if (!doc || !doc.head) return;
    if (doc.getElementById('cmt-inspector-overlay-style')) return;
    var style = doc.createElement('style');
    style.id = 'cmt-inspector-overlay-style';
    style.textContent = [
      '[data-cs-hover="1"] { outline: 2px dashed #5b8fcc !important; outline-offset: 2px !important; cursor: crosshair !important; }',
      '[data-cs-selected="1"] { outline: 2.5px solid #e2c96e !important; outline-offset: 2px !important; box-shadow: 0 0 0 4px rgba(226, 201, 110, 0.28) !important; }'
    ].join('\n');
    doc.head.appendChild(style);
  }

  function clearHover() {
    if (_state.hoveredEl) {
      try { _state.hoveredEl.removeAttribute('data-cs-hover'); } catch (_) {}
      _state.hoveredEl = null;
    }
  }

  function clearSelection() {
    clearHover();
    if (_state.selectedEl) {
      try { _state.selectedEl.removeAttribute('data-cs-selected'); } catch (_) {}
      _state.selectedEl = null;
    }
    _state.selector = '';
    _state.candidates = [];
    _state.matchingRules = [];
    _state.influences = null;
    _state.tagLabel = '<elem>';
    _state.computedColors = null;
    renderInfluencesUI();
    var pill = document.getElementById('csInspectorPill');
    if (pill) pill.hidden = true;
    if (global.CssStudioEditor && typeof global.CssStudioEditor.highlightRules === 'function') {
      global.CssStudioEditor.highlightRules([]);
    }
    if (global.CssStudioDetach && global.CssStudioDetach.isDetached()) {
      global.CssStudioDetach.notifyClearSelection();
    }
  }

  function renderSelectorChips() {
    var wrap = document.getElementById('csInspChips');
    if (!wrap) return;
    var cssText = typeof _state.getCss === 'function' ? _state.getCss() : '';
    wrap.innerHTML = '';
    _state.candidates.forEach(function (sel) {
      var existing = findExactRule(sel, cssText);
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cs-insp-chip' + (existing ? ' has-rule' : '') + (sel === _state.selector ? ' active' : '');
      btn.textContent = sel;
      btn.title = existing
        ? tr('csInspChipExistingTitle', 'Existing CSS rule (click to edit)')
        : tr('csInspChipNewTitle', 'New selector suggestion (click to target)');
      btn.setAttribute('data-insp-sel', sel);
      wrap.appendChild(btn);
    });
  }

  function populateDrawerFromRule() {
    var cssText = typeof _state.getCss === 'function' ? _state.getCss() : '';
    var rule = findExactRule(_state.selector, cssText);
    var decls = rule ? parseDeclarations(rule.body) : new Map();

    var statusEl = document.getElementById('csInspRuleStatus');
    if (statusEl) {
      if (rule) {
        statusEl.className = 'cs-insp-rule-status existing';
        statusEl.textContent = tr('csInspRuleExisting', 'Existing') + (rule.startLine ? ' L' + rule.startLine : '');
      } else {
        statusEl.className = 'cs-insp-rule-status is-new';
        statusEl.textContent = tr('csInspRuleNew', 'New rule');
      }
    }

    var anyImp = false;
    decls.forEach(function (v) {
      if (stripImportant(v).isImportant) anyImp = true;
    });
    _state.important = anyImp;
    var impBtn = document.getElementById('csInspImpBtn');
    if (impBtn) {
      impBtn.classList.toggle('active', anyImp);
      impBtn.setAttribute('aria-pressed', String(anyImp));
    }

    var cs = null;
    if (_state.selectedEl && _state.iframe && _state.iframe.contentWindow) {
      try { cs = _state.iframe.contentWindow.getComputedStyle(_state.selectedEl); } catch (_) {}
    }

    var getClean = function (prop) { return stripImportant(decls.get(prop) || '').value; };
    var setVal = function (id, prop, computedHint) {
      var el = document.getElementById(id);
      if (!el) return;
      var val = getClean(prop);
      if (document.activeElement !== el) {
        el.value = val;
      }
      if (el.tagName === 'INPUT') {
        if (!val && computedHint) {
          el.placeholder = computedHint;
        } else if (el.dataset.defaultPh) {
          el.placeholder = el.dataset.defaultPh;
        }
      }
    };

    var colorHint = cs ? (normalizeHexColor(cs.color) || cs.color) : '';
    var bgHint = cs ? (normalizeHexColor(cs.backgroundColor) || cs.backgroundColor) : '';
    setVal('csInspColor', 'color', colorHint);
    setVal('csInspBg', 'background-color', bgHint);
    setVal('csInspFontSize', 'font-size', cs ? cs.fontSize : '');
    setVal('csInspFontWeight', 'font-weight');
    setVal('csInspPadding', 'padding', cs ? cs.padding : '');
    setVal('csInspBorder', 'border', cs ? cs.border : '');
    setVal('csInspRadius', 'border-radius', cs ? cs.borderRadius : '');

    var computed = _state.computedColors || null;
    if (!computed && _state.selectedEl && _state.iframe && _state.iframe.contentWindow) {
      try {
        var cs = _state.iframe.contentWindow.getComputedStyle(_state.selectedEl);
        computed = { color: cs.color, backgroundColor: cs.backgroundColor };
      } catch (_) {}
    }

    var colorPicker = document.getElementById('csInspColorPicker');
    if (colorPicker) {
      colorPicker.value = normalizeHexColor(getClean('color')) || (computed && normalizeHexColor(computed.color)) || '#222222';
    }
    var bgPicker = document.getElementById('csInspBgPicker');
    if (bgPicker) {
      bgPicker.value = normalizeHexColor(getClean('background-color')) || (computed && normalizeHexColor(computed.backgroundColor)) || '#ffffff';
    }

    var alignVal = getClean('text-align').toLowerCase();
    document.querySelectorAll('#csInspAlignGroup .cs-insp-seg-btn').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-align') === alignVal);
    });

    var dynWrap = document.getElementById('csInspDynamicProps');
    if (dynWrap) {
      var fixed = new Set([
        'color', 'background-color', 'font-size', 'font-weight',
        'padding', 'border', 'border-radius', 'text-align'
      ]);
      var activeProp = (document.activeElement && dynWrap.contains(document.activeElement))
        ? document.activeElement.getAttribute('data-dyn-prop')
        : null;
      if (!activeProp) {
        dynWrap.innerHTML = '';
        var frag = document.createDocumentFragment();
        decls.forEach(function (rawVal, prop) {
          if (fixed.has(prop)) return;
          var field = document.createElement('div');
          field.className = 'cs-insp-field';

          var lbl = document.createElement('label');
          lbl.className = 'cs-insp-lbl';
          lbl.textContent = prop;

          var row = document.createElement('div');
          row.className = 'cs-insp-dyn-wrap';

          var inp = document.createElement('input');
          inp.type = 'text';
          inp.className = 'cs-input cs-insp-inp';
          inp.spellcheck = false;
          inp.value = stripImportant(rawVal).value;
          inp.setAttribute('data-dyn-prop', prop);
          var dynTimer = null;
          inp.addEventListener('input', function () {
            clearTimeout(dynTimer);
            dynTimer = setTimeout(function () {
              applyStyleProp(prop, inp.value.trim());
            }, 120);
          });
          inp.addEventListener('change', function () {
            clearTimeout(dynTimer);
            applyStyleProp(prop, inp.value.trim());
          });

          var clr = document.createElement('button');
          clr.type = 'button';
          clr.className = 'cs-insp-dyn-clear';
          clr.title = 'Clear';
          var img = document.createElement('img');
          img.src = '../assets/icons/close.svg';
          img.alt = '';
          clr.appendChild(img);
          clr.addEventListener('click', function (e) {
            e.stopPropagation();
            applyStyleProp(prop, '');
            populateDrawerFromRule();
          });

          row.appendChild(inp);
          row.appendChild(clr);
          field.appendChild(lbl);
          field.appendChild(row);
          frag.appendChild(field);
        });
        dynWrap.appendChild(frag);
      }
    }
  }

  function setSelector(newSel) {
    _state.selector = String(newSel || '').trim();
    var selInp = document.getElementById('csInspSelector');
    if (selInp && selInp.value !== _state.selector) selInp.value = _state.selector;
    var qrSel = document.getElementById('rule-selector');
    if (qrSel && _state.selector) qrSel.value = _state.selector;
    renderSelectorChips();
    populateDrawerFromRule();
  }

  function switchTab(tab) {
    _state.activeTab = (tab === 'cascade' || tab === 'computed') ? tab : 'edit';
    document.querySelectorAll('#csInspTabs .cs-insp-tab').forEach(function (btn) {
      var active = btn.getAttribute('data-insp-tab') === _state.activeTab;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    var pEdit = document.getElementById('csInspTabEdit');
    var pCas = document.getElementById('csInspTabCascade');
    var pComp = document.getElementById('csInspTabComputed');
    if (pEdit) pEdit.hidden = _state.activeTab !== 'edit';
    if (pCas) pCas.hidden = _state.activeTab !== 'cascade';
    if (pComp) pComp.hidden = _state.activeTab !== 'computed';
  }

  function selectAncestorByDistance(dist) {
    var d = parseInt(dist, 10);
    if (!d || d <= 0) return;
    if (global.CssStudioDetach && global.CssStudioDetach.isDetached()) {
      if (typeof global.CssStudioDetach.sendSelectAncestor === 'function') {
        global.CssStudioDetach.sendSelectAncestor(d);
      }
      return;
    }
    var cur = _state.selectedEl;
    for (var i = 0; i < d && cur; i++) {
      cur = cur.parentElement;
    }
    if (cur && cur.tagName && cur.tagName.toLowerCase() !== 'html') {
      selectElement(cur);
    }
  }

  function renderInfluencesUI() {
    var inf = _state.influences;
    var countEl = document.getElementById('csInspCascadeCount');
    if (countEl) {
      countEl.textContent = inf ? String(inf.totalRuleCount || 0) : '0';
    }
    if (!global.CssCascadeInspector) return;
    global.CssCascadeInspector.renderBreadcrumbInto(
      document.getElementById('csInspBreadcrumb'),
      inf ? inf.ancestors : [],
      selectAncestorByDistance
    );
    global.CssCascadeInspector.renderCascadeInto(
      document.getElementById('csInspCascadeList'),
      inf,
      {
        onSelectRule: function (sel) {
          setSelector(sel);
          switchTab('edit');
        },
        onJumpToLine: function (line) {
          if (typeof _state.onJumpToCss === 'function') {
            _state.onJumpToCss(line, _state.matchingRules);
          }
        },
        onSelectAncestor: selectAncestorByDistance
      }
    );
    global.CssCascadeInspector.renderComputedInto(
      document.getElementById('csInspComputedList'),
      inf ? inf.computed : [],
      _state.computedFilter
    );
  }

  function collectCurrentInfluences(el, cssText) {
    if (!el || !global.CssCascadeInspector) return null;
    var doc = (_state.iframe && _state.iframe.contentDocument) ? _state.iframe.contentDocument : el.ownerDocument;
    var win = (_state.iframe && _state.iframe.contentWindow) ? _state.iframe.contentWindow : (doc ? doc.defaultView : window);
    return global.CssCascadeInspector.collectElementInfluences(el, {
      doc: doc,
      win: win,
      rootEl: doc ? doc.body : null,
      customCssText: cssText,
      customStyleId: 'cmt-export-theme'
    });
  }

  function ensureSelectedElementVisible(el) {
    if (!el || !el.isConnected) return;
    var scrollAction = function () {
      if (!el.isConnected) return;
      try {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
      } catch (_) {
        try { el.scrollIntoView(false); } catch (_) {}
      }
      var wrap = document.getElementById('csPreviewFrameWrap');
      var ifr = _state.iframe;
      if (wrap && ifr && wrap.scrollHeight > wrap.clientHeight) {
        try {
          var elRect = el.getBoundingClientRect();
          var ifrRect = ifr.getBoundingClientRect();
          var wrapRect = wrap.getBoundingClientRect();
          var elTopInWrap = ifrRect.top - wrapRect.top + wrap.scrollTop + elRect.top;
          var elBottomInWrap = elTopInWrap + elRect.height;
          var viewTop = wrap.scrollTop;
          var viewBottom = viewTop + wrap.clientHeight;
          if (elTopInWrap < viewTop + 12 || elBottomInWrap > viewBottom - 12) {
            var targetTop = Math.max(0, elTopInWrap - (wrap.clientHeight * 0.4));
            wrap.scrollTo({ top: targetTop, behavior: 'smooth' });
          }
        } catch (_) {}
      }
    };
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(function () {
        requestAnimationFrame(scrollAction);
      });
    } else {
      scrollAction();
    }
  }

  function selectElement(el) {
    if (!el || !el.tagName) return;
    if (_state.selectedEl && _state.selectedEl !== el) {
      try { _state.selectedEl.removeAttribute('data-cs-selected'); } catch (_) {}
    }
    clearHover();
    _state.selectedEl = el;
    el.setAttribute('data-cs-selected', '1');

    var cssText = typeof _state.getCss === 'function' ? _state.getCss() : '';
    _state.matchingRules = findMatchingRules(el, cssText);
    _state.influences = collectCurrentInfluences(el, cssText);
    _state.candidates = buildSelectorCandidates(el, _state.matchingRules);
    var defaultSel = _state.candidates[0] || el.tagName.toLowerCase();

    var tagBadge = document.getElementById('csInspTagBadge');
    var clsPreview = el.classList && el.classList.length ? ('.' + el.classList[0]) : '';
    _state.tagLabel = '<' + el.tagName.toLowerCase() + clsPreview + '>';
    if (tagBadge) {
      tagBadge.textContent = _state.tagLabel;
    }

    _state.computedColors = null;
    if (_state.iframe && _state.iframe.contentWindow) {
      try {
        var cs = _state.iframe.contentWindow.getComputedStyle(el);
        _state.computedColors = { color: cs.color, backgroundColor: cs.backgroundColor };
      } catch (_) {}
    }

    var cssBadge = document.getElementById('csInspJumpBtn');
    if (cssBadge) {
      cssBadge.textContent = _state.matchingRules.length
        ? (tr('csInspRulesCount', 'CSS') + ' (' + _state.matchingRules.length + ')')
        : tr('csInspJumpCss', 'CSS');
    }

    setSelector(defaultSel);
    renderInfluencesUI();

    if (global.CssStudioEditor && typeof global.CssStudioEditor.highlightRules === 'function') {
      global.CssStudioEditor.highlightRules(_state.matchingRules);
    }

    var pill = document.getElementById('csInspectorPill');
    if (pill) pill.hidden = false;
    var drawer = document.getElementById('csInspectorDrawer');
    if (drawer) drawer.hidden = !_state.drawerOpen;
    ensureSelectedElementVisible(el);

    if (global.CssStudioDetach && !global.CssStudioDetach.isDetached()) {
      global.CssStudioDetach.notifyInspectorSelect(
        getSnapshot(),
        cssText,
        typeof _state.isCustom === 'function' ? _state.isCustom() : false
      );
    }
  }

  function getSnapshot() {
    if (!_state.selector && !_state.candidates.length) return null;
    return {
      tagLabel: _state.tagLabel,
      selector: _state.selector,
      candidates: _state.candidates.slice(),
      matchingRules: _state.matchingRules.slice(),
      computedColors: _state.computedColors,
      influences: _state.influences || null
    };
  }

  function applyRemoteState(snapshot) {
    var pill = document.getElementById('csInspectorPill');
    var drawer = document.getElementById('csInspectorDrawer');
    if (!snapshot) {
      _state.tagLabel = '<elem>';
      _state.selector = '';
      _state.candidates = [];
      _state.matchingRules = [];
      _state.influences = null;
      _state.computedColors = null;
      var tagEl = document.getElementById('csInspTagBadge');
      if (tagEl) tagEl.textContent = tr('csInspSelectHint', 'Click an element in preview');
      renderSelectorChips();
      populateDrawerFromRule();
      renderInfluencesUI();
      if (pill) pill.hidden = false;
      if (drawer) drawer.hidden = false;
      return;
    }
    _state.tagLabel = snapshot.tagLabel || '<elem>';
    _state.candidates = Array.isArray(snapshot.candidates) ? snapshot.candidates : [];
    _state.matchingRules = Array.isArray(snapshot.matchingRules) ? snapshot.matchingRules : [];
    _state.influences = snapshot.influences || null;
    _state.computedColors = snapshot.computedColors || null;

    var tagBadge = document.getElementById('csInspTagBadge');
    if (tagBadge) tagBadge.textContent = _state.tagLabel;
    var cssBadge = document.getElementById('csInspJumpBtn');
    if (cssBadge) {
      cssBadge.textContent = _state.matchingRules.length
        ? (tr('csInspRulesCount', 'CSS') + ' (' + _state.matchingRules.length + ')')
        : tr('csInspJumpCss', 'CSS');
    }
    setSelector(snapshot.selector || _state.candidates[0] || '');
    renderInfluencesUI();
    if (pill) pill.hidden = false;
    if (drawer) drawer.hidden = false;
  }

  function applyStyleProp(prop, value) {
    if (typeof _state.isCustom === 'function' && !_state.isCustom()) {
      if (typeof _state.onToast === 'function') {
        _state.onToast(tr('cssStudioReadOnlyEdit', 'Built-in themes are read-only. Duplicate first to apply custom rules.'), true);
      }
      return;
    }
    var selInp = document.getElementById('csInspSelector');
    var sel = (selInp ? selInp.value : _state.selector).trim();
    if (!sel) return;
    _state.selector = sel;

    var curCss = typeof _state.getCss === 'function' ? _state.getCss() : '';
    var nextCss = updateCssRuleInText(curCss, sel, prop, value, _state.important);
    if (typeof _state.onApplyCss === 'function') {
      _state.onApplyCss(nextCss, 'inspector');
    }
    if (_state.selectedEl) {
      _state.matchingRules = findMatchingRules(_state.selectedEl, nextCss);
      _state.influences = collectCurrentInfluences(_state.selectedEl, nextCss);
      renderInfluencesUI();
    }
  }

  function attachToIframe(iframeEl) {
    _state.iframe = iframeEl;
    _state.selectedEl = null;
    _state.hoveredEl = null;
    if (!iframeEl || !iframeEl.contentDocument) return;

    var doc = iframeEl.contentDocument;
    ensureOverlayStyle(doc);

    doc.addEventListener('mouseover', function (e) {
      var target = e.target;
      if (!target || !target.tagName) return;
      var tag = target.tagName.toLowerCase();
      if (tag === 'html' || tag === 'body' || tag === 'style' || tag === 'script') {
        clearHover();
        return;
      }
      if (_state.hoveredEl !== target) {
        clearHover();
        if (target !== _state.selectedEl) {
          _state.hoveredEl = target;
          target.setAttribute('data-cs-hover', '1');
        }
      }
    });

    doc.addEventListener('mouseout', function (e) {
      if (e.target === _state.hoveredEl) {
        clearHover();
      }
    });

    doc.addEventListener('click', function (e) {
      var target = e.target;
      if (!target || !target.tagName) return;
      var tag = target.tagName.toLowerCase();
      if (tag === 'html' || tag === 'style' || tag === 'script') return;
      e.preventDefault();
      e.stopPropagation();
      selectElement(target);
    }, true);
  }

  function bindUiEvents() {
    var pill = document.getElementById('csInspectorPill');
    if (!pill || pill._csInspBound) return;
    pill._csInspBound = true;

    var chipsWrap = document.getElementById('csInspChips');
    if (chipsWrap) {
      chipsWrap.addEventListener('click', function (e) {
        var btn = e.target.closest('[data-insp-sel]');
        if (btn) setSelector(btn.getAttribute('data-insp-sel'));
      });
    }

    var tabsWrap = document.getElementById('csInspTabs');
    if (tabsWrap) {
      tabsWrap.addEventListener('click', function (e) {
        var tabBtn = e.target.closest('[data-insp-tab]');
        if (tabBtn) switchTab(tabBtn.getAttribute('data-insp-tab'));
      });
    }

    var compFilter = document.getElementById('csInspComputedFilter');
    if (compFilter) {
      compFilter.addEventListener('input', function () {
        _state.computedFilter = compFilter.value || '';
        if (global.CssCascadeInspector) {
          global.CssCascadeInspector.renderComputedInto(
            document.getElementById('csInspComputedList'),
            _state.influences ? _state.influences.computed : [],
            _state.computedFilter
          );
        }
      });
    }

    var selInp = document.getElementById('csInspSelector');
    if (selInp) {
      selInp.addEventListener('change', function () { setSelector(selInp.value); });
    }

    var closeBtn = document.getElementById('csInspCloseBtn');
    if (closeBtn) closeBtn.addEventListener('click', clearSelection);

    var toggleBtn = document.getElementById('csInspToggleBtn');
    if (toggleBtn) {
      toggleBtn.addEventListener('click', function () {
        _state.drawerOpen = !_state.drawerOpen;
        var drawer = document.getElementById('csInspectorDrawer');
        if (drawer) drawer.hidden = !_state.drawerOpen;
        toggleBtn.setAttribute('aria-expanded', _state.drawerOpen ? 'true' : 'false');
        var icon = toggleBtn.querySelector('img');
        if (icon) {
          icon.style.transform = _state.drawerOpen ? '' : 'rotate(180deg)';
        }
        if (_state.drawerOpen && _state.selectedEl) {
          ensureSelectedElementVisible(_state.selectedEl);
        }
      });
    }

    var jumpBtn = document.getElementById('csInspJumpBtn');
    if (jumpBtn) {
      jumpBtn.addEventListener('click', function () {
        if (typeof _state.onJumpToCss === 'function') {
          var firstLine = _state.matchingRules[0] ? _state.matchingRules[0].startLine : 1;
          _state.onJumpToCss(firstLine, _state.matchingRules);
        }
      });
    }

    var impBtn = document.getElementById('csInspImpBtn');
    if (impBtn) {
      impBtn.addEventListener('click', function () {
        if (typeof _state.isCustom === 'function' && !_state.isCustom()) {
          if (typeof _state.onToast === 'function') {
            _state.onToast(tr('cssStudioReadOnlyEdit', 'Built-in themes are read-only. Duplicate first to apply custom rules.'), true);
          }
          return;
        }
        _state.important = !_state.important;
        impBtn.classList.toggle('active', _state.important);
        impBtn.setAttribute('aria-pressed', String(_state.important));
        var curCss = typeof _state.getCss === 'function' ? _state.getCss() : '';
        var nextCss = toggleRuleImportantInText(curCss, _state.selector, _state.important);
        if (nextCss !== curCss && typeof _state.onApplyCss === 'function') {
          _state.onApplyCss(nextCss, 'inspector');
        }
      });
    }

    function bindLiveTextInput(el, prop, onSync) {
      if (!el) return;
      var timer = null;
      el.addEventListener('input', function () {
        clearTimeout(timer);
        timer = setTimeout(function () {
          var v = el.value.trim();
          if (onSync) onSync(v);
          applyStyleProp(prop, v);
        }, 120);
      });
      el.addEventListener('change', function () {
        clearTimeout(timer);
        var v = el.value.trim();
        if (onSync) onSync(v);
        applyStyleProp(prop, v);
      });
    }

    var colorPicker = document.getElementById('csInspColorPicker');
    var colorInput = document.getElementById('csInspColor');
    if (colorPicker) {
      colorPicker.addEventListener('input', function () {
        if (colorInput) colorInput.value = colorPicker.value;
        applyStyleProp('color', colorPicker.value);
      });
    }
    bindLiveTextInput(colorInput, 'color', function (v) {
      var hex = normalizeHexColor(v);
      if (colorPicker && hex) colorPicker.value = hex;
    });

    var bgPicker = document.getElementById('csInspBgPicker');
    var bgInput = document.getElementById('csInspBg');
    if (bgPicker) {
      bgPicker.addEventListener('input', function () {
        if (bgInput) bgInput.value = bgPicker.value;
        applyStyleProp('background-color', bgPicker.value);
      });
    }
    bindLiveTextInput(bgInput, 'background-color', function (v) {
      var hex = normalizeHexColor(v);
      if (bgPicker && hex) bgPicker.value = hex;
    });

    var fieldMap = {
      csInspFontSize: 'font-size',
      csInspFontWeight: 'font-weight',
      csInspPadding: 'padding',
      csInspBorder: 'border',
      csInspRadius: 'border-radius'
    };
    Object.keys(fieldMap).forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      if (el.tagName === 'SELECT') {
        el.addEventListener('change', function () {
          applyStyleProp(fieldMap[id], el.value.trim());
        });
      } else {
        bindLiveTextInput(el, fieldMap[id]);
      }
    });

    var alignGroup = document.getElementById('csInspAlignGroup');
    if (alignGroup) {
      alignGroup.addEventListener('click', function (e) {
        var btn = e.target.closest('.cs-insp-seg-btn[data-align]');
        if (!btn) return;
        var align = btn.getAttribute('data-align');
        var already = btn.classList.contains('active');
        alignGroup.querySelectorAll('.cs-insp-seg-btn').forEach(function (b) { b.classList.remove('active'); });
        if (!already) btn.classList.add('active');
        applyStyleProp('text-align', already ? '' : align);
      });
    }
  }

  function init(opts) {
    opts = opts || {};
    _state.getCss = opts.getCss || null;
    _state.isCustom = opts.isCustom || null;
    _state.onApplyCss = opts.onApplyCss || null;
    _state.onJumpToCss = opts.onJumpToCss || null;
    _state.onToast = opts.onToast || null;
    bindUiEvents();
  }

  global.CssStudioInspector = {
    init: init,
    attachToIframe: attachToIframe,
    clearSelection: clearSelection,
    selectAncestorByDistance: selectAncestorByDistance,
    getSnapshot: getSnapshot,
    applyRemoteState: applyRemoteState,
    refreshFromCss: function () {
      if (_state.selectedEl) {
        var cssText = typeof _state.getCss === 'function' ? _state.getCss() : '';
        _state.matchingRules = findMatchingRules(_state.selectedEl, cssText);
        _state.influences = collectCurrentInfluences(_state.selectedEl, cssText);
        renderInfluencesUI();
        if (global.CssStudioDetach && !global.CssStudioDetach.isDetached()) {
          global.CssStudioDetach.notifyInspectorSelect(
            getSnapshot(),
            cssText,
            typeof _state.isCustom === 'function' ? _state.isCustom() : false
          );
        }
      }
      if (_state.selector) {
        populateDrawerFromRule();
      }
    }
  };
})(window);
