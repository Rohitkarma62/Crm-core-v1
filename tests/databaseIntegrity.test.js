import test from 'node:test';
import assert from 'node:assert/strict';
import initSqlJs from 'sql.js';
import {
  installPaymentIntegrityTriggers,
  installSaleIntegrityTriggers
} from '../app/db/integrityTriggers.js';

const createDatabase = async () => {
  const SQL = await initSqlJs();
  const raw = new SQL.Database();
  raw.run(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE customers (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
    CREATE TABLE sales (
      id INTEGER PRIMARY KEY, customer_id INTEGER NOT NULL,
      amount REAL NOT NULL, original_amount REAL NOT NULL,
      discount_amount REAL NOT NULL DEFAULT 0, paid_amount REAL NOT NULL DEFAULT 0,
      pending_amount REAL NOT NULL DEFAULT 0,
      FOREIGN KEY(customer_id) REFERENCES customers(id)
    );
    CREATE TABLE payments (
      id INTEGER PRIMARY KEY, sale_id INTEGER NOT NULL, customer_id INTEGER NOT NULL,
      amount REAL NOT NULL, method TEXT NOT NULL,
      FOREIGN KEY(sale_id) REFERENCES sales(id),
      FOREIGN KEY(customer_id) REFERENCES customers(id)
    );
    INSERT INTO customers(id,name) VALUES (1,'Customer one'),(2,'Customer two');
    INSERT INTO sales(id,customer_id,amount,original_amount,pending_amount)
      VALUES (1,1,100,100,100);
  `);
  const db = { execAsync: async sql => raw.run(sql) };
  await installPaymentIntegrityTriggers(db);
  await installSaleIntegrityTriggers(db);
  return { raw };
};

test('rejects payments linked to a different customer than the sale', async () => {
  const { raw } = await createDatabase();
  assert.throws(
    () => raw.run("INSERT INTO payments(sale_id,customer_id,amount,method) VALUES(1,2,10,'UPI')"),
    /Payment customer does not match the sale/
  );
  raw.close();
});

test('rejects zero and negative payments on insert and update', async () => {
  const { raw } = await createDatabase();
  assert.throws(
    () => raw.run("INSERT INTO payments(sale_id,customer_id,amount,method) VALUES(1,1,0,'Cash')"),
    /Payment amount must be greater than 0/
  );
  raw.run("INSERT INTO payments(sale_id,customer_id,amount,method) VALUES(1,1,10,'Cash')");
  assert.throws(
    () => raw.run('UPDATE payments SET amount=-1 WHERE id=1'),
    /Payment amount must be greater than 0/
  );
  raw.close();
});

test('rejects invalid sale amount and discount combinations', async () => {
  const { raw } = await createDatabase();
  assert.throws(
    () => raw.run('UPDATE sales SET discount_amount=-1 WHERE id=1'),
    /Invalid sale amount/
  );
  assert.throws(
    () => raw.run('UPDATE sales SET amount=120 WHERE id=1'),
    /Invalid sale amount/
  );
  raw.close();
});

test('rejects negative or overpaid sale totals', async () => {
  const { raw } = await createDatabase();
  assert.throws(
    () => raw.run('UPDATE sales SET paid_amount=-1 WHERE id=1'),
    /Invalid sale payment totals/
  );
  assert.throws(
    () => raw.run('UPDATE sales SET paid_amount=101 WHERE id=1'),
    /Invalid sale payment totals/
  );
  raw.close();
});

test('allows valid payment and sale values', async () => {
  const { raw } = await createDatabase();
  raw.run('UPDATE sales SET amount=90,discount_amount=10,paid_amount=40,pending_amount=50 WHERE id=1');
  raw.run("INSERT INTO payments(sale_id,customer_id,amount,method) VALUES(1,1,40,'UPI')");
  const result = raw.exec('SELECT amount FROM payments WHERE id=1');
  assert.equal(result[0].values[0][0], 40);
  raw.close();
});
