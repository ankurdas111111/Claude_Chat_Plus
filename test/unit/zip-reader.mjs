// Test helper: read a STORE zip written by src/prep/zip.js, checking the structure and every CRC.
import assert from 'node:assert/strict';
import { crc32 } from '../../src/prep/zip.js';

export function readZip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const end = bytes.length - 22;
  assert.equal(v.getUint32(end, true), 0x06054b50, 'end of central directory');
  const count = v.getUint16(end + 10, true);
  let p = v.getUint32(end + 16, true);
  const out = [];
  for (let i = 0; i < count; i += 1) {
    assert.equal(v.getUint32(p, true), 0x02014b50, 'central entry');
    const crc = v.getUint32(p + 16, true);
    const size = v.getUint32(p + 24, true);
    const nameLen = v.getUint16(p + 28, true);
    const local = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
    assert.equal(v.getUint32(local, true), 0x04034b50, 'local header');
    assert.equal(v.getUint16(local + 8, true), 0, 'STORE');
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    const data = bytes.subarray(start, start + size);
    assert.equal(crc32(data), crc, `CRC of ${name}`);
    out.push({ name, data });
    p += 46 + nameLen;
  }
  return out;
}
