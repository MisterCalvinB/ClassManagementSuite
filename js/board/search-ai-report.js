/**
 * Class Management Tools — Vocab Search AI Micro-Analysis Report
 * Generates a concise AI micro-analysis & summary of Vocab Search results
 * and exports clean HTML/Markdown reports (gated behind DevFeatures 'aiBoard').
 */
(function (global) {
  'use strict';

  var _state = {
    query: '',
    scope: 'paragraph',
    reportText: '',
    stats: null,
    sampledExcerpts: [],
    isRunning: false,
    isSingleExcerpt: false
  };

  var _SEARCH_FOCUS_OPTIONS = [
    { id: 'frequency', labelKey: 'searchAiPillFrequency', label: 'Frequency & Distribution', section: 'Frequency & Distribution' },
    { id: 'senses', labelKey: 'searchAiPillSenses', label: 'Contextual Senses', section: 'Contextual Senses & Usage' },
    { id: 'patterns', labelKey: 'searchAiPillPatterns', label: 'Collocations & Patterns', section: 'Notable Patterns or Collocations' },
    { id: 'teaching', labelKey: 'searchAiPillTeaching', label: 'Teaching Ideas', section: 'Classroom Teaching Suggestions' }
  ];

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback || key;
  }

  function _esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function _toast(msg, isError) {
    if (typeof global.showToast === 'function') {
      global.showToast(msg, !!isError);
    } else if (typeof global.mdbToast === 'function') {
      global.mdbToast(msg);
    }
  }

  function _getReportLang() {
    if (global.ExportLangService && typeof global.ExportLangService.getLang === 'function') {
      var l = global.ExportLangService.getLang('boardSearch');
      if (l) return String(l).toLowerCase().slice(0, 2);
    }
    if (global.i18n && typeof global.i18n.getLang === 'function') {
      return String(global.i18n.getLang() || 'en').toLowerCase().slice(0, 2);
    }
    return 'en';
  }

  function _getLangName(lang) {
    if (lang === 'fr') return 'French';
    if (lang === 'de') return 'German';
    if (lang === 'it') return 'Italian';
    return 'English';
  }

  function _renderMarkdown(md) {
    var text = String(md || '').trim();
    if (!text) return '';
    if (global.AiReportHelpers && typeof global.AiReportHelpers.renderMarkdownToHtml === 'function') {
      return global.AiReportHelpers.renderMarkdownToHtml(text);
    }
    return '<p>' + _esc(text).replace(/\r?\n/g, '<br>') + '</p>';
  }

  var _rafPending = false;
  var _pendingStreamText = '';
  function _scheduleBodyRender(bodyEl, text) {
    _pendingStreamText = text || '';
    if (!bodyEl || _rafPending) return;
    _rafPending = true;
    requestAnimationFrame(function () {
      _rafPending = false;
      if (bodyEl) bodyEl.innerHTML = _renderMarkdown(_pendingStreamText);
    });
  }

  function _buildSearchFallbackReport(query, stats, samples, focusIds, customQ) {
    var hasFocus = function (id) { return !focusIds || !focusIds.length || focusIds.indexOf(id) !== -1; };
    var lines = [];
    if (customQ) {
      lines.push('> **' + _t('aiOptQuestionFallbackNotice', 'Local AI is not loaded; showing relevant search metrics for your question:') + '** ' + customQ);
      lines.push('');
    }
    if (hasFocus('frequency')) {
      lines.push('## ' + _t('searchAiFallbackFreqHeading', 'Frequency & Distribution'));
      lines.push('- ' + _t('searchAiFallbackFreqLine', '"{query}": {count} match(es) across {books} text(s).')
        .replace('{query}', '**' + query + '**')
        .replace('{count}', '**' + stats.totalMatches + '**')
        .replace('{books}', '**' + Math.max(0, stats.bookCount || 0) + '**'));
      lines.push('- ' + _t('searchAiFallbackSpreadLine', 'Positional spread: Early {early}, Middle {middle}, Late {late}.')
        .replace('{early}', '**' + stats.earlyCount + '**')
        .replace('{middle}', '**' + stats.middleCount + '**')
        .replace('{late}', '**' + stats.lateCount + '**'));
      if (stats.books && stats.books.length) {
        lines.push('- ' + _t('searchAiFallbackMatchedTexts', 'Matched texts: {texts}.')
          .replace('{texts}', stats.books.slice(0, 6).join(', ')));
      }
      lines.push('');
    }
    if (hasFocus('senses') || hasFocus('patterns')) {
      lines.push('## ' + _t('searchAiFallbackExcerptsHeading', 'Representative Excerpts'));
      (samples || []).slice(0, 5).forEach(function (item, idx) {
        var tag = item.bookTitle ? ('**[' + item.bookTitle + ']** ') : '';
        lines.push('- ' + (idx + 1) + '. ' + tag + _trimExcerpt(item.contextText, 180));
      });
      lines.push('');
    }
    if (hasFocus('teaching')) {
      lines.push('## ' + _t('searchAiFallbackTeachingHeading', 'Classroom Teaching Suggestions'));
      lines.push('- ' + _t('searchAiFallbackTeachingTip', 'Load a local AI model in AI Studio to synthesize contextual senses, collocations, and discussion prompts from these excerpts.'));
    }
    return lines.join('\n').trim();
  }

  function _isAllowed() {
    if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function') {
      return global.DevFeatures.isEnabled('aiBoard');
    }
    return true;
  }

  function _trimExcerpt(text, maxLen) {
    var clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (clean.length <= maxLen) return clean;
    var cut = clean.slice(0, maxLen);
    var sp = cut.lastIndexOf(' ');
    if (sp > maxLen * 0.6) cut = cut.slice(0, sp);
    return cut + '...';
  }

  function _sampleExcerpts(results, maxSamples) {
    if (!Array.isArray(results) || !results.length) return [];
    if (results.length <= maxSamples) return results.slice();
    var out = [];
    var step = (results.length - 1) / (maxSamples - 1);
    for (var i = 0; i < maxSamples; i++) {
      out.push(results[Math.round(i * step)]);
    }
    return out;
  }

  function _computeStats(results, totalParagraphs) {
    var total = results.length;
    var booksSet = {};
    var early = 0;
    var middle = 0;
    var late = 0;
    var denom = totalParagraphs > 1 ? (totalParagraphs - 1) : 1;

    for (var i = 0; i < total; i++) {
      var r = results[i];
      if (r.bookTitle) booksSet[r.bookTitle] = true;
      var idx = Number.isFinite(r.paragraphStartIndex) ? r.paragraphStartIndex : 0;
      var pct = totalParagraphs > 1 ? Math.round((idx / denom) * 100) : 0;
      if (pct <= 33) early++;
      else if (pct <= 66) middle++;
      else late++;
    }

    return {
      totalMatches: total,
      bookCount: Object.keys(booksSet).length,
      books: Object.keys(booksSet),
      earlyCount: early,
      middleCount: middle,
      lateCount: late
    };
  }

  function _abortRunning() {
    if (_state.abortController) {
      try { _state.abortController.abort(); } catch (_) {}
      _state.abortController = null;
    } else if (_state.isRunning && global.SlmService && typeof global.SlmService.abort === 'function') {
      global.SlmService.abort();
    }
    if (_state.isRunning) _setBusy(false);
  }

  function resetReport() {
    _abortRunning();
    _state.query = '';
    _state.reportText = '';
    _state.stats = null;
    _state.sampledExcerpts = [];
    var panel = document.getElementById('search-ai-report-panel');
    var body = document.getElementById('search-ai-report-body');
    var meta = document.getElementById('search-ai-report-meta');
    if (body) body.textContent = '';
    if (meta) meta.textContent = '';
    if (panel) panel.style.display = 'none';
  }

  function closeReport() {
    _abortRunning();
    var panel = document.getElementById('search-ai-report-panel');
    if (panel) panel.style.display = 'none';
  }

  function _mountOptions() {
    var optEl = document.getElementById('search-ai-report-options');
    if (optEl && global.AiReportOptions && typeof global.AiReportOptions.mount === 'function') {
      global.AiReportOptions.mount(optEl, {
        toolKey: 'boardSearch',
        focusOptions: _SEARCH_FOCUS_OPTIONS,
        onGenerate: function (focusIds) {
          runReport({ focusIds: focusIds, resetSingle: true });
        },
        onAskQuestion: function (questionText, focusIds) {
          runReport({ focusIds: focusIds, customQuestion: questionText });
        }
      });
    }
  }

  function _setBusy(busy) {
    _state.isRunning = Boolean(busy);
    var btn = document.getElementById('search-ai-report-btn');
    var optEl = document.getElementById('search-ai-report-options');
    if (btn) btn.disabled = _state.isRunning;
    if (optEl && global.AiReportOptions && typeof global.AiReportOptions.setBusy === 'function') {
      global.AiReportOptions.setBusy(optEl, _state.isRunning);
    }
  }

  function openReportPanel() {
    if (!_isAllowed()) return;
    var snapshot = (typeof global.getVocabSearchResults === 'function')
      ? global.getVocabSearchResults()
      : null;
    var results = (snapshot && Array.isArray(snapshot.results)) ? snapshot.results : [];
    var query = (snapshot && snapshot.query) ? String(snapshot.query).trim() : '';

    if (!results.length) {
      _toast(_t('searchAiNoResults', 'Run a search with at least one result first.'), true);
      return;
    }

    var stats = _computeStats(results, snapshot.totalParagraphs || 0);
    _state.query = query || (results[0] && results[0].word) || '';
    _state.scope = snapshot.scope || 'paragraph';
    _state.stats = stats;
    _state.sampledExcerpts = _sampleExcerpts(results, 8);
    _state.isSingleExcerpt = false;
    _state.reportText = '';

    var panel = document.getElementById('search-ai-report-panel');
    var body = document.getElementById('search-ai-report-body');
    var meta = document.getElementById('search-ai-report-meta');
    if (panel) panel.style.display = 'block';
    if (meta) {
      meta.textContent = '"' + _state.query + '" · ' + stats.totalMatches + ' ' + _t('searchAiMatchesLabel', 'matches');
    }
    if (body) {
      body.textContent = _t('aiOptReadyPrompt', 'Select focus areas above or ask a custom question, then click Generate.');
    }
    _mountOptions();
  }

  async function runReport(opts) {
    if (!_isAllowed()) return;
    if (_state.isRunning) return;
    if (opts && opts.resetSingle) _state.isSingleExcerpt = false;

    var snapshot = (typeof global.getVocabSearchResults === 'function')
      ? global.getVocabSearchResults()
      : null;
    var results = (snapshot && Array.isArray(snapshot.results)) ? snapshot.results : [];
    var query = (snapshot && snapshot.query) ? String(snapshot.query).trim() : '';

    if (!results.length && !_state.sampledExcerpts.length) {
      _toast(_t('searchAiNoResults', 'Run a search with at least one result first.'), true);
      return;
    }

    var panel = document.getElementById('search-ai-report-panel');
    var body = document.getElementById('search-ai-report-body');
    var meta = document.getElementById('search-ai-report-meta');

    if (!_state.isSingleExcerpt) {
      var stats = _computeStats(results, snapshot.totalParagraphs || 0);
      _state.query = query || (results[0] && results[0].word) || '';
      _state.scope = snapshot.scope || 'paragraph';
      _state.stats = stats;
      _state.sampledExcerpts = _sampleExcerpts(results, 8);
      if (meta) {
        meta.textContent = '"' + _state.query + '" · ' + stats.totalMatches + ' ' + _t('searchAiMatchesLabel', 'matches');
      }
    }

    var statsToUse = _state.stats || { totalMatches: _state.sampledExcerpts.length, bookCount: 0, books: [], earlyCount: 0, middleCount: 0, lateCount: 0 };
    var samples = _state.sampledExcerpts;
    var customQ = (opts && opts.customQuestion) ? String(opts.customQuestion).trim() : '';
    var focusIds = (opts && Array.isArray(opts.focusIds) && opts.focusIds.length)
      ? opts.focusIds
      : _SEARCH_FOCUS_OPTIONS.map(function (o) { return o.id; });
    var lang = _getReportLang();
    var langName = _getLangName(lang);

    var canUseSlm = Boolean(global.SlmService && typeof global.SlmService.generateText === 'function');
    if (canUseSlm && typeof global.SlmService.ensureReady === 'function') {
      var readyRes = await global.SlmService.ensureReady({ promptDownloadIfMissing: false });
      if (!readyRes || !readyRes.ok) canUseSlm = false;
    }
    if (!canUseSlm) {
      var fbMd = _buildSearchFallbackReport(_state.query, statsToUse, samples, focusIds, customQ);
      _state.reportText = fbMd;
      if (panel) panel.style.display = 'block';
      if (body) body.innerHTML = _renderMarkdown(fbMd);
      return;
    }

    _state.reportText = '';
    _setBusy(true);

    if (panel) panel.style.display = 'block';
    if (body) {
      body.textContent = _t('searchAiGenerating', 'Analysing search results with local AI...');
    }

    try {
      var excerptLines = samples.map(function (item, idx) {
        var tag = item.bookTitle ? ('[' + item.bookTitle + '] ') : '';
        return (idx + 1) + '. ' + tag + _trimExcerpt(item.contextText, _state.isSingleExcerpt ? 900 : 220);
      }).join('\n');

      var bookSummary = statsToUse.bookCount > 0
        ? ('Books matched (' + statsToUse.bookCount + '): ' + statsToUse.books.slice(0, 6).join(', '))
        : ('Source: ' + ((snapshot && snapshot.bookStatus) || 'Loaded book'));

      var sysPrompt;
      var userPrompt;
      if (customQ) {
        sysPrompt = 'You are a concise literary & vocabulary analyst. Answer the teacher\'s specific question in ' + langName + ' directly and concisely using Markdown, ' +
          'basing every claim strictly on the provided counts and excerpts. Do not invent facts outside the excerpts. Do not extrapolate percentages from the sampled excerpts to the whole book. If the excerpts are insufficient, say so clearly.';
        userPrompt = 'Answer in ' + langName + '.\nSearch term: "' + _state.query + '"\n' +
          'Total matches: ' + statsToUse.totalMatches + ' (Early: ' + statsToUse.earlyCount + ', Middle: ' + statsToUse.middleCount + ', Late: ' + statsToUse.lateCount + ')\n' +
          bookSummary + '\n\nSampled Excerpts (subset only):\n"""\n' + excerptLines + '\n"""\n\nTeacher question:\n"""\n' + customQ + '\n"""';
      } else {
        var selectedSections = _SEARCH_FOCUS_OPTIONS
          .filter(function (o) { return focusIds.indexOf(o.id) !== -1; })
          .map(function (o, idx) { return '(' + (idx + 1) + ') ' + o.section; });
        sysPrompt = 'You are a concise literary & vocabulary analyst. Write a focused Markdown micro-analysis in ' + langName + ' covering ONLY these ## sections (translate headings into ' + langName + '): ' +
          selectedSections.join(', ') + '. Base every claim strictly on the provided counts and excerpts. Do not invent facts outside the excerpts or extrapolate sample ratios to the whole corpus. If excerpts are too short to show clear patterns, state that clearly.';
        userPrompt = 'Search term: "' + _state.query + '"\n' +
          'Scope: ' + _state.scope + '\n' +
          'Total matches: ' + statsToUse.totalMatches + ' (Early: ' + statsToUse.earlyCount + ', Middle: ' + statsToUse.middleCount + ', Late: ' + statsToUse.lateCount + ')\n' +
          bookSummary + '\n\n' +
          'Representative excerpts (subset only):\n"""\n' + excerptLines + '\n"""\n\n' +
          'Write a clear micro-analysis summary in ' + langName + ' for a teacher.';
      }
      if (global.AiReportHelpers && typeof global.AiReportHelpers.resolveSystemPromptForTool === 'function') {
        sysPrompt = global.AiReportHelpers.resolveSystemPromptForTool('board-search', sysPrompt);
      }

      var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      _state.abortController = ctrl;
      var result = await global.SlmService.generateText({
        systemPrompt: sysPrompt,
        userPrompt: userPrompt,
        temperature: 0.15,
        topK: 20,
        repetitionPenalty: 1.15,
        enableThinking: false,
        maxNewTokens: 640,
        signal: ctrl ? ctrl.signal : undefined,
        onToken: function (_tok, partial) {
          if (ctrl && ctrl.signal.aborted) return;
          if (body && partial) _scheduleBodyRender(body, partial);
        }
      });
      if (ctrl && ctrl.signal.aborted) return;

      var finalText = (result && result.text) ? result.text.trim() : '';
      if (!finalText) finalText = _buildSearchFallbackReport(_state.query, statsToUse, samples, focusIds, customQ);
      _state.reportText = finalText;
      if (body) body.innerHTML = _renderMarkdown(finalText);
    } catch (err) {
      if (_state.abortController && _state.abortController.signal.aborted) return;
      var fbErr = _buildSearchFallbackReport(_state.query, statsToUse, samples, focusIds, customQ);
      _state.reportText = fbErr;
      if (body) body.innerHTML = _renderMarkdown(fbErr);
    } finally {
      _state.abortController = null;
      _setBusy(false);
    }
  }

  async function analyseExcerpt(index) {
    if (!_isAllowed()) return;
    if (_state.isRunning) return;

    var snapshot = (typeof global.getVocabSearchResults === 'function')
      ? global.getVocabSearchResults()
      : null;
    var results = (snapshot && Array.isArray(snapshot.results)) ? snapshot.results : [];
    var item = results[index];
    if (!item) {
      _toast(_t('searchAiNoResults', 'Run a search with at least one result first.'), true);
      return;
    }
    if (!global.SlmService || typeof global.SlmService.generateText !== 'function') {
      _toast(_t('drAiUnavailable', 'Local AI (SlmService) is not available.'), true);
      return;
    }

    var btn = document.getElementById('search-ai-report-btn');
    var panel = document.getElementById('search-ai-report-panel');
    var body = document.getElementById('search-ai-report-body');
    var meta = document.getElementById('search-ai-report-meta');

    var query = (snapshot && snapshot.query) ? String(snapshot.query).trim() : (item.word || '');
    var totalParas = snapshot.totalParagraphs || 0;
    var pct = (totalParas > 1 && Number.isFinite(item.paragraphStartIndex))
      ? Math.round((item.paragraphStartIndex / (totalParas - 1)) * 100)
      : null;

    _state.query = query;
    _state.scope = snapshot.scope || 'paragraph';
    _state.stats = {
      totalMatches: 1,
      bookCount: item.bookTitle ? 1 : 0,
      books: item.bookTitle ? [item.bookTitle] : [],
      earlyCount: (pct !== null && pct <= 33) ? 1 : 0,
      middleCount: (pct !== null && pct > 33 && pct <= 66) ? 1 : 0,
      lateCount: (pct !== null && pct > 66) ? 1 : 0
    };
    _state.sampledExcerpts = [item];
    _state.isSingleExcerpt = true;
    _state.reportText = '';
    _setBusy(true);
    _mountOptions();

    if (panel) panel.style.display = 'block';
    if (meta) {
      var resLabel = _t('searchAiExcerptMeta', 'Excerpt #{index}').replace('{index}', String(index + 1));
      meta.textContent = resLabel + ' · "' + query + '"' + (item.bookTitle ? (' · ' + item.bookTitle) : '') + (pct !== null ? (' (' + pct + '%)') : '');
    }
    if (body) {
      body.textContent = _t('searchAiGenerating', 'Analysing search results with local AI...');
    }
    if (btn) btn.disabled = true;

    try {
      var langName = _getLangName(_getReportLang());
      var sysPrompt = 'You are a concise literary & linguistic analyst. Analyse the single provided excerpt in ' + langName + ' in 3 short Markdown bullet points: ' +
        '(1) Contextual meaning and grammatical/semantic role of the target word, ' +
        '(2) Tone, register, or stylistic features in this passage, ' +
        '(3) Key collocations or clues in the surrounding text. ' +
        'Base every claim strictly on the provided excerpt. Do not invent facts outside the excerpt.';
      if (global.AiReportHelpers && typeof global.AiReportHelpers.resolveSystemPromptForTool === 'function') {
        sysPrompt = global.AiReportHelpers.resolveSystemPromptForTool('board-search', sysPrompt);
      }

      var userPrompt = 'Target word: "' + query + '"\n' +
        (item.bookTitle ? ('Book: ' + item.bookTitle + '\n') : '') +
        (pct !== null ? ('Position in text: ' + pct + '%\n') : '') +
        'Excerpt:\n"""\n' + _trimExcerpt(item.contextText, 900) + '\n"""\n\n' +
        'Provide a concise excerpt analysis in ' + langName + ' for a teacher.';

      var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
      _state.abortController = ctrl;
      var result = await global.SlmService.generateText({
        systemPrompt: sysPrompt,
        userPrompt: userPrompt,
        temperature: 0.15,
        topK: 20,
        repetitionPenalty: 1.15,
        enableThinking: false,
        maxNewTokens: 420,
        signal: ctrl ? ctrl.signal : undefined,
        onToken: function (_tok, partial) {
          if (ctrl && ctrl.signal.aborted) return;
          if (body && partial) _scheduleBodyRender(body, partial);
        }
      });
      if (ctrl && ctrl.signal.aborted) return;

      var finalText = (result && result.text) ? result.text.trim() : '';
      _state.reportText = finalText;
      if (body) body.innerHTML = _renderMarkdown(finalText || _t('drAiNoOutput', 'No response generated.'));
    } catch (err) {
      if (_state.abortController && _state.abortController.signal.aborted) return;
      if (body) body.textContent = (err && err.message) ? err.message : 'Local AI generation failed.';
    } finally {
      _state.abortController = null;
      _setBusy(false);
    }
  }

  async function exportReport(format) {
    if (!_isAllowed()) return;
    if (!_state.reportText || !_state.reportText.trim()) {
      _toast(_t('searchAiExportEmpty', 'Generate a search AI report first.'), true);
      return;
    }

    var safeQuery = (_state.query || 'search').replace(/[\/\\?*:|"<>]/g, '-');
    var ext = format === 'md' ? 'md' : 'html';
    var filename = 'vocab-search-' + safeQuery + '-ai-report.' + ext;
    var stats = _state.stats || { totalMatches: 0, earlyCount: 0, middleCount: 0, lateCount: 0 };

    var content = '';
    if (ext === 'md') {
      var mdExcerpts = _state.sampledExcerpts.map(function (item, idx) {
        var tag = item.bookTitle ? (' (' + item.bookTitle + ')') : '';
        return (idx + 1) + '. ' + _trimExcerpt(item.contextText, 240) + tag;
      }).join('\n');

      var expLang = _getReportLang();
      var expTitle = _t('searchAiExportTitle', 'Vocab Search AI Micro-Analysis');
      var expMatches = _t('searchAiExportMatches', 'Matches');
      var expEarly = _t('searchAiExportEarly', 'Early');
      var expMiddle = _t('searchAiExportMiddle', 'Middle');
      var expLate = _t('searchAiExportLate', 'Late');
      var expScope = _t('searchAiExportScope', 'Scope');
      var expAnalysisH = _t('searchAiExportAnalysisHeading', 'AI Micro-Analysis');
      var expExcerptsH = _t('searchAiExportExcerptsHeading', 'Sampled Excerpts');

      content = '# ' + expTitle + ': "' + _state.query + '"\n\n' +
        '- **' + expMatches + '**: ' + stats.totalMatches + '\n' +
        '- **' + expEarly + ' / ' + expMiddle + ' / ' + expLate + '**: ' + stats.earlyCount + ' | ' + stats.middleCount + ' | ' + stats.lateCount + '\n' +
        '- **' + expScope + '**: ' + _state.scope + '\n\n' +
        '## ' + expAnalysisH + '\n\n' + _state.reportText + '\n\n' +
        '## ' + expExcerptsH + '\n\n' + mdExcerpts + '\n';
    } else {
      var expLangHtml = _getReportLang();
      var expTitleHtml = _t('searchAiExportTitle', 'Vocab Search AI Micro-Analysis');
      var expMatchesHtml = _t('searchAiExportMatches', 'Matches');
      var expEarlyHtml = _t('searchAiExportEarly', 'Early');
      var expMiddleHtml = _t('searchAiExportMiddle', 'Middle');
      var expLateHtml = _t('searchAiExportLate', 'Late');
      var expAnalysisHHtml = _t('searchAiExportAnalysisHeading', 'AI Micro-Analysis');
      var expExcerptsHHtml = _t('searchAiExportExcerptsHeading', 'Sampled Excerpts');
      var paragraphsHtml = _renderMarkdown(_state.reportText);
      var excerptsHtml = _state.sampledExcerpts.map(function (item) {
        var tag = item.bookTitle ? ('<span class="sr-book-tag">' + _esc(item.bookTitle) + '</span> ') : '';
        return '<li>' + tag + _esc(_trimExcerpt(item.contextText, 240)) + '</li>';
      }).join('');

      content = '<!DOCTYPE html><html lang="' + _esc(expLangHtml) + '"><head><meta charset="UTF-8"><title>' + _esc(expTitleHtml) + ': ' +
        _esc(_state.query) + '</title><style>' +
        'body{font-family:Lexend,Segoe UI,Arial,sans-serif;background:#f5f5f0;color:#111;max-width:860px;margin:28px auto;padding:0 16px;line-height:1.55;}' +
        '.sr-rep-card{background:#fff;border:2px solid #333;border-radius:10px;box-shadow:4px 4px 0 #555;padding:18px;margin-bottom:16px;}' +
        '.sr-rep-ai{background:#f3f0fa;border-left:6px solid #8b7cc2;}' +
        '.sr-rep-meta{display:flex;gap:12px;flex-wrap:wrap;font-size:0.86rem;color:#333;margin-top:8px;}' +
        '.sr-rep-pill{background:#f5f5f0;border:1.5px solid #333;border-radius:6px;padding:4px 10px;font-weight:700;}' +
        '.sr-book-tag{display:inline-block;background:#e2c96e;border:1px solid #333;border-radius:4px;padding:1px 6px;font-size:0.78rem;font-weight:700;margin-right:4px;}' +
        '</style></head><body>' +
        '<div class="sr-rep-card"><h1>' + _esc(expTitleHtml) + ': &ldquo;' + _esc(_state.query) + '&rdquo;</h1>' +
        '<div class="sr-rep-meta">' +
        '<span class="sr-rep-pill">' + _esc(expMatchesHtml) + ': ' + _esc(stats.totalMatches) + '</span>' +
        '<span class="sr-rep-pill">' + _esc(expEarlyHtml) + ': ' + _esc(stats.earlyCount) + '</span>' +
        '<span class="sr-rep-pill">' + _esc(expMiddleHtml) + ': ' + _esc(stats.middleCount) + '</span>' +
        '<span class="sr-rep-pill">' + _esc(expLateHtml) + ': ' + _esc(stats.lateCount) + '</span>' +
        '</div></div>' +
        '<div class="sr-rep-card sr-rep-ai"><h2>' + _esc(expAnalysisHHtml) + '</h2>' + paragraphsHtml + '</div>' +
        '<div class="sr-rep-card"><h2>' + _esc(expExcerptsHHtml) + '</h2><ol>' + excerptsHtml + '</ol></div>' +
        '</body></html>';
    }

    if (global.saveExportWithDestination) {
      return await global.saveExportWithDestination({
        filename: filename,
        toolKey: 'boardSearchAiReport',
        mimeType: ext === 'md' ? 'text/markdown;charset=utf-8' : 'text/html;charset=utf-8',
        allowDocEditor: true,
        filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
        buildContent: function () { return content; }
      });
    }
    if (global.Desktop && typeof global.Desktop.isElectron === 'function' && global.Desktop.isElectron() && typeof global.Desktop.saveToDisk === 'function') {
      var res = await global.Desktop.saveToDisk({
        title: 'Export Vocab Search AI Report',
        defaultPath: filename,
        filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
        content: content,
        encoding: 'utf8'
      });
      if (res && res.ok && typeof global.showExportSuccessPopup === 'function') {
        global.showExportSuccessPopup(res.path, filename);
      }
    } else {
      var blob = new Blob([content], { type: ext === 'md' ? 'text/markdown;charset=utf-8' : 'text/html;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); }, 100);
    }
  }

  function _bindEvents() {
    var runBtn = document.getElementById('search-ai-report-btn');
    var expHtmlBtn = document.getElementById('search-ai-export-html-btn');
    var expMdBtn = document.getElementById('search-ai-export-md-btn');
    var closeBtn = document.getElementById('search-ai-close-btn');
    var ctxAnalyseItem = document.getElementById('search-ctx-ai-analyse-item');

    if (runBtn && !runBtn._searchAiBound) {
      runBtn._searchAiBound = true;
      runBtn.addEventListener('click', openReportPanel);
    }
    if (expHtmlBtn && !expHtmlBtn._searchAiBound) {
      expHtmlBtn._searchAiBound = true;
      expHtmlBtn.addEventListener('click', function () { exportReport('html'); });
    }
    if (expMdBtn && !expMdBtn._searchAiBound) {
      expMdBtn._searchAiBound = true;
      expMdBtn.addEventListener('click', function () { exportReport('md'); });
    }
    if (closeBtn && !closeBtn._searchAiBound) {
      closeBtn._searchAiBound = true;
      closeBtn.addEventListener('click', closeReport);
    }
    if (ctxAnalyseItem && !ctxAnalyseItem._searchAiBound) {
      ctxAnalyseItem._searchAiBound = true;
      ctxAnalyseItem.addEventListener('click', function () {
        var menu = document.getElementById('search-ctx-menu');
        var idx = menu && menu.dataset.searchIndex != null ? parseInt(menu.dataset.searchIndex, 10) : -1;
        if (menu) {
          menu.style.display = 'none';
          delete menu.dataset.searchIndex;
        }
        if (!Number.isNaN(idx) && idx >= 0) {
          analyseExcerpt(idx);
        }
      });
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', _bindEvents);
    } else {
      _bindEvents();
    }
  }

  global.SearchAiReport = {
    runReport: runReport,
    analyseExcerpt: analyseExcerpt,
    resetReport: resetReport,
    closeReport: closeReport,
    exportReport: exportReport
  };
})(typeof window !== 'undefined' ? window : globalThis);
