// Live Audit Console Renderer Controller
(function () {
  'use strict';

  const MAX_BUFFER = 5000;
  const MAX_DOM_ROWS = 1200;

  let _entries = [];
  let _filtered = [];
  let _spikes = [];
  let _activeLevel = 'all';
  let _activeSource = 'all';
  let _searchQuery = '';
  let _useRegex = false;
  let _paused = false;
  let _autoScroll = true;
  let _pinned = false;
  let _spikesOpen = false;
  let _knownSources = new Set();
  let _statsTimer = null;
  let _aiConfiguredSlm = '';
  let _aiConfiguredWhisper = '';
  let _aiHostState = {
    isReady: false,
    isLoading: false,
    isGenerating: false,
    activeModelId: '',
    activeBackend: 'onnx',
    configuredGgufFile: '',
    llamaServer: null,
    progress: 0,
    lastLoadDurationMs: 0,
    hostWindowOpen: false,
    activeRequests: 0,
    error: '',
    gpu: null,
    llamaGpuPerf: null
  };

  const els = {};

  function _t(key, fallback) {
    if (window.i18n && typeof window.i18n.t === 'function') {
      const val = window.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback || key;
  }

  function _formatTime(ts) {
    const d = new Date(ts || Date.now());
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    const ss = String(d.getSeconds()).padStart(2, '0');
    const ms = String(d.getMilliseconds()).padStart(3, '0');
    return `${hh}:${mm}:${ss}.${ms}`;
  }

  function _compileMatcher() {
    const q = _searchQuery.trim();
    if (!q) return null;
    if (_useRegex) {
      try {
        const re = new RegExp(q, 'i');
        if (els.searchBox) els.searchBox.classList.remove('regex-invalid');
        return (entry) => re.test(entry.message) || re.test(entry.source) || re.test(entry.level);
      } catch (_) {
        if (els.searchBox) els.searchBox.classList.add('regex-invalid');
        return null;
      }
    }
    if (els.searchBox) els.searchBox.classList.remove('regex-invalid');
    const lower = q.toLowerCase();
    return (entry) =>
      entry.message.toLowerCase().includes(lower) ||
      entry.source.toLowerCase().includes(lower) ||
      entry.level.toLowerCase().includes(lower);
  }

  function _matchesFilter(entry, matcher) {
    if (_activeLevel !== 'all' && entry.level !== _activeLevel) return false;
    if (_activeSource !== 'all' && entry.source !== _activeSource) return false;
    if (matcher && !matcher(entry)) return false;
    return true;
  }

  function _registerSource(source) {
    if (!source || _knownSources.has(source)) return;
    _knownSources.add(source);
    if (!els.sourceSelect) return;
    const opt = document.createElement('option');
    opt.value = source;
    opt.textContent = source;
    els.sourceSelect.appendChild(opt);
  }

  function _createRowEl(entry) {
    const row = document.createElement('div');
    const hasPayload = entry.payload !== undefined && entry.payload !== null;
    row.className = `audit-row lvl-${entry.level}${hasPayload ? ' has-payload' : ''}`;
    row.dataset.id = String(entry.id || '');

    const head = document.createElement('div');
    head.className = 'audit-row-head';

    const tsEl = document.createElement('span');
    tsEl.className = 'audit-ts';
    tsEl.textContent = _formatTime(entry.ts);

    const badge = document.createElement('span');
    badge.className = `audit-badge lvl-${entry.level}`;
    badge.textContent = entry.level;

    const srcEl = document.createElement('span');
    srcEl.className = 'audit-source';
    srcEl.title = entry.source;
    srcEl.textContent = entry.source;

    const msgEl = document.createElement('span');
    msgEl.className = 'audit-msg';
    msgEl.textContent = entry.message;

    head.appendChild(tsEl);
    head.appendChild(badge);
    head.appendChild(srcEl);
    head.appendChild(msgEl);

    if (hasPayload) {
      const tag = document.createElement('span');
      tag.className = 'audit-payload-tag';
      tag.textContent = '{...}';
      head.appendChild(tag);

      const pre = document.createElement('pre');
      pre.className = 'audit-payload';
      try {
        pre.textContent = typeof entry.payload === 'string'
          ? entry.payload
          : JSON.stringify(entry.payload, null, 2);
      } catch (_) {
        pre.textContent = String(entry.payload);
      }

      head.addEventListener('click', () => {
        row.classList.toggle('expanded');
      });

      row.appendChild(head);
      row.appendChild(pre);
    } else {
      row.appendChild(head);
    }

    return row;
  }

  function _updateCounts() {
    if (els.statBuffer) els.statBuffer.textContent = `${_entries.length} / ${MAX_BUFFER}`;
    if (els.statShowing) els.statShowing.textContent = String(_filtered.length);
    if (els.emptyState) {
      els.emptyState.style.display = _filtered.length === 0 ? 'block' : 'none';
    }
  }

  function _scrollToBottom() {
    if (!_autoScroll || !els.streamWrap) return;
    els.streamWrap.scrollTop = els.streamWrap.scrollHeight;
  }

  function _rebuildVisibleList() {
    if (!els.list) return;
    const matcher = _compileMatcher();
    _filtered = _entries.filter((e) => _matchesFilter(e, matcher));

    const start = Math.max(0, _filtered.length - MAX_DOM_ROWS);
    const slice = _filtered.slice(start);
    const frag = document.createDocumentFragment();
    for (let i = 0; i < slice.length; i++) {
      frag.appendChild(_createRowEl(slice[i]));
    }
    els.list.replaceChildren(frag);
    _updateCounts();
    _scrollToBottom();
  }

  function _appendBatch(batch) {
    if (!Array.isArray(batch) || !batch.length) return;
    const matcher = _compileMatcher();
    const frag = document.createDocumentFragment();
    let appendedCount = 0;

    for (let i = 0; i < batch.length; i++) {
      const entry = batch[i];
      if (!entry) continue;
      _entries.push(entry);
      _registerSource(entry.source);
      if (!_paused && _matchesFilter(entry, matcher)) {
        _filtered.push(entry);
        frag.appendChild(_createRowEl(entry));
        appendedCount++;
      }
    }

    if (_entries.length > MAX_BUFFER) {
      _entries.splice(0, _entries.length - MAX_BUFFER);
    }
    if (_filtered.length > MAX_BUFFER) {
      _filtered.splice(0, _filtered.length - MAX_BUFFER);
    }

    if (!_paused && appendedCount > 0 && els.list) {
      els.list.appendChild(frag);
      while (els.list.childElementCount > MAX_DOM_ROWS) {
        els.list.removeChild(els.list.firstElementChild);
      }
      _scrollToBottom();
    }

    _updateCounts();
  }

  function _jumpToLogId(logId) {
    if (!logId || !els.list) return;
    let row = els.list.querySelector(`.audit-row[data-id="${logId}"]`);
    if (!row) {
      // Reset filters if the correlated event is currently filtered out
      _activeLevel = 'all';
      _activeSource = 'all';
      _searchQuery = '';
      if (els.sourceSelect) els.sourceSelect.value = 'all';
      if (els.searchInput) els.searchInput.value = '';
      if (els.levelChips) {
        els.levelChips.querySelectorAll('.level-chip').forEach((b) => {
          b.classList.toggle('active', b.getAttribute('data-level') === 'all');
        });
      }
      _rebuildVisibleList();
      row = els.list.querySelector(`.audit-row[data-id="${logId}"]`);
    }
    if (row) {
      els.list.querySelectorAll('.audit-row.highlighted').forEach((el) => el.classList.remove('highlighted'));
      row.classList.add('highlighted');
      row.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => { row.classList.remove('highlighted'); }, 2600);
    }
  }

  async function _analyzeSpikeWithAi(spike, btn, resultEl) {
    if (!window.SlmService || typeof window.SlmService.generateText !== 'function') {
      resultEl.hidden = false;
      resultEl.textContent = _t('auditAiUnavailable', 'Local AI (SLM) is not available or no model is downloaded. Configure one in General Config → Storage & Sync.');
      return;
    }
    btn.disabled = true;
    const origText = btn.querySelector('span');
    if (origText) origText.textContent = _t('auditAiAnalyzing', 'Analyzing...');
    resultEl.hidden = false;
    resultEl.textContent = '';

    const eventsText = (spike.correlatedEvents || [])
      .map((e) => `- [${e.level}] ${e.source}: ${e.message}`)
      .join('\n') || 'None';
    const prompt = [
      `Spike: ${spike.summary}`,
      `Metrics: CPU ${spike.metrics?.cpuPct ?? 0}%, RAM ${spike.metrics?.workingSetMB ?? 0}MB, Lag ${spike.metrics?.eventLoopLagMs ?? 0}ms, Process ${spike.metrics?.topProcess || 'main'}`,
      `Correlated events:\n${eventsText}`,
      `Give a 2-3 sentence root-cause diagnosis and concrete code/runtime fix for this Electron app.`
    ].join('\n\n');

    try {
      const res = await window.SlmService.generateText({
        systemPrompt: 'You are a concise Electron performance diagnostic assistant.',
        prompt,
        maxNewTokens: 180,
        promptDownloadIfMissing: false,
        onToken: (_tok, full) => {
          if (full) resultEl.textContent = full;
        }
      });
      if (!res || !res.ok) {
        resultEl.textContent = (res && res.error) || _t('auditAiUnavailable', 'Local AI (SLM) is not available or no model is downloaded. Configure one in General Config → Storage & Sync.');
      } else if (res.text) {
        resultEl.textContent = res.text.trim();
      }
    } catch (err) {
      resultEl.textContent = err && err.message ? err.message : _t('auditAiUnavailable', 'Local AI (SLM) is not available or no model is downloaded.');
    } finally {
      btn.disabled = false;
      if (origText) origText.textContent = _t('auditAiAnalyze', 'AI Analyze');
    }
  }

  function _createSpikeCardEl(spike) {
    const card = document.createElement('div');
    card.className = `spike-card sev-${spike.severity || 'warn'}`;

    const head = document.createElement('div');
    head.className = 'spike-card-head';

    const tsEl = document.createElement('span');
    tsEl.className = 'audit-ts';
    tsEl.textContent = _formatTime(spike.ts);

    const kindEl = document.createElement('span');
    kindEl.className = 'spike-kind';
    kindEl.textContent = spike.kind || 'perf';

    const sumEl = document.createElement('span');
    sumEl.className = 'spike-summary';
    sumEl.textContent = spike.summary || '';

    const aiBtn = document.createElement('button');
    aiBtn.type = 'button';
    aiBtn.className = 'spike-ai-btn';
    const aiIcon = document.createElement('img');
    aiIcon.src = '../assets/icons/brain.svg';
    aiIcon.alt = '';
    const aiSpan = document.createElement('span');
    aiSpan.textContent = _t('auditAiAnalyze', 'AI Analyze');
    aiBtn.appendChild(aiIcon);
    aiBtn.appendChild(aiSpan);

    const aiResult = document.createElement('div');
    aiResult.className = 'spike-ai-result';
    aiResult.hidden = true;
    aiBtn.addEventListener('click', () => _analyzeSpikeWithAi(spike, aiBtn, aiResult));

    head.appendChild(tsEl);
    head.appendChild(kindEl);
    head.appendChild(sumEl);
    head.appendChild(aiBtn);
    card.appendChild(head);

    if (spike.remedyHint) {
      const remEl = document.createElement('div');
      remEl.className = 'spike-remedy';
      remEl.textContent = spike.remedyHint;
      card.appendChild(remEl);
    }

    if (Array.isArray(spike.correlatedEvents) && spike.correlatedEvents.length) {
      const corrRow = document.createElement('div');
      corrRow.className = 'spike-corr-row';

      const lbl = document.createElement('span');
      lbl.className = 'stat-label';
      lbl.textContent = _t('auditCorrelatedLabel', 'Trigger events:');
      corrRow.appendChild(lbl);

      const slice = spike.correlatedEvents.slice(-5);
      for (let i = 0; i < slice.length; i++) {
        const ev = slice[i];
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'spike-corr-chip';
        chip.title = `[${ev.level}] ${ev.source}: ${ev.message}`;
        chip.textContent = `[${ev.source}] ${ev.message}`;
        chip.addEventListener('click', () => _jumpToLogId(ev.id));
        corrRow.appendChild(chip);
      }
      card.appendChild(corrRow);
    }

    card.appendChild(aiResult);
    return card;
  }

  function _renderSpikesPanel() {
    if (!els.spikesList) return;
    if (els.statSpikes) els.statSpikes.textContent = String(_spikes.length);
    if (els.statSpikesBtn) els.statSpikesBtn.classList.toggle('has-spikes', _spikes.length > 0);

    if (!_spikes.length) {
      const empty = document.createElement('div');
      empty.className = 'spikes-empty';
      empty.textContent = _t('auditSpikesEmpty', 'No CPU, memory, event-loop, or slow-IPC spikes detected yet.');
      els.spikesList.replaceChildren(empty);
      return;
    }

    const frag = document.createDocumentFragment();
    for (let i = _spikes.length - 1; i >= 0; i--) {
      frag.appendChild(_createSpikeCardEl(_spikes[i]));
    }
    els.spikesList.replaceChildren(frag);
  }

  function _formatLlamaGpuInfo(gpu, llamaGpuPerf) {
    const perfVram = llamaGpuPerf && typeof llamaGpuPerf.gpuVramMB === 'number' ? llamaGpuPerf.gpuVramMB : 0;
    const perfUtil = llamaGpuPerf && typeof llamaGpuPerf.gpuUtilPct === 'number' ? llamaGpuPerf.gpuUtilPct : 0;
    const hasPerfSample = Boolean(llamaGpuPerf && llamaGpuPerf.pid > 0);
    const livePerfSuffix = perfVram > 0
      ? ` (${Math.round(perfVram)} MB VRAM${perfUtil > 0 ? `, ${perfUtil}% GPU` : ''})`
      : (perfUtil > 0 ? ` (${perfUtil}% GPU)` : '');

    if (!gpu || typeof gpu !== 'object') {
      if (perfVram > 10 || perfUtil > 0) {
        return {
          state: 'gpu',
          shortText: `${_t('auditAiGpu', 'GPU')}${perfUtil > 0 ? ` ${perfUtil}%` : ''}`,
          fullText: `${_t('auditAiExecGpu', 'GPU')}${livePerfSuffix}`
        };
      }
      if (hasPerfSample) {
        return {
          state: 'cpu',
          shortText: _t('auditAiCpu', 'CPU'),
          fullText: `${_t('auditAiExecCpu', 'CPU-only')} (0 MB VRAM)`
        };
      }
      return null;
    }
    if (gpu.mode === 'gpu') {
      const baseShort = gpu.backend ? `${_t('auditAiGpu', 'GPU')}/${gpu.backend}` : _t('auditAiGpu', 'GPU');
      const shortText = perfUtil > 0 ? `${baseShort} ${perfUtil}%` : baseShort;
      const parts = [gpu.backend, gpu.deviceName].filter(Boolean).join(' - ');
      const layers = gpu.totalLayers !== null ? `, ${gpu.offloadedLayers}/${gpu.totalLayers} ${_t('auditAiLayers', 'layers')}` : '';
      const vramVal = perfVram > 0 ? perfVram : (gpu.vramMB || 0);
      const vram = vramVal ? `, ~${Math.round(vramVal)} MB VRAM` : '';
      const utilStr = perfUtil > 0 ? `, ${perfUtil}% GPU` : '';
      const detail = parts ? ` (${parts}${layers}${vram}${utilStr})` : (layers || vram || utilStr ? ` (${(layers + vram + utilStr).replace(/^,\s*/, '')})` : '');
      return { state: 'gpu', shortText, fullText: `${_t('auditAiExecGpu', 'GPU')}${detail}` };
    }
    if (gpu.mode === 'partial') {
      const shortText = gpu.totalLayers !== null
        ? `${_t('auditAiGpu', 'GPU')} ${gpu.offloadedLayers}/${gpu.totalLayers}`
        : _t('auditAiGpu', 'GPU');
      const parts = [gpu.backend, gpu.deviceName].filter(Boolean).join(' - ');
      const layers = gpu.totalLayers !== null ? `${gpu.offloadedLayers}/${gpu.totalLayers} ${_t('auditAiLayers', 'layers')}` : '';
      const vramVal = perfVram > 0 ? perfVram : (gpu.vramMB || 0);
      const vram = vramVal ? `~${Math.round(vramVal)} MB VRAM` : '';
      const utilStr = perfUtil > 0 ? `${perfUtil}% GPU` : '';
      const meta = [parts, layers, vram, utilStr].filter(Boolean).join(', ');
      return { state: 'partial', shortText, fullText: `${_t('auditAiExecPartialGpu', 'Partial GPU')}${meta ? ` (${meta})` : ''}` };
    }
    if (gpu.mode === 'cpu') {
      const shortText = _t('auditAiCpu', 'CPU');
      const reason = gpu.fallbackReason ? ` (${gpu.fallbackReason})` : '';
      return { state: 'cpu', shortText, fullText: `${_t('auditAiExecCpu', 'CPU-only')}${reason}` };
    }
    if (gpu.mode === 'unknown') {
      if (perfVram > 10 || perfUtil > 0) {
        const baseShort = gpu.backend ? `${_t('auditAiGpu', 'GPU')}/${gpu.backend}` : _t('auditAiGpu', 'GPU');
        return {
          state: 'gpu',
          shortText: perfUtil > 0 ? `${baseShort} ${perfUtil}%` : baseShort,
          fullText: `${_t('auditAiExecGpu', 'GPU')}${gpu.deviceName ? ` (${gpu.deviceName})` : ''}${livePerfSuffix}`
        };
      }
      if (hasPerfSample) {
        return {
          state: 'cpu',
          shortText: _t('auditAiCpu', 'CPU'),
          fullText: `${_t('auditAiExecCpu', 'CPU-only')} (0 MB VRAM)`
        };
      }
      const shortText = gpu.backend || _t('auditAiAuto', 'Auto');
      const dev = gpu.deviceName ? ` (${gpu.deviceName})` : '';
      return { state: 'unknown', shortText, fullText: `${shortText}${dev}` };
    }
    return null;
  }

  function _renderAiStatus() {
    if (!els.statAi) return;
    const parts = [];
    const llama = _aiHostState.llamaServer;
    const isLlama = _aiHostState.activeBackend === 'llama.cpp' || Boolean(llama && llama.running);
    const slmModel = (llama && llama.running && llama.modelId) || _aiHostState.activeModelId || _aiConfiguredSlm;
    const activeGpu = (llama && llama.running && llama.gpu) || _aiHostState.gpu || null;
    const llamaPerf = (llama && llama.running && _aiHostState.llamaGpuPerf && _aiHostState.llamaGpuPerf.pid === llama.pid)
      ? _aiHostState.llamaGpuPerf
      : null;
    const gpuInfo = isLlama && (llama && llama.running ? llama.isReady : _aiHostState.isReady)
      ? _formatLlamaGpuInfo(activeGpu, llamaPerf)
      : null;
    if (slmModel) {
      let stateLabel = _t('auditAiCold', 'Cold');
      if (_aiHostState.isGenerating || (_aiHostState.activeRequests && _aiHostState.activeRequests > 0) || (llama && llama.activeGenerations > 0)) {
        stateLabel = _t('auditAiGenerating', 'Generating');
      } else if (_aiHostState.isLoading || (llama && llama.isLoading)) {
        const pct = Math.round(_aiHostState.progress || 0);
        stateLabel = pct > 0 ? `${_t('auditAiLoading', 'Loading')} ${pct}%` : _t('auditAiLoading', 'Loading');
      } else if (_aiHostState.isReady || (llama && llama.isReady)) {
        stateLabel = _t('auditAiReady', 'Ready');
      } else if (_aiHostState.error) {
        stateLabel = _t('auditAiError', 'Error');
      }
      const prefix = isLlama ? 'GGUF' : 'SLM';
      const statusWithGpu = gpuInfo ? `${stateLabel} · ${gpuInfo.shortText}` : stateLabel;
      parts.push(`${prefix}:${slmModel} (${statusWithGpu})`);
    }
    if (_aiConfiguredWhisper) {
      parts.push(`Whisper:${_aiConfiguredWhisper}`);
    }
    els.statAi.textContent = parts.length ? parts.join(' | ') : _t('auditAiIdle', 'Idle');
    const pill = els.statAi.closest('.stat-pill');
    if (pill) {
      pill.classList.toggle('ai-gpu-active', Boolean(gpuInfo && (gpuInfo.state === 'gpu' || gpuInfo.state === 'partial')));
      pill.classList.toggle('ai-cpu-fallback', Boolean(gpuInfo && gpuInfo.state === 'cpu'));
      const details = [];
      if (slmModel) {
        details.push(isLlama ? 'Backend: llama.cpp (GGUF)' : 'Backend: ONNX');
      }
      if (gpuInfo) {
        details.push(`${_t('auditAiExecLabel', 'Execution')}: ${gpuInfo.fullText}`);
      }
      if (llama && llama.running) {
        details.push(`llama-server: PID ${llama.pid} (:${llama.port})`);
        if (llama.ggufFile) details.push(`File: ${llama.ggufFile}`);
      } else if (_aiHostState.configuredGgufFile) {
        details.push(`File: ${_aiHostState.configuredGgufFile}`);
      }
      if (_aiHostState.hostWindowOpen) details.push('AI Host: active');
      if (_aiHostState.lastLoadDurationMs > 0) details.push(`Load: ${_aiHostState.lastLoadDurationMs}ms`);
      if (_aiHostState.error) details.push(`Error: ${_aiHostState.error}`);
      pill.title = details.join(' | ');
    }
  }

  function _applyAiHostSnapshot(aiHost) {
    if (!aiHost || typeof aiHost !== 'object') return;
    _aiHostState.isReady = Boolean(aiHost.isReady);
    _aiHostState.isLoading = Boolean(aiHost.isLoading);
    if (aiHost.activeModelId) _aiHostState.activeModelId = aiHost.activeModelId;
    if (aiHost.activeBackend) _aiHostState.activeBackend = aiHost.activeBackend;
    if (typeof aiHost.configuredGgufFile === 'string') _aiHostState.configuredGgufFile = aiHost.configuredGgufFile;
    if (aiHost.llamaServer !== undefined) _aiHostState.llamaServer = aiHost.llamaServer;
    if (aiHost.gpu !== undefined) _aiHostState.gpu = aiHost.gpu;
    else if (aiHost.llamaServer && aiHost.llamaServer.gpu !== undefined) _aiHostState.gpu = aiHost.llamaServer.gpu;
    if (typeof aiHost.progress === 'number') _aiHostState.progress = aiHost.progress;
    if (typeof aiHost.lastLoadDurationMs === 'number') _aiHostState.lastLoadDurationMs = aiHost.lastLoadDurationMs;
    _aiHostState.hostWindowOpen = Boolean(aiHost.hostWindowOpen);
    _aiHostState.activeRequests = typeof aiHost.activeRequests === 'number' ? aiHost.activeRequests : 0;
    if (_aiHostState.activeRequests === 0 && !aiHost.isLoading) {
      _aiHostState.isGenerating = false;
    }
    _renderAiStatus();
  }

  function _applyStats(stats) {
    if (!stats) return;
    if (els.statWindows) els.statWindows.textContent = String(stats.windowCount || 0);
    if (els.statServer && stats.server) {
      els.statServer.textContent = stats.server.running
        ? `:${stats.server.port || 8787}`
        : _t('auditServerOff', 'Off');
    }
    if (stats.perf && stats.perf.llamaGpu !== undefined) {
      _aiHostState.llamaGpuPerf = stats.perf.llamaGpu;
    }
    if (stats.aiHost) {
      _applyAiHostSnapshot(stats.aiHost);
    }
    const perf = stats.perf;
    if (perf && perf.current && perf.peaks) {
      const cur = perf.current;
      const pk = perf.peaks;
      if (els.statCpu) {
        els.statCpu.textContent = `${cur.cpuPct || 0}% (Peak ${pk.cpuPct || 0}%)`;
      }
      if (els.statMemory) {
        const curRam = cur.workingSetMB || cur.rssMB || 0;
        const pkRam = pk.workingSetMB || pk.rssMB || 0;
        els.statMemory.textContent = `${curRam} MB (Peak ${pkRam} MB)`;
      }
      if (els.statLag) {
        els.statLag.textContent = `${cur.eventLoopLagMs || 0}ms (Peak ${pk.eventLoopLagMs || 0}ms)`;
      }
      if (els.spikesPeaksSummary) {
        els.spikesPeaksSummary.textContent =
          `Peak CPU: ${pk.cpuPct || 0}% (${pk.cpuProcess || 'main'}) | Peak RAM: ${pk.workingSetMB || 0} MB (${pk.workingSetProcess || 'main'}) | Main Heap Peak: ${pk.heapUsedMB || 0} MB`;
      }
      if (Array.isArray(perf.spikes) && perf.spikes.length !== _spikes.length) {
        _spikes = perf.spikes;
        _renderSpikesPanel();
      }
    } else if (els.statMemory && stats.memory) {
      els.statMemory.textContent = `${stats.memory.heapUsedMB || 0} / ${stats.memory.rssMB || 0} MB`;
    }
  }

  async function _refreshStats() {
    if (!window.Desktop || typeof window.Desktop.auditGetStats !== 'function') return;
    try {
      const res = await window.Desktop.auditGetStats();
      if (res && res.ok && res.stats) _applyStats(res.stats);
    } catch (_) {}
  }

  function _formatExportText() {
    return _filtered.map((e) => {
      const base = `[${_formatTime(e.ts)}] [${e.level.toUpperCase()}] [${e.source}] ${e.message}`;
      if (e.payload !== undefined && e.payload !== null) {
        try {
          return `${base}\n  ${JSON.stringify(e.payload)}`;
        } catch (_) {
          return `${base}\n  ${String(e.payload)}`;
        }
      }
      return base;
    }).join('\n');
  }

  async function _exportLogs(ext) {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const filename = `audit-logs-${stamp}.${ext}`;
    const content = ext === 'json'
      ? JSON.stringify(_filtered, null, 2)
      : _formatExportText();

    if (window.Desktop && typeof window.Desktop.saveFile === 'function') {
      try {
        const res = await window.Desktop.saveFile({
          target: 'user',
          subdir: 'logs',
          filename,
          content,
          encoding: 'utf8'
        });
        if (res && res.ok) {
          if (typeof window.showExportSuccessPopup === 'function') {
            window.showExportSuccessPopup(res.path, res.name || filename);
          } else if (typeof window.showToast === 'function') {
            window.showToast(_t('auditExportSuccess', 'Logs exported.'));
          }
          return;
        }
      } catch (_) {}
    }

    // Web fallback download
    const blob = new Blob([content], { type: ext === 'json' ? 'application/json' : 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function _startTour() {
    if (typeof window.Tutorial === 'undefined') return;
    const steps = [
      { selector: '#auditStatsBar', title: _t('tutAudit1Title', 'Live System Stats'), text: _t('tutAudit1Text', 'Monitor open windows, Main process memory usage, Classroom Server status, and log buffer capacity.') },
      { selector: '#auditLevelChips', title: _t('tutAudit2Title', 'Filter by Stream & Level'), text: _t('tutAudit2Text', 'Isolate errors, warnings, IPC calls, cross-window sync, file I/O, or server logs with one click.') },
      { selector: '#auditStreamWrap', title: _t('tutAudit3Title', 'Inspect Payloads'), text: _t('tutAudit3Text', 'Click any log entry with a {...} badge to expand and inspect its full JSON payload or stack trace.') },
      { selector: '#auditFreeMemoryBtn', title: _t('tutAudit4Title', 'Free Unused Memory'), text: _t('tutAudit4Text', 'Purge idle AI models (SLM, Whisper), dictionary workers, and renderer caches without interrupting active tasks.') },
      { selector: '#auditSystemInfoBtn', title: _t('tutAudit5Title', 'System Info & Requirements'), text: _t('tutAudit5Text', 'Inspect your CPU, RAM, GPU, and free disk space compared against local LLM/SLM, Whisper, and Piper TTS requirements.') }
    ].filter((s) => {
      if (!s || !s.selector) return false;
      let el = null;
      try { el = document.querySelector(s.selector); } catch (e) {}
      if (!el) return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 || rect.height > 0;
    });
    if (!steps.length) return;
    window.Tutorial.start(steps, {
      next: _t('tutNext', 'Next'),
      prev: _t('tutPrev', 'Back'),
      skip: _t('tutSkip', 'Skip'),
      done: _t('tutDone', 'Done')
    });
  }

  function _wireEvents() {
    if (els.levelChips) {
      els.levelChips.addEventListener('click', (ev) => {
        const btn = ev.target.closest('.level-chip[data-level]');
        if (!btn) return;
        els.levelChips.querySelectorAll('.level-chip').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        _activeLevel = btn.getAttribute('data-level') || 'all';
        _rebuildVisibleList();
      });
    }

    if (els.sourceSelect) {
      els.sourceSelect.addEventListener('change', () => {
        _activeSource = els.sourceSelect.value || 'all';
        _rebuildVisibleList();
      });
    }

    if (els.searchInput) {
      let searchTimer = null;
      els.searchInput.addEventListener('input', () => {
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => {
          _searchQuery = els.searchInput.value || '';
          _rebuildVisibleList();
        }, 120);
      });
    }

    if (els.regexBtn) {
      els.regexBtn.addEventListener('click', () => {
        _useRegex = !_useRegex;
        els.regexBtn.classList.toggle('active', _useRegex);
        _rebuildVisibleList();
      });
    }

    if (els.pauseBtn) {
      els.pauseBtn.addEventListener('click', () => {
        _paused = !_paused;
        els.pauseBtn.classList.toggle('active-toggle', _paused);
        if (els.pauseIcon) {
          els.pauseIcon.src = _paused ? '../assets/icons/play.svg' : '../assets/icons/pause.svg';
        }
        if (els.pauseLabel) {
          els.pauseLabel.textContent = _paused ? _t('auditResume', 'Resume') : _t('auditPause', 'Pause');
        }
        if (!_paused) _rebuildVisibleList();
      });
    }

    if (els.autoScrollBtn) {
      els.autoScrollBtn.addEventListener('click', () => {
        _autoScroll = !_autoScroll;
        els.autoScrollBtn.classList.toggle('active-toggle', _autoScroll);
        if (_autoScroll) _scrollToBottom();
      });
    }

    if (els.pinBtn) {
      els.pinBtn.addEventListener('click', async () => {
        _pinned = !_pinned;
        if (window.Desktop && typeof window.Desktop.auditSetAlwaysOnTop === 'function') {
          const res = await window.Desktop.auditSetAlwaysOnTop(_pinned);
          if (res && typeof res.isAlwaysOnTop === 'boolean') _pinned = res.isAlwaysOnTop;
        }
        els.pinBtn.classList.toggle('active-toggle', _pinned);
      });
    }

    if (els.copyBtn) {
      els.copyBtn.addEventListener('click', async () => {
        const txt = _formatExportText();
        try {
          await navigator.clipboard.writeText(txt);
          if (typeof window.showToast === 'function') {
            window.showToast(_t('auditCopied', 'Visible logs copied to clipboard.'));
          }
        } catch (_) {}
      });
    }

    if (els.exportTxtBtn) {
      els.exportTxtBtn.addEventListener('click', () => _exportLogs('txt'));
    }

    if (els.exportJsonBtn) {
      els.exportJsonBtn.addEventListener('click', () => _exportLogs('json'));
    }

  function _evaluateTier(info, req) {
    const ram = info && info.memory ? info.memory.totalGB : 0;
    const freeRam = info && info.memory ? info.memory.freeGB : 0;
    const cores = info && info.cpu ? info.cpu.cores : 1;
    const freeDisk = info && info.disk && typeof info.disk.freeGB === 'number' ? info.disk.freeGB : null;

    let status = 'optimal';
    const notes = [];

    if (ram < req.minRamGB) {
      status = 'insufficient';
      notes.push(_t('auditSysNoteLowRam', 'Total RAM ({ram} GB) is below {min} GB minimum.')
        .replace('{ram}', String(ram))
        .replace('{min}', String(req.minRamGB)));
    } else if (ram < req.recRamGB || cores < req.recCores) {
      status = 'compatible';
      if (ram < req.recRamGB) {
        notes.push(_t('auditSysNoteRecRam', '{rec} GB RAM recommended for smooth multitasking.')
          .replace('{rec}', String(req.recRamGB)));
      }
      if (cores < req.recCores) {
        notes.push(_t('auditSysNoteRecCores', '{rec}+ CPU cores recommended for faster inference.')
          .replace('{rec}', String(req.recCores)));
      }
    }

    if (status !== 'insufficient' && freeRam > 0 && freeRam < req.minFreeRamGB) {
      status = 'tight';
      notes.push(_t('auditSysNoteFreeRam', 'Only {free} GB RAM currently free — close apps or use Free Memory.')
        .replace('{free}', String(freeRam)));
    }

    if (freeDisk !== null && freeDisk < req.minDiskGB) {
      status = status === 'insufficient' ? 'insufficient' : 'tight';
      notes.push(_t('auditSysNoteLowDisk', 'Low free disk space ({free} GB available, ~{need} GB needed).')
        .replace('{free}', String(freeDisk))
        .replace('{need}', String(req.minDiskGB)));
    }

    if (notes.length === 0) {
      notes.push(_t('auditSysNoteReady', 'Hardware meets recommended specs.'));
    }

    return { status, note: notes.join(' ') };
  }

  function _renderSystemInfo(info) {
    if (!els.sysInfoBody) return;
    els.sysInfoBody.replaceChildren();

    if (!info || !info.ok) {
      const errEl = document.createElement('div');
      errEl.className = 'audit-empty';
      errEl.textContent = _t('auditSysInfoUnavailable', 'System info is only available in the Desktop Electron app.');
      els.sysInfoBody.appendChild(errEl);
      return;
    }

    // Section 1: Hardware Specs
    const hwTitle = document.createElement('h3');
    hwTitle.className = 'sysinfo-section-title';
    hwTitle.textContent = _t('auditSysHardwareTitle', 'System Specifications');
    els.sysInfoBody.appendChild(hwTitle);

    const grid = document.createElement('div');
    grid.className = 'sysinfo-specs-grid';

    const addSpecCard = (label, value, sub) => {
      const card = document.createElement('div');
      card.className = 'sysinfo-spec-card';
      const lbl = document.createElement('div');
      lbl.className = 'sysinfo-spec-label';
      lbl.textContent = label;
      const val = document.createElement('div');
      val.className = 'sysinfo-spec-value';
      val.textContent = value;
      card.appendChild(lbl);
      card.appendChild(val);
      if (sub) {
        const subEl = document.createElement('div');
        subEl.className = 'sysinfo-spec-sub';
        subEl.textContent = sub;
        card.appendChild(subEl);
      }
      grid.appendChild(card);
    };

    const cpu = info.cpu || {};
    addSpecCard(
      _t('auditSysCpuLabel', 'Processor (CPU)'),
      cpu.model || 'Unknown',
      `${cpu.cores || 1} ${_t('auditSysCoresUnit', 'logical cores')} · ${info.os ? info.os.arch : ''}${cpu.speedMhz ? ` · ${cpu.speedMhz} MHz` : ''}`
    );

    const mem = info.memory || {};
    addSpecCard(
      _t('auditSysRamLabel', 'Memory (RAM)'),
      `${mem.totalGB || 0} GB ${_t('auditSysTotalUnit', 'total')}`,
      `${mem.freeGB || 0} GB ${_t('auditSysFreeUnit', 'free')} (${mem.usedGB || 0} GB ${_t('auditSysUsedUnit', 'used')})`
    );

    const gpu = info.gpu || {};
    const gpuNames = Array.isArray(gpu.devices) && gpu.devices.length
      ? gpu.devices.map((g) => g.name).join(' / ')
      : _t('auditSysGpuNone', 'No dedicated GPU detected (CPU fallback)');
    addSpecCard(
      _t('auditSysGpuLabel', 'Graphics (GPU)'),
      gpuNames,
      `${_t('auditSysGpuAccel', 'Hardware acceleration')}: ${gpu.acceleration || 'unknown'}`
    );

    const disk = info.disk || {};
    addSpecCard(
      _t('auditSysDiskLabel', 'Data Drive Storage'),
      typeof disk.freeGB === 'number'
        ? `${disk.freeGB} GB ${_t('auditSysFreeUnit', 'free')}${typeof disk.totalGB === 'number' ? ` / ${disk.totalGB} GB` : ''}`
        : _t('auditSysUnknown', 'Unknown'),
      disk.path || ''
    );

    const osInfo = info.os || {};
    addSpecCard(
      _t('auditSysOsLabel', 'OS & Runtime'),
      `${osInfo.platform || ''} ${osInfo.release || ''} (${osInfo.arch || ''})`,
      `Electron ${osInfo.electron || '-'} · Chromium ${osInfo.chrome || '-'} · Node ${osInfo.node || '-'}`
    );

    const rt = info.runtimes || {};
    const llamaExecInfo = rt.llamaRunning ? _formatLlamaGpuInfo(rt.llamaGpu, _aiHostState.llamaGpuPerf) : null;
    const llamaRuntimeVal = rt.llamaInstalled
      ? `llama.cpp: ${_t('auditSysInstalled', 'Installed')}${llamaExecInfo ? ` · ${llamaExecInfo.fullText}` : ''}`
      : `llama.cpp: ${_t('auditSysNotInstalled', 'Not installed')}`;
    addSpecCard(
      _t('auditSysRuntimesLabel', 'Local AI & TTS Binaries'),
      llamaRuntimeVal,
      `Piper TTS: ${rt.piperInstalled ? _t('auditSysInstalled', 'Installed') : _t('auditSysNotInstalled', 'Not installed')}`
    );

    els.sysInfoBody.appendChild(grid);

    // Section 2: Requirements Comparison
    const reqTitle = document.createElement('h3');
    reqTitle.className = 'sysinfo-section-title';
    reqTitle.textContent = _t('auditSysReqTitle', 'AI & Speech Requirements Comparison');
    els.sysInfoBody.appendChild(reqTitle);

    const reqList = document.createElement('div');
    reqList.className = 'sysinfo-req-list';

    const tiers = [
      {
        name: _t('auditSysTierSlmFast', 'SLM / LLM — Ultra-Fast & Fast (270M – 0.6B)'),
        specs: _t('auditSysTierSlmFastSpecs', 'Models: Gemma 3 270M, SmolLM2 360M, Qwen 2.5 0.5B, Qwen 3 0.6B · Min: 4 GB RAM (8 GB rec.), 2+ cores, ~0.6 GB disk'),
        minRamGB: 4, recRamGB: 8, minFreeRamGB: 1.5, recCores: 4, minDiskGB: 1
      },
      {
        name: _t('auditSysTierSlmBalanced', 'SLM / LLM — Balanced (1B – 1.8B)'),
        specs: _t('auditSysTierSlmBalancedSpecs', 'Models: Gemma 3 1B, Qwen 2.5 1.5B, Qwen 1.8B · Min: 8 GB RAM, 4+ cores, ~1.8 GB disk'),
        minRamGB: 8, recRamGB: 8, minFreeRamGB: 2.5, recCores: 4, minDiskGB: 2
      },
      {
        name: _t('auditSysTierSlmLarge', 'SLM / LLM — Large GGUF / Custom (3B – 8B+)'),
        specs: _t('auditSysTierSlmLargeSpecs', 'Via llama.cpp GGUF · Min: 16 GB RAM (or 6–8 GB VRAM), 6+ cores, ~3–5 GB disk'),
        minRamGB: 16, recRamGB: 16, minFreeRamGB: 5, recCores: 6, minDiskGB: 5
      },
      {
        name: _t('auditSysTierWhisperSmall', 'Whisper Offline STT — Tiny & Base'),
        specs: _t('auditSysTierWhisperSmallSpecs', 'Models: Whisper Tiny (~41 MB), Base (~78 MB) · Min: 4 GB RAM, 2+ cores (4+ rec.)'),
        minRamGB: 4, recRamGB: 6, minFreeRamGB: 1, recCores: 4, minDiskGB: 0.3
      },
      {
        name: _t('auditSysTierWhisperMed', 'Whisper Offline STT — Small'),
        specs: _t('auditSysTierWhisperMedSpecs', 'Model: Whisper Small (~242 MB) · Min: 8 GB RAM, 4+ cores'),
        minRamGB: 8, recRamGB: 8, minFreeRamGB: 2, recCores: 4, minDiskGB: 0.5
      },
      {
        name: _t('auditSysTierPiper', 'Piper Neural TTS — Offline Voices'),
        specs: _t('auditSysTierPiperSpecs', 'Models: EN/FR/DE/IT Medium (~63 MB/voice) · Min: 2 GB RAM (4 GB rec.), 2+ cores, ~0.2 GB disk'),
        minRamGB: 2, recRamGB: 4, minFreeRamGB: 0.5, recCores: 2, minDiskGB: 0.2
      }
    ];

    const badgeLabels = {
      optimal: _t('auditSysBadgeOptimal', 'Optimal'),
      compatible: _t('auditSysBadgeCompatible', 'Compatible'),
      tight: _t('auditSysBadgeTight', 'Tight RAM/Disk'),
      insufficient: _t('auditSysBadgeInsufficient', 'Below Min')
    };

    for (let i = 0; i < tiers.length; i++) {
      const t = tiers[i];
      const evalRes = _evaluateTier(info, t);
      const card = document.createElement('div');
      card.className = 'sysinfo-req-card';

      const main = document.createElement('div');
      main.className = 'sysinfo-req-main';
      const nameEl = document.createElement('div');
      nameEl.className = 'sysinfo-req-name';
      nameEl.textContent = t.name;
      const specsEl = document.createElement('div');
      specsEl.className = 'sysinfo-req-specs';
      specsEl.textContent = t.specs;
      const noteEl = document.createElement('div');
      noteEl.className = 'sysinfo-req-note';
      noteEl.textContent = evalRes.note;
      main.appendChild(nameEl);
      main.appendChild(specsEl);
      main.appendChild(noteEl);

      const badge = document.createElement('span');
      badge.className = `sysinfo-badge badge-${evalRes.status}`;
      badge.textContent = badgeLabels[evalRes.status] || evalRes.status;

      card.appendChild(main);
      card.appendChild(badge);
      reqList.appendChild(card);
    }

    els.sysInfoBody.appendChild(reqList);
  }

  async function _openSystemInfoModal() {
    if (!els.sysInfoModal) return;
    els.sysInfoModal.hidden = false;
    if (els.sysInfoBody) {
      els.sysInfoBody.replaceChildren();
      const loading = document.createElement('div');
      loading.className = 'audit-empty';
      loading.textContent = _t('auditSysInfoLoading', 'Inspecting system hardware...');
      els.sysInfoBody.appendChild(loading);
    }
    try {
      const info = (window.Desktop && typeof window.Desktop.auditGetSystemInfo === 'function')
        ? await window.Desktop.auditGetSystemInfo()
        : null;
      _renderSystemInfo(info);
    } catch (_) {
      _renderSystemInfo(null);
    }
  }

  function _closeSystemInfoModal() {
    if (els.sysInfoModal) els.sysInfoModal.hidden = true;
  }

    if (els.systemInfoBtn) {
      els.systemInfoBtn.addEventListener('click', _openSystemInfoModal);
    }
    if (els.sysInfoRefreshBtn) {
      els.sysInfoRefreshBtn.addEventListener('click', _openSystemInfoModal);
    }
    if (els.sysInfoCloseBtn) {
      els.sysInfoCloseBtn.addEventListener('click', _closeSystemInfoModal);
    }
    if (els.sysInfoModal) {
      els.sysInfoModal.addEventListener('click', (ev) => {
        if (ev.target === els.sysInfoModal) _closeSystemInfoModal();
      });
      document.addEventListener('keydown', (ev) => {
        if (ev.key === 'Escape' && els.sysInfoModal && !els.sysInfoModal.hidden) {
          _closeSystemInfoModal();
        }
      });
    }

    if (els.freeMemoryBtn) {
      els.freeMemoryBtn.addEventListener('click', async () => {
        if (!window.Desktop || typeof window.Desktop.auditFreeMemory !== 'function') return;
        const labelEl = els.freeMemoryBtn.querySelector('span');
        const prevText = labelEl ? labelEl.textContent : '';
        els.freeMemoryBtn.disabled = true;
        if (labelEl) labelEl.textContent = _t('auditFreeingMemory', 'Freeing...');
        try {
          const res = await window.Desktop.auditFreeMemory();
          await _refreshStats();
          await _refreshAiStatus();
          if (res && res.ok && typeof window.showToast === 'function') {
            const purged = Array.isArray(res.purged) ? res.purged : [];
            const skipped = Array.isArray(res.skipped) ? res.skipped : [];
            const freedMB = typeof res.freedMB === 'number' ? res.freedMB : 0;
            let msg = '';
            if (freedMB > 0) {
              msg = _t('auditFreedMemory', 'Freed {mb} MB').replace('{mb}', String(freedMB));
            } else if (purged.length > 0) {
              msg = _t('auditPurgedCaches', 'Unused caches purged');
            } else {
              msg = _t('auditNothingToPurge', 'No unused memory to purge');
            }
            if (purged.length > 0) {
              msg += ' — ' + purged.join(', ');
            }
            if (skipped.length > 0) {
              msg += ' (' + _t('auditSkippedBusy', 'Skipped busy: {items}').replace('{items}', skipped.join(', ')) + ')';
            }
            window.showToast(msg);
          }
        } catch (err) {
          if (typeof window.showToast === 'function') {
            window.showToast((err && err.message) || 'Failed to free memory', true);
          }
        } finally {
          els.freeMemoryBtn.disabled = false;
          if (labelEl) labelEl.textContent = prevText || _t('auditFreeMemory', 'Free Memory');
        }
      });
    }

    if (els.clearBtn) {
      els.clearBtn.addEventListener('click', async () => {
        _entries = [];
        _filtered = [];
        if (els.list) els.list.replaceChildren();
        _updateCounts();
        if (window.Desktop && typeof window.Desktop.auditClear === 'function') {
          await window.Desktop.auditClear();
        }
      });
    }

    if (els.tourBtn) {
      els.tourBtn.addEventListener('click', _startTour);
    }

    const _toggleSpikesPanel = (forceState) => {
      _spikesOpen = typeof forceState === 'boolean' ? forceState : !_spikesOpen;
      if (els.spikesPanel) els.spikesPanel.hidden = !_spikesOpen;
      if (els.statSpikesBtn) els.statSpikesBtn.classList.toggle('active-toggle', _spikesOpen);
    };

    if (els.statSpikesBtn) {
      els.statSpikesBtn.addEventListener('click', () => _toggleSpikesPanel());
    }
    if (els.closeSpikesBtn) {
      els.closeSpikesBtn.addEventListener('click', () => _toggleSpikesPanel(false));
    }
    if (els.resetPeaksBtn) {
      els.resetPeaksBtn.addEventListener('click', async () => {
        _spikes = [];
        _renderSpikesPanel();
        if (window.Desktop && typeof window.Desktop.auditResetPeaks === 'function') {
          const res = await window.Desktop.auditResetPeaks();
          if (res && res.ok && res.perf) {
            _applyStats({ windowCount: Number(els.statWindows?.textContent || 0), perf: res.perf });
          }
        }
      });
    }
  }

  async function _init() {
    els.levelChips = document.getElementById('auditLevelChips');
    els.sourceSelect = document.getElementById('auditSourceSelect');
    els.searchInput = document.getElementById('auditSearchInput');
    els.searchBox = els.searchInput ? els.searchInput.closest('.search-box') : null;
    els.regexBtn = document.getElementById('auditRegexBtn');
    els.pauseBtn = document.getElementById('auditPauseBtn');
    els.pauseIcon = document.getElementById('auditPauseIcon');
    els.pauseLabel = document.getElementById('auditPauseLabel');
    els.autoScrollBtn = document.getElementById('auditAutoScrollBtn');
    els.pinBtn = document.getElementById('auditPinBtn');
    els.copyBtn = document.getElementById('auditCopyBtn');
    els.exportTxtBtn = document.getElementById('auditExportTxtBtn');
    els.exportJsonBtn = document.getElementById('auditExportJsonBtn');
    els.systemInfoBtn = document.getElementById('auditSystemInfoBtn');
    els.sysInfoModal = document.getElementById('auditSysInfoModal');
    els.sysInfoBody = document.getElementById('auditSysInfoBody');
    els.sysInfoRefreshBtn = document.getElementById('auditSysInfoRefreshBtn');
    els.sysInfoCloseBtn = document.getElementById('auditSysInfoCloseBtn');
    els.freeMemoryBtn = document.getElementById('auditFreeMemoryBtn');
    els.clearBtn = document.getElementById('auditClearBtn');
    els.tourBtn = document.getElementById('auditTourBtn');
    els.statWindows = document.getElementById('statWindows');
    els.statCpu = document.getElementById('statCpu');
    els.statMemory = document.getElementById('statMemory');
    els.statLag = document.getElementById('statLag');
    els.statServer = document.getElementById('statServer');
    els.statAi = document.getElementById('statAi');
    els.statSpikesBtn = document.getElementById('statSpikesBtn');
    els.statSpikes = document.getElementById('statSpikes');
    els.statBuffer = document.getElementById('statBuffer');
    els.statShowing = document.getElementById('statShowing');
    els.spikesPanel = document.getElementById('auditSpikesPanel');
    els.spikesList = document.getElementById('auditSpikesList');
    els.spikesPeaksSummary = document.getElementById('spikesPeaksSummary');
    els.resetPeaksBtn = document.getElementById('auditResetPeaksBtn');
    els.closeSpikesBtn = document.getElementById('auditCloseSpikesBtn');
    els.streamWrap = document.getElementById('auditStreamWrap');
    els.emptyState = document.getElementById('auditEmptyState');
    els.list = document.getElementById('auditList');

    if (window.i18n && typeof window.i18n.applyTranslations === 'function') {
      window.i18n.applyTranslations();
    }

    _wireEvents();

    if (window.Desktop && typeof window.Desktop.auditGetSnapshot === 'function') {
      try {
        const snap = await window.Desktop.auditGetSnapshot();
        if (snap && snap.ok) {
          if (Array.isArray(snap.logs)) {
            _entries = snap.logs;
            _entries.forEach((e) => _registerSource(e.source));
            _rebuildVisibleList();
          }
          if (snap.stats) {
            if (snap.stats.perf && Array.isArray(snap.stats.perf.spikes)) {
              _spikes = snap.stats.perf.spikes;
              _renderSpikesPanel();
            }
            _applyStats(snap.stats);
          }
        }
      } catch (_) {}
    }

    const unsubs = [];
    if (window.Desktop && typeof window.Desktop.onAuditLogBatch === 'function') {
      unsubs.push(window.Desktop.onAuditLogBatch((batch) => _appendBatch(batch)));
    }

    if (window.Desktop && typeof window.Desktop.onAuditSpike === 'function') {
      unsubs.push(window.Desktop.onAuditSpike((spike) => {
        if (!spike) return;
        _spikes.push(spike);
        if (_spikes.length > 200) _spikes.splice(0, _spikes.length - 200);
        _renderSpikesPanel();
      }));
    }

    if (window.Desktop && typeof window.Desktop.onSlmHostEvent === 'function') {
      unsubs.push(window.Desktop.onSlmHostEvent((ev) => {
        if (!ev || !ev.type) return;
        if (ev.backend) _aiHostState.activeBackend = ev.backend;
        if (ev.type === 'model-loading') {
          _aiHostState.isReady = false;
          _aiHostState.isLoading = true;
          _aiHostState.error = '';
          _aiHostState.progress = 0;
          _aiHostState.gpu = null;
          if (ev.modelId) _aiHostState.activeModelId = ev.modelId;
        } else if (ev.type === 'model-load-progress') {
          _aiHostState.isLoading = true;
          _aiHostState.progress = ev.progress || 0;
        } else if (ev.type === 'model-ready') {
          _aiHostState.isReady = true;
          _aiHostState.isLoading = false;
          _aiHostState.error = '';
          _aiHostState.progress = 100;
          _aiHostState.gpu = ev.gpu || null;
          if (ev.modelId) _aiHostState.activeModelId = ev.modelId;
          if (typeof ev.loadDurationMs === 'number') _aiHostState.lastLoadDurationMs = ev.loadDurationMs;
          _refreshAiStatus();
        } else if (ev.type === 'model-error') {
          _aiHostState.isReady = false;
          _aiHostState.isLoading = false;
          _aiHostState.gpu = null;
          _aiHostState.error = ev.error || 'Error';
        } else if (ev.type === 'disposed') {
          _aiHostState.isReady = false;
          _aiHostState.isLoading = false;
          _aiHostState.isGenerating = false;
          _aiHostState.llamaServer = null;
          _aiHostState.gpu = null;
        } else if (ev.type === 'generate-token') {
          _aiHostState.isGenerating = true;
        } else if (ev.type === 'generate-result' || ev.type === 'generate-aborted' || ev.type === 'generate-error') {
          _aiHostState.isGenerating = false;
          if (ev.type === 'generate-error' && ev.error) {
            _aiHostState.error = ev.error;
          }
        }
        _renderAiStatus();
      }));
    }

    _statsTimer = setInterval(_refreshStats, 2500);
    _refreshAiStatus();
    window.addEventListener('beforeunload', () => {
      if (_statsTimer) clearInterval(_statsTimer);
      for (let i = 0; i < unsubs.length; i++) {
        if (typeof unsubs[i] === 'function') {
          try { unsubs[i](); } catch (_) {}
        }
      }
    });
  }

  async function _refreshAiStatus() {
    if (!els.statAi || !window.Desktop) return;
    try {
      if (typeof window.Desktop.slmGetConfig === 'function') {
        const slm = await window.Desktop.slmGetConfig();
        _aiConfiguredSlm = (slm && slm.config && slm.config.activeModel) || '';
      }
    } catch (_) {}
    try {
      if (typeof window.Desktop.whisperGetConfig === 'function') {
        const wh = await window.Desktop.whisperGetConfig();
        _aiConfiguredWhisper = (wh && wh.config && wh.config.activeModel) || '';
      }
    } catch (_) {}
    try {
      if (typeof window.Desktop.slmHostGetState === 'function') {
        const host = await window.Desktop.slmHostGetState();
        if (host && host.ok) _applyAiHostSnapshot(host);
      }
    } catch (_) {}
    _renderAiStatus();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', _init);
  } else {
    _init();
  }
})();
