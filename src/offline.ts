export interface StorageStatus {
  persisted: boolean;
  usageMb: number | null;
  quotaMb: number | null;
}

export async function requestPersistentStorage(): Promise<StorageStatus> {
  let persisted = false;
  if (navigator.storage?.persist) {
    try {
      persisted = await navigator.storage.persist();
    } catch {
      persisted = false;
    }
  }

  let usageMb: number | null = null;
  let quotaMb: number | null = null;
  if (navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate();
      if (typeof est.usage === 'number') usageMb = est.usage / (1024 * 1024);
      if (typeof est.quota === 'number') quotaMb = est.quota / (1024 * 1024);
    } catch {
      // Ignore quota estimate errors
    }
  }

  return { persisted, usageMb, quotaMb };
}

export function bindConnectivityListeners(onChange: (online: boolean) => void): () => void {
  const handleOnline = () => onChange(true);
  const handleOffline = () => onChange(false);
  window.addEventListener('online', handleOnline);
  window.addEventListener('offline', handleOffline);
  onChange(navigator.onLine);
  return () => {
    window.removeEventListener('online', handleOnline);
    window.removeEventListener('offline', handleOffline);
  };
}
