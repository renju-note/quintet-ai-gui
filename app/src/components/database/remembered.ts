/**
 * The games database opened last, to open again at the next start: its
 * path where the desktop app read it from one, else the file itself, kept
 * in IndexedDB (the browser cannot read a path again).
 */
export type RememberedDatabase =
  | { kind: "path"; path: string; name: string }
  | { kind: "file"; name: string };

const KEY = "quintet-ai.database";
const IDB_NAME = "quintet-ai";
const IDB_STORE = "files";
const IDB_KEY = "database";

export function rememberedDatabase(): RememberedDatabase | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return null;
    const r = JSON.parse(raw) as RememberedDatabase;
    if (r.kind === "path" && typeof r.path === "string") return r;
    if (r.kind === "file" && typeof r.name === "string") return r;
  } catch {
    // Unreadable: as if nothing were remembered.
  }
  return null;
}

export async function rememberPath(path: string, name: string): Promise<void> {
  await deleteFile().catch(() => {});
  localStorage.setItem(KEY, JSON.stringify({ kind: "path", path, name }));
}

export async function rememberFile(file: Blob, name: string): Promise<void> {
  // Forget the old one first, so that a failure leaves nothing half kept.
  localStorage.removeItem(KEY);
  await putFile(file);
  localStorage.setItem(KEY, JSON.stringify({ kind: "file", name }));
  // Ask the browser not to evict it when space runs short; best effort.
  void navigator.storage?.persist?.().catch(() => {});
}

/** The remembered file's bytes, or `null` if it is gone. */
export async function rememberedFile(): Promise<ArrayBuffer | null> {
  const blob = await getFile();
  return blob ? blob.arrayBuffer() : null;
}

export async function forgetDatabase(): Promise<void> {
  localStorage.removeItem(KEY);
  await deleteFile().catch(() => {});
}

function openIdb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function withStore<T>(
  mode: IDBTransactionMode,
  f: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openIdb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, mode);
      const req = f(tx.objectStore(IDB_STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

function putFile(file: Blob): Promise<IDBValidKey> {
  return withStore("readwrite", (s) => s.put(file, IDB_KEY));
}

async function getFile(): Promise<Blob | null> {
  const v = await withStore<unknown>("readonly", (s) => s.get(IDB_KEY));
  return v instanceof Blob ? v : null;
}

function deleteFile(): Promise<undefined> {
  return withStore("readwrite", (s) => s.delete(IDB_KEY));
}
