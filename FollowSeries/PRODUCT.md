# Watchlog — Product Truth

**Watchlog** is a personal, offline-first web application for tracking TV series, anime, movies, and documentaries — focused on total watch-time analytics, episode-level progress, franchise organization, and manual cloud backup.

## Primary Users & Use Case
- Single-user personal tracker hosted on GitHub Pages (`https://mariomegu-learn.github.io/FollowSeries/`).
- Works fully offline via `IndexedDB` (`followseries_db` v1) with optional **manual-only** Firebase Firestore sync (`tv-movies-c3ebd`) using differential uploads and soft-delete tombstones.

## Core Surfaces
- **Overview (`#overview`)**: Bento analytics dashboard — live greeting/clock with cumulative sparkline, completion & episode donut rings, clickable vertical decade bar chart, quick shortcuts, category progress bars, biggest time investments, top franchises, and recently updated activity.
- **Up next (`#up-next`)**: Auto-advancing Hero Spotlight carousel, horizontal `Continue watching` strip, and completion-sorted queue (`Almost done`, `In progress`, `Not started`).
- **Library (`#library`)**: Fast table & card browsing with combinable filters (category, status, franchise, airing state, minimum rating, network, release decade), release-year sorting, persistent preferences, and `Ctrl+K` quick command palette.
- **Title Detail (`#title/<id>`)**: Full poster hero, official metadata (TVMaze / AniList / Cinemeta IMDb), personal 5-star rating, season cards, episode toggle switches, crossover & continuation links (including *not in library* notices), **Fix match** modal (API re-link, franchise selector, editable season scope), Undo toasts, and `N` keyboard shortcut.
- **Franchises (`#franchises`)**: Shared-universe cards linking directly into filtered Library views.
- **Data (`#data`)**: JSON/CSV export, JSON backup restore, non-destructive **TXT / CSV / JSON** list importer with preview, Firebase manual sync controls, and episode sync settings.

## Key Constraints
- UI language: **100% English**.
- Zero build step (static HTML/CSS/JS deployed directly to GitHub Pages).
- Free, CORS-friendly public APIs only (TVMaze, AniList GraphQL, Cinemeta IMDb).
- Manual-only Firestore writes (`AUTO_CLOUD_SYNC_ENABLED = false`) with differential sync to protect Spark-plan quotas.
