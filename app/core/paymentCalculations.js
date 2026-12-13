import { nonNegativeMoney, positiveMoney } from './validation.js';

const toCents = (value, label) => Math.round(nonNegativeMoney(value, label) * 100);
const fromCents = (value) => Number((value / 100).toFixed(2));

export function calculateSaleAmounts(workAmount, discountAmount = 0) {
  const originalCents = Math.round(positiveMoney(workAmount, 'Work amount') * 100);
  const discountCents = toCents(discountAmount, 'Discount');
  if (discountCents >= originalCents) {
    throw new Error('Discount must be less than the work amount');
  }

  const amountCents = originalCents - discountCents;
  return {
    originalAmount: fromCents(originalCents),
    discountAmount: fromCents(discountCents),
    amount: fromCents(amountCents),
    paidAmount: 0,
    pendingAmount: fromCents(amountCents),
    status: 'Pending'
  };
}

export function calculatePaymentTotals(saleAmount, paidBefore, paymentAmount) {
  const saleCents = toCents(saleAmount, 'Sale amount');
  const paidCents = toCents(paidBefore, 'Paid amount');
  const paymentCents = Math.round(positiveMoney(paymentAmount, 'Payment amount') * 100);
  const remainingCents = Math.max(0, saleCents - paidCents);

  if (paymentCents > remainingCents) {
    throw new Error('Payment cannot exceed pending amount');
  }

  const paidAfterCents = paidCents + paymentCents;
  const pendingCents = Math.max(0, saleCents - paidAfterCents);
  return {
    paymentAmount: fromCents(paymentCents),
    paidAmount: fromCents(paidAfterCents),
    pendingAmount: fromCents(pendingCents),
    status: pendingCents === 0 ? 'Paid' : 'Pending'
  };
}
