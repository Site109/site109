# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Site-109 Lockdown: a browser top-down shooter (SCP Foundation vs Global Occult Coalition), Canvas 2D + Web Audio, strict TypeScript, bundled by Vite into a static site with an offline service worker, Cloudflare Workers backend (D1 + Durable Objects), and a Vitest coverage suite. No runtime dependencies, no linter.

## Commands

> **Hard rule (CI-only compilation):** Do NOT run compilation, typechecking, or bundling locally on this server (`npm run build`, `npm run typecheck`, `npm run typecheck:test`, `tsc`, `vite build`, etc.). This server has limited memory shared across multiple agents and services; all compilation and build checks are ONLY allowed to run in GitHub Actions (`.github/workflows/cloudflare.yml`, `.github/workflows/release.yml`).

Node 20.19+ or 22.12+. `npm ci` installs Vite, TypeScript, and Vitest.

- `npm run dev`: Vite dev server with live reload. The service worker is disabled here (`import.meta.env.DEV` check in `src/pwa.ts`)
- `npm run typecheck`: runs three passes, `tsconfig.json` (game, DOM lib, `src/*.ts`), `tsconfig.worker.json` (`src/worker/sw.ts`, WebWorker lib), and `tsconfig.accounts.json` (`src/worker/accounts.ts`, Workers types)
- `npm run typecheck:test`: checks `tsconfig.test.json` and `tsconfig.worker-test.json`
- `npm test` / `npm run test:local` / `npm run test:coverage`: runs Vitest (`happy-dom` + `node:sqlite`) with coverage gates (`lines >= 80%`, `functions >= 80%`, `branches >= 70%`, `statements >= 80%`)
- `npm run build`: typecheck, then `vite build` into `dist/`
- `npm run preview`: serves `dist/` with PWA features, which is the only way to exercise offline and update flows

`src/main.ts` only boots on `http:`/`https:`, so opening `index.html` from disk does nothing.

## Versioning & Release

- **Always bump version on code changes.** Every code modification (gameplay, UI, worker, assets, or build config) MUST increment `version` in `package.json` (and the matching top-level/root `version` fields in `package-lock.json`) before committing, and record the changes in both `src/changelog.ts` (bilingual `en` and `zh`, newest first) and `CHANGELOG.md`. Use SemVer (`PATCH` for fixes, balancing, and small additions; `MINOR` for major features or systems; `MAJOR` for milestone overhauls). Vite injects `package.json` `version` into `__APP_VERSION__`, `dist/version.json`, and `dist/sw.js`, so keeping it incremented ensures the in-game updater and release notes stay accurate.
- Pushing a tag `v<version>` runs `.github/workflows/release.yml`. The tag must equal `package.json` `version` or the job fails. It builds, zips `dist/` as `site109-<tag>.zip`, and creates a GitHub Release with `public/PLAY.md` as the notes. Every push to `main` runs `.github/workflows/cloudflare.yml`, which builds the Worker and game assets with `SITE109_CLOUDFLARE=1` and deploys the result with `cf deploy --prebuilt --mode production` at https://site109.click/. The `cloudflare-worker` GitHub Actions environment supplies the Cloudflare credentials and the password hashing secret. Apply account schema changes from `migrations/` to the D1 database before deploying code that uses them. The manual `.github/workflows/pages.yml` workflow publishes only `pages-redirect/` to the legacy GitHub Pages address, including a replacement Service Worker that retires cached copies of the old site. Deploying to Pages is always approved. Commits use the repo-local git identity (`lemonhub-io` noreply). There are no git hooks.

## Architecture

**Lifecycle.** `src/runtime.ts` `startGame` owns one `AbortController`. Every subsystem (`audio`, `createInput`, `map.loadArtwork`, `createRenderer`, `mountUi`, `startPwa`) receives its `signal` and registers listeners with it, so new listeners should take the signal too. The rAF loop clamps `dt` to 0.033 s, polls input, calls `ui.update`, then renders the active run or the attract screen. `RuntimeSession.state` (`src/session.ts`) is the current screen. The renderer gets `dt = 0` outside `play`.

**One run = one `Operation`** (`src/game.ts`). `ui.ts` creates it on mission start and calls `run.update(dt, input)`. It holds all mutable run state (player, enemies, anomalies, projectiles, devices, cells, waves, economy) and composes three systems that receive a back reference to it: `CombatSystem` (`combat.ts`: firing, projectiles, explosions, items, drops), `ThreatSystem` (`threats.ts`: spawning and per-enemy and per-anomaly updates), `EnemyTactics` (`enemy-ai.ts`: shared perception, contacts, modes like search/cover/escort/plant). `render.ts` only reads the `Operation`.

**Module singletons.** `audio`, `haptics`, `map`, `fx` and `art` are IIFE-built module-level objects with internal state. `haptics` (gamepad rumble) gets the active pad from `input.ts` each poll, and gameplay code calls `haptics.pulse` directly, the same way it calls `audio.play`. `map` is generated deterministically (`core.seeded(109)`). The `Operation` constructor calls `siteMap.reset()` and `effects.reset()`, so per-run state in these singletons must be cleared through `reset()`.

**Types and data.** Shared entity types (Player, Enemy, EnemyMind, Projectile, Effect, etc.) live in `src/simulation.d.ts` and are imported as `./simulation` with type-only imports (`verbatimModuleSyntax` is on). Balance and content tables (difficulties, weapons, enemy stats, waves and `buildWave` for endless, shop, cells) live in `src/data.ts`. Math helpers, canvas helpers, `settings` and the `store` localStorage wrapper (keys prefixed `s109_`) live in `src/core.ts`.

**Assets.** All sprites (`art.ts`) and sounds (`audio.ts`) are generated procedurally at runtime. The only bundled art is the official SCP logo under `public/icons/`. `public/` holds files that need stable URLs (fonts, icons, manifest, `PLAY.md`).

**i18n.** `src/i18n.ts` holds `STR.en` and `STR.zh`. `t(key, vars)` falls back to English, then to the raw key, and substitutes `{name}` placeholders. Static markup in `index.html` uses `data-i18n="key"` attributes, filled by `applyI18n()`. Newer keys are appended through `Object.assign` blocks at the bottom of the file. Every user-facing string needs both an `en` and a `zh` entry.

**Service worker.** `src/worker/sw.ts` is not part of the Vite module graph. The `site109-offline` plugin in `vite.config.mjs` runs after the bundle is written. It hashes the worker source plus every file in `dist/`, transpiles the worker with `ts.transpileModule`, substitutes `__SITE109_VERSION__`, `__SITE109_REVISION__` (the hash) and `__SITE109_ASSETS__` (the full `dist/` file list), writes `dist/sw.js` and an uncached `dist/version.json`. The worker precaches exactly that list into a revision-named cache and deletes older caches on activate. `pwa.ts` handles registration, update checks, the install prompt and the `APPLY_UPDATE`/`GET_META` messages. `base: './'` keeps all URLs relative so the build works from a subdirectory.

**Additional subsystems.**
- **Announcements (`migrations/0007_announcements.sql`, `src/announcements.ts`, `GET /api/announcements`)**: Public read-only bilingual notices stored in D1 with pinning, priority levels (`info`/`event`/`maintenance`/`urgent`), active time windows, local read tracking (`s109_readAnnouncements`), and one-time auto-popup for unread pinned/urgent items. Apply D1 migrations with `cf d1 query <db-id> --sql "..."` (local `cf` CLI lives at `/www/home_lemon/.npm-global/bin/cf`).
- **Co-op & Share (`src/coop.ts`, `src/coop-protocol.ts`, `src/worker/coop-room.ts`, `src/share.ts`)**: Durable Object room sync (`DefenseRoom`), `?room=CODE` deep-links, and offscreen Canvas battle report PNG card generation.
- **Anti-cheat (`src/anticheat.ts`, `src/worker/accounts.ts`)**: Server-side wave delta validation (`computeWaveBounds` includes `exo`/`archon` boss summons; `reinforce_forge` only flags client claims exceeding server-armed state; `speedhack_wallclock` skips `realWaveSec <= 5` and logs warnings at severity `1`).
- **Official portal (`src/portal/`, `portal/`)**: Served on `www.site109.click` via Worker routing; `/play` redirects to `https://site109.click/`.

## License constraints

The source code is licensed under **GNU AGPLv3** (`AGPL-3.0-only`, see `LICENSE`). Content derives from the SCP Wiki under CC BY-SA 3.0. The README lists the logo attribution requirements. `public/icons/seal.svg` keeps the official path geometry, so display variants may only change color, size and padding.

## Secret Updates (Silent Drops)

- Unannounced design changes are staged on the `secret` branch with **no** version bump in `package.json` and **no** entries in `src/changelog.ts` or `CHANGELOG.md`.
- When a public release updates `package.json` on `main`, `.github/workflows/blend-secret.yml` automatically attempts a clean merge of `origin/secret` into `main` (skipping cleanly on conflict) so secret updates ride out inside the public release without a dedicated version record.
- For runtime silent activation, store flags in D1 `silent_flags` (`migrations/0010_silent_flags.sql`), served by `GET /api/flags` and read on the client via `src/silent-flags.ts`.
