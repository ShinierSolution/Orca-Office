import assert from 'node:assert/strict';
import test from 'node:test';
import iconSource from './lucide-mark.js';
import './vendor/lucide-icons.js';

test('builds the bundled wrench SVG in the badge color and falls back for unknown names', () => {
  const svg = decodeURIComponent(iconSource('wrench', '#ef4444'));
  assert.match(svg, /stroke="#ef4444"/);
  assert.match(svg, /<path d="M14\.7/);
  assert.ok(iconSource('rows-3'));
  assert.equal(iconSource('missing-icon-000'), null);
  assert.equal(iconSource('../wrench'), null);
});

test('rejects executable elements and attributes even when an icon entry is malformed', () => {
  assert.equal(iconSource('bad', '#ef4444', { bad: [['script', {}]] }), null);
  assert.equal(iconSource('bad', '#ef4444', { bad: [['path', { d: 'M0 0', onclick: 'alert(1)' }]] }), null);
  assert.equal(iconSource('bad', '#ef4444', { bad: [['path', { d: '" onload="evil' }]] }), null);
});
