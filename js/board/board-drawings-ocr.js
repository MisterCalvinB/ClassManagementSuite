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
  var _currentSession = null; // { drawingIds, targets, bounds, previewDataUrl, aspect, isMultiLine }
  var _ocrMode = 'auto'; // 'auto' | 'line' | 'word' | 'char' | 'block'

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

  function _splitSegments(points) {
    var segs = [];
    var cur = [];
    for (var i = 0; i < points.length; i++) {
      var p = points[i];
      if (p === null || p === undefined) {
        if (cur.length) { segs.push(cur); cur = []; }
      } else {
        cur.push(p);
      }
    }
    if (cur.length) segs.push(cur);
    return segs;
  }

  function _isDotSegment(seg) {
    if (!seg || seg.length === 0) return false;
    if (seg.length === 1) return true;
    var x0 = seg[0].x, y0 = seg[0].y;
    for (var i = 1; i < seg.length; i++) {
      var dx = seg[i].x - x0, dy = seg[i].y - y0;
      if (dx * dx + dy * dy > 2.25) return false;
    }
    return true;
  }

  function _estimateLineHeight(drawings, rawH) {
    var heights = [];
    for (var i = 0; i < drawings.length; i++) {
      var d = drawings[i];
      if (!d || !Array.isArray(d.points)) continue;
      var dMinY = Infinity, dMaxY = -Infinity;
      for (var j = 0; j < d.points.length; j++) {
        var p = d.points[j];
        if (!p) continue;
        if (p.y < dMinY) dMinY = p.y;
        if (p.y > dMaxY) dMaxY = p.y;
      }
      if (isFinite(dMinY)) {
        var dh = dMaxY - dMinY;
        if (dh >= 12) heights.push(dh);
      }
    }
    if (heights.length >= 2) {
      heights.sort(function (a, b) { return a - b; });
      var medianH = heights[Math.floor(heights.length / 2)];
      return Math.max(16, Math.min(rawH, medianH * 1.15));
    }
    return Math.max(16, rawH);
  }

  function _rasterizeDrawings(drawings) {
    if (!drawings || !drawings.length) return null;
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    var strokeCount = 0;
    drawings.forEach(function (d) {
      if (!d || !Array.isArray(d.points) || !d.points.length) return;
      var hasPt = false;
      for (var i = 0; i < d.points.length; i++) {
        var p = d.points[i];
        if (!p) continue;
        hasPt = true;
        var wx = d.x + p.x, wy = d.y + p.y;
        if (wx < minX) minX = wx;
        if (wy < minY) minY = wy;
        if (wx > maxX) maxX = wx;
        if (wy > maxY) maxY = wy;
      }
      if (hasPt) strokeCount++;
    });
    if (!isFinite(minX) || !isFinite(minY)) return null;

    var rawW = Math.max(12, maxX - minX);
    var rawH = Math.max(12, maxY - minY);
    var estLineH = _estimateLineHeight(drawings, rawH);

    // Normalize line height to ~64px for Tesseract LSTM's optimal 40-70px range
    var TARGET_LINE_H = 64;
    var scale = TARGET_LINE_H / estLineH;
    scale = Math.max(0.25, Math.min(4.0, scale));

    // Keep output canvas within reasonable dimensions
    var outMargin = 28;
    var maxDim = 1800;
    if (rawW * scale + outMargin * 2 > maxDim) {
      scale = Math.max(0.15, (maxDim - outMargin * 2) / rawW);
    }
    if (rawH * scale + outMargin * 2 > maxDim) {
      scale = Math.max(0.15, (maxDim - outMargin * 2) / rawH);
    }

    var worldMargin = outMargin / scale;
    var canvas = document.createElement('canvas');
    canvas.width = Math.max(80, Math.ceil(rawW * scale + outMargin * 2));
    canvas.height = Math.max(80, Math.ceil(rawH * scale + outMargin * 2));

    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Normalize stroke width in output pixels (~1/12 of target line height)
    var outLineWidth = Math.max(3.2, Math.min(6.5, estLineH * scale * 0.085));
    var worldLineWidth = outLineWidth / scale;

    ctx.save();
    ctx.scale(scale, scale);
    ctx.translate(-minX + worldMargin, -minY + worldMargin);
    ctx.strokeStyle = '#000000';
    ctx.fillStyle = '#000000';
    ctx.lineWidth = worldLineWidth;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    var buildPath = global._conBuildPathD;
    drawings.forEach(function (d) {
      if (!d || !Array.isArray(d.points) || !d.points.length) return;
      var segs = _splitSegments(d.points);
      segs.forEach(function (seg) {
        var worldSeg = seg.map(function (p) { return { x: d.x + p.x, y: d.y + p.y }; });
        if (_isDotSegment(worldSeg)) {
          ctx.beginPath();
          ctx.arc(worldSeg[0].x, worldSeg[0].y, worldLineWidth * 0.6, 0, Math.PI * 2);
          ctx.fill();
          return;
        }
        if (typeof buildPath === 'function' && typeof Path2D === 'function') {
          var pathD = buildPath(worldSeg);
          if (pathD) {
            ctx.stroke(new Path2D(pathD));
            return;
          }
        }
        ctx.beginPath();
        ctx.moveTo(worldSeg[0].x, worldSeg[0].y);
        for (var i = 1; i < worldSeg.length; i++) {
          ctx.lineTo(worldSeg[i].x, worldSeg[i].y);
        }
        ctx.stroke();
      });
    });
    ctx.restore();

    return {
      dataUrl: canvas.toDataURL('image/png'),
      aspect: rawW / rawH,
      isMultiLine: rawH > estLineH * 1.75,
      strokeCount: strokeCount,
      bounds: { x: Math.round(minX), y: Math.round(minY), w: Math.round(rawW), h: Math.round(rawH) }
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

  function _isAiAvailable() {
    if (!global.SlmService) return false;
    if (typeof global.SlmService.generateJson !== 'function' && typeof global.SlmService.generateText !== 'function') return false;
    if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function' && !global.DevFeatures.isEnabled('aiBoard')) return false;
    return true;
  }

  function _syncAiCleanupBtn() {
    var btn = document.getElementById('con-ocr-ai-cleanup-btn');
    if (!btn) return;
    btn.style.display = _isAiAvailable() ? '' : 'none';
  }

  function _clearAiSuggestions() {
    var wrap = document.getElementById('con-ocr-suggestions');
    if (!wrap) return;
    wrap.textContent = '';
    wrap.hidden = true;
  }

  function _renderAiSuggestions(suggestions) {
    var wrap = document.getElementById('con-ocr-suggestions');
    if (!wrap) return;
    wrap.textContent = '';
    if (!Array.isArray(suggestions) || !suggestions.length) {
      wrap.hidden = true;
      return;
    }
    var lbl = document.createElement('span');
    lbl.className = 'con-ocr-suggestions-label';
    lbl.textContent = _t('conDrawingOcrSuggestionsLabel', 'AI suggestions:');
    wrap.appendChild(lbl);

    var ta = document.getElementById('con-ocr-textarea');
    suggestions.forEach(function (item) {
      var text = String(item || '').trim();
      if (!text) return;
      var chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'con-ocr-suggestion-chip';
      chip.textContent = text;
      chip.addEventListener('click', function () {
        if (ta) {
          ta.value = text;
          ta.focus();
        }
        wrap.querySelectorAll('.con-ocr-suggestion-chip').forEach(function (c) {
          c.classList.toggle('is-selected', c === chip);
        });
      });
      wrap.appendChild(chip);
    });
    wrap.hidden = wrap.children.length <= 1;
  }

  function _closeOcrModal() {
    var overlay = document.getElementById('con-drawing-ocr-overlay');
    if (overlay) overlay.classList.remove('active');
    _clearAiSuggestions();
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
      var ocrStyle = (typeof global.conGetDefaultNoteStyle === 'function')
        ? global.conGetDefaultNoteStyle(false)
        : { bg: '#fef9c3', color: '#1e1e1e', fontSize: 14, borderWidth: 1, borderStyle: 'dotted', borderColor: '#cdc9c9' };
      global.conAddNoteObject({
        text: text,
        x: Math.max(20, bounds.x),
        y: Math.max(20, bounds.y),
        bg: ocrStyle.bg,
        color: ocrStyle.color,
        fontSize: ocrStyle.fontSize,
        borderWidth: ocrStyle.borderWidth,
        borderStyle: ocrStyle.borderStyle,
        borderColor: ocrStyle.borderColor,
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

  function _getUiLangName() {
    var lang = 'en';
    try {
      if (global.i18n && typeof global.i18n.getLang === 'function') {
        lang = String(global.i18n.getLang() || 'en').toLowerCase();
      }
    } catch (_) {}
    var map = { en: 'English', fr: 'French', de: 'German', it: 'Italian' };
    return map[lang] || 'English';
  }

  function _normalizeSuggestionsList(rawList, originalText) {
    var seen = new Set();
    var out = [];
    var origLower = String(originalText || '').trim().toLowerCase();
    (rawList || []).forEach(function (entry) {
      var s = String(entry || '').replace(/^[-*•\d.)\s]+/, '').replace(/^[\[\]"'`]+|[\[\]"'`]+$/g, '').trim();
      if (!s) return;
      var key = s.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push(s);
    });
    // Put non-identical corrections first, max 5
    out.sort(function (a, b) {
      var aSame = a.toLowerCase() === origLower ? 1 : 0;
      var bSame = b.toLowerCase() === origLower ? 1 : 0;
      return aSame - bSame;
    });
    return out.slice(0, 5);
  }

  async function _runAiCleanup(opts) {
    opts = opts || {};
    var ta = document.getElementById('con-ocr-textarea');
    var rawText = ta ? ta.value.trim() : '';
    if (!rawText || !_isAiAvailable()) return;

    var sessionSnapshot = _currentSession;
    var btn = document.getElementById('con-ocr-ai-cleanup-btn');
    if (btn) btn.disabled = true;
    _setModalStatus(_t('conDrawingOcrCleaning', 'Analysing with AI...'), false);

    try {
      var langName = _getUiLangName();
      var systemPrompt = 'You fix noisy handwriting OCR output in ' + langName + '. ' +
        'Common OCR errors include confusing l/i/1, rn/m, cl/d, c/e, o/a, u/v, missing letters, or broken spaces. ' +
        'Return ONLY a JSON array of up to 5 most likely intended words or short phrases, ordered from most likely to least likely. If the text is already correct or unreadable, return [].';
      var userPrompt = 'OCR output:\n"""\n' + rawText + '\n"""\nSuggest likely intended words or corrections as a JSON array of strings:';

      var suggestions = [];
      if (typeof global.SlmService.generateJson === 'function') {
        var jsonRes = await global.SlmService.generateJson({
          systemPrompt: systemPrompt,
          userPrompt: userPrompt,
          expectObject: false,
          maxNewTokens: 160,
          temperature: 0.2,
          promptDownloadIfMissing: !opts.auto
        });
        if (_currentSession !== sessionSnapshot) return;
        if (jsonRes && jsonRes.ok && Array.isArray(jsonRes.data)) {
          suggestions = _normalizeSuggestionsList(jsonRes.data, rawText);
        } else if (jsonRes && jsonRes.rawText) {
          var arrMatch = String(jsonRes.rawText).match(/\[([\s\S]*?)\]/);
          var fallbackSrc = arrMatch ? arrMatch[1] : jsonRes.rawText;
          suggestions = _normalizeSuggestionsList(fallbackSrc.split(/[\r\n,;]+/), rawText);
        }
      } else if (typeof global.SlmService.generateText === 'function') {
        var textRes = await global.SlmService.generateText({
          systemPrompt: systemPrompt,
          userPrompt: userPrompt,
          maxNewTokens: 160,
          temperature: 0.2,
          promptDownloadIfMissing: !opts.auto
        });
        if (_currentSession !== sessionSnapshot) return;
        if (textRes && textRes.ok && textRes.text) {
          suggestions = _normalizeSuggestionsList(textRes.text.split(/[\r\n,;]+/), rawText);
        }
      }

      _renderAiSuggestions(suggestions);
      if (suggestions.length) {
        _setModalStatus(_t('conDrawingOcrSuggestionsReady', 'Select an AI suggestion below or edit manually.'), false);
      } else if (!opts.auto) {
        _setModalStatus(_t('conDrawingOcrSuggestionsNone', 'No AI suggestions found.'), false);
      }
    } catch (err) {
      if (_currentSession !== sessionSnapshot) return;
      if (!opts.auto) {
        _setModalStatus((err && err.message) || 'AI analysis failed', true);
      }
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
    var modeSel = document.getElementById('con-ocr-mode-select');
    if (modeSel) {
      modeSel.value = _ocrMode;
      modeSel.addEventListener('change', function () {
        _ocrMode = modeSel.value || 'auto';
        if (_currentSession) {
          _runOcrSession(_currentSession);
        }
      });
    }
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && overlay.classList.contains('active')) {
        _closeOcrModal();
      }
    });
  }

  function _getCandidatePsms(mode, raster) {
    if (mode === 'line') return ['7'];
    if (mode === 'word') return ['8'];
    if (mode === 'char') return ['10'];
    if (mode === 'block') return ['6'];
    // 'auto': pick 2-3 most suitable PSMs based on geometry
    var aspect = (raster && typeof raster.aspect === 'number') ? raster.aspect : 1;
    var isMultiLine = !!(raster && raster.isMultiLine);
    if (isMultiLine) return ['6', '11'];
    if (aspect <= 1.45) return ['10', '8', '7'];
    return ['7', '8', '6'];
  }

  async function _recognizeWithTuning(worker, raster, mode) {
    var psms = _getCandidatePsms(mode, raster);
    var best = null;
    for (var i = 0; i < psms.length; i++) {
      var psm = psms[i];
      if (typeof worker.setParameters === 'function') {
        await worker.setParameters({
          tessedit_pageseg_mode: psm,
          user_defined_dpi: '300'
        });
      }
      var res = await worker.recognize(raster.previewDataUrl || raster.dataUrl);
      var rawText = (res && res.data && res.data.text) ? res.data.text.trim() : '';
      var conf = (res && res.data && typeof res.data.confidence === 'number') ? res.data.confidence : 0;
      if (!rawText) continue;
      // Score: confidence, with a small bonus for multi-char results when PSM 10 vs 8/7 tie
      var score = conf + (rawText.length > 1 && psm !== '10' ? 4 : 0);
      if (!best || score > best.score) {
        best = { text: rawText, confidence: conf, score: score, psm: psm };
      }
      // Early exit if we already have high confidence
      if (conf >= 82 && rawText.length > 0) break;
    }
    return best || { text: '', confidence: null };
  }

  async function _runOcrSession(session) {
    if (!session) return;
    var ta = document.getElementById('con-ocr-textarea');
    if (ta) { ta.value = ''; ta.disabled = true; }
    _clearAiSuggestions();
    _setModalStatus(_t('conDrawingOcrRunning', 'Recognising handwriting...'), false);
    try {
      var tessLang = _getTessLang();
      var worker = await _getOcrWorker(tessLang, function (msg) {
        _setModalStatus(msg, false);
      });
      if (_currentSession !== session) return;
      var best = await _recognizeWithTuning(worker, session, _ocrMode);
      if (_currentSession !== session) return;
      var text = best.text || '';
      if (ta) {
        ta.value = text;
        ta.disabled = false;
        ta.focus();
      }
      if (!text) {
        _setModalStatus(_t('conDrawingOcrEmpty', 'No text detected. You can type or edit manually.'), true);
      } else {
        var conf = (typeof best.confidence === 'number') ? Math.round(best.confidence) : null;
        _setModalStatus(conf !== null ? (_t('conDrawingOcrConfidence', 'Confidence: {pct}%').replace('{pct}', String(conf))) : '', false);
        if (global.SlmService && typeof global.SlmService.isReady === 'function' && global.SlmService.isReady()) {
          _runAiCleanup({ auto: true });
        }
      }
    } catch (err) {
      if (_currentSession !== session) return;
      if (ta) ta.disabled = false;
      _setModalStatus((err && err.message) || 'OCR failed', true);
    }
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
    var session = {
      drawingIds: drawingIds,
      bounds: raster.bounds,
      previewDataUrl: raster.dataUrl,
      aspect: raster.aspect,
      isMultiLine: raster.isMultiLine
    };
    _currentSession = session;

    var overlay = document.getElementById('con-drawing-ocr-overlay');
    var img = document.getElementById('con-ocr-preview-img');
    var modeSel = document.getElementById('con-ocr-mode-select');
    if (img) img.src = raster.dataUrl;
    if (modeSel) modeSel.value = _ocrMode;
    _syncAiCleanupBtn();
    if (overlay) overlay.classList.add('active');

    await _runOcrSession(session);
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
