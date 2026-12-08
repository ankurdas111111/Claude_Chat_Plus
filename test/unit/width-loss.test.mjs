import test from 'node:test';
import assert from 'node:assert/strict';
import { innerLoss, verdict, PAD_ALLOWANCE } from '../../src/tools/width.js';

test('innerLoss: padding of wrappers inside the free area counts, wider wrappers do not', () => {
  // The live report of 05-Dec-2026: text 1340px of 1408px free, every wrapper already at full width.
  const chain = [
    { w: 1340, padX: 0, borderX: 0 },
    { w: 1374, padX: 34, borderX: 0 },
    { w: 1408, padX: 34, borderX: 0 },
    { w: 2112, padX: 40, borderX: 0 }, // holds the sidebar too
  ];
  assert.equal(innerLoss(chain, 1408), 68);
  assert.equal(verdict(1340, 1408).ok, false);
  assert.equal(verdict(1340 + innerLoss(chain, 1408), 1408).ok, true);
});

test('innerLoss: capped, and stops at a fixed or absolute ancestor', () => {
  assert.equal(innerLoss([{ w: 700, padX: 400, borderX: 0 }], 1400), PAD_ALLOWANCE);
  assert.equal(innerLoss([{ w: 700, padX: 20, borderX: 2 }, { w: 800, padX: 50, stop: true }], 1400), 22);
  // A column still capped at 760px stays a failure even with the allowance.
  assert.equal(verdict(760 + PAD_ALLOWANCE, 1408).ok, false);
});
