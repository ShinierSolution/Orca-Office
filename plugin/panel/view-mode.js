'use strict';

const officeViewMode = (() => {
  const STORAGE_KEY = 'office.viewMode.v1';
  const DEFAULT_MODE = '2d';

  function normalizeMode(value) {
    return value === '3d' ? '3d' : DEFAULT_MODE;
  }

  function readLocal(localStorage) {
    try {
      return normalizeMode(localStorage?.getItem(STORAGE_KEY));
    } catch {
      return DEFAULT_MODE;
    }
  }

  function writeLocal(localStorage, mode) {
    try {
      localStorage?.setItem(STORAGE_KEY, mode);
    } catch { /* Local storage mirror is best-effort. */ }
  }

  function createStore({ orcaStorage, localStorage, onChange } = {}) {
    let current = DEFAULT_MODE;
    let choices = 0;

    function apply(mode) {
      if (mode === current) return;
      current = mode;
      onChange?.(current);
    }

    function initSync() {
      apply(readLocal(localStorage));
      return current;
    }

    async function syncFromOrca() {
      if (!orcaStorage) return current;
      const before = choices;
      try {
        const saved = await orcaStorage.get(STORAGE_KEY);
        // A choice made while the read was in flight is newer than the saved value.
        if (choices !== before) return current;
        if (saved !== null && saved !== undefined) {
          const mode = normalizeMode(saved);
          writeLocal(localStorage, mode);
          apply(mode);
        } else if (current !== DEFAULT_MODE) {
          await orcaStorage.set(STORAGE_KEY, current);
        }
      } catch { /* Keep local mirror active when Orca storage fails. */ }
      return current;
    }

    function get() {
      return current;
    }

    async function set(mode) {
      choices++;
      const next = normalizeMode(mode);
      writeLocal(localStorage, next);
      apply(next);
      try {
        await orcaStorage?.set(STORAGE_KEY, next);
      } catch { /* The mode still applies to this session and to the local mirror. */ }
      return next;
    }

    return { initSync, syncFromOrca, get, set };
  }

  function detectWebGL(doc = globalThis.document) {
    try {
      const view = doc?.defaultView ?? globalThis;
      if (!doc || (!view.WebGL2RenderingContext && !view.WebGLRenderingContext)) return false;
      const canvas = doc.createElement('canvas');
      const context = canvas.getContext('webgl2') || canvas.getContext('webgl');
      // Browsers cap live contexts; give this probe's slot back.
      context?.getExtension?.('WEBGL_lose_context')?.loseContext();
      return Boolean(context);
    } catch {
      return false;
    }
  }

  return Object.freeze({ STORAGE_KEY, DEFAULT_MODE, normalizeMode, createStore, detectWebGL });
})();

globalThis.officeViewMode = officeViewMode;
if (typeof module !== 'undefined' && module.exports) module.exports = officeViewMode;
