/**
 * js/shared/import-ai-ui.js
 * Reusable Light Neobrutalist modals & progress UI for Import Studio AI features.
 * Shared across Import Wizard, Data Studio Converter, and Administrative Groups.
 */
(function (root) {
  'use strict';

  function _t(key, fallback, vars) {
    var txt = fallback || key;
    try {
      if (root.i18n && typeof root.i18n.t === 'function') {
        var v = root.i18n.t(key);
        if (v && v !== key) txt = v;
      } else if (typeof root.t === 'function') {
        var v2 = root.t(key);
        if (v2 && v2 !== key) txt = v2;
      }
    } catch (_) {}
    if (vars && typeof vars === 'object') {
      Object.keys(vars).forEach(function (k) {
        txt = txt.replace(new RegExp('\\{' + k + '\\}', 'g'), String(vars[k]));
      });
    }
    return txt;
  }

  function _esc(str) {
    return String(str === undefined || str === null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function _iconPath(name) {
    var p = (typeof location !== 'undefined' && location.pathname) ? location.pathname : '';
    var prefix = /\/pages\//i.test(p) ? '../assets/icons/' : 'assets/icons/';
    return prefix + name;
  }

  function _toast(msg, isError) {
    if (typeof root.showToast === 'function') {
      root.showToast(msg, Boolean(isError));
    }
  }

  function _guardAvailable() {
    if (!root.ImportAI || !root.ImportAI.isAvailable()) {
      _toast(_t('importAiDisabled', 'Enable AI Data Processing (Import Studio) in General Config -> Developer & Beta Features.'), true);
      return false;
    }
    return true;
  }

  function _mountWarningBanner(container, profile) {
    if (!container || !root.AiWarningBanner || typeof root.AiWarningBanner.render !== 'function') return;
    try {
      root.AiWarningBanner.render(container, { taskProfile: profile || 'structured-generator', compact: true });
    } catch (_) {}
  }

  function _createModalShell(titleText, onClose) {
    var overlay = document.createElement('div');
    overlay.className = 'iai-modal-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');

    var box = document.createElement('div');
    box.className = 'iai-modal-box';

    var hd = document.createElement('div');
    hd.className = 'iai-modal-hd';
    hd.innerHTML =
      '<div class="iai-modal-title-wrap">' +
        '<img src="' + _iconPath('sparkles.svg') + '" alt="">' +
        '<h3 class="iai-modal-title">' + _esc(titleText) + '</h3>' +
      '</div>' +
      '<button type="button" class="iai-modal-close" aria-label="' + _esc(_t('importAiClose', 'Close')) + '">' +
        '<img src="' + _iconPath('close.svg') + '" alt="">' +
      '</button>';

    var body = document.createElement('div');
    body.className = 'iai-modal-body';

    var ft = document.createElement('div');
    ft.className = 'iai-modal-ft';

    box.appendChild(hd);
    box.appendChild(body);
    box.appendChild(ft);
    overlay.appendChild(box);
    document.body.appendChild(overlay);

    function close() {
      if (typeof onClose === 'function') onClose();
      overlay.remove();
    }

    hd.querySelector('.iai-modal-close').addEventListener('click', close);
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) close();
    });
    document.addEventListener('keydown', function onKey(e) {
      if (!document.body.contains(overlay)) {
        document.removeEventListener('keydown', onKey);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    });

    return { overlay: overlay, body: body, footer: ft, close: close };
  }

  function _createProgressBlock() {
    var wrap = document.createElement('div');
    wrap.className = 'iai-progress-wrap';
    wrap.innerHTML =
      '<div class="iai-progress-track"><div class="iai-progress-fill"></div></div>' +
      '<div class="iai-progress-text"></div>';
    var fill = wrap.querySelector('.iai-progress-fill');
    var label = wrap.querySelector('.iai-progress-text');
    return {
      el: wrap,
      update: function (ratio, text) {
        wrap.classList.add('visible');
        var clamped = Math.max(0, Math.min(1, Number(ratio) || 0));
        fill.style.transform = 'scaleX(' + clamped.toFixed(3) + ')';
        label.textContent = text || '';
      },
      hide: function () {
        wrap.classList.remove('visible');
      }
    };
  }

  /**
   * Modal 1: Extract structured rows from pasted text or .txt / .md / .pdf file
   */
  function openExtractModal(options) {
    if (!_guardAvailable()) return;
    var opts = options || {};
    var fields = Array.isArray(opts.fields) ? opts.fields : [];
    var activeAbort = null;
    var lastResult = null;

    var shell = _createModalShell(opts.title || _t('importAiExtractTitle', 'AI Extract Structured Rows'), function () {
      if (activeAbort) activeAbort.abort();
    });

    var warnHost = document.createElement('div');
    shell.body.appendChild(warnHost);
    _mountWarningBanner(warnHost, 'structured-generator');

    var desc = document.createElement('p');
    desc.className = 'iai-modal-desc';
    desc.textContent = _t('importAiExtractDesc', 'Paste raw text or load a .txt, .md, or .pdf file to extract structured rows matching the target schema.');
    shell.body.appendChild(desc);

    var fileRow = document.createElement('div');
    fileRow.className = 'iai-row-between';
    fileRow.innerHTML =
      '<label class="iai-field-label" style="margin:0;">' + _esc(_t('importAiExtractPlaceholder', 'Paste raw text below:')) + '</label>' +
      '<div>' +
        '<input type="file" accept=".txt,.md,.markdown,.csv,.pdf" style="display:none;" class="iai-file-input">' +
        '<button type="button" class="iai-btn iai-btn-sm iai-load-file-btn">' +
          '<img src="' + _iconPath('upload.svg') + '" alt="">' +
          '<span>' + _esc(_t('importAiExtractLoadFile', 'Load Text / Doc File')) + '</span>' +
        '</button>' +
      '</div>';
    shell.body.appendChild(fileRow);

    var textarea = document.createElement('textarea');
    textarea.className = 'iai-textarea';
    textarea.placeholder = _t('importAiExtractPlaceholder', 'Paste raw roster, vocabulary list, quiz questions, or notes here...');
    if (opts.initialText) textarea.value = String(opts.initialText);
    shell.body.appendChild(textarea);

    var hintWrap = document.createElement('div');
    hintWrap.innerHTML =
      '<label class="iai-field-label">' + _esc(_t('importAiExtractHintLabel', 'Optional instruction / context')) + '</label>' +
      '<input type="text" class="iai-input iai-hint-input" placeholder="' + _esc(_t('importAiExtractHintPlaceholder', 'e.g. Extract student names, class, and birth date; ignore header notes.')) + '">';
    shell.body.appendChild(hintWrap);

    var prog = _createProgressBlock();
    shell.body.appendChild(prog.el);

    var previewHost = document.createElement('div');
    shell.body.appendChild(previewHost);

    var fileInput = fileRow.querySelector('.iai-file-input');
    fileRow.querySelector('.iai-load-file-btn').addEventListener('click', function () { fileInput.click(); });
    fileInput.addEventListener('change', async function () {
      var file = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (!file) return;
      try {
        var ext = (file.name || '').split('.').pop().toLowerCase();
        if (ext === 'pdf') {
          if (root.ImportUtils && typeof root.ImportUtils.extractPdfText === 'function') {
            textarea.value = await root.ImportUtils.extractPdfText(file);
          } else if (root.DocumentWordbankExtractor && typeof root.DocumentWordbankExtractor.extractRawTextFromFile === 'function') {
            var rawRes = await root.DocumentWordbankExtractor.extractRawTextFromFile(file);
            textarea.value = rawRes.text || '';
          } else if (root.ImportUtils && typeof root.ImportUtils.parseFile === 'function') {
            var pdfParsed = await root.ImportUtils.parseFile(file);
            if (!pdfParsed || !pdfParsed.ok) throw new Error((pdfParsed && pdfParsed.error) || 'Failed to extract text from PDF.');
            var rows = pdfParsed.rawRows || [pdfParsed.headers || []].concat(pdfParsed.rows || []);
            textarea.value = rows.map(function (r) { return (r || []).join(' | ').trim(); }).filter(Boolean).join('\n');
          } else {
            throw new Error('PDF text extraction is not available on this page.');
          }
        } else {
          textarea.value = await file.text();
        }
      } catch (err) {
        _toast(String(err && err.message ? err.message : err), true);
      }
    });

    var btnCancel = document.createElement('button');
    btnCancel.type = 'button';
    btnCancel.className = 'iai-btn';
    btnCancel.textContent = _t('importAiCancel', 'Cancel');
    btnCancel.addEventListener('click', function () { shell.close(); });

    var btnStop = document.createElement('button');
    btnStop.type = 'button';
    btnStop.className = 'iai-btn iai-btn-danger';
    btnStop.style.display = 'none';
    btnStop.innerHTML = '<img src="' + _iconPath('stop.svg') + '" alt=""><span>' + _esc(_t('importAiStop', 'Stop')) + '</span>';
    btnStop.addEventListener('click', function () {
      if (activeAbort) activeAbort.abort();
    });

    var btnRun = document.createElement('button');
    btnRun.type = 'button';
    btnRun.className = 'iai-btn iai-btn-accent';
    btnRun.innerHTML = '<img src="' + _iconPath('sparkles.svg') + '" alt=""><span>' + _esc(_t('importAiExtractRun', 'Extract Rows')) + '</span>';

    var btnUse = document.createElement('button');
    btnUse.type = 'button';
    btnUse.className = 'iai-btn iai-btn-success';
    btnUse.style.display = 'none';
    btnUse.innerHTML = '<img src="' + _iconPath('check.svg') + '" alt=""><span>' + _esc(_t('importAiExtractUse', 'Use Extracted Rows')) + '</span>';

    btnRun.addEventListener('click', async function () {
      var rawText = textarea.value.trim();
      if (!rawText) {
        _toast(_t('importAiExtractEmpty', 'Please paste or load some text first.'), true);
        return;
      }
      var hint = hintWrap.querySelector('.iai-hint-input').value.trim();
      activeAbort = new AbortController();
      btnRun.disabled = true;
      btnStop.style.display = '';
      btnUse.style.display = 'none';
      previewHost.innerHTML = '';
      prog.update(0.08, _t('importAiProcessing', 'Processing with local AI...'));

      var res = await root.ImportAI.extractRowsFromText(rawText, fields, {
        instruction: hint,
        signal: activeAbort.signal,
        onProgress: function (p) {
          prog.update(
            p.current / Math.max(1, p.total),
            _t('importAiExtractStatus', 'Chunk {current} / {total} — {count} row(s) extracted', {
              current: p.current,
              total: p.total,
              count: p.extractedCount
            })
          );
        }
      });

      activeAbort = null;
      btnRun.disabled = false;
      btnStop.style.display = 'none';

      if (res && res.aborted) {
        prog.hide();
        return;
      }
      if (!res || !res.ok) {
        prog.hide();
        _toast((res && res.error) || 'Extraction failed', true);
        return;
      }
      lastResult = res;
      prog.update(1, res.rows.length + ' row(s) ready.');
      if (!res.rows.length) {
        previewHost.innerHTML = '<div class="iai-status-empty">' + _esc(_t('importAiNoChanges', 'No changes suggested by AI.')) + '</div>';
        return;
      }

      var maxPrev = Math.min(res.rows.length, 20);
      var head = '<tr>' + res.headers.map(function (h) { return '<th>' + _esc(h) + '</th>'; }).join('') + '</tr>';
      var body = '';
      for (var i = 0; i < maxPrev; i++) {
        body += '<tr>' + res.rows[i].map(function (c) { return '<td>' + _esc(c) + '</td>'; }).join('') + '</tr>';
      }
      previewHost.innerHTML = '<div class="iai-table-wrap"><table class="iai-table"><thead>' + head + '</thead><tbody>' + body + '</tbody></table></div>';
      btnUse.style.display = '';
    });

    btnUse.addEventListener('click', function () {
      if (lastResult && typeof opts.onExtracted === 'function') {
        opts.onExtracted(lastResult);
      }
      shell.close();
    });

    shell.footer.appendChild(btnCancel);
    shell.footer.appendChild(btnStop);
    shell.footer.appendChild(btnRun);
    shell.footer.appendChild(btnUse);
  }

  /**
   * Modal 2: Clean & Enrich rows with before/after diff review
   */
  function openCleanEnrichModal(options) {
    if (!_guardAvailable()) return;
    var opts = options || {};
    var rows = Array.isArray(opts.rows) ? opts.rows : [];
    var fields = Array.isArray(opts.fields) ? opts.fields : [];
    if (!rows.length) {
      _toast(_t('importAiErrNoRows', 'No rows available to process.'), true);
      return;
    }

    var activeAbort = null;
    var proposedChanges = [];

    var shell = _createModalShell(_t('importAiCleanTitle', 'AI Clean & Enrich Rows'), function () {
      if (activeAbort) activeAbort.abort();
    });

    var warnHost = document.createElement('div');
    shell.body.appendChild(warnHost);
    _mountWarningBanner(warnHost, 'quick-vocab');

    var desc = document.createElement('p');
    desc.className = 'iai-modal-desc';
    desc.textContent = _t('importAiCleanDesc', 'Normalize formatting or fill missing fields using the local AI. Review every change before applying.');
    shell.body.appendChild(desc);

    var modeWrap = document.createElement('div');
    modeWrap.innerHTML =
      '<label class="iai-field-label">' + _esc(_t('importAiCleanModeLabel', 'Processing mode')) + '</label>' +
      '<select class="iai-select iai-mode-select">' +
        '<option value="both">' + _esc(_t('importAiCleanModeBoth', 'Both (Clean + Enrich)')) + '</option>' +
        '<option value="clean">' + _esc(_t('importAiCleanModeClean', 'Clean & Normalize')) + '</option>' +
        '<option value="enrich">' + _esc(_t('importAiCleanModeEnrich', 'Fill Missing / Enrich')) + '</option>' +
      '</select>';
    shell.body.appendChild(modeWrap);

    var fieldsWrap = document.createElement('div');
    var fieldsLabel = document.createElement('label');
    fieldsLabel.className = 'iai-field-label';
    fieldsLabel.textContent = _t('importAiCleanFieldsLabel', 'Target fields');
    fieldsWrap.appendChild(fieldsLabel);
    var chips = document.createElement('div');
    chips.className = 'iai-field-chips';
    fields.forEach(function (f) {
      var lbl = document.createElement('label');
      lbl.className = 'iai-chip';
      var fText = f.label || (f.i18nKey ? _t(f.i18nKey, f.key) : f.key);
      lbl.innerHTML = '<input type="checkbox" checked value="' + _esc(f.key) + '"><span>' + _esc(fText) + '</span>';
      chips.appendChild(lbl);
    });
    fieldsWrap.appendChild(chips);
    shell.body.appendChild(fieldsWrap);

    var promptWrap = document.createElement('div');
    promptWrap.innerHTML =
      '<label class="iai-field-label">' + _esc(_t('importAiCleanPromptLabel', 'Optional instruction')) + '</label>' +
      '<input type="text" class="iai-input iai-prompt-input" placeholder="' + _esc(_t('importAiCleanPromptPlaceholder', 'e.g. Split full name into first/last, format dates as YYYY-MM-DD, add French translation.')) + '">';
    shell.body.appendChild(promptWrap);

    var prog = _createProgressBlock();
    shell.body.appendChild(prog.el);

    var diffHost = document.createElement('div');
    shell.body.appendChild(diffHost);

    var btnCancel = document.createElement('button');
    btnCancel.type = 'button';
    btnCancel.className = 'iai-btn';
    btnCancel.textContent = _t('importAiCancel', 'Cancel');
    btnCancel.addEventListener('click', function () { shell.close(); });

    var btnStop = document.createElement('button');
    btnStop.type = 'button';
    btnStop.className = 'iai-btn iai-btn-danger';
    btnStop.style.display = 'none';
    btnStop.innerHTML = '<img src="' + _iconPath('stop.svg') + '" alt=""><span>' + _esc(_t('importAiStop', 'Stop')) + '</span>';
    btnStop.addEventListener('click', function () { if (activeAbort) activeAbort.abort(); });

    var btnRun = document.createElement('button');
    btnRun.type = 'button';
    btnRun.className = 'iai-btn iai-btn-accent';
    btnRun.innerHTML = '<img src="' + _iconPath('sparkles.svg') + '" alt=""><span>' + _esc(_t('importAiCleanRun', 'Analyze Rows')) + '</span>';

    var btnApply = document.createElement('button');
    btnApply.type = 'button';
    btnApply.className = 'iai-btn iai-btn-success';
    btnApply.style.display = 'none';
    btnApply.innerHTML = '<img src="' + _iconPath('check.svg') + '" alt=""><span>' + _esc(_t('importAiApply', 'Apply Selected')) + '</span>';

    btnRun.addEventListener('click', async function () {
      var mode = modeWrap.querySelector('.iai-mode-select').value;
      var targetFields = Array.prototype.slice.call(chips.querySelectorAll('input:checked')).map(function (el) { return el.value; });
      var instruction = promptWrap.querySelector('.iai-prompt-input').value.trim();

      activeAbort = new AbortController();
      btnRun.disabled = true;
      btnStop.style.display = '';
      btnApply.style.display = 'none';
      diffHost.innerHTML = '';
      prog.update(0.08, _t('importAiProcessing', 'Processing with local AI...'));

      var res = await root.ImportAI.cleanAndEnrichRows(rows, fields, {
        mode: mode,
        targetFields: targetFields,
        instruction: instruction,
        signal: activeAbort.signal,
        onProgress: function (p) {
          prog.update(
            p.current / Math.max(1, p.total),
            _t('importAiCleanProgress', 'Batch {current} / {total} — {changes} change(s) proposed', {
              current: p.current,
              total: p.total,
              changes: p.changeCount
            })
          );
        }
      });

      activeAbort = null;
      btnRun.disabled = false;
      btnStop.style.display = 'none';

      if (res && res.aborted) {
        prog.hide();
        return;
      }
      if (!res || !res.ok) {
        prog.hide();
        _toast((res && res.error) || 'AI processing failed', true);
        return;
      }

      proposedChanges = res.changes || [];
      prog.update(1, proposedChanges.length + ' change(s) proposed.');
      if (!proposedChanges.length) {
        diffHost.innerHTML = '<div class="iai-status-empty">' + _esc(_t('importAiNoChanges', 'No changes suggested by AI.')) + '</div>';
        return;
      }

      var rowsHtml = proposedChanges.map(function (ch, idx) {
        return '<tr>' +
          '<td><input type="checkbox" class="iai-diff-chk" data-idx="' + idx + '" checked></td>' +
          '<td>#' + (ch.rowIdx + 1) + '</td>' +
          '<td>' + _esc(ch.fieldKey) + '</td>' +
          '<td class="iai-diff-before">' + _esc(ch.before || '(empty)') + '</td>' +
          '<td class="iai-diff-after">' + _esc(ch.after) + '</td>' +
        '</tr>';
      }).join('');

      diffHost.innerHTML =
        '<div class="iai-table-wrap"><table class="iai-table">' +
          '<thead><tr>' +
            '<th style="width:28px;"></th>' +
            '<th>' + _esc(_t('importAiCleanColRow', 'Row')) + '</th>' +
            '<th>' + _esc(_t('importAiCleanColField', 'Field')) + '</th>' +
            '<th>' + _esc(_t('importAiCleanColBefore', 'Before')) + '</th>' +
            '<th>' + _esc(_t('importAiCleanColAfter', 'After')) + '</th>' +
          '</tr></thead>' +
          '<tbody>' + rowsHtml + '</tbody>' +
        '</table></div>';
      btnApply.style.display = '';
    });

    btnApply.addEventListener('click', function () {
      var selected = [];
      diffHost.querySelectorAll('.iai-diff-chk:checked').forEach(function (chk) {
        var idx = parseInt(chk.getAttribute('data-idx'), 10);
        if (!isNaN(idx) && proposedChanges[idx]) selected.push(proposedChanges[idx]);
      });
      if (typeof opts.onApply === 'function') opts.onApply(selected);
      _toast(_t('importAiAppliedChanges', 'Applied {count} AI change(s).', { count: selected.length }));
      shell.close();
    });

    shell.footer.appendChild(btnCancel);
    shell.footer.appendChild(btnStop);
    shell.footer.appendChild(btnRun);
    shell.footer.appendChild(btnApply);
  }

  /**
   * Modal 3: Fuzzy Conflict & Duplicate Advisor
   */
  function openConflictAdviceModal(options) {
    if (!_guardAvailable()) return;
    var opts = options || {};
    var suggestions = Array.isArray(opts.suggestions) ? opts.suggestions : [];

    var shell = _createModalShell(_t('importAiDupTitle', 'AI Conflict & Duplicate Advisor'));

    var desc = document.createElement('p');
    desc.className = 'iai-modal-desc';
    desc.textContent = _t('importAiDupDesc', 'Review near-duplicate records found using fuzzy matching and local AI.');
    shell.body.appendChild(desc);

    var tableHost = document.createElement('div');
    shell.body.appendChild(tableHost);

    if (!suggestions.length) {
      tableHost.innerHTML = '<div class="iai-status-empty">' + _esc(_t('importAiNoDuplicates', 'No near-duplicates detected.')) + '</div>';
    } else {
      var body = suggestions.map(function (s, idx) {
        return '<tr>' +
          '<td><input type="checkbox" class="iai-dup-chk" data-idx="' + idx + '" checked></td>' +
          '<td>' + _esc(s.incomingLabel) + '</td>' +
          '<td>' + _esc(s.existingLabel) + '</td>' +
          '<td>' + _esc(s.confidence + '%') + '</td>' +
          '<td>' +
            '<select class="iai-select iai-dup-dec" data-idx="' + idx + '" style="padding:3px 6px;font-size:0.74rem;">' +
              '<option value="skip"' + (s.recommendedDecision === 'skip' ? ' selected' : '') + '>' + _esc(_t('importConflictSkip', 'Skip')) + '</option>' +
              '<option value="overwrite"' + (s.recommendedDecision === 'overwrite' ? ' selected' : '') + '>' + _esc(_t('importConflictOverwrite', 'Overwrite')) + '</option>' +
              '<option value="new"' + (s.recommendedDecision === 'new' ? ' selected' : '') + '>' + _esc(_t('importConflictNew', 'As new')) + '</option>' +
            '</select>' +
          '</td>' +
          '<td>' + _esc(s.reason) + '</td>' +
        '</tr>';
      }).join('');

      tableHost.innerHTML =
        '<div class="iai-table-wrap"><table class="iai-table">' +
          '<thead><tr>' +
            '<th style="width:28px;"></th>' +
            '<th>' + _esc(_t('importAiDupColIncoming', 'Incoming Row')) + '</th>' +
            '<th>' + _esc(_t('importAiDupColExisting', 'Existing Match')) + '</th>' +
            '<th>' + _esc(_t('importAiDupColConfidence', 'Confidence')) + '</th>' +
            '<th>' + _esc(_t('importAiDupColDecision', 'Suggested Action')) + '</th>' +
            '<th>' + _esc(_t('importAiDupColReason', 'Reason')) + '</th>' +
          '</tr></thead>' +
          '<tbody>' + body + '</tbody>' +
        '</table></div>';
    }

    var btnClose = document.createElement('button');
    btnClose.type = 'button';
    btnClose.className = 'iai-btn';
    btnClose.textContent = _t('importAiClose', 'Close');
    btnClose.addEventListener('click', function () { shell.close(); });
    shell.footer.appendChild(btnClose);

    if (suggestions.length) {
      var btnApply = document.createElement('button');
      btnApply.type = 'button';
      btnApply.className = 'iai-btn iai-btn-success';
      btnApply.innerHTML = '<img src="' + _iconPath('check.svg') + '" alt=""><span>' + _esc(_t('importAiApply', 'Apply Selected')) + '</span>';
      btnApply.addEventListener('click', function () {
        var accepted = [];
        tableHost.querySelectorAll('.iai-dup-chk:checked').forEach(function (chk) {
          var idx = parseInt(chk.getAttribute('data-idx'), 10);
          var sel = tableHost.querySelector('.iai-dup-dec[data-idx="' + idx + '"]');
          if (!isNaN(idx) && suggestions[idx]) {
            accepted.push(Object.assign({}, suggestions[idx], {
              decision: sel ? sel.value : suggestions[idx].recommendedDecision
            }));
          }
        });
        if (typeof opts.onApply === 'function') opts.onApply(accepted);
        _toast(_t('importAiAppliedDecisions', 'Applied {count} duplicate decision(s).', { count: accepted.length }));
        shell.close();
      });
      shell.footer.appendChild(btnApply);
    }
  }

  root.ImportAiUI = {
    openExtractModal: openExtractModal,
    openCleanEnrichModal: openCleanEnrichModal,
    openConflictAdviceModal: openConflictAdviceModal,
    renderConflictAdviceModal: openConflictAdviceModal
  };
})(typeof window !== 'undefined' ? window : this);
