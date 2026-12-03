// Shared Session Tags — Presets, Normalization & Reusable Light Neobrutalist Tag Picker
(function (global) {
    'use strict';

    const PRESET_TAGS = [
        { id: 'exam', i18nKey: 'ptTagExam', fallback: 'Exam' },
        { id: 'quiz', i18nKey: 'ptTagQuiz', fallback: 'Quiz' },
        { id: 'lab', i18nKey: 'ptTagLab', fallback: 'Lab' },
        { id: 'review', i18nKey: 'ptTagReview', fallback: 'Review' },
        { id: 'oral', i18nKey: 'ptTagOral', fallback: 'Oral' },
        { id: 'project', i18nKey: 'ptTagProject', fallback: 'Project' }
    ];

    function _t(key, fallback) {
        try {
            if (typeof global.t === 'function') {
                const v = global.t(key);
                if (v && v !== key) return v;
            }
            if (global.i18n && typeof global.i18n.t === 'function') {
                const v = global.i18n.t(key);
                if (v && v !== key) return v;
            }
        } catch (_) {}
        return fallback || key;
    }

    function normalizeTagValue(raw) {
        return String(raw || '').trim().replace(/\s+/g, ' ');
    }

    function normalizeTags(tags, isExam) {
        const result = [];
        const seen = new Set();

        const push = (raw) => {
            const clean = normalizeTagValue(raw);
            if (!clean) return;
            const lower = clean.toLowerCase();
            if (seen.has(lower)) return;
            seen.add(lower);
            result.push(clean);
        };

        if (Array.isArray(tags)) {
            tags.forEach(push);
        } else if (typeof tags === 'string' && tags.trim()) {
            tags.split(',').forEach(push);
        }

        if (isExam === true && !seen.has('exam')) {
            result.unshift('exam');
        } else if (isExam === false && seen.has('exam')) {
            return result.filter(tag => tag.toLowerCase() !== 'exam');
        }
        return result;
    }

    function hasExamTag(tags) {
        if (!Array.isArray(tags)) return false;
        return tags.some(tag => normalizeTagValue(tag).toLowerCase() === 'exam');
    }

    function getTagLabel(tag) {
        const clean = normalizeTagValue(tag);
        if (!clean) return '';
        const lower = clean.toLowerCase();
        const preset = PRESET_TAGS.find(p => p.id === lower);
        if (preset) return _t(preset.i18nKey, preset.fallback);
        return clean;
    }

    function escapeAttr(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function renderTagPillsHtml(tags, options) {
        const opts = options || {};
        const list = normalizeTags(tags);
        if (!list.length) return '';
        const max = opts.max || list.length;
        const shown = list.slice(0, max);
        const extra = list.length - shown.length;

        let html = shown.map(tag => {
            const isExam = tag.toLowerCase() === 'exam';
            const cls = 'cmt-session-tag-pill' + (isExam ? ' is-exam' : '') + (opts.compact ? ' compact' : '');
            return `<span class="${cls}" data-session-tag="${escapeAttr(tag)}">${escapeAttr(getTagLabel(tag))}</span>`;
        }).join('');

        if (extra > 0) {
            html += `<span class="cmt-session-tag-pill compact">+${extra}</span>`;
        }
        return html;
    }

    function renderTagPicker(containerEl, initialTags, onChange, options) {
        if (!containerEl || typeof document === 'undefined') return null;
        const opts = options || {};
        let currentTags = normalizeTags(initialTags);

        containerEl.innerHTML = '';
        containerEl.classList.add('cmt-tag-picker');

        const presetRow = document.createElement('div');
        presetRow.className = 'cmt-tag-chips-row';

        const customRow = document.createElement('div');
        customRow.className = 'cmt-custom-tag-row';

        const customInput = document.createElement('input');
        customInput.type = 'text';
        customInput.className = 'cmt-tag-input';
        customInput.placeholder = _t('ptCustomTagPlaceholder', 'Custom tag (e.g. Field Trip, Guest)...');

        const addBtn = document.createElement('button');
        addBtn.type = 'button';
        addBtn.className = 'cmt-tag-add-btn';
        addBtn.textContent = _t('ptAddTagBtn', 'Add Tag');

        customRow.appendChild(customInput);
        customRow.appendChild(addBtn);

        const activeRow = document.createElement('div');
        activeRow.className = 'cmt-active-tags-row';

        containerEl.appendChild(presetRow);
        containerEl.appendChild(customRow);
        containerEl.appendChild(activeRow);

        const emit = () => {
            if (typeof onChange === 'function') onChange([...currentTags]);
        };

        const syncUi = () => {
            const activeLower = new Set(currentTags.map(t => t.toLowerCase()));
            presetRow.innerHTML = '';
            PRESET_TAGS.forEach(preset => {
                const btn = document.createElement('button');
                btn.type = 'button';
                const isSel = activeLower.has(preset.id);
                btn.className = 'cmt-tag-chip-btn' + (isSel ? ' active' : '') + (preset.id === 'exam' ? ' is-exam' : '');
                btn.textContent = _t(preset.i18nKey, preset.fallback);
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (activeLower.has(preset.id)) {
                        currentTags = currentTags.filter(t => t.toLowerCase() !== preset.id);
                    } else {
                        currentTags = normalizeTags([...currentTags, preset.id]);
                    }
                    syncUi();
                    emit();
                });
                presetRow.appendChild(btn);
            });

            activeRow.innerHTML = '';
            if (currentTags.length === 0) {
                const empty = document.createElement('span');
                empty.className = 'cmt-tags-empty';
                empty.textContent = _t('ptNoTagsSelected', 'No tags selected');
                activeRow.appendChild(empty);
                return;
            }
            currentTags.forEach(tag => {
                const isExam = tag.toLowerCase() === 'exam';
                const pill = document.createElement('span');
                pill.className = 'cmt-session-tag-pill editable' + (isExam ? ' is-exam' : '');
                const lbl = document.createElement('span');
                lbl.textContent = getTagLabel(tag);
                pill.appendChild(lbl);

                const rm = document.createElement('button');
                rm.type = 'button';
                rm.className = 'cmt-tag-remove-btn';
                rm.setAttribute('aria-label', 'Remove tag');
                rm.textContent = 'x';
                rm.addEventListener('click', (e) => {
                    e.stopPropagation();
                    currentTags = currentTags.filter(t => t.toLowerCase() !== tag.toLowerCase());
                    syncUi();
                    emit();
                });
                pill.appendChild(rm);
                activeRow.appendChild(pill);
            });
        };

        const addCustom = () => {
            const clean = normalizeTagValue(customInput.value);
            if (!clean) return;
            currentTags = normalizeTags([...currentTags, clean]);
            customInput.value = '';
            syncUi();
            emit();
        };

        addBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            addCustom();
        });
        customInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                e.stopPropagation();
                addCustom();
            }
        });

        syncUi();

        return {
            getTags: () => [...currentTags],
            setTags: (nextTags) => {
                currentTags = normalizeTags(nextTags);
                syncUi();
            },
            flushInput: () => {
                if (normalizeTagValue(customInput.value)) addCustom();
                return [...currentTags];
            }
        };
    }

    const api = {
        PRESET_TAGS,
        normalizeTagValue,
        normalizeTags,
        hasExamTag,
        getTagLabel,
        renderTagPillsHtml,
        renderTagPicker
    };

    if (typeof module !== 'undefined' && module.exports) {
        module.exports = api;
    }
    if (global) {
        global.SessionTags = api;
    }
})(typeof window !== 'undefined' ? window : globalThis);
