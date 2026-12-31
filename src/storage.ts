import type { SeaStateLogEntry, VesselConfig } from './types.js';

const DB_NAME = 'swrm_offline_db';
const DB_VERSION = 1;
const LOG_STORE = 'logs';
const META_STORE = 'meta';

export interface ManualOverrides {
  speedKt: number;
  headingDeg: number;
  waveFromDeg: number;
  manualHs: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(LOG_STORE)) {
        const logStore = db.createObjectStore(LOG_STORE, { keyPath: 'id', autoIncrement: true });
        logStore.createIndex('by_iso_time', 'isoTime', { unique: false });
      }
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
  });
}

export class SwrmStorage {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private getDb(): Promise<IDBDatabase> {
    if (!this.dbPromise) this.dbPromise = openDb();
    return this.dbPromise;
  }

  async appendLogs(entries: readonly SeaStateLogEntry[]): Promise<void> {
    if (!entries.length) return;
    const db = await this.getDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(LOG_STORE, 'readwrite');
      const store = tx.objectStore(LOG_STORE);
      for (const entry of entries) store.add(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Append logs failed'));
    });
  }

  async getAllLogs(limit = 50_000): Promise<SeaStateLogEntry[]> {
    const db = await this.getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(LOG_STORE, 'readonly');
      const store = tx.objectStore(LOG_STORE);
      const results: SeaStateLogEntry[] = [];
      const req = store.openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor || results.length >= limit) {
          resolve(results);
          return;
        }
        results.push(cursor.value as SeaStateLogEntry);
        cursor.continue();
      };
      req.onerror = () => reject(req.error ?? new Error('Read logs failed'));
    });
  }

  async getLogCount(): Promise<number> {
    const db = await this.getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(LOG_STORE, 'readonly');
      const req = tx.objectStore(LOG_STORE).count();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('Count logs failed'));
    });
  }

  async clearLogs(): Promise<void> {
    const db = await this.getDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(LOG_STORE, 'readwrite');
      tx.objectStore(LOG_STORE).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Clear logs failed'));
    });
  }

  async saveMeta<T>(key: string, value: T): Promise<void> {
    const db = await this.getDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(META_STORE, 'readwrite');
      tx.objectStore(META_STORE).put({ key, value });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Save meta failed'));
    });
  }

  async loadMeta<T>(key: string): Promise<T | null> {
    const db = await this.getDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(META_STORE, 'readonly');
      const req = tx.objectStore(META_STORE).get(key);
      req.onsuccess = () => {
        const row = req.result as { key: string; value: T } | undefined;
        resolve(row ? row.value : null);
      };
      req.onerror = () => reject(req.error ?? new Error('Load meta failed'));
    });
  }

  saveVesselConfig(cfg: VesselConfig): Promise<void> {
    return this.saveMeta('vessel_config', cfg);
  }

  loadVesselConfig(): Promise<VesselConfig | null> {
    return this.loadMeta<VesselConfig>('vessel_config');
  }

  saveOverrides(overrides: ManualOverrides): Promise<void> {
    return this.saveMeta('manual_overrides', overrides);
  }

  loadOverrides(): Promise<ManualOverrides | null> {
    return this.loadMeta<ManualOverrides>('manual_overrides');
  }
}
