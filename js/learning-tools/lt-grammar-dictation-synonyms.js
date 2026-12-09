    // ================================================================
    // DICTATION GAME
    // ================================================================

    let dictSelectedId = null;   // currently selected text id
    let dictDifficulty = 'easy'; // 'easy' | 'medium' | 'hard'
    let dictHiddenWords = [];     // array of { index, word, clean } for each hidden slot
    let dictChecked = false;      // whether Check All has been pressed
    let dictLastFocusedInput = null;

    function _dictGetActiveEntry() {
      const bank = (typeof dictationBank !== 'undefined') ? dictationBank : [];
      return bank.find(t => t.id === dictSelectedId) || null;
    }

    function _dictGetRate() {
      const sel = document.getElementById('dict-tts-rate');
      return sel ? (parseFloat(sel.value) || 0.9) : 0.9;
    }

    function dictSpeakFullText() {
      const entry = _dictGetActiveEntry();
      if (!entry || !entry.text) return;
      if (typeof window.speechSynthesis !== 'undefined' && window.speechSynthesis.speaking) {
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
          return;
        }
        window.speechSynthesis.pause();
        return;
      }
      ltSpeakWord(entry.text, _dictGetRate());
    }

    function dictSpeakCurrentSentence() {
      const entry = _dictGetActiveEntry();
      if (!entry || !entry.text) return;
      const sentences = entry.text.match(/[^.!?]+[.!?]*/g) || [entry.text];
      const activeInput = dictLastFocusedInput
        || document.querySelector('.dict-input:focus')
        || Array.from(document.querySelectorAll('.dict-input')).find(inp => !inp.value.trim())
        || document.querySelector('.dict-input');
      if (!activeInput) {
        ltSpeakWord(sentences[0], _dictGetRate());
        return;
      }
      const allInputs = Array.from(document.querySelectorAll('.dict-input'));
      const ratio = allInputs.length > 0 ? Math.max(0, allInputs.indexOf(activeInput)) / allInputs.length : 0;
      const sentIdx = Math.min(sentences.length - 1, Math.floor(ratio * sentences.length));
      ltSpeakWord(sentences[sentIdx] || entry.text, _dictGetRate());
    }

    function dictStopSpeech() {
      if (typeof window.speechSynthesis !== 'undefined') {
        try { window.speechSynthesis.cancel(); } catch (e) { }
      }
    }

    function dictRenderPresenterPreview() {
      const section = document.getElementById('dictation-section');
      if (!section) return;
      const presenterPreview = ltIsPresenterPreviewActive('dictation-section');
      section.classList.toggle('dict-presenter-preview', presenterPreview);
      section.querySelectorAll('.dict-word-hidden').forEach(wrapper => {
        wrapper.classList.toggle('dict-presenter-answer', presenterPreview);
      });
    }

    // Difficulty → hidden word percentage
    const DICT_RATES = { easy: 0.10, medium: 0.50, hard: 0.90 };

    // ---- Initialisation (called when entering the section) ----
    function dictInit() {
      dictStopSpeech();
      document.getElementById('dict-setup-area').style.display = 'block';
      document.getElementById('dict-game-area').style.display = 'none';
      dictRenderSetup();
      dictRenderPresenterPreview();
      renderGameTeamUI();
    }

    // ---- Populate theme filter from dictationBank ----
    function dictPopulateThemeFilter() {
      const sel = document.getElementById('dict-filter-theme');
      if (!sel || sel.options.length > 1) return;
      const themes = [...new Set((dictationBank || []).flatMap(t => getItemThemes(t)))].sort();
      themes.forEach(th => {
        const opt = document.createElement('option');
        opt.value = th; opt.textContent = th;
        sel.appendChild(opt);
      });
    }

    // ---- Render text-selection cards ----
    function dictRenderSetup() {
      const grid = document.getElementById('dict-setup-grid');
      const lvl = document.getElementById('dict-filter-level').value;
      const theme = document.getElementById('dict-filter-theme').value;

      const LEVEL_ORDER = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
      const bank = (typeof dictationBank !== 'undefined') ? dictationBank : [];
      const filtered = bank.filter(t => {
        if (lvl !== 'all' && t.level !== lvl) return false;
        if (theme !== 'all' && !getItemThemes(t).includes(theme)) return false;
        return true;
      }).sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level));

      grid.innerHTML = '';
      if (filtered.length === 0) {
        grid.innerHTML = '<p class="dict-no-results">No texts match these filters.</p>';
        return;
      }

      filtered.forEach(t => {
        const card = document.createElement('div');
        card.className = 'dict-text-card' + (dictSelectedId === t.id ? ' selected' : '');
        card.innerHTML = `
          <div class="dict-card-title">${t.title}</div>
          <div class="dict-card-meta">
            <span>${t.level}</span>
            <span>${getItemThemes(t).join(', ') || '—'}</span>
          </div>
          <div class="dict-card-preview">${t.text}</div>
        `;
        card.onclick = () => {
          dictSelectedId = t.id;
          document.querySelectorAll('.dict-text-card').forEach(c => c.classList.remove('selected'));
          card.classList.add('selected');
        };
        grid.appendChild(card);
      });
    }

    // ---- Difficulty selection ----
    function dictSetDifficulty(diff) {
      dictDifficulty = diff;
      document.querySelectorAll('.dict-diff-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.diff === diff);
      });
    }

    // ---- Start the game ----
    function dictStartGame() {
      const bank = (typeof dictationBank !== 'undefined') ? dictationBank : [];
      if (!dictSelectedId) {
        const lvl = document.getElementById('dict-filter-level').value;
        const theme = document.getElementById('dict-filter-theme').value;
        const filtered = bank.filter(t => {
          if (lvl !== 'all' && t.level !== lvl) return false;
          if (theme !== 'all' && !getItemThemes(t).includes(theme)) return false;
          return true;
        });
        if (filtered.length === 0) { showToast('Please select a text first.'); return; }
        dictSelectedId = filtered[Math.floor(Math.random() * filtered.length)].id;
      }

      const entry = bank.find(t => t.id === dictSelectedId);
      if (!entry) { showToast('Text not found. Please try again.', true); return; }

      dictChecked = false;
      dictHiddenWords = [];
      dictLastFocusedInput = null;

      document.getElementById('dict-setup-area').style.display = 'none';
      document.getElementById('dict-game-area').style.display = 'block';

      document.getElementById('dict-game-title').textContent = entry.title;
      const badge = document.getElementById('dict-diff-badge');
      const labels = { easy: 'Easy (10%)', medium: 'Medium (50%)', hard: 'Hard (90%)' };
      badge.textContent = labels[dictDifficulty];

      const metaBadges = document.getElementById('dict-meta-badges');
      metaBadges.innerHTML = `
        <span style="font-size:0.68rem;font-weight:800;letter-spacing:0.8px;text-transform:uppercase;background:#f0f0f0;border:1px solid #ccc;border-radius:3px;padding:2px 7px;color:#555;">${entry.level}</span>
        <span style="font-size:0.68rem;font-weight:800;letter-spacing:0.8px;text-transform:uppercase;background:#f0f0f0;border:1px solid #ccc;border-radius:3px;padding:2px 7px;color:#555;">${entry.theme}</span>
      `;

      document.getElementById('dict-stat-correct').textContent = '0';
      document.getElementById('dict-stat-wrong').textContent = '0';
      document.getElementById('dict-stat-pct').textContent = '—';
      document.getElementById('dict-progress-bar').style.width = '0%';
      document.getElementById('dict-result-box').className = 'dict-result-box';

      dictBuildText(entry.text);

      document.getElementById('dict-stat-total').textContent = dictHiddenWords.length;
      renderGameTeamUI();
    }

    // ---- Tokenise and build the interactive text display ----
    function dictBuildText(rawText) {
      const display = document.getElementById('dict-text-display');
      display.innerHTML = '';
      const presenterPreview = ltIsPresenterPreviewActive('dictation-section');

      const tokens = rawText.split(/(\s+|[.,!?;:'"()\-–—…])/);

      const wordTokenIndices = [];
      tokens.forEach((tok, i) => {
        if (/^[a-zA-Z''\u2019]+$/.test(tok)) wordTokenIndices.push(i);
      });

      const rate = DICT_RATES[dictDifficulty];
      const toHideCount = Math.max(1, Math.round(wordTokenIndices.length * rate));

      const step = wordTokenIndices.length / toHideCount;
      const hiddenTokenIndices = new Set();
      for (let i = 0; i < toHideCount; i++) {
        const idx = Math.min(
          Math.floor(i * step + step * 0.5 + (Math.random() - 0.5) * step * 0.4),
          wordTokenIndices.length - 1
        );
        hiddenTokenIndices.add(wordTokenIndices[Math.max(0, idx)]);
      }

      let hiddenCounter = 0;

      tokens.forEach((tok, i) => {
        if (tok === '' || tok === undefined) return;

        if (wordTokenIndices.includes(i) && hiddenTokenIndices.has(i)) {
          const cleanWord = tok.replace(/[\u2018\u2019]/g, "'").replace(/[^a-zA-Z']/g, '').toLowerCase();
          const slotIdx = hiddenCounter++;

          dictHiddenWords.push({ slotIdx, word: tok, clean: cleanWord });

          const wrapper = document.createElement('span');
          wrapper.className = 'dict-word-hidden' + (presenterPreview ? ' dict-presenter-answer' : '');

          const ghost = document.createElement('span');
          ghost.className = 'dict-ghost';
          ghost.textContent = tok;
          ghost.setAttribute('aria-hidden', 'true');

          const input = document.createElement('input');
          input.type = 'text';
          input.className = 'dict-input';
          input.dataset.slot = slotIdx;
          input.dataset.answer = cleanWord;
          input.autocomplete = 'off';
          input.autocorrect = 'off';
          input.spellcheck = false;
          const charWidth = Math.max(34, Math.ceil(tok.length * 13) + 12);
          input.style.width = charWidth + 'px';
          input.style.minWidth = charWidth + 'px';
          ghost.style.minWidth = charWidth + 'px';

          input.addEventListener('focus', () => {
            dictLastFocusedInput = input;
          });
          input.addEventListener('keydown', e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              const inputs = document.querySelectorAll('.dict-input:not(.dict-revealed)');
              const idx = [...inputs].indexOf(e.target);
              if (idx < inputs.length - 1) inputs[idx + 1].focus();
            }
          });

          wrapper.appendChild(ghost);
          wrapper.appendChild(input);
          display.appendChild(wrapper);

        } else {
          const span = document.createElement('span');
          span.className = 'dict-word-visible';
          span.textContent = tok;
          display.appendChild(span);
        }
      });
    }

    // ---- Check all answers ----
    function dictCheckAll() {
      const wasAlreadyChecked = dictChecked;
      dictChecked = true;
      let correct = 0;
      let wrong = 0;

      document.querySelectorAll('.dict-input').forEach(input => {
        if (input.classList.contains('dict-revealed')) return;
        const userVal = input.value.trim().toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[^a-z']/g, '');
        const answer = input.dataset.answer;
        input.classList.remove('dict-correct', 'dict-wrong');
        if (userVal === answer) {
          input.classList.add('dict-correct');
          correct++;
        } else {
          input.classList.add('dict-wrong');
          wrong++;
        }
      });

      const total = dictHiddenWords.length;
      const pct = total > 0 ? Math.round((correct / total) * 100) : 0;

      document.getElementById('dict-stat-correct').textContent = correct;
      document.getElementById('dict-stat-wrong').textContent = wrong;
      document.getElementById('dict-stat-pct').textContent = pct + '%';
      document.getElementById('dict-progress-bar').style.width = pct + '%';

      if (!wasAlreadyChecked && teams.length > 0 && total > 0) {
        const earnedPts = pct >= 50 ? Math.max(5, Math.round((correct / total) * POINTS_WIN)) : POINTS_WRONG_PENALTY;
        awardPoints(earnedPts);
      }

      const resultBox = document.getElementById('dict-result-box');
      if (pct === 100) {
        resultBox.className = 'dict-result-box visible correct';
        resultBox.textContent = t('perfectScore') + ' ' + total + ' ' + t('wordsCorrect');
      } else if (pct >= 60) {
        resultBox.className = 'dict-result-box visible partial';
        resultBox.textContent = t('goodEffort') + ' ' + correct + '/' + total + ' ' + t('correct') + ' (' + pct + t('keepPractising');
      } else {
        resultBox.className = 'dict-result-box visible wrong';
        resultBox.textContent = t('reviewLabel') + ' ' + correct + '/' + total + ' ' + t('correct') + ' (' + pct + t('tryAgainSuffix');
      }
    }

    // ---- Reveal all answers ----
    function dictRevealAll() {
      const wasChecked = dictChecked;
      document.querySelectorAll('.dict-input').forEach(input => {
        if (input.classList.contains('dict-correct')) return;
        input.value = dictHiddenWords.find(w => w.slotIdx == input.dataset.slot)?.word || input.dataset.answer;
        input.classList.remove('dict-wrong');
        input.classList.add('dict-revealed');
        input.disabled = true;
      });
      if (!wasChecked) {
        dictChecked = true;
        dictCheckAll();
      }
    }

    // ---- Re-hide all — clear inputs and remove reveal/check styling ----
    function dictRehideAll() {
      document.querySelectorAll('.dict-input').forEach(input => {
        input.value = '';
        input.disabled = false;
        input.classList.remove('dict-correct', 'dict-wrong', 'dict-revealed');
      });
      dictChecked = false;
      document.getElementById('dict-stat-correct').textContent = '0';
      document.getElementById('dict-stat-wrong').textContent = '0';
      document.getElementById('dict-stat-pct').textContent = '—';
      document.getElementById('dict-progress-bar').style.width = '0%';
      document.getElementById('dict-result-box').className = 'dict-result-box';
      const first = document.querySelector('.dict-input');
      if (first) first.focus();
    }

    // ---- Reset — go back to setup ----
    function dictReset() {
      dictStopSpeech();
      dictSelectedId = null;
      dictHiddenWords = [];
      dictChecked = false;
      document.getElementById('dict-game-area').style.display = 'none';
      document.getElementById('dict-setup-area').style.display = 'block';
      document.querySelectorAll('.dict-text-card').forEach(c => c.classList.remove('selected'));
      dictRenderPresenterPreview();
    }

    // ================================================================
    // EXPORT — WORD LIST (CSV + JSON)
    // ================================================================

    function exportTimestamp() {
      const d = new Date();
      return d.getFullYear()
        + '-' + String(d.getMonth() + 1).padStart(2, '0')
        + '-' + String(d.getDate()).padStart(2, '0');
    }

    function exportWordListCSV() {
      const words = getFilteredBank().sort((a, b) => a.word.localeCompare(b.word));
      const rows = [['Word', 'IPA', 'Part of Speech', 'Level', 'Theme', 'French', 'Definition', 'Example Sentence']];
      words.forEach(w => {
        rows.push([
          w.word, w.ipa || '', w.partOfSpeech || '', w.level || '', getItemThemes(w).join(', '),
          w.french || '', _allVals(w.definition).join(' / ').replace(/"/g, '""'), _allVals(w.exampleSentence).join(' / ').replace(/"/g, '""')
        ]);
      });
      const csv = rows.map(r => r.map(c => `"${c}"`).join(',')).join('\n');
      downloadFile(`vocabulary_list_${exportTimestamp()}.csv`, csv, 'text/csv');
    }

    function exportWordListTXT() {
      const words = getFilteredBank().sort((a, b) => a.word.localeCompare(b.word));
      const payload = words.map(w => ({
        word: w.word,
        ipa: w.ipa || '',
        partOfSpeech: w.partOfSpeech || '',
        level: w.level || '',
        theme: getItemThemes(w),
        french: w.french || '',
        definition: _allVals(w.definition),
        exampleSentence: _allVals(w.exampleSentence),
        synonyms: Array.isArray(w.synonyms) ? w.synonyms : [],
        antonyms: Array.isArray(w.antonyms) ? w.antonyms : [],
        otherForms: Array.isArray(w.otherForms) ? w.otherForms : []
      }));
      const ts = exportTimestamp();
      downloadFile(`vocabulary_list_${ts}.json`, JSON.stringify(payload, null, 2), 'application/json');
    }

    async function downloadFile(filename, content, mimeType) {
      if (typeof window.saveExportWithDestination === 'function') {
        const isCsv = String(mimeType || '').includes('csv');
        const textOut = isCsv ? ('\uFEFF' + String(content || '')) : String(content || '');
        await window.saveExportWithDestination({
          defaultFilename: filename,
          subdir: 'exports',
          target: 'user',
          text: textOut,
          mimeType: (mimeType || 'text/plain') + ';charset=utf-8',
          title: 'Export Vocabulary List'
        });
        return;
      }
      const bom = mimeType.includes("csv") ? new Uint8Array([0xEF, 0xBB, 0xBF]) : new Uint8Array();
      const blob = new Blob([bom, content], { type: mimeType + ";charset=utf-8" });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      a.click();
      URL.revokeObjectURL(a.href);
    }

    // ================================================================
    // EXPORT — CONSTELLATION AS PNG
    // ================================================================

    async function conExportPNG() {
      const board = document.getElementById('constellation-board');
      const svg = document.getElementById('constellation-svg');
      const nodes = document.querySelectorAll('.con-node');

      if (nodes.length === 0) { showToast('Add some words to the constellation first!'); return; }

      const bw = board.clientWidth;
      const bh = board.clientHeight;

      const scale = window.devicePixelRatio || 1;
      const canvas = document.createElement('canvas');
      canvas.width = bw * scale;
      canvas.height = bh * scale;
      const ctx = canvas.getContext('2d');
      ctx.scale(scale, scale);

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, bw, bh);

      const svgData = new XMLSerializer().serializeToString(svg);
      const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
      const svgUrl = URL.createObjectURL(svgBlob);
      await new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => { ctx.drawImage(img, 0, 0, bw, bh); URL.revokeObjectURL(svgUrl); resolve(); };
        img.onerror = reject;
        img.src = svgUrl;
      });

      const boardRect = board.getBoundingClientRect();
      nodes.forEach(node => {
        const rect = node.getBoundingClientRect();
        const x = rect.left - boardRect.left;
        const y = rect.top - boardRect.top;
        const w = rect.width;
        const h = rect.height;
        const bgColor = node.style.backgroundColor || '#ffffff';
        const fgColor = node.style.color || '#111111';
        const fontSize = parseInt(node.style.fontSize) || 16;

        ctx.fillStyle = bgColor;
        ctx.strokeStyle = '#111111';
        ctx.lineWidth = 2;
        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(x, y, w, h, 4);
        } else {
          ctx.rect(x, y, w, h);
        }
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = fgColor;
        ctx.font = `700 ${fontSize}px 'Segoe UI', Arial, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(node.textContent.trim(), x + w / 2, y + h / 2);
      });

      const ts = exportTimestamp();
      const now = new Date();
      const timeStr = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
      const label = `${ts}  ${timeStr}`;
      ctx.font = '500 12px "Segoe UI", Arial, sans-serif';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillStyle = 'rgba(0,0,0,0.25)';
      ctx.fillText(label, bw - 8, bh - 6);

      canvas.toBlob(async blob => {
        const filename = `word_constellation_${exportTimestamp()}.png`;
        if (typeof window.saveExportWithDestination === 'function' && blob) {
          await window.saveExportWithDestination({
            defaultFilename: filename,
            subdir: 'exports',
            target: 'user',
            blob: blob,
            mimeType: 'image/png',
            title: 'Export Constellation PNG'
          });
          return;
        }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        a.click();
        URL.revokeObjectURL(a.href);
      }, 'image/png');
    }

    // ================================================================
    // SYNONYMS & ANTONYMS GAME
    // ================================================================

    let synWordObj = null;
    let synMode = 'mcq';       // 'mcq' | 'type'
    let synRelation = 'synonym';   // 'synonym' | 'antonym' | 'both'
    let synCurrentRel = 'synonym';  // actual relation for the current round
    let synScore = 0;
    let synStreak = 0;
    let synSeen = 0;
    let synAnswered = false;
    let synCorrectAnswers = [];     // the valid correct words for current question
    let synHintUsed = false;

    function synParseField(val) {
      if (!val) return [];
      if (Array.isArray(val)) return val.map(s => s.trim().toLowerCase()).filter(Boolean);
      return String(val).split(/[,;\/]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
    }

    function synGetPool() {
      const bank = getFilteredBank();
      if (synRelation === 'synonym') return bank.filter(w => synParseField(w.synonyms || w.synonym).length > 0);
      if (synRelation === 'antonym') return bank.filter(w => synParseField(w.antonyms || w.antonym).length > 0);
      return bank.filter(w =>
        synParseField(w.synonyms || w.synonym).length > 0 ||
        synParseField(w.antonyms || w.antonym).length > 0
      );
    }

    function synSetMode(mode) {
      synMode = mode;
      document.querySelectorAll('.syn-tab').forEach(t => t.classList.remove('active'));
      document.getElementById(`syn-tab-${mode}`).classList.add('active');
      document.getElementById('syn-mcq-mode').classList.toggle('hidden', mode !== 'mcq');
      document.getElementById('syn-type-mode').classList.toggle('hidden', mode !== 'type');
      initSynGame();
    }

    function synSetRelation(rel) {
      synRelation = rel;
      document.querySelectorAll('.syn-toggle-btn').forEach(b => b.classList.remove('active-syn', 'active-ant'));
      if (rel === 'synonym') document.getElementById('syn-toggle-syn').classList.add('active-syn');
      else if (rel === 'antonym') document.getElementById('syn-toggle-ant').classList.add('active-ant');
      else { document.getElementById('syn-toggle-both').classList.add('active-syn'); }
      initSynGame();
    }

    let synSelectedDef = '';

    function synToggleDefClue() {
      if (!synWordObj) return;
      const defEl = document.getElementById('syn-def-clue');
      if (!defEl) return;
      const isHidden = defEl.classList.contains('hidden');
      if (isHidden) {
        defEl.textContent = `${t('defLabel')} ${synSelectedDef || _firstVal(synWordObj.definition)}`;
        defEl.classList.remove('hidden');
      } else {
        defEl.classList.add('hidden');
      }
    }

    function initSynGame() {
      const pool = synGetPool();
      const result = document.getElementById('syn-result');
      result.className = 'syn-result-box';
      result.textContent = '';
      const defClueEl = document.getElementById('syn-def-clue');
      if (defClueEl) {
        defClueEl.classList.add('hidden');
        defClueEl.textContent = '';
      }

      if (pool.length === 0) {
        document.getElementById('syn-word').textContent = '—';
        document.getElementById('syn-pos').textContent = '';
        document.getElementById('syn-other').textContent = '';
        document.getElementById('syn-challenge-label').textContent = '';
        document.getElementById('syn-choices').innerHTML = '';
        setCurrentGameWord(null);
        return;
      }

      synAnswered = false;
      synHintUsed = false;
      synWordObj = pickUnused(pool);
      synSelectedDef = _firstVal(synWordObj.definition);
      setCurrentGameWord(synWordObj);
      synSeen++;

      const hasSyn = synParseField(synWordObj.synonyms || synWordObj.synonym).length > 0;
      const hasAnt = synParseField(synWordObj.antonyms || synWordObj.antonym).length > 0;
      if (synRelation === 'both') {
        if (hasSyn && hasAnt) synCurrentRel = Math.random() < 0.5 ? 'synonym' : 'antonym';
        else synCurrentRel = hasSyn ? 'synonym' : 'antonym';
      } else {
        synCurrentRel = synRelation;
      }

      synCorrectAnswers = synCurrentRel === 'synonym'
        ? synParseField(synWordObj.synonyms || synWordObj.synonym)
        : synParseField(synWordObj.antonyms || synWordObj.antonym);
      trackSeenWord(synWordObj, synCurrentRel === 'antonym' ? 'antonyms' : 'synonyms');

      document.getElementById('syn-score').textContent = synScore;
      document.getElementById('syn-streak').textContent = synStreak;
      document.getElementById('syn-seen').textContent = synSeen;
      document.getElementById('syn-word').textContent = synWordObj.word.toLowerCase();
      document.getElementById('syn-pos').textContent = [synWordObj.partOfSpeech, synWordObj.level].filter(Boolean).join(' · ');
      document.getElementById('syn-other').textContent = synWordObj.otherForms || '';

      const label = document.getElementById('syn-challenge-label');
      if (synCurrentRel === 'synonym') {
        label.textContent = t('findSynonymOf');
        label.className = 'syn-challenge-label mode-synonym';
      } else {
        label.textContent = t('findAntonymOf');
        label.className = 'syn-challenge-label mode-antonym';
      }

      if (synMode === 'mcq') {
        synBuildChoices();
      } else {
        const inp = document.getElementById('syn-type-input');
        inp.value = ''; inp.className = 'syn-type-input'; inp.disabled = false; inp.focus();
        const hintBtn = document.getElementById('syn-hint-btn');
        if (hintBtn) { hintBtn.disabled = false; hintBtn.innerHTML = '<img src="../assets/icons/lightbulb.svg" class="btn-icon" alt="" /> ' + t('btnHintShort'); }
        inp.onkeydown = (e) => { if (e.key === 'Enter') synCheckType(); };
        inp.oninput = () => {
          if (!synAnswered && synCorrectAnswers.includes(inp.value.trim().toLowerCase())) {
            synCheckType();
          }
        };
      }
    }

    function synBuildChoices() {
      const container = document.getElementById('syn-choices');
      container.innerHTML = '';

      const correctWord = synCorrectAnswers[Math.floor(Math.random() * synCorrectAnswers.length)];
      const targetPos = synWordObj.partOfSpeech || '';
      const targetWordLower = synWordObj.word.toLowerCase();

      // Prioritize distractors from the active filtered bank (and never leak words from unselected sources)
      const pickDistractorsFromPool = (pool, excludeSet) => {
        const candidates = (Array.isArray(pool) ? pool : []).filter(w => {
          const lw = (w && w.word ? String(w.word) : '').trim().toLowerCase();
          return lw && lw !== targetWordLower && !synCorrectAnswers.includes(lw) && !excludeSet.has(lw);
        });
        const samePos = candidates.filter(w => targetPos && w.partOfSpeech === targetPos).map(w => w.word.trim().toLowerCase());
        const otherPos = candidates.filter(w => !targetPos || w.partOfSpeech !== targetPos).map(w => w.word.trim().toLowerCase());
        const shuffledSame = [...new Set(samePos)].sort(() => Math.random() - 0.5);
        const shuffledOther = [...new Set(otherPos)].sort(() => Math.random() - 0.5);
        return [...shuffledSame, ...shuffledOther];
      };

      const filteredPool = typeof getFilteredBank === 'function' ? getFilteredBank() : vocabBank;
      const distractors = pickDistractorsFromPool(filteredPool, new Set()).slice(0, 3);
      if (distractors.length < 3 && typeof getSourceFilteredBank === 'function') {
        const used = new Set(distractors);
        const more = pickDistractorsFromPool(getSourceFilteredBank(), used).slice(0, 3 - distractors.length);
        distractors.push(...more);
      }

      const choices = [...distractors, correctWord].sort(() => Math.random() - 0.5);

      choices.forEach(word => {
        const btn = document.createElement('button');
        btn.className = 'syn-choice-btn';
        btn.textContent = word;
        btn.onclick = () => synCheckChoice(btn, word);
        container.appendChild(btn);
      });
    }

    function synCheckChoice(btn, chosen) {
      if (synAnswered) return;
      synAnswered = true;
      const isCorrect = synCorrectAnswers.includes(chosen.toLowerCase());

      document.querySelectorAll('.syn-choice-btn').forEach(b => {
        b.disabled = true;
        if (synCorrectAnswers.includes(b.textContent.toLowerCase())) b.classList.add('syn-correct');
        else if (b === btn && !isCorrect) b.classList.add('syn-wrong');
      });

      synShowResult(isCorrect);
    }

    function synCheckType() {
      if (synAnswered) return;
      const inp = document.getElementById('syn-type-input');
      const val = inp.value.trim().toLowerCase();
      if (!val) return;
      const isCorrect = synCorrectAnswers.includes(val);
      synAnswered = true;
      inp.disabled = true;
      inp.className = 'syn-type-input ' + (isCorrect ? 'syn-inp-correct' : 'syn-inp-wrong');
      synShowResult(isCorrect);
    }

    function synRevealHint() {
      if (synHintUsed || synAnswered) return;
      synHintUsed = true;
      awardPoints(POINTS_CLUE_PENALTY);
      const btn = document.getElementById('syn-hint-btn');
      if (btn) { btn.disabled = true; btn.textContent = t('hintShown'); }
      const ans = synCorrectAnswers[0] || '?';
      const hint = ans[0].toUpperCase() + '_'.repeat(ans.length - 1) + ` (${ans.length} letters)`;
      const result = document.getElementById('syn-result');
      result.textContent = `${t('hintLabel')} ${hint}`;
      result.className = 'syn-result-box show syn-res-correct';
    }

    function synRevealAnswer() {
      if (synAnswered) return;
      synAnswered = true;
      awardPoints(POINTS_LOSE);
      synStreak = 0;
      if (synMode === 'type') {
        const inp = document.getElementById('syn-type-input');
        inp.value = synCorrectAnswers[0] || '';
        inp.disabled = true;
        inp.className = 'syn-type-input syn-inp-wrong';
      } else {
        document.querySelectorAll('.syn-choice-btn').forEach(b => {
          b.disabled = true;
          if (synCorrectAnswers.includes(b.textContent.toLowerCase())) b.classList.add('syn-correct');
        });
      }
      document.getElementById('syn-streak').textContent = synStreak;
      const result = document.getElementById('syn-result');
      result.innerHTML = `${synCurrentRel === 'synonym' ? t('synonymLabel') : t('antonymLabel')}(s): <strong>${synCorrectAnswers.join(', ')}</strong>`;
      result.className = 'syn-result-box show syn-res-wrong';
      showFailure(`${t('answerLabel')} ${synCorrectAnswers.join(' / ')}`, () => ltAdvanceTurnOrNext(initSynGame));
    }

    function synShowResult(correct) {
      const result = document.getElementById('syn-result');
      if (correct) {
        synScore += POINTS_WIN;
        synStreak++;
        awardPoints(POINTS_WIN);
        result.innerHTML = `${t('excellent')} ${synCurrentRel === 'synonym' ? t('synonymLabel') : t('antonymLabel')}(s): <strong>${synCorrectAnswers.join(', ')}</strong>`;
        result.className = 'syn-result-box show syn-res-correct';
        document.getElementById('syn-score').textContent = synScore;
        document.getElementById('syn-streak').textContent = synStreak;
        showSuccess(() => ltAdvanceTurnOrNext(initSynGame));
      } else {
        synStreak = 0;
        awardPoints(POINTS_WRONG_PENALTY);
        result.innerHTML = `${t('answerLabel')} <strong>${synCorrectAnswers.join(', ')}</strong>`;
        result.className = 'syn-result-box show syn-res-wrong';
        document.getElementById('syn-streak').textContent = synStreak;
        showFailure(`${synCurrentRel === 'synonym' ? t('synonymLabel') : t('antonymLabel')}: ${synCorrectAnswers.join(' / ')}`, () => ltAdvanceTurnOrNext(initSynGame));
      }
    }

    // ================================================================
    // END SYNONYMS & ANTONYMS GAME
    // ================================================================

    // ================================================================
    // TIMER SYSTEM
    // ================================================================
    const timerCfg = { grace: 1, points: 5, interval: 10, autoCluePenalties: 0, autoDisclosurePenalties: 0 };
    let timerState = {
      running: false,
      paused: false,
      elapsed: 0,       // seconds since timer started
      penaltyCount: 0,  // number of time penalties fired in current round
      tickId: null,     // setInterval id for the 1s tick
      deductId: null,   // setInterval id for point deductions
      graceId: null,    // setTimeout id for the grace period
    };

    function timerOpenSettings() {
      // Pre-fill with current config
      document.getElementById('timer-grace').value = timerCfg.grace;
      document.getElementById('timer-points').value = timerCfg.points;
      document.getElementById('timer-interval').value = timerCfg.interval;
      const goodEl = document.getElementById('timer-good-pts');
      const badEl = document.getElementById('timer-bad-pts');
      const clueEl = document.getElementById('timer-clue-pts');
      const autoClueEl = document.getElementById('timer-auto-clue');
      const autoDiscEl = document.getElementById('timer-auto-disclosure');
      const saveDefEl = document.getElementById('timer-save-default');
      if (goodEl) goodEl.value = (typeof POINTS_WIN !== 'undefined') ? POINTS_WIN : 20;
      if (badEl) badEl.value = (typeof POINTS_WRONG_PENALTY !== 'undefined') ? Math.abs(POINTS_WRONG_PENALTY) : 2;
      if (clueEl) clueEl.value = (typeof POINTS_CLUE_PENALTY !== 'undefined') ? Math.abs(POINTS_CLUE_PENALTY) : 5;
      if (autoClueEl) autoClueEl.value = timerCfg.autoCluePenalties || 0;
      if (autoDiscEl) autoDiscEl.value = timerCfg.autoDisclosurePenalties || 0;
      if (saveDefEl) saveDefEl.checked = false;
      document.getElementById('timer-settings-overlay').classList.add('active');
    }

    function timerCloseSettings() {
      document.getElementById('timer-settings-overlay').classList.remove('active');
    }

    function timerSaveAndStart() {
      const rawGrace = parseInt(document.getElementById('timer-grace').value, 10);
      const grace = isNaN(rawGrace) ? 1 : rawGrace;
      const points = parseInt(document.getElementById('timer-points').value, 10) || 5;
      const interval = parseInt(document.getElementById('timer-interval').value, 10) || 10;
      timerCfg.grace = Math.max(0, grace);
      timerCfg.points = Math.max(1, points);
      timerCfg.interval = Math.max(5, interval);

      const goodEl = document.getElementById('timer-good-pts');
      const badEl = document.getElementById('timer-bad-pts');
      const clueEl = document.getElementById('timer-clue-pts');
      const autoClueEl = document.getElementById('timer-auto-clue');
      const autoDiscEl = document.getElementById('timer-auto-disclosure');
      const saveDefEl = document.getElementById('timer-save-default');
      const persist = !!(saveDefEl && saveDefEl.checked);
      if (window.ltScoringSettings) {
        window.ltScoringSettings.save({
          goodPoints: goodEl ? goodEl.value : (typeof POINTS_WIN !== 'undefined' ? POINTS_WIN : 20),
          badPenalty: badEl ? badEl.value : (typeof POINTS_WRONG_PENALTY !== 'undefined' ? Math.abs(POINTS_WRONG_PENALTY) : 2),
          cluePenalty: clueEl ? clueEl.value : (typeof POINTS_CLUE_PENALTY !== 'undefined' ? Math.abs(POINTS_CLUE_PENALTY) : 5),
          autoCluePenalties: autoClueEl ? autoClueEl.value : timerCfg.autoCluePenalties,
          autoDisclosurePenalties: autoDiscEl ? autoDiscEl.value : timerCfg.autoDisclosurePenalties
        }, persist);
      }

      timerCloseSettings();
      timerStop();   // stop any existing timer
      timerStart();
    }

    function timerStart() {
      timerStop();
      timerState.running = true;
      timerState.paused = false;
      timerState.elapsed = 0;
      timerState.penaltyCount = 0;
      timerUpdateUI();

      // Show UI elements
      document.getElementById('timer-bar-container').classList.add('visible');
      document.getElementById('timer-display').classList.add('visible');

      // 1-second tick for display updates
      timerState.tickId = setInterval(() => {
        timerState.elapsed++;
        timerUpdateUI();
      }, 1000);

      // Point deduction: starts after grace period
      if (timerCfg.grace > 0) {
        timerState.graceId = setTimeout(() => {
          timerState.graceId = null;
          if (!timerState.running) return;
          timerStartDeductions();
        }, timerCfg.grace * 1000);
      } else {
        timerStartDeductions();
      }

      timerUpdateButtons();
    }

    function timerStartDeductions() {
      timerState.deductId = setInterval(() => {
        if (!timerState.running) return;
        timerState.penaltyCount = (timerState.penaltyCount || 0) + 1;
        if (window.ltTeamStats && typeof currentTeamIdx !== 'undefined') {
          window.ltTeamStats.recordTimePenalty(currentTeamIdx);
        }
        if (window.ltAudioFx) window.ltAudioFx.play('penalty');
        if (teams.length > 0) {
          awardPoints(-timerCfg.points);
        } else {
          // No teams — just show a toast-like notification
          timerShowPenaltyToast();
        }
        const autoDisc = parseInt(timerCfg.autoDisclosurePenalties, 10) || 0;
        const autoClue = parseInt(timerCfg.autoCluePenalties, 10) || 0;
        if (autoDisc > 0 && timerState.penaltyCount >= autoDisc) {
          if (window.ltScoringSettings && window.ltScoringSettings.triggerAutoDisclosure()) {
            if (window.ltTeamStats && typeof currentTeamIdx !== 'undefined') {
              window.ltTeamStats.recordAutoDisclosure(currentTeamIdx);
            }
            clearInterval(timerState.deductId);
            timerState.deductId = null;
            return;
          }
        }
        if (autoClue > 0 && (timerState.penaltyCount % autoClue === 0)) {
          if (window.ltScoringSettings) {
            window.ltScoringSettings.triggerAutoClue();
          }
        }
      }, timerCfg.interval * 1000);
    }

    function timerShowPenaltyToast() {
      const text = `-${timerCfg.points} pts (time!)`;
      const bg = '#c85a00';
      const toast = document.createElement('div');
      toast.style.cssText = `position:fixed;top:20px;right:20px;z-index:9999;padding:12px 22px;border-radius:10px;font-size:1.2rem;font-weight:bold;color:white;background:${bg};box-shadow:0 4px 15px rgba(0,0,0,0.3);animation:fadeIn 0.3s;`;
      toast.textContent = text;
      document.body.appendChild(toast);
      setTimeout(() => toast.remove(), 2000);
      if (typeof presentationState !== 'undefined' && presentationState.active && presentationState.mode === 'generic' && presentationState.channel && !presentationState.frozen) {
        try {
          presentationState.channel.postMessage({
            type: 'lt-points-toast',
            pts: -timerCfg.points,
            text,
            bg
          });
        } catch (e) { }
      }
    }

    function timerStop() {
      timerState.running = false;
      clearInterval(timerState.tickId);
      clearInterval(timerState.deductId);
      clearTimeout(timerState.graceId);
      timerState.tickId = null;
      timerState.deductId = null;
      timerState.graceId = null;
      timerState.paused = false;
      timerState.penaltyCount = 0;
      document.getElementById('timer-bar-container').classList.remove('visible');
      const disp = document.getElementById('timer-display');
      disp.classList.remove('visible', 'warning', 'danger');
      timerUpdateButtons();
    }

    function timerReset() {
      if (!timerState.running) return;
      // Cancel all pending timers
      clearInterval(timerState.tickId);
      clearInterval(timerState.deductId);
      clearTimeout(timerState.graceId);
      timerState.deductId = null;
      timerState.graceId = null;
      // Restart elapsed and ticking
      timerState.elapsed = 0;
      timerState.penaltyCount = 0;
      timerUpdateUI();
      timerState.tickId = setInterval(() => {
        timerState.elapsed++;
        timerUpdateUI();
      }, 1000);
      // Restart deductions after grace period
      if (timerCfg.grace > 0) {
        timerState.graceId = setTimeout(() => {
          timerState.graceId = null;
          if (!timerState.running) return;
          timerStartDeductions();
        }, timerCfg.grace * 1000);
      } else {
        timerStartDeductions();
      }
    }

    function timerPause() {
      if (!timerState.running || timerState.paused) return;
      timerState.paused = true;
      clearInterval(timerState.tickId);
      clearInterval(timerState.deductId);
      clearTimeout(timerState.graceId);
      timerState.tickId = null;
      timerState.deductId = null;
      timerState.graceId = null;
      // Freeze the bar visually: snap to current rendered width, no transition
      const bar = document.getElementById('timer-bar');
      if (bar) {
        const currentWidth = bar.getBoundingClientRect().width;
        const containerWidth = bar.parentElement ? bar.parentElement.getBoundingClientRect().width : 0;
        const frozenPct = containerWidth > 0 ? (currentWidth / containerWidth) * 100 : parseFloat(bar.style.width) || 100;
        bar.style.transition = 'none';
        bar.style.width = frozenPct + '%';
      }
      timerUpdateUI();
    }

    function timerResume() {
      if (!timerState.running || !timerState.paused) return;
      timerState.paused = false;
      // Restore smooth transition
      const bar = document.getElementById('timer-bar');
      if (bar) bar.style.transition = '';
      timerState.tickId = setInterval(() => {
        timerState.elapsed++;
        timerUpdateUI();
      }, 1000);
      const remainingGrace = timerCfg.grace - timerState.elapsed;
      if (remainingGrace > 0) {
        timerState.graceId = setTimeout(() => {
          timerState.graceId = null;
          if (!timerState.running || timerState.paused) return;
          timerStartDeductions();
        }, remainingGrace * 1000);
      } else {
        timerStartDeductions();
      }
      timerUpdateUI();
    }

    function timerTogglePause() {
      if (!timerState.running) return;
      if (timerState.paused) timerResume();
      else timerPause();
    }

    function timerUpdateUI() {
      const elapsed = timerState.elapsed;
      const grace = timerCfg.grace;
      const interval = timerCfg.interval;
      const inGrace = elapsed < grace;

      // --- Progress bar ---
      // During grace: bar depletes from 100% → 0% over grace seconds
      // After grace: bar cycles from 100% → 0% every interval seconds
      let pct;
      if (grace > 0 && inGrace) {
        pct = ((grace - elapsed) / grace) * 100;
      } else if (interval > 0) {
        const afterGrace = elapsed - grace;
        pct = 100 - ((afterGrace % interval) / interval) * 100;
      } else {
        pct = 100;
      }

      const bar = document.getElementById('timer-bar');
      bar.style.width = pct + '%';
      const isWarning = pct < 40;
      const isDanger = pct < 20;
      bar.classList.toggle('warning', isWarning && !isDanger);
      bar.classList.toggle('danger', isDanger);

      // --- Floating timer display ---
      const disp = document.getElementById('timer-display');
      const mins = Math.floor(elapsed / 60);
      const secs = elapsed % 60;
      const pausedSuffix = timerState.paused
        ? (' (' + ((typeof t === 'function' && t('timerPausedTag') !== 'timerPausedTag') ? t('timerPausedTag') : 'Paused') + ')')
        : '';
      disp.textContent = `${mins}:${secs.toString().padStart(2, '0')}${pausedSuffix}`;
      disp.classList.toggle('warning', isWarning && !isDanger && !timerState.paused);
      disp.classList.toggle('danger', isDanger && !timerState.paused);
      disp.classList.toggle('paused', !!timerState.paused);

      // Update all visible timer buttons
      timerUpdateButtons();
    }

    function timerUpdateButtons() {
      const pauseBtn = document.getElementById('timer-pause-btn');
      if (pauseBtn) {
        pauseBtn.style.display = timerState.running ? '' : 'none';
        const key = timerState.paused ? 'btnResumeTimer' : 'btnPauseTimer';
        const fallback = timerState.paused ? 'Resume Timer' : 'Pause Timer';
        pauseBtn.textContent = (typeof t === 'function' && t(key) !== key) ? t(key) : fallback;
      }
      document.querySelectorAll('.timer-btn').forEach(btn => {
        btn.classList.remove('timer-running', 'timer-warning', 'timer-paused');
        const labelEl = btn.querySelector('.timer-btn-label');
        if (timerState.running) {
          const elapsed = timerState.elapsed;
          const grace = timerCfg.grace;
          const interval = timerCfg.interval;
          const inGrace = elapsed < grace;
          let pct;
          if (grace > 0 && inGrace) {
            pct = ((grace - elapsed) / grace) * 100;
          } else if (interval > 0) {
            const afterGrace = elapsed - grace;
            pct = 100 - ((afterGrace % interval) / interval) * 100;
          } else { pct = 100; }
          btn.classList.add(timerState.paused ? 'timer-paused' : (pct < 30 ? 'timer-warning' : 'timer-running'));
          const timeText = `${Math.floor(timerState.elapsed / 60)}:${(timerState.elapsed % 60).toString().padStart(2, '0')}` + (timerState.paused ? ' (II)' : '');
          if (labelEl) labelEl.textContent = timeText;
          else btn.textContent = timeText;
        } else {
          if (labelEl) labelEl.textContent = 'Timer';
          else btn.textContent = 'Timer';
        }
      });
      if (typeof ltUpdateControlDock === 'function') ltUpdateControlDock();
    }

    // Stop timer, speech, countdowns, and werewolf vote timer when navigating away
    const _navToOrig = navTo;
    navTo = function (sectionId) {
      if (sectionId !== activeSection) {
        if (timerState.running) timerStop();
        if (typeof cancelCountdown === 'function') cancelCountdown();
        if (activeSection === 'dictation-section' && typeof dictStopSpeech === 'function') dictStopSpeech();
        if (activeSection === 'werewolf-section' && typeof wwStopVoteTimer === 'function') wwStopVoteTimer();
      }
      _navToOrig(sectionId);
    };

    (function bindManualTimerPause() {
      function wire() {
        const disp = document.getElementById('timer-display');
        if (disp && !disp.dataset.pauseBound) {
          disp.dataset.pauseBound = '1';
          disp.addEventListener('click', timerTogglePause);
        }
        const pauseBtn = document.getElementById('timer-pause-btn');
        if (pauseBtn && !pauseBtn.dataset.pauseBound) {
          pauseBtn.dataset.pauseBound = '1';
          pauseBtn.addEventListener('click', () => {
            timerTogglePause();
            timerCloseSettings();
          });
        }
      }
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
      else wire();
    })();

    // ================================================================
    // END TIMER SYSTEM
    // ================================================================

