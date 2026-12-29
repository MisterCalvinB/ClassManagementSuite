/**
 * board-wordbank-import.js — Consumes wordbank selections / 2-hop clusters sent from
 * Manage Database (`cmt_board_wordbank_import` via localStorage + BroadcastChannel)
 * and lays them out as connected word nodes on the Board canvas.
 */
(function (global) {
  'use strict';

  const STORAGE_KEY = 'cmt_board_wordbank_import';
  const CHANNEL_NAME = 'cmt-board-wordbank-import';
  let _lastImportSignature = '';

  function normWord(val) {
    return String(val == null ? '' : val).trim().toLowerCase();
  }

  function toList(val) {
    if (Array.isArray(val)) return val.map(v => String(v == null ? '' : v).trim()).filter(Boolean);
    if (typeof val === 'string') return val.split(/[;,]/).map(s => s.trim()).filter(Boolean);
    return [];
  }

  function getBoardEl() {
    if (typeof global.board === 'function') return global.board();
    return document.getElementById('con-board');
  }

  function getNextNodeId() {
    if (typeof global.conGetNextId === 'function') return 'cn' + global.conGetNextId();
    global.conNextId = (global.conNextId || 1) + 1;
    return 'cn' + global.conNextId;
  }

  function createOrFindWordNode(item, x, y, brd) {
    const wordText = String(item.word || '').trim();
    const norm = normWord(wordText);
    if (!norm) return null;

    const existing = (global.conNodes || []).find(n =>
      normWord(n.baseWord || (n.el && n.el.textContent)) === norm
    );
    if (existing) {
      if (!existing.dbWord && item) existing.dbWord = item;
      return { node: existing, created: false };
    }

    const pos = typeof global.conFindFreePosition === 'function'
      ? global.conFindFreePosition(x, y)
      : { x, y };

    const id = getNextNodeId();
    const el = document.createElement('div');
    el.className = 'con-node';
    el.id = id;
    el.style.left = Math.round(pos.x) + 'px';
    el.style.top = Math.round(pos.y) + 'px';
    if (typeof global.conApplyDefaultWordFontSize === 'function') {
      global.conApplyDefaultWordFontSize(el);
    }
    if (global._bcNodeFontFamily) el.style.fontFamily = global._bcNodeFontFamily;
    brd.appendChild(el);

    const node = {
      id,
      el,
      x: Math.round(pos.x),
      y: Math.round(pos.y),
      dbWord: item,
      baseWord: wordText,
      fontFamily: global._bcNodeFontFamily || null
    };

    if (Array.isArray(global.conNodes)) global.conNodes.push(node);
    if (typeof global.conRenderNodeLabel === 'function') {
      global.conRenderNodeLabel(node);
    } else {
      el.textContent = wordText;
    }
    if (typeof global.conAttachNodeEvents === 'function') {
      global.conAttachNodeEvents(id, el);
    }
    return { node, created: true };
  }

  function importWordbankCluster(records) {
    if (!Array.isArray(records) || !records.length) return 0;
    const brd = getBoardEl();
    if (!brd) return 0;

    const sig = records.map(r => normWord(r && r.word)).filter(Boolean).join('|');
    if (!sig) return 0;
    if (sig === _lastImportSignature) return 0;
    _lastImportSignature = sig;
    setTimeout(() => { if (_lastImportSignature === sig) _lastImportSignature = ''; }, 1500);

    const canvasSize = typeof global.conGetBoardCanvasSize === 'function'
      ? global.conGetBoardCanvasSize(brd)
      : { width: Math.max(brd.clientWidth || 1200, brd.scrollWidth || 1200), height: Math.max(brd.clientHeight || 800, brd.scrollHeight || 800) };

    const wrap = brd.parentElement;
    const centerX = wrap
      ? (wrap.scrollLeft + (wrap.clientWidth || 900) / 2)
      : (canvasSize.width / 2);
    const centerY = wrap
      ? (wrap.scrollTop + (wrap.clientHeight || 600) / 2)
      : (canvasSize.height / 2);

    const nodeByNorm = new Map();
    let createdCount = 0;

    // Place seed (first item) near center, others in concentric radial rings
    const total = records.length;
    records.forEach((item, idx) => {
      if (!item || !item.word) return;
      let tx = centerX - 50;
      let ty = centerY - 20;
      if (idx > 0) {
        const ring = idx <= 8 ? 1 : 2;
        const ringCount = ring === 1 ? Math.min(8, total - 1) : Math.max(1, total - 9);
        const ringIdx = ring === 1 ? (idx - 1) : (idx - 9);
        const radius = ring === 1 ? 180 : 330;
        const angle = (2 * Math.PI * ringIdx / ringCount) - Math.PI / 2;
        tx = centerX + Math.cos(angle) * radius - 50;
        ty = centerY + Math.sin(angle) * radius - 20;
      }
      tx = Math.max(24, Math.min(canvasSize.width - 140, tx));
      ty = Math.max(24, Math.min(canvasSize.height - 60, ty));

      const res = createOrFindWordNode(item, tx, ty, brd);
      if (res && res.node) {
        nodeByNorm.set(normWord(item.word), { node: res.node, item });
        if (res.created) createdCount++;
      }
    });

    // Connect synonym and antonym edges between imported nodes
    if (typeof global.conAddEdge === 'function') {
      nodeByNorm.forEach(({ node: nodeA, item: itemA }, normA) => {
        toList(itemA.synonyms).forEach(syn => {
          const target = nodeByNorm.get(normWord(syn));
          if (target && target.node.id !== nodeA.id) {
            global.conAddEdge(nodeA.id, target.node.id, 'synonym', '#6abf8e');
          }
        });
        toList(itemA.antonyms).forEach(ant => {
          const target = nodeByNorm.get(normWord(ant));
          if (target && target.node.id !== nodeA.id) {
            global.conAddEdge(nodeA.id, target.node.id, 'antonym', '#c96b6b');
          }
        });
      });
    }

    if (typeof global.conRedrawEdges === 'function') global.conRedrawEdges();
    if (typeof global.conUpdateInstructions === 'function') global.conUpdateInstructions();
    if (typeof global.conSaveHistory === 'function') global.conSaveHistory();
    if (typeof global.conAutoSave === 'function') global.conAutoSave();

    if (typeof global.showToast === 'function' && createdCount > 0) {
      global.showToast(`Added ${createdCount} word(s) to Board.`);
    }
    return createdCount;
  }

  function consumePendingStorageImport() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      localStorage.removeItem(STORAGE_KEY);
      if (Array.isArray(parsed) && parsed.length) {
        importWordbankCluster(parsed);
        return true;
      }
    } catch (e) {
      console.warn('board-wordbank-import failed:', e);
    }
    return false;
  }

  // Live BroadcastChannel listener when Board is already open
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const bc = new BroadcastChannel(CHANNEL_NAME);
      bc.onmessage = function (ev) {
        if (ev && ev.data && Array.isArray(ev.data.records) && ev.data.records.length) {
          try { localStorage.removeItem(STORAGE_KEY); } catch (_) {}
          importWordbankCluster(ev.data.records);
        }
      };
    } catch (_) {}
  }

  // Startup check when opened with ?importWordbank=1
  document.addEventListener('DOMContentLoaded', function () {
    const sp = new URLSearchParams(location.search || '');
    if (sp.get('importWordbank') === '1') {
      // Wait briefly for board-main.js to finish initial session/canvas setup
      setTimeout(consumePendingStorageImport, 250);
    }
  });

  global.conImportWordbankCluster = importWordbankCluster;
})(window);
