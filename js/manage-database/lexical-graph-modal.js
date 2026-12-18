/**
 * lexical-graph-modal.js — Symmetry & Connection Scanner modal for Manage Database.
 * Surfaces asymmetric wordbank relations and shared-synonym candidates from LexicalGraph
 * and lets the user apply bidirectional links explicitly.
 */
(function (global) {
  'use strict';

  const STATE = {
    tab: 'asymmetry', // 'asymmetry' | 'shared'
    asymItems: [],
    sharedItems: [],
    dismissedShared: new Set(),
    graph: null
  };

  function $(id) {
    return document.getElementById(id);
  }

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function getBridge() {
    return global.MdbLexicalGraphBridge || null;
  }

  function tr(key, fallback) {
    const b = getBridge();
    if (b && typeof b.t === 'function') {
      const v = b.t(key, fallback);
      if (v) return v;
    }
    return fallback || key;
  }

  function trFmt(key, vars, fallback) {
    const b = getBridge();
    if (b && typeof b.tFmt === 'function') {
      const v = b.tFmt(key, vars);
      if (v && v !== key) return v;
    }
    let out = tr(key, fallback || key);
    if (vars && typeof vars === 'object') {
      Object.keys(vars).forEach(k => {
        out = out.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      });
    }
    return out;
  }

  function toArray(val) {
    if (Array.isArray(val)) return val.map(v => String(v == null ? '' : v).trim()).filter(Boolean);
    if (typeof val === 'string') return val.split(/[;,]/).map(s => s.trim()).filter(Boolean);
    return [];
  }

  function addUniqueString(arr, word) {
    const norm = String(word || '').trim().toLowerCase();
    if (!norm) return arr;
    if (!arr.some(x => String(x || '').trim().toLowerCase() === norm)) {
      arr.push(String(word).trim());
    }
    return arr;
  }

  async function resolveWritableEntry(entry) {
    const b = getBridge();
    if (!b || !entry) return null;
    let fi = entry.fi;
    if (fi === -1 || fi === undefined) {
      fi = (b.S.files || []).findIndex(f => f && f.name === entry.fileName);
    }
    if (fi < 0 || !b.S.files[fi]) return null;
    if (b.S.files[fi].status === 'pending' && typeof b.loadFileContent === 'function') {
      await b.loadFileContent(fi, b.getTypeDef('wordbanks'));
    }
    const rec = b.S.files[fi].records && b.S.files[fi].records[entry.ri];
    if (!rec) return null;
    return { fi, ri: entry.ri, rec };
  }

  function rescan() {
    const b = getBridge();
    if (!b || !global.LexicalGraph) return;
    STATE.graph = b.getLexicalGraph(true);
    STATE.asymItems = global.LexicalGraph.scanAsymmetricLinks(STATE.graph, { limit: 150 });
    STATE.sharedItems = global.LexicalGraph.scanSharedSynonymCandidates(STATE.graph, { minShared: 2, limit: 100 })
      .filter(it => !STATE.dismissedShared.has(it.normA + '::' + it.normB));
  }

  function render() {
    const body = $('lex-graph-body');
    const footer = $('lex-graph-footer');
    if (!body || !footer) return;

    const asymCount = STATE.asymItems.length;
    const sharedCount = STATE.sharedItems.length;

    const tabsHtml = `
      <div class="lg-tabs">
        <button type="button" class="lg-tab${STATE.tab === 'asymmetry' ? ' is-active' : ''}" data-lg-action="tab" data-lg-tab="asymmetry">
          ${esc(tr('mdbLgTabAsym', 'Asymmetric Links'))} <span class="lg-tab-badge">${asymCount}</span>
        </button>
        <button type="button" class="lg-tab${STATE.tab === 'shared' ? ' is-active' : ''}" data-lg-action="tab" data-lg-tab="shared">
          ${esc(tr('mdbLgTabShared', 'Shared-Synonym Candidates'))} <span class="lg-tab-badge">${sharedCount}</span>
        </button>
      </div>
    `;

    let listHtml = '';
    if (STATE.tab === 'asymmetry') {
      if (!asymCount) {
        listHtml = `<div class="lg-empty">${esc(tr('mdbLgNoAsym', 'All symmetric wordbank relations (synonyms, antonyms, other forms) are balanced.'))}</div>`;
      } else {
        listHtml = `<p class="lg-intro">${esc(tr('mdbLgAsymDesc', 'These loaded words point to another loaded word that does not list them back.'))}</p>`;
        listHtml += '<div class="lg-list">' + STATE.asymItems.map((it, idx) => `
          <div class="lg-row">
            <div class="lg-row-main">
              <span class="lg-word">${esc(it.fromWord)}</span>
              <span class="lg-arrow">→</span>
              <span class="lg-rel-badge">${esc(it.rel)}</span>
              <span class="lg-arrow">→</span>
              <span class="lg-word">${esc(it.toWord)}</span>
              <span class="lg-hint">(${esc(trFmt('mdbLgMissingBack', { from: it.fromWord, to: it.toWord }, `${it.toWord} does not list ${it.fromWord}`))})</span>
            </div>
            <div class="lg-row-actions">
              <button type="button" class="btn btn-primary btn-sm" data-lg-action="fix-asym" data-lg-idx="${idx}">${esc(tr('mdbLgLinkBack', 'Link Back'))}</button>
            </div>
          </div>
        `).join('') + '</div>';
      }
    } else {
      if (!sharedCount) {
        listHtml = `<div class="lg-empty">${esc(tr('mdbLgNoShared', 'No unlinked word pairs sharing 2 or more synonyms were found.'))}</div>`;
      } else {
        listHtml = `<p class="lg-intro">${esc(tr('mdbLgSharedDesc', 'These word pairs are not directly linked as synonyms, but share at least 2 synonyms.'))}</p>`;
        listHtml += '<div class="lg-list">' + STATE.sharedItems.map((it, idx) => `
          <div class="lg-row">
            <div class="lg-row-main">
              <span class="lg-word">${esc(it.wordA)}</span>
              <span class="lg-arrow">↔</span>
              <span class="lg-word">${esc(it.wordB)}</span>
              <div class="lg-shared-chips">${it.shared.map(s => `<span class="lg-shared-chip">${esc(s)}</span>`).join('')}</div>
            </div>
            <div class="lg-row-actions">
              <button type="button" class="btn btn-primary btn-sm" data-lg-action="connect-shared" data-lg-idx="${idx}">${esc(tr('mdbLgConnectBoth', 'Connect Both'))}</button>
              <button type="button" class="btn btn-secondary btn-sm" data-lg-action="skip-shared" data-lg-idx="${idx}">${esc(tr('mdbLgSkip', 'Skip'))}</button>
            </div>
          </div>
        `).join('') + '</div>';
      }
    }

    body.innerHTML = tabsHtml + listHtml;

    const fixAllBtn = (STATE.tab === 'asymmetry' && asymCount > 0)
      ? `<button type="button" class="btn btn-primary btn-sm" data-lg-action="fix-all-asym">${esc(trFmt('mdbLgFixAllAsym', { n: asymCount }, `Link All Back (${asymCount})`))}</button>`
      : '';
    footer.innerHTML = `
      <div class="lg-footer-left">${fixAllBtn}</div>
      <button type="button" class="btn btn-secondary" data-lg-action="close">${esc(tr('mdbBtnClose', 'Close'))}</button>
    `;
  }

  async function applyAsymmetryFix(idx) {
    const b = getBridge();
    const item = STATE.asymItems[idx];
    if (!b || !item || !item.toEntries || !item.toEntries.length) return;

    const resolved = await resolveWritableEntry(item.toEntries[0]);
    if (!resolved) return;

    const arr = toArray(resolved.rec[item.rel]);
    addUniqueString(arr, item.fromWord);
    resolved.rec[item.rel] = arr;

    if (!await b.saveFile(resolved.fi)) return;
    b.S.schema = b.buildSchema(b.getAllRecords());
    b.renderAll();
    rescan();
    render();
    if (typeof b.showToast === 'function') {
      b.showToast(trFmt('mdbLgLinkedToast', { from: item.fromWord, to: item.toWord }, `Linked ${item.toWord} -> ${item.fromWord}`));
    }
  }

  async function applyAllAsymmetryFixes() {
    const b = getBridge();
    if (!b || !STATE.asymItems.length) return;
    const touchedFiles = new Set();

    for (let i = 0; i < STATE.asymItems.length; i++) {
      const item = STATE.asymItems[i];
      if (!item.toEntries || !item.toEntries.length) continue;
      const resolved = await resolveWritableEntry(item.toEntries[0]);
      if (!resolved) continue;
      const arr = toArray(resolved.rec[item.rel]);
      addUniqueString(arr, item.fromWord);
      resolved.rec[item.rel] = arr;
      touchedFiles.add(resolved.fi);
    }

    for (const fi of touchedFiles) {
      if (!await b.saveFile(fi)) return;
    }

    b.S.schema = b.buildSchema(b.getAllRecords());
    b.renderAll();
    const fixedCount = STATE.asymItems.length;
    rescan();
    render();
    if (typeof b.showToast === 'function') {
      b.showToast(trFmt('mdbLgFixedAllToast', { n: fixedCount }, `Added ${fixedCount} reciprocal link(s).`));
    }
  }

  async function applySharedConnection(idx) {
    const b = getBridge();
    const item = STATE.sharedItems[idx];
    if (!b || !item) return;

    const resA = item.entriesA && item.entriesA[0] ? await resolveWritableEntry(item.entriesA[0]) : null;
    const resB = item.entriesB && item.entriesB[0] ? await resolveWritableEntry(item.entriesB[0]) : null;
    if (!resA || !resB) return;

    const synA = toArray(resA.rec.synonyms);
    addUniqueString(synA, item.wordB);
    resA.rec.synonyms = synA;

    const synB = toArray(resB.rec.synonyms);
    addUniqueString(synB, item.wordA);
    resB.rec.synonyms = synB;

    const touched = new Set([resA.fi, resB.fi]);
    for (const fi of touched) {
      if (!await b.saveFile(fi)) return;
    }

    b.S.schema = b.buildSchema(b.getAllRecords());
    b.renderAll();
    rescan();
    render();
    if (typeof b.showToast === 'function') {
      b.showToast(trFmt('mdbLgConnectedToast', { a: item.wordA, b: item.wordB }, `Connected "${item.wordA}" and "${item.wordB}"`));
    }
  }

  function openModal() {
    const b = getBridge();
    if (!b || b.S.typeKey !== 'wordbanks') return;
    STATE.dismissedShared.clear();
    rescan();
    render();
    const bg = $('lex-graph-modal-bg');
    if (bg) bg.classList.remove('hidden');
  }

  function closeModal() {
    const bg = $('lex-graph-modal-bg');
    if (bg) bg.classList.add('hidden');
  }

  document.addEventListener('click', function (ev) {
    const bg = $('lex-graph-modal-bg');
    if (!bg || bg.classList.contains('hidden')) return;
    if (ev.target === bg) {
      closeModal();
      return;
    }
    const actEl = ev.target.closest('[data-lg-action]');
    if (!actEl) return;
    const action = actEl.getAttribute('data-lg-action');
    if (action === 'close') {
      closeModal();
    } else if (action === 'tab') {
      STATE.tab = actEl.getAttribute('data-lg-tab') === 'shared' ? 'shared' : 'asymmetry';
      render();
    } else if (action === 'fix-asym') {
      applyAsymmetryFix(Number(actEl.getAttribute('data-lg-idx')));
    } else if (action === 'fix-all-asym') {
      applyAllAsymmetryFixes();
    } else if (action === 'connect-shared') {
      applySharedConnection(Number(actEl.getAttribute('data-lg-idx')));
    } else if (action === 'skip-shared') {
      const item = STATE.sharedItems[Number(actEl.getAttribute('data-lg-idx'))];
      if (item) {
        STATE.dismissedShared.add(item.normA + '::' + item.normB);
        rescan();
        render();
      }
    }
  });

  global.MdbLexicalGraph = {
    openModal,
    closeModal
  };
})(window);
