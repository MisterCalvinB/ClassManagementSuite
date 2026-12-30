/**
 * DeSearchRegexHelper — Interactive Regex Cheat Sheet, Presets & Live Mini-Tester
 * for Document Editor's custom Search & Replace panel.
 */
(function (global) {
  'use strict';

  function _tr(key, fallback) {
    try {
      if (global.i18n && typeof global.i18n.t === 'function') {
        const v = global.i18n.t(key);
        if (v && v !== key) return v;
      }
      if (typeof global.t === 'function') {
        const v = global.t(key);
        if (v && v !== key) return v;
      }
    } catch (_) {}
    return fallback;
  }

  function _esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  const CATEGORIES = [
    { id: 'all', key: 'deSrRhCatAll', fallback: 'All' },
    { id: 'basics', key: 'deSrRhCatBasics', fallback: 'Basics' },
    { id: 'classes', key: 'deSrRhCatClasses', fallback: 'Classes' },
    { id: 'quantifiers', key: 'deSrRhCatQuantifiers', fallback: 'Quantifiers' },
    { id: 'anchors', key: 'deSrRhCatAnchors', fallback: 'Anchors' },
    { id: 'groups', key: 'deSrRhCatGroups', fallback: 'Groups & Replace' },
    { id: 'presets', key: 'deSrRhCatPresets', fallback: 'Doc Presets' }
  ];

  const ITEMS = [
    // Basics
    { cat: 'basics', token: '.', descKey: 'deSrRhDot', desc: 'Matches any single character (except newline unless DotAll "s" is on).', ex: 'c.t -> cat, cut, cot', insert: '.' },
    { cat: 'basics', token: '\\.', descKey: 'deSrRhEscape', desc: 'Backslash escapes special regex characters so they match literally.', ex: '\\. matches "."  |  \\$ matches "$"', insert: '\\.' },
    { cat: 'basics', token: 'a|b', descKey: 'deSrRhAlt', desc: 'Matches either the expression on the left or on the right.', ex: 'cat|dog -> cat, dog', insert: 'foo|bar' },

    // Classes
    { cat: 'classes', token: '\\d', descKey: 'deSrRhDigit', desc: 'Matches any digit from 0 to 9.', ex: '\\d+ -> 42, 2026', insert: '\\d+' },
    { cat: 'classes', token: '\\w', descKey: 'deSrRhWord', desc: 'Matches any letter, digit, or underscore.', ex: '\\w+ -> hello_1', insert: '\\w+' },
    { cat: 'classes', token: '\\s', descKey: 'deSrRhSpace', desc: 'Matches any whitespace (space, tab, newline).', ex: '\\s+ -> multiple spaces', insert: '\\s+' },
    { cat: 'classes', token: '[abc]', descKey: 'deSrRhSet', desc: 'Matches any one character inside the brackets.', ex: '[aeiou] -> vowels', insert: '[a-z]+' },
    { cat: 'classes', token: '[^abc]', descKey: 'deSrRhNegSet', desc: 'Matches any character NOT inside the brackets.', ex: '[^0-9] -> non-digits', insert: '[^ ]+' },

    // Quantifiers
    { cat: 'quantifiers', token: '*', descKey: 'deSrRhStar', desc: '0 or more times (greedy).', ex: 'ab* -> a, ab, abbb', insert: '.*' },
    { cat: 'quantifiers', token: '+', descKey: 'deSrRhPlus', desc: '1 or more times.', ex: '\\d+ -> 1, 23, 456', insert: '+' },
    { cat: 'quantifiers', token: '?', descKey: 'deSrRhOpt', desc: '0 or 1 time (optional).', ex: 'colou?r -> color, colour', insert: '?' },
    { cat: 'quantifiers', token: '{n,m}', descKey: 'deSrRhRange', desc: 'Between n and m repetitions.', ex: '\\d{4} -> 2026', insert: '{2,4}' },
    { cat: 'quantifiers', token: '*?', descKey: 'deSrRhLazy', desc: 'Lazy match: as few characters as possible.', ex: '<.*?> -> <b> (not whole line)', insert: '.*?' },

    // Anchors
    { cat: 'anchors', token: '^', descKey: 'deSrRhCaret', desc: 'Start of text (or start of line with Multiline "m").', ex: '^# -> headings at line start', insert: '^' },
    { cat: 'anchors', token: '$', descKey: 'deSrRhDollar', desc: 'End of text (or end of line with Multiline "m").', ex: '\\.$ -> lines ending in "."', insert: '$' },
    { cat: 'anchors', token: '\\b', descKey: 'deSrRhBoundary', desc: 'Word boundary (matches start/end of a word).', ex: '\\bcat\\b matches "cat", not "scatter"', insert: '\\bword\\b' },

    // Groups & Replace
    { cat: 'groups', token: '(...)', descKey: 'deSrRhGroup', desc: 'Capture group. Reuse matched text in Replace with $1, $2, etc.', ex: '(\\w+) (\\w+) -> Replace: $2 $1', insert: '(\\w+)', replace: '$1' },
    { cat: 'groups', token: '(?:...)', descKey: 'deSrRhNonCap', desc: 'Non-capturing group (groups without creating a $1 backref).', ex: '(?:Mr|Ms)\\. \\w+', insert: '(?:a|b)' },
    { cat: 'groups', token: '(?=...)', descKey: 'deSrRhLookahead', desc: 'Positive lookahead: match only if followed by pattern.', ex: '\\d+(?=€) -> number before €', insert: '(?=)' },
    { cat: 'groups', token: '\\n / \\t', descKey: 'deSrRhNewline', desc: 'Insert a newline (\\n) or tab (\\t) inside the Replace field (Regex mode on).', ex: 'Replace: ,\\n splits CSV onto lines', insert: ', ', replace: ',\\n' },

    // Document Presets
    { cat: 'presets', token: '^#{1,6}\\s+.*$', descKey: 'deSrPresetHeadings', desc: 'All Markdown headings (H1 to H6). Needs Multiline "m".', ex: '# Title, ## Subtitle', insert: '^#{1,6}\\s+.*$', flags: { m: true } },
    { cat: 'presets', token: 'https?://\\S+', descKey: 'deSrPresetUrls', desc: 'HTTP and HTTPS URLs.', ex: 'https://example.com/page', insert: 'https?://\\S+' },
    { cat: 'presets', token: '<[^>]+>', descKey: 'deSrPresetHtmlTags', desc: 'HTML tags (opening, closing, or self-closing).', ex: '<div class="box">', insert: '<[^>]+>' },
    { cat: 'presets', token: '\\$[^$\\n]+\\$', descKey: 'deSrPresetMath', desc: 'Inline KaTeX / LaTeX math expressions.', ex: '$a^2 + b^2 = c^2$', insert: '\\$[^$\\n]+\\$' },
    { cat: 'presets', token: '[ \\t]+$', descKey: 'deSrPresetTrailing', desc: 'Trailing spaces or tabs at end of lines (with Replace empty).', ex: 'Remove extra end spaces', insert: '[ \\t]+$', replace: '', flags: { m: true } },
    { cat: 'presets', token: '\\n{3,}', descKey: 'deSrPresetBlankLines', desc: 'Three or more consecutive blank lines (Replace: \\n\\n).', ex: 'Collapse blank lines', insert: '\\n{3,}', replace: '\\n\\n' },
    { cat: 'presets', token: '#[0-9a-fA-F]{3,8}\\b', descKey: 'deSrPresetHex', desc: 'CSS hex color codes.', ex: '#e2c96e, #333', insert: '#[0-9a-fA-F]{3,8}\\b' }
  ];

  const QUICK_PRESETS = [
    { labelKey: 'deSrQuickHeadings', fallback: 'Headings', find: '^#{1,6}\\s+.*$', replace: null, flags: { regex: true, m: true } },
    { labelKey: 'deSrQuickUrls', fallback: 'URLs', find: 'https?://\\S+', replace: null, flags: { regex: true } },
    { labelKey: 'deSrQuickHtml', fallback: 'HTML Tags', find: '<[^>]+>', replace: null, flags: { regex: true } },
    { labelKey: 'deSrQuickTrailing', fallback: 'Trailing Spaces', find: '[ \\t]+$', replace: '', flags: { regex: true, m: true } },
    { labelKey: 'deSrQuickMath', fallback: 'Inline Math', find: '\\$[^$\\n]+\\$', replace: null, flags: { regex: true } }
  ];

  let _activeCat = 'all';
  let _containerEl = null;
  let _onInsert = null;
  let _testerSample = 'Lesson 12: Solve $x^2 + 3x = 10$ by 2026-05-14.\nVisit https://example.org or email info@school.edu.';

  function _updateTester(container, patternStr) {
    const outEl = container.querySelector('#de-rh-tester-out');
    const patInput = container.querySelector('#de-rh-tester-pat');
    const sampleEl = container.querySelector('#de-rh-tester-sample');
    if (!outEl || !sampleEl) return;

    const pat = (patternStr != null ? patternStr : (patInput ? patInput.value : '')).trim();
    const text = sampleEl.value || '';
    _testerSample = text;

    if (!pat) {
      outEl.textContent = text;
      return;
    }

    let re;
    try {
      re = new RegExp(pat, 'gm');
    } catch (err) {
      outEl.textContent = _tr('deSrInvalidRegex', 'Invalid regex: ') + err.message;
      return;
    }

    let html = '';
    let lastIdx = 0;
    let guard = 0;
    let m;
    while ((m = re.exec(text)) !== null && guard++ < 200) {
      html += _esc(text.slice(lastIdx, m.index));
      html += '<mark class="de-rh-tester-mark">' + _esc(m[0] || '') + '</mark>';
      lastIdx = m.index + m[0].length;
      if (m[0].length === 0) re.lastIndex++;
    }
    html += _esc(text.slice(lastIdx));
    outEl.innerHTML = html;
  }

  function _renderList(container) {
    const listEl = container.querySelector('#de-rh-list');
    if (!listEl) return;
    const items = _activeCat === 'all' ? ITEMS : ITEMS.filter(it => it.cat === _activeCat);
    listEl.innerHTML = items.map((it, idx) => {
      const realIdx = ITEMS.indexOf(it);
      const insertLabel = _tr('deSrRhInsertBtn', 'Insert');
      return (
        '<div class="de-rh-card" data-rh-idx="' + realIdx + '">' +
          '<div class="de-rh-card-top">' +
            '<code class="de-rh-token">' + _esc(it.token) + '</code>' +
            '<button type="button" class="de-sr-btn" data-rh-insert="' + realIdx + '">' + _esc(insertLabel) + '</button>' +
          '</div>' +
          '<div class="de-rh-desc">' + _esc(_tr(it.descKey, it.desc)) + '</div>' +
          '<div class="de-rh-example">' + _esc(it.ex) + '</div>' +
        '</div>'
      );
    }).join('');
  }

  function mount(containerEl, opts) {
    if (!containerEl) return;
    _containerEl = containerEl;
    _onInsert = (opts && typeof opts.onInsert === 'function') ? opts.onInsert : null;

    const catsHtml = CATEGORIES.map(c =>
      '<button type="button" class="de-rh-cat-btn' + (c.id === _activeCat ? ' is-active' : '') +
      '" data-rh-cat="' + c.id + '">' + _esc(_tr(c.key, c.fallback)) + '</button>'
    ).join('');

    containerEl.innerHTML =
      '<div class="de-rh-wrap">' +
        '<div class="de-rh-intro">' +
          _esc(_tr('deSrRhIntro', 'Regular expressions (regex) let you match text patterns instead of exact words. Enable ".*" in Find, or click Insert on any card below.')) +
        '</div>' +
        '<div class="de-rh-cats">' + catsHtml + '</div>' +
        '<div class="de-rh-list" id="de-rh-list"></div>' +
        '<div class="de-rh-tester">' +
          '<div class="de-rh-tester-title">' + _esc(_tr('deSrRhTesterTitle', 'Live Regex Mini-Tester')) + '</div>' +
          '<input type="text" id="de-rh-tester-pat" class="de-sr-input" placeholder="' + _esc(_tr('deSrRhTesterPatPh', 'Pattern (e.g. \\d+)')) + '" />' +
          '<textarea id="de-rh-tester-sample" class="de-rh-tester-input" aria-label="' + _esc(_tr('deSrRhTesterSample', 'Sample text')) + '">' + _esc(_testerSample) + '</textarea>' +
          '<div id="de-rh-tester-out" class="de-rh-tester-out"></div>' +
        '</div>' +
      '</div>';

    _renderList(containerEl);
    _updateTester(containerEl, '');

    if (!containerEl._deRhBound) {
      containerEl._deRhBound = true;
      containerEl.addEventListener('click', (e) => {
        const catBtn = e.target.closest('[data-rh-cat]');
        if (catBtn) {
          _activeCat = catBtn.getAttribute('data-rh-cat') || 'all';
          containerEl.querySelectorAll('[data-rh-cat]').forEach(b => {
            b.classList.toggle('is-active', b.getAttribute('data-rh-cat') === _activeCat);
          });
          _renderList(containerEl);
          return;
        }
        const insBtn = e.target.closest('[data-rh-insert]');
        if (insBtn) {
          const idx = parseInt(insBtn.getAttribute('data-rh-insert'), 10);
          const item = ITEMS[idx];
          if (item && _onInsert) {
            _onInsert({
              find: item.insert,
              replace: item.replace !== undefined ? item.replace : null,
              flags: Object.assign({ regex: true }, item.flags || {})
            });
          }
          const patInput = containerEl.querySelector('#de-rh-tester-pat');
          if (patInput && item) {
            patInput.value = item.insert;
            _updateTester(containerEl, item.insert);
          }
        }
      });

      containerEl.addEventListener('input', (e) => {
        if (e.target && (e.target.id === 'de-rh-tester-pat' || e.target.id === 'de-rh-tester-sample')) {
          _updateTester(containerEl);
        }
      });
    }
  }

  function syncPattern(pattern) {
    if (!_containerEl) return;
    const patInput = _containerEl.querySelector('#de-rh-tester-pat');
    if (patInput && patInput.value !== pattern) {
      patInput.value = pattern || '';
      _updateTester(_containerEl, pattern || '');
    }
  }

  global.DeSearchRegexHelper = {
    mount: mount,
    syncPattern: syncPattern,
    getQuickPresets: function () { return QUICK_PRESETS.slice(); },
    getItems: function () { return ITEMS.slice(); }
  };
})(window);
