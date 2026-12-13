import test from 'node:test';
import assert from 'node:assert/strict';
import { validateBackupPayload } from '../app/core/backupValidation.js';

const validPayload = () => ({
  format: 'VF_CRM_BACKUP',
  backup_version: 1,
  tables: {
    company_settings: [], leads: [], customers: [],
    sales: [], payments: [], invoices: []
  },
  files: []
});

test('accepts a valid empty version 1 backup', () => {
  assert.equal(validateBackupPayload(validPayload()), true);
});

test('rejects non-object input and unsupported backup versions', () => {
  assert.throws(() => validateBackupPayload(null), /JSON object/);
  assert.throws(() => validateBackupPayload({ ...validPayload(), backup_version: 2 }), /unsupported/);
});

test('rejects missing tables and malformed records', () => {
  const missingTable = validPayload();
  delete missingTable.tables.payments;
  assert.throws(() => validateBackupPayload(missingTable), /payments/);

  const malformedRow = validPayload();
  malformedRow.tables.customers = [null];
  assert.throws(() => validateBackupPayload(malformedRow), /invalid record/);
});

test('rejects malformed attachment metadata and base64 data', () => {
  const missingPath = validPayload();
  missingPath.files = [{ base64: 'aGVsbG8=' }];
  assert.throws(() => validateBackupPayload(missingPath), /invalid attachment/);

  const invalidBase64 = validPayload();
  invalidBase64.files = [{ originalPath: '/documents/a.pdf', base64: 'not base64!' }];
  assert.throws(() => validateBackupPayload(invalidBase64), /invalid attachment/);
});

test('accepts valid attachment data', () => {
  const payload = validPayload();
  payload.files = [{ originalPath: '/documents/a.pdf', name: 'a.pdf', base64: 'aGVsbG8=' }];
  assert.equal(validateBackupPayload(payload), true);
});
