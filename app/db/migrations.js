import { installPaymentIntegrityTriggers, installSaleIntegrityTriggers } from './integrityTriggers.js';

async function addColumnIfMissing(db, table, column, definition) {
  try {
    await db.execAsync(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  } catch (error) {
    const message = String(error?.message || error);
    if (!/duplicate column|already exists/i.test(message)) throw error;
  }
}

/**
 * Upgrade an existing SQLite database to the latest schema version.
 * The caller is responsible for creating any tables introduced in the
 * initial schema before running migrations.
 */
export async function migrateDatabase(db) {
  const versionRow = await db.getFirstAsync('PRAGMA user_version');
  const currentVersion = Number(versionRow?.user_version || 0);

  if (currentVersion < 1) {
    await addColumnIfMissing(db, 'sales', 'work_description', "TEXT NOT NULL DEFAULT ''");
    await addColumnIfMissing(db, 'sales', 'original_amount', 'REAL NOT NULL DEFAULT 0');
    await addColumnIfMissing(db, 'sales', 'discount_amount', 'REAL NOT NULL DEFAULT 0');
    await db.runAsync('UPDATE sales SET original_amount=amount WHERE original_amount=0 AND discount_amount=0');
    await db.execAsync('PRAGMA user_version = 1');
  }

  if (currentVersion < 2) {
    await db.execAsync(`
      CREATE INDEX IF NOT EXISTS idx_payments_method ON payments(method);
      CREATE INDEX IF NOT EXISTS idx_sales_status ON sales(status);
    `);
    await db.execAsync('PRAGMA user_version = 2');
  }

  if (currentVersion < 3) {
    await db.withExclusiveTransactionAsync(async txn => {
      await txn.execAsync("UPDATE payments SET customer_id=(SELECT customer_id FROM sales WHERE sales.id=payments.sale_id) WHERE EXISTS(SELECT 1 FROM sales WHERE sales.id=payments.sale_id) AND customer_id!=(SELECT customer_id FROM sales WHERE sales.id=payments.sale_id); UPDATE sales SET paid_amount=COALESCE((SELECT SUM(amount) FROM payments WHERE payments.sale_id=sales.id),0), pending_amount=MAX(0,amount-COALESCE((SELECT SUM(amount) FROM payments WHERE payments.sale_id=sales.id),0)), status=CASE WHEN COALESCE((SELECT SUM(amount) FROM payments WHERE payments.sale_id=sales.id),0)>=amount THEN 'Paid' ELSE 'Pending' END; UPDATE customers SET total_paid=COALESCE((SELECT SUM(amount) FROM payments WHERE payments.customer_id=customers.id),0), pending_amount=COALESCE((SELECT SUM(pending_amount) FROM sales WHERE sales.customer_id=customers.id),0);");
      await installPaymentIntegrityTriggers(txn);
      await txn.execAsync('PRAGMA user_version = 3');
    });
  }

  if (currentVersion < 4) {
    await db.withExclusiveTransactionAsync(async txn => {
      await installSaleIntegrityTriggers(txn);
      await txn.execAsync('PRAGMA user_version = 4');
    });
  }

  if (currentVersion < 5) {
    await addColumnIfMissing(db, 'invoices', 'file_path', 'TEXT');
    await db.execAsync('PRAGMA user_version = 5');
  }

  if (currentVersion < 6) {
    await addColumnIfMissing(db, 'leads', 'customer_id', 'INTEGER');
    await db.execAsync('CREATE INDEX IF NOT EXISTS idx_leads_customer ON leads(customer_id)');
    await db.execAsync('PRAGMA user_version = 6');
  }

  return db;
}
