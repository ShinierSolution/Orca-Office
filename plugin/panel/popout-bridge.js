'use strict';

const officePopoutBridge = (() => {
  const POPOUT_PATH = /^\/p\/[A-Za-z0-9_-]+\//;

  function isPopoutLocation(loc) {
    if (!loc) return false;
    return loc.protocol === 'http:'
      && (loc.hostname === '127.0.0.1' || loc.hostname === 'localhost')
      && POPOUT_PATH.test(loc.pathname || '');
  }

  function createBridge(deps) {
    const fetchFn = deps.fetch;
    const EventSourceCtor = deps.EventSource;
    const onConnectionChange = typeof deps.onConnectionChange === 'function' ? deps.onConnectionChange : () => {};
    let source = null;
    const listeners = new Map();

    async function postJson(url, payload) {
      const response = await fetchFn(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Office-Popout': '1' },
        body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const err = new Error(data.error || `HTTP ${response.status}`);
        err.code = data.error || 'action_failed';
        throw err;
      }
      return data;
    }

    function ensureSource() {
      if (source || !EventSourceCtor) return source;
      source = new EventSourceCtor('./events');
      source.onopen = () => onConnectionChange(true);
      source.onerror = () => onConnectionChange(false);
      return source;
    }

    function closeSourceIfIdle() {
      if (!source || listeners.size > 0) return;
      source.close();
      source = null;
    }

    return {
      popout: true,
      plugin: {
        async request(name, input) {
          const data = await postJson('./api/rpc', { name, input });
          return data.output;
        },
        on(event, handler) {
          if (typeof handler !== 'function') return { dispose() {} };
          const es = ensureSource();
          if (!es) return { dispose() {} };
          const wrapped = (msg) => {
            let payload;
            try { payload = JSON.parse(msg.data); } catch { return; }
            handler(payload);
          };
          es.addEventListener(event, wrapped);
          let set = listeners.get(event);
          if (!set) {
            set = new Set();
            listeners.set(event, set);
          }
          set.add(wrapped);
          return {
            dispose() {
              es.removeEventListener(event, wrapped);
              set.delete(wrapped);
              if (set.size === 0) listeners.delete(event);
              closeSourceIfIdle();
            },
          };
        },
      },
      storage: {
        async get(key) {
          const data = await postJson('./api/storage', { op: 'get', key });
          return data.value ?? null;
        },
        async set(key, value) {
          await postJson('./api/storage', { op: 'set', key, value });
        },
        async delete(key) {
          await postJson('./api/storage', { op: 'delete', key });
        },
      },
    };
  }

  function install(target = globalThis) {
    if (!target || target.orca || !isPopoutLocation(target.location)) return false;
    target.orca = createBridge({
      fetch: (...args) => target.fetch(...args),
      EventSource: target.EventSource,
      onConnectionChange(online) {
        if (typeof target.dispatchEvent === 'function' && typeof target.CustomEvent === 'function') {
          target.dispatchEvent(new target.CustomEvent('office-popout-connection', { detail: { online } }));
        }
      },
    });
    return true;
  }

  return { isPopoutLocation, createBridge, install };
})();

if (typeof window !== 'undefined') officePopoutBridge.install(window);
if (typeof module !== 'undefined') module.exports = officePopoutBridge;
