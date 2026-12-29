import assert from 'node:assert/strict';
import test from 'node:test';
import bridgeModule from './popout-bridge.js';

test('isPopoutLocation accepts only loopback /p/<token>/ HTTP URLs', () => {
  assert.equal(bridgeModule.isPopoutLocation({ protocol: 'http:', hostname: '127.0.0.1', pathname: '/p/abc_123-XYZ/' }), true);
  assert.equal(bridgeModule.isPopoutLocation({ protocol: 'file:', hostname: '', pathname: '/p/abc/' }), false);
  assert.equal(bridgeModule.isPopoutLocation({ protocol: 'http:', hostname: 'example.com', pathname: '/p/abc/' }), false);
  assert.equal(bridgeModule.isPopoutLocation({ protocol: 'http:', hostname: '127.0.0.1', pathname: '/' }), false);
});

test('install does not overwrite an existing window.orca and attaches popout bridge when eligible', async () => {
  const existing = { native: true };
  const fakeNative = { orca: existing, location: { protocol: 'http:', hostname: '127.0.0.1', pathname: '/p/tok/' } };
  assert.equal(bridgeModule.install(fakeNative), false);
  assert.equal(fakeNative.orca, existing);

  const requests = [];
  const esListeners = new Map();
  let closed = false;
  class FakeEventSource {
    constructor(url) { this.url = url; }
    addEventListener(type, fn) { esListeners.set(type, fn); }
    removeEventListener(type) { esListeners.delete(type); }
    close() { closed = true; }
  }

  const fakeWin = {
    location: { protocol: 'http:', hostname: '127.0.0.1', pathname: '/p/tok_1/' },
    EventSource: FakeEventSource,
    async fetch(url, init) {
      requests.push({ url, headers: init.headers, body: JSON.parse(init.body) });
      if (url === './api/rpc') return { ok: true, status: 200, async json() { return { output: { ok: true } }; } };
      if (url === './api/storage') return { ok: true, status: 200, async json() { return { value: '3d' }; } };
      return { ok: false, status: 404, async json() { return { error: 'not_found' }; } };
    },
  };

  assert.equal(bridgeModule.install(fakeWin), true);
  assert.equal(fakeWin.orca.popout, true);

  const focus = await fakeWin.orca.plugin.request('office.focus', { agentId: 'a1' });
  assert.deepEqual(focus, { ok: true });
  assert.equal(requests[0].headers['X-Office-Popout'], '1');
  assert.deepEqual(requests[0].body, { name: 'office.focus', input: { agentId: 'a1' } });

  const stored = await fakeWin.orca.storage.get('office.viewMode.v1');
  assert.equal(stored, '3d');

  const received = [];
  const sub = fakeWin.orca.plugin.on('office.state', (payload) => received.push(payload));
  esListeners.get('office.state')({ data: JSON.stringify({ rev: 5 }) });
  assert.deepEqual(received, [{ rev: 5 }]);

  sub.dispose();
  assert.equal(closed, true);
});
