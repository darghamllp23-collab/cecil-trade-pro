'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const accounting = require('../sati-paper-accounting.js');

test('accepts a timestamped gold quote within the 30-second freshness window', () => {
  const now = 1_700_000_000_000;
  assert.equal(accounting.isFreshTimestamp(now, now, 30_000), true);
  assert.equal(accounting.isFreshTimestamp(now, now + 30_000, 30_000), true);
});

test('rejects gold quotes older than 30 seconds', () => {
  const now = 1_700_000_000_000;
  assert.equal(accounting.isFreshTimestamp(now, now + 30_001, 30_000), false);
});

test('rejects missing, zero, or invalid gold timestamps', () => {
  const now = 1_700_000_000_000;
  for (const stamp of [null, undefined, 0, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.equal(accounting.isFreshTimestamp(Number(stamp), now, 30_000), false);
  }
});

test('allows only five seconds of clock skew into the future', () => {
  const now = 1_700_000_000_000;
  assert.equal(accounting.isFreshTimestamp(now + 5_000, now, 30_000), true);
  assert.equal(accounting.isFreshTimestamp(now + 5_001, now, 30_000), false);
});
