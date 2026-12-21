/**
 * js/shared/tts-model-modal.js
 * Light Neobrutalist Modal for managing Offline Piper TTS engine & EN/FR/DE/IT voices.
 */
(function (global) {
  'use strict';

  var _unsubscribeProgress = null;
  var _busyTarget = null;
  var _onClosedCb = null;

  var PREVIEW_SAMPLES = {
    en: 'Hello! This is a preview of the offline neural voice.',
    fr: 'Bonjour ! Ceci est un aperçu de la voix neuronale hors ligne.',
    de: 'Hallo! Dies ist eine Vorschau der lokalen Sprachausgabe.',
    it: 'Ciao! Questa è un’anteprima della voce neurale offline.'
  };

  function _isDesktop() {
    if (global.Desktop && typeof global.Desktop.isElectron === 'function') {
      return !!global.Desktop.isElectron();
    }
    return !!(global.electronApi && global.electronApi.isElectron === true);
  }

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback || key;
  }

  function _toast(msg, isError) {
    if (typeof global.showToast === 'function') {
      global.showToast(msg, !!isError);
    }
  }

  function _ensureStylesAndDom() {
    if (document.getElementById('tts-model-overlay')) return;

    var styleEl = document.createElement('style');
    styleEl.id = 'tts-model-styles';
    styleEl.textContent = `
      .tts-modal-overlay {
        position: fixed; inset: 0; z-index: 13600;
        background: rgba(0, 0, 0, 0.45);
        display: none; align-items: center; justify-content: center;
        padding: 16px; box-sizing: border-box;
      }
      .tts-modal-overlay.open { display: flex; }
      .tts-modal-dialog {
        background: #f5f5f0; border: 2px solid #333333; border-radius: 10px;
        box-shadow: 4px 4px 0 #555555; width: 100%; max-width: 680px; max-height: 88vh;
        display: flex; flex-direction: column; color: #222222; font-family: inherit; overflow: hidden;
      }
      .tts-modal-header {
        display: flex; align-items: center; justify-content: space-between;
        padding: 14px 18px; background: #ffffff; border-bottom: 2px solid #333333;
      }
      .tts-modal-title-wrap { display: flex; align-items: center; gap: 10px; }
      .tts-modal-title { margin: 0; font-size: 1.02rem; font-weight: 800; }
      .tts-modal-close {
        background: #ffffff; border: 2px solid #333333; border-radius: 6px;
        box-shadow: 2px 2px 0 #555555; padding: 5px; cursor: pointer; display: inline-flex;
      }
      .tts-modal-body { padding: 16px 18px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; }
      .tts-card {
        background: #ffffff; border: 2px solid #333333; border-radius: 8px;
        box-shadow: 2px 2px 0 #555555; padding: 12px 14px;
      }
      .tts-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
      .tts-btn {
        background: #ffffff; border: 2px solid #333333; border-radius: 6px;
        box-shadow: 2px 2px 0 #555555; padding: 6px 12px; font: inherit; font-size: 0.82rem;
        font-weight: 700; cursor: pointer; display: inline-flex; align-items: center; gap: 6px;
        transition: transform 0.12s ease, opacity 0.12s ease;
      }
      .tts-btn:hover:not(:disabled) { transform: translate(-1px, -1px); }
      .tts-btn:disabled { opacity: 0.5; cursor: not-allowed; }
      .tts-btn-green { background: #6abf8e; color: #111111; }
      .tts-btn-blue { background: #5b8fcc; color: #ffffff; }
      .tts-btn-danger { background: #c96b6b; color: #ffffff; }
      .tts-select {
        border: 2px solid #333333; border-radius: 6px; padding: 6px 10px;
        background: #ffffff; font: inherit; font-size: 0.84rem; font-weight: 700;
      }
      .tts-progress-track {
        width: 100%; height: 8px; background: #e8e8e2; border: 1.5px solid #333333;
        border-radius: 4px; overflow: hidden; margin-top: 8px; display: none;
      }
      .tts-progress-fill {
        height: 100%; width: 0%; background: #6abf8e; transition: width 0.15s ease;
      }
      .tts-badge {
        display: inline-block; padding: 2px 7px; border: 1.5px solid #333333;
        border-radius: 4px; font-size: 0.72rem; font-weight: 800; background: #e2c96e;
      }
      .tts-badge.is-active { background: #6abf8e; }
    `;
    document.head.appendChild(styleEl);

    var overlay = document.createElement('div');
    overlay.id = 'tts-model-overlay';
    overlay.className = 'tts-modal-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.innerHTML = `
      <div class="tts-modal-dialog">
        <div class="tts-modal-header">
          <div class="tts-modal-title-wrap">
            <img src="../assets/icons/volume.svg" style="width:22px;height:22px;" alt="" />
            <h3 class="tts-modal-title">${_t('ttsModalTitle', 'Text-to-Speech Voices (Piper AI)')}</h3>
          </div>
          <button type="button" class="tts-modal-close" id="tts-modal-close-btn" aria-label="Close">
            <img src="../assets/icons/close.svg" style="width:16px;height:16px;" alt="" />
          </button>
        </div>
        <div class="tts-modal-body" id="tts-modal-body"></div>
      </div>
    `;
    document.body.appendChild(overlay);

    overlay.addEventListener('click', function (ev) {
      if (ev.target === overlay) closeTtsModelModal();
    });
    document.getElementById('tts-modal-close-btn').addEventListener('click', closeTtsModelModal);
  }

  async function _renderModal() {
    var body = document.getElementById('tts-modal-body');
    if (!body || !global.TtsService) return;

    var data = await global.TtsService.listModels(true);
    var cfg = data.config || { engine: 'auto', rate: 1.0, voicesByLang: {} };
    var isDesktop = _isDesktop();

    body.innerHTML = '';

    // 1. Settings Card
    var settingsCard = document.createElement('div');
    settingsCard.className = 'tts-card';
    settingsCard.innerHTML = `
      <div class="tts-row">
        <div>
          <strong style="font-size:0.88rem;">${_t('ttsEngineModeLabel', 'Speech Engine')}</strong>
          <div style="font-size:0.76rem;color:#555;margin-top:2px;">${_t('ttsEngineModeHint', 'Auto uses offline Piper neural voices when installed, with system voice fallback.')}</div>
        </div>
        <select id="tts-engine-select" class="tts-select">
          <option value="auto" ${cfg.engine === 'auto' ? 'selected' : ''}>${_t('ttsEngineAuto', 'Auto (Piper + Fallback)')}</option>
          <option value="piper" ${cfg.engine === 'piper' ? 'selected' : ''}>${_t('ttsEnginePiper', 'Offline Neural (Piper)')}</option>
          <option value="system" ${cfg.engine === 'system' ? 'selected' : ''}>${_t('ttsEngineSystem', 'System Voices (Web Speech)')}</option>
        </select>
      </div>
      <div class="tts-row" style="margin-top:10px;padding-top:10px;border-top:1.5px solid #e5e5df;">
        <strong style="font-size:0.86rem;">${_t('ttsSpeedLabel', 'Default Speed')}: <span id="tts-rate-val">${(cfg.rate || 1.0).toFixed(2)}x</span></strong>
        <input type="range" id="tts-rate-slider" min="0.5" max="2.0" step="0.05" value="${cfg.rate || 1.0}" style="width:180px;accent-color:#333333;cursor:pointer;" />
      </div>
    `;
    body.appendChild(settingsCard);

    settingsCard.querySelector('#tts-engine-select').addEventListener('change', async function (ev) {
      await global.TtsService.setConfig({ engine: ev.target.value });
      global.TtsService.invalidateCache();
    });

    var slider = settingsCard.querySelector('#tts-rate-slider');
    var rateLabel = settingsCard.querySelector('#tts-rate-val');
    slider.addEventListener('input', function () {
      var val = Number(slider.value);
      rateLabel.textContent = val.toFixed(2) + 'x';
      if (typeof global.TtsService.setRate === 'function') {
        global.TtsService.setRate(val, { persist: false });
      }
    });
    slider.addEventListener('change', async function () {
      await global.TtsService.setConfig({ rate: Number(slider.value) });
    });

    // 2. Piper Engine Card (Desktop only)
    if (isDesktop) {
      var engineCard = document.createElement('div');
      engineCard.className = 'tts-card';
      engineCard.innerHTML = `
        <div class="tts-row">
          <div>
            <strong style="font-size:0.88rem;">${_t('ttsPiperRuntimeTitle', 'Piper Neural TTS Runtime')}</strong>
            <div style="font-size:0.76rem;color:#555;margin-top:2px;">
              ${data.hasEngine ? _t('ttsPiperInstalled', 'Installed locally in user/tools/piper') : _t('ttsPiperMissing', 'Not installed yet (required for offline neural voices)')}
            </div>
          </div>
          <div>
            ${data.hasEngine
              ? `<span class="tts-badge is-active">${_t('ttsInstalledBadge', 'Installed')}</span>`
              : `<button type="button" class="tts-btn tts-btn-green" id="tts-install-engine-btn" ${_busyTarget ? 'disabled' : ''}>
                  <img src="../assets/icons/download.svg" style="width:14px;height:14px;" alt="" />
                  <span>${_t('ttsInstallEngineBtn', 'Download Piper')}</span>
                </button>`}
          </div>
        </div>
        <div class="tts-progress-track" id="tts-prog-engine"><div class="tts-progress-fill"></div></div>
      `;
      body.appendChild(engineCard);

      var installBtn = engineCard.querySelector('#tts-install-engine-btn');
      if (installBtn) {
        installBtn.addEventListener('click', async function () {
          _busyTarget = 'engine';
          installBtn.disabled = true;
          var track = document.getElementById('tts-prog-engine');
          if (track) track.style.display = 'block';
          var res = await global.electronApi.ttsDownloadEngine();
          _busyTarget = null;
          global.TtsService.invalidateCache();
          if (res && res.ok) {
            _toast(_t('ttsEngineInstalledToast', 'Piper TTS runtime installed!'));
          } else {
            _toast((res && res.error) || 'Failed to download Piper', true);
          }
          _renderModal();
        });
      }
    }

    // 3. Language Voice Cards
    var models = data.models || [];
    for (var i = 0; i < models.length; i++) {
      (function (m) {
        var card = document.createElement('div');
        card.className = 'tts-card';
        var isActive = cfg.voicesByLang && cfg.voicesByLang[m.lang] === m.id;
        card.innerHTML = `
          <div class="tts-row">
            <div>
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                <strong style="font-size:0.88rem;">${m.name}</strong>
                <span class="tts-badge ${isActive && m.installed ? 'is-active' : ''}">${m.lang.toUpperCase()}</span>
                <span style="font-size:0.75rem;color:#555;">~${m.sizeMb} MB</span>
              </div>
              <div style="font-size:0.75rem;color:#555;margin-top:2px;">${m.id}</div>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <button type="button" class="tts-btn" data-tts-preview="${m.id}" title="Preview">
                <img src="../assets/icons/play.svg" style="width:13px;height:13px;" alt="" />
                <span>${_t('ttsPreviewBtn', 'Preview')}</span>
              </button>
              ${m.installed ? `
                ${!isActive ? `<button type="button" class="tts-btn tts-btn-blue" data-tts-activate="${m.id}">${_t('ttsUseVoiceBtn', 'Use')}</button>` : ''}
                <button type="button" class="tts-btn tts-btn-danger" data-tts-delete="${m.id}" title="Delete">
                  <img src="../assets/icons/trash.svg" style="width:13px;height:13px;filter:brightness(0) invert(1);" alt="" />
                </button>
              ` : (isDesktop ? `
                <button type="button" class="tts-btn tts-btn-green" data-tts-download="${m.id}" ${_busyTarget ? 'disabled' : ''}>
                  <img src="../assets/icons/download.svg" style="width:13px;height:13px;" alt="" />
                  <span>${_t('ttsDownloadVoiceBtn', 'Download')}</span>
                </button>
              ` : '')}
            </div>
          </div>
          <div class="tts-progress-track" id="tts-prog-${m.id}"><div class="tts-progress-fill"></div></div>
        `;
        body.appendChild(card);

        var previewBtn = card.querySelector('[data-tts-preview]');
        if (previewBtn) {
          previewBtn.addEventListener('click', function () {
            global.TtsService.speak(PREVIEW_SAMPLES[m.lang] || PREVIEW_SAMPLES.en, {
              lang: m.lang,
              voiceId: m.installed ? m.id : undefined
            });
          });
        }

        var actBtn = card.querySelector('[data-tts-activate]');
        if (actBtn) {
          actBtn.addEventListener('click', async function () {
            var patch = { voicesByLang: {} };
            patch.voicesByLang[m.lang] = m.id;
            await global.TtsService.setConfig(patch);
            global.TtsService.invalidateCache();
            _renderModal();
          });
        }

        var dlBtn = card.querySelector('[data-tts-download]');
        if (dlBtn) {
          dlBtn.addEventListener('click', async function () {
            _busyTarget = m.id;
            dlBtn.disabled = true;
            var track = document.getElementById('tts-prog-' + m.id);
            if (track) track.style.display = 'block';
            var res = (global.Desktop && typeof global.Desktop.ttsDownloadModel === 'function')
              ? await global.Desktop.ttsDownloadModel(m.id)
              : await global.electronApi.ttsDownloadModel({ modelId: m.id });
            _busyTarget = null;
            global.TtsService.invalidateCache();
            if (res && res.ok) {
              _toast(_t('ttsVoiceInstalledToast', 'Voice downloaded!'));
            } else {
              _toast((res && res.error) || 'Download failed', true);
            }
            _renderModal();
          });
        }

        var delBtn = card.querySelector('[data-tts-delete]');
        if (delBtn) {
          delBtn.addEventListener('click', async function () {
            var ok = typeof global.showConfirm === 'function'
              ? await global.showConfirm(_t('ttsConfirmDeleteVoice', 'Delete this downloaded voice model?'))
              : true;
            if (!ok) return;
            if (global.Desktop && typeof global.Desktop.ttsDeleteModel === 'function') {
              await global.Desktop.ttsDeleteModel(m.id);
            } else {
              await global.electronApi.ttsDeleteModel({ modelId: m.id });
            }
            global.TtsService.invalidateCache();
            _renderModal();
          });
        }
      })(models[i]);
    }
  }

  function closeTtsModelModal() {
    var overlay = document.getElementById('tts-model-overlay');
    if (overlay) overlay.classList.remove('open');
    if (_unsubscribeProgress) {
      try { _unsubscribeProgress(); } catch (_) {}
      _unsubscribeProgress = null;
    }
    if (typeof _onClosedCb === 'function') {
      try { _onClosedCb(); } catch (_) {}
      _onClosedCb = null;
    }
  }

  function openTtsModelModal(options) {
    _ensureStylesAndDom();
    _onClosedCb = options && typeof options.onClose === 'function' ? options.onClose : null;
    var overlay = document.getElementById('tts-model-overlay');
    if (overlay) overlay.classList.add('open');

    if (_unsubscribeProgress) {
      try { _unsubscribeProgress(); } catch (_) {}
      _unsubscribeProgress = null;
    }
    if (global.electronApi && typeof global.electronApi.onTtsDownloadProgress === 'function') {
      _unsubscribeProgress = global.electronApi.onTtsDownloadProgress(function (ev) {
        if (!ev || !ev.target) return;
        var track = document.getElementById('tts-prog-' + ev.target);
        if (!track) return;
        track.style.display = 'block';
        var fill = track.querySelector('.tts-progress-fill');
        if (fill && typeof ev.progress === 'number') {
          fill.style.width = Math.max(0, Math.min(100, ev.progress)) + '%';
        }
      });
    }

    _renderModal();
  }

  global.openTtsModelModal = openTtsModelModal;
  global.closeTtsModelModal = closeTtsModelModal;
})(typeof window !== 'undefined' ? window : globalThis);
