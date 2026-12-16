/**
 * Class Management Tools — Board Drawings Offline Handwriting OCR
 * Gated behind DevFeatures ('boardHandwritingOcr').
 * Lazy-loads modules/ocr/tesseract.min.js and downloads language packs on first use to user/ocr-models/.
 */
(function (global) {
  'use strict';
  var Board = global.Board = global.Board || {};

  var _tesseractLoadPromise = null;
  var _workerCache = {}; // tessLang -> Promise<Worker>
  var _currentSession = null; // { drawingIds, bounds, previewDataUrl }

  function _isFeatureEnabled() {
    return !(global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function' && !global.DevFeatures.isEnabled('boardHandwritingOcr'));
  }

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback || key;
  }

  function _getTessLang() {
    var lang = 'en';
    try {
      if (global.i18n && typeof global.i18n.getLang === 'function') {
        lang = String(global.i18n.getLang() || 'en').toLowerCase();
      }
    } catch (_) {}
    var map = { en: 'eng', fr: 'fra', de: 'deu', it: 'ita' };
    return map[lang] || 'eng';
  }

  function _loadTesseractScript() {
    if (global.Tesseract && typeof global.Tesseract.createWorker === 'function') {
      return Promise.resolve(global.Tesseract);
    }
    if (_tesseractLoadPromise) return _tesseractLoadPromise;
    _tesseractLoadPromise = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = '../modules/ocr/tesseract.min.js';
      s.async = true;
      s.onload = function () {
        if (global.Tesseract && typeof global.Tesseract.createWorker === 'function') {
          resolve(global.Tesseract);
        } else {
          _tesseractLoadPromise = null;
          reject(new Error('Tesseract failed to initialize'));
        }
      };
      s.onerror = function () {
        _tesseractLoadPromise = null;
        reject(new Error('Failed to load modules/ocr/tesseract.min.js'));
      };
      document.head.appendChild(s);
    });
    return _tesseractLoadPromise;
  }

  async function _getOcrWorker(tessLang, onStatus) {
    if (_workerCache[tessLang]) return _workerCache[tessLang];
    _workerCache[tessLang] = (async function () {
      var Tesseract = await _loadTesseractScript();
      var langPath;
      if (global.Desktop && typeof global.Desktop.isElectron === 'function' && global.Desktop.isElectron() && typeof global.Desktop.ocrEnsureLang === 'function') {
        if (onStatus) onStatus(_t('conDrawingOcrDownloading', 'Downloading OCR language pack (first use)...'));
        var res = await global.Desktop.ocrEnsureLang({ lang: tessLang });
        if (!res || !res.ok) {
          throw new Error((res && res.error) || 'Failed to prepare OCR language pack');
        }
        langPath = res.dirUrl;
      }
      if (onStatus) onStatus(_t('conDrawingOcrRunning', 'Recognising handwriting...'));
      var opts = {
        workerPath: '../modules/ocr/worker.min.js',
        corePath: '../modules/ocr/',
        workerBlobURL: false
      };
      if (langPath) opts.langPath = langPath;
      var worker = await Tesseract.createWorker(tessLang, 1, opts);
      return worker;
    })().catch(function (err) {
      delete _workerCache[tessLang];
      throw err;
    });
    return _workerCache[tessLang];
  }

  function _rasterizeDrawings(drawings) {
    if (!drawings || !drawings.length) return null;
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    drawings.forEach(function (d) {
      if (!d) return;
      var pad = Math.max(4, Number(d.thickness) || 4);
      minX = Math.min(minX, d.x - pad);
      minY = Math.min(minY, d.y - pad);
      maxX = Math.max(maxX, d.x + (d.w || 1) + pad);
      maxY = Math.max(maxY, d.y + (d.h || 1) + pad);
    });
    if (!isFinite(minX) || !isFinite(minY)) return null;

    var rawW = Math.max(20, maxX - minX);
    var rawH = Math.max(20, maxY - minY);
    var margin = 28;
    var scale = Math.min(2.5, 1600 / Math.max(rawW + margin * 2, rawH + margin * 2));
    scale = Math.max(1, scale);

    var canvas = document.createElement('canvas');
    canvas.width = Math.max(64, Math.ceil((rawW + margin * 2) * scale));
    canvas.height = Math.max(64, Math.ceil((rawH + margin * 2) * scale));

    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(-minX + margin, -minY + margin);
    ctx.strokeStyle = '#111111';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    var buildPath = global._conBuildPathD;
    drawings.forEach(function (d) {
      if (!d || !Array.isArray(d.points) || !d.points.length) return;
      var lw = Math.max(2.5, Math.min(10, Number(d.thickness) || 4));
      ctx.lineWidth = lw;
      if (typeof buildPath === 'function' && typeof Path2D === 'function') {
        var worldPts = d.points.map(function (p) {
          return p === null ? null : { x: d.x + p.x, y: d.y + p.y };
        });
        var pathD = buildPath(worldPts);
        if (pathD) {
          ctx.stroke(new Path2D(pathD));
          return;
        }
      }
      ctx.beginPath();
      var penDown = false;
      d.points.forEach(function (p) {
        if (p === null || p === undefined) { penDown = false; return; }
        var wx = d.x + p.x, wy = d.y + p.y;
        if (!penDown) { ctx.moveTo(wx, wy); penDown = true; }
        else ctx.lineTo(wx, wy);
      });
      ctx.stroke();
    });
    ctx.restore();

    return {
      dataUrl: canvas.toDataURL('image/png'),
      bounds: { x: Math.round(minX + margin), y: Math.round(minY + margin), w: Math.round(rawW), h: Math.round(rawH) }
    };
  }

  function _resolveTargetDrawingIds(explicitIds) {
    if (Array.isArray(explicitIds) && explicitIds.length) return explicitIds.map(String);
    var sel = (typeof global.conGetDrawingSelected === 'function') ? global.conGetDrawingSelected() : global.conDrawingSelected;
    var ids = [];
    if (global._conDrawCtxId) ids.push(String(global._conDrawCtxId));
    if (sel && sel.size > 0) {
      sel.forEach(function (id) {
        var s = String(id);
        if (!ids.includes(s)) ids.push(s);
      });
    }
    return ids;
  }

  function _setModalStatus(msg, isError) {
    var statusEl = document.getElementById('con-ocr-status');
    if (!statusEl) return;
    statusEl.textContent = msg || '';
    statusEl.classList.toggle('is-error', !!isError);
    statusEl.style.display = msg ? '' : 'none';
  }

  function _syncAiCleanupBtn() {
    var btn = document.getElementById('con-ocr-ai-cleanup-btn');
    if (!btn) return;
    var slmReady = Boolean(global.SlmService && typeof global.SlmService.isReady === 'function' && global.SlmService.isReady());
    btn.style.display = slmReady ? '' : 'none';
  }

  function _closeOcrModal() {
    var overlay = document.getElementById('con-drawing-ocr-overlay');
    if (overlay) overlay.classList.remove('active');
    _currentSession = null;
  }

  function _removeSourceDrawings(drawingIds) {
    if (!drawingIds || !drawingIds.length) return;
    var allDraws = (typeof global.conGetDrawings === 'function') ? global.conGetDrawings() : (global.conDrawings || []);
    var delSet = new Set(drawingIds.map(String));
    drawingIds.forEach(function (id) {
      var d = allDraws.find(function (x) { return x && String(x.id) === String(id); });
      if (d && d.el && typeof d.el.remove === 'function') {
        try { d.el.remove(); } catch (_) {}
      }
      document.querySelectorAll('#constellation-board .con-drawing').forEach(function (el) {
        if (el.dataset && String(el.dataset.did) === String(id)) {
          try { el.remove(); } catch (_) {}
        }
      });
    });
    for (var i = allDraws.length - 1; i >= 0; i--) {
      if (allDraws[i] && delSet.has(String(allDraws[i].id))) allDraws.splice(i, 1);
    }
    var sel = (typeof global.conGetDrawingSelected === 'function') ? global.conGetDrawingSelected() : global.conDrawingSelected;
    if (sel) drawingIds.forEach(function (id) { sel.delete(id); });
    if (typeof global._conMirrorSend === 'function') {
      global._conMirrorSend({ type: 'drawing-remove', ids: drawingIds.map(String) });
    }
  }

  function _commitOcrToBoard(kind) {
    if (!_currentSession) return;
    var ta = document.getElementById('con-ocr-textarea');
    var text = ta ? ta.value.trim() : '';
    if (!text) {
      if (typeof global.showToast === 'function') global.showToast(_t('conDrawingOcrEmpty', 'No text to insert'), true);
      return;
    }
    var replaceChk = document.getElementById('con-ocr-replace-chk');
    var shouldReplace = replaceChk ? !!replaceChk.checked : true;
    var bounds = _currentSession.bounds || { x: 200, y: 200 };
    var sourceIds = _currentSession.drawingIds || [];

    if (typeof global.conPushUndo === 'function') global.conPushUndo();

    if (kind === 'note' && typeof global.conAddNoteObject === 'function') {
      global.conAddNoteObject({
        text: text,
        x: Math.max(20, bounds.x),
        y: Math.max(20, bounds.y),
        bg: '#fef9c3',
        color: '#1e1e1e',
        fontSize: 14,
        width: Math.max(220, Math.min(380, bounds.w + 40)),
        height: 110
      });
    } else if (kind === 'note' && typeof global.wnCreateNote === 'function') {
      global.wnCreateNote(text, Math.max(20, bounds.x), Math.max(20, bounds.y));
    } else if (typeof global.conAddWordAt === 'function') {
      var singleLine = text.replace(/\s+/g, ' ').trim();
      global.conAddWordAt(singleLine, Math.max(20, bounds.x), Math.max(20, bounds.y), null);
    }

    if (shouldReplace && sourceIds.length) {
      _removeSourceDrawings(sourceIds);
    }

    if (typeof global.conMarkBoardDirty === 'function') global.conMarkBoardDirty();
    if (typeof global.boardSetDirty === 'function') global.boardSetDirty(true);
    if (!global._conMirrorFrozen && typeof global._conMirrorBroadcast === 'function') {
      global._conMirrorBroadcast({ bumpRevision: true, forceRender: true });
    }
    _closeOcrModal();
  }

  async function _runAiCleanup() {
    var ta = document.getElementById('con-ocr-textarea');
    if (!ta || !ta.value.trim()) return;
    if (!global.SlmService || typeof global.SlmService.isReady !== 'function' || !global.SlmService.isReady()) return;
    var btn = document.getElementById('con-ocr-ai-cleanup-btn');
    if (btn) btn.disabled = true;
    _setModalStatus(_t('conDrawingOcrCleaning', 'Cleaning up text with AI...'), false);
    try {
      var prompt = 'Fix only obvious OCR typos, spacing, or punctuation in this handwritten text without adding commentary or changing the meaning. Return only the corrected text:\n\n' + ta.value.trim();
      var res = await global.SlmService.generate(prompt, { maxNewTokens: 256, temperature: 0.1 });
      var cleaned = (res && typeof res.text === 'string') ? res.text.trim() : (typeof res === 'string' ? res.trim() : '');
      if (cleaned) ta.value = cleaned;
      _setModalStatus('', false);
    } catch (err) {
      _setModalStatus((err && err.message) || 'AI cleanup failed', true);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function _wireOcrModalOnce() {
    var overlay = document.getElementById('con-drawing-ocr-overlay');
    if (!overlay || overlay._ocrWired) return;
    overlay._ocrWired = true;
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) _closeOcrModal();
    });
    var closeBtn = document.getElementById('con-ocr-close-btn');
    if (closeBtn) closeBtn.addEventListener('click', _closeOcrModal);
    var cancelBtn = document.getElementById('con-ocr-cancel-btn');
    if (cancelBtn) cancelBtn.addEventListener('click', _closeOcrModal);
    var nodeBtn = document.getElementById('con-ocr-create-node-btn');
    if (nodeBtn) nodeBtn.addEventListener('click', function () { _commitOcrToBoard('node'); });
    var noteBtn = document.getElementById('con-ocr-create-note-btn');
    if (noteBtn) noteBtn.addEventListener('click', function () { _commitOcrToBoard('note'); });
    var copyBtn = document.getElementById('con-ocr-copy-btn');
    if (copyBtn) {
      copyBtn.addEventListener('click', async function () {
        var ta = document.getElementById('con-ocr-textarea');
        var val = ta ? ta.value.trim() : '';
        if (!val) return;
        try {
          await navigator.clipboard.writeText(val);
          if (typeof global.showToast === 'function') global.showToast(_t('copiedToClipboard', 'Copied to clipboard'));
        } catch (_) {}
      });
    }
    var aiBtn = document.getElementById('con-ocr-ai-cleanup-btn');
    if (aiBtn) aiBtn.addEventListener('click', _runAiCleanup);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && overlay.classList.contains('active')) {
        _closeOcrModal();
      }
    });
  }

  async function conDrawingCtxOcr(explicitIds) {
    if (!_isFeatureEnabled()) return;
    var drawingIds = _resolveTargetDrawingIds(explicitIds);
    if (typeof global.conDrawingCtxClose === 'function') global.conDrawingCtxClose();
    if (!drawingIds.length) {
      if (typeof global.mdbToast === 'function') {
        global.mdbToast(_t('conDrawingOcrSelectFirst', 'Select a drawing first, or right-click a drawing to recognise handwriting.'), true);
      } else if (typeof global.showToast === 'function') {
        global.showToast(_t('conDrawingOcrSelectFirst', 'Select a drawing first, or right-click a drawing to recognise handwriting.'), true);
      }
      return;
    }

    var allDraws = (typeof global.conGetDrawings === 'function') ? global.conGetDrawings() : (global.conDrawings || []);
    var targets = drawingIds.map(function (id) {
      return allDraws.find(function (d) { return d && String(d.id) === String(id); });
    }).filter(Boolean);
    if (!targets.length) return;

    var raster = _rasterizeDrawings(targets);
    if (!raster) return;

    _wireOcrModalOnce();
    _currentSession = { drawingIds: drawingIds, bounds: raster.bounds, previewDataUrl: raster.dataUrl };

    var overlay = document.getElementById('con-drawing-ocr-overlay');
    var img = document.getElementById('con-ocr-preview-img');
    var ta = document.getElementById('con-ocr-textarea');
    if (img) img.src = raster.dataUrl;
    if (ta) { ta.value = ''; ta.disabled = true; }
    _syncAiCleanupBtn();
    _setModalStatus(_t('conDrawingOcrRunning', 'Recognising handwriting...'), false);
    if (overlay) overlay.classList.add('active');

    try {
      var tessLang = _getTessLang();
      var worker = await _getOcrWorker(tessLang, function (msg) {
        _setModalStatus(msg, false);
      });
      var result = await worker.recognize(raster.dataUrl);
      var text = (result && result.data && result.data.text) ? result.data.text.trim() : '';
      if (ta) {
        ta.value = text;
        ta.disabled = false;
        ta.focus();
      }
      if (!text) {
        _setModalStatus(_t('conDrawingOcrEmpty', 'No text detected. You can type or edit manually.'), true);
      } else {
        var conf = (result && result.data && typeof result.data.confidence === 'number')
          ? Math.round(result.data.confidence)
          : null;
        _setModalStatus(conf !== null ? (_t('conDrawingOcrConfidence', 'Confidence: {pct}%').replace('{pct}', String(conf))) : '', false);
      }
    } catch (err) {
      if (ta) ta.disabled = false;
      _setModalStatus((err && err.message) || 'OCR failed', true);
    }
  }

  global.conDrawingCtxOcr = conDrawingCtxOcr;
  Board.drawingsOcr = {
    recognize: conDrawingCtxOcr,
    closeModal: _closeOcrModal
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', function () {
      var ocrBtn = document.getElementById('con-drawing-ctx-ocr-btn');
      if (ocrBtn && !ocrBtn._ocrWired) {
        ocrBtn._ocrWired = true;
        ocrBtn.addEventListener('click', function () {
          conDrawingCtxOcr();
        });
      }
      var tbOcrBtn = document.getElementById('con-tb-ocr-btn');
      if (tbOcrBtn && !tbOcrBtn._ocrWired) {
        tbOcrBtn._ocrWired = true;
        tbOcrBtn.addEventListener('click', function () {
          conDrawingCtxOcr();
        });
      }
      if (global.DevFeatures && typeof global.DevFeatures.applyVisibility === 'function') {
        global.DevFeatures.applyVisibility();
      }
    });
  }
})(typeof window !== 'undefined' ? window : this);
