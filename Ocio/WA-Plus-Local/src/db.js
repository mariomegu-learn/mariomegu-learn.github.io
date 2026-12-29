/* =========================================================
   WA Plus Local — Almacenamiento IndexedDB (src/db.js)
   Guarda mensajes localmente en el navegador del usuario.
   ========================================================= */

(function () {
  "use strict";

  const DB_NAME = "WAPlusLocalDB";
  const DB_VERSION = 2;
  const STORE_MESSAGES = "messages";
  const STORE_TRANSLATIONS = "translations";

  let dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;

    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(STORE_MESSAGES)) {
          const store = db.createObjectStore(STORE_MESSAGES, { keyPath: "id" });
          store.createIndex("deleted", "deleted", { unique: false });
          store.createIndex("updatedAt", "updatedAt", { unique: false });
          store.createIndex("chatName", "chatName", { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_TRANSLATIONS)) {
          db.createObjectStore(STORE_TRANSLATIONS, { keyPath: "text" });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });

    return dbPromise;
  }

  async function saveMessage(record) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_MESSAGES, "readwrite");
      const store = tx.objectStore(STORE_MESSAGES);
      const req = store.put(record);
      req.onsuccess = () => resolve(record);
      req.onerror = () => reject(req.error);
    });
  }

  async function getMessage(id) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_MESSAGES, "readonly");
      const store = tx.objectStore(STORE_MESSAGES);
      const req = store.get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function markDeleted(id) {
    const existing = await getMessage(id);
    if (!existing) return null;

    if (!existing.deleted) {
      existing.deleted = true;
      existing.deletedAt = Date.now();
      existing.updatedAt = Date.now();
      await saveMessage(existing);
    }
    return existing;
  }

  async function getEvents(limit = 50) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_MESSAGES, "readonly");
      const store = tx.objectStore(STORE_MESSAGES);
      const req = store.getAll();

      req.onsuccess = () => {
        const all = req.result || [];
        const events = all
          .filter((item) => item.deleted || (Array.isArray(item.editHistory) && item.editHistory.length > 0))
          .sort((a, b) => {
            const ta = Math.max(a.deletedAt || 0, a.lastEditedAt || 0, a.updatedAt || 0);
            const tb = Math.max(b.deletedAt || 0, b.lastEditedAt || 0, b.updatedAt || 0);
            return tb - ta;
          })
          .slice(0, limit);
        resolve(events);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function getStats() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_MESSAGES, "readonly");
      const store = tx.objectStore(STORE_MESSAGES);
      const req = store.getAll();

      req.onsuccess = () => {
        const all = req.result || [];
        let deletedCount = 0;
        let editedCount = 0;
        let viewOnceCount = 0;
        for (const item of all) {
          if (item.deleted) deletedCount++;
          if (Array.isArray(item.editHistory) && item.editHistory.length > 0) editedCount++;
          if (item.viewOnceHint) viewOnceCount++;
        }
        resolve({
          totalCaptured: all.length,
          deletedRecovered: deletedCount,
          editedCaptured: editedCount,
          viewOnceSeen: viewOnceCount
        });
      };
      req.onerror = () => reject(req.error);
    });
  }

  async function saveTranslation(text, translated) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_TRANSLATIONS, "readwrite");
      const store = tx.objectStore(STORE_TRANSLATIONS);
      const req = store.put({
        text,
        translated: String(translated ?? ""),
        updatedAt: Date.now()
      });
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  async function getAllTranslations() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_TRANSLATIONS, "readonly");
      const store = tx.objectStore(STORE_TRANSLATIONS);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  }

  async function pruneOldTranslations(maxEntries = 3000, maxAgeDays = 45) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_TRANSLATIONS, "readwrite");
      const store = tx.objectStore(STORE_TRANSLATIONS);
      const req = store.getAll();

      req.onsuccess = () => {
        const all = req.result || [];
        const cutoff = Date.now() - maxAgeDays * 24 * 60 * 60 * 1000;
        const kept = [];

        for (const item of all) {
          if ((item.updatedAt || 0) < cutoff) {
            store.delete(item.text);
          } else {
            kept.push(item);
          }
        }

        if (kept.length > maxEntries) {
          kept.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
          for (let i = maxEntries; i < kept.length; i++) {
            store.delete(kept[i].text);
          }
        }
      };

      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function clearAll() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_MESSAGES, STORE_TRANSLATIONS], "readwrite");
      tx.objectStore(STORE_MESSAGES).clear();
      tx.objectStore(STORE_TRANSLATIONS).clear();
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
    });
  }

  window.WAPlusDB = {
    openDB,
    saveMessage,
    getMessage,
    markDeleted,
    getDeletedMessages: getEvents,
    getEvents,
    getStats,
    saveTranslation,
    getAllTranslations,
    pruneOldTranslations,
    clearAll
  };
})();
