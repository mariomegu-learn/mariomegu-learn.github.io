/* Watchlog — View Renderers, Filters & Franchise Detection */
(function () {
  "use strict";

  const { fmtNum, fmtHours, escapeHtml, stripHtml, parseFranchises, formatFranchises, computeMetrics } = window.WatchlogUtils;
  const $ = (id) => document.getElementById(id);

  window.createWatchlogViews = function (ctx) {
    const CAT_LABELS = ctx.CAT_LABELS;
    const STATUS_LABELS = ctx.STATUS_LABELS;
    const AIR_LABELS = ctx.AIR_LABELS;
    const LIBRARY_PREFS_KEY = ctx.LIBRARY_PREFS_KEY;
    const CROSSOVER_LINKS = ctx.CROSSOVER_LINKS;
    const FRANCHISE_CONTINUATIONS = ctx.FRANCHISE_CONTINUATIONS;
    const episodeGuideCache = ctx.episodeGuideCache;
    const getItems = ctx.getItems;
    const getStats = ctx.getStats;
    const getFranchises = ctx.getFranchises;
    const inferStatus = ctx.inferStatus;
    const getCurrentView = ctx.getCurrentView;
    const getCatalogLayout = ctx.getCatalogLayout;
    const setCatalogLayout = ctx.setCatalogLayout;
    const getDetailItemId = ctx.getDetailItemId;
    const getActiveSeasonNum = ctx.getActiveSeasonNum;
    const setActiveSeasonNum = ctx.setActiveSeasonNum;
    const getPendingJumpTarget = ctx.getPendingJumpTarget;
    const setPendingJumpTarget = ctx.setPendingJumpTarget;
    const switchView = ctx.switchView;
    const openDetailPage = ctx.openDetailPage;
    const openDrawer = ctx.openDrawer;
    const stepEpisode = ctx.stepEpisode;
    const openAddModal = ctx.openAddModal;
    const openCmdPalette = ctx.openCmdPalette;
    const loadEpisodeGuide = ctx.loadEpisodeGuide;
    const toggleEpisodeWatched = ctx.toggleEpisodeWatched;
    const setSeasonWatchedState = ctx.setSeasonWatchedState;
    const setDetailRating = ctx.setDetailRating;
    const jumpToNextEpisode = ctx.jumpToNextEpisode;
    const toggleMovieWatched = ctx.toggleMovieWatched;
    const showToast = ctx.showToast;
    const formatAirYears = window.WatchlogApi.formatAirYears;

    // Convenience proxy aliases (updated on every render via helper calls inside bodies)
    let items = [];
    let currentView = "dashboard";
    let catalogLayout = "table";
    let detailItemId = null;
    let activeSeasonNum = null;
    let pendingJumpTarget = null;

    function syncCtx() {
      items = getItems();
      currentView = getCurrentView();
      catalogLayout = getCatalogLayout();
      detailItemId = getDetailItemId();
      activeSeasonNum = getActiveSeasonNum();
      pendingJumpTarget = getPendingJumpTarget();
    }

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
      syncCtx();
    const spotWrap = $("overviewSpotlight");
    const cwSec = $("continueWatchingSection");
    const cwRow = $("continueWatchingRow");
    if (!spotWrap && !cwRow) return;

    const getRecencyMs = (it) => Date.parse(it?.lastWatchedAt || it?.updatedAt || "") || 0;

    const active = items
      .filter((i) => {
        const m = computeMetrics(i);
        return i.category !== "movie" && m.remaining > 0 && (i.status === "watching" || m.watched > 0);
      })
      .sort((a, b) => {
        const rDiff = getRecencyMs(b) - getRecencyMs(a);
        if (rDiff !== 0) return rDiff;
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
            <button class="cw-card" type="button" data-open-id="${escapeHtml(it.id)}" data-preview-id="${escapeHtml(it.id)}">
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
      syncCtx();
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

      // Exclude "Unk" from the chronological trend curve so missing dates don't fake a drop
      const trendRows = rows.filter(([lbl]) => lbl !== "Unk");
      let sparkHtml = "";
      if (trendRows.length >= 2) {
        const vals = trendRows.map((r) => r[1]);
        const maxV = Math.max(1, ...vals);
        const peakIdx = vals.indexOf(Math.max(...vals));
        const peakLabel = trendRows[peakIdx][0];
        const peakHours = fmtNum(vals[peakIdx] / 60, 0);

        const w = 320;
        const h = 64;
        const padX = 10;
        const padTop = 10;
        const padBottom = 8;
        const pts = vals.map((v, i) => [
          padX + (i / (vals.length - 1)) * (w - padX * 2),
          h - padBottom - (v / maxV) * (h - padTop - padBottom)
        ]);

        // Smooth monotone cubic Bezier path (no overshooting below baseline)
        let d = `M${pts[0][0].toFixed(2)},${pts[0][1].toFixed(2)}`;
        for (let i = 0; i < pts.length - 1; i++) {
          const p0 = pts[i];
          const p1 = pts[i + 1];
          const cx = ((p0[0] + p1[0]) / 2).toFixed(2);
          d += ` C${cx},${p0[1].toFixed(2)} ${cx},${p1[1].toFixed(2)} ${p1[0].toFixed(2)},${p1[1].toFixed(2)}`;
        }
        const area = `${d} L${pts[pts.length - 1][0].toFixed(2)},${h} L${pts[0][0].toFixed(2)},${h} Z`;

        // Crisp circular HTML markers (avoids SVG preserveAspectRatio="none" oval distortion)
        const markersHtml = pts.map((p, i) => {
          const [lbl, mins] = trendRows[i];
          const leftPct = (p[0] / w) * 100;
          const topPct = (p[1] / h) * 100;
          const isPeak = i === peakIdx;
          const tip = `${lbl} · ${fmtHours(mins)}`;
          return `<button type="button" class="spark-dot${isPeak ? " is-peak" : ""}" style="left:${leftPct.toFixed(2)}%;top:${topPct.toFixed(2)}%" data-spark-decade="${escapeHtml(lbl)}" aria-label="Filter Library by ${escapeHtml(tip)}"><span class="spark-tooltip">${escapeHtml(tip)}</span></button>`;
        }).join("");

        const xLabelsHtml = trendRows.map(([lbl], i) => {
          const isPeak = i === peakIdx;
          return `<span class="spark-xlabel${isPeak ? " is-peak" : ""}">${escapeHtml(lbl)}</span>`;
        }).join("");

        sparkHtml = `
          <div class="bento-spark-wrap">
            <div class="bento-spark-meta">
              <span class="bento-spark-kicker">Hours by decade</span>
              <span class="bento-spark-peak">Peak: <strong>${escapeHtml(peakLabel)}</strong> · ${peakHours} h</span>
            </div>
            <div class="bento-spark-stage">
              <svg class="bento-sparkline" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true">
                <defs>
                  <linearGradient id="sparkLineGrad" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stop-color="#60a5fa"/>
                    <stop offset="55%" stop-color="#38bdf8"/>
                    <stop offset="100%" stop-color="#22d3ee"/>
                  </linearGradient>
                  <linearGradient id="sparkFillGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="rgba(56,189,248,0.34)"/>
                    <stop offset="65%" stop-color="rgba(59,130,246,0.10)"/>
                    <stop offset="100%" stop-color="rgba(59,130,246,0)"/>
                  </linearGradient>
                  <filter id="sparkGlow" x="-10%" y="-40%" width="120%" height="180%">
                    <feGaussianBlur stdDeviation="2.6" result="blur"/>
                    <feMerge>
                      <feMergeNode in="blur"/>
                      <feMergeNode in="SourceGraphic"/>
                    </feMerge>
                  </filter>
                </defs>
                <line x1="${padX}" y1="${(h - padBottom).toFixed(1)}" x2="${w - padX}" y2="${(h - padBottom).toFixed(1)}" stroke="rgba(148,163,184,0.16)" stroke-width="1"/>
                <line x1="${padX}" y1="${(padTop + (h - padTop - padBottom) * 0.5).toFixed(1)}" x2="${w - padX}" y2="${(padTop + (h - padTop - padBottom) * 0.5).toFixed(1)}" stroke="rgba(148,163,184,0.1)" stroke-dasharray="3 4" stroke-width="1"/>
                <path d="${area}" fill="url(#sparkFillGrad)"/>
                <path d="${d}" fill="none" stroke="url(#sparkLineGrad)" stroke-width="2.4" stroke-linecap="round" filter="url(#sparkGlow)"/>
              </svg>
              ${markersHtml}
            </div>
            <div class="bento-spark-xlabels">${xLabelsHtml}</div>
          </div>`;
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
        ${sparkHtml}
      `;
      greetEl.querySelectorAll("[data-spark-decade]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const dec = btn.dataset.sparkDecade;
          const decSel = $("filterDecade");
          if (decSel) {
            decSel.value = dec;
            saveLibraryPrefs();
          }
          switchView("catalog");
        });
      });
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
      syncCtx();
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
      const totalWatchedEps = f.items.reduce((acc, it) => acc + computeMetrics(it).watched, 0);
      const totalAllEps = f.items.reduce((acc, it) => acc + computeMetrics(it).total, 0);
      const totalTimeMin = f.watchedMin + f.remainingMin;
      const pct = totalTimeMin > 0
        ? (f.watchedMin / totalTimeMin) * 100
        : (totalAllEps > 0 ? (totalWatchedEps / totalAllEps) * 100 : 0);
      const isDone = f.completed === f.total && f.total > 0;
      const art = getFranchiseArt(f);
      const artStyle = art ? ` style="--card-art: url('${escapeHtml(art.replace(/'/g, "%27"))}')"` : "";
      return `
        <button class="franchise-card${art ? " has-art" : ""}" type="button" data-filter-franchise="${escapeHtml(f.name)}" data-preview-franchise="${escapeHtml(f.name)}"${artStyle}>
          <div class="franchise-head">
            <span class="franchise-name">${escapeHtml(f.name)}</span>
          </div>
          <div class="franchise-sub">${f.completed}/${f.total} completed · ${fmtNum(pct, 0)}% · ${fmtHours(f.watchedMin)}</div>
          <div class="progress-track" style="margin-top:10px">
            <div class="progress-fill ${isDone ? "ok" : "anime"}" style="width:${pct.toFixed(1)}%"></div>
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

  // Multi-tag franchise detection rules (supports parent universe + sub-franchise automatically)
  const FRANCHISE_DETECT_RULES = [
    { re: /\bdragon\s*ball\b/i, tags: ["Dragon Ball"] },
    { re: /\bpok[eé]mon\b|\bpocket\s*monsters?\b/i, tags: ["Pokémon"] },
    { re: /\bnaruto\b|\bboruto\b/i, tags: ["Naruto"] },
    { re: /\bdigimon\b|\bdigital\s*monster\b/i, tags: ["Digimon"] },
    { re: /\bsaint\s*seiya\b|\bcaballeros\s+del\s+zodiaco\b/i, tags: ["Saint Seiya"] },
    { re: /\bone\s*piece\b/i, tags: ["One Piece"] },
    { re: /\bfairy\s*tail\b/i, tags: ["Fairy Tail"] },
    { re: /\bslayers\b/i, tags: ["Slayers"] },
    { re: /\binu\s*yasha\b|\byashahime\b/i, tags: ["Inuyasha"] },
    { re: /\bcaptain\s*tsubasa\b|\bsuper\s*campeones\b/i, tags: ["Captain Tsubasa"] },
    { re: /\bchicago\s*(fire|p\.?d\.?|med|justice)\b/i, tags: ["One Chicago"] },
    { re: /\bgundam\b/i, tags: ["Gundam"] },
    { re: /\bcastlevania\b/i, tags: ["Castlevania"] },
    { re: /\bdemon\s*slayer\b|\bkimetsu\s*no\s*yaiba\b/i, tags: ["Demon Slayer"] },
    { re: /\battack\s*on\s*titan\b|\bshingeki\s*no\s*kyojin\b|\bataque\s+a\s+los\s+titanes\b/i, tags: ["Attack on Titan"] },
    { re: /\bmy\s*hero\s*academia\b|\bboku\s*no\s*hero\b/i, tags: ["My Hero Academia"] },
    { re: /\bthe\s*walking\s*dead\b|\bfear\s+the\s+walking\s+dead\b/i, tags: ["The Walking Dead"] },
    { re: /\bstranger\s*things\b/i, tags: ["Stranger Things"] },
    { re: /\bstar\s*wars\b|\bmandalorian\b|\bobi-wan\b|\bandor\b|\bahsoka\b|\bboba\s*fett\b/i, tags: ["Star Wars"] },
    { re: /\bjames\s*bond\b|\b007\b|\bno\s+time\s+to\s+die\b|\bspectre\b|\bskyfall\b|\bcasino\s+royale\b/i, tags: ["James Bond"] },
    { re: /\bmission:\s*impossible\b/i, tags: ["Mission: Impossible"] },
    { re: /\bjohn\s*wick\b/i, tags: ["John Wick"] },
    { re: /\btransformers\b|\bbumblebee\b/i, tags: ["Transformers"] },
    { re: /\bharry\s*potter\b/i, tags: ["Wizarding World", "Harry Potter"] },
    { re: /\bfantastic\s*beasts\b/i, tags: ["Wizarding World", "Fantastic Beasts"] },
    { re: /\blord\s+of\s+the\s+rings\b/i, tags: ["Middle-earth", "The Lord of the Rings"] },
    { re: /\bthe\s+hobbit\b/i, tags: ["Middle-earth", "The Hobbit"] },
    { re: /\bjurassic\s*(park|world)\b/i, tags: ["Jurassic Park"] },
    { re: /\bfast\s*&\s*furious\b|\bfast\s+and\s+furious\b|\br[aá]pidos\s+y\s+furiosos\b|\bhobbs\s*&\s*shaw\b/i, tags: ["Fast & Furious"] },
    { re: /\balien\b|\bprometheus\b/i, tags: ["Alien"] },
    { re: /\bpredator\b|\bprey\b/i, tags: ["Predator"] },
    { re: /\bgodzilla\b/i, tags: ["MonsterVerse"] },
    { re: /\bkong:\s*skull\s*island\b/i, tags: ["MonsterVerse", "King Kong"] },
    // Marvel Universe + Sub-franchises
    { re: /\biron\s*man\b/i, tags: ["Marvel", "Iron Man"] },
    { re: /\bthor\b/i, tags: ["Marvel", "Thor"] },
    { re: /\bcaptain\s*america\b|\bcapit[aá]n\s*am[eé]rica\b/i, tags: ["Marvel", "Captain America"] },
    { re: /\bavengers\b/i, tags: ["Marvel", "Avengers"] },
    { re: /\bguardians\s+of\s+the\s+galaxy\b/i, tags: ["Marvel", "Guardians of the Galaxy"] },
    { re: /\bspider-?man\b|\bhombre\s*ara[ñn]a\b/i, tags: ["Marvel", "Spider-Man"] },
    { re: /\bx-?men\b|\bwolverine\b|\blogan\b|\bdark\s*phoenix\b|\bnew\s*mutants\b/i, tags: ["Marvel", "X-Men"] },
    { re: /\bdeadpool\b/i, tags: ["Marvel", "Deadpool"] },
    { re: /\bfantastic\s*four\b/i, tags: ["Marvel", "Fantastic Four"] },
    { re: /\bblade\b(?!\s*runner)/i, tags: ["Marvel", "Blade"] },
    { re: /\bmarvel\b|\bloki\b|\bwandavision\b|\bhawkeye\b|\bmoon\s*knight\b|\bdaredevil\b|\bjessica\s*jones\b|\bluke\s*cage\b|\biron\s*fist\b|\bthe\s*punisher\b|\bdefenders\b|\bs\.h\.i\.e\.l\.d\.|\brunaways\b|\binhumans\b/i, tags: ["Marvel"] },
    // DC Universe + Sub-franchises
    { re: /\bsuperman\b|\bman\s+of\s+steel\b|\bsmallville\b/i, tags: ["DC", "Superman"] },
    { re: /\bbatman\b|\bdark\s*knight\b|\bgotham\b/i, tags: ["DC", "Batman"] },
    { re: /\bwonder\s*woman\b/i, tags: ["DC", "Wonder Woman"] },
    { re: /\baquaman\b/i, tags: ["DC", "Aquaman"] },
    { re: /\bsupergirl\b/i, tags: ["DC", "Supergirl"] },
    { re: /\bthe\s*flash\b|^flash$/i, tags: ["DC", "Flash"] },
    { re: /\barrow\b/i, tags: ["DC", "Arrow"] },
    { re: /\bjustice\s*league\b/i, tags: ["DC", "Justice League"] },
    { re: /\blegends\s+of\s+tomorrow\b|\bpeacemaker\b|\bblack\s*lightning\b|\bbatwoman\b|\bsuicide\s*squad\b|\bshazam\b/i, tags: ["DC"] }
  ];

  function detectFranchiseForTitle(title) {
    const raw = String(title || "").trim();
    if (!raw) return "";
    const matched = [];
    for (const rule of FRANCHISE_DETECT_RULES) {
      if (rule.re.test(raw)) {
        rule.tags.forEach((t) => matched.push(t));
      }
    }
    if (matched.length > 0) return formatFranchises(matched);
    // Fallback: match single existing user franchises (length >= 4) at word boundary
    const existingFrans = Array.from(new Set(items.flatMap((i) => parseFranchises(i.franchise)).filter((n) => n.length >= 4)))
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
      syncCtx();
    let changed = 0;
    const now = new Date().toISOString();
    items.forEach((it) => {
      const detected = detectFranchiseForTitle(it.title);
      if (!detected) return;
      const curTags = parseFranchises(it.franchise);
      const detTags = parseFranchises(detected);
      const curLow = new Set(curTags.map((t) => t.toLowerCase()));
      const missing = detTags.filter((t) => !curLow.has(t.toLowerCase()));
      if (!missing.length) return;
      it.franchise = formatFranchises([...curTags, ...missing]);
      it.updatedAt = now;
      changed += 1;
    });
    return changed;
  }

  function populateFranchiseFilters() {
      syncCtx();
    const names = Array.from(new Set(items.flatMap((i) => parseFranchises(i.franchise))))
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
      syncCtx();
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
    syncCtx();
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
        if (setCatalogLayout) setCatalogLayout(p.layout);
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
      syncCtx();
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
      if (franchise !== "all" && !parseFranchises(item.franchise).includes(franchise)) return false;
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

  const selectedCatalogIds = new Set();
  let bulkEditMode = false;

  function updateBulkBar(visibleList) {
    const bar = $("catalogBulkBar");
    const countEl = $("bulkSelectedCount");
    const selAllBtn = $("btnBulkSelectAll");
    const headerCheck = $("catalogSelectAll");
    const headerTh = $("catalogSelectAllTh");
    const editBtn = $("btnToggleBulkEdit");
    const existingSet = new Set(items.map((i) => i.id));
    for (const id of Array.from(selectedCatalogIds)) {
      if (!existingSet.has(id)) selectedCatalogIds.delete(id);
    }
    if (headerTh) headerTh.hidden = !bulkEditMode;
    if (editBtn) {
      editBtn.textContent = bulkEditMode ? "Done" : "Edit";
      editBtn.setAttribute("aria-pressed", bulkEditMode ? "true" : "false");
      editBtn.classList.toggle("btn-primary", bulkEditMode);
      editBtn.classList.toggle("btn-ghost", !bulkEditMode);
    }
    const n = selectedCatalogIds.size;
    if (bar) bar.hidden = !bulkEditMode;
    if (countEl) countEl.textContent = `${fmtNum(n)} selected`;
    if ($("btnBulkAssignFranchise")) $("btnBulkAssignFranchise").disabled = n === 0;
    if ($("btnBulkMarkWatched")) $("btnBulkMarkWatched").disabled = n === 0;
    if ($("btnBulkDelete")) $("btnBulkDelete").disabled = n === 0;
    const visibleCount = Array.isArray(visibleList) ? visibleList.length : 0;
    if (selAllBtn) selAllBtn.textContent = visibleCount > 0 ? `Select all visible (${fmtNum(visibleCount)})` : "Select all visible";
    if (headerCheck) {
      const visibleSelected = visibleCount > 0 ? visibleList.filter((i) => selectedCatalogIds.has(i.id)).length : 0;
      headerCheck.checked = visibleCount > 0 && visibleSelected === visibleCount;
      headerCheck.indeterminate = visibleSelected > 0 && visibleSelected < visibleCount;
    }
  }

  function renderCatalog() {
      syncCtx();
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

    if (isEmpty) {
      updateBulkBar([]);
      return;
    }

    updateBulkBar(list);

    if (catalogLayout === "table") {
      $("catalogTableBody").innerHTML = list.map((item) => {
        const m = computeMetrics(item);
        const isSelected = bulkEditMode && selectedCatalogIds.has(item.id);
        const subParts = [];
        if (item.franchise) subParts.push(item.franchise);
        if (item.seasons > 0) subParts.push(`${item.seasons} ${item.seasons === 1 ? "season" : "seasons"}`);
        if (item.airYears) subParts.push(item.airYears);
        const airBadge = item.airStatus && AIR_LABELS[item.airStatus]
          ? `<span class="air-pill air-${escapeHtml(item.airStatus)}">${escapeHtml(AIR_LABELS[item.airStatus])}</span>`
          : "";
        return `
          <tr class="${isSelected ? "is-selected" : ""}">
            ${bulkEditMode ? `<td class="select-col"><input type="checkbox" class="bulk-check" data-bulk-select-id="${escapeHtml(item.id)}" ${isSelected ? "checked" : ""} aria-label="Select ${escapeHtml(item.title)}"></td>` : ""}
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
      $("catalogGridWrap").innerHTML = list.map((item) => renderQueueCard(item, { selectable: bulkEditMode })).join("");
    }
  }

  // Queue view
  function renderQueueCard(item, { selectable = false } = {}) {
      syncCtx();
    const m = computeMetrics(item);
    const isDone = m.remaining === 0 && m.total > 0;
    const isMovie = item.category === "movie";
    const isSelected = selectable && selectedCatalogIds.has(item.id);
    const art = item.posterUrl || episodeGuideCache.get(item.id)?.posterUrl || "";
    const artStyle = art ? ` style="--card-art: url('${escapeHtml(art.replace(/'/g, "%27"))}')"` : "";
    const topRight = isDone
      ? `<span class="badge status-completed">Completed</span>`
      : `<span class="title-sub">${fmtNum(m.remaining)} ${m.remaining === 1 ? "ep" : "eps"} left · ${m.min === null ? "no runtime" : fmtHours(m.remainingMin)}</span>`;
    const checkHtml = selectable
      ? `<label class="card-select-wrap" aria-label="Select ${escapeHtml(item.title)}"><input type="checkbox" class="bulk-check" data-bulk-select-id="${escapeHtml(item.id)}" ${isSelected ? "checked" : ""}></label>`
      : "";
    return `
      <article class="queue-card${art ? " has-art" : ""}${isSelected ? " is-selected" : ""}" data-preview-id="${escapeHtml(item.id)}"${artStyle}>
        <div class="media-card-top">
          <span class="media-card-badges">${checkHtml}<span class="badge ${item.category}">${CAT_LABELS[item.category] || item.category}</span></span>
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
      syncCtx();
    renderSpotlightAndContinue();
    const incomplete = items
      .map((item) => ({ item, m: computeMetrics(item) }))
      .filter(({ m }) => m.remaining > 0);

    const getRecencyMs = (it) => Date.parse(it?.lastWatchedAt || it?.updatedAt || "") || 0;
    const byRecentThenPct = (a, b) => {
      const rDiff = getRecencyMs(b.item) - getRecencyMs(a.item);
      if (rDiff !== 0) return rDiff;
      return b.m.pct - a.m.pct;
    };

    const almost = incomplete
      .filter(({ m }) => m.watched > 0 && m.pct >= 75)
      .sort(byRecentThenPct);

    const active = incomplete
      .filter(({ m }) => m.watched > 0 && m.pct < 75)
      .sort(byRecentThenPct);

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
  let franchiseFilterMode = "all";

  function renderFranchises() {
      syncCtx();
    const allFranchises = getFranchises().map((f) => {
      const totalWatchedEps = f.items.reduce((acc, it) => acc + computeMetrics(it).watched, 0);
      const totalAllEps = f.items.reduce((acc, it) => acc + computeMetrics(it).total, 0);
      const totalTimeMin = f.watchedMin + f.remainingMin;
      const pct = totalTimeMin > 0
        ? (f.watchedMin / totalTimeMin) * 100
        : (totalAllEps > 0 ? (totalWatchedEps / totalAllEps) * 100 : 0);
      const isDone = f.completed === f.total && f.total > 0;
      const isPending = totalWatchedEps === 0 && f.completed === 0;
      const catCounts = { tv: 0, anime: 0, movie: 0, doc: 0 };
      f.items.forEach((it) => { if (catCounts[it.category] != null) catCounts[it.category] += 1; });
      const nextCandidate = f.items
        .filter((it) => {
          const m = computeMetrics(it);
          return m.remaining > 0;
        })
        .sort((a, b) => {
          const ma = computeMetrics(a);
          const mb = computeMetrics(b);
          if ((ma.watched > 0) !== (mb.watched > 0)) return ma.watched > 0 ? -1 : 1;
          return a.title.localeCompare(b.title, "en");
        })[0] || null;
      return { ...f, pct, isDone, isPending, catCounts, nextCandidate };
    });

    // Summary line across all franchises
    const summaryEl = $("franchisesSummaryLine");
    if (summaryEl) {
      const doneCount = allFranchises.filter((f) => f.isDone).length;
      const activeCount = allFranchises.filter((f) => !f.isDone && !f.isPending).length;
      const totalRemMin = allFranchises.reduce((acc, f) => acc + f.remainingMin, 0);
      summaryEl.textContent = `${fmtNum(allFranchises.length)} franchises · ${fmtNum(doneCount)} completed · ${fmtNum(activeCount)} in progress · ${fmtHours(totalRemMin)} left`;
    }

    const q = ($("franchiseSearchInput")?.value || "").trim().toLowerCase();
    const sortBy = $("franchiseSortSelect")?.value || "hours-desc";

    const filtered = allFranchises.filter((f) => {
      if (franchiseFilterMode === "in-progress" && (f.isDone || f.isPending)) return false;
      if (franchiseFilterMode === "completed" && !f.isDone) return false;
      if (franchiseFilterMode === "pending" && !f.isPending) return false;
      if (franchiseFilterMode === "multi" && f.total < 2) return false;
      if (q) {
        const hitName = f.name.toLowerCase().includes(q);
        const hitTitle = f.items.some((it) => String(it.title || "").toLowerCase().includes(q));
        if (!hitName && !hitTitle) return false;
      }
      return true;
    });

    filtered.sort((a, b) => {
      switch (sortBy) {
        case "progress-desc":
          return b.pct - a.pct || b.watchedMin - a.watchedMin;
        case "remaining-desc":
          return b.remainingMin - a.remainingMin || b.total - a.total;
        case "titles-desc":
          return b.total - a.total || b.watchedMin - a.watchedMin;
        case "name-asc":
          return a.name.localeCompare(b.name, "en");
        case "hours-desc":
        default:
          return b.watchedMin - a.watchedMin || b.total - a.total;
      }
    });

    const emptyEl = $("franchiseEmpty");
    if (emptyEl) emptyEl.hidden = filtered.length > 0;
    const gridEl = $("franchiseFullGrid");
    if (!filtered.length) {
      gridEl.innerHTML = "";
      return;
    }

    const CAT_SHORT = { tv: "TV", anime: "Anime", movie: "Movies", doc: "Docs" };
    gridEl.innerHTML = filtered.map((f) => {
      const sortedForArt = [...f.items].sort((a, b) => computeMetrics(b).watchedMin - computeMetrics(a).watchedMin);
      let art = "";
      for (const it of sortedForArt) {
        art = it.posterUrl || episodeGuideCache.get(it.id)?.posterUrl || "";
        if (art) break;
      }
      const artStyle = art ? ` style="--card-art: url('${escapeHtml(art.replace(/'/g, "%27"))}')"` : "";
      const breakdown = Object.entries(f.catCounts)
        .filter(([, n]) => n > 0)
        .map(([k, n]) => `${n} ${CAT_SHORT[k]}`)
        .join(" · ");
      const previewTags = f.items.slice(0, 3).map((i) =>
        `<button class="chip clickable franchise-chip" type="button" data-open-id="${escapeHtml(i.id)}" title="${escapeHtml(i.title)}">${escapeHtml(i.title)}</button>`
      ).join("");
      const more = f.items.length > 3
        ? `<button class="chip clickable" type="button" data-filter-franchise="${escapeHtml(f.name)}">+${f.items.length - 3} more</button>`
        : "";
      const subRight = f.isDone
        ? `<span class="badge status-completed franchise-done-badge">Completed</span>`
        : `${fmtHours(f.remainingMin)} left`;
      const nextHtml = !f.isDone && f.nextCandidate
        ? `<button class="franchise-next-link" type="button" data-open-id="${escapeHtml(f.nextCandidate.id)}" title="Open ${escapeHtml(f.nextCandidate.title)}">
            <span>Next:</span> <strong>${escapeHtml(f.nextCandidate.title)}</strong>
          </button>`
        : "";
      return `
        <article class="franchise-full-card clickable${art ? " has-art" : ""}" data-filter-franchise="${escapeHtml(f.name)}" data-preview-franchise="${escapeHtml(f.name)}" role="button" tabindex="0"${artStyle}>
          <div class="franchise-head">
            <h2 class="franchise-name">${escapeHtml(f.name)}</h2>
            <div class="franchise-head-right">
              <span class="franchise-hours-pill">${fmtHours(f.watchedMin)}</span>
              <button class="franchise-edit-btn" type="button" data-rename-franchise="${escapeHtml(f.name)}" aria-label="Rename or merge ${escapeHtml(f.name)}" title="Rename or merge franchise">
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M12 20h9"></path>
                  <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
                </svg>
              </button>
            </div>
          </div>
          <div class="franchise-sub-row">
            <span class="franchise-sub">${f.completed} of ${f.total} completed · ${fmtNum(f.pct, 0)}%</span>
            <span class="franchise-sub-right">${subRight}</span>
          </div>
          <div class="franchise-breakdown">${escapeHtml(breakdown)}</div>
          <div class="progress-track">
            <div class="progress-fill ${f.isDone ? "ok" : "anime"}" style="width:${f.pct.toFixed(1)}%"></div>
          </div>
          ${nextHtml}
          <div class="franchise-tags">${previewTags}${more}</div>
        </article>
      `;
    }).join("");
  }

  function renderDetailView() {
      syncCtx();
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
    const isEs = window.WatchlogI18n?.getLang() === "es";
    const officialRating = guide?.officialRating ?? item.officialRating ?? null;
    const ratingLabel = isMovie || item.externalSource === "cinemeta"
      ? (isEs ? "Calificación IMDb" : "IMDb rating")
      : (item.externalSource === "anilist" ? (isEs ? "Calificación AniList" : "AniList rating") : (isEs ? "Calificación TVMaze" : "TVMaze rating"));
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
    const rawSummary = guide?.summary || item.summary || "";
    const cachedEsSummary = isEs && rawSummary ? window.WatchlogI18n?.getCachedTranslation(rawSummary) : null;
    const shownSummary = cachedEsSummary || rawSummary;
    const displayGenres = genres.slice(0, 4).map((g) => (isEs && window.WatchlogI18n ? window.WatchlogI18n.translateGenre(g) : g));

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
          ${parseFranchises(item.franchise).map((f) => `<button class="chip clickable" type="button" data-filter-franchise="${escapeHtml(f)}">${escapeHtml(f)}</button>`).join("")}
        </div>
        <h1 class="detail-title" id="detailTitle">${escapeHtml(item.title)}</h1>
        ${item.originalTitle && item.originalTitle.trim().toLowerCase() !== item.title.trim().toLowerCase() ? `<p class="detail-orig-title">${escapeHtml(item.originalTitle)}</p>` : ""}
        ${rawSummary ? `<p class="detail-summary" id="detailSummaryText">${escapeHtml(shownSummary)}</p>` : ""}
        <div class="detail-progress-box">
          <div class="progress-meta">
            <span>${isMovie
              ? (movieWatched ? (isEs ? "Película vista" : "Movie watched") : (isEs ? "Aún sin ver" : "Not watched yet"))
              : `${fmtNum(m.watched)} / ${fmtNum(m.total)} ${isEs ? "episodios vistos" : "episodes watched"}`}</span>
            <span>${fmtNum(m.pct, 1)}%</span>
          </div>
          <div class="progress-track">
            <div class="progress-fill ${m.remaining === 0 && m.total > 0 ? "ok" : item.category}" style="width:${m.pct.toFixed(1)}%"></div>
          </div>
        </div>
        <div class="detail-stats-row">
          <span>${isEs ? "Visto" : "Watched"}: <strong>${fmtHours(m.watchedMin)}</strong></span>
          <span>${isEs ? "Resta" : "Remaining"}: <strong>${m.min === null ? (isEs ? "sin duración" : "no runtime") : fmtHours(m.remainingMin)}</strong></span>
          <span>${isMovie ? (isEs ? "Duración" : "Runtime") : (isEs ? "Duración/ep" : "Runtime/ep")}: <strong>${m.min === null ? "—" : `${fmtNum(m.min)} min`}</strong></span>
          ${!isMovie ? `<span>${isEs ? "Temporadas" : "Seasons"}: <strong>${fmtNum(item.seasons || (guide?.seasons.length || 0))}</strong></span>` : ""}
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
            <span class="detail-side-label">${isEs ? "Cadena" : "Network"}</span>
            <span class="detail-side-val">${escapeHtml(network)}</span>
          </div>
        ` : ""}
        <div class="detail-side-row">
          <span class="detail-side-label">${isEs ? "Mi calificación" : "My rating"}</span>
          <span class="star-picker" role="group" aria-label="Personal rating">${starsHtml}</span>
        </div>
        ${displayGenres.length ? `
          <div class="detail-genres">
            ${displayGenres.map((g) => `<span class="genre-chip">${escapeHtml(g)}</span>`).join("")}
          </div>
        ` : ""}
        ${isMovie ? `
          <button class="btn ${movieWatched ? "btn-ghost" : "btn-primary"} btn-sm btn-block" id="btnToggleMovieWatched" type="button">
            ${movieWatched ? (isEs ? "✓ Vista (clic para desmarcar)" : "✓ Watched (click to unmark)") : (isEs ? "Marcar como vista" : "Mark as watched")}
          </button>
        ` : `
          ${nextEpLabel ? `<button class="btn btn-primary btn-sm btn-block" id="btnJumpNextEp" type="button">${isEs ? "Siguiente episodio" : "Next episode"} (${nextEpLabel})</button>` : ""}
          ${m.remaining === 0 && m.total > 0 ? `<span class="badge status-completed" style="justify-content:center">${isEs ? "Todos los episodios vistos" : "All aired episodes watched"}</span>` : ""}
          <button class="btn btn-ghost btn-sm btn-block" id="btnMarkSeriesComplete" type="button">
            ${m.remaining === 0 && m.total > 0 ? (isEs ? "✓ Completada (desmarcar todo)" : "✓ Completed (unmark all)") : (isEs ? "Marcar serie completa" : "Mark series complete")}
          </button>
        `}
      </aside>
    `;

    // On-demand EN -> ES synopsis translation (cached persistently in localStorage)
    if (isEs && rawSummary && !cachedEsSummary && window.WatchlogI18n?.translateToEs) {
      const targetId = item.id;
      window.WatchlogI18n.translateToEs(rawSummary).then((translated) => {
        if (window.WatchlogI18n?.getLang() !== "es") return;
        if (getDetailItemId() !== targetId) return;
        const el = $("detailSummaryText");
        if (el && translated) el.textContent = translated;
      });
    }

    // Seasons & episodes
    const grid = $("seasonCardsGrid");
    const panel = $("seasonEpisodesPanel");
    const movieCastPanel = $("movieCastPanel");
    const movieCastList = $("movieCastList");
    const movieCastHeading = $("movieCastHeading");
    const btnSyncDetail = $("btnSyncDetail");
    if (btnSyncDetail) btnSyncDetail.hidden = isMovie;
    const sectionHead = document.querySelector(".detail-section-head");
    if (sectionHead) sectionHead.hidden = isMovie;

    const ROLE_ES = { "Cast": "Reparto", "Director": "Director", "Writer": "Guionista" };
    const renderCastCardHtml = (c) => {
      const name = c?.name || "";
      const rawRole = c?.character || "";
      const role = isEs ? (ROLE_ES[rawRole] || rawRole) : rawRole;
      const img = c?.image || "";
      const initials = name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
      return `
        <div class="cast-card">
          ${img
            ? `<img class="cast-avatar" src="${escapeHtml(img)}" alt="${escapeHtml(name)}" loading="lazy" onerror="this.style.display='none';if(this.nextElementSibling)this.nextElementSibling.style.display='flex';"><div class="cast-avatar-fallback" aria-hidden="true" style="display:none">${escapeHtml(initials)}</div>`
            : `<div class="cast-avatar-fallback" aria-hidden="true">${escapeHtml(initials)}</div>`}
          <div class="cast-info">
            <span class="cast-name" title="${escapeHtml(name)}">${escapeHtml(name)}</span>
            ${role ? `<span class="cast-role" title="${escapeHtml(role)}">${escapeHtml(role)}</span>` : ""}
          </div>
        </div>
      `;
    };

    const isDoc = item.category === "doc";
    if (movieCastPanel && movieCastList) {
      const movieCast = Array.isArray(item.cast) ? item.cast : [];
      const hasMissingPortraits = movieCast.some((c) => !c.image || !c.character);
      const showInlineCast = (isMovie || (isDoc && (!guide || !guide.seasons.length))) && movieCast.length > 0;
      if (showInlineCast) {
        if (movieCastHeading) movieCastHeading.textContent = isEs ? "Reparto y equipo" : "Cast & crew";
        movieCastList.innerHTML = movieCast.map(renderCastCardHtml).join("");
        movieCastPanel.hidden = false;
      } else {
        movieCastPanel.hidden = true;
        movieCastList.innerHTML = "";
      }

      // Lazy enrich portraits + roles (Director / Writer / Cast) for movies & documentaries
      if ((isMovie || isDoc) && item.externalSource === "cinemeta" && item.externalId && (!movieCast.length || hasMissingPortraits) && !item._castLoading) {
        item._castLoading = true;
        const tId = item.id;
        (async () => {
          try {
            let nextCast = movieCast.map((c) => ({ ...c }));
            if (!nextCast.length || nextCast.every((c) => !c.character)) {
              const r = await fetch(`https://v3-cinemeta.strem.io/meta/movie/${encodeURIComponent(item.externalId)}.json`);
              const json = r.ok ? await r.json() : null;
              if (json?.meta && window.WatchlogApi?.buildCinemetaCastList) {
                nextCast = window.WatchlogApi.buildCinemetaCastList(json.meta);
              }
            }
            if (nextCast.length && window.WatchlogApi?.enrichCastPortraits) {
              await window.WatchlogApi.enrichCastPortraits(nextCast);
            }
            if (nextCast.length) {
              item.cast = nextCast;
              if (getDetailItemId() === tId) renderDetailView();
            }
          } catch (_) {}
        })();
      }
    }

    if (!guide || !guide.seasons.length) {
      $("detailSeasonsMeta").textContent = "";
      grid.innerHTML = "";
      panel.hidden = true;
      return;
    }

    const watchedSet = new Set(Array.isArray(item.watchedEpIds) ? item.watchedEpIds : []);
    $("detailSeasonsMeta").textContent = isEs
      ? `${guide.seasons.length} temporadas · ${guide.airedTotal} episodios emitidos`
      : `${guide.seasons.length} seasons · ${guide.airedTotal} aired episodes`;

    grid.innerHTML = guide.seasons.map((s) => {
      const airedEps = s.episodes.filter((e) => e.aired);
      const seenCount = airedEps.filter((e) => watchedSet.has(e.id)).length;
      const pct = airedEps.length > 0 ? (seenCount / airedEps.length) * 100 : 0;
      const isComplete = airedEps.length > 0 && seenCount === airedEps.length;
      const isActive = s.number === activeSeasonNum;
      const label = isEs ? `Temporada ${s.number}` : `Season ${s.number}`;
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
    $("activeSeasonTitle").textContent = isEs ? `Temporada ${activeSeason.number}` : `Season ${activeSeason.number}`;
    $("activeSeasonMeta").textContent = isEs
      ? `${seenInSeason} de ${airedCount} episodios emitidos vistos`
      : `${seenInSeason} of ${airedCount} aired episodes watched`;

    // Season synopsis card
    const synCard = $("seasonSynopsisCard");
    if (synCard) {
      const sMeta = guide.seasonsMeta?.[activeSeason.number] || null;
      const rawSeasonSyn = sMeta?.summary || "";
      const dateSpan = [sMeta?.premiereDate, sMeta?.endDate].filter(Boolean).join(" → ");
      if (rawSeasonSyn || dateSpan) {
        const cachedSeasonSyn = isEs && rawSeasonSyn ? window.WatchlogI18n?.getCachedTranslation(rawSeasonSyn) : null;
        synCard.innerHTML = `
          <div class="season-synopsis-head">
            <span class="season-synopsis-label">${isEs ? `Sinopsis · Temporada ${activeSeason.number}` : `Season ${activeSeason.number} synopsis`}</span>
            ${dateSpan ? `<span class="season-synopsis-dates">${escapeHtml(dateSpan)}</span>` : ""}
          </div>
          <p class="season-synopsis-text" id="seasonSynopsisText">${escapeHtml(cachedSeasonSyn || rawSeasonSyn || (isEs ? "Sin sinopsis disponible para esta temporada." : "No synopsis available for this season."))}</p>
        `;
        synCard.hidden = false;
        if (isEs && rawSeasonSyn && !cachedSeasonSyn && window.WatchlogI18n?.translateToEs) {
          const tItemId = item.id;
          const tSeason = activeSeason.number;
          window.WatchlogI18n.translateToEs(rawSeasonSyn).then((tr) => {
            if (!tr || window.WatchlogI18n?.getLang() !== "es") return;
            if (getDetailItemId() !== tItemId || getActiveSeasonNum() !== tSeason) return;
            const el = $("seasonSynopsisText");
            if (el) el.textContent = tr;
          });
        }
      } else {
        synCard.hidden = true;
        synCard.innerHTML = "";
      }
    }

    // 1/4 Cast panel (left) + 3/4 Episodes (right)
    const splitEl = $("detailContentSplit");
    const castPanel = $("detailCastPanel");
    const castTitle = $("detailCastTitle");
    const castList = $("detailCastList");
    const guideCast = Array.isArray(guide.cast) ? guide.cast : (Array.isArray(item.cast) ? item.cast : []);
    if (castPanel && castList && splitEl) {
      if (castTitle) castTitle.textContent = isEs ? "Reparto principal" : "Main cast";
      if (guideCast.length > 0) {
        castList.innerHTML = guideCast.map(renderCastCardHtml).join("");
        castPanel.hidden = false;
        splitEl.classList.remove("no-cast");
      } else {
        castPanel.hidden = true;
        castList.innerHTML = "";
        splitEl.classList.add("no-cast");
      }
    }

    // Lazy enrich older cached TVMaze guides missing cast / season synopses
    if (guide.showId && (!guide.cast || !guide.seasonsMeta) && !guide._castLoading) {
      guide._castLoading = true;
      const tItemId = item.id;
      Promise.all([
        fetch(`https://api.tvmaze.com/shows/${guide.showId}/seasons`).then((r) => (r.ok ? r.json() : [])).catch(() => []),
        fetch(`https://api.tvmaze.com/shows/${guide.showId}/cast`).then((r) => (r.ok ? r.json() : [])).catch(() => [])
      ]).then(([rawSeasonsMeta, rawCast]) => {
        const sm = {};
        (rawSeasonsMeta || []).forEach((s) => {
          if (!s || !s.number) return;
          sm[s.number] = {
            number: s.number,
            summary: stripHtml(s.summary) || "",
            premiereDate: s.premiereDate || "",
            endDate: s.endDate || "",
            image: s.image?.medium || s.image?.original || ""
          };
        });
        const seen = new Set();
        const cc = [];
        (rawCast || []).forEach((entry) => {
          const name = entry?.person?.name || "";
          if (!name || seen.has(name)) return;
          seen.add(name);
          cc.push({
            name,
            character: entry?.character?.name || "",
            image: entry?.person?.image?.medium || entry?.person?.image?.original || ""
          });
        });
        guide.seasonsMeta = sm;
        guide.cast = cc.slice(0, 16);
        if (window.FollowSeriesDB && typeof window.FollowSeriesDB.saveGuide === "function") {
          window.FollowSeriesDB.saveGuide(tItemId, guide).catch?.(() => {});
        }
        if (getDetailItemId() === tItemId) renderDetailView();
      });
    }

    const pendingEpTranslations = [];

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
                ↪ ${escapeHtml(xLink.label)}: ${isEs ? "continúa en" : "continues in"} ${escapeHtml(targetItem.title)} ${xEpCode}
              </button>`
            : `<span class="crossover-link-btn external" title="${isEs ? "Aún no está en tu biblioteca" : "Not in your library yet"}">
                ↪ ${escapeHtml(xLink.label)}: ${isEs ? "continúa en" : "continues in"} ${escapeHtml(xLink.targetTitle || xLink.targetId)} ${xEpCode} <small>(${isEs ? "no está en tu biblioteca" : "not in library"})</small>
              </span>`)
        : "";
      const rawEpDesc = ep.summary || "";
      const cachedEpDesc = isEs && rawEpDesc ? window.WatchlogI18n?.getCachedTranslation(rawEpDesc) : null;
      if (isEs && rawEpDesc && !cachedEpDesc) {
        pendingEpTranslations.push({ epId: ep.id, text: rawEpDesc });
      }
      return `
        <article class="episode-row ${checked ? "watched" : ""}" data-ep-row-id="${ep.id}" data-ep-s="${activeSeason.number}" data-ep-n="${ep.number}">
          <div class="episode-num">
            E${String(ep.number).padStart(2, "0")}
            <small>#${ep.globalNumber}</small>
          </div>
          <div class="episode-body">
            <div class="episode-title-row">
              <span class="episode-title">${escapeHtml(ep.name)}</span>
              ${!ep.aired ? `<span class="air-pill air-upcoming">${isEs ? "Próximo" : "Upcoming"}</span>` : ""}
              ${meta.length ? `<span class="episode-meta">${escapeHtml(meta.join(" · "))}</span>` : ""}
            </div>
            <p class="episode-desc" data-ep-desc-id="${ep.id}">${escapeHtml(cachedEpDesc || rawEpDesc)}</p>
            ${xBtnHtml}
          </div>
          <label class="ep-switch" title="${checked ? (isEs ? "Marcar como no visto" : "Mark as unwatched") : (isEs ? "Marcar como visto" : "Mark as watched")}">
            <input type="checkbox" data-ep-toggle-id="${ep.id}" ${checked ? "checked" : ""}>
            <span class="ep-slider" aria-hidden="true"></span>
            <span class="ep-switch-label">${checked ? (isEs ? "Visto" : "Watched") : (isEs ? "Pendiente" : "Pending")}</span>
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
          <button class="btn btn-sm btn-primary" type="button" data-crossover-target="${escapeHtml(cont.targetId)}" data-crossover-season="${cont.season}" data-crossover-ep="${cont.ep}">${isEs ? "Abrir" : "Open"} ${escapeHtml(nextSeries.title)}</button>
        </div>
      `;
    })();

    // Auto-translate uncached episode descriptions in small concurrent batches (ES mode)
    if (isEs && pendingEpTranslations.length > 0 && window.WatchlogI18n?.translateToEs) {
      const targetItemId = item.id;
      const targetSeasonNum = activeSeason.number;
      (async () => {
        const batchSize = 4;
        for (let i = 0; i < pendingEpTranslations.length; i += batchSize) {
          if (window.WatchlogI18n?.getLang() !== "es") return;
          if (getDetailItemId() !== targetItemId || getActiveSeasonNum() !== targetSeasonNum) return;
          const chunk = pendingEpTranslations.slice(i, i + batchSize);
          await Promise.all(chunk.map(async ({ epId, text }) => {
            const tr = await window.WatchlogI18n.translateToEs(text);
            if (!tr || window.WatchlogI18n?.getLang() !== "es") return;
            if (getDetailItemId() !== targetItemId || getActiveSeasonNum() !== targetSeasonNum) return;
            const el = document.querySelector(`[data-ep-desc-id="${epId}"]`);
            if (el) el.textContent = tr;
          }));
        }
      })();
    }

    // Scroll & highlight crossover destination episode if navigated via link
    if (pendingJumpTarget && pendingJumpTarget.itemId === item.id && pendingJumpTarget.season === activeSeason.number) {
      const targetEpNum = pendingJumpTarget.ep;
      pendingJumpTarget = null; setPendingJumpTarget(pendingJumpTarget);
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

    return {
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
      renderDetailView,
      setSpotlightPaused(val) { spotlightPaused = Boolean(val); },
      isSpotlightPaused() { return spotlightPaused; },
      stepSpotlight(delta) {
        const cur = spotlightIndex + delta;
        spotlightIndex = cur;
        renderSpotlightAndContinue();
      },
      setSpotlightIndex(idx) {
        spotlightIndex = Number(idx) || 0;
        renderSpotlightAndContinue();
      },
      getSpotlightIndex() { return spotlightIndex; },
      getSelectedIds() { return Array.from(selectedCatalogIds); },
      toggleSelectedId(id, checked) {
        if (checked) selectedCatalogIds.add(id);
        else selectedCatalogIds.delete(id);
        updateBulkBar(getFilteredItems());
      },
      selectAllVisible() {
        syncCtx();
        getFilteredItems().forEach((i) => selectedCatalogIds.add(i.id));
        renderCatalog();
      },
      clearSelection() {
        selectedCatalogIds.clear();
        renderCatalog();
      },
      toggleBulkEditMode() {
        bulkEditMode = !bulkEditMode;
        if (!bulkEditMode) selectedCatalogIds.clear();
        renderCatalog();
      },
      isBulkEditMode() { return bulkEditMode; },
      setFranchiseFilterMode(mode) {
        franchiseFilterMode = mode || "all";
        renderFranchises();
      },
      getFranchiseFilterMode() { return franchiseFilterMode; }
    };
  };
})();
