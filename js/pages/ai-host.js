/**
 * js/pages/ai-host.js
 * Hidden shared AI host renderer process.
 * Hosts a single slm-worker.js instance and relays commands/events via electronApi.
 */
(function () {
  'use strict';

  var worker = null;
  var currentWorkerModelId = '';

  function ensureWorker() {
    if (worker) return worker;
    worker = new Worker('../js/workers/slm-worker.js');
    worker.onmessage = function (e) {
      if (e.data && e.data.type === 'model-ready' && e.data.modelId) {
        currentWorkerModelId = e.data.modelId;
      }
      if (window.electronApi && typeof window.electronApi.slmHostEmit === 'function') {
        window.electronApi.slmHostEmit(e.data);
      }
    };
    worker.onerror = function (err) {
      if (window.electronApi && typeof window.electronApi.slmHostEmit === 'function') {
        window.electronApi.slmHostEmit({
          type: 'worker-error',
          error: (err && err.message) ? err.message : 'SLM worker error'
        });
      }
    };
    return worker;
  }

  if (window.electronApi && typeof window.electronApi.onSlmHostCommand === 'function') {
    window.electronApi.onSlmHostCommand(function (cmd) {
      if (!cmd || !cmd.type) return;
      if (cmd.type === 'terminate') {
        if (worker) {
          try { worker.terminate(); } catch (_) {}
          worker = null;
          currentWorkerModelId = '';
        }
        return;
      }
      if (cmd.type === 'switch-model' && worker && cmd.modelId && cmd.modelId !== currentWorkerModelId) {
        // Terminate old worker to immediately release ONNX WASM linear memory back to the OS.
        try { worker.terminate(); } catch (_) {}
        worker = null;
        currentWorkerModelId = cmd.modelId;
        var fresh = ensureWorker();
        fresh.postMessage({
          type: 'init',
          modelId: cmd.modelId,
          basePath: cmd.basePath || '',
          modelMeta: cmd.modelMeta || null
        });
        return;
      }
      if ((cmd.type === 'init' || cmd.type === 'switch-model') && cmd.modelId) {
        currentWorkerModelId = cmd.modelId;
      }
      var w = ensureWorker();
      w.postMessage(cmd);
    });
  }
})();
