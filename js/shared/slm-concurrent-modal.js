/**
 * js/shared/slm-concurrent-modal.js
 * Light Neobrutalist confirmation popover displayed when starting a second
 * local LLM while another model is already loaded, loading, or generating.
 */
(function (global) {
  'use strict';

  var SESSION_ALLOW_KEY = 'cmt-slm-allow-concurrent-session';
  var CSS_ID = 'slm-concurrent-modal-css';
  var activePromise = null;
  var cachedSessionChoice = ''; // '' | 'concurrent' | 'replace'

  function _t(key, fallback, vars) {
    var out = fallback || key;
    try {
      if (global.i18n && typeof global.i18n.t === 'function') {
        var val = global.i18n.t(key);
        if (val && val !== key) out = val;
      }
    } catch (_) {}
    if (vars && typeof vars === 'object') {
      Object.keys(vars).forEach(function (k) {
        out = out.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      });
    }
    return out;
  }

  function _assetPrefix() {
    try {
      var p = global.location && global.location.pathname ? global.location.pathname : '';
      if (p.indexOf('/pages/') !== -1 || p.indexOf('\\pages\\') !== -1) {
        return '../';
      }
    } catch (_) {}
    return '';
  }

  function _ensureCssLoaded() {
    if (typeof document === 'undefined' || !document.head) return;
    if (document.getElementById(CSS_ID)) return;
    var link = document.createElement('link');
    link.id = CSS_ID;
    link.rel = 'stylesheet';
    link.href = _assetPrefix() + 'css/slm-concurrent-modal.css';
    document.head.appendChild(link);
  }

  function _normalizeSessionChoice(val) {
    if (val === true || val === '1' || val === 'concurrent') return 'concurrent';
    if (val === 'replace') return 'replace';
    if (val === 'use-active') return 'use-active';
    return '';
  }

  function _pickPreferredActiveModel(runningModels) {
    if (!Array.isArray(runningModels) || !runningModels.length) return null;
    for (var i = 0; i < runningModels.length; i++) {
      if (runningModels[i] && runningModels[i].isReady && runningModels[i].modelId) {
        return runningModels[i];
      }
    }
    return runningModels[0] || null;
  }

  function _getSessionChoice() {
    if (cachedSessionChoice) return cachedSessionChoice;
    try {
      return _normalizeSessionChoice(sessionStorage.getItem(SESSION_ALLOW_KEY));
    } catch (_) {
      return '';
    }
  }

  function _isSessionAllowed() {
    return _getSessionChoice() === 'concurrent';
  }

  function _setSessionChoice(val) {
    var normalized = _normalizeSessionChoice(val);
    cachedSessionChoice = normalized;
    try {
      if (normalized) sessionStorage.setItem(SESSION_ALLOW_KEY, normalized);
      else sessionStorage.removeItem(SESSION_ALLOW_KEY);
    } catch (_) {}
    try {
      if (global.Desktop && typeof global.Desktop.slmSetSessionConcurrentChoice === 'function') {
        var p = global.Desktop.slmSetSessionConcurrentChoice(normalized);
        if (p && typeof p.catch === 'function') p.catch(function () {});
      }
    } catch (_) {}
  }

  function _formatBackend(backend) {
    return backend === 'llama.cpp' ? 'GGUF' : 'ONNX';
  }

  function _formatStatus(entry) {
    if (!entry) return { text: _t('slmConcurrentStatusReady', 'Ready'), cls: 'slm-cc-badge-ready' };
    if (entry.activeGenerations > 0) return { text: _t('slmConcurrentStatusGenerating', 'Generating'), cls: 'slm-cc-badge-generating' };
    if (entry.isLoading) return { text: _t('slmConcurrentStatusLoading', 'Loading'), cls: 'slm-cc-badge-loading' };
    return { text: _t('slmConcurrentStatusReady', 'Ready'), cls: 'slm-cc-badge-ready' };
  }

  function _makeEl(tag, className, text) {
    var el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function confirmConcurrentModel(options) {
    options = options || {};
    var runningModels = Array.isArray(options.runningModels) ? options.runningModels : [];
    var requestedModel = options.requestedModel || {};

    if (!runningModels.length) {
      return Promise.resolve('concurrent');
    }

    var anyGenerating = runningModels.some(function (m) {
      return m && (m.activeGenerations > 0 || m.isLoading);
    });

    // Respect session opt-in shared across windows (or local sessionStorage fallback).
    var rememberedChoice = _normalizeSessionChoice(options.sessionChoice) || _getSessionChoice();
    if (rememberedChoice === 'concurrent') {
      cachedSessionChoice = 'concurrent';
      return Promise.resolve('concurrent');
    }
    if (rememberedChoice === 'replace' && !anyGenerating) {
      cachedSessionChoice = 'replace';
      return Promise.resolve('replace');
    }
    if (rememberedChoice === 'use-active') {
      cachedSessionChoice = 'use-active';
      var preferredAuto = _pickPreferredActiveModel(runningModels);
      return Promise.resolve({
        action: 'use-active',
        modelId: (preferredAuto && preferredAuto.modelId) ? preferredAuto.modelId : ''
      });
    }

    if (activePromise) {
      return activePromise;
    }

    _ensureCssLoaded();
    var prefix = _assetPrefix();

    activePromise = new Promise(function (resolve) {
      var settled = false;
      var backdrop = _makeEl('div', 'slm-cc-backdrop');
      backdrop.setAttribute('role', 'dialog');
      backdrop.setAttribute('aria-modal', 'true');

      var card = _makeEl('div', 'slm-cc-card');

      // Header
      var header = _makeEl('div', 'slm-cc-header');
      var warnIcon = document.createElement('img');
      warnIcon.className = 'slm-cc-header-icon';
      warnIcon.src = prefix + 'assets/icons/warning.svg';
      warnIcon.alt = '';
      var title = _makeEl('h3', 'slm-cc-title', _t('slmConcurrentTitle', 'Run a Second Local AI Model?'));
      var closeBtn = _makeEl('button', 'slm-cc-close');
      closeBtn.type = 'button';
      closeBtn.setAttribute('aria-label', _t('close', 'Close'));
      var closeIcon = document.createElement('img');
      closeIcon.src = prefix + 'assets/icons/close.svg';
      closeIcon.alt = '';
      closeBtn.appendChild(closeIcon);
      header.appendChild(warnIcon);
      header.appendChild(title);
      header.appendChild(closeBtn);

      // Body
      var body = _makeEl('div', 'slm-cc-body');
      var lead = _makeEl(
        'p',
        'slm-cc-lead',
        _t('slmConcurrentLead', 'Another local AI model is already active. Starting a second one will keep both running so the current process is not interrupted.')
      );
      body.appendChild(lead);

      var modelsBox = _makeEl('div', 'slm-cc-models');
      var hasMultipleRunning = runningModels.length > 1;
      for (var i = 0; i < runningModels.length; i++) {
        (function (rm) {
          var row = _makeEl('div', 'slm-cc-model-row');
          var left = _makeEl('div');
          left.appendChild(_makeEl('div', 'slm-cc-model-label', _t('slmConcurrentRunningLabel', 'Currently active')));
          left.appendChild(_makeEl('div', 'slm-cc-model-name', rm.name || rm.modelId || 'Unknown'));
          var badges = _makeEl('div', 'slm-cc-badges');
          badges.appendChild(_makeEl('span', 'slm-cc-badge slm-cc-badge-backend', _formatBackend(rm.backend)));
          var stInfo = _formatStatus(rm);
          badges.appendChild(_makeEl('span', 'slm-cc-badge ' + stInfo.cls, stInfo.text));
          if (hasMultipleRunning && rm.modelId) {
            var useRowBtn = _makeEl('button', 'slm-cc-btn-row-use', _t('slmConcurrentUseThisBtn', 'Use'));
            useRowBtn.type = 'button';
            useRowBtn.addEventListener('click', function () {
              finish('use-active', rm.modelId);
            });
            badges.appendChild(useRowBtn);
          }
          row.appendChild(left);
          row.appendChild(badges);
          modelsBox.appendChild(row);
        })(runningModels[i]);
      }

      var reqRow = _makeEl('div', 'slm-cc-model-row');
      var reqLeft = _makeEl('div');
      reqLeft.appendChild(_makeEl('div', 'slm-cc-model-label', _t('slmConcurrentRequestedLabel', 'About to start')));
      reqLeft.appendChild(_makeEl('div', 'slm-cc-model-name', requestedModel.name || requestedModel.modelId || 'Unknown'));
      var reqBadges = _makeEl('div', 'slm-cc-badges');
      reqBadges.appendChild(_makeEl('span', 'slm-cc-badge slm-cc-badge-backend', _formatBackend(requestedModel.backend)));
      reqRow.appendChild(reqLeft);
      reqRow.appendChild(reqBadges);
      modelsBox.appendChild(reqRow);
      body.appendChild(modelsBox);

      var risks = _makeEl('ul', 'slm-cc-risks');
      risks.appendChild(_makeEl('li', '', _t('slmConcurrentRiskRam', 'Higher RAM and VRAM usage: both models remain loaded in memory at the same time.')));
      risks.appendChild(_makeEl('li', '', _t('slmConcurrentRiskSpeed', 'Slower generation speed: both models share your CPU and GPU resources.')));
      risks.appendChild(_makeEl('li', '', _t('slmConcurrentRiskOom', 'On laptops with limited memory, loading two large models may cause an out-of-memory error.')));
      body.appendChild(risks);

      var rememberLabel = _makeEl('label', 'slm-cc-remember');
      var rememberCheck = document.createElement('input');
      rememberCheck.type = 'checkbox';
      rememberLabel.appendChild(rememberCheck);
      rememberLabel.appendChild(_makeEl('span', '', _t('slmConcurrentRememberSession', "Don't ask again for this session")));
      body.appendChild(rememberLabel);

      // Footer
      var footer = _makeEl('div', 'slm-cc-footer');
      var cancelBtn = _makeEl('button', 'slm-cc-btn slm-cc-btn-cancel', _t('cancel', 'Cancel'));
      cancelBtn.type = 'button';

      var preferredActive = _pickPreferredActiveModel(runningModels);
      var useActiveBtn = null;
      if (runningModels.length === 1 && preferredActive && preferredActive.modelId) {
        useActiveBtn = _makeEl('button', 'slm-cc-btn slm-cc-btn-active', _t('slmConcurrentUseActiveBtn', 'Use Active Model'));
        useActiveBtn.type = 'button';
      }

      var replaceBtn = null;
      if (!anyGenerating) {
        replaceBtn = _makeEl('button', 'slm-cc-btn slm-cc-btn-replace', _t('slmConcurrentReplaceBtn', 'Unload Other & Switch'));
        replaceBtn.type = 'button';
      }

      var confirmBtn = _makeEl('button', 'slm-cc-btn slm-cc-btn-primary', _t('slmConcurrentRunBothBtn', 'Run Both Models'));
      confirmBtn.type = 'button';

      footer.appendChild(cancelBtn);
      if (useActiveBtn) footer.appendChild(useActiveBtn);
      if (replaceBtn) footer.appendChild(replaceBtn);
      footer.appendChild(confirmBtn);

      card.appendChild(header);
      card.appendChild(body);
      card.appendChild(footer);
      backdrop.appendChild(card);
      document.body.appendChild(backdrop);

      function finish(choice, selectedModelId) {
        if (settled) return;
        settled = true;
        if (rememberCheck.checked && (choice === 'concurrent' || choice === 'replace' || choice === 'use-active')) {
          _setSessionChoice(choice);
        }
        document.removeEventListener('keydown', onKeyDown);
        backdrop.classList.remove('is-open');
        setTimeout(function () {
          if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
        }, 160);
        activePromise = null;
        if (choice === 'use-active') {
          resolve({ action: 'use-active', modelId: selectedModelId || '' });
          return;
        }
        resolve(choice);
      }

      function onKeyDown(e) {
        if (e.key === 'Escape') {
          e.preventDefault();
          finish('cancel');
        }
      }

      closeBtn.addEventListener('click', function () { finish('cancel'); });
      cancelBtn.addEventListener('click', function () { finish('cancel'); });
      if (useActiveBtn) {
        useActiveBtn.addEventListener('click', function () {
          finish('use-active', preferredActive.modelId);
        });
      }
      if (replaceBtn) {
        replaceBtn.addEventListener('click', function () { finish('replace'); });
      }
      confirmBtn.addEventListener('click', function () { finish('concurrent'); });
      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) finish('cancel');
      });
      document.addEventListener('keydown', onKeyDown);

      requestAnimationFrame(function () {
        backdrop.classList.add('is-open');
        try { confirmBtn.focus(); } catch (_) {}
      });
    });

    return activePromise;
  }

  global.SlmConcurrentModal = {
    confirm: confirmConcurrentModel,
    isSessionAllowed: _isSessionAllowed,
    getSessionChoice: _getSessionChoice,
    resetSessionAllow: function () { _setSessionChoice(''); }
  };
})(typeof window !== 'undefined' ? window : this);
