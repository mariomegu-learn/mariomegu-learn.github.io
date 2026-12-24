/* FollowSeries — Firebase Firestore Real-Time Cloud Sync (Hybrid with IndexedDB)
 * Zero build step: dynamically loads Firebase v10 compat SDK from gstatic CDN
 * only when the user configures their Firebase project in Data → Cloud sync.
 * Schema: users/{uid}/items/{itemId}
 */
(function () {
  "use strict";

  const CONFIG_KEY = "followseries_firebase_config";
  // Public Firebase Web App config (safe in client code; access is enforced by Firestore Security Rules)
  const DEFAULT_CONFIG = {
    apiKey: "AIzaSyDBZsHjEmBuRPE1q1W1apXsApXCW6H0tqU",
    authDomain: "tv-movies-c3ebd.firebaseapp.com",
    projectId: "tv-movies-c3ebd",
    storageBucket: "tv-movies-c3ebd.firebasestorage.app",
    messagingSenderId: "418918479018",
    appId: "1:418918479018:web:d70bf67bcaa92a36bd4cd3",
    measurementId: "G-YKGEHVLZWV"
  };
  const SDK_VERSION = "10.12.5";
  const SDK_URLS = [
    `https://www.gstatic.com/firebasejs/${SDK_VERSION}/firebase-app-compat.js`,
    `https://www.gstatic.com/firebasejs/${SDK_VERSION}/firebase-auth-compat.js`,
    `https://www.gstatic.com/firebasejs/${SDK_VERSION}/firebase-firestore-compat.js`
  ];

  let sdkLoadedPromise = null;
  let auth = null;
  let db = null;
  let currentUser = null;
  let unsubscribeItems = null;
  let statusCallback = null;
  let remoteChangeCallback = null;
  let progressCallback = null;

  function emitProgress(payload) {
    if (typeof progressCallback === "function") progressCallback(payload);
  }

  function getSavedConfig() {
    try {
      const raw = localStorage.getItem(CONFIG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.apiKey && parsed.projectId) return parsed;
      }
    } catch (_) {}
    return DEFAULT_CONFIG;
  }

  function isHttpOrigin() {
    return /^https?:$/i.test(window.location.protocol);
  }

  function saveConfig(rawText) {
    // Accepts raw JSON or a JS object snippet copied from Firebase console
    const cleaned = String(rawText || "").trim();
    if (!cleaned) throw new Error("Paste your Firebase web config JSON.");

    let obj = null;
    try {
      obj = JSON.parse(cleaned);
    } catch (_) {
      // Allow unquoted JS keys copied directly from Firebase snippet
      const jsonLike = cleaned
        .replace(/^\s*\/\/.*$/gm, "")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .trim()
        .replace(/^(?:const|let|var)\s+\w+\s*=\s*/, "")
        .replace(/;+\s*$/, "")
        .replace(/([{,]\s*)([a-zA-Z0-9_]+)\s*:/g, '$1"$2":')
        .replace(/'/g, '"');
      obj = JSON.parse(jsonLike);
    }

    if (!obj || !obj.apiKey || !obj.projectId || !obj.authDomain) {
      throw new Error("Config must include apiKey, authDomain, and projectId.");
    }
    localStorage.setItem(CONFIG_KEY, JSON.stringify(obj));
    return obj;
  }

  function clearConfig() {
    localStorage.removeItem(CONFIG_KEY);
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      if (document.querySelector(`script[src="${src}"]`)) {
        resolve();
        return;
      }
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = () => resolve();
      s.onerror = () => reject(new Error(`Failed to load ${src}`));
      document.head.appendChild(s);
    });
  }

  function loadFirebaseSDK() {
    if (sdkLoadedPromise) return sdkLoadedPromise;
    sdkLoadedPromise = SDK_URLS.reduce(
      (chain, url) => chain.then(() => loadScript(url)),
      Promise.resolve()
    );
    return sdkLoadedPromise;
  }

  function emitStatus(state, message) {
    if (typeof statusCallback === "function") {
      statusCallback({ state, message, user: currentUser });
    }
  }

  function sanitizeForFirestore(item) {
    // Firestore rejects undefined values
    return JSON.parse(JSON.stringify(item));
  }

  async function init({ onStatus, onRemoteItems, onProgress } = {}) {
    statusCallback = onStatus || null;
    remoteChangeCallback = onRemoteItems || null;
    progressCallback = onProgress || null;

    const cfg = getSavedConfig();
    if (!cfg) {
      emitStatus("unconfigured", "Local only (not connected)");
      return false;
    }

    try {
      emitStatus("connecting", "Connecting to Firebase...");
      await loadFirebaseSDK();

      if (!window.firebase.apps.length) {
        window.firebase.initializeApp(cfg);
      }
      auth = window.firebase.auth();
      db = window.firebase.firestore();

      // Auto-detect long polling when WebChannel streaming is blocked/stalled
      try {
        db.settings({ experimentalAutoDetectLongPolling: true, merge: true });
      } catch (_) {}

      // Enable Firestore offline persistence when supported
      try {
        await db.enablePersistence({ synchronizeTabs: true });
      } catch (_) {}

      auth.onAuthStateChanged((user) => {
        currentUser = user || null;
        if (unsubscribeItems) {
          unsubscribeItems();
          unsubscribeItems = null;
        }
        if (currentUser) {
          startRealtimeListener(currentUser.uid);
        } else {
          emitStatus("signed-out", "Firebase ready · Sign in to sync");
        }
      });

      return true;
    } catch (err) {
      emitStatus("error", `Cloud error: ${err?.message || "unknown"}`);
      return false;
    }
  }

  function startRealtimeListener(uid) {
    const colRef = db.collection("users").doc(uid).collection("items");
    emitStatus("syncing", "Subscribing to real-time updates...");
    emitProgress({
      label: "Downloading from Firebase",
      current: 0,
      total: 0,
      detail: "Connecting to Firestore...",
      state: "active"
    });

    unsubscribeItems = colRef.onSnapshot(
      (snapshot) => {
        const docs = [];
        snapshot.forEach((doc) => {
          const data = doc.data();
          if (data && data.id) docs.push(data);
        });
        const isServer = snapshot.metadata.fromCache === false;
        emitStatus("connected", `Live sync · ${currentUser?.email || "signed in"}`);
        emitProgress({
          label: isServer ? "Downloaded from Firebase" : "Loaded from local cache",
          current: docs.length,
          total: docs.length || 1,
          detail: `${docs.length} titles synced`,
          state: "done",
          autoHideMs: 2200
        });
        if (typeof remoteChangeCallback === "function") {
          remoteChangeCallback(docs, {
            empty: snapshot.empty,
            hasPendingWrites: snapshot.metadata.hasPendingWrites,
            fromCache: snapshot.metadata.fromCache,
            isServerConfirmed: isServer
          });
        }
      },
      (err) => {
        emitStatus("error", `Firestore error: ${err?.message || "permission denied"}`);
        emitProgress({
          label: "Firebase download failed",
          current: 0,
          total: 1,
          detail: err?.message || "permission denied",
          state: "error",
          autoHideMs: 4000
        });
      }
    );
  }

  async function signInWithGoogle() {
    if (!auth) {
      const ok = await init({ onStatus: statusCallback, onRemoteItems: remoteChangeCallback });
      if (!ok) throw new Error("Save your Firebase config first.");
    }
    const provider = new window.firebase.auth.GoogleAuthProvider();
    return auth.signInWithPopup(provider);
  }

  async function signOut() {
    if (unsubscribeItems) {
      unsubscribeItems();
      unsubscribeItems = null;
    }
    if (auth) await auth.signOut();
    currentUser = null;
    emitStatus("signed-out", "Signed out · Local mode");
  }

  function isConnected() {
    return Boolean(db && currentUser);
  }

  async function pushItem(item) {
    if (!isConnected() || !item || !item.id) return false;
    try {
      emitProgress({
        label: "Saving to Firebase",
        current: 0,
        total: 1,
        detail: item.title || item.id,
        state: "active"
      });
      await db.collection("users").doc(currentUser.uid).collection("items").doc(item.id)
        .set(sanitizeForFirestore(item), { merge: true });
      emitProgress({
        label: "Saved to Firebase",
        current: 1,
        total: 1,
        detail: item.title || item.id,
        state: "done",
        autoHideMs: 1600
      });
      return true;
    } catch (err) {
      emitStatus("error", `Sync write failed: ${err?.message || "unknown"}`);
      emitProgress({
        label: "Firebase save failed",
        current: 0,
        total: 1,
        detail: err?.message || "unknown",
        state: "error",
        autoHideMs: 3500
      });
      return false;
    }
  }

  async function deleteItem(id) {
    if (!isConnected() || !id) return false;
    try {
      await db.collection("users").doc(currentUser.uid).collection("items").doc(id).delete();
      return true;
    } catch (err) {
      emitStatus("error", `Sync delete failed: ${err?.message || "unknown"}`);
      return false;
    }
  }

  async function softDeleteItem(id, deletedAt = new Date().toISOString()) {
    if (!isConnected() || !id) return false;
    try {
      await db.collection("users").doc(currentUser.uid).collection("items").doc(id).set({
        id,
        deleted: true,
        deletedAt,
        updatedAt: deletedAt
      });
      return true;
    } catch (err) {
      emitStatus("error", `Sync delete failed: ${err?.message || "unknown"}`);
      return false;
    }
  }

  async function pushAllItems(items) {
    if (!isConnected() || !Array.isArray(items)) return false;
    const colRef = db.collection("users").doc(currentUser.uid).collection("items");
    const valid = items.filter((it) => it && it.id && typeof it.id === "string" && !it.id.includes("/"));
    const total = valid.length;
    const chunkSize = 25;
    let uploaded = 0;

    emitProgress({
      label: "Uploading to Firebase",
      current: 0,
      total: total || 1,
      detail: `Preparing ${total} titles...`,
      state: "active"
    });

    try {
      for (let i = 0; i < total; i += chunkSize) {
        const batch = db.batch();
        const slice = valid.slice(i, i + chunkSize);
        slice.forEach((item) => {
          batch.set(colRef.doc(item.id), sanitizeForFirestore(item), { merge: true });
        });
        emitProgress({
          label: "Uploading to Firebase",
          current: uploaded,
          total: total || 1,
          detail: `Committing batch ${Math.floor(i / chunkSize) + 1}/${Math.ceil(total / chunkSize)} (${slice.length} titles)...`,
          state: "active"
        });
        await Promise.race([
          batch.commit(),
          new Promise((_, reject) => setTimeout(() => reject(new Error("Firestore write timed out (check F12 Console / Rules)")), 30000))
        ]);
        uploaded += slice.length;
        emitProgress({
          label: "Uploading to Firebase",
          current: uploaded,
          total: total || 1,
          detail: `Uploaded ${uploaded} of ${total} titles`,
          state: "active"
        });
      }

      emitStatus("connected", `Live sync · ${currentUser?.email || "signed in"}`);
      emitProgress({
        label: "Uploaded to Firebase",
        current: total,
        total: total || 1,
        detail: `All ${total} titles synced`,
        state: "done",
        autoHideMs: 2500
      });
      return true;
    } catch (err) {
      const isQuota = err?.code === "resource-exhausted" || /quota exceeded/i.test(err?.message || "");
      const msg = isQuota
        ? "Daily Firebase quota exceeded. Changes stay saved locally (resets 00:00 PT)."
        : (err?.message || "unknown error");
      emitStatus("error", isQuota ? "Firebase quota exceeded · Local mode" : `Sync upload failed: ${msg}`);
      emitProgress({
        label: isQuota ? "Firebase daily quota reached" : "Firebase upload failed",
        current: uploaded,
        total: total || 1,
        detail: msg,
        state: "error",
        autoHideMs: isQuota ? 7000 : 5000
      });
      throw err;
    }
  }

  async function getSyncMeta() {
    if (!isConnected()) return null;
    try {
      const ref = db.collection("users").doc(currentUser.uid).collection("meta").doc("sync");
      const snap = await ref.get({ source: "server" }).catch(() => ref.get());
      return snap.exists ? (snap.data() || null) : { revision: 0, updatedAt: "", count: 0 };
    } catch (err) {
      return null;
    }
  }

  async function setSyncMeta(meta) {
    if (!isConnected()) return false;
    try {
      const ref = db.collection("users").doc(currentUser.uid).collection("meta").doc("sync");
      await ref.set({
        revision: Number(meta?.revision) || 1,
        updatedAt: meta?.updatedAt || new Date().toISOString(),
        count: Number(meta?.count) || 0,
        source: String(meta?.source || "")
      }, { merge: true });
      return true;
    } catch (err) {
      return false;
    }
  }

  async function pullAllItems() {
    if (!isConnected()) return null;
    const colRef = db.collection("users").doc(currentUser.uid).collection("items");
    const snap = await colRef.get({ source: "server" }).catch(() => colRef.get());
    const docs = [];
    snap.forEach((doc) => {
      const data = doc.data();
      if (data) docs.push({ ...data, id: data.id || doc.id });
    });
    return { docs, empty: snap.empty, isServerConfirmed: true };
  }

  window.FollowSeriesCloud = {
    isHttpOrigin,
    getSavedConfig,
    saveConfig,
    clearConfig,
    init,
    signInWithGoogle,
    signOut,
    isConnected,
    pushItem,
    deleteItem,
    softDeleteItem,
    pushAllItems,
    pullAllItems,
    getSyncMeta,
    setSyncMeta,
    getUser: () => currentUser
  };
})();
