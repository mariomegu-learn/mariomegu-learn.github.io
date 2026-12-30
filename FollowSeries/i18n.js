/* Watchlog — Lightweight EN / ES Internationalization (i18n) */
(function () {
  "use strict";

  const STORAGE_KEY = "watchlog_lang_v1";

  const EN_LABELS = {
    cat: { tv: "TV Series", anime: "Anime", movie: "Movie", doc: "Documentary" },
    status: { watching: "Watching", completed: "Completed", pending: "Pending", paused: "Paused" },
    air: { ended: "Ended", airing: "Airing", upcoming: "Upcoming", tbd: "On hiatus / TBC" }
  };

  const ES_LABELS = {
    cat: { tv: "Serie TV", anime: "Anime", movie: "Película", doc: "Documental" },
    status: { watching: "Viendo", completed: "Completado", pending: "Pendiente", paused: "Pausado" },
    air: { ended: "Finalizada", airing: "En emisión", upcoming: "Próximamente", tbd: "En pausa / TBC" }
  };

  // Exact static UI string translations (EN -> ES)
  const ES_TEXT = {
    // Brand & Navigation
    "Personal archive": "Archivo personal",
    "Overview": "Resumen",
    "Library": "Biblioteca",
    "Up next": "A continuación",
    "Franchises": "Franquicias",
    "Data": "Datos",
    "Sync database": "Sincronizar BD",
    "Syncing...": "Sincronizando...",
    "Quick search": "Búsqueda rápida",
    "Add title": "Agregar título",
    "+ Add": "+ Agregar",
    "Auto-saved locally": "Guardado local automático",
    "Local only": "Solo local",

    // Overview / Dashboard
    "Watch overview": "Resumen visual",
    "Total time invested and progress across TV series, anime, movies, and documentaries.": "Tiempo total invertido y progreso en series TV, anime, películas y documentales.",
    "Export backup": "Exportar copia",
    "Decade activity": "Actividad por década",
    "Hours watched by release decade": "Horas vistas por década de estreno",
    "Shortcuts": "Atajos",
    "Quick actions": "Acciones rápidas",
    "Search": "Buscar",
    "Sync DB": "Sincronizar BD",
    "Breakdown by category": "Desglose por categoría",
    "Top franchises": "Franquicias destacadas",
    "Explore all": "Ver todas",
    "Most time invested": "Mayor tiempo invertido",
    "Recent activity": "Actividad reciente",
    "Latest updated titles": "Últimos títulos actualizados",
    "Open library": "Abrir biblioteca",
    "View queue": "Ver cola",
    "View all": "Ver todo",
    "Tracked titles": "Títulos registrados",
    "Completed": "Completados",
    "Episodes watched": "Episodios vistos",
    "Time remaining": "Tiempo restante",

    // Library
    "Browse your archive and update episodes in one click.": "Explora tu archivo y actualiza episodios con un clic.",
    "Sync status & runtime": "Sincronizar estado y duración",
    "Table": "Tabla",
    "Cards": "Tarjetas",
    "All categories": "Todas las categorías",
    "TV Series": "Series TV",
    "Movies": "Películas",
    "Documentaries": "Documentales",
    "All statuses": "Todos los estados",
    "Watching": "Viendo",
    "Pending": "Pendiente",
    "Paused": "Pausado",
    "All franchises": "Todas las franquicias",
    "All airing": "Toda emisión",
    "Airing": "En emisión",
    "Ended": "Finalizada",
    "Upcoming": "Próximamente",
    "Any rating": "Cualquier nota",
    "5★ only": "Solo 5★",
    "Rated (1★+)": "Calificados (1★+)",
    "All networks": "Todas las cadenas",
    "All decades": "Todas las décadas",
    "No year (Unknown)": "Sin año (Desconocido)",
    "Most hours watched": "Más horas vistas",
    "Highest progress %": "Mayor progreso %",
    "Most hours left": "Más horas restantes",
    "Closest to finishing": "Más cerca de terminar",
    "Name (A–Z)": "Nombre (A–Z)",
    "Release year (newest)": "Año de estreno (reciente)",
    "Release year (oldest)": "Año de estreno (antiguo)",
    "Recently updated": "Actualizados recientemente",
    "Clear filters": "Limpiar filtros",
    "Edit": "Editar",
    "Done": "Listo",
    "Select all visible": "Seleccionar visibles",
    "Clear": "Limpiar",
    "Mark watched": "Marcar vistos",
    "Delete selected": "Eliminar seleccionados",
    "Assign tags": "Asignar etiquetas",
    "Assign franchise tags": "Asignar etiquetas de franquicia",
    "Select one or more tags to apply to the selected titles.": "Selecciona una o varias etiquetas para aplicar a los títulos seleccionados.",
    "Add new tags (comma-separated, optional)": "Agregar nuevas etiquetas (separadas por coma, opcional)",
    "Add to existing tags": "Añadir a las existentes",
    "Replace existing tags": "Reemplazar las existentes",
    "Apply tags": "Aplicar etiquetas",
    "Title": "Título",
    "Category": "Categoría",
    "Status": "Estado",
    "Progress": "Progreso",
    "Min/ep": "Min/ep",
    "Watched": "Visto",
    "Left": "Resta",
    "Adjust": "Ajustar",
    "No results": "Sin resultados",
    "No titles match the current filters.": "Ningún título coincide con los filtros actuales.",

    // Up next / Queue
    "Continue watching": "Seguir viendo",
    "In-progress series sorted by completion proximity, plus titles not started yet.": "Series en progreso ordenadas por cercanía a completar, más títulos sin iniciar.",
    "Sync aired episodes": "Sincronizar episodios emitidos",
    "Almost done": "Casi terminadas",
    "In progress": "En progreso",
    "Not started": "Sin iniciar",

    // Franchises
    "Franchises & universes": "Franquicias y universos",
    "Automatic grouping of shared universes across your watch history.": "Agrupación automática de universos compartidos en tu historial.",
    "All": "Todas",
    "Universes (2+)": "Universos (2+)",
    "Most titles": "Más títulos",
    "No matching franchises": "No hay franquicias que coincidan",
    "Try a different search term or filter.": "Prueba con otro término o filtro.",

    // Detail View
    "← Back": "← Volver",
    "Fix match": "Corregir coincidencia",
    "Refresh episodes": "Actualizar episodios",
    "Delete title": "Eliminar título",
    "Seasons": "Temporadas",
    "Season": "Temporada",
    "Mark season watched": "Marcar temporada vista",
    "Unmark": "Desmarcar",

    // Data View
    "Data & backups": "Datos y copias",
    "All data is stored locally in your browser (GitHub Pages friendly, no backend needed).": "Todos los datos se guardan localmente en tu navegador (compatible con GitHub Pages, sin servidor).",
    "Local database (IndexedDB)": "Base de datos local (IndexedDB)",
    "Clear episode cache": "Limpiar caché de episodios",
    "Export library": "Exportar biblioteca",
    "Download a full JSON backup (to restore later) or a CSV file (compatible with Excel and Google Sheets).": "Descarga una copia completa en JSON (para restaurar luego) o un CSV (compatible con Excel y Google Sheets).",
    "Download JSON": "Descargar JSON",
    "Download CSV": "Descargar CSV",
    "Import JSON backup": "Importar copia JSON",
    "Restore a file previously exported from Watchlog. Replace your entire library or merge by title.": "Restaura un archivo exportado de Watchlog. Reemplaza toda la biblioteca o fusiona por título.",
    "Import & replace": "Importar y reemplazar",
    "Import & merge": "Importar y fusionar",
    "Automatic episode sync": "Sincronización automática de episodios",
    "Auto-sync on app startup (linked airing titles)": "Sincronizar al iniciar la app (títulos en emisión)",
    "Sync aired episodes now": "Sincronizar episodios ahora",
    "Import title list (TXT / CSV / JSON)": "Importar lista de títulos (TXT / CSV / JSON)",
    "File (.txt, .csv, .json)": "Archivo (.txt, .csv, .json)",
    "Default category": "Categoría por defecto",
    "Auto-detect (mixed list)": "Autodetectar (lista mixta)",
    "Default franchise (optional)": "Franquicia por defecto (opcional)",
    "Default status": "Estado por defecto",
    "None": "Ninguna",
    "Import new titles": "Importar nuevos títulos",
    "Clear selection": "Limpiar selección",

    // Modals, Drawer & Auth Gate
    "Sign in with Google to access your Watchlog library and sync your progress.": "Inicia sesión con Google para acceder a tu biblioteca de Watchlog y sincronizar tu progreso.",
    "Sign in with Google": "Iniciar sesión con Google",
    "Cancel": "Cancelar",
    "Confirm": "Confirmar",
    "Apply": "Aplicar",
    "Save": "Guardar",
    "Delete": "Eliminar",
    "Close": "Cerrar",
    "Rename or merge franchise": "Renombrar o fusionar franquicia",
    "Merge into existing franchise": "Fusionar en franquicia existente",
    "+ New name below…": "+ Nuevo nombre abajo…",
    "New franchise name": "Nombre de nueva franquicia",
    "Search TVMaze, AniList, or IMDb to re-link the exact title and optional season scope.": "Busca en TVMaze, AniList o IMDb para re-vincular el título exacto y el rango de temporadas opcional.",
    "Save franchise": "Guardar franquicia",
    "Save scope": "Guardar rango",
    "All seasons": "Todas las temporadas",
    "Episodes": "Episodios",
    "Details": "Detalles",
    "Explore": "Explorar",
    "Not rated": "Sin calificar",
    "Undo available": "Deshacer disponible",
    "to cancel": "para cancelar",
    "navigate": "navegar",
    "open": "abrir",
    "close": "cerrar",
    "Selected titles": "Títulos seleccionados",
    "Organize": "Organizar",
    "Destructive": "Destructivo",
    "Back to top": "Volver arriba"
  };

  const ES_PLACEHOLDERS = {
    "Search title, franchise, or notes... (/)": "Buscar título, franquicia o notas... (/)",
    "Filter franchises...": "Filtrar franquicias...",
    "Jump to title, franchise, or action...": "Ir a un título, franquicia o acción...",
    "Search correct title...": "Buscar título correcto...",
    "New franchise name...": "Nuevo nombre de franquicia...",
    "All seasons": "Todas las temporadas",
    "e.g. Marvel": "ej. Marvel"
  };

  const saved = (() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === "es" ? "es" : "en";
    } catch (_) {
      return "en";
    }
  })();

  let currentLang = saved;

  function translateText(text) {
    const trimmed = String(text || "").trim();
    if (!trimmed) return text;
    if (currentLang === "es" && ES_TEXT[trimmed]) {
      return text.replace(trimmed, ES_TEXT[trimmed]);
    }
    return text;
  }

  function applyDomTranslations(root = document) {
    document.documentElement.lang = currentLang;

    // 1. Text nodes inside common UI elements (skip scripts, styles, user content containers)
    const skipTags = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "CODE", "PRE"]);
    const skipIds = new Set(["catalogTableBody", "catalogGridWrap", "franchiseFullGrid", "topList", "recentActivityList", "detailHero", "episodeList", "continueWatchingRow", "overviewSpotlight", "cmdPaletteList", "addSearchResults", "fixMatchResults", "firebaseConfigInput", "batchImportPreview"]);

    const walker = document.createTreeWalker(root.body || root, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        let el = node.parentElement;
        while (el) {
          if (skipTags.has(el.tagName)) return NodeFilter.FILTER_REJECT;
          if (el.id && skipIds.has(el.id)) return NodeFilter.FILTER_REJECT;
          el = el.parentElement;
        }
        return NodeFilter.FILTER_ACCEPT;
      }
    });

    const nodes = [];
    let n = walker.nextNode();
    while (n) {
      nodes.push(n);
      n = walker.nextNode();
    }

    nodes.forEach((node) => {
      if (node.__wlOrig === undefined) {
        node.__wlOrig = node.nodeValue;
      }
      const orig = node.__wlOrig;
      node.nodeValue = currentLang === "es" ? translateText(orig) : orig;
    });

    // 2. Placeholders
    (root.querySelectorAll ? root.querySelectorAll("input[placeholder], textarea[placeholder]") : []).forEach((el) => {
      if (el.dataset.i18nOrigPh === undefined) {
        el.dataset.i18nOrigPh = el.getAttribute("placeholder") || "";
      }
      const origPh = el.dataset.i18nOrigPh;
      el.setAttribute("placeholder", currentLang === "es" ? (ES_PLACEHOLDERS[origPh] || origPh) : origPh);
    });

    // 3. Language toggle buttons
    const btnDesk = document.getElementById("btnLangToggle");
    const btnMob = document.getElementById("btnLangToggleMobile");
    const nextCode = currentLang === "en" ? "ES" : "EN";
    const titleStr = currentLang === "en" ? "Switch to Spanish (ES)" : "Cambiar a Inglés (EN)";
    if (btnDesk) {
      btnDesk.textContent = nextCode;
      btnDesk.title = titleStr;
      btnDesk.setAttribute("aria-label", titleStr);
    }
    if (btnMob) {
      btnMob.textContent = nextCode;
      btnMob.title = titleStr;
      btnMob.setAttribute("aria-label", titleStr);
    }
  }

  function getLabels() {
    return currentLang === "es" ? ES_LABELS : EN_LABELS;
  }

  function setLang(lang, { persist = true } = {}) {
    const next = lang === "es" ? "es" : "en";
    currentLang = next;
    if (persist) {
      try { localStorage.setItem(STORAGE_KEY, next); } catch (_) {}
    }
    applyDomTranslations(document);
    window.dispatchEvent(new CustomEvent("watchlog:langchange", { detail: { lang: next } }));
    return next;
  }

  function toggleLang() {
    return setLang(currentLang === "en" ? "es" : "en");
  }

  const TR_CACHE_KEY = "watchlog_tr_cache_v1";
  const GENRE_ES = {
    "Action": "Acción",
    "Adventure": "Aventura",
    "Animation": "Animación",
    "Anime": "Anime",
    "Comedy": "Comedia",
    "Crime": "Crimen",
    "Documentary": "Documental",
    "Drama": "Drama",
    "Family": "Familia",
    "Fantasy": "Fantasía",
    "History": "Historia",
    "Horror": "Terror",
    "Legal": "Legal",
    "Medical": "Médico",
    "Music": "Música",
    "Musical": "Musical",
    "Mystery": "Misterio",
    "Romance": "Romance",
    "Science-Fiction": "Ciencia ficción",
    "Sci-Fi": "Ciencia ficción",
    "Slice of Life": "Recuentos de la vida",
    "Sports": "Deportes",
    "Supernatural": "Sobrenatural",
    "Suspense": "Suspenso",
    "Thriller": "Suspenso",
    "War": "Guerra",
    "Western": "Wéstern"
  };

  let trCache = null;
  function loadTrCache() {
    if (trCache) return trCache;
    try {
      const raw = localStorage.getItem(TR_CACHE_KEY);
      trCache = raw ? JSON.parse(raw) : {};
    } catch (_) {
      trCache = {};
    }
    return trCache;
  }

  function saveTrCache() {
    try {
      const keys = Object.keys(trCache || {});
      if (keys.length > 250) {
        const keep = keys.slice(keys.length - 250);
        const pruned = {};
        keep.forEach((k) => { pruned[k] = trCache[k]; });
        trCache = pruned;
      }
      localStorage.setItem(TR_CACHE_KEY, JSON.stringify(trCache));
    } catch (_) {}
  }

  const inflightTr = new Map();

  function hashText(str) {
    let h = 2166136261;
    const s = String(str || "");
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0).toString(36) + "_" + s.length;
  }

  function getCachedTranslation(text) {
    const clean = String(text || "").trim();
    if (!clean || currentLang !== "es") return null;
    const cache = loadTrCache();
    return cache[hashText(clean)] || null;
  }

  async function translateToEs(text) {
    const clean = String(text || "").trim();
    if (!clean) return "";
    const key = hashText(clean);
    const cache = loadTrCache();
    if (cache[key]) return cache[key];
    if (inflightTr.has(key)) return inflightTr.get(key);

    const p = (async () => {
      try {
        const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=es&dt=t&q=${encodeURIComponent(clean)}`;
        const res = await fetch(url);
        if (!res.ok) return clean;
        const data = await res.json();
        const translated = Array.isArray(data?.[0])
          ? data[0].map((seg) => (Array.isArray(seg) ? seg[0] : "")).join("").trim()
          : "";
        if (translated) {
          cache[key] = translated;
          saveTrCache();
          return translated;
        }
        return clean;
      } catch (_) {
        return clean;
      } finally {
        inflightTr.delete(key);
      }
    })();

    inflightTr.set(key, p);
    return p;
  }

  function translateGenre(g) {
    if (currentLang !== "es") return g;
    return GENRE_ES[g] || g;
  }

  window.WatchlogI18n = {
    getLang: () => currentLang,
    setLang,
    toggleLang,
    applyDomTranslations,
    getLabels,
    getCachedTranslation,
    translateToEs,
    translateGenre,
    t(enStr) {
      if (currentLang === "es" && ES_TEXT[enStr]) return ES_TEXT[enStr];
      return enStr;
    }
  };
})();
