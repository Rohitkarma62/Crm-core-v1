import test from 'node:test';
import assert from 'node:assert/strict';
import initSqlJs from 'sql.js';
import { mergeBackupIntoDatabase } from '../app/core/backupRestore.js';

const schema = `
  PRAGMA foreign_keys = ON;
  CREATE TABLE company_settings (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL DEFAULT '',
    owner TEXT NOT NULL DEFAULT '', logo_uri TEXT, signature_uri TEXT, terms TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, phone TEXT NOT NULL,
    total_paid REAL NOT NULL DEFAULT 0, pending_amount REAL NOT NULL DEFAULT 0
  );
  CREATE TABLE leads (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, phone TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '', source TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'New', stages TEXT NOT NULL DEFAULT 'New',
    follow_up_date TEXT, customer_id INTEGER, created_at TEXT NOT NULL
  );
  CREATE TABLE sales (
    id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER NOT NULL,
    amount REAL NOT NULL DEFAULT 0, work_description TEXT NOT NULL DEFAULT '',
    original_amount REAL NOT NULL DEFAULT 0, discount_amount REAL NOT NULL DEFAULT 0,
    date TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Pending',
    paid_amount REAL NOT NULL DEFAULT 0, pending_amount REAL NOT NULL DEFAULT 0,
    FOREIGN KEY(customer_id) REFERENCES customers(id)
  );
  CREATE TABLE payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT, sale_id INTEGER NOT NULL,
    customer_id INTEGER NOT NULL, amount REAL NOT NULL DEFAULT 0,
    method TEXT NOT NULL CHECK(method IN ('Cash','UPI','Card','Cheque')),
    screenshot_uri TEXT, date TEXT NOT NULL,
    FOREIGN KEY(sale_id) REFERENCES sales(id),
    FOREIGN KEY(customer_id) REFERENCES customers(id)
  );
  CREATE TABLE invoices (
    id INTEGER PRIMARY KEY AUTOINCREMENT, sale_id INTEGER NOT NULL,
    invoice_no TEXT NOT NULL UNIQUE, pdf_path TEXT, file_path TEXT, date TEXT NOT NULL,
    FOREIGN KEY(sale_id) REFERENCES sales(id)
  );
`;

const makeDatabase = async () => {
  const SQL = await initSqlJs();
  const raw = new SQL.Database();
  raw.run(schema);

  const getFirstAsync = async (sql, params = []) => {
    const statement = raw.prepare(sql);
    try {
      statement.bind(params);
      return statement.step() ? statement.getAsObject() : null;
    } finally {
      statement.free();
    }
  };
  const runAsync = async (sql, params = []) => {
    const statement = raw.prepare(sql);
    try {
      statement.bind(params);
      statement.step();
    } finally {
      statement.free();
    }
    return { lastInsertRowId: (await getFirstAsync('SELECT last_insert_rowid() AS id')).id };
  };
  const execAsync = async sql => raw.run(sql);
  const db = {
    getFirstAsync,
    runAsync,
    execAsync,
    withExclusiveTransactionAsync: async callback => {
      raw.run('BEGIN IMMEDIATE');
      try {
        await callback({ getFirstAsync, runAsync, execAsync });
        raw.run('COMMIT');
      } catch (error) {
        raw.run('ROLLBACK');
        throw error;
      }
    }
  };
  return { db, raw, getFirstAsync };
};

const backup = () => ({
  format: 'VF_CRM_BACKUP',
  backup_version: 1,
  tables: {
    company_settings: [{ id: 1, name: 'Vishwakarma Fabrication', owner: 'Owner', terms: 'Terms', logo_uri: '/backup/logo.png' }],
    customers: [
      { id: 11, name: 'Existing customer', phone: '9000000000', total_paid: 0, pending_amount: 0 },
      { id: 12, name: 'New customer', phone: '9111111111', total_paid: 0, pending_amount: 0 }
    ],
    leads: [{ id: 21, name: 'Lead', phone: '9222222222', customer_id: 12, created_at: '2026-01-01' }],
    sales: [{
      id: 31, customer_id: 12, amount: 1000, work_description: 'Gate',
      original_amount: 1200, discount_amount: 200, date: '2026-01-02',
      status: 'Pending', paid_amount: 0, pending_amount: 1000
    }],
    payments: [{ id: 41, sale_id: 31, customer_id: 12, amount: 400, method: 'UPI', screenshot_uri: '/backup/payment.png', date: '2026-01-03' }],
    invoices: [{ id: 51, sale_id: 31, invoice_no: 'VF-001', date: '2026-01-04' }]
  },
  files: []
});

test('restores related rows using newly assigned SQLite IDs and recalculates totals', async () => {
  const { db, raw, getFirstAsync } = await makeDatabase();
  await db.runAsync('INSERT INTO customers(name,phone) VALUES(?,?)', ['Already here', '9000000000']);

  const restoreAsset = async asset => '/restored/' + asset.name;
  await mergeBackupIntoDatabase(backup(), { db, restoreAsset });

  const customer = await getFirstAsync('SELECT * FROM customers WHERE phone=?', ['9111111111']);
  const sale = await getFirstAsync('SELECT * FROM sales WHERE work_description=?', ['Gate']);
  const payment = await getFirstAsync('SELECT * FROM payments WHERE sale_id=?', [sale.id]);
  const invoice = await getFirstAsync('SELECT * FROM invoices WHERE invoice_no=?', ['VF-001']);
  const lead = await getFirstAsync('SELECT * FROM leads WHERE name=?', ['Lead']);

  assert.notEqual(customer.id, 12, 'the imported customer must receive a new local ID');
  assert.equal(sale.customer_id, customer.id);
  assert.equal(payment.customer_id, customer.id);
  assert.equal(payment.sale_id, sale.id);
  assert.equal(invoice.sale_id, sale.id);
  assert.equal(lead.customer_id, customer.id);
  assert.equal(sale.paid_amount, 400);
  assert.equal(sale.pending_amount, 600);
  assert.equal(sale.status, 'Pending');
  assert.equal(customer.total_paid, 400);
  assert.equal(customer.pending_amount, 600);
  raw.close();
});

test('rolls back database changes when an imported payment violates SQLite constraints', async () => {
  const { db, raw, getFirstAsync } = await makeDatabase();
  const invalid = backup();
  invalid.tables.payments[0].method = 'Bitcoin';

  await assert.rejects(
    mergeBackupIntoDatabase(invalid, { db, restoreAsset: async () => null }),
    /CHECK constraint failed/
  );

  assert.equal(await getFirstAsync('SELECT id FROM customers WHERE phone=?', ['9111111111']), null);
  assert.equal(await getFirstAsync('SELECT id FROM sales WHERE work_description=?', ['Gate']), null);
  assert.equal(await getFirstAsync('SELECT id FROM payments WHERE amount=?', [400]), null);
  raw.close();
});


test('restores every attachment reference and writes duplicate source paths only once', async () => {
  const { db, raw, getFirstAsync } = await makeDatabase();
  const payload = backup();
  payload.tables.company_settings[0].signature_uri = '/backup/signature.png';
  payload.tables.payments[0].screenshot_uri = '/backup/payment.png';
  payload.tables.invoices[0].pdf_path = '/backup/invoice.pdf';
  payload.tables.invoices[0].file_path = '/backup/invoice-image.jpg';
  payload.files = [
    { originalPath: '/backup/logo.png', name: 'logo.png', base64: 'bG9nbw==' },
    { originalPath: '/backup/signature.png', name: 'signature.png', base64: 'c2ln' },
    { originalPath: '/backup/payment.png', name: 'payment.png', base64: 'cGF5' },
    { originalPath: '/backup/invoice.pdf', name: 'invoice.pdf', base64: 'cGRm' },
    { originalPath: '/backup/invoice-image.jpg', name: 'invoice-image.jpg', base64: 'aW1n' },
    { originalPath: '/backup/logo.png', name: 'logo-duplicate.png', base64: 'ZHVw' }
  ];
  const restored = [];
  const restoreAsset = async (asset, index) => {
    restored.push({ source: asset.originalPath, index });
    return '/restored/' + asset.name;
  };

  await mergeBackupIntoDatabase(payload, { db, restoreAsset });

  const company = await getFirstAsync('SELECT logo_uri,signature_uri FROM company_settings LIMIT 1');
  const payment = await getFirstAsync('SELECT screenshot_uri FROM payments LIMIT 1');
  const invoice = await getFirstAsync('SELECT pdf_path,file_path FROM invoices WHERE invoice_no=?', ['VF-001']);

  assert.deepEqual(company, {
    logo_uri: '/restored/logo.png',
    signature_uri: '/restored/signature.png'
  });
  assert.deepEqual(payment, { screenshot_uri: '/restored/payment.png' });
  assert.deepEqual(invoice, {
    pdf_path: '/restored/invoice.pdf',
    file_path: '/restored/invoice-image.jpg'
  });
  assert.equal(restored.length, 5, 'each unique source attachment should be restored once');
  assert.equal(restored.filter(item => item.source === '/backup/logo.png').length, 1);
  raw.close();
});

test('keeps missing attachment references empty without blocking database restore', async () => {
  const { db, raw, getFirstAsync } = await makeDatabase();
  const payload = backup();
  payload.tables.company_settings[0].logo_uri = '/backup/missing-logo.png';
  payload.tables.payments[0].screenshot_uri = '/backup/missing-payment.png';
  payload.tables.invoices[0].pdf_path = '/backup/missing-invoice.pdf';

  await mergeBackupIntoDatabase(payload, {
    db,
    restoreAsset: async () => { throw new Error('No asset should be written'); }
  });

  assert.deepEqual(
    await getFirstAsync('SELECT logo_uri FROM company_settings LIMIT 1'),
    { logo_uri: null }
  );
  assert.deepEqual(
    await getFirstAsync('SELECT screenshot_uri FROM payments LIMIT 1'),
    { screenshot_uri: null }
  );
  assert.deepEqual(
    await getFirstAsync('SELECT pdf_path FROM invoices WHERE invoice_no=?', ['VF-001']),
    { pdf_path: null }
  );
  raw.close();
});
