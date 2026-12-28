/**
 * cm-animations.js — Animation customization settings & dedicated JSON persistence
 *
 * Persists badge flash size, badge animation type, team reveal duration,
 * and team reveal animation type in `user/cm-animation-settings.json`
 * (with localStorage fallback for standalone browser mode).
 */

const CM_ANIMATION_SETTINGS_FILE = 'cm-animation-settings.json';
const CM_ANIMATION_STORAGE_KEY = 'cms-animation-settings-v1';

const DEFAULT_ANIMATION_SETTINGS = {
    badgeSizeRem: 5,
    badgeAnimType: 'pop',
    teamDurationSec: 5,
    teamAnimType: 'fade-slide',
    studentBlinkType: 'blink',
    studentBlinkDurationSec: 4
};

const VALID_BADGE_ANIM_TYPES = new Set(['pop', 'bounce', 'spin', 'slide-up', 'zoom-burst', 'none']);
const VALID_TEAM_ANIM_TYPES = new Set(['fade-slide', 'pop', 'slide-left', 'zoom', 'none']);
const VALID_STUDENT_BLINK_TYPES = new Set(['blink', 'glow', 'inverse', 'none']);

let animationSettings = { ...DEFAULT_ANIMATION_SETTINGS };

/**
 * Normalizes and clamps raw animation settings against valid ranges and enums.
 */
function normalizeAnimationSettings(raw) {
    const src = (raw && typeof raw === 'object') ? raw : {};
    const sizeNum = Number(src.badgeSizeRem);
    const badgeSizeRem = Number.isFinite(sizeNum)
        ? Math.min(10, Math.max(2.5, Math.round(sizeNum * 2) / 2))
        : DEFAULT_ANIMATION_SETTINGS.badgeSizeRem;

    const rawBadgeType = String(src.badgeAnimType || '').trim().toLowerCase();
    const badgeAnimType = VALID_BADGE_ANIM_TYPES.has(rawBadgeType)
        ? rawBadgeType
        : DEFAULT_ANIMATION_SETTINGS.badgeAnimType;

    const durNum = Number(src.teamDurationSec);
    const teamDurationSec = Number.isFinite(durNum)
        ? Math.min(15, Math.max(1, Math.round(durNum * 2) / 2))
        : DEFAULT_ANIMATION_SETTINGS.teamDurationSec;

    const rawTeamType = String(src.teamAnimType || '').trim().toLowerCase();
    const teamAnimType = VALID_TEAM_ANIM_TYPES.has(rawTeamType)
        ? rawTeamType
        : DEFAULT_ANIMATION_SETTINGS.teamAnimType;

    const rawBlinkType = String(src.studentBlinkType || '').trim().toLowerCase();
    const studentBlinkType = VALID_STUDENT_BLINK_TYPES.has(rawBlinkType)
        ? rawBlinkType
        : DEFAULT_ANIMATION_SETTINGS.studentBlinkType;

    const blinkDurNum = Number(src.studentBlinkDurationSec);
    const studentBlinkDurationSec = Number.isFinite(blinkDurNum)
        ? Math.min(15, Math.max(1, Math.round(blinkDurNum * 2) / 2))
        : DEFAULT_ANIMATION_SETTINGS.studentBlinkDurationSec;

    return { badgeSizeRem, badgeAnimType, teamDurationSec, teamAnimType, studentBlinkType, studentBlinkDurationSec };
}

/**
 * Applies body class for student blink style so CSS rules target the active mode.
 */
function applyAnimationSettingsToDom() {
    if (!document.body) return;
    const s = normalizeAnimationSettings(animationSettings);
    VALID_STUDENT_BLINK_TYPES.forEach(t => document.body.classList.remove('cm-blink-type-' + t));
    document.body.classList.add('cm-blink-type-' + s.studentBlinkType);
}

function getStudentBlinkDurationMs() {
    const s = normalizeAnimationSettings(animationSettings);
    if (s.studentBlinkType === 'none') return 0;
    return s.studentBlinkDurationSec * 1000;
}

/**
 * Loads animation settings from `user/cm-animation-settings.json` or localStorage.
 */
async function loadAnimationSettings() {
    let loaded = null;
    try {
        if (typeof Desktop !== 'undefined' && typeof Desktop.isElectron === 'function' && Desktop.isElectron() && typeof Desktop.readText === 'function') {
            const res = await Desktop.readText('user', CM_ANIMATION_SETTINGS_FILE);
            const rawText = typeof res === 'string' ? res : (res && res.ok ? res.content : null);
            if (rawText) {
                loaded = JSON.parse(rawText);
            }
        }
    } catch (_) { }

    if (!loaded) {
        try {
            const ls = localStorage.getItem(CM_ANIMATION_STORAGE_KEY);
            if (ls) loaded = JSON.parse(ls);
        } catch (_) { }
    }

    animationSettings = normalizeAnimationSettings(loaded);
    applyAnimationSettingsToDom();
    if (typeof renderAnimationSettingsTab === 'function') {
        renderAnimationSettingsTab();
    }
    return animationSettings;
}

/**
 * Persists animation settings to `user/cm-animation-settings.json` and localStorage,
 * and broadcasts updates to the presentation window.
 */
async function saveAnimationSettings() {
    animationSettings = normalizeAnimationSettings(animationSettings);

    try {
        localStorage.setItem(CM_ANIMATION_STORAGE_KEY, JSON.stringify(animationSettings));
    } catch (_) { }

    if (typeof Desktop !== 'undefined' && typeof Desktop.isElectron === 'function' && Desktop.isElectron() && typeof Desktop.saveJson === 'function') {
        try {
            const res = await Desktop.saveJson('user', CM_ANIMATION_SETTINGS_FILE, animationSettings);
            if (res && res.ok === false && typeof showToast === 'function') {
                showToast(res.error || 'Failed to save animation settings', true);
            }
        } catch (err) {
            console.warn('saveAnimationSettings error:', err);
            if (typeof showToast === 'function') {
                showToast('Failed to save animation settings', true);
            }
        }
    }

    if (typeof PRESENTATION_MODE !== 'undefined' && !PRESENTATION_MODE && typeof _broadcastAnimation === 'function') {
        _broadcastAnimation('animation-settings', { settings: { ...animationSettings } });
    }
}

/**
 * Populates the Animations tab controls from `animationSettings`.
 */
function renderAnimationSettingsTab() {
    const s = normalizeAnimationSettings(animationSettings);
    const sizeSlider = document.getElementById('anim-badge-size-slider');
    const sizeVal = document.getElementById('anim-badge-size-val');
    const badgeTypeSel = document.getElementById('anim-badge-type-select');
    const teamDurSlider = document.getElementById('anim-team-duration-slider');
    const teamDurVal = document.getElementById('anim-team-duration-val');
    const teamTypeSel = document.getElementById('anim-team-type-select');
    const blinkTypeSel = document.getElementById('anim-blink-type-select');
    const blinkDurSlider = document.getElementById('anim-blink-duration-slider');
    const blinkDurVal = document.getElementById('anim-blink-duration-val');

    if (sizeSlider) sizeSlider.value = String(s.badgeSizeRem);
    if (sizeVal) sizeVal.textContent = `${s.badgeSizeRem} rem`;
    if (badgeTypeSel) badgeTypeSel.value = s.badgeAnimType;
    if (teamDurSlider) teamDurSlider.value = String(s.teamDurationSec);
    if (teamDurVal) teamDurVal.textContent = `${s.teamDurationSec} s`;
    if (teamTypeSel) teamTypeSel.value = s.teamAnimType;
    if (blinkTypeSel) blinkTypeSel.value = s.studentBlinkType;
    if (blinkDurSlider) blinkDurSlider.value = String(s.studentBlinkDurationSec);
    if (blinkDurVal) blinkDurVal.textContent = `${s.studentBlinkDurationSec} s`;
}

let _animSaveDebounce = null;
function _scheduleAnimationSettingsSave() {
    if (_animSaveDebounce) clearTimeout(_animSaveDebounce);
    _animSaveDebounce = setTimeout(() => {
        _animSaveDebounce = null;
        saveAnimationSettings();
    }, 200);
}

function setBadgeAnimationSize(val) {
    animationSettings = normalizeAnimationSettings({ ...animationSettings, badgeSizeRem: Number(val) });
    const sizeVal = document.getElementById('anim-badge-size-val');
    if (sizeVal) sizeVal.textContent = `${animationSettings.badgeSizeRem} rem`;
    _scheduleAnimationSettingsSave();
}

function setBadgeAnimationType(val) {
    animationSettings = normalizeAnimationSettings({ ...animationSettings, badgeAnimType: val });
    saveAnimationSettings();
}

function setTeamAnimationDuration(val) {
    animationSettings = normalizeAnimationSettings({ ...animationSettings, teamDurationSec: Number(val) });
    const teamDurVal = document.getElementById('anim-team-duration-val');
    if (teamDurVal) teamDurVal.textContent = `${animationSettings.teamDurationSec} s`;
    _scheduleAnimationSettingsSave();
}

function setTeamAnimationType(val) {
    animationSettings = normalizeAnimationSettings({ ...animationSettings, teamAnimType: val });
    saveAnimationSettings();
}

function setStudentBlinkType(val) {
    animationSettings = normalizeAnimationSettings({ ...animationSettings, studentBlinkType: val });
    applyAnimationSettingsToDom();
    saveAnimationSettings();
}

function setStudentBlinkDuration(val) {
    animationSettings = normalizeAnimationSettings({ ...animationSettings, studentBlinkDurationSec: Number(val) });
    const blinkDurVal = document.getElementById('anim-blink-duration-val');
    if (blinkDurVal) blinkDurVal.textContent = `${animationSettings.studentBlinkDurationSec} s`;
    _scheduleAnimationSettingsSave();
}

function resetAnimationSettings() {
    animationSettings = { ...DEFAULT_ANIMATION_SETTINGS };
    applyAnimationSettingsToDom();
    renderAnimationSettingsTab();
    saveAnimationSettings();
}

function previewBadgeAnimation() {
    if (typeof showBadgeFlash === 'function') {
        const prevEnabled = typeof animationsEnabled !== 'undefined' ? animationsEnabled : true;
        if (!prevEnabled && typeof showToast === 'function') {
            showToast('Board animations are currently toggled off', false);
            return;
        }
        showBadgeFlash('⭐');
    }
}

function previewTeamAnimation() {
    if (typeof animateTeamReveal === 'function') {
        const prevEnabled = typeof animationsEnabled !== 'undefined' ? animationsEnabled : true;
        if (!prevEnabled && typeof showToast === 'function') {
            showToast('Board animations are currently toggled off', false);
            return;
        }
        animateTeamReveal();
    }
}

function previewStudentBlink() {
    const prevEnabled = typeof animationsEnabled !== 'undefined' ? animationsEnabled : true;
    if (!prevEnabled && typeof showToast === 'function') {
        showToast('Board animations are currently toggled off', false);
        return;
    }
    applyAnimationSettingsToDom();
    const firstStudentEl = document.querySelector('#roster-list [data-student-id]');
    const sid = firstStudentEl ? firstStudentEl.getAttribute('data-student-id') : null;
    if (sid && typeof triggerStudentPickBlink === 'function') {
        triggerStudentPickBlink(sid);
    } else if (typeof showToast === 'function') {
        showToast('Select a class with students to preview highlight', false);
    }
}

document.addEventListener('DOMContentLoaded', async () => {
    if (window.__cmAppInitPromise) {
        try { await window.__cmAppInitPromise; } catch (_) { }
    }
    loadAnimationSettings().catch(err => console.warn('Initial animation settings load error:', err));
});
