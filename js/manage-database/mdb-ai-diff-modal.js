/**
 * mdb-ai-diff-modal.js — Diff-first AI review modal for Manage Database.
 *
 * Displays proposed AI edits side-by-side (current vs editable suggested value)
 * with explicit accept/reject controls and a mandatory "Verify" warning badge
 * for high-risk fields (etymology, ipa, quotebanks.author, quiz fact-checks).
 * "Accept All Safe" skips high-risk items by default.
 */
(function (global) {
  'use strict';

  const STATE = {
    items: [],
    selected: new Set(),
    edits: new Map(),
    filter: 'all', // 'all' | 'safe' | 'high'
    onApply: null,
    title: ''
  };

  var SP_APP_ID = 'manage-database-ai-diff';
  var SP_PANEL_ID = 'main';

  function $(id) {
    if (global.SidePanelController && typeof global.SidePanelController.getEl === 'function') {
      return global.SidePanelController.getEl(id);
    }
    return document.getElementById(id);
  }

  function _isDetached() {
    return Boolean(
      global.SidePanelController &&
      typeof global.SidePanelController.isDetached === 'function' &&
      global.SidePanelController.isDetached(SP_APP_ID + ':' + SP_PANEL_ID)
    );
  }

  function esc(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function tr(key, fallback) {
    try {
      if (global.i18n && typeof global.i18n.t === 'function') {
        const r = global.i18n.t(key);
        if (r && r !== key) return r;
      }
      if (typeof global.t === 'function') {
        const r2 = global.t(key);
        if (r2 && r2 !== key) return r2;
      }
    } catch (_) {}
    return fallback !== undefined ? fallback : key;
  }

  function formatVal(v) {
    if (v === undefined || v === null) return '';
    if (Array.isArray(v)) return v.join(', ');
    if (typeof v === 'object') {
      try { return JSON.stringify(v); } catch (_) { return String(v); }
    }
    return String(v);
  }

  function getRisk(item) {
    if (item && item.riskLevel) return item.riskLevel;
    const eng = global.MdbAiAuditEngine;
    if (eng && typeof eng.getRiskLevel === 'function') {
      return eng.getRiskLevel(item.typeKey, item.field, item.ruleCode);
    }
    return 'low';
  }

  function ensureMounted() {
    if ($('mdb-ai-diff-bg')) return;
    const wrap = document.createElement('div');
    wrap.id = 'mdb-ai-diff-bg';
    wrap.className = 'modal-bg hidden mdb-ai-diff-bg';
    wrap.innerHTML = [
      '<div class="modal mdb-ai-diff-modal" role="dialog" aria-modal="true" aria-labelledby="mdb-ai-diff-title">',
      '  <div class="modal-hd">',
      '    <span id="mdb-ai-diff-title">' + esc(tr('mdbAiDiffTitle', 'Review AI Suggestions')) + '</span>',
      '    <button type="button" class="modal-x" id="mdb-ai-diff-close" aria-label="Close">',
      '      <img src="../assets/icons/close.svg" class="btn-icon btn-icon-xs" alt="" />',
      '    </button>',
      '  </div>',
      '  <div class="mdb-ai-diff-toolbar">',
      '    <div class="mdb-ai-diff-filters" id="mdb-ai-diff-filters">',
      '      <button type="button" class="mdb-diff-chip is-active" data-diff-filter="all">' + esc(tr('mdbAiDiffFilterAll', 'All')) + '</button>',
      '      <button type="button" class="mdb-diff-chip" data-diff-filter="safe">' + esc(tr('mdbAiDiffFilterSafe', 'Safe')) + '</button>',
      '      <button type="button" class="mdb-diff-chip" data-diff-filter="high">' + esc(tr('mdbAiDiffFilterVerify', 'Verify (High-Risk)')) + '</button>',
      '    </div>',
      '    <div class="mdb-ai-diff-meta" id="mdb-ai-diff-meta"></div>',
      '  </div>',
      '  <div class="modal-bd mdb-ai-diff-body" id="mdb-ai-diff-body"></div>',
      '  <div class="modal-ft mdb-ai-diff-ft">',
      '    <button type="button" class="btn btn-secondary btn-sm" id="mdb-ai-diff-sel-safe">' + esc(tr('mdbAiDiffSelectSafe', 'Select Safe')) + '</button>',
      '    <button type="button" class="btn btn-secondary btn-sm" id="mdb-ai-diff-sel-none">' + esc(tr('mdbAiDiffSelectNone', 'Clear Selection')) + '</button>',
      '    <div class="mdb-ai-diff-spacer"></div>',
      '    <button type="button" class="btn btn-secondary btn-sm" id="mdb-ai-diff-cancel">' + esc(tr('mdbBtnCancel', 'Cancel')) + '</button>',
      '    <button type="button" class="btn btn-primary btn-sm" id="mdb-ai-diff-apply-safe">' + esc(tr('mdbAiDiffAcceptSafe', 'Accept All Safe')) + '</button>',
      '    <button type="button" class="btn btn-primary btn-sm" id="mdb-ai-diff-apply-sel">' + esc(tr('mdbAiDiffApplySelected', 'Apply Selected')) + '</button>',
      '  </div>',
      '</div>'
    ].join('');
    document.body.appendChild(wrap);

    $('mdb-ai-diff-close').addEventListener('click', close);
    $('mdb-ai-diff-cancel').addEventListener('click', close);
    wrap.addEventListener('click', function (ev) {
      if (ev.target === wrap) close();
    });

    $('mdb-ai-diff-filters').addEventListener('click', function (ev) {
      const btn = ev.target.closest('[data-diff-filter]');
      if (!btn) return;
      STATE.filter = btn.getAttribute('data-diff-filter') || 'all';
      wrap.querySelectorAll('[data-diff-filter]').forEach(function (el) {
        el.classList.toggle('is-active', el.getAttribute('data-diff-filter') === STATE.filter);
      });
      renderList();
    });

    $('mdb-ai-diff-sel-safe').addEventListener('click', function () {
      STATE.selected.clear();
      STATE.items.forEach(function (it) {
        if (getRisk(it) !== 'high' && hasSuggestion(it)) STATE.selected.add(it.id);
      });
      syncCheckboxes();
      updateFooterCounts();
    });

    $('mdb-ai-diff-sel-none').addEventListener('click', function () {
      STATE.selected.clear();
      syncCheckboxes();
      updateFooterCounts();
    });

    $('mdb-ai-diff-body').addEventListener('change', function (ev) {
      if (ev.target && ev.target.id === 'mdb-ai-diff-check-all') {
        const checked = ev.target.checked;
        const body = $('mdb-ai-diff-body');
        if (body) {
          body.querySelectorAll('[data-diff-chk]:not(:disabled)').forEach(function (cb) {
            const id = cb.getAttribute('data-diff-chk');
            cb.checked = checked;
            if (checked) STATE.selected.add(id);
            else STATE.selected.delete(id);
          });
        }
        updateFooterCounts();
        return;
      }
      const cb = ev.target.closest('[data-diff-chk]');
      if (!cb) return;
      const id = cb.getAttribute('data-diff-chk');
      if (cb.checked) STATE.selected.add(id);
      else STATE.selected.delete(id);
      syncHeaderCheck();
      updateFooterCounts();
    });

    $('mdb-ai-diff-body').addEventListener('input', function (ev) {
      const ta = ev.target.closest('[data-diff-edit]');
      if (!ta) return;
      STATE.edits.set(ta.getAttribute('data-diff-edit'), ta.value);
    });

    $('mdb-ai-diff-apply-safe').addEventListener('click', function () {
      const safeItems = STATE.items.filter(function (it) {
        return getRisk(it) !== 'high' && hasSuggestion(it);
      });
      applyBatch(safeItems);
    });

    $('mdb-ai-diff-apply-sel').addEventListener('click', function () {
      const chosen = STATE.items.filter(function (it) {
        return STATE.selected.has(it.id) && hasSuggestion(it);
      });
      applyBatch(chosen);
    });

    if (global.SidePanelController && !global.ManageDatabaseAiDiffPanel) {
      global.ManageDatabaseAiDiffPanel = global.SidePanelController.register({
        appId: SP_APP_ID,
        storagePrefix: 'cmt-sp-mdb-aidiff',
        navSelector: '#app-nav, .mdb-topbar, header',
        minWidth: 380,
        defaultWidth: 560,
        defaultMode: 'modal',
        showSwitchStrip: false,
        panels: [
          {
            id: SP_PANEL_ID,
            overlayId: 'mdb-ai-diff-bg',
            panelSelector: '.mdb-ai-diff-modal',
            headerSelector: '.modal-hd',
            icon: '../assets/icons/sparkles.svg',
            labelKey: 'mdbAiDiffTitle',
            fallbackLabel: 'Review AI Suggestions',
            isOpen: function (ov) { return Boolean(ov && !ov.classList.contains('hidden')); },
            openFn: function (ov) { if (ov) ov.classList.remove('hidden'); },
            closeFn: close
          }
        ]
      });
    }
  }

  function hasSuggestion(it) {
    if (!it) return false;
    const edited = STATE.edits.has(it.id) ? STATE.edits.get(it.id) : it.suggestedValue;
    return edited !== null && edited !== undefined && formatVal(edited).trim() !== '';
  }

  function syncHeaderCheck() {
    const body = $('mdb-ai-diff-body');
    if (!body) return;
    const headCb = body.querySelector('#mdb-ai-diff-check-all');
    if (!headCb) return;
    const rowCbs = Array.from(body.querySelectorAll('[data-diff-chk]:not(:disabled)'));
    const checkedCount = rowCbs.filter(function (cb) { return cb.checked; }).length;
    headCb.checked = rowCbs.length > 0 && checkedCount === rowCbs.length;
    headCb.indeterminate = checkedCount > 0 && checkedCount < rowCbs.length;
  }

  function syncCheckboxes() {
    const body = $('mdb-ai-diff-body');
    if (!body) return;
    body.querySelectorAll('[data-diff-chk]').forEach(function (cb) {
      cb.checked = STATE.selected.has(cb.getAttribute('data-diff-chk'));
    });
    syncHeaderCheck();
  }

  function updateFooterCounts() {
    const safeCount = STATE.items.filter(function (it) { return getRisk(it) !== 'high' && hasSuggestion(it); }).length;
    const highCount = STATE.items.filter(function (it) { return getRisk(it) === 'high'; }).length;
    const selCount = Array.from(STATE.selected).filter(function (id) {
      const it = STATE.items.find(x => x.id === id);
      return it && hasSuggestion(it);
    }).length;

    const meta = $('mdb-ai-diff-meta');
    if (meta) {
      meta.textContent = tr('mdbAiDiffMetaSummary', '{total} total | {safe} safe | {high} verify')
        .replace('{total}', STATE.items.length)
        .replace('{safe}', safeCount)
        .replace('{high}', highCount);
    }
    const applySafeBtn = $('mdb-ai-diff-apply-safe');
    if (applySafeBtn) {
      applySafeBtn.disabled = safeCount === 0;
      applySafeBtn.textContent = tr('mdbAiDiffAcceptSafe', 'Accept All Safe') + ' (' + safeCount + ')';
    }
    const applySelBtn = $('mdb-ai-diff-apply-sel');
    if (applySelBtn) {
      applySelBtn.disabled = selCount === 0;
      applySelBtn.textContent = tr('mdbAiDiffApplySelected', 'Apply Selected') + ' (' + selCount + ')';
    }
  }

  function renderList() {
    const body = $('mdb-ai-diff-body');
    if (!body) return;
    const visible = STATE.items.filter(function (it) {
      const isHigh = getRisk(it) === 'high';
      if (STATE.filter === 'safe') return !isHigh;
      if (STATE.filter === 'high') return isHigh;
      return true;
    });

    if (!visible.length) {
      body.innerHTML = '<div class="mdb-ai-diff-empty">' + esc(tr('mdbAiDiffEmpty', 'No AI suggestions match this filter.')) + '</div>';
      updateFooterCounts();
      return;
    }

    const rowsHtml = visible.map(function (it) {
      const risk = getRisk(it);
      const isHigh = risk === 'high';
      const curStr = formatVal(it.currentValue);
      const sugStr = STATE.edits.has(it.id) ? STATE.edits.get(it.id) : formatVal(it.suggestedValue);
      const checked = STATE.selected.has(it.id) ? ' checked' : '';
      const riskBadge = isHigh
        ? '<span class="mdb-diff-badge mdb-diff-badge-high">' + esc(tr('mdbAiDiffBadgeVerify', 'VERIFY')) + '</span>'
        : (risk === 'medium'
          ? '<span class="mdb-diff-badge mdb-diff-badge-med">' + esc(tr('mdbAiDiffBadgeCheck', 'CHECK')) + '</span>'
          : '<span class="mdb-diff-badge mdb-diff-badge-low">' + esc(tr('mdbAiDiffBadgeSafe', 'SAFE')) + '</span>');

      return [
        '<tr class="' + (isHigh ? 'is-high-risk' : '') + '">',
        '  <td class="mdb-diff-col-chk"><input type="checkbox" data-diff-chk="' + esc(it.id) + '"' + checked + (hasSuggestion(it) ? '' : ' disabled') + ' /></td>',
        '  <td class="mdb-diff-col-record"><span class="mdb-diff-record">' + esc(it.recordLabel || it.recordKey || '') + '</span></td>',
        '  <td class="mdb-diff-col-field"><span class="mdb-diff-field">' + esc(it.field || '') + '</span></td>',
        '  <td class="mdb-diff-col-risk">' + riskBadge + '</td>',
        '  <td class="mdb-diff-col-reason"><div class="mdb-diff-reason">' + esc(it.message || '') + '</div></td>',
        '  <td class="mdb-diff-col-cur"><div class="mdb-diff-cur">' + (curStr ? esc(curStr) : '<em>' + esc(tr('mdbAiDiffBlank', '(empty)')) + '</em>') + '</div></td>',
        '  <td class="mdb-diff-col-sug"><textarea class="mdb-diff-sug-input" rows="2" data-diff-edit="' + esc(it.id) + '">' + esc(sugStr) + '</textarea></td>',
        '</tr>'
      ].join('');
    }).join('');

    body.innerHTML = [
      '<div class="mdb-diff-table-wrap">',
      '  <table class="mdb-diff-table">',
      '    <thead>',
      '      <tr>',
      '        <th class="mdb-diff-col-chk"><input type="checkbox" id="mdb-ai-diff-check-all" aria-label="' + esc(tr('mdbBtnAll', 'All')) + '" /></th>',
      '        <th class="mdb-diff-col-record">' + esc(tr('mdbAiDiffColRecord', 'Record')) + '</th>',
      '        <th class="mdb-diff-col-field">' + esc(tr('mdbAutofillColField', 'Field')) + '</th>',
      '        <th class="mdb-diff-col-risk">' + esc(tr('mdbAiDiffColRisk', 'Risk')) + '</th>',
      '        <th class="mdb-diff-col-reason">' + esc(tr('mdbAiDiffColReason', 'Reason')) + '</th>',
      '        <th class="mdb-diff-col-cur">' + esc(tr('mdbAiDiffCurrent', 'Current')) + '</th>',
      '        <th class="mdb-diff-col-sug">' + esc(tr('mdbAiDiffSuggested', 'Suggested (editable)')) + '</th>',
      '      </tr>',
      '    </thead>',
      '    <tbody>' + rowsHtml + '</tbody>',
      '  </table>',
      '</div>'
    ].join('');
    syncHeaderCheck();
    updateFooterCounts();
  }

  async function applyBatch(items) {
    if (!items || !items.length) return;
    const applySafeBtn = $('mdb-ai-diff-apply-safe');
    const applySelBtn = $('mdb-ai-diff-apply-sel');
    if (applySafeBtn) applySafeBtn.disabled = true;
    if (applySelBtn) applySelBtn.disabled = true;

    let applied = 0;
    let failed = 0;
    const eng = global.MdbDatabaseVerifier;

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const val = STATE.edits.has(it.id) ? STATE.edits.get(it.id) : it.suggestedValue;
      let ok = false;
      try {
        if (typeof STATE.onApply === 'function') {
          const r = await STATE.onApply(it, val);
          ok = Boolean(r && r.ok !== false);
        } else if (eng && typeof eng.applyIssueFix === 'function') {
          const r = await eng.applyIssueFix(it.id, val);
          ok = Boolean(r && r.ok);
        }
      } catch (_) {
        ok = false;
      }
      if (ok) applied++;
      else failed++;
    }

    if (typeof global.showToast === 'function') {
      const msg = tr('mdbAiDiffApplied', 'Applied AI suggestions') + ': ' + applied + (failed ? (' (' + failed + ' failed)') : '');
      global.showToast(msg, failed > 0 && applied === 0);
    }
    close();
  }

  function open(items, options) {
    ensureMounted();
    const opts = options || {};
    STATE.items = Array.isArray(items) ? items.filter(Boolean) : [];
    STATE.selected.clear();
    STATE.edits.clear();
    STATE.filter = 'all';
    STATE.onApply = typeof opts.onApply === 'function' ? opts.onApply : null;

    // Default-select ONLY non-high-risk items that carry a concrete suggestion
    STATE.items.forEach(function (it) {
      if (getRisk(it) !== 'high' && it.suggestedValue !== null && it.suggestedValue !== undefined && formatVal(it.suggestedValue).trim() !== '') {
        STATE.selected.add(it.id);
      }
    });

    const titleEl = $('mdb-ai-diff-title');
    if (titleEl) {
      titleEl.textContent = opts.title || tr('mdbAiDiffTitle', 'Review AI Suggestions');
    }

    const bg = $('mdb-ai-diff-bg');
    if (bg) {
      bg.querySelectorAll('[data-diff-filter]').forEach(function (el) {
        el.classList.toggle('is-active', el.getAttribute('data-diff-filter') === 'all');
      });
    }
    renderList();
    if (_isDetached()) {
      global.SidePanelController.detach(SP_APP_ID, SP_PANEL_ID);
      return;
    }
    if (bg) bg.classList.remove('hidden');
  }

  function close() {
    if (_isDetached()) {
      global.SidePanelController.reattach(SP_APP_ID, SP_PANEL_ID, true);
      return;
    }
    const bg = $('mdb-ai-diff-bg');
    if (bg) bg.classList.add('hidden');
  }

  global.MdbAiDiffModal = { open, close };
})(typeof globalThis !== 'undefined' ? globalThis : (typeof window !== 'undefined' ? window : this));
