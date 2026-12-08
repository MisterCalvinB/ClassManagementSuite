// Standalone Playable Games — HTML Compiler & Export Trigger
(function (global) {
  'use strict';

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function safeJsonForScript(data) {
    return JSON.stringify(data)
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/&/g, '\\u0026')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
  }

  function buildStandaloneGamesHtml(config) {
    const title = String(config.title || 'Learning Games Pack').trim();
    const subtitle = String(config.subtitle || '').trim();
    const defaultLang = config.defaultLang || 'en';
    const allowLangSwitch = config.allowLangSwitch !== false;
    const includeBankViewer = config.includeBankViewer !== false;
    const saveProgress = config.saveProgress !== false;
    const packId = 'pack_' + Date.now().toString(36);

    const packPayload = {
      packId,
      title,
      subtitle,
      defaultLang,
      allowLangSwitch,
      includeBankViewer,
      saveProgress,
      games: config.games || [],
      banks: config.banks || {}
    };

    const css = global.StandaloneGameCss ? global.StandaloneGameCss.getStandaloneGameCss() : '';
    const i18n = global.StandaloneGameI18n ? global.StandaloneGameI18n.getStandaloneGameI18n() : {};
    const runtimeJs = global.StandaloneGameRuntime ? global.StandaloneGameRuntime.getStandaloneGameRuntimeJs() : '';

    return `<!DOCTYPE html>
<html lang="${escHtml(defaultLang)}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escHtml(title)}</title>
  <style>
${css}
  </style>
</head>
<body>
  <main id="sg-app" class="sg-shell"></main>
  <script>
    window.SG_PACK = ${safeJsonForScript(packPayload)};
    window.SG_I18N = ${safeJsonForScript(i18n)};
  ${'</'}script>
  <script>
${runtimeJs}
  ${'</'}script>
</body>
</html>`;
  }

  function exportStandaloneGamesHtml(config) {
    const html = buildStandaloneGamesHtml(config);
    const baseName = String(config.filename || config.title || 'learning-games')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'learning-games';
    const filename = baseName.endsWith('.html') ? baseName : (baseName + '.html');

    if (typeof global.saveExportWithDestination === 'function') {
      return global.saveExportWithDestination({
        filename,
        content: html,
        mimeType: 'text/html;charset=utf-8',
        modalTitle: (typeof global.t === 'function' && global.t('mdbGameExportModalTitle')) || 'Export Playable Games (HTML)',
        allowDocEditor: true,
        filters: [
          { name: 'HTML Document', extensions: ['html', 'htm'] },
          { name: 'All Files', extensions: ['*'] }
        ]
      });
    }
    if (global.MdbGameExportBridge && typeof global.MdbGameExportBridge.downloadExportFile === 'function') {
      global.MdbGameExportBridge.downloadExportFile(filename, html, 'text/html');
    }
  }

  global.StandaloneGameBuilder = {
    buildStandaloneGamesHtml,
    exportStandaloneGamesHtml
  };
})(window);
