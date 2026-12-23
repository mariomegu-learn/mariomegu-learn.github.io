/* Watchlog — Application Logic */
(function () {
  "use strict";

  const STORAGE_KEY = "followseries_v2_items";
  const AUTO_SYNC_KEY = "followseries_auto_sync";
  const SYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;
  const CAT_LABELS = { tv: "TV Series", anime: "Anime", movie: "Movie", doc: "Documentary" };
  const STATUS_LABELS = {
    watching: "Watching",
    completed: "Completed",
    pending: "Pending",
    paused: "Paused"
  };
  const AIR_LABELS = {
    ended: "Ended",
    airing: "Airing",
    upcoming: "Upcoming",
    tbd: "On hiatus / TBC"
  };
  let lastLookupResults = [];

  let items = cloneSeed();
  let useIndexedDB = false;
  let currentView = "dashboard";
  let catalogLayout = "table";
  let editingId = null;
  let pendingExternal = null;
  let isSyncingBatch = false;
  let detailItemId = null;
  let previousView = "catalog";
  let activeSeasonNum = null;
  let pendingJumpTarget = null;
  const episodeGuideCache = new Map();

  // Curated episode-to-episode crossovers & franchise continuations
  // Key format: "<itemId>:S<season>E<episode>"
  const CROSSOVER_LINKS = {
    // Arrowverse — Flash vs. Arrow (2014)
    "tv-dc-flash:S1E8": { targetId: "tv-dc-arrow", season: 3, ep: 8, label: "Flash vs. Arrow" },
    // Arrowverse — Heroes Join Forces (2015)
    "tv-dc-flash:S2E8": { targetId: "tv-dc-arrow", season: 4, ep: 8, label: "Heroes Join Forces" },
    // Arrowverse — Invasion! (2016)
    "tv-dc-supergirl:S2E8": { targetId: "tv-dc-flash", season: 3, ep: 8, label: "Invasion!" },
    "tv-dc-flash:S3E8": { targetId: "tv-dc-arrow", season: 5, ep: 8, label: "Invasion!" },
    "tv-dc-arrow:S5E8": { targetId: "tv-dc-legends", season: 2, ep: 7, label: "Invasion!" },
    // Arrowverse — Crisis on Earth-X (2017)
    "tv-dc-supergirl:S3E8": { targetId: "tv-dc-arrow", season: 6, ep: 8, label: "Crisis on Earth-X" },
    "tv-dc-arrow:S6E8": { targetId: "tv-dc-flash", season: 4, ep: 8, label: "Crisis on Earth-X" },
    "tv-dc-flash:S4E8": { targetId: "tv-dc-legends", season: 3, ep: 8, label: "Crisis on Earth-X" },
    // Arrowverse — Elseworlds (2018)
    "tv-dc-flash:S5E9": { targetId: "tv-dc-arrow", season: 7, ep: 9, label: "Elseworlds" },
    "tv-dc-arrow:S7E9": { targetId: "tv-dc-supergirl", season: 4, ep: 9, label: "Elseworlds" },
    // Arrowverse — Crisis on Infinite Earths (2019–2020)
    "tv-dc-supergirl:S5E9": { targetId: "tv-dc-batwoman", targetTitle: "Batwoman", season: 1, ep: 9, label: "Crisis on Infinite Earths" },
    "tv-dc-batwoman:S1E9": { targetId: "tv-dc-flash", targetTitle: "The Flash", season: 6, ep: 9, label: "Crisis on Infinite Earths" },
    "tv-dc-flash:S6E9": { targetId: "tv-dc-arrow", targetTitle: "Arrow", season: 8, ep: 8, label: "Crisis on Infinite Earths" },
    "tv-dc-arrow:S8E8": { targetId: "tv-dc-legends", targetTitle: "DC's Legends of Tomorrow", season: 5, ep: 1, label: "Crisis on Infinite Earths" },
    // The Vampire Diaries Universe
    "tv-vampire-diaries:S4E20": { targetId: "tv-the-originals", targetTitle: "The Originals", season: 1, ep: 1, label: "Originals Backdoor Pilot" },
    "tv-the-originals:S5E13": { targetId: "tv-legacies", targetTitle: "Legacies", season: 1, ep: 1, label: "Spin-off sequel" },
    // Law & Order: SVU ↔ Chicago P.D.
    "tv-chicago-pd:S2E7": { targetId: "tv-svu", targetTitle: "Law & Order: SVU", season: 16, ep: 7, label: "SVU Crossover" },
    "tv-chicago-pd:S2E20": { targetId: "tv-svu", targetTitle: "Law & Order: SVU", season: 16, ep: 20, label: "SVU Crossover" },
    "tv-chicago-pd:S3E14": { targetId: "tv-svu", targetTitle: "Law & Order: SVU", season: 17, ep: 14, label: "SVU Crossover" },
    // One Chicago — Chicago Fire ↔ Chicago Med ↔ Chicago P.D. (verified via TVMaze 59 / 56)
    "tv-chicago-fire:S2E20": { targetId: "tv-chicago-pd", targetTitle: "Chicago P.D.", season: 1, ep: 12, label: "One Chicago Crossover" },
    "tv-chicago-fire:S3E7": { targetId: "tv-chicago-pd", targetTitle: "Chicago P.D.", season: 2, ep: 7, label: "One Chicago Crossover" },
    "tv-chicago-fire:S3E21": { targetId: "tv-chicago-pd", targetTitle: "Chicago P.D.", season: 2, ep: 20, label: "One Chicago Crossover" },
    "tv-chicago-fire:S4E10": { targetId: "tv-chicago-med", targetTitle: "Chicago Med", season: 1, ep: 5, label: "One Chicago Crossover" },
    "tv-chicago-fire:S5E9": { targetId: "tv-chicago-pd", targetTitle: "Chicago P.D.", season: 4, ep: 9, label: "One Chicago Crossover" },
    "tv-chicago-fire:S5E15": { targetId: "tv-chicago-pd", targetTitle: "Chicago P.D.", season: 4, ep: 16, label: "Deathtrap Crossover" },
    "tv-chicago-pd:S4E16": { targetId: "tv-chicago-justice", targetTitle: "Chicago Justice", season: 1, ep: 1, label: "Deathtrap Crossover" },
    "tv-chicago-fire:S6E13": { targetId: "tv-chicago-pd", targetTitle: "Chicago P.D.", season: 5, ep: 16, label: "One Chicago Crossover" },
    "tv-chicago-fire:S7E2": { targetId: "tv-chicago-med", targetTitle: "Chicago Med", season: 4, ep: 2, label: "One Chicago Crossover" },
    "tv-chicago-fire:S7E15": { targetId: "tv-chicago-pd", targetTitle: "Chicago P.D.", season: 6, ep: 15, label: "One Chicago Crossover" },
    "tv-chicago-fire:S8E4": { targetId: "tv-chicago-med", targetTitle: "Chicago Med", season: 5, ep: 4, label: "Infection Crossover" },
    "tv-chicago-fire:S8E15": { targetId: "tv-chicago-pd", targetTitle: "Chicago P.D.", season: 7, ep: 15, label: "One Chicago Crossover" },
    "tv-chicago-fire:S13E11": { targetId: "tv-chicago-med", targetTitle: "Chicago Med", season: 10, ep: 11, label: "In the Trenches Crossover" }
  };

  // Sequential franchise continuations (shown at the end of a season / series)
  // Key format: "<itemId>" or "<itemId>:S<season>"
  const FRANCHISE_CONTINUATIONS = {
    "an-db-1": { targetId: "an-db-2", season: 1, ep: 1, note: "Story continues in" },
    "an-db-2": { targetId: "an-db-4", season: 1, ep: 1, note: "Canon sequel:" },
    "an-naruto": { targetId: "an-naruto-shippuden", season: 1, ep: 1, note: "Story continues in" },
    "an-naruto-shippuden": { targetId: "an-boruto", season: 1, ep: 1, note: "Next generation:" },
    "an-inuyasha": { targetId: "an-inuyasha-k", season: 1, ep: 1, note: "Final arc continues in" },
    "an-fairy-tail-1": { targetId: "an-fairy-tail-2", season: 1, ep: 1, note: "Story continues in" },
    "an-slayers-1": { targetId: "an-slayers-2", season: 1, ep: 1, note: "Next season:" },
    "an-slayers-2": { targetId: "an-slayers-3", season: 1, ep: 1, note: "Next season:" },
    "an-slayers-3": { targetId: "an-slayers-4", season: 1, ep: 1, note: "Next season:" },
    "an-slayers-4": { targetId: "an-slayers-5", season: 1, ep: 1, note: "Next season:" },
    "an-ss-santuario": { targetId: "an-ss-asgard", season: 1, ep: 1, note: "Next saga:" },
    "an-ss-asgard": { targetId: "an-ss-poseidon", season: 1, ep: 1, note: "Next saga:" },
    "an-ss-poseidon": { targetId: "an-ss-hades", season: 1, ep: 1, note: "Next saga:" },
    "an-digimon-1": { targetId: "an-digimon-2", season: 1, ep: 1, note: "Direct sequel:" },
    "an-digimon-2": { targetId: "an-digimon-8", season: 1, ep: 1, note: "Continues later in" },
    "an-digimon-6": { targetId: "an-digimon-7", season: 1, ep: 1, note: "Direct sequel:" },
    "tv-marvel-daredevil:S2": { targetId: "tv-marvel-defenders", season: 1, ep: 1, note: "Continues in crossover" },
    "tv-marvel-jessica-jones:S1": { targetId: "tv-marvel-defenders", season: 1, ep: 1, note: "Continues in crossover" },
    "tv-marvel-luke-cage:S1": { targetId: "tv-marvel-defenders", season: 1, ep: 1, note: "Continues in crossover" },
    "tv-marvel-iron-fist:S1": { targetId: "tv-marvel-defenders", season: 1, ep: 1, note: "Continues in crossover" },
    "tv-marvel-defenders": { targetId: "tv-marvel-daredevil", season: 3, ep: 1, note: "Main follow-up in" }
  };
  const viewScrollPositions = new Map();
  const VIEW_HASH_MAP = {
    dashboard: "overview",
    catalog: "library",
    queue: "up-next",
    franchises: "franchises",
    data: "data"
  };
  const HASH_VIEW_MAP = {
    "": "dashboard",
    overview: "dashboard",
    dashboard: "dashboard",
    library: "catalog",
    catalog: "catalog",
    "up-next": "queue",
    queue: "queue",
    franchises: "franchises",
    data: "data"
  };

  // Helpers
  const { fmtNum, fmtHours, escapeHtml, stripHtml, toNetRuntime, parseSeasonScopeInput, formatSeasonScope, computeMetrics } = window.WatchlogUtils;
  const $ = (id) => document.getElementById(id);
  const LIBRARY_PREFS_KEY = "watchlog_library_prefs_v1";


  function inferStatus(item) {
    const { total, watched } = computeMetrics(item);
    if (total > 0 && watched >= total) return "completed";
    if (watched === 0) return item.status === "paused" ? "paused" : "pending";
    return item.status === "paused" ? "paused" : "watching";
  }

  function cloneSeed() {
    return (window.FOLLOW_SERIES_SEED || []).map((item) => ({
      ...item,
      seasonEpisodes: Array.isArray(item.seasonEpisodes) ? [...item.seasonEpisodes] : [],
      updatedAt: item.updatedAt || "2026-01-01T00:00:00.000Z"
    }));
  }

  function loadItems() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (err) {
      console.warn("No se pudo leer localStorage:", err);
    }
    return cloneSeed();
  }

  let cloudAutoSeeded = false;
  let authGateDismissed = false;
  let syncDockTimer = null;
  let cancelBatchSyncRequested = false;
  let cloudQuotaExhausted = false;
  const pushedItemSignatures = new Set();

  function updateSyncDock({ label, current = 0, total = 0, detail = "", state = "active", autoHideMs = 0 } = {}) {
    const dock = $("syncDock");
    if (!dock) return;
    if (syncDockTimer) {
      clearTimeout(syncDockTimer);
      syncDockTimer = null;
    }
    dock.hidden = false;
    document.body.classList.add("sync-dock-open");
    dock.classList.remove("done", "error");
    if (state === "done") dock.classList.add("done");
    if (state === "error") dock.classList.add("error");
    const cancelBtn = $("btnCancelSync");
    if (cancelBtn) cancelBtn.hidden = state !== "active" || !isSyncingBatch;

    const pct = total > 0 ? Math.min(100, Math.max(0, (current / total) * 100)) : (state === "done" ? 100 : 12);
    $("syncDockLabel").textContent = label || "Syncing...";
    $("syncDockCount").textContent = total > 0 ? `${fmtNum(current)}/${fmtNum(total)} (${fmtNum(pct, 0)}%)` : "";
    $("syncDockBar").style.width = `${pct.toFixed(1)}%`;
    $("syncDockBar").className = `progress-fill ${state === "error" ? "movie" : (state === "done" ? "ok" : "anime")}`;
    $("syncDockDetail").textContent = detail || "";

    if (autoHideMs > 0) {
      syncDockTimer = setTimeout(() => {
        dock.hidden = true;
        document.body.classList.remove("sync-dock-open");
      }, autoHideMs);
    }
  }

  // Manual-only DB sync mode: all changes stay local in IndexedDB until the user clicks "Sync database"
  const AUTO_CLOUD_SYNC_ENABLED = false;

  function syncItemToCloud(item) {
    if (!AUTO_CLOUD_SYNC_ENABLED) return;
    if (window.FollowSeriesCloud && window.FollowSeriesCloud.isConnected() && item) {
      window.FollowSeriesCloud.pushItem(item).catch(() => {});
    }
  }

  const DELETED_IDS_KEY = "watchlog_deleted_ids_v1";

  function loadDeletedMap() {
    try {
      const raw = localStorage.getItem(DELETED_IDS_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function saveDeletedMap(map) {
    try {
      localStorage.setItem(DELETED_IDS_KEY, JSON.stringify(map));
    } catch (_) {}
  }

  function recordDeletedId(id, atIso = new Date().toISOString()) {
    if (!id) return atIso;
    const map = loadDeletedMap();
    map[id] = atIso;
    saveDeletedMap(map);
    return atIso;
  }

  function unrecordDeletedId(id) {
    if (!id) return;
    const map = loadDeletedMap();
    if (id in map) {
      delete map[id];
      saveDeletedMap(map);
    }
  }

  function deleteItemFromCloud(id) {
    if (!id) return;
    const deletedAt = recordDeletedId(id);
    if (!AUTO_CLOUD_SYNC_ENABLED) return;
    if (window.FollowSeriesCloud && window.FollowSeriesCloud.isConnected()) {
      if (typeof window.FollowSeriesCloud.softDeleteItem === "function") {
        window.FollowSeriesCloud.softDeleteItem(id, deletedAt).catch(() => {});
      } else {
        window.FollowSeriesCloud.deleteItem(id).catch(() => {});
      }
    }
  }

  function updateCloudUI({ state, message, user } = {}) {
    const pill = $("cloudStatusPill");
    const text = $("cloudStatusText");
    const badge = $("cloudStateBadge");
    const btnSignIn = $("btnCloudSignIn");
    const btnSignOut = $("btnCloudSignOut");
    const btnPush = $("btnCloudPushAll");
    const btnClear = $("btnClearFirebaseConfig");
    const cfg = window.FollowSeriesCloud?.getSavedConfig();

    if (pill) {
      pill.className = `cloud-pill ${state || ""}`;
    }
    if (text) text.textContent = message || "Local only";
    if (badge) {
      badge.textContent = state === "connected" ? (AUTO_CLOUD_SYNC_ENABLED ? "Live sync" : "Manual sync") : (state === "error" ? "Error" : (state === "syncing" || state === "connecting" ? "Syncing" : "Local only"));
      badge.className = `badge ${state === "connected" ? "status-completed" : (state === "error" ? "missing" : (state === "syncing" || state === "connecting" ? "status-watching" : "status-pending"))}`;
    }
    if (btnSignIn) btnSignIn.hidden = Boolean(user) || !cfg;
    if (btnSignOut) btnSignOut.hidden = !user;
    if (btnPush) btnPush.hidden = !user;
    if (btnClear) btnClear.hidden = !cfg;

    const input = $("firebaseConfigInput");
    if (input && cfg && !input.value) {
      input.value = JSON.stringify(cfg, null, 2);
    }

    const gate = $("authGate");
    if (gate && window.FollowSeriesCloud?.isHttpOrigin()) {
      const shouldShowGate = state === "signed-out" && !user && !authGateDismissed;
      gate.hidden = !shouldShowGate;
    } else if (gate) {
      gate.hidden = true;
    }
  }

  function handleRemoteCloudItems(remoteDocs, meta) {
    if (AUTO_CLOUD_SYNC_ENABLED && meta.empty && meta.isServerConfirmed && !cloudAutoSeeded && items.length > 0) {
      cloudAutoSeeded = true;
      window.FollowSeriesCloud.pushAllItems(items).then(() => {
        showToast(`Cloud initialized with ${items.length} titles.`);
      }).catch(() => {});
      return;
    }
    if (meta.hasPendingWrites || !Array.isArray(remoteDocs) || !remoteDocs.length) return;

    // Smart merge with soft-delete tombstones so deletions propagate to EVERY device
    const deletedMap = loadDeletedMap();
    const localById = new Map(items.map((i) => [i.id, i]));
    const merged = [];
    const localNewer = [];
    const seen = new Set();
    let deletedMapDirty = false;
    let deletedAnyVisible = false;

    remoteDocs.forEach((remote) => {
      if (!remote || !remote.id) return;
      seen.add(remote.id);
      const local = localById.get(remote.id);
      const rTime = Date.parse(remote.updatedAt || remote.deletedAt || "") || 0;
      const lTime = local ? (Date.parse(local.updatedAt || "") || 0) : 0;

      // Remote tombstone (deleted on another device)
      if (remote.deleted === true) {
        if (!local || rTime >= lTime) {
          deletedMap[remote.id] = remote.deletedAt || remote.updatedAt || new Date().toISOString();
          deletedMapDirty = true;
          episodeGuideCache.delete(remote.id);
          if (useIndexedDB && window.FollowSeriesDB) {
            window.FollowSeriesDB.deleteGuide?.(remote.id)?.catch?.(() => {});
          }
          if (local) deletedAnyVisible = true;
          return;
        }
        // Local was explicitly restored more recently than the remote deletion
        delete deletedMap[remote.id];
        deletedMapDirty = true;
        merged.push(local);
        localNewer.push(local);
        return;
      }

      // Local tombstone check (deleted on this device, remote doc may still be older)
      if (deletedMap[remote.id]) {
        const dTime = Date.parse(deletedMap[remote.id]) || 0;
        if (rTime > dTime) {
          // Restored on another device more recently
          delete deletedMap[remote.id];
          deletedMapDirty = true;
          merged.push(remote);
        } else if (AUTO_CLOUD_SYNC_ENABLED && meta.isServerConfirmed && window.FollowSeriesCloud.isConnected()) {
          // Ensure tombstone reaches Firestore
          window.FollowSeriesCloud.softDeleteItem?.(remote.id, deletedMap[remote.id])?.catch?.(() => {});
        }
        return;
      }

      if (!local) {
        merged.push(remote);
        return;
      }
      const remoteHasMeta = Boolean(remote.airStatus);
      const localHasMeta = Boolean(local.airStatus);

      if (lTime > rTime || (localHasMeta && !remoteHasMeta)) {
        merged.push(local);
        localNewer.push(local);
      } else {
        merged.push(remote);
      }
    });

    // Preserve any local-only items not yet in Firestore (unless locally deleted)
    items.forEach((local) => {
      if (local && local.id && !seen.has(local.id) && !deletedMap[local.id]) {
        merged.push(local);
        localNewer.push(local);
      }
    });

    if (deletedMapDirty) saveDeletedMap(deletedMap);

    // If the currently open title was deleted on another device, leave its detail page
    if (deletedAnyVisible && detailItemId && !merged.some((i) => i.id === detailItemId)) {
      detailItemId = null;
      if (currentView === "detail") switchView("catalog");
    }

    items = merged;
    if (applyCleanSeedTitles()) {
      items.forEach((it) => {
        if ((it.runtimeSource === "tvmaze" || /^an-pk-\d+$/.test(it.id || "") || it.id === "an-super-campeones" || /dragon ball super:\s*broly/i.test(it.title || "")) && it.updatedAt && !localNewer.includes(it)) {
          localNewer.push(it);
        }
      });
    }
    const pkMerge = consolidatePokemonSeries();
    if (pkMerge.changed) {
      if (pkMerge.unified && !localNewer.includes(pkMerge.unified)) localNewer.push(pkMerge.unified);
      if (AUTO_CLOUD_SYNC_ENABLED && window.FollowSeriesCloud && window.FollowSeriesCloud.isConnected()) {
        pkMerge.removedIds.forEach((rid) => window.FollowSeriesCloud.deleteItem(rid).catch(() => {}));
      }
    }
    const tsubasaAdded = ensureCaptainTsubasaSplit();
    if (tsubasaAdded.length > 0) {
      tsubasaAdded.forEach((it) => { if (!localNewer.includes(it)) localNewer.push(it); });
    }
    const postRemoved = cleanupPostDc47bb5Titles({ deleteFromCloud: Boolean(meta.isServerConfirmed) });
    if (postRemoved.length > 0 && window.FollowSeriesDB && useIndexedDB) {
      postRemoved.forEach((rid) => window.FollowSeriesDB.deleteGuide?.(rid)?.catch?.(() => {}));
    }
    const nfAdded = mergeNetflixSeedIfMissing();
    if (nfAdded.length > 0) {
      nfAdded.forEach((it) => localNewer.push(it));
    }
    if (useIndexedDB && window.FollowSeriesDB) {
      window.FollowSeriesDB.replaceAllItems(items).catch(() => {});
    } else {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(items)); } catch (_) {}
    }

    // Push back only genuinely new/changed items (never re-push same version & stop on quota exhaustion)
    const toPushBack = localNewer.filter((it) => {
      if (!it || !it.id) return false;
      const sig = `${it.id}@${it.updatedAt || ""}`;
      if (pushedItemSignatures.has(sig)) return false;
      pushedItemSignatures.add(sig);
      return true;
    });
    if (AUTO_CLOUD_SYNC_ENABLED && toPushBack.length > 0 && !cloudQuotaExhausted && meta.isServerConfirmed && window.FollowSeriesCloud.isConnected()) {
      window.FollowSeriesCloud.pushAllItems(toPushBack).catch((err) => {
        if (err?.code === "resource-exhausted" || /quota exceeded/i.test(err?.message || "")) {
          cloudQuotaExhausted = true;
        }
      });
    }

    updateSyncSummary();
    renderCurrentView();
  }

  function initCloudSync() {
    if (!window.FollowSeriesCloud) return;
    window.FollowSeriesCloud.init({
      onStatus: updateCloudUI,
      onRemoteItems: handleRemoteCloudItems,
      onProgress: updateSyncDock
    });
  }

  function saveItems(note = "Saved locally (IndexedDB)") {
    try {
      if (useIndexedDB && window.FollowSeriesDB) {
        window.FollowSeriesDB.replaceAllItems(items).catch(() => {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
        });
      } else {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
      }
      const el = $("saveIndicator");
      if (el) el.textContent = note;
    } catch (err) {
      showToast("Could not save to browser storage.");
    }
  }

  function mergeNetflixSeedIfMissing() {
    const seed = window.NETFLIX_IMPORT_SEED;
    if (!Array.isArray(seed) || !seed.length) return [];
    const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const deletedMap = loadDeletedMap();
    const existingIds = new Set(items.map((i) => i.id));
    const existingKeys = new Set(items.map((i) => `${i.category}:${norm(i.title)}`));
    const existingTitles = new Set(items.map((i) => norm(i.title)));
    const added = [];
    const now = new Date().toISOString();

    seed.forEach((entry) => {
      const nTitle = norm(entry.title);
      // Never resurrect deleted titles, and existing DB records ALWAYS prevail!
      if (deletedMap[entry.id] || existingIds.has(entry.id) || existingKeys.has(`${entry.category}:${nTitle}`) || existingTitles.has(nTitle)) {
        return;
      }
      const copy = {
        ...entry,
        seasonEpisodes: Array.isArray(entry.seasonEpisodes) ? [...entry.seasonEpisodes] : [],
        updatedAt: now
      };
      items.push(copy);
      existingIds.add(copy.id);
      existingKeys.add(`${copy.category}:${nTitle}`);
      existingTitles.add(nTitle);
      added.push(copy);
    });
    return added;
  }

  function consolidatePokemonSeries() {
    const oldEntries = items.filter((i) => /^an-pk-\d+$/.test(i.id || ""));
    if (!oldEntries.length) return { changed: false, removedIds: [], unified: null };

    const totalWatched = oldEntries.reduce((sum, i) => sum + (Number(i.watchedEpisodes) || 0), 0);
    const removedIds = oldEntries.map((i) => i.id);
    const firstPoster = oldEntries.find((i) => i.posterUrl)?.posterUrl || "";
    const firstRating = oldEntries.find((i) => i.officialRating != null)?.officialRating ?? null;
    const firstSummary = oldEntries.find((i) => i.summary)?.summary || "";
    const firstGenres = oldEntries.find((i) => Array.isArray(i.genres) && i.genres.length)?.genres || [];
    const existingUnified = items.find((i) => i.id === "an-pk-series");

    items = items.filter((i) => !/^an-pk-\d+$/.test(i.id || ""));

    const unified = existingUnified || {
      id: "an-pk-series",
      title: "Pokémon",
      category: "anime",
      franchise: "Pokémon",
      seasons: 25,
      seasonEpisodes: [],
      totalEpisodes: Math.max(1220, totalWatched),
      watchedEpisodes: totalWatched,
      minutesPerEpisode: 23,
      runtimeSource: "tvmaze",
      status: totalWatched >= 1220 ? "completed" : "watching",
      airStatus: "ended",
      airYears: "1997–2023",
      tvMazeId: 590,
      externalSource: "tvmaze",
      externalId: 590,
      posterUrl: firstPoster,
      summary: firstSummary,
      officialRating: firstRating,
      genres: firstGenres,
      backupHdd: false,
      rating: 0,
      lastEpisode: "Season 20",
      notes: "Unified seasons 1–20 from original spreadsheet.",
      updatedAt: new Date().toISOString()
    };

    if (!existingUnified) {
      items.push(unified);
    } else {
      unified.watchedEpisodes = Math.max(unified.watchedEpisodes || 0, totalWatched);
      unified.updatedAt = new Date().toISOString();
    }

    removedIds.forEach((rid) => episodeGuideCache.delete(rid));
    return { changed: true, removedIds, unified };
  }

  function applyCleanSeedTitles() {
    const seedById = new Map((window.FOLLOW_SERIES_SEED || []).map((s) => [s.id, s]));
    let changed = false;
    items.forEach((item) => {
      // Fix Dragon Ball Super: Broly accidentally matched to Super Dragon Ball Heroes (series)
      // Placed BEFORE seed lookup because user-added titles aren't in FOLLOW_SERIES_SEED!
      if (/dragon ball super:\s*broly/i.test(item.title || "") && (item.category !== "movie" || item.totalEpisodes > 1 || item.externalId !== "tt7961060")) {
        item.category = "movie";
        item.totalEpisodes = 1;
        item.watchedEpisodes = Math.min(1, Number(item.watchedEpisodes) || 0);
        item.seasons = 0;
        item.seasonEpisodes = [];
        item.watchedEpIds = [];
        item.minutesPerEpisode = 100;
        item.runtimeSource = "manual";
        item.tvMazeId = null;
        item.externalSource = "cinemeta";
        item.externalId = "tt7961060";
        item.posterUrl = "";
        item.summary = "";
        item.officialRating = null;
        item.genres = [];
        item.airYears = "2018";
        item.updatedAt = new Date().toISOString();
        episodeGuideCache.delete(item.id);
        changed = true;
      }

      const seed = seedById.get(item.id);
      if (!seed) return;
      // Fix Pokémon season entries (an-pk-01..an-pk-20) polluted with all 25 seasons / 1,220 eps from TVMaze 590
      const pkFix = String(item.id || "").match(/^an-pk-(\d+)$/);
      if (pkFix && (item.seasons > 1 || item.totalEpisodes > 200)) {
        item.seasons = 1;
        item.totalEpisodes = seed.totalEpisodes;
        item.seasonEpisodes = [seed.totalEpisodes];
        item.watchedEpisodes = Math.min(item.watchedEpisodes || seed.watchedEpisodes, seed.totalEpisodes);
        item.updatedAt = new Date().toISOString();
        episodeGuideCache.delete(item.id);
        changed = true;
      }
      // Migrate Pokémon 1..21 movies to official theatrical titles & runtimes
      if (/^mov-pk-\d+$/.test(item.id) && /^Pok[eé]mon\s+\d+$/i.test(item.title || "") && item.title !== seed.title) {
        if (!item.originalTitle) item.originalTitle = item.title;
        item.title = seed.title;
        item.minutesPerEpisode = seed.minutesPerEpisode;
        item.updatedAt = new Date().toISOString();
        changed = true;
      }
      // Only migrate if the item still has an old numbered Excel prefix
      if (/^(Marvel|DC)\s+[\d.]+\s*:|^(Dragon Ball|Digimon|Slayers)\s+0?\d+\s|^Pokémon\s+\d+/.test(item.title || "") && item.title !== seed.title) {
        if (!item.originalTitle) item.originalTitle = item.title;
        item.title = seed.title;
        changed = true;
      }
      if (typeof item.airYears === "string" && item.airYears.includes("presente")) {
        item.airYears = item.airYears.replace(/presente/gi, "present");
        changed = true;
      }
      // Scope Super Campeones (1983–1986) to seasons 1–5 (128 eps) out of TVMaze 4223
      if (item.id === "an-super-campeones" && (item.seasons > 5 || item.totalEpisodes > 128 || /2002/.test(item.airYears || ""))) {
        item.seasons = 5;
        item.totalEpisodes = 128;
        item.seasonEpisodes = [26, 26, 27, 25, 24];
        item.watchedEpisodes = Math.min(Number(item.watchedEpisodes) || 128, 128);
        if (item.watchedEpisodes >= 128) item.status = "completed";
        item.tvMazeId = 4223;
        item.externalSource = "tvmaze";
        item.externalId = 4223;
        item.airStatus = "ended";
        item.airYears = "1983–1986";
        item.updatedAt = new Date().toISOString();
        episodeGuideCache.delete(item.id);
        changed = true;
      }
      // Fix accidental spin-off link for Marvel Agents of S.H.I.E.L.D.
      if (item.id === "tv-marvel-shield" && [16280, 23460, 16281].includes(Number(item.tvMazeId || item.externalId))) {
        item.tvMazeId = 31;
        item.externalSource = "tvmaze";
        item.externalId = 31;
        changed = true;
      }
      // Convert TVMaze broadcast slots (with commercials) to net episode runtime
      if (item.runtimeSource === "tvmaze" && item.category !== "movie" && item.minutesPerEpisode) {
        const net = toNetRuntime(item.minutesPerEpisode, item.category);
        if (net && net !== item.minutesPerEpisode) {
          item.minutesPerEpisode = net;
          item.updatedAt = new Date().toISOString();
          changed = true;
        }
      }
    });
    return changed;
  }

  async function hydrateFromStorage() {
    const db = window.FollowSeriesDB;
    if (db && db.isSupported()) {
      try {
        await db.openDB();
        useIndexedDB = true;
        const dbItems = await db.getAllItems();
        if (Array.isArray(dbItems) && dbItems.length > 0) {
          items = dbItems;
          const cleaned = applyCleanSeedTitles();
          const pkMerge = consolidatePokemonSeries();
          const tsubasaSplit = ensureCaptainTsubasaSplit();
          const postRemoved = cleanupPostDc47bb5Titles({ deleteFromCloud: false });
          const nfAdded = mergeNetflixSeedIfMissing();
          const franFilled = autoAssignMissingFranchises();
          if (cleaned || pkMerge.changed || tsubasaSplit.length > 0 || postRemoved.length > 0 || nfAdded.length > 0 || franFilled > 0) {
            await db.replaceAllItems(items);
          }
          return;
        }
        // Auto-migrate from legacy localStorage if present
        const legacy = loadItems();
        items = legacy;
        applyCleanSeedTitles();
        mergeNetflixSeedIfMissing();
        await db.replaceAllItems(items);
        await db.setMeta("migratedFromLocalStorageAt", new Date().toISOString());
        return;
      } catch (err) {
        console.warn("IndexedDB unavailable, falling back to localStorage:", err);
        useIndexedDB = false;
      }
    }
    items = loadItems();
    applyCleanSeedTitles();
  }

  async function updateDbStats() {
    const el = $("dbStatsText");
    if (!el) return;
    const db = window.FollowSeriesDB;
    if (!useIndexedDB || !db) {
      el.textContent = `Fallback storage (localStorage): ${fmtNum(items.length)} titles stored.`;
      return;
    }
    try {
      const s = await db.getStats();
      const usageMB = s.usageBytes != null ? `${fmtNum(s.usageBytes / (1024 * 1024), 2)} MB used` : "";
      const quotaMB = s.quotaBytes != null ? ` / ${fmtNum(s.quotaBytes / (1024 * 1024), 0)} MB quota` : "";
      el.textContent = `Engine: IndexedDB · ${fmtNum(s.itemsCount)} titles · ${fmtNum(s.guidesCount)} offline episode guides (${fmtNum(s.cachedEpisodes)} episodes cached)${usageMB ? ` · ${usageMB}${quotaMB}` : ""}.`;
    } catch (_) {
      el.textContent = `Engine: IndexedDB · ${fmtNum(items.length)} titles stored.`;
    }
  }

  function showToast(message, { onUndo = null, duration = 3000 } = {}) {
    const region = $("toastRegion");
    const toast = document.createElement("div");
    toast.className = onUndo ? "toast has-action" : "toast";
    const span = document.createElement("span");
    span.textContent = message;
    toast.appendChild(span);
    let timer = null;
    if (typeof onUndo === "function") {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "toast-undo-btn";
      btn.textContent = "Undo";
      btn.addEventListener("click", () => {
        if (timer) clearTimeout(timer);
        toast.remove();
        onUndo();
      });
      toast.appendChild(btn);
      duration = Math.max(duration, 5500);
    }
    region.appendChild(toast);
    timer = setTimeout(() => {
      toast.remove();
    }, duration);
  }

  function getStats() {
    const byCat = {
      tv: { count: 0, completed: 0, totalEps: 0, watchedEps: 0, watchedMin: 0, remainingMin: 0 },
      anime: { count: 0, completed: 0, totalEps: 0, watchedEps: 0, watchedMin: 0, remainingMin: 0 },
      movie: { count: 0, completed: 0, totalEps: 0, watchedEps: 0, watchedMin: 0, remainingMin: 0 },
      doc: { count: 0, completed: 0, totalEps: 0, watchedEps: 0, watchedMin: 0, remainingMin: 0 }
    };
    let missingDuration = 0;

    items.forEach((item) => {
      const cat = byCat[item.category] ? item.category : "tv";
      const m = computeMetrics(item);
      byCat[cat].count += 1;
      if (m.remaining === 0 && m.total > 0) byCat[cat].completed += 1;
      byCat[cat].totalEps += m.total;
      byCat[cat].watchedEps += m.watched;
      byCat[cat].watchedMin += m.watchedMin;
      byCat[cat].remainingMin += m.remainingMin;
      if (m.min === null) missingDuration += 1;
    });

    const totalTitles = items.length;
    const totalCompleted = byCat.tv.completed + byCat.anime.completed + byCat.movie.completed + byCat.doc.completed;
    const totalEps = byCat.tv.totalEps + byCat.anime.totalEps + byCat.movie.totalEps + byCat.doc.totalEps;
    const watchedEps = byCat.tv.watchedEps + byCat.anime.watchedEps + byCat.movie.watchedEps + byCat.doc.watchedEps;
    const watchedMin = byCat.tv.watchedMin + byCat.anime.watchedMin + byCat.movie.watchedMin + byCat.doc.watchedMin;
    const remainingMin = byCat.tv.remainingMin + byCat.anime.remainingMin + byCat.movie.remainingMin + byCat.doc.remainingMin;

    return {
      byCat,
      totalTitles,
      totalCompleted,
      totalEps,
      watchedEps,
      watchedMin,
      remainingMin,
      missingDuration
    };
  }

  function getFranchises() {
    const map = new Map();
    items.forEach((item) => {
      const name = (item.franchise || "").trim();
      if (!name) return;
      if (!map.has(name)) {
        map.set(name, { name, items: [], watchedMin: 0, remainingMin: 0, completed: 0, total: 0 });
      }
      const group = map.get(name);
      const m = computeMetrics(item);
      group.items.push(item);
      group.watchedMin += m.watchedMin;
      group.remainingMin += m.remainingMin;
      group.total += 1;
      if (m.remaining === 0 && m.total > 0) group.completed += 1;
    });
    return Array.from(map.values()).sort((a, b) => b.watchedMin - a.watchedMin || b.total - a.total);
  }

  // Navigation
  function switchView(view, { pushHash = true, restoreScroll = false } = {}) {
    if (currentView && currentView !== view) {
      viewScrollPositions.set(currentView, window.scrollY || 0);
    }
    currentView = view;
    if (pushHash && VIEW_HASH_MAP[view]) {
      const targetHash = `#${VIEW_HASH_MAP[view]}`;
      if (window.location.hash !== targetHash) {
        window.location.hash = targetHash;
      }
    }
    document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
    const target = $(`view-${view}`);
    if (target) target.classList.add("active");

    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === view);
    });

    renderCurrentView();
    if (restoreScroll && viewScrollPositions.has(view)) {
      const savedY = viewScrollPositions.get(view);
      requestAnimationFrame(() => window.scrollTo({ top: savedY, behavior: "auto" }));
    } else {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  }

  function renderCurrentView() {
    updateNavBadges();
    if (currentView === "dashboard") renderDashboard();
    else if (currentView === "catalog") renderCatalog();
    else if (currentView === "queue") renderQueue();
    else if (currentView === "franchises") renderFranchises();
    else if (currentView === "detail") renderDetailView();
    else if (currentView === "data") {
      populateFranchiseFilters();
      updateSyncSummary();
    }
  }

  function updateNavBadges() {
    $("navTotalCount").textContent = fmtNum(items.length);
    const pendingCount = items.filter((i) => computeMetrics(i).remaining > 0).length;
    $("navPendingCount").textContent = fmtNum(pendingCount);
  }

  // Dashboard
  let spotlightIndex = 0;
  let spotlightTimer = null;
  let spotlightPaused = false;

  function ensureSpotlightAutoPlay(count) {
    if (spotlightTimer) {
      clearInterval(spotlightTimer);
      spotlightTimer = null;
    }
    if (count <= 1) return;
    spotlightTimer = setInterval(() => {
      if (spotlightPaused || currentView !== "queue") return;
      spotlightIndex = (spotlightIndex + 1) % count;
      renderSpotlightAndContinue();
    }, 6000);
  }

  function renderSpotlightAndContinue() {
    const spotWrap = $("overviewSpotlight");
    const cwSec = $("continueWatchingSection");
    const cwRow = $("continueWatchingRow");
    if (!spotWrap && !cwRow) return;

    const active = items
      .filter((i) => {
        const m = computeMetrics(i);
        return i.category !== "movie" && m.remaining > 0 && (i.status === "watching" || m.watched > 0);
      })
      .sort((a, b) => {
        const aArt = a.posterUrl || episodeGuideCache.get(a.id)?.posterUrl ? 1 : 0;
        const bArt = b.posterUrl || episodeGuideCache.get(b.id)?.posterUrl ? 1 : 0;
        if (bArt !== aArt) return bArt - aArt;
        return computeMetrics(b).pct - computeMetrics(a).pct;
      });

    const spotItems = active.slice(0, 5);
    if (spotWrap) {
      if (!spotItems.length) {
        spotWrap.hidden = true;
      } else {
        if (spotlightIndex >= spotItems.length) spotlightIndex = 0;
        if (spotlightIndex < 0) spotlightIndex = spotItems.length - 1;
        const cur = spotItems[spotlightIndex];
        const m = computeMetrics(cur);
        const rawArt = cur.posterUrl || episodeGuideCache.get(cur.id)?.posterUrl || "";
        const art = rawArt.replace("/medium_portrait/", "/original_untouched/");
        const rating = cur.officialRating != null ? Number(cur.officialRating).toFixed(1) : (cur.rating > 0 ? `${cur.rating}/5` : "");
        const summary = cur.summary || episodeGuideCache.get(cur.id)?.summary || `${fmtNum(m.remaining)} episodes left (${fmtHours(m.remainingMin)} remaining).`;
        const dotsHtml = spotItems.length > 1
          ? `<div class="spotlight-dots">${spotItems.map((_, idx) => `<button class="spotlight-dot${idx === spotlightIndex ? " active" : ""}" type="button" data-spot-idx="${idx}" aria-label="Show slide ${idx + 1}"></button>`).join("")}</div>`
          : "";
        const navHtml = spotItems.length > 1
          ? `<button class="spotlight-nav-btn prev" type="button" data-spot-step="-1" aria-label="Previous">‹</button>
             <button class="spotlight-nav-btn next" type="button" data-spot-step="1" aria-label="Next">›</button>`
          : "";
        spotWrap.hidden = false;
        spotWrap.innerHTML = `
          <div class="spotlight-card">
            ${art ? `<div class="spotlight-backdrop" style="--spot-art: url('${escapeHtml(art.replace(/'/g, "%27"))}')"></div>` : ""}
            <div class="spotlight-scrim"></div>
            ${navHtml}
            <div class="spotlight-content">
              <span class="spotlight-eyebrow">Continue watching · ${escapeHtml(CAT_LABELS[cur.category] || cur.category)}</span>
              <h2 class="spotlight-title">${escapeHtml(cur.title)}</h2>
              <div class="spotlight-meta">
                ${rating ? `<span class="spotlight-star">★ ${escapeHtml(rating)}</span>` : ""}
                ${cur.airYears ? `<span>${escapeHtml(cur.airYears)}</span>` : ""}
                ${cur.network ? `<span>${escapeHtml(cur.network)}</span>` : ""}
                ${cur.airStatus && AIR_LABELS[cur.airStatus] ? `<span class="air-pill air-${cur.airStatus}">${AIR_LABELS[cur.airStatus]}</span>` : ""}
              </div>
              <p class="spotlight-summary">${escapeHtml(summary)}</p>
              <div class="spotlight-progress">
                <span>${fmtNum(m.watched)} / ${fmtNum(m.total)} eps · ${fmtNum(m.pct, 0)}%</span>
                <div class="progress-track"><div class="progress-fill ${cur.category}" style="width:${m.pct.toFixed(1)}%"></div></div>
              </div>
              <div class="spotlight-actions">
                <button class="btn btn-primary" type="button" data-open-id="${escapeHtml(cur.id)}">Open episodes →</button>
                <button class="btn btn-ghost" type="button" data-step-id="${escapeHtml(cur.id)}" data-delta="1" ${m.watched >= m.total ? "disabled" : ""}>+1 episode</button>
              </div>
            </div>
            ${art ? `<div class="spotlight-poster-wrap"><img src="${escapeHtml(art)}" alt="${escapeHtml(cur.title)}" onerror="if(this.src!=='${escapeHtml(rawArt)}')this.src='${escapeHtml(rawArt)}'"></div>` : ""}
          </div>
          ${dotsHtml}
        `;
        ensureSpotlightAutoPlay(spotItems.length);
        if (!spotWrap.dataset.hoverBound) {
          spotWrap.dataset.hoverBound = "1";
          spotWrap.addEventListener("mouseenter", () => { spotlightPaused = true; });
          spotWrap.addEventListener("mouseleave", () => { spotlightPaused = false; });
        }
      }
    }

    if (cwSec && cwRow) {
      const cwItems = active.slice(0, 10);
      if (!cwItems.length) {
        cwSec.hidden = true;
      } else {
        cwSec.hidden = false;
        cwRow.innerHTML = cwItems.map((it) => {
          const m = computeMetrics(it);
          const rawArt = it.posterUrl || episodeGuideCache.get(it.id)?.posterUrl || "";
          const art = rawArt.replace("/medium_portrait/", "/original_untouched/");
          const initials = (it.title || "?").split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
          return `
            <button class="cw-card" type="button" data-open-id="${escapeHtml(it.id)}">
              <div class="cw-media">
                ${art ? `<img src="${escapeHtml(art)}" alt="" loading="lazy" onerror="if(this.src!=='${escapeHtml(rawArt)}')this.src='${escapeHtml(rawArt)}'">` : `<div class="cw-media-fallback">${escapeHtml(initials)}</div>`}
                <div class="cw-bar"><div class="cw-bar-fill" style="width:${m.pct.toFixed(1)}%"></div></div>
              </div>
              <div class="cw-title">${escapeHtml(it.title)}</div>
              <div class="cw-sub">${fmtNum(m.watched)}/${fmtNum(m.total)} eps · ${fmtNum(m.pct, 0)}%</div>
            </button>
          `;
        }).join("");
      }
    }
  }

  function renderBentoOverview(s) {
    const greetEl = $("bentoGreetingCard");
    const libEl = $("bentoLibraryRing");
    const epEl = $("bentoEpisodesRing");
    const chartEl = $("bentoDecadeChart");
    if (!greetEl && !libEl && !epEl && !chartEl) return;

    // Decade buckets (shared by sparkline & vertical bar chart)
    const buckets = new Map();
    items.forEach((it) => {
      const m = computeMetrics(it);
      if (m.watchedMin <= 0) return;
      const yrMatch = String(it.airYears || "").match(/(19\d{2}|20\d{2})/);
      const label = yrMatch ? `${Math.floor(Number(yrMatch[1]) / 10) * 10}s` : "Unk";
      buckets.set(label, (buckets.get(label) || 0) + m.watchedMin);
    });
    const rows = Array.from(buckets.entries()).sort((a, b) => a[0].localeCompare(b[0]));

    if (greetEl) {
      const now = new Date();
      const hr = now.getHours();
      const greeting = hr < 12 ? "Good morning" : (hr < 19 ? "Good afternoon" : "Good evening");
      const timeStr = now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
      const vals = rows.map((r) => r[1]);
      let sparkSvg = "";
      if (vals.length >= 2) {
        const w = 260;
        const h = 54;
        const maxV = Math.max(1, ...vals);
        const pts = vals.map((v, i) => [
          (i / (vals.length - 1)) * (w - 16) + 8,
          h - 8 - (v / maxV) * (h - 18)
        ]);
        const d = pts.map((p, i) => `${i === 0 ? "M" : "L"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
        const area = `${d} L${pts[pts.length - 1][0].toFixed(1)},${h} L${pts[0][0].toFixed(1)},${h} Z`;
        const dots = pts.map((p) => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="2.6" fill="#93c5fd"/>`).join("");
        sparkSvg = `
          <svg class="bento-sparkline" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="sparkLineGrad" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stop-color="#3b82f6"/>
                <stop offset="100%" stop-color="#22d3ee"/>
              </linearGradient>
              <linearGradient id="sparkFillGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="rgba(59,130,246,0.34)"/>
                <stop offset="100%" stop-color="rgba(59,130,246,0)"/>
              </linearGradient>
            </defs>
            <path d="${area}" fill="url(#sparkFillGrad)"/>
            <path d="${d}" fill="none" stroke="url(#sparkLineGrad)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
            ${dots}
          </svg>`;
      }
      greetEl.innerHTML = `
        <div class="bento-greet-top">
          <div>
            <div class="bento-greet-label">${greeting}</div>
            <div class="bento-greet-name">${fmtHours(s.watchedMin)} watched</div>
          </div>
          <span class="bento-time-pill" id="bentoLiveClock">${escapeHtml(timeStr)}</span>
        </div>
        <div class="bento-ring-sub">${fmtNum(s.watchedMin / 1440, 1)} days · ${fmtNum(s.watchedMin / 1440 / 30, 2)} months · ${fmtNum(s.watchedMin / 1440 / 365, 2)} years continuous</div>
        ${sparkSvg}
      `;
    }

    const buildRingSvg = (pct, gradId, c1, c2) => {
      const r = 42;
      const circ = 2 * Math.PI * r;
      const clamped = Math.max(0, Math.min(100, pct));
      const offset = circ * (1 - clamped / 100);
      return `
        <svg class="bento-ring-svg" viewBox="0 0 100 100" aria-hidden="true">
          <defs>
            <linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="${c1}"/>
              <stop offset="100%" stop-color="${c2}"/>
            </linearGradient>
          </defs>
          <circle cx="50" cy="50" r="${r}" fill="none" stroke="rgba(148,163,184,0.16)" stroke-width="9"/>
          <circle cx="50" cy="50" r="${r}" fill="none" stroke="url(#${gradId})" stroke-width="9"
            stroke-linecap="round" stroke-dasharray="${circ.toFixed(1)}" stroke-dashoffset="${offset.toFixed(1)}"
            transform="rotate(-90 50 50)"/>
        </svg>`;
    };

    if (libEl) {
      const compPct = items.length > 0 ? (s.totalCompleted / items.length) * 100 : 0;
      libEl.innerHTML = `
        <div class="bento-ring-left">
          <span class="bento-ring-kicker">Library completion</span>
          <span class="bento-ring-pct">${fmtNum(compPct, 0)}%</span>
          <span class="bento-ring-sub">${compPct >= 60 ? "Great progress!" : "Keep watching!"}</span>
          <div class="bento-ring-stats">
            <div>Completed<strong>${fmtNum(s.totalCompleted)}</strong></div>
            <div>Tracked<strong>${fmtNum(items.length)}</strong></div>
          </div>
        </div>
        ${buildRingSvg(compPct, "libRingGrad", "#38bdf8", "#a855f7")}
      `;
    }

    if (epEl) {
      const epPct = s.totalEps > 0 ? (s.watchedEps / s.totalEps) * 100 : 0;
      epEl.innerHTML = `
        <div class="bento-ring-left">
          <span class="bento-ring-kicker">Episodes progress</span>
          <span class="bento-ring-pct">${fmtNum(epPct, 0)}%</span>
          <span class="bento-ring-sub">${fmtHours(s.remainingMin)} left</span>
          <div class="bento-ring-stats">
            <div>Watched<strong>${fmtNum(s.watchedEps)}</strong></div>
            <div>Total<strong>${fmtNum(s.totalEps)}</strong></div>
          </div>
        </div>
        ${buildRingSvg(epPct, "epRingGrad", "#f59e0b", "#fb7185")}
      `;
    }

    if (chartEl) {
      if (!rows.length) {
        chartEl.innerHTML = `<p class="panel-meta">No decade data yet.</p>`;
      } else {
        const rows = Array.from(buckets.entries()).sort((a, b) => a[0].localeCompare(b[0]));
        const maxMin = Math.max(1, ...rows.map((r) => r[1]));
        const peakIdx = rows.reduce((best, cur, i) => (cur[1] > rows[best][1] ? i : best), 0);
        chartEl.innerHTML = rows.map(([label, mins], idx) => {
          const hPct = Math.max(6, (mins / maxMin) * 100);
          const isPeak = idx === peakIdx;
          const decKey = label === "Unk" ? "unknown" : label;
          return `
            <button class="bento-vbar-btn${isPeak ? " is-peak" : ""}" type="button" data-filter-decade="${escapeHtml(decKey)}" title="Filter Library: ${escapeHtml(label)} (${fmtHours(mins)})">
              <div class="bento-vbar-track">
                ${isPeak ? `<span class="bento-vbar-tip">${fmtHours(mins)}</span>` : ""}
                <div class="bento-vbar-pill" style="height:${hPct.toFixed(1)}%"></div>
              </div>
              <span class="bento-vbar-label">${escapeHtml(label)}</span>
            </button>
          `;
        }).join("");
      }
    }
  }

  function renderDashboard() {
    const s = getStats();
    renderBentoOverview(s);
    const totalHours = s.watchedMin / 60;
    const totalDays = totalHours / 24;
    const totalMonths = totalDays / 30;
    const totalYears = totalMonths / 12;

    $("statTotalHours").textContent = fmtNum(totalHours, 1);
    $("statTotalEquiv").textContent =
      `${fmtNum(totalDays, 1)} days · ${fmtNum(totalMonths, 2)} months · ${fmtNum(totalYears, 2)} years continuous`;

    // Audit banner
    const banner = $("auditBanner");
    if (s.missingDuration > 0) {
      banner.hidden = false;
      $("auditCount").textContent = s.missingDuration;
      const missingNames = items
        .filter((i) => computeMetrics(i).min === null)
        .map((i) => i.title)
        .slice(0, 6)
        .join(", ");
      $("auditDetail").textContent = `Titles missing runtime: ${missingNames}.`;
    } else {
      banner.hidden = true;
    }

    // Hero breakdown
    const safeTotal = s.watchedMin || 1;
    const pctAnime = (s.byCat.anime.watchedMin / safeTotal) * 100;
    const pctTv = (s.byCat.tv.watchedMin / safeTotal) * 100;
    const pctMovie = (s.byCat.movie.watchedMin / safeTotal) * 100;
    const pctDoc = (s.byCat.doc.watchedMin / safeTotal) * 100;

    $("heroBreakdown").innerHTML = `
      <div class="stack-bar" role="img" aria-label="Watch time breakdown by category">
        <div class="stack-seg anime" style="width:${pctAnime.toFixed(2)}%" title="Anime: ${fmtNum(pctAnime, 1)}%"></div>
        <div class="stack-seg tv" style="width:${pctTv.toFixed(2)}%" title="TV Series: ${fmtNum(pctTv, 1)}%"></div>
        <div class="stack-seg doc" style="width:${pctDoc.toFixed(2)}%" title="Documentaries: ${fmtNum(pctDoc, 1)}%"></div>
        <div class="stack-seg movie" style="width:${pctMovie.toFixed(2)}%" title="Movies: ${fmtNum(pctMovie, 1)}%"></div>
      </div>
      <div class="legend-grid">
        <button class="legend-card clickable" type="button" data-filter-category="anime">
          <div class="legend-top"><span class="dot anime"></span>Anime</div>
          <strong class="legend-val">${fmtHours(s.byCat.anime.watchedMin)}</strong>
          <span class="legend-pct">${fmtNum(pctAnime, 1)}% · ${s.byCat.anime.count} titles</span>
        </button>
        <button class="legend-card clickable" type="button" data-filter-category="tv">
          <div class="legend-top"><span class="dot tv"></span>TV Series</div>
          <strong class="legend-val">${fmtHours(s.byCat.tv.watchedMin)}</strong>
          <span class="legend-pct">${fmtNum(pctTv, 1)}% · ${s.byCat.tv.count} titles</span>
        </button>
        <button class="legend-card clickable" type="button" data-filter-category="doc">
          <div class="legend-top"><span class="dot doc"></span>Docs</div>
          <strong class="legend-val">${fmtHours(s.byCat.doc.watchedMin)}</strong>
          <span class="legend-pct">${fmtNum(pctDoc, 1)}% · ${s.byCat.doc.count} titles</span>
        </button>
        <button class="legend-card clickable" type="button" data-filter-category="movie">
          <div class="legend-top"><span class="dot movie"></span>Movies</div>
          <strong class="legend-val">${fmtHours(s.byCat.movie.watchedMin)}</strong>
          <span class="legend-pct">${fmtNum(pctMovie, 1)}% · ${s.byCat.movie.count} titles</span>
        </button>
      </div>
    `;

    // KPIs
    $("kpiTotalTitles").textContent = fmtNum(s.totalTitles);
    $("kpiSplitTitles").textContent = `${s.byCat.tv.count} TV · ${s.byCat.anime.count} Anime · ${s.byCat.doc.count} Docs · ${s.byCat.movie.count} Movies`;
    $("kpiCompletedTitles").textContent = fmtNum(s.totalCompleted);
    $("kpiCompletedPct").textContent = `${fmtNum((s.totalCompleted / Math.max(1, s.totalTitles)) * 100, 1)}% of library`;
    $("kpiWatchedEps").textContent = fmtNum(s.watchedEps);
    $("kpiTotalEps").textContent = `of ${fmtNum(s.totalEps)} tracked`;
    $("kpiRemainingHours").textContent = fmtHours(s.remainingMin);
    $("kpiRemainingDays").textContent = `${fmtNum(s.remainingMin / 60 / 24, 1)} days left`;

    // Category bars
    const cats = [
      { key: "anime", label: "Anime", data: s.byCat.anime },
      { key: "tv", label: "TV Series", data: s.byCat.tv },
      { key: "doc", label: "Documentaries", data: s.byCat.doc },
      { key: "movie", label: "Movies", data: s.byCat.movie }
    ];
    $("categoryBars").innerHTML = cats.map(({ key, label, data }) => {
      const epPct = data.totalEps > 0 ? (data.watchedEps / data.totalEps) * 100 : 0;
      return `
        <button class="cat-row-btn" type="button" data-filter-category="${key}">
          <div class="cat-row-head">
            <span class="cat-row-title"><span class="dot ${key}"></span>${label}</span>
            <span class="cat-row-stats">${fmtNum(data.watchedEps)} / ${fmtNum(data.totalEps)} eps · ${fmtNum(epPct, 1)}% · ${fmtHours(data.remainingMin)} left</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill ${key}" style="width:${epPct.toFixed(1)}%"></div>
          </div>
        </button>
      `;
    }).join("");

    // Top 8 titles by hours watched
    const top = [...items]
      .map((item) => ({ item, m: computeMetrics(item) }))
      .sort((a, b) => b.m.watchedMin - a.m.watchedMin)
      .slice(0, 8);
    const maxMin = top[0]?.m.watchedMin || 1;

    $("topTitlesList").innerHTML = top.map(({ item, m }) => {
      const w = (m.watchedMin / maxMin) * 100;
      const poster = item.posterUrl || episodeGuideCache.get(item.id)?.posterUrl || "";
      const initials = item.title.split(/\s+/).slice(0, 2).map((p) => p[0] || "").join("").toUpperCase();
      const airPill = item.airStatus && AIR_LABELS[item.airStatus]
        ? `<span class="air-pill air-${escapeHtml(item.airStatus)}" style="margin-left:0">${escapeHtml(AIR_LABELS[item.airStatus])}</span>`
        : "";
      const years = item.airYears ? `<span class="top-years">${escapeHtml(item.airYears)}</span>` : "";
      return `
        <button class="top-item" type="button" data-open-id="${escapeHtml(item.id)}">
          ${poster
            ? `<img class="top-thumb" src="${escapeHtml(poster)}" alt="" loading="lazy">`
            : `<div class="top-thumb-fallback">${escapeHtml(initials)}</div>`}
          <div class="top-body">
            <div class="top-title-row">
              <span class="top-name">${escapeHtml(item.title)}</span>
              <span class="top-air-meta">${airPill}${years}</span>
            </div>
            <div class="top-meta-bar">
              <div class="top-mini-track">
                <div class="top-mini-fill" style="width:${w.toFixed(1)}%; background: var(--${item.category})"></div>
              </div>
              <span class="title-sub">${fmtNum(m.watched)} eps</span>
            </div>
          </div>
          <div class="top-hours">
            ${fmtHours(m.watchedMin)}
            <small>${fmtNum(m.pct, 0)}%</small>
          </div>
        </button>
      `;
    }).join("");

    // Mini franchises
    const getFranchiseArt = (f) => {
      const sorted = [...f.items].sort((a, b) => computeMetrics(b).watchedMin - computeMetrics(a).watchedMin);
      for (const it of sorted) {
        const art = it.posterUrl || episodeGuideCache.get(it.id)?.posterUrl || "";
        if (art) return art;
      }
      return "";
    };
    const franchises = getFranchises().slice(0, 6);
    $("franchiseMiniGrid").innerHTML = franchises.map((f) => {
      const pct = f.total > 0 ? (f.completed / f.total) * 100 : 0;
      const art = getFranchiseArt(f);
      const artStyle = art ? ` style="--card-art: url('${escapeHtml(art.replace(/'/g, "%27"))}')"` : "";
      return `
        <button class="franchise-card${art ? " has-art" : ""}" type="button" data-filter-franchise="${escapeHtml(f.name)}"${artStyle}>
          <div class="franchise-head">
            <span class="franchise-name">${escapeHtml(f.name)}</span>
          </div>
          <div class="franchise-sub">${f.completed}/${f.total} completed · ${fmtHours(f.watchedMin)}</div>
          <div class="progress-track" style="margin-top:10px">
            <div class="progress-fill ok" style="width:${pct.toFixed(1)}%"></div>
          </div>
        </button>
      `;
    }).join("");

    // Recently updated activity
    const recentEl = $("recentActivityList");
    if (recentEl) {
      const recent = [...items]
        .filter((i) => i.updatedAt)
        .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")))
        .slice(0, 6);
      recentEl.innerHTML = recent.length
        ? recent.map((it) => {
            const m = computeMetrics(it);
            const art = it.posterUrl || episodeGuideCache.get(it.id)?.posterUrl || "";
            const prog = it.category === "movie"
              ? (m.watched >= m.total && m.total > 0 ? "Watched" : "Pending")
              : `${fmtNum(m.watched)}/${fmtNum(m.total)} eps`;
            return `
              <button class="recent-row" type="button" data-open-id="${escapeHtml(it.id)}">
                <div class="recent-left">
                  ${art ? `<img class="recent-thumb" src="${escapeHtml(art)}" alt="">` : ""}
                  <span class="recent-title">${escapeHtml(it.title)}</span>
                </div>
                <span class="recent-meta">${escapeHtml(prog)}</span>
              </button>
            `;
          }).join("")
        : `<p class="panel-meta">No recent updates yet.</p>`;
    }

    // Watch time by decade
    const decadeEl = $("decadeBars");
    if (decadeEl) {
      const buckets = new Map();
      items.forEach((it) => {
        const m = computeMetrics(it);
        if (m.watchedMin <= 0) return;
        const yrMatch = String(it.airYears || "").match(/(19\d{2}|20\d{2})/);
        const label = yrMatch ? `${Math.floor(Number(yrMatch[1]) / 10) * 10}s` : "Unknown";
        buckets.set(label, (buckets.get(label) || 0) + m.watchedMin);
      });
      const rows = Array.from(buckets.entries()).sort((a, b) => a[0].localeCompare(b[0]));
      const maxMin = Math.max(1, ...rows.map((r) => r[1]));
      decadeEl.innerHTML = rows.length
        ? rows.map(([dec, mins]) => `
            <button class="decade-row-btn" type="button" data-filter-decade="${escapeHtml(dec === "Unknown" ? "unknown" : dec)}">
              <div class="decade-head"><span>${escapeHtml(dec)}</span><strong>${fmtHours(mins)}</strong></div>
              <div class="progress-track"><div class="progress-fill anime" style="width:${((mins / maxMin) * 100).toFixed(1)}%"></div></div>
            </button>
          `).join("")
        : `<p class="panel-meta">Sync titles to populate release-decade stats.</p>`;
    }
  }

  // Catalog
  const FRANCHISE_DETECT_RULES = [
    { re: /\bdragon\s*ball\b/i, name: "Dragon Ball" },
    { re: /\bpok[eé]mon\b|\bpocket\s*monsters?\b/i, name: "Pokémon" },
    { re: /\bnaruto\b|\bboruto\b/i, name: "Naruto" },
    { re: /\bdigimon\b|\bdigital\s*monster\b/i, name: "Digimon" },
    { re: /\bsaint\s*seiya\b|\bcaballeros\s+del\s+zodiaco\b/i, name: "Saint Seiya" },
    { re: /\bone\s*piece\b/i, name: "One Piece" },
    { re: /\bfairy\s*tail\b/i, name: "Fairy Tail" },
    { re: /\bslayers\b/i, name: "Slayers" },
    { re: /\binu\s*yasha\b|\byashahime\b/i, name: "Inuyasha" },
    { re: /\bcaptain\s*tsubasa\b|\bsuper\s*campeones\b/i, name: "Captain Tsubasa" },
    { re: /\bchicago\s*(fire|p\.?d\.?|med|justice)\b/i, name: "One Chicago" },
    { re: /\bgundam\b/i, name: "Gundam" },
    { re: /\bcastlevania\b/i, name: "Castlevania" },
    { re: /\bdemon\s*slayer\b|\bkimetsu\s*no\s*yaiba\b/i, name: "Demon Slayer" },
    { re: /\battack\s*on\s*titan\b|\bshingeki\s*no\s*kyojin\b|\bataque\s+a\s+los\s+titanes\b/i, name: "Attack on Titan" },
    { re: /\bmy\s*hero\s*academia\b|\bboku\s*no\s*hero\b/i, name: "My Hero Academia" },
    { re: /\bthe\s*walking\s*dead\b|\bfear\s+the\s+walking\s+dead\b/i, name: "The Walking Dead" },
    { re: /\bstranger\s*things\b/i, name: "Stranger Things" },
    { re: /\bstar\s*wars\b|\bmandalorian\b|\bobi-wan\b|\bandor\b|\bahsoka\b|\bboba\s*fett\b/i, name: "Star Wars" },
    { re: /\bjames\s*bond\b|\b007\b|\bno\s+time\s+to\s+die\b|\bspectre\b|\bskyfall\b|\bcasino\s+royale\b/i, name: "James Bond" },
    { re: /\bmission:\s*impossible\b/i, name: "Mission: Impossible" },
    { re: /\bjohn\s*wick\b/i, name: "John Wick" },
    { re: /\btransformers\b/i, name: "Transformers" },
    { re: /\bharry\s*potter\b|\bfantastic\s*beasts\b/i, name: "Harry Potter" },
    { re: /\bjurassic\s*(park|world)\b/i, name: "Jurassic" },
    { re: /\bfast\s*&\s*furious\b|\bfast\s+and\s+furious\b|\br[aá]pidos\s+y\s+furiosos\b/i, name: "Fast & Furious" },
    { re: /\bmarvel\b|\bavengers\b|\biron\s*man\b|\bcaptain\s*america\b|\bcapit[aá]n\s*am[eé]rica\b|\bthor\b|\bspider-?man\b|\bhombre\s*ara[ñn]a\b|\bx-?men\b|\bdeadpool\b|\bloki\b|\bwandavision\b|\bhawkeye\b|\bmoon\s*knight\b|\bdaredevil\b|\bjessica\s*jones\b|\bluke\s*cage\b|\biron\s*fist\b|\bthe\s*punisher\b|\bdefenders\b|\bs\.h\.i\.e\.l\.d\./i, name: "Marvel" },
    { re: /\bbatman\b|\bsuperman\b|\bwonder\s*woman\b|\baquaman\b|\bjustice\s*league\b|\bthe\s*flash\b|\barrow\b|\bsupergirl\b|\blegends\s+of\s+tomorrow\b|\bpeacemaker\b|\bgotham\b|\bsmallville\b|\bblack\s*lightning\b|\bbatwoman\b/i, name: "DC" }
  ];

  function detectFranchiseForTitle(title) {
    const raw = String(title || "").trim();
    if (!raw) return "";
    for (const rule of FRANCHISE_DETECT_RULES) {
      if (rule.re.test(raw)) return rule.name;
    }
    // Fallback: match existing user franchises (length >= 4) at word boundary
    const existingFrans = Array.from(new Set(items.map((i) => (i.franchise || "").trim()).filter((n) => n.length >= 4)))
      .sort((a, b) => b.length - a.length);
    const low = raw.toLowerCase();
    for (const fran of existingFrans) {
      const escaped = fran.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp(`(^|\\s|:|-)${escaped}(\\s|:|-|$)`, "i").test(low)) {
        return fran;
      }
    }
    return "";
  }

  function autoAssignMissingFranchises() {
    let changed = 0;
    const now = new Date().toISOString();
    items.forEach((it) => {
      if ((it.franchise || "").trim()) return;
      const detected = detectFranchiseForTitle(it.title);
      if (detected) {
        it.franchise = detected;
        it.updatedAt = now;
        changed += 1;
      }
    });
    return changed;
  }

  function populateFranchiseFilters() {
    const names = Array.from(new Set(items.map((i) => (i.franchise || "").trim()).filter(Boolean)))
      .sort((a, b) => a.localeCompare(b, "en"));

    const sel = $("filterFranchise");
    const prev = sel.value || "all";
    sel.innerHTML = `<option value="all">All franchises</option>` +
      names.map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join("");
    if (names.includes(prev) || prev === "all") sel.value = prev;

    const dl = $("franchiseSuggestions");
    dl.innerHTML = names.map((n) => `<option value="${escapeHtml(n)}"></option>`).join("");

    const optsHtml = `<option value="">None</option>` +
      names.map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join("") +
      `<option value="__new__">+ New franchise…</option>`;

    const batchSel = $("batchDefaultFranchise");
    if (batchSel) {
      const bPrev = batchSel.value || "";
      batchSel.innerHTML = optsHtml;
      if (bPrev === "__new__" || names.includes(bPrev)) batchSel.value = bPrev;
    }

    const fixSel = $("fixMatchFranchise");
    if (fixSel) {
      const fPrev = fixSel.value || "";
      fixSel.innerHTML = optsHtml;
      if (fPrev === "__new__" || names.includes(fPrev)) fixSel.value = fPrev;
    }
  }

  function populateNetworkFilters() {
    const sel = $("filterNetwork");
    if (!sel) return;
    const prev = sel.value || "all";
    const names = Array.from(new Set(items.map((i) => (i.network || "").trim()).filter(Boolean)))
      .sort((a, b) => a.localeCompare(b, "en"));
    sel.innerHTML = `<option value="all">All networks</option>` +
      names.map((n) => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join("");
    if (names.includes(prev)) sel.value = prev;
  }

  function saveLibraryPrefs() {
    try {
      localStorage.setItem(LIBRARY_PREFS_KEY, JSON.stringify({
        layout: catalogLayout,
        sort: $("sortSelect")?.value || "hours-desc",
        category: $("filterCategory")?.value || "all",
        status: $("filterStatus")?.value || "all",
        airStatus: $("filterAirStatus")?.value || "all",
        minRating: $("filterRating")?.value || "0",
        network: $("filterNetwork")?.value || "all",
        decade: $("filterDecade")?.value || "all"
      }));
    } catch (_) {}
  }

  function restoreLibraryPrefs() {
    try {
      const raw = localStorage.getItem(LIBRARY_PREFS_KEY);
      if (!raw) return;
      const p = JSON.parse(raw);
      if (p.layout === "table" || p.layout === "grid") {
        catalogLayout = p.layout;
        document.querySelectorAll(".toggle-btn[data-layout]").forEach((b) => {
          b.classList.toggle("active", b.dataset.layout === catalogLayout);
        });
      }
      if (p.sort && $("sortSelect")) $("sortSelect").value = p.sort;
      if (p.category && $("filterCategory")) $("filterCategory").value = p.category;
      if (p.status && $("filterStatus")) $("filterStatus").value = p.status;
      if (p.airStatus && $("filterAirStatus")) $("filterAirStatus").value = p.airStatus;
      if (p.minRating && $("filterRating")) $("filterRating").value = String(p.minRating);
      if (p.network && $("filterNetwork")) $("filterNetwork").value = p.network;
      if (p.decade && $("filterDecade")) $("filterDecade").value = p.decade;
    } catch (_) {}
  }

  function getFilteredItems() {
    const q = ($("searchInput").value || "").trim().toLowerCase();
    const cat = $("filterCategory").value;
    const status = $("filterStatus").value;
    const franchise = $("filterFranchise").value;
    const airStatus = $("filterAirStatus")?.value || "all";
    const minRating = Number($("filterRating")?.value || 0);
    const network = $("filterNetwork")?.value || "all";
    const decade = $("filterDecade")?.value || "all";
    const sort = $("sortSelect").value;

    let list = items.filter((item) => {
      if (cat !== "all" && item.category !== cat) return false;
      if (franchise !== "all" && (item.franchise || "") !== franchise) return false;
      if (airStatus !== "all" && (item.airStatus || "") !== airStatus) return false;
      if (minRating > 0 && (Number(item.rating) || 0) < minRating) return false;
      if (network !== "all" && (item.network || "") !== network) return false;
      if (decade !== "all") {
        const ym = String(item.airYears || "").match(/(19\d{2}|20\d{2})/);
        const itemDec = ym ? `${Math.floor(Number(ym[1]) / 10) * 10}s` : "unknown";
        if (itemDec !== decade) return false;
      }
      const m = computeMetrics(item);
      if (status === "missing-duration") {
        if (m.min !== null) return false;
      } else if (status !== "all" && item.status !== status) {
        return false;
      }
      if (q) {
        const hay = `${item.title} ${item.originalTitle || ""} ${item.franchise || ""} ${item.notes || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      const ma = computeMetrics(a);
      const mb = computeMetrics(b);
      switch (sort) {
        case "hours-desc": return mb.watchedMin - ma.watchedMin || mb.watched - ma.watched;
        case "progress-desc": return mb.pct - ma.pct || a.title.localeCompare(b.title, "es");
        case "remaining-desc": return mb.remainingMin - ma.remainingMin || mb.remaining - ma.remaining;
        case "remaining-asc":
          if (ma.remaining === 0 && mb.remaining > 0) return 1;
          if (mb.remaining === 0 && ma.remaining > 0) return -1;
          return ma.remaining - mb.remaining;
        case "year-desc": {
          const getYear = (it) => {
            const m = String(it.airYears || "").match(/(19\d{2}|20\d{2})/);
            return m ? Number(m[1]) : null;
          };
          const ya = getYear(a);
          const yb = getYear(b);
          if (ya === null && yb === null) return a.title.localeCompare(b.title, "en");
          if (ya === null) return 1;
          if (yb === null) return -1;
          return yb - ya || a.title.localeCompare(b.title, "en");
        }
        case "year-asc": {
          const getYear = (it) => {
            const m = String(it.airYears || "").match(/(19\d{2}|20\d{2})/);
            return m ? Number(m[1]) : null;
          };
          const ya = getYear(a);
          const yb = getYear(b);
          if (ya === null && yb === null) return a.title.localeCompare(b.title, "en");
          if (ya === null) return 1;
          if (yb === null) return -1;
          return ya - yb || a.title.localeCompare(b.title, "en");
        }
        case "updated-desc":
          return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
        case "title-asc":
        default:
          return a.title.localeCompare(b.title, "es");
      }
    });

    return list;
  }

  function renderCatalog() {
    populateFranchiseFilters();
    populateNetworkFilters();
    const list = getFilteredItems();

    const hasActiveFilters =
      Boolean($("searchInput").value.trim()) ||
      $("filterCategory").value !== "all" ||
      $("filterStatus").value !== "all" ||
      $("filterFranchise").value !== "all" ||
      ($("filterAirStatus")?.value || "all") !== "all" ||
      Number($("filterRating")?.value || 0) > 0 ||
      ($("filterNetwork")?.value || "all") !== "all" ||
      ($("filterDecade")?.value || "all") !== "all";
    const clearBarBtn = $("btnClearFiltersBar");
    if (clearBarBtn) clearBarBtn.hidden = !hasActiveFilters;
    saveLibraryPrefs();

    const sumWatchedMin = list.reduce((acc, i) => acc + computeMetrics(i).watchedMin, 0);
    const sumRemMin = list.reduce((acc, i) => acc + computeMetrics(i).remainingMin, 0);
    $("catalogSummaryLine").textContent =
      `Showing ${fmtNum(list.length)} titles · ${fmtHours(sumWatchedMin)} watched · ${fmtHours(sumRemMin)} left`;

    const isEmpty = list.length === 0;
    $("catalogEmpty").hidden = !isEmpty;
    $("catalogTableWrap").hidden = isEmpty || catalogLayout !== "table";
    $("catalogGridWrap").hidden = isEmpty || catalogLayout !== "grid";

    if (isEmpty) return;

    if (catalogLayout === "table") {
      $("catalogTableBody").innerHTML = list.map((item) => {
        const m = computeMetrics(item);
        const subParts = [];
        if (item.franchise) subParts.push(item.franchise);
        if (item.seasons > 0) subParts.push(`${item.seasons} ${item.seasons === 1 ? "season" : "seasons"}`);
        if (item.airYears) subParts.push(item.airYears);
        const airBadge = item.airStatus && AIR_LABELS[item.airStatus]
          ? `<span class="air-pill air-${escapeHtml(item.airStatus)}">${escapeHtml(AIR_LABELS[item.airStatus])}</span>`
          : "";
        return `
          <tr>
            <td>
              <div class="title-cell">
                <div>
                  <button class="title-link" type="button" data-open-id="${escapeHtml(item.id)}">${escapeHtml(item.title)}</button>${airBadge}
                </div>
                ${subParts.length ? `<span class="title-sub">${escapeHtml(subParts.join(" · "))}</span>` : ""}
              </div>
            </td>
            <td><span class="badge ${item.category}">${CAT_LABELS[item.category] || item.category}</span></td>
            <td>
              <span class="badge status-${item.status}">${STATUS_LABELS[item.status] || item.status}</span>
              ${m.min === null ? `<span class="badge missing" title="Missing runtime per episode">No min</span>` : ""}
            </td>
            <td class="progress-cell">
              <div class="progress-meta">
                <span>${fmtNum(m.watched)}/${fmtNum(m.total)}</span>
                <span>${fmtNum(m.pct, 0)}%</span>
              </div>
              <div class="progress-track">
                <div class="progress-fill ${m.remaining === 0 && m.total > 0 ? "ok" : item.category}" style="width:${m.pct.toFixed(1)}%"></div>
              </div>
            </td>
            <td class="num">${m.min === null ? "—" : `${fmtNum(m.min)} m`}</td>
            <td class="num">${fmtHours(m.watchedMin)}</td>
            <td class="num">${m.remaining === 0 ? "—" : fmtHours(m.remainingMin)}</td>
            <td class="actions-col">
              <div class="stepper">
                <button class="step-btn" type="button" data-step-id="${escapeHtml(item.id)}" data-delta="-1" ${m.watched <= 0 ? "disabled" : ""} aria-label="Remove 1 episode">−</button>
                <button class="step-btn" type="button" data-step-id="${escapeHtml(item.id)}" data-delta="1" ${m.watched >= m.total ? "disabled" : ""} aria-label="Add 1 episode">+</button>
              </div>
            </td>
          </tr>
        `;
      }).join("");
    } else {
      $("catalogGridWrap").innerHTML = list.map((item) => renderQueueCard(item)).join("");
    }
  }

  // Queue view
  function renderQueueCard(item) {
    const m = computeMetrics(item);
    const isDone = m.remaining === 0 && m.total > 0;
    const isMovie = item.category === "movie";
    const art = item.posterUrl || episodeGuideCache.get(item.id)?.posterUrl || "";
    const artStyle = art ? ` style="--card-art: url('${escapeHtml(art.replace(/'/g, "%27"))}')"` : "";
    const topRight = isDone
      ? `<span class="badge status-completed">Completed</span>`
      : `<span class="title-sub">${fmtNum(m.remaining)} ${m.remaining === 1 ? "ep" : "eps"} left · ${m.min === null ? "no runtime" : fmtHours(m.remainingMin)}</span>`;
    return `
      <article class="queue-card${art ? " has-art" : ""}"${artStyle}>
        <div class="media-card-top">
          <span class="badge ${item.category}">${CAT_LABELS[item.category] || item.category}</span>
          ${topRight}
        </div>
        <button class="media-card-title" type="button" data-open-id="${escapeHtml(item.id)}">${escapeHtml(item.title)}</button>
        <div>
          <div class="progress-meta">
            <span>${fmtNum(m.watched)} / ${fmtNum(m.total)} watched</span>
            <span>${fmtNum(m.pct, 1)}%</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill ${isDone ? "ok" : item.category}" style="width:${m.pct.toFixed(1)}%"></div>
          </div>
        </div>
        <div class="media-card-foot">
          <button class="btn btn-sm btn-ghost" type="button" data-open-id="${escapeHtml(item.id)}">${isMovie ? "Details" : "Episodes"}</button>
        </div>
      </article>
    `;
  }

  function renderQueue() {
    renderSpotlightAndContinue();
    const incomplete = items
      .map((item) => ({ item, m: computeMetrics(item) }))
      .filter(({ m }) => m.remaining > 0);

    const almost = incomplete
      .filter(({ m }) => m.watched > 0 && m.pct >= 75)
      .sort((a, b) => b.m.pct - a.m.pct);

    const active = incomplete
      .filter(({ m }) => m.watched > 0 && m.pct < 75)
      .sort((a, b) => b.m.pct - a.m.pct);

    const pending = incomplete
      .filter(({ m }) => m.watched === 0)
      .sort((a, b) => a.m.total - b.m.total);

    $("queueAlmostMeta").textContent = `${almost.length} titles`;
    $("queueActiveMeta").textContent = `${active.length} titles`;
    $("queuePendingMeta").textContent = `${pending.length} titles`;

    $("queueAlmostList").innerHTML = almost.length
      ? almost.map(({ item }) => renderQueueCard(item)).join("")
      : `<p class="panel-meta">No titles above 75% waiting to finish.</p>`;
    $("queueActiveList").innerHTML = active.length
      ? active.map(({ item }) => renderQueueCard(item)).join("")
      : `<p class="panel-meta">No titles currently in mid-progress.</p>`;
    $("queuePendingList").innerHTML = pending.length
      ? pending.map(({ item }) => renderQueueCard(item)).join("")
      : `<p class="panel-meta">No pending titles waiting to start.</p>`;
  }

  // Franchises view
  function renderFranchises() {
    const franchises = getFranchises();
    $("franchiseFullGrid").innerHTML = franchises.map((f) => {
      const pct = f.total > 0 ? (f.completed / f.total) * 100 : 0;
      const sortedForArt = [...f.items].sort((a, b) => computeMetrics(b).watchedMin - computeMetrics(a).watchedMin);
      let art = "";
      for (const it of sortedForArt) {
        art = it.posterUrl || episodeGuideCache.get(it.id)?.posterUrl || "";
        if (art) break;
      }
      const artStyle = art ? ` style="--card-art: url('${escapeHtml(art.replace(/'/g, "%27"))}')"` : "";
      const previewTags = f.items.slice(0, 5).map((i) =>
        `<button class="chip clickable" type="button" data-open-id="${escapeHtml(i.id)}">${escapeHtml(i.title)}</button>`
      ).join("");
      const more = f.items.length > 5
        ? `<button class="chip clickable" type="button" data-filter-franchise="${escapeHtml(f.name)}">+${f.items.length - 5} more</button>`
        : "";
      return `
        <article class="franchise-full-card clickable${art ? " has-art" : ""}" data-filter-franchise="${escapeHtml(f.name)}" role="button" tabindex="0"${artStyle}>
          <div class="franchise-head">
            <h2 class="franchise-name">${escapeHtml(f.name)}</h2>
            <span class="franchise-hours">${fmtHours(f.watchedMin)}</span>
          </div>
          <div class="franchise-sub">${f.completed} of ${f.total} completed (${fmtNum(pct, 0)}%) · ${fmtHours(f.remainingMin)} left</div>
          <div class="progress-track">
            <div class="progress-fill ok" style="width:${pct.toFixed(1)}%"></div>
          </div>
          <div class="franchise-tags">${previewTags}${more}</div>
        </article>
      `;
    }).join("");
  }

  // Quick +1 / -1 episode update
  function stepEpisode(id, delta) {
    const item = items.find((i) => i.id === id);
    if (!item) return;
    const total = Math.max(0, Number(item.totalEpisodes) || 0);
    const next = Math.min(total, Math.max(0, (Number(item.watchedEpisodes) || 0) + delta));
    if (next === item.watchedEpisodes) return;
    item.watchedEpisodes = next;
    item.status = inferStatus(item);
    item.updatedAt = new Date().toISOString();
    saveItems("Changes saved");
    syncItemToCloud(item);
    renderCurrentView();
    if (item.status === "completed") {
      showToast(`Completed "${item.title}".`);
    } else {
      showToast(`${item.title}: ${next}/${total} episodes.`);
    }
  }

  // Drawer Editor
  function openDrawer(id = null) {
    editingId = id;
    populateFranchiseFilters();
    const isNew = !id;
    const item = isNew
      ? {
          id: "",
          title: "",
          category: "tv",
          status: "watching",
          totalEpisodes: 10,
          watchedEpisodes: 0,
          minutesPerEpisode: 43,
          seasons: 1,
          seasonEpisodes: [],
          franchise: "",
          rating: 0,
          backupHdd: false,
          lastEpisode: "",
          notes: ""
        }
      : items.find((i) => i.id === id);

    if (!item) return;

    $("drawerTitle").textContent = isNew ? "Add title" : "Edit title";
    $("drawerSubtitle").textContent = item.originalTitle ? `Original Excel title: ${item.originalTitle}` : "";
    $("fieldId").value = item.id || "";
    $("fieldTitle").value = item.title || "";
    $("fieldCategory").value = item.category || "tv";
    $("fieldStatus").value = item.status || "watching";
    $("fieldAirStatus").value = item.airStatus || "";
    $("fieldAirYears").value = item.airYears || "";
    $("fieldTotal").value = item.totalEpisodes ?? 1;
    $("fieldWatched").value = item.watchedEpisodes ?? 0;
    $("fieldMinutes").value = item.minutesPerEpisode ?? "";
    $("fieldSeasons").value = item.seasons ?? 0;
    $("fieldFranchise").value = item.franchise || "";
    $("fieldSeasonEpisodes").value = Array.isArray(item.seasonEpisodes) ? item.seasonEpisodes.join(", ") : "";
    $("fieldRating").value = item.rating || 0;
    $("fieldBackupHdd").checked = Boolean(item.backupHdd);
    $("fieldLastEpisode").value = item.lastEpisode || "";
    $("fieldNotes").value = item.notes || "";
    $("btnDeleteTitle").hidden = isNew;

    // Reset lookup panel
    $("lookupQuery").value = item.title ? getCleanSearchQuery(item) : "";
    $("lookupSource").value = "auto";
    $("lookupStatus").hidden = true;
    $("lookupStatus").classList.remove("error");
    $("lookupResults").hidden = true;
    $("lookupResults").innerHTML = "";
    lastLookupResults = [];
    pendingExternal = item.externalSource && item.externalId
      ? { externalSource: item.externalSource, externalId: item.externalId, lastSyncedAt: item.lastSyncedAt || null }
      : null;

    updateDrawerCategoryUI();
    updateDrawerCalc();

    $("drawerBackdrop").hidden = false;
    $("editorDrawer").hidden = false;
    $("fieldTitle").focus();
  }

  function closeDrawer() {
    $("drawerBackdrop").hidden = true;
    $("editorDrawer").hidden = true;
    editingId = null;
  }

  function updateDrawerCategoryUI() {
    const cat = $("fieldCategory").value;
    const isMovie = cat === "movie";
    const lockApiFields = Boolean(editingId) && !isMovie;

    $("seasonEpisodesGroup").hidden = isMovie;
    $("lookupBox").hidden = isMovie;
    $("apiLockNote").hidden = !lockApiFields;
    $("btnSyncTotalFromSeasons").hidden = lockApiFields;

    // Lock official API-managed fields when editing existing TV/Anime titles
    [
      "fieldTitle",
      "fieldCategory",
      "fieldAirStatus",
      "fieldAirYears",
      "fieldTotal",
      "fieldMinutes",
      "fieldSeasons",
      "fieldSeasonEpisodes"
    ].forEach((fieldId) => {
      const el = $(fieldId);
      if (el) el.disabled = lockApiFields;
    });

    if (isMovie && !editingId) {
      $("fieldTotal").value = 1;
      $("fieldMinutes").value = 120;
      $("fieldSeasons").value = 0;
    }
  }

  // === ONLINE LOOKUP: TVMaze (TV) & Jikan / MyAnimeList (Anime) ===
  function mapTvMazeStatus(status) {
    const s = String(status || "").toLowerCase();
    if (s === "ended") return "ended";
    if (s === "running") return "airing";
    if (s === "in development") return "upcoming";
    return "tbd";
  }

  function mapAniListStatus(status) {
    const s = String(status || "").toUpperCase();
    if (s === "FINISHED") return "ended";
    if (s === "RELEASING") return "airing";
    if (s === "NOT_YET_RELEASED") return "upcoming";
    return "tbd";
  }

  function formatAirYears(startYear, endYear, airStatus) {
    if (!startYear && !endYear) return "";
    if (startYear && endYear) {
      return startYear === endYear ? String(startYear) : `${startYear}–${endYear}`;
    }
    if (startYear && airStatus === "airing") return `${startYear}–present`;
    return String(startYear || endYear);
  }

  function setLookupStatus(msg, isError = false) {
    const el = $("lookupStatus");
    el.textContent = msg;
    el.hidden = !msg;
    el.classList.toggle("error", isError);
  }

  async function runOnlineLookup() {
    const query = ($("lookupQuery").value || $("fieldTitle").value || "").trim();
    if (!query) {
      setLookupStatus("Enter a title to search.", true);
      return;
    }

    const chosen = $("lookupSource").value;
    const cat = $("fieldCategory").value;
    const source = chosen === "auto" ? (cat === "anime" ? "anilist" : "tvmaze") : chosen;

    const btn = $("btnRunLookup");
    btn.disabled = true;
    btn.textContent = "Searching...";
    $("lookupResults").hidden = true;
    setLookupStatus(`Searching ${source === "anilist" ? "AniList" : "TVMaze"}...`);

    try {
      let results = [];
      if (source === "tvmaze") {
        const res = await fetch(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(query)}`);
        if (!res.ok) throw new Error(`TVMaze HTTP ${res.status}`);
        const data = await res.json();
        results = data.slice(0, 6).map(({ show }) => {
          const airStatus = mapTvMazeStatus(show.status);
          const startYear = show.premiered ? show.premiered.slice(0, 4) : "";
          const endYear = show.ended ? show.ended.slice(0, 4) : "";
          return {
            source: "tvmaze",
            externalId: show.id,
            title: show.name,
            thumb: show.image?.medium || "",
            airStatus,
            airYears: formatAirYears(startYear, endYear, airStatus),
            episodes: null,
            minutes: show.averageRuntime || show.runtime || null
          };
        });
      } else {
        const gql = `query ($search: String) {
          Page(page: 1, perPage: 6) {
            media(search: $search, type: ANIME, sort: POPULARITY_DESC) {
              id
              title { romaji english }
              status
              episodes
              nextAiringEpisode { episode }
              duration
              startDate { year }
              endDate { year }
              coverImage { medium }
            }
          }
        }`;
        const res = await fetch("https://graphql.anilist.co", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Accept": "application/json" },
          body: JSON.stringify({ query: gql, variables: { search: query } })
        });
        if (!res.ok) throw new Error(`AniList HTTP ${res.status}`);
        const json = await res.json();
        if (json.errors?.length) throw new Error(json.errors[0].message);
        const list = json.data?.Page?.media || [];
        results = list.map((a) => {
          const airStatus = mapAniListStatus(a.status);
          const startYear = a.startDate?.year || "";
          const endYear = a.endDate?.year || "";
          const airedEpisodes = getAniListAiredCount(a);
          return {
            source: "anilist",
            externalId: a.id,
            title: a.title?.english || a.title?.romaji || "Untitled",
            thumb: a.coverImage?.medium || "",
            airStatus,
            airYears: formatAirYears(startYear, endYear, airStatus),
            episodes: airedEpisodes,
            minutes: a.duration || null
          };
        });
      }

      lastLookupResults = results;
      if (!results.length) {
        setLookupStatus("No results found. Try the original English title.");
        return;
      }

      setLookupStatus(`Select the matching result (${results.length}):`);
      const box = $("lookupResults");
      box.hidden = false;
      box.innerHTML = results.map((r, idx) => {
        const meta = [];
        if (r.airYears) meta.push(escapeHtml(r.airYears));
        if (r.episodes) meta.push(`${r.episodes} eps`);
        if (r.minutes) meta.push(`${r.minutes} min`);
        const airLabel = AIR_LABELS[r.airStatus] || "Unknown";
        return `
          <button class="lookup-result" type="button" data-lookup-idx="${idx}">
            ${r.thumb
              ? `<img class="lookup-thumb" src="${escapeHtml(r.thumb)}" alt="" loading="lazy">`
              : `<div class="lookup-thumb-placeholder">No img</div>`}
            <div class="lookup-res-body">
              <div class="lookup-res-title">${escapeHtml(r.title)}</div>
              <div class="lookup-res-meta">
                <span class="air-pill air-${escapeHtml(r.airStatus)}" style="margin-left:0">${escapeHtml(airLabel)}</span>
                <span>${meta.join(" · ") || "View details"}</span>
              </div>
            </div>
            <span class="lookup-apply-tag">Apply</span>
          </button>
        `;
      }).join("");
    } catch (err) {
      setLookupStatus(`Error querying ${source === "anilist" ? "AniList" : "TVMaze"}: ${err?.message || "network error"}.`, true);
    } finally {
      btn.disabled = false;
      btn.textContent = "Search";
    }
  }

  function getAniListAiredCount(media) {
    if (!media) return null;
    if (media.status === "RELEASING" && media.nextAiringEpisode?.episode > 1) {
      return media.nextAiringEpisode.episode - 1;
    }
    return media.episodes || null;
  }

  function computeTvMazeAiredBreakdown(eps) {
    const nowMs = Date.now();
    const seasonCounts = new Map();
    let upcoming = 0;

    (eps || []).forEach((ep) => {
      if (!(ep.season >= 1 && ep.number != null)) return;
      const airTime = ep.airstamp
        ? Date.parse(ep.airstamp)
        : (ep.airdate ? Date.parse(`${ep.airdate}T23:59:59Z`) : NaN);
      const isAired = Number.isNaN(airTime) ? true : airTime <= nowMs;
      if (isAired) {
        seasonCounts.set(ep.season, (seasonCounts.get(ep.season) || 0) + 1);
      } else {
        upcoming += 1;
      }
    });

    const sortedSeasons = Array.from(seasonCounts.entries()).sort((a, b) => a[0] - b[0]);
    const seasonEpisodes = sortedSeasons.map(([, count]) => count);
    const total = seasonEpisodes.reduce((a, b) => a + b, 0);
    return { seasonEpisodes, seasons: seasonEpisodes.length, total, upcoming };
  }

  function persistLookupToCurrentItem() {
    if (!editingId) return false;
    const item = items.find((i) => i.id === editingId);
    if (!item) return false;

    const total = Math.max(1, parseInt($("fieldTotal").value, 10) || item.totalEpisodes || 1);
    const watched = Math.min(total, Math.max(0, parseInt($("fieldWatched").value, 10) || 0));
    const minRaw = $("fieldMinutes").value.trim();
    const min = minRaw === "" ? item.minutesPerEpisode : Math.max(1, parseInt(minRaw, 10));
    const seasonEpisodes = $("fieldSeasonEpisodes").value
      .split(",")
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => Number.isFinite(n) && n > 0);

    item.totalEpisodes = total;
    item.watchedEpisodes = watched;
    item.minutesPerEpisode = min;
    item.airStatus = $("fieldAirStatus").value || "";
    item.airYears = $("fieldAirYears").value.trim();
    if (seasonEpisodes.length > 0) {
      item.seasonEpisodes = seasonEpisodes;
      item.seasons = seasonEpisodes.length;
    } else if (parseInt($("fieldSeasons").value, 10) > 0) {
      item.seasons = parseInt($("fieldSeasons").value, 10);
    }
    if (watched < total && item.status === "completed") {
      item.status = "watching";
      $("fieldStatus").value = "watching";
    } else if (watched >= total) {
      item.status = "completed";
      $("fieldStatus").value = "completed";
    }
    if (pendingExternal) {
      item.externalSource = pendingExternal.externalSource;
      item.externalId = pendingExternal.externalId;
      item.lastSyncedAt = pendingExternal.lastSyncedAt;
    }
    item.updatedAt = new Date().toISOString();
    saveItems("Changes saved");
    syncItemToCloud(item);
    renderCurrentView();
    return true;
  }

  function markAppliedLookupCard(idx) {
    document.querySelectorAll(".lookup-result").forEach((el) => {
      const isSelected = Number(el.dataset.lookupIdx) === idx;
      el.classList.toggle("applied", isSelected);
      const tag = el.querySelector(".lookup-apply-tag");
      if (tag) tag.textContent = isSelected ? "Applied" : "Apply";
    });
  }

  async function applyLookupResult(idx) {
    const r = lastLookupResults[idx];
    if (!r) return;

    $("fieldAirStatus").value = r.airStatus || "";
    $("fieldAirYears").value = r.airYears || "";
    pendingExternal = {
      externalSource: r.source,
      externalId: r.externalId,
      lastSyncedAt: new Date().toISOString()
    };

    if (r.source === "tvmaze") {
      setLookupStatus(`Loading aired episodes for "${r.title}"...`);
      try {
        const res = await fetch(`https://api.tvmaze.com/shows/${r.externalId}?embed=episodes`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const detail = await res.json();
        const breakdown = computeTvMazeAiredBreakdown(detail._embedded?.episodes || []);
        const min = detail.averageRuntime || detail.runtime || r.minutes;

        if (breakdown.seasonEpisodes.length > 0) {
          $("fieldSeasonEpisodes").value = breakdown.seasonEpisodes.join(", ");
          $("fieldSeasons").value = breakdown.seasons;
        }
        if (breakdown.total > 0) $("fieldTotal").value = breakdown.total;
        if (min) $("fieldMinutes").value = min;

        const startYear = detail.premiered ? detail.premiered.slice(0, 4) : "";
        const endYear = detail.ended ? detail.ended.slice(0, 4) : "";
        const airStatus = mapTvMazeStatus(detail.status);
        $("fieldAirStatus").value = airStatus;
        $("fieldAirYears").value = formatAirYears(startYear, endYear, airStatus);

        updateDrawerCalc();
        const saved = persistLookupToCurrentItem();
        markAppliedLookupCard(idx);
        const extra = breakdown.upcoming > 0 ? ` (${breakdown.upcoming} upcoming excluded)` : "";
        setLookupStatus(`${saved ? "Saved" : "Applied"}: ${breakdown.total} aired across ${breakdown.seasons} seasons${extra} · ${AIR_LABELS[airStatus]}.`);
        showToast(`${saved ? "Updated" : "Loaded"} from TVMaze: ${breakdown.total} aired eps.`);
      } catch (err) {
        setLookupStatus(`Error loading episodes from TVMaze: ${err?.message || "unknown"}.`, true);
      }
    } else {
      if (r.episodes) $("fieldTotal").value = r.episodes;
      if (r.minutes) $("fieldMinutes").value = r.minutes;
      updateDrawerCalc();
      const saved = persistLookupToCurrentItem();
      markAppliedLookupCard(idx);
      setLookupStatus(`${saved ? "Saved" : "Applied"} from AniList: ${r.episodes || "?"} aired eps · ${AIR_LABELS[r.airStatus]}.`);
      showToast(`${saved ? "Updated" : "Loaded"} from AniList: ${r.episodes || "?"} aired eps.`);
    }
  }


  function computeOfficialAvgRuntime(rawEps, fallbackAvg, fallbackRuntime, category = "tv") {
    const valid = (rawEps || [])
      .map((ep) => toNetRuntime(ep.runtime, category))
      .filter((n) => Number.isFinite(n) && n > 0);
    if (valid.length > 0) {
      const sum = valid.reduce((a, b) => a + b, 0);
      return Math.round(sum / valid.length);
    }
    const avg = Number(fallbackAvg || fallbackRuntime);
    return Number.isFinite(avg) && avg > 0 ? toNetRuntime(avg, category) : null;
  }

  const TVMAZE_SEASON_SCOPES = {
    "an-super-campeones": { tvMazeId: 4223, seasons: [1, 2, 3, 4, 5], airYears: "1983–1986" },
    "an-captain-tsubasa-j": { tvMazeId: 4223, seasons: [6], airYears: "1994–1995" },
    "an-captain-tsubasa-2002": { tvMazeId: 4223, seasons: [7, 8], airYears: "2001–2002" }
  };

  function getTvMazeSeasonScope(item) {
    if (item && Array.isArray(item.seasonScope) && item.seasonScope.length > 0) {
      return { tvMazeId: Number(item.tvMazeId || item.externalId) || null, seasons: item.seasonScope, airYears: item.airYears || "" };
    }
    return (item && TVMAZE_SEASON_SCOPES[item.id]) || null;
  }

  // One-time cleanup: remove Gundam (gd-*) and extra Digimon (dm-*) titles added after commit dc47bb5
  function cleanupPostDc47bb5Titles({ deleteFromCloud = false } = {}) {
    const flagKey = "followseries_cleanup_post_dc47bb5_v1";
    const removedIds = [];
    const before = items.length;
    items = items.filter((it) => {
      const id = String(it?.id || "");
      if (/^(gd|dm)-/.test(id)) {
        removedIds.push(id);
        episodeGuideCache.delete(id);
        return false;
      }
      return true;
    });
    if (deleteFromCloud) {
      try { localStorage.setItem(flagKey, "true"); } catch (_) {}
      if (AUTO_CLOUD_SYNC_ENABLED && removedIds.length > 0 && window.FollowSeriesCloud && window.FollowSeriesCloud.isConnected()) {
        removedIds.forEach((rid) => window.FollowSeriesCloud.deleteItem(rid).catch(() => {}));
      }
    }
    if (before !== items.length) {
      console.log("Removed post-dc47bb5 titles:", removedIds.length);
    }
    return removedIds;
  }

  function ensureCaptainTsubasaSplit() {
    const flagKey = "followseries_tsubasa_split_v1";
    try {
      if (localStorage.getItem(flagKey) === "true") return [];
      localStorage.setItem(flagKey, "true");
    } catch (_) {
      return [];
    }
    const existingIds = new Set(items.map((i) => i.id));
    const seedById = new Map((window.FOLLOW_SERIES_SEED || []).map((s) => [s.id, s]));
    const now = new Date().toISOString();
    const added = [];
    ["an-captain-tsubasa-j", "an-captain-tsubasa-2002"].forEach((newId) => {
      if (existingIds.has(newId)) return;
      const seed = seedById.get(newId);
      if (!seed) return;
      const copy = { ...seed, updatedAt: now };
      items.push(copy);
      added.push(copy);
    });
    return added;
  }

  function getPokemonSeasonNumber() {
    return null;
  }

  async function fetchItemUpdate(item) {
    if (!item.externalSource || !item.externalId) return null;

    if (item.externalSource === "tvmaze") {
      const res = await fetch(`https://api.tvmaze.com/shows/${item.externalId}?embed=episodes`);
      if (!res.ok) throw new Error(`TVMaze HTTP ${res.status}`);
      const detail = await res.json();
      const allRawEps = detail._embedded?.episodes || [];
      const pkSeason = getPokemonSeasonNumber(item);
      const scope = getTvMazeSeasonScope(item);
      const rawEps = scope
        ? allRawEps.filter((ep) => scope.seasons.includes(ep.season))
        : (pkSeason ? allRawEps.filter((ep) => ep.season === pkSeason) : allRawEps);
      const breakdown = computeTvMazeAiredBreakdown(rawEps);
      const airStatus = scope ? "ended" : mapTvMazeStatus(detail.status);
      const startYear = pkSeason && rawEps[0]?.airdate
        ? rawEps[0].airdate.slice(0, 4)
        : (detail.premiered ? detail.premiered.slice(0, 4) : "");
      const endYear = pkSeason && rawEps[rawEps.length - 1]?.airdate
        ? rawEps[rawEps.length - 1].airdate.slice(0, 4)
        : (detail.ended ? detail.ended.slice(0, 4) : "");
      const officialRuntime = computeOfficialAvgRuntime(rawEps, detail.averageRuntime, detail.runtime, item.category);
      const posterUrl = detail.image?.medium || detail.image?.original || item.posterUrl || "";
      const network = detail.network?.name || detail.webChannel?.name || item.network || "";
      const genres = Array.isArray(detail.genres) && detail.genres.length ? detail.genres : (item.genres || []);
      const officialRating = detail.rating?.average ?? item.officialRating ?? null;
      return {
        totalEpisodes: breakdown.total > 0 ? breakdown.total : item.totalEpisodes,
        seasons: scope ? scope.seasons.length : (pkSeason ? 1 : (breakdown.seasons > 0 ? breakdown.seasons : item.seasons)),
        seasonEpisodes: breakdown.seasonEpisodes.length > 0 ? breakdown.seasonEpisodes : item.seasonEpisodes,
        minutesPerEpisode: officialRuntime || item.minutesPerEpisode || null,
        runtimeSource: officialRuntime ? "tvmaze" : (item.runtimeSource || "manual"),
        posterUrl,
        network,
        genres,
        officialRating,
        airStatus,
        airYears: scope?.airYears || formatAirYears(startYear, endYear, airStatus)
      };
    }

    if (item.externalSource === "anilist") {
      const gql = `query ($id: Int) {
        Media(id: $id, type: ANIME) {
          id
          status
          episodes
          nextAiringEpisode { episode }
          duration
          startDate { year }
          endDate { year }
          coverImage { medium large }
        }
      }`;
      const res = await fetch("https://graphql.anilist.co", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify({ query: gql, variables: { id: Number(item.externalId) } })
      });
      if (!res.ok) throw new Error(`AniList HTTP ${res.status}`);
      const json = await res.json();
      const media = json.data?.Media;
      if (!media) return null;
      const airStatus = mapAniListStatus(media.status);
      const aired = getAniListAiredCount(media);
      const startYear = media.startDate?.year || "";
      const endYear = media.endDate?.year || "";
      const officialRuntime = media.duration > 0 ? Math.round(media.duration) : null;
      const posterUrl = media.coverImage?.medium || media.coverImage?.large || item.posterUrl || "";
      return {
        totalEpisodes: aired || item.totalEpisodes,
        minutesPerEpisode: officialRuntime || item.minutesPerEpisode || null,
        runtimeSource: officialRuntime ? "anilist" : (item.runtimeSource || "manual"),
        posterUrl,
        airStatus,
        airYears: formatAirYears(startYear, endYear, airStatus)
      };
    }

    return null;
  }

  async function syncAllMetadataLibrary() {
    if (isSyncingBatch) return;
    const candidates = items.filter((i) => {
      if (i.category === "movie") return !i.posterUrl || i.officialRating == null;
      return !i.airStatus || !i.posterUrl || (i.runtimeSource !== "tvmaze" && i.runtimeSource !== "anilist");
    });
    if (!candidates.length) {
      showToast("All titles already have official status, runtime & posters.");
      return;
    }

    isSyncingBatch = true;
    cancelBatchSyncRequested = false;
    const btn = $("btnSyncAllMetadata");
    if (btn) { btn.disabled = true; btn.textContent = `Syncing (0/${candidates.length})...`; }

    let updated = 0;
    let failed = 0;
    const changedItems = [];

    for (let i = 0; i < candidates.length; i++) {
      if (cancelBatchSyncRequested) break;
      const item = candidates[i];
      if (btn) btn.textContent = `Syncing (${i + 1}/${candidates.length})...`;
      updateSyncDock({
        label: "Syncing metadata & posters",
        current: i,
        total: candidates.length,
        detail: `Checking ${item.title}...`,
        state: "active"
      });
      try {
        if (item.category === "movie") {
          const ok = await fetchMovieMetadataPatch(item);
          if (ok) {
            changedItems.push(item);
            updated += 1;
          } else {
            failed += 1;
          }
        } else {
          if (!item.externalSource || !item.externalId) {
            const showId = await resolveTvMazeIdForItem(item);
            if (showId) {
              item.tvMazeId = showId;
              item.externalSource = "tvmaze";
              item.externalId = showId;
            }
          }
          if (item.externalSource && item.externalId) {
            const patch = await fetchItemUpdate(item);
            if (patch) {
              Object.assign(item, patch, {
                lastSyncedAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
              });
              changedItems.push(item);
              updated += 1;
            }
          } else {
            failed += 1;
          }
        }
      } catch (_) {
        failed += 1;
      }
      if (i % 5 === 0) {
        saveItems("Syncing library...");
        renderCurrentView();
      }
      await new Promise((res) => setTimeout(res, 150));
    }

    isSyncingBatch = false;
    if (btn) { btn.disabled = false; btn.textContent = "Sync status & runtime"; }
    saveItems("Saved locally (IndexedDB)");

    // Persist all API updates to Firebase Firestore only when auto cloud sync is enabled
    if (AUTO_CLOUD_SYNC_ENABLED && changedItems.length > 0 && window.FollowSeriesCloud && window.FollowSeriesCloud.isConnected()) {
      try {
        await window.FollowSeriesCloud.pushAllItems(changedItems);
      } catch (_) {}
    }

    updateSyncSummary();
    renderCurrentView();
    updateSyncDock({
      label: "Metadata & posters synced",
      current: candidates.length,
      total: candidates.length,
      detail: `${updated} updated & synced${failed ? ` · ${failed} skipped` : ""}`,
      state: "done",
      autoHideMs: 3200
    });
    showToast(`Synced ${updated} titles with official metadata & posters${failed ? ` (${failed} skipped)` : ""}.`);
  }

  async function fetchMovieMetadataPatch(item) {
    let imdbId = item.externalSource === "cinemeta" && item.externalId ? item.externalId : null;
    if (!imdbId) {
      const cleanQuery = String(item.title || "")
        .replace(/^(Pokémon the Movie:\s*|Pokémon:\s*)/i, "Pokemon ")
        .replace(/[^\w\s:!-]/g, " ")
        .replace(/\s{2,}/g, " ")
        .trim();
      const searchRes = await fetch(`https://v3-cinemeta.strem.io/catalog/movie/top/search=${encodeURIComponent(cleanQuery)}.json`);
      if (!searchRes.ok) return false;
      const searchJson = await searchRes.json();
      const metas = searchJson?.metas || [];
      if (!metas.length) return false;
      const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
      const target = norm(item.title);
      const exact = metas.find((m) => norm(m.name) === target || norm(m.name).includes(target));
      imdbId = (exact || metas[0]).id;
    }

    const detailRes = await fetch(`https://v3-cinemeta.strem.io/meta/movie/${encodeURIComponent(imdbId)}.json`);
    if (!detailRes.ok) return false;
    const detailJson = await detailRes.json();
    const meta = detailJson?.meta || {};

    item.externalSource = "cinemeta";
    item.externalId = imdbId;
    if (meta.poster) item.posterUrl = meta.poster;
    if (meta.description) item.summary = meta.description;
    if (meta.releaseInfo) item.airYears = String(meta.releaseInfo);
    if (Array.isArray(meta.genres) && meta.genres.length) item.genres = meta.genres;
    if (meta.imdbRating) {
      const r = parseFloat(meta.imdbRating);
      if (Number.isFinite(r)) item.officialRating = r;
    }
    const rt = String(meta.runtime || "").match(/(\d+)/);
    if (rt) {
      item.minutesPerEpisode = parseInt(rt[1], 10);
      item.runtimeSource = "cinemeta";
    }
    item.lastSyncedAt = new Date().toISOString();
    item.updatedAt = new Date().toISOString();
    return Boolean(item.posterUrl || item.officialRating != null);
  }

  let posterBackfillStarted = false;
  async function autoBackfillMissingPosters() {
    if (posterBackfillStarted || isSyncingBatch) return;
    const missing = items.filter((i) => !i.posterUrl);
    if (!missing.length) return;
    posterBackfillStarted = true;

    const batch = [];
    for (let i = 0; i < missing.length; i++) {
      if (isSyncingBatch) break;
      const item = missing[i];
      try {
        let updated = false;
        if (item.category === "movie") {
          updated = await fetchMovieMetadataPatch(item);
        } else {
          const showId = await resolveTvMazeIdForItem(item);
          if (showId) {
            item.tvMazeId = showId;
            if (!item.externalSource) {
              item.externalSource = "tvmaze";
              item.externalId = showId;
            }
            const patch = await fetchItemUpdate(item);
            if (patch) {
              Object.assign(item, patch, {
                lastSyncedAt: new Date().toISOString(),
                updatedAt: new Date().toISOString()
              });
              updated = Boolean(item.posterUrl);
            }
          }
        }
        if (updated) {
          batch.push(item);
          if (batch.length % 5 === 0) {
            saveItems("Posters updated");
            if (currentView === "catalog" || currentView === "queue" || currentView === "franchises" || currentView === "dashboard") {
              renderCurrentView();
            }
          }
        }
      } catch (_) {}
      await new Promise((res) => setTimeout(res, 220));
    }

    if (batch.length > 0) {
      saveItems("Saved locally (IndexedDB)");
      if (AUTO_CLOUD_SYNC_ENABLED && window.FollowSeriesCloud && window.FollowSeriesCloud.isConnected()) {
        window.FollowSeriesCloud.pushAllItems(batch).catch(() => {});
      }
      renderCurrentView();
    }
  }

  function updateSyncSummary() {
    const linked = items.filter((i) => i.externalSource && i.externalId);
    const airing = linked.filter((i) => i.airStatus === "airing" || i.airStatus === "tbd");
    const el = $("syncSummaryText");
    if (el) {
      el.textContent = `${linked.length} linked titles (${airing.length} airing or on hiatus). Future unaired episodes are automatically excluded.`;
    }
    const toggle = $("toggleAutoSync");
    if (toggle) toggle.checked = localStorage.getItem(AUTO_SYNC_KEY) !== "false";
    updateDbStats();
  }

  async function syncAllLinked({ onlyDue = false, silent = false } = {}) {
    if (isSyncingBatch) return;
    const now = Date.now();
    const candidates = items.filter((i) => {
      if (!i.externalSource || !i.externalId) return false;
      if (!onlyDue) return true;
      if (i.airStatus === "ended") return false;
      const last = i.lastSyncedAt ? Date.parse(i.lastSyncedAt) : 0;
      return !last || (now - last) >= SYNC_INTERVAL_MS;
    });

    if (!candidates.length) {
      if (!silent) showToast("No linked titles waiting to sync.");
      return;
    }

    isSyncingBatch = true;
    cancelBatchSyncRequested = false;
    const btns = [$("btnSyncQueue"), $("btnSyncAllLinked")].filter(Boolean);
    btns.forEach((b) => { b.disabled = true; b.textContent = `Syncing (0/${candidates.length})...`; });

    let changed = 0;
    let newEpsTotal = 0;
    let errors = 0;
    const changedItems = [];

    for (let i = 0; i < candidates.length; i++) {
      if (cancelBatchSyncRequested) break;
      const item = candidates[i];
      btns.forEach((b) => { b.textContent = `Syncing (${i + 1}/${candidates.length})...`; });
      updateSyncDock({
        label: "Syncing aired episodes",
        current: i,
        total: candidates.length,
        detail: `Checking ${item.title}...`,
        state: "active"
      });
      try {
        const update = await fetchItemUpdate(item);
        if (update) {
          const prevTotal = item.totalEpisodes || 0;
          const prevAir = item.airStatus || "";
          Object.assign(item, update, {
            lastSyncedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
          });
          if (update.totalEpisodes > prevTotal) {
            newEpsTotal += (update.totalEpisodes - prevTotal);
            if (item.watchedEpisodes < item.totalEpisodes && item.status === "completed") {
              item.status = "watching";
            }
            changedItems.push(item);
            changed += 1;
          } else if (update.airStatus !== prevAir) {
            changedItems.push(item);
            changed += 1;
          }
        }
      } catch (err) {
        errors += 1;
      }
      if (i < candidates.length - 1) {
        await new Promise((res) => setTimeout(res, 180));
      }
    }

    isSyncingBatch = false;
    btns.forEach((b) => {
      b.disabled = false;
      b.textContent = b.id === "btnSyncQueue" ? "Sync aired episodes" : "Sync aired episodes now";
    });

    saveItems("Episodes synced");
    if (AUTO_CLOUD_SYNC_ENABLED && changedItems.length > 0 && window.FollowSeriesCloud && window.FollowSeriesCloud.isConnected()) {
      try {
        await window.FollowSeriesCloud.pushAllItems(changedItems);
      } catch (_) {}
    }
    updateSyncSummary();
    renderCurrentView();
    updateSyncDock({
      label: "Episode sync complete",
      current: candidates.length,
      total: candidates.length,
      detail: changed > 0 ? `${changed} updated (+${newEpsTotal} new aired eps)` : `All ${candidates.length} titles up to date`,
      state: "done",
      autoHideMs: 3000
    });

    if (changed > 0 || !silent) {
      const msg = changed > 0
        ? `Updated ${changed} titles (+${newEpsTotal} new aired episodes).`
        : `All up to date (${candidates.length} checked${errors ? `, ${errors} failed` : ""}).`;
      showToast(msg);
    }
  }

  function updateDrawerCalc() {
    const total = Math.max(0, Number($("fieldTotal").value) || 0);
    const watched = Math.min(total, Math.max(0, Number($("fieldWatched").value) || 0));
    const minRaw = $("fieldMinutes").value;
    const min = minRaw === "" ? null : Math.max(0, Number(minRaw) || 0);
    const rem = Math.max(0, total - watched);
    const pct = total > 0 ? (watched / total) * 100 : 0;
    const seenMin = min !== null ? watched * min : 0;
    const remMin = min !== null ? rem * min : 0;

    $("drawerCalcPreview").innerHTML = `
      <span>Progress: <strong>${fmtNum(pct, 1)}%</strong> (${rem} left)</span>
      <span>Watched: <strong>${fmtHours(seenMin)}</strong></span>
      <span>Left: <strong>${min === null ? "no runtime" : fmtHours(remMin)}</strong></span>
    `;
  }

  function handleEditorSubmit(e) {
    e.preventDefault();
    const title = $("fieldTitle").value.trim();
    if (!title) return;

    const total = Math.max(1, parseInt($("fieldTotal").value, 10) || 1);
    const watched = Math.min(total, Math.max(0, parseInt($("fieldWatched").value, 10) || 0));
    const minRaw = $("fieldMinutes").value.trim();
    const minutesPerEpisode = minRaw === "" ? null : Math.max(1, parseInt(minRaw, 10));
    const seasonEpisodes = $("fieldSeasonEpisodes").value
      .split(",")
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => Number.isFinite(n) && n > 0);

    const payload = {
      title,
      category: $("fieldCategory").value,
      status: $("fieldStatus").value,
      airStatus: $("fieldAirStatus").value || "",
      airYears: $("fieldAirYears").value.trim(),
      totalEpisodes: total,
      watchedEpisodes: watched,
      minutesPerEpisode,
      seasons: Math.max(0, parseInt($("fieldSeasons").value, 10) || seasonEpisodes.length || 0),
      seasonEpisodes,
      franchise: $("fieldFranchise").value.trim(),
      rating: parseInt($("fieldRating").value, 10) || 0,
      backupHdd: $("fieldBackupHdd").checked,
      lastEpisode: $("fieldLastEpisode").value.trim(),
      notes: $("fieldNotes").value.trim(),
      updatedAt: new Date().toISOString()
    };

    if (pendingExternal) {
      payload.externalSource = pendingExternal.externalSource;
      payload.externalId = pendingExternal.externalId;
      payload.lastSyncedAt = pendingExternal.lastSyncedAt;
    }

    if (watched >= total) payload.status = "completed";

    if (editingId) {
      const idx = items.findIndex((i) => i.id === editingId);
      if (idx >= 0) {
        items[idx] = { ...items[idx], ...payload };
        syncItemToCloud(items[idx]);
        showToast(`Updated "${title}".`);
      }
    } else {
      const newId = `usr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const created = { id: newId, ...payload };
      items.unshift(created);
      syncItemToCloud(created);
      showToast(`Added "${title}".`);
    }

    saveItems("Changes saved");
    closeDrawer();
    renderCurrentView();
  }

  function handleDeleteTitle() {
    if (!editingId) return;
    const idx = items.findIndex((i) => i.id === editingId);
    if (idx === -1) return;
    const item = items[idx];
    const snapshot = JSON.parse(JSON.stringify(item));
    const removedId = item.id;
    items = items.filter((i) => i.id !== removedId);
    episodeGuideCache.delete(removedId);
    saveItems("Title deleted");
    deleteItemFromCloud(removedId);
    closeDrawer();
    renderCurrentView();
    showToast(`Deleted "${snapshot.title}".`, {
      onUndo: () => {
        unrecordDeletedId(snapshot.id);
        delete snapshot.deleted;
        delete snapshot.deletedAt;
        snapshot.updatedAt = new Date().toISOString();
        items.splice(Math.min(idx, items.length), 0, snapshot);
        saveItems("Title restored");
        syncItemToCloud(snapshot);
        renderCurrentView();
        showToast(`Restored "${snapshot.title}".`);
      }
    });
  }

  // Missing durations fix
  function applySuggestedDurations() {
    const suggestions = window.FOLLOW_SERIES_SUGGESTED_DURATIONS || {};
    let updated = 0;
    items.forEach((item) => {
      if ((item.minutesPerEpisode === null || item.minutesPerEpisode === "") && suggestions[item.id]) {
        item.minutesPerEpisode = suggestions[item.id];
        item.updatedAt = new Date().toISOString();
        updated += 1;
      }
    });
    if (updated === 0) {
      showToast("No suggested runtimes left to apply.");
      return;
    }
    saveItems("Runtimes updated");
    if (AUTO_CLOUD_SYNC_ENABLED && window.FollowSeriesCloud && window.FollowSeriesCloud.isConnected()) {
      window.FollowSeriesCloud.pushAllItems(items).catch(() => {});
    }
    renderCurrentView();
    showToast(`Filled ${updated} missing runtimes.`);
  }

  // Export & Import
  function downloadFile(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function exportJSON() {
    const stamp = new Date().toISOString().slice(0, 10);
    let guides = [];
    if (useIndexedDB && window.FollowSeriesDB) {
      try {
        guides = await window.FollowSeriesDB.getAllGuides();
      } catch (_) {}
    }
    const payload = {
      app: "Watchlog",
      version: 3,
      storage: useIndexedDB ? "IndexedDB" : "localStorage",
      exportedAt: new Date().toISOString(),
      count: items.length,
      guidesCount: guides.length,
      items,
      guides
    };
    downloadFile(JSON.stringify(payload, null, 2), `watchlog-backup-${stamp}.json`, "application/json");
    showToast(`JSON backup downloaded (${items.length} titles, ${guides.length} cached guides).`);
  }

  function exportCSV() {
    const stamp = new Date().toISOString().slice(0, 10);
    const headers = ["id", "title", "category", "status", "airing_status", "years_aired", "franchise", "seasons", "total_episodes", "watched", "remaining", "percent", "min_per_ep", "hours_watched", "hours_remaining", "hdd_backup", "rating", "last_episode", "notes"];
    const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = items.map((item) => {
      const m = computeMetrics(item);
      return [
        item.id, item.title, item.category, item.status, AIR_LABELS[item.airStatus] || "", item.airYears || "", item.franchise || "", item.seasons || 0,
        m.total, m.watched, m.remaining, m.pct.toFixed(2), m.min ?? "",
        (m.watchedMin / 60).toFixed(2), (m.remainingMin / 60).toFixed(2),
        item.backupHdd ? "Yes" : "No", item.rating || 0, item.lastEpisode || "", item.notes || ""
      ].map(q).join(",");
    });
    downloadFile("\uFEFF" + [headers.join(","), ...rows].join("\n"), `watchlog-${stamp}.csv`, "text/csv;charset=utf-8");
    showToast("CSV file downloaded.");
  }

  async function importJSON(mode) {
    const file = $("importFileInput").files?.[0];
    if (!file) {
      showToast("Select a JSON file first.");
      return;
    }
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const imported = Array.isArray(parsed) ? parsed : parsed.items;
      if (!Array.isArray(imported)) {
        throw new Error("Invalid format");
      }
      if (mode === "replace") {
        items = imported;
        if (useIndexedDB && window.FollowSeriesDB && Array.isArray(parsed.guides)) {
          await window.FollowSeriesDB.replaceAllGuides(parsed.guides);
          episodeGuideCache.clear();
          parsed.guides.forEach((g) => { if (g && g.id) episodeGuideCache.set(g.id, g); });
        }
        showToast(`Imported ${imported.length} titles (replaced).`);
      } else {
        const byTitle = new Map(items.map((i) => [i.title.toLowerCase(), i]));
        let added = 0;
        let updated = 0;
        imported.forEach((entry) => {
          const key = String(entry.title || "").toLowerCase();
          if (!key) return;
          if (byTitle.has(key)) {
            const target = byTitle.get(key);
            Object.assign(target, entry, { id: target.id });
            updated += 1;
          } else {
            items.push(entry);
            added += 1;
          }
        });
        showToast(`Merged: ${added} added, ${updated} updated.`);
      }
      saveItems("Import saved");
      if (AUTO_CLOUD_SYNC_ENABLED && window.FollowSeriesCloud && window.FollowSeriesCloud.isConnected()) {
        window.FollowSeriesCloud.pushAllItems(items).catch(() => {});
      }
      renderCurrentView();
      $("importFileInput").value = "";
    } catch (err) {
      showToast("Could not read JSON file. Check its format.");
    }
  }

  // Event Binding
  async function init() {
    await hydrateFromStorage();
    // Sidebar nav
    document.querySelectorAll(".nav-item").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.view));
    });

    // Global delegated clicks
    document.addEventListener("click", (e) => {
      const lookupBtn = e.target.closest("[data-lookup-idx]");
      if (lookupBtn) {
        applyLookupResult(Number(lookupBtn.dataset.lookupIdx));
        return;
      }
      const addResultBtn = e.target.closest("[data-add-idx]");
      if (addResultBtn) {
        addTitleFromSearch(Number(addResultBtn.dataset.addIdx), addResultBtn);
        return;
      }
      const openBtn = e.target.closest("[data-open-id]");
      if (openBtn) {
        openDetailPage(openBtn.dataset.openId);
        return;
      }
      const seasonBtn = e.target.closest("[data-season-num]");
      if (seasonBtn) {
        activeSeasonNum = Number(seasonBtn.dataset.seasonNum);
        renderDetailView();
        $("seasonEpisodesPanel").scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      const rateBtn = e.target.closest("[data-rate-value]");
      if (rateBtn && detailItemId) {
        setDetailRating(Number(rateBtn.dataset.rateValue));
        return;
      }
      const jumpBtn = e.target.closest("#btnJumpNextEp");
      if (jumpBtn && detailItemId) {
        jumpToNextEpisode();
        return;
      }
      const crossoverBtn = e.target.closest("[data-crossover-target]");
      if (crossoverBtn) {
        const targetId = crossoverBtn.dataset.crossoverTarget;
        const season = Number(crossoverBtn.dataset.crossoverSeason) || 1;
        const epNum = Number(crossoverBtn.dataset.crossoverEp) || 1;
        pendingJumpTarget = { itemId: targetId, season, ep: epNum };
        openDetailPage(targetId);
        return;
      }
      const movieToggleBtn = e.target.closest("#btnToggleMovieWatched");
      if (movieToggleBtn && detailItemId) {
        toggleMovieWatched();
        return;
      }
      const stepBtn = e.target.closest("[data-step-id]");
      if (stepBtn) {
        stepEpisode(stepBtn.dataset.stepId, Number(stepBtn.dataset.delta));
        return;
      }
      const gotoBtn = e.target.closest("[data-goto]");
      if (gotoBtn) {
        if (gotoBtn.dataset.sort) $("sortSelect").value = gotoBtn.dataset.sort;
        switchView(gotoBtn.dataset.goto);
        return;
      }
      const catBtn = e.target.closest("[data-filter-category]");
      if (catBtn) {
        $("searchInput").value = "";
        $("filterCategory").value = catBtn.dataset.filterCategory;
        $("filterStatus").value = "all";
        $("filterFranchise").value = "all";
        switchView("catalog");
        return;
      }
      const spotStep = e.target.closest("[data-spot-step]");
      if (spotStep) {
        spotlightIndex += Number(spotStep.dataset.spotStep);
        renderSpotlightAndContinue();
        return;
      }
      const spotDot = e.target.closest("[data-spot-idx]");
      if (spotDot) {
        spotlightIndex = Number(spotDot.dataset.spotIdx);
        renderSpotlightAndContinue();
        return;
      }
      const bentoAct = e.target.closest("[data-bento-action]");
      if (bentoAct) {
        const act = bentoAct.dataset.bentoAction;
        if (act === "add") openAddModal();
        else if (act === "search") openCmdPalette();
        else if (act === "sync") $("btnSidebarSyncDb")?.click();
        return;
      }
      const decBtn = e.target.closest("[data-filter-decade]");
      if (decBtn) {
        $("searchInput").value = "";
        $("filterCategory").value = "all";
        $("filterStatus").value = "all";
        $("filterFranchise").value = "all";
        if ($("filterAirStatus")) $("filterAirStatus").value = "all";
        if ($("filterRating")) $("filterRating").value = "0";
        if ($("filterNetwork")) $("filterNetwork").value = "all";
        if ($("filterDecade")) $("filterDecade").value = decBtn.dataset.filterDecade;
        switchView("catalog");
        return;
      }
      const franBtn = e.target.closest("[data-filter-franchise]");
      if (franBtn) {
        populateFranchiseFilters();
        $("searchInput").value = "";
        $("filterFranchise").value = franBtn.dataset.filterFranchise;
        $("filterCategory").value = "all";
        $("filterStatus").value = "all";
        switchView("catalog");
      }
    });

    // Add title buttons open the online discovery searcher (live search as you type)
    $("btnAddTitle").addEventListener("click", openAddModal);
    $("btnAddTitleMobile").addEventListener("click", openAddModal);
    $("btnCloseAddModal").addEventListener("click", closeAddModal);
    $("addModalBackdrop").addEventListener("click", closeAddModal);
    $("btnRunAddSearch").addEventListener("click", runAddSearch);
    $("addSearchFilter").addEventListener("change", () => {
      if (($("addSearchInput").value || "").trim().length >= 2) runAddSearch();
    });
    $("addSearchInput").addEventListener("input", () => {
      scheduleLiveAddSearch();
    });
    $("addSearchInput").addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        if (addSearchDebounceTimer) clearTimeout(addSearchDebounceTimer);
        runAddSearch();
      }
    });
    $("btnAddManualInstead").addEventListener("click", () => {
      closeAddModal();
      openDrawer(null);
    });
    const btnAddDone = $("btnAddModalDone");
    if (btnAddDone) btnAddDone.addEventListener("click", closeAddModal);
    const btnAddOpenLast = $("btnAddModalOpenLast");
    if (btnAddOpenLast) {
      btnAddOpenLast.addEventListener("click", () => {
        const lastId = addSearchSessionIds[addSearchSessionIds.length - 1];
        closeAddModal();
        if (lastId) openDetailPage(lastId);
      });
    }

    // Audit banner buttons
    $("btnFixMissingDurations").addEventListener("click", applySuggestedDurations);
    $("btnReviewMissing").addEventListener("click", () => {
      $("filterStatus").value = "missing-duration";
      $("filterCategory").value = "all";
      $("filterFranchise").value = "all";
      switchView("catalog");
    });

    // Quick export
    $("btnQuickExport").addEventListener("click", exportJSON);
    $("btnSaveFirebaseConfig").addEventListener("click", async () => {
      try {
        window.FollowSeriesCloud.saveConfig($("firebaseConfigInput").value);
        showToast("Firebase config saved. Connecting...");
        const ok = await window.FollowSeriesCloud.init({
          onStatus: updateCloudUI,
          onRemoteItems: handleRemoteCloudItems,
          onProgress: updateSyncDock
        });
        if (ok) updateCloudUI({ state: "signed-out", message: "Firebase ready · Sign in to sync" });
      } catch (err) {
        showToast(err?.message || "Invalid Firebase config JSON.");
      }
    });
    $("btnCloudSignIn").addEventListener("click", async () => {
      try {
        await window.FollowSeriesCloud.signInWithGoogle();
        showToast("Signed in with Google. Live sync active.");
      } catch (err) {
        showToast(`Sign-in failed: ${err?.message || "cancelled"}`);
      }
    });
    async function runManualDatabaseSync({ forceAll = false } = {}) {
      const LAST_SYNC_KEY = "watchlog_last_manual_sync_at";
      const lastIso = !forceAll ? (localStorage.getItem(LAST_SYNC_KEY) || "") : "";
      const lastMs = lastIso ? Date.parse(lastIso) || 0 : 0;
      const deletedMap = loadDeletedMap();
      const changedItems = lastMs > 0
        ? items.filter((it) => (Date.parse(it.updatedAt || "") || 0) >= lastMs)
        : items;
      const tombstones = Object.entries(deletedMap)
        .filter(([, deletedAt]) => !lastMs || (Date.parse(deletedAt || "") || 0) >= lastMs)
        .map(([id, deletedAt]) => ({
          id,
          deleted: true,
          deletedAt,
          updatedAt: deletedAt
        }));
      const payload = [...changedItems, ...tombstones];
      if (!payload.length) {
        return { titles: 0, deletions: 0, skippedAll: true };
      }
      await window.FollowSeriesCloud.pushAllItems(payload);
      try { localStorage.setItem(LAST_SYNC_KEY, new Date().toISOString()); } catch (_) {}
      return { titles: changedItems.length, deletions: tombstones.length, skippedAll: false };
    }

    $("btnCloudPushAll").addEventListener("click", async () => {
      try {
        const res = await runManualDatabaseSync();
        showToast(`Pushed ${res.titles} titles${res.deletions ? ` and ${res.deletions} deletions` : ""} to Firestore.`);
      } catch (err) {
        showToast(`Push failed: ${err?.message || "unknown error"}`);
      }
    });
    const btnSidebarSync = $("btnSidebarSyncDb");
    if (btnSidebarSync) {
      btnSidebarSync.addEventListener("click", async () => {
        if (!window.FollowSeriesCloud || !window.FollowSeriesCloud.isConnected()) {
          showToast("Sign in with Google first to sync with Firestore.");
          switchView("data");
          return;
        }
        const label = $("sidebarSyncLabel");
        btnSidebarSync.disabled = true;
        if (label) label.textContent = "Syncing...";
        try {
          const res = await runManualDatabaseSync();
          showToast(res.skippedAll
            ? "Already up to date with Firestore (0 pending changes)."
            : `Database synced (${res.titles} changed titles${res.deletions ? `, ${res.deletions} deletions` : ""}).`);
        } catch (err) {
          showToast(`Sync failed: ${err?.message || "unknown error"}`);
        } finally {
          btnSidebarSync.disabled = false;
          if (label) label.textContent = "Sync database";
        }
      });
    }
    $("btnCloudSignOut").addEventListener("click", async () => {
      authGateDismissed = false;
      await window.FollowSeriesCloud.signOut();
      showToast("Signed out. Switched to local mode.");
    });
    $("btnAuthGateGoogle").addEventListener("click", async () => {
      const errEl = $("authGateError");
      const btn = $("btnAuthGateGoogle");
      errEl.hidden = true;
      btn.disabled = true;
      btn.textContent = "Opening Google Sign-In...";
      try {
        await window.FollowSeriesCloud.signInWithGoogle();
        $("authGate").hidden = true;
        showToast("Signed in. Loading live database...");
      } catch (err) {
        errEl.textContent = err?.message || "Sign-in cancelled.";
        errEl.hidden = false;
      } finally {
        btn.disabled = false;
        btn.textContent = "Sign in with Google";
      }
    });
    $("btnAuthGateOffline").addEventListener("click", () => {
      authGateDismissed = true;
      $("authGate").hidden = true;
    });
    $("btnClearFirebaseConfig").addEventListener("click", async () => {
      if (!confirm("Disconnect Firebase from this browser? Your local data stays safe.")) return;
      await window.FollowSeriesCloud.signOut();
      window.FollowSeriesCloud.clearConfig();
      $("firebaseConfigInput").value = "";
      updateCloudUI({ state: "unconfigured", message: "Local only" });
      showToast("Firebase disconnected.");
    });

    $("btnExportJSON").addEventListener("click", exportJSON);
    $("btnExportCSV").addEventListener("click", exportCSV);
    $("btnClearGuideCache").addEventListener("click", async () => {
      if (!confirm("Clear all cached offline episode guides? Your watched progress will be kept.")) return;
      episodeGuideCache.clear();
      if (useIndexedDB && window.FollowSeriesDB) {
        try { await window.FollowSeriesDB.clearGuides(); } catch (_) {}
      }
      updateDbStats();
      showToast("Offline episode cache cleared.");
    });
    $("btnImportReplace").addEventListener("click", () => importJSON("replace"));
    $("btnImportMerge").addEventListener("click", () => importJSON("merge"));
    const batchFileInput = $("batchListFileInput");
    if (batchFileInput) {
      batchFileInput.addEventListener("change", previewBatchListImport);
      $("batchDefaultCategory").addEventListener("change", previewBatchListImport);
      $("batchDefaultFranchise").addEventListener("change", () => {
        const isNew = $("batchDefaultFranchise").value === "__new__";
        const newInp = $("batchNewFranchise");
        if (newInp) {
          newInp.hidden = !isNew;
          if (isNew) newInp.focus();
        }
        previewBatchListImport();
      });
      $("batchNewFranchise")?.addEventListener("input", previewBatchListImport);
      $("batchDefaultStatus").addEventListener("change", previewBatchListImport);
      $("btnRunBatchListImport").addEventListener("click", executeBatchListImport);
      $("btnClearBatchListImport").addEventListener("click", clearBatchListImport);
    }
    $("btnSyncQueue").addEventListener("click", () => syncAllLinked({ onlyDue: false, silent: false }));
    $("btnSyncAllLinked").addEventListener("click", () => syncAllLinked({ onlyDue: false, silent: false }));
    $("btnSyncAllMetadata").addEventListener("click", syncAllMetadataLibrary);
    $("btnBackFromDetail").addEventListener("click", () => {
      if (window.history.length > 1) {
        window.history.back();
      } else {
        switchView(previousView || "catalog", { restoreScroll: true });
      }
    });
    const btnEditDetail = $("btnEditFromDetail");
    if (btnEditDetail) {
      btnEditDetail.addEventListener("click", () => {
        if (detailItemId) openDrawer(detailItemId);
      });
    }
    const btnDeleteDetail = $("btnDeleteFromDetail");
    if (btnDeleteDetail) {
      btnDeleteDetail.addEventListener("click", () => {
        if (!detailItemId) return;
        const target = items.find((i) => i.id === detailItemId);
        if (!target) return;
        const snapshot = JSON.parse(JSON.stringify(target));
        const removedIdx = items.findIndex((i) => i.id === target.id);
        const removedId = target.id;
        items = items.filter((i) => i.id !== removedId);
        episodeGuideCache.delete(removedId);
        saveItems("Title deleted");
        deleteItemFromCloud(removedId);
        detailItemId = null;
        showToast(`Deleted "${target.title}".`, {
          onUndo: () => {
            unrecordDeletedId(snapshot.id);
            delete snapshot.deleted;
            delete snapshot.deletedAt;
            snapshot.updatedAt = new Date().toISOString();
            items.splice(Math.min(removedIdx, items.length), 0, snapshot);
            saveItems("Title restored");
            syncItemToCloud(snapshot);
            renderCurrentView();
            showToast(`Restored "${snapshot.title}".`);
          }
        });
        if (window.history.length > 1) {
          window.history.back();
        } else {
          switchView(previousView || "catalog", { restoreScroll: true });
        }
      });
    }
    $("btnSyncDetail").addEventListener("click", () => {
      if (detailItemId) loadEpisodeGuide(detailItemId, { force: true, trustSavedId: true });
    });
    $("btnMarkSeasonWatched").addEventListener("click", () => setSeasonWatchedState(true));
    $("btnUnmarkSeasonWatched").addEventListener("click", () => setSeasonWatchedState(false));
    document.addEventListener("change", (e) => {
      const toggle = e.target.closest("[data-ep-toggle-id]");
      if (toggle) {
        const rawId = toggle.dataset.epToggleId;
        const parsedId = /^\d+$/.test(rawId) ? Number(rawId) : rawId;
        toggleEpisodeWatched(parsedId, toggle.checked);
      }
    });
    window.addEventListener("hashchange", handleHashRoute);
    $("toggleAutoSync").addEventListener("change", (e) => {
      localStorage.setItem(AUTO_SYNC_KEY, e.target.checked ? "true" : "false");
      showToast(e.target.checked ? "Auto-sync enabled." : "Auto-sync disabled.");
    });

    // Filters
    restoreLibraryPrefs();
    ["searchInput", "filterCategory", "filterStatus", "filterFranchise", "filterAirStatus", "filterRating", "filterNetwork", "filterDecade", "sortSelect"].forEach((id) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener("input", renderCatalog);
      el.addEventListener("change", renderCatalog);
    });

    const btnCancelSync = $("btnCancelSync");
    if (btnCancelSync) {
      btnCancelSync.addEventListener("click", () => {
        cancelBatchSyncRequested = true;
        btnCancelSync.hidden = true;
        showToast("Stopping sync after current title...");
      });
    }

    const btnFixMatchDetail = $("btnFixMatchDetail");
    if (btnFixMatchDetail) btnFixMatchDetail.addEventListener("click", openFixMatchModal);
    $("btnCloseFixMatch").addEventListener("click", closeFixMatchModal);
    $("fixMatchBackdrop").addEventListener("click", closeFixMatchModal);
    $("btnRunFixMatch").addEventListener("click", runFixMatchSearch);
    $("fixMatchQuery").addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); runFixMatchSearch(); }
    });
    $("btnSaveSeasonScope").addEventListener("click", saveSeasonScopeFromModal);
    $("btnSaveFranchiseInModal").addEventListener("click", saveFranchiseFromModal);
    $("fixMatchFranchise").addEventListener("change", () => {
      const isNew = $("fixMatchFranchise").value === "__new__";
      const newInp = $("fixMatchNewFranchise");
      if (newInp) {
        newInp.hidden = !isNew;
        if (isNew) newInp.focus();
      }
    });
    $("fixMatchNewFranchise")?.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); saveFranchiseFromModal(); }
    });
    $("fixMatchResults").addEventListener("click", (e) => {
      const pick = e.target.closest("[data-fix-pick-idx]");
      if (pick) applyFixMatchResult(Number(pick.dataset.fixPickIdx));
    });

    const resetCatalogFilters = () => {
      $("searchInput").value = "";
      $("filterCategory").value = "all";
      $("filterStatus").value = "all";
      $("filterFranchise").value = "all";
      if ($("filterAirStatus")) $("filterAirStatus").value = "all";
      if ($("filterRating")) $("filterRating").value = "0";
      if ($("filterNetwork")) $("filterNetwork").value = "all";
      if ($("filterDecade")) $("filterDecade").value = "all";
      renderCatalog();
    };
    $("btnResetFilters").addEventListener("click", resetCatalogFilters);
    $("btnClearFiltersBar").addEventListener("click", resetCatalogFilters);

    // View toggle
    document.querySelectorAll(".toggle-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        catalogLayout = btn.dataset.layout;
        document.querySelectorAll(".toggle-btn").forEach((b) => b.classList.toggle("active", b === btn));
        renderCatalog();
      });
    });

    // Drawer events
    $("btnCloseDrawer").addEventListener("click", closeDrawer);
    $("btnCancelDrawer").addEventListener("click", closeDrawer);
    $("drawerBackdrop").addEventListener("click", closeDrawer);
    $("editorForm").addEventListener("submit", handleEditorSubmit);
    $("btnDeleteTitle").addEventListener("click", handleDeleteTitle);
    $("fieldCategory").addEventListener("change", updateDrawerCategoryUI);
    $("btnRunLookup").addEventListener("click", runOnlineLookup);
    $("lookupQuery").addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        runOnlineLookup();
      }
    });
    ["fieldTotal", "fieldWatched", "fieldMinutes"].forEach((id) => {
      $(id).addEventListener("input", updateDrawerCalc);
    });
    $("btnSyncTotalFromSeasons").addEventListener("click", () => {
      const nums = $("fieldSeasonEpisodes").value
        .split(",")
        .map((s) => parseInt(s.trim(), 10))
        .filter((n) => Number.isFinite(n) && n > 0);
      if (!nums.length) {
        showToast("Enter episode counts per season separated by commas.");
        return;
      }
      const sum = nums.reduce((a, b) => a + b, 0);
      $("fieldTotal").value = sum;
      $("fieldSeasons").value = nums.length;
      updateDrawerCalc();
      showToast(`Total updated to ${sum} episodes (${nums.length} seasons).`);
    });

    // Back to top button
    const btnBackToTop = $("btnBackToTop");
    if (btnBackToTop) {
      const updateBackToTop = () => {
        btnBackToTop.hidden = (window.scrollY || document.documentElement.scrollTop || 0) < 360;
      };
      window.addEventListener("scroll", updateBackToTop, { passive: true });
      btnBackToTop.addEventListener("click", () => {
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
      updateBackToTop();
    }

    // Command Palette (Ctrl+K)
    $("btnOpenCmdPalette").addEventListener("click", openCmdPalette);
    const btnMobileSearch = $("btnMobileSearch");
    if (btnMobileSearch) btnMobileSearch.addEventListener("click", openCmdPalette);
    const btnMobileSync = $("btnMobileSync");
    if (btnMobileSync) {
      btnMobileSync.addEventListener("click", () => $("btnSidebarSyncDb")?.click());
    }
    $("cmdPaletteBackdrop").addEventListener("click", closeCmdPalette);
    $("cmdPaletteInput").addEventListener("input", () => {
      cmdPaletteActiveIdx = 0;
      renderCmdPalette();
    });
    $("cmdPaletteInput").addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        if (cmdPaletteEntries.length > 0) {
          cmdPaletteActiveIdx = (cmdPaletteActiveIdx + 1) % cmdPaletteEntries.length;
          updateCmdPaletteActive();
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (cmdPaletteEntries.length > 0) {
          cmdPaletteActiveIdx = (cmdPaletteActiveIdx - 1 + cmdPaletteEntries.length) % cmdPaletteEntries.length;
          updateCmdPaletteActive();
        }
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (cmdPaletteEntries[cmdPaletteActiveIdx]) runCmdPaletteItem(cmdPaletteActiveIdx);
      }
    });
    $("cmdPaletteList").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-cmd-idx]");
      if (btn) runCmdPaletteItem(Number(btn.dataset.cmdIdx));
    });

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if ($("cmdPalette").hidden) openCmdPalette();
        else closeCmdPalette();
        return;
      }
      if (e.key === "Escape" && !$("cmdPalette").hidden) {
        closeCmdPalette();
      } else if (e.key === "Escape" && !$("addSearchModal").hidden) {
        closeAddModal();
      } else if (e.key === "Escape" && $("fixMatchModal") && !$("fixMatchModal").hidden) {
        closeFixMatchModal();
      } else if (e.key === "Escape" && !$("editorDrawer").hidden) {
        closeDrawer();
      } else if (e.key.toLowerCase() === "n" && currentView === "detail" && detailItemId && !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) {
        e.preventDefault();
        markNextEpisodeWatchedShortcut();
      } else if (e.key === "/" && document.activeElement.tagName !== "INPUT" && document.activeElement.tagName !== "TEXTAREA") {
        e.preventDefault();
        if (currentView !== "catalog") switchView("catalog");
        $("searchInput").focus();
      }
    });

    updateSyncSummary();
    if (!handleHashRoute() || currentView === "dashboard") {
      renderCurrentView();
    }
    // Keep Bento greeting clock updated in real time
    setInterval(() => {
      const clockEl = $("bentoLiveClock");
      if (clockEl) {
        clockEl.textContent = new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" });
      }
    }, 1000);
    initCloudSync();
    if (localStorage.getItem(AUTO_SYNC_KEY) !== "false") {
      setTimeout(() => syncAllLinked({ onlyDue: true, silent: true }), 800);
    }
    setTimeout(() => autoBackfillMissingPosters(), 1600);
  }

  // === COMMAND PALETTE (Ctrl+K) ===
  let cmdPaletteEntries = [];
  let cmdPaletteActiveIdx = 0;

  function openCmdPalette() {
    closeAddModal();
    closeDrawer();
    $("cmdPaletteBackdrop").hidden = false;
    $("cmdPalette").hidden = false;
    const inp = $("cmdPaletteInput");
    inp.value = "";
    cmdPaletteActiveIdx = 0;
    renderCmdPalette();
    inp.focus();
  }

  function closeCmdPalette() {
    const bp = $("cmdPaletteBackdrop");
    const modal = $("cmdPalette");
    if (bp) bp.hidden = true;
    if (modal) modal.hidden = true;
  }

  function buildCmdPaletteEntries(rawQuery) {
    const q = String(rawQuery || "").trim().toLowerCase();
    const groups = [];

    const actions = [
      { id: "act-add", title: "Add title online", sub: "Search TVMaze, AniList & IMDb", icon: "+", run: () => openAddModal() },
      { id: "act-sync", title: "Sync status & runtime", sub: "Update linked titles from APIs", icon: "↻", run: () => syncAllMetadataLibrary() },
      { id: "nav-dash", title: "Go to Overview", sub: "Stats and watch progress", icon: "⌂", run: () => switchView("dashboard") },
      { id: "nav-lib", title: "Go to Library", sub: "Browse all titles", icon: "▤", run: () => switchView("catalog") },
      { id: "nav-queue", title: "Go to Up next", sub: "In-progress and pending queue", icon: "▶", run: () => switchView("queue") },
      { id: "nav-fran", title: "Go to Franchises", sub: "Browse grouped sagas", icon: "◈", run: () => switchView("franchises") },
      { id: "nav-data", title: "Go to Data", sub: "Export, import & sync settings", icon: "⚙", run: () => switchView("data") },
      { id: "cat-anime", title: "Filter: Anime", sub: "Show anime in Library", icon: "A", run: () => { $("searchInput").value = ""; $("filterCategory").value = "anime"; $("filterStatus").value = "all"; $("filterFranchise").value = "all"; switchView("catalog"); } },
      { id: "cat-tv", title: "Filter: TV Series", sub: "Show TV series in Library", icon: "T", run: () => { $("searchInput").value = ""; $("filterCategory").value = "tv"; $("filterStatus").value = "all"; $("filterFranchise").value = "all"; switchView("catalog"); } },
      { id: "cat-doc", title: "Filter: Documentaries", sub: "Show documentaries in Library", icon: "D", run: () => { $("searchInput").value = ""; $("filterCategory").value = "doc"; $("filterStatus").value = "all"; $("filterFranchise").value = "all"; switchView("catalog"); } },
      { id: "cat-movie", title: "Filter: Movies", sub: "Show movies in Library", icon: "M", run: () => { $("searchInput").value = ""; $("filterCategory").value = "movie"; $("filterStatus").value = "all"; $("filterFranchise").value = "all"; switchView("catalog"); } }
    ];

    const matchedActions = q
      ? actions.filter((a) => `${a.title} ${a.sub}`.toLowerCase().includes(q))
      : actions.slice(0, 7);

    // Titles
    const titleMatches = items
      .filter((it) => {
        if (!q) return false;
        const hay = `${it.title} ${it.originalTitle || ""} ${it.franchise || ""} ${it.notes || ""}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => {
        const aExact = String(a.title || "").toLowerCase().startsWith(q) ? 0 : 1;
        const bExact = String(b.title || "").toLowerCase().startsWith(q) ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
        return String(a.title || "").localeCompare(String(b.title || ""));
      })
      .slice(0, 12)
      .map((it) => {
        const m = computeMetrics(it);
        const subParts = [CAT_LABELS[it.category] || it.category, STATUS_LABELS[it.status] || it.status];
        if (it.franchise) subParts.push(it.franchise);
        if (it.category !== "movie") subParts.push(`${m.watched}/${m.total} eps`);
        return {
          title: it.title,
          sub: subParts.join(" · "),
          posterUrl: it.posterUrl || episodeGuideCache.get(it.id)?.posterUrl || "",
          badge: it.category,
          icon: (it.title || "?").slice(0, 1).toUpperCase(),
          run: () => openDetailPage(it.id)
        };
      });

    // Franchises
    const franchises = getFranchises()
      .filter((f) => q && f.name.toLowerCase().includes(q))
      .slice(0, 6)
      .map((f) => ({
        title: f.name,
        sub: `Franchise · ${f.completed}/${f.total} completed · ${fmtHours(f.watchedMin)}`,
        icon: "◈",
        run: () => {
          populateFranchiseFilters();
          $("searchInput").value = "";
          $("filterFranchise").value = f.name;
          $("filterCategory").value = "all";
          $("filterStatus").value = "all";
          switchView("catalog");
        }
      }));

    if (titleMatches.length > 0) groups.push({ label: "Titles", items: titleMatches });
    if (franchises.length > 0) groups.push({ label: "Franchises", items: franchises });
    if (matchedActions.length > 0) groups.push({ label: q ? "Actions" : "Quick actions", items: matchedActions });
    return groups;
  }

  function renderCmdPalette() {
    const q = $("cmdPaletteInput").value;
    const groups = buildCmdPaletteEntries(q);
    cmdPaletteEntries = [];
    const listEl = $("cmdPaletteList");

    if (groups.length === 0) {
      listEl.innerHTML = `<div class="cmd-empty">No matches for "${escapeHtml(q.trim())}".</div>`;
      return;
    }

    let idx = 0;
    listEl.innerHTML = groups.map((g) => {
      const rows = g.items.map((entry) => {
        const cur = idx++;
        cmdPaletteEntries.push(entry);
        const media = entry.posterUrl
          ? `<img class="cmd-item-thumb" src="${escapeHtml(entry.posterUrl)}" alt="">`
          : `<span class="cmd-item-icon">${escapeHtml(entry.icon || "•")}</span>`;
        const badgeHtml = entry.badge
          ? `<span class="badge ${entry.badge}">${CAT_LABELS[entry.badge] || entry.badge}</span>`
          : "";
        return `
          <button class="cmd-item${cur === cmdPaletteActiveIdx ? " active" : ""}" type="button" role="option" data-cmd-idx="${cur}">
            ${media}
            <div class="cmd-item-main">
              <div class="cmd-item-title">${escapeHtml(entry.title)}</div>
              <div class="cmd-item-sub">${escapeHtml(entry.sub)}</div>
            </div>
            ${badgeHtml}
          </button>
        `;
      }).join("");
      return `<div class="cmd-group-label">${escapeHtml(g.label)}</div>${rows}`;
    }).join("");
  }

  function updateCmdPaletteActive() {
    const listEl = $("cmdPaletteList");
    const buttons = listEl.querySelectorAll("[data-cmd-idx]");
    buttons.forEach((b) => {
      const isActive = Number(b.dataset.cmdIdx) === cmdPaletteActiveIdx;
      b.classList.toggle("active", isActive);
      if (isActive) b.scrollIntoView({ block: "nearest" });
    });
  }

  function runCmdPaletteItem(index) {
    const entry = cmdPaletteEntries[index];
    if (!entry) return;
    closeCmdPalette();
    entry.run();
  }

  // === ONLINE DISCOVERY MODAL (Add Title) ===
  let lastAddSearchResults = [];
  let addSearchDebounceTimer = null;
  let addSearchRequestSeq = 0;

  function scheduleLiveAddSearch() {
    if (addSearchDebounceTimer) clearTimeout(addSearchDebounceTimer);
    const q = ($("addSearchInput").value || "").trim();
    if (q.length < 2) {
      addSearchRequestSeq += 1;
      $("addSearchResults").innerHTML = "";
      $("addSearchStatus").classList.remove("error");
      $("addSearchStatus").textContent = q.length === 0
        ? "Start typing to search TV series and anime in real time."
        : "Type at least 2 characters...";
      return;
    }
    addSearchDebounceTimer = setTimeout(() => {
      runAddSearch();
    }, 320);
  }

  let addSearchSessionIds = [];

  function updateAddModalFooter() {
    const sumEl = $("addModalAddedSummary");
    const openLastBtn = $("btnAddModalOpenLast");
    const doneBtn = $("btnAddModalDone");
    const count = addSearchSessionIds.length;
    if (sumEl) {
      sumEl.textContent = count > 0
        ? `${count} ${count === 1 ? "title" : "titles"} added in this session`
        : "Data powered by TVMaze, AniList & Cinemeta (IMDb)";
    }
    if (openLastBtn) openLastBtn.hidden = count === 0;
    if (doneBtn) doneBtn.hidden = count === 0;
  }

  function openAddModal() {
    addSearchSessionIds = [];
    updateAddModalFooter();
    $("addModalBackdrop").hidden = false;
    $("addSearchModal").hidden = false;
    $("addSearchInput").value = "";
    $("addSearchResults").innerHTML = "";
    $("addSearchStatus").textContent = "Start typing to search TV series and anime in real time.";
    $("addSearchStatus").classList.remove("error");
    lastAddSearchResults = [];
    $("addSearchInput").focus();
  }

  function closeAddModal() {
    $("addModalBackdrop").hidden = true;
    $("addSearchModal").hidden = true;
  }

  function findExistingItemForCandidate(cand) {
    const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const tNorm = norm(cand.title);
    return items.find((i) => {
      if (cand.source === "tvmaze" && (Number(i.tvMazeId) === Number(cand.externalId) || (i.externalSource === "tvmaze" && Number(i.externalId) === Number(cand.externalId)))) {
        return true;
      }
      if (cand.source === "anilist" && i.externalSource === "anilist" && Number(i.externalId) === Number(cand.externalId)) {
        return true;
      }
      return i.category === cand.category && norm(i.title) === tNorm;
    }) || null;
  }

  async function runAddSearch() {
    const query = ($("addSearchInput").value || "").trim();
    const filter = $("addSearchFilter").value;
    const statusEl = $("addSearchStatus");
    const box = $("addSearchResults");
    const btn = $("btnRunAddSearch");

    if (!query) {
      statusEl.textContent = "Enter a title to search.";
      statusEl.classList.add("error");
      return;
    }

    const reqId = ++addSearchRequestSeq;
    btn.disabled = true;
    btn.textContent = "Searching...";
    statusEl.classList.remove("error");
    statusEl.textContent = `Searching online for "${query}"...`;
    box.innerHTML = "";

    const tasks = [];
    if (filter === "all" || filter === "tv" || filter === "doc") {
      tasks.push(
        fetch(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(query)}`)
          .then((r) => (r.ok ? r.json() : []))
          .then((data) => data.slice(0, 6).map(({ show }) => {
            const typeLow = String(show.type || "").toLowerCase();
            const isAnim = typeLow === "animation";
            const isDoc = typeLow === "documentary" || (Array.isArray(show.genres) && show.genres.some((g) => String(g).toLowerCase() === "documentary"));
            const airStatus = mapTvMazeStatus(show.status);
            const startYear = show.premiered ? show.premiered.slice(0, 4) : "";
            const endYear = show.ended ? show.ended.slice(0, 4) : "";
            return {
              source: "tvmaze",
              externalId: show.id,
              category: isAnim ? "anime" : (isDoc ? "doc" : "tv"),
              title: show.name,
              thumb: show.image?.medium || "",
              posterUrl: show.image?.original || show.image?.medium || "",
              summary: stripHtml(show.summary) || "",
              airStatus,
              airYears: formatAirYears(startYear, endYear, airStatus),
              episodes: null,
              minutes: show.averageRuntime || show.runtime || null,
              genres: Array.isArray(show.genres) ? show.genres : [],
              network: show.network?.name || show.webChannel?.name || "",
              officialRating: show.rating?.average ?? null
            };
          }))
          .catch(() => [])
      );
    }

    if (filter === "all" || filter === "anime") {
      const gql = `query ($search: String) {
        Page(page: 1, perPage: 6) {
          media(search: $search, type: ANIME, sort: POPULARITY_DESC) {
            id
            title { romaji english }
            status
            episodes
            nextAiringEpisode { episode }
            duration
            averageScore
            genres
            description(asHtml: false)
            startDate { year }
            endDate { year }
            coverImage { medium large }
          }
        }
      }`;
      tasks.push(
        fetch("https://graphql.anilist.co", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Accept": "application/json" },
          body: JSON.stringify({ query: gql, variables: { search: query } })
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((json) => (json?.data?.Page?.media || []).map((a) => {
            const airStatus = mapAniListStatus(a.status);
            const startYear = a.startDate?.year || "";
            const endYear = a.endDate?.year || "";
            return {
              source: "anilist",
              externalId: a.id,
              category: "anime",
              title: a.title?.english || a.title?.romaji || "Untitled",
              thumb: a.coverImage?.medium || "",
              posterUrl: a.coverImage?.large || a.coverImage?.medium || "",
              summary: stripHtml(a.description || "") || "",
              airStatus,
              airYears: formatAirYears(startYear, endYear, airStatus),
              episodes: getAniListAiredCount(a),
              minutes: a.duration || null,
              genres: Array.isArray(a.genres) ? a.genres : [],
              network: "AniList",
              officialRating: a.averageScore ? +(a.averageScore / 10).toFixed(1) : null
            };
          }))
          .catch(() => [])
      );
    }

    if (filter === "all" || filter === "movie") {
      tasks.push(
        fetch(`https://v3-cinemeta.strem.io/catalog/movie/top/search=${encodeURIComponent(query)}.json`)
          .then((r) => (r.ok ? r.json() : null))
          .then((json) => (json?.metas || []).slice(0, 8).map((m) => {
            const year = String(m.releaseInfo || m.year || "").trim();
            const runtimeMatch = String(m.runtime || "").match(/(\d+)/);
            const runtime = runtimeMatch ? parseInt(runtimeMatch[1], 10) : null;
            const ratingNum = m.imdbRating ? parseFloat(m.imdbRating) : null;
            return {
              source: "cinemeta",
              externalId: m.id,
              category: "movie",
              title: m.name || "Untitled",
              thumb: m.poster || "",
              posterUrl: m.poster || "",
              summary: m.description || "",
              airStatus: "ended",
              airYears: year,
              episodes: 1,
              minutes: runtime,
              genres: Array.isArray(m.genres) ? m.genres : [],
              network: "IMDb",
              officialRating: Number.isFinite(ratingNum) ? ratingNum : null
            };
          }))
          .catch(() => [])
      );
    }

    try {
      const groups = await Promise.all(tasks);
      if (reqId !== addSearchRequestSeq) return;
      const combined = groups.flat().filter((r) => {
        if (filter === "tv") return r.category === "tv";
        if (filter === "anime") return r.category === "anime";
        if (filter === "movie") return r.category === "movie";
        if (filter === "doc") return r.category === "doc";
        return true;
      });
      lastAddSearchResults = combined;

      if (!combined.length) {
        statusEl.textContent = `No online matches for "${query}". Try another spelling or add it manually below.`;
        return;
      }

      statusEl.textContent = `Found ${combined.length} matches. Click + Add to save directly to your library.`;
      box.innerHTML = combined.map((r, idx) => {
        const existing = findExistingItemForCandidate(r);
        const meta = [];
        if (r.airYears) meta.push(escapeHtml(r.airYears));
        if (r.episodes) meta.push(`${r.episodes} eps`);
        if (r.minutes) meta.push(`${r.minutes} min`);
        if (r.officialRating != null) meta.push(`★ ${r.officialRating}`);
        const initials = r.title.split(/\s+/).slice(0, 2).map((w) => w[0] || "").join("").toUpperCase();
        return `
          <article class="add-result-card">
            ${r.thumb
              ? `<img class="add-result-thumb" src="${escapeHtml(r.thumb)}" alt="" loading="lazy">`
              : `<div class="add-result-fallback">${escapeHtml(initials)}</div>`}
            <div class="add-result-body">
              <div class="add-result-title">${escapeHtml(r.title)}</div>
              <div class="add-result-meta">
                <span class="badge ${r.category}">${CAT_LABELS[r.category] || r.category}</span>
                <span class="air-pill air-${escapeHtml(r.airStatus)}" style="margin-left:0">${escapeHtml(AIR_LABELS[r.airStatus] || "Unknown")}</span>
                <span>${meta.join(" · ")}</span>
              </div>
              ${r.summary ? `<p class="add-result-desc">${escapeHtml(r.summary)}</p>` : ""}
            </div>
            ${existing
              ? `<button class="btn btn-sm btn-ghost" type="button" data-open-id="${escapeHtml(existing.id)}" onclick="document.getElementById('btnCloseAddModal').click()">In library</button>`
              : `<button class="btn btn-sm btn-primary" type="button" data-add-idx="${idx}">+ Add</button>`}
          </article>
        `;
      }).join("");
    } catch (err) {
      if (reqId !== addSearchRequestSeq) return;
      statusEl.textContent = `Search error: ${err?.message || "network error"}.`;
      statusEl.classList.add("error");
    } finally {
      if (reqId === addSearchRequestSeq) {
        btn.disabled = false;
        btn.textContent = "Search";
      }
    }
  }

  async function addTitleFromSearch(idx, btnEl) {
    const r = lastAddSearchResults[idx];
    if (!r) return;

    btnEl.disabled = true;
    btnEl.textContent = "Adding...";

    const isSingleMovie = r.category === "movie" || (r.source === "anilist" && r.episodes === 1 && (r.minutes || 0) >= 50);
    const newItem = {
      id: `${isSingleMovie ? "movie" : r.category}-${r.source}-${r.externalId}`,
      title: r.title,
      category: isSingleMovie ? "movie" : r.category,
      franchise: detectFranchiseForTitle(r.title),
      seasons: isSingleMovie ? 0 : 1,
      seasonEpisodes: [],
      totalEpisodes: r.episodes || 1,
      watchedEpisodes: 0,
      minutesPerEpisode: r.minutes || null,
      runtimeSource: r.minutes ? r.source : "manual",
      status: "pending",
      airStatus: r.airStatus || "",
      airYears: r.airYears || "",
      posterUrl: r.posterUrl || "",
      summary: r.summary || "",
      genres: r.genres || [],
      network: r.network || "",
      officialRating: r.officialRating ?? null,
      externalSource: r.source,
      externalId: r.externalId,
      tvMazeId: r.source === "tvmaze" ? r.externalId : null,
      backupHdd: false,
      rating: 0,
      lastEpisode: "",
      notes: "",
      watchedEpIds: [],
      lastSyncedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    try {
      if (r.source === "tvmaze") {
        const res = await fetch(`https://api.tvmaze.com/shows/${r.externalId}?embed=episodes`);
        if (res.ok) {
          const detail = await res.json();
          const rawEps = detail._embedded?.episodes || [];
          const breakdown = computeTvMazeAiredBreakdown(rawEps);
          if (breakdown.total > 0) {
            newItem.totalEpisodes = breakdown.total;
            newItem.seasons = breakdown.seasons;
            newItem.seasonEpisodes = breakdown.seasonEpisodes;
          }
          const avgRuntime = computeOfficialAvgRuntime(rawEps, detail.averageRuntime, detail.runtime, newItem.category);
          if (avgRuntime) {
            newItem.minutesPerEpisode = avgRuntime;
            newItem.runtimeSource = "tvmaze";
          }
          newItem.network = detail.network?.name || detail.webChannel?.name || newItem.network;
          newItem.officialRating = detail.rating?.average ?? newItem.officialRating;
          if (Array.isArray(detail.genres) && detail.genres.length) newItem.genres = detail.genres;
        }
      } else if (r.source === "cinemeta") {
        const res = await fetch(`https://v3-cinemeta.strem.io/meta/movie/${encodeURIComponent(r.externalId)}.json`);
        if (res.ok) {
          const detail = await res.json();
          const meta = detail?.meta || {};
          const runtimeMatch = String(meta.runtime || "").match(/(\d+)/);
          if (runtimeMatch) {
            newItem.minutesPerEpisode = parseInt(runtimeMatch[1], 10);
            newItem.runtimeSource = "cinemeta";
          }
          if (meta.poster) newItem.posterUrl = meta.poster;
          if (meta.description) newItem.summary = meta.description;
          if (meta.imdbRating) {
            const parsed = parseFloat(meta.imdbRating);
            if (Number.isFinite(parsed)) newItem.officialRating = parsed;
          }
          if (Array.isArray(meta.genres) && meta.genres.length) newItem.genres = meta.genres;
          if (meta.releaseInfo) newItem.airYears = String(meta.releaseInfo);
        }
      }

      if (!items.some((i) => i.id === newItem.id)) {
        items.unshift(newItem);
      }
      saveItems("Changes saved");
      syncItemToCloud(newItem);
      updateNavBadges();
      renderCurrentView();

      btnEl.textContent = "✓ Added";
      btnEl.disabled = true;
      btnEl.className = "btn btn-sm btn-ghost";
      addSearchSessionIds.push(newItem.id);
      updateAddModalFooter();
      showToast(`Added "${newItem.title}" (${newItem.totalEpisodes} ${newItem.category === "movie" ? "movie" : "eps"}).`);
    } catch (err) {
      btnEl.disabled = false;
      btnEl.textContent = "+ Add";
      showToast(`Could not add "${r.title}". Try again.`);
    }
  }

  // === TITLE DETAIL PAGE (Hero + Season Cards + Episode Toggles) ===

  function handleHashRoute() {
    const raw = (window.location.hash || "").replace(/^#/, "");
    if (raw.startsWith("title/")) {
      const id = decodeURIComponent(raw.slice(6));
      if (items.some((i) => i.id === id)) {
        openDetailPage(id, { pushHash: false });
        return true;
      }
    }
    if (Object.prototype.hasOwnProperty.call(HASH_VIEW_MAP, raw)) {
      const view = HASH_VIEW_MAP[raw];
      if (view !== currentView) {
        switchView(view, { pushHash: false, restoreScroll: true });
      }
      return true;
    }
    return false;
  }

  function openDetailPage(id, { pushHash = true } = {}) {
    if (!items.some((i) => i.id === id)) return;
    if (currentView !== "detail") {
      viewScrollPositions.set(currentView, window.scrollY || 0);
      previousView = currentView;
    }
    detailItemId = id;
    activeSeasonNum = null;
    if (pushHash) {
      window.location.hash = `#title/${encodeURIComponent(id)}`;
    }
    currentView = "detail";
    document.querySelectorAll(".view").forEach((v) => v.classList.remove("active"));
    $("view-detail").classList.add("active");
    document.querySelectorAll(".nav-item").forEach((btn) => btn.classList.remove("active"));
    updateNavBadges();
    renderDetailView();
    window.scrollTo({ top: 0, behavior: "auto" });

    const item = items.find((i) => i.id === id);
    if (item && item.category === "movie") {
      loadMovieMetadata(id);
    } else if (item) {
      loadEpisodeGuide(id, { force: false });
    }
  }

  async function loadMovieMetadata(id) {
    const item = items.find((i) => i.id === id);
    if (!item || item.category !== "movie") return;
    if (item.posterUrl && item.summary && item.officialRating != null) {
      setDetailGuideStatus("");
      return;
    }

    setDetailGuideStatus(`Loading movie details for "${item.title}" from IMDb...`);
    try {
      let imdbId = item.externalSource === "cinemeta" && item.externalId ? item.externalId : null;
      if (!imdbId) {
        const cleanQuery = String(item.title || "")
          .replace(/^(Pokémon the Movie:\s*|Pokémon:\s*)/i, "Pokemon ")
          .replace(/[^\w\s:!-]/g, " ")
          .replace(/\s{2,}/g, " ")
          .trim();
        const searchRes = await fetch(`https://v3-cinemeta.strem.io/catalog/movie/top/search=${encodeURIComponent(cleanQuery)}.json`);
        if (!searchRes.ok) throw new Error(`Cinemeta HTTP ${searchRes.status}`);
        const searchJson = await searchRes.json();
        const metas = searchJson?.metas || [];
        if (!metas.length) {
          setDetailGuideStatus("");
          return;
        }
        const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
        const target = norm(item.title);
        const exact = metas.find((m) => norm(m.name) === target || norm(m.name).includes(target));
        imdbId = (exact || metas[0]).id;
      }

      const detailRes = await fetch(`https://v3-cinemeta.strem.io/meta/movie/${encodeURIComponent(imdbId)}.json`);
      if (!detailRes.ok) throw new Error(`Cinemeta HTTP ${detailRes.status}`);
      const detailJson = await detailRes.json();
      const meta = detailJson?.meta || {};

      item.externalSource = "cinemeta";
      item.externalId = imdbId;
      if (meta.poster) item.posterUrl = meta.poster;
      if (meta.description) item.summary = meta.description;
      if (meta.releaseInfo) item.airYears = String(meta.releaseInfo);
      if (Array.isArray(meta.genres) && meta.genres.length) item.genres = meta.genres;
      if (meta.imdbRating) {
        const r = parseFloat(meta.imdbRating);
        if (Number.isFinite(r)) item.officialRating = r;
      }
      const rt = String(meta.runtime || "").match(/(\d+)/);
      if (rt) {
        item.minutesPerEpisode = parseInt(rt[1], 10);
        item.runtimeSource = "cinemeta";
      }
      item.lastSyncedAt = new Date().toISOString();
      item.updatedAt = new Date().toISOString();

      saveItems("Movie synced");
      syncItemToCloud(item);
      setDetailGuideStatus("");
      if (detailItemId === id) renderDetailView();
    } catch (_) {
      setDetailGuideStatus("");
    }
  }

  function setDetailGuideStatus(msg, isError = false) {
    const el = $("detailGuideStatus");
    el.textContent = msg;
    el.hidden = !msg;
    el.classList.toggle("error", isError);
  }

  const SEARCH_QUERY_ALIASES = {
    "tv-marvel-shield": "Agents of S.H.I.E.L.D.",
    "tv-marvel-runaways": "Runaways",
    "tv-marvel-inhumans": "Inhumans",
    "tv-marvel-defenders": "Marvel's The Defenders",
    "an-db-1": "Dragon Ball",
    "an-db-2": "Dragon Ball Z",
    "an-db-3": "Dragon Ball GT",
    "an-db-4": "Dragon Ball Super",
    "an-conan": "Detective Conan",
    "an-aot": "Attack on Titan",
    "an-bnha": "My Hero Academia",
    "an-samurai-x": "Rurouni Kenshin",
    "an-super-campeones": "Captain Tsubasa",
    "tv-got": "Game of Thrones",
    "tv-casa-de-papel": "Money Heist",
    "tv-vikings": "Vikings",
    "tv-12-monkeys": "12 Monkeys",
    "tv-sabrina": "Chilling Adventures of Sabrina"
  };

  function getCleanSearchQuery(item) {
    if (SEARCH_QUERY_ALIASES[item.id]) return SEARCH_QUERY_ALIASES[item.id];
    if (/^an-pk-\d+$/.test(item.id || "")) return "Pokémon";
    if (item.id === "an-pk-origin") return "Pokémon Origins";
    if (item.id === "an-pk-gen") return "Pokémon Generations";
    return String(item.title || "")
      .replace(/^(Marvel|DC)\s+[\d.]+\s*:\s*/i, "")
      .replace(/^Marvel\s+(?=[A-Z])/i, "")
      .replace(/^(Dragon Ball|Digimon|Slayers)\s+0?\d+\s+/i, "$1 ")
      .replace(/\s*\([^)]*\)\s*/g, " ")
      .replace(/^El\s+/i, "")
      .replace(/\s{2,}/g, " ")
      .trim();
  }

  function pickBestTvMazeShow(list, item, cleanQuery) {
    if (!list.length) return null;
    const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const targetNorm = norm(cleanQuery);
    const isAnime = item.category === "anime";

    let best = null;
    let bestScore = -Infinity;

    list.forEach((entry, idx) => {
      const show = entry.show || {};
      const showNorm = norm(show.name);
      let score = 0;

      // Prefer exact or clean core title matches (avoid spin-offs with subtitles like ": Double Agent")
      if (showNorm === targetNorm) score += 100;
      else if (showNorm.endsWith(targetNorm) && !show.name.includes(":")) score += 85;
      else if (showNorm.includes(targetNorm)) score += 30;
      if (show.name && show.name.includes(":") && !cleanQuery.includes(":")) score -= 25;

      // Match type
      const type = String(show.type || "").toLowerCase();
      if (isAnime && type === "animation") score += 60;
      if (!isAnime && type === "scripted") score += 20;

      // Slight tie-breaker by API relevance & weight
      score += (show.weight || 0) * 0.25;
      score -= idx * 2;

      if (score > bestScore) {
        bestScore = score;
        best = show;
      }
    });

    return best ? best.id : list[0].show.id;
  }

  async function resolveTvMazeIdForItem(item, { ignoreSaved = false } = {}) {
    if (!ignoreSaved) {
      if (item.tvMazeId) return item.tvMazeId;
      if (item.externalSource === "tvmaze" && item.externalId) return item.externalId;
    }
    if (item.id === "an-pk-series") return 590;
    if (item.id === "an-pk-origin") return 5728;
    if (item.id === "an-pk-gen") return 21083;
    if (item.id === "an-pk-mega") return null; // Uses Cinemeta (IMDb) tt3657074 fallback
    const scope = getTvMazeSeasonScope(item);
    if (scope?.tvMazeId) return scope.tvMazeId;

    const cleanQuery = getCleanSearchQuery(item);
    const res = await fetch(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(cleanQuery)}`);
    if (!res.ok) throw new Error(`TVMaze HTTP ${res.status}`);
    const list = await res.json();
    return pickBestTvMazeShow(list, item, cleanQuery);
  }

  async function loadCinemetaSeriesGuide(item, imdbIdOverride = null) {
    let imdbId = imdbIdOverride;
    if (!imdbId) {
      const q = item.id === "an-pk-mega" ? "Pokémon: Mega Evolution" : getCleanSearchQuery(item);
      const sRes = await fetch(`https://v3-cinemeta.strem.io/catalog/series/top/search=${encodeURIComponent(q)}.json`);
      if (!sRes.ok) return null;
      const sJson = await sRes.json();
      imdbId = sJson?.metas?.[0]?.id || null;
    }
    if (!imdbId) return null;
    const dRes = await fetch(`https://v3-cinemeta.strem.io/meta/series/${encodeURIComponent(imdbId)}.json`);
    if (!dRes.ok) return null;
    const dJson = await dRes.json();
    const meta = dJson?.meta;
    if (!meta) return null;

    const videos = Array.isArray(meta.videos) ? meta.videos : [];
    const nowMs = Date.now();
    const seasonsMap = new Map();
    const airedOrdered = [];
    let globalIdx = 0;

    videos
      .filter((v) => v.season >= 1)
      .sort((a, b) => a.season - b.season || (a.episode || a.number || 0) - (b.episode || b.number || 0))
      .forEach((v) => {
        globalIdx += 1;
        const epNum = v.episode || v.number || globalIdx;
        const airTime = v.released ? Date.parse(v.released) : NaN;
        const aired = Number.isNaN(airTime) ? true : airTime <= nowMs;
        const parsedEp = {
          id: v.id || `${imdbId}-${v.season}-${epNum}`,
          season: v.season,
          number: epNum,
          globalNumber: globalIdx,
          name: v.name || v.title || `Episode ${epNum}`,
          summary: v.overview || v.description || "No description available.",
          airdate: v.released ? String(v.released).slice(0, 10) : "",
          runtime: item.minutesPerEpisode || null,
          aired
        };
        if (!seasonsMap.has(v.season)) seasonsMap.set(v.season, []);
        seasonsMap.get(v.season).push(parsedEp);
        if (aired) airedOrdered.push(parsedEp);
      });

    const seasons = Array.from(seasonsMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([num, episodes]) => ({ number: num, episodes }));

    let posterUrl = meta.poster || meta.background || item.posterUrl || "";
    if (!posterUrl && item.category === "anime") {
      try {
        const aniSearch = imdbId === "tt3657074" || item.id === "an-pk-mega"
          ? "Pocket Monsters XY: Mega Evolution"
          : (meta.name || item.title);
        const aniRes = await fetch("https://graphql.anilist.co", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            query: `query ($s: String) { Media(search: $s, type: ANIME) { coverImage { extraLarge large } } }`,
            variables: { s: aniSearch }
          })
        });
        if (aniRes.ok) {
          const aniJson = await aniRes.json();
          const ci = aniJson?.data?.Media?.coverImage;
          if (ci) posterUrl = ci.extraLarge || ci.large || "";
        }
      } catch (_) {}
    }

    return {
      source: "cinemeta",
      imdbId,
      posterUrl,
      summary: meta.description || "",
      seasons,
      airedTotal: airedOrdered.length,
      airedOrdered,
      airStatus: String(meta.status || "").toLowerCase().includes("continuing") ? "airing" : "ended",
      airYears: String(meta.releaseInfo || ""),
      avgRuntime: item.minutesPerEpisode || null,
      network: "IMDb",
      genres: Array.isArray(meta.genres) ? meta.genres : [],
      officialRating: meta.imdbRating ? parseFloat(meta.imdbRating) : null
    };
  }

  async function loadEpisodeGuide(id, { force = false, trustSavedId = false } = {}) {
    const item = items.find((i) => i.id === id);
    if (!item || item.category === "movie") {
      setDetailGuideStatus("");
      return;
    }

    const pkSeasonFilter = getPokemonSeasonNumber(item);
    const scope = getTvMazeSeasonScope(item);
    const guideMatchesSeason = (g) => {
      if (scope) {
        return Array.isArray(g?.seasons) && g.seasons.length === scope.seasons.length &&
          g.seasons.every((s) => scope.seasons.includes(s.number));
      }
      if (!pkSeasonFilter) return true;
      return Array.isArray(g?.seasons) && g.seasons.length === 1 && g.seasons[0].number === pkSeasonFilter;
    };
    const guideHasRichMeta = (g) => Boolean(g && guideMatchesSeason(g) && (g.officialRating != null || g.network || (Array.isArray(g.genres) && g.genres.length > 0)));

    if (!force && episodeGuideCache.has(id) && guideHasRichMeta(episodeGuideCache.get(id))) {
      setDetailGuideStatus("");
      ensureDefaultSeason(id);
      renderDetailView();
      return;
    }

    // Check persistent IndexedDB cache before fetching online
    if (!force && useIndexedDB && window.FollowSeriesDB) {
      try {
        const cachedGuide = await window.FollowSeriesDB.getGuide(id);
        if (cachedGuide && Array.isArray(cachedGuide.seasons) && cachedGuide.seasons.length > 0 && guideHasRichMeta(cachedGuide)) {
          episodeGuideCache.set(id, cachedGuide);
          setDetailGuideStatus("");
          if (detailItemId === id) {
            ensureDefaultSeason(id);
            renderDetailView();
          }
          return;
        }
      } catch (_) {}
    }

    setDetailGuideStatus(`Loading seasons and episode guide for "${item.title}"...`);
    const skelGrid = $("seasonCardsGrid");
    const skelList = $("episodeList");
    if (skelGrid && !episodeGuideCache.has(id)) {
      skelGrid.innerHTML = Array.from({ length: 4 }).map(() => `<div class="skel skel-card"></div>`).join("");
    }
    if (skelList && !episodeGuideCache.has(id)) {
      skelList.innerHTML = Array.from({ length: 4 }).map(() => `<div class="skel skel-row"></div>`).join("");
    }
    const btnSync = $("btnSyncDetail");
    if (btnSync) { btnSync.disabled = true; btnSync.textContent = "Loading..."; }

    try {
      const preferCinemeta = trustSavedId && item.externalSource === "cinemeta" && /^tt\d+/.test(String(item.externalId || ""));
      const showId = preferCinemeta ? null : await resolveTvMazeIdForItem(item, { ignoreSaved: force && !trustSavedId });
      if (!showId) {
        // Fallback to Cinemeta (IMDb) series catalog!
        const imdbOverride = preferCinemeta ? item.externalId : (item.id === "an-pk-mega" ? "tt3657074" : null);
        const cmGuide = await loadCinemetaSeriesGuide(item, imdbOverride);
        if (cmGuide) {
          episodeGuideCache.set(id, cmGuide);
          if (useIndexedDB && window.FollowSeriesDB) {
            window.FollowSeriesDB.putGuide(id, cmGuide).catch(() => {});
          }
          item.externalSource = "cinemeta";
          item.externalId = cmGuide.imdbId;
          if (cmGuide.posterUrl) item.posterUrl = cmGuide.posterUrl;
          if (cmGuide.summary) item.summary = cmGuide.summary;
          if (cmGuide.genres?.length) item.genres = cmGuide.genres;
          if (cmGuide.officialRating != null) item.officialRating = cmGuide.officialRating;
          if (cmGuide.airYears) item.airYears = cmGuide.airYears;
          if (cmGuide.airStatus) item.airStatus = cmGuide.airStatus;
          if (cmGuide.airedTotal > 0) {
            item.totalEpisodes = cmGuide.airedTotal;
            item.seasons = cmGuide.seasons.length;
            item.seasonEpisodes = cmGuide.seasons.map((s) => s.episodes.filter((e) => e.aired).length);
          }
          if (!Array.isArray(item.watchedEpIds)) {
            const preCount = Math.min(cmGuide.airedOrdered.length, Math.max(0, Number(item.watchedEpisodes) || 0));
            item.watchedEpIds = cmGuide.airedOrdered.slice(0, preCount).map((e) => e.id);
          }
          item.lastSyncedAt = new Date().toISOString();
          item.updatedAt = new Date().toISOString();
          saveItems("Guide synced");
          syncItemToCloud(item);
          setDetailGuideStatus("");
          if (detailItemId === id) {
            ensureDefaultSeason(id);
            renderDetailView();
          }
          return;
        }
        setDetailGuideStatus("No episode guide found on TVMaze or IMDb for this title.", true);
        return;
      }

      const res = await fetch(`https://api.tvmaze.com/shows/${showId}?embed=episodes`);
      if (!res.ok) throw new Error(`TVMaze HTTP ${res.status}`);
      const detail = await res.json();
      const allRawEps = detail._embedded?.episodes || [];
      const rawEps = scope
        ? allRawEps.filter((ep) => scope.seasons.includes(ep.season))
        : (pkSeasonFilter ? allRawEps.filter((ep) => ep.season === pkSeasonFilter) : allRawEps);
      const nowMs = Date.now();

      const seasonsMap = new Map();
      const airedOrdered = [];
      let globalIdx = 0;

      rawEps.forEach((ep) => {
        if (!(ep.season >= 1 && ep.number != null)) return;
        globalIdx += 1;
        const airTime = ep.airstamp
          ? Date.parse(ep.airstamp)
          : (ep.airdate ? Date.parse(`${ep.airdate}T23:59:59Z`) : NaN);
        const aired = Number.isNaN(airTime) ? true : airTime <= nowMs;
        const parsedEp = {
          id: ep.id,
          season: ep.season,
          number: ep.number,
          globalNumber: globalIdx,
          name: ep.name || `Episode ${ep.number}`,
          summary: stripHtml(ep.summary) || "No description available.",
          airdate: ep.airdate || "",
          runtime: ep.runtime || detail.averageRuntime || item.minutesPerEpisode || null,
          aired
        };
        if (!seasonsMap.has(ep.season)) seasonsMap.set(ep.season, []);
        seasonsMap.get(ep.season).push(parsedEp);
        if (aired) airedOrdered.push(parsedEp);
      });

      const seasons = Array.from(seasonsMap.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([num, episodes]) => ({ number: num, episodes }));

      const guide = {
        showId,
        posterUrl: detail.image?.original || detail.image?.medium || item.posterUrl || "",
        summary: stripHtml(detail.summary) || "",
        seasons,
        airedTotal: airedOrdered.length,
        airStatus: scope ? "ended" : mapTvMazeStatus(detail.status),
        airYears: scope?.airYears || formatAirYears(
          pkSeasonFilter && rawEps[0]?.airdate ? rawEps[0].airdate.slice(0, 4) : (detail.premiered ? detail.premiered.slice(0, 4) : ""),
          pkSeasonFilter && rawEps[rawEps.length - 1]?.airdate ? rawEps[rawEps.length - 1].airdate.slice(0, 4) : (detail.ended ? detail.ended.slice(0, 4) : ""),
          mapTvMazeStatus(detail.status)
        ),
        avgRuntime: computeOfficialAvgRuntime(rawEps, detail.averageRuntime, detail.runtime, item.category),
        network: detail.network?.name || detail.webChannel?.name || item.network || "",
        genres: Array.isArray(detail.genres) && detail.genres.length ? detail.genres : (item.genres || []),
        officialRating: detail.rating?.average ?? item.officialRating ?? null
      };

      episodeGuideCache.set(id, guide);
      if (useIndexedDB && window.FollowSeriesDB) {
        window.FollowSeriesDB.putGuide(id, guide).catch(() => {});
      }

      // Update item metadata & sync totals (always use official average runtime when available)
      item.tvMazeId = showId;
      if (guide.posterUrl) item.posterUrl = guide.posterUrl;
      if (guide.summary) item.summary = guide.summary;
      if (guide.network) item.network = guide.network;
      if (guide.genres?.length) item.genres = guide.genres;
      if (guide.officialRating != null) item.officialRating = guide.officialRating;
      if (guide.airStatus) item.airStatus = guide.airStatus;
      if (guide.airYears) item.airYears = guide.airYears;
      if (guide.avgRuntime) {
        item.minutesPerEpisode = guide.avgRuntime;
        item.runtimeSource = "tvmaze";
      }
      if (airedOrdered.length > 0) {
        item.totalEpisodes = airedOrdered.length;
        item.seasonEpisodes = seasons.map((s) => s.episodes.filter((e) => e.aired).length);
        item.seasons = seasons.length;
      }
      if (!item.externalSource) {
        item.externalSource = "tvmaze";
        item.externalId = showId;
      }
      item.lastSyncedAt = new Date().toISOString();

      // Seed watchedEpIds from existing watchedEpisodes on first load
      if (!Array.isArray(item.watchedEpIds)) {
        const preCount = Math.min(airedOrdered.length, Math.max(0, Number(item.watchedEpisodes) || 0));
        item.watchedEpIds = airedOrdered.slice(0, preCount).map((e) => e.id);
      }

      saveItems("Guide synced");
      syncItemToCloud(item);
      setDetailGuideStatus("");
      if (detailItemId === id) {
        ensureDefaultSeason(id);
        renderDetailView();
      }
      if (force) showToast(`Guide updated: ${airedOrdered.length} aired episodes.`);
    } catch (err) {
      setDetailGuideStatus(`Could not load guide from TVMaze: ${err?.message || "network error"}.`, true);
    } finally {
      if (btnSync) { btnSync.disabled = false; btnSync.textContent = "Refresh episodes"; }
    }
  }

  function ensureDefaultSeason(id) {
    const guide = episodeGuideCache.get(id);
    const item = items.find((i) => i.id === id);
    if (!guide || !guide.seasons.length) return;
    if (pendingJumpTarget && pendingJumpTarget.itemId === id) {
      if (guide.seasons.some((s) => s.number === pendingJumpTarget.season)) {
        activeSeasonNum = pendingJumpTarget.season;
        return;
      }
    }
    if (activeSeasonNum !== null && guide.seasons.some((s) => s.number === activeSeasonNum)) return;

    const watchedSet = new Set(Array.isArray(item?.watchedEpIds) ? item.watchedEpIds : []);
    // If this is a specific Pokémon anime season (an-pk-01..an-pk-20), default straight to that season!
    const pkMatch = String(id || "").match(/^an-pk-(\d+)$/);
    if (pkMatch) {
      const targetSeason = parseInt(pkMatch[1], 10);
      if (guide.seasons.some((s) => s.number === targetSeason)) {
        activeSeasonNum = targetSeason;
        return;
      }
    }
    // Open the first season that has unwatched aired episodes (so user resumes where they left off!)
    const nextSeason = guide.seasons.find((s) => s.episodes.some((e) => e.aired && !watchedSet.has(e.id)));
    activeSeasonNum = (nextSeason || guide.seasons[0]).number;
  }

  function toggleEpisodeWatched(epId, isWatched) {
    const item = items.find((i) => i.id === detailItemId);
    if (!item) return;
    const set = new Set(Array.isArray(item.watchedEpIds) ? item.watchedEpIds : []);
    if (isWatched) set.add(epId);
    else set.delete(epId);

    item.watchedEpIds = Array.from(set);
    item.watchedEpisodes = Math.min(item.totalEpisodes, item.watchedEpIds.length);
    item.status = inferStatus(item);
    item.updatedAt = new Date().toISOString();
    saveItems("Changes saved");
    syncItemToCloud(item);
    updateNavBadges();
    renderDetailView();
  }

  function setSeasonWatchedState(markWatched) {
    const item = items.find((i) => i.id === detailItemId);
    const guide = episodeGuideCache.get(detailItemId);
    if (!item || !guide || activeSeasonNum === null) return;
    const season = guide.seasons.find((s) => s.number === activeSeasonNum);
    if (!season) return;

    const prevWatchedEpIds = Array.isArray(item.watchedEpIds) ? [...item.watchedEpIds] : [];
    const prevWatchedCount = item.watchedEpisodes;
    const prevStatus = item.status;

    const set = new Set(prevWatchedEpIds);
    season.episodes.forEach((ep) => {
      if (!ep.aired) return;
      if (markWatched) set.add(ep.id);
      else set.delete(ep.id);
    });

    item.watchedEpIds = Array.from(set);
    item.watchedEpisodes = Math.min(item.totalEpisodes, item.watchedEpIds.length);
    item.status = inferStatus(item);
    item.updatedAt = new Date().toISOString();
    saveItems("Changes saved");
    syncItemToCloud(item);
    updateNavBadges();
    renderDetailView();
    showToast(markWatched ? `Season ${season.number} marked as watched.` : `Season ${season.number} unmarked.`, {
      onUndo: () => {
        item.watchedEpIds = prevWatchedEpIds;
        item.watchedEpisodes = prevWatchedCount;
        item.status = prevStatus;
        item.updatedAt = new Date().toISOString();
        saveItems("Reverted");
        syncItemToCloud(item);
        updateNavBadges();
        renderDetailView();
      }
    });
  }

  function setDetailRating(val) {
    const item = items.find((i) => i.id === detailItemId);
    if (!item) return;
    item.rating = item.rating === val ? 0 : val;
    item.updatedAt = new Date().toISOString();
    saveItems("Changes saved");
    syncItemToCloud(item);
    renderDetailView();
    showToast(item.rating ? `Rated "${item.title}" ${item.rating}/5.` : "Rating cleared.");
  }

  function jumpToNextEpisode() {
    const item = items.find((i) => i.id === detailItemId);
    const guide = episodeGuideCache.get(detailItemId);
    if (!item || !guide) return;
    const watchedSet = new Set(Array.isArray(item.watchedEpIds) ? item.watchedEpIds : []);
    for (const season of guide.seasons) {
      const nextEp = season.episodes.find((ep) => ep.aired && !watchedSet.has(ep.id));
      if (nextEp) {
        activeSeasonNum = season.number;
        renderDetailView();
        requestAnimationFrame(() => {
          const row = document.querySelector(`[data-ep-row-id="${nextEp.id}"]`);
          if (row) {
            row.scrollIntoView({ behavior: "smooth", block: "center" });
            row.classList.add("highlight-next");
            setTimeout(() => row.classList.remove("highlight-next"), 2200);
          }
        });
        return;
      }
    }
    showToast("All aired episodes are already watched.");
  }

  function toggleMovieWatched() {
    const item = items.find((i) => i.id === detailItemId);
    if (!item || item.category !== "movie") return;
    const isNowWatched = item.watchedEpisodes < item.totalEpisodes;
    item.watchedEpisodes = isNowWatched ? (item.totalEpisodes || 1) : 0;
    item.status = isNowWatched ? "completed" : "pending";
    item.updatedAt = new Date().toISOString();
    saveItems("Changes saved");
    syncItemToCloud(item);
    updateNavBadges();
    renderDetailView();
    showToast(isNowWatched ? `Marked "${item.title}" as watched.` : `Marked "${item.title}" as pending.`);
  }

  function renderDetailView() {
    const item = items.find((i) => i.id === detailItemId);
    if (!item) return;

    const isMovie = item.category === "movie";
    const m = computeMetrics(item);
    const guide = episodeGuideCache.get(item.id);
    const posterUrl = guide?.posterUrl || item.posterUrl || "";
    const initials = item.title.split(/\s+/).slice(0, 2).map((w) => w[0] || "").join("").toUpperCase();
    const airBadge = !isMovie && item.airStatus && AIR_LABELS[item.airStatus]
      ? `<span class="badge air-${escapeHtml(item.airStatus)}">${escapeHtml(AIR_LABELS[item.airStatus])}</span>`
      : "";
    const officialRating = guide?.officialRating ?? item.officialRating ?? null;
    const ratingLabel = isMovie || item.externalSource === "cinemeta"
      ? "IMDb rating"
      : (item.externalSource === "anilist" ? "AniList rating" : "TVMaze rating");
    const network = guide?.network || item.network || "";
    const genres = (guide?.genres?.length ? guide.genres : item.genres) || [];
    const personalRating = Number(item.rating) || 0;
    const starsHtml = [1, 2, 3, 4, 5].map((n) =>
      `<button class="star-btn ${n <= personalRating ? "filled" : ""}" type="button" data-rate-value="${n}" aria-label="Rate ${n} stars">★</button>`
    ).join("");

    let nextEpLabel = "";
    if (!isMovie && guide && m.remaining > 0) {
      const watchedSetTmp = new Set(Array.isArray(item.watchedEpIds) ? item.watchedEpIds : []);
      for (const s of guide.seasons) {
        const ep = s.episodes.find((e) => e.aired && !watchedSetTmp.has(e.id));
        if (ep) {
          nextEpLabel = `S${String(s.number).padStart(2, "0")}E${String(ep.number).padStart(2, "0")}`;
          break;
        }
      }
    }

    const movieWatched = isMovie && m.total > 0 && m.watched >= m.total;

    $("detailHero").innerHTML = `
      ${posterUrl
        ? `<img class="detail-poster" src="${escapeHtml(posterUrl)}" alt="${escapeHtml(item.title)}">`
        : `<div class="detail-poster-fallback">${escapeHtml(initials)}</div>`}
      <div class="detail-info">
        <div class="detail-badges">
          <span class="badge ${item.category}">${CAT_LABELS[item.category] || item.category}</span>
          <span class="badge status-${item.status}">${STATUS_LABELS[item.status] || item.status}</span>
          ${airBadge}
          ${item.airYears ? `<span class="title-sub">${escapeHtml(item.airYears)}</span>` : ""}
          ${item.franchise ? `<button class="chip clickable" type="button" data-filter-franchise="${escapeHtml(item.franchise)}">${escapeHtml(item.franchise)}</button>` : ""}
        </div>
        <h1 class="detail-title" id="detailTitle">${escapeHtml(item.title)}</h1>
        ${item.originalTitle && item.originalTitle.trim().toLowerCase() !== item.title.trim().toLowerCase() ? `<p class="detail-orig-title">${escapeHtml(item.originalTitle)}</p>` : ""}
        ${(guide?.summary || item.summary) ? `<p class="detail-summary">${escapeHtml(guide?.summary || item.summary)}</p>` : ""}
        <div class="detail-progress-box">
          <div class="progress-meta">
            <span>${isMovie ? (movieWatched ? "Movie watched" : "Not watched yet") : `${fmtNum(m.watched)} / ${fmtNum(m.total)} episodes watched`}</span>
            <span>${fmtNum(m.pct, 1)}%</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill ${m.remaining === 0 && m.total > 0 ? "ok" : item.category}" style="width:${m.pct.toFixed(1)}%"></div>
          </div>
        </div>
        <div class="detail-stats-row">
          <span>Watched: <strong>${fmtHours(m.watchedMin)}</strong></span>
          <span>Remaining: <strong>${m.min === null ? "no runtime" : fmtHours(m.remainingMin)}</strong></span>
          <span>${isMovie ? "Runtime" : "Runtime/ep"}: <strong>${m.min === null ? "—" : `${fmtNum(m.min)} min`}</strong></span>
          ${!isMovie ? `<span>Seasons: <strong>${fmtNum(item.seasons || (guide?.seasons.length || 0))}</strong></span>` : ""}
        </div>
      </div>
      <aside class="detail-side" aria-label="Show details">
        ${officialRating != null ? `
          <div class="detail-side-row">
            <span class="detail-side-label">${ratingLabel}</span>
            <span class="detail-side-val detail-rating-score">★ ${fmtNum(officialRating, 1)} / 10</span>
          </div>
        ` : ""}
        ${network && !isMovie ? `
          <div class="detail-side-row">
            <span class="detail-side-label">Network</span>
            <span class="detail-side-val">${escapeHtml(network)}</span>
          </div>
        ` : ""}
        <div class="detail-side-row">
          <span class="detail-side-label">My rating</span>
          <span class="star-picker" role="group" aria-label="Personal rating">${starsHtml}</span>
        </div>
        ${genres.length ? `
          <div class="detail-genres">
            ${genres.slice(0, 4).map((g) => `<span class="genre-chip">${escapeHtml(g)}</span>`).join("")}
          </div>
        ` : ""}
        ${isMovie ? `
          <button class="btn ${movieWatched ? "btn-ghost" : "btn-primary"} btn-sm btn-block" id="btnToggleMovieWatched" type="button">
            ${movieWatched ? "✓ Watched (click to unmark)" : "Mark as watched"}
          </button>
        ` : (nextEpLabel ? `
          <button class="btn btn-primary btn-sm btn-block" id="btnJumpNextEp" type="button">Next episode (${nextEpLabel})</button>
        ` : (m.remaining === 0 && m.total > 0 ? `
          <span class="badge status-completed" style="justify-content:center">All aired episodes watched</span>
        ` : ""))}
      </aside>
    `;

    // Seasons & episodes
    const grid = $("seasonCardsGrid");
    const panel = $("seasonEpisodesPanel");
    const btnSyncDetail = $("btnSyncDetail");
    if (btnSyncDetail) btnSyncDetail.hidden = isMovie;
    const sectionHead = document.querySelector(".detail-section-head");
    if (sectionHead) sectionHead.hidden = isMovie;
    if (!guide || !guide.seasons.length) {
      $("detailSeasonsMeta").textContent = "";
      grid.innerHTML = "";
      panel.hidden = true;
      return;
    }

    const watchedSet = new Set(Array.isArray(item.watchedEpIds) ? item.watchedEpIds : []);
    $("detailSeasonsMeta").textContent = `${guide.seasons.length} seasons · ${guide.airedTotal} aired episodes`;

    grid.innerHTML = guide.seasons.map((s) => {
      const airedEps = s.episodes.filter((e) => e.aired);
      const seenCount = airedEps.filter((e) => watchedSet.has(e.id)).length;
      const pct = airedEps.length > 0 ? (seenCount / airedEps.length) * 100 : 0;
      const isComplete = airedEps.length > 0 && seenCount === airedEps.length;
      const isActive = s.number === activeSeasonNum;
      const label = `Season ${s.number}`;
      return `
        <button class="season-card ${isActive ? "active" : ""} ${isComplete ? "complete" : ""}" type="button" data-season-num="${s.number}">
          <div class="season-card-head">
            <span class="season-card-name">${label}</span>
            <span class="season-card-count">${seenCount}/${airedEps.length}</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill ${isComplete ? "ok" : item.category}" style="width:${pct.toFixed(1)}%"></div>
          </div>
        </button>
      `;
    }).join("");

    const activeSeason = guide.seasons.find((s) => s.number === activeSeasonNum);
    if (!activeSeason) {
      panel.hidden = true;
      return;
    }

    panel.hidden = false;
    const airedCount = activeSeason.episodes.filter((e) => e.aired).length;
    const seenInSeason = activeSeason.episodes.filter((e) => e.aired && watchedSet.has(e.id)).length;
    $("activeSeasonTitle").textContent = `Season ${activeSeason.number}`;
    $("activeSeasonMeta").textContent = `${seenInSeason} of ${airedCount} aired episodes watched`;

    $("episodeList").innerHTML = activeSeason.episodes.map((ep) => {
      const checked = watchedSet.has(ep.id);
      const meta = [];
      if (ep.airdate) meta.push(ep.airdate);
      if (ep.runtime) meta.push(`${ep.runtime} min`);
      const xKey = `${item.id}:S${activeSeason.number}E${ep.number}`;
      const xLink = CROSSOVER_LINKS[xKey];
      const targetItem = xLink
        ? (items.find((it) => it.id === xLink.targetId) || (xLink.targetTitle ? items.find((it) => normImportTitle(it.title) === normImportTitle(xLink.targetTitle)) : null))
        : null;
      const xEpCode = xLink ? `S${String(xLink.season).padStart(2, "0")}E${String(xLink.ep).padStart(2, "0")}` : "";
      const xBtnHtml = xLink
        ? (targetItem
            ? `<button class="crossover-link-btn" type="button" data-crossover-target="${escapeHtml(targetItem.id)}" data-crossover-season="${xLink.season}" data-crossover-ep="${xLink.ep}">
                ↪ ${escapeHtml(xLink.label)}: continues in ${escapeHtml(targetItem.title)} ${xEpCode}
              </button>`
            : `<span class="crossover-link-btn external" title="Not in your library yet">
                ↪ ${escapeHtml(xLink.label)}: continues in ${escapeHtml(xLink.targetTitle || xLink.targetId)} ${xEpCode} <small>(not in library)</small>
              </span>`)
        : "";
      return `
        <article class="episode-row ${checked ? "watched" : ""}" data-ep-row-id="${ep.id}" data-ep-s="${activeSeason.number}" data-ep-n="${ep.number}">
          <div class="episode-num">
            E${String(ep.number).padStart(2, "0")}
            <small>#${ep.globalNumber}</small>
          </div>
          <div class="episode-body">
            <div class="episode-title-row">
              <span class="episode-title">${escapeHtml(ep.name)}</span>
              ${!ep.aired ? `<span class="air-pill air-upcoming">Upcoming</span>` : ""}
              ${meta.length ? `<span class="episode-meta">${escapeHtml(meta.join(" · "))}</span>` : ""}
            </div>
            <p class="episode-desc">${escapeHtml(ep.summary)}</p>
            ${xBtnHtml}
          </div>
          <label class="ep-switch" title="${checked ? "Mark as unwatched" : "Mark as watched"}">
            <input type="checkbox" data-ep-toggle-id="${ep.id}" ${checked ? "checked" : ""}>
            <span class="ep-slider" aria-hidden="true"></span>
            <span class="ep-switch-label">${checked ? "Watched" : "Pending"}</span>
          </label>
        </article>
      `;
    }).join("") + (() => {
      const seasonCont = FRANCHISE_CONTINUATIONS[`${item.id}:S${activeSeason.number}`];
      const isLastSeason = activeSeason.number === guide.seasons[guide.seasons.length - 1].number;
      const cont = seasonCont || (isLastSeason ? FRANCHISE_CONTINUATIONS[item.id] : null);
      if (!cont) return "";
      const nextSeries = items.find((it) => it.id === cont.targetId);
      if (!nextSeries) return "";
      return `
        <div class="series-continuation-bar">
          <span class="series-continuation-text">${escapeHtml(cont.note)} <strong>${escapeHtml(nextSeries.title)}</strong> (S${String(cont.season).padStart(2, "0")}E${String(cont.ep).padStart(2, "0")})</span>
          <button class="btn btn-sm btn-primary" type="button" data-crossover-target="${escapeHtml(cont.targetId)}" data-crossover-season="${cont.season}" data-crossover-ep="${cont.ep}">Open ${escapeHtml(nextSeries.title)}</button>
        </div>
      `;
    })();

    // Scroll & highlight crossover destination episode if navigated via link
    if (pendingJumpTarget && pendingJumpTarget.itemId === item.id && pendingJumpTarget.season === activeSeason.number) {
      const targetEpNum = pendingJumpTarget.ep;
      pendingJumpTarget = null;
      requestAnimationFrame(() => {
        const row = document.querySelector(`[data-ep-s="${activeSeason.number}"][data-ep-n="${targetEpNum}"]`);
        if (row) {
          row.scrollIntoView({ behavior: "smooth", block: "center" });
          row.classList.add("highlight-next");
          setTimeout(() => row.classList.remove("highlight-next"), 2600);
        }
      });
    }
  }

  // === BATCH LIST IMPORT (TXT / CSV / JSON, non-destructive duplicate check) ===
  let pendingBatchImportEntries = [];

  function normImportTitle(str) {
    return String(str || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function parseCsvLine(line) {
    const out = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; }
        else inQuotes = !inQuotes;
      } else if (ch === "," && !inQuotes) {
        out.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  }

  function mapImportCategory(val, fallback) {
    const v = String(val || "").trim().toLowerCase();
    if (!v) return fallback;
    if (/^(movie|film|pelicula|película)/.test(v)) return "movie";
    if (/^(doc|documentary|documental|docuseries)/.test(v)) return "doc";
    if (/^(anime|ova|ona)/.test(v)) return "anime";
    if (/^(tv|series|show|serie)/.test(v)) return "tv";
    return fallback;
  }

  function mapImportStatus(val, fallback) {
    const v = String(val || "").trim().toLowerCase();
    if (!v) return fallback;
    if (/^(completed|complete|done|watched|completado|visto)/.test(v)) return "completed";
    if (/^(watching|in progress|viendo|en progreso)/.test(v)) return "watching";
    if (/^(paused|on hold|pausado)/.test(v)) return "paused";
    if (/^(pending|plan|planned|pendiente)/.test(v)) return "pending";
    return fallback;
  }

  function buildImportItem(raw, defaults, idx) {
    const title = String(raw.title || raw.name || "").trim();
    if (!title) return null;
    const category = mapImportCategory(raw.category || raw.type, defaults.category);
    const status = mapImportStatus(raw.status, defaults.status);
    const rawFranchise = String(raw.franchise ?? defaults.franchise ?? "").trim();
    const franchise = rawFranchise || detectFranchiseForTitle(title);
    const isMovie = category === "movie";
    const totalEp = isMovie ? 1 : Math.max(0, Number(raw.totalEpisodes ?? raw.episodes ?? 0) || 0);
    const watchedEp = status === "completed" && totalEp > 0
      ? totalEp
      : Math.max(0, Number(raw.watchedEpisodes ?? raw.watched ?? (isMovie && status === "completed" ? 1 : 0)) || 0);
    const minutes = raw.minutesPerEpisode ?? raw.minutes ?? raw.runtime ?? (isMovie ? 100 : (category === "anime" ? 24 : 43));
    const slug = normImportTitle(title).replace(/\s+/g, "-").slice(0, 42) || `item-${idx}`;
    const id = raw.id && typeof raw.id === "string" && !raw.id.includes("/")
      ? raw.id
      : `imp-${slug}-${Date.now().toString(36).slice(-4)}${idx}`;

    return {
      id,
      title,
      originalTitle: String(raw.originalTitle || "").trim(),
      category,
      franchise,
      seasons: isMovie ? 0 : Math.max(0, Number(raw.seasons ?? 1) || 0),
      totalEpisodes: totalEp,
      watchedEpisodes: Math.min(totalEp || watchedEp, watchedEp),
      minutesPerEpisode: Number.isFinite(Number(minutes)) && Number(minutes) > 0 ? Number(minutes) : null,
      status,
      airYears: String(raw.airYears || "").trim(),
      backupHdd: false,
      rating: Math.max(0, Math.min(5, Number(raw.rating) || 0)),
      lastEpisode: String(raw.lastEpisode || "").trim(),
      notes: String(raw.notes || "Imported from file.").trim(),
      updatedAt: new Date().toISOString()
    };
  }

  function parseImportListFile(fileName, text, defaults) {
    const ext = String(fileName || "").toLowerCase().split(".").pop();
    const rawEntries = [];
    const cleanText = String(text || "").replace(/^\uFEFF/, "").trim();
    if (!cleanText) return [];

    if (ext === "json") {
      const parsed = JSON.parse(cleanText);
      const arr = Array.isArray(parsed) ? parsed : (Array.isArray(parsed?.items) ? parsed.items : []);
      arr.forEach((entry) => {
        if (typeof entry === "string") rawEntries.push({ title: entry });
        else if (entry && typeof entry === "object") rawEntries.push(entry);
      });
    } else if (ext === "csv") {
      const lines = cleanText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (!lines.length) return [];
      const firstCols = parseCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ""));
      const hasHeader = firstCols.some((h) => ["title", "name", "titulo", "category", "franchise", "status", "episodes"].includes(h));
      const startRow = hasHeader ? 1 : 0;
      for (let r = startRow; r < lines.length; r++) {
        const cols = parseCsvLine(lines[r]);
        if (!cols.length || !cols[0]) continue;
        if (hasHeader) {
          const obj = {};
          firstCols.forEach((h, ci) => {
            const val = cols[ci] ?? "";
            if (h === "title" || h === "name" || h === "titulo") obj.title = val;
            else if (h === "category" || h === "type" || h === "categoria") obj.category = val;
            else if (h === "franchise" || h === "franquicia") obj.franchise = val;
            else if (h === "status" || h === "estado") obj.status = val;
            else if (h === "totalepisodes" || h === "episodes" || h === "episodios") obj.totalEpisodes = val;
            else if (h === "watchedepisodes" || h === "watched" || h === "vistos") obj.watchedEpisodes = val;
            else if (h === "minutesperepisode" || h === "minutes" || h === "runtime") obj.minutesPerEpisode = val;
            else if (h === "seasons" || h === "temporadas") obj.seasons = val;
            else if (h === "airyears" || h === "years" || h === "year") obj.airYears = val;
            else if (h === "notes" || h === "notas") obj.notes = val;
            else if (h === "id") obj.id = val;
          });
          rawEntries.push(obj);
        } else {
          rawEntries.push({ title: cols[0] });
        }
      }
    } else {
      // .txt: split by newlines AND semicolons (;)
      cleanText.split(/\r?\n/).forEach((line) => {
        const trimmedLine = line.trim();
        if (!trimmedLine || trimmedLine.startsWith("#")) return;
        trimmedLine.split(";").forEach((part) => {
          const t = part.trim();
          if (t) rawEntries.push({ title: t });
        });
      });
    }

    return rawEntries
      .map((entry, idx) => buildImportItem(entry, defaults, idx))
      .filter(Boolean);
  }

  async function previewBatchListImport() {
    const fileInput = $("batchListFileInput");
    const previewEl = $("batchImportPreview");
    const runBtn = $("btnRunBatchListImport");
    const clearBtn = $("btnClearBatchListImport");
    const file = fileInput?.files?.[0];
    if (!file) {
      pendingBatchImportEntries = [];
      previewEl.hidden = true;
      runBtn.disabled = true;
      clearBtn.hidden = true;
      return;
    }

    const batchFranSel = $("batchDefaultFranchise")?.value || "";
    const batchFranVal = batchFranSel === "__new__"
      ? ($("batchNewFranchise")?.value || "").trim()
      : batchFranSel.trim();
    const defaults = {
      category: $("batchDefaultCategory")?.value || "anime",
      franchise: batchFranVal,
      status: $("batchDefaultStatus")?.value || "pending"
    };

    try {
      const text = await file.text();
      const parsed = parseImportListFile(file.name, text, defaults);
      const existingIds = new Set(items.map((i) => i.id));
      const existingNorms = new Set(items.map((i) => normImportTitle(i.title)));
      const seenInFile = new Set();

      const toAdd = [];
      const skipped = [];

      parsed.forEach((entry) => {
        const norm = normImportTitle(entry.title);
        if (!norm) return;
        if (existingIds.has(entry.id) || existingNorms.has(norm) || seenInFile.has(norm)) {
          skipped.push(entry.title);
          return;
        }
        seenInFile.add(norm);
        toAdd.push(entry);
      });

      pendingBatchImportEntries = toAdd;
      clearBtn.hidden = false;
      runBtn.disabled = toAdd.length === 0;
      runBtn.textContent = toAdd.length > 0 ? `Import ${toAdd.length} new titles` : "No new titles to import";
      previewEl.hidden = false;
      previewEl.innerHTML = `
        <div><strong>${escapeHtml(file.name)}</strong> · Found <strong>${parsed.length}</strong> titles: <strong>${toAdd.length}</strong> new, <strong>${skipped.length}</strong> skipped (already exist or duplicate in file).</div>
        ${skipped.length ? `<div class="batch-import-skipped"><strong>Skipped:</strong> ${escapeHtml(skipped.slice(0, 40).join(", "))}${skipped.length > 40 ? ` (+${skipped.length - 40} more)` : ""}</div>` : ""}
      `;
    } catch (err) {
      pendingBatchImportEntries = [];
      runBtn.disabled = true;
      clearBtn.hidden = false;
      previewEl.hidden = false;
      previewEl.innerHTML = `<span style="color:#fca5a5">Could not parse file: ${escapeHtml(err?.message || "invalid format")}</span>`;
    }
  }

  function executeBatchListImport() {
    if (!pendingBatchImportEntries.length) return;
    const existingIds = new Set(items.map((i) => i.id));
    const existingNorms = new Set(items.map((i) => normImportTitle(i.title)));
    const added = [];

    pendingBatchImportEntries.forEach((entry) => {
      const norm = normImportTitle(entry.title);
      if (existingIds.has(entry.id) || existingNorms.has(norm)) return;
      unrecordDeletedId(entry.id);
      items.push(entry);
      existingIds.add(entry.id);
      existingNorms.add(norm);
      added.push(entry);
    });

    if (!added.length) {
      showToast("No new titles to add (all already exist).");
      clearBatchListImport();
      return;
    }

    saveItems(`Imported ${added.length} titles`);
    if (AUTO_CLOUD_SYNC_ENABLED && window.FollowSeriesCloud && window.FollowSeriesCloud.isConnected() && !cloudQuotaExhausted) {
      window.FollowSeriesCloud.pushAllItems(added).catch(() => {});
    }
    populateFranchiseFilters();
    renderCurrentView();
    showToast(`Added ${added.length} new titles (existing titles untouched).`);
    clearBatchListImport();
  }

  function clearBatchListImport() {
    pendingBatchImportEntries = [];
    if ($("batchListFileInput")) $("batchListFileInput").value = "";
    if ($("batchImportPreview")) $("batchImportPreview").hidden = true;
    if ($("btnRunBatchListImport")) {
      $("btnRunBatchListImport").disabled = true;
      $("btnRunBatchListImport").textContent = "Import new titles";
    }
    if ($("btnClearBatchListImport")) $("btnClearBatchListImport").hidden = true;
  }

  // === FIX MATCH MODAL & SEASON SCOPE ===
  let lastFixMatchResults = [];

  function openFixMatchModal() {
    const item = items.find((i) => i.id === detailItemId);
    if (!item) return;
    $("fixMatchBackdrop").hidden = false;
    $("fixMatchModal").hidden = false;
    $("fixMatchQuery").value = item.title || "";
    populateFranchiseFilters();
    $("fixMatchFranchise").value = item.franchise || "";
    if ($("fixMatchNewFranchise")) {
      $("fixMatchNewFranchise").value = "";
      $("fixMatchNewFranchise").hidden = true;
    }
    const curScope = Array.isArray(item.seasonScope) ? item.seasonScope : (TVMAZE_SEASON_SCOPES[item.id]?.seasons || []);
    $("fixMatchSeasonScope").value = formatSeasonScope(curScope);
    $("fixMatchStatus").hidden = true;
    $("fixMatchResults").innerHTML = "";
    $("fixMatchQuery").focus();
    runFixMatchSearch();
  }

  function closeFixMatchModal() {
    const bp = $("fixMatchBackdrop");
    const m = $("fixMatchModal");
    if (bp) bp.hidden = true;
    if (m) m.hidden = true;
  }

  function saveFranchiseFromModal() {
    const item = items.find((i) => i.id === detailItemId);
    if (!item) return;
    const selVal = $("fixMatchFranchise").value || "";
    const val = selVal === "__new__"
      ? ($("fixMatchNewFranchise")?.value || "").trim()
      : selVal.trim();
    if (selVal === "__new__" && !val) {
      showToast("Enter a name for the new franchise.");
      $("fixMatchNewFranchise")?.focus();
      return;
    }
    item.franchise = val;
    item.updatedAt = new Date().toISOString();
    saveItems("Franchise updated");
    syncItemToCloud(item);
    populateFranchiseFilters();
    $("fixMatchFranchise").value = val;
    if ($("fixMatchNewFranchise")) {
      $("fixMatchNewFranchise").value = "";
      $("fixMatchNewFranchise").hidden = true;
    }
    renderDetailView();
    showToast(val ? `Added to "${val}" franchise.` : "Removed from franchise.");
  }

  function saveSeasonScopeFromModal() {
    const item = items.find((i) => i.id === detailItemId);
    if (!item) return;
    const raw = $("fixMatchSeasonScope").value;
    const parsed = parseSeasonScopeInput(raw);
    if (parsed) item.seasonScope = parsed;
    else delete item.seasonScope;
    item.updatedAt = new Date().toISOString();
    episodeGuideCache.delete(item.id);
    if (useIndexedDB && window.FollowSeriesDB) {
      window.FollowSeriesDB.deleteGuide?.(item.id)?.catch?.(() => {});
    }
    saveItems("Season scope updated");
    syncItemToCloud(item);
    closeFixMatchModal();
    showToast(parsed ? `Season scope set to ${formatSeasonScope(parsed)}.` : "Season scope cleared (all seasons).");
    loadEpisodeGuide(item.id, { force: true, trustSavedId: true });
  }

  async function runFixMatchSearch() {
    const q = ($("fixMatchQuery").value || "").trim();
    const statusEl = $("fixMatchStatus");
    const resEl = $("fixMatchResults");
    if (q.length < 2) {
      statusEl.hidden = false;
      statusEl.textContent = "Type at least 2 characters to search.";
      return;
    }
    statusEl.hidden = false;
    statusEl.classList.remove("error");
    statusEl.textContent = `Searching TVMaze, AniList & IMDb for "${q}"...`;
    resEl.innerHTML = Array.from({ length: 3 }).map(() => `<div class="skel skel-row"></div>`).join("");

    try {
      const results = [];
      const [tvRes, cmSeriesRes, cmRes] = await Promise.allSettled([
        fetch(`https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`).then((r) => r.json()),
        fetch(`https://v3-cinemeta.strem.io/catalog/series/top/search=${encodeURIComponent(q)}.json`).then((r) => r.json()),
        fetch(`https://v3-cinemeta.strem.io/catalog/movie/top/search=${encodeURIComponent(q)}.json`).then((r) => r.json())
      ]);
      if (tvRes.status === "fulfilled" && Array.isArray(tvRes.value)) {
        tvRes.value.slice(0, 8).forEach((entry) => {
          const s = entry.show;
          if (!s) return;
          results.push({
            source: "tvmaze",
            id: s.id,
            mediaType: "series",
            category: (s.genres || []).includes("Anime") ? "anime" : ((s.genres || []).includes("Documentary") ? "doc" : "tv"),
            title: s.name,
            year: s.premiered ? s.premiered.slice(0, 4) : "",
            sub: `TVMaze · ${s.status || "Unknown"}${s.network?.name ? " · " + s.network.name : ""}`,
            posterUrl: s.image?.medium || s.image?.original || ""
          });
        });
      }
      if (cmSeriesRes.status === "fulfilled" && Array.isArray(cmSeriesRes.value?.metas)) {
        cmSeriesRes.value.metas.slice(0, 6).forEach((m) => {
          results.push({
            source: "cinemeta",
            id: m.id,
            mediaType: "series",
            category: "series",
            title: m.name,
            year: m.releaseInfo || "",
            sub: `IMDb Series · ${m.id}`,
            posterUrl: m.poster || ""
          });
        });
      }
      if (cmRes.status === "fulfilled" && Array.isArray(cmRes.value?.metas)) {
        cmRes.value.metas.slice(0, 6).forEach((m) => {
          results.push({
            source: "cinemeta",
            id: m.id,
            mediaType: "movie",
            category: "movie",
            title: m.name,
            year: m.releaseInfo || "",
            sub: `IMDb Movie · ${m.id}`,
            posterUrl: m.poster || ""
          });
        });
      }
      // Deduplicate series across TVMaze & IMDb Series (prefer TVMaze, enrich missing year/poster from IMDb)
      const deduped = [];
      const seenByKey = new Map();
      results.forEach((r) => {
        const key = `${r.mediaType || "series"}:${normImportTitle(r.title)}`;
        if (seenByKey.has(key)) {
          const existing = seenByKey.get(key);
          if (!existing.year && r.year) existing.year = r.year;
          if (!existing.posterUrl && r.posterUrl) existing.posterUrl = r.posterUrl;
          return;
        }
        seenByKey.set(key, r);
        deduped.push(r);
      });

      lastFixMatchResults = deduped;
      if (!deduped.length) {
        statusEl.textContent = `No matches found for "${q}".`;
        resEl.innerHTML = "";
        return;
      }
      statusEl.hidden = true;
      resEl.innerHTML = deduped.map((r, idx) => {
        const initials = escapeHtml((r.title || "?").slice(0, 2));
        return `
        <div class="add-result-card">
          ${r.posterUrl ? `<img class="add-result-thumb" src="${escapeHtml(r.posterUrl)}" alt="" onerror="this.outerHTML='<div class=\\'add-result-fallback\\'>${initials}</div>'">` : `<div class="add-result-fallback">${initials}</div>`}
          <div class="add-result-body">
            <div class="add-result-title">${escapeHtml(r.title)} ${r.year ? `<span class="title-sub">(${escapeHtml(r.year)})</span>` : ""}</div>
            <div class="add-result-meta">${escapeHtml(r.sub)}</div>
          </div>
          <button class="btn btn-sm btn-primary" type="button" data-fix-pick-idx="${idx}">Use match</button>
        </div>
      `;
      }).join("");
    } catch (err) {
      statusEl.classList.add("error");
      statusEl.textContent = "Search failed. Check your connection.";
      resEl.innerHTML = "";
    }
  }

  function applyFixMatchResult(idx) {
    const item = items.find((i) => i.id === detailItemId);
    const pick = lastFixMatchResults[idx];
    if (!item || !pick) return;
    item.externalSource = pick.source;
    item.externalId = pick.id;
    item.tvMazeId = pick.source === "tvmaze" ? pick.id : null;
    if (pick.posterUrl) item.posterUrl = pick.posterUrl;
    if (pick.source === "cinemeta" && pick.mediaType === "movie") {
      item.category = "movie";
      item.seasons = 0;
      item.totalEpisodes = 1;
    }
    const parsedScope = parseSeasonScopeInput($("fixMatchSeasonScope").value);
    if (parsedScope) item.seasonScope = parsedScope;
    else delete item.seasonScope;
    item.updatedAt = new Date().toISOString();
    episodeGuideCache.delete(item.id);
    if (useIndexedDB && window.FollowSeriesDB) {
      window.FollowSeriesDB.deleteGuide?.(item.id)?.catch?.(() => {});
    }
    saveItems("Match updated");
    syncItemToCloud(item);
    closeFixMatchModal();
    showToast(`Linked to "${pick.title}" (${pick.source}).`);
    if (item.category === "movie") {
      renderDetailView();
      loadMovieMetadata(item.id);
    } else {
      renderDetailView();
      loadEpisodeGuide(item.id, { force: true, trustSavedId: true });
    }
  }

  function markNextEpisodeWatchedShortcut() {
    const item = items.find((i) => i.id === detailItemId);
    const guide = episodeGuideCache.get(detailItemId);
    if (!item || !guide || item.category === "movie") return;
    const watchedSet = new Set(Array.isArray(item.watchedEpIds) ? item.watchedEpIds : []);
    for (const s of guide.seasons) {
      for (const ep of s.episodes) {
        if (ep.aired && !watchedSet.has(ep.id)) {
          activeSeasonNum = s.number;
          toggleEpisodeWatched(ep.id, true);
          showToast(`Marked S${String(s.number).padStart(2, "0")}E${String(ep.number).padStart(2, "0")} watched.`);
          return;
        }
      }
    }
    showToast("All aired episodes are already watched!");
  }

  init();
})();
