/**
 * js/shared/ai-report-helpers.js
 * Shared Markdown rendering, semantic HTML export, system prompt resolution,
 * and AI nav-marker controller for AI report modals.
 */
(function (global) {
  'use strict';

  function _esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function renderMarkdownToHtml(md) {
    var text = String(md || '');
    if (global.marked && typeof global.marked.parse === 'function') {
      try {
        return global.marked.parse(text, { breaks: true, gfm: true });
      } catch (_) {}
    }
    var lines = text.split(/\r?\n/);
    var out = [];
    var inList = false;
    function closeList() {
      if (inList) { out.push('</ul>'); inList = false; }
    }
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      var trimmed = line.trim();
      if (!trimmed) { closeList(); continue; }
      if (/^###\s+/.test(trimmed)) {
        closeList();
        out.push('<h3>' + _esc(trimmed.replace(/^###\s+/, '')) + '</h3>');
      } else if (/^##\s+/.test(trimmed)) {
        closeList();
        out.push('<h2>' + _esc(trimmed.replace(/^##\s+/, '')) + '</h2>');
      } else if (/^#\s+/.test(trimmed)) {
        closeList();
        out.push('<h1>' + _esc(trimmed.replace(/^#\s+/, '')) + '</h1>');
      } else if (/^[-*]\s+/.test(trimmed)) {
        if (!inList) { out.push('<ul>'); inList = true; }
        var item = _esc(trimmed.replace(/^[-*]\s+/, '')).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
        out.push('<li>' + item + '</li>');
      } else {
        closeList();
        var para = _esc(trimmed).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
        out.push('<p>' + para + '</p>');
      }
    }
    closeList();
    return out.join('\n');
  }

  function buildSemanticReportHtml(md, titleText, lang) {
    var bodyHtml = renderMarkdownToHtml(md);
    return '<!DOCTYPE html>\n<html lang="' + _esc(lang || 'en') + '">\n<head>\n' +
      '  <meta charset="UTF-8" />\n' +
      '  <title>' + _esc(titleText || 'AI Report') + '</title>\n' +
      '  <style>\n' +
      '    body { font-family: "Lexend", "Segoe UI", sans-serif; background: #f5f5f0; color: #1e1e1e; margin: 0; padding: 32px; line-height: 1.55; }\n' +
      '    .report-card { max-width: 820px; margin: 0 auto; background: #ffffff; border: 2px solid #333333; border-radius: 10px; box-shadow: 4px 4px 0 #555555; padding: 28px 32px; }\n' +
      '    h1 { margin: 0 0 12px 0; font-size: 1.45rem; border-bottom: 2px solid #333333; padding-bottom: 8px; }\n' +
      '    h2 { margin: 20px 0 8px 0; font-size: 1.05rem; color: #1e1e1e; background: #e2c96e; display: inline-block; padding: 3px 10px; border: 1.5px solid #333333; border-radius: 6px; }\n' +
      '    h3 { margin: 14px 0 6px 0; font-size: 0.95rem; }\n' +
      '    ul { margin: 8px 0 12px 20px; padding: 0; }\n' +
      '    li { margin-bottom: 6px; }\n' +
      '    p { margin: 6px 0; }\n' +
      '    @media print { body { background: #ffffff; padding: 0; } .report-card { box-shadow: none; border-width: 1.5px; } }\n' +
      '  </style>\n' +
      '</head>\n<body>\n  <main class="report-card">\n' + bodyHtml + '\n  </main>\n</body>\n</html>';
  }

  function resolveSystemPromptForTool(toolId, defaultSystemPrompt) {
    var base = String(defaultSystemPrompt || '').trim();
    if (!global.SlmService || typeof global.SlmService.resolveSystemPrompt !== 'function') {
      return base;
    }
    try {
      var custom = String(global.SlmService.resolveSystemPrompt(toolId) || '').trim();
      if (!custom) return base;
      return base ? (base + '\n\nAdditional teacher instructions:\n' + custom) : custom;
    } catch (_) {
      return base;
    }
  }

  function createNavAiMarkerController(opts) {
    opts = opts || {};
    var markerId = opts.markerId;
    var navState = 'idle';
    var navLoadTimer = null;
    var navLoadStartedAt = 0;
    var navPct = null;

    function _t(key, fallback) {
      if (global.i18n && typeof global.i18n.t === 'function') {
        var v = global.i18n.t(key);
        if (v && v !== key) return v;
      }
      return fallback || key;
    }

    function _paintLoading(lblEl) {
      if (!lblEl) return;
      var elapsedSec = navLoadStartedAt ? Math.max(0, Math.floor((Date.now() - navLoadStartedAt) / 1000)) : 0;
      var pctPart = (navPct != null && navPct >= 0) ? (Math.round(navPct) + '%') : '';
      var text = pctPart ? ('AI ' + pctPart + ' (' + elapsedSec + 's)') : ('AI (' + elapsedSec + 's)');
      if (lblEl.textContent !== text) lblEl.textContent = text;
    }

    function update(state, progress, meta) {
      var marker = document.getElementById(markerId);
      if (!marker) return;
      var lblEl = marker.querySelector('span:last-child');
      marker.classList.remove('is-idle', 'is-loading', 'is-ready');

      if (state === 'loading') {
        navState = 'loading';
        marker.classList.add('is-loading');
        if (typeof progress === 'number') navPct = progress;
        var timing = (global.SlmService && global.SlmService.getLoadTiming) ? global.SlmService.getLoadTiming() : {};
        navLoadStartedAt = (meta && meta.loadStartedAt) || timing.loadStartedAt || navLoadStartedAt || Date.now();
        _paintLoading(lblEl);
        if (!navLoadTimer) {
          navLoadTimer = setInterval(function () {
            if (navState !== 'loading') {
              clearInterval(navLoadTimer);
              navLoadTimer = null;
              return;
            }
            _paintLoading(lblEl);
          }, 500);
        }
        return;
      }

      if (navLoadTimer) {
        clearInterval(navLoadTimer);
        navLoadTimer = null;
      }
      navLoadStartedAt = 0;
      navPct = null;

      if (state === 'ready' || state === 'generating') {
        navState = 'ready';
        marker.classList.add('is-ready');
        if (lblEl && lblEl.textContent !== 'AI') lblEl.textContent = 'AI';
        marker.setAttribute('data-hover-help', _t('boardAiMarkerReady', 'AI model loaded and ready'));
      } else {
        navState = 'idle';
        marker.classList.add('is-idle');
        if (lblEl && lblEl.textContent !== 'AI') lblEl.textContent = 'AI';
        marker.setAttribute('data-hover-help', _t('boardAiMarkerIdle', 'AI model not loaded (click to open AI Studio)'));
      }
    }

    function dispose() {
      if (navLoadTimer) {
        clearInterval(navLoadTimer);
        navLoadTimer = null;
      }
    }

    if (typeof global.addEventListener === 'function') {
      global.addEventListener('beforeunload', dispose, { once: true });
    }

    return { update: update, dispose: dispose };
  }

  global.AiReportHelpers = {
    renderMarkdownToHtml: renderMarkdownToHtml,
    buildSemanticReportHtml: buildSemanticReportHtml,
    resolveSystemPromptForTool: resolveSystemPromptForTool,
    createNavAiMarkerController: createNavAiMarkerController
  };
})(typeof window !== 'undefined' ? window : this);
