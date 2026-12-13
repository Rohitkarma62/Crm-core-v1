import test from 'node:test';
import assert from 'node:assert/strict';
import initSqlJs from 'sql.js';
import {
  installPaymentIntegrityTriggers,
  installSaleIntegrityTriggers
} from '../app/db/integrityTriggers.js';
import { migrateDatabase } from '../app/db/migrations.js';

async function createLegacyDatabase(version) {
  const SQL = await initSqlJs();
  const raw = new SQL.Database();
  raw.run('PRAGMA foreign_keys = ON');

  raw.run(`
    CREATE TABLE company_settings (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL DEFAULT '',
      owner TEXT NOT NULL DEFAULT '', terms TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE leads (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'New', stages TEXT NOT NULL DEFAULT 'New',
      follow_up_date TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE customers (
      id INTEGER PRIMARY KEY, name TEXT NOT NULL, phone TEXT NOT NULL,
      total_paid REAL NOT NULL DEFAULT 0, pending_amount REAL NOT NULL DEFAULT 0
    );
    CREATE TABLE sales (
      id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL,
      amount REAL NOT NULL DEFAULT 0, date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending',
      paid_amount REAL NOT NULL DEFAULT 0, pending_amount REAL NOT NULL DEFAULT 0,
      FOREIGN KEY(customer_id) REFERENCES customers(id) ON DELETE CASCADE
    );
    CREATE TABLE payments (
      id INTEGER PRIMARY KEY, sale_id INTEGER NOT NULL, customer_id INTEGER NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      method TEXT NOT NULL CHECK(method IN ('Cash','UPI','Card','Cheque')),
      screenshot_uri TEXT, date TEXT NOT NULL,
      FOREIGN KEY(sale_id) REFERENCES sales(id) ON DELETE CASCADE,
      FOREIGN KEY(customer_id) REFERENCES customers(id) ON DELETE CASCADE
    );
    CREATE TABLE invoices (
      id INTEGER PRIMARY KEY, sale_id INTEGER NOT NULL,
      invoice_no TEXT NOT NULL UNIQUE, pdf_path TEXT, date TEXT NOT NULL,
      FOREIGN KEY(sale_id) REFERENCES sales(id) ON DELETE CASCADE
    );
  `);

  if (version >= 1) {
    raw.run(`
      ALTER TABLE sales ADD COLUMN work_description TEXT NOT NULL DEFAULT '';
      ALTER TABLE sales ADD COLUMN original_amount REAL NOT NULL DEFAULT 0;
      ALTER TABLE sales ADD COLUMN discount_amount REAL NOT NULL DEFAULT 0;
    `);
  }
  if (version >= 2) {
    raw.run('CREATE INDEX idx_payments_method ON payments(method); CREATE INDEX idx_sales_status ON sales(status)');
  }
  if (version >= 5) raw.run('ALTER TABLE invoices ADD COLUMN file_path TEXT');
  if (version >= 6) raw.run('ALTER TABLE leads ADD COLUMN customer_id INTEGER');

  raw.run(`
    INSERT INTO customers(id,name,phone,total_paid,pending_amount)
      VALUES (1,'Customer One','111',0,100),(2,'Customer Two','222',0,0);
    INSERT INTO sales(id,customer_id,amount,date,status,paid_amount,pending_amount)
      VALUES (1,1,100,'2026-01-01','Pending',0,100);
    INSERT INTO payments(id,sale_id,customer_id,amount,method,date)
      VALUES (1,1,${version < 3 ? 2 : 1},40,'UPI','2026-01-02');
    INSERT INTO invoices(id,sale_id,invoice_no,date)
      VALUES (1,1,'INV-001','2026-01-02');
    INSERT INTO leads(id,name,phone) VALUES (1,'Lead One','333');
    INSERT INTO company_settings(id,name,owner,terms)
      VALUES (1,'Workshop','Owner','Payment due on completion');
  `);

  if (version >= 1) {
    raw.run("UPDATE sales SET original_amount=100,work_description='Gate fabrication',discount_amount=0 WHERE id=1");
  }
  if (version >= 3) {
    raw.run('UPDATE sales SET paid_amount=40,pending_amount=60 WHERE id=1');
    raw.run('UPDATE customers SET total_paid=40,pending_amount=60 WHERE id=1');
    const dbForTriggers = { execAsync: async sql => raw.run(sql) };
    await installPaymentIntegrityTriggers(dbForTriggers);
  }
  if (version >= 4) {
    const dbForTriggers = { execAsync: async sql => raw.run(sql) };
    await installSaleIntegrityTriggers(dbForTriggers);
  }

  raw.run(`PRAGMA user_version = ${version}`);

  const db = {
    execAsync: async sql => raw.run(sql),
    runAsync: async (sql, ...params) => raw.run(sql, params),
    getFirstAsync: async sql => {
      const result = raw.exec(sql);
      if (!result.length || !result[0].values.length) return null;
      return Object.fromEntries(result[0].columns.map((column, index) => [column, result[0].values[0][index]]));
    },
    withExclusiveTransactionAsync: async callback => {
      raw.run('BEGIN IMMEDIATE');
      try {
        await callback(db);
        raw.run('COMMIT');
      } catch (error) {
        raw.run('ROLLBACK');
        throw error;
      }
    }
  };

  return { db, raw };
}

async function readOne(raw, sql) {
  const result = raw.exec(sql);
  assert.ok(result.length && result[0].values.length, `Expected a row for: ${sql}`);
  return Object.fromEntries(result[0].columns.map((column, index) => [column, result[0].values[0][index]]));
}

for (const startingVersion of [0, 1, 2, 3, 4, 5]) {
  test(`upgrades database v${startingVersion} to v6 without losing records`, async () => {
    const { db, raw } = await createLegacyDatabase(startingVersion);
    await migrateDatabase(db);

    assert.equal((await db.getFirstAsync('PRAGMA user_version')).user_version, 6);
    assert.deepEqual(await readOne(raw, 'SELECT id,name,phone FROM customers WHERE id=1'), {
      id: 1, name: 'Customer One', phone: '111'
    });
    assert.deepEqual(await readOne(raw, 'SELECT id,customer_id,amount,paid_amount,pending_amount FROM sales WHERE id=1'), {
      id: 1, customer_id: 1, amount: 100, paid_amount: 40, pending_amount: 60
    });
    assert.deepEqual(await readOne(raw, 'SELECT id,sale_id,customer_id,amount,method FROM payments WHERE id=1'), {
      id: 1, sale_id: 1, customer_id: 1, amount: 40, method: 'UPI'
    });
    assert.equal((await readOne(raw, 'SELECT invoice_no FROM invoices WHERE id=1')).invoice_no, 'INV-001');
    assert.equal((await readOne(raw, 'SELECT name FROM leads WHERE id=1')).name, 'Lead One');
    assert.equal((await readOne(raw, 'SELECT name FROM company_settings WHERE id=1')).name, 'Workshop');

    const columns = raw.exec('PRAGMA table_info(invoices)')[0].values.map(row => row[1]);
    const leadColumns = raw.exec('PRAGMA table_info(leads)')[0].values.map(row => row[1]);
    const salesColumns = raw.exec('PRAGMA table_info(sales)')[0].values.map(row => row[1]);
    assert.ok(columns.includes('file_path'));
    assert.ok(leadColumns.includes('customer_id'));
    assert.ok(salesColumns.includes('work_description'));
    assert.ok(salesColumns.includes('original_amount'));
    assert.ok(salesColumns.includes('discount_amount'));

    assert.throws(
      () => raw.run("INSERT INTO payments(sale_id,customer_id,amount,method,date) VALUES(1,1,0,'Cash','2026-01-03')"),
      /Payment amount must be greater than 0/
    );
    // Touch only a column watched by the sale-amount trigger, not the payment-total trigger.
    assert.throws(
      () => raw.run('UPDATE sales SET original_amount=-1 WHERE id=1'),
      /Invalid sale amount/
    );
    raw.close();
  });
}

test('running migrations twice is safe and does not duplicate or change data', async () => {
  const { db, raw } = await createLegacyDatabase(0);
  await migrateDatabase(db);
  const before = await readOne(raw, 'SELECT paid_amount,pending_amount FROM sales WHERE id=1');
  await migrateDatabase(db);
  const after = await readOne(raw, 'SELECT paid_amount,pending_amount FROM sales WHERE id=1');

  assert.equal((await db.getFirstAsync('PRAGMA user_version')).user_version, 6);
  assert.deepEqual(after, before);
  assert.equal(raw.exec("SELECT name FROM sqlite_master WHERE type='index' AND name='idx_leads_customer'").length, 1);
  raw.close();
});
