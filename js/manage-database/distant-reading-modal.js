/**
 * Class Management Tools — Manage Database Distant Reading Modal
 * Reuses existing Distant Reading engines (Characters, Stylistics, Themes, Collocations)
 * directly on EPUB files in user/custom-data/books/ and persists results inside
 * the .epub archive as cmt-distant-reading.yaml (via EpubYamlService).
 */
(function (root) {
  'use strict';

  var _state = {
    relPath: '',
    fileName: '',
    arrayBuffer: null,
    bookTitle: '',
    rawText: '',
    sections: [],
    lang: 'en',
    langOverride: 'auto',
    activeTab: 'characters',
    detectedCharacters: [],
    mergeSelectedIds: new Set(),
    lastMetrics: null,
    pairExcerpts: {},
    stylistics: null,
    themes: null,
    customThemes: [],
    collocations: null,
    idiomsResult: null,
    yamlText: '',
    yamlSourcePath: '',
    loadedFromYaml: false,
    dirty: false,
    running: false,
    onSaved: null
  };

  function tr(key, fallback, vars) {
    var out = fallback !== undefined ? fallback : key;
    try {
      if (root.i18n && typeof root.i18n.t === 'function') {
        var v = root.i18n.t(key);
        if (v && v !== key) out = v;
      }
    } catch (_) {}
    if (vars && typeof vars === 'object') {
      Object.keys(vars).forEach(function (k) {
        out = out.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      });
    }
    return out;
  }

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function toast(msg, isError) {
    if (typeof root.showToast === 'function') root.showToast(msg, !!isError);
  }

  function formatBytes(n) {
    var num = Number(n) || 0;
    if (num < 1024) return num + ' B';
    return (num / 1024).toFixed(1) + ' KB';
  }

  function setProgress(pct, visible) {
    var wrap = document.getElementById('mdb-dr-progress-wrap');
    var fill = document.getElementById('mdb-dr-progress-fill');
    if (wrap) wrap.classList.toggle('hidden', !visible);
    if (fill) fill.style.width = Math.max(0, Math.min(100, Number(pct) || 0)) + '%';
  }

  function updateStatusBadge() {
    var badge = document.getElementById('mdb-dr-yaml-status');
    if (!badge) return;
    if (_state.dirty) {
      badge.textContent = tr('mdbDrStatusUnsaved', 'Unsaved YAML');
      badge.className = 'mdb-dr-status-badge is-dirty';
    } else if (_state.loadedFromYaml) {
      badge.textContent = tr('mdbDrStatusLoaded', 'Loaded from EPUB');
      badge.className = 'mdb-dr-status-badge is-saved';
    } else {
      badge.textContent = tr('mdbDrStatusEmpty', 'No embedded YAML');
      badge.className = 'mdb-dr-status-badge';
    }
  }

  function updateHeaderStats() {
    var titleEl = document.getElementById('mdb-dr-book-title');
    var langBadge = document.getElementById('mdb-dr-lang-badge');
    var statsEl = document.getElementById('mdb-dr-corpus-stats');
    if (titleEl) titleEl.textContent = _state.bookTitle || _state.fileName || '';
    if (langBadge) langBadge.textContent = (_state.lang || 'en').toUpperCase();
    if (statsEl) {
      var wc = _state.rawText ? _state.rawText.trim().split(/\s+/).filter(Boolean).length : 0;
      statsEl.textContent = tr('mdbDrCorpusStats', '{words} words · {sections} sections', {
        words: wc.toLocaleString(),
        sections: _state.sections.length
      });
    }
    updateStatusBadge();
  }

  function detectLang() {
    if (_state.langOverride && _state.langOverride !== 'auto') {
      _state.lang = _state.langOverride;
    } else if (root.CharacterNetworkService && typeof root.CharacterNetworkService.detectLanguage === 'function' && _state.rawText) {
      _state.lang = root.CharacterNetworkService.detectLanguage(_state.rawText) || 'en';
    }
    updateHeaderStats();
  }

  function rebuildYaml() {
    if (!root.EpubYamlService) return '';
    var payload = root.EpubYamlService.buildPayload(_state, {
      bookTitle: _state.bookTitle,
      lang: _state.lang,
      sectionCount: _state.sections.length,
      scopeMode: 'full',
      selectedSectionIndices: []
    });
    _state.yamlText = root.EpubYamlService.toYaml(payload);
    renderYamlPreview();
    return _state.yamlText;
  }

  function hydrateFromYaml(data) {
    if (!data || typeof data !== 'object') return;
    if (data.book) {
      if (data.book.lang) _state.lang = String(data.book.lang);
      if (data.book.title && !_state.bookTitle) _state.bookTitle = String(data.book.title);
    }
    if (Array.isArray(data.characters)) {
      _state.detectedCharacters = data.characters.map(function (c) {
        return {
          id: String(c.id || ''),
          name: String(c.name || c.label || ''),
          count: Number(c.count || 0),
          enabled: c.enabled !== false,
          aliases: Array.isArray(c.aliases) ? c.aliases.slice() : [],
          community: Number(c.community || 0),
          degree: Number(c.degree || 0),
          weightedDegree: Number(c.weightedDegree || 0),
          betweenness: Number(c.centrality || 0)
        };
      });
    }
    if (Array.isArray(data.edges) || Array.isArray(data.characters)) {
      _state.lastMetrics = {
        nodes: _state.detectedCharacters.slice(),
        edges: Array.isArray(data.edges) ? data.edges.slice() : []
      };
    }
    if (data.pairExcerpts && typeof data.pairExcerpts === 'object') {
      _state.pairExcerpts = data.pairExcerpts;
    }
    if (data.stylistics && data.stylistics.readability) {
      _state.stylistics = {
        readability: data.stylistics.readability,
        lexical: data.stylistics.lexical || {},
        pacingCurve: Array.isArray(data.stylistics.pacingCurve) ? data.stylistics.pacingCurve : []
      };
    }
    if (data.themes) {
      _state.themes = {
        fields: Array.isArray(data.themes.fields) ? data.themes.fields : [],
        arc: Array.isArray(data.themes.arc) ? data.themes.arc : [],
        keyphrases: Array.isArray(data.themes.keyphrases) ? data.themes.keyphrases : []
      };
      if (Array.isArray(data.themes.customThemes)) {
        _state.customThemes = data.themes.customThemes;
      }
    }
    if (data.collocations) {
      _state.collocations = Array.isArray(data.collocations.top) ? data.collocations.top : [];
      _state.idiomsResult = Array.isArray(data.collocations.idioms) ? data.collocations.idioms : [];
    }
  }

  function switchTab(tab) {
    _state.activeTab = tab;
    var btns = document.querySelectorAll('#mdb-dr-tabs .mdb-dr-tab-btn');
    for (var i = 0; i < btns.length; i++) {
      btns[i].classList.toggle('active', btns[i].getAttribute('data-dr-tab') === tab);
    }
    var panels = document.querySelectorAll('#mdb-dr-modal-bg .mdb-dr-tab-panel');
    for (var j = 0; j < panels.length; j++) {
      panels[j].classList.toggle('hidden', panels[j].id !== 'mdb-dr-panel-' + tab);
    }
    if (tab === 'yaml') rebuildYaml();
  }

  // ── Renders ───────────────────────────────────────────────────────────────
  function renderCharacters() {
    var tbody = document.getElementById('mdb-dr-chars-tbody');
    var edgesEl = document.getElementById('mdb-dr-edges-list');
    var mergeBtn = document.getElementById('mdb-dr-merge-btn');
    if (mergeBtn) mergeBtn.disabled = _state.mergeSelectedIds.size < 2;
    if (!tbody) return;

    if (!_state.detectedCharacters.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="mdb-dr-empty-cell">' +
        esc(tr('mdbDrNoChars', 'No characters analyzed yet. Click "Run All Analyses" or "Scan Characters".')) + '</td></tr>';
    } else {
      var nodesMap = {};
      if (_state.lastMetrics && Array.isArray(_state.lastMetrics.nodes)) {
        _state.lastMetrics.nodes.forEach(function (n) { nodesMap[n.id] = n; });
      }
      tbody.innerHTML = _state.detectedCharacters.slice(0, 80).map(function (c) {
        var mn = nodesMap[c.id] || c;
        var checked = _state.mergeSelectedIds.has(c.id) ? ' checked' : '';
        return (
          '<tr>' +
            '<td><input type="checkbox" class="mdb-dr-char-chk" data-char-id="' + esc(c.id) + '"' + checked + ' /></td>' +
            '<td><strong>' + esc(c.name) + '</strong>' +
              (c.aliases && c.aliases.length ? ' <span class="mdb-dr-muted">(' + esc(c.aliases.slice(0, 3).join(', ')) + ')</span>' : '') +
            '</td>' +
            '<td>' + esc(c.count || 0) + '</td>' +
            '<td>' + esc(mn.degree || 0) + '</td>' +
            '<td>' + esc(typeof mn.betweenness === 'number' ? mn.betweenness.toFixed(2) : (mn.centrality || 0)) + '</td>' +
          '</tr>'
        );
      }).join('');
    }

    if (edgesEl) {
      var edges = (_state.lastMetrics && Array.isArray(_state.lastMetrics.edges)) ? _state.lastMetrics.edges : [];
      if (!edges.length) {
        edgesEl.innerHTML = '<div class="mdb-dr-muted">' + esc(tr('mdbDrNoEdges', 'No co-occurrence links computed yet.')) + '</div>';
      } else {
        var nameMap = {};
        _state.detectedCharacters.forEach(function (c) { nameMap[c.id] = c.name; });
        var sorted = edges.slice().sort(function (a, b) { return (b.weight || 0) - (a.weight || 0); }).slice(0, 30);
        edgesEl.innerHTML = sorted.map(function (e) {
          var a = nameMap[e.source || e.a] || e.source || e.a;
          var b = nameMap[e.target || e.b] || e.target || e.b;
          return '<div class="mdb-dr-edge-chip"><span>' + esc(a) + ' — ' + esc(b) + '</span><strong>' + esc(e.weight || e.count || 0) + '</strong></div>';
        }).join('');
      }
    }
  }

  function renderStylistics() {
    var grid = document.getElementById('mdb-dr-stylistics-kpis');
    var curveEl = document.getElementById('mdb-dr-pacing-curve');
    if (!grid) return;
    if (!_state.stylistics || !_state.stylistics.readability) {
      grid.innerHTML = '<div class="mdb-dr-muted">' + esc(tr('mdbDrNoStylistics', 'Run analysis to compute readability and lexical richness metrics.')) + '</div>';
      if (curveEl) curveEl.innerHTML = '';
      return;
    }
    var r = _state.stylistics.readability;
    var lex = _state.stylistics.lexical || _state.stylistics.vocabulary || {};
    var kpis = [
      { label: 'Flesch-Kincaid Grade', value: r.fleschKincaidGrade },
      { label: 'Reading Ease', value: r.fleschReadingEase },
      { label: 'Kandel-Moles (FR)', value: r.kandelMoles },
      { label: 'Gunning Fog', value: r.gunningFog },
      { label: 'SMOG', value: r.smog },
      { label: 'ARI', value: r.ari },
      { label: 'LIX', value: r.lix },
      { label: tr('mdbDrAvgSentLen', 'Avg Sentence'), value: (r.avgSentenceLength || 0) + ' w' },
      { label: 'TTR', value: lex.ttr != null ? lex.ttr : '—' },
      { label: 'MATTR', value: lex.mattr != null ? lex.mattr : '—' },
      { label: 'Hapax %', value: (lex.hapaxPct != null ? lex.hapaxPct : lex.hapaxPercentage) != null ? ((lex.hapaxPct != null ? lex.hapaxPct : lex.hapaxPercentage) + '%') : '—' },
      { label: "Yule's K", value: lex.yulesK != null ? lex.yulesK : '—' }
    ];
    grid.innerHTML = kpis.map(function (k) {
      return '<div class="mdb-dr-kpi"><div class="mdb-dr-kpi-val">' + esc(k.value) + '</div><div class="mdb-dr-kpi-lbl">' + esc(k.label) + '</div></div>';
    }).join('');

    if (curveEl) {
      var curve = _state.stylistics.curve || _state.stylistics.pacingCurve || [];
      if (!curve.length) {
        curveEl.innerHTML = '';
        return;
      }
      var maxFk = Math.max(1, Math.max.apply(null, curve.map(function (p) { return Number(p.fleschKincaidGrade != null ? p.fleschKincaidGrade : p.fk) || 0; })));
      curveEl.innerHTML = curve.slice(0, 24).map(function (p, i) {
        var val = Number(p.fleschKincaidGrade != null ? p.fleschKincaidGrade : p.fk) || 0;
        var pct = Math.max(6, Math.round((val / maxFk) * 100));
        return '<div class="mdb-dr-bar-col" title="' + esc((p.label || ('S' + (i + 1))) + ': ' + val) + '">' +
          '<div class="mdb-dr-bar" style="height:' + pct + '%;"></div>' +
          '<span>' + esc(i + 1) + '</span></div>';
      }).join('');
    }
  }

  function renderThemes() {
    var listEl = document.getElementById('mdb-dr-themes-list');
    var kpEl = document.getElementById('mdb-dr-keyphrases-list');
    var arcEl = document.getElementById('mdb-dr-arc-bars');
    if (!listEl) return;
    if (!_state.themes) {
      listEl.innerHTML = '<div class="mdb-dr-muted">' + esc(tr('mdbDrNoThemes', 'Run analysis to detect themes, keyphrases, and narrative arc.')) + '</div>';
      if (kpEl) kpEl.innerHTML = '';
      if (arcEl) arcEl.innerHTML = '';
      return;
    }
    var fields = Array.isArray(_state.themes.fields) ? _state.themes.fields : [];
    var maxCount = Math.max(1, Math.max.apply(null, fields.map(function (f) { return Number(f.count || f.hits) || 0; })));
    listEl.innerHTML = fields.slice(0, 20).map(function (f) {
      var cnt = Number(f.count || f.hits || 0);
      var pct = Math.max(4, Math.round((cnt / maxCount) * 100));
      return (
        '<div class="mdb-dr-theme-row">' +
          '<span class="mdb-dr-theme-lbl">' + esc(f.label || f.name || f.id) + '</span>' +
          '<div class="mdb-dr-theme-track"><div class="mdb-dr-theme-fill" style="width:' + pct + '%;"></div></div>' +
          '<span class="mdb-dr-theme-cnt">' + esc(cnt) + '</span>' +
        '</div>'
      );
    }).join('') || '<div class="mdb-dr-muted">—</div>';

    if (kpEl) {
      var kps = Array.isArray(_state.themes.keyphrases) ? _state.themes.keyphrases : [];
      kpEl.innerHTML = kps.slice(0, 24).map(function (kp) {
        return '<span class="mdb-dr-chip">' + esc(kp.term || kp.phrase || kp.word) + ' <strong>' + esc(kp.count || kp.freq || 0) + '</strong></span>';
      }).join('');
    }

    if (arcEl) {
      var arcRaw = _state.themes.arc;
      var arc = Array.isArray(arcRaw) ? arcRaw : (arcRaw && Array.isArray(arcRaw.segments) ? arcRaw.segments : []);
      if (!arc.length) {
        arcEl.innerHTML = '';
        return;
      }
      var maxAbs = Math.max(0.5, Math.max.apply(null, arc.map(function (a) { return Math.abs(Number(a.score != null ? a.score : (a.sentiment != null ? a.sentiment : a.valence)) || 0); })));
      arcEl.innerHTML = arc.slice(0, 24).map(function (a, i) {
        var val = Number(a.score != null ? a.score : (a.sentiment != null ? a.sentiment : a.valence)) || 0;
        var pct = Math.max(6, Math.round((Math.abs(val) / maxAbs) * 100));
        var cls = val >= 0 ? 'is-pos' : 'is-neg';
        return '<div class="mdb-dr-bar-col" title="' + esc((a.label || ('S' + (i + 1))) + ': ' + val.toFixed(2)) + '">' +
          '<div class="mdb-dr-bar ' + cls + '" style="height:' + pct + '%;"></div>' +
          '<span>' + esc(i + 1) + '</span></div>';
      }).join('');
    }
  }

  function renderCollocations() {
    var tbody = document.getElementById('mdb-dr-collocations-tbody');
    var idiomsEl = document.getElementById('mdb-dr-idioms-list');
    if (tbody) {
      var colRaw = Array.isArray(_state.collocations)
        ? _state.collocations
        : (_state.collocations && Array.isArray(_state.collocations.items) ? _state.collocations.items : (_state.collocations && Array.isArray(_state.collocations.collocations) ? _state.collocations.collocations : []));
      if (!colRaw.length) {
        tbody.innerHTML = '<tr><td colspan="3" class="mdb-dr-empty-cell">' + esc(tr('mdbDrNoCollocations', 'Run analysis to extract collocations and idioms.')) + '</td></tr>';
      } else {
        tbody.innerHTML = colRaw.slice(0, 40).map(function (c) {
          var phrase = c.phrase || c.bigram || c.ngram || ((c.word1 || '') + ' ' + (c.word2 || '')).trim();
          var pmi = c.pmi != null ? c.pmi : c.score;
          return '<tr><td>' + esc(phrase) + '</td><td>' + esc(c.count || c.freq || 0) + '</td><td>' + esc(typeof pmi === 'number' ? pmi.toFixed(2) : (pmi || '—')) + '</td></tr>';
        }).join('');
      }
    }
    if (idiomsEl) {
      var idmRaw = Array.isArray(_state.idiomsResult)
        ? _state.idiomsResult
        : (_state.idiomsResult && Array.isArray(_state.idiomsResult.items) ? _state.idiomsResult.items : (_state.idiomsResult && Array.isArray(_state.idiomsResult.idioms) ? _state.idiomsResult.idioms : []));
      idiomsEl.innerHTML = idmRaw.slice(0, 35).map(function (idm) {
        return '<span class="mdb-dr-chip">' + esc(idm.phrase || idm.expression || idm.text) + ' <strong>' + esc(idm.count || idm.freq || 0) + '</strong></span>';
      }).join('') || '<span class="mdb-dr-muted">—</span>';
    }
  }

  function renderYamlPreview() {
    var pre = document.getElementById('mdb-dr-yaml-preview');
    var sizeEl = document.getElementById('mdb-dr-yaml-size');
    if (pre) pre.textContent = _state.yamlText || '';
    if (sizeEl) {
      var bytes = new TextEncoder().encode(_state.yamlText || '').length;
      sizeEl.textContent = formatBytes(bytes) + ' · ' + (root.EpubYamlService ? root.EpubYamlService.YAML_FILENAME : 'cmt-distant-reading.yaml');
    }
  }

  function renderAll() {
    updateHeaderStats();
    renderCharacters();
    renderStylistics();
    renderThemes();
    renderCollocations();
    renderYamlPreview();
  }

  // ── Analysis Runners ──────────────────────────────────────────────────────
  async function scanCharacters() {
    if (!_state.rawText || !root.CharacterNetworkService) return;
    _state.detectedCharacters = root.CharacterNetworkService.detectCandidates(_state.rawText, { lang: _state.lang }) || [];
    _state.mergeSelectedIds.clear();
    if (_state.detectedCharacters.length > 0) {
      var active = _state.detectedCharacters.filter(function (c) { return c.enabled !== false; }).slice(0, 35);
      var matrixRes = await root.CharacterNetworkService.buildCooccurrenceMatrix(
        _state.rawText,
        active,
        { windowMode: 'paragraph', minCooccurrences: 2 }
      );
      _state.pairExcerpts = (matrixRes && matrixRes.pairExcerpts) || {};
      _state.lastMetrics = root.CharacterNetworkService.computeMetrics((matrixRes && matrixRes.matrix) || {}, active);
    } else {
      _state.lastMetrics = { nodes: [], edges: [] };
      _state.pairExcerpts = {};
    }
    _state.dirty = true;
    renderCharacters();
    updateStatusBadge();
  }

  async function runAllAnalyses() {
    if (_state.running || !_state.rawText) return;
    _state.running = true;
    var runBtn = document.getElementById('mdb-dr-run-all-btn');
    if (runBtn) runBtn.disabled = true;
    try {
      detectLang();
      setProgress(10, true);
      await scanCharacters();

      setProgress(35, true);
      if (root.DistantReadingStylistics) {
        _state.stylistics = await root.DistantReadingStylistics.analyze(_state.rawText, { lang: _state.lang });
        renderStylistics();
      }

      setProgress(62, true);
      if (root.DistantReadingThemes) {
        var results = await Promise.all([
          root.DistantReadingThemes.extractKeyphrases(_state.rawText, { lang: _state.lang }),
          root.DistantReadingThemes.analyzeSemanticFields(_state.rawText, _state.customThemes, { lang: _state.lang }),
          root.DistantReadingThemes.computeSentimentArc(_state.rawText, 16, { lang: _state.lang })
        ]);
        _state.themes = { keyphrases: results[0], fields: results[1], arc: results[2] };
        renderThemes();
      }

      setProgress(85, true);
      if (root.DistantReadingCollocations) {
        var col = await root.DistantReadingCollocations.extractCollocations(_state.rawText, {
          minFreq: 3,
          maxResults: 40,
          lang: _state.lang
        });
        var idm = await root.DistantReadingCollocations.detectIdiomsAndMWEs(_state.rawText, _state.lang, col);
        _state.collocations = col;
        _state.idiomsResult = idm;
        renderCollocations();
      }

      _state.dirty = true;
      rebuildYaml();
      updateStatusBadge();
      setProgress(100, false);
      toast(tr('mdbDrRunDoneToast', 'Distant reading analysis complete. Ready to save into EPUB.'));
    } catch (err) {
      setProgress(0, false);
      toast(tr('mdbDrRunErr', 'Analysis error: ') + (err && err.message ? err.message : String(err)), true);
    } finally {
      _state.running = false;
      if (runBtn) runBtn.disabled = false;
    }
  }

  function mergeSelectedCharacters() {
    var ids = Array.from(_state.mergeSelectedIds);
    if (ids.length < 2) return;
    var selected = _state.detectedCharacters.filter(function (c) { return _state.mergeSelectedIds.has(c.id); });
    selected.sort(function (a, b) { return (b.count || 0) - (a.count || 0); });
    var primary = selected[0];
    var aliasSet = new Set(primary.aliases || []);
    for (var i = 1; i < selected.length; i++) {
      primary.count = (primary.count || 0) + (selected[i].count || 0);
      aliasSet.add(selected[i].name);
      (selected[i].aliases || []).forEach(function (a) { aliasSet.add(a); });
    }
    aliasSet.delete(primary.name);
    primary.aliases = Array.from(aliasSet);
    var dropIds = new Set(ids.filter(function (id) { return id !== primary.id; }));
    _state.detectedCharacters = _state.detectedCharacters.filter(function (c) { return !dropIds.has(c.id); });
    _state.mergeSelectedIds.clear();
    _state.dirty = true;
    renderCharacters();
    rebuildYaml();
    updateStatusBadge();
  }

  function addCustomCharacter() {
    var input = document.getElementById('mdb-dr-add-char-input');
    if (!input) return;
    var name = input.value.trim();
    if (!name) return;
    var id = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || ('char_' + Date.now());
    _state.detectedCharacters.unshift({ id: id, name: name, count: 0, enabled: true, aliases: [] });
    input.value = '';
    _state.dirty = true;
    renderCharacters();
    rebuildYaml();
    updateStatusBadge();
  }

  function addCustomTheme() {
    var lblEl = document.getElementById('mdb-dr-theme-label-input');
    var termsEl = document.getElementById('mdb-dr-theme-terms-input');
    if (!lblEl || !termsEl) return;
    var label = lblEl.value.trim();
    var terms = termsEl.value.split(',').map(function (t) { return t.trim(); }).filter(Boolean);
    if (!label || !terms.length) return;
    _state.customThemes.push({ label: label, terms: terms });
    lblEl.value = '';
    termsEl.value = '';
    _state.dirty = true;
    updateStatusBadge();
    toast(tr('mdbDrCustomThemeAdded', 'Custom theme added. Re-run analysis to include it.'));
  }

  function runKwic() {
    var input = document.getElementById('mdb-dr-kwic-input');
    var out = document.getElementById('mdb-dr-kwic-results');
    if (!input || !out) return;
    var q = input.value.trim();
    if (!q || !root.DistantReadingCollocations || typeof root.DistantReadingCollocations.findConcordances !== 'function') {
      out.innerHTML = '';
      return;
    }
    var hits = root.DistantReadingCollocations.findConcordances(_state.rawText, q, 25) || [];
    if (!hits.length) {
      out.innerHTML = '<div class="mdb-dr-muted">' + esc(tr('mdbDrNoKwic', 'No matches found.')) + '</div>';
      return;
    }
    out.innerHTML = hits.map(function (h) {
      return '<div class="mdb-dr-kwic-row">' +
        '<span class="mdb-dr-kwic-left">' + esc(h.left || h.before || '') + '</span> ' +
        '<mark class="mdb-dr-kwic-hit">' + esc(h.match || h.term || q) + '</mark> ' +
        '<span class="mdb-dr-kwic-right">' + esc(h.right || h.after || '') + '</span>' +
      '</div>';
    }).join('');
  }

  // ── Save & Export ─────────────────────────────────────────────────────────
  async function saveIntoEpub(asCopy) {
    if (!_state.arrayBuffer || !root.EpubYamlService) return;
    if (!asCopy) {
      var confirmMsg = tr('mdbDrConfirmReplace', 'Embed cmt-distant-reading.yaml inside "{name}"? (Chapters and e-reader display remain unchanged.)', { name: _state.fileName });
      var ok = typeof root.showConfirm === 'function' ? await root.showConfirm(confirmMsg) : false;
      if (!ok) return;
    }
    try {
      var yaml = rebuildYaml();
      var res = await root.EpubYamlService.injectDistantReadingYaml(_state.arrayBuffer, yaml);
      var parts = _state.relPath.split('/');
      var origName = parts.pop();
      var subdir = parts.join('/');
      var targetName = asCopy
        ? origName.replace(/\.epub$/i, '') + ' (DR).epub'
        : origName;

      if (root.Desktop && typeof root.Desktop.isElectron === 'function' && root.Desktop.isElectron() && typeof root.Desktop.saveBlob === 'function') {
        var saveRes = await root.Desktop.saveBlob('customBooks', targetName, res.blob, subdir);
        if (saveRes && saveRes.ok === false) {
          throw new Error(saveRes.error || 'Failed to save EPUB.');
        }
      } else {
        var url = URL.createObjectURL(res.blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = targetName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      }

      if (!asCopy) {
        _state.arrayBuffer = await res.blob.arrayBuffer();
        _state.loadedFromYaml = true;
        _state.dirty = false;
      }
      updateStatusBadge();
      toast(tr('mdbDrSavedEpubToast', 'Saved distant reading YAML into "{name}".', { name: targetName }));
      if (typeof _state.onSaved === 'function') {
        await _state.onSaved();
      }
    } catch (err) {
      toast(tr('mdbDrSaveErr', 'Could not save YAML into EPUB: ') + (err && err.message ? err.message : String(err)), true);
    }
  }

  async function exportYamlFile() {
    var yaml = rebuildYaml();
    var base = (_state.fileName || 'book').replace(/\.epub$/i, '');
    var fileName = base + '.distant-reading.yaml';
    if (root.Desktop && typeof root.Desktop.isElectron === 'function' && root.Desktop.isElectron() && typeof root.Desktop.saveToDisk === 'function') {
      var res = await root.Desktop.saveToDisk({
        title: tr('mdbDrExportYamlBtn', 'Export .yaml'),
        defaultName: fileName,
        content: yaml,
        filters: [{ name: 'YAML', extensions: ['yaml', 'yml'] }]
      });
      if (res && res.ok && typeof root.showExportSuccessPopup === 'function') {
        root.showExportSuccessPopup(res.path, fileName, false);
      }
    } else {
      var blob = new Blob([yaml], { type: 'application/yaml;charset=utf-8' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    }
  }

  async function copyYaml() {
    var yaml = rebuildYaml();
    try {
      await navigator.clipboard.writeText(yaml);
      toast(tr('mdbDrCopiedYaml', 'YAML copied to clipboard.'));
    } catch (_) {
      toast(tr('mdbDrCopyErr', 'Could not copy YAML.'), true);
    }
  }

  // ── Lifecycle ─────────────────────────────────────────────────────────────
  async function openFromBook(relPath, onSaved) {
    if (!root.EpubYamlService) {
      toast('EpubYamlService is not loaded.', true);
      return;
    }
    var bg = document.getElementById('mdb-dr-modal-bg');
    if (!bg) return;
    try {
      var ab = await root.EpubYamlService.readEpubBufferFromDesktop('customBooks', relPath);
      var struct = await root.EpubYamlService.extractEpubStructure(ab);
      var existing = await root.EpubYamlService.readDistantReadingYaml(ab);

      _state.relPath = relPath;
      _state.fileName = String(relPath).split('/').pop();
      _state.arrayBuffer = ab;
      _state.bookTitle = struct.bookTitle || _state.fileName.replace(/\.epub$/i, '');
      _state.rawText = struct.fullText || '';
      _state.sections = struct.sections || [];
      _state.lang = struct.lang || 'en';
      _state.langOverride = 'auto';
      _state.detectedCharacters = [];
      _state.mergeSelectedIds.clear();
      _state.lastMetrics = null;
      _state.pairExcerpts = {};
      _state.stylistics = null;
      _state.themes = null;
      _state.customThemes = [];
      _state.collocations = null;
      _state.idiomsResult = null;
      _state.yamlText = '';
      _state.yamlSourcePath = '';
      _state.loadedFromYaml = false;
      _state.dirty = false;
      _state.onSaved = onSaved || null;

      if (existing && existing.found && existing.data) {
        hydrateFromYaml(existing.data);
        _state.yamlText = existing.yaml || '';
        _state.yamlSourcePath = existing.path || '';
        _state.loadedFromYaml = true;
      } else {
        detectLang();
      }

      var langSel = document.getElementById('mdb-dr-lang-select');
      if (langSel) langSel.value = _state.langOverride;

      bg.classList.remove('hidden');
      switchTab('characters');
      renderAll();
    } catch (err) {
      toast(tr('mdbEpubOpenErr', 'Could not parse EPUB: ') + (err && err.message ? err.message : String(err)), true);
    }
  }

  function close() {
    var bg = document.getElementById('mdb-dr-modal-bg');
    if (bg) bg.classList.add('hidden');
  }

  function bindEvents() {
    var bg = document.getElementById('mdb-dr-modal-bg');
    if (!bg) return;

    var closeBtn = document.getElementById('mdb-dr-close-btn');
    var cancelBtn = document.getElementById('mdb-dr-cancel-btn');
    if (closeBtn) closeBtn.addEventListener('click', close);
    if (cancelBtn) cancelBtn.addEventListener('click', close);
    bg.addEventListener('click', function (e) {
      if (e.target === bg) close();
    });

    var tabs = document.getElementById('mdb-dr-tabs');
    if (tabs) {
      tabs.addEventListener('click', function (e) {
        var btn = e.target.closest('button[data-dr-tab]');
        if (btn) switchTab(btn.getAttribute('data-dr-tab'));
      });
    }

    var langSel = document.getElementById('mdb-dr-lang-select');
    if (langSel) {
      langSel.addEventListener('change', function () {
        _state.langOverride = langSel.value || 'auto';
        detectLang();
      });
    }

    var runAllBtn = document.getElementById('mdb-dr-run-all-btn');
    if (runAllBtn) runAllBtn.addEventListener('click', runAllAnalyses);

    var scanBtn = document.getElementById('mdb-dr-scan-chars-btn');
    if (scanBtn) {
      scanBtn.addEventListener('click', async function () {
        setProgress(25, true);
        try {
          await scanCharacters();
          rebuildYaml();
        } finally {
          setProgress(0, false);
        }
      });
    }

    var mergeBtn = document.getElementById('mdb-dr-merge-btn');
    if (mergeBtn) mergeBtn.addEventListener('click', mergeSelectedCharacters);

    var addCharBtn = document.getElementById('mdb-dr-add-char-btn');
    if (addCharBtn) addCharBtn.addEventListener('click', addCustomCharacter);

    var addThemeBtn = document.getElementById('mdb-dr-add-theme-btn');
    if (addThemeBtn) addThemeBtn.addEventListener('click', addCustomTheme);

    var kwicBtn = document.getElementById('mdb-dr-kwic-btn');
    var kwicInput = document.getElementById('mdb-dr-kwic-input');
    if (kwicBtn) kwicBtn.addEventListener('click', runKwic);
    if (kwicInput) {
      kwicInput.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') runKwic();
      });
    }

    var tbody = document.getElementById('mdb-dr-chars-tbody');
    if (tbody) {
      tbody.addEventListener('change', function (e) {
        var chk = e.target.closest('input.mdb-dr-char-chk');
        if (!chk) return;
        var id = chk.getAttribute('data-char-id');
        if (!id) return;
        if (chk.checked) _state.mergeSelectedIds.add(id);
        else _state.mergeSelectedIds.delete(id);
        var mb = document.getElementById('mdb-dr-merge-btn');
        if (mb) mb.disabled = _state.mergeSelectedIds.size < 2;
      });
    }

    var copyBtn = document.getElementById('mdb-dr-copy-yaml-btn');
    if (copyBtn) copyBtn.addEventListener('click', copyYaml);

    var exportBtn = document.getElementById('mdb-dr-export-yaml-btn');
    if (exportBtn) exportBtn.addEventListener('click', exportYamlFile);

    var saveCopyBtn = document.getElementById('mdb-dr-save-copy-btn');
    if (saveCopyBtn) saveCopyBtn.addEventListener('click', function () { saveIntoEpub(true); });

    var saveReplaceBtn = document.getElementById('mdb-dr-save-replace-btn');
    if (saveReplaceBtn) saveReplaceBtn.addEventListener('click', function () { saveIntoEpub(false); });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !bg.classList.contains('hidden')) close();
    });
  }

  document.addEventListener('DOMContentLoaded', bindEvents);

  root.MdbDistantReadingModal = {
    openFromBook: openFromBook,
    close: close
  };
})(window);
