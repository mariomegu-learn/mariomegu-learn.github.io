/* Watchlog — External Metadata APIs & Episode Guide Helpers */
(function () {
  "use strict";

  const { toNetRuntime, stripHtml } = window.WatchlogUtils;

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

  function pickBestCinemetaMovie(metas, item) {
    if (!Array.isArray(metas) || !metas.length) return null;
    const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
    const target = norm(item.title);
    const idYear = String(item.id || "").match(/-(19\d{2}|20\d{2})$/)?.[1] || "";
    const targetYear = String(item.airYears || "").match(/(19\d{2}|20\d{2})/)?.[1] || idYear;
    const getYear = (m) => String(m.releaseInfo || m.year || "").match(/(19\d{2}|20\d{2})/)?.[1] || "";

    if (targetYear) {
      const exactTitleAndYear = metas.find((m) => norm(m.name) === target && getYear(m) === targetYear);
      if (exactTitleAndYear) return exactTitleAndYear;
      const partialTitleAndYear = metas.find((m) => (norm(m.name).includes(target) || target.includes(norm(m.name))) && getYear(m) === targetYear);
      if (partialTitleAndYear) return partialTitleAndYear;
      // Refuse to link a completely different release year for remakes (e.g., The Mummy 2017 vs 1999)
      return null;
    }

    return metas.find((m) => norm(m.name) === target) || metas.find((m) => norm(m.name).includes(target)) || metas[0];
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
      const best = pickBestCinemetaMovie(searchJson?.metas || [], item);
      if (!best?.id) return false;
      imdbId = best.id;
    }

    const detailRes = await fetch(`https://v3-cinemeta.strem.io/meta/movie/${encodeURIComponent(imdbId)}.json`);
    if (!detailRes.ok) return false;
    const detailJson = await detailRes.json();
    const meta = detailJson?.meta || {};

    const idYear = String(item.id || "").match(/-(19\d{2}|20\d{2})$/)?.[1] || "";
    const metaYear = String(meta.releaseInfo || "").match(/(19\d{2}|20\d{2})/)?.[1] || "";
    if (idYear && metaYear && idYear !== metaYear && !(item.externalSource === "cinemeta" && item.externalId)) {
      return false;
    }

    item.externalSource = "cinemeta";
    item.externalId = imdbId;
    if (meta.poster) item.posterUrl = meta.poster;
    if (meta.description) item.summary = meta.description;
    if (meta.releaseInfo && (!idYear || metaYear === idYear)) item.airYears = String(meta.releaseInfo);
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

  const PERSON_IMG_CACHE_KEY = "watchlog_person_img_v1";
  let personImgCache = null;

  function loadPersonImgCache() {
    if (personImgCache) return personImgCache;
    try {
      const raw = localStorage.getItem(PERSON_IMG_CACHE_KEY);
      personImgCache = raw ? JSON.parse(raw) : {};
    } catch (_) {
      personImgCache = {};
    }
    return personImgCache;
  }

  function savePersonImgCache() {
    try {
      const keys = Object.keys(personImgCache || {});
      if (keys.length > 400) {
        const pruned = {};
        keys.slice(keys.length - 400).forEach((k) => { pruned[k] = personImgCache[k]; });
        personImgCache = pruned;
      }
      localStorage.setItem(PERSON_IMG_CACHE_KEY, JSON.stringify(personImgCache));
    } catch (_) {}
  }

  async function fetchPersonPortrait(name) {
    const clean = String(name || "").trim();
    if (!clean) return "";
    const key = clean.toLowerCase();
    const cache = loadPersonImgCache();
    if (Object.prototype.hasOwnProperty.call(cache, key)) return cache[key] || "";
    try {
      const res = await fetch(`https://api.tvmaze.com/search/people?q=${encodeURIComponent(clean)}`);
      if (!res.ok) return "";
      const list = await res.json();
      const exact = (list || []).find((e) => e?.person?.name?.toLowerCase() === key) || (list || [])[0];
      const img = exact?.person?.image?.medium || exact?.person?.image?.original || "";
      cache[key] = img;
      savePersonImgCache();
      return img;
    } catch (_) {
      return "";
    }
  }

  async function enrichCastPortraits(castList) {
    if (!Array.isArray(castList) || !castList.length) return castList;
    const targets = castList.filter((c) => c && c.name && !c.image).slice(0, 12);
    await Promise.all(targets.map(async (c) => {
      const img = await fetchPersonPortrait(c.name);
      if (img) c.image = img;
    }));
    return castList;
  }

  function buildCinemetaCastList(meta) {
    const seen = new Set();
    const out = [];
    const push = (name, character) => {
      const clean = String(name || "").trim();
      if (!clean) return;
      const k = clean.toLowerCase();
      if (seen.has(k)) return;
      seen.add(k);
      out.push({ name: clean, character: character || "", image: "" });
    };
    const asArr = (v) => (Array.isArray(v) ? v : (typeof v === "string" ? v.split(",").map((s) => s.trim()) : []));
    asArr(meta?.cast).slice(0, 12).forEach((n) => push(n, "Cast"));
    asArr(meta?.director).slice(0, 4).forEach((n) => push(n, "Director"));
    asArr(meta?.writer).slice(0, 4).forEach((n) => push(n, "Writer"));
    return out;
  }

  window.WatchlogApi = {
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
    loadCinemetaSeriesGuide,
    fetchPersonPortrait,
    enrichCastPortraits,
    buildCinemetaCastList
  };
})();
