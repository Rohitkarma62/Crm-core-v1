import test from 'node:test';
import assert from 'node:assert/strict';
import { calculatePaymentTotals, calculateSaleAmounts } from '../app/core/paymentCalculations.js';

test('sale totals apply discount using exact paise arithmetic', () => {
  assert.deepEqual(calculateSaleAmounts('1000.00', '125.50'), {
    originalAmount: 1000,
    discountAmount: 125.5,
    amount: 874.5,
    paidAmount: 0,
    pendingAmount: 874.5,
    status: 'Pending'
  });
});

test('sale totals reject zero work amount and discount equal to work amount', () => {
  assert.throws(() => calculateSaleAmounts(0, 0), /greater than 0/);
  assert.throws(() => calculateSaleAmounts(500, 500), /Discount must be less/);
  assert.throws(() => calculateSaleAmounts(500, 501), /Discount must be less/);
});

test('partial payment keeps sale pending and rounds to paise', () => {
  assert.deepEqual(calculatePaymentTotals(100, 25.1, 10.2), {
    paymentAmount: 10.2,
    paidAmount: 35.3,
    pendingAmount: 64.7,
    status: 'Pending'
  });
});

test('exact final payment marks sale paid without floating point residue', () => {
  assert.deepEqual(calculatePaymentTotals(0.3, 0.1, 0.2), {
    paymentAmount: 0.2,
    paidAmount: 0.3,
    pendingAmount: 0,
    status: 'Paid'
  });
});

test('payment cannot exceed remaining balance, even by a fraction of a paisa', () => {
  assert.throws(() => calculatePaymentTotals(100, 99.99, 0.02), /cannot exceed pending/);
  assert.throws(() => calculatePaymentTotals(100, 100, 0.01), /cannot exceed pending/);
});

test('payment rejects invalid or negative totals', () => {
  assert.throws(() => calculatePaymentTotals(100, -1, 1), /0 or greater/);
  assert.throws(() => calculatePaymentTotals(100, 0, 0), /greater than 0/);
  assert.throws(() => calculatePaymentTotals(100, 101, 1), /cannot exceed pending/);
});
