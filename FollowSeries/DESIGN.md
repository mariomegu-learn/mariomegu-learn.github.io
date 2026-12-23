# Watchlog — Design System

## Visual Direction
- **Midnight Cinema Bento**: Deep midnight-navy surfaces (`#0b0f18` / `#111827`), soft translucent glassmorphic cards, electric-blue primary actions (`#2563eb → #1d4ed8`, WCAG AA compliant white text), subtle neutral elevation shadows (no harsh colored halos), and warm gold star ratings (`#fbbf24`).

## Typography
- **Display**: `Sora` (500, 600, 700, 800) — headings, hero titles, big numeric KPIs.
- **Body & UI**: `DM Sans` (400, 500, 600, 700) — readable labels, metadata, and tables with `tabular-nums`.

## Core Tokens
- `--bg`: `#0b0f18`
- `--surface`: `#111827`
- `--surface-raised`: `#182235`
- `--text`: `#eef1f6`
- `--text-muted`: `#93a0b5`
- `--text-subtle`: `#8fa0b8` (WCAG AA contrast on dark surfaces)
- `--accent`: `#3b82f6` (`--btn-primary`: `#2563eb → #1d4ed8`)
- Category accents: `--tv: #f5a524`, `--anime: #22d3ee`, `--movie: #fb7185`, `--doc: #14b8a6`, `--ok: #34d399`

## Layout & Navigation
- **Desktop (`> 860px`)**: `64px` sticky glassmorphic top navbar (`Watchlog` brand left · centered pill navigation · `Sync database`, `Quick search`, `+ Add` right). Compact breakpoints keep all actions visible down to `861px`.
- **Mobile (`≤ 860px`)**: Sticky compact top bar (`Watchlog`, `🔍`, `↻`, `+ Add`) + fixed bottom tab bar with `env(safe-area-inset-bottom)` support.
- **Cards**: Rounded glassmorphic containers (`18px` radius on dashboard panels, `12–13px` on nested cards), reusable `.queue-card` layout across **Up next** and **Library (`Cards`)**.
