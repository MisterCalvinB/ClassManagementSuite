/**
 * js/css-studio/css-studio-editor.js
 * Monaco CSS code editor integration with textarea fallback and app class snippets.
 */
(function (global) {
  'use strict';

  var _editor = null;
  var _monacoReady = false;
  var _suppressChange = false;
  var _onChangeCb = null;
  var _decorations = [];

  var SNIPPETS = {
    card: '\n.report-card, .card {\n  background: var(--exp-bg-surface);\n  border: var(--exp-border-width) solid var(--exp-border-color);\n  border-radius: var(--exp-border-radius);\n  box-shadow: var(--exp-shadow);\n  padding: 14px 18px;\n}\n',
    table: '\ntable.data-table th {\n  background: var(--exp-table-th-bg);\n  text-transform: uppercase;\n  font-size: 11px;\n  letter-spacing: 0.04em;\n}\n',
    badge: '\n.badge-custom {\n  display: inline-block;\n  padding: 2px 8px;\n  border-radius: var(--exp-border-radius-sm);\n  background: var(--exp-accent-blue);\n  color: #ffffff;\n  font-weight: 700;\n}\n',
    print: '\n@media print {\n  body { background: #ffffff; padding: 0 5px 5px 0; }\n  .report-card { break-inside: avoid; }\n  table { width: 100% !important; overflow: visible !important; page-break-inside: auto !important; break-inside: auto !important; }\n  .page-break { page-break-before: always; }\n}\n'
  };

  function getValue() {
    if (_editor) return _editor.getValue();
    var ta = document.getElementById('csCodeFallback');
    return ta ? ta.value : '';
  }

  function setValue(cssText) {
    var val = cssText == null ? '' : String(cssText);
    _suppressChange = true;
    try {
      if (_editor && _editor.getValue() !== val) {
        _editor.setValue(val);
      }
      var ta = document.getElementById('csCodeFallback');
      if (ta && ta.value !== val) {
        ta.value = val;
      }
    } finally {
      _suppressChange = false;
    }
  }

  function setReadOnly(readOnly) {
    if (_editor) {
      _editor.updateOptions({ readOnly: !!readOnly });
    }
    var ta = document.getElementById('csCodeFallback');
    if (ta) ta.readOnly = !!readOnly;
  }

  function insertSnippet(key) {
    var snippet = SNIPPETS[key];
    if (!snippet) return;
    if (_editor) {
      var model = _editor.getModel();
      var pos = _editor.getPosition() || { lineNumber: model.getLineCount(), column: 1 };
      _editor.executeEdits('css-studio-snippet', [{
        range: {
          startLineNumber: pos.lineNumber,
          startColumn: pos.column,
          endLineNumber: pos.lineNumber,
          endColumn: pos.column
        },
        text: snippet
      }]);
      _editor.focus();
      return;
    }
    var ta = document.getElementById('csCodeFallback');
    if (ta && !ta.readOnly) {
      ta.value += snippet;
      if (typeof _onChangeCb === 'function') _onChangeCb(ta.value);
    }
  }

  function layout() {
    if (_editor && typeof _editor.layout === 'function') {
      _editor.layout();
    }
  }

  function highlightRules(rules) {
    if (!_editor || !global.monaco) return;
    var list = Array.isArray(rules) ? rules : [];
    var decs = list.map(function (r) {
      return {
        range: new global.monaco.Range(r.startLine || 1, 1, r.endLine || r.startLine || 1, 999),
        options: {
          isWholeLine: true,
          className: 'cmt-css-highlight-line',
          inlineClassName: 'cmt-css-highlight-inline'
        }
      };
    });
    _decorations = _editor.deltaDecorations(_decorations, decs);
    if (list.length > 0) {
      var target = list.find(function (r) { return r.isDirect; }) || list[0];
      _editor.revealLineInCenter(target.startLine || 1);
    }
  }

  function revealLine(line) {
    if (!_editor) return;
    var ln = Math.max(1, parseInt(line, 10) || 1);
    _editor.revealLineInCenter(ln);
    _editor.setPosition({ lineNumber: ln, column: 1 });
    _editor.focus();
  }

  function init(onChange) {
    _onChangeCb = onChange;
    var ta = document.getElementById('csCodeFallback');
    if (ta) {
      ta.addEventListener('input', function () {
        if (!_suppressChange && typeof _onChangeCb === 'function') {
          _onChangeCb(ta.value);
        }
      });
    }

    var container = document.getElementById('csMonacoContainer');
    if (!container || typeof global.require !== 'function') return;

    try {
      global.require.config({ paths: { vs: '../modules/monaco-editor/min/vs' } });
      global.require(['vs/editor/editor.main'], function () {
        if (_monacoReady || !container) return;
        _monacoReady = true;
        var initialVal = ta ? ta.value : '';
        if (ta) ta.style.display = 'none';
        _editor = global.monaco.editor.create(container, {
          value: initialVal,
          language: 'css',
          theme: 'vs',
          automaticLayout: true,
          minimap: { enabled: false },
          fontSize: 13,
          lineNumbers: 'on',
          scrollBeyondLastLine: false,
          wordWrap: 'on',
          tabSize: 2
        });
        _editor.onDidChangeModelContent(function () {
          if (!_suppressChange && typeof _onChangeCb === 'function') {
            _onChangeCb(_editor.getValue());
          }
        });
      });
    } catch (err) {
      console.warn('[CssStudioEditor] Monaco init fallback to textarea:', err);
    }
  }

  global.CssStudioEditor = {
    init: init,
    getValue: getValue,
    setValue: setValue,
    setReadOnly: setReadOnly,
    insertSnippet: insertSnippet,
    layout: layout,
    highlightRules: highlightRules,
    revealLine: revealLine
  };
})(window);
