/**
 * js/shared/tts-mini-player.js
 * Compact Light Neobrutalist floating popover for reading selected text aloud
 * with live Pause / Resume / Stop / Speed controls.
 */
(function (global) {
  'use strict';

  var _rootEl = null;
  var _unsubscribeState = null;
  var _unsubscribeRate = null;
  var _unsubscribeIpc = null;
  var _initialized = false;
  var _isOpen = false;
  var _iconBase = '../assets/icons/';

  function _resolveIconBase() {
    try {
      var p = String((global.location && global.location.pathname) || '').replace(/\\/g, '/');
      if (p.indexOf('/pages/') === -1) return 'assets/icons/';
    } catch (_) {}
    return '../assets/icons/';
  }

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback || key;
  }

  function _ensureStylesAndDom() {
    if (_rootEl && document.body.contains(_rootEl)) return _rootEl;
    _iconBase = _resolveIconBase();

    if (!document.getElementById('tts-mini-player-styles')) {
      var styleEl = document.createElement('style');
      styleEl.id = 'tts-mini-player-styles';
      styleEl.textContent = [
        '.tts-mini-player {',
        '  position: fixed; right: 18px; bottom: 18px; z-index: 13550;',
        '  display: flex; flex-direction: column; gap: 8px;',
        '  min-width: 264px; max-width: 310px; padding: 10px 12px;',
        '  background: #f5f5f0; color: #222222;',
        '  border: 2px solid #333333; border-radius: 10px;',
        '  box-shadow: 4px 4px 0 #555555;',
        '  font-family: "Lexend", system-ui, -apple-system, sans-serif;',
        '  opacity: 0; transform: translateY(10px); pointer-events: none;',
        '  transition: opacity 0.16s ease, transform 0.16s ease;',
        '}',
        '.tts-mini-player.is-open {',
        '  opacity: 1; transform: translateY(0); pointer-events: auto;',
        '}',
        '.tts-mp-head {',
        '  display: flex; align-items: center; justify-content: space-between; gap: 8px;',
        '}',
        '.tts-mp-title-wrap {',
        '  display: flex; align-items: center; gap: 7px; min-width: 0;',
        '}',
        '.tts-mp-icon { width: 16px; height: 16px; flex-shrink: 0; display: block; }',
        '.tts-mp-status {',
        '  font-size: 0.82rem; font-weight: 700; white-space: nowrap;',
        '  overflow: hidden; text-overflow: ellipsis;',
        '}',
        '.tts-mp-close {',
        '  background: #ffffff; border: 2px solid #333333; border-radius: 6px;',
        '  box-shadow: 2px 2px 0 #555555; padding: 3px; cursor: pointer;',
        '  display: inline-flex; align-items: center; justify-content: center;',
        '  transition: transform 0.12s ease;',
        '}',
        '.tts-mp-close:hover { transform: translate(-1px, -1px); }',
        '.tts-mp-controls {',
        '  display: flex; align-items: center; gap: 8px;',
        '}',
        '.tts-mp-btn {',
        '  background: #ffffff; color: #222222; border: 2px solid #333333;',
        '  border-radius: 6px; box-shadow: 2px 2px 0 #555555;',
        '  padding: 5px 10px; font: inherit; font-size: 0.78rem; font-weight: 700;',
        '  cursor: pointer; display: inline-flex; align-items: center; gap: 5px;',
        '  transition: transform 0.12s ease, opacity 0.12s ease;',
        '}',
        '.tts-mp-btn:hover:not(:disabled) { transform: translate(-1px, -1px); }',
        '.tts-mp-btn:disabled { opacity: 0.55; cursor: not-allowed; }',
        '.tts-mp-btn-play { background: #6abf8e; color: #111111; }',
        '.tts-mp-btn-stop { background: #c96b6b; color: #ffffff; }',
        '.tts-mp-btn-stop .tts-mp-icon { filter: brightness(0) invert(1); }',
        '.tts-mp-speed-row {',
        '  display: flex; align-items: center; gap: 8px;',
        '  padding: 6px 8px; background: #ffffff;',
        '  border: 2px solid #333333; border-radius: 6px;',
        '}',
        '.tts-mp-speed-lbl {',
        '  font-size: 0.74rem; font-weight: 700; color: #444444; white-space: nowrap;',
        '}',
        '.tts-mp-slider {',
        '  flex: 1; min-width: 90px; accent-color: #333333; cursor: pointer;',
        '}',
        '.tts-mp-rate-val {',
        '  font-size: 0.76rem; font-weight: 800; min-width: 38px; text-align: right;',
        '  font-variant-numeric: tabular-nums;',
        '}'
      ].join('\n');
      document.head.appendChild(styleEl);
    }

    var el = document.createElement('div');
    el.id = 'tts-mini-player';
    el.className = 'tts-mini-player';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', _t('ttsMiniPlayerTitle', 'Read Aloud'));

    var head = document.createElement('div');
    head.className = 'tts-mp-head';

    var titleWrap = document.createElement('div');
    titleWrap.className = 'tts-mp-title-wrap';
    var leadIcon = document.createElement('img');
    leadIcon.className = 'tts-mp-icon';
    leadIcon.src = _iconBase + 'volume.svg';
    leadIcon.alt = '';
    var statusEl = document.createElement('span');
    statusEl.id = 'tts-mp-status';
    statusEl.className = 'tts-mp-status';
    statusEl.textContent = _t('ttsMiniReading', 'Reading...');
    titleWrap.appendChild(leadIcon);
    titleWrap.appendChild(statusEl);

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'tts-mp-close';
    closeBtn.id = 'tts-mp-close-btn';
    closeBtn.setAttribute('aria-label', _t('close', 'Close'));
    var closeIcon = document.createElement('img');
    closeIcon.className = 'tts-mp-icon';
    closeIcon.src = _iconBase + 'close.svg';
    closeIcon.alt = '';
    closeBtn.appendChild(closeIcon);

    head.appendChild(titleWrap);
    head.appendChild(closeBtn);

    var controls = document.createElement('div');
    controls.className = 'tts-mp-controls';

    var pauseBtn = document.createElement('button');
    pauseBtn.type = 'button';
    pauseBtn.id = 'tts-mp-pause-btn';
    pauseBtn.className = 'tts-mp-btn tts-mp-btn-play';
    var pauseIcon = document.createElement('img');
    pauseIcon.id = 'tts-mp-pause-icon';
    pauseIcon.className = 'tts-mp-icon';
    pauseIcon.src = _iconBase + 'pause.svg';
    pauseIcon.alt = '';
    var pauseLbl = document.createElement('span');
    pauseLbl.id = 'tts-mp-pause-label';
    pauseLbl.textContent = _t('aisTtsPauseBtn', 'Pause');
    pauseBtn.appendChild(pauseIcon);
    pauseBtn.appendChild(pauseLbl);

    var stopBtn = document.createElement('button');
    stopBtn.type = 'button';
    stopBtn.id = 'tts-mp-stop-btn';
    stopBtn.className = 'tts-mp-btn tts-mp-btn-stop';
    var stopIcon = document.createElement('img');
    stopIcon.className = 'tts-mp-icon';
    stopIcon.src = _iconBase + 'stop.svg';
    stopIcon.alt = '';
    var stopLbl = document.createElement('span');
    stopLbl.textContent = _t('aisTtsStopBtn', 'Stop');
    stopBtn.appendChild(stopIcon);
    stopBtn.appendChild(stopLbl);

    controls.appendChild(pauseBtn);
    controls.appendChild(stopBtn);

    var speedRow = document.createElement('div');
    speedRow.className = 'tts-mp-speed-row';
    var speedLbl = document.createElement('span');
    speedLbl.className = 'tts-mp-speed-lbl';
    speedLbl.textContent = _t('ttsMiniSpeedLabel', 'Speed');
    var slider = document.createElement('input');
    slider.type = 'range';
    slider.id = 'tts-mp-speed-slider';
    slider.className = 'tts-mp-slider';
    slider.min = '0.5';
    slider.max = '2.0';
    slider.step = '0.05';
    slider.value = '1.0';
    var rateVal = document.createElement('span');
    rateVal.id = 'tts-mp-rate-val';
    rateVal.className = 'tts-mp-rate-val';
    rateVal.textContent = '1.00x';
    speedRow.appendChild(speedLbl);
    speedRow.appendChild(slider);
    speedRow.appendChild(rateVal);

    el.appendChild(head);
    el.appendChild(controls);
    el.appendChild(speedRow);
    document.body.appendChild(el);
    _rootEl = el;

    pauseBtn.addEventListener('click', function () {
      if (!global.TtsService) return;
      var st = global.TtsService.getState();
      if (st === 'paused') {
        global.TtsService.resume();
      } else if (st === 'speaking') {
        global.TtsService.pause();
      }
    });

    stopBtn.addEventListener('click', function () {
      stopAndHide();
    });

    closeBtn.addEventListener('click', function () {
      stopAndHide();
    });

    slider.addEventListener('input', function () {
      var val = Number(slider.value);
      rateVal.textContent = val.toFixed(2) + 'x';
      if (global.TtsService && typeof global.TtsService.setRate === 'function') {
        global.TtsService.setRate(val, { persist: false });
      }
    });

    slider.addEventListener('change', function () {
      var val = Number(slider.value);
      if (global.TtsService && typeof global.TtsService.setConfig === 'function') {
        global.TtsService.setConfig({ rate: val });
      }
    });

    return el;
  }

  function _syncState(ttsState) {
    var active = (ttsState === 'synthesizing' || ttsState === 'speaking' || ttsState === 'paused');
    if (!active) {
      if (_isOpen) hide();
      return;
    }

    if (!_isOpen || !_rootEl) {
      show();
    }

    var statusEl = document.getElementById('tts-mp-status');
    var pauseBtn = document.getElementById('tts-mp-pause-btn');
    var pauseIcon = document.getElementById('tts-mp-pause-icon');
    var pauseLbl = document.getElementById('tts-mp-pause-label');

    if (statusEl) {
      if (ttsState === 'synthesizing') {
        statusEl.textContent = _t('viewerSynthesizing', 'Preparing...');
      } else if (ttsState === 'paused') {
        statusEl.textContent = _t('ttsMiniPaused', 'Paused');
      } else {
        statusEl.textContent = _t('ttsMiniReading', 'Reading...');
      }
    }

    if (pauseBtn) {
      pauseBtn.disabled = (ttsState === 'synthesizing');
    }
    if (pauseIcon) {
      pauseIcon.src = _iconBase + (ttsState === 'paused' ? 'play.svg' : 'pause.svg');
    }
    if (pauseLbl) {
      pauseLbl.textContent = ttsState === 'paused'
        ? _t('aisTtsResumeBtn', 'Resume')
        : _t('aisTtsPauseBtn', 'Pause');
    }
  }

  function _syncRate(rate) {
    if (!_rootEl) return;
    var num = Number(rate);
    if (!isFinite(num) || num <= 0) num = 1.0;
    var clamped = Math.max(0.5, Math.min(2.0, num));
    var slider = document.getElementById('tts-mp-speed-slider');
    var rateVal = document.getElementById('tts-mp-rate-val');
    if (slider) slider.value = String(clamped);
    if (rateVal) rateVal.textContent = clamped.toFixed(2) + 'x';
  }

  function show() {
    var el = _ensureStylesAndDom();
    _isOpen = true;
    el.classList.add('is-open');
    if (global.TtsService) {
      if (typeof global.TtsService.getConfig === 'function') {
        global.TtsService.getConfig(false).then(function (cfg) {
          if (cfg && typeof cfg.rate === 'number') _syncRate(cfg.rate);
        }).catch(function () {});
      } else if (typeof global.TtsService.getRate === 'function') {
        _syncRate(global.TtsService.getRate());
      }
      _syncState(global.TtsService.getState());
    }
  }

  function hide() {
    _isOpen = false;
    if (_rootEl) _rootEl.classList.remove('is-open');
  }

  function stopAndHide() {
    if (global.TtsService && typeof global.TtsService.stop === 'function') {
      global.TtsService.stop();
    }
    hide();
  }

  function speak(text, options) {
    var clean = String(text || '').trim();
    if (!clean || !global.TtsService) return Promise.resolve({ ok: false, error: 'Empty text' });
    _bindListeners();
    show();
    _syncState('synthesizing');
    return global.TtsService.speak(clean, options).then(function (res) {
      if (res && !res.ok && !res.aborted && res.error) {
        if (typeof global.showToast === 'function') {
          global.showToast(res.error, true);
        }
        hide();
      }
      return res;
    });
  }

  function _bindListeners() {
    if (_initialized) return;
    _initialized = true;

    if (global.TtsService) {
      if (typeof global.TtsService.onStateChange === 'function') {
        _unsubscribeState = global.TtsService.onStateChange(_syncState);
      }
      if (typeof global.TtsService.onRateChange === 'function') {
        _unsubscribeRate = global.TtsService.onRateChange(_syncRate);
      }
    }

    if (global.electronApi && typeof global.electronApi.onTtsSpeakSelection === 'function') {
      _unsubscribeIpc = global.electronApi.onTtsSpeakSelection(function (payload) {
        var txt = payload && typeof payload.text === 'string' ? payload.text.trim() : '';
        if (!txt) return;
        speak(txt);
      });
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', _bindListeners);
    } else {
      _bindListeners();
    }
  }

  global.TtsMiniPlayer = {
    show: show,
    hide: hide,
    stop: stopAndHide,
    speak: speak,
    isOpen: function () { return _isOpen; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
