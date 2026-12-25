# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

A set of lab protocol Progressive Web Apps (PWAs) served from Firebase Hosting (project `protocol-4db98`, https://protocol-4db98.web.app). All apps share one React/Vite bundle; each is served from its own directory with its own manifest so it can be installed as a separate home-screen app on Android/iOS.

| Path | App | Page component |
|---|---|---|
| `/home/` | Home menu and Data Logs (`#/logs`) | `Home.tsx`, `LogsViewer.tsx` |
| `/ihc/` | Double IHC timer | `Timer.tsx` |
| `/dab/` | IHC DAB timer | `IhcDab.tsx` |
| `/fluoro/` | IHC Fluoro timer | `IhcFluoro.tsx` |
| `/ish/` | ISHpalette timer | `IshPalette.tsx` |
| `/rnascope/` | RNAscope RED timer | `RnaScope.tsx` |
| `/msc/` | Protocol (cell culture passage, cell counting) | `Protocol.tsx` |
| `/digest/` | Tissue Digest (組織コラゲナーゼ処理・初代培養 P0: post-digestion strainer filtration, full seeding) | `TissueDigest.tsx` |
| `/thaw/` | Cell Thaw (細胞解凍: thawing and seeding, medium prep) | `CellThaw.tsx` |
| `/freeze/` | Cell Freeze (細胞凍結: harvest, count, 5% final DMSO, slow freeze at -80°C overnight → LN2) | `CellFreeze.tsx` |
| `/pellet/` | Chondro Pellet (軟骨ペレット作成: chondrogenic pellet culture) | `ChondroPellet.tsx` |
| `/facs/` | FACS 単色 (single-color MSC flow cytometry PBS / 1:100 calculator & timer) | `FlowCytometry.tsx` |
| `/plan/` | 本日の実験計画 (PC-pushed custom multi-method daily plan runner) | `DailyPlan.tsx` |

## Repository Structure

```
frontend/                    # React + Vite source (the only source of the apps)
├── src/App.tsx              # HashRouter; picks the start route from the app directory
├── src/pages/               # One page per app, plus Home and LogsViewer
├── src/components/ProtocolTimerPage.tsx  # Shared step timer used by IHC DAB, IHC Fluoro, Cell Thaw
├── src/firebase.ts          # Firestore client (config from VITE_FIREBASE_* env vars)
└── public/                  # sw.js, manifest_<app>.json, icons/<app>/
firebase.json, .firebaserc   # Firebase Hosting (serves frontend/dist) and Firestore config
firestore.rules              # Firestore security rules (schema-validating, no auth yet)
tools/thaw-form/             # Apps Script (clasp) that created the Cell Thaw Google Form
docs/                        # Old GitHub Pages build output; no longer built or deployed
```

## Development Commands

Run these in `frontend/`:

- `npm ci`: install dependencies
- `npm run build`: type-check and build to `frontend/dist/`. The `perAppEntries` plugin in `vite.config.ts` copies `index.html` into each app directory (`APPS` list).
- `npm run preview`: serve the build locally, then open `/<app>/` (for example `/thaw/`)
- `npm run lint`: oxlint

The build needs `frontend/.env.local` with the `VITE_FIREBASE_*` values (see `frontend/.env.example`). It is gitignored. In a git worktree, copy it from the main checkout before building. Without it the apps load but Firestore reads and writes are skipped.

Stop a running `vite preview` before `npm ci` on Windows: it locks the rolldown native binary and `npm ci` fails with EPERM.

## Deployment

There is no CI. Deploy by hand after merging to `main`:

1. `npm run build` in `frontend/` (with `.env.local` present)
2. `npx firebase-tools deploy --only hosting --project protocol-4db98` from the repo root

Pushing to `main` does not deploy anything. Deploy Firestore rules separately (`--only firestore:rules`) only when `firestore.rules` changes.

## Architecture

### Data storage

- **Firestore** (`src/firebase.ts`). The rules allow only these collections, and each document is checked against a field whitelist:
  - `protocols`: Protocol app step content (read-only from the app)
  - `experiment_logs`: Protocol app cell counts
  - `timer_logs`: completed timer steps from all timer apps, plus Cell Thaw / Pellet / FACS / Daily Plan records
  - `daily_plans`: PC-pushed custom daily experiment plans (`tools/push_plan.mjs`) rendered by `DailyPlan.tsx`
  Writing a new collection or a new field fails until `firestore.rules` is updated and deployed.
- **Google Forms → Sheets**: apps POST to a form's `formResponse` URL with `mode: 'no-cors'`. The response is opaque, so a successful `fetch` does not prove the row landed; check the linked spreadsheet.
  - Protocol app: `GOOGLE_FORM_URL` / `FORM_ENTRIES` in `Protocol.tsx`
  - Cell Thaw: `THAW_FORM_URL` / `THAW_FORM_ENTRIES` in `CellThaw.tsx`. The form "細胞解凍 記録" writes to the spreadsheet "細胞解凍 記録（回答）". To change its questions, edit `tools/thaw-form/Code.js` and `clasp push`, or edit the form directly. Either way, update the entry IDs in `CellThaw.tsx`.
- Supabase has been removed. Do not add it back.

### Service worker (`public/sw.js`)

Network-first for everything, so a deploy reaches installed apps on their next load. HTML is revalidated with `cache: 'no-cache'`. Hashed `/assets/` files use the HTTP cache. The cache is the offline fallback only. When you add an app directory or manifest, add it to `urlsToCache` and bump `CACHE_NAME`.

### Screen wake lock

`src/useScreenWakeLock.ts` is called once in `App.tsx`, so every app keeps the screen on while visible. It re-acquires the lock on `visibilitychange` and on tap. Unsupported browsers fall back to normal sleep.

### Adding an app

1. Add the page in `src/pages/` and a route in `App.tsx`
2. Map the directory to the route in `APP_START_ROUTES`
3. Add the directory to `APPS` in `vite.config.ts`
4. Add `public/manifest_<app>.json` and `public/icons/<app>/`, and add the directory to `APPS` in the inline script of `index.html` (it picks the manifest by directory)
5. Add the app to `sw.js`
6. Add a card in `Home.tsx` and the protocol name to `LogsViewer.tsx`

### Protocol app (`/msc/`): cell counting

- Two hemocytometer readings (in ×10^4 cells, mean of 4 squares) are averaged. Cells/mL = mean × 10^5.
- Required suspension volume (µL) = target cells ÷ cells/mL × 1000. The target is 1.0×10^5 cells for a 60 mm dish (default) and 2.78×10^5 cells for a 100 mm dish.
- Saves to the Google Form and to `experiment_logs`.
- Warns about unsaved readings when the user leaves the counting section.

### Cell Thaw app (`/thaw/`): seeding calculator

- The frozen cell count is entered in ×10^4 cells (one 1 mL vial).
- For human synovial MSCs, the minimum is 10×10^4 cells per 60 mm dish (`MIN_CELLS_PER_DISH_1E4`). The app lists 1 to floor(count / 10) dishes with cells per dish and defaults to the largest number.
- The chosen dish count rewrites the prep notes and steps 2, 6 and 7 (the pellet is resuspended in 4 mL × dishes).
- "細胞数を記録" sends the count to the thaw Google Form and to `timer_logs` (step 6).
- Inputs persist in localStorage (`cellThawSeeding`).

### Conventions

- Cell counts are shown to 3 significant figures.
- UI text is Japanese.

## Testing Checklist

- [ ] `npm run build` passes
- [ ] In `npm run preview`, the changed app works at phone width (375 px) with no console errors
- [ ] Service worker registers. After a reload, the app opens offline.
- [ ] Record flows: the Firestore entry shows in Data Logs, and the Form row shows in its spreadsheet. Testing writes to production Firestore and Sheets, so delete test entries afterwards.
- [ ] Timers: countdown, auto-advance at zero, NEXT / step jump, and state restored after a reload
