export const installPaymentIntegrityTriggers = async db => {
  await db.execAsync(`
    CREATE TRIGGER IF NOT EXISTS trg_payment_customer_match_insert
    BEFORE INSERT ON payments
    WHEN (SELECT customer_id FROM sales WHERE id=NEW.sale_id) IS NULL
      OR NEW.customer_id!=(SELECT customer_id FROM sales WHERE id=NEW.sale_id)
    BEGIN SELECT RAISE(ABORT,'Payment customer does not match the sale'); END;

    CREATE TRIGGER IF NOT EXISTS trg_payment_customer_match_update
    BEFORE UPDATE OF sale_id,customer_id ON payments
    WHEN (SELECT customer_id FROM sales WHERE id=NEW.sale_id) IS NULL
      OR NEW.customer_id!=(SELECT customer_id FROM sales WHERE id=NEW.sale_id)
    BEGIN SELECT RAISE(ABORT,'Payment customer does not match the sale'); END;

    CREATE TRIGGER IF NOT EXISTS trg_payment_amount_positive_insert
    BEFORE INSERT ON payments WHEN NEW.amount<=0
    BEGIN SELECT RAISE(ABORT,'Payment amount must be greater than 0'); END;

    CREATE TRIGGER IF NOT EXISTS trg_payment_amount_positive_update
    BEFORE UPDATE OF amount ON payments WHEN NEW.amount<=0
    BEGIN SELECT RAISE(ABORT,'Payment amount must be greater than 0'); END;
  `);
};

export const installSaleIntegrityTriggers = async db => {
  await db.execAsync(`
    CREATE TRIGGER IF NOT EXISTS trg_sale_amount_positive_insert
    BEFORE INSERT ON sales
    WHEN NEW.amount<=0 OR NEW.original_amount<=0 OR NEW.discount_amount<0 OR NEW.original_amount<NEW.amount
    BEGIN SELECT RAISE(ABORT,'Invalid sale amount'); END;

    CREATE TRIGGER IF NOT EXISTS trg_sale_amount_positive_update
    BEFORE UPDATE OF amount,original_amount,discount_amount ON sales
    WHEN NEW.amount<=0 OR NEW.original_amount<=0 OR NEW.discount_amount<0 OR NEW.original_amount<NEW.amount
    BEGIN SELECT RAISE(ABORT,'Invalid sale amount'); END;

    CREATE TRIGGER IF NOT EXISTS trg_sale_payment_totals_insert
    BEFORE INSERT ON sales
    WHEN NEW.paid_amount<0 OR NEW.pending_amount<0 OR NEW.paid_amount>NEW.amount+0.0001
    BEGIN SELECT RAISE(ABORT,'Invalid sale payment totals'); END;

    CREATE TRIGGER IF NOT EXISTS trg_sale_payment_totals_update
    BEFORE UPDATE OF amount,paid_amount,pending_amount ON sales
    WHEN NEW.paid_amount<0 OR NEW.pending_amount<0 OR NEW.paid_amount>NEW.amount+0.0001
    BEGIN SELECT RAISE(ABORT,'Invalid sale payment totals'); END;
  `);
};
