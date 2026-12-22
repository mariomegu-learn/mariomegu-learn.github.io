/* FollowSeries — Local IndexedDB Storage Engine (Zero dependencies)
 * Object stores:
 *  - items  (keyPath: "id")      — All TV/Anime/Movie records & watchedEpIds
 *  - guides (keyPath: "id")      — Cached season/episode guides with titles, summaries & air dates
 *  - meta   (keyPath: "key")     — Settings & migration state
 */
(function () {
  "use strict";

  const DB_NAME = "followseries_db";
  const DB_VERSION = 1;
  let dbPromise = null;

  function isSupported() {
    return typeof indexedDB !== "undefined";
  }

  function openDB() {
    if (!isSupported()) return Promise.reject(new Error("IndexedDB not supported"));
    if (dbPromise) return dbPromise;

    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);

      req.onupgradeneeded = (event) => {
        const db = event.target.result;
        if (!db.objectStoreNames.contains("items")) {
          const itemStore = db.createObjectStore("items", { keyPath: "id" });
          itemStore.createIndex("category", "category", { unique: false });
          itemStore.createIndex("status", "status", { unique: false });
          itemStore.createIndex("franchise", "franchise", { unique: false });
          itemStore.createIndex("updatedAt", "updatedAt", { unique: false });
        }
        if (!db.objectStoreNames.contains("guides")) {
          db.createObjectStore("guides", { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains("meta")) {
          db.createObjectStore("meta", { keyPath: "key" });
        }
      };

      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error("Failed to open IndexedDB"));
    });

    return dbPromise;
  }

  function txPromise(storeName, mode, operation) {
    return openDB().then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      let reqResult;
      try {
        const req = operation(store);
        if (req && typeof req === "object" && "onsuccess" in req) {
          req.onsuccess = () => { reqResult = req.result; };
          req.onerror = () => reject(req.error);
        }
      } catch (err) {
        reject(err);
        return;
      }
      tx.oncomplete = () => resolve(reqResult);
      tx.onerror = () => reject(tx.error || new Error("IndexedDB transaction failed"));
      tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
    }));
  }

  async function getAllItems() {
    return txPromise("items", "readonly", (store) => store.getAll());
  }

  async function replaceAllItems(list) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("items", "readwrite");
      const store = tx.objectStore("items");
      store.clear();
      (list || []).forEach((item) => {
        if (item && item.id) store.put(item);
      });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  async function putItem(item) {
    if (!item || !item.id) return;
    return txPromise("items", "readwrite", (store) => store.put(item));
  }

  async function deleteItem(id) {
    return txPromise("items", "readwrite", (store) => store.delete(id));
  }

  async function getGuide(id) {
    return txPromise("guides", "readonly", (store) => store.get(id));
  }

  async function getAllGuides() {
    return txPromise("guides", "readonly", (store) => store.getAll());
  }

  async function putGuide(id, guide) {
    return txPromise("guides", "readwrite", (store) => store.put({ ...guide, id, cachedAt: new Date().toISOString() }));
  }

  async function replaceAllGuides(guides) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
      const tx = db.transaction("guides", "readwrite");
      const store = tx.objectStore("guides");
      store.clear();
      (guides || []).forEach((g) => {
        if (g && g.id) store.put(g);
      });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  async function clearGuides() {
    return txPromise("guides", "readwrite", (store) => store.clear());
  }

  async function getMeta(key) {
    const rec = await txPromise("meta", "readonly", (store) => store.get(key));
    return rec ? rec.value : undefined;
  }

  async function setMeta(key, value) {
    return txPromise("meta", "readwrite", (store) => store.put({ key, value, updatedAt: new Date().toISOString() }));
  }

  async function getStats() {
    const [itemsList, guidesList] = await Promise.all([
      getAllItems().catch(() => []),
      getAllGuides().catch(() => [])
    ]);
    const cachedEpisodes = guidesList.reduce((acc, g) => {
      return acc + (g.seasons || []).reduce((sAcc, s) => sAcc + ((s.episodes || []).length), 0);
    }, 0);

    let quotaBytes = null;
    let usageBytes = null;
    if (navigator.storage && navigator.storage.estimate) {
      try {
        const est = await navigator.storage.estimate();
        quotaBytes = est.quota || null;
        usageBytes = est.usage || null;
      } catch (_) {}
    }

    return {
      engine: "IndexedDB",
      itemsCount: itemsList.length,
      guidesCount: guidesList.length,
      cachedEpisodes,
      usageBytes,
      quotaBytes
    };
  }

  window.FollowSeriesDB = {
    isSupported,
    openDB,
    getAllItems,
    replaceAllItems,
    putItem,
    deleteItem,
    getGuide,
    getAllGuides,
    putGuide,
    replaceAllGuides,
    clearGuides,
    getMeta,
    setMeta,
    getStats
  };
})();
