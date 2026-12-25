/**
 * Class Management Tools — Board AI Studio Adapter
 * Uses shared AiStudioPopover backed by the unified SlmService host,
 * plus Board-specific node/note context resolution, sticky-note creation,
 * nav AI status marker, and BroadcastChannel note receiving.
 */
(function (global) {
  'use strict';

  var Board = global.Board = global.Board || {};
  var _popoverInstance = null;

  function _t(key, fallback) {
    if (typeof window !== 'undefined' && window.i18n && typeof window.i18n.t === 'function') {
      var val = window.i18n.t(key);
      if (val && val !== key) return val;
    }
    return fallback || key;
  }

  function _stripHtml(html) {
    if (!html) return '';
    var tmp = document.createElement('div');
    tmp.innerHTML = String(html);
    return (tmp.textContent || tmp.innerText || '').trim();
  }

  function _trimAtWordBoundary(str, maxLen) {
    var s = String(str || '').replace(/\s+/g, ' ').trim();
    if (s.length <= maxLen) return s;
    var cut = s.slice(0, maxLen);
    var lastSpace = cut.lastIndexOf(' ');
    if (lastSpace > Math.floor(maxLen * 0.6)) cut = cut.slice(0, lastSpace);
    return cut.trim() + ' [...]';
  }

  function _dismissCompetingMenus() {
    if (typeof window.conCtxClose === 'function') window.conCtxClose();
    if (typeof window.conBoardCtxClose === 'function') window.conBoardCtxClose();
    if (typeof window.wnStyleDismiss === 'function') window.wnStyleDismiss();
    if (typeof window.conGroupCtxClose === 'function') window.conGroupCtxClose();
    if (typeof window.conDrawingCtxClose === 'function') window.conDrawingCtxClose();
    if (typeof window.conShapeCtxClose === 'function') window.conShapeCtxClose();
    if (typeof window.conCloseNodeWordCard === 'function') window.conCloseNodeWordCard();
  }

  function boardAiCollectFullBoardContext(override) {
    var ov = override || {};
    var allNodes = (typeof window.conGetNodes === 'function' ? window.conGetNodes() : (window.conNodes || [])) || [];
    var allNotes = (typeof window.conGetNotes === 'function' ? window.conGetNotes() : (window.conNotes || [])) || [];
    var allGroups = (typeof window.conGetGroups === 'function' ? window.conGetGroups() : (window.conGroups || [])) || [];
    var allEdges = (typeof window.conGetEdges === 'function' ? window.conGetEdges() : (window.conEdges || [])) || [];

    var nodeLabelMap = new Map();
    allNodes.forEach(function (n) {
      if (!n) return;
      var label = (n.baseWord || (n.el && n.el.textContent) || '').replace(/\s+/g, ' ').trim();
      if (label) nodeLabelMap.set(String(n.id), label);
    });

    var MAX_CONTEXT_CHARS = 4500;
    var lines = [];
    var totalChars = 0;
    var omittedCount = 0;

    function _pushLine(line) {
      if (!line) return true;
      if (totalChars + line.length + 1 > MAX_CONTEXT_CHARS) {
        omittedCount++;
        return false;
      }
      lines.push(line);
      totalChars += line.length + 1;
      return true;
    }

    _pushLine('Board content (' + allNodes.length + ' nodes, ' + allEdges.length + ' connections, ' + allNotes.length + ' notes):');

    var groupedNodeIds = new Set();
    if (allGroups.length > 0) {
      allGroups.forEach(function (g) {
        if (!g) return;
        var memberIds = Array.isArray(g.nodeIds) ? g.nodeIds : (Array.isArray(g.nodes) ? g.nodes : []);
        var memberLabels = [];
        memberIds.forEach(function (nid) {
          var key = String(nid);
          var lbl = nodeLabelMap.get(key);
          if (lbl) {
            groupedNodeIds.add(key);
            memberLabels.push('"' + lbl + '"');
          }
        });
        if (memberLabels.length > 0) {
          var gTitle = (g.title || g.name || g.label || 'Group').replace(/\s+/g, ' ').trim();
          _pushLine('Group "' + gTitle + '": ' + memberLabels.join(', '));
        }
      });
    }

    var ungroupedLabels = [];
    allNodes.forEach(function (n) {
      if (!n) return;
      var key = String(n.id);
      if (groupedNodeIds.has(key)) return;
      var lbl = nodeLabelMap.get(key);
      if (lbl) ungroupedLabels.push('"' + lbl + '"');
    });
    if (ungroupedLabels.length > 0) {
      _pushLine((groupedNodeIds.size > 0 ? 'Other nodes: ' : 'Nodes: ') + ungroupedLabels.join(', '));
    }

    if (allEdges.length > 0) {
      var noteLabelMap = new Map();
      allNotes.forEach(function (nt, idx) {
        if (!nt) return;
        var rawTxt = (nt.text || _stripHtml(nt.html) || '').trim();
        noteLabelMap.set(String(nt.id), rawTxt ? ('Note "' + _trimAtWordBoundary(rawTxt, 32) + '"') : ('Note ' + (idx + 1)));
      });
      var edgeParts = [];
      allEdges.slice(0, 30).forEach(function (e) {
        if (!e) return;
        var lblA = nodeLabelMap.get(String(e.a)) || noteLabelMap.get(String(e.a));
        var lblB = nodeLabelMap.get(String(e.b)) || noteLabelMap.get(String(e.b));
        if (!lblA || !lblB) return;
        var arrow = e.type === 'bidirectional' ? ' <-> ' : (e.type === 'undirected' ? ' -- ' : ' -> ');
        var eLbl = e.label ? (' [' + String(e.label).replace(/\s+/g, ' ').trim() + ']') : '';
        edgeParts.push('"' + lblA + '"' + arrow + '"' + lblB + '"' + eLbl);
      });
      if (edgeParts.length > 0) {
        _pushLine('Connections: ' + edgeParts.join('; '));
      }
    }

    if (allNotes.length > 0) {
      _pushLine('Notes:');
      allNotes.forEach(function (nt, idx) {
        if (!nt) return;
        var rawTxt = (nt.text || _stripHtml(nt.html) || '').trim();
        if (!rawTxt) return;
        var snippet = _trimAtWordBoundary(rawTxt, 650);
        var attachedLbl = nt.nodeId ? nodeLabelMap.get(String(nt.nodeId)) : '';
        var prefix = attachedLbl ? ('- Note on "' + attachedLbl + '": ') : ('- Note ' + (idx + 1) + ': ');
        _pushLine(prefix + snippet);
      });
    }

    if (omittedCount > 0) {
      lines.push('[... ' + omittedCount + ' more item(s) omitted for brevity]');
    }

    var brd = document.getElementById('constellation-board');
    var anchorX = typeof ov.boardX === 'number' ? ov.boardX : Math.round(((brd && brd.scrollLeft) || 0) + ((brd && brd.clientWidth) || 900) / 2);
    var anchorY = typeof ov.boardY === 'number' ? ov.boardY : Math.round(((brd && brd.scrollTop) || 0) + Math.min(280, ((brd && brd.clientHeight) || 520) / 2));

    var pillTpl = _t('boardAiFullBoardPill', 'Board ({nodes} nodes, {notes} notes)');
    var pillLabel = pillTpl.replace('{nodes}', String(allNodes.length)).replace('{notes}', String(allNotes.length));

    return {
      nodes: allNodes,
      notes: allNotes,
      anchorX: anchorX,
      anchorY: anchorY,
      primaryWords: [],
      pills: [{ label: pillLabel, isNote: false }],
      textContext: lines.join('\n'),
      hasContext: allNodes.length > 0 || allNotes.length > 0,
      isFullBoard: true,
      anchorRect: null
    };
  }

  function boardAiResolveSelection(override) {
    var ov = override || {};
    if (ov.boardScope === 'all') {
      return boardAiCollectFullBoardContext(ov);
    }
    var allNodes = (typeof window.conGetNodes === 'function' ? window.conGetNodes() : (window.conNodes || [])) || [];
    var allNotes = (typeof window.conGetNotes === 'function' ? window.conGetNotes() : (window.conNotes || [])) || [];
    var selectedNodes = [];
    var selectedNotes = [];

    if (ov.nodeId) {
      var targetNode = allNodes.find(function (n) { return String(n.id) === String(ov.nodeId); });
      if (targetNode) selectedNodes.push(targetNode);
    }
    if (ov.noteId) {
      var targetNote = allNotes.find(function (n) { return String(n.id) === String(ov.noteId); });
      if (targetNote) selectedNotes.push(targetNote);
    }

    if (selectedNodes.length === 0 && selectedNotes.length === 0) {
      if (typeof window.conGetSelectedNodes === 'function') {
        selectedNodes = window.conGetSelectedNodes().filter(Boolean);
      } else if (window.conMultiSelected && window.conMultiSelected.size > 0) {
        selectedNodes = allNodes.filter(function (n) { return window.conMultiSelected.has(n.id); });
      } else {
        var selId = (typeof window.conGetSelected === 'function' && window.conGetSelected())
          || (typeof window.conGetCtxNodeId === 'function' && window.conGetCtxNodeId())
          || window.conSelected;
        if (selId) {
          var foundNode = allNodes.find(function (n) { return String(n.id) === String(selId); });
          if (foundNode) selectedNodes.push(foundNode);
        }
      }

      var noteIdSet = new Set();
      if (window.conNoteSelected && window.conNoteSelected.size > 0) {
        window.conNoteSelected.forEach(function (id) { noteIdSet.add(String(id)); });
      }
      if (window._wnActiveNote && window._wnActiveNote.id) noteIdSet.add(String(window._wnActiveNote.id));
      if (window._conNoteCtxData && window._conNoteCtxData.id) noteIdSet.add(String(window._conNoteCtxData.id));
      selectedNodes.forEach(function (node) {
        allNotes.forEach(function (nt) {
          if (nt.nodeId && String(nt.nodeId) === String(node.id)) noteIdSet.add(String(nt.id));
        });
      });
      selectedNotes = allNotes.filter(function (nt) { return noteIdSet.has(String(nt.id)); });
    }

    var anchorX = typeof ov.boardX === 'number' ? ov.boardX : null;
    var anchorY = typeof ov.boardY === 'number' ? ov.boardY : null;
    if (anchorX === null || anchorY === null) {
      var pts = [];
      selectedNodes.forEach(function (n) {
        var nw = (n.el && n.el.offsetWidth) || n.w || 90;
        var nh = (n.el && n.el.offsetHeight) || n.h || 34;
        pts.push({ x: (Number(n.x) || 0) + nw / 2, y: (Number(n.y) || 0) + nh / 2 });
      });
      selectedNotes.forEach(function (nt) {
        var ntw = Number(nt.width) || Number(nt.liveBaseWidth) || 180;
        var nth = Number(nt.height) || Number(nt.liveBaseHeight) || 90;
        pts.push({ x: (Number(nt.x) || 0) + ntw / 2, y: (Number(nt.y) || 0) + nth / 2 });
      });
      if (pts.length > 0) {
        anchorX = Math.round(pts.reduce(function (s, p) { return s + p.x; }, 0) / pts.length);
        anchorY = Math.round(pts.reduce(function (s, p) { return s + p.y; }, 0) / pts.length);
      } else {
        var brd = document.getElementById('constellation-board');
        anchorX = Math.round(((brd && brd.scrollLeft) || 0) + ((brd && brd.clientWidth) || 900) / 2);
        anchorY = Math.round(((brd && brd.scrollTop) || 0) + Math.min(280, ((brd && brd.clientHeight) || 520) / 2));
      }
    }

    var anchorRect = null;
    if (selectedNodes.length > 0 && selectedNodes[0].el) {
      anchorRect = selectedNodes[0].el.getBoundingClientRect();
    } else if (selectedNotes.length > 0) {
      var noteEl = document.querySelector('.con-word-note[data-id="' + selectedNotes[0].id + '"]');
      if (noteEl) anchorRect = noteEl.getBoundingClientRect();
    }

    var selectedText = typeof ov.selectedText === 'string' ? ov.selectedText.trim() : '';
    if (selectedText) {
      var selectedTextSnippet = _trimAtWordBoundary(selectedText, 700);
      var selPillTxt = selectedText.replace(/\s+/g, ' ').trim();
      if (selPillTxt.length > 26) selPillTxt = selPillTxt.slice(0, 24) + '…';
      return {
        nodes: [],
        notes: selectedNotes,
        selectedText: selectedText,
        anchorX: anchorX,
        anchorY: anchorY,
        primaryWords: [],
        pills: [{ label: selPillTxt, isNote: true }],
        textContext: 'Selected text: "' + selectedTextSnippet + '"',
        hasContext: true,
        anchorRect: anchorRect
      };
    }

    var words = selectedNodes.slice(0, 6).map(function (n) {
      return (n.baseWord || (n.el && n.el.textContent.trim()) || '').trim();
    }).filter(Boolean);
    var noteSnippets = selectedNotes.slice(0, 2).map(function (nt) {
      return _trimAtWordBoundary(nt.text || _stripHtml(nt.html) || '', 700);
    }).filter(Boolean);

    var pills = [];
    words.forEach(function (w) { pills.push({ label: w }); });
    selectedNotes.slice(0, 3).forEach(function (nt) {
      var txt = (nt.text || _stripHtml(nt.html) || '').trim().replace(/\s+/g, ' ');
      if (txt.length > 26) txt = txt.slice(0, 24) + '…';
      pills.push({ label: txt || 'Note', isNote: true });
    });

    var ctxParts = [];
    if (words.length > 0) ctxParts.push('Selected word(s): ' + words.map(function (w) { return '"' + w + '"'; }).join(', '));
    if (noteSnippets.length > 0) ctxParts.push('Selected note: "' + noteSnippets.join('" | "') + '"');

    return {
      nodes: selectedNodes,
      notes: selectedNotes,
      anchorX: anchorX,
      anchorY: anchorY,
      primaryWords: words.slice(0, 3),
      pills: pills,
      textContext: ctxParts.join('\n'),
      hasContext: selectedNodes.length > 0 || selectedNotes.length > 0,
      anchorRect: anchorRect
    };
  }

  function _addNoteToBoard(answerText, answerHtml, ctx, closeCb, extraOpts) {
    if (!answerText || typeof window.conAddNoteObject !== 'function') return;
    if (typeof window.conPushUndo === 'function') window.conPushUndo();
    var resolved = ctx || boardAiResolveSelection();
    var noteX = Math.max(30, (resolved.anchorX || 200) + 90);
    var noteY = Math.max(30, (resolved.anchorY || 200) - 40);
    var linkedNodeId = (!resolved.isFullBoard && resolved.hasContext && resolved.nodes && resolved.nodes.length === 1) ? resolved.nodes[0].id : null;
    var noteStyle = (typeof window.conGetDefaultNoteStyle === 'function')
      ? window.conGetDefaultNoteStyle(Boolean(linkedNodeId || (resolved.hasContext && !resolved.isFullBoard)))
      : { bg: '#fef9c3', color: '#1e1e1e', fontSize: 14, edgeColor: '#e2c96e' };

    var noteId = window.conAddNoteObject({
      nodeId: linkedNodeId,
      text: answerText,
      html: answerHtml,
      x: noteX,
      y: noteY,
      bg: noteStyle.bg,
      color: noteStyle.color,
      fontSize: noteStyle.fontSize,
      borderWidth: noteStyle.borderWidth,
      borderStyle: noteStyle.borderStyle,
      borderColor: noteStyle.borderColor,
      width: 280,
      height: 110
    });
    if (noteId && typeof noteId === 'object') noteId = noteId.id;

    if (noteId && resolved.hasContext && !resolved.isFullBoard) {
      var anchors = (resolved.nodes || []).map(function (n) { return n.id; }).concat((resolved.notes || []).map(function (nt) { return nt.id; }));
      anchors.forEach(function (aId) {
        if (String(aId) !== String(noteId) && typeof window.conAddEdge === 'function') {
          window.conAddEdge(aId, noteId, 'forward', noteStyle.edgeColor || '#e2c96e');
        }
      });
      if (typeof window.conRedrawEdges === 'function') window.conRedrawEdges();
    }
    if (noteId && extraOpts && extraOpts.translationLink && window.BoardDynamicTranslate && typeof window.BoardDynamicTranslate.attachLink === 'function') {
      window.BoardDynamicTranslate.attachLink(noteId, extraOpts.translationLink);
    }
    if (typeof window.conMarkBoardDirty === 'function') window.conMarkBoardDirty();
    if (!window._conMirrorFrozen && typeof window._conMirrorBroadcast === 'function') {
      window._conMirrorBroadcast({ bumpRevision: true, forceRender: true });
    }
    if (typeof closeCb === 'function') closeCb();
  }

  function _parseNodeItemsFromAnswer(rawText) {
    var raw = String(rawText || '').trim();
    if (!raw) return [];
    var body = raw;
    var colonNl = raw.match(/^[^\n]{1,120}:\s*\n+([\s\S]*)$/);
    if (colonNl) body = colonNl[1].trim();

    var lines = body.split(/\r?\n/).map(function (l) {
      return l.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim();
    }).filter(Boolean);

    if (lines.length >= 2 && lines.length <= 16 && lines.every(function (l) { return l.length <= 70; })) {
      return lines;
    }

    if (body.indexOf('\n') === -1 && body.indexOf(',') !== -1) {
      var parts = body.split(',').map(function (s) { return s.trim().replace(/^[•*-]\s*/, '').replace(/\.$/, ''); }).filter(Boolean);
      if (parts.length >= 2 && parts.length <= 16 && parts.every(function (p) { return p.length <= 50; })) {
        return parts;
      }
    }

    return [raw];
  }

  function _addNodesToBoard(answerText, _answerHtml, ctx, closeCb) {
    if (!answerText || typeof window.conAddWordAt !== 'function') return;
    var items = _parseNodeItemsFromAnswer(answerText);
    if (!items.length) return;
    if (typeof window.conPushUndo === 'function') window.conPushUndo();

    var resolved = ctx || boardAiResolveSelection();
    var srcNode = (!resolved.isFullBoard && resolved.hasContext && resolved.nodes && resolved.nodes.length === 1) ? resolved.nodes[0] : null;
    var originX = resolved.anchorX || 240;
    var originY = resolved.anchorY || 200;
    var chosenLayout = (typeof window.conGetBoardCtxLayout === 'function') ? window.conGetBoardCtxLayout() : 'horizontal';
    var widths = items.map(function (it) {
      return (typeof window.conDetermineNodeWidth === 'function') ? window.conDetermineNodeWidth(it) : Math.max(80, Math.min(260, it.length * 8 + 24));
    });

    var positions = [];
    if (typeof window.conComputeNodeLayout === 'function') {
      positions = window.conComputeNodeLayout({
        origin: { x: originX, y: originY },
        count: items.length,
        layout: chosenLayout,
        isConnected: Boolean(srcNode),
        srcNode: srcNode,
        maxRadius: 160,
        nodeWidths: widths,
        nodeTexts: items
      });
    } else {
      items.forEach(function (_, idx) {
        positions.push({ x: Math.max(20, originX + 90), y: Math.max(20, originY + idx * 42) });
      });
    }

    var anchorIds = [];
    if (resolved.hasContext && !resolved.isFullBoard) {
      (resolved.nodes || []).forEach(function (n) { anchorIds.push(n.id); });
      (resolved.notes || []).forEach(function (nt) { anchorIds.push(nt.id); });
    }

    var createdIds = [];
    items.forEach(function (itemText, idx) {
      var pos = positions[idx] || { x: Math.max(20, originX + 90), y: Math.max(20, originY + idx * 42) };
      var newId = window.conAddWordAt(itemText, Math.round(pos.x), Math.round(pos.y), null);
      if (newId) {
        createdIds.push(newId);
        if (anchorIds.length > 0 && typeof window.conAddEdge === 'function') {
          anchorIds.forEach(function (aId) {
            if (String(aId) !== String(newId)) {
              window.conAddEdge(aId, newId, 'forward', '#e2c96e');
            }
          });
        }
      }
    });

    if (typeof window.conRedrawEdges === 'function') window.conRedrawEdges();
    if (typeof window.conMarkBoardDirty === 'function') window.conMarkBoardDirty();
    if (!window._conMirrorFrozen && typeof window._conMirrorBroadcast === 'function') {
      window._conMirrorBroadcast({ bumpRevision: true, forceRender: true });
    }
    if (typeof closeCb === 'function') closeCb();
  }

  function _updateSelectedNote(answerText, answerHtml, ctx, mode, closeCb) {
    var resolved = ctx || boardAiResolveSelection();
    var targetNote = (resolved.notes && resolved.notes.length > 0) ? resolved.notes[0] : null;
    if (!targetNote || typeof window.wnApplyAiContentToNote !== 'function') return;
    window.wnApplyAiContentToNote(targetNote, answerText, answerHtml, mode);
    if (typeof closeCb === 'function') closeCb();
  }

  async function _updateSelectedNode(answerText, _answerHtml, ctx, closeCb) {
    var resolved = ctx || boardAiResolveSelection();
    var targetNode = (resolved.nodes && resolved.nodes.length > 0) ? resolved.nodes[0] : null;
    if (!targetNode) return;
    var cleanText = String(answerText || '').replace(/\s+/g, ' ').trim();
    if (!cleanText) return;
    if (typeof window.conPushUndo === 'function') window.conPushUndo();
    if (typeof window.conApplyNodeTextEdit === 'function') {
      await window.conApplyNodeTextEdit(targetNode, cleanText, { forceRenderOnNoChange: true });
    } else {
      targetNode.baseWord = cleanText;
      if (typeof window.conRenderNodeLabel === 'function') window.conRenderNodeLabel(targetNode);
      if (typeof window.conRedrawEdges === 'function') window.conRedrawEdges();
    }
    if (noteId && extraOpts && extraOpts.translationLink && window.BoardDynamicTranslate && typeof window.BoardDynamicTranslate.attachLink === 'function') {
      window.BoardDynamicTranslate.attachLink(noteId, extraOpts.translationLink);
    }
    if (typeof window.conMarkBoardDirty === 'function') window.conMarkBoardDirty();
    if (!window._conMirrorFrozen && typeof window._conMirrorBroadcast === 'function') {
      window._conMirrorBroadcast({ bumpRevision: true, forceRender: true });
    }
    if (typeof closeCb === 'function') closeCb();
  }

  function _getBoardQuickPrompts(ctx, hasCtx) {
    if (hasCtx && ctx && ctx.isFullBoard) {
      return [
        { key: 'summarize_board', label: _t('boardAiQuickSummarize', 'Summarize'), prompt: _t('boardAiSummarizeBoardPrompt', 'Summarize the entire board (all nodes and notes) clearly in concise key points:') },
        { key: 'bullets', label: _t('boardAiQuickBullets', 'Bullet Points'), prompt: _t('boardAiQuickBulletsPrompt', 'Turn this text into a concise bulleted list:') },
        { key: 'translate', label: _t('boardAiQuickTranslate', 'Translate'), prompt: _t('boardAiQuickTranslatePrompt', 'Translate this text into French (or English if already French):') }
      ];
    }
    if (hasCtx && ctx && ctx.notes && ctx.notes.length > 0 && (!ctx.nodes || ctx.nodes.length === 0)) {
      return [
        { key: 'summarize', label: _t('boardAiQuickSummarize', 'Summarize'), prompt: _t('boardAiQuickSummarizePrompt', 'Summarize this note concisely in 2-3 key points:') },
        { key: 'rewrite', label: _t('boardAiQuickRewrite', 'Rewrite'), prompt: _t('boardAiQuickRewritePrompt', 'Rewrite this text so it is clearer and more natural:') },
        { key: 'grammar', label: _t('boardAiQuickGrammar', 'Fix Grammar'), prompt: _t('boardAiQuickGrammarPrompt', 'Correct any grammar, spelling, or punctuation mistakes in this text:') },
        { key: 'translate', label: _t('boardAiQuickTranslate', 'Translate'), prompt: _t('boardAiQuickTranslatePrompt', 'Translate this text into French (or English if already French):') },
        { key: 'bullets', label: _t('boardAiQuickBullets', 'Bullet Points'), prompt: _t('boardAiQuickBulletsPrompt', 'Turn this text into a concise bulleted list:') },
        { key: 'expand', label: _t('boardAiQuickExpand', 'Expand'), prompt: _t('boardAiQuickExpandPrompt', 'Expand on this note with a helpful explanation and example:') }
      ];
    }
    if (!hasCtx) {
      return [
        { key: 'summarize_board', label: _t('boardAiQuickSummarizeBoard', 'Summarise Board'), onClick: function () { boardAiSummarizeBoard(); } },
        { key: 'brainstorm', label: _t('boardAiQuickBrainstorm', 'Brainstorm'), prompt: _t('boardAiQuickBrainstormPrompt', 'List 6 key vocabulary words or concepts (comma-separated) for:') },
        { key: 'vocab_list', label: _t('boardAiQuickVocabList', 'Vocab List'), prompt: _t('boardAiQuickVocabListPrompt', 'Give 5 useful words (comma-separated) for the topic:') },
        { key: 'meaning', label: _t('boardAiQuickMeaning', 'Meaning'), prompt: _t('boardAiQuickDefineEmptyPrompt', 'Give a clear, student-friendly definition of') },
        { key: 'grammar_rule', label: _t('boardAiQuickGrammarRule', 'Grammar Rule'), prompt: _t('boardAiQuickGrammarRulePrompt', 'Explain this grammar rule simply with 2 examples:') },
        { key: 'example', label: _t('boardAiQuickExample', 'Example'), prompt: _t('boardAiQuickExampleEmptyPrompt', 'Write 3 natural example sentences using') }
      ];
    }
    return null;
  }

  function _getBoardAnswerActions(ctx, hasCtx) {
    var actions = [
      {
        id: 'add-nodes',
        label: _t('boardAiAddAsNodes', 'Add as Node(s)'),
        icon: '../assets/icons/plus.svg',
        title: _t('boardAiAddAsNodesHelp', 'Create connected node(s) respecting board layout'),
        className: 'cai-btn-primary',
        onClick: _addNodesToBoard
      }
    ];
    if (!ctx.isFullBoard && hasCtx && ctx && ctx.notes && ctx.notes.length === 1) {
      actions.push({
        id: 'replace-note',
        label: _t('boardAiReplaceNote', 'Replace Note'),
        icon: '../assets/icons/edit-word.svg',
        title: _t('boardAiReplaceNoteHelp', 'Replace the selected note with this answer'),
        onClick: function (txt, html, c, closeCb) { _updateSelectedNote(txt, html, c, 'replace', closeCb); }
      });
      actions.push({
        id: 'append-note',
        label: _t('boardAiAppendNote', 'Append Note'),
        icon: '../assets/icons/note.svg',
        title: _t('boardAiAppendNoteHelp', 'Append this answer to the selected note'),
        onClick: function (txt, html, c, closeCb) { _updateSelectedNote(txt, html, c, 'append', closeCb); }
      });
    } else if (!ctx.isFullBoard && hasCtx && ctx && ctx.nodes && ctx.nodes.length === 1 && (!ctx.notes || ctx.notes.length === 0)) {
      actions.push({
        id: 'update-node',
        label: _t('boardAiUpdateNode', 'Update Node'),
        icon: '../assets/icons/edit-word.svg',
        title: _t('boardAiUpdateNodeHelp', 'Replace the selected node text with this answer'),
        onClick: _updateSelectedNode
      });
    }
    return actions;
  }

  function _ensurePopover() {
    if (_popoverInstance) return _popoverInstance;
    if (global.AiStudioPopover && typeof global.AiStudioPopover.create === 'function') {
      _popoverInstance = global.AiStudioPopover.create({
        toolId: 'board',
        popoverId: 'board-ai-popover',
        dismissCompetingMenus: _dismissCompetingMenus,
        resolveContext: function (options) {
          options = options || {};
          var ov = {
            boardScope: options.boardScope || null,
            nodeId: options.nodeId || null,
            noteId: options.noteId || null,
            selectedText: typeof options.selectedText === 'string' ? options.selectedText.trim() : '',
            boardX: typeof options.boardX === 'number' ? options.boardX : null,
            boardY: typeof options.boardY === 'number' ? options.boardY : null
          };
          if (ov.boardScope === 'all') {
            return boardAiResolveSelection(ov);
          }
          if (!ov.selectedText && !ov.nodeId && typeof window.conGetCtxNodeId === 'function' && window.conGetCtxNodeId()) {
            var multi = window.conGetMultiSelected ? window.conGetMultiSelected() : null;
            if (!multi || multi.size <= 1) ov.nodeId = window.conGetCtxNodeId();
          }
          if (!ov.noteId && window._wnActiveNote && window._wnActiveNote.id) ov.noteId = window._wnActiveNote.id;
          return boardAiResolveSelection(ov);
        },
        getQuickPrompts: _getBoardQuickPrompts,
        getAnswerActions: _getBoardAnswerActions,
        primaryAction: {
          label: _t('boardAiAddAsNote', 'Add as Note'),
          icon: '../assets/icons/note.svg',
          onClick: _addNoteToBoard
        },
        toast: function (msg, isErr) {
          if (typeof window.mdbToast === 'function') window.mdbToast(msg, isErr);
          else if (typeof window.showToast === 'function') window.showToast(msg, isErr);
        }
      });
    }
    return _popoverInstance;
  }

  function boardAiOpenPopover(options, anchorEl) {
    if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function' && !global.DevFeatures.isEnabled('aiBoard')) return;
    var inst = _ensurePopover();
    if (inst) inst.openPopover(options, anchorEl);
  }

  function boardAiClosePopover() {
    if (_popoverInstance) _popoverInstance.closePopover();
  }

  function boardAiSummarizeBoard(anchorEl, options) {
    if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function' && !global.DevFeatures.isEnabled('aiBoard')) return;
    var allNodes = (typeof window.conGetNodes === 'function' ? window.conGetNodes() : (window.conNodes || [])) || [];
    var allNotes = (typeof window.conGetNotes === 'function' ? window.conGetNotes() : (window.conNotes || [])) || [];
    if (allNodes.length === 0 && allNotes.length === 0) {
      var emptyMsg = _t('boardAiSummarizeEmpty', 'The board has no nodes or notes to summarize.');
      if (typeof window.mdbToast === 'function') window.mdbToast(emptyMsg, true);
      else if (typeof window.showToast === 'function') window.showToast(emptyMsg, true);
      return;
    }
    var opts = Object.assign({
      answerLength: 'long'
    }, options || {}, {
      boardScope: 'all',
      initialPrompt: _t('boardAiSummarizeBoardPrompt', 'Summarize the entire board (all nodes and notes) clearly in concise key points:'),
      autoAsk: true
    });
    boardAiOpenPopover(opts, anchorEl || null);
  }

  function boardAiAskQuestion() {
    if (_popoverInstance) _popoverInstance.askQuestion();
  }

  var _navAiLoadTimer = null;
  var _navAiLoadStartedAt = 0;
  var _navAiState = '';
  var _navAiPct = null;

  function _paintNavAiLoading(marker, lblEl) {
    var s = Math.max(0, Math.floor((Date.now() - _navAiLoadStartedAt) / 1000));
    var nextLbl = 'AI ' + s + 's';
    if (lblEl && lblEl.textContent !== nextLbl) lblEl.textContent = nextLbl;
    var pct = typeof _navAiPct === 'number' ? (' ' + Math.round(_navAiPct) + '%') : '';
    var help = _t('boardAiMarkerLoading', 'Warming up AI model…') + pct + ' (' + s + 's)';
    if (marker.getAttribute('data-hover-help') !== help) {
      marker.setAttribute('data-hover-help', help);
      marker.setAttribute('aria-label', help);
    }
  }

  function _updateNavAiMarker(state, progress, meta) {
    var marker = document.getElementById('board-ai-nav-marker');
    if (!marker) return;
    if (state === 'generating' && _navAiState === 'ready') return;
    var lblEl = marker.querySelector('span:last-child');
    var setCls = function (cls) {
      if (marker.classList.contains(cls)) return;
      marker.classList.remove('is-idle', 'is-loading', 'is-ready');
      marker.classList.add(cls);
    };
    var helpText = '';
    if (state === 'loading') {
      _navAiState = 'loading';
      setCls('is-loading');
      if (typeof progress === 'number') _navAiPct = progress;
      var timing = (global.SlmService && global.SlmService.getLoadTiming) ? global.SlmService.getLoadTiming() : {};
      _navAiLoadStartedAt = (meta && meta.loadStartedAt) || timing.loadStartedAt || _navAiLoadStartedAt || Date.now();
      _paintNavAiLoading(marker, lblEl);
      if (!_navAiLoadTimer) {
        _navAiLoadTimer = setInterval(function () {
          if (_navAiState !== 'loading') {
            clearInterval(_navAiLoadTimer); _navAiLoadTimer = null; return;
          }
          _paintNavAiLoading(marker, lblEl);
        }, 500);
      }
      return;
    }
    if (_navAiLoadTimer) { clearInterval(_navAiLoadTimer); _navAiLoadTimer = null; }
    _navAiLoadStartedAt = 0;
    _navAiPct = null;
    if (state === 'ready' || state === 'generating') {
      _navAiState = 'ready';
      setCls('is-ready');
      if (lblEl && lblEl.textContent !== 'AI') lblEl.textContent = 'AI';
      var t2 = (global.SlmService && global.SlmService.getLoadTiming) ? global.SlmService.getLoadTiming() : {};
      var durMs = (meta && meta.loadDurationMs) || t2.lastLoadDurationMs || 0;
      helpText = _t('boardAiMarkerReady', 'AI model loaded and ready') + (durMs > 0 ? (' (' + (durMs / 1000).toFixed(1) + 's)') : '');
    } else {
      _navAiState = 'idle';
      setCls('is-idle');
      if (lblEl && lblEl.textContent !== 'AI') lblEl.textContent = 'AI';
      helpText = _t('boardAiMarkerIdle', 'AI model not loaded (click to open AI Studio)');
    }
    if (marker.getAttribute('data-hover-help') !== helpText) {
      marker.setAttribute('data-hover-help', helpText);
      marker.setAttribute('aria-label', helpText);
    }
  }

  function _initNavAiMarker() {
    var marker = document.getElementById('board-ai-nav-marker');
    if (marker && !marker.dataset.aiMarkerBound) {
      marker.dataset.aiMarkerBound = '1';
      marker.addEventListener('click', function () { boardAiOpenPopover(null, marker); });
    }
    if (marker && global.SlmService) {
      if (global.SlmService.isReady && global.SlmService.isReady()) _updateNavAiMarker('ready');
      else if (global.SlmService.isLoading && global.SlmService.isLoading()) _updateNavAiMarker('loading');
      else _updateNavAiMarker('idle');

      if (!marker.dataset.aiSubBound && typeof global.SlmService.onStatusChange === 'function') {
        marker.dataset.aiSubBound = '1';
        global.SlmService.onStatusChange(function (evt) {
          if (!evt) return;
          var st = evt.state || evt.status;
          if (st === 'loading') _updateNavAiMarker('loading', evt.progress, evt);
          else if (st === 'ready' || st === 'generating') _updateNavAiMarker('ready', null, evt);
          else if (st === 'idle' || st === 'error') _updateNavAiMarker('idle');
        });
      }
    }

    try {
      if (typeof BroadcastChannel !== 'undefined') {
        var ch = new BroadcastChannel('cmt-ai-studio');
        ch.addEventListener('message', function (e) {
          var msg = e && e.data;
          if (msg && msg.type === 'send-to-board-note' && msg.text) {
            try { localStorage.removeItem('cmt-ai-pending-board-note'); } catch (_) {}
            _addNoteToBoard(msg.text, msg.html || msg.text, null, null);
          } else if (msg && msg.type === 'send-to-board-nodes' && msg.text) {
            try { localStorage.removeItem('cmt-ai-pending-board-note'); } catch (_) {}
            _addNodesToBoard(msg.text, msg.html || msg.text, null, null);
          }
        });
        if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
          window.addEventListener('beforeunload', function () {
            try { ch.close(); } catch (_) {}
          }, { once: true });
        }
      }
      var pendingRaw = localStorage.getItem('cmt-ai-pending-board-note');
      if (pendingRaw) {
        localStorage.removeItem('cmt-ai-pending-board-note');
        var pending = JSON.parse(pendingRaw);
        if (pending && pending.text && (!pending.ts || (Date.now() - pending.ts) < 5 * 60 * 1000)) {
          setTimeout(function () {
            if (pending.type === 'send-to-board-nodes') {
              _addNodesToBoard(pending.text, pending.html || pending.text, null, null);
            } else {
              _addNoteToBoard(pending.text, pending.html || pending.text, null, null);
            }
          }, 800);
        }
      }
    } catch (_) {}
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', _initNavAiMarker, { once: true });
    else _initNavAiMarker();
  }

  function boardAiOpenTranslate(options, _anchorEl) {
    if (global.DevFeatures && typeof global.DevFeatures.isEnabled === 'function' && !global.DevFeatures.isEnabled('aiBoard')) return;
    if (!global.TranslateModal || typeof global.TranslateModal.open !== 'function') return;
    _dismissCompetingMenus();

    var opts = options || {};
    var targetNode = null;
    var targetNote = null;
    var allNodes = (typeof window.conGetNodes === 'function' ? window.conGetNodes() : (window.conNodes || [])) || [];
    var allNotes = (typeof window.conGetNotes === 'function' ? window.conGetNotes() : (window.conNotes || [])) || [];

    if (opts.nodeId) {
      targetNode = allNodes.find(function (n) { return String(n.id) === String(opts.nodeId); }) || null;
    }
    if (opts.noteId) {
      targetNote = allNotes.find(function (nt) { return String(nt.id) === String(opts.noteId); }) || null;
    }

    var text = typeof opts.text === 'string' ? opts.text.trim() : '';
    if (!text && targetNode) {
      text = String(targetNode.baseWord || (targetNode.el && targetNode.el.textContent) || '').trim();
    }
    if (!text && targetNote) {
      text = String(targetNote.text || _stripHtml(targetNote.html) || '').trim();
    }

    var resolved = boardAiResolveSelection({
      nodeId: targetNode ? targetNode.id : null,
      noteId: targetNote ? targetNote.id : null
    });

    function _escapeHtml(s) {
      return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r?\n/g, '<br>');
    }

    var actions = [];
    if (targetNode && !targetNote) {
      actions.push({
        id: 'replace-node',
        label: _t('trReplaceNode', 'Replace Node'),
        title: _t('trTipReplace', 'Replace the original text with the translation'),
        icon: '../assets/icons/edit-word.svg',
        onClick: function (translated, _meta, closeFn) {
          _updateSelectedNode(translated, _escapeHtml(translated), resolved, closeFn);
        }
      });
      actions.push({
        id: 'duplicate-node',
        label: _t('trDuplicateNode', 'Duplicate Node'),
        title: _t('trTipDuplicate', 'Duplicate this element with the translated text, keeping its style'),
        icon: '../assets/icons/duplicate.svg',
        className: 'cmt-tr-btn-green',
        onClick: async function (translated, _meta, closeFn) {
          var clean = String(translated || '').replace(/\s+/g, ' ').trim();
          if (!clean) return;
          if (typeof window.conPushUndo === 'function') window.conPushUndo();
          if (typeof window.conDuplicateNodeById === 'function') {
            var dupId = window.conDuplicateNodeById(targetNode.id, 46, 34);
            var nodesAfter = (typeof window.conGetNodes === 'function' ? window.conGetNodes() : (window.conNodes || [])) || [];
            var dupNode = dupId ? nodesAfter.find(function (n) { return String(n.id) === String(dupId); }) : null;
            if (dupNode) {
              if (typeof window.conApplyNodeTextEdit === 'function') {
                await window.conApplyNodeTextEdit(dupNode, clean, { forceRenderOnNoChange: true });
              } else {
                dupNode.baseWord = clean;
                if (typeof window.conRenderNodeLabel === 'function') window.conRenderNodeLabel(dupNode);
              }
            }
          } else {
            _addNodesToBoard(clean, _escapeHtml(clean), resolved, null);
          }
          if (typeof window.conMarkBoardDirty === 'function') window.conMarkBoardDirty();
          if (!window._conMirrorFrozen && typeof window._conMirrorBroadcast === 'function') {
            window._conMirrorBroadcast({ bumpRevision: true, forceRender: true });
          }
          if (typeof closeFn === 'function') closeFn();
        }
      });
      actions.push({
        id: 'add-new-node',
        label: _t('trAddNewNode', 'Add New Node'),
        title: _t('trTipLinkedNote', 'Create a new connected element with the translation'),
        icon: '../assets/icons/plus.svg',
        className: 'cmt-tr-btn-primary',
        onClick: function (translated, _meta, closeFn) {
          _addNodesToBoard(translated, _escapeHtml(translated), resolved, closeFn);
        }
      });
      actions.push({
        id: 'add-linked-note',
        label: _t('trActionLinkedNote', 'New linked note'),
        title: _t('trTipLinkedNote', 'Create a new sticky note linked to this element with an arrow'),
        icon: '../assets/icons/note.svg',
        onClick: function (translated, _meta, closeFn) {
          _addNoteToBoard(translated, _escapeHtml(translated), resolved, closeFn);
        }
      });
    } else if (targetNote) {
      actions.push({
        id: 'replace-note',
        label: _t('trReplaceNote', 'Replace Note'),
        title: _t('trTipReplace', 'Replace the original text with the translation'),
        icon: '../assets/icons/edit-word.svg',
        onClick: function (translated, _meta, closeFn) {
          _updateSelectedNote(translated, _escapeHtml(translated), resolved, 'replace', closeFn);
        }
      });
      actions.push({
        id: 'duplicate-note',
        label: _t('trDuplicateNote', 'Duplicate Note'),
        title: _t('trTipDuplicate', 'Duplicate this element with the translated text, keeping its style'),
        icon: '../assets/icons/duplicate.svg',
        className: 'cmt-tr-btn-green',
        onClick: function (translated, _meta, closeFn) {
          if (typeof window.conPushUndo === 'function') window.conPushUndo();
          var html = _escapeHtml(translated);
          if (typeof window.conDuplicateNoteData === 'function') {
            var dup = window.conDuplicateNoteData(targetNote, 28, 22);
            if (dup && typeof window.wnApplyAiContentToNote === 'function') {
              window.wnApplyAiContentToNote(dup, translated, html, 'replace');
            } else if (dup) {
              dup.text = translated;
              dup.html = html;
            }
          } else {
            _addNoteToBoard(translated, html, resolved, null);
          }
          if (typeof window.conMarkBoardDirty === 'function') window.conMarkBoardDirty();
          if (!window._conMirrorFrozen && typeof window._conMirrorBroadcast === 'function') {
            window._conMirrorBroadcast({ bumpRevision: true, forceRender: true });
          }
          if (typeof closeFn === 'function') closeFn();
        }
      });
      actions.push({
        id: 'add-new-note',
        label: _t('trActionNewNote', 'New note'),
        title: _t('trTipNewNote', 'Create a new standalone sticky note with the translation'),
        icon: '../assets/icons/plus.svg',
        onClick: function (translated, _meta, closeFn) {
          if (typeof window.conAddNoteObject === 'function') {
            if (typeof window.conPushUndo === 'function') window.conPushUndo();
            var freeStyle = (typeof window.conGetDefaultNoteStyle === 'function')
              ? window.conGetDefaultNoteStyle(false)
              : { bg: '#fef9c3', color: '#1e1e1e', fontSize: 14 };
            window.conAddNoteObject({
              nodeId: null,
              text: translated,
              html: _escapeHtml(translated),
              x: Math.max(24, (Number(targetNote.x) || 160) + 90),
              y: Math.max(24, (Number(targetNote.y) || 160) + 36),
              bg: freeStyle.bg,
              color: freeStyle.color,
              fontSize: freeStyle.fontSize,
              borderWidth: freeStyle.borderWidth,
              borderStyle: freeStyle.borderStyle,
              borderColor: freeStyle.borderColor,
              width: 240,
              height: 92
            });
            if (typeof window.conMarkBoardDirty === 'function') window.conMarkBoardDirty();
            if (!window._conMirrorFrozen && typeof window._conMirrorBroadcast === 'function') {
              window._conMirrorBroadcast({ bumpRevision: true, forceRender: true });
            }
          }
          if (typeof closeFn === 'function') closeFn();
        }
      });
      actions.push({
        id: 'add-linked-note',
        label: _t('trActionLinkedNote', 'New linked note'),
        title: _t('trTipLinkedNote', 'Create a new sticky note linked to this element with an arrow'),
        icon: '../assets/icons/note.svg',
        className: 'cmt-tr-btn-primary',
        onClick: function (translated, _meta, closeFn) {
          var linkOpts = {
            translationLink: {
              sourceNoteId: targetNote.id,
              sourceLang: (_meta && _meta.sourceLang) || 'auto',
              targetLang: (_meta && _meta.targetLang) || 'fr',
              modelId: (_meta && _meta.modelId) || '',
              lastSourceText: String(text || targetNote.text || ''),
              enabled: true
            }
          };
          _addNoteToBoard(translated, _escapeHtml(translated), resolved, closeFn, linkOpts);
        }
      });
    } else {
      actions.push({
        id: 'add-new-node',
        label: _t('trAddNewNode', 'Add New Node'),
        icon: '../assets/icons/plus.svg',
        className: 'cmt-tr-btn-primary',
        onClick: function (translated, _meta, closeFn) {
          _addNodesToBoard(translated, _escapeHtml(translated), resolved, closeFn);
        }
      });
      actions.push({
        id: 'add-new-note',
        label: _t('trAddNewNote', 'Add New Note'),
        icon: '../assets/icons/note.svg',
        onClick: function (translated, _meta, closeFn) {
          _addNoteToBoard(translated, _escapeHtml(translated), resolved, closeFn);
        }
      });
    }

    global.TranslateModal.open({
      text: text,
      title: _t('trBtnLabel', 'Translate'),
      actions: actions
    });
  }

  Board.ai = {
    openPopover: boardAiOpenPopover,
    closePopover: boardAiClosePopover,
    openTranslate: boardAiOpenTranslate,
    resolveSelection: boardAiResolveSelection,
    collectFullBoardContext: boardAiCollectFullBoardContext,
    summarizeBoard: boardAiSummarizeBoard,
    askQuestion: boardAiAskQuestion,
    setSystemPrompt: function (val) {
      var inst = _ensurePopover();
      if (inst && typeof inst.setSystemPrompt === 'function') inst.setSystemPrompt(val);
    }
  };

  global.boardAiOpenPopover = boardAiOpenPopover;
  global.boardAiClosePopover = boardAiClosePopover;
  global.boardAiOpenTranslate = boardAiOpenTranslate;
  global.boardAiSummarizeBoard = boardAiSummarizeBoard;
  global.boardAiRunCurrentAction = boardAiAskQuestion;
})(typeof window !== 'undefined' ? window : this);
