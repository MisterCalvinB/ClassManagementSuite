/**
 * lexical-graph.js — Read-only derived in-memory lexical graph index for wordbanks.
 * Builds forward, reverse, and 2-hop neighborhood views plus symmetry & shared-synonym
 * diagnostics without duplicating or mutating source wordbank files.
 */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.LexicalGraph = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  const RELATION_FIELDS = ['synonyms', 'antonyms', 'hypernym', 'hyponym', 'otherForms', 'root'];
  const SYMMETRIC_FIELDS = ['synonyms', 'antonyms', 'otherForms'];

  function normWord(val) {
    return String(val == null ? '' : val).trim().toLowerCase();
  }

  function toStringList(val) {
    if (Array.isArray(val)) {
      return val.map(v => String(v == null ? '' : v).trim()).filter(Boolean);
    }
    if (typeof val === 'string') {
      const s = val.trim();
      if (!s) return [];
      if (s.includes(',') || s.includes(';')) {
        return s.split(/[;,]/).map(x => x.trim()).filter(Boolean);
      }
      return [s];
    }
    return [];
  }

  function emptyRelMap() {
    const obj = {};
    for (let i = 0; i < RELATION_FIELDS.length; i++) {
      obj[RELATION_FIELDS[i]] = new Map(); // norm -> display string
    }
    return obj;
  }

  function ensureNode(nodes, displayWord) {
    const norm = normWord(displayWord);
    if (!norm) return null;
    let node = nodes.get(norm);
    if (!node) {
      node = {
        norm,
        word: String(displayWord).trim(),
        entries: [],
        forward: emptyRelMap(),
        reverse: emptyRelMap()
      };
      nodes.set(norm, node);
    }
    return node;
  }

  /**
   * Build a derived lexical graph from wordbank sources.
   * @param {Array<{fileName?:string, fi?:number, records:Array}>|Array<Object>} sources
   * @returns {{ nodes: Map<string, Object>, loadedCount: number }}
   */
  function buildLexicalGraph(sources) {
    const nodes = new Map();
    const seenEntries = new Set();
    let loadedCount = 0;

    const processRecord = (rec, fileName, fi, ri) => {
      if (!rec || !rec.word) return;
      const wordStr = String(rec.word).trim();
      const norm = normWord(wordStr);
      if (!norm) return;

      const entryKey = `${fileName || ''}::${ri}::${norm}`;
      if (seenEntries.has(entryKey)) return;
      seenEntries.add(entryKey);

      const node = ensureNode(nodes, wordStr);
      node.word = wordStr;
      node.entries.push({ fi: fi !== undefined ? fi : -1, ri: ri !== undefined ? ri : -1, fileName: fileName || '', rec });
      loadedCount++;

      for (let fIdx = 0; fIdx < RELATION_FIELDS.length; fIdx++) {
        const field = RELATION_FIELDS[fIdx];
        const targets = field === 'root'
          ? (rec.root && String(rec.root).trim() ? [String(rec.root).trim()] : [])
          : toStringList(rec[field]);

        for (let tIdx = 0; tIdx < targets.length; tIdx++) {
          const targetDisplay = targets[tIdx];
          const targetNorm = normWord(targetDisplay);
          if (!targetNorm || targetNorm === norm) continue;
          if (!node.forward[field].has(targetNorm)) {
            node.forward[field].set(targetNorm, targetDisplay);
          }
          const targetNode = ensureNode(nodes, targetDisplay);
          if (targetNode && !targetNode.reverse[field].has(norm)) {
            targetNode.reverse[field].set(norm, wordStr);
          }
        }
      }
    };

    if (Array.isArray(sources)) {
      for (let i = 0; i < sources.length; i++) {
        const item = sources[i];
        if (!item) continue;
        if (Array.isArray(item.records)) {
          for (let r = 0; r < item.records.length; r++) {
            processRecord(item.records[r], item.fileName || '', item.fi, r);
          }
        } else if (item.word) {
          processRecord(item, item._src || '', item._fi, item._ri !== undefined ? item._ri : i);
        }
      }
    }

    return { nodes, loadedCount };
  }

  /**
   * Inspect direct forward, reverse, and 2-hop synonym neighborhood for a word.
   */
  function getNeighborhood(graph, word, options) {
    const opts = options || {};
    const maxTwoHop = typeof opts.maxTwoHop === 'number' ? opts.maxTwoHop : 12;
    const norm = normWord(word);
    const node = graph && graph.nodes ? graph.nodes.get(norm) : null;

    const directForward = {};
    const reverse = {};
    for (let i = 0; i < RELATION_FIELDS.length; i++) {
      const f = RELATION_FIELDS[i];
      directForward[f] = node ? Array.from(node.forward[f].values()) : [];
      reverse[f] = node ? Array.from(node.reverse[f].values()) : [];
    }

    const twoHopMap = new Map(); // targetNorm -> { word, existsInBank, via: Set<string> }
    if (node && graph && graph.nodes) {
      const directSynNorms = new Set(node.forward.synonyms.keys());
      const hop1Bridges = new Map();
      node.forward.synonyms.forEach((disp, n) => hop1Bridges.set(n, disp));
      node.reverse.synonyms.forEach((disp, n) => {
        if (!hop1Bridges.has(n)) hop1Bridges.set(n, disp);
      });

      hop1Bridges.forEach((bridgeDisp, bridgeNorm) => {
        const bridgeNode = graph.nodes.get(bridgeNorm);
        if (!bridgeNode) return;
        const collectHop2 = (targetDisp, targetNorm) => {
          if (!targetNorm || targetNorm === norm || directSynNorms.has(targetNorm)) return;
          let rec = twoHopMap.get(targetNorm);
          if (!rec) {
            const tNode = graph.nodes.get(targetNorm);
            rec = {
              word: tNode ? tNode.word : targetDisp,
              existsInBank: Boolean(tNode && tNode.entries.length > 0),
              via: new Set()
            };
            twoHopMap.set(targetNorm, rec);
          }
          rec.via.add(bridgeNode.word || bridgeDisp);
        };
        bridgeNode.forward.synonyms.forEach(collectHop2);
        bridgeNode.reverse.synonyms.forEach(collectHop2);
      });
    }

    const twoHopSynonyms = Array.from(twoHopMap.values())
      .map(item => ({
        word: item.word,
        existsInBank: item.existsInBank,
        via: Array.from(item.via)
      }))
      .sort((a, b) => b.via.length - a.via.length || a.word.localeCompare(b.word))
      .slice(0, maxTwoHop);

    return {
      word: node ? node.word : String(word || '').trim(),
      existsInBank: Boolean(node && node.entries.length > 0),
      directForward,
      reverse,
      twoHopSynonyms
    };
  }

  /**
   * Find asymmetric links where A lists B in a symmetric relation (synonyms, antonyms, otherForms),
   * B exists in loaded wordbanks, but B does not list A back.
   */
  function scanAsymmetricLinks(graph, options) {
    const opts = options || {};
    const fields = Array.isArray(opts.fields) && opts.fields.length ? opts.fields : SYMMETRIC_FIELDS;
    const limit = typeof opts.limit === 'number' ? opts.limit : 200;
    const results = [];
    if (!graph || !graph.nodes) return results;

    graph.nodes.forEach((nodeA, normA) => {
      if (!nodeA.entries.length) return;
      for (let fIdx = 0; fIdx < fields.length; fIdx++) {
        const rel = fields[fIdx];
        if (!nodeA.forward[rel]) continue;
        nodeA.forward[rel].forEach((dispB, normB) => {
          const nodeB = graph.nodes.get(normB);
          if (!nodeB || !nodeB.entries.length) return;
          if (!nodeB.forward[rel].has(normA)) {
            results.push({
              rel,
              fromWord: nodeA.word,
              fromNorm: normA,
              fromEntries: nodeA.entries,
              toWord: nodeB.word || dispB,
              toNorm: normB,
              toEntries: nodeB.entries
            });
          }
        });
      }
    });

    results.sort((a, b) => a.rel.localeCompare(b.rel) || a.fromWord.localeCompare(b.fromWord) || a.toWord.localeCompare(b.toWord));
    return results.slice(0, limit);
  }

  /**
   * Find pairs of loaded words sharing >= minShared synonyms that are not yet directly linked.
   */
  function scanSharedSynonymCandidates(graph, options) {
    const opts = options || {};
    const minShared = typeof opts.minShared === 'number' ? Math.max(1, opts.minShared) : 2;
    const limit = typeof opts.limit === 'number' ? opts.limit : 100;
    const results = [];
    if (!graph || !graph.nodes) return results;

    const loadedNodes = [];
    graph.nodes.forEach(n => {
      if (n.entries.length > 0 && n.forward.synonyms.size > 0) loadedNodes.push(n);
    });

    // Inverted index: synonymNorm -> Array<loadedNode>
    const synToNodes = new Map();
    for (let i = 0; i < loadedNodes.length; i++) {
      const n = loadedNodes[i];
      n.forward.synonyms.forEach((_, synNorm) => {
        let list = synToNodes.get(synNorm);
        if (!list) {
          list = [];
          synToNodes.set(synNorm, list);
        }
        list.push(n);
      });
    }

    const pairMap = new Map(); // "normA::normB" -> { nodeA, nodeB, shared: Set<string> }
    synToNodes.forEach((holders, synNorm) => {
      if (holders.length < 2) return;
      const synNode = graph.nodes.get(synNorm);
      const synDisplay = synNode ? synNode.word : synNorm;
      for (let i = 0; i < holders.length; i++) {
        for (let j = i + 1; j < holders.length; j++) {
          const a = holders[i];
          const b = holders[j];
          if (a.norm === b.norm) continue;
          if (a.forward.synonyms.has(b.norm) || b.forward.synonyms.has(a.norm)) continue;
          if (a.forward.antonyms.has(b.norm) || b.forward.antonyms.has(a.norm)) continue;

          const first = a.norm < b.norm ? a : b;
          const second = a.norm < b.norm ? b : a;
          const key = `${first.norm}::${second.norm}`;
          let entry = pairMap.get(key);
          if (!entry) {
            entry = { nodeA: first, nodeB: second, shared: new Set() };
            pairMap.set(key, entry);
          }
          entry.shared.add(synDisplay);
        }
      }
    });

    pairMap.forEach(entry => {
      if (entry.shared.size >= minShared) {
        results.push({
          wordA: entry.nodeA.word,
          normA: entry.nodeA.norm,
          entriesA: entry.nodeA.entries,
          wordB: entry.nodeB.word,
          normB: entry.nodeB.norm,
          entriesB: entry.nodeB.entries,
          shared: Array.from(entry.shared).sort((x, y) => x.localeCompare(y))
        });
      }
    });

    results.sort((a, b) => b.shared.length - a.shared.length || a.wordA.localeCompare(b.wordA));
    return results.slice(0, limit);
  }

  /**
   * Collect a seed word selection + its 1-hop or 2-hop lexical neighborhood for Board export.
   */
  function collectBoardCluster(graph, seedRecords, options) {
    const opts = options || {};
    const hops = opts.hops === 2 ? 2 : 1;
    const maxNodes = typeof opts.maxNodes === 'number' ? opts.maxNodes : 60;
    const relations = Array.isArray(opts.relations) && opts.relations.length
      ? opts.relations
      : ['synonyms', 'antonyms', 'otherForms', 'hypernym', 'hyponym'];

    const collected = new Map(); // norm -> record
    const queue = [];

    (Array.isArray(seedRecords) ? seedRecords : []).forEach(rec => {
      if (!rec || !rec.word) return;
      const n = normWord(rec.word);
      if (!n || collected.has(n)) return;
      collected.set(n, rec);
      queue.push({ norm: n, depth: 0 });
    });

    while (queue.length > 0 && collected.size < maxNodes) {
      const cur = queue.shift();
      if (cur.depth >= hops) continue;
      const node = graph && graph.nodes ? graph.nodes.get(cur.norm) : null;
      if (!node) continue;

      const neighborNorms = [];
      for (let r = 0; r < relations.length; r++) {
        const rel = relations[r];
        if (node.forward[rel]) node.forward[rel].forEach((_, nn) => neighborNorms.push(nn));
        if (node.reverse[rel]) node.reverse[rel].forEach((_, nn) => neighborNorms.push(nn));
      }

      for (let i = 0; i < neighborNorms.length && collected.size < maxNodes; i++) {
        const nn = neighborNorms[i];
        if (collected.has(nn)) continue;
        const nNode = graph.nodes.get(nn);
        if (!nNode || !nNode.entries.length) continue;
        collected.set(nn, nNode.entries[0].rec);
        queue.push({ norm: nn, depth: cur.depth + 1 });
      }
    }

    return Array.from(collected.values());
  }

  return {
    RELATION_FIELDS,
    SYMMETRIC_FIELDS,
    normWord,
    buildLexicalGraph,
    getNeighborhood,
    scanAsymmetricLinks,
    scanSharedSynonymCandidates,
    collectBoardCluster
  };
});
