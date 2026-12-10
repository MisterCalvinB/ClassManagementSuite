// Participation Tracker — Sticky Quick-Jump Bar, View Tabs, Overview Filter & Student Navigation
(function () {
    'use strict';

    let currentViewMode = 'all';

    function ptNavT(key, fallback) {
        if (typeof t === 'function') {
            const val = t(key);
            if (val && val !== key) return val;
        }
        return fallback;
    }

    function getDisplayStudentName(name) {
        return (typeof getPtStudentDisplayName === 'function') ? getPtStudentDisplayName(name) : name;
    }

    function getOrderedGroupStudents() {
        const list = (typeof classOverviewData !== 'undefined' && Array.isArray(classOverviewData))
            ? classOverviewData.map(s => s && s.name).filter(Boolean)
            : [];
        if (list.length > 0) {
            return [...list].sort((a, b) => getDisplayStudentName(a).localeCompare(getDisplayStudentName(b)));
        }
        if (typeof extractStudentsForGroup === 'function' && typeof currentGroupId !== 'undefined' && currentGroupId) {
            return extractStudentsForGroup(currentGroupId).sort((a, b) => getDisplayStudentName(a).localeCompare(getDisplayStudentName(b)));
        }
        return [];
    }

    function syncQuickStudentSelect() {
        const sel = document.getElementById('ptQuickStudentSelect');
        if (!sel) return;

        const students = getOrderedGroupStudents();
        const placeholderText = ptNavT('ptQuickJumpStudent', 'Jump to student...');

        const frag = document.createDocumentFragment();
        const defaultOpt = document.createElement('option');
        defaultOpt.value = '';
        defaultOpt.textContent = placeholderText;
        frag.appendChild(defaultOpt);

        students.forEach(name => {
            const opt = document.createElement('option');
            opt.value = name;
            opt.textContent = getDisplayStudentName(name);
            frag.appendChild(opt);
        });

        sel.innerHTML = '';
        sel.appendChild(frag);
        sel.value = (typeof currentStudentName !== 'undefined' && currentStudentName && students.includes(currentStudentName))
            ? currentStudentName
            : '';
    }

    function openStudentProfileModal() {
        const modal = document.getElementById('ptStudentProfileModal');
        if (modal) modal.classList.add('active');
    }

    function closeStudentProfileModal() {
        const modal = document.getElementById('ptStudentProfileModal');
        if (modal) modal.classList.remove('active');
    }

    function selectPtStudent(studentName, opts) {
        if (!studentName) return;

        if (typeof currentStudentName !== 'undefined') {
            currentStudentName = studentName;
        } else {
            window.currentStudentName = studentName;
        }

        document.querySelectorAll('#classOverviewTableBody tr').forEach(r => {
            r.classList.toggle('selected-student', r.dataset.studentName === studentName);
        });

        if (typeof updateStudentDetails === 'function') {
            updateStudentDetails();
        }
        syncQuickStudentSelect();
        openStudentProfileModal();

        requestAnimationFrame(() => {
            if (typeof renderStudentChartCanvas === 'function') {
                try { renderStudentChartCanvas(); } catch (_) {}
            }
        });
    }

    function stepStudent(delta) {
        const students = getOrderedGroupStudents();
        if (!students.length) return;
        const idx = (typeof currentStudentName !== 'undefined' && currentStudentName)
            ? students.indexOf(currentStudentName)
            : -1;
        let nextIdx = idx + delta;
        if (idx === -1) {
            nextIdx = delta > 0 ? 0 : students.length - 1;
        } else {
            if (nextIdx < 0 || nextIdx >= students.length) return;
        }
        selectPtStudent(students[nextIdx], { scroll: currentViewMode === 'all' });
    }

    function setPtViewMode(mode) {
        const valid = ['all', 'sessions', 'students'];
        const nextMode = valid.includes(mode) ? mode : 'all';
        currentViewMode = nextMode;

        document.body.classList.remove('pt-view-sessions', 'pt-view-students', 'pt-view-profile', 'pt-view-compare');
        if (nextMode !== 'all') {
            document.body.classList.add('pt-view-' + nextMode);
        }

        document.querySelectorAll('#ptQuickNavBar .pt-view-tab').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.ptView === nextMode);
        });

        requestAnimationFrame(() => {
            if ((nextMode === 'all' || nextMode === 'sessions') && typeof renderClassChartCanvas === 'function') {
                try { renderClassChartCanvas(); } catch (_) {}
            }
        });
    }

    function applyPtOverviewFilter() {
        const input = document.getElementById('ptOverviewFilterInput');
        const clearBtn = document.getElementById('ptOverviewFilterClearBtn');
        const tbody = document.getElementById('classOverviewTableBody');
        if (!input || !tbody) return;

        const q = String(input.value || '').trim().toLowerCase();
        if (clearBtn) {
            clearBtn.classList.toggle('hidden', !q);
        }

        const rows = tbody.querySelectorAll('tr');
        rows.forEach(row => {
            if (!q) {
                row.style.display = '';
                return;
            }
            const rawName = String(row.dataset.studentName || '').toLowerCase();
            const dispName = getDisplayStudentName(row.dataset.studentName || '').toLowerCase();
            const match = rawName.includes(q) || dispName.includes(q);
            row.style.display = match ? '' : 'none';
        });
    }

    function focusGlobalStudentSearch() {
        const input = document.getElementById('ptStudentSearchInput');
        if (!input) return;
        input.focus();
        input.select();
    }

    function bindStudentNavEvents() {
        // View mode tabs
        const navBar = document.getElementById('ptQuickNavBar');
        if (navBar) {
            navBar.addEventListener('click', (e) => {
                const tab = e.target.closest('.pt-view-tab[data-pt-view]');
                if (tab) {
                    setPtViewMode(tab.dataset.ptView);
                }
            });
        }

        // Quick student dropdown
        const quickSelect = document.getElementById('ptQuickStudentSelect');
        if (quickSelect) {
            quickSelect.addEventListener('change', () => {
                if (quickSelect.value) {
                    selectPtStudent(quickSelect.value);
                }
            });
        }

        // Class Overview inline filter
        const filterInput = document.getElementById('ptOverviewFilterInput');
        const filterClear = document.getElementById('ptOverviewFilterClearBtn');
        if (filterInput) {
            filterInput.addEventListener('input', applyPtOverviewFilter);
            filterInput.addEventListener('keydown', (e) => {
                if (e.key === 'Escape') {
                    filterInput.value = '';
                    applyPtOverviewFilter();
                    filterInput.blur();
                }
            });
        }
        if (filterClear) {
            filterClear.addEventListener('click', () => {
                if (filterInput) {
                    filterInput.value = '';
                    applyPtOverviewFilter();
                    filterInput.focus();
                }
            });
        }

        // Delegated clicks inside Student Profile header actions
        const detailStats = document.getElementById('studentDetailStats');
        if (detailStats) {
            detailStats.addEventListener('click', (e) => {
                if (e.target.closest('#ptProfilePrevBtn')) {
                    stepStudent(-1);
                } else if (e.target.closest('#ptProfileNextBtn')) {
                    stepStudent(1);
                } else if (e.target.closest('#ptProfileEditBtn')) {
                    if (typeof currentStudentName !== 'undefined' && currentStudentName && typeof openStudentEditModal === 'function') {
                        openStudentEditModal(currentStudentName);
                    }
                } else if (e.target.closest('#ptProfileBackBtn')) {
                    closeStudentProfileModal();
                }
            });
        }

        // Student Profile Modal close button & backdrop
        const profileModal = document.getElementById('ptStudentProfileModal');
        const profileCloseBtn = document.getElementById('ptStudentProfileCloseBtn');
        if (profileCloseBtn) {
            profileCloseBtn.addEventListener('click', closeStudentProfileModal);
        }
        if (profileModal) {
            profileModal.addEventListener('click', (e) => {
                if (e.target === profileModal) closeStudentProfileModal();
            });
        }

        // Global keyboard shortcuts: Ctrl+K or '/' to search; Alt+Left/Right to step students
        document.addEventListener('keydown', (e) => {
            const activeTag = (document.activeElement && document.activeElement.tagName) ? document.activeElement.tagName.toLowerCase() : '';
            const isTyping = activeTag === 'input' || activeTag === 'textarea' || activeTag === 'select' || (document.activeElement && document.activeElement.isContentEditable);

            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                focusGlobalStudentSearch();
                return;
            }
            if (!isTyping && e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
                e.preventDefault();
                focusGlobalStudentSearch();
                return;
            }
            if (e.altKey && !e.ctrlKey && !e.metaKey && typeof currentStudentName !== 'undefined' && currentStudentName) {
                if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    stepStudent(-1);
                } else if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    stepStudent(1);
                }
            }
        });
    }

    document.addEventListener('DOMContentLoaded', () => {
        bindStudentNavEvents();
        syncQuickStudentSelect();
    });

    window.PtStudentNav = {
        getOrderedGroupStudents,
        syncQuickStudentSelect,
        selectPtStudent,
        openStudentProfileModal,
        closeStudentProfileModal,
        stepStudent,
        setPtViewMode,
        applyPtOverviewFilter,
        getViewMode: () => currentViewMode
    };
})();
