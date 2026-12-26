/* Watchlog — Shared Utility Helpers (pure functions, no DOM side effects) */
(function () {
  "use strict";

  function fmtNum(n, decimals = 0) {
    return Number(n || 0).toLocaleString("en-US", {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  }

  function fmtHours(minutes) {
    const h = (minutes || 0) / 60;
    return `${fmtNum(h, 1)} h`;
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function stripHtml(html) {
    return String(html || "")
      .replace(/<[^>]*>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/\s+/g, " ")
      .trim();
  }

  function toNetRuntime(rawMinutes, category) {
    const n = Number(rawMinutes);
    if (!Number.isFinite(n) || n <= 0) return null;
    if (category === "movie") return Math.round(n);
    if (n >= 56 && n <= 64) return 43;
    if (n >= 40 && n <= 46) return Math.round(n);
    if (n >= 28 && n <= 32) return category === "anime" ? 24 : 22;
    if (n >= 20 && n <= 25) return Math.round(n);
    return Math.round(n);
  }

  function parseSeasonScopeInput(raw) {
    const str = String(raw || "").trim();
    if (!str) return null;
    const set = new Set();
    str.split(",").forEach((part) => {
      const token = part.trim();
      if (!token) return;
      const range = token.match(/^(\d+)\s*[-–]\s*(\d+)$/);
      if (range) {
        const a = Math.max(1, parseInt(range[1], 10));
        const b = Math.max(a, parseInt(range[2], 10));
        for (let i = a; i <= Math.min(b, 200); i++) set.add(i);
      } else {
        const single = parseInt(token, 10);
        if (Number.isFinite(single) && single >= 1 && single <= 200) set.add(single);
      }
    });
    const list = Array.from(set).sort((a, b) => a - b);
    return list.length > 0 ? list : null;
  }

  function formatSeasonScope(list) {
    if (!Array.isArray(list) || !list.length) return "";
    const sorted = Array.from(new Set(list)).sort((a, b) => a - b);
    const parts = [];
    let start = sorted[0];
    let prev = sorted[0];
    for (let i = 1; i <= sorted.length; i++) {
      const cur = sorted[i];
      if (cur === prev + 1) {
        prev = cur;
        continue;
      }
      parts.push(start === prev ? String(start) : `${start}-${prev}`);
      start = cur;
      prev = cur;
    }
    return parts.join(", ");
  }

  function computeMetrics(item) {
    const total = Math.max(0, Number(item.totalEpisodes) || 0);
    const watched = Math.min(total || Number(item.watchedEpisodes) || 0, Math.max(0, Number(item.watchedEpisodes) || 0));
    const remaining = Math.max(0, total - watched);
    const pct = total > 0 ? (watched / total) * 100 : 0;
    const min = item.minutesPerEpisode === null || item.minutesPerEpisode === "" || Number.isNaN(Number(item.minutesPerEpisode))
      ? null
      : Number(item.minutesPerEpisode);
    const watchedMin = min !== null ? watched * min : 0;
    const remainingMin = min !== null ? remaining * min : 0;
    const totalMin = min !== null ? total * min : 0;
    return { total, watched, remaining, pct, min, watchedMin, remainingMin, totalMin };
  }

  function parseFranchises(raw) {
    const arr = Array.isArray(raw) ? raw : String(raw || "").split(/[,;|]/);
    const seen = new Set();
    const out = [];
    arr.forEach((part) => {
      const clean = String(part || "").trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (seen.has(key)) return;
      seen.add(key);
      out.push(clean);
    });
    return out;
  }

  function formatFranchises(list) {
    return parseFranchises(list).join(", ");
  }

  window.WatchlogUtils = {
    fmtNum,
    fmtHours,
    escapeHtml,
    stripHtml,
    toNetRuntime,
    parseSeasonScopeInput,
    formatSeasonScope,
    parseFranchises,
    formatFranchises,
    computeMetrics
  };
})();
