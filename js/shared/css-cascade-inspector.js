/**
 * js/shared/css-cascade-inspector.js
 * Shared CSS cascade, ancestry, inherited styles, CSS variables, and computed styles
 * collector & renderer for Document Editor and CSS Studio inspectors.
 */
(function (global) {
  'use strict';

  var INHERITABLE_PROPS = new Set([
    'color', 'cursor', 'direction', 'font', 'font-family', 'font-feature-settings',
    'font-kerning', 'font-language-override', 'font-optical-sizing', 'font-size',
    'font-size-adjust', 'font-stretch', 'font-style', 'font-synthesis',
    'font-variant', 'font-variant-caps', 'font-variant-ligatures', 'font-variant-numeric',
    'font-weight', 'hanging-punctuation', 'hyphens', 'letter-spacing', 'line-height',
    'list-style', 'list-style-image', 'list-style-position', 'list-style-type',
    'orphans', 'quotes', 'tab-size', 'text-align', 'text-align-last', 'text-indent',
    'text-justify', 'text-shadow', 'text-transform', 'visibility', 'white-space',
    'widows', 'word-break', 'word-spacing', 'writing-mode'
  ]);

  var COMPUTED_PRIORITY_PROPS = [
    'display', 'position', 'width', 'height',
    'color', 'background-color', 'font-family', 'font-size', 'font-weight', 'font-style',
    'line-height', 'letter-spacing', 'text-align', 'text-decoration', 'text-transform',
    'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
    'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
    'border-top-width', 'border-top-style', 'border-top-color', 'border-radius',
    'box-shadow', 'opacity', 'z-index', 'overflow',
    'flex-direction', 'justify-content', 'align-items', 'gap',
    'grid-template-columns', 'list-style-type'
  ];

  function tr(key, fallback) {
    try {
      if (typeof global.t === 'function') {
        var v = global.t(key);
        if (v && v !== key) return v;
      }
    } catch (_) {}
    return fallback !== undefined ? fallback : key;
  }

  function isInheritableProp(prop) {
    if (!prop) return false;
    var p = String(prop).trim().toLowerCase();
    return p.indexOf('--') === 0 || INHERITABLE_PROPS.has(p);
  }

  function stripImportant(val) {
    if (!val || typeof val !== 'string') return { value: '', important: false };
    var imp = /\s*!important\s*$/i.test(val);
    return { value: val.replace(/\s*!important\s*$/i, '').trim(), important: imp };
  }

  function parseDeclarationsList(bodyStr) {
    var list = [];
    if (!bodyStr) return list;
    var cleaned = String(bodyStr).replace(/\/\*[\s\S]*?\*\//g, '');
    var cur = '';
    var inStr = false;
    var strChar = '';
    var parenDepth = 0;

    for (var i = 0; i < cleaned.length; i++) {
      var ch = cleaned[i];
      if (inStr) {
        cur += ch;
        if (ch === strChar && cleaned[i - 1] !== '\\') inStr = false;
        continue;
      }
      if (ch === '"' || ch === "'") {
        inStr = true;
        strChar = ch;
        cur += ch;
        continue;
      }
      if (ch === '(') parenDepth++;
      else if (ch === ')' && parenDepth > 0) parenDepth--;

      if (ch === ';' && parenDepth === 0) {
        pushDecl(cur, list);
        cur = '';
      } else {
        cur += ch;
      }
    }
    if (cur.trim()) pushDecl(cur, list);
    return list;
  }

  function pushDecl(raw, list) {
    var trimmed = raw.trim();
    if (!trimmed) return;
    var colonIdx = trimmed.indexOf(':');
    if (colonIdx <= 0) return;
    var prop = trimmed.slice(0, colonIdx).trim();
    var propNorm = prop.indexOf('--') === 0 ? prop : prop.toLowerCase();
    var parsed = stripImportant(trimmed.slice(colonIdx + 1).trim());
    if (propNorm && parsed.value) {
      list.push({
        prop: propNorm,
        value: parsed.value,
        important: parsed.important,
        overridden: false
      });
    }
  }

  function parseCssRulesRecursive(cssText) {
    var rules = [];
    if (!cssText) return rules;
    var src = String(cssText);
    var len = src.length;

    function countLines(from, to) {
      var n = 0;
      for (var k = from; k < to; k++) {
        if (src[k] === '\n') n++;
      }
      return n;
    }

    function walkBlock(startIdx, endIdx, startLine, atRuleContext) {
      var i = startIdx;
      var line = startLine;
      while (i < endIdx) {
        // Skip whitespace and comments
        while (i < endIdx) {
          if (/\s/.test(src[i])) {
            if (src[i] === '\n') line++;
            i++;
          } else if (src[i] === '/' && src[i + 1] === '*') {
            var cEnd = src.indexOf('*/', i + 2);
            if (cEnd === -1 || cEnd >= endIdx) {
              line += countLines(i, endIdx);
              i = endIdx;
            } else {
              line += countLines(i, cEnd + 2);
              i = cEnd + 2;
            }
          } else {
            break;
          }
        }
        if (i >= endIdx) break;

        var selStartIdx = i;
        var selStartLine = line;
        var inStr = false;
        var strChar = '';
        var braceIdx = -1;
        var semiIdx = -1;

        while (i < endIdx) {
          var ch = src[i];
          if (inStr) {
            if (ch === strChar && src[i - 1] !== '\\') inStr = false;
            if (ch === '\n') line++;
            i++;
            continue;
          }
          if (ch === '"' || ch === "'") {
            inStr = true;
            strChar = ch;
            i++;
            continue;
          }
          if (ch === '/' && src[i + 1] === '*') {
            var ce = src.indexOf('*/', i + 2);
            if (ce === -1) { i = endIdx; break; }
            line += countLines(i, ce + 2);
            i = ce + 2;
            continue;
          }
          if (ch === '{') {
            braceIdx = i;
            break;
          }
          if (ch === ';' && src.slice(selStartIdx, i).trim().charAt(0) === '@') {
            semiIdx = i;
            break;
          }
          if (ch === '\n') line++;
          i++;
        }

        if (semiIdx !== -1) {
          i = semiIdx + 1;
          continue;
        }
        if (braceIdx === -1) break;

        var header = src.slice(selStartIdx, braceIdx).replace(/\/\*[\s\S]*?\*\//g, '').trim();
        var bodyStart = braceIdx + 1;
        var bodyStartLine = line;
        var depth = 1;
        var j = bodyStart;
        inStr = false;

        while (j < endIdx && depth > 0) {
          var c = src[j];
          if (inStr) {
            if (c === strChar && src[j - 1] !== '\\') inStr = false;
            if (c === '\n') line++;
            j++;
            continue;
          }
          if (c === '"' || c === "'") {
            inStr = true;
            strChar = c;
            j++;
            continue;
          }
          if (c === '/' && src[j + 1] === '*') {
            var c2 = src.indexOf('*/', j + 2);
            if (c2 === -1) { line += countLines(j, endIdx); j = endIdx; break; }
            line += countLines(j, c2 + 2);
            j = c2 + 2;
            continue;
          }
          if (c === '{') depth++;
          else if (c === '}') depth--;
          if (c === '\n') line++;
          j++;
        }

        var bodyEnd = Math.max(bodyStart, j - 1);
        var endLine = line;

        if (header.charAt(0) === '@') {
          var lowerH = header.toLowerCase();
          if (lowerH.indexOf('@media') === 0 || lowerH.indexOf('@supports') === 0 || lowerH.indexOf('@layer') === 0) {
            var nextAt = atRuleContext ? (atRuleContext + ' > ' + header) : header;
            walkBlock(bodyStart, bodyEnd, bodyStartLine, nextAt);
          }
        } else if (header) {
          rules.push({
            selector: header,
            body: src.slice(bodyStart, bodyEnd),
            startLine: selStartLine,
            startCol: 1,
            endLine: endLine,
            endCol: 1,
            atRule: atRuleContext || ''
          });
        }

        i = j;
      }
    }

    walkBlock(0, len, 1, '');
    return rules;
  }

  function computeSpecificity(selector) {
    if (!selector || typeof selector !== 'string') return [0, 0, 0];
    var s = selector.trim();
    // Strip :where(...) entirely (0 specificity)
    s = s.replace(/:where\([^)]*\)/gi, '');
    // Unwrap :is(...), :not(...), :has(...)
    s = s.replace(/:(?:is|not|has)\(([^)]*)\)/gi, ' $1 ');
    // Strip attribute values inside [...] so dots/hashes inside quotes aren't counted
    s = s.replace(/\[[^\]]+\]/g, ' [attr] ');

    var ids = (s.match(/#[a-zA-Z_-][a-zA-Z0-9_-]*/g) || []).length;
    s = s.replace(/#[a-zA-Z_-][a-zA-Z0-9_-]*/g, ' ');

    var classes = (s.match(/\.[a-zA-Z_-][a-zA-Z0-9_-]*/g) || []).length;
    s = s.replace(/\.[a-zA-Z_-][a-zA-Z0-9_-]*/g, ' ');

    var attrs = (s.match(/\[attr\]/g) || []).length;
    s = s.replace(/\[attr\]/g, ' ');

    var pseudoEls = (s.match(/::[a-zA-Z-]+/g) || []).length;
    s = s.replace(/::[a-zA-Z-]+/g, ' ');

    var pseudoCls = (s.match(/:[a-zA-Z-]+(?:\([^)]*\))?/g) || []).length;
    s = s.replace(/:[a-zA-Z-]+(?:\([^)]*\))?/g, ' ');

    var tags = (s.replace(/[>+~*,()]/g, ' ').trim().split(/\s+/).filter(Boolean)).length;

    return [ids, classes + attrs + pseudoCls, tags + pseudoEls];
  }

  function compareSpecificity(a, b) {
    if (a[0] !== b[0]) return a[0] - b[0];
    if (a[1] !== b[1]) return a[1] - b[1];
    return a[2] - b[2];
  }

  function matchSingleSelector(el, sel, scopePrefix) {
    if (!el || !sel || typeof el.matches !== 'function') return { matched: false, cleanSelector: sel, pseudo: '' };
    var raw = sel.trim();
    if (scopePrefix) {
      var escPrefix = scopePrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      raw = raw.replace(new RegExp('^' + escPrefix + '\\s*', 'g'), '').trim();
    }
    if (!raw) return { matched: false, cleanSelector: sel, pseudo: '' };

    var pseudoMatch = raw.match(/(::?[a-zA-Z-]+(?:\([^)]*\))?)$/);
    var pseudo = '';
    var testSel = raw;
    try {
      if (el.matches(raw)) {
        return { matched: true, cleanSelector: raw, pseudo: '' };
      }
    } catch (_) {}

    if (pseudoMatch) {
      pseudo = pseudoMatch[1];
      var stripped = raw.replace(/::[a-zA-Z-]+(?:\([^)]*\))?/g, '').trim();
      if (!stripped) stripped = '*';
      testSel = stripped;
      try {
        if (el.matches(testSel)) {
          return { matched: true, cleanSelector: raw, pseudo: pseudo };
        }
      } catch (_) {}
    }
    return { matched: false, cleanSelector: raw, pseudo: '' };
  }

  function atRuleApplies(atRuleStr, win) {
    if (!atRuleStr) return true;
    var parts = atRuleStr.split('>');
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i].trim();
      if (p.toLowerCase().indexOf('@media') === 0 && win && typeof win.matchMedia === 'function') {
        var cond = p.slice(6).trim();
        if (cond) {
          try {
            if (!win.matchMedia(cond).matches) return false;
          } catch (_) {}
        }
      }
    }
    return true;
  }

  function describeElement(el) {
    if (!el || !el.tagName) return '<elem>';
    var tag = el.tagName.toLowerCase();
    var id = el.id ? ('#' + el.id) : '';
    var cls = Array.from(el.classList || [])
      .filter(function (c) { return c && c.indexOf('cmt-') !== 0 && c.indexOf('cs-') !== 0; })
      .slice(0, 2)
      .map(function (c) { return '.' + c; })
      .join('');
    return tag + id + cls;
  }

  function getSheetLabel(sheet) {
    if (!sheet) return tr('inspBaseCss', 'Base CSS');
    var node = sheet.ownerNode;
    if (node && node.id) {
      if (node.id === 'cmt-sample-base') return tr('inspSampleBase', 'Sample Base');
      if (node.id === 'page-layout-style') return tr('inspPageLayout', 'Page Layout');
      return '#' + node.id;
    }
    if (sheet.title) return sheet.title;
    if (sheet.href) {
      var parts = sheet.href.split('/');
      return parts[parts.length - 1] || tr('inspStylesheet', 'Stylesheet');
    }
    return tr('inspBaseCss', 'Base CSS');
  }

  function collectRulesFromStyleSheetList(doc, win, ignoreIds) {
    var collected = [];
    if (!doc || !doc.styleSheets) return collected;
    var ignoreSet = new Set(ignoreIds || []);

    function walkCssRules(cssRules, label, atRuleCtx) {
      if (!cssRules) return;
      for (var i = 0; i < cssRules.length; i++) {
        var r = cssRules[i];
        // Style rule (type === 1)
        if (r.type === 1 && r.selectorText) {
          collected.push({
            selector: r.selectorText,
            declarations: parseDeclarationsList(r.style ? r.style.cssText : ''),
            atRule: atRuleCtx || '',
            sourceLabel: label,
            origin: 'base',
            editable: false
          });
        } else if (r.cssRules) {
          var nextAt = atRuleCtx;
          if (r.conditionText) {
            var prefix = (r.type === 4) ? '@media ' : '@supports ';
            var ctx = prefix + r.conditionText;
            if (r.type === 4 && win && typeof win.matchMedia === 'function') {
              try {
                if (!win.matchMedia(r.conditionText).matches) continue;
              } catch (_) {}
            }
            nextAt = atRuleCtx ? (atRuleCtx + ' > ' + ctx) : ctx;
          }
          walkCssRules(r.cssRules, label, nextAt);
        }
      }
    }

    for (var s = 0; s < doc.styleSheets.length; s++) {
      var sheet = doc.styleSheets[s];
      var node = sheet.ownerNode;
      if (node && node.id && ignoreSet.has(node.id)) continue;
      try {
        var rules = sheet.cssRules;
        if (!rules) continue;
        walkCssRules(rules, getSheetLabel(sheet), '');
      } catch (_) {}
    }
    return collected;
  }

  function markOverriddenDeclarations(directGroups, inheritedGroups) {
    var winners = new Map();
    var allDirect = [];

    directGroups.forEach(function (grp) {
      grp.declarations.forEach(function (d) {
        d.overridden = false;
        allDirect.push({
          decl: d,
          important: d.important ? 1 : 0,
          originWeight: grp.origin === 'inline' ? 3 : (grp.origin === 'custom' ? 2 : 1),
          spec: grp.specificity || [0, 0, 0],
          order: grp.order || 0
        });
      });
    });

    allDirect.sort(function (a, b) {
      if (a.important !== b.important) return b.important - a.important;
      if (a.originWeight !== b.originWeight) return b.originWeight - a.originWeight;
      var sc = compareSpecificity(b.spec, a.spec);
      if (sc !== 0) return sc;
      return b.order - a.order;
    });

    allDirect.forEach(function (item) {
      var prop = item.decl.prop;
      if (winners.has(prop)) {
        item.decl.overridden = true;
      } else {
        winners.set(prop, true);
      }
    });

    // Inherited: any prop already set directly on element is overridden;
    // among ancestors, closest ancestor with highest priority wins.
    var inhWinners = new Map();
    var allInh = [];
    inheritedGroups.forEach(function (grp) {
      grp.declarations.forEach(function (d) {
        d.overridden = false;
        if (winners.has(d.prop)) {
          d.overridden = true;
        } else {
          allInh.push({
            decl: d,
            distance: grp.ancestorDistance || 1,
            important: d.important ? 1 : 0,
            originWeight: grp.origin === 'inline' ? 3 : (grp.origin === 'custom' ? 2 : 1),
            spec: grp.specificity || [0, 0, 0],
            order: grp.order || 0
          });
        }
      });
    });

    allInh.sort(function (a, b) {
      if (a.distance !== b.distance) return a.distance - b.distance;
      if (a.important !== b.important) return b.important - a.important;
      if (a.originWeight !== b.originWeight) return b.originWeight - a.originWeight;
      var sc = compareSpecificity(b.spec, a.spec);
      if (sc !== 0) return sc;
      return b.order - a.order;
    });

    allInh.forEach(function (item) {
      var prop = item.decl.prop;
      if (inhWinners.has(prop)) {
        item.decl.overridden = true;
      } else {
        inhWinners.set(prop, true);
      }
    });
  }

  function collectElementInfluences(el, opts) {
    opts = opts || {};
    var doc = opts.doc || (el ? el.ownerDocument : null) || document;
    var win = opts.win || doc.defaultView || window;
    var rootEl = opts.rootEl || doc.body;
    var scopePrefix = opts.scopePrefix || '';
    var ignoreIds = (opts.ignoreStyleIds || []).slice();
    if (opts.customStyleId) ignoreIds.push(opts.customStyleId);
    ignoreIds.push('cmt-inspector-overlay-style');

    var result = {
      tagLabel: describeElement(el),
      ancestors: [],
      directRules: [],
      inheritedRules: [],
      variables: [],
      computed: [],
      totalRuleCount: 0
    };
    if (!el || !el.tagName) return result;

    // 1. Build ancestor chain (from rootEl down to el)
    var chain = [];
    var cur = el;
    var dist = 0;
    while (cur && cur.tagName) {
      chain.push({ el: cur, distance: dist, label: describeElement(cur) });
      if (cur === rootEl || cur.tagName.toLowerCase() === 'html') break;
      cur = cur.parentElement;
      dist++;
    }
    result.ancestors = chain.slice().reverse().map(function (item) {
      return {
        distance: item.distance,
        label: '<' + item.label + '>',
        tag: item.el.tagName.toLowerCase(),
        isTarget: item.distance === 0
      };
    });

    // 2. Parse custom CSS and document base stylesheets
    var customParsed = parseCssRulesRecursive(opts.customCssText || '');
    var baseRules = collectRulesFromStyleSheetList(doc, win, ignoreIds);

    var orderCounter = 0;

    // 3. Direct inline style on el
    var inlineAttr = el.getAttribute('style');
    if (inlineAttr && inlineAttr.trim()) {
      var inlineDecls = parseDeclarationsList(inlineAttr);
      if (inlineDecls.length > 0) {
        result.directRules.push({
          origin: 'inline',
          sourceLabel: tr('inspOriginInline', 'Inline style'),
          selector: 'element.style',
          matchedSelector: '',
          atRule: '',
          startLine: null,
          specificity: [1000, 0, 0],
          order: ++orderCounter,
          editable: false,
          declarations: inlineDecls
        });
      }
    }

    // 4. Direct matching rules from custom CSS
    customParsed.forEach(function (r) {
      if (!atRuleApplies(r.atRule, win)) return;
      var sels = r.selector.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      var bestSpec = null;
      var matchedSel = '';
      for (var j = 0; j < sels.length; j++) {
        var m = matchSingleSelector(el, sels[j], scopePrefix);
        if (m.matched) {
          var sp = computeSpecificity(sels[j]);
          if (!bestSpec || compareSpecificity(sp, bestSpec) > 0) {
            bestSpec = sp;
            matchedSel = sels[j];
          }
        }
      }
      if (bestSpec) {
        var decls = parseDeclarationsList(r.body);
        if (decls.length > 0) {
          result.directRules.push({
            origin: 'custom',
            sourceLabel: tr('inspOriginCustom', 'Custom CSS'),
            selector: r.selector,
            matchedSelector: matchedSel,
            atRule: r.atRule || '',
            startLine: r.startLine,
            endLine: r.endLine,
            specificity: bestSpec,
            order: ++orderCounter,
            editable: true,
            declarations: decls
          });
        }
      }
    });

    // 5. Direct matching rules from base/document stylesheets
    baseRules.forEach(function (r) {
      var sels = r.selector.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
      var bestSpec = null;
      var matchedSel = '';
      for (var j = 0; j < sels.length; j++) {
        var m = matchSingleSelector(el, sels[j], scopePrefix);
        if (m.matched) {
          var sp = computeSpecificity(sels[j]);
          if (!bestSpec || compareSpecificity(sp, bestSpec) > 0) {
            bestSpec = sp;
            matchedSel = sels[j];
          }
        }
      }
      if (bestSpec && r.declarations.length > 0) {
        result.directRules.push({
          origin: 'base',
          sourceLabel: r.sourceLabel,
          selector: r.selector,
          matchedSelector: matchedSel,
          atRule: r.atRule || '',
          startLine: null,
          specificity: bestSpec,
          order: ++orderCounter,
          editable: false,
          declarations: r.declarations.map(function (d) { return Object.assign({}, d); })
        });
      }
    });

    // 6. Inherited styles from ancestors (walking from immediate parent up to html)
    var anc = el.parentElement;
    var ancDist = 1;
    while (anc && anc.tagName) {
      var ancLabel = '<' + describeElement(anc) + '>';

      var ancInline = anc.getAttribute('style');
      if (ancInline && ancInline.trim()) {
        var ancInDecls = parseDeclarationsList(ancInline).filter(function (d) { return isInheritableProp(d.prop); });
        if (ancInDecls.length > 0) {
          result.inheritedRules.push({
            origin: 'inline',
            sourceLabel: tr('inspOriginInline', 'Inline style'),
            ancestorLabel: ancLabel,
            ancestorDistance: ancDist,
            selector: 'element.style',
            matchedSelector: '',
            atRule: '',
            startLine: null,
            specificity: [1000, 0, 0],
            order: ++orderCounter,
            editable: false,
            declarations: ancInDecls
          });
        }
      }

      customParsed.forEach(function (r) {
        if (!atRuleApplies(r.atRule, win)) return;
        var sels = r.selector.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
        var bestSpec = null;
        var matchedSel = '';
        for (var j = 0; j < sels.length; j++) {
          var m = matchSingleSelector(anc, sels[j], scopePrefix);
          if (m.matched) {
            var sp = computeSpecificity(sels[j]);
            if (!bestSpec || compareSpecificity(sp, bestSpec) > 0) {
              bestSpec = sp;
              matchedSel = sels[j];
            }
          }
        }
        if (bestSpec) {
          var inhDecls = parseDeclarationsList(r.body).filter(function (d) { return isInheritableProp(d.prop); });
          if (inhDecls.length > 0) {
            result.inheritedRules.push({
              origin: 'custom',
              sourceLabel: tr('inspOriginCustom', 'Custom CSS'),
              ancestorLabel: ancLabel,
              ancestorDistance: ancDist,
              selector: r.selector,
              matchedSelector: matchedSel,
              atRule: r.atRule || '',
              startLine: r.startLine,
              endLine: r.endLine,
              specificity: bestSpec,
              order: ++orderCounter,
              editable: true,
              declarations: inhDecls
            });
          }
        }
      });

      baseRules.forEach(function (r) {
        var sels = r.selector.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
        var bestSpec = null;
        var matchedSel = '';
        for (var j = 0; j < sels.length; j++) {
          var m = matchSingleSelector(anc, sels[j], scopePrefix);
          if (m.matched) {
            var sp = computeSpecificity(sels[j]);
            if (!bestSpec || compareSpecificity(sp, bestSpec) > 0) {
              bestSpec = sp;
              matchedSel = sels[j];
            }
          }
        }
        if (bestSpec) {
          var inhDecls = r.declarations.filter(function (d) { return isInheritableProp(d.prop); })
            .map(function (d) { return Object.assign({}, d); });
          if (inhDecls.length > 0) {
            result.inheritedRules.push({
              origin: 'base',
              sourceLabel: r.sourceLabel,
              ancestorLabel: ancLabel,
              ancestorDistance: ancDist,
              selector: r.selector,
              matchedSelector: matchedSel,
              atRule: r.atRule || '',
              startLine: null,
              specificity: bestSpec,
              order: ++orderCounter,
              editable: false,
              declarations: inhDecls
            });
          }
        }
      });

      if (anc.tagName.toLowerCase() === 'html') break;
      anc = anc.parentElement;
      ancDist++;
    }

    // 7. Sort directRules by cascade priority (highest first, like DevTools)
    result.directRules.sort(function (a, b) {
      var owA = a.origin === 'inline' ? 3 : (a.origin === 'custom' ? 2 : 1);
      var owB = b.origin === 'inline' ? 3 : (b.origin === 'custom' ? 2 : 1);
      if (owA !== owB) return owB - owA;
      var sc = compareSpecificity(b.specificity, a.specificity);
      if (sc !== 0) return sc;
      return b.order - a.order;
    });

    markOverriddenDeclarations(result.directRules, result.inheritedRules);

    // 8. Collect CSS custom properties (--*) & Computed Styles
    try {
      var cs = win.getComputedStyle(el);
      var seenVars = new Set();
      var collectVarNames = function (grpList) {
        grpList.forEach(function (g) {
          g.declarations.forEach(function (d) {
            if (d.prop.indexOf('--') === 0) seenVars.add(d.prop);
            var varMatches = d.value.match(/--[a-zA-Z0-9_-]+/g);
            if (varMatches) {
              varMatches.forEach(function (v) { seenVars.add(v); });
            }
          });
        });
      };
      collectVarNames(result.directRules);
      collectVarNames(result.inheritedRules);

      seenVars.forEach(function (varName) {
        var resolved = cs.getPropertyValue(varName).trim();
        if (resolved) {
          result.variables.push({ name: varName, value: resolved });
        }
      });

      var seenComp = new Set();
      COMPUTED_PRIORITY_PROPS.forEach(function (prop) {
        var val = cs.getPropertyValue(prop);
        if (val) {
          seenComp.add(prop);
          result.computed.push({ prop: prop, value: val.trim(), priority: true });
        }
      });
      for (var cIdx = 0; cIdx < cs.length; cIdx++) {
        var pName = cs[cIdx];
        if (!pName || pName.indexOf('-') === 0 || seenComp.has(pName)) continue;
        var pVal = cs.getPropertyValue(pName);
        if (pVal && pVal !== 'none' && pVal !== 'normal' && pVal !== 'auto' && pVal !== '0px') {
          seenComp.add(pName);
          result.computed.push({ prop: pName, value: pVal.trim(), priority: false });
        }
      }
    } catch (_) {}

    result.totalRuleCount = result.directRules.length + result.inheritedRules.length;
    return result;
  }

  function isColorLike(val) {
    if (!val || typeof val !== 'string') return false;
    var v = val.trim().toLowerCase();
    return /^#([0-9a-f]{3,8})$/.test(v) || /^rgba?\(/.test(v) || /^hsla?\(/.test(v);
  }

  function renderBreadcrumbInto(containerEl, ancestors, onSelectDistance) {
    if (!containerEl) return;
    containerEl.innerHTML = '';
    if (!Array.isArray(ancestors) || ancestors.length === 0) return;
    var frag = document.createDocumentFragment();
    ancestors.forEach(function (anc, idx) {
      if (idx > 0) {
        var sep = document.createElement('span');
        sep.className = 'cmt-insp-bc-sep';
        sep.textContent = '>';
        frag.appendChild(sep);
      }
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cmt-insp-bc-item' + (anc.isTarget ? ' active' : '');
      btn.textContent = anc.label;
      btn.title = anc.label;
      if (!anc.isTarget && typeof onSelectDistance === 'function') {
        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          onSelectDistance(anc.distance);
        });
      }
      frag.appendChild(btn);
    });
    containerEl.appendChild(frag);
    containerEl.scrollLeft = containerEl.scrollWidth;
  }

  function createRuleCard(rule, handlers) {
    var card = document.createElement('div');
    card.className = 'cmt-insp-rule-card origin-' + rule.origin;

    var head = document.createElement('div');
    head.className = 'cmt-insp-rule-head';

    var selBtn = document.createElement('button');
    selBtn.type = 'button';
    selBtn.className = 'cmt-insp-rule-sel';
    selBtn.textContent = (rule.atRule ? (rule.atRule + ' { ') : '') + rule.selector + (rule.atRule ? ' }' : '');
    selBtn.title = selBtn.textContent;
    if (rule.editable && handlers && typeof handlers.onSelectRule === 'function') {
      selBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        handlers.onSelectRule(rule.matchedSelector || rule.selector, rule);
      });
    }
    head.appendChild(selBtn);

    var meta = document.createElement('span');
    meta.className = 'cmt-insp-rule-badge origin-' + rule.origin;
    meta.textContent = rule.startLine ? (rule.sourceLabel + ' L' + rule.startLine) : rule.sourceLabel;
    if (rule.editable && rule.startLine && handlers && typeof handlers.onJumpToLine === 'function') {
      meta.classList.add('clickable');
      meta.addEventListener('click', function (e) {
        e.stopPropagation();
        handlers.onJumpToLine(rule.startLine, rule);
      });
    }
    if (rule.editable && handlers && typeof handlers.onSelectRule === 'function') {
      var editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'cmt-insp-rule-edit-btn';
      editBtn.textContent = tr('inspTabEdit', 'Edit');
      editBtn.title = tr('csInspEditRuleTitle', 'Edit this rule');
      editBtn.addEventListener('click', function (e) {
        e.stopPropagation();
        handlers.onSelectRule(rule.matchedSelector || rule.selector, rule);
      });
      head.appendChild(editBtn);
    }
    head.appendChild(meta);
    card.appendChild(head);

    var declWrap = document.createElement('div');
    declWrap.className = 'cmt-insp-rule-decls';
    rule.declarations.forEach(function (d) {
      var row = document.createElement('div');
      row.className = 'cmt-insp-decl-row' + (d.overridden ? ' overridden' : '');

      var propEl = document.createElement('span');
      propEl.className = 'cmt-insp-decl-prop';
      propEl.textContent = d.prop;

      var colonEl = document.createElement('span');
      colonEl.className = 'cmt-insp-decl-colon';
      colonEl.textContent = ':';

      row.appendChild(propEl);
      row.appendChild(colonEl);

      if (isColorLike(d.value)) {
        var sw = document.createElement('span');
        sw.className = 'cmt-insp-color-dot';
        sw.style.backgroundColor = d.value;
        row.appendChild(sw);
      }

      var valEl = document.createElement('span');
      valEl.className = 'cmt-insp-decl-val';
      valEl.textContent = d.value + (d.important ? ' !important' : '') + ';';
      row.appendChild(valEl);

      declWrap.appendChild(row);
    });
    card.appendChild(declWrap);
    return card;
  }

  function renderCascadeInto(containerEl, influences, handlers) {
    if (!containerEl) return;
    containerEl.innerHTML = '';
    if (!influences || (influences.directRules.length === 0 && influences.inheritedRules.length === 0)) {
      var empty = document.createElement('div');
      empty.className = 'cmt-insp-empty';
      empty.textContent = tr('inspNoMatchingRules', 'No matching rules found.');
      containerEl.appendChild(empty);
      return;
    }

    var frag = document.createDocumentFragment();

    influences.directRules.forEach(function (r) {
      frag.appendChild(createRuleCard(r, handlers));
    });

    if (influences.inheritedRules.length > 0) {
      var lastAnc = '';
      influences.inheritedRules.forEach(function (r) {
        if (r.ancestorLabel !== lastAnc) {
          lastAnc = r.ancestorLabel;
          var sec = document.createElement('div');
          sec.className = 'cmt-insp-inh-header';
          sec.textContent = tr('inspInheritedFrom', 'Inherited from') + ' ' + lastAnc;
          if (handlers && typeof handlers.onSelectAncestor === 'function') {
            sec.classList.add('clickable');
            (function (dist) {
              sec.addEventListener('click', function (e) {
                e.stopPropagation();
                handlers.onSelectAncestor(dist);
              });
            })(r.ancestorDistance);
          }
          frag.appendChild(sec);
        }
        frag.appendChild(createRuleCard(r, handlers));
      });
    }

    if (influences.variables && influences.variables.length > 0) {
      var varSec = document.createElement('div');
      varSec.className = 'cmt-insp-inh-header';
      varSec.textContent = tr('inspCssVars', 'CSS Variables');
      frag.appendChild(varSec);

      var varCard = document.createElement('div');
      varCard.className = 'cmt-insp-rule-card origin-vars';
      influences.variables.forEach(function (v) {
        var row = document.createElement('div');
        row.className = 'cmt-insp-decl-row';
        var p = document.createElement('span');
        p.className = 'cmt-insp-decl-prop';
        p.textContent = v.name;
        var c = document.createElement('span');
        c.className = 'cmt-insp-decl-colon';
        c.textContent = ':';
        row.appendChild(p);
        row.appendChild(c);
        if (isColorLike(v.value)) {
          var sw = document.createElement('span');
          sw.className = 'cmt-insp-color-dot';
          sw.style.backgroundColor = v.value;
          row.appendChild(sw);
        }
        var val = document.createElement('span');
        val.className = 'cmt-insp-decl-val';
        val.textContent = v.value + ';';
        row.appendChild(val);
        varCard.appendChild(row);
      });
      frag.appendChild(varCard);
    }

    containerEl.appendChild(frag);
  }

  function renderComputedInto(containerEl, computedList, filterText) {
    if (!containerEl) return;
    containerEl.innerHTML = '';
    var q = String(filterText || '').trim().toLowerCase();
    var items = (computedList || []).filter(function (item) {
      if (!q) return true;
      return item.prop.indexOf(q) !== -1 || item.value.toLowerCase().indexOf(q) !== -1;
    });

    if (items.length === 0) {
      var empty = document.createElement('div');
      empty.className = 'cmt-insp-empty';
      empty.textContent = tr('inspNoComputedMatch', 'No matching computed properties.');
      containerEl.appendChild(empty);
      return;
    }

    var frag = document.createDocumentFragment();
    items.forEach(function (item) {
      var row = document.createElement('div');
      row.className = 'cmt-insp-comp-row' + (item.priority ? ' priority' : '');

      var propEl = document.createElement('span');
      propEl.className = 'cmt-insp-comp-prop';
      propEl.textContent = item.prop;

      var valWrap = document.createElement('span');
      valWrap.className = 'cmt-insp-comp-val';
      if (isColorLike(item.value)) {
        var sw = document.createElement('span');
        sw.className = 'cmt-insp-color-dot';
        sw.style.backgroundColor = item.value;
        valWrap.appendChild(sw);
      }
      var txt = document.createElement('span');
      txt.textContent = item.value;
      valWrap.appendChild(txt);

      row.appendChild(propEl);
      row.appendChild(valWrap);
      frag.appendChild(row);
    });
    containerEl.appendChild(frag);
  }

  function buildEditSelectorCandidates(el, influences, baseCandidates) {
    var list = [];
    var seen = new Set();
    function add(sel) {
      var s = String(sel || '').trim();
      if (!s || s === 'element.style' || seen.has(s)) return;
      seen.add(s);
      list.push(s);
    }

    if (influences && Array.isArray(influences.directRules)) {
      influences.directRules.forEach(function (r) {
        if (r.origin === 'custom') add(r.matchedSelector || r.selector);
      });
      influences.directRules.forEach(function (r) {
        if (r.origin === 'base') add(r.matchedSelector || r.selector);
      });
    }

    if (Array.isArray(baseCandidates)) {
      baseCandidates.forEach(add);
    }

    if (el && el.tagName) {
      if (el.id) add('#' + el.id);
      var tag = el.tagName.toLowerCase();
      var classes = Array.from(el.classList || []).filter(function (c) {
        return c && c.indexOf('cs-') !== 0 && c.indexOf('cmt-') !== 0;
      });
      classes.forEach(function (c) { add('.' + c); });
      if (classes.length > 1) add('.' + classes.join('.'));
      if (classes.length > 0) add(tag + '.' + classes[0]);
      add(tag);
    }

    if (influences && Array.isArray(influences.inheritedRules)) {
      influences.inheritedRules.forEach(function (r) {
        if (r.origin === 'custom' || r.origin === 'base') {
          add(r.matchedSelector || r.selector);
        }
      });
    }

    return list;
  }

  function renderSelectorChipsInto(containerEl, candidates, activeSelector, influences, chipClassName, onSelect) {
    if (!containerEl) return;
    containerEl.innerHTML = '';
    if (!Array.isArray(candidates) || candidates.length === 0) return;

    var customSet = new Set();
    var baseSet = new Set();
    var inheritedSet = new Set();
    if (influences) {
      (influences.directRules || []).forEach(function (r) {
        var s = (r.matchedSelector || r.selector || '').trim();
        if (!s || s === 'element.style') return;
        if (r.origin === 'custom') customSet.add(s);
        else if (r.origin === 'base') baseSet.add(s);
      });
      (influences.inheritedRules || []).forEach(function (r) {
        var s = (r.matchedSelector || r.selector || '').trim();
        if (!s || s === 'element.style') return;
        if (r.origin === 'custom') customSet.add(s);
        inheritedSet.add(s);
      });
    }

    var frag = document.createDocumentFragment();
    candidates.forEach(function (sel) {
      var btn = document.createElement('button');
      btn.type = 'button';
      var cls = chipClassName || 'cmt-insp-chip';
      if (sel === activeSelector) cls += ' active';
      if (customSet.has(sel)) cls += ' has-rule';
      else if (baseSet.has(sel)) cls += ' from-base';
      if (inheritedSet.has(sel) && !customSet.has(sel) && !baseSet.has(sel)) cls += ' from-inherited';
      btn.className = cls;
      btn.textContent = sel;
      btn.setAttribute('data-insp-sel', sel);
      if (typeof onSelect === 'function') {
        btn.addEventListener('click', function (e) {
          e.stopPropagation();
          onSelect(sel);
        });
      }
      frag.appendChild(btn);
    });
    containerEl.appendChild(frag);
  }

  var api = {
    parseCssRulesRecursive: parseCssRulesRecursive,
    parseDeclarationsList: parseDeclarationsList,
    computeSpecificity: computeSpecificity,
    compareSpecificity: compareSpecificity,
    isInheritableProp: isInheritableProp,
    markOverriddenDeclarations: markOverriddenDeclarations,
    collectElementInfluences: collectElementInfluences,
    buildEditSelectorCandidates: buildEditSelectorCandidates,
    renderSelectorChipsInto: renderSelectorChipsInto,
    renderBreadcrumbInto: renderBreadcrumbInto,
    renderCascadeInto: renderCascadeInto,
    renderComputedInto: renderComputedInto
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (global) {
    global.CssCascadeInspector = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
