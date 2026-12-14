'use strict';

const officeAgentNames = (() => {
  const STORAGE_KEY = 'office.agentNames.v1';
  const MAX_NAME_LENGTH = 60;
  const MAX_ENTRIES = 500;
  const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

  function isSafeKey(key) {
    return typeof key === 'string' && key.length > 0 && !FORBIDDEN_KEYS.has(key);
  }

  function sessionKey(id) {
    return String(id ?? '').trim().replace(/^orca_session_id:/, '');
  }

  function agentKey(agent) {
    return sessionKey(agent?.identity?.trim() || agent?.id?.trim());
  }

  function normalizeName(value) {
    if (typeof value !== 'string') return undefined;
    const cleaned = value
      .replace(/\s+/g, ' ')
      .replace(/[\u0000-\u001f\u007f]/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!cleaned) return undefined;
    const limited = [...cleaned].slice(0, MAX_NAME_LENGTH).join('').trim();
    return limited || undefined;
  }

  function setBounded(map, key, value) {
    map.delete(key);
    map.set(key, value);
    while (map.size > MAX_ENTRIES) {
      const oldest = map.keys().next().value;
      if (oldest === undefined) break;
      map.delete(oldest);
    }
  }

  function readLocal(localStorage) {
    const map = new Map();
    if (!localStorage) return map;
    try {
      const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null');
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return map;
      for (const [key, value] of Object.entries(raw)) {
        if (!isSafeKey(key)) continue;
        const normalized = normalizeName(value);
        if (normalized) setBounded(map, key, normalized);
      }
    } catch { /* Ignore malformed local mirror. */ }
    return map;
  }

  function writeLocal(localStorage, map) {
    if (!localStorage) return;
    try {
      if (!map.size) {
        localStorage.removeItem(STORAGE_KEY);
        return;
      }
      const out = {};
      for (const [key, value] of [...map.entries()].slice(-MAX_ENTRIES)) {
        if (isSafeKey(key)) out[key] = value;
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(out));
    } catch { /* Best-effort local cache. */ }
  }

  function createStore({ bridge, localStorage, onChange } = {}) {
    const mirror = readLocal(localStorage);
    const optimistic = new Map();
    let sequence = 0;

    function keysFor(agent) {
      const identity = agent?.identity ? sessionKey(agent.identity) : '';
      const id = agent?.id ? sessionKey(agent.id) : '';
      return { canonical: identity || id, identity, id };
    }

    function lookupOptimistic(agent) {
      const { identity, id } = keysFor(agent);
      if (isSafeKey(identity) && optimistic.has(identity)) return optimistic.get(identity);
      if (isSafeKey(id) && optimistic.has(id)) return optimistic.get(id);
      return undefined;
    }

    function lookupMirror(agent) {
      const { identity, id } = keysFor(agent);
      if (isSafeKey(identity) && mirror.has(identity)) return mirror.get(identity);
      if (isSafeKey(id) && mirror.has(id)) return mirror.get(id);
      return undefined;
    }

    function customNameFor(agent) {
      if (!agent) return undefined;
      const opt = lookupOptimistic(agent);
      if (opt) return opt.name ?? undefined;
      if (bridge) return normalizeName(agent.customName) ?? lookupMirror(agent);
      return lookupMirror(agent);
    }

    function hasCustomName(agent) {
      return Boolean(customNameFor(agent));
    }

    function labelFor(agent) {
      return (
        customNameFor(agent) ||
        agent?.title?.trim() ||
        (agent?.kind === 'chat' ? 'Chat sem título' : agent?.provider || 'Agente')
      );
    }

    function displayTitleFor(agent, scale = 1) {
      const title = labelFor(agent);
      if (title === 'Chat sem título') return title;
      const chars = [...title];
      const limit = scale >= 1.45 ? 18 : 12;
      return chars.length <= limit ? title : `${chars.slice(0, limit).join('').trimEnd()}…`;
    }

    function syncSnapshot(agents) {
      if (!bridge || !Array.isArray(agents)) return false;
      let mirrorChanged = false;
      let visibleChanged = false;
      for (const agent of agents) {
        const { canonical, identity, id } = keysFor(agent);
        if (!isSafeKey(canonical)) continue;
        const opt = lookupOptimistic(agent);
        if (opt?.status === 'pending') continue;
        if (opt?.status === 'confirmed') {
          if (isSafeKey(identity)) optimistic.delete(identity);
          if (isSafeKey(id)) optimistic.delete(id);
        }
        const snapName = normalizeName(agent.customName) ?? null;
        const prevMirror = lookupMirror(agent) ?? null;
        if (snapName) {
          const hadAlias = Boolean(identity && id && identity !== id && mirror.has(id));
          if (prevMirror !== snapName || hadAlias) {
            if (hadAlias) mirror.delete(id);
            setBounded(mirror, canonical, snapName);
            mirrorChanged = true;
            if (prevMirror !== snapName) visibleChanged = true;
          }
        } else {
          const delId = isSafeKey(id) ? mirror.delete(id) : false;
          const delIdentity = isSafeKey(identity) ? mirror.delete(identity) : false;
          if (delId || delIdentity) {
            mirrorChanged = true;
            visibleChanged = true;
          }
        }
      }
      if (mirrorChanged) writeLocal(localStorage, mirror);
      if (visibleChanged) onChange?.();
      return visibleChanged;
    }

    async function setName(agent, rawName) {
      if (!agent || typeof agent.id !== 'string' || !agent.id.trim()) {
        return { ok: false, error: 'Agente inválido.' };
      }
      const { canonical, id } = keysFor(agent);
      if (!isSafeKey(canonical)) return { ok: false, error: 'Agente inválido.' };

      const normalized = normalizeName(rawName);
      const nextValue = normalized ?? null;

      const hadPrevMirrorCanonical = mirror.has(canonical);
      const prevMirrorCanonical = mirror.get(canonical);
      const hadPrevMirrorId = isSafeKey(id) && id !== canonical && mirror.has(id);
      const prevMirrorId = hadPrevMirrorId ? mirror.get(id) : undefined;
      const hadPrevOptCanonical = optimistic.has(canonical);
      const prevOptCanonical = optimistic.get(canonical);
      const hadPrevOptId = isSafeKey(id) && id !== canonical && optimistic.has(id);
      const prevOptId = hadPrevOptId ? optimistic.get(id) : undefined;

      const seq = ++sequence;
      if (bridge) {
        if (isSafeKey(id) && id !== canonical) optimistic.delete(id);
        optimistic.set(canonical, { name: nextValue, seq, status: 'pending' });
      }
      if (isSafeKey(id) && id !== canonical) mirror.delete(id);
      if (normalized) setBounded(mirror, canonical, normalized);
      else mirror.delete(canonical);
      writeLocal(localStorage, mirror);
      onChange?.();

      if (!bridge) return { ok: true, customName: normalized };

      try {
        const result = await bridge.request('office.agentName.set', {
          agentId: agent.id,
          ...(agent.identity ? { identity: agent.identity } : {}),
          name: nextValue,
        });
        if (result?.ok) {
          const confirmedName = normalizeName(result.customName);
          if (optimistic.get(canonical)?.seq === seq) {
            const confirmedKey = isSafeKey(result.key) ? result.key : canonical;
            if (confirmedKey !== canonical) {
              optimistic.delete(canonical);
              mirror.delete(canonical);
            }
            optimistic.set(confirmedKey, { name: confirmedName ?? null, seq, status: 'confirmed' });
            if (confirmedName) setBounded(mirror, confirmedKey, confirmedName);
            else mirror.delete(confirmedKey);
            writeLocal(localStorage, mirror);
          }
          return { ok: true, customName: confirmedName };
        }
      } catch { /* Revert optimistic state below. */ }

      if (optimistic.get(canonical)?.seq === seq) {
        if (hadPrevOptCanonical) optimistic.set(canonical, prevOptCanonical);
        else optimistic.delete(canonical);
        if (isSafeKey(id) && id !== canonical) {
          if (hadPrevOptId) optimistic.set(id, prevOptId);
          else optimistic.delete(id);
        }
        if (hadPrevMirrorCanonical) setBounded(mirror, canonical, prevMirrorCanonical);
        else mirror.delete(canonical);
        if (isSafeKey(id) && id !== canonical) {
          if (hadPrevMirrorId) setBounded(mirror, id, prevMirrorId);
          else mirror.delete(id);
        }
        writeLocal(localStorage, mirror);
        onChange?.();
      }
      return { ok: false, error: 'Não foi possível salvar o nome do agente.' };
    }

    return {
      customNameFor,
      hasCustomName,
      labelFor,
      displayTitleFor,
      syncSnapshot,
      setName,
    };
  }

  return Object.freeze({
    STORAGE_KEY,
    MAX_NAME_LENGTH,
    MAX_ENTRIES,
    sessionKey,
    agentKey,
    normalizeName,
    createStore,
  });
})();

globalThis.officeAgentNames = officeAgentNames;
if (typeof module !== 'undefined' && module.exports) module.exports = officeAgentNames;
