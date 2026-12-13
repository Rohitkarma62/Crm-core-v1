import test from 'node:test';
import assert from 'node:assert/strict';
import {
  requiredText,
  normalizePhone,
  validatePhone,
  positiveMoney,
  nonNegativeMoney,
  normalizeDate,
  escapeHtml,
  normalizeError
} from '../app/core/validation.js';

test('requiredText trims input and rejects empty values', () => {
  assert.equal(requiredText('  Rohit  ', 'Name'), 'Rohit');
  assert.throws(() => requiredText('   ', 'Name'), /Name is required/);
});

test('phone normalization supports 10-digit and +91 formats', () => {
  assert.equal(normalizePhone('+91 98765-43210'), '9876543210');
  assert.equal(validatePhone('9876543210'), '9876543210');
  assert.throws(() => validatePhone('12345'), /10-digit/);
});

test('money validators round to two decimals and reject invalid values', () => {
  assert.equal(positiveMoney('12.345'), 12.35);
  assert.equal(nonNegativeMoney('0'), 0);
  assert.throws(() => positiveMoney('0'), /greater than 0/);
  assert.throws(() => positiveMoney('NaN'), /greater than 0/);
  assert.throws(() => nonNegativeMoney('-1'), /0 or greater/);
});

test('normalizeDate returns ISO dates and rejects invalid dates', () => {
  assert.equal(normalizeDate('2026-01-02T00:00:00.000Z'), '2026-01-02T00:00:00.000Z');
  assert.throws(() => normalizeDate('not-a-date'), /Invalid date/);
});

test('escapeHtml encodes markup-sensitive characters', () => {
  assert.equal(escapeHtml(` <script a="b">Tom & Jerry</script> `), '&lt;script a=&quot;b&quot;&gt;Tom &amp; Jerry&lt;/script&gt;');
});

test('normalizeError returns safe fallback text', () => {
  assert.equal(normalizeError(new Error('Database unavailable')), 'Database unavailable');
  assert.equal(normalizeError({}, 'Fallback'), 'Fallback');
});
