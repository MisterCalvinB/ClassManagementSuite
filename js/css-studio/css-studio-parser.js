/**
 * js/css-studio/css-studio-parser.js
 * Pure helpers for parsing and updating export CSS metadata headers,
 * :root --exp-* CSS variables, and @page print rules.
 */
(function (global) {
  'use strict';

  var DEFAULT_VARS = {
    '--exp-font-family': "'Lexend', system-ui, -apple-system, sans-serif",
    '--exp-font-size': '13px',
    '--exp-line-height': '1.5',
    '--exp-letter-spacing': 'normal',
    '--exp-word-spacing': 'normal',
    '--exp-bg-page': '#ffffff',
    '--exp-bg-surface': '#ffffff',
    '--exp-bg-alt': '#f8fafc',
    '--exp-text-color': '#1e293b',
    '--exp-text-muted': '#64748b',
    '--exp-border-color': '#333333',
    '--exp-border-width': '1.5px',
    '--exp-border-radius': '6px',
    '--exp-border-radius-sm': '4px',
    '--exp-shadow': '3px 3px 0 #555555',
    '--exp-shadow-sm': '2px 2px 0 #555555',
    '--exp-table-shadow': '3px 3px 0 #555555',
    '--exp-accent-yellow': '#e2c96e',
    '--exp-accent-green': '#6abf8e',
    '--exp-accent-blue': '#5b8fcc',
    '--exp-accent-coral': '#c96b6b',
    '--exp-accent-purple': '#8b7cc2',
    '--exp-table-th-bg': '#f1f5f9',
    '--exp-table-row-even': '#f8fafc',
    '--exp-table-border-collapse': 'separate'
  };

  function parseHeader(cssText) {
    var meta = { name: '', description: '', category: '', tags: '' };
    if (!cssText) return meta;
    var m = cssText.match(/^\s*\/\*([\s\S]*?)\*\//);
    if (!m || !m[1]) return meta;
    var block = m[1];
    var nM = block.match(/Name:\s*([^\r\n*]+)/i);
    var dM = block.match(/Description:\s*([^\r\n*]+)/i);
    var cM = block.match(/Category:\s*([^\r\n*]+)/i);
    var tM = block.match(/Tags:\s*([^\r\n*]+)/i);
    if (nM) meta.name = nM[1].trim();
    if (dM) meta.description = dM[1].trim();
    if (cM) meta.category = cM[1].trim();
    if (tM) meta.tags = tM[1].trim();
    return meta;
  }

  function updateHeader(cssText, meta) {
    var lines = [
      '/*',
      ' * Name: ' + String(meta.name || 'Custom Theme').replace(/\*\//g, ''),
      ' * Description: ' + String(meta.description || 'Custom export stylesheet created in CSS Studio.').replace(/\*\//g, ''),
      ' * Category: ' + String(meta.category || 'Custom').replace(/\*\//g, ''),
      ' * Tags: ' + String(meta.tags || 'custom').replace(/\*\//g, ''),
      ' */'
    ].join('\n');

    if (/^\s*\/\*[\s\S]*?\*\//.test(cssText || '')) {
      return (cssText || '').replace(/^\s*\/\*[\s\S]*?\*\//, lines);
    }
    return lines + '\n\n' + (cssText || '');
  }

  function parseExistingRootVars(cssText) {
    var vars = {};
    if (!cssText) return vars;
    var rootMatch = cssText.match(/:root\s*\{([\s\S]*?)\}/);
    if (!rootMatch || !rootMatch[1]) return vars;
    var body = rootMatch[1];
    var re = /(--[a-zA-Z0-9-]+)\s*:\s*([^;]+);/g;
    var m;
    while ((m = re.exec(body)) !== null) {
      vars[m[1].trim()] = m[2].trim();
    }
    return vars;
  }

  function parseRootVars(cssText) {
    return Object.assign({}, DEFAULT_VARS, parseExistingRootVars(cssText));
  }

  function updateRootVars(cssText, nextVars) {
    var src = cssText || '';
    var merged = Object.assign({}, parseExistingRootVars(src), nextVars || {});
    var entries = Object.keys(merged).map(function (k) {
      return '  ' + k + ': ' + merged[k] + ';';
    }).join('\n');
    var rootBlock = ':root {\n' + entries + '\n}';

    if (/:root\s*\{[\s\S]*?\}/.test(src)) {
      return src.replace(/:root\s*\{[\s\S]*?\}/, rootBlock);
    }
    if (/^\s*\/\*[\s\S]*?\*\//.test(src)) {
      return src.replace(/(^\s*\/\*[\s\S]*?\*\/)/, '$1\n\n' + rootBlock);
    }
    return rootBlock + '\n\n' + src;
  }

  function parsePageRule(cssText) {
    var info = { size: 'A4', orientation: 'portrait', margin: '14mm' };
    if (!cssText) return info;
    var m = cssText.match(/@page\s*\{([\s\S]*?)\}/i);
    if (!m || !m[1]) return info;
    var body = m[1];
    var sM = body.match(/size\s*:\s*([^;]+);/i);
    if (sM) {
      var parts = sM[1].trim().split(/\s+/);
      if (parts[0]) info.size = parts[0];
      if (parts[1]) info.orientation = parts[1].toLowerCase();
    }
    var mM = body.match(/margin\s*:\s*([^;]+);/i);
    if (mM) info.margin = mM[1].trim();
    return info;
  }

  function updatePageRule(cssText, pageInfo) {
    var src = cssText || '';
    var sizeStr = (pageInfo.size || 'A4') + (pageInfo.orientation && pageInfo.size !== 'auto' ? (' ' + pageInfo.orientation) : '');
    var marginStr = pageInfo.margin || '14mm';
    var pageBlock = '@page {\n  size: ' + sizeStr + ';\n  margin: ' + marginStr + ';\n}';

    if (/@page\s*\{[\s\S]*?\}/i.test(src)) {
      return src.replace(/@page\s*\{[\s\S]*?\}/i, pageBlock);
    }
    return src.trimEnd() + '\n\n' + pageBlock + '\n';
  }

  function buildStarterCss(name) {
    var title = name || 'My Custom Theme';
    return [
      '/*',
      ' * Name: ' + title,
      ' * Description: Custom export stylesheet created in CSS Studio.',
      ' * Category: Custom',
      ' * Tags: custom, export',
      ' */',
      '',
      ':root {',
      Object.keys(DEFAULT_VARS).map(function (k) { return '  ' + k + ': ' + DEFAULT_VARS[k] + ';'; }).join('\n'),
      '}',
      '',
      '* { box-sizing: border-box; margin: 0; padding: 0; }',
      '',
      'body {',
      '  font-family: var(--exp-font-family);',
      '  font-size: var(--exp-font-size);',
      '  line-height: var(--exp-line-height);',
      '  letter-spacing: var(--exp-letter-spacing);',
      '  word-spacing: var(--exp-word-spacing);',
      '  color: var(--exp-text-color);',
      '  background: var(--exp-bg-page);',
      '  padding: 24px;',
      '}',
      '',
      'h1 {',
      '  font-size: 22px;',
      '  font-weight: 800;',
      '  color: var(--exp-text-color);',
      '  border-bottom: var(--exp-border-width) solid var(--exp-border-color);',
      '  padding-bottom: 8px;',
      '  margin: 0 0 12px;',
      '}',
      '',
      'h2, .class-heading {',
      '  font-size: 16px;',
      '  font-weight: 800;',
      '  color: var(--exp-text-color);',
      '  border-bottom: var(--exp-border-width) solid var(--exp-border-color);',
      '  padding-bottom: 5px;',
      '  margin: 20px 0 10px;',
      '}',
      '',
      'h3 { font-size: 14px; font-weight: 700; margin: 12px 0 6px; }',
      'p { margin-bottom: 8px; }',
      '.meta, .report-meta { font-size: 12px; color: var(--exp-text-muted); margin-bottom: 14px; }',
      '',
      '.meta-box, .report-header-box, .report-card, .guide-card, .card, .kpi-card, .header-card, .crit-card {',
      '  background: var(--exp-bg-surface);',
      '  border: var(--exp-border-width) solid var(--exp-border-color);',
      '  border-radius: var(--exp-border-radius);',
      '  box-shadow: var(--exp-shadow);',
      '  padding: 12px 16px;',
      '  margin-bottom: 14px;',
      '}',
      '',
      '.report-page, .student-page { background: var(--exp-bg-surface); color: var(--exp-text-color); }',
      '.report-header, .page-header, .section-heading, .section-title { border-bottom: var(--exp-border-width) solid var(--exp-border-color); color: var(--exp-text-color); }',
      '.bm-stat-box, .narrative-intro, .report-chart-svg, .benchmark-pill, .grade-badge, .bm-delta-badge {',
      '  background: var(--exp-bg-surface);',
      '  border: var(--exp-border-width) solid var(--exp-border-color);',
      '  border-radius: var(--exp-border-radius-sm);',
      '  box-shadow: var(--exp-shadow-sm);',
      '  color: var(--exp-text-color);',
      '}',
      '.bm-stat-box, .narrative-intro { background: var(--exp-bg-alt); }',
      '',
      '.meta-box, .report-header-box { display: flex; flex-wrap: wrap; gap: 8px 22px; }',
      '.meta-label { font-weight: 800; font-size: 11px; text-transform: uppercase; color: var(--exp-text-muted); }',
      '.meta-val { font-weight: 600; }',
      '',
      'table, table.report-table, .scale-table {',
      '  width: 100%;',
      '  border-collapse: var(--exp-table-border-collapse);',
      '  border-spacing: 0;',
      '  border: var(--exp-border-width) solid var(--exp-border-color);',
      '  border-radius: var(--exp-border-radius);',
      '  box-shadow: var(--exp-table-shadow, var(--exp-shadow));',
      '  margin: 12px 0 18px;',
      '  overflow: hidden;',
      '  background: var(--exp-bg-surface);',
      '}',
      '',
      'th, td, table.report-table th, table.report-table td, .scale-table th, .scale-table td {',
      '  padding: 8px 10px;',
      '  text-align: left;',
      '  border: none;',
      '  border-bottom: var(--exp-border-width) solid var(--exp-border-color);',
      '  border-right: var(--exp-border-width) solid var(--exp-border-color);',
      '  color: var(--exp-text-color);',
      '}',
      'th:last-child, td:last-child, table.report-table th:last-child, table.report-table td:last-child, .scale-table th:last-child, .scale-table td:last-child { border-right: none; }',
      'tbody:last-of-type tr:last-child td, table.report-table tbody:last-of-type tr:last-child td, .scale-table tbody:last-of-type tr:last-child td { border-bottom: none; }',
      '',
      'th, table.report-table th, .scale-table thead th { background: var(--exp-table-th-bg); font-weight: 800; border-bottom: var(--exp-border-width) solid var(--exp-border-color); }',
      'th.th-highlight, table.report-table th.th-highlight { background: var(--exp-accent-yellow); }',
      'tr:nth-child(even) td:not(.stats-row td):not(.total-row td) { background: var(--exp-table-row-even); }',
      'tr.stats-row td, .total-row td { background: var(--exp-table-th-bg); font-weight: 800; border-top: var(--exp-border-width) solid var(--exp-border-color); }',
      '',
      '.badge, .pill, .tag {',
      '  display: inline-block;',
      '  padding: 2px 8px;',
      '  font-size: 11px;',
      '  font-weight: 700;',
      '  border: 1.5px solid var(--exp-border-color);',
      '  border-radius: var(--exp-border-radius-sm);',
      '  background: var(--exp-accent-yellow);',
      '  color: var(--exp-text-color);',
      '}',
      '.badge-pass, .status-present { background: var(--exp-accent-green); color: #ffffff; }',
      '.badge-warn, .status-late { background: var(--exp-accent-yellow); color: #222222; }',
      '.badge-fail, .status-absent { background: var(--exp-accent-coral); color: #ffffff; }',
      '',
      '@page {',
      '  size: A4 portrait;',
      '  margin: 14mm;',
      '}',
      '',
      '@media print {',
      '  body { padding: 0 5px 5px 0; background: #ffffff; }',
      '  .no-print { display: none !important; }',
      '  .report-card, .card { break-inside: avoid; }',
      '  table, table.report-table, .scale-table, .exp-table {',
      '    width: 100% !important;',
      '    border-collapse: var(--exp-table-border-collapse, separate) !important;',
      '    border-spacing: 0;',
      '    border-radius: var(--exp-border-radius) !important;',
      '    overflow: visible !important;',
      '    border: var(--exp-border-width) solid var(--exp-border-color) !important;',
      '    page-break-inside: auto !important;',
      '    break-inside: auto !important;',
      '  }',
      '}'
    ].join('\n');
  }

  function slugifyFilename(name) {
    var base = String(name || 'custom-theme')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (!base) base = 'custom-theme';
    return base + '.css';
  }

  global.CssStudioParser = {
    DEFAULT_VARS: DEFAULT_VARS,
    parseHeader: parseHeader,
    updateHeader: updateHeader,
    parseRootVars: parseRootVars,
    updateRootVars: updateRootVars,
    parsePageRule: parsePageRule,
    updatePageRule: updatePageRule,
    buildStarterCss: buildStarterCss,
    slugifyFilename: slugifyFilename
  };
})(window);
