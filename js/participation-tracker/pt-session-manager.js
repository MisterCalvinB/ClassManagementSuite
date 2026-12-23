// Participation Tracker — Manual Session Creation & Session Tagging
(function () {
    'use strict';

    const PRESET_TAGS = [
        { id: 'exam', i18nKey: 'ptTagExam', fallback: 'Exam' },
        { id: 'quiz', i18nKey: 'ptTagQuiz', fallback: 'Quiz' },
        { id: 'lab', i18nKey: 'ptTagLab', fallback: 'Lab' },
        { id: 'review', i18nKey: 'ptTagReview', fallback: 'Review' },
        { id: 'oral', i18nKey: 'ptTagOral', fallback: 'Oral' },
        { id: 'project', i18nKey: 'ptTagProject', fallback: 'Project' }
    ];

    let _editingSessionId = null;
    let _activeTags = [];
    let _lazyCreatedSessionId = null;
    let _addSessionAutosaveCtrl = null;

    function _captureAddSessionSnapshot() {
        return {
            date: (document.getElementById('ptAddSessionDateInput') || {}).value || '',
            time: (document.getElementById('ptAddSessionTimeInput') || {}).value || '',
            objectives: (document.getElementById('ptAddSessionObjectivesInput') || {}).value || '',
            excludeStats: !!((document.getElementById('ptAddSessionExcludeStatsCb') || {}).checked),
            includeRoster: !!((document.getElementById('ptAddSessionIncludeRosterCb') || {}).checked),
            tags: _activeTags.slice()
        };
    }

    function _restoreAddSessionSnapshot(snap) {
        if (!snap) return;
        const dateEl = document.getElementById('ptAddSessionDateInput');
        const timeEl = document.getElementById('ptAddSessionTimeInput');
        const objEl = document.getElementById('ptAddSessionObjectivesInput');
        const excludeCb = document.getElementById('ptAddSessionExcludeStatsCb');
        const rosterCb = document.getElementById('ptAddSessionIncludeRosterCb');
        if (dateEl && !dateEl.disabled) dateEl.value = snap.date || '';
        if (timeEl) timeEl.value = snap.time || '';
        if (objEl) objEl.value = snap.objectives || '';
        if (excludeCb) excludeCb.checked = !!snap.excludeStats;
        if (rosterCb) rosterCb.checked = !!snap.includeRoster;
        _activeTags = Array.isArray(snap.tags) ? snap.tags.slice() : [];
        _renderTagChipsInModal();
        _updateExistingDateWarning();
    }

    function _getAddSessionAutosaveCtrl() {
        if (_addSessionAutosaveCtrl) return _addSessionAutosaveCtrl;
        if (!window.ModalAutosave) return null;
        _addSessionAutosaveCtrl = window.ModalAutosave.create({
            modalEl: 'ptAddSessionModal',
            statusEl: 'ptAddSessionAutosaveStatus',
            revertBtn: 'ptAddSessionRevertBtn',
            debounceMs: 450,
            ignoreSelector: '#ptAddSessionCustomTagInput,[data-autosave-ignore]',
            isActive: () => {
                const modal = document.getElementById('ptAddSessionModal');
                return !!(modal && modal.classList.contains('active'));
            },
            validateFn: () => {
                const dateEl = document.getElementById('ptAddSessionDateInput');
                return !!(dateEl && dateEl.value.trim());
            },
            getSnapshot: _captureAddSessionSnapshot,
            restoreSnapshot: _restoreAddSessionSnapshot,
            saveFn: async (ctx) => {
                return await saveAddSessionModal({ silent: true, keepOpen: true, isInitialCreate: !!(ctx && ctx.isInitialCreate) });
            },
            onDiscardCreated: async () => {
                if (_lazyCreatedSessionId) {
                    const idx = DB_EXPORT.findIndex(s => s && s.id === _lazyCreatedSessionId);
                    if (idx !== -1) DB_EXPORT.splice(idx, 1);
                    _lazyCreatedSessionId = null;
                    _editingSessionId = null;
                    if (typeof syncGlobalDbExport === 'function') syncGlobalDbExport();
                    if (typeof persistEditedGroupSessionsToDisk === 'function') {
                        await persistEditedGroupSessionsToDisk(currentGroupId);
                    }
                    if (typeof updateDashboard === 'function') updateDashboard();
                }
                closeAddSessionModal({ skipFlush: true });
            }
        });
        return _addSessionAutosaveCtrl;
    }

    function _scheduleAddSessionAutosave(reason) {
        const ctrl = _getAddSessionAutosaveCtrl();
        if (ctrl) ctrl.schedule(reason || 'tag');
    }

    function _t(key, fallback) {
        return (typeof t === 'function' ? t(key) : '') || fallback || key;
    }

    function normalizeTagValue(raw) {
        return String(raw || '').trim().replace(/\s+/g, ' ');
    }

    function getSessionTags(session, groupId) {
        if (!session) return [];
        const tags = [];
        const seen = new Set();

        const pushTag = (raw) => {
            const clean = normalizeTagValue(raw);
            if (!clean) return;
            const lower = clean.toLowerCase();
            if (seen.has(lower)) return;
            seen.add(lower);
            tags.push(clean);
        };

        if (Array.isArray(session.tags)) {
            session.tags.forEach(pushTag);
        }

        const isExam = typeof isExamSession === 'function'
            ? isExamSession(session, groupId || (typeof currentGroupId !== 'undefined' ? currentGroupId : null))
            : !!(session.isExam || session.examSession);
        if (isExam && !seen.has('exam')) {
            tags.unshift('exam');
        }
        return tags;
    }

    function applyTagsToSession(session, tags, groupId) {
        if (!session) return;
        const cleanTags = [];
        const seen = new Set();
        (Array.isArray(tags) ? tags : []).forEach(raw => {
            const clean = normalizeTagValue(raw);
            if (!clean) return;
            const lower = clean.toLowerCase();
            if (seen.has(lower)) return;
            seen.add(lower);
            cleanTags.push(clean);
        });

        session.tags = cleanTags;
        const hasExam = seen.has('exam');
        session.isExam = hasExam;
        session.examSession = hasExam;

        if (session.groups && typeof session.groups === 'object') {
            const targetGroups = (groupId && session.groups[groupId])
                ? [session.groups[groupId]]
                : Object.values(session.groups);
            targetGroups.forEach(grp => {
                if (Array.isArray(grp)) {
                    grp.forEach(st => { st.inExam = hasExam; });
                }
            });
        }
    }

    function getTagDisplayLabel(tag) {
        const lower = String(tag || '').toLowerCase();
        const preset = PRESET_TAGS.find(p => p.id === lower);
        if (preset) {
            return _t(preset.i18nKey, preset.fallback);
        }
        return tag;
    }

    function _renderTagChipsInModal() {
        const presetContainer = document.getElementById('ptAddSessionPresetTags');
        const activeContainer = document.getElementById('ptAddSessionActiveTags');
        const activeLower = new Set(_activeTags.map(tag => tag.toLowerCase()));
        const isExamCb = document.getElementById('ptAddSessionIsExamCb');
        if (isExamCb) {
            isExamCb.checked = activeLower.has('exam');
        }

        if (presetContainer) {
            presetContainer.innerHTML = '';
            PRESET_TAGS.forEach(preset => {
                const btn = document.createElement('button');
                btn.type = 'button';
                const isSelected = activeLower.has(preset.id);
                btn.className = 'pt-tag-chip-btn' + (isSelected ? ' active' : '') + (preset.id === 'exam' ? ' is-exam' : '');
                btn.textContent = _t(preset.i18nKey, preset.fallback);
                btn.addEventListener('click', () => {
                    toggleModalTag(preset.id);
                });
                presetContainer.appendChild(btn);
            });
        }

        if (activeContainer) {
            activeContainer.innerHTML = '';
            if (_activeTags.length === 0) {
                const empty = document.createElement('span');
                empty.className = 'pt-add-session-tags-empty';
                empty.textContent = _t('ptNoTagsSelected', 'No tags selected');
                activeContainer.appendChild(empty);
                return;
            }
            _activeTags.forEach(tag => {
                const pill = document.createElement('span');
                const isExam = tag.toLowerCase() === 'exam';
                pill.className = 'pt-session-tag-pill editable' + (isExam ? ' is-exam' : '');
                const labelSpan = document.createElement('span');
                labelSpan.textContent = getTagDisplayLabel(tag);
                pill.appendChild(labelSpan);

                const removeBtn = document.createElement('button');
                removeBtn.type = 'button';
                removeBtn.className = 'pt-tag-remove-btn';
                removeBtn.setAttribute('aria-label', 'Remove tag');
                removeBtn.textContent = 'x';
                removeBtn.addEventListener('click', () => {
                    _activeTags = _activeTags.filter(item => item.toLowerCase() !== tag.toLowerCase());
                    _renderTagChipsInModal();
                    _scheduleAddSessionAutosave('tag-remove');
                });
                pill.appendChild(removeBtn);
                activeContainer.appendChild(pill);
            });
        }
    }

    function toggleModalTag(tag) {
        const clean = normalizeTagValue(tag);
        if (!clean) return;
        const lower = clean.toLowerCase();
        const exists = _activeTags.some(item => item.toLowerCase() === lower);
        if (exists) {
            _activeTags = _activeTags.filter(item => item.toLowerCase() !== lower);
        } else {
            _activeTags.push(clean);
        }
        _renderTagChipsInModal();
        _scheduleAddSessionAutosave('tag-toggle');
    }

    function addCustomSessionTagFromInput() {
        const input = document.getElementById('ptAddSessionCustomTagInput');
        if (!input) return;
        const clean = normalizeTagValue(input.value);
        if (!clean) return;
        const lower = clean.toLowerCase();
        if (!_activeTags.some(item => item.toLowerCase() === lower)) {
            _activeTags.push(clean);
        }
        input.value = '';
        _renderTagChipsInModal();
        _scheduleAddSessionAutosave('tag-add');
    }

    function _buildRosterStudentsForGroup(groupId, isExam) {
        const students = [];
        try {
            const roster = (typeof STUDENTS_ROSTER !== 'undefined' && Array.isArray(STUDENTS_ROSTER)) ? STUDENTS_ROSTER : [];
            const meta = (typeof CLASS_GROUPS_META !== 'undefined' && CLASS_GROUPS_META) ? CLASS_GROUPS_META : {};
            const groupMeta = meta[groupId];

            let memberIds = null;
            if (groupMeta && Array.isArray(groupMeta.students)) {
                memberIds = groupMeta.students;
            } else if (typeof CLASS_GROUPS_DATA !== 'undefined' && CLASS_GROUPS_DATA && Array.isArray(CLASS_GROUPS_DATA[groupId])) {
                memberIds = CLASS_GROUPS_DATA[groupId];
            }

            if (Array.isArray(memberIds) && memberIds.length > 0) {
                const rosterMap = {};
                roster.forEach(s => { if (s && s.uuid) rosterMap[s.uuid] = s; });

                memberIds.forEach((entry, idx) => {
                    let stObj = null;
                    let displayName = '';
                    let uuid = null;
                    if (typeof entry === 'string') {
                        stObj = rosterMap[entry] || roster.find(s => s.uuid === entry);
                        if (stObj) {
                            uuid = stObj.uuid;
                            displayName = ((stObj.firstName || '') + ' ' + (stObj.lastName || '')).trim() || stObj.name || entry;
                        } else {
                            displayName = entry;
                        }
                    } else if (entry && typeof entry === 'object') {
                        uuid = entry.uuid || entry.id || null;
                        displayName = ((entry.firstName || '') + ' ' + (entry.lastName || '')).trim() || entry.name || '';
                    }
                    if (!displayName) return;
                    students.push({
                        id: Date.now() + idx + Math.random(),
                        uuid: uuid || undefined,
                        name: displayName,
                        pluses: 0,
                        minuses: 0,
                        teamPluses: 0,
                        teamMinuses: 0,
                        isPicked: false,
                        isAbsent: false,
                        badges: [],
                        notes: '',
                        inExam: !!isExam
                    });
                });
            }
        } catch (err) {
            console.warn('Could not build roster for manual session:', err);
        }
        return students;
    }

    function _updateExistingDateWarning() {
        const warnEl = document.getElementById('ptAddSessionDateNotice');
        const dateEl = document.getElementById('ptAddSessionDateInput');
        if (!warnEl || !dateEl || _editingSessionId) {
            if (warnEl) warnEl.classList.add('hidden');
            return;
        }
        const dateVal = dateEl.value;
        if (!dateVal || !currentGroupId) {
            warnEl.classList.add('hidden');
            return;
        }
        const existing = DB_EXPORT.find(s => s && s.groups && s.groups[currentGroupId] && String(s.id || '').split('T')[0] === dateVal);
        if (existing) {
            warnEl.textContent = _t('ptAddSessionDateExistsNotice', 'A session already exists on this date for this class. Saving will merge your tags and objectives into it.');
            warnEl.classList.remove('hidden');
        } else {
            warnEl.classList.add('hidden');
        }
    }

    function openAddSessionModal(sessionId = null) {
        if (!currentGroupId) {
            if (typeof showMessage === 'function') {
                showMessage(_t('ptMsgSelectClassFirst', 'Please select a class first.'), 'error');
            }
            return;
        }

        const modal = document.getElementById('ptAddSessionModal');
        if (!modal) return;

        _editingSessionId = sessionId || null;
        const existing = _editingSessionId
            ? DB_EXPORT.find(s => s && (s.id === _editingSessionId || s.date === _editingSessionId))
            : null;

        const titleEl = document.getElementById('ptAddSessionModalTitle');
        const dateEl = document.getElementById('ptAddSessionDateInput');
        const timeEl = document.getElementById('ptAddSessionTimeInput');
        const objEl = document.getElementById('ptAddSessionObjectivesInput');
        const customTagEl = document.getElementById('ptAddSessionCustomTagInput');
        const rosterRow = document.getElementById('ptAddSessionRosterRow');
        const rosterCb = document.getElementById('ptAddSessionIncludeRosterCb');
        const excludeCb = document.getElementById('ptAddSessionExcludeStatsCb');

        const now = new Date();
        const pad = n => String(n).padStart(2, '0');
        const todayStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
        const nowTimeStr = `${pad(now.getHours())}:${pad(now.getMinutes())}`;

        if (existing) {
            if (titleEl) titleEl.textContent = _t('ptEditSessionTagsTitle', 'Edit Session Details & Tags');
            const exDate = String(existing.id || '').split('T')[0] || todayStr;
            if (dateEl) {
                dateEl.value = exDate;
                dateEl.disabled = true;
            }
            if (timeEl) timeEl.value = existing.time || nowTimeStr;
            if (objEl) objEl.value = String(existing.lessonObjectives || existing.objectives || '');
            _activeTags = getSessionTags(existing, currentGroupId);
            if (excludeCb) excludeCb.checked = !!existing.excludedFromStats;
            if (rosterRow) rosterRow.classList.add('hidden');
        } else {
            if (titleEl) titleEl.textContent = _t('ptAddSessionModalTitle', 'Add Session to History');
            if (dateEl) {
                dateEl.value = todayStr;
                dateEl.disabled = false;
            }
            if (timeEl) timeEl.value = nowTimeStr;
            if (objEl) objEl.value = '';
            _activeTags = [];
            if (excludeCb) excludeCb.checked = false;
            if (rosterRow) rosterRow.classList.remove('hidden');
            if (rosterCb) rosterCb.checked = false;
        }

        if (customTagEl) customTagEl.value = '';
        _lazyCreatedSessionId = null;
        _renderTagChipsInModal();
        _updateExistingDateWarning();
        modal.classList.add('active');
        const ctrl = _getAddSessionAutosaveCtrl();
        if (ctrl) {
            ctrl.beginSession({ isCreate: !existing, meta: { sessionId: _editingSessionId } });
        }
    }

    async function closeAddSessionModal(options = {}) {
        if (!options.skipFlush) {
            const ctrl = _getAddSessionAutosaveCtrl();
            if (ctrl) await ctrl.flush('close');
        }
        const modal = document.getElementById('ptAddSessionModal');
        if (modal) modal.classList.remove('active');
        _editingSessionId = null;
        _lazyCreatedSessionId = null;
        _activeTags = [];
    }

    async function saveAddSessionModal(options = {}) {
        const silent = !!(options && options.silent);
        const keepOpen = !!(options && options.keepOpen);
        if (!currentGroupId) return false;

        const dateEl = document.getElementById('ptAddSessionDateInput');
        const timeEl = document.getElementById('ptAddSessionTimeInput');
        const objEl = document.getElementById('ptAddSessionObjectivesInput');
        const rosterCb = document.getElementById('ptAddSessionIncludeRosterCb');
        const excludeCb = document.getElementById('ptAddSessionExcludeStatsCb');
        const customTagEl = document.getElementById('ptAddSessionCustomTagInput');

        // Include any unsubmitted text in custom tag input
        if (customTagEl && normalizeTagValue(customTagEl.value)) {
            addCustomSessionTagFromInput();
        }

        const dateVal = dateEl ? dateEl.value.trim() : '';
        if (!dateVal) {
            if (!silent && typeof showMessage === 'function') {
                showMessage(_t('ptAddSessionErrDate', 'Please select a valid date.'), 'error');
            }
            return false;
        }
        const timeVal = (timeEl && timeEl.value.trim()) ? timeEl.value.trim() : '08:00';
        const objectivesVal = objEl ? objEl.value.trim() : '';
        const hasExam = _activeTags.some(tag => tag.toLowerCase() === 'exam');
        const isExcluded = !!(excludeCb && excludeCb.checked);

        let targetSession = null;
        if (_editingSessionId) {
            targetSession = DB_EXPORT.find(s => s && (s.id === _editingSessionId || s.date === _editingSessionId));
        } else {
            targetSession = DB_EXPORT.find(s => s && s.groups && s.groups[currentGroupId] && String(s.id || '').split('T')[0] === dateVal);
        }

        if (targetSession) {
            if (!targetSession.time) targetSession.time = timeVal;
            else if (_editingSessionId) targetSession.time = timeVal;
            if (objectivesVal) {
                targetSession.lessonObjectives = objectivesVal;
            } else if (_editingSessionId) {
                targetSession.lessonObjectives = '';
            }
            if (_editingSessionId) {
                applyTagsToSession(targetSession, _activeTags, currentGroupId);
            } else {
                const mergedTags = [...getSessionTags(targetSession, currentGroupId), ..._activeTags];
                applyTagsToSession(targetSession, mergedTags, currentGroupId);
            }
            targetSession.excludedFromStats = isExcluded;
        } else {
            const sessionId = `${dateVal}T${timeVal}:00`;
            const includeRoster = !!(rosterCb && rosterCb.checked);
            const students = includeRoster ? _buildRosterStudentsForGroup(currentGroupId, hasExam) : [];

            targetSession = {
                id: sessionId,
                time: timeVal,
                isManualSession: true,
                lessonObjectives: objectivesVal,
                tags: [..._activeTags],
                isExam: hasExam,
                examSession: hasExam,
                excludedFromStats: isExcluded,
                groups: {
                    [currentGroupId]: students
                }
            };
            DB_EXPORT.push(targetSession);
            if (!_editingSessionId) {
                _editingSessionId = sessionId;
                _lazyCreatedSessionId = sessionId;
            }
        }

        // Expand date filter if the newly added session is outside the current date range
        const dateFromEl = document.getElementById('dateFrom');
        const dateToEl = document.getElementById('dateTo');
        if (dateFromEl && dateFromEl.value && dateVal < dateFromEl.value) {
            dateFromEl.value = dateVal;
        }
        if (dateToEl && dateToEl.value && dateVal > dateToEl.value) {
            dateToEl.value = dateVal;
        }

        if (typeof syncGlobalDbExport === 'function') syncGlobalDbExport();
        if (typeof persistEditedGroupSessionsToDisk === 'function') {
            await persistEditedGroupSessionsToDisk(currentGroupId);
        }

        const wasEditing = !!_editingSessionId && !_lazyCreatedSessionId;
        if (!keepOpen) closeAddSessionModal({ skipFlush: true });

        if (typeof updateDashboard === 'function') updateDashboard();
        if (typeof currentStudentName !== 'undefined' && currentStudentName && typeof updateStudentDetails === 'function') {
            updateStudentDetails();
        }
        if (!silent && typeof showMessage === 'function') {
            showMessage(
                wasEditing
                    ? _t('ptMsgSessionUpdated', 'Session details updated.')
                    : _t('ptMsgSessionAdded', 'Session added to history.'),
                'success'
            );
        }
        return true;
    }

    function renderSessionTagPillsHtml(session, groupId) {
        const tags = getSessionTags(session, groupId);
        const effects = (typeof resolveSessionTagEffects === 'function') ? resolveSessionTagEffects(session, groupId) : null;
        const multText = (window.PtTagRules && typeof PtTagRules.formatMultiplierBadgeText === 'function')
            ? PtTagRules.formatMultiplierBadgeText(effects)
            : '';
        const isExcluded = !!(session && session.excludedFromStats);
        if (!tags.length && !multText && !isExcluded) return '';
        const sid = session ? session.id : '';
        const esc = typeof escapeHtml === 'function' ? escapeHtml : (s => String(s || ''));
        let html = tags.map(tag => {
            const lower = tag.toLowerCase();
            if (lower === 'exam') {
                return ` <span class="pt-exam-pill" title="${esc(_t('ptActionExitExamTitle', 'Remove Exam status'))}" onclick="event.stopPropagation(); toggleSessionExam('${esc(sid)}')">${esc(_t('ptBadgeExam', 'Exam'))}</span>`;
            }
            return ` <span class="pt-session-tag-pill" title="${esc(_t('ptEditSessionTagsTitle', 'Edit Session Details & Tags'))}" onclick="event.stopPropagation(); openAddSessionModal('${esc(sid)}')">${esc(getTagDisplayLabel(tag))}</span>`;
        }).join('');
        if (isExcluded) {
            html += ` <span class="pt-excluded-pill" title="${esc(_t('ptExcludeFromStatsLabel', 'Excluded from statistics & participation grade'))}" onclick="event.stopPropagation(); openAddSessionModal('${esc(sid)}')">${esc(_t('ptBadgeExcluded', 'Excluded'))}</span>`;
        }
        if (multText) {
            html += ` <span class="pt-tag-mult-badge" title="${esc(_t('ptTagMultBadgeTitle', 'Active tag multiplier for this session'))}">${esc(multText)}</span>`;
        }
        return html;
    }

    function setModalExamState(isExam) {
        const has = _activeTags.some(t => t.toLowerCase() === 'exam');
        if (isExam && !has) {
            _activeTags.unshift('exam');
        } else if (!isExam && has) {
            _activeTags = _activeTags.filter(t => t.toLowerCase() !== 'exam');
        }
        _renderTagChipsInModal();
        _scheduleAddSessionAutosave('exam-toggle');
    }

    window.setAddSessionModalExamState = setModalExamState;

    window.getSessionTags = getSessionTags;
    window.applyTagsToSession = applyTagsToSession;
    window.getSessionTagDisplayLabel = getTagDisplayLabel;
    window.renderSessionTagPillsHtml = renderSessionTagPillsHtml;
    window.openAddSessionModal = openAddSessionModal;
    window.closeAddSessionModal = closeAddSessionModal;
    window.saveAddSessionModal = saveAddSessionModal;
    window.addCustomSessionTagFromInput = addCustomSessionTagFromInput;
    window.updateAddSessionDateNotice = _updateExistingDateWarning;
})();
