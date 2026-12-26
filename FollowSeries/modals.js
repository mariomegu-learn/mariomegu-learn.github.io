/* Watchlog — Modals, Command Palette & Batch List Importer */
(function () {
  "use strict";

  const { fmtNum, fmtHours, escapeHtml, stripHtml, toNetRuntime, parseSeasonScopeInput, formatSeasonScope, parseFranchises, formatFranchises, computeMetrics } = window.WatchlogUtils;
  const {
    TVMAZE_SEASON_SCOPES,
    mapTvMazeStatus,
    mapAniListStatus,
    formatAirYears,
    getAniListAiredCount,
    computeTvMazeAiredBreakdown,
    computeOfficialAvgRuntime,
    getCleanSearchQuery
  } = window.WatchlogApi;
  const $ = (id) => document.getElementById(id);

  window.createWatchlogModals = function (ctx) {
    const CAT_LABELS = ctx.CAT_LABELS;
    const STATUS_LABELS = ctx.STATUS_LABELS;
    const AIR_LABELS = ctx.AIR_LABELS;
    const getAutoCloudSyncEnabled = ctx.getAutoCloudSyncEnabled;
    const getCloudQuotaExhausted = ctx.getCloudQuotaExhausted;
    const unrecordDeletedId = ctx.unrecordDeletedId;
    const syncAllMetadataLibrary = ctx.syncAllMetadataLibrary;
    const episodeGuideCache = ctx.episodeGuideCache;
    const getItems = ctx.getItems;
    const getUseIndexedDB = ctx.getUseIndexedDB;
    const getCurrentView = ctx.getCurrentView;
    const getDetailItemId = ctx.getDetailItemId;
    const getFranchises = ctx.getFranchises;
    const switchView = ctx.switchView;
    const openDetailPage = ctx.openDetailPage;
    const openDrawer = ctx.openDrawer;
    const closeDrawer = ctx.closeDrawer;
    const renderCurrentView = ctx.renderCurrentView;
    const renderDetailView = ctx.renderDetailView;
    const updateNavBadges = ctx.updateNavBadges;
    const populateFranchiseFilters = ctx.populateFranchiseFilters;
    const populateNetworkFilters = ctx.populateNetworkFilters;
    const detectFranchiseForTitle = ctx.detectFranchiseForTitle;
    const saveItems = ctx.saveItems;
    const syncItemToCloud = ctx.syncItemToCloud;
    const showToast = ctx.showToast;
    const loadMovieMetadata = ctx.loadMovieMetadata;
    const loadEpisodeGuide = ctx.loadEpisodeGuide;
    const exportJSON = ctx.exportJSON;
    const syncAllLinked = ctx.syncAllLinked;
    const inferStatus = ctx.inferStatus;

    let items = [];
    let useIndexedDB = false;
    let currentView = "dashboard";
    let detailItemId = null;

    function syncCtx() {
      items = getItems();
      useIndexedDB = getUseIndexedDB();
      currentView = getCurrentView();
      detailItemId = getDetailItemId();
    }

  // === COMMAND PALETTE (Ctrl+K) ===
  let cmdPaletteEntries = [];
  let cmdPaletteActiveIdx = 0;

  function openCmdPalette() {
      syncCtx();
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
      syncCtx();
    const bp = $("cmdPaletteBackdrop");
    const modal = $("cmdPalette");
    if (bp) bp.hidden = true;
    if (modal) modal.hidden = true;
  }

  function buildCmdPaletteEntries(rawQuery) {
      syncCtx();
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
      syncCtx();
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
      syncCtx();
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
      syncCtx();
    $("addModalBackdrop").hidden = true;
    $("addSearchModal").hidden = true;
  }

  function findExistingItemForCandidate(cand) {
      syncCtx();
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
      syncCtx();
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
      syncCtx();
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

  // === BATCH LIST IMPORT (TXT / CSV / JSON, non-destructive duplicate check) ===
  let pendingBatchImportEntries = [];
  let pendingBatchImportSkipped = [];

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

  const AUTO_ANIME_FRANCHISES = new Set([
    "Dragon Ball", "Pokémon", "Naruto", "Digimon", "Saint Seiya",
    "One Piece", "Fairy Tail", "Inuyasha", "Captain Tsubasa"
  ]);

  function detectCategoryForImport(title, franchise) {
    const t = String(title || "");
    if (/\b(documentary|docuseries|docu-series|the making of)\b/i.test(t)) return "doc";
    if (/\b(anime|ova|ona|shippuden|shingeki|boku no hero|hunter x hunter|cowboy bebop|death note|evangelion|one punch man|slayers|trigun|gungrave|rurouni kenshin|samurai x)\b/i.test(t)) return "anime";
    if (franchise && AUTO_ANIME_FRANCHISES.has(franchise) && !/\b(live[- ]action|movie|film|detective pikachu)\b/i.test(t)) return "anime";
    if (/\b(season\s*\d+|t\d+|temp\s*\d+|series|tv show)\b/i.test(t)) return "tv";
    if (/\b(movie|film|part\s*\d+|chapter\s*\d+|vol\.\s*\d+|returns|resurrection|reloaded|revolutions|endgame|infinity war)\b/i.test(t)) return "movie";
    return "movie";
  }

  function mapImportCategory(val, fallback, title = "", franchise = "") {
    const v = String(val || "").trim().toLowerCase();
    if (!v) return fallback === "auto" ? detectCategoryForImport(title, franchise) : fallback;
    if (/^(movie|film|pelicula|película)/.test(v)) return "movie";
    if (/^(doc|documentary|documental|docuseries)/.test(v)) return "doc";
    if (/^(anime|ova|ona)/.test(v)) return "anime";
    if (/^(tv|series|show|serie)/.test(v)) return "tv";
    return fallback === "auto" ? detectCategoryForImport(title, franchise) : fallback;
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
    const rawFranchise = String(raw.franchise ?? defaults.franchise ?? "").trim();
    const franchise = rawFranchise || detectFranchiseForTitle(title);
    const category = mapImportCategory(raw.category || raw.type, defaults.category, title, franchise);
    const status = mapImportStatus(raw.status, defaults.status);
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
      syncCtx();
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
        if (existingIds.has(entry.id) || existingNorms.has(norm)) {
          skipped.push({ title: entry.title, reason: "Already in library" });
          return;
        }
        if (seenInFile.has(norm)) {
          skipped.push({ title: entry.title, reason: "Duplicate in file" });
          return;
        }
        seenInFile.add(norm);
        toAdd.push(entry);
      });

      pendingBatchImportEntries = toAdd;
      pendingBatchImportSkipped = skipped;
      clearBtn.hidden = false;
      clearBtn.textContent = "Clear selection";
      runBtn.disabled = toAdd.length === 0;
      runBtn.textContent = toAdd.length > 0 ? `Import ${toAdd.length} new titles` : "No new titles to import";
      previewEl.hidden = false;
      const catCounts = { tv: 0, anime: 0, movie: 0, doc: 0 };
      toAdd.forEach((e) => { if (catCounts[e.category] != null) catCounts[e.category] += 1; });
      const catSummary = defaults.category === "auto" && toAdd.length > 0
        ? `<div class="batch-import-skipped"><strong>Auto-detected:</strong> ${Object.entries(catCounts).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${CAT_LABELS[k] || k}`).join(" · ")}</div>`
        : "";
      previewEl.innerHTML = `
        <div><strong>${escapeHtml(file.name)}</strong> · Found <strong>${parsed.length}</strong> titles: <strong>${toAdd.length}</strong> new, <strong>${skipped.length}</strong> skipped (already exist or duplicate in file).</div>
        ${catSummary}
        ${skipped.length ? `<div class="batch-import-skipped"><strong>Will skip:</strong> ${escapeHtml(skipped.slice(0, 40).map((s) => `${s.title} (${s.reason})`).join(", "))}${skipped.length > 40 ? ` (+${skipped.length - 40} more)` : ""}</div>` : ""}
      `;
    } catch (err) {
      pendingBatchImportEntries = [];
      pendingBatchImportSkipped = [];
      runBtn.disabled = true;
      clearBtn.hidden = false;
      previewEl.hidden = false;
      previewEl.innerHTML = `<span style="color:#fca5a5">Could not parse file: ${escapeHtml(err?.message || "invalid format")}</span>`;
    }
  }

  async function executeBatchListImport() {
      syncCtx();
    const previewEl = $("batchImportPreview");
    const runBtn = $("btnRunBatchListImport");
    const clearBtn = $("btnClearBatchListImport");
    const fileInput = $("batchListFileInput");
    const fileName = fileInput?.files?.[0]?.name || "list";
    if (!pendingBatchImportEntries.length) return;

    const total = pendingBatchImportEntries.length;
    const queue = [...pendingBatchImportEntries];
    const skipped = [...pendingBatchImportSkipped];
    const existingIds = new Set(items.map((i) => i.id));
    const existingNorms = new Set(items.map((i) => normImportTitle(i.title)));
    const added = [];

    if (runBtn) {
      runBtn.disabled = true;
      runBtn.textContent = `Importing 0/${total}...`;
    }
    if (clearBtn) clearBtn.disabled = true;
    if (previewEl) previewEl.hidden = false;

    const renderProgress = (done, currentTitle) => {
      const pct = total > 0 ? Math.round((done / total) * 100) : 100;
      if (runBtn) runBtn.textContent = `Importing ${done}/${total}...`;
      if (!previewEl) return;
      previewEl.innerHTML = `
        <div class="batch-progress-head">
          <span><strong>Importing ${escapeHtml(fileName)}...</strong> ${escapeHtml(currentTitle || "")}</span>
          <span class="batch-progress-count">${done} / ${total} (${pct}%)</span>
        </div>
        <div class="progress-track batch-progress-track">
          <div class="progress-fill ok" style="width:${pct}%"></div>
        </div>
      `;
    };

    const chunkSize = total > 40 ? 5 : 1;
    for (let i = 0; i < queue.length; i++) {
      const entry = queue[i];
      const norm = normImportTitle(entry.title);
      if (existingIds.has(entry.id) || existingNorms.has(norm)) {
        skipped.push({ title: entry.title, reason: "Already in library" });
      } else {
        unrecordDeletedId(entry.id);
        items.push(entry);
        existingIds.add(entry.id);
        existingNorms.add(norm);
        added.push(entry);
      }
      const done = i + 1;
      if (done === total || done % chunkSize === 0) {
        renderProgress(done, entry.title);
        await new Promise((resolve) => setTimeout(resolve, total > 40 ? 18 : 25));
      }
    }

    pendingBatchImportEntries = [];
    pendingBatchImportSkipped = [];
    if (fileInput) fileInput.value = "";
    if (clearBtn) {
      clearBtn.disabled = false;
      clearBtn.hidden = false;
      clearBtn.textContent = "Dismiss report";
    }
    if (runBtn) {
      runBtn.disabled = true;
      runBtn.textContent = "Import new titles";
    }

    if (added.length > 0) {
      saveItems(`Imported ${added.length} titles`);
      if (getAutoCloudSyncEnabled() && window.FollowSeriesCloud && window.FollowSeriesCloud.isConnected() && !getCloudQuotaExhausted()) {
        window.FollowSeriesCloud.pushAllItems(added).catch(() => {});
      }
      populateFranchiseFilters();
      renderCurrentView();
      showToast(`Imported ${added.length} new titles (${skipped.length} skipped).`);
    } else {
      showToast("No new titles to add (all already exist).");
    }

    if (previewEl) {
      const importedItemsHtml = added.length
        ? `<div class="batch-report-group">
            <div class="batch-report-label is-ok">Imported (${added.length})</div>
            <ul class="batch-report-list">${added.map((e) => `<li>${escapeHtml(e.title)}</li>`).join("")}</ul>
          </div>`
        : "";
      const skippedItemsHtml = skipped.length
        ? `<div class="batch-report-group">
            <div class="batch-report-label is-skip">Not imported / skipped (${skipped.length})</div>
            <ul class="batch-report-list">${skipped.map((s) => `<li>${escapeHtml(s.title)} <span class="batch-report-reason">${escapeHtml(s.reason)}</span></li>`).join("")}</ul>
          </div>`
        : "";
      previewEl.innerHTML = `
        <div class="batch-progress-head">
          <span><strong>Import complete</strong> · ${escapeHtml(fileName)}</span>
          <span class="batch-progress-count">${added.length} imported · ${skipped.length} skipped</span>
        </div>
        <div class="progress-track batch-progress-track">
          <div class="progress-fill ok" style="width:100%"></div>
        </div>
        <div class="batch-report-grid">
          ${importedItemsHtml}
          ${skippedItemsHtml}
        </div>
      `;
    }
  }

  function clearBatchListImport() {
      syncCtx();
    pendingBatchImportEntries = [];
    pendingBatchImportSkipped = [];
    if ($("batchListFileInput")) $("batchListFileInput").value = "";
    if ($("batchImportPreview")) $("batchImportPreview").hidden = true;
    if ($("btnRunBatchListImport")) {
      $("btnRunBatchListImport").disabled = true;
      $("btnRunBatchListImport").textContent = "Import new titles";
    }
    if ($("btnClearBatchListImport")) {
      $("btnClearBatchListImport").hidden = true;
      $("btnClearBatchListImport").textContent = "Clear selection";
    }
  }

  // === FIX MATCH MODAL & SEASON SCOPE ===
  let lastFixMatchResults = [];

  function openFixMatchModal() {
      syncCtx();
    const item = items.find((i) => i.id === detailItemId);
    if (!item) return;
    $("fixMatchBackdrop").hidden = false;
    $("fixMatchModal").hidden = false;
    $("fixMatchQuery").value = item.title || "";
    populateFranchiseFilters();
    renderFixMatchFranchiseChips(item);
    $("fixMatchFranchise").value = "";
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
      syncCtx();
    const bp = $("fixMatchBackdrop");
    const m = $("fixMatchModal");
    if (bp) bp.hidden = true;
    if (m) m.hidden = true;
  }

  function renderFixMatchFranchiseChips(item) {
    const wrap = $("fixMatchFranchiseTags");
    if (!wrap) return;
    const tags = parseFranchises(item?.franchise);
    if (!tags.length) {
      wrap.hidden = true;
      wrap.innerHTML = "";
      return;
    }
    wrap.hidden = false;
    wrap.innerHTML = tags.map((tag) => `
      <span class="fix-fran-chip">
        <span>${escapeHtml(tag)}</span>
        <button type="button" data-remove-fran-tag="${escapeHtml(tag)}" aria-label="Remove ${escapeHtml(tag)}">×</button>
      </span>
    `).join("");
    wrap.querySelectorAll("[data-remove-fran-tag]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const rm = btn.dataset.removeFranTag;
        const next = parseFranchises(item.franchise).filter((t) => t !== rm);
        item.franchise = formatFranchises(next);
        item.updatedAt = new Date().toISOString();
        saveItems("Franchise updated");
        syncItemToCloud(item);
        populateFranchiseFilters();
        renderFixMatchFranchiseChips(item);
        renderDetailView();
        showToast(`Removed "${rm}".`);
      });
    });
  }

  function saveFranchiseFromModal() {
      syncCtx();
    const item = items.find((i) => i.id === detailItemId);
    if (!item) return;
    const selVal = $("fixMatchFranchise").value || "";
    const val = selVal === "__new__"
      ? ($("fixMatchNewFranchise")?.value || "").trim()
      : selVal.trim();
    if (!val) {
      showToast(selVal === "__new__" ? "Enter a name for the new franchise." : "Select a franchise to add.");
      if (selVal === "__new__") $("fixMatchNewFranchise")?.focus();
      return;
    }
    const existing = parseFranchises(item.franchise);
    const addedTags = parseFranchises(val);
    const next = formatFranchises([...existing, ...addedTags]);
    item.franchise = next;
    item.updatedAt = new Date().toISOString();
    saveItems("Franchise updated");
    syncItemToCloud(item);
    populateFranchiseFilters();
    renderFixMatchFranchiseChips(item);
    $("fixMatchFranchise").value = "";
    if ($("fixMatchNewFranchise")) {
      $("fixMatchNewFranchise").value = "";
      $("fixMatchNewFranchise").hidden = true;
    }
    renderDetailView();
    showToast(`Added "${addedTags.join(", ")}" tag.`);
  }

  function saveSeasonScopeFromModal() {
      syncCtx();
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
      syncCtx();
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
      syncCtx();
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

    return {
      // Command Palette
      openCmdPalette,
      closeCmdPalette,
      renderCmdPalette,
      resetCmdPaletteActive() { cmdPaletteActiveIdx = 0; },
      moveCmdPaletteActive(delta) {
        if (!cmdPaletteEntries.length) return;
        cmdPaletteActiveIdx = (cmdPaletteActiveIdx + delta + cmdPaletteEntries.length) % cmdPaletteEntries.length;
        updateCmdPaletteActive();
      },
      runActiveCmdPaletteItem() {
        if (cmdPaletteEntries[cmdPaletteActiveIdx]) runCmdPaletteItem(cmdPaletteActiveIdx);
      },
      getCmdPaletteActiveIdx() { return cmdPaletteActiveIdx; },
      runCmdPaletteItem,
      // Add Title Modal
      scheduleLiveAddSearch,
      cancelAddSearchDebounce() {
        if (addSearchDebounceTimer) {
          clearTimeout(addSearchDebounceTimer);
          addSearchDebounceTimer = null;
        }
      },
      updateAddModalFooter,
      openAddModal,
      closeAddModal,
      runAddSearch,
      addTitleFromSearch,
      getLastAddedId() { return addSearchSessionIds[addSearchSessionIds.length - 1] || null; },
      // Fix Match Modal
      openFixMatchModal,
      closeFixMatchModal,
      saveFranchiseFromModal,
      saveSeasonScopeFromModal,
      runFixMatchSearch,
      applyFixMatchResult,
      // Batch Importer
      previewBatchListImport,
      executeBatchListImport,
      clearBatchListImport
    };
  };
})();
