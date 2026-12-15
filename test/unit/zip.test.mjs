import { test } from 'node:test';
import assert from 'node:assert/strict';
import { crc32, zip } from '../../src/prep/zip.js';
import { readZip } from './zip-reader.mjs';

test('crc32 matches the standard check value', () => {
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
  assert.equal(crc32(new Uint8Array(0)), 0);
});

test('zip stores UTF-8 names and bytes that read back with a valid CRC', () => {
  const bin = Uint8Array.from([0, 1, 2, 255, 254]);
  const out = zip([{ name: 'a/é.txt', data: 'héllo' }, { name: 'b.bin', data: bin }], { now: new Date(2026, 11, 12, 10, 30, 0) });
  const files = readZip(out);
  assert.deepEqual(files.map((f) => f.name), ['a/é.txt', 'b.bin']);
  assert.equal(new TextDecoder().decode(files[0].data), 'héllo');
  assert.deepEqual([...files[1].data], [...bin]);
});

test('an empty zip is just the end record', () => {
  assert.equal(zip([]).length, 22);
  assert.deepEqual(readZip(zip([])), []);
});
