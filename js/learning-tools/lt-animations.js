// ============================================================
// Learning Tools — 60fps GPU-Composited Animations & Effects
// ============================================================
(function () {
  'use strict';

  const STORAGE_KEY = 'cmt-lt-animations';
  const OVERLAY_STYLES = ['pop', 'slide', 'zoom', 'fade'];
  const COUNTDOWN_STYLES = ['pop', 'pulse', 'minimal'];

  const DEFAULTS = {
    enabled: true,
    overlayStyle: 'pop',
    countdownStyle: 'pop',
    confettiEnabled: true,
    shakeEnabled: true,
    turnBannerAnim: true
  };

  let _cfg = { ...DEFAULTS };
  let _confettiCanvas = null;
  let _confettiParticles = [];
  let _confettiRaf = null;

  function normalize(raw) {
    const src = (raw && typeof raw === 'object') ? raw : {};
    return {
      enabled: src.enabled !== false,
      overlayStyle: OVERLAY_STYLES.includes(src.overlayStyle) ? src.overlayStyle : DEFAULTS.overlayStyle,
      countdownStyle: COUNTDOWN_STYLES.includes(src.countdownStyle) ? src.countdownStyle : DEFAULTS.countdownStyle,
      confettiEnabled: src.confettiEnabled !== false,
      shakeEnabled: src.shakeEnabled !== false,
      turnBannerAnim: src.turnBannerAnim !== false
    };
  }

  function applyBodyClasses() {
    if (!document.body) return;
    document.body.classList.toggle('lt-anim-off', !_cfg.enabled);
    OVERLAY_STYLES.forEach(s => document.body.classList.remove('lt-ov-style-' + s));
    document.body.classList.add('lt-ov-style-' + _cfg.overlayStyle);
    COUNTDOWN_STYLES.forEach(s => document.body.classList.remove('lt-cd-style-' + s));
    document.body.classList.add('lt-cd-style-' + _cfg.countdownStyle);
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      _cfg = raw ? normalize(JSON.parse(raw)) : { ...DEFAULTS };
    } catch (_) {
      _cfg = { ...DEFAULTS };
    }
    applyBodyClasses();
    return get();
  }

  function save(next) {
    _cfg = normalize(next);
    applyBodyClasses();
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(_cfg)); } catch (_) {}
    return get();
  }

  function get() {
    return { ..._cfg };
  }

  function _ensureCanvas() {
    if (_confettiCanvas && document.body.contains(_confettiCanvas)) return _confettiCanvas;
    const c = document.createElement('canvas');
    c.id = 'lt-confetti-canvas';
    c.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:9950;';
    document.body.appendChild(c);
    _confettiCanvas = c;
    return c;
  }

  function burstConfetti(intensity = 'normal', accentColor = '') {
    if (!_cfg.enabled || !_cfg.confettiEnabled) return;
    if (typeof document === 'undefined' || !document.body) return;

    const canvas = _ensureCanvas();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);

    const palette = accentColor
      ? [accentColor, '#e2c96e', '#6abf8e', '#5b8fcc', '#ffffff']
      : ['#e2c96e', '#6abf8e', '#5b8fcc', '#8b7cc2', '#c96b6b'];

    const count = intensity === 'victory' ? 85 : (intensity === 'streak' ? 50 : 28);
    const originY = intensity === 'victory' ? h * 0.45 : h * 0.35;

    for (let i = 0; i < count; i++) {
      const angle = (Math.random() * Math.PI * 2);
      const speed = (intensity === 'victory' ? 5 : 3.5) + Math.random() * 7;
      _confettiParticles.push({
        x: w * 0.5 + (Math.random() - 0.5) * 140,
        y: originY + (Math.random() - 0.5) * 40,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 3.5,
        size: 6 + Math.random() * 6,
        color: palette[i % palette.length],
        rot: Math.random() * 360,
        vRot: (Math.random() - 0.5) * 14,
        life: 1.0,
        decay: 0.014 + Math.random() * 0.012
      });
    }

    if (_confettiRaf) return;

    const step = () => {
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      for (let i = _confettiParticles.length - 1; i >= 0; i--) {
        const p = _confettiParticles[i];
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.24; // gravity
        p.vx *= 0.99;
        p.rot += p.vRot;
        p.life -= p.decay;
        if (p.life <= 0) {
          _confettiParticles.splice(i, 1);
          continue;
        }
        ctx.save();
        ctx.globalAlpha = Math.max(0, p.life);
        ctx.translate(p.x, p.y);
        ctx.rotate((p.rot * Math.PI) / 180);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.65);
        ctx.restore();
      }

      if (_confettiParticles.length > 0) {
        _confettiRaf = requestAnimationFrame(step);
      } else {
        _confettiRaf = null;
        ctx.clearRect(0, 0, w, h);
      }
    };
    _confettiRaf = requestAnimationFrame(step);
  }

  function shakeActiveGame() {
    if (!_cfg.enabled || !_cfg.shakeEnabled) return;
    const sec = (typeof activeSection !== 'undefined') ? activeSection : '';
    const el = sec ? document.getElementById(sec) : null;
    if (!el) return;
    el.classList.remove('lt-shake-anim');
    void el.offsetWidth;
    el.classList.add('lt-shake-anim');
    setTimeout(() => el.classList.remove('lt-shake-anim'), 420);
  }

  function animateTurnBanner() {
    if (!_cfg.enabled || !_cfg.turnBannerAnim) return;
    const banner = document.getElementById('turn-banner');
    if (!banner) return;
    banner.classList.remove('lt-turn-pop');
    void banner.offsetWidth;
    banner.classList.add('lt-turn-pop');
  }

  function showStreakBadge(teamName, streakCount, color) {
    if (!_cfg.enabled || streakCount < 3) return;
    const existing = document.getElementById('lt-streak-pop-badge');
    if (existing) existing.remove();
    const badge = document.createElement('div');
    badge.id = 'lt-streak-pop-badge';
    badge.className = 'lt-streak-pop-badge';
    if (color) badge.style.borderColor = color;
    const lbl = (typeof window.tFmt === 'function' && window.t('ltStreakBadgeFmt') !== 'ltStreakBadgeFmt')
      ? window.tFmt('ltStreakBadgeFmt', { team: teamName, count: streakCount })
      : `${teamName} — ${streakCount}x Streak!`;
    badge.textContent = lbl;
    document.body.appendChild(badge);
    setTimeout(() => {
      if (badge.parentNode) badge.remove();
    }, 1800);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', load);
  } else {
    load();
  }

  window.ltAnimations = {
    OVERLAY_STYLES: OVERLAY_STYLES.slice(),
    COUNTDOWN_STYLES: COUNTDOWN_STYLES.slice(),
    DEFAULTS: { ...DEFAULTS },
    load,
    save,
    get,
    applyBodyClasses,
    burstConfetti,
    shakeActiveGame,
    animateTurnBanner,
    showStreakBadge
  };
})();
