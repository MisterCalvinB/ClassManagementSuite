/* Shared 450ms debounced modal autosave + Revert controller.
 * Exposes window.ModalAutosave.
 * Zero dependencies, Light Neobrutalist compatible, in-place DOM updates only.
 */
(function (root) {
  'use strict';

  var DEFAULT_DEBOUNCE_MS = 450;

  function _translate(key, fallback) {
    if (typeof root.t === 'function') {
      var val = root.t(key);
      if (val && val !== key) return val;
    }
    return fallback;
  }

  function _cloneValue(val) {
    if (val === undefined || val === null) return val;
    if (typeof val !== 'object') return val;
    try {
      return JSON.parse(JSON.stringify(val));
    } catch (_) {
      return val;
    }
  }

  function _serializeSnapshot(snap) {
    if (snap === undefined) return '';
    if (typeof snap === 'string') return snap;
    try {
      return JSON.stringify(snap);
    } catch (_) {
      return String(snap);
    }
  }

  function _defaultIsActive(modalEl) {
    if (!modalEl) return false;
    if (modalEl.hidden) return false;
    if (modalEl.classList.contains('active') || modalEl.classList.contains('open') || modalEl.classList.contains('is-open')) {
      return true;
    }
    if (modalEl.classList.contains('hidden') || modalEl.classList.contains('is-hidden')) {
      return false;
    }
    var style = root.getComputedStyle ? root.getComputedStyle(modalEl) : null;
    if (style && (style.display === 'none' || style.visibility === 'hidden')) {
      return false;
    }
    return modalEl.style.display !== 'none';
  }

  function _ensurePillParts(pill, iconPrefix) {
    if (!pill) return { icon: null, label: null };
    var icon = pill.querySelector('img');
    var label = pill.querySelector('span');
    if (!icon && !label) {
      icon = document.createElement('img');
      icon.src = iconPrefix + 'check.svg';
      icon.className = 'btn-icon';
      icon.alt = '';
      icon.style.width = '11px';
      icon.style.height = '11px';
      label = document.createElement('span');
      pill.appendChild(icon);
      pill.appendChild(label);
    }
    return { icon: icon, label: label };
  }

  function _setPillState(pill, state, iconPrefix) {
    if (!pill) return;
    pill.classList.remove('is-saved', 'is-saving', 'is-error', 'is-reverted', 'is-incomplete');
    var parts = _ensurePillParts(pill, iconPrefix);
    var iconName = 'check.svg';
    var text = _translate('modalAutosaveSaved', 'Saved');

    if (state === 'saving') {
      pill.classList.add('is-saving');
      iconName = 'refresh.svg';
      text = _translate('modalAutosaveSaving', 'Saving...');
    } else if (state === 'error') {
      pill.classList.add('is-error');
      iconName = 'warning.svg';
      text = _translate('modalAutosaveError', 'Save failed');
    } else if (state === 'reverted') {
      pill.classList.add('is-reverted');
      iconName = 'undo.svg';
      text = _translate('modalAutosaveReverted', 'Reverted');
    } else if (state === 'incomplete') {
      pill.classList.add('is-incomplete');
      iconName = 'warning.svg';
      text = _translate('modalAutosaveIncomplete', 'Complete required fields');
    } else {
      pill.classList.add('is-saved');
      iconName = 'check.svg';
      text = _translate('modalAutosaveSaved', 'Saved');
    }

    if (parts.icon) {
      var targetSrc = iconPrefix + iconName;
      if (parts.icon.getAttribute('src') !== targetSrc) {
        parts.icon.setAttribute('src', targetSrc);
      }
    }
    if (parts.label && parts.label.textContent !== text) {
      parts.label.textContent = text;
    }
  }

  /**
   * Create a debounced autosave + revert controller for an edit/creation modal.
   *
   * @param {Object} opts
   * @param {HTMLElement|string} opts.modalEl - Root modal element or element ID.
   * @param {HTMLElement|string} [opts.statusEl] - Status pill element or ID.
   * @param {HTMLElement|string} [opts.revertBtn] - Revert button element or ID.
   * @param {number} [opts.debounceMs=450] - Debounce delay in ms.
   * @param {string} [opts.iconPrefix='../assets/icons/'] - Relative path to icon dir.
   * @param {boolean} [opts.autoBindEvents=true] - Attach delegated input/change listeners on modalEl.
   * @param {string} [opts.ignoreSelector='[data-autosave-ignore]'] - Inputs to ignore.
   * @param {Function} [opts.isActive] - Return true when modal is open/active.
   * @param {Function} [opts.getSnapshot] - Return serializable snapshot of modal state.
   * @param {Function} [opts.restoreSnapshot] - Restore UI/model state from snapshot.
   * @param {Function} [opts.validateFn] - Optional validator (e.g. for creation modals).
   * @param {Function} opts.saveFn - Async or sync save function; return false or throw to signal error.
   * @param {Function} [opts.onDiscardCreated] - Called when reverting a newly lazy-created draft.
   * @param {Function} [opts.onStateChange] - Optional callback (state, ctx).
   */
  function create(opts) {
    opts = opts || {};
    var debounceMs = typeof opts.debounceMs === 'number' ? opts.debounceMs : DEFAULT_DEBOUNCE_MS;
    var iconPrefix = typeof opts.iconPrefix === 'string' ? opts.iconPrefix : '../assets/icons/';
    var ignoreSelector = opts.ignoreSelector || '[data-autosave-ignore]';

    var _timer = null;
    var _hydrating = false;
    var _dirty = false;
    var _hasChangesFromBaseline = false;
    var _isCreateMode = false;
    var _hasCreatedRecord = false;
    var _baseline = undefined;
    var _baselineKey = '';
    var _inFlightPromise = null;
    var _attached = false;
    var _status = 'saved';
    var _sessionMeta = {};

    function _resolveEl(ref) {
      if (!ref) return null;
      if (typeof ref === 'string') return document.getElementById(ref);
      return ref;
    }

    function _getModalEl() { return _resolveEl(opts.modalEl); }
    function _getStatusEl() { return _resolveEl(opts.statusEl); }
    function _getRevertBtn() { return _resolveEl(opts.revertBtn); }

    function _isActive() {
      if (typeof opts.isActive === 'function') return !!opts.isActive();
      return _defaultIsActive(_getModalEl());
    }

    function _updateRevertBtn() {
      var btn = _getRevertBtn();
      if (!btn) return;
      var canRevert = _hasChangesFromBaseline || _dirty || (_isCreateMode && _hasCreatedRecord);
      btn.disabled = !canRevert;
    }

    function setStatus(state) {
      _status = state;
      _setPillState(_getStatusEl(), state, iconPrefix);
      if (typeof opts.onStateChange === 'function') {
        try {
          opts.onStateChange(state, {
            dirty: _dirty,
            hasChanges: _hasChangesFromBaseline,
            isCreate: _isCreateMode,
            hasCreated: _hasCreatedRecord
          });
        } catch (_) {}
      }
    }

    function _checkDirtyAgainstBaseline() {
      if (typeof opts.getSnapshot !== 'function') return _hasChangesFromBaseline;
      try {
        return _serializeSnapshot(opts.getSnapshot()) !== _baselineKey;
      } catch (_) {
        return _hasChangesFromBaseline;
      }
    }

    function _clearTimer() {
      if (_timer) {
        clearTimeout(_timer);
        _timer = null;
      }
    }

    function setHydrating(flag) {
      _hydrating = !!flag;
    }

    function captureBaseline(explicitSnap) {
      if (explicitSnap !== undefined) {
        _baseline = _cloneValue(explicitSnap);
      } else if (typeof opts.getSnapshot === 'function') {
        _baseline = _cloneValue(opts.getSnapshot());
      } else {
        _baseline = undefined;
      }
      _baselineKey = _serializeSnapshot(_baseline);
      _hasChangesFromBaseline = false;
      _dirty = false;
      _updateRevertBtn();
    }

    function beginSession(sessionOpts) {
      sessionOpts = sessionOpts || {};
      _clearTimer();
      _isCreateMode = !!sessionOpts.isCreate;
      _hasCreatedRecord = false;
      _sessionMeta = sessionOpts.meta ? _cloneValue(sessionOpts.meta) : {};
      _hydrating = true;
      try {
        if (typeof sessionOpts.hydrate === 'function') {
          sessionOpts.hydrate();
        }
        captureBaseline(sessionOpts.baseline);
      } finally {
        _hydrating = false;
      }
      if (_isCreateMode && typeof opts.validateFn === 'function' && !opts.validateFn()) {
        setStatus('incomplete');
      } else {
        setStatus('saved');
      }
      _updateRevertBtn();
    }

    async function _executeSave(reason) {
      if (!_dirty) {
        setStatus(_isCreateMode && !_hasCreatedRecord && typeof opts.validateFn === 'function' && !opts.validateFn() ? 'incomplete' : 'saved');
        return true;
      }

      if (typeof opts.validateFn === 'function' && !opts.validateFn()) {
        setStatus('incomplete');
        _updateRevertBtn();
        return false;
      }

      var wasCreate = _isCreateMode && !_hasCreatedRecord;
      _dirty = false;
      setStatus('saving');

      var savePromise = (async function () {
        try {
          var result = await opts.saveFn({
            reason: reason || 'autosave',
            isInitialCreate: wasCreate,
            isCreate: _isCreateMode,
            hasCreated: _hasCreatedRecord,
            meta: _sessionMeta
          });
          if (result === false) {
            _dirty = true;
            setStatus('error');
            _updateRevertBtn();
            return false;
          }
          if (wasCreate) {
            _hasCreatedRecord = true;
          }
          if (!_dirty) {
            setStatus('saved');
          }
          _updateRevertBtn();
          return true;
        } catch (err) {
          console.error('[ModalAutosave] save error:', err);
          _dirty = true;
          setStatus('error');
          _updateRevertBtn();
          return false;
        }
      })();

      _inFlightPromise = savePromise;
      var ok = await savePromise;
      if (_inFlightPromise === savePromise) {
        _inFlightPromise = null;
      }
      return ok;
    }

    function schedule(reason) {
      if (_hydrating) return;
      if (!_isActive()) return;

      _hasChangesFromBaseline = true;
      _dirty = true;

      if (typeof opts.validateFn === 'function' && !opts.validateFn()) {
        _clearTimer();
        setStatus('incomplete');
        _updateRevertBtn();
        return;
      }

      setStatus('saving');
      _updateRevertBtn();
      _clearTimer();
      _timer = setTimeout(function () {
        _timer = null;
        if (_dirty) {
          _executeSave(reason || 'debounce');
        }
      }, debounceMs);
    }

    async function flush(reason) {
      _clearTimer();
      if (_inFlightPromise) {
        try { await _inFlightPromise; } catch (_) {}
      }
      if (_dirty) {
        if (typeof opts.validateFn === 'function' && !opts.validateFn()) {
          setStatus('incomplete');
          return false;
        }
        return await _executeSave(reason || 'flush');
      }
      return true;
    }

    async function revert() {
      _clearTimer();
      if (_inFlightPromise) {
        try { await _inFlightPromise; } catch (_) {}
      }

      // Creation mode: if a lazy draft record was already created, discard it
      if (_isCreateMode && _hasCreatedRecord && typeof opts.onDiscardCreated === 'function') {
        _hydrating = true;
        try {
          await opts.onDiscardCreated({ meta: _sessionMeta });
        } finally {
          _hydrating = false;
        }
        _hasCreatedRecord = false;
        _dirty = false;
        _hasChangesFromBaseline = false;
        _updateRevertBtn();
        setStatus('reverted');
        return true;
      }

      _hydrating = true;
      try {
        if (typeof opts.restoreSnapshot === 'function') {
          await opts.restoreSnapshot(_cloneValue(_baseline), {
            meta: _sessionMeta,
            isCreate: _isCreateMode
          });
        }
      } finally {
        _hydrating = false;
      }

      _dirty = false;
      _hasChangesFromBaseline = false;
      _updateRevertBtn();

      // Persist reverted state back so disk/store stays in sync with UI
      if (!_isCreateMode && typeof opts.saveFn === 'function') {
        try {
          var res = await opts.saveFn({
            reason: 'revert',
            isRevert: true,
            isInitialCreate: false,
            isCreate: false,
            meta: _sessionMeta
          });
          if (res === false) {
            setStatus('error');
            return false;
          }
        } catch (err) {
          console.error('[ModalAutosave] revert save error:', err);
          setStatus('error');
          return false;
        }
      }

      setStatus(_isCreateMode && typeof opts.validateFn === 'function' && !opts.validateFn() ? 'incomplete' : 'reverted');
      return true;
    }

    function _shouldIgnoreTarget(target) {
      if (!target || !target.closest) return true;
      if (target.closest(ignoreSelector)) return true;
      var tag = target.tagName;
      return tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT' && !target.isContentEditable;
    }

    function _onFieldEvent(e) {
      if (_hydrating) return;
      if (_shouldIgnoreTarget(e.target)) return;
      schedule(e.type);
    }

    function _onRevertClick(e) {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      revert();
    }

    function attach() {
      if (_attached) return;
      var modal = _getModalEl();
      if (modal && opts.autoBindEvents !== false) {
        modal.addEventListener('input', _onFieldEvent, true);
        modal.addEventListener('change', _onFieldEvent, true);
      }
      var btn = _getRevertBtn();
      if (btn) {
        btn.addEventListener('click', _onRevertClick);
      }
      _attached = true;
      _updateRevertBtn();
    }

    function detach() {
      if (!_attached) return;
      _clearTimer();
      var modal = _getModalEl();
      if (modal && opts.autoBindEvents !== false) {
        modal.removeEventListener('input', _onFieldEvent, true);
        modal.removeEventListener('change', _onFieldEvent, true);
      }
      var btn = _getRevertBtn();
      if (btn) {
        btn.removeEventListener('click', _onRevertClick);
      }
      _attached = false;
    }

    function destroy() {
      _clearTimer();
      detach();
    }

    function isDirty() {
      return _dirty || _checkDirtyAgainstBaseline();
    }

    function getStatus() {
      return _status;
    }

    if (opts.autoAttach !== false) {
      attach();
    }

    return {
      attach: attach,
      detach: detach,
      beginSession: beginSession,
      captureBaseline: captureBaseline,
      setHydrating: setHydrating,
      schedule: schedule,
      flush: flush,
      revert: revert,
      setStatus: setStatus,
      isDirty: isDirty,
      getStatus: getStatus,
      destroy: destroy
    };
  }

  root.ModalAutosave = {
    DEFAULT_DEBOUNCE_MS: DEFAULT_DEBOUNCE_MS,
    create: create,
    setPillState: _setPillState
  };
})(typeof window !== 'undefined' ? window : globalThis);
