// Standalone Playable Games — Embedded Light Neobrutalist Mobile-First CSS
(function (global) {
  'use strict';

  function getStandaloneGameCss() {
    return `
:root {
  --bg: #f5f5f0;
  --surface: #ffffff;
  --surface-alt: #f0efe8;
  --ink: #222222;
  --ink-muted: #555555;
  --border: #333333;
  --shadow: 4px 4px 0 #555555;
  --shadow-sm: 3px 3px 0 #555555;
  --shadow-xs: 2px 2px 0 #888888;
  --amber: #e2c96e;
  --sage: #6abf8e;
  --slate: #5b8fcc;
  --violet: #8b7cc2;
  --rose: #c96b6b;
  --radius-lg: 10px;
  --radius-md: 6px;
  --radius-sm: 4px;
}
*, *::before, *::after { box-sizing: border-box; }
html, body {
  margin: 0;
  padding: 0;
  background: var(--bg);
  color: var(--ink);
  font-family: 'Lexend', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  line-height: 1.5;
  -webkit-tap-highlight-color: transparent;
}
.sg-shell {
  max-width: 960px;
  margin: 0 auto;
  padding: 16px 14px 48px;
}
.sg-header {
  background: var(--surface);
  border: 2px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
  padding: 14px 16px;
  margin-bottom: 18px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.sg-brand {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.sg-title {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 800;
  letter-spacing: -0.02em;
}
.sg-subtitle {
  margin: 0;
  font-size: 0.82rem;
  color: var(--ink-muted);
  font-weight: 600;
}
.sg-header-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.sg-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  padding: 8px 14px;
  font-family: inherit;
  font-size: 0.9rem;
  font-weight: 700;
  color: var(--ink);
  background: var(--surface);
  border: 2px solid var(--border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-sm);
  cursor: pointer;
  transition: transform 0.12s ease, opacity 0.12s ease;
  user-select: none;
}
.sg-btn:hover { transform: translate(-1px, -1px); }
.sg-btn:active { transform: translate(1px, 1px); }
.sg-btn:disabled { opacity: 0.5; cursor: not-allowed; transform: none; }
.sg-btn-primary { background: var(--ink); color: #ffffff; }
.sg-btn-amber { background: var(--amber); }
.sg-btn-sage { background: var(--sage); color: #111111; }
.sg-btn-slate { background: var(--slate); color: #ffffff; }
.sg-btn-rose { background: var(--rose); color: #ffffff; }
.sg-btn-sm { min-height: 36px; padding: 5px 10px; font-size: 0.82rem; box-shadow: var(--shadow-xs); }
.sg-select {
  min-height: 40px;
  padding: 6px 10px;
  font-family: inherit;
  font-size: 0.85rem;
  font-weight: 700;
  color: var(--ink);
  background: var(--surface);
  border: 2px solid var(--border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-xs);
  cursor: pointer;
}
.sg-badge {
  display: inline-block;
  padding: 2px 8px;
  font-size: 0.72rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  border: 1.5px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-alt);
}
.sg-badge-vocab { background: var(--amber); }
.sg-badge-quiz { background: var(--slate); color: #ffffff; }
.sg-badge-grammar { background: var(--sage); }
.sg-badge-sentence { background: var(--violet); color: #ffffff; }
.sg-badge-text { background: var(--rose); color: #ffffff; }

.sg-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 14px;
}
.sg-card {
  background: var(--surface);
  border: 2px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
  padding: 16px;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 10px;
}
.sg-card-clickable {
  cursor: pointer;
  transition: transform 0.12s ease;
}
.sg-card-clickable:hover { transform: translate(-2px, -2px); }
.sg-card-clickable:active { transform: translate(1px, 1px); }
.sg-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.sg-card-title {
  margin: 0;
  font-size: 1.05rem;
  font-weight: 800;
}
.sg-card-desc {
  margin: 0;
  font-size: 0.85rem;
  color: var(--ink-muted);
}
.sg-card-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--ink-muted);
  border-top: 1.5px dashed #cccccc;
  padding-top: 8px;
}
.sg-panel {
  background: var(--surface);
  border: 2px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
  padding: 18px;
}
.sg-game-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 16px;
  padding-bottom: 12px;
  border-bottom: 2px solid var(--border);
}
.sg-stats-row {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  align-items: center;
}
.sg-stat-pill {
  padding: 4px 10px;
  background: var(--surface-alt);
  border: 1.5px solid var(--border);
  border-radius: var(--radius-sm);
  font-size: 0.82rem;
  font-weight: 700;
}
.sg-prompt-box {
  background: var(--surface-alt);
  border: 2px solid var(--border);
  border-radius: var(--radius-md);
  padding: 16px;
  margin-bottom: 14px;
}
.sg-prompt-title {
  margin: 0 0 6px;
  font-size: 1.15rem;
  font-weight: 800;
}
.sg-choices {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 10px;
  margin-top: 12px;
}
.sg-choice-btn {
  text-align: left;
  justify-content: flex-start;
  width: 100%;
  min-height: 48px;
  padding: 10px 14px;
  white-space: normal;
  word-break: break-word;
}
.sg-choice-correct { background: var(--sage) !important; color: #111111 !important; }
.sg-choice-wrong { background: var(--rose) !important; color: #ffffff !important; }
.sg-input {
  width: 100%;
  min-height: 44px;
  padding: 10px 12px;
  font-family: inherit;
  font-size: 1rem;
  font-weight: 600;
  color: var(--ink);
  background: var(--surface);
  border: 2px solid var(--border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-xs);
}
.sg-input-row {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 12px;
}
.sg-input-row .sg-input { flex: 1 1 200px; }
.sg-feedback {
  margin-top: 12px;
  padding: 10px 14px;
  border: 2px solid var(--border);
  border-radius: var(--radius-md);
  font-weight: 700;
  font-size: 0.9rem;
}
.sg-feedback-ok { background: #d9f3e4; }
.sg-feedback-err { background: #f8dada; }
.sg-feedback-info { background: #fdf3c7; }

/* Flashcard */
.sg-flashcard {
  min-height: 200px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 24px 18px;
  background: var(--surface-alt);
  border: 2px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow);
  cursor: pointer;
  margin-bottom: 14px;
}
.sg-flashcard-main { font-size: 1.5rem; font-weight: 800; margin-bottom: 6px; }
.sg-flashcard-sub { font-size: 0.92rem; color: var(--ink-muted); font-weight: 600; }

/* Hangman */
.sg-hangman-word {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
  margin: 16px 0;
}
.sg-letter-slot {
  min-width: 32px;
  height: 40px;
  border-bottom: 3px solid var(--border);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 1.35rem;
  font-weight: 800;
  text-transform: uppercase;
}
.sg-kb-grid {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 6px;
  margin-top: 12px;
}
.sg-kb-key {
  min-width: 38px;
  min-height: 44px;
  padding: 4px 8px;
  font-weight: 800;
  font-size: 0.95rem;
}

/* Tiles (Scramble, Sentence Builder, Order Sentences) */
.sg-tile-tray {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  min-height: 54px;
  padding: 10px;
  background: var(--surface-alt);
  border: 2px dashed var(--border);
  border-radius: var(--radius-md);
  margin: 10px 0;
}
.sg-tile {
  min-height: 40px;
  padding: 6px 12px;
  background: var(--surface);
  border: 2px solid var(--border);
  border-radius: var(--radius-sm);
  box-shadow: var(--shadow-xs);
  font-weight: 700;
  font-size: 0.92rem;
  cursor: pointer;
}
.sg-tile-used { opacity: 0.35; cursor: default; }

/* Word Search */
.sg-ws-grid {
  display: grid;
  gap: 3px;
  margin: 12px auto;
  max-width: 440px;
  touch-action: manipulation;
}
.sg-ws-cell {
  aspect-ratio: 1 / 1;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 800;
  font-size: 0.88rem;
  background: var(--surface);
  border: 1.5px solid var(--border);
  border-radius: 3px;
  cursor: pointer;
  user-select: none;
}
.sg-ws-cell-sel { background: var(--amber); }
.sg-ws-cell-found { background: var(--sage); }
.sg-ws-words {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}
.sg-ws-word-found { text-decoration: line-through; opacity: 0.55; }

/* Order Sentences list */
.sg-order-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 12px 0;
}
.sg-order-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 10px 12px;
  background: var(--surface-alt);
  border: 2px solid var(--border);
  border-radius: var(--radius-md);
}
.sg-order-btns { display: flex; gap: 6px; flex-shrink: 0; }

/* Bank Viewer */
.sg-tabs {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 14px;
}
.sg-bank-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
  gap: 14px;
}
.sg-bank-item {
  background: var(--surface);
  border: 2px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-sm);
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.sg-bank-head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  border-bottom: 1.5px solid #e5e5de;
  padding-bottom: 8px;
}
.sg-bank-word {
  margin: 0;
  font-size: 1.18rem;
  font-weight: 800;
  color: var(--ink);
  letter-spacing: -0.01em;
}
.sg-bank-ipa {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.86rem;
  font-weight: 600;
  color: var(--ink-muted);
  background: var(--surface-alt);
  padding: 2px 8px;
  border-radius: var(--radius-sm);
  border: 1px solid #d4d4cc;
}
.sg-bank-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.sg-bank-tag {
  font-size: 0.72rem;
  font-weight: 800;
  text-transform: uppercase;
  padding: 2px 7px;
  border-radius: var(--radius-sm);
  border: 1.5px solid var(--border);
  background: var(--surface-alt);
}
.sg-bank-def {
  margin: 0;
  font-size: 0.94rem;
  font-weight: 600;
  color: var(--ink);
  border-left: 3px solid var(--amber);
  padding-left: 10px;
  line-height: 1.45;
}
.sg-bank-trans {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.sg-trans-chip {
  font-size: 0.8rem;
  font-weight: 600;
  padding: 3px 8px;
  background: #f8f8f4;
  border: 1.5px solid #cccccc;
  border-radius: var(--radius-sm);
}
.sg-trans-chip strong {
  font-weight: 800;
  margin-right: 4px;
}
.sg-bank-ex {
  margin: 0;
  padding: 8px 10px;
  background: var(--surface-alt);
  border-radius: var(--radius-sm);
  font-size: 0.85rem;
  font-style: italic;
  color: var(--ink-muted);
}

/* Reward Toast */
.sg-toast-stack {
  position: fixed;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 9999;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  pointer-events: none;
  width: min(92vw, 360px);
}
@keyframes sgToastPop {
  0% { opacity: 0; transform: translateY(-10px) scale(0.95); }
  100% { opacity: 1; transform: translateY(0) scale(1); }
}
.sg-toast {
  background: var(--sage);
  color: #111111;
  border: 2px solid var(--border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow);
  padding: 9px 16px;
  font-size: 0.92rem;
  font-weight: 800;
  text-align: center;
  animation: sgToastPop 0.16s ease-out;
}
.sg-toast-streak {
  background: var(--amber);
}

/* Used Words Panel */
.sg-used-panel {
  margin-bottom: 14px;
  padding: 12px 14px;
  background: var(--surface-alt);
  border: 2px solid var(--border);
  border-radius: var(--radius-md);
}
.sg-used-title {
  margin: 0 0 8px;
  font-size: 0.84rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.sg-used-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.sg-used-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  background: var(--surface);
  border: 1.5px solid var(--border);
  border-radius: var(--radius-sm);
  font-size: 0.82rem;
  font-weight: 700;
}
.sg-used-chip-ok { background: #d9f3e4; }
.sg-used-chip-err { background: #f8dada; }
.sg-hidden { display: none !important; }

@media (max-width: 600px) {
  .sg-shell { padding: 10px 10px 36px; }
  .sg-header { padding: 12px; }
  .sg-title { font-size: 1.1rem; }
  .sg-panel { padding: 14px 12px; }
  .sg-grid { grid-template-columns: 1fr; }
  .sg-choices { grid-template-columns: 1fr; }
}
@media print {
  .sg-header-actions, .sg-game-bar .sg-btn, .sg-tabs { display: none !important; }
  .sg-card, .sg-panel, .sg-bank-item { box-shadow: none !important; break-inside: avoid; }
}
`;
  }

  global.StandaloneGameCss = { getStandaloneGameCss };
})(window);
