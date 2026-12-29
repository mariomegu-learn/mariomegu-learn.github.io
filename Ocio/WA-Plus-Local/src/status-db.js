/* =========================================================
   WA Plus Local — Almacenamiento de imágenes de estados
   IndexedDB en el origen de la extensión (compartido entre
   popup.js y background.js).
   ========================================================= */

(function (global) {
  "use strict";

  const DB_NAME = "WAPlusStatusMediaDB";
  const DB_VERSION = 1;
  const STORE_NAME = "media";

  let dbPromise = null;

  function openMediaDB() {
    if (dbPromise) return dbPromise;

    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: "id" });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });

    return dbPromise;
  }

  async function saveMedia(id, dataUrl, fileName, mimeType) {
    const db = await openMediaDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.put({
        id,
        dataUrl,
        fileName: fileName || "estado.jpg",
        mimeType: mimeType || "image/jpeg",
        createdAt: Date.now()
      });
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  async function getMedia(id) {
    const db = await openMediaDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  }

  async function deleteMedia(id) {
    const db = await openMediaDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(id);
      req.onsuccess = () => resolve(true);
      req.onerror = () => reject(req.error);
    });
  }

  global.WAStatusMediaDB = {
    openMediaDB,
    saveMedia,
    getMedia,
    deleteMedia
  };
})(self);
