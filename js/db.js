/* Yaprak — IndexedDB: belgeler, dosyalar, sayfa önbelleği ve notlar bu cihazda saklanır. */
'use strict';
const DB = (() => {
  let dbp = null;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((resolve, reject) => {
      const r = indexedDB.open('yaprak-okuyucu', 3);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('docs')) db.createObjectStore('docs', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('files')) db.createObjectStore('files', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('pages')) db.createObjectStore('pages', { keyPath: 'key' });
        if (!db.objectStoreNames.contains('notes')) db.createObjectStore('notes', { keyPath: 'id' }).createIndex('docId', 'docId');
        if (!db.objectStoreNames.contains('ink')) db.createObjectStore('ink', { keyPath: 'id' }).createIndex('docId', 'docId');
        if (!db.objectStoreNames.contains('tabs')) db.createObjectStore('tabs', { keyPath: 'id' }).createIndex('docId', 'docId');
        if (!db.objectStoreNames.contains('vocab')) db.createObjectStore('vocab', { keyPath: 'id' });
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    return dbp;
  }
  async function run(store, mode, fn) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction(store, mode);
      let out;
      const req = fn(t.objectStore(store));
      if (req) req.onsuccess = () => { out = req.result; };
      t.oncomplete = () => resolve(out);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error('İşlem iptal edildi'));
    });
  }
  return {
    get: (s, k) => run(s, 'readonly', (o) => o.get(k)),
    put: (s, v) => run(s, 'readwrite', (o) => o.put(v)),
    del: (s, k) => run(s, 'readwrite', (o) => o.delete(k)),
    all: (s) => run(s, 'readonly', (o) => o.getAll()),
    byIndex: (s, idx, v) => run(s, 'readonly', (o) => o.index(idx).getAll(v)),
    delRange: (s, from, to) => run(s, 'readwrite', (o) => o.delete(IDBKeyRange.bound(from, to))),
  };
})();
