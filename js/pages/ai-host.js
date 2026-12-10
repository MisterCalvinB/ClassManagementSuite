/**
 * js/pages/ai-host.js
 * Hidden shared AI host renderer process.
 * Hosts a single slm-worker.js instance and relays commands/events via electronApi.
 */
(function () {
  'use strict';

  var worker = null;

  function ensureWorker() {
    if (worker) return worker;
    worker = new Worker('../js/workers/slm-worker.js');
    worker.onmessage = function (e) {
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
        }
        return;
      }
      var w = ensureWorker();
      w.postMessage(cmd);
    });
  }
})();
