// js/pins.js - Shared pinned items management library
(function() {
  const STORAGE_KEY = 'cmt-pinned-items';
  const FILE_TARGET = 'user';
  const FILE_NAME = 'pinned-items.json';

  async function getPins() {
    let pins = [];
    // 1. Try local storage first as local cache
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) pins = JSON.parse(raw);
    } catch (e) {}

    // 2. In Electron, try reading from the shared file
    if (window.Desktop && typeof Desktop.readJson === 'function') {
      try {
        const res = await Desktop.readJson(FILE_TARGET, FILE_NAME);
        if (res && res.ok && Array.isArray(res.data)) {
          pins = res.data;
          // Synchronize local storage cache
          localStorage.setItem(STORAGE_KEY, JSON.stringify(pins));
        }
      } catch (e) {
        console.warn('pins: could not read pinned-items.json:', e);
      }
    }
    return pins;
  }

  async function savePins(pins) {
    if (!Array.isArray(pins)) return false;
    
    // Update local storage
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(pins));
    } catch (e) {}

    // In Electron, save to the shared file
    if (window.Desktop && typeof Desktop.saveJson === 'function') {
      try {
        const res = await Desktop.saveJson(FILE_TARGET, FILE_NAME, pins);
        return !!(res && res.ok);
      } catch (e) {
        console.error('pins: could not write pinned-items.json:', e);
        return false;
      }
    }
    return true;
  }

  function pinKey(p) {
    if (!p || typeof p !== 'object') return '';
    return [
      p.type || '',
      p.relativePath || '',
      p.id || '',
      p.classId || '',
      p.planId || '',
      p.appId || '',
      p.url || '',
      p.tag || ''
    ].join('|');
  }

  function matchesPin(p, itemMatch) {
    if (!p || !itemMatch) return false;
    if (p.type !== itemMatch.type) return false;
    if (itemMatch.relativePath !== undefined && p.relativePath !== itemMatch.relativePath) return false;
    if (itemMatch.classId !== undefined && p.classId !== itemMatch.classId) return false;
    if (itemMatch.planId !== undefined && p.planId !== itemMatch.planId) return false;
    if (itemMatch.id !== undefined && p.id !== itemMatch.id) return false;
    if (itemMatch.appId !== undefined && p.appId !== itemMatch.appId) return false;
    if (itemMatch.url !== undefined && p.url !== itemMatch.url) return false;
    if (itemMatch.tag !== undefined && p.tag !== itemMatch.tag) return false;
    return true;
  }

  async function pinItem(item) {
    if (!item || !item.type || !item.title) return false;
    const pins = await getPins();
    // Check for duplicates
    const exists = pins.some(p =>
      p.type === item.type &&
      (p.relativePath === item.relativePath || (p.relativePath === undefined && item.relativePath === undefined)) &&
      (p.id === item.id || (p.id === undefined && item.id === undefined)) &&
      (p.classId === item.classId || (p.classId === undefined && item.classId === undefined)) &&
      (p.planId === item.planId || (p.planId === undefined && item.planId === undefined)) &&
      (p.appId === item.appId || (p.appId === undefined && item.appId === undefined)) &&
      (p.url === item.url || (p.url === undefined && item.url === undefined)) &&
      (p.tag === item.tag || (p.tag === undefined && item.tag === undefined))
    );
    if (exists) return true;

    pins.push(item);
    return await savePins(pins);
  }

  async function unpinItem(itemMatch) {
    if (!itemMatch) return false;
    const pins = await getPins();
    const filtered = pins.filter(p => !matchesPin(p, itemMatch));

    if (filtered.length === pins.length) return true; // nothing changed
    return await savePins(filtered);
  }

  async function isPinned(itemMatch) {
    if (!itemMatch) return false;
    const pins = await getPins();
    return pins.some(p => matchesPin(p, itemMatch));
  }

  async function updatePin(itemMatch, patch) {
    if (!itemMatch || !patch || typeof patch !== 'object') return false;
    const pins = await getPins();
    let updated = false;
    for (let i = 0; i < pins.length; i++) {
      if (matchesPin(pins[i], itemMatch)) {
        pins[i] = Object.assign({}, pins[i], patch);
        updated = true;
        break;
      }
    }
    if (!updated) return false;
    return await savePins(pins);
  }

  async function movePin(fromIndex, toIndex) {
    const pins = await getPins();
    if (fromIndex < 0 || fromIndex >= pins.length || toIndex < 0 || toIndex >= pins.length || fromIndex === toIndex) {
      return false;
    }
    const [moved] = pins.splice(fromIndex, 1);
    pins.splice(toIndex, 0, moved);
    return await savePins(pins);
  }

  async function reorderPins(orderedKeys) {
    if (!Array.isArray(orderedKeys)) return false;
    const pins = await getPins();
    const map = new Map();
    pins.forEach(p => map.set(pinKey(p), p));
    const next = [];
    orderedKeys.forEach(k => {
      if (map.has(k)) {
        next.push(map.get(k));
        map.delete(k);
      }
    });
    map.forEach(p => next.push(p));
    return await savePins(next);
  }

  async function updatePinPath(target, oldRelPath, newRelPath, newTitle) {
    if (!oldRelPath || !newRelPath) return false;
    const pins = await getPins();
    let updated = false;
    const normOld = String(oldRelPath || '').replace(/\\/g, '/');
    const normNew = String(newRelPath || '').replace(/\\/g, '/');

    pins.forEach(p => {
      const pTarget = p.target || 'user';
      const pRel = String(p.relativePath || '').replace(/\\/g, '/');
      if ((pTarget === target || target === 'user') && (pRel === normOld || pRel.startsWith(normOld + '/'))) {
        p.relativePath = normNew + pRel.slice(normOld.length);
        if (pRel === normOld && newTitle) {
          p.title = newTitle;
        }
        updated = true;
      }
    });

    if (typeof window !== 'undefined' && window.LinksService && typeof window.LinksService.updatePath === 'function') {
      window.LinksService.updatePath(normOld, normNew).catch(function() {});
    }

    if (updated) {
      return await savePins(pins);
    }
    return true;
  }

  // Expose to window
  window.Pins = {
    getPins,
    savePins,
    pinItem,
    unpinItem,
    isPinned,
    updatePin,
    movePin,
    reorderPins,
    pinKey,
    updatePinPath
  };
})();
