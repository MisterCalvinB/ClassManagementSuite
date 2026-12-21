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
  var _slmFilterRaf = null;
  var _cachedSpeedStats = null;
  var _speedStatsUnsub = null;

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
      '  align-items: center;',
      '  justify-content: center;',
      '  padding: 16px;',
      '  box-sizing: border-box;',
      '}',
      '.slm-modal-dialog {',
      '  background: #f5f5f0;',
      '  border: 2px solid #333333;',
      '  border-radius: 10px;',
      '  box-shadow: 4px 4px 0 #555555;',
      '  width: 100%;',
      '  max-width: 700px;',
      '  max-height: 88vh;',
      '  display: flex;',
      '  flex-direction: column;',
      '  color: #222222;',
      '  font-family: inherit;',
      '  overflow: hidden;',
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
      '  gap: 12px;',
      '  flex-shrink: 0;',
      '}',
      '.slm-modal-header-left {',
      '  display: flex;',
      '  align-items: center;',
      '  gap: 12px;',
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
      '  overflow-y: auto;',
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
      '  padding: 12px 18px;',
      '  background: #f5f5f0;',
      '  border-top: 2px solid #333333;',
      '  display: flex;',
      '  align-items: center;',
      '  justify-content: space-between;',
      '  flex-shrink: 0;',
      '  gap: 12px;',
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
      '  <div class="slm-llama-bar" id="slm-llama-bar">',
      '    <div class="slm-llama-row">',
      '      <div class="slm-llama-info">',
      '        <span class="slm-badge badge-gguf">llama.cpp</span>',
      '        <span id="slm-llama-status-text">' + _t('slmLlamaEngineChecking', 'Checking llama.cpp engine...') + '</span>',
      '      </div>',
      '      <div class="slm-footer-actions" id="slm-llama-actions">',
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
      '        <div class="slm-hf-row" style="justify-content:flex-end;">',
      '          <button type="button" class="slm-btn slm-btn-download" id="slm-hf-import-btn" data-slm-action="hf-import">',
      '            <img src="' + _resolveIconPath('download.svg') + '" alt="" />',
      '            <span data-i18n="slmDownloadImportBtn">' + _t('slmDownloadImportBtn', 'Download & Import') + '</span>',
      '          </button>',
      '        </div>',
      '      </div>',
      '      <div class="slm-progress-wrap" id="slm-hf-progress">',
      '        <div class="slm-progress-track">',
      '          <div class="slm-progress-fill" id="slm-hf-fill"></div>',
      '        </div>',
      '        <div class="slm-progress-labels">',
      '          <span id="slm-hf-prog-status">' + _t('slmDownloading', 'Downloading Language Model...') + '</span>',
      '          <span id="slm-hf-pct">0%</span>',
      '        </div>',
      '      </div>',
      '    </div>',
      '  </div>',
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
      '    <label class="slm-downloaded-toggle" id="slm-downloaded-toggle">',
      '      <input type="checkbox" id="slm-downloaded-only" />',
      '      <span data-i18n="slmFilterDownloadedOnly">' + _escapeHtml(_t('slmFilterDownloadedOnly', 'Already downloaded')) + '</span>',
      '    </label>',
      '    <span class="slm-filter-count" id="slm-filter-count"></span>',
      '  </div>',
      '  <div class="slm-modal-body" id="slm-models-list"></div>',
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
      '</div>'
    ].join('\n');

    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) {
        if (_activeDownloadModelId || _llamaEngineBusy) return;
        closeSlmModelManager();
        return;
      }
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
        var sInput = document.getElementById('slm-search-input');
        if (sInput) {
          sInput.value = '';
          sInput.focus();
        }
        _applyModelFilters();
      } else if (act === 'clear-filters') {
        _slmSearchQuery = '';
        _slmSizeFilter = 'all';
        _slmDownloadedOnly = false;
        var searchEl = document.getElementById('slm-search-input');
        if (searchEl) searchEl.value = '';
        var sizeEl = document.getElementById('slm-size-filter');
        if (sizeEl) sizeEl.value = 'all';
        var dlOnlyEl = document.getElementById('slm-downloaded-only');
        if (dlOnlyEl) dlOnlyEl.checked = false;
        _applyModelFilters();
      } else if (act === 'hf-toggle') {
        _toggleHfImportPanel();
      } else if (act === 'hf-inspect') {
        _inspectHfRepoFromModal();
      } else if (act === 'hf-import') {
        _importHfModelFromModal();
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

    document.body.appendChild(overlay);

    var searchInput = document.getElementById('slm-search-input');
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

    var sizeSelect = document.getElementById('slm-size-filter');
    if (sizeSelect) {
      sizeSelect.addEventListener('change', function () {
        _slmSizeFilter = sizeSelect.value || 'all';
        _applyModelFilters();
      });
    }

    var downloadedCheckbox = document.getElementById('slm-downloaded-only');
    if (downloadedCheckbox) {
      downloadedCheckbox.addEventListener('change', function () {
        _slmDownloadedOnly = Boolean(downloadedCheckbox.checked);
        _applyModelFilters();
      });
    }

    var cpuCheckbox = document.getElementById('slm-llama-cpu-checkbox');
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

    var resetBtn = document.getElementById('slm-reset-speed-btn');
    if (resetBtn) {
      resetBtn.style.display = hasAny ? 'inline-flex' : 'none';
    }

    var chips = document.querySelectorAll('#slm-models-list [data-speed-model-id]');
    for (var i = 0; i < chips.length; i++) {
      var chip = chips[i];
      var mId = chip.getAttribute('data-speed-model-id') || '';
      var formatted = _formatSpeedChip(modelsMap[mId], maxSamples);
      var valEl = chip.querySelector('.slm-measured-val');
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

  async function _renderModelsList() {
    _refreshLlamaEngineBar();
    _bindSpeedStatsListener();
    var container = document.getElementById('slm-models-list');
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

    models.forEach(function (m) {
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
      var searchHaystack = [
        m.name || '',
        m.id || '',
        descText || '',
        m.backend === 'llama.cpp' ? 'llama.cpp gguf' : 'onnx',
        m.diskSize || '',
        m.isCustom ? 'custom' : ''
      ].join(' ').toLowerCase();
      card.setAttribute('data-slm-search', searchHaystack);
      card.setAttribute('data-slm-size-mb', mSizeMB === null ? '' : String(mSizeMB));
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
        '  <div class="slm-progress-track">',
        '    <div class="slm-progress-fill" id="slm-fill-' + safeId + '"></div>',
        '  </div>',
        '  <div class="slm-progress-labels">',
        '    <span id="slm-status-' + safeId + '">' + _t('slmDownloading', 'Downloading AI Model...') + '</span>',
        '    <span id="slm-pct-' + safeId + '">0%</span>',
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
    _applyModelFilters();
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
    var clearBtn = document.getElementById('slm-search-clear');
    if (clearBtn) {
      clearBtn.classList.toggle('is-visible', query.length > 0);
    }

    var container = document.getElementById('slm-models-list');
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
    var countEl = document.getElementById('slm-filter-count');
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

    var emptyState = document.getElementById('slm-empty-filter-state');
    if (emptyState) {
      emptyState.classList.toggle('is-visible', isFiltered && total > 0 && shown === 0);
    }
  }

  function _setHfStatus(msg, isError) {
    var statusEl = document.getElementById('slm-hf-status');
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
    var form = document.getElementById('slm-hf-form');
    if (!form) return;
    var shouldOpen = typeof forceOpen === 'boolean' ? forceOpen : !form.classList.contains('is-open');
    form.classList.toggle('is-open', shouldOpen);
    if (shouldOpen) {
      var input = document.getElementById('slm-hf-repo-input');
      if (input) input.focus();
    }
  }

  async function _inspectHfRepoFromModal() {
    if (!global.Desktop || typeof global.Desktop.slmInspectHfRepo !== 'function') {
      _setHfStatus(_t('slmDesktopOnly', 'Offline Language Models require the desktop app.'), true);
      return;
    }
    var input = document.getElementById('slm-hf-repo-input');
    var inspectBtn = document.getElementById('slm-hf-inspect-btn');
    var variantBox = document.getElementById('slm-hf-variant-box');
    var variantSelect = document.getElementById('slm-hf-variant-select');
    var nameInput = document.getElementById('slm-hf-name-input');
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

    var variantSelect = document.getElementById('slm-hf-variant-select');
    var nameInput = document.getElementById('slm-hf-name-input');
    var importBtn = document.getElementById('slm-hf-import-btn');
    var inspectBtn = document.getElementById('slm-hf-inspect-btn');
    var progWrap = document.getElementById('slm-hf-progress');
    var progFill = document.getElementById('slm-hf-fill');
    var progStatus = document.getElementById('slm-hf-prog-status');
    var progPct = document.getElementById('slm-hf-pct');

    var idx = Number(variantSelect ? variantSelect.value : 0) || 0;
    var variant = (_inspectedHfRepo.variants && _inspectedHfRepo.variants[idx]) || null;
    if (!variant) return;

    var targetModelId = _inspectedHfRepo.suggestedId || ('hf-' + Date.now());
    var displayName = (nameInput && nameInput.value.trim()) ? nameInput.value.trim() : (_inspectedHfRepo.displayName || targetModelId);

    _activeDownloadModelId = targetModelId;
    if (importBtn) importBtn.disabled = true;
    if (inspectBtn) inspectBtn.disabled = true;
    if (progWrap) progWrap.style.display = 'flex';
    if (progFill) progFill.style.width = '0%';
    if (progPct) progPct.textContent = '0%';
    _setHfStatus('', false);

    var unsub = null;
    if (typeof global.Desktop.onSlmDownloadProgress === 'function') {
      unsub = global.Desktop.onSlmDownloadProgress(function (prog) {
        if (!prog || prog.modelId !== targetModelId) return;
        var pct = Math.max(0, Math.min(100, Number(prog.percent) || 0));
        if (progFill) progFill.style.width = pct + '%';
        if (progPct) progPct.textContent = Math.round(pct) + '%';
        if (progStatus) {
          if (prog.phase === 'extracting') {
            progStatus.textContent = _t('slmExtracting', 'Verifying model files...');
          } else if (prog.currentFile) {
            progStatus.textContent = prog.currentFile;
          }
        }
      });
    }

    try {
      var res = await global.Desktop.slmImportHfModel({
        repo: _inspectedHfRepo.repo,
        modelId: targetModelId,
        displayName: displayName,
        backend: variant.backend || 'onnx',
        ggufFile: variant.ggufFile || '',
        onnxFile: variant.onnxFile,
        extraFiles: variant.extraFiles,
        dtype: variant.dtype,
        modelFileName: variant.modelFileName,
        useExternalData: variant.useExternalData,
        totalBytes: variant.totalBytes
      });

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

    var progWrap = document.getElementById('slm-progress-' + modelId);
    var progFill = document.getElementById('slm-fill-' + modelId);
    var progStatus = document.getElementById('slm-status-' + modelId);
    var progPct = document.getElementById('slm-pct-' + modelId);
    var dlBtn = document.getElementById('slm-dl-btn-' + modelId);

    if (progWrap) progWrap.style.display = 'flex';
    if (dlBtn) dlBtn.disabled = true;

    try {
      if (global.SlmService && typeof global.SlmService.downloadModel === 'function') {
        await global.SlmService.downloadModel(modelId, function (prog) {
          var pct = Math.max(0, Math.min(100, Number(prog.percent) || 0));
          if (progFill) progFill.style.width = pct + '%';
          if (progPct) progPct.textContent = Math.round(pct) + '%';
          if (progStatus) {
            if (prog.phase === 'extracting') {
              progStatus.textContent = _t('slmExtracting', 'Verifying model files...');
            } else if (prog.currentFile) {
              progStatus.textContent = _t('slmDownloading', 'Downloading AI Model...') + ' (' + prog.currentFile + ')';
            } else {
              progStatus.textContent = _t('slmDownloading', 'Downloading AI Model...');
            }
          }
        });
      } else {
        throw new Error('SlmService download API unavailable');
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
    var bar = document.getElementById('slm-llama-bar');
    if (!bar) return;
    var isElec = Boolean(global.Desktop && typeof global.Desktop.isElectron === 'function' && global.Desktop.isElectron() && typeof global.Desktop.llamaGetStatus === 'function');
    bar.classList.toggle('is-visible', isElec);
    if (!isElec) return;

    var statusEl = document.getElementById('slm-llama-status-text');
    var dlBtn = document.getElementById('slm-llama-dl-btn');
    var delBtn = document.getElementById('slm-llama-del-btn');
    var cpuWrap = document.getElementById('slm-llama-cpu-wrap');
    var cpuCheckbox = document.getElementById('slm-llama-cpu-checkbox');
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
      if (installed && cpuCheckbox && typeof global.Desktop.slmGetConfig === 'function') {
        try {
          var cfgRes = await global.Desktop.slmGetConfig();
          var dev = (cfgRes && cfgRes.ok && cfgRes.config && cfgRes.config.device) ? cfgRes.config.device : 'auto';
          cpuCheckbox.checked = (dev === 'cpu');
        } catch (_) {}
      }
    } catch (_) {}
  }

  async function _downloadLlamaEngineFromModal() {
    if (_llamaEngineBusy) return;
    if (!global.Desktop || typeof global.Desktop.llamaDownloadEngine !== 'function') return;

    var dlBtn = document.getElementById('slm-llama-dl-btn');
    var progWrap = document.getElementById('slm-llama-progress');
    var progFill = document.getElementById('slm-llama-fill');
    var progStatus = document.getElementById('slm-llama-prog-status');
    var progPct = document.getElementById('slm-llama-pct');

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
