/**
 * js/pages/ai-host.js
 * Hidden shared AI host renderer process.
 * Hosts one or more slm-worker.js instances keyed by modelId so different
 * ONNX models can run concurrently without terminating each other.
 */
(function () {
  'use strict';

  var workers = {}; // modelId -> Worker
  var requestModels = {}; // requestId -> modelId
  var lastActiveModelId = '';

  function emitPayload(modelId, data) {
    var payload = data && typeof data === 'object' ? Object.assign({}, data) : { type: 'worker-error', error: 'Invalid worker payload' };
    if (modelId && !payload.modelId) {
      payload.modelId = modelId;
    }
    if (payload.type === 'generate-result' || payload.type === 'generate-aborted' || payload.type === 'generate-error') {
      if (payload.requestId) delete requestModels[payload.requestId];
    }
    if (window.electronApi && typeof window.electronApi.slmHostEmit === 'function') {
      window.electronApi.slmHostEmit(payload);
    }
  }

  function ensureWorkerForModel(modelId) {
    var key = modelId || '__default__';
    if (workers[key]) return workers[key];
    var w = new Worker('../js/workers/slm-worker.js');
    w.onmessage = function (e) {
      var data = e.data;
      if (data && data.type === 'model-ready' && data.modelId) {
        lastActiveModelId = data.modelId;
      }
      emitPayload(data && data.modelId ? data.modelId : (key === '__default__' ? '' : key), data);
    };
    w.onerror = function (err) {
      emitPayload(key === '__default__' ? '' : key, {
        type: 'worker-error',
        error: (err && err.message) ? err.message : 'SLM worker error'
      });
    };
    workers[key] = w;
    if (key !== '__default__') lastActiveModelId = key;
    return w;
  }

  function terminateWorker(modelId) {
    if (!modelId) {
      var keys = Object.keys(workers);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        try { workers[k].terminate(); } catch (_) {}
        delete workers[k];
        if (k !== '__default__') {
          emitPayload(k, { type: 'disposed', modelId: k, reason: 'terminated' });
        }
      }
      requestModels = {};
      lastActiveModelId = '';
      return;
    }
    var w = workers[modelId];
    if (w) {
      try { w.terminate(); } catch (_) {}
      delete workers[modelId];
      Object.keys(requestModels).forEach(function (rid) {
        if (requestModels[rid] === modelId) delete requestModels[rid];
      });
      if (lastActiveModelId === modelId) {
        var remaining = Object.keys(workers);
        lastActiveModelId = remaining.length > 0 ? remaining[remaining.length - 1] : '';
      }
      emitPayload(modelId, { type: 'disposed', modelId: modelId, reason: 'terminated' });
    }
  }

  if (window.electronApi && typeof window.electronApi.onSlmHostCommand === 'function') {
    window.electronApi.onSlmHostCommand(function (cmd) {
      if (!cmd || !cmd.type) return;

      if (cmd.type === 'terminate') {
        terminateWorker(cmd.modelId || '');
        return;
      }

      if (cmd.type === 'dispose') {
        var disposeId = cmd.modelId || '';
        if (!disposeId) {
          Object.keys(workers).forEach(function (k) {
            workers[k].postMessage({ type: 'dispose', modelId: k });
          });
        } else if (workers[disposeId]) {
          workers[disposeId].postMessage({ type: 'dispose', modelId: disposeId });
        }
        return;
      }

      if (cmd.type === 'abort') {
        var reqId = cmd.requestId || '';
        if (reqId && requestModels[reqId]) {
          var targetW = workers[requestModels[reqId]];
          if (targetW) targetW.postMessage(cmd);
        } else if (cmd.modelId && workers[cmd.modelId]) {
          workers[cmd.modelId].postMessage(cmd);
        } else {
          Object.keys(workers).forEach(function (k) {
            workers[k].postMessage(cmd);
          });
        }
        return;
      }

      var targetModelId = cmd.modelId || lastActiveModelId || '';
      if (cmd.type === 'switch-model' && cmd.keepExisting === false && targetModelId) {
        // Explicit replace mode: terminate other workers to release ONNX WASM memory.
        var existingKeys = Object.keys(workers);
        for (var i = 0; i < existingKeys.length; i++) {
          if (existingKeys[i] !== targetModelId) {
            terminateWorker(existingKeys[i]);
          }
        }
      }

      if (cmd.type === 'generate' && cmd.requestId && targetModelId) {
        requestModels[cmd.requestId] = targetModelId;
      }
      if (targetModelId) lastActiveModelId = targetModelId;

      var w = ensureWorkerForModel(targetModelId);
      w.postMessage(cmd);
    });
  }
})();
