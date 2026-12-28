// Standalone Playable Games — Export Wizard Modal
(function (global) {
  'use strict';

  const modalState = {
    selectedGames: new Set(),
    extraFiles: {}, // typeKey -> Set<filename>
    listedFilesCache: {}, // typeKey -> string[]
    useCurrentActiveRows: true
  };

  function tr(key, fallback) {
    if (typeof global.t === 'function') {
      const val = global.t(key);
      if (val && val !== key) return val;
    }
    return fallback;
  }

  function ensureModalDom() {
    let bg = document.getElementById('mdb-game-export-bg');
    if (bg) return bg;

    bg = document.createElement('div');
    bg.id = 'mdb-game-export-bg';
    bg.className = 'mdb-ge-bg hidden';
    bg.innerHTML = `
      <div class="mdb-ge-modal" role="dialog" aria-modal="true" aria-labelledby="mdb-ge-title">
        <div class="mdb-ge-head">
          <h2 id="mdb-ge-title"></h2>
          <button type="button" class="btn btn-sm btn-secondary" id="mdb-ge-close"></button>
        </div>
        <div class="mdb-ge-body">
          <div class="mdb-ge-section">
            <div class="mdb-ge-row">
              <label class="mdb-ge-field">
                <span id="mdb-ge-lbl-title"></span>
                <input type="text" id="mdb-ge-pack-title" />
              </label>
              <label class="mdb-ge-field">
                <span id="mdb-ge-lbl-sub"></span>
                <input type="text" id="mdb-ge-pack-sub" />
              </label>
            </div>
          </div>

          <div class="mdb-ge-section">
            <div class="mdb-ge-section-title">
              <span id="mdb-ge-lbl-games"></span>
              <button type="button" class="btn btn-sm btn-secondary" id="mdb-ge-select-compat"></button>
            </div>
            <div id="mdb-ge-games-wrap"></div>
          </div>

          <div class="mdb-ge-section" id="mdb-ge-sources-section">
            <div class="mdb-ge-section-title">
              <span id="mdb-ge-lbl-sources"></span>
            </div>
            <div id="mdb-ge-sources-wrap"></div>
          </div>

          <div class="mdb-ge-section">
            <div class="mdb-ge-section-title">
              <span id="mdb-ge-lbl-opts"></span>
            </div>
            <div class="mdb-ge-opts">
              <label><input type="checkbox" id="mdb-ge-opt-bank" checked /> <span id="mdb-ge-lbl-opt-bank"></span></label>
              <label><input type="checkbox" id="mdb-ge-opt-save" checked /> <span id="mdb-ge-lbl-opt-save"></span></label>
              <label><input type="checkbox" id="mdb-ge-opt-langsw" checked /> <span id="mdb-ge-lbl-opt-langsw"></span></label>
              <label>
                <span id="mdb-ge-lbl-deflang"></span>
                <select id="mdb-ge-opt-lang">
                  <option value="en">EN</option>
                  <option value="fr">FR</option>
                  <option value="de">DE</option>
                  <option value="it">IT</option>
                </select>
              </label>
            </div>
          </div>
        </div>
        <div class="mdb-ge-foot">
          <span class="mdb-ge-status" id="mdb-ge-status"></span>
          <div style="display:flex;gap:8px;">
            <button type="button" class="btn btn-secondary" id="mdb-ge-cancel"></button>
            <button type="button" class="btn btn-primary" id="mdb-ge-export-btn"></button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(bg);

    document.getElementById('mdb-ge-close').addEventListener('click', closeModal);
    document.getElementById('mdb-ge-cancel').addEventListener('click', closeModal);
    bg.addEventListener('click', function (e) {
      if (e.target === bg) closeModal();
    });
    document.getElementById('mdb-ge-select-compat').addEventListener('click', selectAllCompatible);
    document.getElementById('mdb-ge-export-btn').addEventListener('click', runExport);

    return bg;
  }

  function closeModal() {
    const bg = document.getElementById('mdb-game-export-bg');
    if (bg) bg.classList.add('hidden');
  }

  function selectAllCompatible() {
    const bridge = global.MdbGameExportBridge;
    const catalog = global.StandaloneGameCatalog;
    if (!bridge || !catalog) return;
    const activeType = bridge.S.typeKey;
    catalog.GAME_CATALOG.forEach(g => {
      if (g.typeKey === activeType) modalState.selectedGames.add(g.id);
    });
    renderGamesGrid();
    renderSourcesSection();
    updateStatus();
  }

  function getRequiredTypeKeys() {
    const catalog = global.StandaloneGameCatalog;
    const set = new Set();
    if (!catalog) return set;
    catalog.GAME_CATALOG.forEach(g => {
      if (modalState.selectedGames.has(g.id)) set.add(g.typeKey);
    });
    return set;
  }

  async function listFilesForType(typeKey) {
    if (modalState.listedFilesCache[typeKey]) return modalState.listedFilesCache[typeKey];
    const bridge = global.MdbGameExportBridge;
    if (!bridge) return [];
    const def = bridge.getTypeDef(typeKey);
    if (!def || !global.Desktop || typeof global.Desktop.listFiles !== 'function') return [];
    try {
      const res = await global.Desktop.listFiles(def.target);
      const list = Array.isArray(res) ? res : (res && Array.isArray(res.files) ? res.files : []);
      const names = list.map(f => typeof f === 'string' ? f : f.filename).filter(Boolean);
      modalState.listedFilesCache[typeKey] = names;
      return names;
    } catch (e) {
      return [];
    }
  }

  function renderGamesGrid() {
    const wrap = document.getElementById('mdb-ge-games-wrap');
    const bridge = global.MdbGameExportBridge;
    const catalog = global.StandaloneGameCatalog;
    if (!wrap || !bridge || !catalog) return;

    const activeType = bridge.S.typeKey;
    const grouped = new Map();
    catalog.GAME_CATALOG.forEach(g => {
      if (!grouped.has(g.typeKey)) grouped.set(g.typeKey, []);
      grouped.get(g.typeKey).push(g);
    });

    const orderedTypes = Array.from(grouped.keys()).sort((a, b) => {
      if (a === activeType) return -1;
      if (b === activeType) return 1;
      return a.localeCompare(b);
    });

    wrap.innerHTML = '';
    orderedTypes.forEach(typeKey => {
      const def = bridge.getTypeDef(typeKey);
      const typeLabel = def ? tr(def.labelKey, typeKey) : typeKey;
      const groupDiv = document.createElement('div');
      groupDiv.className = 'mdb-ge-group';

      const hdr = document.createElement('div');
      hdr.className = 'mdb-ge-group-hdr';
      const titleSpan = document.createElement('span');
      titleSpan.textContent = typeLabel;
      hdr.appendChild(titleSpan);
      if (typeKey === activeType) {
        const badge = document.createElement('span');
        badge.className = 'mdb-ge-badge';
        badge.textContent = tr('mdbGameCurrentDbBadge', 'Current Database');
        hdr.appendChild(badge);
      }
      groupDiv.appendChild(hdr);

      const grid = document.createElement('div');
      grid.className = 'mdb-ge-games-grid';
      grouped.get(typeKey).forEach(game => {
        const checked = modalState.selectedGames.has(game.id);
        const lbl = document.createElement('label');
        lbl.className = 'mdb-ge-game-card' + (checked ? ' is-checked' : '');

        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = checked;
        cb.addEventListener('change', function () {
          if (cb.checked) modalState.selectedGames.add(game.id);
          else modalState.selectedGames.delete(game.id);
          lbl.classList.toggle('is-checked', cb.checked);
          renderSourcesSection();
          updateStatus();
        });

        const txt = document.createElement('span');
        const nameEl = document.createElement('span');
        nameEl.className = 'mdb-ge-game-name';
        nameEl.textContent = tr(game.titleKey, game.fallbackTitle);
        const descEl = document.createElement('span');
        descEl.className = 'mdb-ge-game-desc';
        descEl.textContent = tr(game.descKey, game.fallbackDesc);
        txt.appendChild(nameEl);
        txt.appendChild(descEl);

        lbl.appendChild(cb);
        lbl.appendChild(txt);
        grid.appendChild(lbl);
      });
      groupDiv.appendChild(grid);
      wrap.appendChild(groupDiv);
    });
  }

  async function renderSourcesSection() {
    const wrap = document.getElementById('mdb-ge-sources-wrap');
    const bridge = global.MdbGameExportBridge;
    if (!wrap || !bridge) return;

    const reqTypes = Array.from(getRequiredTypeKeys());
    wrap.innerHTML = '';
    if (!reqTypes.length) {
      wrap.textContent = tr('mdbGameSelectOnePrompt', 'Select at least one game above.');
      return;
    }

    const activeType = bridge.S.typeKey;
    for (const typeKey of reqTypes) {
      const def = bridge.getTypeDef(typeKey);
      const typeLabel = def ? tr(def.labelKey, typeKey) : typeKey;
      const box = document.createElement('div');
      box.className = 'mdb-ge-group';

      const hdr = document.createElement('div');
      hdr.className = 'mdb-ge-group-hdr';
      hdr.textContent = typeLabel;
      box.appendChild(hdr);

      if (typeKey === activeType) {
        const activeRows = bridge.getTargetExportRows();
        const info = document.createElement('div');
        info.style.fontSize = '0.82rem';
        info.textContent = `${tr('mdbGameActiveRowsCount', 'Using active records')}: ${activeRows.length}`;
        box.appendChild(info);
      } else {
        const files = await listFilesForType(typeKey);
        if (!modalState.extraFiles[typeKey]) {
          modalState.extraFiles[typeKey] = new Set(files.length ? [files[0]] : []);
        }
        const chipsWrap = document.createElement('div');
        chipsWrap.className = 'mdb-ge-files-wrap';
        if (!files.length) {
          chipsWrap.textContent = tr('mdbGameNoFilesForType', 'No saved files found for this type.');
        } else {
          files.forEach(fname => {
            const chip = document.createElement('label');
            chip.className = 'mdb-ge-file-chip';
            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = modalState.extraFiles[typeKey].has(fname);
            cb.addEventListener('change', function () {
              if (cb.checked) modalState.extraFiles[typeKey].add(fname);
              else modalState.extraFiles[typeKey].delete(fname);
              updateStatus();
            });
            chip.appendChild(cb);
            chip.appendChild(document.createTextNode(fname));
            chipsWrap.appendChild(chip);
          });
        }
        box.appendChild(chipsWrap);
      }
      wrap.appendChild(box);
    }
  }

  function updateStatus() {
    const statusEl = document.getElementById('mdb-ge-status');
    const exportBtn = document.getElementById('mdb-ge-export-btn');
    if (!statusEl || !exportBtn) return;

    const count = modalState.selectedGames.size;
    if (count === 0) {
      statusEl.textContent = tr('mdbGameSelectOnePrompt', 'Select at least one game.');
      statusEl.classList.add('is-error');
      exportBtn.disabled = true;
      return;
    }
    statusEl.classList.remove('is-error');
    statusEl.textContent = `${count} ${tr('mdbGameSelectedCount', 'game(s) selected')}`;
    exportBtn.disabled = false;
  }

  async function runExport() {
    const bridge = global.MdbGameExportBridge;
    const catalog = global.StandaloneGameCatalog;
    const builder = global.StandaloneGameBuilder;
    if (!bridge || !catalog || !builder) return;

    const exportBtn = document.getElementById('mdb-ge-export-btn');
    exportBtn.disabled = true;

    try {
      const reqTypes = Array.from(getRequiredTypeKeys());
      const banks = {};
      const activeType = bridge.S.typeKey;

      for (const typeKey of reqTypes) {
        if (typeKey === activeType) {
          const activeRowsRaw = bridge.getTargetExportRows();
          const activeFallbackLang = (global.MdbCatalogMeta && typeof global.MdbCatalogMeta.getFileMeta === 'function' && bridge.S.files && bridge.S.files[0])
            ? (global.MdbCatalogMeta.getFileMeta(typeKey, bridge.S.files[0].name).language || '')
            : '';
          banks[typeKey] = catalog.normalizeBankForType(typeKey, activeRowsRaw, activeFallbackLang);
        } else {
          const def = bridge.getTypeDef(typeKey);
          const selectedFiles = Array.from(modalState.extraFiles[typeKey] || []);
          let normalized = [];
          for (const fname of selectedFiles) {
            const res = await bridge.readRecords(def.target, fname, typeKey);
            const fileLang = (global.MdbCatalogMeta && typeof global.MdbCatalogMeta.getFileMeta === 'function')
              ? (global.MdbCatalogMeta.getFileMeta(typeKey, fname).language || '')
              : '';
            if (res && Array.isArray(res.records)) {
              normalized = normalized.concat(catalog.normalizeBankForType(typeKey, res.records, fileLang));
            }
          }
          banks[typeKey] = normalized;
        }
      }

      const selectedGameObjs = catalog.GAME_CATALOG
        .filter(g => modalState.selectedGames.has(g.id))
        .map(g => ({
          id: g.id,
          typeKey: g.typeKey,
          category: g.category,
          eligibleCount: catalog.countEligibleForGame(g, banks[g.typeKey] || []),
          minItems: g.minItems
        }))
        .filter(g => g.eligibleCount >= g.minItems);

      if (!selectedGameObjs.length) {
        if (typeof global.showToast === 'function') {
          global.showToast(tr('mdbGameNoEligibleData', 'None of the selected games have enough matching records.'), true);
        }
        exportBtn.disabled = false;
        return;
      }

      const title = document.getElementById('mdb-ge-pack-title').value.trim() || 'Learning Games Pack';
      const subtitle = document.getElementById('mdb-ge-pack-sub').value.trim();
      const includeBankViewer = document.getElementById('mdb-ge-opt-bank').checked;
      const saveProgress = document.getElementById('mdb-ge-opt-save').checked;
      const allowLangSwitch = document.getElementById('mdb-ge-opt-langsw').checked;
      const defaultLang = document.getElementById('mdb-ge-opt-lang').value || 'en';

      closeModal();
      await builder.exportStandaloneGamesHtml({
        title,
        subtitle,
        filename: `${title}_${bridge.exportTimestamp()}`,
        defaultLang,
        allowLangSwitch,
        includeBankViewer,
        saveProgress,
        games: selectedGameObjs,
        banks
      });
    } finally {
      exportBtn.disabled = false;
    }
  }

  function openStandaloneGameExportModal() {
    const bridge = global.MdbGameExportBridge;
    const catalog = global.StandaloneGameCatalog;
    if (!bridge || !catalog) return;

    ensureModalDom();
    document.getElementById('mdb-ge-title').textContent = tr('mdbGameExportModalTitle', 'Export Playable Games (Standalone HTML)');
    document.getElementById('mdb-ge-close').textContent = tr('close', 'Close');
    document.getElementById('mdb-ge-cancel').textContent = tr('cancel', 'Cancel');
    document.getElementById('mdb-ge-export-btn').textContent = tr('mdbBtnExportPlayableConfirm', 'Export HTML Pack');
    document.getElementById('mdb-ge-lbl-title').textContent = tr('mdbGamePackTitleLabel', 'Pack Title');
    document.getElementById('mdb-ge-lbl-sub').textContent = tr('mdbGamePackSubLabel', 'Subtitle (optional)');
    document.getElementById('mdb-ge-lbl-games').textContent = tr('mdbGameSelectGamesLabel', 'Select Games to Include');
    document.getElementById('mdb-ge-select-compat').textContent = tr('mdbGameSelectCompatibleBtn', 'Select All Compatible');
    document.getElementById('mdb-ge-lbl-sources').textContent = tr('mdbGameDataSourcesLabel', 'Data Sources');
    document.getElementById('mdb-ge-lbl-opts').textContent = tr('mdbGameOptionsLabel', 'Student Experience Options');
    document.getElementById('mdb-ge-lbl-opt-bank').textContent = tr('mdbGameOptBankViewer', 'Include Study / Bank Viewer');
    document.getElementById('mdb-ge-lbl-opt-save').textContent = tr('mdbGameOptSaveProgress', 'Save scores in browser');
    document.getElementById('mdb-ge-lbl-opt-langsw').textContent = tr('mdbGameOptLangSwitch', 'Allow language switch');
    document.getElementById('mdb-ge-lbl-deflang').textContent = tr('mdbGameOptDefaultLang', 'Default language');

    const activeDef = bridge.getTypeDef(bridge.S.typeKey);
    const activeLabel = activeDef ? tr(activeDef.labelKey, bridge.S.typeKey) : (bridge.S.typeKey || 'Study Pack');
    document.getElementById('mdb-ge-pack-title').value = activeLabel + ' — Practice';
    document.getElementById('mdb-ge-pack-sub').value = '';

    const appLang = (global.i18n && typeof global.i18n.getLang === 'function') ? global.i18n.getLang() : 'en';
    document.getElementById('mdb-ge-opt-lang').value = ['en', 'fr', 'de', 'it'].includes(appLang) ? appLang : 'en';

    modalState.selectedGames.clear();
    modalState.extraFiles = {};
    // Pre-select compatible games for active type
    const activeType = bridge.S.typeKey;
    const activeRows = catalog.normalizeBankForType(activeType, bridge.getTargetExportRows());
    catalog.GAME_CATALOG.forEach(g => {
      if (g.typeKey === activeType && catalog.countEligibleForGame(g, activeRows) >= g.minItems) {
        modalState.selectedGames.add(g.id);
      }
    });

    renderGamesGrid();
    renderSourcesSection();
    updateStatus();
    document.getElementById('mdb-game-export-bg').classList.remove('hidden');
  }

  global.openStandaloneGameExportModal = openStandaloneGameExportModal;
})(window);
