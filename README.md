# ourLight (v35) — Family & Shop Laser Studio + ourLight 3D

Shared laser design, 5-layer 3D relief carving, and USB / Wi-Fi machine control studio built for **`https://ourlight.alongwithyou.app`**.

## Included in This Repository
- **`index.html`** — Main `ourLight` studio (Pro Mode + Apprentice Mode, USB Web Serial, local Wi-Fi bridge support, defragged small-screen layout, and built-in **`🗿 3D`** drawer).
- **`3d.html`** — Built-in **`ourLight 3D`** automatic border-trim & 5-layer cool-step perspective relief builder (`⚡ Send to ourLight` and `➕ Add to Canvas`).
- **`_worker.js`** — Cloudflare Pages Advanced Mode Worker powering instant Cloud Sync (`/api/sync/*`) across phone and shop laptop (`drdirt` room) plus zero-stale-cache HTML headers.
- **`manifest.json` & `sw.js`** — Installable PWA config and offline-capable service worker.
- **`icon-512.png`, `icon-maskable-512.png`, `icon-192.png`, `apple-touch-icon.png`, `favicon.ico`** — Dual-beam `ourLight` app icons.

## Cloudflare Pages Build Settings
- **Production branch:** `main`
- **Framework preset:** `None`
- **Build command:** *(leave blank)*
- **Build output directory:** `/`
- **Custom domain:** `ourlight.alongwithyou.app`
