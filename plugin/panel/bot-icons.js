'use strict';

// Ícone do robô (bot do Orca). Precedência: imagem escolhida pelo usuário (storage:own + espelho local)
// > imagem/emoji vindos do bot (RPC office.botIcon) > emblema com cor e código do mascote > inicial do nome.
const officeBotIcons = (() => {
  const STORAGE_KEY = 'office.botIcons.v1';
  const MAX_IMAGE_BYTES = 131072;
  const MAX_ENTRIES = 100;
  const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
  const IMAGE = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

  function normalizeImage(value) {
    return typeof value === 'string' && value.length <= MAX_IMAGE_BYTES && IMAGE.test(value) ? value : undefined;
  }

  function hash(text) {
    let value = 2166136261;
    for (const char of String(text)) value = Math.imul(value ^ char.charCodeAt(0), 16777619) >>> 0;
    return value;
  }

  function hslToHex(h, s, l) {
    const a = s * Math.min(l, 1 - l);
    const channel = (n) => {
      const k = (n + h / 30) % 12;
      return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
    };
    return '#' + [channel(0), channel(8), channel(4)].map((value) => value.toString(16).padStart(2, '0')).join('');
  }

  // Cor determinística a partir do código do mascote (a arte interna do Orca não é exposta a plugins).
  function mascotStyle(code) {
    const text = String(code ?? '');
    return { color: hslToHex(hash(text.toLowerCase()) % 360, 0.5, 0.42), label: text.slice(0, 2).toUpperCase() };
  }

  function describe({ name, override, remote } = {}) {
    const own = normalizeImage(override);
    if (own) return { kind: 'image', src: own };
    if (remote && typeof remote.src === 'string' && normalizeImage(remote.src)) return { kind: 'image', src: remote.src };
    if (remote?.kind === 'emoji' && typeof remote.emoji === 'string') return { kind: 'emoji', emoji: remote.emoji };
    if (remote?.kind === 'mascot') return { kind: 'emblem', ...mascotStyle(remote.code) };
    const text = String(name ?? '').trim();
    return { kind: 'emblem', color: mascotStyle(text).color, label: [...text][0]?.toUpperCase() ?? '?' };
  }

  function parseOverrides(raw) {
    const map = new Map();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return map;
    for (const [key, value] of Object.entries(raw)) {
      if (map.size >= MAX_ENTRIES) break;
      if (!key || key.length > 128 || FORBIDDEN_KEYS.has(key)) continue;
      const image = normalizeImage(value);
      if (image) map.set(key, image);
    }
    return map;
  }

  function createStore({ orcaStorage, localStorage, request } = {}) {
    let overrides = new Map();
    const remote = new Map();
    const requested = new Set();

    function writeLocal() {
      if (!localStorage) return;
      try {
        if (overrides.size) localStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(overrides)));
        else localStorage.removeItem(STORAGE_KEY);
      } catch { /* O espelho local é best-effort. */ }
    }

    function initSync() {
      try {
        overrides = parseOverrides(JSON.parse(localStorage?.getItem(STORAGE_KEY) ?? 'null'));
      } catch {
        overrides = new Map();
      }
      return overrides;
    }

    async function syncFromOrca() {
      if (!orcaStorage) return;
      try {
        const saved = await orcaStorage.get(STORAGE_KEY);
        if (saved !== null && saved !== undefined) {
          overrides = parseOverrides(saved);
          writeLocal();
        } else if (overrides.size) {
          await orcaStorage.set(STORAGE_KEY, Object.fromEntries(overrides));
        }
      } catch { /* Mantém o espelho local se o armazenamento do Orca falhar. */ }
    }

    async function setOverride(botId, dataUrl) {
      if (dataUrl === null) overrides.delete(botId);
      else {
        const image = normalizeImage(dataUrl);
        if (!image) throw new Error('Escolha uma imagem PNG, JPEG ou WebP de até 128 KiB.');
        overrides.delete(botId);
        overrides.set(botId, image);
        while (overrides.size > MAX_ENTRIES) overrides.delete(overrides.keys().next().value);
      }
      writeLocal();
      if (!orcaStorage) return;
      try {
        if (overrides.size) await orcaStorage.set(STORAGE_KEY, Object.fromEntries(overrides));
        else await orcaStorage.delete(STORAGE_KEY);
      } catch { /* Fica só no espelho local até a próxima sincronização. */ }
    }

    function visualFor(bot) {
      if (request && !requested.has(bot.id)) {
        requested.add(bot.id);
        Promise.resolve().then(() => request('office.botIcon', { botId: bot.id }))
          .then((icon) => remote.set(bot.id, icon), () => remote.set(bot.id, { none: true }));
      }
      return describe({ name: bot.name, override: overrides.get(bot.id), remote: remote.get(bot.id) });
    }

    return { initSync, syncFromOrca, overrideFor: (botId) => overrides.get(botId), setOverride, visualFor };
  }

  return { STORAGE_KEY, MAX_IMAGE_BYTES, normalizeImage, mascotStyle, describe, createStore };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = officeBotIcons;
globalThis.officeBotIcons = officeBotIcons;
