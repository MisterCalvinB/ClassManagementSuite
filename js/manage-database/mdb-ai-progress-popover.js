/**
 * js/manage-database/mdb-ai-progress-popover.js
 * Persistent AI Autofill Progress Popover controller for Manage Database.
 * Uses requestAnimationFrame throttling for streaming text updates (smooth-dom-sync).
 */
(function (global) {
  'use strict';

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    if (typeof global.t === 'function') {
      var val2 = global.t(key);
      if (val2 && val2 !== key) return val2;
    }
    return fallback !== undefined ? fallback : key;
  }

  function mdbPauseBatchAutofill() {
    if (global.MdbAi && typeof global.MdbAi.pauseBatchAutofill === 'function') {
      global.MdbAi.pauseBatchAutofill();
    }
  }

  // ═════════════════════════════════════════════════════════════════════════
  // PERSISTENT AI AUTOFILL PROGRESS POPOVER CONTROLLER
  // ═════════════════════════════════════════════════════════════════════════
  var _aiPopState = {
    timerId: null,
    autoHideId: null,
    rafId: 0,
    pendingStreamText: null,
    startTime: 0,
    onCancel: null,
    onPause: null,
    onResume: null,
    onDiscard: null,
    tokCount: 0,
    minimized: false
  };

  function _aiPopEls() {
    var root = document.getElementById('mdb-ai-progress-popover');
    if (!root) return null;
    return {
      root: root,
      title: document.getElementById('mdb-ai-pop-title'),
      timer: document.getElementById('mdb-ai-pop-timer'),
      status: document.getElementById('mdb-ai-pop-status'),
      meta: document.getElementById('mdb-ai-pop-meta'),
      bar: document.getElementById('mdb-ai-pop-bar'),
      stream: document.getElementById('mdb-ai-pop-stream'),
      tok: document.getElementById('mdb-ai-pop-tok'),
      pauseBtn: document.getElementById('mdb-ai-pop-pause-btn'),
      resumeBtn: document.getElementById('mdb-ai-pop-resume-btn'),
      cancelBtn: document.getElementById('mdb-ai-pop-cancel-btn'),
      closeBtn: document.getElementById('mdb-ai-pop-close-btn'),
      minBtn: document.getElementById('mdb-ai-pop-min-btn'),
      minIcon: document.getElementById('mdb-ai-pop-min-icon')
    };
  }

  function mdbSetAiProgressPopoverMinimized(minimized) {
    var els = _aiPopEls();
    _aiPopState.minimized = Boolean(minimized);
    if (!els) return;
    els.root.classList.toggle('is-minimized', _aiPopState.minimized);
    var label = _aiPopState.minimized
      ? _t('mdbAiPopRestore', 'Restore')
      : _t('mdbAiPopMinimize', 'Minimize');
    if (els.minBtn) {
      els.minBtn.setAttribute('title', label);
      els.minBtn.setAttribute('aria-label', label);
      els.minBtn.setAttribute('aria-expanded', _aiPopState.minimized ? 'false' : 'true');
    }
    if (els.minIcon) {
      els.minIcon.setAttribute('src', _aiPopState.minimized ? '../assets/icons/maximize.svg' : '../assets/icons/minimize.svg');
    }
  }

  function mdbToggleAiProgressPopoverMinimized() {
    mdbSetAiProgressPopoverMinimized(!_aiPopState.minimized);
  }

  function _aiPopStopTimers() {
    if (_aiPopState.timerId) {
      clearInterval(_aiPopState.timerId);
      _aiPopState.timerId = null;
    }
    if (_aiPopState.autoHideId) {
      clearTimeout(_aiPopState.autoHideId);
      _aiPopState.autoHideId = null;
    }
    if (_aiPopState.rafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(_aiPopState.rafId);
      _aiPopState.rafId = 0;
    }
  }

  function mdbOpenAiProgressPopover(opts) {
    var els = _aiPopEls();
    if (!els) return;
    opts = opts || {};
    _aiPopStopTimers();
    _aiPopState.startTime = Date.now() - Math.max(0, Number(opts.initialElapsedMs) || 0);
    _aiPopState.onCancel = typeof opts.onCancel === 'function' ? opts.onCancel : null;
    _aiPopState.onPause = typeof opts.onPause === 'function' ? opts.onPause : null;
    _aiPopState.onResume = typeof opts.onResume === 'function' ? opts.onResume : null;
    _aiPopState.onDiscard = typeof opts.onDiscard === 'function' ? opts.onDiscard : null;
    _aiPopState.tokCount = 0;
    _aiPopState.pendingStreamText = null;

    els.root.classList.remove('hidden', 'is-done', 'is-error', 'is-paused');
    els.root.classList.toggle('is-indeterminate', opts.indeterminate !== false);
    mdbSetAiProgressPopoverMinimized(false);
    if (els.title) els.title.textContent = opts.title || _t('mdbAiPopTitle', 'AI Autofill');
    if (els.status) els.status.textContent = opts.status || _t('mdbAiGenerating', 'Generating...');
    if (els.meta) els.meta.textContent = opts.meta || '';
    if (els.bar) els.bar.style.width = opts.indeterminate === false ? (Number(opts.percent || 0) + '%') : '';
    if (els.stream) els.stream.textContent = '';
    if (els.tok) els.tok.textContent = '';
    if (els.timer) els.timer.textContent = (((Date.now() - _aiPopState.startTime) / 1000)).toFixed(1) + 's';
    if (els.pauseBtn) {
      els.pauseBtn.classList.toggle('hidden', !_aiPopState.onPause);
      els.pauseBtn.disabled = false;
    }
    if (els.resumeBtn) {
      els.resumeBtn.classList.add('hidden');
      els.resumeBtn.disabled = false;
    }
    if (els.cancelBtn) {
      els.cancelBtn.style.display = _aiPopState.onCancel ? '' : 'none';
      els.cancelBtn.disabled = false;
      els.cancelBtn.textContent = opts.cancelLabel || _t('mdbBtnCancel', 'Cancel');
    }

    _aiPopState.timerId = setInterval(function () {
      var timerEl = document.getElementById('mdb-ai-pop-timer');
      if (!timerEl) return;
      var sec = (Date.now() - _aiPopState.startTime) / 1000;
      timerEl.textContent = sec.toFixed(1) + 's';
    }, 100);
  }

  function mdbUpdateAiProgressPopover(opts) {
    var els = _aiPopEls();
    if (!els) return;
    opts = opts || {};
    if (opts.status !== undefined && els.status) els.status.textContent = opts.status;
    if (opts.meta !== undefined && els.meta) els.meta.textContent = opts.meta;
    if (opts.indeterminate !== undefined) {
      els.root.classList.toggle('is-indeterminate', Boolean(opts.indeterminate));
    }
    if (opts.percent !== undefined && els.bar) {
      els.root.classList.remove('is-indeterminate');
      els.bar.style.width = Math.max(0, Math.min(100, Number(opts.percent) || 0)) + '%';
    }
    if (opts.incrementToken) {
      _aiPopState.tokCount++;
      if (els.tok) {
        var sec = Math.max(0.1, (Date.now() - _aiPopState.startTime) / 1000);
        var rate = (_aiPopState.tokCount / sec).toFixed(1);
        els.tok.textContent = _aiPopState.tokCount + ' tok (' + rate + ' tok/s)';
      }
    }
    if (opts.partialText !== undefined && els.stream) {
      _aiPopState.pendingStreamText = String(opts.partialText || '');
      if (!_aiPopState.rafId && typeof requestAnimationFrame === 'function') {
        _aiPopState.rafId = requestAnimationFrame(function () {
          _aiPopState.rafId = 0;
          var streamEl = document.getElementById('mdb-ai-pop-stream');
          if (streamEl && _aiPopState.pendingStreamText !== null) {
            streamEl.textContent = _aiPopState.pendingStreamText.slice(-400);
            streamEl.scrollTop = streamEl.scrollHeight;
          }
        });
      }
    }
  }

  function mdbFinishAiProgressPopover(opts) {
    var els = _aiPopEls();
    if (!els) return;
    opts = opts || {};
    if (_aiPopState.timerId) {
      clearInterval(_aiPopState.timerId);
      _aiPopState.timerId = null;
    }
    if (_aiPopState.rafId && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(_aiPopState.rafId);
      _aiPopState.rafId = 0;
    }
    _aiPopState.onCancel = null;
    _aiPopState.onPause = null;
    _aiPopState.onResume = null;
    _aiPopState.onDiscard = null;
    var elapsed = ((Date.now() - _aiPopState.startTime) / 1000).toFixed(1);
    if (els.timer) els.timer.textContent = elapsed + 's';
    els.root.classList.remove('is-indeterminate', 'is-paused');
    els.root.classList.toggle('is-error', Boolean(opts.isError));
    els.root.classList.toggle('is-done', !opts.isError);
    if (els.bar) els.bar.style.width = '100%';
    if (opts.status !== undefined && els.status) els.status.textContent = opts.status;
    if (opts.meta !== undefined && els.meta) els.meta.textContent = opts.meta;
    if (els.pauseBtn) els.pauseBtn.classList.add('hidden');
    if (els.resumeBtn) els.resumeBtn.classList.add('hidden');
    if (els.cancelBtn) {
      els.cancelBtn.style.display = 'none';
    }
    var hideMs = opts.autoHideMs !== undefined ? opts.autoHideMs : (opts.isError ? 0 : 2400);
    if (hideMs > 0) {
      _aiPopState.autoHideId = setTimeout(function () {
        mdbCloseAiProgressPopover();
      }, hideMs);
    }
  }

  function mdbCloseAiProgressPopover() {
    _aiPopStopTimers();
    _aiPopState.onCancel = null;
    _aiPopState.onPause = null;
    _aiPopState.onResume = null;
    _aiPopState.onDiscard = null;
    var root = document.getElementById('mdb-ai-progress-popover');
    if (root) {
      root.classList.remove('is-paused', 'is-done', 'is-error', 'is-indeterminate');
      root.classList.add('hidden');
    }
  }

  function mdbPauseAiProgressPopover() {
    var cb = _aiPopState.onPause;
    var els = _aiPopEls();
    if (els && els.status) els.status.textContent = _t('mdbAiPopPausing', 'Pausing…');
    if (els && els.pauseBtn) els.pauseBtn.disabled = true;
    if (typeof cb === 'function') {
      try { cb(); } catch (_) {}
    } else {
      mdbPauseBatchAutofill();
    }
  }

  function mdbShowPausedBatchPopover(jobState) {
    var els = _aiPopEls();
    if (!els || !jobState) return;
    _aiPopStopTimers();
    _aiPopState.onPause = null;
    _aiPopState.onCancel = null;
    _aiPopState.onResume = typeof window.resumeSavedBatchAutofill === 'function' ? window.resumeSavedBatchAutofill : null;
    _aiPopState.onDiscard = typeof window.discardSavedBatchAutofill === 'function' ? window.discardSavedBatchAutofill : null;

    var total = Array.isArray(jobState.items) ? jobState.items.length : 0;
    var done = Math.max(0, Math.min(total, Number(jobState.nextIndex) || 0));
    var pct = total > 0 ? Math.round((done / total) * 100) : 0;
    var elapsedSec = ((Number(jobState.elapsedMs) || 0) / 1000).toFixed(1);

    els.root.classList.remove('hidden', 'is-done', 'is-error', 'is-indeterminate');
    els.root.classList.add('is-paused');
    mdbSetAiProgressPopoverMinimized(false);
    if (els.title) els.title.textContent = _t('mdbAiPopBatchTitle', 'Batch AI Autofill');
    if (els.timer) els.timer.textContent = elapsedSec + 's';
    if (els.status) {
      els.status.textContent = _t('mdbAiPopPaused', 'Paused at {done} / {total} ({n} saved)')
        .replace('{done}', done)
        .replace('{total}', total)
        .replace('{n}', Number(jobState.updatedCount) || 0);
    }
    if (els.meta) {
      els.meta.textContent = (jobState.typeKey || '') + (Array.isArray(jobState.requestedFields) && jobState.requestedFields.length ? ' — ' + jobState.requestedFields.join(', ') : '');
    }
    if (els.bar) els.bar.style.width = pct + '%';
    if (els.stream) els.stream.textContent = '';
    if (els.tok) els.tok.textContent = pct + '%';
    if (els.pauseBtn) els.pauseBtn.classList.add('hidden');
    if (els.resumeBtn) {
      els.resumeBtn.classList.remove('hidden');
      els.resumeBtn.disabled = false;
    }
    if (els.cancelBtn) {
      els.cancelBtn.style.display = '';
      els.cancelBtn.disabled = false;
      els.cancelBtn.textContent = _t('mdbBtnDiscard', 'Discard');
    }
  }

  function mdbCancelAiProgressPopover() {
    var els = _aiPopEls();
    if (els && els.root && els.root.classList.contains('is-paused')) {
      var discardCb = _aiPopState.onDiscard;
      if (typeof discardCb === 'function') {
        try { discardCb(); } catch (_) {}
      } else if (typeof window.discardSavedBatchAutofill === 'function') {
        try { window.discardSavedBatchAutofill(); } catch (_) {}
      } else {
        mdbCloseAiProgressPopover();
      }
      return;
    }
    var cb = _aiPopState.onCancel;
    if (els && els.status) els.status.textContent = _t('mdbAiPopCancelling', 'Cancelling...');
    if (els && els.cancelBtn) els.cancelBtn.disabled = true;
    if (els && els.pauseBtn) els.pauseBtn.disabled = true;
    if (typeof cb === 'function') {
      try { cb(); } catch (_) {}
    } else if (window.SlmService && typeof window.SlmService.abort === 'function') {
      try { window.SlmService.abort(); } catch (_) {}
    }
  }

  global.MdbAiProgressPopover = {
    open: mdbOpenAiProgressPopover,
    update: mdbUpdateAiProgressPopover,
    finish: mdbFinishAiProgressPopover,
    close: mdbCloseAiProgressPopover,
    pause: mdbPauseAiProgressPopover,
    showPaused: mdbShowPausedBatchPopover,
    cancel: mdbCancelAiProgressPopover,
    setMinimized: mdbSetAiProgressPopoverMinimized,
    toggleMinimized: mdbToggleAiProgressPopoverMinimized,
    isMinimized: function () { return Boolean(_aiPopState.minimized); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
