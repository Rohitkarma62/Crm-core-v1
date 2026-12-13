import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveBackupReference } from '../app/core/backupReferences.js';

test('maps a backup customer ID to the ID assigned during restore', () => {
  const customerMap = new Map([[12, 104]]);
  assert.equal(resolveBackupReference(customerMap, 12, null), 104);
});

test('maps a backup sale ID for payment and invoice relationships', () => {
  const saleMap = new Map([[31, 208]]);
  assert.equal(resolveBackupReference(saleMap, 31), 208);
});

test('uses the requested fallback when a referenced row was not mapped', () => {
  const idMap = new Map([[12, 104]]);
  assert.equal(resolveBackupReference(idMap, 99, null), null);
  assert.equal(resolveBackupReference(idMap, 99), 99);
});

test('preserves null and undefined references without looking them up', () => {
  const idMap = new Map([[null, 500], [undefined, 600]]);
  assert.equal(resolveBackupReference(idMap, null, null), null);
  assert.equal(resolveBackupReference(idMap, undefined, null), null);
});

test('does not mistake a mapped zero ID for a missing mapping', () => {
  const idMap = new Map([[7, 0]]);
  assert.equal(resolveBackupReference(idMap, 7, null), 0);
});
