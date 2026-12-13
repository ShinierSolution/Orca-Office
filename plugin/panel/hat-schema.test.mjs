import assert from 'node:assert/strict';
import test from 'node:test';
import './hat-schema.js';

const valid = () => ({ version: 1, shape: 'overlay', pixels: Array(16).fill('.kwypvgb.kwypvgb') });

test('accepts and copies only a valid 16-by-16 hat descriptor', () => {
  const input = valid();
  const result = globalThis.officeHatSchema.validate(input);
  assert.deepEqual(result, input);
  assert.notEqual(result.pixels, input.pixels);
});

test('rejects executable strings, prototype keys, extra properties and invalid matrices', () => {
  const unknownPrototype = JSON.parse(JSON.stringify(valid()).replace('{', '{"__proto__":{"polluted":true},'));
  for (const input of [
    null, [], { ...valid(), run: 'process.exit()' }, unknownPrototype,
    { ...valid(), shape: '<script>' }, { ...valid(), version: '1' },
    { ...valid(), pixels: Array(16).fill('<img src=x>') },
    { ...valid(), pixels: Array(16).fill('q'.repeat(16)) },
    { ...valid(), pixels: Array(15).fill('.'.repeat(16)) },
    { ...valid(), pixels: Array(16).fill('.'.repeat(17)) },
    { ...valid(), pixels: Array(16) },
  ]) assert.throws(() => globalThis.officeHatSchema.validate(input), /Use somente/);
  assert.equal({}.polluted, undefined);
});
