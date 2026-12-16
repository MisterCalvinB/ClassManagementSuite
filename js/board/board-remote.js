/**
 * js/board/board-remote.js
 * Board integration for Multi-App Phone Remote (gated by DevFeatures 'phoneRemote').
 */
(function (global) {
  'use strict';

  let _curtainEl = null;

  function _toggleCurtain() {
    if (_curtainEl && document.body.contains(_curtainEl)) {
      _curtainEl.remove();
      _curtainEl = null;
      return false;
    }
    _curtainEl = document.createElement('div');
    _curtainEl.id = 'board-remote-curtain';
    _curtainEl.style.cssText = 'position:fixed;inset:0;background:#0f172a;z-index:99990;display:flex;align-items:center;justify-content:center;color:#94a3b8;font-family:Lexend,sans-serif;font-size:1rem;cursor:pointer;';
    _curtainEl.textContent = 'Screen paused — tap or press Esc to resume';
    _curtainEl.addEventListener('click', function () {
      if (_curtainEl) { _curtainEl.remove(); _curtainEl = null; }
      if (global.RemoteHost) global.RemoteHost.pushStateDebounced(100);
    });
    document.body.appendChild(_curtainEl);
    return true;
  }

  function _getBoardState() {
    const pages = Array.isArray(global.conPages) ? global.conPages : [];
    const curIdx = typeof global.conCurrentPageIdx === 'number' ? global.conCurrentPageIdx : 0;
    const nodesMap = global.conNodes || global.nodes || {};
    const groupsMap = global.conGroups || global.groups || {};

    const nodeList = [];
    const entries = nodesMap instanceof Map ? Array.from(nodesMap.entries()) : Object.entries(nodesMap || {});
    for (let i = 0; i < entries.length && nodeList.length < 40; i++) {
      const id = entries[i][0];
      const n = entries[i][1];
      if (!n) continue;
      const title = String(n.title || n.word || n.text || n.label || ('Node ' + id)).replace(/<[^>]+>/g, '').trim().slice(0, 40);
      if (title) nodeList.push({ id: id, title: title });
    }

    const groupList = [];
    const gEntries = groupsMap instanceof Map ? Array.from(groupsMap.entries()) : Object.entries(groupsMap || {});
    for (let j = 0; j < gEntries.length && groupList.length < 25; j++) {
      const gid = gEntries[j][0];
      const g = gEntries[j][1];
      if (!g) continue;
      const title = String(g.title || g.name || ('Group ' + gid)).trim().slice(0, 40);
      groupList.push({ id: gid, title: title });
    }

    const mirrorBtn = document.getElementById('con-mirror-btn');
    const mirrorOpen = !!(mirrorBtn && mirrorBtn.classList.contains('active'));

    return {
      currentPageIndex: curIdx,
      pageCount: Math.max(1, pages.length),
      pages: pages.map(function (p, i) {
        return { id: (p && p.id) || i, title: (p && p.title) || ('Page ' + (i + 1)) };
      }),
      mirrorOpen: mirrorOpen,
      curtainActive: !!(_curtainEl && document.body.contains(_curtainEl)),
      nodes: nodeList,
      groups: groupList
    };
  }

  function _collectOccupiedRects() {
    const rects = [];
    const pad = 24;
    function pushRect(x, y, w, h) {
      const nx = Number(x);
      const ny = Number(y);
      const nw = Math.max(40, Number(w) || 160);
      const nh = Math.max(30, Number(h) || 80);
      if (Number.isFinite(nx) && Number.isFinite(ny)) {
        rects.push({ x1: nx - pad, y1: ny - pad, x2: nx + nw + pad, y2: ny + nh + pad });
      }
    }

    // Read live DOM boxes first for exact rendered dimensions
    const selectors = '.con-node, .con-note, .con-media-widget, .con-group-box';
    document.querySelectorAll(selectors).forEach(function (el) {
      if (el.style.display === 'none') return;
      pushRect(el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight);
    });

    // Also include data-model items in case any are not yet measured
    const nodes = global.conNodes || global.nodes;
    if (nodes) {
      const list = nodes instanceof Map ? Array.from(nodes.values()) : (Array.isArray(nodes) ? nodes : Object.values(nodes));
      list.forEach(function (n) { if (n) pushRect(n.x, n.y, n.width || n.w || 160, n.height || n.h || 60); });
    }
    if (Array.isArray(global.conNotes)) {
      global.conNotes.forEach(function (n) { if (n) pushRect(n.x, n.y, n.width || 220, n.height || 90); });
    }
    const media = typeof global.conGetMediaItems === 'function' ? global.conGetMediaItems() : (global.conMediaItems || []);
    if (Array.isArray(media)) {
      media.forEach(function (m) { if (m) pushRect(m.x, m.y, m.w || 260, m.h || 200); });
    }
    return rects;
  }

  function _findFreeBoardSpot(itemW, itemH) {
    const board = document.getElementById('constellation-board');
    const startX = board ? Math.max(40, Math.round((board.scrollLeft || 0) + 60)) : 60;
    const startY = board ? Math.max(40, Math.round((board.scrollTop || 0) + 60)) : 60;
    const maxW = board ? Math.max(startX + itemW + 800, board.scrollWidth || 2400) : 2400;
    const maxH = board ? Math.max(startY + itemH + 800, board.scrollHeight || 1800) : 1800;
    const rects = _collectOccupiedRects();

    function overlaps(x, y) {
      const x2 = x + itemW;
      const y2 = y + itemH;
      for (let i = 0; i < rects.length; i++) {
        const r = rects[i];
        if (x < r.x2 && x2 > r.x1 && y < r.y2 && y2 > r.y1) return true;
      }
      return false;
    }

    const stepX = 40;
    const stepY = 40;
    for (let ring = 0; ring < 35; ring++) {
      for (let dy = 0; dy <= ring * stepY; dy += stepY) {
        for (let dx = 0; dx <= ring * stepX; dx += stepX) {
          const cx = startX + dx;
          const cy = startY + dy;
          if (cx + itemW <= maxW && cy + itemH <= maxH && !overlaps(cx, cy)) {
            return { x: cx, y: cy };
          }
        }
      }
    }
    return { x: startX + ((rects.length % 8) * 35), y: startY + ((rects.length % 8) * 35) };
  }

  async function _insertPhonePhoto(dataUrl) {
    const match = String(dataUrl || '').match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i);
    if (!match) return;
    const mime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
    const base64 = match[2];
    const ext = mime === 'image/png' ? 'png' : (mime === 'image/webp' ? 'webp' : 'jpg');
    const ts = Date.now();
    const filename = 'phone-photo-' + ts + '.' + ext;

    const newAtt = {
      id: 'att-phone-' + ts,
      name: filename,
      mime: mime,
      kind: 'pics',
      size: Math.floor(base64.length * 0.75),
      base64: base64,
      _cachedDataUrl: dataUrl,
      _alreadyOptimized: true
    };

    if (typeof global.conAttachments !== 'undefined' && Array.isArray(global.conAttachments)) {
      global.conAttachments.push(newAtt);
    } else if (Array.isArray(window.conAttachments)) {
      window.conAttachments.push(newAtt);
    }
    if (typeof global.conRenderAttachmentSummary === 'function') {
      try { global.conRenderAttachmentSummary(); } catch (_) {}
    }

    const imgW = global._bcImageInsertWidth || 260;
    const spot = _findFreeBoardSpot(imgW, 220);
    if (typeof global.conInsertAttachmentById === 'function') {
      await global.conInsertAttachmentById(newAtt.id, {
        x: spot.x,
        y: spot.y,
        skipConvertModal: true,
        silent: true
      });
    }
    if (typeof global.showToast === 'function') {
      global.showToast('Photo added to Board');
    } else if (typeof global.mdbToast === 'function') {
      global.mdbToast('Photo added to Board');
    }
  }

  function _handleBoardAction(act) {
    if (!act || !act.action) return;
    const action = act.action;
    const p = act.payload || {};

    if (action === 'page_prev') {
      const btn = document.getElementById('con-page-prev-btn');
      if (btn && !btn.disabled) btn.click();
    } else if (action === 'page_next') {
      const btn = document.getElementById('con-page-next-btn');
      if (btn && !btn.disabled) btn.click();
    } else if (action === 'page_goto' && p.pageIndex != null) {
      if (typeof global.conSwitchToPage === 'function') {
        global.conSwitchToPage(Number(p.pageIndex));
      } else {
        const strip = document.getElementById('con-page-mini-strip');
        const items = strip ? strip.children : [];
        if (items[Number(p.pageIndex)]) items[Number(p.pageIndex)].click();
      }
    } else if (action === 'zoom_in') {
      if (typeof global.zoomBy === 'function') global.zoomBy(1.15);
      else if (typeof global.conZoomIn === 'function') global.conZoomIn();
    } else if (action === 'zoom_out') {
      if (typeof global.zoomBy === 'function') global.zoomBy(0.87);
      else if (typeof global.conZoomOut === 'function') global.conZoomOut();
    } else if (action === 'zoom_fit') {
      if (typeof global.conFitCanvas === 'function') global.conFitCanvas();
      else if (typeof global.fitCanvas === 'function') global.fitCanvas();
    } else if (action === 'toggle_mirror') {
      const mirrorBtn = document.getElementById('con-mirror-btn');
      if (mirrorBtn) mirrorBtn.click();
    } else if (action === 'toggle_curtain') {
      _toggleCurtain();
    } else if (action === 'focus_node' && p.nodeId) {
      if (typeof global.conFocusNode === 'function') global.conFocusNode(p.nodeId);
      else {
        const el = document.querySelector('[data-node-id="' + String(p.nodeId).replace(/"/g, '') + '"]');
        if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
      }
    } else if (action === 'focus_group' && p.groupId) {
      if (typeof global.conFocusGroup === 'function') global.conFocusGroup(p.groupId);
    } else if (action === 'quick_note' && p.text) {
      const spot = _findFreeBoardSpot(240, 100);
      if (typeof global.conCreateTextNote === 'function') {
        global.conCreateTextNote(p.text, spot.x, spot.y, { fontSize: global._bcNoteFontSizeFree || 24 });
        if (typeof global._conMirrorBroadcast === 'function') {
          global._conMirrorBroadcast({ bumpRevision: true, forceRender: true });
        }
      } else if (typeof global.createBoardNote === 'function') {
        global.createBoardNote({ text: p.text, x: spot.x, y: spot.y });
      }
      if (typeof global.showToast === 'function') {
        global.showToast('Note added to Board');
      }
    } else if (action === 'quick_photo' && p.dataUrl) {
      _insertPhonePhoto(p.dataUrl).catch(function (err) {
        console.warn('[board-remote] quick_photo error:', err);
      });
    }

    if (global.RemoteHost) global.RemoteHost.pushStateDebounced(150);
  }

  function _init() {
    const btn = document.getElementById('board-remote-btn');
    if (btn && global.RemoteHost) {
      btn.addEventListener('click', function () {
        global.RemoteHost.openEasyWizard();
      });
    }

    if (global.RemoteHost && typeof global.RemoteHost.register === 'function') {
      global.RemoteHost.register({
        appId: 'board',
        getTitle: function () { return document.title || 'Board'; },
        getState: _getBoardState,
        onAction: _handleBoardAction,
        onStatus: function (st) {
          const badge = document.getElementById('board-remote-badge');
          if (badge) {
            const cnt = st ? Number(st.count || 0) : 0;
            badge.textContent = cnt > 0 ? String(cnt) : '';
            badge.style.display = cnt > 0 ? 'inline-block' : 'none';
          }
        }
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', _init);
  } else {
    _init();
  }
})(window);
