import test from 'node:test';
import assert from 'node:assert/strict';
import { parsePatientDate, getISTParts } from '../../lib/report-builder.js';

test('parsePatientDate supports DD/MM/YY, DD/MM/YYYY, YYYY-MM-DD and dot/dash separators', () => {
  assert.deepEqual(parsePatientDate('26/11/26'), { d: 26, m: 11, y: 2026 });
  assert.deepEqual(parsePatientDate('05-01-2026'), { d: 5, m: 1, y: 2026 });
  assert.deepEqual(parsePatientDate('2026.12.16'), { d: 16, m: 12, y: 2026 });
  assert.equal(parsePatientDate(''), null);
  assert.equal(parsePatientDate('invalid'), null);
});

test('getISTParts shifts UTC accurately to +05:30 IST calendar date', () => {
  // 2026-12-16 19:00:00 UTC is 2026-12-17 00:30:00 IST
  const sample = new Date('2026-12-16T19:00:00Z');
  const ist = getISTParts(sample);
  assert.equal(ist.y, 2026);
  assert.equal(ist.m, 12);
  assert.equal(ist.d, 17);
  assert.equal(ist.hh, 0);
  assert.equal(ist.mm, 30);
});
