/**
 * js/workers/slm-worker.js
 * Standalone Web Worker for Offline Small Language Model (SLM) Text Generation
 * Uses Transformers.js with local quantized ONNX models for Board & Manage Database.
 */

/* global self, postMessage */

(function () {
  'use strict';

  var generator = null;
  var pipelinePromise = null;
  var isModelLoading = false;
  var currentModelId = '';
  var currentBasePath = '';
  var loadingModelKey = '';
  var webGpuDisabled = false;
  var abortedRequests = new Set();
  var activeStoppers = {};
  var idleTimer = null;
  var IDLE_DISPOSE_MS = 10 * 60 * 1000; // 10 minutes
  var activeGenerations = 0;
  var opQueue = Promise.resolve();

  function enqueueOp(fn) {
    opQueue = opQueue.then(fn, fn);
    return opQueue;
  }

  function getSttBasePath() {
    try {
      var href = self.location.href;
      var idx = href.indexOf('/js/workers/');
      if (idx !== -1) {
        return href.substring(0, idx) + '/modules/stt/';
      }
    } catch (_) {}
    return '../../modules/stt/';
  }

  /**
   * Resolve ONNX Runtime WASM/MJS paths.
   * Packaged builds exclude `.asyncify.*` to save space, so fall back to the
   * standard `ort-wasm-simd-threaded.{mjs,wasm}` pair when `.asyncify.mjs` is absent.
   */
  async function resolveWasmPaths(wasmBasePath) {
    var asyncifyMjs = wasmBasePath + 'ort-wasm-simd-threaded.asyncify.mjs';
    var asyncifyWasm = wasmBasePath + 'ort-wasm-simd-threaded.asyncify.wasm';
    try {
      var resp = await fetch(asyncifyMjs, { method: 'HEAD' });
      if (resp && resp.ok) {
        return {
          mjs: asyncifyMjs,
          wasm: asyncifyWasm
        };
      }
    } catch (_) {}
    return {
      mjs: wasmBasePath + 'ort-wasm-simd-threaded.mjs',
      wasm: wasmBasePath + 'ort-wasm-simd-threaded.wasm'
    };
  }

  function resetIdleTimer() {
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
    idleTimer = setTimeout(function () {
      if (activeGenerations > 0) {
        resetIdleTimer();
        return;
      }
      disposeCurrentGenerator().then(function () {
        postMessage({ type: 'worker-log', message: 'SLM session disposed after idle timeout to free RAM.' });
      });
    }, IDLE_DISPOSE_MS);
  }

  async function disposeCurrentGenerator() {
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
    if (generator) {
      try {
        if (typeof generator.dispose === 'function') {
          await generator.dispose();
        } else if (generator.model && typeof generator.model.dispose === 'function') {
          await generator.model.dispose();
        }
      } catch (e) {
        console.warn('[SlmWorker] Memory cleanup notice:', e);
      }
      generator = null;
    }
  }

  function _resolveModelSpecOptions(modelId, modelMeta) {
    var meta = modelMeta || {};
    var isGemma3 = String(modelId || '').indexOf('slm-gemma3') === 0;
    var isQ4 = isGemma3 || modelId === 'slm-smollm2-1.7b';
    var dtype = meta.dtype || (isQ4 ? 'q4' : 'q8');
    var modelFileName = meta.modelFileName || (modelId === 'slm-deep' ? 'decoder_model_merged' : 'model');
    var useExternalData = meta.useExternalData !== undefined ? Boolean(meta.useExternalData) : isGemma3;
    return {
      dtype: dtype,
      modelFileName: modelFileName,
      useExternalData: useExternalData
    };
  }

  function _normalizeBasePath(rawPath, wasmBasePath) {
    var p = rawPath || (wasmBasePath + '../../user/models/slm/');
    if (/^[a-zA-Z]:[\\\/]/.test(p)) {
      p = 'file:///' + p.replace(/\\/g, '/');
    } else {
      p = p.replace(/\\/g, '/');
    }
    if (!p.endsWith('/')) {
      p += '/';
    }
    return p;
  }

  async function loadModel(modelId, customBasePath, modelMeta) {
    modelId = modelId || currentModelId || 'slm-fast';
    var wasmBasePath = getSttBasePath();
    var normalizedBasePath = _normalizeBasePath(customBasePath || currentBasePath, wasmBasePath);
    if (generator && generator.tokenizer && currentModelId === modelId && normalizedBasePath === currentBasePath) {
      resetIdleTimer();
      return generator;
    }

    var targetKey = modelId + '|' + normalizedBasePath;
    if (pipelinePromise) {
      if (loadingModelKey === targetKey) {
        return pipelinePromise;
      }
      try { await pipelinePromise; } catch (_) {}
      if (generator && generator.tokenizer && currentModelId === modelId && normalizedBasePath === currentBasePath) {
        resetIdleTimer();
        return generator;
      }
    }

    loadingModelKey = targetKey;
    pipelinePromise = (async function () {
      isModelLoading = true;
      var modelBasePath = normalizedBasePath;

      postMessage({
        type: 'model-loading',
        modelId: modelId,
        message: 'Loading offline SLM [' + modelId + ']...'
      });

      try {
        await disposeCurrentGenerator();

        var tf = self.transformers;
        if (!tf) {
          var scriptUrl = wasmBasePath + 'transformers.min.js';
          try {
            tf = await import(scriptUrl);
            self.transformers = tf;
          } catch (e1) {
            try {
              tf = await import('../../modules/stt/transformers.min.js');
              self.transformers = tf;
            } catch (e2) {
              throw new Error('Failed to import transformers.min.js: ' + (e2 && e2.message));
            }
          }
        }

        var env = tf.env;
        env.allowRemoteModels = false;
        env.allowLocalModels = true;
        env.useBrowserCache = false;
        env.localModelPath = modelBasePath;
        if (env.backends && env.backends.onnx && env.backends.onnx.wasm) {
          env.backends.onnx.wasm.wasmPaths = await resolveWasmPaths(wasmBasePath);
          // Multi-threaded WASM needs SharedArrayBuffer. Test support dynamically.
          var canThread = false;
          try {
            if (typeof SharedArrayBuffer !== 'undefined') {
              var _sabTest = new SharedArrayBuffer(16);
              if (_sabTest.byteLength === 16) canThread = true;
            }
          } catch (_) {
            canThread = false;
          }
          var cores = (self.navigator && self.navigator.hardwareConcurrency) || 4;
          var numThreads = canThread ? Math.max(1, Math.min(6, cores - 1 || 2)) : 1;
          env.backends.onnx.wasm.numThreads = numThreads;
          env.backends.onnx.wasm.simd = true;
          env.backends.onnx.wasm.proxy = false;

          postMessage({
            type: 'worker-log',
            message: 'ONNX WebAssembly engine configured: ' + (canThread ? (numThreads + ' threads (multi-threaded active)') : '1 thread (single-thread fallback)') + ' across ' + cores + ' CPU cores.'
          });
        }

        var progressCb = function (prog) {
          if (prog && prog.status === 'progress') {
            postMessage({
              type: 'model-load-progress',
              modelId: modelId,
              file: prog.file || '',
              progress: prog.progress || 0
            });
          }
        };

        var useWebGpu = false;
        if (!webGpuDisabled) {
          try {
            if (typeof self.navigator !== 'undefined' && self.navigator.gpu && typeof self.navigator.gpu.requestAdapter === 'function') {
              var adapter = await self.navigator.gpu.requestAdapter();
              if (adapter) useWebGpu = true;
            }
          } catch (_) {
            useWebGpu = false;
          }
        }

        var specOpts = _resolveModelSpecOptions(modelId, modelMeta);
        var allowWebGpuForDtype = (specOpts.dtype === 'q4' || specOpts.dtype === 'q4f16');

        if (useWebGpu && allowWebGpuForDtype) {
          try {
            var gpuOpts = {
              device: 'webgpu',
              dtype: specOpts.dtype,
              model_file_name: specOpts.modelFileName,
              local_files_only: true,
              progress_callback: progressCb
            };
            if (specOpts.useExternalData) {
              gpuOpts.use_external_data_format = true;
            }
            generator = await tf.pipeline('text-generation', modelId, gpuOpts);
            postMessage({ type: 'worker-log', message: 'SLM model [' + modelId + '] initialized with WebGPU acceleration.' });
          } catch (gpuErr) {
            webGpuDisabled = true;
            postMessage({ type: 'worker-log', message: 'WebGPU init failed (' + (gpuErr && gpuErr.message ? gpuErr.message : gpuErr) + '), falling back to CPU WASM.' });
            generator = null;
          }
        }

        if (!generator) {
          var cpuOpts = {
            device: 'wasm',
            dtype: specOpts.dtype,
            model_file_name: specOpts.modelFileName,
            local_files_only: true,
            progress_callback: progressCb
          };
          if (specOpts.useExternalData) {
            cpuOpts.use_external_data_format = true;
          }
          generator = await tf.pipeline('text-generation', modelId, cpuOpts);
          postMessage({ type: 'worker-log', message: 'SLM model [' + modelId + '] initialized with CPU WASM.' });
        }

        if (generator && !generator.tokenizer && tf.PreTrainedTokenizer) {
          try {
            var modelDirUrl = modelBasePath + modelId + '/';
            var tokResp = await fetch(modelDirUrl + 'tokenizer.json');
            if (tokResp && tokResp.ok) {
              var tokJson = await tokResp.json();
              var tokCfg = {};
              try {
                var tokCfgResp = await fetch(modelDirUrl + 'tokenizer_config.json');
                if (tokCfgResp && tokCfgResp.ok) {
                  tokCfg = await tokCfgResp.json();
                }
              } catch (_) {}
              var tokClsName = (tokCfg && typeof tokCfg.tokenizer_class === 'string')
                ? tokCfg.tokenizer_class.replace(/Fast$/, '')
                : 'PreTrainedTokenizer';
              var TokCtor = (tf[tokClsName] && typeof tf[tokClsName] === 'function')
                ? tf[tokClsName]
                : tf.PreTrainedTokenizer;
              generator.tokenizer = new TokCtor(tokJson, tokCfg);
              postMessage({ type: 'worker-log', message: 'SLM tokenizer attached via fallback for [' + modelId + '].' });
            }
          } catch (tokErr) {
            console.warn('[SlmWorker] Fallback tokenizer load failed:', tokErr);
          }
        }

        currentModelId = modelId;
        currentBasePath = modelBasePath;
        isModelLoading = false;
        pipelinePromise = null;
        resetIdleTimer();

        postMessage({ type: 'model-ready', modelId: modelId });
        postMessage({ type: 'worker-log', message: 'SLM model [' + modelId + '] loaded and ready.' });
        return generator;
      } catch (err) {
        console.error('[SlmWorker] loadModel error:', err);
        var errStr = String(err && (err.message || err));
        var isOom = /out of memory|wasm-out-of-bounds|maximum call stack|allocation failed|std::bad_alloc/i.test(errStr);
        isModelLoading = false;
        pipelinePromise = null;
        postMessage({
          type: 'model-error',
          modelId: modelId,
          error: errStr,
          oom: isOom
        });
        throw err;
      }
    })();

    return pipelinePromise;
  }

  function buildFallbackChatPrompt(messages) {
    if (typeof messages === 'string') return messages;
    if (!Array.isArray(messages)) return String(messages || '');
    var parts = [];
    for (var i = 0; i < messages.length; i++) {
      var m = messages[i];
      if (!m || !m.content) continue;
      var role = m.role || 'user';
      parts.push('<|im_start|>' + role + '\n' + String(m.content).trim() + '<|im_end|>');
    }
    parts.push('<|im_start|>assistant\n');
    return parts.join('\n');
  }

  async function handleGenerate(data) {
    var requestId = data.requestId || ('req-' + Date.now());
    var modelId = data.modelId || currentModelId || 'slm-fast';
    var basePath = data.basePath || currentBasePath;
    var modelMeta = data.modelMeta || null;
    activeGenerations++;

    try {
      var pipe = await loadModel(modelId, basePath, modelMeta);
      if (!pipe || !pipe.tokenizer) {
        await disposeCurrentGenerator();
        pipe = await loadModel(modelId, basePath, modelMeta);
      }
      if (!pipe || !pipe.tokenizer) {
        throw new Error('SLM tokenizer failed to initialize for [' + modelId + ']. Try switching or re-downloading the model.');
      }

      if (abortedRequests.has(requestId)) {
        abortedRequests.delete(requestId);
        postMessage({ type: 'generate-aborted', requestId: requestId });
        return;
      }

      var messages = data.messages;
      if (!messages) {
        messages = [];
        if (data.systemPrompt) {
          messages.push({ role: 'system', content: String(data.systemPrompt) });
        }
        messages.push({ role: 'user', content: String(data.userPrompt || data.prompt || '') });
      }

      // If messages is a structured Chat, format it into ChatML text prompt with optional assistant prefix
      var assistantPrefix = String(data.assistantPrefix || '');
      var inputForPipe = messages;
      var usedChatTemplate = false;
      if (Array.isArray(inputForPipe)) {
        var templated;
        try {
          templated = pipe.tokenizer.apply_chat_template(inputForPipe, {
            tokenize: false,
            add_generation_prompt: true,
            enable_thinking: Boolean(data.enableThinking)
          });
        } catch (_) {
          // Some models (e.g. Gemma) reject the 'system' role in apply_chat_template.
          // Fold any system message into the first user message and retry before ChatML fallback.
          var sysMsgs = [];
          var foldedMsgs = [];
          for (var mi = 0; mi < inputForPipe.length; mi++) {
            var msg = inputForPipe[mi];
            if (!msg) continue;
            if (msg.role === 'system') {
              if (msg.content) sysMsgs.push(String(msg.content).trim());
            } else {
              foldedMsgs.push({ role: msg.role, content: msg.content });
            }
          }
          if (sysMsgs.length > 0 && foldedMsgs.length > 0 && foldedMsgs[0].role === 'user') {
            foldedMsgs[0].content = sysMsgs.join('\n') + '\n\n' + String(foldedMsgs[0].content || '');
          }
          try {
            templated = pipe.tokenizer.apply_chat_template(foldedMsgs, {
              tokenize: false,
              add_generation_prompt: true,
              enable_thinking: Boolean(data.enableThinking)
            });
          } catch (_2) {
            templated = buildFallbackChatPrompt(inputForPipe);
          }
        }
        inputForPipe = templated + assistantPrefix;
        usedChatTemplate = true;
      } else if (!inputForPipe) {
        inputForPipe = String(data.userPrompt || data.prompt || '');
        if (assistantPrefix) {
          inputForPipe += assistantPrefix;
        }
      }

      var lastPartialText = '';
      var maxNewTokens = Number(data.maxNewTokens) || 384;
      var temperature = typeof data.temperature === 'number' ? data.temperature : 0.35;
      var doSample = data.doSample !== undefined ? Boolean(data.doSample) : (temperature > 0.05);
      var topK = Number(data.topK) || 40;
      var repetitionPenalty = Number(data.repetitionPenalty) || 1.1;
      var stopOnJsonComplete = Boolean(data.stopOnJsonComplete || (assistantPrefix && (assistantPrefix.indexOf('[') !== -1 || assistantPrefix.indexOf('{') !== -1)));
      var stopSequences = Array.isArray(data.stopSequences) ? data.stopSequences : [];
      var genStartTime = performance.now();
      var firstTokenTime = 0;
      var totalTokensGenerated = 0;

      var tf = self.transformers;
      var stoppingCriteria = null;
      var interruptCriteria = null;
      if (tf && tf.StoppingCriteriaList && tf.InterruptableStoppingCriteria) {
        stoppingCriteria = new tf.StoppingCriteriaList();
        interruptCriteria = new tf.InterruptableStoppingCriteria();
        stoppingCriteria.push(interruptCriteria);
        activeStoppers[requestId] = interruptCriteria;
      }

      var generatedIds = [];
      var isFirstPut = true;
      var streamer = {
        put: function (value) {
          if (isFirstPut) {
            isFirstPut = false;
            return;
          }
          if (abortedRequests.has(requestId)) {
            if (interruptCriteria) interruptCriteria.interrupt();
            return;
          }
          if (!value || !value[0]) return;
          try {
            var batchRow = value[0];
            for (var ti = 0; ti < batchRow.length; ti++) {
              generatedIds.push(batchRow[ti]);
            }

            totalTokensGenerated = generatedIds.length;
            if (!firstTokenTime && totalTokensGenerated > 0) {
              firstTokenTime = performance.now();
            }

            var decoded = assistantPrefix + pipe.tokenizer.decode(generatedIds, { skip_special_tokens: true });

            var shouldStop = false;
            // 1. Intelligent Early-Stopping on complete JSON array or object
            if (stopOnJsonComplete && decoded.length > 8) {
              var trimmed = decoded.trim();
              if (trimmed.startsWith('[')) {
                var arrDepth = 0;
                var inArrStr = false;
                var arrEsc = false;
                var hasOpenedArr = false;
                for (var ai = 0; ai < trimmed.length; ai++) {
                  var ach = trimmed[ai];
                  if (arrEsc) { arrEsc = false; continue; }
                  if (ach === '\\') { arrEsc = true; continue; }
                  if (ach === '"') { inArrStr = !inArrStr; continue; }
                  if (!inArrStr) {
                    if (ach === '[') { arrDepth++; hasOpenedArr = true; }
                    else if (ach === ']') {
                      arrDepth--;
                      if (hasOpenedArr && arrDepth === 0) {
                        decoded = trimmed.slice(0, ai + 1);
                        shouldStop = true;
                        break;
                      }
                    }
                  }
                }
              } else if (trimmed.startsWith('{')) {
                var depth = 0;
                var inStr = false;
                var esc = false;
                var hasBrace = false;
                for (var ci = 0; ci < trimmed.length; ci++) {
                  var ch = trimmed[ci];
                  if (esc) { esc = false; continue; }
                  if (ch === '\\') { esc = true; continue; }
                  if (ch === '"') { inStr = !inStr; continue; }
                  if (!inStr) {
                    if (ch === '{') { depth++; hasBrace = true; }
                    else if (ch === '}') {
                      depth--;
                      if (hasBrace && depth === 0) {
                        decoded = trimmed.slice(0, ci + 1);
                        shouldStop = true;
                        break;
                      }
                    }
                  }
                }
              }
            }

            // 2. Early-Stopping on explicit stop sequences
            if (!shouldStop && stopSequences.length > 0) {
              for (var s = 0; s < stopSequences.length; s++) {
                var seq = stopSequences[s];
                if (seq && decoded.indexOf(seq) !== -1) {
                  decoded = decoded.slice(0, decoded.indexOf(seq));
                  shouldStop = true;
                  break;
                }
              }
            }

            if (decoded && decoded.length > lastPartialText.length) {
              var delta = decoded.slice(lastPartialText.length);
              lastPartialText = decoded;
              var curSpeed = firstTokenTime ? (totalTokensGenerated / Math.max(0.05, (performance.now() - firstTokenTime) / 1000)) : 0;
              postMessage({
                type: 'generate-token',
                requestId: requestId,
                token: delta,
                partialText: decoded,
                tokenCount: totalTokensGenerated,
                tokensPerSec: Math.round(curSpeed * 10) / 10
              });
            }

            if (shouldStop && interruptCriteria) {
              interruptCriteria.interrupt();
            }
          } catch (_) {}
        },
        end: function () {}
      };

      var genOptions = {
        max_new_tokens: maxNewTokens,
        temperature: temperature,
        do_sample: doSample,
        top_k: topK,
        repetition_penalty: repetitionPenalty,
        return_full_text: false,
        streamer: streamer
      };
      if (usedChatTemplate) {
        genOptions.add_special_tokens = false;
      }
      if (stoppingCriteria) {
        genOptions.stopping_criteria = stoppingCriteria;
      }

      var result;
      try {
        result = await pipe(inputForPipe, genOptions);
      } catch (runErr) {
        var runErrMsg = String(runErr && (runErr.message || runErr));
        if (/invalid session id|session.*disposed/i.test(runErrMsg)) {
          postMessage({ type: 'worker-log', message: 'Recovering invalidated ONNX session for [' + modelId + ']...' });
          await disposeCurrentGenerator();
          pipe = await loadModel(modelId, basePath, modelMeta);
          if (!pipe || !pipe.tokenizer) {
            throw runErr;
          }
          generatedIds = [];
          lastPartialText = '';
          isFirstPut = true;
          firstTokenTime = 0;
          totalTokensGenerated = 0;
          result = await pipe(inputForPipe, genOptions);
        } else {
          throw runErr;
        }
      }
      resetIdleTimer();

      if (abortedRequests.has(requestId)) {
        abortedRequests.delete(requestId);
        postMessage({
          type: 'generate-aborted',
          requestId: requestId,
          partialText: lastPartialText
        });
        return;
      }

      var finalText = lastPartialText;
      if (result) {
        var firstItem = Array.isArray(result) ? result[0] : result;
        if (firstItem && typeof firstItem.generated_text === 'string') {
          finalText = firstItem.generated_text;
        } else if (firstItem && Array.isArray(firstItem.generated_text)) {
          var lastMsg = firstItem.generated_text[firstItem.generated_text.length - 1];
          if (lastMsg && typeof lastMsg.content === 'string') {
            finalText = lastMsg.content;
          }
        }
      }

      finalText = String(finalText || '').trim();
      // generated_text excludes the prompt (and the prefill), so restore the prefill;
      // lastPartialText fallback already includes it.
      if (assistantPrefix && finalText.indexOf(assistantPrefix) !== 0) {
        finalText = assistantPrefix + finalText;
      }

      var durationMs = Math.round(performance.now() - genStartTime);
      var streamTimeSec = firstTokenTime ? Math.max(0.05, (performance.now() - firstTokenTime) / 1000) : Math.max(0.05, durationMs / 1000);
      var finalSpeed = totalTokensGenerated > 0 ? (totalTokensGenerated / streamTimeSec) : 0;

      postMessage({
        type: 'generate-result',
        requestId: requestId,
        text: finalText,
        modelId: currentModelId,
        tokenCount: totalTokensGenerated,
        tokensPerSec: Math.round(finalSpeed * 10) / 10,
        durationMs: durationMs
      });
    } catch (err) {
      var errMsg = String(err && (err.message || err));
      var isOomErr = /out of memory|wasm-out-of-bounds|allocation failed|std::bad_alloc/i.test(errMsg);
      postMessage({
        type: 'generate-error',
        requestId: requestId,
        error: errMsg,
        oom: isOomErr
      });
    } finally {
      activeGenerations = Math.max(0, activeGenerations - 1);
      delete activeStoppers[requestId];
      abortedRequests.delete(requestId);
    }
  }

  self.onmessage = function (e) {
    var data = e.data;
    if (!data || !data.type) return;

    switch (data.type) {
      case 'init':
      case 'switch-model':
        enqueueOp(function () {
          return loadModel(data.modelId, data.basePath, data.modelMeta).catch(function () {});
        });
        break;

      case 'generate':
        enqueueOp(function () {
          return handleGenerate(data);
        });
        break;

      case 'abort':
        if (data.requestId) {
          abortedRequests.add(data.requestId);
          if (activeStoppers[data.requestId]) {
            try { activeStoppers[data.requestId].interrupt(); } catch (_) {}
          }
        }
        break;

      case 'dispose':
        enqueueOp(function () {
          return disposeCurrentGenerator().then(function () {
            postMessage({ type: 'disposed' });
          });
        });
        break;
    }
  };
})();
