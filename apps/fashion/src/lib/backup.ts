import { normalizeDatabase } from './seed';
import type { Database } from './types';

const lists = [
  'accounts',
  'products',
  'marketers',
  'customers',
  'suppliers',
  'sales',
  'purchases',
  'returns',
  'payments',
] as const;

/** Read a backup file. Throws an Arabic message when it is not valid. */
export function parseBackup(text: string): Database {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('الملف ليس نسخة احتياطية صحيحة');
  }

  const db = parsed as Database;
  if (!db || db.version !== 1 || !db.settings || typeof db.settings.shopName !== 'string')
    throw new Error('الملف ليس نسخة احتياطية صحيحة');
  if (lists.some((key) => !Array.isArray(db[key])))
    throw new Error('الملف ناقص أو تالف');

  /* Old files have no categories or theme; they get the defaults. */
  return normalizeDatabase(db);
}

/** Save the whole database as a JSON file on the device. */
export function downloadBackup(db: Database): void {
  const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `dar-alanaqa-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
