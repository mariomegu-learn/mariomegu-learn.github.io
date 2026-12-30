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
  const { fmtNum, fmtHours, escapeHtml, stripHtml, toNetRuntime, parseSeasonScopeInput, formatSeasonScope, parseFranchises, formatFranchises, computeMetrics } = window.WatchlogUtils;
  const $ = (id) => document.getElementById(id);
  const LIBRARY_PREFS_KEY = "watchlog_library_prefs_v1";

  // Module bindings: api.js (metadata & guides), views.js (rendering), modals.js (overlays & importer)
  const {
    TVMAZE_SEASON_SCOPES,
    SEARCH_QUERY_ALIASES,
    mapTvMazeStatus,
    mapAniListStatus,
    formatAirYears,
    getAniListAiredCount,
    computeTvMazeAiredBreakdown,
    computeOfficialAvgRuntime,
    getTvMazeSeasonScope,
    getPokemonSeasonNumber,
    getCleanSearchQuery,
    pickBestTvMazeShow,
    resolveTvMazeIdForItem,
    fetchItemUpdate,
    pickBestCinemetaMovie,
    fetchMovieMetadataPatch,
    loadCinemetaSeriesGuide
  } = window.WatchlogApi;

  const views = window.createWatchlogViews({
    CAT_LABELS,
    STATUS_LABELS,
    AIR_LABELS,
    LIBRARY_PREFS_KEY,
    CROSSOVER_LINKS,
    FRANCHISE_CONTINUATIONS,
    episodeGuideCache,
    getItems: () => items,
    getStats,
    getFranchises,
    inferStatus,
    getCurrentView: () => currentView,
    getCatalogLayout: () => catalogLayout,
    setCatalogLayout: (v) => { catalogLayout = v; },
    getDetailItemId: () => detailItemId,
    getActiveSeasonNum: () => activeSeasonNum,
    setActiveSeasonNum: (v) => { activeSeasonNum = v; },
    getPendingJumpTarget: () => pendingJumpTarget,
    setPendingJumpTarget: (v) => { pendingJumpTarget = v; },
    switchView,
    openDetailPage,
    openDrawer,
    stepEpisode,
    openAddModal: (...a) => modals.openAddModal(...a),
    openCmdPalette: (...a) => modals.openCmdPalette(...a),
    loadEpisodeGuide,
    toggleEpisodeWatched,
    setSeasonWatchedState,
    setDetailRating,
    jumpToNextEpisode,
    toggleMovieWatched,
    showToast
  });

  const {
    FRANCHISE_DETECT_RULES,
    detectFranchiseForTitle,
    autoAssignMissingFranchises,
    populateFranchiseFilters,
    populateNetworkFilters,
    saveLibraryPrefs,
    restoreLibraryPrefs,
    getFilteredItems,
    ensureSpotlightAutoPlay,
    renderSpotlightAndContinue,
    renderBentoOverview,
    renderDashboard,
    renderCatalog,
    renderQueueCard,
    renderQueue,
    renderFranchises,
    renderDetailView
  } = views;

  const modals = window.createWatchlogModals({
    CAT_LABELS,
    STATUS_LABELS,
    AIR_LABELS,
    getAutoCloudSyncEnabled: () => AUTO_CLOUD_SYNC_ENABLED,
    getCloudQuotaExhausted: () => cloudQuotaExhausted,
    unrecordDeletedId,
    syncAllMetadataLibrary,
    episodeGuideCache,
    getItems: () => items,
    getUseIndexedDB: () => useIndexedDB,
    getCurrentView: () => currentView,
    getDetailItemId: () => detailItemId,
    getFranchises,
    switchView,
    openDetailPage,
    openDrawer,
    closeDrawer,
    renderCurrentView,
    renderDetailView,
    updateNavBadges,
    populateFranchiseFilters,
    populateNetworkFilters,
    detectFranchiseForTitle,
    saveItems,
    syncItemToCloud,
    showToast,
    loadMovieMetadata,
    loadEpisodeGuide,
    exportJSON,
    syncAllLinked,
    inferStatus
  });

  const {
    openCmdPalette,
    closeCmdPalette,
    renderCmdPalette,
    runCmdPaletteItem,
    scheduleLiveAddSearch,
    updateAddModalFooter,
    openAddModal,
    closeAddModal,
    runAddSearch,
    addTitleFromSearch,
    openFixMatchModal,
    closeFixMatchModal,
    saveFranchiseFromModal,
    saveSeasonScopeFromModal,
    runFixMatchSearch,
    applyFixMatchResult,
    previewBatchListImport,
    executeBatchListImport,
    clearBatchListImport
  } = modals;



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
    if (gate) {
      const shouldShowGate = !user && state !== "connected";
      gate.hidden = !shouldShowGate;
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
    const sagasAdded = mergeSagasSeedIfMissing();
    if (sagasAdded.length > 0) {
      sagasAdded.forEach((it) => localNewer.push(it));
    }
    const dedupRemoved = deduplicateLibraryItems();
    if (dedupRemoved.length > 0 && window.FollowSeriesDB && useIndexedDB) {
      dedupRemoved.forEach((rid) => window.FollowSeriesDB.deleteGuide?.(rid)?.catch?.(() => {}));
    }
    const autoFranUpdated = autoAssignMissingFranchises();
    if (autoFranUpdated > 0) {
      populateFranchiseFilters();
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
    const seedById = new Map(seed.map((s) => [s.id, s]));

    // Self-heal any saga-mov-* remake whose release year drifted (e.g. The Mummy 2017 overwritten as 1999)
    items.forEach((it) => {
      const seedEntry = seedById.get(it.id);
      if (!seedEntry || !seedEntry.airYears) return;
      const curYr = yearOf(it.airYears);
      const expectedYr = yearOf(seedEntry.airYears);
      if (curYr && expectedYr && curYr !== expectedYr) {
        it.airYears = seedEntry.airYears;
        it.minutesPerEpisode = seedEntry.minutesPerEpisode;
        it.externalSource = null;
        it.externalId = null;
        it.posterUrl = "";
        it.summary = "";
        it.officialRating = null;
        it.updatedAt = now;
        added.push(it);
      }
    });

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

  function mergeSagasSeedIfMissing() {
    const seed = window.SAGAS_IMPORT_SEED;
    if (!Array.isArray(seed) || !seed.length) return [];
    const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const yearOf = (s) => {
      const m = String(s || "").match(/(19\d{2}|20\d{2})/);
      return m ? m[1] : "";
    };
    const deletedMap = loadDeletedMap();
    const existingIds = new Set(items.map((i) => i.id));
    const existingTitleNoYear = new Set();
    const existingTitleYear = new Set();
    items.forEach((i) => {
      const nt = norm(i.title);
      const yr = yearOf(i.airYears);
      if (yr) existingTitleYear.add(`${nt}:${yr}`);
      else existingTitleNoYear.add(nt);
    });
    const added = [];
    const now = new Date().toISOString();
    const seedById = new Map(seed.map((s) => [s.id, s]));

    // Self-heal any saga-mov-* remake whose release year drifted (e.g. The Mummy 2017 overwritten as 1999)
    items.forEach((it) => {
      const seedEntry = seedById.get(it.id);
      if (!seedEntry || !seedEntry.airYears) return;
      const curYr = yearOf(it.airYears);
      const expectedYr = yearOf(seedEntry.airYears);
      if (curYr && expectedYr && curYr !== expectedYr) {
        it.airYears = seedEntry.airYears;
        it.minutesPerEpisode = seedEntry.minutesPerEpisode;
        it.externalSource = null;
        it.externalId = null;
        it.posterUrl = "";
        it.summary = "";
        it.officialRating = null;
        it.updatedAt = now;
        added.push(it);
      }
    });

    seed.forEach((entry) => {
      const nt = norm(entry.title);
      const yr = yearOf(entry.airYears);
      // Never resurrect deleted titles, and NEVER overwrite existing records!
      if (
        deletedMap[entry.id] ||
        existingIds.has(entry.id) ||
        existingTitleNoYear.has(nt) ||
        (yr && existingTitleYear.has(`${nt}:${yr}`))
      ) {
        return;
      }
      const copy = {
        ...entry,
        seasonEpisodes: Array.isArray(entry.seasonEpisodes) ? [...entry.seasonEpisodes] : [],
        updatedAt: now
      };
      items.push(copy);
      existingIds.add(copy.id);
      if (yr) existingTitleYear.add(`${nt}:${yr}`);
      else existingTitleNoYear.add(nt);
      added.push(copy);
    });
    return added;
  }

  // Automatic anti-duplication guard: merges exact duplicates (same id, or same category+title+year)
  // while preserving the most complete record (watched progress, rating, poster, notes, externalId).
  function deduplicateLibraryItems() {
    const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const yearOf = (s) => {
      const m = String(s || "").match(/(19\d{2}|20\d{2})/);
      return m ? m[1] : "";
    };
    const score = (it) => {
      let s = 0;
      if (!String(it.id || "").startsWith("saga-mov-")) s += 40; // preserve original user/seed IDs
      if (it.watchedEpisodes > 0) s += 20 + Math.min(20, it.watchedEpisodes);
      if (Array.isArray(it.watchedEpIds) && it.watchedEpIds.length > 0) s += 25;
      if (it.rating > 0) s += 15;
      if (it.notes) s += 10;
      if (it.posterUrl) s += 8;
      if (it.externalId) s += 8;
      if (it.franchise) s += 5;
      if (it.minutesPerEpisode != null) s += 4;
      if (it.airYears) s += 3;
      return s;
    };
    const mergeMissing = (winner, loser) => {
      if (!winner.posterUrl && loser.posterUrl) winner.posterUrl = loser.posterUrl;
      if (!winner.externalId && loser.externalId) {
        winner.externalSource = loser.externalSource;
        winner.externalId = loser.externalId;
      }
      if (!winner.franchise && loser.franchise) winner.franchise = loser.franchise;
      if (!winner.airYears && loser.airYears) winner.airYears = loser.airYears;
      if (winner.minutesPerEpisode == null && loser.minutesPerEpisode != null) winner.minutesPerEpisode = loser.minutesPerEpisode;
      if (!winner.summary && loser.summary) winner.summary = loser.summary;
      if (winner.officialRating == null && loser.officialRating != null) winner.officialRating = loser.officialRating;
      if (!winner.notes && loser.notes) winner.notes = loser.notes;
      if (!winner.rating && loser.rating > 0) winner.rating = loser.rating;
    };

    const byKey = new Map();
    const removedIds = [];
    const mergeOrKeep = (map, key, it) => {
      if (!map.has(key)) {
        map.set(key, it);
        return;
      }
      const existing = map.get(key);
      if (score(it) > score(existing)) {
        mergeMissing(it, existing);
        removedIds.push(existing.id);
        map.set(key, it);
      } else {
        mergeMissing(existing, it);
        removedIds.push(it.id);
      }
    };

    // Pass 1: exact category + normalized title + release year
    items.forEach((it) => {
      if (!it || !it.id) return;
      const key = `${it.category || "tv"}:${norm(it.title)}:${yearOf(it.airYears)}`;
      mergeOrKeep(byKey, key, it);
    });

    const pass1Removed = new Set(removedIds);
    const survivors = Array.from(byKey.values()).filter((it) => !pass1Removed.has(it.id));

    // Pass 2: identical externalSource:externalId (catches aliases like "F1" vs "F1: The Movie")
    // Skip items with an explicit seasonScope (e.g. Captain Tsubasa 3 splits sharing TVMaze 4223)
    const byExtId = new Map();
    const pass2Out = [];
    survivors.forEach((it) => {
      const hasScope = (Array.isArray(it.seasonScope) && it.seasonScope.length > 0) || Boolean(TVMAZE_SEASON_SCOPES[it.id]);
      if (it.externalSource && it.externalId && !hasScope) {
        const extKey = `${it.category || "tv"}:${String(it.externalSource).toLowerCase()}:${String(it.externalId).toLowerCase()}`;
        mergeOrKeep(byExtId, extKey, it);
      } else {
        pass2Out.push(it);
      }
    });

    if (removedIds.length > 0) {
      const removedSet = new Set(removedIds);
      items = [...Array.from(byExtId.values()), ...pass2Out].filter((it) => !removedSet.has(it.id));
    }
    return removedIds;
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
          const sagasAdded = mergeSagasSeedIfMissing();
          const dedupRemoved = deduplicateLibraryItems();
          const franFilled = autoAssignMissingFranchises();
          if (cleaned || pkMerge.changed || tsubasaSplit.length > 0 || postRemoved.length > 0 || nfAdded.length > 0 || sagasAdded.length > 0 || dedupRemoved.length > 0 || franFilled > 0) {
            await db.replaceAllItems(items);
          }
          return;
        }
        // Auto-migrate from legacy localStorage if present
        const legacy = loadItems();
        items = legacy;
        applyCleanSeedTitles();
        mergeNetflixSeedIfMissing();
        mergeSagasSeedIfMissing();
        deduplicateLibraryItems();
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
      const tags = parseFranchises(item.franchise);
      if (!tags.length) return;
      const m = computeMetrics(item);
      tags.forEach((name) => {
        if (!map.has(name)) {
          map.set(name, { name, items: [], watchedMin: 0, remainingMin: 0, completed: 0, total: 0 });
        }
        const group = map.get(name);
        group.items.push(item);
        group.watchedMin += m.watchedMin;
        group.remainingMin += m.remainingMin;
        group.total += 1;
        if (m.remaining === 0 && m.total > 0) group.completed += 1;
      });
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

  // Quick +1 / -1 episode update
  function stepEpisode(id, delta) {
    const item = items.find((i) => i.id === id);
    if (!item) return;
    const total = Math.max(0, Number(item.totalEpisodes) || 0);
    const next = Math.min(total, Math.max(0, (Number(item.watchedEpisodes) || 0) + delta));
    if (next === item.watchedEpisodes) return;
    const now = new Date().toISOString();
    item.watchedEpisodes = next;
    item.status = inferStatus(item);
    item.lastWatchedAt = now;
    item.updatedAt = now;
    saveItems("Changes saved");
    syncItemToCloud(item);
    views.setSpotlightIndex(0);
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

    try {
      localStorage.setItem("watchlog_auto_ep_sync_at", String(Date.now()));
    } catch (_) {}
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
    const AUTO_EP_SYNC_KEY = "watchlog_auto_ep_sync_at";
    const now = Date.now();
    if (onlyDue) {
      const lastGlobal = Number(localStorage.getItem(AUTO_EP_SYNC_KEY) || 0) || 0;
      if (lastGlobal > 0 && (now - lastGlobal) < SYNC_INTERVAL_MS) {
        return;
      }
    }
    const candidates = items.filter((i) => {
      if (!i.externalSource || !i.externalId) return false;
      // Only TVMaze / AniList series have aired episodes to poll (skip movies & Cinemeta entries)
      if (i.category === "movie" || (i.externalSource !== "tvmaze" && i.externalSource !== "anilist")) return false;
      if (!onlyDue) return true;
      if (i.airStatus === "ended") return false;
      const last = i.lastSyncedAt ? Date.parse(i.lastSyncedAt) : 0;
      return !last || (now - last) >= SYNC_INTERVAL_MS;
    });

    if (!candidates.length) {
      if (onlyDue) {
        try { localStorage.setItem(AUTO_EP_SYNC_KEY, String(now)); } catch (_) {}
      }
      if (!silent) showToast("No linked series waiting to sync.");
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
    try {
      localStorage.setItem("watchlog_auto_ep_sync_at", String(Date.now()));
    } catch (_) {}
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
        if (items[idx].watchedEpisodes !== watched) {
          payload.lastWatchedAt = payload.updatedAt;
        }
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
      const renameFranBtn = e.target.closest("[data-rename-franchise]");
      if (renameFranBtn) {
        e.stopPropagation();
        openRenameFranchiseModal(renameFranBtn.dataset.renameFranchise);
        return;
      }
      const franChip = e.target.closest("[data-fran-filter]");
      if (franChip) {
        document.querySelectorAll("[data-fran-filter]").forEach((b) => b.classList.remove("active"));
        franChip.classList.add("active");
        views.setFranchiseFilterMode(franChip.dataset.franFilter);
        return;
      }
      const movieToggleBtn = e.target.closest("#btnToggleMovieWatched");
      if (movieToggleBtn && detailItemId) {
        toggleMovieWatched();
        return;
      }
      const completeSeriesBtn = e.target.closest("#btnMarkSeriesComplete");
      if (completeSeriesBtn && detailItemId) {
        toggleSeriesComplete();
        return;
      }
      // Make entire .queue-card immediately clickable (not just the title text)
      const qCard = e.target.closest(".queue-card[data-preview-id]");
      if (qCard && !e.target.closest("button, input, label, a")) {
        openDetailPage(qCard.dataset.previewId);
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
        views.stepSpotlight(Number(spotStep.dataset.spotStep));
        return;
      }
      const spotDot = e.target.closest("[data-spot-idx]");
      if (spotDot) {
        views.setSpotlightIndex(Number(spotDot.dataset.spotIdx));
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
        modals.cancelAddSearchDebounce();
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
        const lastId = modals.getLastAddedId();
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
      // Auto-enrich multi-tag franchises on every data sync (non-destructive)
      const autoFranCount = autoAssignMissingFranchises();
      if (autoFranCount > 0) saveItems(`Auto-tagged ${autoFranCount} titles`);
      const LAST_SYNC_KEY = "watchlog_last_manual_sync_at";
      const REV_KEY = "watchlog_sync_revision";
      const lastIso = !forceAll ? (localStorage.getItem(LAST_SYNC_KEY) || "") : "";
      const lastMs = lastIso ? Date.parse(lastIso) || 0 : 0;
      const localRev = Number(localStorage.getItem(REV_KEY) || 0) || 0;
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

      // 1-read version check against users/{uid}/meta/sync
      let cloudMeta = null;
      if (typeof window.FollowSeriesCloud.getSyncMeta === "function") {
        cloudMeta = await window.FollowSeriesCloud.getSyncMeta();
      }
      const hasMeta = cloudMeta !== null;
      const cloudRev = hasMeta ? (Number(cloudMeta.revision) || 0) : 0;
      const needsPull = forceAll || !hasMeta || cloudRev > localRev;
      const needsPush = forceAll || payload.length > 0;

      if (hasMeta && !needsPull && !needsPush) {
        return { titles: 0, deletions: 0, pulledDelta: 0, revision: localRev, skippedAll: true };
      }

      // 1. Download remote changes first if cloud revision is newer
      let pulledDelta = 0;
      if (needsPull && typeof window.FollowSeriesCloud.pullAllItems === "function") {
        const snap = await window.FollowSeriesCloud.pullAllItems();
        if (snap && Array.isArray(snap.docs)) {
          const prevCount = items.length;
          handleRemoteCloudItems(snap.docs, { empty: snap.empty, isServerConfirmed: snap.isServerConfirmed });
          pulledDelta = items.length - prevCount;
        }
      }

      // 2. Upload local pending changes and bump global revision
      let nextRev = Math.max(cloudRev, localRev);
      if (needsPush && payload.length > 0) {
        await window.FollowSeriesCloud.pushAllItems(payload);
        nextRev += 1;
        if (typeof window.FollowSeriesCloud.setSyncMeta === "function") {
          await window.FollowSeriesCloud.setSyncMeta({
            revision: nextRev,
            updatedAt: new Date().toISOString(),
            count: items.length,
            source: window.location.host || "web"
          });
        }
      }

      try {
        localStorage.setItem(LAST_SYNC_KEY, new Date().toISOString());
        localStorage.setItem(REV_KEY, String(nextRev));
      } catch (_) {}
      updateNavBadges();
      renderCurrentView();
      return {
        titles: changedItems.length,
        deletions: tombstones.length,
        pulledDelta,
        revision: nextRev,
        skippedAll: !needsPush && pulledDelta === 0
      };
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
      btnSidebarSync.addEventListener("click", async (ev) => {
        if (!window.FollowSeriesCloud || !window.FollowSeriesCloud.isConnected()) {
          showToast("Sign in with Google first to sync with Firestore.");
          switchView("data");
          return;
        }
        const label = $("sidebarSyncLabel");
        btnSidebarSync.disabled = true;
        if (label) label.textContent = "Syncing...";
        try {
          const res = await runManualDatabaseSync({ forceAll: Boolean(ev.shiftKey) });
          const revTag = res.revision ? ` · v${res.revision}` : "";
          showToast(res.skippedAll
            ? `Already up to date${revTag} (${items.length} titles).`
            : `Synced${revTag}: ${res.titles} uploaded${res.deletions ? `, ${res.deletions} deletions` : ""}${res.pulledDelta ? `, ${res.pulledDelta > 0 ? "+" : ""}${res.pulledDelta} pulled` : ""} · ${items.length} total.`);
        } catch (err) {
          showToast(`Sync failed: ${err?.message || "unknown error"}`);
        } finally {
          btnSidebarSync.disabled = false;
          if (label) label.textContent = "Sync database";
        }
      });
    }
    $("btnCloudSignOut").addEventListener("click", async () => {
      await window.FollowSeriesCloud.signOut();
      if ($("authGate")) $("authGate").hidden = false;
      showToast("Signed out.");
    });
    $("btnAuthGateGoogle").addEventListener("click", async () => {
      const errEl = $("authGateError");
      const btn = $("btnAuthGateGoogle");
      errEl.hidden = true;
      btn.disabled = true;
      btn.textContent = "Opening Google Sign-In...";
      try {
        if (!window.FollowSeriesCloud) {
          await new Promise((resolve, reject) => {
            const s = document.createElement("script");
            s.src = `cloud.js?t=${Date.now()}`;
            s.onload = resolve;
            s.onerror = () => reject(new Error("Could not load cloud.js (blocked or offline). Check your connection / adblocker and reload."));
            document.head.appendChild(s);
          });
          if (typeof initCloudSync === "function") initCloudSync();
        }
        if (!window.FollowSeriesCloud || typeof window.FollowSeriesCloud.signInWithGoogle !== "function") {
          throw new Error("Cloud authentication module is unavailable. Disable adblockers for this site and reload (Ctrl+F5).");
        }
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
      const bulkCheck = e.target.closest("[data-bulk-select-id]");
      if (bulkCheck) {
        const id = bulkCheck.dataset.bulkSelectId;
        views.toggleSelectedId(id, bulkCheck.checked);
        const row = bulkCheck.closest("tr, .queue-card");
        if (row) row.classList.toggle("is-selected", bulkCheck.checked);
        return;
      }
      const toggle = e.target.closest("[data-ep-toggle-id]");
      if (toggle) {
        const rawId = toggle.dataset.epToggleId;
        const parsedId = /^\d+$/.test(rawId) ? Number(rawId) : rawId;
        toggleEpisodeWatched(parsedId, toggle.checked);
      }
    });

    // Franchises toolbar search & sort
    const franSearch = $("franchiseSearchInput");
    if (franSearch) franSearch.addEventListener("input", () => renderFranchises());
    const franSort = $("franchiseSortSelect");
    if (franSort) franSort.addEventListener("change", () => renderFranchises());

    // Netflix-style Hover Preview Card (desktop pointer only)
    initNetflixHoverPreview();

    // Language toggle (EN / ES)
    const syncLangLabels = () => {
      if (!window.WatchlogI18n) return;
      const lbls = window.WatchlogI18n.getLabels();
      Object.assign(CAT_LABELS, lbls.cat);
      Object.assign(STATUS_LABELS, lbls.status);
      Object.assign(AIR_LABELS, lbls.air);
    };
    const btnLangToggle = $("btnLangToggle");
    const btnLangToggleMobile = $("btnLangToggleMobile");
    if (btnLangToggle) btnLangToggle.addEventListener("click", () => window.WatchlogI18n?.toggleLang());
    if (btnLangToggleMobile) btnLangToggleMobile.addEventListener("click", () => window.WatchlogI18n?.toggleLang());
    window.addEventListener("watchlog:langchange", () => {
      syncLangLabels();
      updateNavBadges();
      populateFranchiseFilters();
      renderCurrentView();
      if (window.WatchlogI18n) window.WatchlogI18n.applyDomTranslations(document);
    });
    syncLangLabels();
    if (window.WatchlogI18n) window.WatchlogI18n.applyDomTranslations(document);

    // Library Bulk Actions
    const btnToggleBulkEdit = $("btnToggleBulkEdit");
    if (btnToggleBulkEdit) btnToggleBulkEdit.addEventListener("click", () => views.toggleBulkEditMode());
    const catalogSelectAll = $("catalogSelectAll");
    if (catalogSelectAll) {
      catalogSelectAll.addEventListener("change", (e) => {
        if (e.target.checked) views.selectAllVisible();
        else views.clearSelection();
      });
    }
    const btnBulkSelectAll = $("btnBulkSelectAll");
    if (btnBulkSelectAll) btnBulkSelectAll.addEventListener("click", () => views.selectAllVisible());
    const btnBulkClear = $("btnBulkClear");
    if (btnBulkClear) btnBulkClear.addEventListener("click", () => views.clearSelection());
    const btnBulkAssignFranchise = $("btnBulkAssignFranchise");
    if (btnBulkAssignFranchise) btnBulkAssignFranchise.addEventListener("click", openBulkFranchiseModal);
    const btnBulkMarkWatched = $("btnBulkMarkWatched");
    if (btnBulkMarkWatched) btnBulkMarkWatched.addEventListener("click", bulkMarkSelectedWatched);
    const btnBulkDelete = $("btnBulkDelete");
    if (btnBulkDelete) btnBulkDelete.addEventListener("click", bulkDeleteSelected);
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
      modals.resetCmdPaletteActive();
      renderCmdPalette();
    });
    $("cmdPaletteInput").addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        modals.moveCmdPaletteActive(1);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        modals.moveCmdPaletteActive(-1);
      } else if (e.key === "Enter") {
        e.preventDefault();
        modals.runActiveCmdPaletteItem();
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
        const best = pickBestCinemetaMovie(metas, item);
        if (!best?.id) {
          setDetailGuideStatus("");
          return;
        }
        imdbId = best.id;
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
      if (window.WatchlogApi?.buildCinemetaCastList) {
        const castList = window.WatchlogApi.buildCinemetaCastList(meta);
        if (castList.length) {
          item.cast = castList;
          if (window.WatchlogApi.enrichCastPortraits) {
            await window.WatchlogApi.enrichCastPortraits(item.cast);
          }
        }
      } else if (Array.isArray(meta.cast) && meta.cast.length) {
        item.cast = meta.cast.slice(0, 12).map((name) => ({ name: String(name), character: "Cast", image: "" }));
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

      const res = await fetch(`https://api.tvmaze.com/shows/${showId}?embed[]=episodes&embed[]=cast&embed[]=seasons`);
      if (!res.ok) throw new Error(`TVMaze HTTP ${res.status}`);
      const detail = await res.json();
      const allRawEps = detail._embedded?.episodes || [];
      const rawSeasonsMeta = detail._embedded?.seasons || [];
      const rawCast = detail._embedded?.cast || [];
      const seasonsMeta = {};
      rawSeasonsMeta.forEach((s) => {
        if (!s || !s.number) return;
        seasonsMeta[s.number] = {
          number: s.number,
          summary: stripHtml(s.summary) || "",
          premiereDate: s.premiereDate || "",
          endDate: s.endDate || "",
          image: s.image?.medium || s.image?.original || ""
        };
      });
      const seenCast = new Set();
      const cast = [];
      rawCast.forEach((entry) => {
        const name = entry?.person?.name || "";
        if (!name || seenCast.has(name)) return;
        seenCast.add(name);
        cast.push({
          name,
          character: entry?.character?.name || "",
          image: entry?.person?.image?.medium || entry?.person?.image?.original || ""
        });
      });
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
        seasonsMeta,
        cast: cast.slice(0, 16),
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

    const now = new Date().toISOString();
    item.watchedEpIds = Array.from(set);
    item.watchedEpisodes = Math.min(item.totalEpisodes, item.watchedEpIds.length);
    item.status = inferStatus(item);
    item.lastWatchedAt = now;
    item.updatedAt = now;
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
    const prevLastWatchedAt = item.lastWatchedAt;

    const set = new Set(prevWatchedEpIds);
    season.episodes.forEach((ep) => {
      if (!ep.aired) return;
      if (markWatched) set.add(ep.id);
      else set.delete(ep.id);
    });

    const now = new Date().toISOString();
    item.watchedEpIds = Array.from(set);
    item.watchedEpisodes = Math.min(item.totalEpisodes, item.watchedEpIds.length);
    item.status = inferStatus(item);
    item.lastWatchedAt = now;
    item.updatedAt = now;
    saveItems("Changes saved");
    syncItemToCloud(item);
    updateNavBadges();
    renderDetailView();
    showToast(markWatched ? `Season ${season.number} marked as watched.` : `Season ${season.number} unmarked.`, {
      onUndo: () => {
        item.watchedEpIds = prevWatchedEpIds;
        item.watchedEpisodes = prevWatchedCount;
        item.status = prevStatus;
        if (prevLastWatchedAt) item.lastWatchedAt = prevLastWatchedAt;
        else delete item.lastWatchedAt;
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
    const now = new Date().toISOString();
    item.watchedEpisodes = isNowWatched ? (item.totalEpisodes || 1) : 0;
    item.status = isNowWatched ? "completed" : "pending";
    item.lastWatchedAt = now;
    item.updatedAt = now;
    saveItems("Changes saved");
    syncItemToCloud(item);
    updateNavBadges();
    renderDetailView();
    showToast(isNowWatched ? `Marked "${item.title}" as watched.` : `Marked "${item.title}" as pending.`);
  }

  function openRenameFranchiseModal(sourceName) {
    if (!sourceName) return;
    const backdrop = $("renameFranchiseBackdrop");
    const modal = $("renameFranchiseModal");
    const msgEl = $("renameFranchiseMsg");
    const sel = $("renameFranchiseTargetSelect");
    const input = $("renameFranchiseNewInput");
    const newLabel = $("renameFranchiseNewLabel");
    const saveBtn = $("btnRenameFranchiseSave");
    const cancelBtn = $("btnRenameFranchiseCancel");
    if (!modal || !backdrop || !sel || !input || !saveBtn || !cancelBtn) return;

    const affected = items.filter((i) => parseFranchises(i.franchise).includes(sourceName));
    msgEl.textContent = `Move ${affected.length} ${affected.length === 1 ? "title" : "titles"} from "${sourceName}" into an existing franchise or a new name.`;

    const existingNames = getFranchises().map((f) => f.name).filter((n) => n !== sourceName);
    sel.innerHTML = `<option value="__new__">+ New name below…</option>` +
      existingNames.map((n) => `<option value="${escapeHtml(n)}">Merge into: ${escapeHtml(n)}</option>`).join("");
    sel.value = "__new__";
    input.value = sourceName;
    input.hidden = false;
    if (newLabel) newLabel.hidden = false;

    const syncInputVis = () => {
      const isNew = sel.value === "__new__";
      input.hidden = !isNew;
      if (newLabel) newLabel.hidden = !isNew;
      if (isNew) input.focus();
    };
    sel.addEventListener("change", syncInputVis);

    backdrop.hidden = false;
    modal.hidden = false;
    input.focus();
    input.select();

    const cleanup = () => {
      backdrop.hidden = true;
      modal.hidden = true;
      sel.removeEventListener("change", syncInputVis);
      saveBtn.removeEventListener("click", onSave);
      cancelBtn.removeEventListener("click", cleanup);
      backdrop.removeEventListener("click", cleanup);
      document.removeEventListener("keydown", onKey);
    };
    const onSave = () => {
      const targetName = sel.value === "__new__" ? input.value.trim() : sel.value.trim();
      if (!targetName || targetName === sourceName) {
        cleanup();
        return;
      }
      const prevIds = affected.map((i) => ({ id: i.id, franchise: i.franchise || "" }));
      const now = new Date().toISOString();
      affected.forEach((i) => {
        const nextTags = parseFranchises(i.franchise).map((t) => (t === sourceName ? targetName : t));
        i.franchise = formatFranchises(nextTags);
        i.updatedAt = now;
      });
      saveItems(`Moved ${affected.length} titles to "${targetName}"`);
      populateFranchiseFilters();
      renderCurrentView();
      cleanup();
      showToast(`Merged "${sourceName}" into "${targetName}" (${affected.length} titles).`, {
        onUndo: () => {
          prevIds.forEach(({ id, franchise }) => {
            const it = items.find((x) => x.id === id);
            if (it) {
              it.franchise = franchise;
              it.updatedAt = new Date().toISOString();
            }
          });
          saveItems("Reverted");
          populateFranchiseFilters();
          renderCurrentView();
        }
      });
    };
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        cleanup();
      }
    };

    saveBtn.addEventListener("click", onSave);
    cancelBtn.addEventListener("click", cleanup);
    backdrop.addEventListener("click", cleanup);
    document.addEventListener("keydown", onKey);
  }

  function initNetflixHoverPreview() {
    const card = $("nfHoverCard");
    if (!card) return;
    if (window.matchMedia && !window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;

    const imgSlot = $("nfHoverImgSlot");
    const ratingEl = $("nfHoverRating");
    const fillEl = $("nfHoverProgressFill");
    const titleEl = $("nfHoverTitle");
    const playBtn = $("nfHoverPlayBtn");
    const playLabel = $("nfHoverPlayLabel");
    const stepBtn = $("nfHoverStepBtn");
    const myRatingEl = $("nfHoverMyRating");
    const metaEl = $("nfHoverMeta");
    const genresEl = $("nfHoverGenres");

    let openTimer = null;
    let closeTimer = null;
    let activeId = null;
    let activeFranchise = null;

    const hideCard = () => {
      if (openTimer) { clearTimeout(openTimer); openTimer = null; }
      if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
      card.classList.remove("is-open");
      card.setAttribute("aria-hidden", "true");
      activeId = null;
      activeFranchise = null;
    };

    const scheduleHide = () => {
      if (openTimer) { clearTimeout(openTimer); openTimer = null; }
      if (closeTimer) clearTimeout(closeTimer);
      closeTimer = setTimeout(hideCard, 110);
    };

    const positionAndOpen = (target, keyCheck) => {
      const rect = target.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const cardW = Math.min(vw - 24, Math.max(360, Math.min(440, Math.round(rect.width * 1.24))));
      card.style.width = `${cardW}px`;
      const estH = 340;
      let left = rect.left + rect.width / 2 - cardW / 2;
      let top = rect.top + rect.height / 2 - estH / 2;
      left = Math.max(12, Math.min(vw - cardW - 12, left));
      top = Math.max(12, Math.min(vh - estH - 12, top));
      card.style.left = `${Math.round(left)}px`;
      card.style.top = `${Math.round(top)}px`;

      requestAnimationFrame(() => {
        if (!keyCheck()) return;
        card.classList.add("is-open");
        card.setAttribute("aria-hidden", "false");
      });
    };

    const showForTarget = (target) => {
      const franName = target.dataset.previewFranchise;
      if (franName) {
        const f = getFranchises().find((x) => x.name === franName);
        if (!f) return;
        const totalWatchedEps = f.items.reduce((acc, it) => acc + computeMetrics(it).watched, 0);
        const totalAllEps = f.items.reduce((acc, it) => acc + computeMetrics(it).total, 0);
        const totalTimeMin = f.watchedMin + f.remainingMin;
        const pct = totalTimeMin > 0
          ? (f.watchedMin / totalTimeMin) * 100
          : (totalAllEps > 0 ? (totalWatchedEps / totalAllEps) * 100 : 0);
        const isDone = f.completed === f.total && f.total > 0;
        const sortedForArt = [...f.items].sort((a, b) => computeMetrics(b).watchedMin - computeMetrics(a).watchedMin);
        let rawArt = "";
        for (const it of sortedForArt) {
          rawArt = it.posterUrl || episodeGuideCache.get(it.id)?.posterUrl || "";
          if (rawArt) break;
        }
        const hdArt = rawArt.replace("/medium_portrait/", "/original_untouched/");

        activeId = null;
        activeFranchise = f.name;
        titleEl.textContent = f.name;
        if (imgSlot) {
          imgSlot.innerHTML = hdArt
            ? `<img src="${escapeHtml(hdArt)}" alt="" loading="lazy" onerror="if(this.src!=='${escapeHtml(rawArt)}'){this.src='${escapeHtml(rawArt)}';}else{this.remove();}">`
            : "";
        }
        ratingEl.textContent = fmtHours(f.watchedMin);
        ratingEl.hidden = false;
        fillEl.style.width = `${pct.toFixed(1)}%`;
        fillEl.classList.toggle("is-done", isDone);
        playLabel.textContent = "Explore";
        stepBtn.hidden = true;
        if (myRatingEl) myRatingEl.hidden = true;

        metaEl.innerHTML = [
          `<span class="nf-meta-box">Franchise</span>`,
          `<span>${fmtNum(f.total)} ${f.total === 1 ? "Title" : "Titles"}</span>`,
          `<span>${fmtNum(f.completed)} completed</span>`,
          `<span class="nf-meta-box">${fmtNum(pct, 0)}%</span>`
        ].join("");

        const catShort = { tv: "TV", anime: "Anime", movie: "Movies", doc: "Docs" };
        const counts = { tv: 0, anime: 0, movie: 0, doc: 0 };
        f.items.forEach((it) => { if (counts[it.category] != null) counts[it.category] += 1; });
        const breakdown = Object.entries(counts).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${catShort[k]}`).join(" · ");
        genresEl.textContent = isDone ? breakdown : `${breakdown} · ${fmtHours(f.remainingMin)} left`;
        genresEl.hidden = !genresEl.textContent;

        positionAndOpen(target, () => activeFranchise === f.name);
        return;
      }

      if (views.isBulkEditMode && views.isBulkEditMode() && currentView === "catalog") return;
      const id = target.dataset.previewId;
      const item = items.find((i) => i.id === id);
      if (!item) return;

      const m = computeMetrics(item);
      const guide = episodeGuideCache.get(item.id);
      const rawArt = item.posterUrl || guide?.posterUrl || "";
      const hdArt = rawArt.replace("/medium_portrait/", "/original_untouched/");
      const isDone = m.total > 0 && m.remaining === 0;
      const isMovie = item.category === "movie";

      activeId = item.id;
      activeFranchise = null;
      titleEl.textContent = item.title || "";
      if (imgSlot) {
        imgSlot.innerHTML = hdArt
          ? `<img src="${escapeHtml(hdArt)}" alt="" loading="lazy" onerror="if(this.src!=='${escapeHtml(rawArt)}'){this.src='${escapeHtml(rawArt)}';}else{this.remove();}">`
          : "";
      }

      const rating = item.officialRating != null ? Number(item.officialRating).toFixed(1) : "";
      if (rating) {
        ratingEl.textContent = `★ ${rating}`;
        ratingEl.hidden = false;
      } else {
        ratingEl.hidden = true;
      }

      if (myRatingEl) {
        const myScore = Math.max(0, Math.min(5, Math.round(Number(item.rating) || 0)));
        if (myScore > 0) {
          const stars = "★".repeat(myScore) + `<span class="empty">${"★".repeat(5 - myScore)}</span>`;
          myRatingEl.innerHTML = `<span>You:</span> <span class="nf-my-rating-stars">${stars}</span>`;
          myRatingEl.classList.add("is-rated");
        } else {
          myRatingEl.textContent = "Not rated";
          myRatingEl.classList.remove("is-rated");
        }
        myRatingEl.hidden = false;
      }

      fillEl.style.width = `${m.pct.toFixed(1)}%`;
      fillEl.classList.toggle("is-done", isDone);

      playLabel.textContent = isMovie ? "Details" : "Episodes";
      stepBtn.hidden = false;
      stepBtn.disabled = isDone;
      stepBtn.title = isMovie ? (isDone ? "Already watched" : "Mark movie watched") : (isDone ? "All episodes watched" : "Mark +1 episode watched");

      const year = String(item.airYears || "").match(/(19\d{2}|20\d{2})/)?.[1] || "";
      const countLabel = isMovie
        ? (m.min ? `${fmtNum(m.min)} min` : "Movie")
        : `${fmtNum(m.total)} ${m.total === 1 ? "Episode" : "Episodes"}`;
      const parts = [
        `<span class="nf-meta-box">${escapeHtml(CAT_LABELS[item.category] || item.category)}</span>`,
        year ? `<span>${escapeHtml(year)}</span>` : "",
        `<span>${escapeHtml(countLabel)}</span>`,
        `<span class="nf-meta-box">${escapeHtml(STATUS_LABELS[item.status] || item.status)}</span>`
      ].filter(Boolean);
      metaEl.innerHTML = parts.join("");

      const genres = Array.isArray(item.genres) && item.genres.length ? item.genres : (guide?.genres || []);
      if (genres.length) {
        genresEl.textContent = genres.slice(0, 4).join(" · ");
        genresEl.hidden = false;
      } else if (item.franchise) {
        genresEl.textContent = item.franchise;
        genresEl.hidden = false;
      } else {
        genresEl.hidden = true;
      }

      positionAndOpen(target, () => activeId === item.id);
    };

    document.addEventListener("pointerover", (e) => {
      if (e.pointerType && e.pointerType !== "mouse") return;
      if (e.target.closest("#nfHoverCard")) {
        if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
        return;
      }
      const target = e.target.closest("[data-preview-id], [data-preview-franchise]");
      if (!target) return;
      const tId = target.dataset.previewId || null;
      const tFran = target.dataset.previewFranchise || null;
      if (((tId && tId === activeId) || (tFran && tFran === activeFranchise)) && card.classList.contains("is-open")) {
        if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
        return;
      }
      if (closeTimer) { clearTimeout(closeTimer); closeTimer = null; }
      if (openTimer) { clearTimeout(openTimer); openTimer = null; }
      const wasOpen = card.classList.contains("is-open");
      if (wasOpen) {
        card.classList.remove("is-open");
        card.setAttribute("aria-hidden", "true");
        activeId = null;
        activeFranchise = null;
        openTimer = setTimeout(() => showForTarget(target), 260);
      } else {
        openTimer = setTimeout(() => showForTarget(target), 200);
      }
    });

    document.addEventListener("pointerout", (e) => {
      const leavingPreview = e.target.closest("[data-preview-id], [data-preview-franchise], #nfHoverCard");
      if (!leavingPreview) return;
      const rel = e.relatedTarget;
      if (rel && rel.closest && (rel.closest("#nfHoverCard") || rel.closest("[data-preview-id], [data-preview-franchise]") === leavingPreview)) {
        return;
      }
      scheduleHide();
    });

    window.addEventListener("scroll", hideCard, { passive: true });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") hideCard(); });

    const openActive = () => {
      if (activeFranchise) {
        const fran = activeFranchise;
        hideCard();
        const sel = $("filterFranchise");
        if (sel) {
          populateFranchiseFilters();
          sel.value = fran;
          saveLibraryPrefs();
        }
        switchView("catalog");
        return;
      }
      if (activeId) {
        const id = activeId;
        hideCard();
        openDetailPage(id);
      }
    };

    playBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      openActive();
    });
    card.addEventListener("click", (e) => {
      if (e.target.closest("#nfHoverStepBtn")) return;
      openActive();
    });
    stepBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!activeId) return;
      const id = activeId;
      stepEpisode(id, 1);
      const item = items.find((i) => i.id === id);
      if (item) {
        const m = computeMetrics(item);
        const isDone = m.total > 0 && m.remaining === 0;
        fillEl.style.width = `${m.pct.toFixed(1)}%`;
        fillEl.classList.toggle("is-done", isDone);
        stepBtn.disabled = isDone;
      }
    });
  }

  function showConfirmDialog({ title, message, previewTitles = [], confirmLabel = "Confirm", cancelLabel = "Cancel", variant = "primary" } = {}) {
    return new Promise((resolve) => {
      const backdrop = $("confirmBackdrop");
      const modal = $("confirmModal");
      const accentEl = $("confirmModalAccent");
      const pillEl = $("confirmModalPill");
      const iconEl = $("confirmModalIcon");
      const titleEl = $("confirmModalTitle");
      const msgEl = $("confirmModalMsg");
      const itemsWrap = $("confirmModalItemsWrap");
      const itemsLabel = $("confirmModalItemsLabel");
      const itemsEl = $("confirmModalItems");
      const okBtn = $("btnConfirmOk");
      const cancelBtn = $("btnConfirmCancel");
      if (!modal || !backdrop || !okBtn || !cancelBtn) {
        resolve(window.confirm(`${title}\n\n${message}`));
        return;
      }

      const isDanger = variant === "danger";
      titleEl.textContent = title || "Confirm action";
      msgEl.textContent = message || "";
      okBtn.textContent = confirmLabel;
      cancelBtn.textContent = cancelLabel;
      okBtn.className = `btn ${isDanger ? "btn-danger" : "btn-primary"} btn-sm`;
      if (accentEl) accentEl.className = `confirm-accent ${isDanger ? "is-danger" : "is-primary"}`;
      if (pillEl) {
        pillEl.className = `confirm-pill ${isDanger ? "is-danger" : "is-primary"}`;
        pillEl.textContent = isDanger ? "Delete" : "Update";
      }
      iconEl.className = `confirm-icon ${isDanger ? "is-danger" : "is-primary"}`;
      iconEl.innerHTML = isDanger
        ? `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path><path d="M10 11v6M14 11v6"></path><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"></path></svg>`
        : `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`;

      if (previewTitles.length > 0) {
        const shown = previewTitles.slice(0, 8);
        const rem = previewTitles.length - shown.length;
        if (itemsLabel) itemsLabel.textContent = `Selected titles (${previewTitles.length})`;
        itemsEl.innerHTML = shown.map((t) => `<span class="confirm-item-chip">${escapeHtml(t)}</span>`).join("") +
          (rem > 0 ? `<span class="confirm-item-more">+${rem} more</span>` : "");
        if (itemsWrap) itemsWrap.hidden = false;
      } else {
        if (itemsWrap) itemsWrap.hidden = true;
        itemsEl.innerHTML = "";
      }

      backdrop.hidden = false;
      modal.hidden = false;
      (isDanger ? cancelBtn : okBtn).focus();

      const cleanup = (result) => {
        backdrop.hidden = true;
        modal.hidden = true;
        okBtn.removeEventListener("click", onOk);
        cancelBtn.removeEventListener("click", onCancel);
        backdrop.removeEventListener("click", onCancel);
        document.removeEventListener("keydown", onKey);
        resolve(result);
      };
      const onOk = () => cleanup(true);
      const onCancel = () => cleanup(false);
      const onKey = (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          cleanup(false);
        }
      };

      okBtn.addEventListener("click", onOk);
      cancelBtn.addEventListener("click", onCancel);
      backdrop.addEventListener("click", onCancel);
      document.addEventListener("keydown", onKey);
    });
  }

  function openBulkFranchiseModal() {
    const ids = views.getSelectedIds();
    if (!ids.length) return;
    const idSet = new Set(ids);
    const targets = items.filter((i) => idSet.has(i.id));
    if (!targets.length) return;

    const backdrop = $("bulkFranchiseBackdrop");
    const modal = $("bulkFranchiseModal");
    const msgEl = $("bulkFranchiseMsg");
    const filterInput = $("bulkTagsFilterInput");
    const gridEl = $("bulkTagsGrid");
    const newInput = $("bulkTagsNewInput");
    const summaryEl = $("bulkTagsSummary");
    const applyBtn = $("btnBulkFranchiseApply");
    const cancelBtn = $("btnBulkFranchiseCancel");
    if (!modal || !backdrop || !gridEl || !applyBtn || !cancelBtn) return;

    const isEs = window.WatchlogI18n?.getLang() === "es";
    const allTags = Array.from(new Set(items.flatMap((i) => parseFranchises(i.franchise))))
      .sort((a, b) => a.localeCompare(b, "en"));
    const pickedTags = new Set();

    msgEl.textContent = isEs
      ? `Selecciona una o varias etiquetas para aplicar a ${targets.length} ${targets.length === 1 ? "título" : "títulos"}.`
      : `Select one or more tags to apply to ${targets.length} ${targets.length === 1 ? "title" : "titles"}.`;

    filterInput.value = "";
    newInput.value = "";
    const addRadio = modal.querySelector('input[name="bulkTagMode"][value="add"]');
    if (addRadio) addRadio.checked = true;

    const getChosenTags = () => {
      const fromInput = parseFranchises(newInput.value);
      return parseFranchises([...Array.from(pickedTags), ...fromInput]);
    };

    const updateSummary = () => {
      const chosen = getChosenTags();
      const count = chosen.length;
      if (summaryEl) {
        summaryEl.textContent = isEs
          ? `${count} ${count === 1 ? "etiqueta seleccionada" : "etiquetas seleccionadas"}`
          : `${count} ${count === 1 ? "tag" : "tags"} selected`;
      }
      applyBtn.disabled = count === 0;
      applyBtn.textContent = isEs
        ? (count > 0 ? `Aplicar (${count}) a ${targets.length}` : "Aplicar etiquetas")
        : (count > 0 ? `Apply ${count} ${count === 1 ? "tag" : "tags"}` : "Apply tags");
    };

    const renderTagPills = () => {
      const q = (filterInput.value || "").trim().toLowerCase();
      const shown = q ? allTags.filter((t) => t.toLowerCase().includes(q)) : allTags;
      if (!shown.length) {
        gridEl.innerHTML = `<span class="panel-meta">${isEs ? "Sin etiquetas existentes que coincidan." : "No matching existing tags."}</span>`;
        return;
      }
      gridEl.innerHTML = shown.map((tag) => {
        const active = pickedTags.has(tag);
        return `<button type="button" class="bulk-tag-pill${active ? " active" : ""}" data-bulk-tag="${escapeHtml(tag)}" aria-pressed="${active ? "true" : "false"}">${active ? "✓ " : ""}${escapeHtml(tag)}</button>`;
      }).join("");
    };

    const onGridClick = (e) => {
      const btn = e.target.closest("[data-bulk-tag]");
      if (!btn) return;
      const tag = btn.dataset.bulkTag;
      if (pickedTags.has(tag)) pickedTags.delete(tag);
      else pickedTags.add(tag);
      renderTagPills();
      updateSummary();
    };

    const onFilterInput = () => renderTagPills();
    const onNewInput = () => updateSummary();

    const cleanup = () => {
      backdrop.hidden = true;
      modal.hidden = true;
      gridEl.removeEventListener("click", onGridClick);
      filterInput.removeEventListener("input", onFilterInput);
      newInput.removeEventListener("input", onNewInput);
      applyBtn.removeEventListener("click", onApply);
      cancelBtn.removeEventListener("click", cleanup);
      backdrop.removeEventListener("click", cleanup);
      document.removeEventListener("keydown", onKey);
    };

    const onApply = () => {
      const chosen = getChosenTags();
      if (!chosen.length) return;
      const mode = modal.querySelector('input[name="bulkTagMode"]:checked')?.value || "add";
      const snapshots = targets.map((it) => ({ id: it.id, franchise: it.franchise || "" }));
      const now = new Date().toISOString();

      targets.forEach((it) => {
        const nextList = mode === "replace"
          ? chosen
          : [...parseFranchises(it.franchise), ...chosen];
        it.franchise = formatFranchises(nextList);
        it.updatedAt = now;
      });

      saveItems(`Updated franchise tags on ${targets.length} titles`);
      populateFranchiseFilters();
      views.clearSelection();
      renderCurrentView();
      cleanup();
      showToast(
        isEs
          ? `Se aplicaron ${chosen.length} ${chosen.length === 1 ? "etiqueta" : "etiquetas"} a ${targets.length} títulos.`
          : `Applied ${chosen.length} ${chosen.length === 1 ? "tag" : "tags"} to ${targets.length} ${targets.length === 1 ? "title" : "titles"}.`,
        {
          onUndo: () => {
            snapshots.forEach((snap) => {
              const it = items.find((x) => x.id === snap.id);
              if (it) {
                it.franchise = snap.franchise;
                it.updatedAt = new Date().toISOString();
              }
            });
            saveItems("Reverted");
            populateFranchiseFilters();
            renderCurrentView();
          }
        }
      );
    };

    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        cleanup();
      }
    };

    renderTagPills();
    updateSummary();
    backdrop.hidden = false;
    modal.hidden = false;
    filterInput.focus();

    gridEl.addEventListener("click", onGridClick);
    filterInput.addEventListener("input", onFilterInput);
    newInput.addEventListener("input", onNewInput);
    applyBtn.addEventListener("click", onApply);
    cancelBtn.addEventListener("click", cleanup);
    backdrop.addEventListener("click", cleanup);
    document.addEventListener("keydown", onKey);
  }

  async function bulkMarkSelectedWatched() {
    const ids = views.getSelectedIds();
    if (!ids.length) return;
    const targets = items.filter((i) => ids.includes(i.id));
    if (!targets.length) return;
    const confirmed = await showConfirmDialog({
      title: `Mark ${targets.length} ${targets.length === 1 ? "title" : "titles"} as watched?`,
      message: "All episodes (or movies) for the selected titles will be marked as completed. You can undo right after.",
      previewTitles: targets.map((i) => i.title),
      confirmLabel: `Mark ${targets.length} watched`,
      variant: "primary"
    });
    if (!confirmed) return;

    const snapshots = targets.map((it) => ({
      id: it.id,
      watchedEpisodes: it.watchedEpisodes,
      watchedEpIds: Array.isArray(it.watchedEpIds) ? [...it.watchedEpIds] : [],
      totalEpisodes: it.totalEpisodes,
      status: it.status,
      lastWatchedAt: it.lastWatchedAt
    }));

    const now = new Date().toISOString();
    targets.forEach((item) => {
      const guide = episodeGuideCache.get(item.id);
      if (guide && Array.isArray(guide.seasons) && guide.seasons.length > 0 && item.category !== "movie") {
        const allAiredIds = [];
        guide.seasons.forEach((s) => {
          (s.episodes || []).forEach((ep) => { if (ep.aired) allAiredIds.push(ep.id); });
        });
        if (allAiredIds.length > 0) {
          item.watchedEpIds = allAiredIds;
          item.totalEpisodes = Math.max(Number(item.totalEpisodes) || 0, allAiredIds.length);
          item.watchedEpisodes = Math.min(item.totalEpisodes, allAiredIds.length);
        } else {
          item.watchedEpisodes = item.totalEpisodes || 1;
        }
      } else {
        item.watchedEpisodes = item.totalEpisodes || (item.category === "movie" ? 1 : 0);
      }
      item.status = "completed";
      item.lastWatchedAt = now;
      item.updatedAt = now;
    });

    saveItems(`Marked ${targets.length} titles watched`);
    views.clearSelection();
    updateNavBadges();
    renderCurrentView();
    showToast(`Marked ${targets.length} ${targets.length === 1 ? "title" : "titles"} as watched.`, {
      onUndo: () => {
        snapshots.forEach((snap) => {
          const it = items.find((x) => x.id === snap.id);
          if (!it) return;
          it.watchedEpisodes = snap.watchedEpisodes;
          it.watchedEpIds = snap.watchedEpIds;
          it.totalEpisodes = snap.totalEpisodes;
          it.status = snap.status;
          if (snap.lastWatchedAt) it.lastWatchedAt = snap.lastWatchedAt;
          else delete it.lastWatchedAt;
          it.updatedAt = new Date().toISOString();
        });
        saveItems("Reverted");
        updateNavBadges();
        renderCurrentView();
      }
    });
  }

  async function bulkDeleteSelected() {
    const ids = views.getSelectedIds();
    if (!ids.length) return;
    const idSet = new Set(ids);
    const targets = items.filter((i) => idSet.has(i.id));
    if (!targets.length) return;
    const confirmed = await showConfirmDialog({
      title: `Delete ${targets.length} ${targets.length === 1 ? "title" : "titles"}?`,
      message: "They will be removed from your library and queued as deletions on your next manual cloud sync. You can undo right after.",
      previewTitles: targets.map((i) => i.title),
      confirmLabel: `Delete ${targets.length} ${targets.length === 1 ? "title" : "titles"}`,
      variant: "danger"
    });
    if (!confirmed) return;

    const removed = targets.map((it) => ({ ...it }));
    items = items.filter((i) => !idSet.has(i.id));
    removed.forEach((it) => {
      episodeGuideCache.delete(it.id);
      recordDeletedId(it.id);
      deleteItemFromCloud(it.id);
    });

    saveItems(`Deleted ${removed.length} titles`);
    views.clearSelection();
    updateNavBadges();
    renderCurrentView();
    showToast(`Deleted ${removed.length} ${removed.length === 1 ? "title" : "titles"}.`, {
      onUndo: () => {
        removed.forEach((it) => {
          unrecordDeletedId(it.id);
          if (!items.some((x) => x.id === it.id)) {
            items.push({ ...it, updatedAt: new Date().toISOString() });
          }
        });
        saveItems("Restored");
        updateNavBadges();
        renderCurrentView();
      }
    });
  }

  function toggleSeriesComplete() {
    const item = items.find((i) => i.id === detailItemId);
    if (!item || item.category === "movie") return;
    const guide = episodeGuideCache.get(detailItemId);
    const m = computeMetrics(item);
    const markComplete = !(m.total > 0 && m.remaining === 0);

    const prevWatchedEpIds = Array.isArray(item.watchedEpIds) ? [...item.watchedEpIds] : [];
    const prevWatchedCount = item.watchedEpisodes;
    const prevStatus = item.status;
    const prevLastWatchedAt = item.lastWatchedAt;

    const now = new Date().toISOString();
    if (markComplete) {
      if (guide && Array.isArray(guide.seasons) && guide.seasons.length > 0) {
        const allAiredIds = [];
        guide.seasons.forEach((s) => {
          (s.episodes || []).forEach((ep) => {
            if (ep.aired) allAiredIds.push(ep.id);
          });
        });
        item.watchedEpIds = allAiredIds;
        if (allAiredIds.length > 0) {
          item.totalEpisodes = Math.max(Number(item.totalEpisodes) || 0, allAiredIds.length);
          item.watchedEpisodes = Math.min(item.totalEpisodes, allAiredIds.length);
        } else {
          item.watchedEpisodes = item.totalEpisodes;
        }
      } else {
        item.watchedEpisodes = item.totalEpisodes;
      }
      item.status = "completed";
      item.lastWatchedAt = now;
    } else {
      item.watchedEpIds = [];
      item.watchedEpisodes = 0;
      item.status = "pending";
    }
    item.updatedAt = now;
    saveItems(markComplete ? "Series marked complete" : "Series unmarked");
    syncItemToCloud(item);
    updateNavBadges();
    renderDetailView();
    showToast(
      markComplete
        ? `Marked all episodes of "${item.title}" as watched.`
        : `Unmarked all episodes of "${item.title}".`,
      {
        onUndo: () => {
          item.watchedEpIds = prevWatchedEpIds;
          item.watchedEpisodes = prevWatchedCount;
          item.status = prevStatus;
          if (prevLastWatchedAt) item.lastWatchedAt = prevLastWatchedAt;
          else delete item.lastWatchedAt;
          item.updatedAt = new Date().toISOString();
          saveItems("Reverted");
          syncItemToCloud(item);
          updateNavBadges();
          renderDetailView();
        }
      }
    );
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
