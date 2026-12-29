/**
 * Class Management Tools — Board Custom Shortcuts & Action Manager
 * Manages custom keyboard shortcuts, quick action dispatchers, and shortcuts help modal.
 */
(function (global) {
  'use strict';
  var Board = global.Board = global.Board || {};

  var conNormalizeColorHex = global.conNormalizeColorHex || window.conNormalizeColorHex || function (hex) {
    if (typeof window !== 'undefined' && typeof window.conNormalizeColorHex === 'function' && window.conNormalizeColorHex !== conNormalizeColorHex) {
      return window.conNormalizeColorHex(hex);
    }
    return String(hex || '');
  };
  var conRenderBoardBgPresetsInContextMenu = global.conRenderBoardBgPresetsInContextMenu || window.conRenderBoardBgPresetsInContextMenu || function () {
    if (typeof window !== 'undefined' && typeof window.conRenderBoardBgPresetsInContextMenu === 'function' && window.conRenderBoardBgPresetsInContextMenu !== conRenderBoardBgPresetsInContextMenu) {
      return window.conRenderBoardBgPresetsInContextMenu();
    }
  };
  var conApplyBoardBgColor = global.conApplyBoardBgColor || window.conApplyBoardBgColor || function () {
    if (typeof window !== 'undefined' && typeof window.conApplyBoardBgColor === 'function' && window.conApplyBoardBgColor !== conApplyBoardBgColor) {
      return window.conApplyBoardBgColor();
    }
  };

  var _BC_A4_SIZE_PX = global._BC_A4_SIZE_PX = window._BC_A4_SIZE_PX = window._BC_A4_SIZE_PX || {
    landscape: { w: 1123, h: 794 },
    portrait: { w: 794, h: 1123 }
  };

  var _bcNormalizeBoardLayoutPreset = global._bcNormalizeBoardLayoutPreset = window._bcNormalizeBoardLayoutPreset = function (v) {
    if (typeof window !== 'undefined' && typeof window._bcNormalizeBoardLayoutPreset === 'function' && window._bcNormalizeBoardLayoutPreset !== _bcNormalizeBoardLayoutPreset) {
      return window._bcNormalizeBoardLayoutPreset(v);
    }
    const s = String(v || '').trim().toLowerCase();
    if (s === 'a4-landscape' || s === 'a4-portrait' || s === 'custom') return s;
    return 'flex';
  };

  var _bcNormalizeBoardOrientation = global._bcNormalizeBoardOrientation = window._bcNormalizeBoardOrientation = function (v) {
    if (typeof window !== 'undefined' && typeof window._bcNormalizeBoardOrientation === 'function' && window._bcNormalizeBoardOrientation !== _bcNormalizeBoardOrientation) {
      return window._bcNormalizeBoardOrientation(v);
    }
    return String(v || '').trim().toLowerCase() === 'portrait' ? 'portrait' : 'landscape';
  };

  var _bcClampBoardDimension = global._bcClampBoardDimension = window._bcClampBoardDimension = function (v, fallback) {
    if (typeof window !== 'undefined' && typeof window._bcClampBoardDimension === 'function' && window._bcClampBoardDimension !== _bcClampBoardDimension) {
      return window._bcClampBoardDimension(v, fallback);
    }
    const n = Math.round(Number(v));
    if (!Number.isFinite(n)) return fallback;
    return Math.max(320, Math.min(12000, n));
  };

  var _bcResolveBoardLayoutSettings = global._bcResolveBoardLayoutSettings = window._bcResolveBoardLayoutSettings = function (cfg) {
    if (typeof window !== 'undefined' && typeof window._bcResolveBoardLayoutSettings === 'function' && window._bcResolveBoardLayoutSettings !== _bcResolveBoardLayoutSettings) {
      return window._bcResolveBoardLayoutSettings(cfg);
    }
    return { preset: 'flex', customOrientation: 'landscape', customWidth: 1600, customHeight: 1000, dims: null };
  };

  var _bcApplyBoardLayout = global._bcApplyBoardLayout = window._bcApplyBoardLayout = function (layout) {
    if (typeof window !== 'undefined' && typeof window._bcApplyBoardLayout === 'function' && window._bcApplyBoardLayout !== _bcApplyBoardLayout) {
      return window._bcApplyBoardLayout(layout);
    }
  };

  var _bcSyncBoardLayoutControls = global._bcSyncBoardLayoutControls = window._bcSyncBoardLayoutControls = function () {
    if (typeof window !== 'undefined' && typeof window._bcSyncBoardLayoutControls === 'function' && window._bcSyncBoardLayoutControls !== _bcSyncBoardLayoutControls) {
      return window._bcSyncBoardLayoutControls();
    }
  };

  var _bcApplyCustomOrientationInInputs = global._bcApplyCustomOrientationInInputs = window._bcApplyCustomOrientationInInputs = function () {
    if (typeof window !== 'undefined' && typeof window._bcApplyCustomOrientationInInputs === 'function' && window._bcApplyCustomOrientationInInputs !== _bcApplyCustomOrientationInInputs) {
      return window._bcApplyCustomOrientationInInputs();
    }
  };

  var conExtractBoardBgPresetsFromConfig = global.conExtractBoardBgPresetsFromConfig = window.conExtractBoardBgPresetsFromConfig = function (bc) {
    if (typeof window !== 'undefined' && typeof window.conExtractBoardBgPresetsFromConfig === 'function' && window.conExtractBoardBgPresetsFromConfig !== conExtractBoardBgPresetsFromConfig) {
      return window.conExtractBoardBgPresetsFromConfig(bc);
    }
    return ['#ffffff', '#f8fafc', '#f4f1de', '#ecfdf5', '#fff7ed', '#fee2e2', '#e0f2fe', '#ede9fe'];
  };

  var conRenderBoardLayoutOptionsInContextMenu = global.conRenderBoardLayoutOptionsInContextMenu = window.conRenderBoardLayoutOptionsInContextMenu = function () {
    if (typeof window !== 'undefined' && typeof window.conRenderBoardLayoutOptionsInContextMenu === 'function' && window.conRenderBoardLayoutOptionsInContextMenu !== conRenderBoardLayoutOptionsInContextMenu) {
      return window.conRenderBoardLayoutOptionsInContextMenu();
    }
  };

  var _BC_PEN_PRESET_DEFAULTS = global._BC_PEN_PRESET_DEFAULTS = window._BC_PEN_PRESET_DEFAULTS = window._BC_PEN_PRESET_DEFAULTS || [
    { name: 'Red', color: '#e53935', opacity: 1, thickness: 4, shape: '' },
    { name: 'Highlighter', color: '#fdd835', opacity: 0.4, thickness: 16, shape: '' },
    { name: 'Blue thin', color: '#1e88e5', opacity: 1, thickness: 2, shape: '' }
  ];

  var _BC_PEN_SHAPE_OPTIONS = global._BC_PEN_SHAPE_OPTIONS = window._BC_PEN_SHAPE_OPTIONS = window._BC_PEN_SHAPE_OPTIONS || [
    { value: '', label: ' Freehand' },
    { value: 'rect', label: '▭ Rect' },
    { value: 'circle', label: '⬭ Ellipse' },
    { value: 'diamond', label: '◇ Diamond' },
    { value: 'polygon', label: '⬡ Polygon' },
    { value: 'line', label: '╲ Line' },
    { value: 'arrow', label: '→ Arrow' }
  ];

  var _BC_FONT_OPTIONS = global._BC_FONT_OPTIONS = window._BC_FONT_OPTIONS = window._BC_FONT_OPTIONS || [];

  var _bcBuildFontSelect = global._bcBuildFontSelect = window._bcBuildFontSelect = (typeof window !== 'undefined' && typeof window._bcBuildFontSelect === 'function')
    ? window._bcBuildFontSelect
    : function (id, selectedValue, onchangeExpr) {
        const sel = document.createElement('select');
        sel.id = id;
        if (selectedValue) sel.value = selectedValue;
        return sel;
      };

  var _bcFontSelectHtml = global._bcFontSelectHtml = window._bcFontSelectHtml = (typeof window !== 'undefined' && typeof window._bcFontSelectHtml === 'function')
    ? window._bcFontSelectHtml
    : function (idAttr) {
        return `<select id="${idAttr}" class="bc-select bc-font-select"><option value="">— Default (inherit) —</option></select>`;
      };

  var _bcBuildPenPresetList = global._bcBuildPenPresetList = window._bcBuildPenPresetList = (typeof window !== 'undefined' && typeof window._bcBuildPenPresetList === 'function')
    ? window._bcBuildPenPresetList
    : function (containerId, presets) {
        if (typeof window !== 'undefined' && typeof window.conDrawInitPenPresets === 'function') {
          return window.conDrawInitPenPresets();
        }
      };

  var _bcGetPenPresets = global._bcGetPenPresets = window._bcGetPenPresets = (typeof window !== 'undefined' && typeof window._bcGetPenPresets === 'function')
    ? window._bcGetPenPresets
    : function () {
        return window._bcPenPresets || [];
      };



    // ============================================================
    // BOARD CUSTOM KEYBOARD SHORTCUTS & QUICK ACTIONS MANAGER
    // ============================================================

    const BOARD_SHORTCUTS_STORAGE_KEY = 'BOARD_CUSTOM_SHORTCUTS_V2';
    const BOARD_QUICK_ACTIONS_STORAGE_KEY = 'BOARD_QUICK_ACTIONS_V2';

    let _bcActiveRecordingActionId = null;
    let _bcRecordingKeydownHandler = null;
    let _bcShortcutsDraftMap = {};
    let _bcQuickActionsDraftList = [];

    function _boardNudgeSelected(dx, dy) {
      // 1. Nodes
      const conSelected = window.conGetSelected ? window.conGetSelected() : (typeof conSelected !== 'undefined' ? conSelected : (global.conSelected || null));
      const conMultiSelected = window.conGetMultiSelected ? window.conGetMultiSelected() : (typeof conMultiSelected !== 'undefined' ? conMultiSelected : (global.conMultiSelected || null));
      const conNodes = window.conGetNodes ? window.conGetNodes() : (typeof conNodes !== 'undefined' ? conNodes : (global.conNodes || []));
      const targets = (conMultiSelected && conMultiSelected.size > 0)
        ? conNodes.filter(n => conMultiSelected.has(n.id))
        : (conSelected ? [conNodes.find(n => n.id === conSelected)].filter(Boolean) : []);

      // 2. Notes
      const conNoteSelected = (typeof window.conGetNoteSelected === 'function')
        ? window.conGetNoteSelected()
        : ((typeof window.conNoteSelected !== 'undefined' && window.conNoteSelected)
          ? window.conNoteSelected
          : (typeof global.conNoteSelected !== 'undefined' ? global.conNoteSelected : null));
      const activeNote = (typeof window._wnActiveNote !== 'undefined' && window._wnActiveNote)
        ? window._wnActiveNote
        : (typeof _wnActiveNote !== 'undefined' ? _wnActiveNote : null);
      const liveNotes = (typeof window.conGetNotes === 'function')
        ? window.conGetNotes()
        : ((typeof window.conNotes !== 'undefined' && Array.isArray(window.conNotes))
          ? window.conNotes
          : (typeof global.conNotes !== 'undefined' && Array.isArray(global.conNotes) ? global.conNotes : []));
      const noteIdSet = new Set();
      if (conNoteSelected && conNoteSelected.size > 0) {
        conNoteSelected.forEach(id => noteIdSet.add(String(id)));
      }
      document.querySelectorAll('#constellation-board .con-word-note.wn-selected, #constellation-board .ta-word-note.wn-selected').forEach(el => {
        const did = el.dataset.id || el.id;
        if (did) noteIdSet.add(String(did));
      });
      if (noteIdSet.size === 0 && activeNote && activeNote.id) {
        const isNoteFocused = !!(document.activeElement && document.activeElement.closest && document.activeElement.closest('.con-word-note, .ta-word-note'));
        const isNoteOverlayActive = !!(document.getElementById('wn-style-overlay') && document.getElementById('wn-style-overlay').classList.contains('active'));
        if (isNoteFocused || isNoteOverlayActive) {
          noteIdSet.add(String(activeNote.id));
        }
      }
      const noteTargets = noteIdSet.size > 0
        ? liveNotes.filter(n => n && noteIdSet.has(String(n.id)) && !n.locked)
        : [];

      // 3. Media Items
      const conMediaSelected = window.conGetMediaSelected ? window.conGetMediaSelected() : (typeof conMediaSelected !== 'undefined' ? conMediaSelected : (global.conMediaSelected || null));
      const conMediaItems = window.conGetMediaItems ? window.conGetMediaItems() : (typeof conMediaItems !== 'undefined' ? conMediaItems : (global.conMediaItems || []));
      const mediaTargets = (conMediaSelected && conMediaSelected.size > 0)
        ? conMediaItems.filter(m => conMediaSelected.has(m.id) && !m.locked)
        : [];

      // 4. Shapes
      const conShapeSelected = (typeof window.conGetShapeSelected === 'function')
        ? window.conGetShapeSelected()
        : ((typeof window._conShapeSelected !== 'undefined' && window._conShapeSelected)
          ? window._conShapeSelected
          : (typeof global._conShapeSelected !== 'undefined' ? global._conShapeSelected : null));
      const liveShapes = (typeof window.conGetShapes === 'function')
        ? window.conGetShapes()
        : ((typeof window.conShapes !== 'undefined' && Array.isArray(window.conShapes))
          ? window.conShapes
          : (typeof global.conShapes !== 'undefined' && Array.isArray(global.conShapes) ? global.conShapes : []));
      const shapeTargets = (conShapeSelected && conShapeSelected.size > 0)
        ? liveShapes.filter(s => s && (conShapeSelected.has(s.id) || conShapeSelected.has(String(s.id))))
        : [];

      // 5. Drawings
      const conDrawingSelected = (typeof window.conGetDrawingSelected === 'function')
        ? window.conGetDrawingSelected()
        : ((typeof window.conDrawingSelected !== 'undefined' && window.conDrawingSelected)
          ? window.conDrawingSelected
          : (typeof global.conDrawingSelected !== 'undefined' ? global.conDrawingSelected : null));
      const liveDrawings = (typeof window.conGetDrawings === 'function')
        ? window.conGetDrawings()
        : ((typeof window.conDrawings !== 'undefined' && Array.isArray(window.conDrawings))
          ? window.conDrawings
          : (typeof global.conDrawings !== 'undefined' && Array.isArray(global.conDrawings) ? global.conDrawings : []));
      const drawTargets = (conDrawingSelected && conDrawingSelected.size > 0)
        ? liveDrawings.filter(d => d && (conDrawingSelected.has(d.id) || conDrawingSelected.has(String(d.id))))
        : [];

      // 6. Tables
      const conTableSelected = (typeof window.conGetTableSelected === 'function')
        ? window.conGetTableSelected()
        : ((typeof window.conTableSelected !== 'undefined' && window.conTableSelected)
          ? window.conTableSelected
          : (typeof global.conTableSelected !== 'undefined' ? global.conTableSelected : null));
      const liveTables = (typeof window.conGetTables === 'function')
        ? window.conGetTables()
        : ((typeof window.conTables !== 'undefined' && Array.isArray(window.conTables))
          ? window.conTables
          : (typeof global.conTables !== 'undefined' && Array.isArray(global.conTables) ? global.conTables : []));
      const tableTargets = (conTableSelected && conTableSelected.size > 0)
        ? liveTables.filter(t => t && (conTableSelected.has(t.id) || conTableSelected.has(String(t.id))))
        : [];

      // 7. Groups (Focused Group without individual sub-selections)
      const focusedGroupId = (typeof window.conGetGroupFocused === 'function')
        ? window.conGetGroupFocused()
        : ((typeof window.conGroupFocused !== 'undefined' && window.conGroupFocused)
          ? window.conGroupFocused
          : (typeof global.conGroupFocused !== 'undefined' ? global.conGroupFocused : null));
      const liveGroups = (typeof window.conGetGroups === 'function')
        ? window.conGetGroups()
        : ((typeof window.conGroups !== 'undefined' && Array.isArray(window.conGroups))
          ? window.conGroups
          : (typeof global.conGroups !== 'undefined' && Array.isArray(global.conGroups) ? global.conGroups : []));
      const focusedGroup = (focusedGroupId && !targets.length && !noteTargets.length && !mediaTargets.length && !shapeTargets.length && !drawTargets.length && !tableTargets.length)
        ? liveGroups.find(g => g && (g.id === focusedGroupId || String(g.id) === String(focusedGroupId)))
        : null;

      const hasAnyTargets = targets.length > 0 || noteTargets.length > 0 || mediaTargets.length > 0 ||
        shapeTargets.length > 0 || drawTargets.length > 0 || tableTargets.length > 0 || !!focusedGroup;

      if (!hasAnyTargets) return false;

      if (typeof window.conPushUndo === 'function') window.conPushUndo();
      else if (typeof global.conPushUndo === 'function') global.conPushUndo();
      else if (typeof conPushUndo === 'function') conPushUndo();

      // Move Nodes
      const movedPhraseGroups = new Set();
      const isLocked = typeof window.conIsNodeLocked === 'function' ? window.conIsNodeLocked : function () { return false; };
      const groupOf = typeof window.conGroupOfNode === 'function' ? window.conGroupOfNode : function () { return null; };
      const phraseLayout = typeof window.conPhraseGroupLayout === 'function' ? window.conPhraseGroupLayout : function () {};
      targets.forEach(node => {
        if (isLocked(node)) return;
        const pg = groupOf(node.id);
        if (pg && pg.phraseGroup) {
          movedPhraseGroups.add(pg);
          if ((node.phraseOrder || 0) !== 0) return;
          const anchor = conNodes.find(n => pg.nodeIds.includes(n.id) && (n.phraseOrder || 0) === 0);
          if (anchor) {
            anchor.x = Math.max(0, (anchor.x != null ? anchor.x : 0) + dx);
            anchor.y = Math.max(0, (anchor.y != null ? anchor.y : 0) + dy);
            if (anchor.el) {
              anchor.el.style.left = anchor.x + 'px';
              anchor.el.style.top = anchor.y + 'px';
            }
          }
        } else {
          node.x = Math.max(0, (node.x != null ? node.x : 0) + dx);
          node.y = Math.max(0, (node.y != null ? node.y : 0) + dy);
          if (node.el) {
            node.el.style.left = node.x + 'px';
            node.el.style.top = node.y + 'px';
          }
        }
      });
      movedPhraseGroups.forEach(pg => { phraseLayout(pg); });

      // Move Notes
      noteTargets.forEach(nd => {
        if (nd.locked) return;
        nd.x = Math.max(0, (nd.x != null ? nd.x : 0) + dx);
        nd.y = Math.max(0, (nd.y != null ? nd.y : 0) + dy);
        const noteEl = (typeof window.wnGetNoteElementById === 'function')
          ? window.wnGetNoteElementById(nd.id)
          : (document.querySelector(`.con-word-note[data-id="${nd.id}"], .ta-word-note[data-id="${nd.id}"]`) || document.getElementById(nd.id));
        if (noteEl) {
          noteEl.style.left = nd.x + 'px';
          noteEl.style.top = nd.y + 'px';
        }
      });

      // Move Media Items
      mediaTargets.forEach(m => {
        if (m.locked) return;
        m.x = Math.max(0, (m.x != null ? m.x : 0) + dx);
        m.y = Math.max(0, (m.y != null ? m.y : 0) + dy);
        const mEl = document.querySelector(`.con-media-item[data-id="${m.id}"]`) || (m.wrap || null);
        if (mEl) {
          mEl.style.left = m.x + 'px';
          mEl.style.top = m.y + 'px';
        }
      });

      // Move Shapes
      shapeTargets.forEach(s => {
        s.x = Math.max(0, (s.x != null ? s.x : 0) + dx);
        s.y = Math.max(0, (s.y != null ? s.y : 0) + dy);
        if (s.lx1 !== undefined) {
          s.lx1 += dx; s.ly1 += dy;
          s.lx2 += dx; s.ly2 += dy;
        }
        if (s.pts && Array.isArray(s.pts)) {
          s.pts.forEach(p => { p.x += dx; p.y += dy; });
        }
        const pad = s.pad !== undefined ? s.pad : (typeof window._conShapeGetPAD === 'function' ? window._conShapeGetPAD(s) : 16);
        if (s.el) {
          s.el.style.left = (s.x - pad) + 'px';
          s.el.style.top = (s.y - pad) + 'px';
        }
        if (typeof window._conShapeUpdateHandles === 'function') window._conShapeUpdateHandles(s);
        else if (typeof _conShapeUpdateHandles === 'function') _conShapeUpdateHandles(s);
      });

      // Move Drawings
      drawTargets.forEach(dr => {
        dr.x = Math.max(0, (dr.x != null ? dr.x : 0) + dx);
        dr.y = Math.max(0, (dr.y != null ? dr.y : 0) + dy);
        const pad = dr.pad !== undefined ? dr.pad : 12;
        if (dr.el) {
          dr.el.style.left = (dr.x - pad) + 'px';
          dr.el.style.top = (dr.y - pad) + 'px';
        }
      });

      // Move Tables
      tableTargets.forEach(tbl => {
        tbl.x = Math.max(0, (tbl.x != null ? tbl.x : 0) + dx);
        tbl.y = Math.max(0, (tbl.y != null ? tbl.y : 0) + dy);
        if (tbl.el) {
          tbl.el.style.left = tbl.x + 'px';
          tbl.el.style.top = tbl.y + 'px';
        }
      });

      // Move Focused Group
      if (focusedGroup) {
        if (focusedGroup.nodeIds) {
          focusedGroup.nodeIds.forEach(nid => {
            const n = conNodes.find(x => x && (x.id === nid || String(x.id) === String(nid)));
            if (n && !isLocked(n)) {
              n.x = Math.max(0, n.x + dx); n.y = Math.max(0, n.y + dy);
              if (n.el) { n.el.style.left = n.x + 'px'; n.el.style.top = n.y + 'px'; }
            }
          });
        }
        if (focusedGroup.noteIds) {
          focusedGroup.noteIds.forEach(nid => {
            const nd = liveNotes.find(x => x && (x.id === nid || String(x.id) === String(nid)));
            if (nd && !nd.locked) {
              nd.x = Math.max(0, (nd.x != null ? nd.x : 0) + dx);
              nd.y = Math.max(0, (nd.y != null ? nd.y : 0) + dy);
              const noteEl = (typeof window.wnGetNoteElementById === 'function')
                ? window.wnGetNoteElementById(nd.id)
                : document.querySelector(`.con-word-note[data-id="${nd.id}"], .ta-word-note[data-id="${nd.id}"]`);
              if (noteEl) { noteEl.style.left = nd.x + 'px'; noteEl.style.top = nd.y + 'px'; }
            }
          });
        }
        if (focusedGroup.shapeIds) {
          focusedGroup.shapeIds.forEach(sid => {
            const s = liveShapes.find(x => x && (x.id === sid || String(x.id) === String(sid)));
            if (s) {
              s.x = Math.max(0, (s.x != null ? s.x : 0) + dx);
              s.y = Math.max(0, (s.y != null ? s.y : 0) + dy);
              if (s.lx1 !== undefined) { s.lx1 += dx; s.ly1 += dy; s.lx2 += dx; s.ly2 += dy; }
              if (s.pts && Array.isArray(s.pts)) s.pts.forEach(p => { p.x += dx; p.y += dy; });
              const pad = s.pad !== undefined ? s.pad : 16;
              if (s.el) { s.el.style.left = (s.x - pad) + 'px'; s.el.style.top = (s.y - pad) + 'px'; }
              if (typeof window._conShapeUpdateHandles === 'function') window._conShapeUpdateHandles(s);
            }
          });
        }
        if (focusedGroup.drawingIds) {
          focusedGroup.drawingIds.forEach(did => {
            const dr = liveDrawings.find(x => x && (x.id === did || String(x.id) === String(did)));
            if (dr) {
              dr.x = Math.max(0, (dr.x != null ? dr.x : 0) + dx);
              dr.y = Math.max(0, (dr.y != null ? dr.y : 0) + dy);
              const pad = dr.pad !== undefined ? dr.pad : 12;
              if (dr.el) { dr.el.style.left = (dr.x - pad) + 'px'; dr.el.style.top = (dr.y - pad) + 'px'; }
            }
          });
        }
        if (focusedGroup.mediaIds) {
          focusedGroup.mediaIds.forEach(mid => {
            const m = conMediaItems.find(x => x && (x.id === mid || String(x.id) === String(mid)));
            if (m && !m.locked) {
              m.x = Math.max(0, (m.x != null ? m.x : 0) + dx);
              m.y = Math.max(0, (m.y != null ? m.y : 0) + dy);
              const mEl = document.querySelector(`.con-media-item[data-id="${m.id}"]`) || (m.wrap || null);
              if (mEl) { mEl.style.left = m.x + 'px'; mEl.style.top = m.y + 'px'; }
            }
          });
        }
      }

      if (typeof window.conRedrawEdges === 'function') window.conRedrawEdges();
      if (typeof window.conGroupRefitAll === 'function') window.conGroupRefitAll();
      if (typeof window.conMarkBoardDirty === 'function') window.conMarkBoardDirty();

      // Mirror synchronization for multi-display / presentation
      if (window._conMirrorSend) {
        if (targets.length > 0) {
          window._conMirrorSend({
            type: 'node-move',
            positions: targets.map(n => ({ id: n.id, x: n.x, y: n.y }))
          });
        }
        if (noteTargets.length > 0) {
          window._conMirrorSend({
            type: 'note-move',
            positions: noteTargets.map(nd => ({ id: nd.id, x: nd.x, y: nd.y }))
          });
        }
        if (mediaTargets.length > 0) {
          window._conMirrorSend({
            type: 'media-move',
            positions: mediaTargets.map(m => ({ id: m.id, x: m.x, y: m.y }))
          });
        }
        if (shapeTargets.length > 0) {
          window._conMirrorSend({
            type: 'shape-move',
            positions: shapeTargets.map(s => ({
              id: s.id, x: s.x, y: s.y,
              lx1: s.lx1, ly1: s.ly1, lx2: s.lx2, ly2: s.ly2,
              pts: s.pts ? s.pts.map(p => ({ ...p })) : undefined
            }))
          });
        }
        if (drawTargets.length > 0) {
          window._conMirrorSend({
            type: 'drawing-move',
            positions: drawTargets.map(dr => ({ id: dr.id, x: dr.x, y: dr.y, pad: dr.pad || 12 }))
          });
        }
        if (tableTargets.length > 0) {
          window._conMirrorSend({
            type: 'table-move',
            positions: tableTargets.map(tbl => ({ id: tbl.id, x: tbl.x, y: tbl.y }))
          });
        }
        if (focusedGroup && focusedGroup.el) {
          window._conMirrorSend({
            type: 'group-move',
            groupId: String(focusedGroup.id),
            gx: parseInt(focusedGroup.el.style.left) || 0,
            gy: parseInt(focusedGroup.el.style.top) || 0
          });
        }
      }
      return true;
    }

    const BOARD_ACTION_DEFINITIONS = [
      // History & File
      { id: 'history_undo', name: 'Undo', desc: 'Undo last action', category: 'history', categoryName: 'History & File', icon: '../assets/icons/rewind.svg', defaultShortcut: { ctrl: true, key: 'z' }, fn: () => { if (typeof window.conUndo === 'function') window.conUndo(); else if (typeof global.conUndo === 'function') global.conUndo(); } },
      { id: 'history_redo', name: 'Redo', desc: 'Redo last undone action', category: 'history', categoryName: 'History & File', icon: '../assets/icons/refresh.svg', defaultShortcut: { ctrl: true, key: 'y' }, fn: () => { if (typeof window.conRedo === 'function') window.conRedo(); else if (typeof global.conRedo === 'function') global.conRedo(); } },
      { id: 'file_save', name: 'Save Session', desc: 'Save board session to file', category: 'history', categoryName: 'History & File', icon: '../assets/icons/save.svg', defaultShortcut: { ctrl: true, key: 's' }, fn: () => { if (typeof window.conSaveSession === 'function') window.conSaveSession(); else if (typeof conSaveSession === 'function') conSaveSession(); } },
      { id: 'file_new', name: 'New Session', desc: 'Save current board and start a new one', category: 'history', categoryName: 'History & File', icon: '../assets/icons/plus.svg', defaultShortcut: null, fn: () => { if (typeof window.boardNewSession === 'function') window.boardNewSession('constellation'); else if (typeof boardNewSession === 'function') boardNewSession('constellation'); } },
      { id: 'file_new_window', name: 'New Window', desc: 'Open a new blank Board window', category: 'history', categoryName: 'History & File', icon: '../assets/icons/layout.svg', defaultShortcut: null, fn: () => { if (typeof window.conOpenNewBoardWindow === 'function') window.conOpenNewBoardWindow(); } },
      { id: 'file_clear', name: 'Clear Board', desc: 'Remove all words and nodes from the board', category: 'history', categoryName: 'History & File', icon: '../assets/icons/clear.svg', defaultShortcut: null, fn: () => { if (typeof window.conClearAll === 'function') window.conClearAll(); else if (typeof conClearAll === 'function') conClearAll(); } },
      { id: 'file_open_native', name: 'Open File', desc: 'Open current board file in default application', category: 'history', categoryName: 'History & File', icon: '../assets/icons/file-text.svg', defaultShortcut: null, fn: () => { if (typeof window.conOpenCurrentFileNative === 'function') window.conOpenCurrentFileNative(); else if (typeof conOpenCurrentFileNative === 'function') conOpenCurrentFileNative(); } },
      { id: 'file_open_folder', name: 'Open Location Folder', desc: 'Open folder containing current board file', category: 'history', categoryName: 'History & File', icon: '../assets/icons/folder-open.svg', defaultShortcut: null, fn: () => { if (typeof window.conOpenCurrentFileLocationFolder === 'function') window.conOpenCurrentFileLocationFolder(); else if (typeof conOpenCurrentFileLocationFolder === 'function') conOpenCurrentFileLocationFolder(); } },
      { id: 'file_load', name: 'Load Session', desc: 'Load a saved board file', category: 'history', categoryName: 'History & File', icon: '../assets/icons/folder.svg', defaultShortcut: null, fn: () => { if (typeof window.openSessionLoadPopup === 'function') window.openSessionLoadPopup('constellation'); else if (typeof openSessionLoadPopup === 'function') openSessionLoadPopup('constellation'); } },
      { id: 'file_export', name: 'Export Board', desc: 'Export words as PNG, CSV or PDF', category: 'history', categoryName: 'History & File', icon: '../assets/icons/export.svg', defaultShortcut: null, fn: () => { if (typeof window.conExport === 'function') window.conExport(); else if (typeof conExport === 'function') conExport(); else if (typeof window.conExportJS === 'function') window.conExportJS(); else if (typeof conExportJS === 'function') conExportJS(); } },
      { id: 'file_duplicate', name: 'Duplicate File', desc: 'Duplicate the current board file', category: 'history', categoryName: 'History & File', icon: '../assets/icons/duplicate.svg', defaultShortcut: null, fn: () => { if (typeof window.conDuplicateCurrentFile === 'function') window.conDuplicateCurrentFile(); else if (typeof conDuplicateCurrentFile === 'function') conDuplicateCurrentFile(); } },
      { id: 'file_versions', name: 'File Versions', desc: 'View and restore previous saved versions of the current file', category: 'history', categoryName: 'History & File', icon: '../assets/icons/history.svg', defaultShortcut: null, fn: () => { if (typeof window.conOpenCurrentFileVersions === 'function') window.conOpenCurrentFileVersions(); else if (typeof conOpenCurrentFileVersions === 'function') conOpenCurrentFileVersions(); } },
      { id: 'file_close', name: 'Close Session', desc: 'Close the current file without saving', category: 'history', categoryName: 'History & File', icon: '../assets/icons/clear.svg', defaultShortcut: null, fn: () => { if (typeof window.conCloseSession === 'function') window.conCloseSession(); else if (typeof conCloseSession === 'function') conCloseSession(); } },
      { id: 'file_templates', name: 'Templates', desc: 'Save or load reusable board templates', category: 'history', categoryName: 'History & File', icon: '../assets/icons/template.svg', defaultShortcut: null, fn: () => { if (typeof window.conOpenTemplatePopup === 'function') window.conOpenTemplatePopup(); else if (typeof conOpenTemplatePopup === 'function') conOpenTemplatePopup(); } },
      { id: 'file_save_zip', name: 'Save as Zip', desc: 'Download a ZIP archive of all boards and local data', category: 'history', categoryName: 'History & File', icon: '../assets/icons/zip.svg', defaultShortcut: null, fn: () => { if (typeof window.downloadData === 'function') window.downloadData(); else if (typeof downloadData === 'function') downloadData(); } },
      { id: 'file_load_zip', name: 'Load from Zip', desc: 'Restore boards and data from a ZIP archive', category: 'history', categoryName: 'History & File', icon: '../assets/icons/upload.svg', defaultShortcut: null, fn: () => { if (typeof window.uploadData === 'function') window.uploadData(); else if (typeof uploadData === 'function') uploadData(); } },
      { id: 'file_sync', name: 'Sync Board Data', desc: 'Synchronise board data with your sync folder', category: 'history', categoryName: 'History & File', icon: '../assets/icons/refresh.svg', defaultShortcut: null, fn: () => { if (typeof window.syncData === 'function') window.syncData(); else if (typeof syncData === 'function') syncData(); } },
      { id: 'file_pin_map', name: 'Pin Map to Launcher', desc: 'Pin or unpin this board to the Launcher quick-access bar', category: 'history', categoryName: 'History & File', icon: '../assets/icons/pin.svg', defaultShortcut: null, fn: () => { if (typeof window.boardTogglePin === 'function') window.boardTogglePin(); else if (typeof boardTogglePin === 'function') boardTogglePin(); } },
      { id: 'file_media', name: 'Media Attachments', desc: 'Manage media attachments', category: 'history', categoryName: 'History & File', icon: '../assets/icons/media.svg', defaultShortcut: null, fn: (coords, ctx) => { const btn = (ctx && ctx.anchorEl) || document.getElementById('con-manage-media-btn'); if (typeof window.conOpenManageMediaChooser === 'function') window.conOpenManageMediaChooser(btn); else if (typeof conOpenManageMediaChooser === 'function') conOpenManageMediaChooser(btn); } },
      { id: 'file_competences', name: 'Competence Tags', desc: 'Add or manage competence tags for this board', category: 'history', categoryName: 'History & File', icon: '../assets/icons/award.svg', defaultShortcut: null, fn: () => { if (typeof window.conOpenCompetenceModal === 'function') window.conOpenCompetenceModal('board'); else if (typeof conOpenCompetenceModal === 'function') conOpenCompetenceModal('board'); } },
      { id: 'session_links', name: 'Links & Tags', desc: 'View or edit links and tags for this board', category: 'history', categoryName: 'History & File', icon: '../assets/icons/links.svg', defaultShortcut: null, fn: () => { if (typeof window.boardOpenSessionLinksModal === 'function') window.boardOpenSessionLinksModal(); else if (typeof boardOpenSessionLinksModal === 'function') boardOpenSessionLinksModal(); } },
      { id: 'universal_import', name: 'Universal Import', desc: 'Import from Databases, Classes, Grades & Participation', category: 'history', categoryName: 'History & File', icon: '../assets/icons/import.svg', defaultShortcut: null, fn: (coords, ctx) => { const ev = ctx && ctx.event; if (typeof window.conOpenImportWizard === 'function' && !(ev && ev.shiftKey)) window.conOpenImportWizard(); else if (typeof window.conOpenUniversalImportModal === 'function') window.conOpenUniversalImportModal(); } },
      { id: 'open_library', name: 'Library & Templates', desc: 'Open premade items, widgets & reusable board templates', category: 'creation', categoryName: 'Creation & Pages', icon: '../assets/icons/library.svg', defaultShortcut: null, fn: () => { if (typeof window.conOpenPremadeLibraryModal === 'function') window.conOpenPremadeLibraryModal(); else if (typeof conOpenPremadeLibraryModal === 'function') conOpenPremadeLibraryModal(); } },
      { id: 'load_showcase', name: 'Showcase Board', desc: 'Load the Showcase Board demonstrating nodes, notes, media, links & tables', category: 'creation', categoryName: 'Creation & Pages', icon: '../assets/icons/star.svg', defaultShortcut: null, fn: () => { if (typeof window.conLoadWelcomeShowcaseBoard === 'function') window.conLoadWelcomeShowcaseBoard(true); else if (typeof conLoadWelcomeShowcaseBoard === 'function') conLoadWelcomeShowcaseBoard(true); } },
      { id: 'node_competences', name: 'Tag Node Competences', desc: 'Attach competence tags to selected node', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/award.svg', defaultShortcut: null, fn: () => { if (typeof window.conCtxOpenCompetenceModal === 'function') window.conCtxOpenCompetenceModal(); else if (typeof conCtxOpenCompetenceModal === 'function') conCtxOpenCompetenceModal(); } },

      // Selection & Manipulation
      { id: 'select_all', name: 'Select All', desc: 'Select all items on the board', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/check.svg', defaultShortcut: { ctrl: true, key: 'a' }, fn: () => {
        if (typeof window.conSelectAll === 'function') window.conSelectAll();
        else if (typeof window.conSelectAllNodes === 'function') window.conSelectAllNodes();
      } },
      { id: 'deselect_all', name: 'Deselect / Cancel', desc: 'Deselect all items or cancel current active tool', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/close.svg', defaultShortcut: { key: 'Escape' }, fn: () => {
        const fsMedia = document.querySelector('.con-media-item.con-media-fullscreen');
        if (fsMedia) {
          const fsExit = fsMedia.querySelector('.con-media-fullscreen-exit-btn');
          if (fsExit) { fsExit.click(); return; }
        }
        if (typeof window.conNumberingMode !== 'undefined' && window.conNumberingMode && typeof window.conExitNumberingMode === 'function') {
          window.conExitNumberingMode();
          return;
        }
        const numPop = document.getElementById('con-numbering-popover');
        if (numPop && typeof window.conCloseNumberingPopover === 'function') {
          window.conCloseNumberingPopover();
          return;
        }
        const sortPop = document.getElementById('con-sort-popover');
        if (sortPop && typeof window.conCloseSortPopover === 'function') {
          window.conCloseSortPopover();
          return;
        }
        if (document.body && document.body.classList.contains('laser-active')) { if (typeof window.laserToggle === 'function') window.laserToggle(); return; }
        if (typeof window.conIsLinkModeActive === 'function' && window.conIsLinkModeActive()) { if (typeof window.conCancelLinkMode === 'function') window.conCancelLinkMode(); return; }
        if (typeof window.conGetMode === 'function' && window.conGetMode() === 'draw') { if (typeof window.conSetMode === 'function') window.conSetMode('move'); return; }
        if (typeof _taDrawActive !== 'undefined' && _taDrawActive && typeof window.taToggleDrawMode === 'function') { window.taToggleDrawMode(); return; }
        const linkEditModal = document.getElementById('con-link-edit-modal');
        if (linkEditModal && linkEditModal.style.display === 'flex') {
          if (typeof window.conCloseLinkEditModal === 'function') window.conCloseLinkEditModal();
          return;
        }
        const linkStyleOverlay = document.getElementById('con-link-style-overlay');
        if (linkStyleOverlay && linkStyleOverlay.classList.contains('active')) {
          if (typeof window.conLinkStyleDismiss === 'function') window.conLinkStyleDismiss();
          return;
        }
        if (typeof window.conCtxClose === 'function') window.conCtxClose();
        if (typeof window.conCloseAxisPicker === 'function') window.conCloseAxisPicker();
        if (typeof window.conEmojiPickerClose === 'function') window.conEmojiPickerClose();
        if (typeof window.conPresetPickerClose === 'function') window.conPresetPickerClose();
        if (typeof window.conCloseNodeWordCard === 'function') window.conCloseNodeWordCard();
        if (typeof window.conBoardCtxClose === 'function') window.conBoardCtxClose();
        if (typeof window.conEdgeCtxClose === 'function') window.conEdgeCtxClose();
        if (typeof window.conMaskCtxClose === 'function') window.conMaskCtxClose();
        if (typeof window.conCloseNoteConvertModal === 'function') window.conCloseNoteConvertModal();
        if (typeof window.conRelPickerClose === 'function') window.conRelPickerClose();
        if (typeof window.conDefPickerClose === 'function') window.conDefPickerClose();
        if (typeof window.conTransPickerClose === 'function') window.conTransPickerClose();
        if (typeof window.conMergeChoiceCancel === 'function') window.conMergeChoiceCancel();
        if (typeof window.conImgConvertClose === 'function') window.conImgConvertClose();
        if (typeof window.conPdfPagePickerClose === 'function') window.conPdfPagePickerClose();
        if (typeof window.conDeselectAll === 'function') window.conDeselectAll();
      } },
      { id: 'delete_selected', name: 'Delete Selected', desc: 'Delete selected nodes, notes, or groups', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/delete.svg', defaultShortcut: { key: 'Delete' }, fn: () => {
        if (typeof window.conDeleteSelectedItems === 'function') window.conDeleteSelectedItems();
        else if (typeof window.conDeleteSelected === 'function') window.conDeleteSelected();
      } },
      { id: 'duplicate_selected', name: 'Duplicate Selected', desc: 'Duplicate selected nodes and notes', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/duplicate.svg', defaultShortcut: null, fn: () => {
        if (typeof window.conDuplicateSelected === 'function') window.conDuplicateSelected();
        else if (typeof window.conClipboardCopy === 'function' && typeof window.conClipboardPaste === 'function') {
          window.conClipboardCopy(); window.conClipboardPaste();
        }
      } },
      { id: 'group_selected', name: 'Group Selected', desc: 'Group selected nodes together', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/group.svg', defaultShortcut: { ctrl: true, key: 'g' }, fn: () => { if (typeof window.conGroupSelected === 'function') window.conGroupSelected(); } },
      { id: 'group_selected_invisible', name: 'Group Selected (Invisible)', desc: 'Group selected nodes together without border or background', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/border-dashed.svg', defaultShortcut: { ctrl: true, shift: true, key: 'g' }, fn: () => { if (typeof window.conGroupSelected === 'function') window.conGroupSelected(true); } },
      { id: 'ungroup_selected', name: 'Ungroup Group', desc: 'Ungroup currently focused group', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/ungroup.svg', defaultShortcut: null, fn: () => { const grp = window.conGetGroupFocused ? window.conGetGroupFocused() : null; if (grp && typeof window.conGroupUngroup === 'function') window.conGroupUngroup(grp); } },
      { id: 'toggle_mask', name: 'Hide / Reveal Selected', desc: 'Toggle mask visibility for selected nodes and notes', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/mask.svg', defaultShortcut: { ctrl: true, key: 'h' }, fn: () => {
        if (typeof window.conToggleMaskSelected === 'function') window.conToggleMaskSelected();
      } },
      { id: 'toggle_mask_all', name: 'Hide / Reveal All Words', desc: 'Hide or reveal all words on the board', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/eye.svg', defaultShortcut: null, fn: () => { if (typeof window.conToggleMaskAll === 'function') window.conToggleMaskAll(); else if (typeof conToggleMaskAll === 'function') conToggleMaskAll(); } },
      { id: 'add_mask_box', name: 'Add Mask Rectangle', desc: 'Add a movable mask overlay box', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/mask-rect.svg', defaultShortcut: null, fn: () => { if (typeof window.conAddMask === 'function') window.conAddMask(); else if (typeof conAddMask === 'function') conAddMask(); } },
      { id: 'add_table', name: 'Add Table', desc: 'Add an editable table to the board', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/table.svg', defaultShortcut: null, fn: () => { if (typeof window.conAddTableDialog === 'function') window.conAddTableDialog(); else if (typeof conAddTableDialog === 'function') conAddTableDialog(); } },
      { id: 'add_group', name: 'Add Empty Group', desc: 'Add an empty group container to the board', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/group.svg', defaultShortcut: null, fn: () => { if (typeof window.conBoardCtxCreateGroup === 'function') window.conBoardCtxCreateGroup(true); else if (typeof conBoardCtxCreateGroup === 'function') conBoardCtxCreateGroup(true); } },
      { id: 'toggle_number_mode', name: 'Number Elements', desc: 'Number selected elements or toggle interactive numbering mode', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/number-badge.svg', defaultShortcut: { alt: true, key: 'n' }, fn: () => {
        if (typeof window.conTriggerEntityNumbering === 'function') window.conTriggerEntityNumbering();
      } },
      { id: 'sort_elements', name: 'Sort Elements Spatially', desc: 'Sort selected elements alphabetically, by length, number, or color', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/order.svg', defaultShortcut: { alt: true, key: 's' }, fn: (coords, ctx) => {
        const anchor = (ctx && ctx.anchorEl) || document.getElementById('con-sort-btn');
        if (typeof window.conTriggerSpatialSort === 'function') window.conTriggerSpatialSort(anchor);
      } },
      { id: 'clear_numbers_selected', name: 'Clear Numbers', desc: 'Remove numbers from selected elements or all elements', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/clear-numbers.svg', defaultShortcut: null, fn: () => {
        if (typeof window.conClearEntityNumbers === 'function') window.conClearEntityNumbers('selection');
      } },
      { id: 'toggle_snap', name: 'Toggle Snap to Align', desc: 'Toggle snapping when dragging elements or resizing notes', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/snap.svg', defaultShortcut: null, fn: () => { if (typeof window.conToggleSnap === 'function') window.conToggleSnap(); else if (typeof conToggleSnap === 'function') conToggleSnap(); } },
      { id: 'board_lines', name: 'Board Lines & Grid', desc: 'Configure board lines (lined / squared), colour, spacing & styles', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/grid.svg', defaultShortcut: null, fn: (coords, ctx) => {
        const anchor = (ctx && ctx.anchorEl) || document.getElementById('con-tb-lines-btn');
        if (typeof window.conOpenBoardLinesPopover === 'function') window.conOpenBoardLinesPopover(anchor);
      } },
      { id: 'board_spread', name: 'Spread Board Words', desc: 'Spread words on the board to remove overlaps (choose axis)', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/spread.svg', defaultShortcut: null, fn: (coords, ctx) => {
        if (typeof window.conOpenAxisPicker === 'function') window.conOpenAxisPicker('spread', (ctx && ctx.event) || null, 'board');
        else if (typeof window.conSpreadNodes === 'function') window.conSpreadNodes();
      } },
      { id: 'board_compact', name: 'Compact Board Words', desc: 'Compact words on the board closer together (choose axis)', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/compact.svg', defaultShortcut: null, fn: (coords, ctx) => {
        if (typeof window.conOpenAxisPicker === 'function') window.conOpenAxisPicker('compact', (ctx && ctx.event) || null, 'board');
        else if (typeof window.conCompactNodes === 'function') window.conCompactNodes();
      } },
      { id: 'spread_nodes', name: 'Spread Words', desc: 'Spread selected words to remove overlaps', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/spread.svg', defaultShortcut: null, fn: () => { if (typeof window.conCtxSpreadSelected === 'function') window.conCtxSpreadSelected(); } },
      { id: 'compact_nodes', name: 'Compact Words', desc: 'Compact words closer together without overlapping', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/compact.svg', defaultShortcut: null, fn: () => { if (typeof window.conCompactNodes === 'function') window.conCompactNodes(); } },
      { id: 'save_to_library', name: 'Save to Premade Library', desc: 'Save selected elements to the premade library', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/library.svg', defaultShortcut: null, fn: () => { if (typeof window.conSaveSelectionToLibraryPrompt === 'function') window.conSaveSelectionToLibraryPrompt(); } },
      { id: 'note_count_words', name: 'Count Note Words', desc: 'Count words in selected or active note', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/word-count.svg', defaultShortcut: null, fn: () => { if (typeof window.wnStyleCountWords === 'function') window.wnStyleCountWords(); else if (typeof wnStyleCountWords === 'function') wnStyleCountWords(); } },
      { id: 'note_split', name: 'Split Note', desc: 'Split note at cursor into two notes', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/split.svg', defaultShortcut: null, fn: () => { if (typeof window.wnStyleSplitNote === 'function') window.wnStyleSplitNote(); else if (typeof wnStyleSplitNote === 'function') wnStyleSplitNote(); } },
      { id: 'note_merge', name: 'Merge Notes', desc: 'Merge selected notes into one single note', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/merge.svg', defaultShortcut: null, fn: () => { if (typeof window.wnStyleMergeNotes === 'function') window.wnStyleMergeNotes(); else if (typeof wnStyleMergeNotes === 'function') wnStyleMergeNotes(); } },
      { id: 'rotate_node_90', name: 'Rotate Node 90°', desc: 'Rotate selected node(s) 90 degrees clockwise', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/refresh.svg', defaultShortcut: null, fn: () => { if (typeof window.conRotateSelectedNodes === 'function') window.conRotateSelectedNodes(90); } },
      { id: 'node_set_page', name: 'Set Page Number', desc: 'Set or edit page number for selected node', category: 'selection', categoryName: 'Selection & Edit', icon: '../assets/icons/page-number.svg', defaultShortcut: null, fn: () => { if (typeof window.conCtxSetPage === 'function') window.conCtxSetPage(); else if (typeof conCtxSetPage === 'function') conCtxSetPage(); } },

      // Animations
      { id: 'anim_toggle_default', name: 'Toggle Default Animation', desc: 'Toggle the configured default animation on selected node, note, or group', category: 'animations', categoryName: 'Animations', icon: '../assets/icons/blink.svg', defaultShortcut: null, fn: () => {
        if (typeof window.conSetSelectedAnimation === 'function') {
          window.conSetSelectedAnimation('__default__', true);
        }
      } },
      { id: 'anim_clear_selected', name: 'Clear Animation', desc: 'Remove animation from selected node, note, or group', category: 'animations', categoryName: 'Animations', icon: '../assets/icons/clear-format.svg', defaultShortcut: null, fn: () => {
        if (typeof window.conSetSelectedAnimation === 'function') window.conSetSelectedAnimation('', false);
      } },
      ...[
        ['pulse', 'Pulse Glow'],
        ['blink', 'Attention Blink'],
        ['float', 'Gentle Float'],
        ['heartbeat', 'Heartbeat'],
        ['wiggle', 'Wiggle'],
        ['bounce', 'Bounce'],
        ['ripple', 'Beacon Ripple'],
        ['spotlight', 'Spotlight Aura'],
        ['shimmer', 'Shimmer Sheen'],
        ['tada', 'Tada Callout'],
        ['invert', 'Inverse Colours'],
        ['orbit', 'Orbiting Point'],
        ['elastic', 'Elastic Pop'],
        ['pendulum', 'Pendulum Tilt'],
        ['hue_glow', 'Spectrum Glow']
      ].map(([key, label]) => ({
        id: 'anim_' + key,
        name: 'Animate: ' + label,
        desc: 'Toggle "' + label + '" animation on selected node, note, or group',
        category: 'animations',
        categoryName: 'Animations',
        icon: '../assets/icons/blink.svg',
        defaultShortcut: null,
        fn: () => {
          if (typeof window.conSetSelectedAnimation === 'function') window.conSetSelectedAnimation(key, true);
        }
      })),

      // Clipboard
      { id: 'clipboard_copy', name: 'Copy', desc: 'Copy selected nodes, notes, or pictures', category: 'clipboard', categoryName: 'Clipboard', icon: '../assets/icons/copy.svg', defaultShortcut: { ctrl: true, key: 'c' }, fn: () => { if (typeof window.conClipboardCopy === 'function') return window.conClipboardCopy({ allowWhileTyping: false }); return false; } },
      { id: 'clipboard_cut', name: 'Cut', desc: 'Cut selected nodes, notes, or pictures', category: 'clipboard', categoryName: 'Clipboard', icon: '../assets/icons/scissors.svg', defaultShortcut: { ctrl: true, key: 'x' }, fn: () => { if (typeof window.conClipboardCut === 'function') return window.conClipboardCut({ allowWhileTyping: false }); return false; } },
      { id: 'clipboard_paste', name: 'Paste', desc: 'Paste copied nodes, notes, pictures or clipboard images', category: 'clipboard', categoryName: 'Clipboard', icon: '../assets/icons/paste.svg', defaultShortcut: { ctrl: true, key: 'v' }, fn: () => { if (typeof window.conClipboardPaste === 'function') return window.conClipboardPaste(); return false; } },

      // Modes & Drawing Tools
      { id: 'mode_move', name: 'Text / Selection Mode', desc: 'Switch to text selection and moving mode', category: 'modes', categoryName: 'Modes & Tools', icon: '../assets/icons/text.svg', defaultShortcut: { ctrl: true, key: 'w' }, fn: () => { if (typeof window.conSetMode === 'function') window.conSetMode('move'); else if (typeof window.setBoardMode === 'function') window.setBoardMode('text'); else if (typeof setBoardMode === 'function') setBoardMode('text'); } },
      { id: 'mode_draw', name: 'Toggle Drawing Pen', desc: 'Toggle freehand drawing annotation pen', category: 'modes', categoryName: 'Modes & Tools', icon: '../assets/icons/draw.svg', defaultShortcut: { ctrl: true, key: 'd' }, fn: () => { if (typeof window.conToggleDrawMode === 'function') window.conToggleDrawMode(); else if (typeof window.setBoardMode === 'function') window.setBoardMode('drawings'); else if (typeof setBoardMode === 'function') setBoardMode('drawings'); } },
      { id: 'mode_hand', name: 'Toggle Hand / Pan Tool', desc: 'Toggle hand tool to pan board or move drawings', category: 'modes', categoryName: 'Modes & Tools', icon: '../assets/icons/hand.svg', defaultShortcut: { key: 'h' }, fn: () => {
        if (typeof window.conToggleHandMode === 'function') window.conToggleHandMode();
        else if (typeof window.setBoardMode === 'function') {
          if (window.conMode === 'draw' && window._conDrawHandMode) window.setBoardMode('text');
          else window.setBoardMode('hand');
        } else if (typeof setBoardMode === 'function') {
          if (typeof conMode !== 'undefined' && conMode === 'draw' && typeof _conDrawHandMode !== 'undefined' && _conDrawHandMode) {
            setBoardMode('text');
          } else {
            setBoardMode('hand');
          }
        }
      } },
      { id: 'mode_laser', name: 'Toggle Laser Pointer', desc: 'Toggle interactive laser pointer', category: 'modes', categoryName: 'Modes & Tools', icon: '../assets/icons/laser.svg', defaultShortcut: null, fn: () => { if (typeof window.laserToggle === 'function') window.laserToggle(); else if (typeof window.setBoardMode === 'function') window.setBoardMode('laser'); else if (typeof setBoardMode === 'function') setBoardMode('laser'); } },
      { id: 'mode_link', name: 'Link / Connect Objects', desc: 'Connect selected node, note, drawing, or picture to another', category: 'modes', categoryName: 'Modes & Tools', icon: '../assets/icons/zap.svg', defaultShortcut: { ctrl: true, key: 'j' }, fn: () => {
        if (typeof window.conTriggerLinkShortcut === 'function') window.conTriggerLinkShortcut();
      } },
      { id: 'tool_eraser', name: 'Toggle Drawing Eraser', desc: 'Toggle drawing eraser mode', category: 'modes', categoryName: 'Modes & Tools', icon: '../assets/icons/eraser.svg', defaultShortcut: null, fn: () => { if (typeof window.conToggleEraserMode === 'function') window.conToggleEraserMode(); else if (typeof conToggleEraserMode === 'function') conToggleEraserMode(); } },

      // Presentation & View Modes
      { id: 'board_search', name: 'Search Board', desc: 'Search words, notes, tables and groups on the board', category: 'presentation', categoryName: 'Presentation & View', icon: '../assets/icons/search.svg', defaultShortcut: { ctrl: true, key: 'f' }, fn: () => { if (typeof window.conOpenSearchModal === 'function') window.conOpenSearchModal(); } },
      { id: 'open_presentation', name: 'Open Presentation Window', desc: 'Open presentation mode window on secondary display', category: 'presentation', categoryName: 'Presentation & View', icon: '../assets/icons/presentation.svg', defaultShortcut: null, fn: () => { if (typeof window.conOpenMirrorWindow === 'function') window.conOpenMirrorWindow(); else if (typeof conOpenMirrorWindow === 'function') conOpenMirrorWindow(); } },
      { id: 'close_presentation', name: 'Close Presentation Window', desc: 'Close active presentation mode window', category: 'presentation', categoryName: 'Presentation & View', icon: '../assets/icons/monitor.svg', defaultShortcut: null, fn: () => { if (typeof window.conCloseMirrorWindow === 'function') window.conCloseMirrorWindow(); else if (typeof conCloseMirrorWindow === 'function') conCloseMirrorWindow(); } },
      { id: 'freeze_presentation', name: 'Freeze Presentation', desc: 'Freeze or unfreeze presentation window', category: 'presentation', categoryName: 'Presentation & View', icon: '../assets/icons/snowflake.svg', defaultShortcut: null, fn: () => { if (typeof window.conToggleMirrorFreeze === 'function') window.conToggleMirrorFreeze(); else if (typeof conToggleMirrorFreeze === 'function') conToggleMirrorFreeze(); } },
      { id: 'pin_presentation', name: 'Always on Top', desc: 'Keep presentation window always on top', category: 'presentation', categoryName: 'Presentation & View', icon: '../assets/icons/pin.svg', defaultShortcut: null, fn: () => { if (typeof window.conToggleMirrorAlwaysOnTop === 'function') window.conToggleMirrorAlwaysOnTop(); else if (typeof conToggleMirrorAlwaysOnTop === 'function') conToggleMirrorAlwaysOnTop(); } },
      { id: 'mouse_pointer', name: 'Mouse Light Pointer (Presentation)', desc: 'Show mouse position as red laser light dot on the board and in presentation display', category: 'presentation', categoryName: 'Presentation & View', icon: '../assets/icons/laser.svg', defaultShortcut: null, fn: () => { if (typeof window.conToggleMirrorPointer === 'function') window.conToggleMirrorPointer(); else if (typeof conToggleMirrorPointer === 'function') conToggleMirrorPointer(); } },
      { id: 'tool_dictate', name: 'Voice Dictation (STT)', desc: 'Toggle speech-to-text voice dictation into notes or words', category: 'modes', categoryName: 'Modes & Tools', icon: '../assets/icons/mic.svg', defaultShortcut: { ctrl: true, alt: true, key: 'v' }, fn: () => { if (typeof window.boardToggleDictation === 'function') window.boardToggleDictation(); else if (typeof boardToggleDictation === 'function') boardToggleDictation(); } },
      { id: 'tool_record', name: 'Record Board Video', desc: 'Record live video and microphone audio of the board', category: 'presentation', categoryName: 'Presentation & View', icon: '../assets/icons/record.svg', defaultShortcut: null, fn: () => { if (typeof window.boardVideoOpenSetup === 'function') window.boardVideoOpenSetup(); else if (typeof boardVideoOpenSetup === 'function') boardVideoOpenSetup(); } },
      { id: 'zoom_in', name: 'Zoom In', desc: 'Increase board zoom by 10%', category: 'presentation', categoryName: 'Presentation & View', icon: '../assets/icons/zoom-in.svg', defaultShortcut: null, fn: () => { if (typeof window.updateZoom === 'function') window.updateZoom((window.conCurrentZoom || 1) + 0.1); else if (typeof updateZoom === 'function') updateZoom((window.conCurrentZoom || 1) + 0.1); } },
      { id: 'zoom_out', name: 'Zoom Out', desc: 'Decrease board zoom by 10%', category: 'presentation', categoryName: 'Presentation & View', icon: '../assets/icons/zoom-out.svg', defaultShortcut: null, fn: () => { if (typeof window.updateZoom === 'function') window.updateZoom((window.conCurrentZoom || 1) - 0.1); else if (typeof updateZoom === 'function') updateZoom((window.conCurrentZoom || 1) - 0.1); } },
      { id: 'zoom_reset', name: 'Reset Zoom', desc: 'Reset zoom to 100%', category: 'presentation', categoryName: 'Presentation & View', icon: '../assets/icons/maximize.svg', defaultShortcut: null, fn: () => { if (typeof window.updateZoom === 'function') window.updateZoom(1); else if (typeof updateZoom === 'function') updateZoom(1); } },

      // Vocab & Language Tools
      { id: 'vocab_import', name: 'Import Vocab Words', desc: 'Import words from word bank database', category: 'vocab', categoryName: 'Vocab & Language', icon: '../assets/icons/import.svg', defaultShortcut: null, fn: () => { if (typeof window.conImportOpen === 'function') window.conImportOpen(); else if (typeof conImportOpen === 'function') conImportOpen(); } },
      { id: 'vocab_unknown', name: 'List Unknown Words', desc: 'List all words not in database', category: 'vocab', categoryName: 'Vocab & Language', icon: '../assets/icons/search.svg', defaultShortcut: null, fn: () => { if (typeof window.unknownWordsOpen === 'function') window.unknownWordsOpen('constellation'); else if (typeof unknownWordsOpen === 'function') unknownWordsOpen('constellation'); } },
      { id: 'vocab_toggle_ipa', name: 'Toggle IPA Pronunciation', desc: 'Show or hide IPA for all words', category: 'vocab', categoryName: 'Vocab & Language', icon: '../assets/icons/ipa.svg', defaultShortcut: null, fn: () => { if (typeof window.conToggleAllIpa === 'function') window.conToggleAllIpa(); else if (typeof conToggleAllIpa === 'function') conToggleAllIpa(); } },
      { id: 'vocab_ipa_keyboard', name: 'IPA Phonetic Keyboard', desc: 'Toggle the International Phonetic Alphabet keyboard (Alt+I)', category: 'vocab', categoryName: 'Vocab & Language', icon: '../assets/icons/ipa-keyboard.svg', defaultShortcut: { alt: true, key: 'i' }, fn: () => { if (typeof window.boardToggleIpaKeyboard === 'function') window.boardToggleIpaKeyboard(); else if (typeof boardToggleIpaKeyboard === 'function') boardToggleIpaKeyboard(); } },
      { id: 'vocab_toggle_fr', name: 'Toggle French Translation', desc: 'Show or hide French translation for all words', category: 'vocab', categoryName: 'Vocab & Language', icon: '../assets/icons/french.svg', defaultShortcut: null, fn: () => { if (typeof window.conToggleAllFrench === 'function') window.conToggleAllFrench(); else if (typeof conToggleAllFrench === 'function') conToggleAllFrench(); } },
      { id: 'vocab_export_db', name: 'Export to Word Bank', desc: 'Export board words into a custom word bank database', category: 'vocab', categoryName: 'Vocab & Language', icon: '../assets/icons/add-db.svg', defaultShortcut: null, fn: () => { if (typeof window.conDbExportOpen === 'function') window.conDbExportOpen(); else if (typeof conDbExportOpen === 'function') conDbExportOpen(); } },
      { id: 'vocab_from_db', name: 'From DB (Generate Mindmap)', desc: 'Auto-generate word clusters from your wordbank', category: 'vocab', categoryName: 'Vocab & Language', icon: '../assets/icons/mindmap-db.svg', defaultShortcut: null, fn: () => { if (typeof window.conGenerateMindmapFromDb === 'function') window.conGenerateMindmapFromDb(); else if (typeof conGenerateMindmapFromDb === 'function') conGenerateMindmapFromDb(); } },
      { id: 'vocab_sync_db', name: 'Sync to DB', desc: 'Save new words from the board into your wordbank', category: 'vocab', categoryName: 'Vocab & Language', icon: '../assets/icons/upload.svg', defaultShortcut: null, fn: () => { if (typeof window.conSyncNewNodesToDb === 'function') window.conSyncNewNodesToDb(); else if (typeof conSyncNewNodesToDb === 'function') conSyncNewNodesToDb(); } },
      { id: 'vocab_games', name: 'Games & Quizzes', desc: 'Open Vocabulary Games & Quizzes', category: 'vocab', categoryName: 'Vocab & Language', icon: '../assets/icons/learning-tools.svg', defaultShortcut: null, fn: () => { if (typeof window.conOpenLearningImportModal === 'function') window.conOpenLearningImportModal('vocab'); else if (typeof conOpenLearningImportModal === 'function') conOpenLearningImportModal('vocab'); } },
      { id: 'distant_reading', name: 'Distant Reading Studio', desc: 'Open Distant Reading Studio (Character Network, Stylistics, Themes, Collocations)', category: 'vocab', categoryName: 'Vocab & Language', icon: '../assets/icons/network.svg', defaultShortcut: null, fn: () => { if (typeof window.characterNetworkOpenModal === 'function') window.characterNetworkOpenModal(); else if (typeof characterNetworkOpenModal === 'function') characterNetworkOpenModal(); } },
      { id: 'ai_studio', name: 'AI Studio', desc: 'Open AI Studio — expand mind map nodes & generate sentences/analysis', category: 'modes', categoryName: 'Modes & Tools', icon: '../assets/icons/sparkles.svg', defaultShortcut: null, fn: (coords, ctx) => { const anchor = (ctx && ctx.anchorEl) || document.getElementById('con-tb-ai-studio-btn'); if (typeof window.boardAiOpenPopover === 'function') window.boardAiOpenPopover(null, anchor); } },
      { id: 'ai_summarize_board', name: 'Summarise Board', desc: 'Read all nodes and notes on the board and generate an AI summary', category: 'modes', categoryName: 'Modes & Tools', icon: '../assets/icons/file-text.svg', defaultShortcut: null, fn: (coords, ctx) => { const anchor = (ctx && ctx.anchorEl) || document.getElementById('con-tb-ai-summarize-board-btn') || document.getElementById('con-tb-ai-studio-btn'); if (typeof window.boardAiSummarizeBoard === 'function') window.boardAiSummarizeBoard(anchor); } },
      { id: 'ai_models', name: 'AI Models', desc: 'Manage Offline AI Language Models', category: 'modals', categoryName: 'Modals & Settings', icon: '../assets/icons/brain.svg', defaultShortcut: null, fn: () => { if (typeof window.openSlmModelManager === 'function') window.openSlmModelManager(); } },

      // Text & Formatting
      { id: 'font_size_increase', name: 'Increase Font Size', desc: 'Increase font size for selected nodes, notes, or selected text in notes', category: 'formatting', categoryName: 'Text & Formatting', symbol: 'A+', defaultShortcut: { ctrl: true, key: 'ArrowUp' }, fn: () => {
        if (typeof window.conAdjustSelectedFontSize === 'function') window.conAdjustSelectedFontSize(1);
      } },
      { id: 'font_size_decrease', name: 'Decrease Font Size', desc: 'Decrease font size for selected nodes, notes, or selected text in notes', category: 'formatting', categoryName: 'Text & Formatting', symbol: 'A-', defaultShortcut: { ctrl: true, key: 'ArrowDown' }, fn: () => {
        if (typeof window.conAdjustSelectedFontSize === 'function') window.conAdjustSelectedFontSize(-1);
      } },
      { id: 'align_left', name: 'Align Left', desc: 'Align selected nodes or notes to left edge', category: 'formatting', categoryName: 'Text & Formatting', icon: '../assets/icons/align-left.svg', defaultShortcut: { ctrl: true, key: 'ArrowLeft' }, fn: () => { if (typeof window.conCtxAlignSelected === 'function') window.conCtxAlignSelected('vertical', 'left'); else if (typeof conCtxAlignSelected === 'function') conCtxAlignSelected('vertical', 'left'); } },
      { id: 'align_right', name: 'Align Right', desc: 'Align selected nodes or notes to right edge', category: 'formatting', categoryName: 'Text & Formatting', icon: '../assets/icons/align-right.svg', defaultShortcut: { ctrl: true, key: 'ArrowRight' }, fn: () => { if (typeof window.conCtxAlignSelected === 'function') window.conCtxAlignSelected('vertical', 'right'); else if (typeof conCtxAlignSelected === 'function') conCtxAlignSelected('vertical', 'right'); } },
      { id: 'align_center', name: 'Align Center', desc: 'Align selected nodes or notes horizontally center', category: 'formatting', categoryName: 'Text & Formatting', icon: '../assets/icons/align-center-h.svg', defaultShortcut: null, fn: () => { if (typeof window.conCtxAlignSelected === 'function') window.conCtxAlignSelected('vertical', 'center'); else if (typeof conCtxAlignSelected === 'function') conCtxAlignSelected('vertical', 'center'); } },
      { id: 'align_top', name: 'Align Top', desc: 'Align selected nodes or notes to top edge', category: 'formatting', categoryName: 'Text & Formatting', icon: '../assets/icons/align-top.svg', defaultShortcut: null, fn: () => { if (typeof window.conCtxAlignSelected === 'function') window.conCtxAlignSelected('horizontal', 'top'); else if (typeof conCtxAlignSelected === 'function') conCtxAlignSelected('horizontal', 'top'); } },
      { id: 'align_bottom', name: 'Align Bottom', desc: 'Align selected nodes or notes to bottom edge', category: 'formatting', categoryName: 'Text & Formatting', icon: '../assets/icons/align-bottom.svg', defaultShortcut: null, fn: () => { if (typeof window.conCtxAlignSelected === 'function') window.conCtxAlignSelected('horizontal', 'bottom'); else if (typeof conCtxAlignSelected === 'function') conCtxAlignSelected('horizontal', 'bottom'); } },
      { id: 'distribute_horizontal', name: 'Distribute Horizontally', desc: 'Distribute selected nodes or notes horizontally with equal spacing', category: 'formatting', categoryName: 'Text & Formatting', icon: '../assets/icons/distribute-horizontal.svg', defaultShortcut: null, fn: () => { if (typeof window.conCtxDistributeSelected === 'function') window.conCtxDistributeSelected('horizontal'); else if (typeof conCtxDistributeSelected === 'function') conCtxDistributeSelected('horizontal'); } },
      { id: 'distribute_vertical', name: 'Distribute Vertically', desc: 'Distribute selected nodes or notes vertically with equal spacing', category: 'formatting', categoryName: 'Text & Formatting', icon: '../assets/icons/distribute-vertical.svg', defaultShortcut: null, fn: () => { if (typeof window.conCtxDistributeSelected === 'function') window.conCtxDistributeSelected('vertical'); else if (typeof conCtxDistributeSelected === 'function') conCtxDistributeSelected('vertical'); } },
      { id: 'distribute_grid', name: 'Arrange in Grid', desc: 'Organise selected nodes or notes in a balanced grid', category: 'formatting', categoryName: 'Text & Formatting', icon: '../assets/icons/grid.svg', defaultShortcut: null, fn: () => { if (typeof window.conCtxGridSelected === 'function') window.conCtxGridSelected(); else if (typeof conCtxGridSelected === 'function') conCtxGridSelected(); } },

      // Movement & Nudging
      { id: 'nudge_up', name: 'Nudge 1px Up', desc: 'Nudge selected nodes, notes, or objects 1px up', category: 'movement', categoryName: 'Movement & Nudging', symbol: '↑', defaultShortcut: { key: 'ArrowUp' }, fn: () => { return _boardNudgeSelected(0, -1); } },
      { id: 'nudge_down', name: 'Nudge 1px Down', desc: 'Nudge selected nodes, notes, or objects 1px down', category: 'movement', categoryName: 'Movement & Nudging', symbol: '↓', defaultShortcut: { key: 'ArrowDown' }, fn: () => { return _boardNudgeSelected(0, 1); } },
      { id: 'nudge_left', name: 'Nudge 1px Left', desc: 'Nudge selected nodes, notes, or objects 1px left', category: 'movement', categoryName: 'Movement & Nudging', symbol: '←', defaultShortcut: { key: 'ArrowLeft' }, fn: () => { return _boardNudgeSelected(-1, 0); } },
      { id: 'nudge_right', name: 'Nudge 1px Right', desc: 'Nudge selected nodes, notes, or objects 1px right', category: 'movement', categoryName: 'Movement & Nudging', symbol: '→', defaultShortcut: { key: 'ArrowRight' }, fn: () => { return _boardNudgeSelected(1, 0); } },
      { id: 'nudge_fast_up', name: 'Fast Nudge 10px Up', desc: 'Nudge selected nodes, notes, or objects 10px up', category: 'movement', categoryName: 'Movement & Nudging', symbol: '⇑', defaultShortcut: { shift: true, key: 'ArrowUp' }, fn: () => { return _boardNudgeSelected(0, -10); } },
      { id: 'nudge_fast_down', name: 'Fast Nudge 10px Down', desc: 'Nudge selected nodes, notes, or objects 10px down', category: 'movement', categoryName: 'Movement & Nudging', symbol: '⇓', defaultShortcut: { shift: true, key: 'ArrowDown' }, fn: () => { return _boardNudgeSelected(0, 10); } },
      { id: 'nudge_fast_left', name: 'Fast Nudge 10px Left', desc: 'Nudge selected nodes, notes, or objects 10px left', category: 'movement', categoryName: 'Movement & Nudging', symbol: '⇐', defaultShortcut: { shift: true, key: 'ArrowLeft' }, fn: () => { return _boardNudgeSelected(-10, 0); } },
      { id: 'nudge_fast_right', name: 'Fast Nudge 10px Right', desc: 'Nudge selected nodes, notes, or objects 10px right', category: 'movement', categoryName: 'Movement & Nudging', symbol: '⇒', defaultShortcut: { shift: true, key: 'ArrowRight' }, fn: () => { return _boardNudgeSelected(10, 0); } },

      // Creation & Pages
      { id: 'create_note', name: 'Add Sticky Note', desc: 'Create a new sticky note on the board', category: 'creation', categoryName: 'Creation & Pages', icon: '../assets/icons/note.svg', defaultShortcut: null, fn: () => { if (typeof window.wnCreateNote === 'function') window.wnCreateNote(); else if (typeof wnCreateNote === 'function') wnCreateNote(); } },
      { id: 'page_add', name: 'Add Page', desc: 'Add a new page to current board', category: 'creation', categoryName: 'Creation & Pages', icon: '../assets/icons/plus.svg', defaultShortcut: null, fn: () => { if (window.conAddPage) window.conAddPage(); } },
      { id: 'page_copy', name: 'Copy Current Page', desc: 'Copy current page', category: 'creation', categoryName: 'Creation & Pages', icon: '../assets/icons/copy.svg', defaultShortcut: null, fn: () => { if (window.conCopyPage) window.conCopyPage(); } },
      { id: 'page_paste', name: 'Paste Page', desc: 'Paste copied page', category: 'creation', categoryName: 'Creation & Pages', icon: '../assets/icons/paste.svg', defaultShortcut: null, fn: () => { if (window.conPastePage) window.conPastePage(); } },
      { id: 'page_preview', name: 'Preview & Manage Pages', desc: 'Open page preview and organizer', category: 'creation', categoryName: 'Creation & Pages', icon: '../assets/icons/pages-preview.svg', defaultShortcut: null, fn: () => { if (typeof window.conOpenPagePreview === 'function') window.conOpenPagePreview(); else if (typeof conOpenPagePreview === 'function') conOpenPagePreview(); } },
      { id: 'page_prev', name: 'Previous Page', desc: 'Navigate to previous page', category: 'creation', categoryName: 'Creation & Pages', icon: '../assets/icons/arrow-left.svg', defaultShortcut: null, fn: () => { if (window.conGoToPrevPage) window.conGoToPrevPage(); } },
      { id: 'page_next', name: 'Next Page', desc: 'Navigate to next page', category: 'creation', categoryName: 'Creation & Pages', icon: '../assets/icons/arrow-right.svg', defaultShortcut: null, fn: () => { if (window.conGoToNextPage) window.conGoToNextPage(); } },

      // Modals & Settings
      { id: 'toggle_toolbar_pin', name: 'Pin / Auto-Hide Toolbar', desc: 'Toggle between pinned toolbar and auto-hide on hover', category: 'modals', categoryName: 'Modals & Settings', icon: '../assets/icons/pin.svg', defaultShortcut: null, fn: () => { if (typeof window.conToggleToolbarPin === 'function') window.conToggleToolbarPin(); else if (typeof conToggleToolbarPin === 'function') conToggleToolbarPin(); } },
      { id: 'open_customise', name: 'Customise Board', desc: 'Open board customization modal', category: 'modals', categoryName: 'Modals & Settings', icon: '../assets/icons/palette.svg', defaultShortcut: null, fn: () => { if (typeof window.boardCustomiseOpen === 'function') window.boardCustomiseOpen(); else if (typeof boardCustomiseOpen === 'function') boardCustomiseOpen(); } },
      { id: 'open_shortcuts_help', name: 'Keyboard Shortcuts Help', desc: 'Open keyboard shortcuts helper modal', category: 'modals', categoryName: 'Modals & Settings', icon: '../assets/icons/how-to.svg', defaultShortcut: null, fn: () => { if (typeof window.openBoardShortcuts === 'function') window.openBoardShortcuts(); else if (typeof openBoardShortcuts === 'function') openBoardShortcuts(); } },
      { id: 'open_tour', name: 'Interactive Tour', desc: 'Launch the interactive Board guided tour', category: 'modals', categoryName: 'Modals & Settings', icon: '../assets/icons/play.svg', defaultShortcut: null, fn: () => { if (typeof window.showBoardTour === 'function') window.showBoardTour(); else if (typeof showBoardTour === 'function') showBoardTour(); } }
    ];

    function getBoardCustomShortcutsMap() {
      const cfg = (typeof window !== 'undefined' && window.BOARD_CONFIG && Object.keys(window.BOARD_CONFIG).length)
        ? window.BOARD_CONFIG
        : ((typeof BOARD_CONFIG !== 'undefined' && BOARD_CONFIG) ? BOARD_CONFIG : {});
      if (cfg && cfg.shortcuts && typeof cfg.shortcuts === 'object' && !Array.isArray(cfg.shortcuts)) {
        if (Object.keys(cfg.shortcuts).length > 0 || (typeof window !== 'undefined' && window.BOARD_CONFIG && window.BOARD_CONFIG.shortcuts === cfg.shortcuts)) {
          return { ...cfg.shortcuts };
        }
      }
      try {
        const raw = localStorage.getItem(BOARD_SHORTCUTS_STORAGE_KEY);
        return raw ? JSON.parse(raw) : {};
      } catch (e) {
        return {};
      }
    }

    function saveBoardCustomShortcutsMap(map) {
      try {
        localStorage.setItem(BOARD_SHORTCUTS_STORAGE_KEY, JSON.stringify(map));
      } catch (e) { }
      if (typeof window !== 'undefined') {
        if (!window.BOARD_CONFIG || typeof window.BOARD_CONFIG !== 'object') window.BOARD_CONFIG = {};
        window.BOARD_CONFIG.shortcuts = { ...map };
      }
    }

    function getBoardQuickActionsList() {
      const cfg = (typeof window !== 'undefined' && window.BOARD_CONFIG && Object.keys(window.BOARD_CONFIG).length)
        ? window.BOARD_CONFIG
        : ((typeof BOARD_CONFIG !== 'undefined' && BOARD_CONFIG) ? BOARD_CONFIG : {});
      if (cfg && Array.isArray(cfg.quickActions) && cfg.quickActions.length > 0) {
        return [...cfg.quickActions];
      }
      try {
        const raw = localStorage.getItem(BOARD_QUICK_ACTIONS_STORAGE_KEY);
        return raw ? JSON.parse(raw) : [];
      } catch (e) {
        return [];
      }
    }

    function saveBoardQuickActionsList(list, opts) {
      try {
        localStorage.setItem(BOARD_QUICK_ACTIONS_STORAGE_KEY, JSON.stringify(list));
      } catch (e) { }
      if (typeof window !== 'undefined') {
        if (!window.BOARD_CONFIG || typeof window.BOARD_CONFIG !== 'object') window.BOARD_CONFIG = {};
        window.BOARD_CONFIG.quickActions = [...list];
      }
      if (!(opts && opts.skipPersist) && typeof window !== 'undefined' && window.Desktop && typeof window.Desktop.saveJson === 'function' && window.BOARD_CONFIG) {
        try {
          window.Desktop.saveJson('user', 'board-config.json', window.BOARD_CONFIG).catch(() => {});
        } catch (_) {}
      }
    }

    async function resolveBoardActionDef(id, libItems = null) {
      if (!id) return null;
      let def = BOARD_ACTION_DEFINITIONS.find(a => a.id === id);
      if (def) return def;
      if (id.startsWith('lib:')) {
        const libItemId = id.slice(4);
        let items = libItems;
        if (!items) {
          if (typeof window.conGetPremadeLibraryItemsSync === 'function') {
            items = window.conGetPremadeLibraryItemsSync();
          }
          if ((!items || !items.length) && typeof window.conGetPremadeLibraryItems === 'function') {
            items = await window.conGetPremadeLibraryItems();
          }
        }
        const item = (items || []).find(it => it && String(it.id) === String(libItemId));
        if (item) {
          return {
            id: id,
            name: item.name || 'Library Item',
            desc: item.description || ('Insert ' + (item.name || 'item') + ' onto board'),
            category: 'library',
            categoryName: (typeof i18n !== 'undefined' && i18n.t ? i18n.t('conPremadeLibraryCat') : 'Premade Library') || 'Premade Library',
            icon: '../assets/icons/library.svg',
            isLibraryItem: true,
            libraryItem: item,
            defaultShortcut: null,
            fn: (coords) => {
              if (typeof window.conInsertPremadeItem === 'function') {
                const x = coords && coords.x !== undefined ? coords.x : undefined;
                const y = coords && coords.y !== undefined ? coords.y : undefined;
                window.conInsertPremadeItem(item, x, y);
                if (typeof mdbToast === 'function') {
                  mdbToast(' ' + (item.name || 'Library item'));
                }
              }
            }
          };
        }
      }
      return null;
    }

    function getActiveShortcutForDef(def, customMap = null) {
      const map = customMap || getBoardCustomShortcutsMap();
      if (map[def.id] !== undefined) return map[def.id];
      return def.defaultShortcut;
    }

    function formatShortcutKeysList(sc) {
      if (!sc || !sc.key) return [];
      const list = [];
      if (sc.ctrl) list.push('Ctrl');
      if (sc.alt) list.push('Alt');
      if (sc.shift) list.push('Shift');
      let k = String(sc.key);
      if (k === ' ') k = 'Space';
      else if (k.toLowerCase() === 'arrowleft') k = '←';
      else if (k.toLowerCase() === 'arrowright') k = '→';
      else if (k.toLowerCase() === 'arrowup') k = '↑';
      else if (k.toLowerCase() === 'arrowdown') k = '↓';
      else if (k.length === 1) k = k.toUpperCase();
      list.push(k);
      return list;
    }

    function formatShortcutKeyHtml(sc) {
      const keys = formatShortcutKeysList(sc);
      if (!keys.length) {
        return '<span style="color:#94a3b8; font-style:italic;">Unassigned</span>';
      }
      return keys.map(k => '<kbd>' + k + '</kbd>').join(' + ');
    }

    function shortcutKeysMatch(scA, scB) {
      if (!scA || !scB || !scA.key || !scB.key) return false;
      return !!scA.ctrl === !!scB.ctrl &&
             !!scA.alt === !!scB.alt &&
             !!scA.shift === !!scB.shift &&
             String(scA.key).toLowerCase() === String(scB.key).toLowerCase();
    }

    function findShortcutConflict(defId, sc, customMap, allDefsList = null) {
      if (!sc || !sc.key) return null;
      const list = allDefsList || BOARD_ACTION_DEFINITIONS;
      for (const other of list) {
        if (other.id === defId) continue;
        const otherSc = getActiveShortcutForDef(other, customMap);
        if (shortcutKeysMatch(sc, otherSc)) {
          return other.name;
        }
      }
      return null;
    }

    async function renderQuickActionsToolbar() {
      const group = document.getElementById('con-tb-quick-actions');
      const barWrap = document.getElementById('con-quick-actions-bar-wrap');
      const bar = document.getElementById('con-quick-actions-bar');
      const menuList = document.getElementById('con-quick-actions-menu-list');
      const ctxPinnedSec = document.getElementById('con-board-ctx-pinned-section');
      const ctxPinnedList = document.getElementById('con-board-ctx-pinned-list');

      const pinnedIds = getBoardQuickActionsList();
      if (!pinnedIds || !pinnedIds.length) {
        if (group) group.style.display = 'none';
        if (barWrap) barWrap.style.display = 'none';
        if (bar) bar.innerHTML = '';
        if (menuList) menuList.innerHTML = '';
        if (ctxPinnedSec) ctxPinnedSec.style.display = 'none';
        if (ctxPinnedList) ctxPinnedList.innerHTML = '';
        return;
      }

      let libItems = [];
      const hasLibPins = pinnedIds.some(id => id && id.startsWith('lib:'));
      if (hasLibPins) {
        if (typeof window.conGetPremadeLibraryItemsSync === 'function') {
          libItems = window.conGetPremadeLibraryItemsSync();
        }
        if ((!libItems || !libItems.length) && typeof window.conGetPremadeLibraryItems === 'function') {
          try {
            libItems = await window.conGetPremadeLibraryItems();
          } catch (_) {}
        }
      }

      const resolvedDefs = [];
      for (const id of pinnedIds) {
        const d = await resolveBoardActionDef(id, libItems);
        if (d) resolvedDefs.push(d);
      }

      if (!resolvedDefs.length) {
        if (group) group.style.display = 'none';
        if (barWrap) barWrap.style.display = 'none';
        if (bar) bar.innerHTML = '';
        if (menuList) menuList.innerHTML = '';
        if (ctxPinnedSec) ctxPinnedSec.style.display = 'none';
        if (ctxPinnedList) ctxPinnedList.innerHTML = '';
        return;
      }

      if (group) group.style.display = '';
      if (barWrap) barWrap.style.display = 'inline-flex';
      if (ctxPinnedSec) ctxPinnedSec.style.display = '';

      const customMap = getBoardCustomShortcutsMap();

      // 1. Populate compact toolbar buttons
      if (bar) {
        bar.innerHTML = '';
        resolvedDefs.forEach(def => {
          const sc = getActiveShortcutForDef(def, customMap);
          const scText = sc && sc.key ? ' (' + formatShortcutKeysList(sc).join('+') + ')' : '';
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'action-btn btn-grey con-quick-action-btn' + (def.isLibraryItem ? ' con-quick-lib-btn' : '');
          btn.dataset.action = def.id;
          btn.title = (def.isLibraryItem ? ' [Library] ' : '') + def.name + ' — ' + def.desc + scText;
          if (def.id === 'mouse_pointer' && (window._mirrorPointerOn || (typeof _mirrorPointerOn !== 'undefined' && _mirrorPointerOn))) {
            btn.classList.add('laser-btn-active', 'con-quick-active');
          }
          if (def.icon) {
            const img = document.createElement('img');
            img.src = def.icon;
            img.className = 'btn-icon';
            img.alt = '';
            btn.appendChild(img);
          } else if (def.symbol) {
            const span = document.createElement('span');
            span.style.fontWeight = '700';
            span.style.fontSize = '0.74rem';
            span.textContent = def.symbol;
            btn.appendChild(span);
          } else {
            const span = document.createElement('span');
            span.style.fontWeight = '700';
            span.style.fontSize = '0.68rem';
            span.textContent = (def.name || '').slice(0, 2);
            btn.appendChild(span);
          }
          btn.onclick = (e) => {
            e.stopPropagation();
            if (typeof def.fn === 'function') def.fn(null, { event: e, anchorEl: btn });
          };
          bar.appendChild(btn);
        });
      }

      // 2. Populate toolbar dropdown menu list
      if (menuList) {
        menuList.innerHTML = '';
        resolvedDefs.forEach(def => {
          const sc = getActiveShortcutForDef(def, customMap);
          let scBadge = sc && sc.key ? `<span class="con-tb-shortcut-badge">${formatShortcutKeysList(sc).join('+')}</span>` : '';
          if (!scBadge && def.isLibraryItem) {
            scBadge = `<span class="con-tb-shortcut-badge" style="background:#fef08a; color:#854d0e; font-weight:700;">Library</span>`;
          }
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'action-btn btn-grey con-menu-action-item';
          btn.dataset.action = def.id;
          btn.style.display = 'flex';
          btn.style.alignItems = 'center';
          btn.style.justifyContent = 'space-between';
          btn.style.width = '100%';
          btn.style.gap = '8px';
          btn.title = def.desc;
          if (def.id === 'mouse_pointer' && (window._mirrorPointerOn || (typeof _mirrorPointerOn !== 'undefined' && _mirrorPointerOn))) {
            btn.classList.add('laser-btn-active', 'con-quick-active');
          }

          let iconHtml = '';
          if (def.icon) {
            iconHtml = `<img src="${def.icon}" class="btn-icon" alt="" />`;
          } else if (def.symbol) {
            iconHtml = `<span style="font-weight:700; font-size:0.8rem; width:14px; text-align:center;">${def.symbol}</span>`;
          }

          btn.innerHTML = `
            <div style="display:flex; align-items:center; gap:6px;">
              ${iconHtml}
              <span>${def.name}</span>
            </div>
            ${scBadge}
          `;
          btn.onclick = (e) => {
            e.stopPropagation();
            if (typeof def.fn === 'function') def.fn(null, { event: e, anchorEl: btn });
          };
          menuList.appendChild(btn);
        });
      }

      // 3. Populate board right-click context menu pinned list
      if (ctxPinnedList) {
        ctxPinnedList.innerHTML = '';
        resolvedDefs.forEach(def => {
          const sc = getActiveShortcutForDef(def, customMap);
          let scBadge = sc && sc.key ? `<span class="con-ctx-shortcut-badge" style="margin-left:auto; font-size:0.65rem; color:#888; font-weight:600; padding:1px 4px; background:#e5e5e0; border-radius:3px;">${formatShortcutKeysList(sc).join('+')}</span>` : '';
          if (!scBadge && def.isLibraryItem) {
            scBadge = `<span class="con-ctx-shortcut-badge" style="margin-left:auto; font-size:0.65rem; color:#854d0e; font-weight:700; padding:1px 5px; background:#fef08a; border-radius:3px;">Library</span>`;
          }
          const item = document.createElement('div');
          item.className = 'con-ctx-item con-ctx-pinned-item';
          item.dataset.action = def.id;
          item.style.display = 'flex';
          item.style.alignItems = 'center';
          item.style.gap = '6px';
          
          let iconHtml = '';
          if (def.icon) {
            iconHtml = `<img src="${def.icon}" class="btn-icon" alt="" />`;
          } else if (def.symbol) {
            iconHtml = `<span style="font-weight:700; width:14px; text-align:center;">${def.symbol}</span>`;
          }

          item.innerHTML = `
            ${iconHtml}
            <span>${def.name}</span>
            ${scBadge}
          `;
          item.onclick = (e) => {
            e.stopPropagation();
            const ctxX = window._boardCtxNoteX !== undefined ? window._boardCtxNoteX : window._boardCtxX;
            const ctxY = window._boardCtxNoteY !== undefined ? window._boardCtxNoteY : window._boardCtxY;
            const coords = (def.isLibraryItem && ctxX !== undefined && ctxY !== undefined)
              ? { x: ctxX, y: ctxY }
              : null;
            if (typeof window.conBoardCtxClose === 'function') window.conBoardCtxClose();
            if (typeof def.fn === 'function') def.fn(coords, { event: e, anchorEl: item });
          };
          ctxPinnedList.appendChild(item);
        });
      }
    }

    if (typeof document !== 'undefined') {
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', renderQuickActionsToolbar);
      } else {
        setTimeout(renderQuickActionsToolbar, 10);
      }
    }

    window.renderQuickActionsToolbar = renderQuickActionsToolbar;
    async function boardExecuteActionById(actionId, coords, ctx) {
      const def = await resolveBoardActionDef(actionId);
      if (def && typeof def.fn === 'function') def.fn(coords, ctx);
    }
    window.boardExecuteActionById = boardExecuteActionById;

    function _cancelRecording() {
      if (_bcRecordingKeydownHandler) {
        document.removeEventListener('keydown', _bcRecordingKeydownHandler, true);
        _bcRecordingKeydownHandler = null;
      }
      _bcActiveRecordingActionId = null;
    }

    function startRecordingBoardShortcut(actionId) {
      _cancelRecording();
      _bcActiveRecordingActionId = actionId;
      renderBoardShortcutsTable();

      _bcRecordingKeydownHandler = function (e) {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          _cancelRecording();
          renderBoardShortcutsTable();
          return;
        }
        if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();

        const ctrl = !!(e.ctrlKey || e.metaKey);
        const alt = !!e.altKey;
        const shift = !!e.shiftKey;
        let key = e.key;
        if (key === ' ' || key === 'Spacebar') key = 'Space';

        _bcShortcutsDraftMap[_bcActiveRecordingActionId] = { ctrl, alt, shift, key };
        _cancelRecording();
        renderBoardShortcutsTable();
      };

      document.addEventListener('keydown', _bcRecordingKeydownHandler, true);
    }

    function clearBoardShortcut(actionId) {
      _cancelRecording();
      _bcShortcutsDraftMap[actionId] = null;
      renderBoardShortcutsTable();
    }

    function toggleBoardQuickActionPin(actionId, isPinned) {
      if (isPinned) {
        if (!_bcQuickActionsDraftList.includes(actionId)) _bcQuickActionsDraftList.push(actionId);
      } else {
        _bcQuickActionsDraftList = _bcQuickActionsDraftList.filter(id => id !== actionId);
      }
      renderBoardShortcutsTable();
    }

    async function conToggleLibraryPin(itemId, event) {
      if (event && event.stopPropagation) event.stopPropagation();
      if (!itemId) return false;
      const actionId = 'lib:' + itemId;
      const list = getBoardQuickActionsList();
      const isPinned = list.includes(actionId);
      let nextList;
      if (isPinned) {
        nextList = list.filter(id => id !== actionId);
      } else {
        nextList = [...list, actionId];
      }
      saveBoardQuickActionsList(nextList);

      // Keep draft list in sync if customise modal is open
      _bcQuickActionsDraftList = [...nextList];

      // Re-render toolbar
      renderQuickActionsToolbar();

      // Refresh shortcuts table if customise modal is active
      const scModal = document.getElementById('board-customise-overlay');
      if (scModal && scModal.classList.contains('active')) {
        renderBoardShortcutsTable();
      }

      // Refresh premade library cards if modal is active
      if (typeof window.conRenderPremadeLibraryList === 'function') {
        const libModal = document.getElementById('con-premade-library-overlay');
        if (libModal && libModal.classList.contains('active')) {
          window.conRenderPremadeLibraryList();
        }
      }

      // Show toast
      try {
        let itemName = 'Library item';
        if (typeof window.conGetPremadeLibraryItemsSync === 'function') {
          const items = window.conGetPremadeLibraryItemsSync();
          const it = (items || []).find(x => x && String(x.id) === String(itemId));
          if (it && it.name) itemName = it.name;
        } else if (typeof window.conGetPremadeLibraryItems === 'function') {
          const items = await window.conGetPremadeLibraryItems();
          const it = (items || []).find(x => x && String(x.id) === String(itemId));
          if (it && it.name) itemName = it.name;
        }
        if (typeof mdbToast === 'function') {
          if (!isPinned) {
            const raw = (typeof i18n !== 'undefined' && i18n.t) ? i18n.t('conToastPinnedLib') : null;
            const msg = raw ? raw.replace('{name}', itemName) : (' Pinned "' + itemName + '" to menu bar');
            mdbToast(msg);
          } else {
            const raw = (typeof i18n !== 'undefined' && i18n.t) ? i18n.t('conToastUnpinnedLib') : null;
            const msg = raw ? raw.replace('{name}', itemName) : ('Unpinned "' + itemName + '" from menu bar');
            mdbToast(msg);
          }
        }
      } catch (_) {}

      return !isPinned;
    }

    function boardFilterShortcutsTable() {
      renderBoardShortcutsTable();
    }

    function resetBoardShortcutsToDefault() {
      _cancelRecording();
      _bcShortcutsDraftMap = {};
      _bcQuickActionsDraftList = [];
      renderBoardShortcutsTable();
    }

    function renderBoardShortcutsTable() {
      const container = document.getElementById('bc-shortcuts-table-container');
      if (!container) return;

      const searchInput = document.getElementById('bc-shortcuts-search');
      const catFilter = document.getElementById('bc-shortcuts-cat-filter');
      const search = (searchInput && searchInput.value ? searchInput.value.toLowerCase().trim() : '');
      const cat = (catFilter ? catFilter.value : 'all');

      let hasAnyConflict = false;
      let rowsHtml = '';

      let allActionDefs = [...BOARD_ACTION_DEFINITIONS];
      if (typeof window.conGetPremadeLibraryItemsSync === 'function') {
        const libItems = window.conGetPremadeLibraryItemsSync();
        (libItems || []).forEach(item => {
          allActionDefs.push({
            id: 'lib:' + item.id,
            name: item.name || 'Library Item',
            desc: item.description || ('Insert ' + (item.name || 'item') + ' onto board'),
            category: 'library',
            categoryName: (typeof i18n !== 'undefined' && i18n.t ? i18n.t('conPremadeLibraryCat') : 'Premade Library') || 'Premade Library',
            icon: '../assets/icons/library.svg',
            isLibraryItem: true,
            libraryItem: item,
            defaultShortcut: null
          });
        });
      }

      const filtered = allActionDefs.filter(def => {
        if (cat !== 'all' && def.category !== cat) return false;
        if (!search) return true;
        const sc = getActiveShortcutForDef(def, _bcShortcutsDraftMap);
        const scText = formatShortcutKeysList(sc).join(' ').toLowerCase();
        return def.name.toLowerCase().includes(search) ||
               def.desc.toLowerCase().includes(search) ||
               def.categoryName.toLowerCase().includes(search) ||
               scText.includes(search);
      });

      filtered.forEach(def => {
        const sc = getActiveShortcutForDef(def, _bcShortcutsDraftMap);
        const isRec = _bcActiveRecordingActionId === def.id;
        const isPinned = _bcQuickActionsDraftList.includes(def.id);
        const conflict = findShortcutConflict(def.id, sc, _bcShortcutsDraftMap, allActionDefs);
        if (conflict) hasAnyConflict = true;

        const catClass = 'skm-cat-' + def.category;
        const keyDisplayHtml = isRec
          ? '<span style="color:#2563eb; font-weight:700;">Press shortcut keys (Esc to cancel)...</span>'
          : formatShortcutKeyHtml(sc);

        const conflictBadge = (!isRec && conflict)
          ? `<span class="skm-conflict-tag" title="Conflict with: ${conflict}">Conflict: ${conflict}</span>`
          : '';

        rowsHtml += `
          <tr>
            <td style="width:40%;">
              <div style="font-weight:700; color:#111; font-size:0.83rem;">${def.name}</div>
              <div style="font-size:0.72rem; color:#64748b; margin-top:2px;">${def.desc}</div>
              <div style="margin-top:4px;"><span class="skm-cat-tag ${catClass}">${def.categoryName}</span></div>
            </td>
            <td style="width:35%;">
              <button type="button" class="skm-btn-key ${isRec ? 'recording' : ''}" onclick="startRecordingBoardShortcut('${def.id}')" title="Click to record new shortcut">
                ${keyDisplayHtml}
              </button>
              ${conflictBadge}
            </td>
            <td style="width:10%; text-align:center;">
              ${sc && sc.key ? `<button type="button" class="skm-btn-clear" onclick="clearBoardShortcut('${def.id}')" title="Clear shortcut">Clear</button>` : ''}
            </td>
            <td style="width:15%; text-align:center;">
              <label style="display:inline-flex; align-items:center; gap:4px; font-size:0.75rem; cursor:pointer; font-weight:600; color:#334155;">
                <input type="checkbox" ${isPinned ? 'checked' : ''} onchange="toggleBoardQuickActionPin('${def.id}', this.checked)" style="accent-color:#111; cursor:pointer;">
                Pin
              </label>
            </td>
          </tr>
        `;
      });

      container.innerHTML = `
        <table class="skm-editor-table">
          <thead>
            <tr>
              <th>Action</th>
              <th>Shortcut Key</th>
              <th style="text-align:center;">Clear</th>
              <th style="text-align:center;">Quick Action</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml || '<tr><td colspan="4" style="text-align:center; color:#888; padding:18px;">No matching actions found.</td></tr>'}
          </tbody>
        </table>
      `;

      const alertEl = document.getElementById('bc-shortcuts-conflict-alert');
      if (alertEl) {
        if (hasAnyConflict) {
          alertEl.style.display = 'block';
          alertEl.textContent = 'Notice: One or more keyboard shortcuts have conflicting key assignments.';
        } else {
          alertEl.style.display = 'none';
        }
      }
    }

    function _bcGetCustomShortcutsMap() {
      return { ..._bcShortcutsDraftMap };
    }

    function _bcGetQuickActionsList() {
      return [..._bcQuickActionsDraftList];
    }

    function matchShortcutDef(def, sc, e) {
      if (!sc || !sc.key) return false;
      const ctrl = !!(e.ctrlKey || e.metaKey);
      const alt = !!e.altKey;
      const shift = !!e.shiftKey;

      if (ctrl !== !!sc.ctrl) return false;
      if (alt !== !!sc.alt) return false;
      if (shift !== !!sc.shift) return false;

      let eventKey = e.key;
      let targetKey = sc.key;
      if (eventKey === ' ' || eventKey === 'Spacebar') eventKey = 'Space';
      if (targetKey === ' ' || targetKey === 'Spacebar') targetKey = 'Space';
      if (eventKey === 'Del') eventKey = 'Delete';
      if (targetKey === 'Del') targetKey = 'Delete';

      let keyMatches = String(eventKey).toLowerCase() === String(targetKey).toLowerCase();
      if (!keyMatches && def && def.id === 'delete_selected' && (eventKey === 'Backspace' || eventKey === 'Delete') && (targetKey === 'Delete' || targetKey === 'Backspace')) {
        keyMatches = true;
      }
      return keyMatches;
    }

    function boardDispatchCustomShortcut(e) {
      if (_bcActiveRecordingActionId) return false;
      const tag = document.activeElement && document.activeElement.tagName;
      const isInput = tag === 'INPUT' || tag === 'TEXTAREA' || 
        (document.activeElement && document.activeElement.isContentEditable) ||
        (document.activeElement && document.activeElement.closest && document.activeElement.closest('[contenteditable="true"]')) ||
        (e.target && e.target.closest && e.target.closest('[contenteditable="true"], .wn-note-editor'));
      
      const isNoteTarget = (document.activeElement && (document.activeElement.classList.contains('wn-note-editor') || (document.activeElement.closest && document.activeElement.closest('.wn-note-editor, .con-word-note, .ta-word-note')))) ||
        (e.target && (e.target.classList && e.target.classList.contains('wn-note-editor') || (e.target.closest && e.target.closest('.wn-note-editor, .con-word-note, .ta-word-note'))));

      // If user is actively typing in a text field, allow Escape, search shortcut (Ctrl+F), save shortcut (Ctrl+S), link shortcut (Ctrl+J), and font size in notes
      const isSearchShortcut = (e.ctrlKey || e.metaKey) && String(e.key).toLowerCase() === 'f';
      const isSaveShortcut = (e.ctrlKey || e.metaKey) && !e.shiftKey && String(e.key).toLowerCase() === 's';
      const isLinkShortcut = (e.ctrlKey || e.metaKey) && !e.shiftKey && String(e.key).toLowerCase() === 'j';

      let isFontSizeShortcut = false;
      if (isNoteTarget) {
        const customMap = getBoardCustomShortcutsMap();
        for (const def of BOARD_ACTION_DEFINITIONS) {
          if (def.id === 'font_size_increase' || def.id === 'font_size_decrease') {
            const sc = getActiveShortcutForDef(def, customMap);
            if (matchShortcutDef(def, sc, e)) {
              isFontSizeShortcut = true;
              break;
            }
          }
        }
      }

      if (isInput && e.key !== 'Escape' && !isSearchShortcut && !isSaveShortcut && !isLinkShortcut && !isFontSizeShortcut) return false;
      // Allow movement / nudge keystrokes even inside note editor when custom shortcut is configured or has modifiers (Alt/Ctrl/Meta)
      let isNudgeShortcut = false;
      if (isInput) {
        const customMap = getBoardCustomShortcutsMap();
        for (const def of BOARD_ACTION_DEFINITIONS) {
          if (def.id.startsWith('nudge_')) {
            const sc = getActiveShortcutForDef(def, customMap);
            if (sc && matchShortcutDef(def, sc, e)) {
              const isCustom = customMap[def.id] !== undefined;
              const hasModifier = !!(e.ctrlKey || e.altKey || e.metaKey);
              if (hasModifier || isCustom) {
                isNudgeShortcut = true;
                break;
              }
            }
          }
        }
      }

      if (isInput && e.key !== 'Escape' && !isSearchShortcut && !isSaveShortcut && !isLinkShortcut && !isFontSizeShortcut && !isNudgeShortcut) return false;

      // When constellation section is hidden, only allow Escape and search shortcut
      const sec = document.getElementById('constellation-section');
      if (sec && sec.classList.contains('hidden') && e.key !== 'Escape' && !isSearchShortcut) {
        return false;
      }

      const customMap = getBoardCustomShortcutsMap();
      for (const def of BOARD_ACTION_DEFINITIONS) {
        const sc = getActiveShortcutForDef(def, customMap);
        if (!matchShortcutDef(def, sc, e)) continue;

        // If def is clipboard_paste, let the native 'paste' event fire so system images & text are handled
        if (def.id === 'clipboard_paste') {
          return false;
        }
        if (typeof def.fn === 'function') {
          const res = def.fn();
          if (res === false) return false;
        }
        e.preventDefault();
        return true;
      }

      // Check custom assigned shortcuts for library items (e.g. 'lib:...')
      if (typeof window.conGetPremadeLibraryItemsSync === 'function') {
        const libItems = window.conGetPremadeLibraryItemsSync();
        for (const it of (libItems || [])) {
          const actId = 'lib:' + it.id;
          const sc = customMap[actId];
          if (!sc) continue;
          const def = { id: actId, name: it.name, defaultShortcut: null };
          if (matchShortcutDef(def, sc, e)) {
            if (typeof window.conInsertPremadeItem === 'function') {
              window.conInsertPremadeItem(it);
              if (typeof mdbToast === 'function') mdbToast(' ' + (it.name || 'Library item'));
            }
            e.preventDefault();
            return true;
          }
        }
      }

      // Check if this key matches the default shortcut of an action that was overridden or cleared
      for (const def of BOARD_ACTION_DEFINITIONS) {
        if (!def.defaultShortcut || !def.defaultShortcut.key) continue;
        if (customMap[def.id] === undefined) continue; // default still active
        // User customized this action! Check if event matches the old default
        const dsc = def.defaultShortcut;
        const ctrl = !!(e.ctrlKey || e.metaKey);
        const alt = !!e.altKey;
        const shift = !!e.shiftKey;
        if (ctrl === !!dsc.ctrl && alt === !!dsc.alt && shift === !!dsc.shift) {
          let eventKey = e.key;
          let targetKey = dsc.key;
          if (eventKey === ' ' || eventKey === 'Spacebar') eventKey = 'Space';
          if (targetKey === ' ' || targetKey === 'Spacebar') targetKey = 'Space';
          if (eventKey === 'Del') eventKey = 'Delete';
          if (targetKey === 'Del') targetKey = 'Delete';
          if (String(eventKey).toLowerCase() === String(targetKey).toLowerCase()) {
            // Default was cleared or changed to something else — suppress hardcoded fallback!
            e.preventDefault();
            return true;
          }
        }
      }
      return false;
    }

    
    // ---- Board Sound Effects Management in Customise Modal ----
    let _bcSoundTableData = null;

    function _bcEscapeHtml(str) {
      if (str == null) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    function _bcBuildSoundTable(soundConfig) {
      if (typeof BoardAudioService === 'undefined') return;
      const container = document.getElementById('bc-sound-table-container');
      if (!container) return;

      const actions = BoardAudioService.getActionMetadata();
      const presets = BoardAudioService.getPresetDefinitions();
      const grouped = BoardAudioService.getSubfolderGroupedFiles();
      const cfg = soundConfig || (window.BOARD_CONFIG && window.BOARD_CONFIG.soundEffects) || BoardAudioService.getDefaultConfig();
      _bcSoundTableData = cfg;

      let html = '<table class="bc-sound-table"><thead><tr>' +
        '<th style="width:40px; text-align:center;"><input type="checkbox" id="bc-sound-select-all-cb" title="Select / Deselect All" style="cursor:pointer;" onchange="boardSoundToggleSelectAll(this.checked)"></th>' +
        '<th style="width:200px;">Action</th>' +
        '<th style="width:110px;">Category</th>' +
        '<th>Sound Source</th>' +
        '<th style="width:140px;">Volume</th>' +
        '<th style="width:90px; text-align:center;">Test</th>' +
        '</tr></thead><tbody>';

      actions.forEach(act => {
        const actCfg = (cfg.actions && cfg.actions[act.id]) || { sound: 'preset:chime', volume: 1.0, enabled: true };
        const isEnabled = actCfg.enabled !== false;
        const currentSound = actCfg.sound || 'preset:chime';
        const volVal = Math.round((typeof actCfg.volume === 'number' ? actCfg.volume : 1.0) * 100);
        const nameText = (typeof t === 'function' ? t(act.nameKey) : null) || act.defaultName;
        const catText = (typeof t === 'function' ? t(act.categoryKey) : null) || act.defaultCat;

        html += '<tr class="bc-sound-row" data-action-id="' + act.id + '" data-category="' + act.category + '" data-name="' + _bcEscapeHtml(nameText.toLowerCase()) + '">';
        
        // Enabled checkbox
        html += '<td style="text-align:center;"><input type="checkbox" class="bc-sound-act-enable" ' + (isEnabled ? 'checked' : '') + ' onchange="_bcUpdateSoundRowState(this.closest(\'tr\').dataset.actionId, this.checked)"></td>';

        // Action Name
        html += '<td><strong>' + _bcEscapeHtml(nameText) + '</strong><br><span style="font-size:0.68rem; color:#666;">' + act.id + '</span></td>';

        // Category Badge
        html += '<td><span class="skm-cat-tag bc-sound-cat-' + act.category + '">' + _bcEscapeHtml(catText) + '</span></td>';

        // Sound Source Selector
        html += '<td><div style="display:flex; flex-direction:column; gap:4px;">';
        html += '<select class="bc-select bc-sound-select" id="bc-sound-sel-' + act.id + '" style="font-size:0.78rem; padding:4px 6px;" onchange="_bcHandleSoundSourceChange(this.closest(\'tr\').dataset.actionId, this.value)">';
        
        // None
        html += '<option value="none" ' + (currentSound === 'none' ? 'selected' : '') + '>' + (typeof t === 'function' ? t('bcSoundSourceNone') : 'None (Disabled)') + '</option>';

        // Built-in Synthesizers
        html += '<optgroup label="' + (typeof t === 'function' ? t('bcSoundBuiltinHeader') : 'Built-in Synthesizers') + '">';
        presets.forEach(p => {
          html += '<option value="' + p.id + '" ' + (currentSound === p.id ? 'selected' : '') + '>' + p.name + '</option>';
        });
        html += '</optgroup>';

        // Custom Sound Files (subfolders)
        if (grouped.rootFiles.length || grouped.folderGroups.size > 0) {
          if (grouped.rootFiles.length) {
            html += '<optgroup label="General / Root">';
            grouped.rootFiles.forEach(f => {
              const val = 'file:' + f.full;
              html += '<option value="' + val + '" ' + (currentSound === val ? 'selected' : '') + '>' + _bcEscapeHtml(f.name) + '</option>';
            });
            html += '</optgroup>';
          }

          const sortedFolders = Array.from(grouped.folderGroups.keys()).sort((a, b) => a.localeCompare(b));
          sortedFolders.forEach(folder => {
            html += '<optgroup label="' + _bcEscapeHtml(folder) + '">';
            grouped.folderGroups.get(folder).forEach(f => {
              const val = 'file:' + f.full;
              html += '<option value="' + val + '" ' + (currentSound === val ? 'selected' : '') + '>' + _bcEscapeHtml(f.name) + '</option>';
            });
            html += '</optgroup>';
          });
        }

        // Custom manual option if path not in list
        if (currentSound && currentSound.startsWith('file:') && !html.includes('value="' + currentSound + '"')) {
          html += '<optgroup label="Custom File">';
          html += '<option value="' + currentSound + '" selected>' + _bcEscapeHtml(currentSound.replace(/^file:/, '')) + '</option>';
          html += '</optgroup>';
        }

        html += '</select>';

        // Browse external file button & custom path container
        html += '<div style="display:flex; align-items:center; gap:4px;">';
        html += '<button type="button" class="action-btn btn-grey" onclick="boardSoundBrowseCustomFile(this.closest(\'tr\').dataset.actionId)" style="font-size:0.68rem; padding:2px 6px;">' + (typeof t === 'function' ? t('bcSoundBrowseBtn') : 'Browse...') + '</button>';
        html += '<span class="bc-sound-path-label" id="bc-sound-path-' + act.id + '" style="font-size:0.68rem; color:#777; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:200px;">' + (currentSound.startsWith('file:') ? currentSound.replace(/^file:/, '') : '') + '</span>';
        html += '</div></div></td>';

        // Volume Slider
        html += '<td><div style="display:flex; align-items:center; gap:6px;">';
        html += '<input type="range" class="bc-sound-vol" min="0" max="100" value="' + volVal + '" style="flex:1; cursor:pointer;" oninput="this.nextElementSibling.textContent = this.value + \'%\'">';
        html += '<span id="bc-sound-vol-val-' + act.id + '" style="min-width:32px; font-size:0.75rem; font-weight:600; color:#444;">' + volVal + '%</span>';
        html += '</div></td>';

        // Test Preview Button
        html += '<td style="text-align:center;">';
        html += '<button type="button" class="action-btn btn-grey" onclick="boardSoundPreviewAction(this.closest(\'tr\').dataset.actionId)" title="Test Sound" style="padding:4px 8px; font-size:0.75rem; display:inline-flex; align-items:center; justify-content:center;">';
        html += '<img src="../assets/icons/play.svg" class="btn-icon" style="width:12px; height:12px;" alt="" />';
        html += '</button></td>';

        html += '</tr>';
      });

      html += '</tbody></table>';
      container.innerHTML = html;
      _bcSyncSelectAllCheckbox();
    }

    function _bcSyncSelectAllCheckbox() {
      const masterCb = document.getElementById('bc-sound-select-all-cb');
      if (!masterCb) return;
      const visibleRows = Array.from(document.querySelectorAll('#bc-sound-table-container .bc-sound-row')).filter(r => r.style.display !== 'none');
      if (!visibleRows.length) {
        masterCb.checked = false;
        masterCb.indeterminate = false;
        return;
      }
      const checkedCount = visibleRows.filter(r => {
        const cb = r.querySelector('.bc-sound-act-enable');
        return cb && cb.checked;
      }).length;

      if (checkedCount === 0) {
        masterCb.checked = false;
        masterCb.indeterminate = false;
      } else if (checkedCount === visibleRows.length) {
        masterCb.checked = true;
        masterCb.indeterminate = false;
      } else {
        masterCb.checked = false;
        masterCb.indeterminate = true;
      }
    }

    function boardSoundToggleSelectAll(isChecked) {
      const visibleRows = Array.from(document.querySelectorAll('#bc-sound-table-container .bc-sound-row')).filter(r => r.style.display !== 'none');
      visibleRows.forEach(row => {
        const cb = row.querySelector('.bc-sound-act-enable');
        if (cb) cb.checked = isChecked;
        const actId = row.dataset.actionId;
        if (actId) {
          const select = row.querySelector('.bc-sound-select');
          const vol = row.querySelector('.bc-sound-vol');
          if (select) select.disabled = !isChecked;
          if (vol) vol.disabled = !isChecked;
        }
      });
      _bcSyncSelectAllCheckbox();
    }

    function boardSoundSelectAll(isChecked) {
      const masterCb = document.getElementById('bc-sound-select-all-cb');
      if (masterCb) masterCb.checked = isChecked;
      boardSoundToggleSelectAll(isChecked);
    }

    function _bcUpdateSoundRowState(actionId, isEnabled) {
      const row = document.querySelector('.bc-sound-row[data-action-id="' + actionId + '"]');
      if (!row) return;
      const select = row.querySelector('.bc-sound-select');
      const vol = row.querySelector('.bc-sound-vol');
      if (select) select.disabled = !isEnabled;
      if (vol) vol.disabled = !isEnabled;
      _bcSyncSelectAllCheckbox();
    }

    function _bcHandleSoundSourceChange(actionId, value) {
      const pathLbl = document.getElementById('bc-sound-path-' + actionId);
      if (pathLbl) {
        pathLbl.textContent = value.startsWith('file:') ? value.replace(/^file:/, '') : '';
      }
    }

    function boardFilterSoundTable() {
      const query = (document.getElementById('bc-sound-search')?.value || '').trim().toLowerCase();
      const cat = (document.getElementById('bc-sound-cat-filter')?.value || 'all').toLowerCase();
      document.querySelectorAll('#bc-sound-table-container .bc-sound-row').forEach(row => {
        const name = (row.dataset.name || '').toLowerCase();
        const rowCat = (row.dataset.category || '').toLowerCase();
        const actId = (row.dataset.actionId || '').toLowerCase();
        const selVal = (row.querySelector('.bc-sound-select')?.value || '').toLowerCase();
        const matchesText = !query || name.includes(query) || actId.includes(query) || selVal.includes(query);
        const matchesCat = cat === 'all' || rowCat === cat;
        row.style.display = (matchesText && matchesCat) ? '' : 'none';
      });
      _bcSyncSelectAllCheckbox();
    }

    function boardSoundToggleMasterEnable(enabled) {
      const tbl = document.getElementById('bc-sound-table-container');
      if (tbl) {
        tbl.style.opacity = enabled ? '1' : '0.5';
        tbl.style.pointerEvents = enabled ? '' : 'none';
      }
    }

    async function boardSoundRescanFiles() {
      if (typeof BoardAudioService === 'undefined') return;
      const btn = event?.target;
      if (btn) btn.disabled = true;
      try {
        await BoardAudioService.scanSoundFiles();
        const currentCfg = _bcGetSoundSettings();
        _bcBuildSoundTable(currentCfg);
        if (typeof mdbToast === 'function') {
          mdbToast('Sound files and subfolders rescanned successfully (' + BoardAudioService.availableSoundFiles.length + ' files found)');
        }
      } catch (e) {
        if (typeof mdbToast === 'function') mdbToast('Error rescanning sound folders: ' + e.message);
      } finally {
        if (btn) btn.disabled = false;
      }
    }

    async function boardSoundBrowseCustomFile(actionId) {
      if (!window.Desktop || !Desktop.isElectron() || typeof Desktop.chooseFile !== 'function') {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = 'audio/*';
        input.onchange = (e) => {
          const file = e.target.files && e.target.files[0];
          if (file) {
            _bcApplyCustomFileToAction(actionId, 'file:' + file.name);
          }
        };
        input.click();
        return;
      }

      try {
        const res = await Desktop.chooseFile({
          title: 'Select Sound File for Action',
          filters: [{ name: 'Audio Files', extensions: ['mp3', 'wav', 'ogg', 'm4a', 'flac', 'aac', 'webm', 'opus'] }]
        });
        if (res && res.path) {
          const relPath = res.path.replace(/\\/g, '/');
          _bcApplyCustomFileToAction(actionId, 'file:' + relPath);
        }
      } catch (err) { }
    }

    function _bcApplyCustomFileToAction(actionId, customSoundVal) {
      const sel = document.getElementById('bc-sound-sel-' + actionId);
      if (!sel) return;
      let opt = sel.querySelector('option[value="' + customSoundVal + '"]');
      if (!opt) {
        opt = document.createElement('option');
        opt.value = customSoundVal;
        opt.textContent = customSoundVal.replace(/^file:/, '');
        sel.appendChild(opt);
      }
      sel.value = customSoundVal;
      _bcHandleSoundSourceChange(actionId, customSoundVal);
    }

    function boardSoundPreviewAction(actionId) {
      if (typeof BoardAudioService === 'undefined') return;
      const row = document.querySelector('.bc-sound-row[data-action-id="' + actionId + '"]');
      if (!row) return;
      const sel = row.querySelector('.bc-sound-select');
      const vol = row.querySelector('.bc-sound-vol');
      const source = sel ? sel.value : 'preset:chime';
      const volume = vol ? (parseInt(vol.value, 10) / 100) : 1.0;
      BoardAudioService.testSound(source, volume);
    }

    function resetBoardSoundsToDefault() {
      if (typeof BoardAudioService === 'undefined') return;
      const defaultCfg = BoardAudioService.getDefaultConfig();
      _bcBuildSoundTable(defaultCfg);
      const enableEl = document.getElementById('bc-sound-master-enable');
      if (enableEl) enableEl.checked = defaultCfg.enabled;
      const hostOnlyEl = document.getElementById('bc-sound-host-only');
      if (hostOnlyEl) hostOnlyEl.checked = defaultCfg.hostOnly;
      const volEl = document.getElementById('bc-sound-master-vol');
      if (volEl) volEl.value = Math.round(defaultCfg.masterVolume * 100);
      const volLbl = document.getElementById('bc-sound-master-vol-val');
      if (volLbl) volLbl.textContent = Math.round(defaultCfg.masterVolume * 100) + '%';
    }

    function _bcGetSoundSettings() {
      if (typeof BoardAudioService === 'undefined') return null;
      const enableEl = document.getElementById('bc-sound-master-enable');
      const hostOnlyEl = document.getElementById('bc-sound-host-only');
      const volEl = document.getElementById('bc-sound-master-vol');
      
      const settings = {
        enabled: enableEl ? enableEl.checked : true,
        masterVolume: volEl ? (parseInt(volEl.value, 10) / 100) : 0.6,
        hostOnly: hostOnlyEl ? hostOnlyEl.checked : true,
        actions: {}
      };

      document.querySelectorAll('#bc-sound-table-container .bc-sound-row').forEach(row => {
        const actId = row.dataset.actionId;
        const enableCb = row.querySelector('.bc-sound-act-enable');
        const sel = row.querySelector('.bc-sound-select');
        const vol = row.querySelector('.bc-sound-vol');
        if (actId) {
          settings.actions[actId] = {
            enabled: enableCb ? enableCb.checked : true,
            sound: sel ? sel.value : 'none',
            volume: vol ? (parseInt(vol.value, 10) / 100) : 1.0
          };
        }
      });

      return settings;
    }

    function _bcUpdateLinkPreview() {
      const svgEl = document.getElementById('bc-link-preview-svg');
      if (!svgEl) return;

      const thickEl = document.getElementById('bc-link-stroke-thickness');
      const typeEl = document.getElementById('bc-link-stroke-type');
      const routingEl = document.getElementById('bc-link-routing');
      const dirEl = document.getElementById('bc-link-direction');
      const termEl = document.getElementById('bc-link-terminator');
      const colorEl = document.getElementById('bc-link-color');
      const opEl = document.getElementById('bc-link-opacity');
      const animEl = document.getElementById('bc-link-animated');
      const labelBgEl = document.getElementById('bc-link-label-bg');
      const labelSizeEl = document.getElementById('bc-link-label-size');

      const thickUnit = document.getElementById('bc-link-stroke-thickness-unit')?.value || 'px';
      const rawThick = parseFloat(thickEl ? thickEl.value : 2) || 2;
      const thicknessPx = (typeof conThicknessUnitToPx === 'function') ? conThicknessUnitToPx(rawThick, thickUnit) : rawThick;
      const thickness = Math.max(1, Math.min(20, thicknessPx));

      const strokeType = typeEl ? typeEl.value : 'solid';
      const routing = routingEl ? routingEl.value : 'straight';
      const dir = dirEl ? dirEl.value : 'none';
      const terminator = termEl ? termEl.value : 'arrow';
      const color = (colorEl && /^#[0-9a-fA-F]{6}$/i.test(colorEl.value)) ? colorEl.value : '#333333';
      const opacity = opEl ? (Math.max(10, Math.min(100, parseInt(opEl.value, 10) || 100)) / 100) : 1;
      const animated = animEl ? !!animEl.checked : false;
      const labelBg = labelBgEl ? !!labelBgEl.checked : false;

      const labelUnit = document.getElementById('bc-link-label-size-unit')?.value || 'px';
      const rawLabelSize = parseFloat(labelSizeEl ? labelSizeEl.value : 16) || 16;
      const labelSizePx = (typeof conFontUnitToPx === 'function') ? conFontUnitToPx(rawLabelSize, labelUnit) : rawLabelSize;
      const labelSize = Math.max(8, Math.min(36, labelSizePx));

      const x1 = 34, y1 = (routing === 'orthogonal' ? 27 : 21);
      const x2 = 286, y2 = (routing === 'orthogonal' ? 15 : 21);
      const curvature = 18;

      let geo;
      if (typeof window.conComputeEdgeGeometry === 'function') {
        geo = window.conComputeEdgeGeometry(x1, y1, x2, y2, routing, strokeType, curvature, thickness, dir, terminator);
      } else if (typeof conComputeEdgeGeometry === 'function') {
        geo = conComputeEdgeGeometry(x1, y1, x2, y2, routing, strokeType, curvature, thickness, dir, terminator);
      } else {
        geo = { d: `M ${x1} ${y1} L ${x2} ${y2}`, mx: (x1 + x2) / 2, my: (y1 + y2) / 2, angle: 0 };
      }

      const mEnd = (dir === 'forward' || dir === 'both') ? `url(#bc-pv-${terminator}-end)` : '';
      const mStart = (dir === 'backward' || dir === 'both') ? `url(#bc-pv-${terminator}-start)` : '';

      let dasharray = '';
      let linecap = (dir !== 'none') ? 'butt' : 'round';
      if (strokeType === 'dashed') {
        dasharray = `${thickness * 4} ${thickness * 2}`;
        linecap = 'butt';
      } else if (strokeType === 'dotted') {
        dasharray = `${thickness * 0.4} ${thickness * 2.5}`;
        linecap = (dir !== 'none') ? 'butt' : 'round';
      } else if (animated) {
        dasharray = `${thickness * 4} ${thickness * 2}`;
        linecap = (dir !== 'none') ? 'butt' : 'round';
      }

      const animClass = animated ? (dir === 'backward' ? 'con-edge-animated-reverse' : 'con-edge-animated') : '';

      const labelText = 'Link';
      const dispFontSize = Math.max(9, Math.min(15, Math.round(labelSize * 0.72)));
      const mx = geo.mx;
      const my = geo.my;
      const dy = -Math.max(4, Math.round(dispFontSize * 0.45));
      const pillW = Math.max(26, Math.round(labelText.length * dispFontSize * 0.65 + 10));
      const pillH = Math.max(13, Math.round(dispFontSize * 1.3));
      const pillX = Math.round(mx - pillW / 2);
      const pillY = Math.round(my + dy - pillH * 0.75);

      svgEl.innerHTML = `
        <defs>
          <marker id="bc-pv-arrow-end" markerWidth="11" markerHeight="9" refX="1" refY="4.5" orient="auto" markerUnits="userSpaceOnUse">
            <path d="M 1 1 L 9.5 4.5 L 1 8 Z" fill="${color}" stroke="${color}" stroke-linejoin="round" />
          </marker>
          <marker id="bc-pv-arrow-start" markerWidth="11" markerHeight="9" refX="9.5" refY="4.5" orient="auto" markerUnits="userSpaceOnUse">
            <path d="M 9.5 1 L 1 4.5 L 9.5 8 Z" fill="${color}" stroke="${color}" stroke-linejoin="round" />
          </marker>
          <marker id="bc-pv-open-end" markerWidth="10" markerHeight="10" refX="1.5" refY="5" orient="auto" markerUnits="userSpaceOnUse">
            <path d="M 1.5 1.5 L 8.5 5 L 1.5 8.5" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </marker>
          <marker id="bc-pv-open-start" markerWidth="10" markerHeight="10" refX="8.5" refY="5" orient="auto" markerUnits="userSpaceOnUse">
            <path d="M 8.5 1.5 L 1.5 5 L 8.5 8.5" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          </marker>
          <marker id="bc-pv-circle-end" markerWidth="10" markerHeight="10" refX="1.5" refY="5" orient="auto" markerUnits="userSpaceOnUse">
            <circle cx="5" cy="5" r="3.5" fill="${color}" stroke="${color}" />
          </marker>
          <marker id="bc-pv-circle-start" markerWidth="10" markerHeight="10" refX="8.5" refY="5" orient="auto" markerUnits="userSpaceOnUse">
            <circle cx="5" cy="5" r="3.5" fill="${color}" stroke="${color}" />
          </marker>
          <marker id="bc-pv-diamond-end" markerWidth="12" markerHeight="10" refX="1" refY="5" orient="auto" markerUnits="userSpaceOnUse">
            <polygon points="6,1 11,5 6,9 1,5" fill="${color}" stroke="${color}" stroke-linejoin="round" />
          </marker>
          <marker id="bc-pv-diamond-start" markerWidth="12" markerHeight="10" refX="11" refY="5" orient="auto" markerUnits="userSpaceOnUse">
            <polygon points="6,1 1,5 6,9 11,5" fill="${color}" stroke="${color}" stroke-linejoin="round" />
          </marker>
        </defs>
        <!-- Mock endpoint nodes -->
        <rect x="6" y="${y1 - 10}" width="28" height="20" rx="5" fill="#f4f4f5" stroke="#333333" stroke-width="1.8" />
        <text x="20" y="${y1 + 4}" text-anchor="middle" font-size="10" font-weight="800" fill="#222">A</text>

        <rect x="286" y="${y2 - 10}" width="28" height="20" rx="5" fill="#f4f4f5" stroke="#333333" stroke-width="1.8" />
        <text x="300" y="${y2 + 4}" text-anchor="middle" font-size="10" font-weight="800" fill="#222">B</text>

        <!-- Preview link path -->
        <path d="${geo.d}"
          fill="none"
          stroke="${color}"
          stroke-width="${thickness}"
          stroke-opacity="${opacity}"
          stroke-linecap="${linecap}"
          stroke-dasharray="${dasharray}"
          ${mEnd ? `marker-end="${mEnd}"` : ''}
          ${mStart ? `marker-start="${mStart}"` : ''}
          class="${animClass}"
        />

        <!-- Label pill background & text -->
        ${labelBg ? `<rect x="${pillX}" y="${pillY}" width="${pillW}" height="${pillH}" rx="3" fill="#ffffff" stroke="#e0e0e0" stroke-width="1" />` : ''}
        <text x="${mx}" y="${my}" dy="${dy}" text-anchor="middle" font-size="${dispFontSize}px" font-weight="700" fill="${color}" opacity="${opacity}">${labelText}</text>
      `;
    }

    function _bcBindLinkPreviewListeners() {
      const ids = [
        'bc-link-stroke-thickness', 'bc-link-stroke-thickness-unit', 'bc-link-stroke-type', 'bc-link-routing',
        'bc-link-direction', 'bc-link-terminator', 'bc-link-color', 'bc-link-color-text',
        'bc-link-opacity', 'bc-link-animated', 'bc-link-label-bg', 'bc-link-label-size', 'bc-link-label-size-unit'
      ];
      ids.forEach(id => {
        const el = document.getElementById(id);
        if (!el || el._bcLinkBound) return;
        el._bcLinkBound = true;
        el.addEventListener('input', () => {
          if (id === 'bc-link-color') {
            const txt = document.getElementById('bc-link-color-text');
            if (txt) txt.value = el.value.toUpperCase();
          } else if (id === 'bc-link-color-text') {
            if (/^#[0-9a-fA-F]{6}$/i.test(el.value)) {
              const picker = document.getElementById('bc-link-color');
              if (picker) picker.value = el.value;
            }
          } else if (id === 'bc-link-opacity') {
            const v = document.getElementById('bc-link-opacity-val');
            if (v) v.textContent = el.value + '%';
          }
          _bcUpdateLinkPreview();
        });
        el.addEventListener('change', () => {
          if (id === 'bc-link-color-text' && /^#[0-9a-fA-F]{6}$/i.test(el.value)) {
            const picker = document.getElementById('bc-link-color');
            if (picker) picker.value = el.value;
          }
          _bcUpdateLinkPreview();
        });
      });
    }

    async function boardCustomiseOpen(tabName) {
      if (typeof tabName === 'string' && tabName) {
        window._bcActiveTab = tabName;
      }
      let bc = (window.BOARD_CONFIG && Object.keys(window.BOARD_CONFIG).length)
        ? window.BOARD_CONFIG
        : ((typeof BOARD_CONFIG !== 'undefined' && BOARD_CONFIG && Object.keys(BOARD_CONFIG).length) ? BOARD_CONFIG : {});
      if (window.Desktop && Desktop.isElectron() && typeof Desktop.readJson === 'function') {
        try {
          let _bcResult = await Desktop.readJson('user', 'board-config.json');
          if (!(_bcResult && _bcResult.ok && _bcResult.data && Object.keys(_bcResult.data).length)) {
            _bcResult = await Desktop.readJson('user', 'board-config.js');
          }
          if (_bcResult && _bcResult.ok && _bcResult.data && Object.keys(_bcResult.data).length) {
            bc = _bcResult.data;
            window.BOARD_CONFIG = bc;
          }
        } catch (e) { }
      }

      _bcBuildNodePaletteGrid(bc.nodePalette || null);
      _bcBuildSwatchList('bc-note-bg-list', bc.noteSwatch || (window.WN_BGS ? window.WN_BGS.slice() : []));
      _bcBuildSwatchList('bc-note-text-list', bc.noteTextSwatch || _BC_NOTE_TEXT_DEFAULTS.slice());
      _bcBuildSwatchList('bc-note-hl-list', (bc.noteHighlightSwatch || (window.WN_HIGHLIGHT_COLORS ? window.WN_HIGHLIGHT_COLORS.slice() : [])).map(c => c === '__blink__' ? 'blink' : c));
      _bcBuildSwatchList('bc-node-border-list', bc.nodeBorderSwatch || (window.CON_BORDER_SWATCHES ? window.CON_BORDER_SWATCHES.slice() : _BC_NODE_BORDER_DEFAULTS.slice()));
      _bcBuildSwatchList('bc-note-border-list', bc.noteBorderSwatch || (window.WN_BORDER_SWATCHES ? window.WN_BORDER_SWATCHES.slice() : _BC_NOTE_BORDER_DEFAULTS.slice()));

      const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };

      const nodeFsUnit = bc.nodeDefaultFontSizeUnit || (window.conFontUnit === 'pt' ? 'pt' : 'px');
      set('bc-node-font-size-unit', nodeFsUnit);
      const rawNodeFs = bc.nodeDefaultFontSize !== undefined ? bc.nodeDefaultFontSize : 16;
      set('bc-node-font-size', (typeof conPxToFontUnit === 'function') ? conPxToFontUnit(rawNodeFs, nodeFsUnit) : rawNodeFs);
      const nodeFsInput = document.getElementById('bc-node-font-size');
      if (nodeFsInput) {
        nodeFsInput.dataset.lastUnit = nodeFsUnit;
        if (nodeFsUnit === 'pt') { nodeFsInput.min = '6'; nodeFsInput.max = '72'; nodeFsInput.step = '0.5'; }
        else { nodeFsInput.min = '8'; nodeFsInput.max = '96'; nodeFsInput.step = '1'; }
      }

      const noteFsFreeUnit = bc.noteDefaultFontSizeFreeUnit || (window.conFontUnit === 'pt' ? 'pt' : 'px');
      set('bc-note-font-free-unit', noteFsFreeUnit);
      const rawNoteFsFree = bc.noteDefaultFontSizeFree !== undefined ? bc.noteDefaultFontSizeFree : 26;
      set('bc-note-font-free', (typeof conPxToFontUnit === 'function') ? conPxToFontUnit(rawNoteFsFree, noteFsFreeUnit) : rawNoteFsFree);
      const noteFsFreeInput = document.getElementById('bc-note-font-free');
      if (noteFsFreeInput) {
        noteFsFreeInput.dataset.lastUnit = noteFsFreeUnit;
        if (noteFsFreeUnit === 'pt') { noteFsFreeInput.min = '3'; noteFsFreeInput.max = '72'; noteFsFreeInput.step = '0.5'; }
        else { noteFsFreeInput.min = '4'; noteFsFreeInput.max = '96'; noteFsFreeInput.step = '1'; }
      }

      const noteFsLinkedUnit = bc.noteDefaultFontSizeLinkedUnit || (window.conFontUnit === 'pt' ? 'pt' : 'px');
      set('bc-note-font-linked-unit', noteFsLinkedUnit);
      const rawNoteFsLinked = bc.noteDefaultFontSizeLinked !== undefined ? bc.noteDefaultFontSizeLinked : 14;
      set('bc-note-font-linked', (typeof conPxToFontUnit === 'function') ? conPxToFontUnit(rawNoteFsLinked, noteFsLinkedUnit) : rawNoteFsLinked);
      const noteFsLinkedInput = document.getElementById('bc-note-font-linked');
      if (noteFsLinkedInput) {
        noteFsLinkedInput.dataset.lastUnit = noteFsLinkedUnit;
        if (noteFsLinkedUnit === 'pt') { noteFsLinkedInput.min = '3'; noteFsLinkedInput.max = '72'; noteFsLinkedInput.step = '0.5'; }
        else { noteFsLinkedInput.min = '4'; noteFsLinkedInput.max = '96'; noteFsLinkedInput.step = '1'; }
      }

      set('bc-node-casing', bc.nodeDefaultCasing || 'none');
      set('bc-note-casing', bc.noteDefaultCasing || 'none');

      const nodeBwUnit = bc.nodeDefaultBorderWidthUnit || 'px';
      set('bc-node-border-width-unit', nodeBwUnit);
      const rawNodeBw = bc.nodeDefaultBorderWidth !== undefined ? bc.nodeDefaultBorderWidth : 2;
      set('bc-node-border-width', (typeof conPxToThicknessUnit === 'function') ? conPxToThicknessUnit(rawNodeBw, nodeBwUnit) : rawNodeBw);
      const nodeBwInput = document.getElementById('bc-node-border-width');
      if (nodeBwInput) nodeBwInput.dataset.lastUnit = nodeBwUnit;

      const bsEl = document.getElementById('bc-node-border-style');
      if (bsEl) bsEl.value = bc.nodeDefaultBorderStyle || 'solid';
      set('bc-node-border-color', bc.nodeDefaultBorderColor || '#111111');
      set('bc-node-default-bg', bc.nodeDefaultBg || '#ffffff');
      set('bc-node-default-color', bc.nodeDefaultColor || '#111111');

      const noteBwUnit = bc.noteDefaultBorderWidthUnit || 'px';
      set('bc-note-border-width-unit', noteBwUnit);
      const rawNoteBw = bc.noteDefaultBorderWidth !== undefined ? bc.noteDefaultBorderWidth : 1;
      set('bc-note-border-width', (typeof conPxToThicknessUnit === 'function') ? conPxToThicknessUnit(rawNoteBw, noteBwUnit) : rawNoteBw);
      const noteBwInput = document.getElementById('bc-note-border-width');
      if (noteBwInput) noteBwInput.dataset.lastUnit = noteBwUnit;
      const nbsEl = document.getElementById('bc-note-border-style');
      if (nbsEl) nbsEl.value = bc.noteDefaultBorderStyle || 'dotted';
      set('bc-note-border-color', bc.noteDefaultBorderColor || '#cdc9c9');
      set('bc-note-default-bg', bc.noteDefaultBg || '#fef9c3');
      set('bc-note-default-color', bc.noteDefaultColor || '#1e1e1e');

      const _syncStylePreview = (kind) => {
        const isNode = kind === 'node';
        const pEl = document.getElementById(isNode ? 'bc-node-font-preview' : 'bc-note-font-preview');
        if (!pEl) return;
        const bg = document.getElementById(isNode ? 'bc-node-default-bg' : 'bc-note-default-bg')?.value || (isNode ? '#ffffff' : '#fef9c3');
        const col = document.getElementById(isNode ? 'bc-node-default-color' : 'bc-note-default-color')?.value || (isNode ? '#111111' : '#1e1e1e');
        const bwRaw = parseFloat(document.getElementById(isNode ? 'bc-node-border-width' : 'bc-note-border-width')?.value);
        const bwUnit = document.getElementById(isNode ? 'bc-node-border-width-unit' : 'bc-note-border-width-unit')?.value || 'px';
        const bw = Number.isFinite(bwRaw) ? (typeof conThicknessUnitToPx === 'function' ? conThicknessUnitToPx(bwRaw, bwUnit) : bwRaw) : (isNode ? 2 : 1);
        const bs = document.getElementById(isNode ? 'bc-node-border-style' : 'bc-note-border-style')?.value || (isNode ? 'solid' : 'dotted');
        const bcCol = document.getElementById(isNode ? 'bc-node-border-color' : 'bc-note-border-color')?.value || (isNode ? '#111111' : '#cdc9c9');
        pEl.style.background = bg;
        pEl.style.color = col;
        pEl.style.borderWidth = Math.max(0, bw) + 'px';
        pEl.style.borderStyle = bs;
        pEl.style.borderColor = bcCol;
      };
      ['node', 'note'].forEach(kind => {
        _syncStylePreview(kind);
        ['default-bg', 'default-color', 'border-width', 'border-width-unit', 'border-style', 'border-color'].forEach(suffix => {
          const inp = document.getElementById('bc-' + kind + '-' + suffix);
          if (inp && !inp.dataset.bcPreviewBound) {
            inp.dataset.bcPreviewBound = '1';
            inp.addEventListener('input', () => _syncStylePreview(kind));
            inp.addEventListener('change', () => _syncStylePreview(kind));
          }
        });
      });
      set('bc-entity-num-format', bc.entityNumberFormat || window._bcEntityNumberFormat || 'arabic');
      set('bc-entity-num-size', bc.entityNumberSize !== undefined ? bc.entityNumberSize : (window._bcEntityNumberSize || 22));
      const entBg = bc.entityNumberBg || window._bcEntityNumberBg || '#fef08a';
      set('bc-entity-num-bg', entBg);
      const bgPkr = document.getElementById('bc-entity-num-bg-picker');
      if (bgPkr && typeof _bcSyncPickerFromText === 'function') _bcSyncPickerFromText(bgPkr, entBg);

      const entColor = bc.entityNumberColor || window._bcEntityNumberColor || '#111111';
      set('bc-entity-num-color', entColor);
      const colPkr = document.getElementById('bc-entity-num-color-picker');
      if (colPkr && typeof _bcSyncPickerFromText === 'function') _bcSyncPickerFromText(colPkr, entColor);

      const entBorder = bc.entityNumberBorder || window._bcEntityNumberBorder || '#333333';
      set('bc-entity-num-border', entBorder);
      const bdrPkr = document.getElementById('bc-entity-num-border-picker');
      if (bdrPkr && typeof _bcSyncPickerFromText === 'function') _bcSyncPickerFromText(bdrPkr, entBorder);

      set('bc-entity-num-border-width', bc.entityNumberBorderWidth !== undefined ? bc.entityNumberBorderWidth : 2);
      if (typeof window.bcUpdateNumberBadgePreview === 'function') window.bcUpdateNumberBadgePreview();
      set('bc-pen-color', bc.penDefaultColor || '#e53935');

      const penThickUnit = bc.penDefaultThicknessUnit || window.conThicknessUnit || 'mm';
      set('bc-pen-thickness-unit', penThickUnit);
      const rawPenThick = bc.penDefaultThickness !== undefined ? bc.penDefaultThickness : 4;
      const penSlider = document.getElementById('bc-pen-thickness');
      if (penSlider) {
        if (typeof _conSetupThicknessSlider === 'function') _conSetupThicknessSlider(penSlider, penThickUnit, 'drawing');
        penSlider.dataset.rawPx = String(rawPenThick);
        penSlider.value = String((typeof conPxToThicknessUnit === 'function') ? conPxToThicknessUnit(rawPenThick, penThickUnit) : rawPenThick);
      }
      const ptv = document.getElementById('bc-pen-thickness-val');
      if (ptv) ptv.textContent = (typeof conFormatThickness === 'function') ? conFormatThickness(rawPenThick, penThickUnit) : (rawPenThick + 'px');

      set('bc-laser-color', bc.laserColor || '#ff2200');
      set('bc-media-pdf-width', bc.pdfInsertWidth !== undefined ? bc.pdfInsertWidth : 0);
      const aiSysEl = document.getElementById('bc-ai-system-prompt');
      if (aiSysEl) {
        let savedSys = typeof bc.aiSystemPrompt === 'string' ? bc.aiSystemPrompt : '';
        if (!savedSys) {
          try { savedSys = localStorage.getItem('cmt-board-ai-custom-system-prompt') || ''; } catch (_) {}
        }
        aiSysEl.value = savedSys;
      }

      const linkThickUnit = bc.linkDefaultStrokeThicknessUnit || 'px';
      set('bc-link-stroke-thickness-unit', linkThickUnit);
      const rawLinkThick = bc.linkDefaultStrokeThickness !== undefined ? bc.linkDefaultStrokeThickness : 2;
      set('bc-link-stroke-thickness', (typeof conPxToThicknessUnit === 'function') ? conPxToThicknessUnit(rawLinkThick, linkThickUnit) : rawLinkThick);
      const linkThickInput = document.getElementById('bc-link-stroke-thickness');
      if (linkThickInput) linkThickInput.dataset.lastUnit = linkThickUnit;

      set('bc-link-stroke-type', bc.linkDefaultStrokeType || 'solid');
      set('bc-link-routing', bc.linkDefaultRouting || 'straight');
      set('bc-link-direction', bc.linkDefaultDirection || 'none');
      set('bc-link-terminator', bc.linkDefaultTerminator || 'arrow');
      const lColor = (typeof conNormalizeColorHex === 'function' ? conNormalizeColorHex(bc.linkDefaultColor) : '') || bc.linkDefaultColor || '#333333';
      set('bc-link-color', lColor);
      set('bc-link-color-text', lColor.toUpperCase());
      const lOpPercent = Math.round((bc.linkDefaultOpacity !== undefined ? Number(bc.linkDefaultOpacity) : 1) * 100);
      set('bc-link-opacity', lOpPercent);
      const lOpVal = document.getElementById('bc-link-opacity-val');
      if (lOpVal) lOpVal.textContent = lOpPercent + '%';
      const lAnimEl = document.getElementById('bc-link-animated');
      if (lAnimEl) lAnimEl.checked = !!bc.linkDefaultAnimated;
      const lBgEl = document.getElementById('bc-link-label-bg');
      if (lBgEl) lBgEl.checked = !!bc.linkDefaultLabelBg;

      const linkLabelUnit = bc.linkDefaultLabelSizeUnit || (window.conFontUnit === 'pt' ? 'pt' : 'px');
      set('bc-link-label-size-unit', linkLabelUnit);
      const rawLinkLabel = bc.linkDefaultLabelSize !== undefined ? bc.linkDefaultLabelSize : 16;
      set('bc-link-label-size', (typeof conPxToFontUnit === 'function') ? conPxToFontUnit(rawLinkLabel, linkLabelUnit) : rawLinkLabel);
      const linkLabelInput = document.getElementById('bc-link-label-size');
      if (linkLabelInput) linkLabelInput.dataset.lastUnit = linkLabelUnit;

      // Animation & Active Effect settings
      const animCfg = (bc.animation && typeof bc.animation === 'object') ? bc.animation : {};
      const animColor = /^#[0-9a-fA-F]{6}$/i.test(animCfg.color || '') ? animCfg.color : '#ef4444';
      set('bc-anim-color', animColor);
      set('bc-anim-color-picker', animColor);
      set('bc-anim-default', animCfg.defaultEffect || 'pulse');
      const animDur = animCfg.durationSec !== undefined ? Number(animCfg.durationSec) : 2.4;
      set('bc-anim-duration', animDur);
      const animDurVal = document.getElementById('bc-anim-duration-val');
      if (animDurVal) animDurVal.textContent = animDur.toFixed(1) + 's';
      const animInt = animCfg.intensity !== undefined ? Number(animCfg.intensity) : 1.0;
      set('bc-anim-intensity', animInt);
      const animIntVal = document.getElementById('bc-anim-intensity-val');
      if (animIntVal) animIntVal.textContent = Math.round(animInt * 100) + '%';
      const animPausedEl = document.getElementById('bc-anim-paused');
      if (animPausedEl) animPausedEl.checked = !!animCfg.paused;
      set('bc-anim-reveal-effect', animCfg.revealEffect !== undefined ? String(animCfg.revealEffect) : 'blink');
      set('bc-anim-reveal-sec', animCfg.revealDurationSec !== undefined ? Number(animCfg.revealDurationSec) : (animCfg.doubleClickDurationSec !== undefined ? Number(animCfg.doubleClickDurationSec) : 3.0));
      set('bc-anim-dblclick-sec', animCfg.doubleClickDurationSec !== undefined ? Number(animCfg.doubleClickDurationSec) : 3.0);
      if (typeof window._bcPopulatePerTypeAnimSelects === 'function') {
        window._bcPopulatePerTypeAnimSelects(animCfg.perType || {});
      }

      const activeCfg = (animCfg.activeEffect && typeof animCfg.activeEffect === 'object') ? animCfg.activeEffect : {};
      set('bc-active-scope', activeCfg.scope || 'mirror');
      set('bc-active-style', activeCfg.style || 'solid');
      const activeColor = /^#[0-9a-fA-F]{6}$/i.test(activeCfg.color || '') ? activeCfg.color : '#ff9800';
      set('bc-active-color', activeColor);
      set('bc-active-color-picker', activeColor);
      const activeWidth = activeCfg.width !== undefined ? Number(activeCfg.width) : 4;
      set('bc-active-width', activeWidth);
      const activeWidthVal = document.getElementById('bc-active-width-val');
      if (activeWidthVal) activeWidthVal.textContent = activeWidth + 'px';
      const activeGlow = activeCfg.glow !== undefined ? Number(activeCfg.glow) : 1.0;
      set('bc-active-glow', activeGlow);
      const activeGlowVal = document.getElementById('bc-active-glow-val');
      if (activeGlowVal) activeGlowVal.textContent = Math.round(activeGlow * 100) + '%';

      if (typeof window._bcBuildAnimPreviewChips === 'function') window._bcBuildAnimPreviewChips();
      if (typeof window.bcUpdateAnimPreview === 'function') window.bcUpdateAnimPreview();

      // Bind unit conversion helpers for customisation controls
      function _bindUnitConversion(selectId, inputId, isFont) {
        const sel = document.getElementById(selectId);
        const inp = document.getElementById(inputId);
        if (!sel || !inp || sel._bcBound) return;
        sel._bcBound = true;
        sel.addEventListener('change', () => {
          const prevUnit = inp.dataset.lastUnit || (isFont ? 'px' : 'px');
          const newUnit = sel.value;
          if (prevUnit === newUnit) return;
          const curVal = parseFloat(inp.value);
          if (!isNaN(curVal)) {
            const canonical = isFont ? conFontUnitToPx(curVal, prevUnit) : conThicknessUnitToPx(curVal, prevUnit);
            inp.value = isFont ? conPxToFontUnit(canonical, newUnit) : conPxToThicknessUnit(canonical, newUnit);
          }
          if (isFont) {
            if (newUnit === 'pt') { inp.min = '6'; inp.max = '72'; inp.step = '0.5'; }
            else { inp.min = '8'; inp.max = '96'; inp.step = '1'; }
          }
          inp.dataset.lastUnit = newUnit;
          if (typeof _bcUpdateFontPreview === 'function') {
            if (inputId.indexOf('node') !== -1) _bcUpdateFontPreview('node');
            else if (inputId.indexOf('note') !== -1) _bcUpdateFontPreview('note');
          }
          if (inputId.indexOf('link') !== -1 && typeof _bcUpdateLinkPreview === 'function') {
            _bcUpdateLinkPreview();
          }
        });
      }
      _bindUnitConversion('bc-node-font-size-unit', 'bc-node-font-size', true);
      _bindUnitConversion('bc-note-font-free-unit', 'bc-note-font-free', true);
      _bindUnitConversion('bc-note-font-linked-unit', 'bc-note-font-linked', true);
      _bindUnitConversion('bc-node-border-width-unit', 'bc-node-border-width', false);
      _bindUnitConversion('bc-link-stroke-thickness-unit', 'bc-link-stroke-thickness', false);
      _bindUnitConversion('bc-link-label-size-unit', 'bc-link-label-size', true);

      const penThickUnitSel = document.getElementById('bc-pen-thickness-unit');
      const penSliderEl = document.getElementById('bc-pen-thickness');
      const penThickValEl = document.getElementById('bc-pen-thickness-val');
      if (penThickUnitSel && penSliderEl && !penThickUnitSel._bcBound) {
        penThickUnitSel._bcBound = true;
        penThickUnitSel.addEventListener('change', () => {
          const newUnit = penThickUnitSel.value;
          const rawPx = parseFloat(penSliderEl.dataset.rawPx) || 4;
          if (typeof _conSetupThicknessSlider === 'function') _conSetupThicknessSlider(penSliderEl, newUnit, 'drawing');
          penSliderEl.value = String((typeof conPxToThicknessUnit === 'function') ? conPxToThicknessUnit(rawPx, newUnit) : rawPx);
          if (penThickValEl) penThickValEl.textContent = (typeof conFormatThickness === 'function') ? conFormatThickness(rawPx, newUnit) : (rawPx + 'px');
        });
        penSliderEl.addEventListener('input', () => {
          const unit = penThickUnitSel.value;
          const pxVal = (typeof conThicknessUnitToPx === 'function') ? conThicknessUnitToPx(parseFloat(penSliderEl.value) || 0, unit) : parseFloat(penSliderEl.value);
          penSliderEl.dataset.rawPx = String(pxVal);
          if (penThickValEl) penThickValEl.textContent = penSliderEl.value + ' ' + unit;
        });
      }

      _bcBindLinkPreviewListeners();
      _bcUpdateLinkPreview();
      set('bc-media-image-width', bc.imageInsertWidth !== undefined ? bc.imageInsertWidth : 260);
      set('bc-media-video-width', bc.videoInsertWidth !== undefined ? bc.videoInsertWidth : 260);
      set('bc-media-sound-width', bc.soundInsertWidth !== undefined ? bc.soundInsertWidth : 320);
      set('bc-board-bg-color', bc.boardDefaultBackgroundColor || '#ffffff');
      set('bc-board-layout-preset', _bcNormalizeBoardLayoutPreset(bc.boardLayoutPreset));
      set('bc-board-custom-orientation', _bcNormalizeBoardOrientation(bc.boardCustomOrientation));
      set('bc-board-custom-width', _bcClampBoardDimension(bc.boardCustomWidthPx, 1600));
      set('bc-board-custom-height', _bcClampBoardDimension(bc.boardCustomHeightPx, 1000));
      _bcBuildSwatchList('bc-board-bg-preset-list', conExtractBoardBgPresetsFromConfig(bc));
      set('bc-font-unit-select', bc.fontUnit || window.conFontUnit || 'pt');
      set('bc-thickness-unit-select', bc.thicknessUnit || window.conThicknessUnit || 'mm');
      const autosaveIntervalEl = document.getElementById('bc-autosave-interval');
      const autosaveCustomRowEl = document.getElementById('bc-autosave-custom-row');
      const autosaveCustomInputEl = document.getElementById('bc-autosave-custom-minutes');
      const standardIntervals = [0, 15, 30, 45, 60, 90, 120, 300, 600];
      const curAutosaveSec = bc.autosaveDebounceSec !== undefined ? Number(bc.autosaveDebounceSec) : 45;

      if (standardIntervals.includes(curAutosaveSec)) {
        set('bc-autosave-interval', curAutosaveSec);
        if (autosaveCustomRowEl) autosaveCustomRowEl.style.display = 'none';
        if (autosaveCustomInputEl) autosaveCustomInputEl.value = Math.max(0.5, Math.round((curAutosaveSec / 60) * 10) / 10 || 10);
      } else {
        set('bc-autosave-interval', 'custom');
        if (autosaveCustomRowEl) autosaveCustomRowEl.style.display = 'flex';
        if (autosaveCustomInputEl) autosaveCustomInputEl.value = Math.max(0.5, Math.round((curAutosaveSec / 60) * 10) / 10);
      }

      if (autosaveIntervalEl) {
        autosaveIntervalEl.onchange = () => {
          if (autosaveCustomRowEl) {
            autosaveCustomRowEl.style.display = autosaveIntervalEl.value === 'custom' ? 'flex' : 'none';
          }
        };
      }

      if (typeof t === 'function') {
        const _tr = (id, k) => { const el = document.getElementById(id); if (el) el.textContent = t(k); };
        const _opt = (selId, val, k) => {
          const opt = document.querySelector('#' + selId + ' option[value="' + val + '"]');
          if (opt) opt.textContent = t(k);
        };
        _tr('bc-autosave-title', 'bcAutosaveTitle');
        _tr('bc-autosave-hint', 'bcAutosaveHint');
        _tr('bc-autosave-label', 'bcAutosaveInterval');
        _opt('bc-autosave-interval', '15', 'bcAutosave15s');
        _opt('bc-autosave-interval', '30', 'bcAutosave30s');
        _opt('bc-autosave-interval', '45', 'bcAutosave45s');
        _opt('bc-autosave-interval', '60', 'bcAutosave1m');
        _opt('bc-autosave-interval', '90', 'bcAutosave90s');
        _opt('bc-autosave-interval', '120', 'bcAutosave2m');
        _opt('bc-autosave-interval', '300', 'bcAutosave5m');
        _opt('bc-autosave-interval', '600', 'bcAutosave10m');
        _opt('bc-autosave-interval', 'custom', 'bcAutosaveCustom');
        _opt('bc-autosave-interval', '0', 'bcAutosaveDisabled');
      }

      const layoutPresetEl = document.getElementById('bc-board-layout-preset');
      const layoutOrientationEl = document.getElementById('bc-board-custom-orientation');
      if (layoutPresetEl) layoutPresetEl.onchange = () => _bcSyncBoardLayoutControls();
      if (layoutOrientationEl) layoutOrientationEl.onchange = () => _bcSyncBoardLayoutControls();
      _bcSyncBoardLayoutControls();

      _bcBuildPenPresetList('bc-pen-preset-list', Array.isArray(bc.penPresets) && bc.penPresets.length ? bc.penPresets : _BC_PEN_PRESET_DEFAULTS.slice());

      if (typeof BoardAudioService !== 'undefined') {
        const soundCfg = bc.soundEffects || BoardAudioService.getDefaultConfig();
        const enableEl = document.getElementById('bc-sound-master-enable');
        if (enableEl) enableEl.checked = soundCfg.enabled !== false;
        const hostOnlyEl = document.getElementById('bc-sound-host-only');
        if (hostOnlyEl) hostOnlyEl.checked = soundCfg.hostOnly !== false;
        const volEl = document.getElementById('bc-sound-master-vol');
        const volVal = Math.round((soundCfg.masterVolume !== undefined ? soundCfg.masterVolume : 0.6) * 100);
        if (volEl) volEl.value = volVal;
        const volLbl = document.getElementById('bc-sound-master-vol-val');
        if (volLbl) volLbl.textContent = volVal + '%';
        _bcBuildSoundTable(soundCfg);
      }


      // Font selects: inject into wrap containers
      function _bcUpdateFontPreview(type) {
        const isNode = type === 'node';
        const preview = document.getElementById(isNode ? 'bc-node-font-preview' : 'bc-note-font-preview');
        const casingSel = document.getElementById(isNode ? 'bc-node-casing' : 'bc-note-casing');
        const sizeInput = document.getElementById(isNode ? 'bc-node-font-size' : 'bc-note-font-free');
        const unitSel = document.getElementById(isNode ? 'bc-node-font-size-unit' : 'bc-note-font-free-unit');
        if (!preview) return;
        if (sizeInput && unitSel) {
          const val = parseFloat(sizeInput.value);
          if (!isNaN(val) && val > 0) {
            preview.style.fontSize = val + unitSel.value;
          }
        }
        const sample = "The quick brown fox";
        const casing = casingSel ? casingSel.value : 'none';
        if (casing === 'smallcaps') {
          preview.style.fontVariant = 'small-caps';
          preview.style.textTransform = 'none';
          preview.textContent = sample;
        } else {
          preview.style.fontVariant = 'normal';
          preview.style.textTransform = 'none';
          preview.textContent = boardTransformCasingText(sample, casing);
        }
      }

      ['bc-node-font-family-wrap', 'bc-note-font-family-wrap'].forEach((wrapId, idx) => {
        const wrap = document.getElementById(wrapId);
        if (!wrap) return;
        wrap.innerHTML = '';
        const selId = idx === 0 ? 'bc-node-font-family' : 'bc-note-font-family';
        const previewId = idx === 0 ? 'bc-node-font-preview' : 'bc-note-font-preview';
        const savedVal = idx === 0 ? (bc.nodeDefaultFontFamily || '') : (bc.noteDefaultFontFamily || '');
        const fsel = _bcBuildFontSelect(selId, savedVal, '');
        fsel.addEventListener('change', () => {
          const preview = document.getElementById(previewId);
          if (preview) preview.style.fontFamily = fsel.value || '';
        });
        wrap.appendChild(fsel);
        // set initial preview
        const preview = document.getElementById(previewId);
        if (preview) preview.style.fontFamily = savedVal || '';
      });

      const nodeCasingEl = document.getElementById('bc-node-casing');
      if (nodeCasingEl) {
        nodeCasingEl.onchange = () => _bcUpdateFontPreview('node');
        _bcUpdateFontPreview('node');
      }
      const noteCasingEl = document.getElementById('bc-note-casing');
      if (noteCasingEl) {
        noteCasingEl.onchange = () => _bcUpdateFontPreview('note');
        _bcUpdateFontPreview('note');
      }

      window.bcUpdateNumberBadgePreview = function () {
        const fmt = document.getElementById('bc-entity-num-format')?.value || 'arabic';
        const size = parseInt(document.getElementById('bc-entity-num-size')?.value, 10) || 22;
        const bg = (document.getElementById('bc-entity-num-bg')?.value || '').trim() || '#fef08a';
        const color = (document.getElementById('bc-entity-num-color')?.value || '').trim() || '#111111';
        const border = (document.getElementById('bc-entity-num-border')?.value || '').trim() || '#333333';
        const bw = (document.getElementById('bc-entity-num-border-width')?.value || 2) + 'px';

        [1, 2, 3].forEach(i => {
          const p = document.getElementById('bc-num-badge-preview-' + i);
          if (p) {
            p.textContent = (typeof conFormatSequenceBadge === 'function') ? conFormatSequenceBadge(i, fmt) : String(i);
            p.style.backgroundColor = bg;
            p.style.color = color;
            p.style.borderColor = border;
            p.style.borderWidth = bw;
            p.style.width = size + 'px';
            p.style.minWidth = size + 'px';
            p.style.height = size + 'px';
            p.style.borderRadius = Math.round(size / 2) + 'px';
            p.style.fontSize = Math.round(size * 0.5) + 'px';
          }
        });
      };
      window.bcUpdateNumberBadgePreview();

      // Initialize Node presets inline
      if (typeof window.conSetPresetEditorDraft === 'function' && typeof window._conPresetEditorRender === 'function' && typeof window.conGetNodePresets === 'function') {
        window.conSetPresetEditorDraft(window.conGetNodePresets().map(p => ({ ...p })));
        window._conPresetEditorRender();
      }

      // Initialize Note presets inline
      if (typeof window.noteSetPresetEditorDraft === 'function' && typeof window._notePresetEditorRender === 'function' && typeof window.conGetNotePresets === 'function') {
        window.noteSetPresetEditorDraft(window.conGetNotePresets().map(p => ({ ...p })));
        window._notePresetEditorRender();
      }

      // Initialize Shortcuts & Quick Actions drafts
      _bcShortcutsDraftMap = { ...getBoardCustomShortcutsMap() };
      _bcQuickActionsDraftList = [...getBoardQuickActionsList()];
      renderBoardShortcutsTable();

      if (typeof window.boardMenuCustomiseRender === 'function') {
        window.boardMenuCustomiseRender(bc.menuVisibility);
      }

      if (typeof window.boardCustomiseSetTab === 'function') {
        window.boardCustomiseSetTab(window._bcActiveTab || 'nodes');
      }

      document.body.style.overflow = 'hidden';
      document.getElementById('board-customise-overlay').classList.add('active');
      const bcCtrl = _getBoardCustomiseAutosaveCtrl();
      if (bcCtrl && !_bcRestoringSnapshot) {
        bcCtrl.beginSession({ isCreate: false });
      }
    }

    let _bcAutosaveCtrl = null;
    let _bcRestoringSnapshot = false;
    function _getBoardCustomiseAutosaveCtrl() {
      if (_bcAutosaveCtrl) return _bcAutosaveCtrl;
      if (!window.ModalAutosave) return null;
      _bcAutosaveCtrl = window.ModalAutosave.create({
        modalEl: 'board-customise-modal',
        statusEl: 'bc-autosave-status',
        revertBtn: 'bc-revert-btn',
        debounceMs: 450,
        isActive: () => {
          const ov = document.getElementById('board-customise-overlay');
          return !!(ov && ov.classList.contains('active'));
        },
        getSnapshot: () => {
          const cur = (window.BOARD_CONFIG && Object.keys(window.BOARD_CONFIG).length)
            ? window.BOARD_CONFIG
            : ((typeof BOARD_CONFIG !== 'undefined' && BOARD_CONFIG) ? BOARD_CONFIG : {});
          try { return JSON.parse(JSON.stringify(cur)); } catch (_) { return null; }
        },
        restoreSnapshot: async (snap) => {
          if (!snap) return;
          const cloned = JSON.parse(JSON.stringify(snap));
          window.BOARD_CONFIG = cloned;
          _boardCustomiseApply(cloned);
          if (typeof BoardAudioService !== 'undefined') BoardAudioService.init(cloned.soundEffects);
          _bcRestoringSnapshot = true;
          try {
            await boardCustomiseOpen(window._bcActiveTab || 'nodes');
          } finally {
            _bcRestoringSnapshot = false;
          }
        },
        saveFn: async (ctx) => {
          if (ctx && ctx.isRevert) {
            if (window.Desktop && typeof Desktop.saveJson === 'function') {
              try {
                await Desktop.saveJson('user', 'board-config.json', window.BOARD_CONFIG);
                return true;
              } catch (_) {
                return false;
              }
            }
            return true;
          }
          return await boardCustomiseSave({ silent: true, keepOpen: true });
        }
      });
      return _bcAutosaveCtrl;
    }

    function boardCustomiseScheduleAutosave(reason) {
      const ctrl = _getBoardCustomiseAutosaveCtrl();
      if (ctrl) ctrl.schedule(reason || 'manual');
    }
    window.boardCustomiseScheduleAutosave = boardCustomiseScheduleAutosave;

    async function boardCustomiseClose() {
      if (_bcAutosaveCtrl) await _bcAutosaveCtrl.flush('close');
      const ov = document.getElementById('board-customise-overlay');
      if (ov) ov.classList.remove('active');
      document.body.style.overflow = '';
    }

    window._bcActiveTab = 'nodes';
    window.boardCustomiseSetTab = function (tabName) {
      window._bcActiveTab = tabName;
      document.querySelectorAll('#board-customise-modal .bc-sidebar-item').forEach(item => {
        item.classList.toggle('active', item.dataset.tab === tabName);
      });
      document.querySelectorAll('#board-customise-modal .bc-tab-pane').forEach(pane => {
        pane.classList.toggle('active', pane.dataset.pane === tabName);
      });
    };

    window.boardCustomiseExpandAll = function () {
      document.querySelectorAll('#board-customise-modal .bc-section').forEach(sec => {
        sec.classList.remove('collapsed');
      });
    };

    window.boardCustomiseCollapseAll = function () {
      document.querySelectorAll('#board-customise-modal .bc-section').forEach(sec => {
        sec.classList.add('collapsed');
      });
    };

    window.initBoardCustomiseCollapsible = function () {
      // Collapse sections by default
      document.querySelectorAll('#board-customise-modal .bc-section').forEach(sec => {
        sec.classList.add('collapsed');
      });
      // Attach click handlers to section titles
      document.querySelectorAll('#board-customise-modal .bc-section-title').forEach(title => {
        title.addEventListener('click', () => {
          title.parentElement.classList.toggle('collapsed');
        });
      });
    };

    function _bcEnableDragReorder(container, rowSelector) {
      let dragSrc = null;
      function attachRow(row) {
        if (row.dataset.dragInit) return;
        row.dataset.dragInit = '1';
        const handle = row.querySelector('.bc-drag-handle');
        if (handle) {
          handle.addEventListener('mousedown', () => { row.draggable = true; });
          handle.addEventListener('mouseup', () => { row.draggable = false; });
        }
        row.addEventListener('dragstart', e => {
          dragSrc = row;
          e.dataTransfer.effectAllowed = 'move';
          row.classList.add('bc-row-dragging');
        });
        row.addEventListener('dragend', () => {
          row.classList.remove('bc-row-dragging');
          container.querySelectorAll(rowSelector).forEach(r => r.classList.remove('bc-row-drag-over'));
          dragSrc = null;
        });
        row.addEventListener('dragover', e => {
          e.preventDefault();
          if (dragSrc && dragSrc !== row) row.classList.add('bc-row-drag-over');
        });
        row.addEventListener('dragleave', () => row.classList.remove('bc-row-drag-over'));
        row.addEventListener('drop', e => {
          e.preventDefault();
          row.classList.remove('bc-row-drag-over');
          if (!dragSrc || dragSrc === row) return;
          container.insertBefore(dragSrc, row);
        });
      }
      container.querySelectorAll(rowSelector).forEach(attachRow);
    }

    function _bcEsc(s) {
      return String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    function _bcExtractAlpha(val) {
      const v = String(val || '').trim().toLowerCase();
      if (!v || v === 'transparent') return 0;
      const m = v.match(/^rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([0-9.]+)\s*\)$/);
      if (m) {
        const a = parseFloat(m[1]);
        return isNaN(a) ? 1 : Math.max(0, Math.min(1, a));
      }
      return 1;
    }

    function _bcFormatRgba(hex, alpha) {
      const h = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : '#ffffff';
      const r = parseInt(h.slice(1, 3), 16);
      const g = parseInt(h.slice(3, 5), 16);
      const b = parseInt(h.slice(5, 7), 16);
      const a = Number(Math.max(0, Math.min(1, alpha)).toFixed(2));
      return `rgba(${r}, ${g}, ${b}, ${a})`;
    }

    function _bcBindModalColorPair(pickerEl, textEl, onChange) {
      if (!pickerEl || !textEl) return;

      const pairWrap = pickerEl.closest('.bc-ie-color-pair');
      let alphaSlider = null;
      let alphaValEl = null;

      if (pairWrap && pairWrap.parentElement) {
        const alphaRow = document.createElement('div');
        alphaRow.className = 'bc-ie-alpha-row';

        const alphaLbl = document.createElement('span');
        alphaLbl.className = 'bc-ie-alpha-lbl';
        alphaLbl.textContent = 'Opacity';

        alphaSlider = document.createElement('input');
        alphaSlider.type = 'range';
        alphaSlider.className = 'bc-ie-alpha-slider';
        alphaSlider.min = '0';
        alphaSlider.max = '100';
        alphaSlider.step = '1';
        const initPct = Math.round(_bcExtractAlpha(textEl.value) * 100);
        alphaSlider.value = String(initPct);

        alphaValEl = document.createElement('span');
        alphaValEl.className = 'bc-ie-alpha-val';
        alphaValEl.textContent = initPct + '%';

        alphaRow.appendChild(alphaLbl);
        alphaRow.appendChild(alphaSlider);
        alphaRow.appendChild(alphaValEl);
        pairWrap.parentElement.appendChild(alphaRow);

        alphaSlider.addEventListener('input', () => {
          const pct = parseInt(alphaSlider.value, 10);
          alphaValEl.textContent = pct + '%';
          textEl.value = _bcFormatRgba(pickerEl.value, pct / 100);
          if (typeof onChange === 'function') onChange();
        });
      }

      textEl.addEventListener('input', () => {
        const val = textEl.value.trim();
        _bcSyncPickerFromText(pickerEl, val);
        if (alphaSlider && alphaValEl) {
          const pct = Math.round(_bcExtractAlpha(val) * 100);
          alphaSlider.value = String(pct);
          alphaValEl.textContent = pct + '%';
        }
        if (typeof onChange === 'function') onChange();
      });

      pickerEl.addEventListener('input', () => {
        const pct = alphaSlider ? parseInt(alphaSlider.value, 10) : Math.round(_bcExtractAlpha(textEl.value) * 100);
        textEl.value = _bcFormatRgba(pickerEl.value, pct / 100);
        if (typeof onChange === 'function') onChange();
      });
    }

    function _bcBindUnitConversion(inputEl, unitSel, toPxFn, fromPxFn, onChange) {
      if (!inputEl || !unitSel) return;
      unitSel.dataset.lastUnit = unitSel.value;
      unitSel.addEventListener('change', () => {
        const prevUnit = unitSel.dataset.lastUnit || 'px';
        const newUnit = unitSel.value;
        const val = parseFloat(inputEl.value);
        if (!isNaN(val) && typeof toPxFn === 'function' && typeof fromPxFn === 'function') {
          inputEl.value = String(fromPxFn(toPxFn(val, prevUnit), newUnit));
        }
        unitSel.dataset.lastUnit = newUnit;
        if (typeof onChange === 'function') onChange();
      });
    }

    let _bcItemEditorCleanup = null;

    function bcCloseItemEditor() {
      const ov = document.getElementById('bc-item-editor-overlay');
      if (ov) ov.classList.remove('active');
      if (typeof _bcItemEditorCleanup === 'function') {
        _bcItemEditorCleanup();
        _bcItemEditorCleanup = null;
      }
    }
    window.bcCloseItemEditor = bcCloseItemEditor;

    function bcOpenItemEditor(opts) {
      const ov = document.getElementById('bc-item-editor-overlay');
      const modal = document.getElementById('bc-item-editor-modal');
      const titleEl = document.getElementById('bc-ie-title');
      const body = document.getElementById('bc-ie-body');
      const closeBtn = document.getElementById('bc-ie-close-btn');
      const cancelBtn = document.getElementById('bc-ie-cancel-btn');
      const saveBtn = document.getElementById('bc-ie-save-btn');
      const delBtn = document.getElementById('bc-ie-delete-btn');
      if (!ov || !modal || !titleEl || !body) return;

      if (typeof _bcItemEditorCleanup === 'function') {
        _bcItemEditorCleanup();
        _bcItemEditorCleanup = null;
      }

      const mode = opts.mode || 'swatch';
      const isNodePreset = mode === 'node-preset';
      const isNotePreset = mode === 'note-preset';
      const isPreset = isNodePreset || isNotePreset;
      const isPalette = mode === 'node-palette';

      modal.classList.toggle('bc-ie-compact', !isPreset);
      titleEl.textContent = opts.title || (
        isNodePreset ? 'Edit Node Preset' :
        isNotePreset ? 'Edit Note Preset' :
        isPalette ? 'Edit Node Colour Swatch' : 'Edit Colour Swatch'
      );

      if (delBtn) delBtn.style.display = typeof opts.onDelete === 'function' ? '' : 'none';
      body.innerHTML = '';

      let collectValue = () => null;
      let updatePreview = () => {};

      if (isPreset) {
        const p = opts.item || {};
        const fmt = p.fmt || {};
        const bwVal = p.borderWidth != null ? (typeof conPxToThicknessUnit === 'function' ? conPxToThicknessUnit(p.borderWidth, p.borderWidthUnit || 'px') : p.borderWidth) : (isNodePreset ? 2 : 0);
        const fsVal = p.fontSize != null && p.fontSize !== '' ? (typeof conPxToFontUnit === 'function' ? conPxToFontUnit(p.fontSize, p.fontSizeUnit || 'px') : p.fontSize) : '';
        const tswVal = p.textStrokeWidth != null && p.textStrokeWidth !== '' ? (typeof conPxToThicknessUnit === 'function' ? conPxToThicknessUnit(p.textStrokeWidth, p.textStrokeWidthUnit || 'px') : p.textStrokeWidth) : 0;

        body.innerHTML = `
          <div class="bc-ie-preview-stage">
            <div class="bc-ie-preview-node" id="bc-ie-preview-el">Sample</div>
          </div>
          <div class="bc-ie-group">
            <div class="bc-ie-group-title">Identity</div>
            <div class="bc-ie-grid-2">
              <div class="bc-ie-field">
                <label for="bc-ie-key">Key (short code)</label>
                <input type="text" id="bc-ie-key" class="bc-ie-input" maxlength="12" value="${_bcEsc(p.key || '')}" placeholder="key">
              </div>
              <div class="bc-ie-field">
                <label for="bc-ie-label">Label</label>
                <input type="text" id="bc-ie-label" class="bc-ie-input" maxlength="24" value="${_bcEsc(p.label || '')}" placeholder="Label">
              </div>
              ${isNodePreset ? `
              <div class="bc-ie-field bc-ie-field-full">
                <label class="bc-ie-toggle-label" for="bc-ie-node-act">
                  <input type="checkbox" id="bc-ie-node-act" ${p.isNodeAct ? 'checked' : ''}>
                  <span>${_bcEsc((typeof t === 'function' ? t('bcPresetPageNumberNodeToggle') : '') || 'Use for ((...)) Page Number Nodes (only one preset)')}</span>
                </label>
              </div>` : ''}
            </div>
          </div>
          <div class="bc-ie-group">
            <div class="bc-ie-group-title">Colours</div>
            <div class="bc-ie-grid-2">
              <div class="bc-ie-field">
                <label>Background</label>
                <div class="bc-ie-color-pair">
                  <input type="color" id="bc-ie-bg-picker" class="bc-ie-color-picker">
                  <input type="text" id="bc-ie-bg" class="bc-ie-input" value="${_bcEsc(p.bg || '#ffffff')}" placeholder="#fff / rgba(...)">
                </div>
              </div>
              <div class="bc-ie-field">
                <label>Text Colour</label>
                <div class="bc-ie-color-pair">
                  <input type="color" id="bc-ie-color-picker" class="bc-ie-color-picker">
                  <input type="text" id="bc-ie-color" class="bc-ie-input" value="${_bcEsc(p.color || '#111111')}" placeholder="#111 / rgba(...)">
                </div>
              </div>
              <div class="bc-ie-field">
                <label>Border Colour</label>
                <div class="bc-ie-color-pair">
                  <input type="color" id="bc-ie-bdr-picker" class="bc-ie-color-picker">
                  <input type="text" id="bc-ie-bdr" class="bc-ie-input" value="${_bcEsc(p.borderColor || '#111111')}" placeholder="#111 / rgba(...)">
                </div>
              </div>
              ${isNodePreset ? `
              <div class="bc-ie-field">
                <label>Highlight Glow</label>
                <div class="bc-ie-color-pair">
                  <input type="color" id="bc-ie-hl-picker" class="bc-ie-color-picker">
                  <input type="text" id="bc-ie-hl" class="bc-ie-input" value="${_bcEsc(p.highlight || '')}" placeholder="none / rgba(...)">
                </div>
              </div>` : ''}
            </div>
          </div>
          <div class="bc-ie-group">
            <div class="bc-ie-group-title">${isNodePreset ? 'Border &amp; Shape' : 'Border'}</div>
            <div class="bc-ie-grid-2">
              <div class="bc-ie-field">
                <label>Border Width</label>
                <div class="bc-ie-unit-pair">
                  <input type="number" id="bc-ie-bw" class="bc-ie-input" min="0" max="30" step="any" value="${_bcEsc(bwVal)}">
                  <select id="bc-ie-bw-unit" class="bc-ie-select">
                    <option value="px" ${(p.borderWidthUnit || 'px') === 'px' ? 'selected' : ''}>px</option>
                    <option value="pt" ${p.borderWidthUnit === 'pt' ? 'selected' : ''}>pt</option>
                    <option value="mm" ${p.borderWidthUnit === 'mm' ? 'selected' : ''}>mm</option>
                  </select>
                </div>
              </div>
              <div class="bc-ie-field">
                <label>Border Style</label>
                <select id="bc-ie-bs" class="bc-ie-select">
                  <option value="solid" ${p.borderStyle === 'solid' ? 'selected' : ''}>Solid</option>
                  <option value="dashed" ${p.borderStyle === 'dashed' ? 'selected' : ''}>Dashed</option>
                  <option value="dotted" ${p.borderStyle === 'dotted' ? 'selected' : ''}>Dotted</option>
                  <option value="double" ${p.borderStyle === 'double' ? 'selected' : ''}>Double</option>
                </select>
              </div>
              ${isNodePreset ? `
              <div class="bc-ie-field">
                <label>Shape</label>
                <select id="bc-ie-shape" class="bc-ie-select">
                  <option value="rectangle" ${(p.shape || 'rectangle') === 'rectangle' ? 'selected' : ''}>Rectangle</option>
                  <option value="oval" ${p.shape === 'oval' ? 'selected' : ''}>Oval</option>
                  <option value="circle" ${p.shape === 'circle' ? 'selected' : ''}>Circle</option>
                  <option value="square" ${p.shape === 'square' ? 'selected' : ''}>Square</option>
                </select>
              </div>` : ''}
            </div>
          </div>
          <div class="bc-ie-group">
            <div class="bc-ie-group-title">Typography &amp; Formatting</div>
            <div class="bc-ie-grid-2">
              <div class="bc-ie-field">
                <label>Font Family</label>
                <div id="bc-ie-font-wrap"></div>
              </div>
              <div class="bc-ie-field">
                <label>Font Size</label>
                <div class="bc-ie-unit-pair">
                  <input type="number" id="bc-ie-fs" class="bc-ie-input" min="1" max="144" step="any" value="${_bcEsc(fsVal)}" placeholder="Default">
                  <select id="bc-ie-fs-unit" class="bc-ie-select">
                    <option value="px" ${(p.fontSizeUnit || 'px') === 'px' ? 'selected' : ''}>px</option>
                    <option value="pt" ${p.fontSizeUnit === 'pt' ? 'selected' : ''}>pt</option>
                  </select>
                </div>
              </div>
              <div class="bc-ie-field">
                <label>Text Style</label>
                <div class="bc-ie-fmt-row" id="bc-ie-fmt-row">
                  <button type="button" class="bc-ie-fmt-btn${fmt.bold ? ' active' : ''}" data-fmt="bold"><b>B</b></button>
                  <button type="button" class="bc-ie-fmt-btn${fmt.italic ? ' active' : ''}" data-fmt="italic"><i>I</i></button>
                  <button type="button" class="bc-ie-fmt-btn${fmt.underline ? ' active' : ''}" data-fmt="underline"><u>U</u></button>
                  <button type="button" class="bc-ie-fmt-btn${fmt.strike ? ' active' : ''}" data-fmt="strike"><s>S</s></button>
                </div>
              </div>
              ${isNodePreset ? `
              <div class="bc-ie-field">
                <label>Text Stroke Colour</label>
                <div class="bc-ie-color-pair">
                  <input type="color" id="bc-ie-tsc-picker" class="bc-ie-color-picker">
                  <input type="text" id="bc-ie-tsc" class="bc-ie-input" value="${_bcEsc(p.textStrokeColor || '')}" placeholder="none / #hex">
                </div>
              </div>
              <div class="bc-ie-field">
                <label>Text Stroke Width</label>
                <div class="bc-ie-unit-pair">
                  <input type="number" id="bc-ie-tsw" class="bc-ie-input" min="0" max="30" step="any" value="${_bcEsc(tswVal)}">
                  <select id="bc-ie-tsw-unit" class="bc-ie-select">
                    <option value="px" ${(p.textStrokeWidthUnit || 'px') === 'px' ? 'selected' : ''}>px</option>
                    <option value="pt" ${p.textStrokeWidthUnit === 'pt' ? 'selected' : ''}>pt</option>
                    <option value="mm" ${p.textStrokeWidthUnit === 'mm' ? 'selected' : ''}>mm</option>
                  </select>
                </div>
              </div>` : ''}
            </div>
          </div>
        `;

        const fontWrap = document.getElementById('bc-ie-font-wrap');
        let fontSel = null;
        if (fontWrap && typeof _bcBuildFontSelect === 'function') {
          fontSel = _bcBuildFontSelect('bc-ie-font', p.fontFamily || '', '');
          fontSel.className = 'bc-ie-select';
          fontWrap.appendChild(fontSel);
        }

        const keyEl = document.getElementById('bc-ie-key');
        const labelEl = document.getElementById('bc-ie-label');
        const bgEl = document.getElementById('bc-ie-bg');
        const bgPkr = document.getElementById('bc-ie-bg-picker');
        const colEl = document.getElementById('bc-ie-color');
        const colPkr = document.getElementById('bc-ie-color-picker');
        const bdrEl = document.getElementById('bc-ie-bdr');
        const bdrPkr = document.getElementById('bc-ie-bdr-picker');
        const hlEl = document.getElementById('bc-ie-hl');
        const hlPkr = document.getElementById('bc-ie-hl-picker');
        const bwEl = document.getElementById('bc-ie-bw');
        const bwUnitEl = document.getElementById('bc-ie-bw-unit');
        const bsEl = document.getElementById('bc-ie-bs');
        const shapeEl = document.getElementById('bc-ie-shape');
        const fsEl = document.getElementById('bc-ie-fs');
        const fsUnitEl = document.getElementById('bc-ie-fs-unit');
        const tscEl = document.getElementById('bc-ie-tsc');
        const tscPkr = document.getElementById('bc-ie-tsc-picker');
        const tswEl = document.getElementById('bc-ie-tsw');
        const tswUnitEl = document.getElementById('bc-ie-tsw-unit');
        const nodeActEl = document.getElementById('bc-ie-node-act');
        const fmtRow = document.getElementById('bc-ie-fmt-row');
        const prevEl = document.getElementById('bc-ie-preview-el');

        _bcSyncPickerFromText(bgPkr, bgEl.value);
        _bcSyncPickerFromText(colPkr, colEl.value);
        _bcSyncPickerFromText(bdrPkr, bdrEl.value);
        if (hlPkr && hlEl) _bcSyncPickerFromText(hlPkr, hlEl.value || '#ffffff');
        if (tscPkr && tscEl) _bcSyncPickerFromText(tscPkr, tscEl.value || '#000000');

        collectValue = () => {
          const key = (keyEl.value || '').trim();
          if (!key) { keyEl.focus(); return null; }
          const label = (labelEl.value || key).trim() || key;
          const bwUnit = bwUnitEl.value || 'px';
          const rawBw = parseFloat(bwEl.value);
          const borderWidth = !isNaN(rawBw) && rawBw >= 0 ? (typeof conThicknessUnitToPx === 'function' ? conThicknessUnitToPx(rawBw, bwUnit) : rawBw) : 0;
          const fsUnit = fsUnitEl.value || 'px';
          const rawFs = parseFloat(fsEl.value);
          const fontSize = !isNaN(rawFs) && rawFs > 0 ? (typeof conFontUnitToPx === 'function' ? conFontUnitToPx(rawFs, fsUnit) : rawFs) : null;
          const out = {
            key,
            label,
            bg: (bgEl.value || '#ffffff').trim() || '#ffffff',
            color: (colEl.value || '#111111').trim() || '#111111',
            borderColor: (bdrEl.value || '#111111').trim() || '#111111',
            borderWidth,
            borderWidthUnit: bwUnit,
            borderStyle: bsEl.value || 'solid',
            fontFamily: fontSel ? (fontSel.value || '') : '',
            fontSize,
            fontSizeUnit: fsUnit,
            fmt: {
              bold: fmtRow.querySelector('[data-fmt="bold"]').classList.contains('active'),
              italic: fmtRow.querySelector('[data-fmt="italic"]').classList.contains('active'),
              underline: fmtRow.querySelector('[data-fmt="underline"]').classList.contains('active'),
              strike: fmtRow.querySelector('[data-fmt="strike"]').classList.contains('active')
            }
          };
          if (isNodePreset) {
            const tswUnit = tswUnitEl.value || 'px';
            const rawTsw = parseFloat(tswEl.value);
            out.highlight = hlEl ? hlEl.value.trim() : '';
            out.shape = shapeEl ? shapeEl.value : 'rectangle';
            out.textStrokeColor = tscEl ? tscEl.value.trim() : '';
            out.textStrokeWidth = !isNaN(rawTsw) && rawTsw > 0 ? (typeof conThicknessUnitToPx === 'function' ? conThicknessUnitToPx(rawTsw, tswUnit) : rawTsw) : 0;
            out.textStrokeWidthUnit = tswUnit;
            out.isNodeAct = !!(nodeActEl && nodeActEl.checked);
          }
          return out;
        };

        updatePreview = () => {
          if (!prevEl) return;
          const v = collectValue() || {
            key: keyEl.value || 'Aa', label: labelEl.value || 'Sample',
            bg: bgEl.value || '#ffffff', color: colEl.value || '#111111',
            borderColor: bdrEl.value || '#111111', borderWidth: parseFloat(bwEl.value) || 0,
            borderStyle: bsEl.value || 'solid', shape: shapeEl ? shapeEl.value : 'rectangle',
            highlight: hlEl ? hlEl.value : '', fontFamily: fontSel ? fontSel.value : '',
            fontSize: parseFloat(fsEl.value) || 15, fmt: {
              bold: fmtRow.querySelector('[data-fmt="bold"]').classList.contains('active'),
              italic: fmtRow.querySelector('[data-fmt="italic"]').classList.contains('active'),
              underline: fmtRow.querySelector('[data-fmt="underline"]').classList.contains('active'),
              strike: fmtRow.querySelector('[data-fmt="strike"]').classList.contains('active')
            }
          };
          prevEl.textContent = labelEl.value.trim() || keyEl.value.trim() || (isNodePreset ? 'Sample Node' : 'Sample Note');
          prevEl.style.background = v.bg || '#ffffff';
          prevEl.style.color = v.color || '#111111';
          prevEl.style.borderWidth = Math.min(8, Math.max(0, v.borderWidth || 0)) + 'px';
          prevEl.style.borderStyle = v.borderStyle || 'solid';
          prevEl.style.borderColor = v.borderColor || '#111111';
          prevEl.style.fontFamily = v.fontFamily || 'inherit';
          prevEl.style.fontSize = Math.min(28, Math.max(11, v.fontSize || 15)) + 'px';
          prevEl.style.fontWeight = v.fmt.bold ? '700' : '500';
          prevEl.style.fontStyle = v.fmt.italic ? 'italic' : 'normal';
          const decs = [];
          if (v.fmt.underline) decs.push('underline');
          if (v.fmt.strike) decs.push('line-through');
          prevEl.style.textDecoration = decs.length ? decs.join(' ') : 'none';
          prevEl.style.boxShadow = (v.highlight && v.highlight.trim()) ? `0 0 12px 3px ${v.highlight.trim()}` : 'none';
          if (isNodePreset && shapeEl) {
            const sh = shapeEl.value;
            prevEl.style.borderRadius = (sh === 'oval' || sh === 'circle') ? '999px' : '5px';
            prevEl.style.minWidth = (sh === 'circle' || sh === 'square') ? '48px' : '';
            prevEl.style.minHeight = (sh === 'circle' || sh === 'square') ? '48px' : '';
          } else {
            prevEl.style.borderRadius = '6px';
          }
          if (isNodePreset && v.textStrokeWidth > 0 && v.textStrokeColor) {
            if (typeof window.conApplyTextStrokeStyle === 'function') {
              window.conApplyTextStrokeStyle(prevEl, Math.min(12, v.textStrokeWidth), v.textStrokeColor);
            } else {
              prevEl.style.webkitTextStroke = `${Math.min(12, v.textStrokeWidth)}px ${v.textStrokeColor}`;
              prevEl.style.paintOrder = 'stroke fill';
            }
          } else if (typeof window.conApplyTextStrokeStyle === 'function') {
            window.conApplyTextStrokeStyle(prevEl, 0, '');
          } else {
            prevEl.style.webkitTextStroke = '';
            prevEl.style.paintOrder = '';
          }
        };

        _bcBindModalColorPair(bgPkr, bgEl, updatePreview);
        _bcBindModalColorPair(colPkr, colEl, updatePreview);
        _bcBindModalColorPair(bdrPkr, bdrEl, updatePreview);
        if (hlPkr && hlEl) _bcBindModalColorPair(hlPkr, hlEl, updatePreview);
        if (tscPkr && tscEl) _bcBindModalColorPair(tscPkr, tscEl, updatePreview);

        _bcBindUnitConversion(bwEl, bwUnitEl, window.conThicknessUnitToPx, window.conPxToThicknessUnit, updatePreview);
        _bcBindUnitConversion(fsEl, fsUnitEl, window.conFontUnitToPx, window.conPxToFontUnit, updatePreview);
        if (tswEl && tswUnitEl) _bcBindUnitConversion(tswEl, tswUnitEl, window.conThicknessUnitToPx, window.conPxToThicknessUnit, updatePreview);

        [keyEl, labelEl, bwEl, bsEl, shapeEl, fsEl, tswEl, fontSel].forEach(el => {
          if (el) el.addEventListener('input', updatePreview);
          if (el) el.addEventListener('change', updatePreview);
        });
        fmtRow.querySelectorAll('.bc-ie-fmt-btn').forEach(btn => {
          btn.addEventListener('click', () => {
            btn.classList.toggle('active');
            updatePreview();
          });
        });
        updatePreview();
        setTimeout(() => { if (keyEl) keyEl.focus(); }, 20);
      } else if (isPalette) {
        const item = opts.item || { bg: '#ffffff', color: '#111111', border: '#111111', name: '' };
        body.innerHTML = `
          <div class="bc-ie-preview-stage">
            <div class="bc-ie-preview-node" id="bc-ie-preview-el" style="border-width:2px;border-style:solid;border-radius:6px;">Sample Node</div>
          </div>
          <div class="bc-ie-group">
            <div class="bc-ie-group-title">Swatch Details</div>
            <div class="bc-ie-field">
              <label for="bc-ie-pal-name">Name</label>
              <input type="text" id="bc-ie-pal-name" class="bc-ie-input" value="${_bcEsc(item.name || '')}" placeholder="e.g. Soft Blue">
            </div>
            <div class="bc-ie-grid-2">
              <div class="bc-ie-field">
                <label>Background</label>
                <div class="bc-ie-color-pair">
                  <input type="color" id="bc-ie-pal-bg-pkr" class="bc-ie-color-picker">
                  <input type="text" id="bc-ie-pal-bg" class="bc-ie-input" value="${_bcEsc(item.bg || '#ffffff')}" placeholder="#hex / rgba(...)">
                </div>
              </div>
              <div class="bc-ie-field">
                <label>Text Colour</label>
                <div class="bc-ie-color-pair">
                  <input type="color" id="bc-ie-pal-col-pkr" class="bc-ie-color-picker">
                  <input type="text" id="bc-ie-pal-col" class="bc-ie-input" value="${_bcEsc(item.color || '#111111')}" placeholder="#hex / rgba(...)">
                </div>
              </div>
              <div class="bc-ie-field">
                <label>Border Colour</label>
                <div class="bc-ie-color-pair">
                  <input type="color" id="bc-ie-pal-bdr-pkr" class="bc-ie-color-picker">
                  <input type="text" id="bc-ie-pal-bdr" class="bc-ie-input" value="${_bcEsc(item.border || '#111111')}" placeholder="#hex / rgba(...)">
                </div>
              </div>
            </div>
          </div>
        `;
        const nameEl = document.getElementById('bc-ie-pal-name');
        const bgEl = document.getElementById('bc-ie-pal-bg');
        const bgPkr = document.getElementById('bc-ie-pal-bg-pkr');
        const colEl = document.getElementById('bc-ie-pal-col');
        const colPkr = document.getElementById('bc-ie-pal-col-pkr');
        const bdrEl = document.getElementById('bc-ie-pal-bdr');
        const bdrPkr = document.getElementById('bc-ie-pal-bdr-pkr');
        const prevEl = document.getElementById('bc-ie-preview-el');

        _bcSyncPickerFromText(bgPkr, bgEl.value);
        _bcSyncPickerFromText(colPkr, colEl.value);
        _bcSyncPickerFromText(bdrPkr, bdrEl.value);

        updatePreview = () => {
          prevEl.style.background = bgEl.value.trim() || 'transparent';
          prevEl.style.color = colEl.value.trim() || '#111111';
          prevEl.style.borderColor = bdrEl.value.trim() || '#111111';
          prevEl.textContent = nameEl.value.trim() || 'Sample Node';
        };
        _bcBindModalColorPair(bgPkr, bgEl, updatePreview);
        _bcBindModalColorPair(colPkr, colEl, updatePreview);
        _bcBindModalColorPair(bdrPkr, bdrEl, updatePreview);
        nameEl.addEventListener('input', updatePreview);
        updatePreview();

        collectValue = () => ({
          bg: bgEl.value.trim() || '#ffffff',
          color: colEl.value.trim() || '#111111',
          border: bdrEl.value.trim() || '#111111',
          name: nameEl.value.trim()
        });
        setTimeout(() => { if (nameEl) nameEl.focus(); }, 20);
      } else {
        const curColor = opts.color || '#ffffff';
        const allowBlink = !!opts.allowBlink;
        body.innerHTML = `
          <div class="bc-ie-preview-stage">
            <div class="bc-ie-preview-swatch" id="bc-ie-preview-el">${_bcEsc(curColor)}</div>
          </div>
          <div class="bc-ie-group">
            <div class="bc-ie-group-title">Colour Value</div>
            <div class="bc-ie-field">
              <label for="bc-ie-sw-text">CSS Colour (hex, rgba, named${allowBlink ? ', blink' : ''})</label>
              <div class="bc-ie-color-pair">
                <input type="color" id="bc-ie-sw-pkr" class="bc-ie-color-picker">
                <input type="text" id="bc-ie-sw-text" class="bc-ie-input" value="${_bcEsc(curColor)}" placeholder="#ffffff or rgba(...)">
              </div>
            </div>
            <div class="bc-ie-quick-row">
              <button type="button" class="bc-ie-quick-btn" id="bc-ie-q-transparent">transparent</button>
              ${allowBlink ? '<button type="button" class="bc-ie-quick-btn" id="bc-ie-q-blink">blink</button>' : ''}
            </div>
          </div>
        `;
        const textEl = document.getElementById('bc-ie-sw-text');
        const pkrEl = document.getElementById('bc-ie-sw-pkr');
        const prevEl = document.getElementById('bc-ie-preview-el');
        _bcSyncPickerFromText(pkrEl, curColor);

        updatePreview = () => {
          const val = textEl.value.trim() || 'transparent';
          _bcApplySwatchPreview(prevEl, val);
          prevEl.textContent = val;
        };
        _bcBindModalColorPair(pkrEl, textEl, updatePreview);
        const trBtn = document.getElementById('bc-ie-q-transparent');
        if (trBtn) trBtn.addEventListener('click', () => { textEl.value = 'transparent'; textEl.dispatchEvent(new Event('input')); });
        const blBtn = document.getElementById('bc-ie-q-blink');
        if (blBtn) blBtn.addEventListener('click', () => { textEl.value = 'blink'; textEl.dispatchEvent(new Event('input')); });
        updatePreview();

        collectValue = () => (textEl.value || '').trim() || null;
        setTimeout(() => { if (textEl) textEl.focus(); }, 20);
      }

      const onOverlayClick = (e) => { if (e.target === ov) bcCloseItemEditor(); };
      const onKeyDown = (e) => {
        if (e.key === 'Escape') { e.stopPropagation(); bcCloseItemEditor(); }
      };
      const onSave = () => {
        const val = collectValue();
        if (val === null) return;
        if (typeof opts.onSave === 'function') opts.onSave(val);
        bcCloseItemEditor();
      };
      const onDelete = () => {
        if (typeof opts.onDelete === 'function') opts.onDelete();
        bcCloseItemEditor();
      };

      ov.addEventListener('click', onOverlayClick);
      document.addEventListener('keydown', onKeyDown, true);
      if (closeBtn) closeBtn.addEventListener('click', bcCloseItemEditor);
      if (cancelBtn) cancelBtn.addEventListener('click', bcCloseItemEditor);
      if (saveBtn) saveBtn.addEventListener('click', onSave);
      if (delBtn) delBtn.addEventListener('click', onDelete);

      _bcItemEditorCleanup = () => {
        ov.removeEventListener('click', onOverlayClick);
        document.removeEventListener('keydown', onKeyDown, true);
        if (closeBtn) closeBtn.removeEventListener('click', bcCloseItemEditor);
        if (cancelBtn) cancelBtn.removeEventListener('click', bcCloseItemEditor);
        if (saveBtn) saveBtn.removeEventListener('click', onSave);
        if (delBtn) delBtn.removeEventListener('click', onDelete);
      };

      ov.classList.add('active');
    }
    window.bcOpenItemEditor = bcOpenItemEditor;

    function _bcBuildNodePaletteGrid(customPalette) {
      const defaults = window.CON_PALETTES || [
        ['#ffffff', '#111111', '#111111'], ['#374151', '#ffffff', '#111111'],
        ['#111111', '#ffffff', '#555555'], ['#fee2e2', '#111111', '#dc2626'],
        ['#ffedd5', '#111111', '#ea580c'], ['#fef3c7', '#111111', '#d97706'],
        ['#dcfce7', '#111111', '#16a34a'], ['#ccfbf1', '#111111', '#0d9488'],
        ['#dbeafe', '#111111', '#2563eb'], ['#e0f2fe', '#111111', '#0284c7'],
        ['#f3e8ff', '#111111', '#7c3aed'], ['#fce7f3', '#111111', '#db2777']
      ];
      const defaultLabels = ['White', 'Dark Grey', 'Black', 'Red', 'Orange', 'Yellow', 'Green', 'Teal', 'Blue', 'Sky', 'Purple', 'Pink'];
      const source = customPalette || defaults;
      const grid = document.getElementById('bc-node-palette-grid');
      if (!grid) return;
      grid.innerHTML = '';

      function _bcMakePaletteCard(bg, color, border, name) {
        const card = document.createElement('div');
        card.className = 'bc-palette-card';
        card.draggable = true;

        const preview = document.createElement('div');
        preview.className = 'bc-palette-card-preview';

        const nameEl = document.createElement('div');
        nameEl.className = 'bc-palette-card-name';

        function syncCard(data) {
          card.dataset.bg = data.bg || '#ffffff';
          card.dataset.color = data.color || '#111111';
          card.dataset.border = data.border || '#111111';
          card.dataset.name = data.name || '';
          preview.style.background = card.dataset.bg || 'transparent';
          preview.style.color = card.dataset.color;
          preview.style.borderColor = card.dataset.border;
          preview.textContent = (data.name || '').slice(0, 10) || 'Aa';
          nameEl.textContent = data.name || 'Unnamed';
        }
        syncCard({ bg, color, border, name });

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'bc-card-del-btn';
        delBtn.title = 'Remove this swatch';
        delBtn.textContent = 'x';
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          card.remove();
        });

        card.addEventListener('click', () => {
          bcOpenItemEditor({
            mode: 'node-palette',
            item: {
              bg: card.dataset.bg,
              color: card.dataset.color,
              border: card.dataset.border,
              name: card.dataset.name
            },
            onSave: (updated) => syncCard(updated),
            onDelete: () => card.remove()
          });
        });

        card.appendChild(delBtn);
        card.appendChild(preview);
        card.appendChild(nameEl);
        return card;
      }

      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.textContent = '+ Add colour';
      addBtn.className = 'bc-grid-add-card';
      addBtn.addEventListener('click', () => {
        bcOpenItemEditor({
          mode: 'node-palette',
          title: 'Add Node Colour Swatch',
          item: { bg: '#ffffff', color: '#111111', border: '#111111', name: '' },
          onSave: (created) => {
            const card = _bcMakePaletteCard(created.bg, created.color, created.border, created.name);
            grid.insertBefore(card, addBtn);
            _bcEnableDragReorder(grid, '.bc-palette-card');
          }
        });
      });

      source.forEach(([bg, text, border, name], i) => {
        grid.appendChild(_bcMakePaletteCard(bg, text, border, name || defaultLabels[i] || ''));
      });
      grid.appendChild(addBtn);
      _bcEnableDragReorder(grid, '.bc-palette-card');
    }

    function _bcApplySwatchPreview(preview, color) {
      if (color === 'blink') {
        preview.style.background = '#ffa0a0';
        preview.style.animation = 'wn-blink-hl-anim 3s ease-in-out infinite';
      } else if (!color || color === 'transparent') {
        preview.style.background = 'repeating-linear-gradient(45deg,#ccc,#ccc 3px,#fff 3px,#fff 6px)';
        preview.style.animation = '';
      } else {
        preview.style.background = color;
        preview.style.animation = '';
      }
    }

    function _bcSyncPickerFromText(picker, val) {
      const v = (val || '').trim();
      if (!v || v === 'blink' || v === 'transparent') { picker.value = '#ffffff'; return; }
      try {
        const tmp = document.createElement('div');
        tmp.style.color = v;
        document.body.appendChild(tmp);
        const comp = getComputedStyle(tmp).color;
        document.body.removeChild(tmp);
        const m = comp.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        if (m) {
          const h = n => parseInt(n).toString(16).padStart(2, '0');
          picker.value = '#' + h(m[1]) + h(m[2]) + h(m[3]);
        }
      } catch (e) { }
    }

    function bcSyncColorInput(textInputId, pickerHex) {
      const textInput = document.getElementById(textInputId);
      if (!textInput) return;
      const curText = textInput.value.trim();
      const rgbaMatch = curText.match(/^rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([0-9.]+)\s*\)$/i);
      if (rgbaMatch) {
        const r = parseInt(pickerHex.slice(1, 3), 16);
        const g = parseInt(pickerHex.slice(3, 5), 16);
        const b = parseInt(pickerHex.slice(5, 7), 16);
        const alpha = rgbaMatch[4];
        textInput.value = `rgba(${r}, ${g}, ${b}, ${alpha})`;
      } else {
        textInput.value = pickerHex;
      }
      if (typeof window.bcUpdateNumberBadgePreview === 'function') {
        window.bcUpdateNumberBadgePreview();
      }
    }

    function bcSyncColorPicker(pickerId, textVal) {
      const picker = document.getElementById(pickerId);
      if (!picker) return;
      if (typeof _bcSyncPickerFromText === 'function') {
        _bcSyncPickerFromText(picker, textVal);
      }
    }

    function _bcBuildSwatchList(containerId, colors) {
      const container = document.getElementById(containerId);
      if (!container) return;
      container.innerHTML = '';
      const allowBlink = containerId === 'bc-note-hl-list';

      function makeChip(color) {
        const chip = document.createElement('div');
        chip.className = 'bc-swatch-chip';
        chip.draggable = true;

        const preview = document.createElement('div');
        preview.className = 'bc-swatch-chip-preview';

        const label = document.createElement('span');
        label.className = 'bc-swatch-chip-label';

        function syncChip(c) {
          const val = (c || '').trim() || '#ffffff';
          chip.dataset.color = val;
          _bcApplySwatchPreview(preview, val);
          label.textContent = val;
          chip.title = val;
        }
        syncChip(color);

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'bc-card-del-btn';
        delBtn.title = 'Remove this colour';
        delBtn.textContent = 'x';
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          chip.remove();
        });

        chip.addEventListener('click', () => {
          bcOpenItemEditor({
            mode: 'swatch',
            color: chip.dataset.color,
            allowBlink,
            onSave: (newColor) => syncChip(newColor),
            onDelete: () => chip.remove()
          });
        });

        chip.appendChild(delBtn);
        chip.appendChild(preview);
        chip.appendChild(label);
        return chip;
      }

      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.textContent = '+ Add colour';
      addBtn.className = 'bc-swatch-add-chip';
      addBtn.addEventListener('click', () => {
        bcOpenItemEditor({
          mode: 'swatch',
          title: 'Add Colour Swatch',
          color: '#ffffff',
          allowBlink,
          onSave: (newColor) => {
            container.insertBefore(makeChip(newColor), addBtn);
            _bcEnableDragReorder(container, '.bc-swatch-chip');
          }
        });
      });

      colors.forEach(c => container.appendChild(makeChip(c)));
      container.appendChild(addBtn);
      _bcEnableDragReorder(container, '.bc-swatch-chip');
    }

    function _bcGetPalette() {
      const cards = document.querySelectorAll('#bc-node-palette-grid .bc-palette-card');
      if (cards.length) {
        return Array.from(cards).map(card => [
          (card.dataset.bg || '#ffffff').trim() || '#ffffff',
          (card.dataset.color || '#111111').trim() || '#111111',
          (card.dataset.border || '#111111').trim() || '#111111',
          (card.dataset.name || '').trim()
        ]);
      }
      const rows = document.querySelectorAll('#bc-node-palette-grid .bc-palette-row');
      return Array.from(rows).map(row => {
        const nameInput = row.querySelector('.bc-palette-name');
        const colorInputs = row.querySelectorAll('.bc-palette-color-input');
        if (colorInputs.length >= 3) {
          return [
            colorInputs[0].value.trim() || '#ffffff',
            colorInputs[1].value.trim() || '#111111',
            colorInputs[2].value.trim() || '#111111',
            nameInput ? nameInput.value.trim() : ''
          ];
        }
        const pickers = row.querySelectorAll('input[type="color"]');
        return [
          pickers[0] ? pickers[0].value : '#ffffff',
          pickers[1] ? pickers[1].value : '#111111',
          pickers[2] ? pickers[2].value : '#111111',
          nameInput ? nameInput.value.trim() : ''
        ];
      });
    }

    function _bcGetSwatchList(containerId) {
      const chips = document.querySelectorAll('#' + containerId + ' .bc-swatch-chip');
      if (chips.length) {
        return Array.from(chips).map(chip => (chip.dataset.color || '').trim()).filter(Boolean);
      }
      const rows = document.querySelectorAll('#' + containerId + ' .bc-swatch-row');
      return Array.from(rows).map(row => {
        const input = row.querySelector('input[type="text"]');
        return input ? input.value.trim() : '';
      }).filter(Boolean);
    }

    async function boardCustomiseSave(options) {
      const opts = options || {};
      const silent = !!opts.silent;
      const keepOpen = !!opts.keepOpen;
      const getNum = (id, fallback) => { const el = document.getElementById(id); return el ? (parseInt(el.value, 10) || fallback) : fallback; };
      const getVal = (id, fallback) => { const el = document.getElementById(id); return el ? ((typeof el.value === 'string' ? el.value.trim() : el.value) || fallback) : fallback; };
      const existing = (window.BOARD_CONFIG && Object.keys(window.BOARD_CONFIG).length)
        ? window.BOARD_CONFIG
        : ((typeof BOARD_CONFIG !== 'undefined' && BOARD_CONFIG) ? BOARD_CONFIG : {});
      const boardLayout = _bcResolveBoardLayoutSettings({
        boardLayoutPreset: getVal('bc-board-layout-preset', 'flex'),
        boardCustomOrientation: getVal('bc-board-custom-orientation', 'landscape'),
        boardCustomWidthPx: getNum('bc-board-custom-width', 1600),
        boardCustomHeightPx: getNum('bc-board-custom-height', 1000)
      });
      const boardDefaultBackgroundColor = getVal('bc-board-bg-color', '#ffffff');
      const boardBackgroundPresets = conExtractBoardBgPresetsFromConfig({
        boardDefaultBackgroundColor,
        boardBackgroundPresets: _bcGetSwatchList('bc-board-bg-preset-list')
      });

      const bc = {
        nodePalette: _bcGetPalette(),
        noteSwatch: _bcGetSwatchList('bc-note-bg-list'),
        noteTextSwatch: _bcGetSwatchList('bc-note-text-list'),
        noteHighlightSwatch: _bcGetSwatchList('bc-note-hl-list').map(c => c === 'blink' ? '__blink__' : c),
        nodeBorderSwatch: _bcGetSwatchList('bc-node-border-list'),
        noteBorderSwatch: _bcGetSwatchList('bc-note-border-list'),
        nodeDefaultFontSize: (() => {
          const unit = document.getElementById('bc-node-font-size-unit')?.value || 'px';
          const raw = parseFloat(document.getElementById('bc-node-font-size')?.value) || 16;
          return unit === 'pt' ? conFontUnitToPx(raw, 'pt') : raw;
        })(),
        nodeDefaultFontSizeUnit: document.getElementById('bc-node-font-size-unit')?.value || 'px',
        noteDefaultFontSizeFree: (() => {
          const unit = document.getElementById('bc-note-font-free-unit')?.value || 'px';
          const raw = parseFloat(document.getElementById('bc-note-font-free')?.value) || 26;
          return unit === 'pt' ? conFontUnitToPx(raw, 'pt') : raw;
        })(),
        noteDefaultFontSizeFreeUnit: document.getElementById('bc-note-font-free-unit')?.value || 'px',
        noteDefaultFontSizeLinked: (() => {
          const unit = document.getElementById('bc-note-font-linked-unit')?.value || 'px';
          const raw = parseFloat(document.getElementById('bc-note-font-linked')?.value) || 14;
          return unit === 'pt' ? conFontUnitToPx(raw, 'pt') : raw;
        })(),
        noteDefaultFontSizeLinkedUnit: document.getElementById('bc-note-font-linked-unit')?.value || 'px',
        nodeDefaultFontFamily: getVal('bc-node-font-family', ''),
        noteDefaultFontFamily: getVal('bc-note-font-family', ''),
        nodeDefaultCasing: getVal('bc-node-casing', 'none'),
        noteDefaultCasing: getVal('bc-note-casing', 'none'),
        nodeDefaultBorderWidth: (() => {
          const unit = document.getElementById('bc-node-border-width-unit')?.value || 'px';
          const raw = parseFloat(document.getElementById('bc-node-border-width')?.value);
          const val = Number.isFinite(raw) ? raw : 2;
          return conThicknessUnitToPx(val, unit);
        })(),
        nodeDefaultBorderWidthUnit: document.getElementById('bc-node-border-width-unit')?.value || 'px',
        nodeDefaultBorderStyle: getVal('bc-node-border-style', 'solid'),
        nodeDefaultBorderColor: getVal('bc-node-border-color', '#111111'),
        nodeDefaultBg: getVal('bc-node-default-bg', '#ffffff'),
        nodeDefaultColor: getVal('bc-node-default-color', '#111111'),
        noteDefaultBg: getVal('bc-note-default-bg', '#fef9c3'),
        noteDefaultColor: getVal('bc-note-default-color', '#1e1e1e'),
        noteDefaultBorderWidth: (() => {
          const unit = document.getElementById('bc-note-border-width-unit')?.value || 'px';
          const raw = parseFloat(document.getElementById('bc-note-border-width')?.value);
          const val = Number.isFinite(raw) ? raw : 1;
          return conThicknessUnitToPx(val, unit);
        })(),
        noteDefaultBorderWidthUnit: document.getElementById('bc-note-border-width-unit')?.value || 'px',
        noteDefaultBorderStyle: getVal('bc-note-border-style', 'dotted'),
        noteDefaultBorderColor: getVal('bc-note-border-color', '#cdc9c9'),
        entityNumberFormat: getVal('bc-entity-num-format', 'arabic'),
        entityNumberSize: parseInt(document.getElementById('bc-entity-num-size')?.value, 10) || 22,
        entityNumberBg: getVal('bc-entity-num-bg', '#fef08a'),
        entityNumberColor: getVal('bc-entity-num-color', '#111111'),
        entityNumberBorder: getVal('bc-entity-num-border', '#333333'),
        entityNumberBorderWidth: parseInt(document.getElementById('bc-entity-num-border-width')?.value, 10) || 2,
        menuVisibility: (typeof window.boardMenuCustomiseCollect === 'function')
          ? window.boardMenuCustomiseCollect()
          : (existing.menuVisibility || { noteMini: [], nodeMini: [], nodeCtx: [] }),
        penDefaultColor: getVal('bc-pen-color', '#e53935'),
        penDefaultThickness: (() => {
          const unit = document.getElementById('bc-pen-thickness-unit')?.value || 'px';
          const slider = document.getElementById('bc-pen-thickness');
          if (slider && slider.dataset.rawPx) return parseFloat(slider.dataset.rawPx) || 4;
          return conThicknessUnitToPx(parseFloat(slider?.value) || 4, unit);
        })(),
        penDefaultThicknessUnit: document.getElementById('bc-pen-thickness-unit')?.value || 'px',
        laserColor: getVal('bc-laser-color', '#ff2200'),
        aiSystemPrompt: String(document.getElementById('bc-ai-system-prompt')?.value || '').trim(),
        aiWarmUpOnLaunch: !!(document.getElementById('bc-ai-warmup-on-launch')?.checked),
        linkDefaultStrokeThickness: (() => {
          const unit = document.getElementById('bc-link-stroke-thickness-unit')?.value || 'px';
          const el = document.getElementById('bc-link-stroke-thickness');
          const raw = parseFloat(el ? el.value : 2) || 2;
          return Math.max(0.5, Math.min(30, conThicknessUnitToPx(raw, unit)));
        })(),
        linkDefaultStrokeThicknessUnit: document.getElementById('bc-link-stroke-thickness-unit')?.value || 'px',
        linkDefaultStrokeType: getVal('bc-link-stroke-type', 'solid'),
        linkDefaultRouting: getVal('bc-link-routing', 'straight'),
        linkDefaultDirection: getVal('bc-link-direction', 'none'),
        linkDefaultTerminator: getVal('bc-link-terminator', 'arrow'),
        linkDefaultColor: (() => { const el = document.getElementById('bc-link-color'); return el && /^#[0-9a-fA-F]{6}$/i.test(el.value) ? el.value : '#333333'; })(),
        linkDefaultOpacity: (() => { const el = document.getElementById('bc-link-opacity'); return el ? Math.max(0.1, Math.min(1, (parseInt(el.value, 10) || 100) / 100)) : 1; })(),
        linkDefaultAnimated: (() => { const el = document.getElementById('bc-link-animated'); return !!(el && el.checked); })(),
        linkDefaultLabelBg: (() => { const el = document.getElementById('bc-link-label-bg'); return !!(el && el.checked); })(),
        linkDefaultLabelSize: (() => {
          const unit = document.getElementById('bc-link-label-size-unit')?.value || 'px';
          const raw = parseFloat(document.getElementById('bc-link-label-size')?.value) || 16;
          return unit === 'pt' ? conFontUnitToPx(raw, 'pt') : raw;
        })(),
        linkDefaultLabelSizeUnit: document.getElementById('bc-link-label-size-unit')?.value || 'px',
        pdfInsertWidth: getNum('bc-media-pdf-width', 0),
        imageInsertWidth: getNum('bc-media-image-width', 260),
        videoInsertWidth: getNum('bc-media-video-width', 260),
        soundInsertWidth: getNum('bc-media-sound-width', 320),
        boardDefaultBackgroundColor,
        boardLayoutPreset: boardLayout.preset,
        boardCustomOrientation: boardLayout.customOrientation,
        boardCustomWidthPx: boardLayout.customWidth,
        boardCustomHeightPx: boardLayout.customHeight,
        boardBackgroundPresets,
        boardBgPresets: boardBackgroundPresets.slice(),
        constellationPresets: (typeof window.conGetPresetEditorDraft === 'function' && window.conGetPresetEditorDraft().length)
          ? window.conGetPresetEditorDraft().filter(p => !!p.key)
          : (Array.isArray(existing.constellationPresets) ? existing.constellationPresets : []),
        notePresets: (typeof window.noteGetPresetEditorDraft === 'function' && window.noteGetPresetEditorDraft().length)
          ? window.noteGetPresetEditorDraft().filter(p => !!p.key)
          : (Array.isArray(existing.notePresets) ? existing.notePresets : []),
        penPresets: _bcGetPenPresets(),
        shortcuts: _bcGetCustomShortcutsMap(),
        soundEffects: _bcGetSoundSettings(),
        quickActions: _bcGetQuickActionsList(),
        autosaveDebounceSec: (() => {
          const autosaveIntervalVal = (document.getElementById('bc-autosave-interval')?.value || '45').trim();
          if (autosaveIntervalVal === 'custom') {
            const customMin = parseFloat(document.getElementById('bc-autosave-custom-minutes')?.value || '10');
            return Math.max(5, Math.round((Number.isFinite(customMin) ? customMin : 10) * 60));
          }
          return getNum('bc-autosave-interval', 45);
        })(),
        fontUnit: document.getElementById('bc-font-unit-select')?.value || window.conFontUnit || 'pt',
        thicknessUnit: document.getElementById('bc-thickness-unit-select')?.value || window.conThicknessUnit || 'mm',
        animation: {
          color: (() => { const el = document.getElementById('bc-anim-color'); return el && /^#[0-9a-fA-F]{6}$/i.test(el.value) ? el.value : '#ef4444'; })(),
          defaultEffect: getVal('bc-anim-default', 'pulse'),
          durationSec: Math.max(0.6, Math.min(5.0, parseFloat(document.getElementById('bc-anim-duration')?.value || '2.4') || 2.4)),
          intensity: Math.max(0.4, Math.min(1.6, parseFloat(document.getElementById('bc-anim-intensity')?.value || '1.0') || 1.0)),
          paused: !!document.getElementById('bc-anim-paused')?.checked,
          revealEffect: getVal('bc-anim-reveal-effect', 'blink'),
          revealDurationSec: Math.max(0.5, Math.min(15, parseFloat(document.getElementById('bc-anim-reveal-sec')?.value || '3.0') || 3.0)),
          doubleClickDurationSec: Math.max(0.5, Math.min(15, parseFloat(document.getElementById('bc-anim-dblclick-sec')?.value || '3.0') || 3.0)),
          perType: (() => {
            const out = {};
            const parseOptDur = (id) => {
              const raw = (document.getElementById(id)?.value || '').trim();
              if (!raw) return '';
              const n = parseFloat(raw);
              return Number.isFinite(n) ? Math.max(0.5, Math.min(15, n)) : '';
            };
            ['node', 'note', 'group', 'media'].forEach(type => {
              out[type] = {
                defaultEffect: getVal('bc-anim-type-' + type + '-default', ''),
                attentionDurationSec: parseOptDur('bc-anim-type-' + type + '-attention-dur'),
                revealEffect: getVal('bc-anim-type-' + type + '-reveal', ''),
                revealDurationSec: parseOptDur('bc-anim-type-' + type + '-reveal-dur')
              };
            });
            return out;
          })(),
          activeEffect: {
            scope: getVal('bc-active-scope', 'mirror'),
            style: getVal('bc-active-style', 'solid'),
            color: (() => { const el = document.getElementById('bc-active-color'); return el && /^#[0-9a-fA-F]{6}$/i.test(el.value) ? el.value : '#ff9800'; })(),
            width: Math.max(2, Math.min(8, parseInt(document.getElementById('bc-active-width')?.value || '4', 10) || 4)),
            glow: Math.max(0, Math.min(1.6, parseFloat(document.getElementById('bc-active-glow')?.value || '1.0') || 0))
          }
        }
      };

      window.BOARD_CONFIG = bc;
      if (window.Board && window.Board.ai && typeof window.Board.ai.setSystemPrompt === 'function') {
        window.Board.ai.setSystemPrompt(bc.aiSystemPrompt || '');
      }
      _boardCustomiseApply(bc);
      if (typeof BoardAudioService !== 'undefined') BoardAudioService.init(bc.soundEffects);

      let saveOk = true;
      if (window.Desktop && typeof Desktop.saveJson === 'function') {
        try {
          await Desktop.saveJson('user', 'board-config.json', bc);
          if (!silent) mdbToast(' Customise settings saved to board-config.json');
        } catch (err) {
          saveOk = false;
          if (!silent) mdbToast(' Could not save: ' + (err && err.message ? err.message : String(err)));
        }
      } else if (!silent) {
        const blob = new Blob([JSON.stringify(bc, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = 'board-config.json'; a.click();
        URL.revokeObjectURL(url);
        mdbToast(' board-config.json downloaded — replace the file in user/');
      }
      if (!keepOpen) boardCustomiseClose();
      return saveOk;
    }

    function _boardCustomiseApply(bc) {
      if (!bc) return;

      if (bc.animation && typeof window.conApplyBoardAnimationConfig === 'function') {
        window.conApplyBoardAnimationConfig(bc.animation);
        if (window._conMirrorSend) {
          window._conMirrorSend({ type: 'board-anim-config', animation: bc.animation });
        }
      }

      if (typeof window.boardMenuCustomiseApply === 'function') {
        window.boardMenuCustomiseApply(bc.menuVisibility);
      }

      if (bc.fontUnit && typeof window.conSwitchFontUnit === 'function') {
        window.conSwitchFontUnit(bc.fontUnit);
      }
      if (bc.thicknessUnit && typeof window.conSwitchThicknessUnit === 'function') {
        window.conSwitchThicknessUnit(bc.thicknessUnit);
      }

      // 1. Node colour palette
      if (Array.isArray(bc.nodePalette) && bc.nodePalette.length > 0) {
        const pal = window.CON_PALETTES;
        if (pal) {
          // Replace palette entries in-place (resize array to match saved)
          pal.length = 0;
          bc.nodePalette.forEach(entry => {
            if (Array.isArray(entry) && entry.length >= 3) {
              // Store [bg, text, border, name]
              pal.push([String(entry[0]), String(entry[1]), String(entry[2]), String(entry[3] || '')]);
            }
          });
          if (typeof window.conInitSwatches === 'function') window.conInitSwatches();
        }
      }

      // 2. Default node font size
      if (bc.nodeDefaultFontSize && typeof window.conSetDefaultWordFontSize === 'function') {
        window.conSetDefaultWordFontSize(bc.nodeDefaultFontSize);
      }

      // 2b. Default font families & casing
      document.documentElement.style.setProperty('--bc-node-font-family', bc.nodeDefaultFontFamily || '');
      document.documentElement.style.setProperty('--bc-note-font-family', bc.noteDefaultFontFamily || '');
      window._bcNodeFontFamily = bc.nodeDefaultFontFamily || '';
      window._bcNoteFontFamily = bc.noteDefaultFontFamily || '';
      window._bcNodeDefaultCasing = bc.nodeDefaultCasing || 'none';
      window._bcNoteDefaultCasing = bc.noteDefaultCasing || 'none';
      if (window.conNodes && Array.isArray(window.conNodes)) {
        window.conNodes.forEach(node => {
          if (!node.fmt || !node.fmt.casing || node.fmt.casing === 'none') {
            if (typeof conRenderNodeLabel === 'function') conRenderNodeLabel(node);
          }
        });
        if (typeof conRedrawEdges === 'function') conRedrawEdges();
      }
      if (window.conNotes && Array.isArray(window.conNotes)) {
        window.conNotes.forEach(note => {
          if (!note.casing || note.casing === 'none') {
            if (note._applyStyle) note._applyStyle();
          }
        });
      }

      // 3. Default node style (CSS variables, affect all un-styled nodes)
      if (bc.nodeDefaultBg) {
        document.documentElement.style.setProperty('--bc-node-bg', bc.nodeDefaultBg);
      }
      if (bc.nodeDefaultColor) {
        document.documentElement.style.setProperty('--bc-node-color', bc.nodeDefaultColor);
      }
      if (bc.nodeDefaultBorderWidth !== undefined) {
        document.documentElement.style.setProperty('--bc-node-border-width', bc.nodeDefaultBorderWidth + 'px');
      }
      if (bc.nodeDefaultBorderStyle) {
        document.documentElement.style.setProperty('--bc-node-border-style', bc.nodeDefaultBorderStyle);
      }
      if (bc.nodeDefaultBorderColor) {
        document.documentElement.style.setProperty('--bc-node-border-color', bc.nodeDefaultBorderColor);
      }
      if (typeof window._conMirrorSend === 'function') {
        window._conMirrorSend({
          type: 'node-default-style',
          bg: bc.nodeDefaultBg || '#ffffff',
          color: bc.nodeDefaultColor || '#111111',
          fontFamily: bc.nodeDefaultFontFamily || '',
          borderWidth: bc.nodeDefaultBorderWidth,
          borderStyle: bc.nodeDefaultBorderStyle || 'solid',
          borderColor: bc.nodeDefaultBorderColor || '#111111'
        });
      }
      if (bc.entityNumberFormat) window._bcEntityNumberFormat = bc.entityNumberFormat;
      if (bc.entityNumberSize !== undefined) {
        window._bcEntityNumberSize = bc.entityNumberSize;
        document.documentElement.style.setProperty('--con-node-num-size', bc.entityNumberSize + 'px');
        document.documentElement.style.setProperty('--con-node-num-font-size', Math.round(bc.entityNumberSize * 0.5) + 'px');
        document.documentElement.style.setProperty('--con-node-num-radius', Math.round(bc.entityNumberSize / 2) + 'px');
      }
      if (bc.entityNumberBg) {
        window._bcEntityNumberBg = bc.entityNumberBg;
        document.documentElement.style.setProperty('--con-node-num-bg', bc.entityNumberBg);
      }
      if (bc.entityNumberColor) {
        window._bcEntityNumberColor = bc.entityNumberColor;
        document.documentElement.style.setProperty('--con-node-num-color', bc.entityNumberColor);
      }
      if (bc.entityNumberBorder) {
        window._bcEntityNumberBorder = bc.entityNumberBorder;
        document.documentElement.style.setProperty('--con-node-num-border', bc.entityNumberBorder);
      }
      if (bc.entityNumberBorderWidth !== undefined) {
        window._bcEntityNumberBorderWidth = bc.entityNumberBorderWidth;
        document.documentElement.style.setProperty('--con-node-num-border-width', bc.entityNumberBorderWidth + 'px');
      }
      if (typeof window._conMirrorSend === 'function') {
        window._conMirrorSend({
          type: 'entity-number-style',
          size: bc.entityNumberSize,
          bg: bc.entityNumberBg,
          color: bc.entityNumberColor,
          border: bc.entityNumberBorder,
          borderWidth: bc.entityNumberBorderWidth
        });
      }

      // 4. Note background swatches
      if (Array.isArray(bc.noteSwatch) && bc.noteSwatch.length > 0 && window.WN_BGS) {
        window.WN_BGS.splice(0, window.WN_BGS.length, ...bc.noteSwatch);
      }

      // 5. Note text-colour swatches (rebuild context-menu dots + note style popup)
      if (Array.isArray(bc.noteTextSwatch) && bc.noteTextSwatch.length > 0) {
        if (window.WN_COLORS) window.WN_COLORS.splice(0, window.WN_COLORS.length, ...bc.noteTextSwatch);
        const container = document.querySelector('.note-ctx-swatches');
        if (container) {
          container.innerHTML = '';
          bc.noteTextSwatch.forEach(c => {
            const span = document.createElement('span');
            span.className = 'note-ctx-swatch';
            span.style.background = c;
            if (c === '#ffffff' || /^rgba?\(255,\s*255,\s*255/.test(c)) span.style.borderColor = '#555';
            span.title = c;
            span.onclick = () => { if (typeof noteCtxSetColor === 'function') noteCtxSetColor(c); };
            container.appendChild(span);
          });
        }
      }

      // 6. Note highlight swatches
      if (Array.isArray(bc.noteHighlightSwatch) && bc.noteHighlightSwatch.length > 0 && window.WN_HIGHLIGHT_COLORS) {
        window.WN_HIGHLIGHT_COLORS.splice(0, window.WN_HIGHLIGHT_COLORS.length, ...bc.noteHighlightSwatch);
      }

      // 6b. Node border colour swatches
      if (Array.isArray(bc.nodeBorderSwatch) && bc.nodeBorderSwatch.length > 0) {
        if (!window.CON_BORDER_SWATCHES) window.CON_BORDER_SWATCHES = [];
        window.CON_BORDER_SWATCHES.splice(0, window.CON_BORDER_SWATCHES.length, ...bc.nodeBorderSwatch);
        if (typeof window.conInitBorderSwatches === 'function') window.conInitBorderSwatches();
      }

      // 6c. Note border colour swatches
      if (Array.isArray(bc.noteBorderSwatch) && bc.noteBorderSwatch.length > 0) {
        if (!window.WN_BORDER_SWATCHES) window.WN_BORDER_SWATCHES = [];
        window.WN_BORDER_SWATCHES.splice(0, window.WN_BORDER_SWATCHES.length, ...bc.noteBorderSwatch);
      }

      // 7. Drawing pen defaults
      if (bc.penDefaultColor && typeof window.conDrawSetColor === 'function') {
        window.conDrawSetColor(bc.penDefaultColor);
      }
      if (bc.penDefaultThickness !== undefined && typeof window.conDrawSetThickness === 'function') {
        window.conDrawSetThickness(bc.penDefaultThickness);
      }

      // 7b. Pen presets
      window._bcPenPresets = Array.isArray(bc.penPresets) && bc.penPresets.length
        ? bc.penPresets
        : _BC_PEN_PRESET_DEFAULTS.slice();
      if (typeof window.conDrawInitPenPresets === 'function') window.conDrawInitPenPresets();

      // Default link stroke thickness & style customization
      if (bc.linkDefaultStrokeThickness !== undefined) {
        window._conDefaultLinkThickness = Math.max(1, Math.min(20, Number(bc.linkDefaultStrokeThickness) || 2));
      }
      if (bc.linkDefaultStrokeType !== undefined) {
        window._conDefaultLinkStrokeType = bc.linkDefaultStrokeType || 'solid';
      }
      if (bc.linkDefaultRouting !== undefined) {
        window._conDefaultLinkRouting = bc.linkDefaultRouting || 'straight';
      }
      if (bc.linkDefaultDirection !== undefined) {
        window._conDefaultLinkDirection = bc.linkDefaultDirection || 'none';
      }
      if (bc.linkDefaultTerminator !== undefined) {
        window._conDefaultLinkTerminator = bc.linkDefaultTerminator || 'arrow';
      }
      if (bc.linkDefaultColor !== undefined) {
        window._conDefaultLinkColor = bc.linkDefaultColor || '#333333';
      }
      if (bc.linkDefaultOpacity !== undefined) {
        window._conDefaultLinkOpacity = Math.max(0.1, Math.min(1, Number(bc.linkDefaultOpacity) || 1));
      }
      if (bc.linkDefaultAnimated !== undefined) {
        window._conDefaultLinkAnimated = !!bc.linkDefaultAnimated;
      }
      if (bc.linkDefaultLabelBg !== undefined) {
        window._conDefaultLinkLabelBg = !!bc.linkDefaultLabelBg;
      }
      if (bc.linkDefaultLabelSize !== undefined) {
        window._conDefaultLinkLabelSize = Math.max(8, Math.min(36, Number(bc.linkDefaultLabelSize) || 16));
      }

      // 8. Laser pointer colour
      if (bc.laserColor) {
        const hex = bc.laserColor.replace('#', '');
        const r = parseInt(hex.slice(0, 2), 16), g = parseInt(hex.slice(2, 4), 16), b = parseInt(hex.slice(4, 6), 16);
        document.documentElement.style.setProperty('--laser-color', bc.laserColor);
        document.documentElement.style.setProperty('--laser-glow', `rgba(${r},${g},${b},0.55)`);
        document.documentElement.style.setProperty('--laser-glow2', `rgba(${r},${g},${b},0.2)`);
      }

      // 9. Media insert sizes (read at insert time via window globals)
      if (bc.pdfInsertWidth !== undefined) window._bcPdfInsertWidth = bc.pdfInsertWidth;
      if (bc.imageInsertWidth !== undefined) window._bcImageInsertWidth = bc.imageInsertWidth;
      if (bc.videoInsertWidth !== undefined) window._bcVideoInsertWidth = bc.videoInsertWidth;
      if (bc.soundInsertWidth !== undefined) window._bcSoundInsertWidth = bc.soundInsertWidth;

      // 9b. Default board background colour
      window._bcBoardDefaultBgColor = conNormalizeColorHex(bc.boardDefaultBackgroundColor) || '';
      window._bcBoardBgPresets = conExtractBoardBgPresetsFromConfig(bc);
      conRenderBoardBgPresetsInContextMenu();
      if (!_conBoardBgColor && window._bcBoardDefaultBgColor) {
        window.conSetBoardBackgroundColor(window._bcBoardDefaultBgColor, { silent: true, skipBroadcast: true });
      } else {
        conApplyBoardBgColor();
      }

      // 9c. Default board layout
      const boardLayout = _bcResolveBoardLayoutSettings(bc);
      window._bcBoardLayoutConfig = boardLayout;
      _bcApplyBoardLayout(boardLayout);
      conRenderBoardLayoutOptionsInContextMenu();

      // 9. Note & Node default style globals (read at creation time)
      if (bc.noteDefaultFontSizeFree !== undefined) window._bcNoteFontSizeFree = bc.noteDefaultFontSizeFree;
      if (bc.noteDefaultFontSizeLinked !== undefined) window._bcNoteFontSizeLinked = bc.noteDefaultFontSizeLinked;
      window._bcNoteDefaultBg = bc.noteDefaultBg || '#fef9c3';
      window._bcNoteDefaultColor = bc.noteDefaultColor || '#1e1e1e';
      window._bcNoteDefaultBorderWidth = bc.noteDefaultBorderWidth !== undefined ? bc.noteDefaultBorderWidth : 1;
      window._bcNoteDefaultBorderStyle = bc.noteDefaultBorderStyle || 'dotted';
      window._bcNoteDefaultBorderColor = bc.noteDefaultBorderColor || '#cdc9c9';
      window._bcNodeDefaultBg = bc.nodeDefaultBg || '#ffffff';
      window._bcNodeDefaultColor = bc.nodeDefaultColor || '#111111';
      window.conGetDefaultNoteStyle = function (isLinked) {
        const fs = isLinked
          ? (Number(window._bcNoteFontSizeLinked) || 14)
          : (Number(window._bcNoteFontSizeFree) || 26);
        return {
          bg: window._bcNoteDefaultBg || '#fef9c3',
          color: window._bcNoteDefaultColor || '#1e1e1e',
          fontSize: fs,
          borderWidth: window._bcNoteDefaultBorderWidth !== undefined ? window._bcNoteDefaultBorderWidth : 1,
          borderStyle: window._bcNoteDefaultBorderStyle || 'dotted',
          borderColor: window._bcNoteDefaultBorderColor || '#cdc9c9',
          edgeColor: '#e2c96e'
        };
      };
      window.conGetDefaultNodeStyle = function () {
        return {
          bg: window._bcNodeDefaultBg || '#ffffff',
          color: window._bcNodeDefaultColor || '#111111',
          fontSize: Number(bc.nodeDefaultFontSize) || 16,
          borderWidth: bc.nodeDefaultBorderWidth !== undefined ? bc.nodeDefaultBorderWidth : 2,
          borderStyle: bc.nodeDefaultBorderStyle || 'solid',
          borderColor: bc.nodeDefaultBorderColor || '#111111'
        };
      };

      // 10. Shortcuts & Quick Actions
      if (bc.shortcuts && typeof bc.shortcuts === 'object') {
        saveBoardCustomShortcutsMap(bc.shortcuts);
      }
      if (Array.isArray(bc.quickActions)) {
        saveBoardQuickActionsList(bc.quickActions, { skipPersist: true });
      }
      renderQuickActionsToolbar();

      // 11. Session Autosave
      if (bc.autosaveDebounceSec !== undefined && _boardIsDirty) {
        _boardScheduleSave('constellation');
      }
    }

    window._bcPopulatePerTypeAnimSelects = function (perTypeCfg) {
      const cfg = (perTypeCfg && typeof perTypeCfg === 'object') ? perTypeCfg : {};
      const t = (typeof i18n !== 'undefined' && typeof i18n.t === 'function') ? i18n.t.bind(i18n) : (k, fb) => fb || k;
      const anims = Array.isArray(window.CON_ANIMATIONS) ? window.CON_ANIMATIONS : [];
      const globalLabel = t('bcAnimUseGlobal', 'Use Global Default');
      const noneLabel = t('conAnimNone', 'No Animation');

      ['node', 'note', 'group', 'media'].forEach(type => {
        const typeCfg = (cfg[type] && typeof cfg[type] === 'object') ? cfg[type] : {};
        const defSel = document.getElementById('bc-anim-type-' + type + '-default');
        if (defSel) {
          defSel.innerHTML = '';
          const gOpt = document.createElement('option');
          gOpt.value = '';
          gOpt.textContent = globalLabel;
          defSel.appendChild(gOpt);
          anims.forEach(a => {
            const opt = document.createElement('option');
            opt.value = a.key;
            const tr = t(a.i18nKey);
            opt.textContent = (tr && tr !== a.i18nKey) ? tr : a.label;
            defSel.appendChild(opt);
          });
          defSel.value = typeCfg.defaultEffect ? String(typeCfg.defaultEffect) : '';
          if (!defSel.dataset.bcBound) {
            defSel.dataset.bcBound = '1';
            defSel.addEventListener('change', () => {
              window._bcAnimPreviewKey = null;
              window.bcUpdateAnimPreview();
            });
          }
        }

        const revSel = document.getElementById('bc-anim-type-' + type + '-reveal');
        if (revSel) {
          revSel.innerHTML = '';
          const gOpt = document.createElement('option');
          gOpt.value = '';
          gOpt.textContent = globalLabel;
          revSel.appendChild(gOpt);
          const nOpt = document.createElement('option');
          nOpt.value = 'none';
          nOpt.textContent = noneLabel;
          revSel.appendChild(nOpt);
          anims.forEach(a => {
            const opt = document.createElement('option');
            opt.value = a.key;
            const tr = t(a.i18nKey);
            opt.textContent = (tr && tr !== a.i18nKey) ? tr : a.label;
            revSel.appendChild(opt);
          });
          revSel.value = (typeCfg.revealEffect !== undefined && typeCfg.revealEffect !== null) ? String(typeCfg.revealEffect) : '';
        }

        const attDurInp = document.getElementById('bc-anim-type-' + type + '-attention-dur');
        if (attDurInp) {
          attDurInp.value = (typeCfg.attentionDurationSec !== undefined && typeCfg.attentionDurationSec !== null && typeCfg.attentionDurationSec !== '')
            ? String(typeCfg.attentionDurationSec)
            : '';
        }

        const revDurInp = document.getElementById('bc-anim-type-' + type + '-reveal-dur');
        if (revDurInp) {
          revDurInp.value = (typeCfg.revealDurationSec !== undefined && typeCfg.revealDurationSec !== null && typeCfg.revealDurationSec !== '')
            ? String(typeCfg.revealDurationSec)
            : '';
        }
      });
    };

    window._bcAnimPreviewKey = null;
    window._bcBuildAnimPreviewChips = function () {
      const wrap = document.getElementById('bc-anim-preview-chips');
      if (!wrap || !Array.isArray(window.CON_ANIMATIONS)) return;
      const t = (typeof i18n !== 'undefined' && typeof i18n.t === 'function') ? i18n.t.bind(i18n) : (k, fb) => fb || k;
      const cur = window._bcAnimPreviewKey || document.getElementById('bc-anim-default')?.value || 'pulse';
      wrap.innerHTML = '';
      window.CON_ANIMATIONS.forEach(a => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'bc-anim-chip' + (a.key === cur ? ' active' : '');
        const translated = t(a.i18nKey);
        btn.textContent = (translated && translated !== a.i18nKey) ? translated : a.label;
        btn.onclick = () => {
          window._bcAnimPreviewKey = a.key;
          wrap.querySelectorAll('.bc-anim-chip').forEach(c => c.classList.remove('active'));
          btn.classList.add('active');
          window.bcUpdateAnimPreview();
        };
        wrap.appendChild(btn);
      });
    };

    window.bcUpdateAnimPreview = function () {
      const stage = document.getElementById('bc-anim-preview-stage');
      if (!stage) return;
      const color = document.getElementById('bc-anim-color')?.value || '#ef4444';
      const dur = parseFloat(document.getElementById('bc-anim-duration')?.value || '2.4') || 2.4;
      const intensity = parseFloat(document.getElementById('bc-anim-intensity')?.value || '1.0') || 1.0;
      const paused = !!document.getElementById('bc-anim-paused')?.checked;
      const globalAnimKey = document.getElementById('bc-anim-default')?.value || 'pulse';

      const m = String(color).trim().match(/^#?([0-9a-fA-F]{6})$/);
      const rgb = m ? [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16)].join(', ') : '239, 68, 68';
      stage.style.setProperty('--con-anim-color', color);
      stage.style.setProperty('--con-anim-color-rgb', rgb);
      stage.style.setProperty('--con-anim-duration', dur + 's');
      stage.style.setProperty('--con-anim-intensity', String(intensity));

      [
        ['bc-anim-preview-node', 'node'],
        ['bc-anim-preview-note', 'note'],
        ['bc-anim-preview-group', 'group'],
        ['bc-anim-preview-media', 'media']
      ].forEach(([id, type]) => {
        const el = document.getElementById(id);
        if (!el) return;
        const typeOverride = document.getElementById('bc-anim-type-' + type + '-default')?.value || '';
        const animKey = window._bcAnimPreviewKey || typeOverride || globalAnimKey;
        if (typeof window.conApplyEntityAnimClass === 'function') {
          window.conApplyEntityAnimClass(el, paused ? '' : animKey, false);
        }
      });
    };

    // Auto-apply saved customise settings on load (wait for DOM body + user bootstrap)
    (async function () {
      if (document.readyState === 'loading') {
        await new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }));
      }
      if (window.__boardUserBootstrapPromise) {
        try { await window.__boardUserBootstrapPromise; } catch (e) { }
      }
      let bc = (window.BOARD_CONFIG && Object.keys(window.BOARD_CONFIG).length)
        ? window.BOARD_CONFIG
        : ((typeof BOARD_CONFIG !== 'undefined' && BOARD_CONFIG && Object.keys(BOARD_CONFIG).length)
          ? BOARD_CONFIG
          : ((typeof CLASS_MANAGEMENT_CONFIG !== 'undefined' && CLASS_MANAGEMENT_CONFIG && CLASS_MANAGEMENT_CONFIG.boardCustomise)
            ? CLASS_MANAGEMENT_CONFIG.boardCustomise : null));
      if (!bc && window.Desktop && Desktop.isElectron() && typeof Desktop.readJson === 'function') {
        try {
          const _bcR = await Desktop.readJson('user', 'board-config.json');
          if (_bcR && _bcR.ok && _bcR.data && Object.keys(_bcR.data).length) {
            bc = _bcR.data;
            window.BOARD_CONFIG = bc;
          }
        } catch (e) { }
      }
      if (bc) {
        window.BOARD_CONFIG = bc;
        try { _boardCustomiseApply(bc); } catch (e) { console.warn('[BoardCustomise] Failed to apply saved settings:', e); }
        if (!bc.animation && typeof window.conApplyBoardAnimationConfig === 'function') {
          try { window.conApplyBoardAnimationConfig({}); } catch (e) { }
        }
      } else {
        if (typeof window.conApplyBoardAnimationConfig === 'function') {
          try { window.conApplyBoardAnimationConfig({}); } catch (e) { }
        }
        renderQuickActionsToolbar();
      }
    })();

    // ================================================================
    // END BOARD CUSTOMISE
    // ================================================================


    function openBoardShortcuts() {
      const customMap = getBoardCustomShortcutsMap();
      const rows = [];
      let currentCat = null;

      BOARD_ACTION_DEFINITIONS.forEach(def => {
        const sc = getActiveShortcutForDef(def, customMap);
        if (!sc || !sc.key) return;

        if (def.categoryName !== currentCat) {
          currentCat = def.categoryName;
          rows.push({ section: currentCat });
        }
        rows.push({
          keys: formatShortcutKeysList(sc),
          desc: def.name + ' — ' + def.desc
        });
      });

      ShortcutsModal.open({
        title: (typeof t === 'function' ? t('skmTitle') : null) || 'Keyboard Shortcuts',
        noShortcutsText: (typeof t === 'function' ? t('skmNone') : null) || 'No keyboard shortcuts configured.',
        rows: rows
      });
    }

    function showTourChoice() {
      var el = document.getElementById('tour-choice-overlay');
      if (el) {
        if (el.parentNode !== document.body) document.body.appendChild(el);
        el.classList.add('active');
      }
    }
    function closeTourChoice() {
      document.getElementById('tour-choice-overlay').classList.remove('active');
    }
    function _filterBoardTourSteps(steps) {
      if (!Array.isArray(steps)) return [];
      return steps.filter(function (s) {
        if (!s || !s.selector) return false;
        var el = null;
        try { el = document.querySelector(s.selector); } catch (e) {}
        if (!el) return false;
        if (typeof s.onShow === 'function') return true;
        var rect = el.getBoundingClientRect();
        return rect.width > 0 || rect.height > 0;
      });
    }
    function _getBoardTourSteps() {
      return _filterBoardTourSteps([
        { selector: '#app-nav-board-tabs', title: t('tutBd1Title'), text: t('tutBd1Text') },
        { selector: '#con-tb-file', title: t('tutBd2Title'), text: t('tutBd2Text') },
        { selector: '#con-tb-insert', title: t('tutBd13Title'), text: t('tutBd13Text') },
        { selector: '#con-tb-board', title: t('tutBd3Title'), text: t('tutBd3Text') },
        { selector: '#con-tb-vocab', title: t('tutBd5Title'), text: t('tutBd5Text') },
        { selector: '#con-tb-view', title: t('tutBd6Title'), text: t('tutBd6Text') },
        { selector: '#con-tb-pages', title: t('tutBd7Title'), text: t('tutBd7Text') },
        { selector: '#con-title-group', title: t('tutBd8Title'), text: t('tutBd8Text') },
        { selector: '#con-tb-mode-toggle', title: t('tutBd4Title'), text: t('tutBd4Text') },
        { selector: '#con-page-nav', title: t('tutBd9Title'), text: t('tutBd9Text') },
        { selector: '#constellation-board', title: t('tutBd10Title'), text: t('tutBd10Text') },
        { selector: '#constellation-board', title: t('tutBd11Title'), text: t('tutBd11Text') },
        { selector: '#con-draw-panel', title: t('tutBd12Title'), text: t('tutBd12Text') }
      ]);
    }
    function _getHistoryTourSteps() {
      return _filterBoardTourSteps([
        { selector: '#history-modal-dialog .history-modal-header', title: t('tutHi1Title'), text: t('tutHi1Text') },
        { selector: '#history-toolbar', title: t('tutHi2Title'), text: t('tutHi2Text') },
        { selector: '#history-view-tabs', title: t('tutHi3Title'), text: t('tutHi3Text') },
        { selector: '#history-filter-bar', title: t('tutHi4Title'), text: t('tutHi4Text') },
        { selector: '#history-search-bar', title: t('tutHi5Title'), text: t('tutHi5Text') },
        { selector: '#history-table-wrap', title: t('tutHi6Title'), text: t('tutHi6Text') }
      ]);
    }
    function startTourChoice(tourType) {
      closeTourChoice();
      if (typeof Tutorial === 'undefined' || typeof Tutorial.start !== 'function') return;
      var labels = { next: t('tutNext'), prev: t('tutPrev'), skip: t('tutSkip'), done: t('tutDone') };
      if (tourType === 'main' || tourType === 'history') {
        if (typeof window.openHistoryModal === 'function') window.openHistoryModal();
        setTimeout(function () {
          var steps = _getHistoryTourSteps();
          if (steps.length) Tutorial.start(steps, labels);
        }, 120);
      } else if (tourType === 'board') {
        navTo('constellation-section');
        setTimeout(function () {
          var steps = _getBoardTourSteps();
          if (steps.length) Tutorial.start(steps, labels);
        }, 350);
      }
    }

    function showBoardTour() {
      if (typeof Tutorial === 'undefined' || typeof Tutorial.start !== 'function') return;
      var active = '';
      document.querySelectorAll('.game').forEach(function (el) {
        if (!el.classList.contains('hidden')) active = el.id;
      });

      var labels = { next: t('tutNext'), prev: t('tutPrev'), skip: t('tutSkip'), done: t('tutDone') };

      var learningOverlay = document.getElementById('con-learning-import-overlay');
      if (learningOverlay && learningOverlay.style.display !== 'none') {
        if (typeof window.conOpenLearningToolsTour === 'function') {
          window.conOpenLearningToolsTour();
          return;
        }
      }

      var historyOverlay = document.getElementById('history-modal-overlay');
      if (historyOverlay && historyOverlay.style.display !== 'none' && historyOverlay.classList.contains('active')) {
        var histSteps = _getHistoryTourSteps();
        if (histSteps.length) Tutorial.start(histSteps, labels);
        return;
      }

      var launch = function () {
        var steps = _getBoardTourSteps();
        if (steps.length) Tutorial.start(steps, labels);
      };

      if (active !== 'constellation-section') {
        navTo('constellation-section');
        setTimeout(launch, 350);
      } else {
        launch();
      }
    }

    (function _initBoardAutoOnboarding() {
      var seenKey = 'cmt_tour_seen_board';
      function _waitForInitAndStart(attempts) {
        if (window._boardInitComplete || attempts >= 100) {
          var sec = document.getElementById('constellation-section');
          if (sec && !sec.classList.contains('hidden')) showBoardTour();
          return;
        }
        setTimeout(function () { _waitForInitAndStart(attempts + 1); }, 100);
      }
      function _tryStart() {
        try {
          if (localStorage.getItem(seenKey)) return;
          localStorage.setItem(seenKey, '1');
          Promise.resolve(window.__boardUserBootstrapPromise)
            .catch(function () {})
            .then(function () { _waitForInitAndStart(0); });
        } catch (e) {}
      }
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', _tryStart);
      } else {
        _tryStart();
      }
    })();

  Board.shortcuts = Board.shortcuts || {};
  Board.shortcuts.boardSoundPreviewAction = boardSoundPreviewAction;
  Board.shortcuts.boardSoundBrowseCustomFile = boardSoundBrowseCustomFile;
  Board.shortcuts.boardSoundToggleSelectAll = boardSoundToggleSelectAll;
  Board.shortcuts.boardSoundSelectAll = boardSoundSelectAll;
  Board.shortcuts.boardSoundToggleMasterEnable = boardSoundToggleMasterEnable;
  Board.shortcuts.boardSoundRescanFiles = boardSoundRescanFiles;
  Board.shortcuts.resetBoardSoundsToDefault = resetBoardSoundsToDefault;
  Board.shortcuts.boardFilterSoundTable = boardFilterSoundTable;
  Board.shortcuts._bcUpdateSoundRowState = _bcUpdateSoundRowState;
  Board.shortcuts._bcHandleSoundSourceChange = _bcHandleSoundSourceChange;
  Board.shortcuts.startRecordingBoardShortcut = startRecordingBoardShortcut;
  Board.shortcuts.clearBoardShortcut = clearBoardShortcut;
  Board.shortcuts.toggleBoardQuickActionPin = toggleBoardQuickActionPin;
  Board.shortcuts.boardFilterShortcutsTable = boardFilterShortcutsTable;
  Board.shortcuts.resetBoardShortcutsToDefault = resetBoardShortcutsToDefault;
  Board.shortcuts.renderBoardShortcutsTable = renderBoardShortcutsTable;
  Board.shortcuts.renderQuickActionsToolbar = renderQuickActionsToolbar;
  Board.shortcuts.getBoardCustomShortcutsMap = getBoardCustomShortcutsMap;
  Board.shortcuts.saveBoardCustomShortcutsMap = saveBoardCustomShortcutsMap;
  Board.shortcuts.getBoardQuickActionsList = getBoardQuickActionsList;
  Board.shortcuts.saveBoardQuickActionsList = saveBoardQuickActionsList;
  Board.shortcuts.resolveBoardActionDef = resolveBoardActionDef;
  Board.shortcuts.boardExecuteActionById = boardExecuteActionById;
  Board.shortcuts.conToggleLibraryPin = conToggleLibraryPin;
  Board.shortcuts.getActiveShortcutForDef = getActiveShortcutForDef;
  Board.shortcuts.boardDispatchCustomShortcut = boardDispatchCustomShortcut;
  Board.shortcuts._boardNudgeSelected = _boardNudgeSelected;
  Board.shortcuts.openBoardShortcuts = openBoardShortcuts;
  Board.shortcuts.boardCustomiseOpen = boardCustomiseOpen;
  Board.shortcuts.boardCustomiseClose = boardCustomiseClose;
  Board.shortcuts.boardCustomiseSave = boardCustomiseSave;
  Board.shortcuts.bcSyncColorInput = bcSyncColorInput;
  Board.shortcuts.bcSyncColorPicker = bcSyncColorPicker;

  // Backward compatibility exports for HTML attributes & cross-module calls
  window.boardSoundPreviewAction = global.boardSoundPreviewAction = boardSoundPreviewAction;
  window.boardSoundBrowseCustomFile = global.boardSoundBrowseCustomFile = boardSoundBrowseCustomFile;
  window.boardSoundToggleSelectAll = global.boardSoundToggleSelectAll = boardSoundToggleSelectAll;
  window.boardSoundSelectAll = global.boardSoundSelectAll = boardSoundSelectAll;
  window.boardFilterSoundTable = global.boardFilterSoundTable = boardFilterSoundTable;
  window.boardSoundToggleMasterEnable = global.boardSoundToggleMasterEnable = boardSoundToggleMasterEnable;
  window.boardSoundRescanFiles = global.boardSoundRescanFiles = boardSoundRescanFiles;
  window.resetBoardSoundsToDefault = global.resetBoardSoundsToDefault = resetBoardSoundsToDefault;
  window._bcUpdateSoundRowState = global._bcUpdateSoundRowState = _bcUpdateSoundRowState;
  window._bcHandleSoundSourceChange = global._bcHandleSoundSourceChange = _bcHandleSoundSourceChange;
  window._bcBuildSoundTable = global._bcBuildSoundTable = _bcBuildSoundTable;
  window._bcGetSoundSettings = global._bcGetSoundSettings = _bcGetSoundSettings;

  window.startRecordingBoardShortcut = global.startRecordingBoardShortcut = startRecordingBoardShortcut;
  window.clearBoardShortcut = global.clearBoardShortcut = clearBoardShortcut;
  window.toggleBoardQuickActionPin = global.toggleBoardQuickActionPin = toggleBoardQuickActionPin;
  window.boardFilterShortcutsTable = global.boardFilterShortcutsTable = boardFilterShortcutsTable;
  window.resetBoardShortcutsToDefault = global.resetBoardShortcutsToDefault = resetBoardShortcutsToDefault;
  window.renderBoardShortcutsTable = global.renderBoardShortcutsTable = renderBoardShortcutsTable;
  window.renderQuickActionsToolbar = global.renderQuickActionsToolbar = renderQuickActionsToolbar;
  window.saveBoardCustomShortcutsMap = global.saveBoardCustomShortcutsMap = saveBoardCustomShortcutsMap;
  window.saveBoardQuickActionsList = global.saveBoardQuickActionsList = saveBoardQuickActionsList;
  window.resolveBoardActionDef = global.resolveBoardActionDef = resolveBoardActionDef;
  window.boardExecuteActionById = global.boardExecuteActionById = boardExecuteActionById;
  window.conToggleLibraryPin = global.conToggleLibraryPin = conToggleLibraryPin;
  window.formatShortcutKeysList = global.formatShortcutKeysList = formatShortcutKeysList;
  window.formatShortcutKeyHtml = global.formatShortcutKeyHtml = formatShortcutKeyHtml;
  window._cancelRecording = global._cancelRecording = _cancelRecording;

  window.boardCustomiseOpen = global.boardCustomiseOpen = boardCustomiseOpen;
  window.boardCustomiseClose = global.boardCustomiseClose = boardCustomiseClose;
  window.boardCustomiseSave = global.boardCustomiseSave = boardCustomiseSave;
  window.openBoardShortcuts = global.openBoardShortcuts = openBoardShortcuts;
  window.closeTourChoice = global.closeTourChoice = closeTourChoice;
  window.startTourChoice = global.startTourChoice = startTourChoice;
  window.showBoardTour = global.showBoardTour = showBoardTour;

  window._bcSyncPickerFromText = global._bcSyncPickerFromText = _bcSyncPickerFromText;
  window.bcSyncColorInput = global.bcSyncColorInput = bcSyncColorInput;
  window.bcSyncColorPicker = global.bcSyncColorPicker = bcSyncColorPicker;
  window.boardDispatchCustomShortcut = global.boardDispatchCustomShortcut = boardDispatchCustomShortcut;
  window._boardNudgeSelected = global._boardNudgeSelected = _boardNudgeSelected;
  window.BOARD_ACTION_DEFINITIONS = global.BOARD_ACTION_DEFINITIONS = BOARD_ACTION_DEFINITIONS;
  window.getActiveShortcutForDef = global.getActiveShortcutForDef = getActiveShortcutForDef;
  window.getBoardCustomShortcutsMap = global.getBoardCustomShortcutsMap = getBoardCustomShortcutsMap;
  window.getBoardQuickActionsList = global.getBoardQuickActionsList = getBoardQuickActionsList;
  window._bcEnableDragReorder = global._bcEnableDragReorder = _bcEnableDragReorder;

})(typeof window !== "undefined" ? window : this);