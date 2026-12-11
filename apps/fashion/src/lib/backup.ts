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

/*
 * Safety copies. They live on the phone next to the shop data, so a wrong tap
 * on «تصفير» can be undone without a file.
 */
const SNAPSHOT_KEY = 'dar-alanaqa:snapshots:v1';
const KEEP = 2;

export interface SnapshotMeta {
  id: string;
  /** ISO date of the copy. */
  at: string;
  reason: string;
  counts: { products: number; customers: number; sales: number; payments: number };
}

interface Snapshot extends SnapshotMeta {
  data: Database;
}

function readAll(): Snapshot[] {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as Snapshot[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

const metaOf = (snapshot: Snapshot): SnapshotMeta => ({
  id: snapshot.id,
  at: snapshot.at,
  reason: snapshot.reason,
  counts: snapshot.counts,
});

/**
 * Saves the shop as it is now. It throws a readable message when the phone has
 * no room, so the caller can stop the step that cannot be undone.
 */
export function saveSnapshot(db: Database, reason: string): SnapshotMeta {
  const snapshot: Snapshot = {
    id: `snap-${Date.now()}`,
    at: new Date().toISOString(),
    reason,
    counts: {
      products: db.products.length,
      customers: db.customers.length,
      sales: db.sales.length,
      payments: db.payments.length,
    },
    data: db,
  };

  const tries = [[snapshot, ...readAll()].slice(0, KEEP), [snapshot]];
  for (const list of tries) {
    try {
      localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(list));
      return metaOf(snapshot);
    } catch {
      /* full storage: try again with one copy only */
    }
  }
  throw new Error('تعذر حفظ نسخة الأمان على الهاتف. حرّر مساحة ثم أعد المحاولة.');
}

/** Newest first, without the data. */
export function listSnapshots(): SnapshotMeta[] {
  return readAll().map(metaOf);
}

export function readSnapshot(id: string): Database | null {
  const found = readAll().find((snapshot) => snapshot.id === id);
  return found ? normalizeDatabase(found.data) : null;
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
