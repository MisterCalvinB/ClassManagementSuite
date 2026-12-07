// Participation Tracker — Multi-Class Phase Rollover & Grade Sheet Freeze
(function (global) {
    'use strict';

    let _rolloverLinkStatus = {};
    let _selectedGroups = new Set();

    function _t(key, fallback) {
        try {
            if (typeof global.t === 'function') {
                const v = global.t(key);
                if (v && v !== key) return v;
            }
        } catch (_) {}
        return fallback || key;
    }

    function _tFmt(key, vars, fallback) {
        try {
            if (typeof global.tFmt === 'function') {
                const v = global.tFmt(key, vars);
                if (v && v !== key) return v;
            }
        } catch (_) {}
        let out = fallback || key;
        if (vars && typeof vars === 'object') {
            Object.keys(vars).forEach(k => {
                out = out.replace(new RegExp(`\\{${k}\\}`, 'g'), String(vars[k]));
            });
        }
        return out;
    }

    function _safeSlug(val) {
        return String(val || 'phase')
            .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
            .replace(/\s+/g, '_')
            .replace(/^\.+/, '')
            .trim() || 'phase';
    }

    function _getGroupDisplayName(gid) {
        if (typeof global.groupDisplayName === 'function') return global.groupDisplayName(gid);
        const meta = global.CLASS_GROUPS_META || {};
        return (meta[gid] && meta[gid].name) ? meta[gid].name : gid;
    }

    function _getAvailableGroupIds() {
        const ids = new Set();
        if (Array.isArray(global.DB_EXPORT)) {
            global.DB_EXPORT.forEach(s => {
                if (s && s.groups && typeof s.groups === 'object') {
                    Object.keys(s.groups).forEach(g => ids.add(g));
                }
            });
        }
        const meta = global.CLASS_GROUPS_META || {};
        Object.keys(meta).forEach(gid => {
            if (meta[gid] && !meta[gid].archived) ids.add(gid);
        });
        return Array.from(ids).sort((a, b) => _getGroupDisplayName(a).localeCompare(_getGroupDisplayName(b)));
    }

    function _countGroupSessions(gid) {
        if (!Array.isArray(global.DB_EXPORT)) return 0;
        const gName = _getGroupDisplayName(gid);
        let count = 0;
        global.DB_EXPORT.forEach(s => {
            if (!s || !s.groups) return;
            if (Array.isArray(s.groups[gid]) || Array.isArray(s.groups[gName])) count++;
        });
        return count;
    }

    function _extractGroupSessions(gid) {
        if (!Array.isArray(global.DB_EXPORT)) return [];
        const gName = _getGroupDisplayName(gid);
        const out = [];
        global.DB_EXPORT.forEach(s => {
            if (!s || !s.groups) return;
            const key = Array.isArray(s.groups[gid]) ? gid : (Array.isArray(s.groups[gName]) ? gName : null);
            if (!key) return;
            const cloned = JSON.parse(JSON.stringify(s));
            cloned.groups = { [gid]: JSON.parse(JSON.stringify(s.groups[key])) };
            out.push(cloned);
        });
        return out;
    }

    async function _clearActiveGroupFilesOnly(gid) {
        const gName = _getGroupDisplayName(gid);
        const candidateKeys = new Set([gid, String(gid), gName].filter(Boolean));
        if (Array.isArray(global.DB_EXPORT)) {
            global.DB_EXPORT.forEach(session => {
                if (session && session.groups) {
                    candidateKeys.forEach(k => { delete session.groups[k]; });
                }
            });
            const filtered = global.DB_EXPORT.filter(s => s && s.groups && Object.keys(s.groups).length > 0);
            global.DB_EXPORT.splice(0, global.DB_EXPORT.length, ...filtered);
            if (typeof global.syncGlobalDbExport === 'function') global.syncGlobalDbExport();
        }

        if (!global.ELECTRON_AVAILABLE || !global.Desktop) return;
        const candidateNames = new Set();
        [gid, gName].forEach(val => {
            if (!val) return;
            candidateNames.add(String(val));
            candidateNames.add(_safeSlug(val));
        });
        candidateNames.delete('');

        for (const name of candidateNames) {
            try { await global.Desktop.deleteByPath('groupParticipation', name, { recursive: true, force: true }); } catch (_) {}
        }

        try {
            const listResult = await global.Desktop.listByPath('groupParticipation', '.', {
                extensions: ['.js', '.json', '.txt'],
                recursive: true
            });
            const files = Array.isArray(listResult && listResult.files) ? listResult.files : [];
            for (const fileInfo of files) {
                const relPath = fileInfo.relativePath || fileInfo.name || '';
                if (!relPath) continue;
                if (relPath.toLowerCase().startsWith('archived/')) continue;
                if (relPath === 'pt-rules.js' || relPath === 'pt-presets.js' || relPath === 'pt-deleted.js') continue;

                let matchesFolder = false;
                for (const name of candidateNames) {
                    if (relPath === name ||
                        relPath.startsWith(name + '/') ||
                        relPath.includes('/' + name + '/') ||
                        relPath.includes('_' + name + '.') ||
                        relPath.includes('-' + name + '.')) {
                        matchesFolder = true;
                        break;
                    }
                }
                if (matchesFolder) {
                    try { await global.Desktop.deleteByPath('groupParticipation', relPath, { force: true }); } catch (_) {}
                    continue;
                }

                try {
                    const readResult = await global.Desktop.readByPath('groupParticipation', relPath);
                    if (readResult && readResult.ok && readResult.content && typeof global.extractSessionsFromContent === 'function') {
                        const fileSessions = global.extractSessionsFromContent(readResult.content);
                        if (Array.isArray(fileSessions) && fileSessions.length > 0) {
                            let modified = false;
                            fileSessions.forEach(session => {
                                if (session && session.groups) {
                                    for (const name of candidateNames) {
                                        if (session.groups[name]) {
                                            delete session.groups[name];
                                            modified = true;
                                        }
                                    }
                                }
                            });
                            if (modified) {
                                const remaining = fileSessions.filter(s => s && s.groups && Object.keys(s.groups).length > 0);
                                if (remaining.length === 0) {
                                    await global.Desktop.deleteByPath('groupParticipation', relPath, { force: true }).catch(() => {});
                                } else {
                                    const parts = relPath.split('/');
                                    const filename = parts.pop();
                                    const subdir = parts.length > 0 ? parts.join('/') : null;
                                    const newContent = `window.CMS_DB_EXPORT = ${JSON.stringify(remaining, null, 2)};\nwindow.DB_EXPORT = window.CMS_DB_EXPORT;\n`;
                                    await global.Desktop.saveFile({
                                        target: 'groupParticipation',
                                        filename,
                                        subdir,
                                        content: newContent,
                                        encoding: 'utf8'
                                    }).catch(() => {});
                                }
                            }
                        }
                    }
                } catch (_) {}
            }
        } catch (_) {}
    }

    function _renderGroupList() {
        const listEl = document.getElementById('ptRolloverGroupList');
        const selectAllEl = document.getElementById('ptRolloverSelectAll');
        const execBtn = document.getElementById('ptRolloverExecuteBtn');
        if (!listEl) return;

        const allIds = _getAvailableGroupIds();
        listEl.innerHTML = '';

        if (allIds.length === 0) {
            listEl.innerHTML = `<div style="padding:10px;color:#666;font-size:0.84rem;">${global.escapeHtml(_t('ptRolloverNoGroups', 'No active classes found.'))}</div>`;
            if (execBtn) execBtn.disabled = true;
            return;
        }

        allIds.forEach(gid => {
            const row = document.createElement('label');
            row.className = 'pt-rollover-group-row';
            const checked = _selectedGroups.has(gid);
            const sessCount = _countGroupSessions(gid);
            const linkInfo = _rolloverLinkStatus[gid] || { linkedCount: 0, liveCount: 0, frozenCount: 0 };

            let linkBadge = `<span class="pt-rollover-badge none">${global.escapeHtml(_t('ptRolloverLinkNone', 'Not linked'))}</span>`;
            if (linkInfo.liveCount > 0) {
                linkBadge = `<span class="pt-rollover-badge live">${global.escapeHtml(_t('ptRolloverLinkLive', 'Linked (Live)'))}</span>`;
            } else if (linkInfo.frozenCount > 0) {
                linkBadge = `<span class="pt-rollover-badge frozen">${global.escapeHtml(_t('ptRolloverLinkFrozen', 'Frozen'))}</span>`;
            }

            row.innerHTML = `
                <div class="pt-rollover-group-info">
                    <span class="pt-rollover-group-name">${global.escapeHtml(_getGroupDisplayName(gid))}</span>
                    <span class="pt-rollover-group-meta">${sessCount} ${_t('ptRolloverSessionsWord', 'sessions')}</span>
                    ${linkBadge}
                </div>
                <span class="pt-neo-toggle">
                    <input type="checkbox" class="pt-rollover-group-cb" data-group-id="${global.escapeHtml(gid)}" ${checked ? 'checked' : ''} />
                    <span class="pt-neo-toggle-track"></span>
                </span>
            `;
            const cb = row.querySelector('.pt-rollover-group-cb');
            cb.addEventListener('change', () => {
                if (cb.checked) _selectedGroups.add(gid);
                else _selectedGroups.delete(gid);
                if (selectAllEl) selectAllEl.checked = (_selectedGroups.size === allIds.length);
                if (execBtn) execBtn.disabled = (_selectedGroups.size === 0);
            });
            listEl.appendChild(row);
        });

        if (selectAllEl) {
            selectAllEl.checked = (allIds.length > 0 && _selectedGroups.size === allIds.length);
        }
        if (execBtn) {
            execBtn.disabled = (_selectedGroups.size === 0);
        }
    }

    async function openPhaseRolloverModal() {
        const modal = document.getElementById('ptPhaseRolloverModal');
        if (!modal) return;

        const allIds = _getAvailableGroupIds();
        _selectedGroups = new Set();
        if (global.currentGroupId && allIds.includes(global.currentGroupId)) {
            _selectedGroups.add(global.currentGroupId);
        } else if (allIds.length > 0) {
            _selectedGroups.add(allIds[0]);
        }

        const labelInput = document.getElementById('ptRolloverPhaseLabel');
        if (labelInput && !labelInput.value) {
            const cgd = (typeof global.CLASS_GROUPS_DATA !== 'undefined' && global.CLASS_GROUPS_DATA) ? global.CLASS_GROUPS_DATA : {};
            const sem = cgd.activeSemester ? `S${cgd.activeSemester}` : 'Phase';
            labelInput.value = `${sem}_${new Date().toISOString().split('T')[0]}`;
        }

        if (global.ParticipationGrading && typeof global.ParticipationGrading.inspectGradeSheetParticipationLinks === 'function') {
            try {
                _rolloverLinkStatus = await global.ParticipationGrading.inspectGradeSheetParticipationLinks(allIds);
            } catch (_) {
                _rolloverLinkStatus = {};
            }
        }

        _renderGroupList();
        modal.classList.add('active');
    }

    function closePhaseRolloverModal() {
        const modal = document.getElementById('ptPhaseRolloverModal');
        if (modal) modal.classList.remove('active');
    }

    async function executePhaseRollover() {
        const selected = Array.from(_selectedGroups);
        if (selected.length === 0) return;

        const freezeCb = document.getElementById('ptRolloverFreezeGsCb');
        const shouldFreeze = !freezeCb || freezeCb.checked;
        const labelInput = document.getElementById('ptRolloverPhaseLabel');
        const phaseLabel = (labelInput && labelInput.value.trim()) ? labelInput.value.trim() : `Phase_${new Date().toISOString().split('T')[0]}`;
        const modeEl = document.querySelector('input[name="ptRolloverSessionMode"]:checked');
        const sessionMode = modeEl ? modeEl.value : 'archive_clear';

        if (sessionMode === 'clear_only') {
            const ok = typeof global.showConfirm === 'function'
                ? await global.showConfirm(_tFmt('ptRolloverConfirmClearOnly', { n: selected.length }, `Permanently delete active participation sessions for ${selected.length} selected class(es) without archiving?`))
                : global.confirm(`Permanently delete active participation sessions for ${selected.length} selected class(es)?`);
            if (!ok) return;
        }

        const execBtn = document.getElementById('ptRolloverExecuteBtn');
        if (execBtn) execBtn.disabled = true;

        try {
            let frozenCount = 0;
            if (shouldFreeze && global.ParticipationGrading && typeof global.ParticipationGrading.freezeLinkedGradeSheetTestsDirect === 'function') {
                const res = await global.ParticipationGrading.freezeLinkedGradeSheetTestsDirect(selected, {
                    phaseLabel,
                    cachedSessions: global.DB_EXPORT
                });
                frozenCount = (res && res.frozenCount) || 0;
            }

            if (shouldFreeze && typeof BroadcastChannel !== 'undefined') {
                try {
                    const ptCh = new BroadcastChannel('cmt-participation');
                    ptCh.postMessage({
                        action: 'freeze-participation-test',
                        groupIds: selected,
                        syncFirst: true,
                        phaseLabel
                    });
                    ptCh.close();
                } catch (_) {}
            }

            let archivedCount = 0;
            if (sessionMode === 'archive_clear') {
                const dateStamp = new Date().toISOString().split('T')[0];
                const safeLabel = _safeSlug(phaseLabel);
                for (const gid of selected) {
                    const groupSessions = _extractGroupSessions(gid);
                    if (groupSessions.length > 0 && global.ELECTRON_AVAILABLE && global.Desktop) {
                        const safeGroup = _safeSlug(_getGroupDisplayName(gid));
                        const content = `window.CMS_DB_EXPORT = ${JSON.stringify(groupSessions, null, 2)};\nwindow.DB_EXPORT = window.CMS_DB_EXPORT;\n`;
                        await global.Desktop.saveFile({
                            target: 'groupParticipation',
                            subdir: `archived/${safeGroup}`,
                            filename: `${safeLabel}_${dateStamp}.js`,
                            content,
                            encoding: 'utf8'
                        });
                        archivedCount++;
                    }
                    await _clearActiveGroupFilesOnly(gid);
                }
            } else if (sessionMode === 'clear_only') {
                for (const gid of selected) {
                    await _clearActiveGroupFilesOnly(gid);
                }
            }

            if (sessionMode !== 'keep' && typeof BroadcastChannel !== 'undefined') {
                try {
                    const ptCh = new BroadcastChannel('cmt-participation');
                    ptCh.postMessage({ action: 'participation-updated', timestamp: Date.now() });
                    ptCh.close();
                } catch (_) {}
            }

            closePhaseRolloverModal();
            if (typeof global.populateGroups === 'function') global.populateGroups();
            if (typeof global.selectFirstGroup === 'function' && (!global.currentGroupId || !selected.includes(global.currentGroupId))) {
                global.selectFirstGroup();
            }
            if (typeof global.updateDashboard === 'function') global.updateDashboard();

            const msg = _tFmt(
                'ptRolloverToastDone',
                { classes: selected.length, frozen: frozenCount, archived: archivedCount },
                `Phase finished for ${selected.length} class(es). Frozen tests: ${frozenCount}. Archived: ${archivedCount}.`
            );
            if (typeof global.showMessage === 'function') global.showMessage(msg, 'success');
        } catch (err) {
            if (typeof global.showMessage === 'function') {
                global.showMessage((_t('ptRolloverError', 'Phase rollover failed: ') + err.message), 'error');
            }
        } finally {
            if (execBtn) execBtn.disabled = false;
        }
    }

    function bindRolloverEvents() {
        const openBtn = document.getElementById('ptFinishPhaseBtn');
        if (openBtn) openBtn.addEventListener('click', openPhaseRolloverModal);

        const modal = document.getElementById('ptPhaseRolloverModal');
        if (modal) {
            modal.addEventListener('click', (e) => {
                if (e.target === modal) closePhaseRolloverModal();
            });
        }

        const closeBtn = document.getElementById('ptRolloverCloseBtn');
        const cancelBtn = document.getElementById('ptRolloverCancelBtn');
        if (closeBtn) closeBtn.addEventListener('click', closePhaseRolloverModal);
        if (cancelBtn) cancelBtn.addEventListener('click', closePhaseRolloverModal);

        const selectAllEl = document.getElementById('ptRolloverSelectAll');
        if (selectAllEl) {
            selectAllEl.addEventListener('change', () => {
                const allIds = _getAvailableGroupIds();
                if (selectAllEl.checked) _selectedGroups = new Set(allIds);
                else _selectedGroups.clear();
                _renderGroupList();
            });
        }

        const execBtn = document.getElementById('ptRolloverExecuteBtn');
        if (execBtn) execBtn.addEventListener('click', executePhaseRollover);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', bindRolloverEvents);
    } else {
        bindRolloverEvents();
    }

    global.openPhaseRolloverModal = openPhaseRolloverModal;
    global.closePhaseRolloverModal = closePhaseRolloverModal;
})(window);
