/**
 * js/shared/ai-warning-banner.js
 * Reusable Light Neobrutalist AI Hallucination & Parameter-Threshold Warning Banner.
 * Evaluates the active SLM model's parameter count against the current task's
 * minimum recommended parameters and updates in-place (smooth-dom-sync).
 */
(function (global) {
  'use strict';

  var TASK_PROFILES = {
    'popover-brief': { minParamsB: 0.5, recommendedParamsB: 1.0 },
    'quick-vocab': { minParamsB: 0.5, recommendedParamsB: 1.0 },
    'popover-long': { minParamsB: 1.0, recommendedParamsB: 1.7 },
    'ai-studio': { minParamsB: 1.0, recommendedParamsB: 1.7 },
    'structured-generator': { minParamsB: 1.5, recommendedParamsB: 3.0 },
    'ai-report': { minParamsB: 1.5, recommendedParamsB: 3.0 },
    'mdb-autofill': { minParamsB: 1.5, recommendedParamsB: 3.0 },
    'lt-ai-studio': { minParamsB: 1.5, recommendedParamsB: 3.0 }
  };

  function _t(key, fallback, vars) {
    var text = fallback || key;
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) text = val;
    } else if (typeof global.t === 'function') {
      var val2 = global.t(key);
      if (val2 && val2 !== key) text = val2;
    }
    if (vars && typeof vars === 'object') {
      Object.keys(vars).forEach(function (k) {
        text = text.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      });
    }
    return text;
  }

  function _resolveIcon(name) {
    var path = (typeof location !== 'undefined' && location.pathname) ? location.pathname : '';
    var prefix = /\/pages\//i.test(path) ? '../assets/icons/' : 'assets/icons/';
    return prefix + name;
  }

  function _formatParams(paramsB) {
    if (typeof paramsB !== 'number' || isNaN(paramsB)) return '?';
    if (paramsB < 1) {
      return Math.round(paramsB * 1000) + 'M';
    }
    return (Math.round(paramsB * 10) / 10) + 'B';
  }

  function _ensureStyles() {
    if (typeof document === 'undefined' || document.getElementById('cmt-ai-warn-styles')) return;
    var style = document.createElement('style');
    style.id = 'cmt-ai-warn-styles';
    style.textContent = [
      '.cmt-ai-warn-banner {',
      '  display: flex; align-items: center; justify-content: space-between; gap: 10px;',
      '  padding: 8px 11px; border: 2px solid #333333; border-radius: 8px;',
      '  box-shadow: 2px 2px 0 #555555; font-family: "Lexend", "Segoe UI", sans-serif;',
      '  font-size: 0.76rem; line-height: 1.35; color: #1e1e1e; background: #f5f5f0;',
      '  margin-bottom: 8px; box-sizing: border-box;',
      '}',
      '.cmt-ai-warn-banner.is-compact {',
      '  padding: 6px 9px; border-width: 1.5px; border-radius: 6px;',
      '  box-shadow: 1.5px 1.5px 0 #555555; font-size: 0.71rem; margin-bottom: 6px;',
      '}',
      '.cmt-ai-warn-banner.level-underpowered {',
      '  background: #fdf3d7; border-color: #333333;',
      '}',
      '.cmt-ai-warn-banner.level-no-model {',
      '  background: #fdecec; border-color: #333333;',
      '}',
      '.cmt-ai-warn-banner.level-unknown {',
      '  background: #f5f5f0; border-color: #333333;',
      '}',
      '.cmt-ai-warn-banner.level-ok {',
      '  background: #fafaf7; border-color: #555555; box-shadow: 1.5px 1.5px 0 #888888;',
      '}',
      '.cmt-ai-warn-left {',
      '  display: flex; align-items: flex-start; gap: 8px; flex: 1; min-width: 0;',
      '}',
      '.cmt-ai-warn-icon {',
      '  width: 16px; height: 16px; flex-shrink: 0; margin-top: 1px;',
      '}',
      '.cmt-ai-warn-banner.is-compact .cmt-ai-warn-icon {',
      '  width: 14px; height: 14px;',
      '}',
      '.cmt-ai-warn-text {',
      '  font-weight: 600; color: #1e1e1e; word-break: break-word;',
      '}',
      '.cmt-ai-warn-switch-btn {',
      '  flex-shrink: 0; padding: 4px 9px; background: #e2c96e; color: #1e1e1e;',
      '  border: 1.5px solid #333333; border-radius: 5px; box-shadow: 1.5px 1.5px 0 #555555;',
      '  font-family: inherit; font-size: 0.71rem; font-weight: 800; cursor: pointer;',
      '  white-space: nowrap; transition: transform 0.12s ease, box-shadow 0.12s ease;',
      '}',
      '.cmt-ai-warn-switch-btn:hover {',
      '  transform: translate(-1px, -1px); box-shadow: 2.5px 2.5px 0 #555555;',
      '}',
      '.cmt-ai-warn-switch-btn:active {',
      '  transform: translate(1px, 1px); box-shadow: 1px 1px 0 #555555;',
      '}'
    ].join('\n');
    document.head.appendChild(style);
  }

  function resolveTaskProfile(options) {
    var opts = options || {};
    var taskId = opts.taskId || 'ai-studio';
    var base = TASK_PROFILES[taskId] || { minParamsB: 1.0, recommendedParamsB: 1.7 };
    return {
      taskId: taskId,
      minParamsB: typeof opts.minParamsB === 'number' ? opts.minParamsB : base.minParamsB,
      recommendedParamsB: typeof opts.recommendedParamsB === 'number' ? opts.recommendedParamsB : base.recommendedParamsB
    };
  }

  function evaluateModelForTask(options) {
    var profile = resolveTaskProfile(options);
    var slm = global.SlmService;
    var activeId = (slm && typeof slm.getActiveModel === 'function') ? slm.getActiveModel() : '';
    var info = (slm && typeof slm.getModelInfo === 'function' && activeId) ? slm.getModelInfo(activeId) : null;

    if (!activeId || !info) {
      return {
        level: 'no-model',
        activeModelId: '',
        activeModelName: '',
        activeParamsB: null,
        minParamsB: profile.minParamsB,
        recommendedParamsB: profile.recommendedParamsB,
        taskId: profile.taskId
      };
    }

    var paramsB = typeof info.paramsB === 'number' ? info.paramsB : null;
    var level = 'unknown';
    if (paramsB !== null) {
      level = paramsB < profile.minParamsB ? 'underpowered' : 'ok';
    }

    return {
      level: level,
      activeModelId: info.id,
      activeModelName: info.name || info.id,
      activeParamsB: paramsB,
      minParamsB: profile.minParamsB,
      recommendedParamsB: profile.recommendedParamsB,
      taskId: profile.taskId
    };
  }

  function mount(containerEl, initialOptions) {
    if (!containerEl) {
      return { update: function () {}, destroy: function () {} };
    }
    _ensureStyles();

    var currentOptions = Object.assign({}, initialOptions || {});
    var bannerEl = containerEl.querySelector('.cmt-ai-warn-banner');
    var iconEl, textEl, switchBtn;

    if (!bannerEl) {
      bannerEl = document.createElement('div');
      bannerEl.className = 'cmt-ai-warn-banner';

      var leftEl = document.createElement('div');
      leftEl.className = 'cmt-ai-warn-left';

      iconEl = document.createElement('img');
      iconEl.className = 'cmt-ai-warn-icon';
      iconEl.alt = '';

      textEl = document.createElement('span');
      textEl.className = 'cmt-ai-warn-text';

      leftEl.appendChild(iconEl);
      leftEl.appendChild(textEl);

      switchBtn = document.createElement('button');
      switchBtn.type = 'button';
      switchBtn.className = 'cmt-ai-warn-switch-btn';

      bannerEl.appendChild(leftEl);
      bannerEl.appendChild(switchBtn);
      containerEl.appendChild(bannerEl);
    } else {
      iconEl = bannerEl.querySelector('.cmt-ai-warn-icon');
      textEl = bannerEl.querySelector('.cmt-ai-warn-text');
      switchBtn = bannerEl.querySelector('.cmt-ai-warn-switch-btn');
    }

    function paint() {
      var res = evaluateModelForTask(currentOptions);
      var compactCls = currentOptions.compact ? ' is-compact' : '';
      var nextClass = 'cmt-ai-warn-banner level-' + res.level + compactCls;
      if (bannerEl.className !== nextClass) bannerEl.className = nextClass;

      var minStr = _formatParams(res.minParamsB);
      var recStr = _formatParams(res.recommendedParamsB);
      var activeStr = _formatParams(res.activeParamsB);

      if (res.level === 'underpowered') {
        iconEl.src = _resolveIcon('warning.svg');
        textEl.textContent = _t(
          'aiWarnUnderpoweredBody',
          'Active model ({model}, {activeParams}) is below the {minParams} minimum for this task and may hallucinate or produce inaccurate output. Review results carefully or switch to {recommendedParams}+.',
          {
            model: res.activeModelName,
            activeParams: activeStr,
            minParams: minStr,
            recommendedParams: recStr
          }
        );
        switchBtn.textContent = _t('aiWarnSwitchModelBtn', 'Switch Model');
        switchBtn.style.display = '';
      } else if (res.level === 'no-model') {
        iconEl.src = _resolveIcon('warning.svg');
        textEl.textContent = _t(
          'aiWarnNoModelBody',
          'No local AI model is active. Select a model with at least {minParams} parameters for reliable results.',
          { minParams: minStr }
        );
        switchBtn.textContent = _t('aiWarnSwitchModelBtn', 'Switch Model');
        switchBtn.style.display = '';
      } else if (res.level === 'unknown') {
        iconEl.src = _resolveIcon('info.svg');
        textEl.textContent = _t(
          'aiWarnUnknownSizeBody',
          'Model parameter count is unknown. For this task, {minParams}+ parameters are recommended to minimize hallucinations — always verify generated output.',
          { minParams: minStr }
        );
        switchBtn.textContent = _t('aiWarnSwitchModelBtn', 'Switch Model');
        switchBtn.style.display = '';
      } else {
        iconEl.src = _resolveIcon('info.svg');
        textEl.textContent = _t(
          'aiWarnHallucinationNote',
          'Local AI ({activeParams}) can still hallucinate or make mistakes — always review generated content before using it.',
          { activeParams: activeStr, model: res.activeModelName }
        );
        switchBtn.style.display = 'none';
      }
    }

    switchBtn.onclick = function () {
      var res = evaluateModelForTask(currentOptions);
      var modalOpts = {
        recommendedMinParamsB: res.minParamsB,
        onSelected: function () {
          paint();
          if (typeof currentOptions.onModelChanged === 'function') {
            currentOptions.onModelChanged();
          }
        }
      };
      if (typeof global.openSlmModelManager === 'function') {
        global.openSlmModelManager(modalOpts);
      } else if (global.SlmModelModal && typeof global.SlmModelModal.open === 'function') {
        global.SlmModelModal.open(modalOpts);
      }
    };

    paint();

    if (global.SlmService && typeof global.SlmService.listAvailableModels === 'function') {
      global.SlmService.listAvailableModels().then(function () {
        paint();
      }).catch(function () {});
    }

    var unsub = null;
    if (global.SlmService && typeof global.SlmService.onStatusChange === 'function') {
      unsub = global.SlmService.onStatusChange(function () {
        paint();
      });
    }

    return {
      update: function (nextOpts) {
        if (nextOpts && typeof nextOpts === 'object') {
          Object.assign(currentOptions, nextOpts);
        }
        paint();
      },
      destroy: function () {
        if (typeof unsub === 'function') unsub();
        unsub = null;
        if (bannerEl && bannerEl.parentNode) {
          bannerEl.parentNode.removeChild(bannerEl);
        }
      }
    };
  }

  global.AiWarningBanner = {
    TASK_PROFILES: TASK_PROFILES,
    evaluateModelForTask: evaluateModelForTask,
    mount: mount
  };
})(typeof window !== 'undefined' ? window : this);
