import { resolveBackupReference } from './backupReferences.js';

const insertIfMissing = async (txn, sql, args, checkSql, checkArgs) => {
  const found = await txn.getFirstAsync(checkSql, checkArgs);
  if (found) return found.id;
  const result = await txn.runAsync(sql, args);
  return result.lastInsertRowId;
};

// The database and attachment writer are injected so this production restore
// path can be exercised against a real SQLite engine in Node-based CI.
export const mergeBackupIntoDatabase = async (payload, { db, restoreAsset }) => {
  if (!db || typeof restoreAsset !== 'function') {
    throw new Error('A database and attachment restore function are required.');
  }

  const tables = payload.tables || {};
  const assetMap = new Map();
  for (let i = 0; i < (payload.files || []).length; i++) {
    const asset = payload.files[i];
    if (!asset?.originalPath || typeof asset.base64 !== 'string' || assetMap.has(asset.originalPath)) continue;
    assetMap.set(asset.originalPath, await restoreAsset(asset, i));
  }

  await db.withExclusiveTransactionAsync(async txn => {
    const customerMap = new Map();
    for (const row of tables.customers || []) {
      const phone = String(row.phone || '').trim();
      const id = await insertIfMissing(
        txn,
        'INSERT INTO customers(name,phone,total_paid,pending_amount) VALUES(?,?,?,?)',
        [String(row.name || ''), phone, Number(row.total_paid || 0), Number(row.pending_amount || 0)],
        phone ? 'SELECT id FROM customers WHERE phone=? LIMIT 1' : 'SELECT id FROM customers WHERE name=? AND phone=? LIMIT 1',
        phone ? [phone] : [String(row.name || ''), '']
      );
      customerMap.set(row.id, id);
    }

    for (const row of tables.company_settings || []) {
      const current = await txn.getFirstAsync('SELECT id,name,owner,terms FROM company_settings LIMIT 1');
      const logo = assetMap.get(row.logo_uri) || null;
      const signature = assetMap.get(row.signature_uri) || null;
      if (!current) {
        await txn.runAsync(
          'INSERT INTO company_settings(name,owner,logo_uri,signature_uri,terms) VALUES(?,?,?,?,?)',
          [row.name || '', row.owner || '', logo, signature, row.terms || '']
        );
      } else if ((!current.name && !current.owner && !current.terms) && ((row.name || '') || (row.owner || '') || (row.terms || ''))) {
        await txn.runAsync(
          'UPDATE company_settings SET name=?,owner=?,logo_uri=COALESCE(?,logo_uri),signature_uri=COALESCE(?,signature_uri),terms=? WHERE id=?',
          [row.name || '', row.owner || '', logo, signature, row.terms || '', current.id]
        );
      }
    }

    for (const row of tables.leads || []) {
      const customerId = resolveBackupReference(customerMap, row.customer_id, null);
      await insertIfMissing(
        txn,
        'INSERT INTO leads(name,phone,details,source,status,stages,follow_up_date,customer_id,created_at) VALUES(?,?,?,?,?,?,?,?,?)',
        [row.name || '', row.phone || '', row.details || '', row.source || '', row.status || 'New', row.stages || 'New', row.follow_up_date || null, customerId, row.created_at || new Date().toISOString()],
        'SELECT id FROM leads WHERE name=? AND phone=? AND created_at=? LIMIT 1',
        [row.name || '', row.phone || '', row.created_at || '']
      );
    }

    const saleMap = new Map();
    for (const row of tables.sales || []) {
      const customerId = resolveBackupReference(customerMap, row.customer_id);
      const amount = Number(row.amount || 0);
      const workDescription = row.work_description || '';
      const id = await insertIfMissing(
        txn,
        'INSERT INTO sales(customer_id,amount,work_description,original_amount,discount_amount,date,status,paid_amount,pending_amount) VALUES(?,?,?,?,?,?,?,?,?)',
        [customerId, amount, workDescription, Number(row.original_amount || amount), Number(row.discount_amount || 0), row.date || new Date().toISOString(), row.status || 'Pending', Number(row.paid_amount || 0), Number(row.pending_amount || 0)],
        'SELECT id FROM sales WHERE customer_id=? AND date=? AND amount=? AND work_description=? AND original_amount=? AND discount_amount=? LIMIT 1',
        [customerId, row.date || '', amount, workDescription, Number(row.original_amount || amount), Number(row.discount_amount || 0)]
      );
      saleMap.set(row.id, id);
    }

    for (const row of tables.payments || []) {
      const saleId = resolveBackupReference(saleMap, row.sale_id);
      const customerId = resolveBackupReference(customerMap, row.customer_id);
      const screenshot = assetMap.get(row.screenshot_uri) || null;
      await insertIfMissing(
        txn,
        'INSERT INTO payments(sale_id,customer_id,amount,method,screenshot_uri,date) VALUES(?,?,?,?,?,?)',
        [saleId, customerId, Number(row.amount || 0), row.method, screenshot, row.date || new Date().toISOString()],
        'SELECT id FROM payments WHERE sale_id=? AND amount=? AND method=? AND date=? LIMIT 1',
        [saleId, Number(row.amount || 0), row.method, row.date || '']
      );
    }

    for (const row of tables.invoices || []) {
      const saleId = resolveBackupReference(saleMap, row.sale_id);
      const pdf = assetMap.get(row.pdf_path) || null;
      const image = assetMap.get(row.file_path) || null;
      const existing = await txn.getFirstAsync('SELECT id FROM invoices WHERE invoice_no=?', [row.invoice_no]);
      if (!existing) {
        await txn.runAsync(
          'INSERT INTO invoices(sale_id,invoice_no,pdf_path,file_path,date) VALUES(?,?,?,?,?)',
          [saleId, row.invoice_no, pdf, image, row.date || new Date().toISOString()]
        );
      } else {
        await txn.runAsync(
          'UPDATE invoices SET sale_id=?,pdf_path=COALESCE(?,pdf_path),file_path=COALESCE(?,file_path),date=? WHERE id=?',
          [saleId, pdf, image, row.date || new Date().toISOString(), existing.id]
        );
      }
    }

    await txn.execAsync("UPDATE sales SET paid_amount=COALESCE((SELECT SUM(amount) FROM payments WHERE payments.sale_id=sales.id),0),pending_amount=MAX(0,amount-COALESCE((SELECT SUM(amount) FROM payments WHERE payments.sale_id=sales.id),0)),status=CASE WHEN COALESCE((SELECT SUM(amount) FROM payments WHERE payments.sale_id=sales.id),0)>=amount THEN 'Paid' ELSE 'Pending' END; UPDATE customers SET total_paid=COALESCE((SELECT SUM(amount) FROM payments WHERE payments.customer_id=customers.id),0),pending_amount=COALESCE((SELECT SUM(pending_amount) FROM sales WHERE sales.customer_id=customers.id),0);");
  });
};
