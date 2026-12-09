// Web save storage: one JSON document in IndexedDB (docs/SPEC.md, "Save
// format"). The format itself, its version and migrations live in core
// (persistence/); this file only reads and writes the bytes.

export interface SaveStore {
  /** The stored save JSON, or null if there is none. */
  load(): Promise<string | null>;
  save(json: string): Promise<void>;
  clear(): Promise<void>;
}

const STORE = "saves";
const KEY = "slot-1";

function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error ?? new Error("IndexedDB request failed"));
  });
}

export function openIdbStore(name = "rube", factory: IDBFactory = indexedDB): SaveStore {
  let db: Promise<IDBDatabase> | null = null;
  const open = () => {
    db ??= new Promise((resolve, reject) => {
      const r = factory.open(name, 1);
      r.onupgradeneeded = () => {
        if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE);
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error ?? new Error("IndexedDB is unavailable"));
      r.onblocked = () => reject(new Error("IndexedDB is blocked by another tab"));
    });
    return db;
  };
  const tx = async (mode: IDBTransactionMode) => (await open()).transaction(STORE, mode).objectStore(STORE);
  return {
    async load() {
      const v: unknown = await request((await tx("readonly")).get(KEY));
      return typeof v === "string" ? v : null;
    },
    async save(json) {
      const store = await tx("readwrite");
      await request(store.put(json, KEY));
      await new Promise<void>((resolve, reject) => {
        store.transaction.oncomplete = () => resolve();
        store.transaction.onerror = () => reject(store.transaction.error ?? new Error("Save failed"));
      });
    },
    async clear() {
      await request((await tx("readwrite")).delete(KEY));
    },
  };
}

/** Saves at most once per `ms`, always writing the latest state; flush() writes now. */
export function throttledSaver(write: () => Promise<void>, ms = 2000): { request(): void; flush(): Promise<void> } {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let running: Promise<void> = Promise.resolve();
  const run = () => {
    timer = null;
    running = running.then(write).catch((e: unknown) => console.warn("Saving failed", e));
    return running;
  };
  return {
    request() {
      timer ??= setTimeout(() => void run(), ms);
    },
    flush() {
      if (timer) clearTimeout(timer);
      return run();
    },
  };
}
