const TABLE_NAMES = ['company_settings', 'leads', 'customers', 'sales', 'payments', 'invoices'];

export const validateBackupPayload = payload => {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Backup must contain a JSON object.');
  }
  if (payload.format !== 'VF_CRM_BACKUP' || Number(payload.backup_version) !== 1) {
    throw new Error('Invalid or unsupported VF backup file.');
  }
  if (!payload.tables || typeof payload.tables !== 'object' || Array.isArray(payload.tables)) {
    throw new Error('Backup tables are missing or invalid.');
  }

  for (const table of TABLE_NAMES) {
    if (!Array.isArray(payload.tables[table])) {
      throw new Error(`Backup table "${table}" is missing or invalid.`);
    }
    if (payload.tables[table].some(row => !row || typeof row !== 'object' || Array.isArray(row))) {
      throw new Error(`Backup table "${table}" contains an invalid record.`);
    }
  }

  if (payload.files !== undefined && !Array.isArray(payload.files)) {
    throw new Error('Backup files list is invalid.');
  }
  for (const file of payload.files || []) {
    if (!file || typeof file !== 'object' || typeof file.originalPath !== 'string' || !file.originalPath.trim() ||
        typeof file.base64 !== 'string' || !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(file.base64)) {
      throw new Error('Backup contains an invalid attachment.');
    }
  }

  return true;
};
