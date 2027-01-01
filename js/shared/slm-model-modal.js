/**
 * js/slm-model-modal.js
 * On-Demand Offline Small Language Model (SLM) Manager Modal
 * Handles switching, 1-click downloading, and deleting local SLM tiers.
 * Strictly adheres to the Light Neobrutalist design system, electron-best-practices, and smooth-dom-sync.
 */

(function (global) {
  'use strict';

  var _slmModalActiveOptions = null;
  var _activeDownloadModelId = null;
  var _inspectedHfRepo = null;
  var _cachedModelsMap = {};
  var _slmSearchQuery = '';
  var _slmSizeFilter = 'all';
  var _slmDownloadedOnly = false;
  var _slmSortBy = 'default';
  var _slmSortDir = 'asc';
  var _slmFilterRaf = null;
  var _cachedSpeedStats = null;
  var _speedStatsUnsub = null;
  var SLM_CHOOSER_PREFS_KEY = 'cmt-slm-chooser-prefs';
  var SLM_VALID_SIZE_FILTERS = { all: true, small: true, medium: true, large: true };
  var SLM_VALID_SORT_BY = { default: true, size: true, speed: true, params: true };
  var SLM_VALID_SORT_DIR = { asc: true, desc: true };

  function _loadChooserPrefs() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(SLM_CHOOSER_PREFS_KEY);
      if (!raw) return;
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;
      if (typeof parsed.downloadedOnly === 'boolean') {
        _slmDownloadedOnly = parsed.downloadedOnly;
      }
      if (parsed.sizeFilter && SLM_VALID_SIZE_FILTERS[parsed.sizeFilter]) {
        _slmSizeFilter = parsed.sizeFilter;
      }
      if (parsed.sortBy && SLM_VALID_SORT_BY[parsed.sortBy]) {
        _slmSortBy = parsed.sortBy;
      }
      if (parsed.sortDir && SLM_VALID_SORT_DIR[parsed.sortDir]) {
        _slmSortDir = parsed.sortDir;
      }
    } catch (_) {}
  }

  function _saveChooserPrefs() {
    try {
      if (!global.localStorage) return;
      global.localStorage.setItem(SLM_CHOOSER_PREFS_KEY, JSON.stringify({
        downloadedOnly: Boolean(_slmDownloadedOnly),
        sizeFilter: _slmSizeFilter,
        sortBy: _slmSortBy,
        sortDir: _slmSortDir
      }));
    } catch (_) {}
  }

  _loadChooserPrefs();

  function _escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function _t(key, fallback) {
    if (global.i18n && typeof global.i18n.t === 'function') {
      var val = global.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback || key;
  }

  function _resolveIconPath(iconFile) {
    try {
      var pathName = global.location && global.location.pathname ? global.location.pathname : '';
      if (pathName.indexOf('/pages/') === -1 && pathName.indexOf('\\pages\\') === -1) {
        return 'assets/icons/' + iconFile;
      }
    } catch (_) {}
    return '../assets/icons/' + iconFile;
  }

  function _getEl(id) {
    if (global.SidePanelController && typeof global.SidePanelController.getEl === 'function') {
      return global.SidePanelController.getEl(id);
    }
    return document.getElementById(id);
  }

  function _isSlmPanelDetached() {
    return Boolean(
      global.SidePanelController &&
      typeof global.SidePanelController.isDetached === 'function' &&
      global.SidePanelController.isDetached('slm-model-manager:slm-models')
    );
  }

  function _ensureModalElements() {
    if (document.getElementById('slm-model-overlay')) return;

    var styleEl = document.createElement('style');
    styleEl.id = 'slm-model-styles';
    styleEl.textContent = [
      '.slm-modal-overlay {',
      '  position: fixed;',
      '  inset: 0;',
      '  z-index: 13600;',
      '  background: rgba(0, 0, 0, 0.45);',
      '  display: flex;',
      '  align-items: flex-start;',
      '  justify-content: center;',
      '  padding: 24px 16px;',
      '  overflow-y: auto;',
      '  overflow-x: hidden;',
      '  box-sizing: border-box;',
      '}',
      '.slm-modal-dialog {',
      '  background: #f5f5f0;',
      '  border: 2px solid #333333;',
      '  border-radius: 10px;',
      '  box-shadow: 4px 4px 0 #555555;',
      '  width: 100%;',
      '  max-width: 700px;',
      '  min-height: 0;',
      '  margin: auto 0;',
      '  display: flex;',
      '  flex-direction: column;',
      '  color: #222222;',
      '  font-family: inherit;',
      '  overflow: visible;',
      '  animation: slmModalPop 0.16s cubic-bezier(0.16, 1, 0.3, 1);',
      '}',
      '@keyframes slmModalPop {',
      '  from { transform: scale(0.96); opacity: 0; }',
      '  to { transform: scale(1); opacity: 1; }',
      '}',
      '.slm-modal-header {',
      '  padding: 14px 18px;',
      '  background: #ffffff;',
      '  border-bottom: 2px solid #333333;',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  flex-wrap: wrap;',
      '  gap: 10px;',
      '  flex-shrink: 0;',
      '}',
      '.slm-modal-header-left {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 12px;',
      '  min-width: 0;',
      '  flex: 1 1 200px;',
      '}',
      '.cmt-sp-overlay.cmt-sp-mode-floating > .slm-modal-dialog {',
      '  max-width: calc(100vw - 32px);',
      '  max-height: calc(100vh - 88px);',
      '}',
      '.cmt-sp-overlay.cmt-sp-mode-docked > .slm-modal-dialog,',
      '.cmt-sp-overlay.cmt-sp-mode-floating > .slm-modal-dialog,',
      '.cmt-sp-detached-host > .slm-modal-dialog {',
      '  overflow-y: auto !important;',
      '  overflow-x: hidden !important;',
      '}',
      '.cmt-sp-overlay.cmt-sp-mode-docked > .slm-modal-dialog .slm-modal-header,',
      '.cmt-sp-overlay.cmt-sp-mode-floating > .slm-modal-dialog .slm-modal-header {',
      '  padding: 10px 14px;',
      '}',
      '.cmt-sp-overlay.cmt-sp-mode-docked > .slm-modal-dialog .slm-tab-panel,',
      '.cmt-sp-overlay.cmt-sp-mode-floating > .slm-modal-dialog .slm-tab-panel,',
      '.cmt-sp-detached-host > .slm-modal-dialog .slm-tab-panel {',
      '  flex: 1 0 auto;',
      '  min-height: 240px;',
      '  overflow: visible;',
      '}',
      '.cmt-sp-overlay.cmt-sp-mode-docked > .slm-modal-dialog .slm-modal-body,',
      '.cmt-sp-overlay.cmt-sp-mode-floating > .slm-modal-dialog .slm-modal-body,',
      '.cmt-sp-detached-host > .slm-modal-dialog .slm-modal-body {',
      '  flex: 1 0 auto;',
      '  overflow-y: visible;',
      '}',
      '.cmt-sp-overlay.cmt-sp-mode-docked > .slm-modal-dialog .slm-modal-footer,',
      '.cmt-sp-overlay.cmt-sp-mode-floating > .slm-modal-dialog .slm-modal-footer {',
      '  padding: 10px 14px;',
      '  flex-wrap: wrap;',
      '}',
      '.cmt-sp-overlay.cmt-sp-mode-docked > .slm-modal-dialog .slm-hfb-root,',
      '.cmt-sp-overlay.cmt-sp-mode-floating > .slm-modal-dialog .slm-hfb-root,',
      '.cmt-sp-detached-host > .slm-modal-dialog .slm-hfb-root {',
      '  overflow: visible;',
      '}',
      '.cmt-sp-overlay.cmt-sp-mode-docked > .slm-modal-dialog .slm-hfb-body,',
      '.cmt-sp-overlay.cmt-sp-mode-floating > .slm-modal-dialog .slm-hfb-body,',
      '.cmt-sp-detached-host > .slm-modal-dialog .slm-hfb-body {',
      '  overflow-y: visible;',
      '}',
      '.slm-modal-icon {',
      '  width: 28px;',
      '  height: 28px;',
      '  padding: 5px;',
      '  background: #e2c96e;',
      '  border: 2px solid #333333;',
      '  border-radius: 6px;',
      '  box-shadow: 2px 2px 0 #555555;',
      '  box-sizing: border-box;',
      '}',
      '.slm-modal-title {',
      '  margin: 0;',
      '  font-size: 1.05rem;',
      '  font-weight: 800;',
      '  color: #222222;',
      '}',
      '.slm-modal-subtitle {',
      '  margin: 2px 0 0;',
      '  font-size: 0.76rem;',
      '  color: #666666;',
      '  font-weight: 600;',
      '}',
      '.slm-modal-close-btn {',
      '  background: #f5f5f0;',
      '  border: 2px solid #333333;',
      '  border-radius: 6px;',
      '  box-shadow: 2px 2px 0 #555555;',
      '  cursor: pointer;',
      '  padding: 6px;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  justify-content: center;',
      '  user-select: none;',
      '  transition: transform 0.12s ease, box-shadow 0.12s ease, background 0.12s ease;',
      '}',
      '.slm-modal-close-btn:hover {',
      '  background: #e5e5dc;',
      '  transform: translate(-1px, -1px);',
      '  box-shadow: 3px 3px 0 #555555;',
      '}',
      '.slm-modal-close-btn:active {',
      '  transform: translate(1px, 1px);',
      '  box-shadow: 1px 1px 0 #555555;',
      '}',
      '.slm-modal-close-btn img {',
      '  width: 14px;',
      '  height: 14px;',
      '}',
      '.slm-modal-body {',
      '  padding: 16px 18px;',
      '  flex: 1 0 auto;',
      '  min-height: 0;',
      '  overflow-y: visible;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 12px;',
      '}',
      '.slm-model-card {',
      '  background: #ffffff;',
      '  border: 2px solid #333333;',
      '  border-radius: 10px;',
      '  box-shadow: 3px 3px 0 #555555;',
      '  padding: 14px 16px;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 8px;',
      '  transition: transform 0.12s ease;',
      '}',
      '.slm-model-card.highlighted {',
      '  border-color: #5b8fcc;',
      '  box-shadow: 3px 3px 0 #5b8fcc;',
      '}',
      '.slm-model-card.is-active {',
      '  background: #fafffa;',
      '  border-color: #337a4e;',
      '}',
      '.slm-card-top {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '}',
      '.slm-card-name {',
      '  font-weight: 800;',
      '  font-size: 0.95rem;',
      '  color: #111111;',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '}',
      '.slm-badge {',
      '  font-size: 0.68rem;',
      '  font-weight: 800;',
      '  text-transform: uppercase;',
      '  letter-spacing: 0.04em;',
      '  padding: 2px 8px;',
      '  border-radius: 4px;',
      '  border: 1.5px solid #333333;',
      '}',
      '.slm-badge.badge-active {',
      '  background: #6abf8e;',
      '  color: #ffffff;',
      '}',
      '.slm-badge.badge-installed {',
      '  background: #f0f0ea;',
      '  color: #444444;',
      '}',
      '.slm-badge.badge-download {',
      '  background: #e2c96e;',
      '  color: #222222;',
      '}',
      '.slm-badge.badge-task-rec {',
      '  background: #dff3e6;',
      '  color: #1f5c38;',
      '  border-color: #337a4e;',
      '}',
      '.slm-badge.badge-task-under {',
      '  background: #fdf3d7;',
      '  color: #6b4700;',
      '  border-color: #8a6200;',
      '}',
      '.slm-task-threshold-bar {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '  padding: 9px 12px;',
      '  background: #fdf3d7;',
      '  border: 2px solid #333333;',
      '  border-radius: 8px;',
      '  box-shadow: 2px 2px 0 #555555;',
      '  font-size: 0.78rem;',
      '  font-weight: 700;',
      '  color: #1e1e1e;',
      '}',
      '.slm-task-threshold-bar img {',
      '  width: 16px;',
      '  height: 16px;',
      '  flex-shrink: 0;',
      '}',
      '.slm-badge.badge-custom {',
      '  background: #8b7cc2;',
      '  color: #ffffff;',
      '}',
      '.slm-footer-actions {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '  flex-wrap: wrap;',
      '}',
      '.slm-card-desc {',
      '  font-size: 0.8rem;',
      '  color: #555555;',
      '  line-height: 1.38;',
      '  margin: 0;',
      '}',
      '.slm-specs-row {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 10px;',
      '  flex-wrap: wrap;',
      '  font-size: 0.74rem;',
      '  font-weight: 700;',
      '  color: #444444;',
      '  margin-top: 2px;',
      '}',
      '.slm-spec-chip {',
      '  background: #f5f5f0;',
      '  border: 1.5px solid #333333;',
      '  border-radius: 4px;',
      '  padding: 2px 8px;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 5px;',
      '  box-shadow: 2px 2px 0 #888888;',
      '}',
      '.slm-spec-chip img {',
      '  width: 12px;',
      '  height: 12px;',
      '}',
      '.slm-spec-chip span.label {',
      '  color: #666666;',
      '  font-weight: 600;',
      '}',
      '.slm-spec-chip.is-measured {',
      '  background: #e8f3ec;',
      '  border-color: #337a4e;',
      '  color: #1f5c38;',
      '}',
      '.slm-spec-chip.is-measured span.label {',
      '  color: #2f6b47;',
      '}',
      '.slm-spec-chip.is-hidden {',
      '  display: none;',
      '}',
      '.slm-progress-wrap {',
      '  display: none;',
      '  flex-direction: column;',
      '  gap: 4px;',
      '  margin-top: 4px;',
      '}',
      '.slm-progress-track {',
      '  background: #ecece6;',
      '  border: 2px solid #333333;',
      '  border-radius: 6px;',
      '  height: 14px;',
      '  overflow: hidden;',
      '  position: relative;',
      '}',
      '.slm-progress-fill {',
      '  background: #5b8fcc;',
      '  height: 100%;',
      '  width: 0%;',
      '  transition: transform 0.15s ease;',
      '}',
      '.slm-progress-labels {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  font-size: 0.72rem;',
      '  font-weight: 700;',
      '  color: #444444;',
      '}',
      '.slm-card-actions {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: flex-end;',
      '  gap: 8px;',
      '  margin-top: 4px;',
      '}',
      '.slm-btn {',
      '  background: #ffffff;',
      '  border: 2px solid #333333;',
      '  border-radius: 6px;',
      '  box-shadow: 3px 3px 0 #555555;',
      '  font-family: inherit;',
      '  font-size: 0.8rem;',
      '  font-weight: 700;',
      '  padding: 6px 12px;',
      '  cursor: pointer;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  color: #222222;',
      '  user-select: none;',
      '  transition: transform 0.12s ease, box-shadow 0.12s ease, background 0.12s ease;',
      '}',
      '.slm-btn:hover:not(:disabled) {',
      '  transform: translate(-1px, -1px);',
      '  box-shadow: 4px 4px 0 #555555;',
      '}',
      '.slm-btn:active:not(:disabled) {',
      '  transform: translate(1px, 1px);',
      '  box-shadow: 1px 1px 0 #888888;',
      '}',
      '.slm-btn:disabled {',
      '  opacity: 0.65;',
      '  cursor: default;',
      '}',
      '.slm-btn-primary {',
      '  background: #5b8fcc;',
      '  color: #ffffff;',
      '}',
      '.slm-btn-primary:hover:not(:disabled) {',
      '  background: #4a7ebb;',
      '}',
      '.slm-btn-download {',
      '  background: #e2c96e;',
      '  color: #111111;',
      '}',
      '.slm-btn-download:hover:not(:disabled) {',
      '  background: #d4b958;',
      '}',
      '.slm-btn-active-state {',
      '  background: #e2f4ea;',
      '  color: #24683c;',
      '  border-color: #337a4e;',
      '  box-shadow: none;',
      '  cursor: default;',
      '}',
      '.slm-btn-delete {',
      '  background: #ffffff;',
      '  border-color: #c96b6b;',
      '  color: #c96b6b;',
      '}',
      '.slm-btn-delete:hover:not(:disabled) {',
      '  background: #fdf2f2;',
      '}',
      '.slm-btn-rename {',
      '  background: #ffffff;',
      '  border-color: #333333;',
      '  color: #222222;',
      '}',
      '.slm-btn-rename:hover:not(:disabled) {',
      '  background: #f0f0ea;',
      '}',
      '.slm-btn img {',
      '  width: 14px;',
      '  height: 14px;',
      '}',
      '.slm-modal-footer {',
      '  padding: 10px 18px;',
      '  background: #f5f5f0;',
      '  border-bottom: 2px solid #333333;',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  flex-wrap: wrap;',
      '  flex-shrink: 0;',
      '  gap: 10px;',
      '}',
      '.slm-footer-note {',
      '  font-size: 0.72rem;',
      '  color: #555555;',
      '  font-weight: 600;',
      '  line-height: 1.35;',
      '  margin: 0;',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '}',
      '.slm-footer-note img {',
      '  width: 14px;',
      '  height: 14px;',
      '  flex-shrink: 0;',
      '}',
      '.slm-hf-section {',
      '  padding: 10px 18px;',
      '  background: #fafaf6;',
      '  border-bottom: 2px solid #333333;',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 10px;',
      '  flex-shrink: 0;',
      '}',
      '.slm-hf-toggle-row {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 10px;',
      '  flex-wrap: wrap;',
      '}',
      '.slm-hf-hint {',
      '  font-size: 0.74rem;',
      '  color: #666666;',
      '  font-weight: 600;',
      '}',
      '.slm-hf-form {',
      '  display: none;',
      '  flex-direction: column;',
      '  gap: 8px;',
      '  background: #ffffff;',
      '  border: 2px solid #333333;',
      '  border-radius: 8px;',
      '  box-shadow: 2px 2px 0 #555555;',
      '  padding: 10px 12px;',
      '}',
      '.slm-hf-form.is-open {',
      '  display: flex;',
      '}',
      '.slm-hf-row {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '  flex-wrap: wrap;',
      '}',
      '.slm-hf-input, .slm-hf-select {',
      '  flex: 1;',
      '  min-width: 180px;',
      '  padding: 7px 10px;',
      '  font-size: 0.8rem;',
      '  font-weight: 600;',
      '  font-family: inherit;',
      '  color: #222222;',
      '  background: #f5f5f0;',
      '  border: 2px solid #333333;',
      '  border-radius: 6px;',
      '  box-sizing: border-box;',
      '}',
      '.slm-hf-input:focus, .slm-hf-select:focus {',
      '  outline: none;',
      '  background: #ffffff;',
      '  border-color: #5b8fcc;',
      '}',
      '.slm-hf-status {',
      '  font-size: 0.76rem;',
      '  font-weight: 600;',
      '  color: #555555;',
      '  display: none;',
      '}',
      '.slm-hf-status.is-error {',
      '  color: #b03a3a;',
      '}',
      '.slm-hf-variant-box {',
      '  display: none;',
      '  flex-direction: column;',
      '  gap: 8px;',
      '  padding-top: 6px;',
      '  border-top: 1.5px dashed #cccccc;',
      '}',
      '.slm-hf-variant-box.is-visible {',
      '  display: flex;',
      '}',
      '.slm-hf-field-label {',
      '  font-size: 0.72rem;',
      '  font-weight: 700;',
      '  color: #444444;',
      '  text-transform: uppercase;',
      '  letter-spacing: 0.03em;',
      '}',
      '.slm-llama-bar {',
      '  padding: 10px 18px;',
      '  background: #f5f5f0;',
      '  border-bottom: 2px solid #333333;',
      '  display: none;',
      '  flex-direction: column;',
      '  gap: 8px;',
      '  flex-shrink: 0;',
      '}',
      '.slm-llama-bar.is-visible {',
      '  display: flex;',
      '}',
      '.slm-llama-row {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 10px;',
      '  flex-wrap: wrap;',
      '}',
      '.slm-llama-info {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '  font-size: 0.78rem;',
      '  font-weight: 700;',
      '  color: #333333;',
      '}',
      '.slm-llama-cpu-toggle {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  padding: 4px 10px;',
      '  background: #ffffff;',
      '  border: 2px solid #333333;',
      '  border-radius: 6px;',
      '  box-shadow: 2px 2px 0 #555555;',
      '  font-size: 0.75rem;',
      '  font-weight: 700;',
      '  color: #333333;',
      '  cursor: pointer;',
      '  user-select: none;',
      '}',
      '.slm-llama-cpu-toggle input {',
      '  accent-color: #5b8fcc;',
      '  cursor: pointer;',
      '  margin: 0;',
      '}',
      '.slm-llama-ctx-wrap {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  padding: 2px 8px;',
      '  background: #ffffff;',
      '  border: 2px solid #333333;',
      '  border-radius: 6px;',
      '  box-shadow: 2px 2px 0 #555555;',
      '  font-size: 0.75rem;',
      '  font-weight: 700;',
      '  color: #333333;',
      '  user-select: none;',
      '}',
      '.slm-llama-ctx-select {',
      '  background: #f5f5f0;',
      '  border: 1.5px solid #333333;',
      '  border-radius: 4px;',
      '  padding: 1px 4px;',
      '  font-family: inherit;',
      '  font-size: 0.74rem;',
      '  font-weight: 700;',
      '  color: #333333;',
      '  cursor: pointer;',
      '}',
      '.slm-badge.badge-gguf {',
      '  background: #5b8fcc;',
      '  color: #ffffff;',
      '}',
      '.slm-badge.badge-onnx {',
      '  background: #f0f0ea;',
      '  color: #444444;',
      '}',
      '.slm-filter-bar {',
      '  padding: 10px 18px;',
      '  background: #fafaf6;',
      '  border-bottom: 2px solid #333333;',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 10px;',
      '  flex-wrap: wrap;',
      '  flex-shrink: 0;',
      '}',
      '.slm-search-wrap {',
      '  position: relative;',
      '  flex: 1;',
      '  min-width: 190px;',
      '  display: flex;',
      '  align-items: center;',
      '}',
      '.slm-search-icon {',
      '  position: absolute;',
      '  left: 10px;',
      '  width: 14px;',
      '  height: 14px;',
      '  pointer-events: none;',
      '  opacity: 0.7;',
      '}',
      '.slm-search-input {',
      '  width: 100%;',
      '  padding: 7px 30px 7px 32px;',
      '  font-size: 0.8rem;',
      '  font-weight: 600;',
      '  font-family: inherit;',
      '  color: #222222;',
      '  background: #ffffff;',
      '  border: 2px solid #333333;',
      '  border-radius: 6px;',
      '  box-sizing: border-box;',
      '}',
      '.slm-search-input:focus {',
      '  outline: none;',
      '  border-color: #5b8fcc;',
      '}',
      '.slm-search-clear {',
      '  position: absolute;',
      '  right: 6px;',
      '  background: transparent;',
      '  border: none;',
      '  border-radius: 4px;',
      '  padding: 4px;',
      '  cursor: pointer;',
      '  display: none;',
      '  align-items: center;',
      '  justify-content: center;',
      '}',
      '.slm-search-clear.is-visible {',
      '  display: inline-flex;',
      '}',
      '.slm-search-clear:hover {',
      '  background: #e5e5dc;',
      '}',
      '.slm-search-clear img {',
      '  width: 12px;',
      '  height: 12px;',
      '  opacity: 0.7;',
      '}',
      '.slm-size-filter-wrap {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  flex-shrink: 0;',
      '}',
      '.slm-size-filter-icon {',
      '  width: 14px;',
      '  height: 14px;',
      '  opacity: 0.75;',
      '}',
      '.slm-size-select {',
      '  padding: 7px 10px;',
      '  font-size: 0.8rem;',
      '  font-weight: 600;',
      '  font-family: inherit;',
      '  color: #222222;',
      '  background: #ffffff;',
      '  border: 2px solid #333333;',
      '  border-radius: 6px;',
      '  box-sizing: border-box;',
      '  cursor: pointer;',
      '}',
      '.slm-size-select:focus {',
      '  outline: none;',
      '  border-color: #5b8fcc;',
      '}',
      '.slm-sort-wrap {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  flex-shrink: 0;',
      '}',
      '.slm-sort-dir-btn {',
      '  background: #ffffff;',
      '  border: 2px solid #333333;',
      '  border-radius: 6px;',
      '  box-shadow: 2px 2px 0 #555555;',
      '  padding: 6px 8px;',
      '  cursor: pointer;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  justify-content: center;',
      '  color: #222222;',
      '  user-select: none;',
      '  transition: transform 0.12s ease, box-shadow 0.12s ease, background 0.12s ease;',
      '}',
      '.slm-sort-dir-btn:hover:not(:disabled) {',
      '  background: #fdfdfd;',
      '  transform: translate(-1px, -1px);',
      '  box-shadow: 3px 3px 0 #555555;',
      '}',
      '.slm-sort-dir-btn:active:not(:disabled) {',
      '  transform: translate(1px, 1px);',
      '  box-shadow: 1px 1px 0 #888888;',
      '}',
      '.slm-sort-dir-btn:disabled {',
      '  opacity: 0.45;',
      '  cursor: default;',
      '  box-shadow: none;',
      '}',
      '.slm-sort-dir-btn img {',
      '  width: 14px;',
      '  height: 14px;',
      '}',
      '.slm-downloaded-toggle {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '  padding: 6px 10px;',
      '  background: #ffffff;',
      '  border: 2px solid #333333;',
      '  border-radius: 6px;',
      '  font-size: 0.78rem;',
      '  font-weight: 600;',
      '  color: #222222;',
      '  cursor: pointer;',
      '  user-select: none;',
      '  white-space: nowrap;',
      '  flex-shrink: 0;',
      '}',
      '.slm-downloaded-toggle input {',
      '  accent-color: #5b8fcc;',
      '  cursor: pointer;',
      '  margin: 0;',
      '}',
      '.slm-filter-count {',
      '  font-size: 0.74rem;',
      '  font-weight: 700;',
      '  color: #555555;',
      '  white-space: nowrap;',
      '  display: none;',
      '}',
      '.slm-filter-count.is-visible {',
      '  display: inline;',
      '}',
      '.slm-empty-filter {',
      '  display: none;',
      '  flex-direction: column;',
      '  align-items: center;',
      '  justify-content: center;',
      '  gap: 10px;',
      '  padding: 26px 18px;',
      '  text-align: center;',
      '  background: #ffffff;',
      '  border: 2px dashed #888888;',
      '  border-radius: 10px;',
      '  color: #555555;',
      '  font-size: 0.84rem;',
      '  font-weight: 600;',
      '}',
      '.slm-empty-filter.is-visible {',
      '  display: flex;',
      '}',
      '.slm-mode-tabs {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '  padding: 10px 18px;',
      '  background: #f0f0ea;',
      '  border-bottom: 2px solid #333333;',
      '  flex-shrink: 0;',
      '}',
      '.slm-mode-tab {',
      '  background: #ffffff;',
      '  border: 2px solid #333333;',
      '  border-radius: 6px;',
      '  box-shadow: 2px 2px 0 #555555;',
      '  font-family: inherit;',
      '  font-size: 0.82rem;',
      '  font-weight: 700;',
      '  padding: 6px 14px;',
      '  cursor: pointer;',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 7px;',
      '  color: #222222;',
      '  user-select: none;',
      '  transition: transform 0.12s ease, box-shadow 0.12s ease, background 0.12s ease;',
      '}',
      '.slm-mode-tab:hover {',
      '  transform: translate(-1px, -1px);',
      '  box-shadow: 3px 3px 0 #555555;',
      '}',
      '.slm-mode-tab:active {',
      '  transform: translate(1px, 1px);',
      '  box-shadow: 1px 1px 0 #555555;',
      '}',
      '.slm-mode-tab.is-active {',
      '  background: #e2c96e;',
      '  color: #111111;',
      '}',
      '.slm-mode-tab img {',
      '  width: 14px;',
      '  height: 14px;',
      '}',
      '.slm-tab-panel {',
      '  display: none;',
      '  flex-direction: column;',
      '  flex: 1 0 auto;',
      '  min-height: 0;',
      '  overflow: visible;',
      '}',
      '.slm-tab-panel.is-active {',
      '  display: flex;',
      '}',
      '.slm-paused-banner {',
      '  display: none;',
      '  flex-direction: column;',
      '  gap: 8px;',
      '  padding: 10px 18px;',
      '  background: #fdf3d7;',
      '  border-bottom: 2px solid #333333;',
      '  flex-shrink: 0;',
      '}',
      '.slm-paused-banner.is-visible {',
      '  display: flex;',
      '}',
      '.slm-paused-row {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 10px;',
      '  flex-wrap: wrap;',
      '  background: #ffffff;',
      '  border: 2px solid #333333;',
      '  border-radius: 8px;',
      '  box-shadow: 2px 2px 0 #555555;',
      '  padding: 8px 12px;',
      '}',
      '.slm-paused-info {',
      '  display: flex;',
      '  flex-direction: column;',
      '  gap: 2px;',
      '  min-width: 180px;',
      '  flex: 1;',
      '}',
      '.slm-paused-title {',
      '  font-size: 0.82rem;',
      '  font-weight: 800;',
      '  color: #1e1e1e;',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '}',
      '.slm-paused-title img {',
      '  width: 14px;',
      '  height: 14px;',
      '}',
      '.slm-paused-meta {',
      '  font-size: 0.74rem;',
      '  font-weight: 600;',
      '  color: #555555;',
      '}',
      '.slm-paused-actions {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 6px;',
      '}',
      '.slm-progress-controls {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '}',
      '.slm-progress-controls .slm-progress-track {',
      '  flex: 1;',
      '}',
      '.slm-btn-pause {',
      '  padding: 4px 10px;',
      '  font-size: 0.74rem;',
      '  box-shadow: 2px 2px 0 #555555;',
      '}',
      '.slm-progress-metrics {',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  gap: 8px;',
      '  flex-wrap: wrap;',
      '  font-size: 0.7rem;',
      '  font-weight: 700;',
      '  color: #555555;',
      '  font-variant-numeric: tabular-nums;',
      '}',
      '.slm-progress-metrics-right {',
      '  display: inline-flex;',
      '  align-items: center;',
      '  gap: 8px;',
      '}',
      '.slm-metric-pill {',
      '  background: #f5f5f0;',
      '  border: 1.5px solid #333333;',
      '  border-radius: 4px;',
      '  padding: 1px 6px;',
      '  color: #333333;',
      '}',
      '.slm-metric-pill.is-speed {',
      '  background: #eef4fa;',
      '  border-color: #5b8fcc;',
      '  color: #2f5580;',
      '}',
      '.slm-metric-pill.is-eta {',
      '  background: #fdf3d7;',
      '  border-color: #8a6200;',
      '  color: #6b4700;',
      '}'
    ].join('\n');
    document.head.appendChild(styleEl);

    var overlay = document.createElement('div');
    overlay.id = 'slm-model-overlay';
    overlay.className = 'slm-modal-overlay';
    overlay.style.display = 'none';

    overlay.innerHTML = [
      '<div id="slm-model-dialog" class="slm-modal-dialog">',
      '  <div class="slm-modal-header">',
      '    <div class="slm-modal-header-left">',
      '      <img src="' + _resolveIconPath('sparkles.svg') + '" class="slm-modal-icon" alt="" />',
      '      <div>',
      '        <h3 class="slm-modal-title" data-i18n="slmModelManagerTitle">' + _t('slmModelManagerTitle', 'Offline Language Models (SLM AI)') + '</h3>',
      '        <p class="slm-modal-subtitle" data-i18n="slmModelManagerSubtitle">' + _t('slmModelManagerSubtitle', 'Download and switch local AI models for Board mind mapping, textual analysis, and Database autofill.') + '</p>',
      '      </div>',
      '    </div>',
      '    <button type="button" class="slm-modal-close-btn" data-slm-action="close" aria-label="' + _t('btnClose', 'Close') + '" title="' + _t('btnClose', 'Close') + '">',
      '      <img src="' + _resolveIconPath('close.svg') + '" alt="" />',
      '    </button>',
      '  </div>',
      '  <div class="slm-modal-footer">',
      '    <p class="slm-footer-note">',
      '      <img src="' + _resolveIconPath('lock.svg') + '" alt="" />',
      '      <span data-i18n="slmOfflinePrivacyNote">' + _t('slmOfflinePrivacyNote', '100% Offline AI. All text generation and database autofill run locally on your computer.') + '</span>',
      '    </p>',
      '    <div class="slm-footer-actions">',
      '      <button type="button" class="slm-btn" id="slm-reset-speed-btn" data-slm-action="reset-speed-stats" style="display:none;" title="' + _escapeHtml(_t('slmResetSpeedStatsTitle', 'Clear recorded tokens/second speed averages')) + '">',
      '        <img src="' + _resolveIconPath('trash.svg') + '" alt="" />',
      '        <span data-i18n="slmResetSpeedStatsBtn">' + _escapeHtml(_t('slmResetSpeedStatsBtn', 'Reset stats')) + '</span>',
      '      </button>',
      '      <button type="button" class="slm-btn" data-slm-action="open-folder" title="' + _t('slmOpenModelsFolder', 'Open Models Folder') + '">',
      '        <img src="' + _resolveIconPath('folder-open.svg') + '" alt="" />',
      '        <span data-i18n="slmOpenModelsFolder">' + _t('slmOpenModelsFolder', 'Models Folder') + '</span>',
      '      </button>',
      '      <button type="button" class="slm-btn" data-slm-action="refresh" title="' + _t('slmRefreshModels', 'Refresh List') + '">',
      '        <img src="' + _resolveIconPath('refresh.svg') + '" alt="" />',
      '      </button>',
      '      <button type="button" class="slm-btn" data-slm-action="close">',
      '        <span data-i18n="btnClose">' + _t('btnClose', 'Close') + '</span>',
      '      </button>',
      '    </div>',
      '  </div>',
      '  <div class="slm-mode-tabs" role="tablist">',
      '    <button type="button" class="slm-mode-tab is-active" id="slm-tab-btn-local" data-slm-action="switch-tab" data-slm-tab="local" role="tab" aria-selected="true">',
      '      <img src="' + _resolveIconPath('storage.svg') + '" alt="" />',
      '      <span data-i18n="slmTabLocalModels">' + _escapeHtml(_t('slmTabLocalModels', 'My Models')) + '</span>',
      '    </button>',
      '    <button type="button" class="slm-mode-tab" id="slm-tab-btn-hf" data-slm-action="switch-tab" data-slm-tab="hf" role="tab" aria-selected="false">',
      '      <img src="' + _resolveIconPath('globe.svg') + '" alt="" />',
      '      <span data-i18n="slmTabBrowseHf">' + _escapeHtml(_t('slmTabBrowseHf', 'Browse Hugging Face')) + '</span>',
      '    </button>',
      '  </div>',
      '  <div class="slm-llama-bar" id="slm-llama-bar">',
      '    <div class="slm-llama-row">',
      '      <div class="slm-llama-info">',
      '        <span class="slm-badge badge-gguf">llama.cpp</span>',
      '        <span id="slm-llama-status-text">' + _t('slmLlamaEngineChecking', 'Checking llama.cpp engine...') + '</span>',
      '      </div>',
      '      <div class="slm-footer-actions" id="slm-llama-actions">',
      '        <label class="slm-llama-ctx-wrap" id="slm-llama-ctx-wrap" style="display:none;" title="' + _escapeHtml(_t('slmLlamaContextSizeHint', 'Maximum prompt + response context window (-c). Larger values use more RAM/VRAM.')) + '">',
      '          <span data-i18n="slmLlamaContextSize">' + _t('slmLlamaContextSize', 'Context') + '</span>',
      '          <select id="slm-llama-ctx-select" class="slm-llama-ctx-select">',
      '            <option value="2048">2K (2048)</option>',
      '            <option value="4096" selected>4K (4096)</option>',
      '            <option value="8192">8K (8192)</option>',
      '            <option value="16384">16K (16384)</option>',
      '            <option value="32768">32K (32768)</option>',
      '            <option value="65536">64K (65536)</option>',
      '          </select>',
      '        </label>',
      '        <label class="slm-llama-cpu-toggle" id="slm-llama-cpu-wrap" style="display:none;" title="' + _escapeHtml(_t('slmLlamaCpuOnlyHint', 'Force CPU-only mode (-ngl 0) if Vulkan/GPU hangs or fails')) + '">',
      '          <input type="checkbox" id="slm-llama-cpu-checkbox" />',
      '          <span data-i18n="slmLlamaCpuOnly">' + _t('slmLlamaCpuOnly', 'CPU-only (disable GPU/Vulkan)') + '</span>',
      '        </label>',
      '        <button type="button" class="slm-btn slm-btn-download" id="slm-llama-dl-btn" data-slm-action="llama-download" style="display:none;">',
      '          <img src="' + _resolveIconPath('download.svg') + '" alt="" />',
      '          <span data-i18n="slmLlamaDownloadBtn">' + _t('slmLlamaDownloadBtn', 'Download Engine') + '</span>',
      '        </button>',
      '        <button type="button" class="slm-btn slm-btn-delete" id="slm-llama-del-btn" data-slm-action="llama-delete" style="display:none;" title="' + _escapeHtml(_t('slmLlamaRemoveBtn', 'Remove Engine')) + '">',
      '          <img src="' + _resolveIconPath('delete.svg') + '" alt="" />',
      '        </button>',
      '      </div>',
      '    </div>',
      '    <div class="slm-progress-wrap" id="slm-llama-progress">',
      '      <div class="slm-progress-track">',
      '        <div class="slm-progress-fill" id="slm-llama-fill"></div>',
      '      </div>',
      '      <div class="slm-progress-labels">',
      '        <span id="slm-llama-prog-status">' + _t('slmLlamaDownloading', 'Downloading llama.cpp engine...') + '</span>',
      '        <span id="slm-llama-pct">0%</span>',
      '      </div>',
      '    </div>',
      '  </div>',
      '  <div class="slm-hf-section">',
      '    <div class="slm-hf-toggle-row">',
      '      <button type="button" class="slm-btn" data-slm-action="hf-toggle">',
      '        <img src="' + _resolveIconPath('import.svg') + '" alt="" />',
      '        <span data-i18n="slmImportHfBtn">' + _t('slmImportHfBtn', 'Import from Hugging Face') + '</span>',
      '      </button>',
      '      <span class="slm-hf-hint" data-i18n="slmImportHfHint">' + _t('slmImportHfHint', 'Supports ONNX (onnx-community/*, Xenova/*) & GGUF (*-GGUF) repos') + '</span>',
      '    </div>',
      '    <div class="slm-hf-form" id="slm-hf-form">',
      '      <div class="slm-hf-row">',
      '        <input type="text" class="slm-hf-input" id="slm-hf-repo-input" placeholder="' + _escapeHtml(_t('slmImportHfPlaceholder', 'owner/model-name or https://huggingface.co/...')) + '" />',
      '        <button type="button" class="slm-btn slm-btn-primary" id="slm-hf-inspect-btn" data-slm-action="hf-inspect">',
      '          <span data-i18n="slmInspectRepoBtn">' + _t('slmInspectRepoBtn', 'Check Repo') + '</span>',
      '        </button>',
      '      </div>',
      '      <div class="slm-hf-status" id="slm-hf-status"></div>',
      '      <div class="slm-hf-variant-box" id="slm-hf-variant-box">',
      '        <div class="slm-hf-row">',
      '          <div style="flex:1;min-width:180px;display:flex;flex-direction:column;gap:4px;">',
      '            <label class="slm-hf-field-label" for="slm-hf-variant-select" data-i18n="slmSelectVariantLabel">' + _t('slmSelectVariantLabel', 'ONNX Variant') + '</label>',
      '            <select class="slm-hf-select" id="slm-hf-variant-select"></select>',
      '          </div>',
      '          <div style="flex:1;min-width:160px;display:flex;flex-direction:column;gap:4px;">',
      '            <label class="slm-hf-field-label" for="slm-hf-name-input" data-i18n="slmDisplayNameLabel">' + _t('slmDisplayNameLabel', 'Display Name') + '</label>',
      '            <input type="text" class="slm-hf-input" id="slm-hf-name-input" />',
      '          </div>',
      '        </div>',
      '        <div class="slm-hf-row" id="slm-hf-mmproj-row" style="display:none;">',
      '          <div style="flex:1;min-width:200px;display:flex;flex-direction:column;gap:4px;">',
      '            <label class="slm-hf-field-label" for="slm-hf-mmproj-select" data-i18n="slmMmprojLabel">' + _t('slmMmprojLabel', 'Multimodal Projector (mmproj)') + '</label>',
      '            <select class="slm-hf-select" id="slm-hf-mmproj-select"></select>',
      '          </div>',
      '        </div>',
      '        <div class="slm-hf-row" style="justify-content:flex-end;">',
      '          <button type="button" class="slm-btn slm-btn-download" id="slm-hf-import-btn" data-slm-action="hf-import">',
      '            <img src="' + _resolveIconPath('download.svg') + '" alt="" />',
      '            <span data-i18n="slmDownloadImportBtn">' + _t('slmDownloadImportBtn', 'Download & Import') + '</span>',
      '          </button>',
      '        </div>',
      '      </div>',
      '      <div class="slm-progress-wrap" id="slm-hf-progress">',
      '        <div class="slm-progress-controls">',
      '          <div class="slm-progress-track">',
      '            <div class="slm-progress-fill" id="slm-hf-fill"></div>',
      '          </div>',
      '          <button type="button" class="slm-btn slm-btn-pause" id="slm-hf-pause-btn" data-slm-action="hf-pause">',
      '            <img src="' + _resolveIconPath('pause.svg') + '" alt="" />',
      '            <span data-i18n="slmPauseDownloadBtn">' + _escapeHtml(_t('slmPauseDownloadBtn', 'Pause')) + '</span>',
      '          </button>',
      '        </div>',
      '        <div class="slm-progress-labels">',
      '          <span id="slm-hf-prog-status">' + _t('slmDownloading', 'Downloading Language Model...') + '</span>',
      '          <span id="slm-hf-pct">0%</span>',
      '        </div>',
      '        <div class="slm-progress-metrics" id="slm-hf-metrics">',
      '          <span class="slm-metric-pill" id="slm-hf-size"></span>',
      '          <span class="slm-progress-metrics-right">',
      '            <span class="slm-metric-pill is-speed" id="slm-hf-speed"></span>',
      '            <span class="slm-metric-pill is-eta" id="slm-hf-eta"></span>',
      '          </span>',
      '        </div>',
      '      </div>',
      '    </div>',
      '  </div>',
      '  <div class="slm-tab-panel is-active" id="slm-local-tab-panel">',
      '  <div class="slm-paused-banner" id="slm-paused-downloads-banner"></div>',
      '  <div class="slm-filter-bar" id="slm-filter-bar">',
      '    <div class="slm-search-wrap">',
      '      <img src="' + _resolveIconPath('search.svg') + '" class="slm-search-icon" alt="" />',
      '      <input type="text" class="slm-search-input" id="slm-search-input" data-i18n-placeholder="slmSearchPlaceholder" placeholder="' + _escapeHtml(_t('slmSearchPlaceholder', 'Search models...')) + '" aria-label="' + _escapeHtml(_t('slmSearchPlaceholder', 'Search models...')) + '" />',
      '      <button type="button" class="slm-search-clear" id="slm-search-clear" data-slm-action="clear-search" aria-label="' + _escapeHtml(_t('slmClearSearch', 'Clear search')) + '" title="' + _escapeHtml(_t('slmClearSearch', 'Clear search')) + '">',
      '        <img src="' + _resolveIconPath('close.svg') + '" alt="" />',
      '      </button>',
      '    </div>',
      '    <div class="slm-size-filter-wrap">',
      '      <img src="' + _resolveIconPath('filter.svg') + '" class="slm-size-filter-icon" alt="" />',
      '      <select class="slm-size-select" id="slm-size-filter" aria-label="' + _escapeHtml(_t('slmFilterSizeLabel', 'Filter by size')) + '">',
      '        <option value="all" data-i18n="slmSizeAll">' + _escapeHtml(_t('slmSizeAll', 'All sizes')) + '</option>',
      '        <option value="small" data-i18n="slmSizeSmall">' + _escapeHtml(_t('slmSizeSmall', 'Small (< 600 MB)')) + '</option>',
      '        <option value="medium" data-i18n="slmSizeMedium">' + _escapeHtml(_t('slmSizeMedium', 'Medium (600 MB - 1.5 GB)')) + '</option>',
      '        <option value="large" data-i18n="slmSizeLarge">' + _escapeHtml(_t('slmSizeLarge', 'Large (> 1.5 GB)')) + '</option>',
      '      </select>',
      '    </div>',
      '    <div class="slm-sort-wrap">',
      '      <img src="' + _resolveIconPath('order.svg') + '" class="slm-size-filter-icon" alt="" />',
      '      <select class="slm-size-select" id="slm-sort-select" aria-label="' + _escapeHtml(_t('slmSortLabel', 'Sort models')) + '" title="' + _escapeHtml(_t('slmSortLabel', 'Sort models')) + '">',
      '        <option value="default" data-i18n="slmSortDefault">' + _escapeHtml(_t('slmSortDefault', 'Default order')) + '</option>',
      '        <option value="size" data-i18n="slmSortBySize">' + _escapeHtml(_t('slmSortBySize', 'File size')) + '</option>',
      '        <option value="speed" data-i18n="slmSortBySpeed">' + _escapeHtml(_t('slmSortBySpeed', 'Token speed')) + '</option>',
      '        <option value="params" data-i18n="slmSortByParams">' + _escapeHtml(_t('slmSortByParams', 'Parameters')) + '</option>',
      '      </select>',
      '      <button type="button" class="slm-sort-dir-btn" id="slm-sort-dir-btn" data-slm-action="toggle-sort-dir" disabled aria-label="' + _escapeHtml(_t('slmSortAsc', 'Ascending')) + '" title="' + _escapeHtml(_t('slmSortAsc', 'Ascending')) + '">',
      '        <img src="' + _resolveIconPath('arrow-up.svg') + '" id="slm-sort-dir-icon" alt="" />',
      '      </button>',
      '    </div>',
      '    <label class="slm-downloaded-toggle" id="slm-downloaded-toggle">',
      '      <input type="checkbox" id="slm-downloaded-only" />',
      '      <span data-i18n="slmFilterDownloadedOnly">' + _escapeHtml(_t('slmFilterDownloadedOnly', 'Already downloaded')) + '</span>',
      '    </label>',
      '    <span class="slm-filter-count" id="slm-filter-count"></span>',
      '  </div>',
      '  <div class="slm-modal-body" id="slm-models-list"></div>',
      '  </div>',
      '  <div class="slm-tab-panel" id="slm-hf-browse-panel"></div>',
      '</div>'
    ].join('\n');

    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) {
        if (_activeDownloadModelId || _llamaEngineBusy) return;
        closeSlmModelManager();
      }
    });

    document.body.appendChild(overlay);

    var dialogEl = overlay.querySelector('#slm-model-dialog');
    if (dialogEl) {
      dialogEl.addEventListener('click', function (e) {
        var actionBtn = e.target.closest('[data-slm-action]');
        if (!actionBtn) return;
        var act = actionBtn.getAttribute('data-slm-action');
        var modelId = actionBtn.getAttribute('data-model-id') || '';
        if (act === 'close') {
          closeSlmModelManager();
        } else if (act === 'open-folder') {
          if (global.Desktop && typeof global.Desktop.slmOpenModelsDir === 'function') {
            global.Desktop.slmOpenModelsDir();
          }
        } else if (act === 'refresh') {
          _renderModelsList();
        } else if (act === 'reset-speed-stats') {
          _handleResetSpeedStats();
        } else if (act === 'clear-search') {
          _slmSearchQuery = '';
          var sInput = _getEl('slm-search-input');
          if (sInput) {
            sInput.value = '';
            sInput.focus();
          }
          _applyModelFilters();
        } else if (act === 'clear-filters') {
          _slmSearchQuery = '';
          _slmSizeFilter = 'all';
          _slmDownloadedOnly = false;
          var searchEl = _getEl('slm-search-input');
          if (searchEl) searchEl.value = '';
          var sizeEl = _getEl('slm-size-filter');
          if (sizeEl) sizeEl.value = 'all';
          var dlOnlyEl = _getEl('slm-downloaded-only');
          if (dlOnlyEl) dlOnlyEl.checked = false;
          _saveChooserPrefs();
          _applyModelFilters();
        } else if (act === 'toggle-sort-dir') {
          if (_slmSortBy === 'default') return;
          _slmSortDir = (_slmSortDir === 'asc') ? 'desc' : 'asc';
          _saveChooserPrefs();
          _updateSortDirButtonUI();
          _applyModelSort();
        } else if (act === 'hf-toggle') {
          _toggleHfImportPanel();
        } else if (act === 'switch-tab') {
          var tabName = actionBtn.getAttribute('data-slm-tab') || 'local';
          _switchSlmModalTab(tabName);
        } else if (act === 'hf-inspect') {
          _inspectHfRepoFromModal();
        } else if (act === 'hf-import') {
          _importHfModelFromModal();
        } else if (act === 'hf-pause') {
          if (_activeDownloadModelId) _pauseDownloadFromModal(_activeDownloadModelId);
        } else if (act === 'pause-download' && modelId) {
          _pauseDownloadFromModal(modelId);
        } else if (act === 'resume-download' && modelId) {
          _resumeDownloadFromModal(modelId);
        } else if (act === 'discard-download' && modelId) {
          _discardDownloadFromModal(modelId);
        } else if (act === 'llama-download') {
          _downloadLlamaEngineFromModal();
        } else if (act === 'llama-delete') {
          _deleteLlamaEngineFromModal();
        } else if (act === 'select' && modelId) {
          slmManagerSelectModel(modelId);
        } else if (act === 'download' && modelId) {
          slmManagerDownloadModel(modelId);
        } else if (act === 'delete' && modelId) {
          slmManagerDeleteModel(modelId);
        } else if (act === 'rename' && modelId) {
          slmManagerRenameModel(modelId);
        }
      });
    }

    var searchInput = _getEl('slm-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', function () {
        _slmSearchQuery = searchInput.value || '';
        if (_slmFilterRaf) return;
        _slmFilterRaf = requestAnimationFrame(function () {
          _slmFilterRaf = null;
          _applyModelFilters();
        });
      });
    }

    var sizeSelect = _getEl('slm-size-filter');
    if (sizeSelect) {
      sizeSelect.value = _slmSizeFilter;
      sizeSelect.addEventListener('change', function () {
        _slmSizeFilter = sizeSelect.value || 'all';
        _saveChooserPrefs();
        _applyModelFilters();
      });
    }

    var sortSelect = _getEl('slm-sort-select');
    if (sortSelect) {
      sortSelect.value = _slmSortBy;
      sortSelect.addEventListener('change', function () {
        _slmSortBy = sortSelect.value || 'default';
        if (_slmSortBy === 'speed') {
          _slmSortDir = 'desc';
        } else {
          _slmSortDir = 'asc';
        }
        _saveChooserPrefs();
        _updateSortDirButtonUI();
        _applyModelSort();
      });
    }

    var downloadedCheckbox = _getEl('slm-downloaded-only');
    if (downloadedCheckbox) {
      downloadedCheckbox.checked = Boolean(_slmDownloadedOnly);
      downloadedCheckbox.addEventListener('change', function () {
        _slmDownloadedOnly = Boolean(downloadedCheckbox.checked);
        _saveChooserPrefs();
        _applyModelFilters();
      });
    }
    _updateSortDirButtonUI();

    var cpuCheckbox = _getEl('slm-llama-cpu-checkbox');
    if (cpuCheckbox) {
      cpuCheckbox.addEventListener('change', async function () {
        var isCpu = Boolean(cpuCheckbox.checked);
        if (global.Desktop && typeof global.Desktop.slmSetDevice === 'function') {
          try {
            await global.Desktop.slmSetDevice(isCpu ? 'cpu' : 'auto');
            if (typeof global.Desktop.slmHostRequest === 'function') {
              global.Desktop.slmHostRequest({ type: 'terminate' }).catch(function () {});
            }
          } catch (_) {}
        }
      });
    }

    var ctxSelect = _getEl('slm-llama-ctx-select');
    if (ctxSelect) {
      ctxSelect.addEventListener('change', async function () {
        var nextCtx = Number(ctxSelect.value) || 4096;
        if (global.Desktop && typeof global.Desktop.slmSetContextSize === 'function') {
          try {
            await global.Desktop.slmSetContextSize(nextCtx);
            if (typeof global.Desktop.slmHostRequest === 'function') {
              global.Desktop.slmHostRequest({ type: 'terminate' }).catch(function () {});
            }
          } catch (_) {}
        }
      });
    }

    if (global.SidePanelController && !global.SlmModelSidePanel) {
      global.SlmModelSidePanel = global.SidePanelController.register({
        appId: 'slm-model-manager',
        storagePrefix: 'cmt-sp-slm',
        navSelector: '#app-nav, header',
        minWidth: 380,
        defaultWidth: 640,
        defaultMode: 'modal',
        showSwitchStrip: false,
        panels: [{
          id: 'slm-models',
          overlayId: 'slm-model-overlay',
          panelId: 'slm-model-dialog',
          headerSelector: '.slm-modal-header',
          icon: _resolveIconPath('sparkles.svg'),
          labelKey: 'slmModelManagerTitle',
          fallbackLabel: 'Offline Language Models (SLM AI)',
          isOpen: function (ov) {
            return Boolean(ov && ov.style.display !== 'none' && ov.style.visibility !== 'hidden');
          },
          openFn: function () {
            openSlmModelManager(_slmModalActiveOptions || {});
          },
          closeFn: function () {
            closeSlmModelManager();
          }
        }]
      });
    }
  }

  function _formatSpeedChip(entry, maxSamples) {
    if (!entry || !entry.count || !isFinite(entry.avg) || entry.avg <= 0) return null;
    var limit = maxSamples || 20;
    var unit = _t('slmTokPerSecUnit', 'tok/s');
    var valueText = entry.avg.toFixed(1) + ' ' + unit + ' (' + entry.count + ')';
    var tooltipTpl = _t('slmMeasuredSpeedTooltip', 'Average: {avg} {unit} | Min: {min} | Max: {max} | Last: {last} ({count}/{maxSamples} runs)');
    var tooltip = tooltipTpl
      .replace('{avg}', entry.avg.toFixed(1))
      .replace('{unit}', unit)
      .replace('{min}', (entry.min || 0).toFixed(1))
      .replace('{max}', (entry.max || 0).toFixed(1))
      .replace('{last}', (entry.last || 0).toFixed(1))
      .replace('{count}', String(entry.count))
      .replace('{maxSamples}', String(limit));
    return { valueText: valueText, tooltip: tooltip };
  }

  function _updateSpeedChipsInPlace(stats) {
    _cachedSpeedStats = stats || { version: 1, maxSamples: 20, minTokens: 5, models: {} };
    var modelsMap = (_cachedSpeedStats && _cachedSpeedStats.models) ? _cachedSpeedStats.models : {};
    var maxSamples = (_cachedSpeedStats && _cachedSpeedStats.maxSamples) || 20;
    var hasAny = Object.keys(modelsMap).length > 0;

    var resetBtn = _getEl('slm-reset-speed-btn');
    if (resetBtn) {
      resetBtn.style.display = hasAny ? 'inline-flex' : 'none';
    }

    var chipsRoot = _getEl('slm-models-list') || document;
    var chips = chipsRoot.querySelectorAll('[data-speed-model-id]');
    for (var i = 0; i < chips.length; i++) {
      var chip = chips[i];
      var mId = chip.getAttribute('data-speed-model-id') || '';
      var entry = modelsMap[mId];
      var formatted = _formatSpeedChip(entry, maxSamples);
      var valEl = chip.querySelector('.slm-measured-val');
      var card = chip.closest('.slm-model-card');
      if (card) {
        var tpsVal = (entry && entry.count && isFinite(entry.avg) && entry.avg > 0) ? String(entry.avg) : '';
        card.setAttribute('data-slm-measured-tps', tpsVal);
      }
      if (formatted) {
        chip.classList.remove('is-hidden');
        chip.setAttribute('title', formatted.tooltip);
        if (valEl) valEl.textContent = formatted.valueText;
      } else {
        chip.classList.add('is-hidden');
        chip.removeAttribute('title');
        if (valEl) valEl.textContent = '';
      }
    }
    if (_slmSortBy === 'speed') {
      _applyModelSort();
    }
  }

  async function _handleResetSpeedStats() {
    var ok = true;
    if (typeof global.showConfirm === 'function') {
      ok = await global.showConfirm(_t('slmResetSpeedStatsConfirm', 'Reset all recorded tokens/second speed averages?'));
    }
    if (!ok) return;
    var nextStats = { version: 1, maxSamples: 20, minTokens: 5, models: {} };
    if (global.SlmService && typeof global.SlmService.resetSpeedStats === 'function') {
      try {
        nextStats = await global.SlmService.resetSpeedStats('');
      } catch (_) {}
    }
    _updateSpeedChipsInPlace(nextStats);
    if (typeof global.showToast === 'function') {
      global.showToast(_t('slmResetSpeedStatsDone', 'AI speed stats reset.'));
    }
  }

  function _bindSpeedStatsListener() {
    if (_speedStatsUnsub) return;
    if (global.SlmService && typeof global.SlmService.onSpeedStatsChange === 'function') {
      _speedStatsUnsub = global.SlmService.onSpeedStatsChange(function (stats) {
        _updateSpeedChipsInPlace(stats);
      });
    }
  }

  var _pausedDownloadsMap = {};

  function _formatBytesMb(bytes) {
    var b = Math.max(0, Number(bytes) || 0);
    if (b >= 1024 * 1024 * 1024) return (b / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
    if (b >= 1024 * 1024) return (b / (1024 * 1024)).toFixed(1) + ' MB';
    if (b >= 1024) return Math.round(b / 1024) + ' KB';
    return Math.round(b) + ' B';
  }

  function _formatDurationEta(seconds) {
    var s = Math.max(0, Math.round(Number(seconds) || 0));
    if (s >= 3600) {
      var h = Math.floor(s / 3600);
      var m = Math.floor((s % 3600) / 60);
      return h + 'h ' + (m < 10 ? '0' : '') + m + 'm';
    }
    if (s >= 60) {
      var mins = Math.floor(s / 60);
      var secs = s % 60;
      return mins + 'm ' + (secs < 10 ? '0' : '') + secs + 's';
    }
    return s + 's';
  }

  function _createDownloadSpeedTracker() {
    return {
      lastTime: 0,
      lastBytes: 0,
      emaBps: 0,
      initialized: false
    };
  }

  function _applyDownloadProgressUI(els, prog, tracker) {
    if (!prog) return;
    var pct = Math.max(0, Math.min(100, Number(prog.percent) || 0));
    if (els.fill) els.fill.style.width = pct + '%';
    if (els.pct) els.pct.textContent = (pct >= 100 || pct === 0 ? Math.round(pct) : pct.toFixed(1)) + '%';

    if (els.status) {
      if (prog.phase === 'paused') {
        els.status.textContent = _t('slmDownloadPausedStatus', 'Download paused');
      } else if (prog.phase === 'extracting') {
        els.status.textContent = _t('slmExtracting', 'Verifying model files...');
      } else if (prog.currentFile) {
        els.status.textContent = _t('slmDownloading', 'Downloading AI Model...') + ' (' + prog.currentFile + ')';
      } else {
        els.status.textContent = _t('slmDownloading', 'Downloading AI Model...');
      }
    }

    var loaded = Number(prog.loadedBytes) || 0;
    var total = Number(prog.totalBytes) || 0;
    if (els.size) {
      if (total > 0) {
        els.size.textContent = _formatBytesMb(loaded) + ' / ' + _formatBytesMb(total);
        els.size.style.display = '';
      } else if (loaded > 0) {
        els.size.textContent = _formatBytesMb(loaded);
        els.size.style.display = '';
      } else {
        els.size.style.display = 'none';
      }
    }

    if (prog.phase !== 'downloading') {
      if (els.speed) els.speed.style.display = 'none';
      if (els.eta) els.eta.style.display = 'none';
      return;
    }

    if (tracker) {
      var now = Date.now();
      if (!tracker.initialized) {
        tracker.initialized = true;
        tracker.lastTime = now;
        tracker.lastBytes = loaded;
      } else {
        var dtSec = (now - tracker.lastTime) / 1000;
        var dBytes = loaded - tracker.lastBytes;
        if (dtSec >= 0.3) {
          if (dBytes >= 0) {
            var instBps = dBytes / dtSec;
            tracker.emaBps = tracker.emaBps > 0 ? (tracker.emaBps * 0.65 + instBps * 0.35) : instBps;
          }
          tracker.lastTime = now;
          tracker.lastBytes = loaded;
        }
      }

      if (els.speed) {
        if (tracker.emaBps > 0) {
          els.speed.textContent = _t('slmDlSpeedPerSec', '{speed}/s').replace('{speed}', _formatBytesMb(tracker.emaBps));
          els.speed.style.display = '';
        } else {
          els.speed.textContent = '--';
          els.speed.style.display = '';
        }
      }

      if (els.eta) {
        if (tracker.emaBps > 1024 && total > loaded) {
          var remainingSec = (total - loaded) / tracker.emaBps;
          els.eta.textContent = _t('slmDlEtaLeft', '{eta} left').replace('{eta}', _formatDurationEta(remainingSec));
          els.eta.style.display = '';
        } else if (total > 0 && loaded >= total) {
          els.eta.style.display = 'none';
        } else {
          els.eta.textContent = _t('slmDlCalculatingEta', 'Calculating...');
          els.eta.style.display = '';
        }
      }
    }
  }

  async function _refreshPausedDownloadsBanner() {
    var banner = _getEl('slm-paused-downloads-banner');
    var list = [];
    if (global.SlmService && typeof global.SlmService.listPausedDownloads === 'function') {
      list = await global.SlmService.listPausedDownloads();
    } else if (global.Desktop && typeof global.Desktop.slmListPausedDownloads === 'function') {
      try {
        var r = await global.Desktop.slmListPausedDownloads();
        list = (r && r.ok && Array.isArray(r.downloads)) ? r.downloads : [];
      } catch (_) {}
    }

    _pausedDownloadsMap = {};
    list.forEach(function (item) {
      if (item && item.modelId) _pausedDownloadsMap[item.modelId] = item;
    });

    if (!banner) return;
    if (!list.length) {
      banner.classList.remove('is-visible');
      banner.textContent = '';
      return;
    }

    banner.textContent = '';
    var frag = document.createDocumentFragment();
    list.forEach(function (item) {
      var row = document.createElement('div');
      row.className = 'slm-paused-row';
      var pct = Math.max(0, Math.min(99.9, Number(item.percent) || 0));
      var metaText = _t('slmPausedDownloadMeta', '{loaded} / {total} ({pct}%)')
        .replace('{loaded}', _formatBytesMb(item.loadedBytes))
        .replace('{total}', _formatBytesMb(item.totalBytes))
        .replace('{pct}', pct.toFixed(1));
      var safeId = _escapeHtml(item.modelId);
      row.innerHTML = [
        '<div class="slm-paused-info">',
        '  <div class="slm-paused-title">',
        '    <img src="' + _resolveIconPath('pause.svg') + '" alt="" />',
        '    <span>' + _escapeHtml(_t('slmPausedDownloadTitle', 'Paused download:')) + ' ' + _escapeHtml(item.displayName || item.modelId) + '</span>',
        '  </div>',
        '  <div class="slm-paused-meta">' + _escapeHtml(metaText) + '</div>',
        '</div>',
        '<div class="slm-paused-actions">',
        '  <button type="button" class="slm-btn slm-btn-download" data-slm-action="resume-download" data-model-id="' + safeId + '">',
        '    <img src="' + _resolveIconPath('play.svg') + '" alt="" />',
        '    <span>' + _escapeHtml(_t('slmResumeDownloadBtn', 'Resume')) + '</span>',
        '  </button>',
        '  <button type="button" class="slm-btn slm-btn-delete" data-slm-action="discard-download" data-model-id="' + safeId + '" title="' + _escapeHtml(_t('slmDiscardDownloadBtn', 'Discard')) + '">',
        '    <img src="' + _resolveIconPath('trash.svg') + '" alt="" />',
        '  </button>',
        '</div>'
      ].join('');
      frag.appendChild(row);
    });
    banner.appendChild(frag);
    banner.classList.add('is-visible');
  }

  async function _pauseDownloadFromModal(modelId) {
    if (!modelId) return;
    try {
      if (global.SlmService && typeof global.SlmService.pauseDownload === 'function') {
        await global.SlmService.pauseDownload(modelId);
      } else if (global.Desktop && typeof global.Desktop.slmPauseDownload === 'function') {
        await global.Desktop.slmPauseDownload(modelId);
      }
      var pauseBtn = _getEl('slm-pause-btn-' + modelId);
      if (pauseBtn) pauseBtn.disabled = true;
      var hfPauseBtn = _getEl('slm-hf-pause-btn');
      if (hfPauseBtn && _activeDownloadModelId === modelId) hfPauseBtn.disabled = true;
    } catch (err) {
      if (typeof global.showToast === 'function') {
        global.showToast((err && err.message) || String(err), true);
      }
    }
  }

  async function _resumeDownloadFromModal(modelId) {
    if (_activeDownloadModelId || !modelId) return;
    _activeDownloadModelId = modelId;

    var hasCardProgress = Boolean(_getEl('slm-progress-' + modelId));
    var progWrap = hasCardProgress ? _getEl('slm-progress-' + modelId) : _getEl('slm-hf-progress');
    var progEls = {
      fill: hasCardProgress ? _getEl('slm-fill-' + modelId) : _getEl('slm-hf-fill'),
      status: hasCardProgress ? _getEl('slm-status-' + modelId) : _getEl('slm-hf-prog-status'),
      pct: hasCardProgress ? _getEl('slm-pct-' + modelId) : _getEl('slm-hf-pct'),
      size: hasCardProgress ? _getEl('slm-size-' + modelId) : _getEl('slm-hf-size'),
      speed: hasCardProgress ? _getEl('slm-speed-' + modelId) : _getEl('slm-hf-speed'),
      eta: hasCardProgress ? _getEl('slm-eta-' + modelId) : _getEl('slm-hf-eta')
    };
    var speedTracker = _createDownloadSpeedTracker();
    var pauseBtn = hasCardProgress ? _getEl('slm-pause-btn-' + modelId) : _getEl('slm-hf-pause-btn');
    var dlBtn = _getEl('slm-dl-btn-' + modelId);

    if (!hasCardProgress) {
      _toggleHfImportPanel(true);
    }
    if (progWrap) progWrap.style.display = 'flex';
    if (pauseBtn) pauseBtn.disabled = false;
    if (dlBtn) dlBtn.disabled = true;

    try {
      var res = null;
      var onProg = function (prog) {
        _applyDownloadProgressUI(progEls, prog, speedTracker);
      };

      if (global.SlmService && typeof global.SlmService.resumeDownload === 'function') {
        res = await global.SlmService.resumeDownload(modelId, onProg);
      } else {
        throw new Error('SlmService resume API unavailable');
      }

      if (res && res.paused) {
        _activeDownloadModelId = null;
        if (progWrap) progWrap.style.display = 'none';
        if (dlBtn) dlBtn.disabled = false;
        if (typeof global.showToast === 'function') {
          global.showToast(_t('slmDownloadPausedToast', 'Model download paused. You can resume anytime.'));
        }
        await _renderModelsList();
        return;
      }

      _activeDownloadModelId = null;
      if (global.SlmService && typeof global.SlmService.listAvailableModels === 'function') {
        await global.SlmService.listAvailableModels();
      }
      if (!hasCardProgress) {
        if (progWrap) progWrap.style.display = 'none';
        _toggleHfImportPanel(false);
        _switchSlmModalTab('local');
      }
      await slmManagerSelectModel(modelId);
    } catch (err) {
      _activeDownloadModelId = null;
      if (progWrap) progWrap.style.display = 'none';
      if (dlBtn) dlBtn.disabled = false;
      if (typeof global.showToast === 'function') {
        global.showToast(_t('slmDownloadFailed', 'AI model download failed') + ': ' + (err.message || err), true);
      }
      await _refreshPausedDownloadsBanner();
    }
  }

  async function _discardDownloadFromModal(modelId) {
    if (!modelId) return;
    var ok = true;
    if (typeof global.showConfirm === 'function') {
      ok = await global.showConfirm(_t('slmDiscardDownloadConfirm', 'Discard this paused download and delete its partial files?'));
    }
    if (!ok) return;
    try {
      if (global.SlmService && typeof global.SlmService.discardDownload === 'function') {
        await global.SlmService.discardDownload(modelId);
      } else if (global.Desktop && typeof global.Desktop.slmDiscardDownload === 'function') {
        await global.Desktop.slmDiscardDownload(modelId);
      }
      if (typeof global.showToast === 'function') {
        global.showToast(_t('slmDiscardDownloadDone', 'Paused download discarded.'));
      }
      await _renderModelsList();
    } catch (err) {
      if (typeof global.showToast === 'function') {
        global.showToast((err && err.message) || String(err), true);
      }
    }
  }

  async function _renderModelsList() {
    _refreshLlamaEngineBar();
    _bindSpeedStatsListener();
    await _refreshPausedDownloadsBanner();
    var container = _getEl('slm-models-list');
    if (!container) return;

    var result;
    if (global.SlmService && typeof global.SlmService.listAvailableModels === 'function') {
      result = await global.SlmService.listAvailableModels();
    } else if (global.Desktop && typeof global.Desktop.slmListModels === 'function') {
      result = await global.Desktop.slmListModels();
    } else {
      result = { ok: true, activeModel: '', models: [] };
    }

    if (global.SlmService && typeof global.SlmService.getSpeedStats === 'function') {
      try {
        _cachedSpeedStats = await global.SlmService.getSpeedStats();
      } catch (_) {}
    }

    var models = (result && result.models) || [];
    var activeModelId = (result && result.activeModel) || (global.SlmService && global.SlmService.getActiveModel()) || '';

    _cachedModelsMap = {};
    models.forEach(function (item) {
      if (item && item.id) _cachedModelsMap[item.id] = item;
    });

    container.innerHTML = '';

    var minReqParamsB = (_slmModalActiveOptions && typeof _slmModalActiveOptions.recommendedMinParamsB === 'number')
      ? _slmModalActiveOptions.recommendedMinParamsB
      : null;

    if (minReqParamsB !== null) {
      var minReqLabel = minReqParamsB < 1 ? (Math.round(minReqParamsB * 1000) + 'M') : ((Math.round(minReqParamsB * 10) / 10) + 'B');
      var thresholdBar = document.createElement('div');
      thresholdBar.className = 'slm-task-threshold-bar';
      thresholdBar.innerHTML = '<img src="' + _resolveIconPath('warning.svg') + '" alt="" /><span>' +
        _escapeHtml(_t('slmTaskThresholdBanner', 'Current task recommends at least {minParams} parameters to reduce hallucinations.').replace('{minParams}', minReqLabel)) +
        '</span>';
      container.appendChild(thresholdBar);
    }

    models.forEach(function (m, idx) {
      var isActive = Boolean(activeModelId && m.id === activeModelId && m.isInstalled);
      var card = document.createElement('div');
      card.className = 'slm-model-card' + (isActive ? ' is-active' : '');
      card.id = 'slm-card-' + m.id;

      if (_slmModalActiveOptions && _slmModalActiveOptions.highlightModelId === m.id) {
        card.classList.add('highlighted');
      }

      var badgeClass = 'badge-download';
      var badgeText = _t('slmNotInstalled', 'Download Available');
      if (isActive) {
        badgeClass = 'badge-active';
        badgeText = _t('slmActive', 'Active');
      } else if (m.isCustom) {
        badgeClass = 'badge-custom';
        badgeText = _t('slmCustomBadge', 'Custom');
      } else if (m.isInstalled) {
        badgeClass = 'badge-installed';
        badgeText = _t('slmInstalled', 'Installed');
      }

      var descText = '';
      if (m.isCustom) {
        descText = m.description || _t('slmCustomModelDesc', 'Manually installed local ONNX model.');
      } else {
        var descKey = m.descriptionKey || (m.id === 'slm-ultra' ? 'slmUltraFastDesc' : (m.id === 'slm-fast' ? 'slmFastDesc' : (m.id === 'slm-balanced' ? 'slmBalancedDesc' : 'slmDeepDesc')));
        var defaultDesc = m.id === 'slm-ultra'
          ? 'Ultra-compact model (~370 MB, ~450 MB RAM). Highest token generation speed (~15–20 tok/s). Perfect for quick brainstorming, word definitions, and fast autofill.'
          : (m.id === 'slm-fast'
            ? 'Ultra-fast multilingual model (EN, FR, DE, IT). Ideal for instant node expansion, lexical fields, and quick autofill on any laptop.'
            : (m.id === 'slm-balanced'
              ? 'Recommended balance of speed and reasoning. Great for multi-field JSON database autofill, cohesive paragraphs, and gap-fills.'
              : 'Deep instruction model for nuanced literary analysis, thematic bridging, and rich pedagogical explanations.'));
        descText = _t(descKey, defaultDesc);
      }

      var actionsHtml = '';
      if (isActive) {
        actionsHtml = [
          '<button type="button" class="slm-btn slm-btn-active-state" disabled>',
          '  <img src="' + _resolveIconPath('check.svg') + '" alt="" />',
          '  <span>' + _t('slmActive', 'Active') + '</span>',
          '</button>',
          '<button type="button" class="slm-btn slm-btn-rename" data-slm-action="rename" data-model-id="' + m.id + '" title="' + _escapeHtml(_t('slmRenameModelBtn', 'Rename Model')) + '">',
          '  <img src="' + _resolveIconPath('edit.svg') + '" alt="" />',
          '</button>',
          '<button type="button" class="slm-btn slm-btn-delete" data-slm-action="delete" data-model-id="' + m.id + '" title="' + _t('slmDeleteModelBtn', 'Delete Model') + '">',
          '  <img src="' + _resolveIconPath('delete.svg') + '" alt="" />',
          '</button>'
        ].join('');
      } else if (m.isInstalled) {
        actionsHtml = [
          '<button type="button" class="slm-btn slm-btn-primary" data-slm-action="select" data-model-id="' + m.id + '">',
          '  <span>' + _t('slmSelectModel', 'Select as Active') + '</span>',
          '</button>',
          '<button type="button" class="slm-btn slm-btn-rename" data-slm-action="rename" data-model-id="' + m.id + '" title="' + _escapeHtml(_t('slmRenameModelBtn', 'Rename Model')) + '">',
          '  <img src="' + _resolveIconPath('edit.svg') + '" alt="" />',
          '</button>',
          '<button type="button" class="slm-btn slm-btn-delete" data-slm-action="delete" data-model-id="' + m.id + '" title="' + _t('slmDeleteModelBtn', 'Delete Model') + '">',
          '  <img src="' + _resolveIconPath('delete.svg') + '" alt="" />',
          '</button>'
        ].join('');
      } else {
        if (m.webDisabled) {
          actionsHtml = '<span style="font-size:0.75rem;color:#666666;font-weight:700;">' + _t('slmDesktopOnly', 'Desktop App Required') + '</span>';
        } else if (_pausedDownloadsMap[m.id]) {
          actionsHtml = [
            '<button type="button" class="slm-btn slm-btn-download" id="slm-dl-btn-' + m.id + '" data-slm-action="resume-download" data-model-id="' + m.id + '">',
            '  <img src="' + _resolveIconPath('play.svg') + '" alt="" />',
            '  <span>' + _escapeHtml(_t('slmResumeDownloadBtn', 'Resume')) + '</span>',
            '</button>',
            '<button type="button" class="slm-btn slm-btn-delete" data-slm-action="discard-download" data-model-id="' + m.id + '" title="' + _escapeHtml(_t('slmDiscardDownloadBtn', 'Discard')) + '">',
            '  <img src="' + _resolveIconPath('trash.svg') + '" alt="" />',
            '</button>'
          ].join('');
        } else {
          actionsHtml = [
            '<button type="button" class="slm-btn slm-btn-download" id="slm-dl-btn-' + m.id + '" data-slm-action="download" data-model-id="' + m.id + '">',
            '  <img src="' + _resolveIconPath('download.svg') + '" alt="" />',
            '  <span>' + _t('slmDownloadModelBtn', 'Download Model') + '</span>',
            '</button>'
          ].join('');
        }
      }

      var safeId = _escapeHtml(m.id);
      var safeName = _escapeHtml(m.name);
      var safeDesc = _escapeHtml(descText);
      var customInlineBadge = (m.isCustom && isActive)
        ? ' <span class="slm-badge badge-custom">' + _escapeHtml(_t('slmCustomBadge', 'Custom')) + '</span>'
        : '';
      var backendTag = (m.backend === 'llama.cpp')
        ? ' <span class="slm-badge badge-gguf">GGUF</span>'
        : ' <span class="slm-badge badge-onnx">ONNX</span>';
      if (m.supportsVision) {
        backendTag += ' <span class="slm-badge badge-task-rec">' + _escapeHtml(_t('aisMediaModeVision', 'Vision')) + '</span>';
      }
      if (m.supportsAudio) {
        backendTag += ' <span class="slm-badge badge-task-rec">' + _escapeHtml(_t('aisMediaModeAudio', 'Audio')) + '</span>';
      }

      var mParamsB = typeof m.paramsB === 'number'
        ? m.paramsB
        : ((global.SlmService && typeof global.SlmService.parseParamsBillions === 'function')
          ? global.SlmService.parseParamsBillions((m.name || '') + ' ' + (m.id || ''))
          : null);
      var taskSuitabilityBadge = '';
      if (minReqParamsB !== null && mParamsB !== null) {
        if (mParamsB >= minReqParamsB) {
          taskSuitabilityBadge = ' <span class="slm-badge badge-task-rec">' + _escapeHtml(_t('slmRecommendedForTask', 'Recommended for task')) + '</span>';
        } else {
          taskSuitabilityBadge = ' <span class="slm-badge badge-task-under">' + _escapeHtml(_t('slmBelowTaskThreshold', 'May hallucinate on this task')) + '</span>';
        }
      }

      var mSizeMB = _parseModelSizeMB(m);
      var mRelSpeed = _parseRelativeSpeed(m.relativeSpeed);
      var searchHaystack = [
        m.name || '',
        m.id || '',
        descText || '',
        m.backend === 'llama.cpp' ? 'llama.cpp gguf' : 'onnx',
        m.diskSize || '',
        m.isCustom ? 'custom' : ''
      ].join(' ').toLowerCase();
      card.setAttribute('data-slm-order', String(idx));
      card.setAttribute('data-slm-search', searchHaystack);
      card.setAttribute('data-slm-size-mb', mSizeMB === null ? '' : String(mSizeMB));
      card.setAttribute('data-slm-params-b', mParamsB === null ? '' : String(mParamsB));
      card.setAttribute('data-slm-rel-speed', mRelSpeed === null ? '' : String(mRelSpeed));
      card.setAttribute('data-slm-installed', m.isInstalled ? '1' : '0');

      var speedModelsMap = (_cachedSpeedStats && _cachedSpeedStats.models) ? _cachedSpeedStats.models : {};
      var speedMaxSamples = (_cachedSpeedStats && _cachedSpeedStats.maxSamples) || 20;
      var formattedMeasured = _formatSpeedChip(speedModelsMap[m.id], speedMaxSamples);
      var measuredHiddenClass = formattedMeasured ? '' : ' is-hidden';
      var measuredTitleAttr = formattedMeasured ? ' title="' + _escapeHtml(formattedMeasured.tooltip) + '"' : '';
      var measuredValueText = formattedMeasured ? _escapeHtml(formattedMeasured.valueText) : '';

      card.innerHTML = [
        '<div class="slm-card-top">',
        '  <div class="slm-card-name">',
        '    <span>' + safeName + '</span>' + backendTag + customInlineBadge + taskSuitabilityBadge,
        '  </div>',
        '  <span class="slm-badge ' + badgeClass + '">' + _escapeHtml(badgeText) + '</span>',
        '</div>',
        '<p class="slm-card-desc">' + safeDesc + '</p>',
        '<div class="slm-specs-row">',
        '  <div class="slm-spec-chip">',
        '    <img src="' + _resolveIconPath('zap.svg') + '" alt="" />',
        '    <span class="label">' + _t('slmRelativeSpeed', 'Speed') + ':</span>',
        '    <span>' + _escapeHtml(m.speedRating || '2/3') + ' (' + _escapeHtml(m.relativeSpeed || '1.0x') + ')</span>',
        '  </div>',
        '  <div class="slm-spec-chip is-measured' + measuredHiddenClass + '" data-speed-model-id="' + safeId + '"' + measuredTitleAttr + '>',
        '    <img src="' + _resolveIconPath('clock.svg') + '" alt="" />',
        '    <span class="label">' + _escapeHtml(_t('slmMeasuredSpeedLabel', 'Measured')) + ':</span>',
        '    <span class="slm-measured-val">' + measuredValueText + '</span>',
        '  </div>',
        '  <div class="slm-spec-chip">',
        '    <span class="label">' + _t('slmRamEstimate', 'RAM') + ':</span>',
        '    <span>' + _escapeHtml(m.ramEstimate || '~800 MB') + '</span>',
        '  </div>',
        '  <div class="slm-spec-chip">',
        '    <img src="' + _resolveIconPath('storage.svg') + '" alt="" />',
        '    <span class="label">' + _t('slmDiskSize', 'Size') + ':</span>',
        '    <span>' + _escapeHtml(m.diskSize || '~495 MB') + '</span>',
        '  </div>',
        '</div>',
        '<div class="slm-progress-wrap" id="slm-progress-' + safeId + '">',
        '  <div class="slm-progress-controls">',
        '    <div class="slm-progress-track">',
        '      <div class="slm-progress-fill" id="slm-fill-' + safeId + '"></div>',
        '    </div>',
        '    <button type="button" class="slm-btn slm-btn-pause" id="slm-pause-btn-' + safeId + '" data-slm-action="pause-download" data-model-id="' + safeId + '">',
        '      <img src="' + _resolveIconPath('pause.svg') + '" alt="" />',
        '      <span data-i18n="slmPauseDownloadBtn">' + _escapeHtml(_t('slmPauseDownloadBtn', 'Pause')) + '</span>',
        '    </button>',
        '  </div>',
        '  <div class="slm-progress-labels">',
        '    <span id="slm-status-' + safeId + '">' + _t('slmDownloading', 'Downloading AI Model...') + '</span>',
        '    <span id="slm-pct-' + safeId + '">0%</span>',
        '  </div>',
        '  <div class="slm-progress-metrics" id="slm-metrics-' + safeId + '">',
        '    <span class="slm-metric-pill" id="slm-size-' + safeId + '"></span>',
        '    <span class="slm-progress-metrics-right">',
        '      <span class="slm-metric-pill is-speed" id="slm-speed-' + safeId + '"></span>',
        '      <span class="slm-metric-pill is-eta" id="slm-eta-' + safeId + '"></span>',
        '    </span>',
        '  </div>',
        '</div>',
        '<div class="slm-card-actions" id="slm-actions-' + safeId + '">',
        actionsHtml,
        '</div>'
      ].join('\n');

      container.appendChild(card);
    });

    var emptyState = document.createElement('div');
    emptyState.id = 'slm-empty-filter-state';
    emptyState.className = 'slm-empty-filter';
    emptyState.innerHTML = [
      '<span>' + _escapeHtml(_t('slmNoMatchingModels', 'No models match your search or size filter.')) + '</span>',
      '<button type="button" class="slm-btn" data-slm-action="clear-filters">',
      '  <span>' + _escapeHtml(_t('slmClearFiltersBtn', 'Clear filters')) + '</span>',
      '</button>'
    ].join('\n');
    container.appendChild(emptyState);

    _updateSpeedChipsInPlace(_cachedSpeedStats);
    _updateSortDirButtonUI();
    _applyModelSort();
    _applyModelFilters();
  }

  function _parseRelativeSpeed(raw) {
    var s = String(raw || '').trim();
    if (!s) return null;
    var match = s.match(/([\d.,]+)/);
    if (!match) return null;
    var val = parseFloat(match[1].replace(',', '.'));
    return (isFinite(val) && val > 0) ? val : null;
  }

  function _updateSortDirButtonUI() {
    var btn = _getEl('slm-sort-dir-btn');
    var icon = _getEl('slm-sort-dir-icon');
    var selectEl = _getEl('slm-sort-select');
    if (selectEl && selectEl.value !== _slmSortBy) {
      selectEl.value = _slmSortBy;
    }
    if (!btn) return;
    var isDefault = _slmSortBy === 'default';
    btn.disabled = isDefault;
    var isAsc = _slmSortDir === 'asc';
    var label = isAsc
      ? _t('slmSortAsc', 'Ascending')
      : _t('slmSortDesc', 'Descending');
    btn.setAttribute('title', label);
    btn.setAttribute('aria-label', label);
    if (icon) {
      icon.src = _resolveIconPath(isAsc ? 'arrow-up.svg' : 'arrow-down.svg');
    }
  }

  function _parseCardNumberAttr(card, attrName) {
    var raw = card.getAttribute(attrName);
    if (raw === null || raw === '') return null;
    var num = parseFloat(raw);
    return isFinite(num) ? num : null;
  }

  function _applyModelSort() {
    var container = _getEl('slm-models-list');
    if (!container) return;
    var nodeList = container.querySelectorAll('.slm-model-card');
    if (nodeList.length < 2) return;

    var cards = [];
    for (var i = 0; i < nodeList.length; i++) {
      cards.push(nodeList[i]);
    }

    var dirMult = _slmSortDir === 'desc' ? -1 : 1;

    cards.sort(function (a, b) {
      var orderA = _parseCardNumberAttr(a, 'data-slm-order') || 0;
      var orderB = _parseCardNumberAttr(b, 'data-slm-order') || 0;

      if (_slmSortBy === 'size' || _slmSortBy === 'params') {
        var attr = _slmSortBy === 'size' ? 'data-slm-size-mb' : 'data-slm-params-b';
        var valA = _parseCardNumberAttr(a, attr);
        var valB = _parseCardNumberAttr(b, attr);
        if (valA === null && valB === null) return orderA - orderB;
        if (valA === null) return 1;
        if (valB === null) return -1;
        if (valA !== valB) return (valA - valB) * dirMult;
        return orderA - orderB;
      }

      if (_slmSortBy === 'speed') {
        var tpsA = _parseCardNumberAttr(a, 'data-slm-measured-tps');
        var tpsB = _parseCardNumberAttr(b, 'data-slm-measured-tps');
        var hasTpsA = tpsA !== null && tpsA > 0;
        var hasTpsB = tpsB !== null && tpsB > 0;
        if (hasTpsA && hasTpsB) {
          if (tpsA !== tpsB) return (tpsA - tpsB) * dirMult;
          return orderA - orderB;
        }
        if (hasTpsA !== hasTpsB) return hasTpsA ? -1 : 1;

        var relA = _parseCardNumberAttr(a, 'data-slm-rel-speed');
        var relB = _parseCardNumberAttr(b, 'data-slm-rel-speed');
        if (relA === null && relB === null) return orderA - orderB;
        if (relA === null) return 1;
        if (relB === null) return -1;
        // Lower relativeSpeed multiplier (e.g. 0.6x) means faster token speed
        if (relA !== relB) return (relB - relA) * dirMult;
        return orderA - orderB;
      }

      return orderA - orderB;
    });

    var anchor = _getEl('slm-empty-filter-state');
    var frag = document.createDocumentFragment();
    for (var j = 0; j < cards.length; j++) {
      frag.appendChild(cards[j]);
    }
    if (anchor && anchor.parentNode === container) {
      container.insertBefore(frag, anchor);
    } else {
      container.appendChild(frag);
    }
  }

  function _parseModelSizeMB(model) {
    if (!model) return null;
    if (typeof model.sizeBytes === 'number' && model.sizeBytes > 0) {
      return model.sizeBytes / (1024 * 1024);
    }
    if (typeof model.downloadSizeBytes === 'number' && model.downloadSizeBytes > 0) {
      return model.downloadSizeBytes / (1024 * 1024);
    }
    var raw = String(model.diskSize || '').trim();
    if (!raw) return null;
    var match = raw.match(/([\d.,]+)\s*(gb|go|mb|mo|kb|ko)/i);
    if (!match) return null;
    var val = parseFloat(match[1].replace(',', '.'));
    if (!isFinite(val) || val <= 0) return null;
    var unit = match[2].toLowerCase();
    if (unit === 'gb' || unit === 'go') return val * 1024;
    if (unit === 'kb' || unit === 'ko') return val / 1024;
    return val;
  }

  function _applyModelFilters() {
    var query = String(_slmSearchQuery || '').trim().toLowerCase();
    var sizeFilter = String(_slmSizeFilter || 'all');
    var clearBtn = _getEl('slm-search-clear');
    if (clearBtn) {
      clearBtn.classList.toggle('is-visible', query.length > 0);
    }

    var container = _getEl('slm-models-list');
    if (!container) return;
    var cards = container.querySelectorAll('.slm-model-card');
    var total = cards.length;
    var shown = 0;

    for (var i = 0; i < cards.length; i++) {
      var card = cards[i];
      var matchSearch = true;
      if (query) {
        var hay = card.getAttribute('data-slm-search') || '';
        matchSearch = hay.indexOf(query) !== -1;
      }

      var matchSize = true;
      if (sizeFilter !== 'all') {
        var sizeAttr = card.getAttribute('data-slm-size-mb');
        var sizeMB = sizeAttr ? parseFloat(sizeAttr) : NaN;
        if (!isFinite(sizeMB)) {
          matchSize = false;
        } else if (sizeFilter === 'small') {
          matchSize = sizeMB < 600;
        } else if (sizeFilter === 'medium') {
          matchSize = sizeMB >= 600 && sizeMB <= 1536;
        } else if (sizeFilter === 'large') {
          matchSize = sizeMB > 1536;
        }
      }

      var matchDownloaded = !_slmDownloadedOnly || card.getAttribute('data-slm-installed') === '1';

      var visible = matchSearch && matchSize && matchDownloaded;
      card.style.display = visible ? '' : 'none';
      if (visible) shown++;
    }

    var isFiltered = query.length > 0 || sizeFilter !== 'all' || _slmDownloadedOnly;
    var countEl = _getEl('slm-filter-count');
    if (countEl) {
      if (isFiltered && total > 0) {
        countEl.textContent = _t('slmFilterMatchCount', '{shown} / {total} models')
          .replace('{shown}', String(shown))
          .replace('{total}', String(total));
        countEl.classList.add('is-visible');
      } else {
        countEl.textContent = '';
        countEl.classList.remove('is-visible');
      }
    }

    var emptyState = _getEl('slm-empty-filter-state');
    if (emptyState) {
      emptyState.classList.toggle('is-visible', isFiltered && total > 0 && shown === 0);
    }
  }

  function _setHfStatus(msg, isError) {
    var statusEl = _getEl('slm-hf-status');
    if (!statusEl) return;
    if (!msg) {
      statusEl.style.display = 'none';
      statusEl.textContent = '';
      statusEl.classList.remove('is-error');
      return;
    }
    statusEl.textContent = msg;
    statusEl.style.display = 'block';
    statusEl.classList.toggle('is-error', Boolean(isError));
  }

  function _toggleHfImportPanel(forceOpen) {
    var form = _getEl('slm-hf-form');
    if (!form) return;
    var shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : !form.classList.contains('is-open');
    form.classList.toggle('is-open', shouldOpen);
    if (shouldOpen) {
      var input = _getEl('slm-hf-repo-input');
      if (input) input.focus();
    }
  }

  function _ensureHfBrowserScript() {
    if (global.SlmHfBrowser) return Promise.resolve(global.SlmHfBrowser);
    return new Promise(function (resolve) {
      var existing = document.getElementById('slm-hf-browser-script');
      if (existing) {
        existing.addEventListener('load', function () { resolve(global.SlmHfBrowser || null); }, { once: true });
        existing.addEventListener('error', function () { resolve(null); }, { once: true });
        return;
      }
      var prefix = '';
      try {
        var pathName = global.location && global.location.pathname ? global.location.pathname : '';
        if (pathName.indexOf('/pages/') !== -1 || pathName.indexOf('\\pages\\') !== -1) prefix = '../';
      } catch (_) {}
      var s = document.createElement('script');
      s.id = 'slm-hf-browser-script';
      s.src = prefix + 'js/shared/slm-hf-browser.js';
      s.onload = function () { resolve(global.SlmHfBrowser || null); };
      s.onerror = function () { resolve(null); };
      document.head.appendChild(s);
    });
  }

  function _switchSlmModalTab(tabName) {
    var isHf = tabName === 'hf';
    var localBtn = _getEl('slm-tab-btn-local');
    var hfBtn = _getEl('slm-tab-btn-hf');
    var localPanel = _getEl('slm-local-tab-panel');
    var hfPanel = _getEl('slm-hf-browse-panel');

    if (localBtn) {
      localBtn.classList.toggle('is-active', !isHf);
      localBtn.setAttribute('aria-selected', isHf ? 'false' : 'true');
    }
    if (hfBtn) {
      hfBtn.classList.toggle('is-active', isHf);
      hfBtn.setAttribute('aria-selected', isHf ? 'true' : 'false');
    }
    if (localPanel) localPanel.classList.toggle('is-active', !isHf);
    if (hfPanel) hfPanel.classList.toggle('is-active', isHf);

    if (isHf && hfPanel) {
      _ensureHfBrowserScript().then(function (browser) {
        if (!browser || typeof browser.mount !== 'function') return;
        browser.mount(hfPanel, {
          onInspectRepo: function (repoId) {
            var input = _getEl('slm-hf-repo-input');
            if (input) input.value = repoId;
            _toggleHfImportPanel(true);
            _inspectHfRepoFromModal();
          },
          onManualImport: function () {
            _toggleHfImportPanel(true);
          }
        });
        if (typeof browser.onShow === 'function') browser.onShow();
      });
    }
  }

  async function _inspectHfRepoFromModal() {
    if (!global.Desktop || typeof global.Desktop.slmInspectHfRepo !== 'function') {
      _setHfStatus(_t('slmDesktopOnly', 'Offline Language Models require the desktop app.'), true);
      return;
    }
    var input = _getEl('slm-hf-repo-input');
    var inspectBtn = _getEl('slm-hf-inspect-btn');
    var variantBox = _getEl('slm-hf-variant-box');
    var variantSelect = _getEl('slm-hf-variant-select');
    var nameInput = _getEl('slm-hf-name-input');
    var raw = input ? input.value.trim() : '';

    if (!raw) {
      _setHfStatus(_t('slmImportHfPlaceholder', 'owner/model-name or https://huggingface.co/...'), true);
      return;
    }

    _inspectedHfRepo = null;
    if (variantBox) variantBox.classList.remove('is-visible');
    if (inspectBtn) inspectBtn.disabled = true;
    _setHfStatus(_t('slmInspectingRepo', 'Checking Hugging Face repository...'), false);

    try {
      var res = await global.Desktop.slmInspectHfRepo(raw);
      if (!res || !res.ok || !Array.isArray(res.variants) || res.variants.length === 0) {
        _setHfStatus((res && res.error) || _t('slmNoOnnxFoundError', 'No compatible ONNX files found in this repository.'), true);
        return;
      }

      _inspectedHfRepo = res;
      if (variantSelect) {
        variantSelect.innerHTML = '';
        res.variants.forEach(function (v, idx) {
          var opt = document.createElement('option');
          opt.value = String(idx);
          opt.textContent = v.label;
          variantSelect.appendChild(opt);
        });
      }
      if (nameInput) {
        nameInput.value = res.displayName || res.repo;
      }
      var mmprojRow = _getEl('slm-hf-mmproj-row');
      var mmprojSelect = _getEl('slm-hf-mmproj-select');
      var mmprojOpts = Array.isArray(res.mmprojOptions) ? res.mmprojOptions : [];
      if (mmprojRow && mmprojSelect) {
        mmprojSelect.innerHTML = '';
        if (mmprojOpts.length > 0) {
          var noneOpt = document.createElement('option');
          noneOpt.value = '';
          noneOpt.textContent = _t('slmMmprojNone', 'None (text only)');
          mmprojSelect.appendChild(noneOpt);
          mmprojOpts.forEach(function (mp, mpIdx) {
            var opt = document.createElement('option');
            opt.value = String(mpIdx);
            var tags = [];
            if (mp.vision) tags.push('Vision');
            if (mp.audio) tags.push('Audio');
            opt.textContent = (tags.length ? '[' + tags.join('/') + '] ' : '') + mp.name + ' (' + mp.sizeLabel + ')';
            mmprojSelect.appendChild(opt);
          });
          mmprojSelect.value = '0';
          mmprojRow.style.display = 'flex';
        } else {
          mmprojRow.style.display = 'none';
        }
      }
      if (variantBox) variantBox.classList.add('is-visible');
      _setHfStatus('', false);
    } catch (err) {
      _setHfStatus((err && err.message) || String(err), true);
    } finally {
      if (inspectBtn) inspectBtn.disabled = false;
    }
  }

  async function _importHfModelFromModal() {
    if (_activeDownloadModelId || !_inspectedHfRepo) return;
    if (!global.Desktop || typeof global.Desktop.slmImportHfModel !== 'function') return;

    var variantSelect = _getEl('slm-hf-variant-select');
    var nameInput = _getEl('slm-hf-name-input');
    var importBtn = _getEl('slm-hf-import-btn');
    var inspectBtn = _getEl('slm-hf-inspect-btn');
    var progWrap = _getEl('slm-hf-progress');
    var progFill = _getEl('slm-hf-fill');
    var progStatus = _getEl('slm-hf-prog-status');
    var progPct = _getEl('slm-hf-pct');
    var hfPauseBtn = _getEl('slm-hf-pause-btn');

    var idx = Number(variantSelect ? variantSelect.value : 0) || 0;
    var variant = (_inspectedHfRepo.variants && _inspectedHfRepo.variants[idx]) || null;
    if (!variant) return;

    var targetModelId = _inspectedHfRepo.suggestedId || ('hf-' + Date.now());
    var displayName = (nameInput && nameInput.value.trim()) ? nameInput.value.trim() : (_inspectedHfRepo.displayName || targetModelId);

    _activeDownloadModelId = targetModelId;
    if (importBtn) importBtn.disabled = true;
    if (inspectBtn) inspectBtn.disabled = true;
    if (hfPauseBtn) hfPauseBtn.disabled = false;
    if (progWrap) progWrap.style.display = 'flex';
    if (progFill) progFill.style.width = '0%';
    if (progPct) progPct.textContent = '0%';
    _setHfStatus('', false);

    var hfProgEls = {
      fill: progFill,
      status: progStatus,
      pct: progPct,
      size: _getEl('slm-hf-size'),
      speed: _getEl('slm-hf-speed'),
      eta: _getEl('slm-hf-eta')
    };
    var hfSpeedTracker = _createDownloadSpeedTracker();
    var unsub = null;
    if (typeof global.Desktop.onSlmDownloadProgress === 'function') {
      unsub = global.Desktop.onSlmDownloadProgress(function (prog) {
        if (!prog || prog.modelId !== targetModelId) return;
        _applyDownloadProgressUI(hfProgEls, prog, hfSpeedTracker);
      });
    }

    try {
      var mmprojSelect = _getEl('slm-hf-mmproj-select');
      var mmprojOpts = (_inspectedHfRepo.mmprojOptions && Array.isArray(_inspectedHfRepo.mmprojOptions))
        ? _inspectedHfRepo.mmprojOptions
        : [];
      var selectedMmproj = (variant.backend === 'llama.cpp' && mmprojSelect && mmprojSelect.value !== '')
        ? (mmprojOpts[Number(mmprojSelect.value)] || null)
        : null;
      var res = await global.Desktop.slmImportHfModel({
        repo: _inspectedHfRepo.repo,
        modelId: targetModelId,
        displayName: displayName,
        backend: variant.backend || 'onnx',
        ggufFile: variant.ggufFile || '',
        mmprojFile: selectedMmproj ? selectedMmproj.file : '',
        mmprojBytes: selectedMmproj ? selectedMmproj.totalBytes : 0,
        onnxFile: variant.onnxFile,
        extraFiles: variant.extraFiles,
        dtype: variant.dtype,
        modelFileName: variant.modelFileName,
        useExternalData: variant.useExternalData,
        totalBytes: variant.totalBytes
      });

      if (res && res.paused) {
        if (progWrap) progWrap.style.display = 'none';
        await _refreshPausedDownloadsBanner();
        _switchSlmModalTab('local');
        if (typeof global.showToast === 'function') {
          global.showToast(_t('slmDownloadPausedToast', 'Model download paused. You can resume anytime.'));
        }
        return;
      }

      if (!res || !res.ok) {
        throw new Error((res && res.error) || _t('slmDownloadFailed', 'Model import failed'));
      }

      var importedModelId = res.modelId || targetModelId;
      if (global.SlmService && typeof global.SlmService.listAvailableModels === 'function') {
        await global.SlmService.listAvailableModels();
      }
      if (global.SlmService && typeof global.SlmService.setActiveModel === 'function') {
        await global.SlmService.setActiveModel(importedModelId);
      }
      await _renderModelsList();
      _syncActiveSlmEverywhere(importedModelId);

      if (progWrap) progWrap.style.display = 'none';
      _toggleHfImportPanel(false);
      _inspectedHfRepo = null;
      _switchSlmModalTab('local');

      if (typeof global.showToast === 'function') {
        global.showToast(_t('slmImportSuccessToast', 'Hugging Face model imported and activated!'));
      }
      if (_slmModalActiveOptions) {
        if (typeof _slmModalActiveOptions.onModelChanged === 'function') {
          _slmModalActiveOptions.onModelChanged(importedModelId);
        }
        if (typeof _slmModalActiveOptions.onSelectModel === 'function') {
          _slmModalActiveOptions.onSelectModel(importedModelId);
        }
      }
    } catch (err) {
      if (progWrap) progWrap.style.display = 'none';
      _setHfStatus((err && err.message) || String(err), true);
    } finally {
      if (typeof unsub === 'function') unsub();
      _activeDownloadModelId = null;
      if (importBtn) importBtn.disabled = false;
      if (inspectBtn) inspectBtn.disabled = false;
    }
  }

  async function slmManagerSelectModel(modelId) {
    try {
      if (global.SlmService && typeof global.SlmService.setActiveModel === 'function') {
        await global.SlmService.setActiveModel(modelId);
      } else if (global.Desktop && typeof global.Desktop.slmSetActiveModel === 'function') {
        await global.Desktop.slmSetActiveModel(modelId);
      }

      _syncActiveSlmEverywhere(modelId);
      await _renderModelsList();

      if (typeof global.showToast === 'function') {
        global.showToast(_t('slmModelReady', 'Offline AI model activated and ready!'));
      }
      if (_slmModalActiveOptions) {
        if (typeof _slmModalActiveOptions.onModelChanged === 'function') {
          _slmModalActiveOptions.onModelChanged(modelId);
        }
        if (typeof _slmModalActiveOptions.onSelectModel === 'function') {
          _slmModalActiveOptions.onSelectModel(modelId);
        }
        if (typeof _slmModalActiveOptions.onSelected === 'function') {
          _slmModalActiveOptions.onSelected(modelId);
        }
      }
    } catch (err) {
      if (typeof global.showToast === 'function') {
        global.showToast('Failed to activate AI model: ' + (err.message || err), true);
      }
    }
  }

  async function slmManagerDownloadModel(modelId) {
    if (_activeDownloadModelId) return;
    _activeDownloadModelId = modelId;

    var progWrap = _getEl('slm-progress-' + modelId);
    var progFill = _getEl('slm-fill-' + modelId);
    var progStatus = _getEl('slm-status-' + modelId);
    var progPct = _getEl('slm-pct-' + modelId);
    var dlBtn = _getEl('slm-dl-btn-' + modelId);
    var pauseBtn = _getEl('slm-pause-btn-' + modelId);

    if (progWrap) progWrap.style.display = 'flex';
    if (dlBtn) dlBtn.disabled = true;
    if (pauseBtn) pauseBtn.disabled = false;

    var cardProgEls = {
      fill: progFill,
      status: progStatus,
      pct: progPct,
      size: _getEl('slm-size-' + modelId),
      speed: _getEl('slm-speed-' + modelId),
      eta: _getEl('slm-eta-' + modelId)
    };
    var cardSpeedTracker = _createDownloadSpeedTracker();

    try {
      var dlRes = null;
      if (global.SlmService && typeof global.SlmService.downloadModel === 'function') {
        dlRes = await global.SlmService.downloadModel(modelId, function (prog) {
          _applyDownloadProgressUI(cardProgEls, prog, cardSpeedTracker);
        });
      } else {
        throw new Error('SlmService download API unavailable');
      }

      if (dlRes && dlRes.paused) {
        _activeDownloadModelId = null;
        if (progWrap) progWrap.style.display = 'none';
        if (dlBtn) dlBtn.disabled = false;
        if (typeof global.showToast === 'function') {
          global.showToast(_t('slmDownloadPausedToast', 'Model download paused. You can resume anytime.'));
        }
        await _renderModelsList();
        return;
      }

      _activeDownloadModelId = null;
      if (global.SlmService && typeof global.SlmService.listAvailableModels === 'function') {
        await global.SlmService.listAvailableModels();
      }
      await slmManagerSelectModel(modelId);
    } catch (err) {
      console.error('[SlmModelModal] Download error:', err);
      _activeDownloadModelId = null;
      if (progWrap) progWrap.style.display = 'none';
      if (dlBtn) dlBtn.disabled = false;
      if (typeof global.showToast === 'function') {
        global.showToast(_t('slmDownloadFailed', 'AI model download failed') + ': ' + (err.message || err), true);
      }
    }
  }

  async function slmManagerDeleteModel(modelId) {
    var confirmMsg = _t('slmConfirmDelete', 'Are you sure you want to delete this AI model to free up disk space? You can re-download it anytime.');
    var ok = false;
    if (typeof global.showConfirm === 'function') {
      ok = await global.showConfirm(confirmMsg);
    } else {
      ok = global.confirm(confirmMsg);
    }
    if (!ok) return;

    try {
      var res;
      if (global.SlmService && typeof global.SlmService.deleteModel === 'function') {
        res = await global.SlmService.deleteModel(modelId);
      } else if (global.Desktop && typeof global.Desktop.slmDeleteModel === 'function') {
        res = await global.Desktop.slmDeleteModel(modelId);
      }

      var currentActive = (res && res.activeModel) || (global.SlmService && global.SlmService.getActiveModel()) || '';
      _syncActiveSlmEverywhere(currentActive);
      await _renderModelsList();

      if (typeof global.showToast === 'function') {
        global.showToast(_t('slmModelDeleted', 'AI model deleted successfully.'));
      }
      if (_slmModalActiveOptions && typeof _slmModalActiveOptions.onModelChanged === 'function') {
        _slmModalActiveOptions.onModelChanged(currentActive);
      }
    } catch (err) {
      if (typeof global.showToast === 'function') {
        global.showToast('Failed to delete AI model: ' + (err.message || err), true);
      }
    }
  }

  async function slmManagerRenameModel(modelId) {
    var model = _cachedModelsMap[modelId] || null;
    var currentName = (model && model.name) ? model.name : modelId;
    var promptMsg = _t('slmRenamePrompt', 'Enter a custom name for this model (leave empty to reset to default):');
    var nextName = null;

    if (typeof global.showPrompt === 'function') {
      nextName = await global.showPrompt(promptMsg, currentName);
    } else if (typeof global.prompt === 'function') {
      nextName = global.prompt(promptMsg, currentName);
    }
    if (nextName === null || nextName === undefined) return;

    var trimmed = String(nextName).trim();
    try {
      if (global.SlmService && typeof global.SlmService.renameModel === 'function') {
        await global.SlmService.renameModel(modelId, trimmed);
      } else if (global.Desktop && typeof global.Desktop.slmRenameModel === 'function') {
        var res = await global.Desktop.slmRenameModel(modelId, trimmed);
        if (!res || !res.ok) {
          throw new Error((res && res.error) || 'Failed to rename model');
        }
      } else {
        throw new Error('Rename API unavailable');
      }

      await _renderModelsList();
      var activeId = (global.SlmService && typeof global.SlmService.getActiveModel === 'function')
        ? global.SlmService.getActiveModel()
        : '';
      _syncActiveSlmEverywhere(activeId);

      if (typeof global.showToast === 'function') {
        global.showToast(_t('slmModelRenamed', 'Model name updated.'));
      }
      if (_slmModalActiveOptions && typeof _slmModalActiveOptions.onModelChanged === 'function') {
        _slmModalActiveOptions.onModelChanged(activeId || modelId);
      }
    } catch (err) {
      if (typeof global.showToast === 'function') {
        global.showToast(_t('slmRenameFailed', 'Failed to rename model') + ': ' + (err.message || err), true);
      }
    }
  }

  function _syncActiveSlmEverywhere(modelId) {
    var badges = document.querySelectorAll('[data-slm-active-label]');
    var shortLabel = _t('slmNoModelShort', 'No Model');
    if (modelId && _cachedModelsMap[modelId] && _cachedModelsMap[modelId].hasCustomName && _cachedModelsMap[modelId].name) {
      shortLabel = _cachedModelsMap[modelId].name;
    } else if (modelId === 'slm-ultra') shortLabel = _t('slmUltraFastTitle', 'SmolLM2 360M (Ultra)');
    else if (modelId === 'slm-fast') shortLabel = _t('slmFastTitle', 'Qwen 0.5B (Fast)');
    else if (modelId === 'slm-balanced') shortLabel = _t('slmBalancedTitle', 'Qwen 1.5B (Balanced)');
    else if (modelId === 'slm-deep') shortLabel = _t('slmDeepTitle', 'Qwen 1.8B (Deep)');
    else if (modelId && _cachedModelsMap[modelId] && _cachedModelsMap[modelId].name) {
      shortLabel = _cachedModelsMap[modelId].name;
    } else if (modelId) {
      shortLabel = modelId;
    }

    for (var i = 0; i < badges.length; i++) {
      badges[i].textContent = shortLabel;
      if (!modelId) {
        badges[i].style.color = '#888888';
      } else {
        badges[i].style.color = '#337a4e';
      }
    }
  }

  var _llamaEngineBusy = false;

  async function _refreshLlamaEngineBar() {
    var bar = _getEl('slm-llama-bar');
    if (!bar) return;
    var isElec = Boolean(global.Desktop && typeof global.Desktop.isElectron === 'function' && global.Desktop.isElectron() && typeof global.Desktop.llamaGetStatus === 'function');
    bar.classList.toggle('is-visible', isElec);
    if (!isElec) return;

    var statusEl = _getEl('slm-llama-status-text');
    var dlBtn = _getEl('slm-llama-dl-btn');
    var delBtn = _getEl('slm-llama-del-btn');
    var cpuWrap = _getEl('slm-llama-cpu-wrap');
    var cpuCheckbox = _getEl('slm-llama-cpu-checkbox');
    var ctxWrap = _getEl('slm-llama-ctx-wrap');
    var ctxSelect = _getEl('slm-llama-ctx-select');
    try {
      var res = await global.Desktop.llamaGetStatus();
      var installed = Boolean(res && res.ok && res.installed);
      if (statusEl) {
        statusEl.textContent = installed
          ? _t('slmLlamaEngineInstalled', 'Engine Ready (GGUF + Vulkan/CPU)')
          : _t('slmLlamaEngineMissing', 'Optional Engine Not Installed (Required for GGUF models)');
      }
      if (dlBtn) dlBtn.style.display = installed ? 'none' : 'inline-flex';
      if (delBtn) delBtn.style.display = (installed && res.isUserTools) ? 'inline-flex' : 'none';
      if (cpuWrap) cpuWrap.style.display = installed ? 'inline-flex' : 'none';
      if (ctxWrap) ctxWrap.style.display = installed ? 'inline-flex' : 'none';
      if (installed && (cpuCheckbox || ctxSelect) && typeof global.Desktop.slmGetConfig === 'function') {
        try {
          var cfgRes = await global.Desktop.slmGetConfig();
          var cfg = (cfgRes && cfgRes.ok && cfgRes.config) ? cfgRes.config : {};
          if (cpuCheckbox) {
            cpuCheckbox.checked = ((cfg.device || 'auto') === 'cpu');
          }
          if (ctxSelect) {
            var ctxVal = String(Number(cfg.contextSize) || 4096);
            var hasOpt = false;
            for (var oi = 0; oi < ctxSelect.options.length; oi++) {
              if (ctxSelect.options[oi].value === ctxVal) { hasOpt = true; break; }
            }
            if (!hasOpt) {
              var customOpt = document.createElement('option');
              customOpt.value = ctxVal;
              customOpt.textContent = ctxVal;
              ctxSelect.appendChild(customOpt);
            }
            ctxSelect.value = ctxVal;
          }
        } catch (_) {}
      }
    } catch (_) {}
  }

  async function _downloadLlamaEngineFromModal() {
    if (_llamaEngineBusy) return;
    if (!global.Desktop || typeof global.Desktop.llamaDownloadEngine !== 'function') return;

    var dlBtn = _getEl('slm-llama-dl-btn');
    var progWrap = _getEl('slm-llama-progress');
    var progFill = _getEl('slm-llama-fill');
    var progStatus = _getEl('slm-llama-prog-status');
    var progPct = _getEl('slm-llama-pct');

    _llamaEngineBusy = true;
    if (dlBtn) dlBtn.disabled = true;
    if (progWrap) progWrap.style.display = 'flex';
    if (progFill) progFill.style.width = '0%';
    if (progPct) progPct.textContent = '0%';

    var unsub = null;
    if (typeof global.Desktop.onLlamaDownloadProgress === 'function') {
      unsub = global.Desktop.onLlamaDownloadProgress(function (prog) {
        if (!prog) return;
        var pct = Math.max(0, Math.min(100, Number(prog.percent) || 0));
        if (progFill) progFill.style.width = pct + '%';
        if (progPct) progPct.textContent = Math.round(pct) + '%';
        if (progStatus) {
          if (prog.phase === 'resolving') {
            progStatus.textContent = _t('slmLlamaResolving', 'Finding latest llama.cpp release...');
          } else if (prog.phase === 'extracting') {
            progStatus.textContent = _t('slmLlamaExtracting', 'Extracting llama-server...');
          } else if (prog.assetName) {
            progStatus.textContent = prog.assetName;
          }
        }
      });
    }

    try {
      var res = await global.Desktop.llamaDownloadEngine();
      if (!res || !res.ok) {
        throw new Error((res && res.error) || _t('slmLlamaDownloadFailed', 'Failed to download llama.cpp engine'));
      }
      if (typeof global.showToast === 'function') {
        global.showToast(_t('slmLlamaDownloadSuccess', 'llama.cpp engine installed and ready!'));
      }
    } catch (err) {
      if (typeof global.showToast === 'function') {
        global.showToast((err && err.message) || String(err), true);
      }
    } finally {
      if (typeof unsub === 'function') unsub();
      _llamaEngineBusy = false;
      if (dlBtn) dlBtn.disabled = false;
      if (progWrap) progWrap.style.display = 'none';
      _refreshLlamaEngineBar();
    }
  }

  async function _deleteLlamaEngineFromModal() {
    if (_llamaEngineBusy) return;
    if (!global.Desktop || typeof global.Desktop.llamaDeleteEngine !== 'function') return;
    var ok = true;
    if (typeof global.showConfirm === 'function') {
      ok = await global.showConfirm(_t('slmLlamaRemoveConfirm', 'Remove the downloaded llama.cpp engine from user/tools/llama?'));
    }
    if (!ok) return;
    try {
      await global.Desktop.llamaDeleteEngine();
      await _refreshLlamaEngineBar();
    } catch (_) {}
  }

  function openSlmModelManager(options) {
    _slmModalActiveOptions = options || {};
    _ensureModalElements();

    if (_isSlmPanelDetached()) {
      global.SidePanelController.detach('slm-model-manager', 'slm-models');
      _renderModelsList();
      return;
    }

    var overlay = document.getElementById('slm-model-overlay');
    if (overlay) {
      if (global.CmtModal && typeof global.CmtModal.open === 'function') {
        global.CmtModal.open(overlay, {
          onClose: function () {
            if (_slmModalActiveOptions && typeof _slmModalActiveOptions.onClose === 'function') {
              try { _slmModalActiveOptions.onClose(); } catch (_) {}
            }
            _slmModalActiveOptions = null;
          }
        });
      } else {
        overlay.style.display = 'flex';
      }
    }

    _renderModelsList();
  }

  function closeSlmModelManager() {
    if (_isSlmPanelDetached()) {
      global.SidePanelController.reattach('slm-model-manager', 'slm-models', true);
      return;
    }
    var overlay = document.getElementById('slm-model-overlay');
    if (global.CmtModal && typeof global.CmtModal.close === 'function' && overlay) {
      global.CmtModal.close(overlay);
      return;
    }
    if (overlay) overlay.style.display = 'none';
    if (_slmModalActiveOptions && typeof _slmModalActiveOptions.onClose === 'function') {
      try { _slmModalActiveOptions.onClose(); } catch (_) {}
    }
    _slmModalActiveOptions = null;
  }

  global.openSlmModelManager = openSlmModelManager;
  global.closeSlmModelManager = closeSlmModelManager;
  global.slmManagerSelectModel = slmManagerSelectModel;
  global.slmManagerDownloadModel = slmManagerDownloadModel;
  global.slmManagerDeleteModel = slmManagerDeleteModel;
  global.slmManagerRenameModel = slmManagerRenameModel;
  global.syncActiveSlmEverywhere = _syncActiveSlmEverywhere;

})(typeof window !== 'undefined' ? window : this);
