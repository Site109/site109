# Changelog

All notable changes to Site-109 Lockdown are documented in this file.

## [0.9.16] - 2026-12-31

### Added
- **Outskirts Armored Vehicle (`src/data.ts`, `src/game.ts`, `src/threats.ts`, `src/combat.ts`, `src/art.ts`, `src/render.ts`, `src/enemy-ai.ts`, `src/anticheat.ts`, `src/i18n.ts`)**:
  - Added the `apc` heavy armored vehicle exclusively to `outskirts` waves starting from wave 3 (`outskirtsApcCount`: 1 on waves 3–4, 2 on waves 5–6, 3 on waves 7+).
  - Procedural 6-wheel top-down sprite with sloped frontal armor (`frontGuard`: 45% frontal damage reduction), rotating twin autocannon turret, headlights, rear exhaust glow, and dramatic explosion + `plate`/`ammo` drops on destruction.
  - Attacks with 4-round autocannon bursts and alternating explosive shells while pushing lanes without diving into cover.
  - Added APC score/reward headroom in `computeWaveBounds` to avoid anti-cheat false positives.

## [0.9.15] - 2026-12-31

### Changed
- **Procedural BGM Overhaul (`src/audio.ts`)**:
  - Raised tempo from 100 BPM to 118 BPM with an 8-bar A Phrygian / harmonic minor progression (`Am - Bb - F - E | Am - Gm - F - E`), brooding sub-drone, and dedicated dark music reverb.
  - Added a kick-sidechained ducking bus (`musicDuck`) and beat-synced dotted-eighth delay (`STEP * 3`) with band-limited feedback.
  - Replaced basic single-oscillator loops with layered punchy kicks, snappy snares with ghost notes and turnaround fills, accented 16th/open hats, industrial metallic clangs, dissonant brassy stabs, rolling 16th-note EBM basslines, and escalation drop impacts on wave/boss transitions.

## [0.9.13] - 2026-12-26

### Fixed
- **Anti-Cheat False Positives (`src/worker/accounts.ts`, `src/ui.ts`)**:
  - Prevented online wave-1 runs from triggering local reinforce/airdrop events before the server returns armed state, and flushed pending armory debounce timer before advancing waves.
  - Eliminated false-positive `reinforce_forge` rejections caused by network timing and allowed legitimate downward credit spending during armory sync.

## [0.9.12] - 2026-12-26

### Changed
- **Anti-Cheat Policy (`src/worker/accounts.ts`, `src/account-contract.ts`, `src/leaderboard.ts`, `src/i18n.ts`, `css/main.css`)**:
  - Removed automatic account bans and leaderboard removals; suspicious runs now record warnings only.
  - Flagged scores remain on the leaderboard with a public `FLAGGED` / `疑似异常` badge beside the player name.

## [0.9.11] - 2026-12-26

### Added
- **Multi-Slot Save System (`src/saves.ts`, `src/session.ts`, `src/ui.ts`, `src/i18n.ts`, `index.html`, `css/main.css`)**:
  - Added 3 local save slots accessible from the lobby (`#saves-open`) to store, load, switch, and delete independent runs without losing progress on new deployments (`PROP-007`).
  - Automatically migrates legacy single checkpoints into Slot 1; non-active or offline slots safely resume without triggering server anti-cheat mismatches.

## [0.9.10] - 2026-12-26

### Added
- **Mobile Dual Firing Modes & Interactive Onboarding (`src/core.ts`, `src/account-contract.ts`, `src/input.ts`, `src/session.ts`, `src/ui.ts`, `src/i18n.ts`, `index.html`, `css/main.css`)**:
  - Added independent `#touch-fire` button and `touchFireMode` setting (`both` / `button` / `stick`), solving unintended firing while turning (`PROP-008`).
  - Added first-launch interactive `#touchFire` test-fire guide with live target feedback so touch players can test and pick their preferred firing mode; switchable anytime in Settings.

## [0.9.9] - 2026-12-26

### Fixed
- **Universal Mobile Landscape Mode (`src/landscape.ts`, `src/render.ts`, `src/input.ts`, `src/ui.ts`, `src/i18n.ts`, `index.html`, `css/main.css`)**:
  - Replaced static-only rotation hints with real toggle buttons in the lobby, HUD, and Settings (`PROP-002`, `PROP-005`).
  - Tries fullscreen + `screen.orientation.lock` (plus legacy prefixed APIs) and falls back to `body.force-landscape` CSS 90° virtual landscape with exact touch-point inverse mapping and logical `viewSize()` canvas swap.

## [0.9.8] - 2026-12-26

### Improved
- **Combat Feel & Mobile Touch Controls (`src/haptics.ts`, `src/input.ts`, `src/combat.ts`, `src/game.ts`, `css/main.css`)**:
  - Added throttled `navigator.vibrate` haptic fallback for touch devices with button press and grenade-cancel feedback.
  - Tuned touch stick hysteresis (`AIM_FIRE_START` 30→24, `AIM_FIRE_HOLD` 21→16, move ramp 30→26), widened close-range aim assist, and added spring press transitions on `#touch button`.
  - Punchier kill feedback (subtle kill shake, crisper hitstop, 4.0s combo timer, every-5-kill ring pulse) and directional dash camera impulse.

## [0.9.7] - 2026-12-25

### Added
- **About Page (`index.html`, `css/main.css`, `src/session.ts`, `src/ui.ts`, `src/i18n.ts`)**:
  - Added an always-visible About entry at the bottom of Settings opening a dedicated bilingual About sheet with version info, AGPL-3.0-only source-code disclosure, links to the GitHub repository, license file, and release archives, plus SCP (CC BY-SA 3.0) and font (SIL OFL 1.1) attributions.

## [0.9.6] - 2026-12-25

### Changed
- **Site-109 Interior Soviet Decor & Decay (`src/map-render.ts`, `src/render.ts`)**:
  - Added weathered crimson five-pointed stars, hammer & sickle floor seals, worn crimson-gold tactical bands, Cyrillic facility stencils (`ОБЪЕКТ-109`, `СЕКТОР-2`, `БЛОК-А/Б/В`, `РЕАКТОР`, etc.), and faded crimson-gold wall plaques.
  - Deepened interior dilapidation with darker rust-tinted wall faces, indoor tile grime/chipped corners, increased stains/cracks, scattered concrete rubble, puddles, damp wall streaks, and moodier indoor ambient lighting.

## [0.9.5] - 2026-12-25

### Improved
- **Outskirts Ground Emblem (`src/map-render.ts`)**:
  - Replaced the uniform-stroke arc emblem with filled Bezier paths (tapered crescent sickle, beveled hammerhead, rounded grip) centered on a muted crimson circular stencil pad with a faded gold double ring.

## [0.9.4] - 2026-12-25

### Changed
- **Outskirts Ground Markings (`src/map-render.ts`)**:
  - Removed vertical steel-pole marker pennants.
  - Added weathered crimson-gold ground hammer & sickle emblems and outer stencil rings across the Crossroads, Staging Hangar, Forward Line, and Relay Bunker pads.

## [0.9.3] - 2026-12-25

### Added
- **Outskirts Soviet Crimson Accents (`src/map-render.ts`, `src/map-outskirts.ts`)**:
  - Added weathered crimson five-pointed stars with faded gold trim on key concrete/tarmac pads, Cyrillic tactical stencils (`КПП-АЛЬФА`, `СЕКТОР-09`, `АНГАР-3`, `ПОСТ ПВО-01`), crimson warning stripes, steel-pole marker pennants, and muted signal-red snow lighting.

## [0.9.2] - 2026-12-25

### Fixed
- **Proposals Modal Close (`src/ui.ts`)**:
  - Added `proposals` to both the `[data-close]` click handler and `pauseOrBack` (`Escape`) handler so the Proposals board can be closed cleanly.

## [0.9.1] - 2026-12-25

### Changed
- **Outskirts Blizzard Atmosphere (`src/map-render.ts`, `src/render.ts`, `src/i18n.ts`)**:
  - Updated Outskirts floor finishes (`grass`, `dirt`, `asphalt`, `trench`), `tree` canopies, and `sandbag` highlights to snow-dusted arctic tones.
  - Added a zero-allocation wind-driven falling snow overlay with pulsing gusts and cooler ambient lighting on Outskirts (reduced particle count under `lowPerf`).

## [0.9.0] - 2026-12-25

### Added
- **Proposals Feedback Board (`migrations/0009_proposals.sql`, `src/worker/accounts-proposals.ts`, `src/proposals.ts`, `src/account-contract.ts`, `src/ui.ts`, `index.html`, `css/main.css`, `src/i18n.ts`)**:
  - Added D1 tables `proposals`, `proposal_votes`, and `proposal_comments`.
  - Added `GET /api/proposals`, `POST /api/proposals`, `GET /api/proposals/:id`, `PUT /api/proposals/:id/vote`, and `POST /api/proposals/:id/comments`.
  - Added lobby `Proposals` tab and modal with category filtering, proposal composer, vote toggling, and expandable comment threads.

## [0.8.9] - 2026-12-25

### Improved
- **Capture Points Polish (`src/game.ts`, `src/render.ts`, `src/i18n.ts`)**:
  - Added off-screen directional edge markers with live percentage, pulsing minimap rings, and in-world `HELD` / `%` / `LOST` status readouts.
  - Added under-attack notifications (`alert_point_attack`), multi-defender recapture acceleration, and recapture bounty (`+60` credits, `+120` score).

## [0.8.8] - 2026-12-25

### Changed
- **Outskirts Enclosed Rooms & Removal of Containment Cells (`src/map-outskirts.ts`, `src/map.ts`, `src/render.ts`, `src/map-render.ts`)**:
  - Removed the three central containment rooms and suppressed containment blast doors on Outskirts.
  - Built 6 enclosed tactical buildings (`Guardhouse`, `Relay Bunker`, `Staging Hangar`, `Pump House`, `Ammo Bunker`, `Triage Clinic`) housing all indoor props cleanly inside walls with wide doorways.
  - Dispersed capture points across the full battlefield: `PT A · RELAY`, `PT B · LZ-02`, and `PT C · AA-01`.
- **Immersive Copy & Dedicated Outskirts Radio (`src/game.ts`, `src/i18n.ts`)**:
  - Rewrote Outskirts briefing/end copy to match Foundation in-universe tone and added `out_com_*` bilingual radio chatter resolved automatically in `Operation.radio`.

## [0.8.7] - 2026-12-25

### Performance
- **DOM & Style Churn (`src/ui.ts`)**:
  - Cached `$()` lookups with a `Map<string, HTMLElement>` (auto-revalidating `isConnected`), cached HUD order buttons and containment label, and dirty-checked `meter()` width writes to eliminate per-frame DOM queries and redundant style invalidation.
- **Compositor & Glow Culling (`css/main.css`, `src/render.ts`)**:
  - Disabled expensive live `backdrop-filter` blur under `body.low-perf` and viewport-culled off-screen device glow draws.

## [0.8.6] - 2026-12-25

### Added
- **Low-end Performance Mode (`src/core.ts`, `src/account-contract.ts`, `src/render.ts`, `src/fx.ts`, `src/map.ts`, `src/ui.ts`, `index.html`, `src/i18n.ts`)**:
  - Added optional `lowPerf` checkbox in Settings (synced with cloud settings without schema migration).
  - When enabled: caps canvas DPR to `1`, replaces the offscreen `lightCanvas` multiply pass with a lightweight flat tint, skips decorative vignette fill, lowers floor cache scale to `0.75x`, skips dynamic particle lights and halves spark bursts, and throttles minimap redraws to ~10 Hz.

## [0.8.5] - 2026-12-25

### Performance
- **Floor Cache Memory (`src/map.ts`)**:
  - Lowered desktop `ChunkLayer` scale from `1.5` to `1.25`, cutting offscreen floor canvas memory and initial rasterization cost by ~31% (`1.25² / 1.5² = 0.694`).
- **Frame Loop Allocations & Radar Throttle (`src/render.ts`)**:
  - Pre-created `hurtVignette` gradient on resize instead of allocating every frame when hurt or low HP.
  - Reused a persistent `threatBuckets` `Set<number>` and constant `setLineDash` pattern arrays.
  - Throttled minimap full-canvas redraws to ~22 Hz (`0.045s` interval).

## [0.8.4] - 2026-12-25

### Changed
- **Outskirts Capture Points Mode (`src/game.ts`, `src/enemy-ai.ts`, `src/render.ts`, `src/ui.ts`, `src/i18n.ts`)**:
  - Replaced pure survival on Outskirts with three-point capture warfare (`PT A`, `PT B`, `PT C`). Coalition units capture uncontested points and losing all three fails the run.
  - Added world-space capture ring/progress rendering, enemy objective steering, recapturing by defenders, and sector-accurate HUD/armory/briefing/report copy.

## [0.8.3] - 2026-12-25

### Changed
- **Expanded Outskirts Terrain (`src/map-outskirts.ts`, `src/map-render.ts`)**:
  - Expanded Outskirts to fill the full `164 × 124` grid with 23 rocky ridge islands, zig-zag trench traverses, north-south asphalt highway, west logging forest/lumber yard, east relay station, far-east heli LZ & armored staging, fuel depot, motor pool, rail siding, SW ammo depot, SE triage camp, and far-SE AA ridge.

## [0.8.2] - 2026-12-25

### Changed
- **Outskirts Pure Survival Rules (`src/game.ts`, `src/enemy-ai.ts`)**:
  - Disabled sapper cell targeting, demolition charge countdowns, breach loss, and cell intact bonuses when `mapId === 'outskirts'`. Only player death fails the run.
- **Sector-Aware UI Copy (`index.html`, `src/ui.ts`, `src/i18n.ts`)**:
  - Added dedicated Outskirts bilingual copy for lobby metrics, briefing orders, and report outcomes.
  - Hid the containment cell monitor in HUD, the cells stat row in armory/report, and cell reinforcement shop entries on Outskirts.

## [0.8.1] - 2026-12-25

### Fixed
- **Lobby Sector Description Typography (`css/main.css`)**:
  - Added `#map-description` to the shared `#difficulty-description, #mode-description` style rules across desktop and responsive breakpoints.

## [0.8.0] - 2026-12-25

### Added
- **Outskirts Blocking-Position Map (`src/map-outskirts.ts`, `src/map.ts`, `src/map-const.ts`, `src/map-render.ts`)**:
  - Added `mapId` switching (`site109` | `outskirts`) while preserving Site-109 layout, collision, navigation, and blast-door contracts.
  - Added outdoor floor finishes (`grass`, `dirt`, `asphalt`, `trench`) and procedural props (`sandbag`, `tree`, `wire`, `rock`) matching Site-109's desaturated industrial style.
- **Lobby Sector Selector (`index.html`, `src/ui.ts`, `src/i18n.ts`)**:
  - Added bilingual Facility / Outskirts selector with adapted mission briefing objectives.
- **Dev Preview Deployment (`cloudflare.dev.config.ts`, `.github/workflows/cloudflare-dev.yml`)**:
  - Added isolated `site109-dev` Worker deployment on `dev.site109.click` triggered exclusively from the `dev` branch.

## [0.7.22] - 2026-12-25

### Refactored
- **Co-op Panel Modularization (`src/ui.ts`, `src/ui-coop.ts`)**:
  - Extracted `COOP_PHASE_KEY`, `COOP_DIFF_KEY`, and `renderCoopPanel` out of `mountUi` into a dedicated typed module.
- **Spatial & Airdrop Helpers (`src/game.ts`, `src/game-spatial.ts`)**:
  - Extracted pure spatial queries (`entryDefense`, `inCellBounds`, `dropClear`, `dropCrowded`, `findWeakestDefenseZones`, `airdropSpot`) out of `Operation` behind a narrow `SpatialState` interface.

## [0.7.21] - 2026-12-25

### Refactored
- **Worker Modularization (`src/worker/accounts.ts`, `src/worker/accounts-notices.ts`, `src/worker/accounts-coop.ts`)**:
  - Extracted announcements, Web Push key/subscribe/unsubscribe/broadcast handlers, and co-op lobby/room HTTP proxy handlers into dedicated strictly typed modules, reusing a single module-level `TextEncoder`.
- **Version Fallback Cleanup (`src/account.ts`, `src/ui.ts`, `src/ui-views.ts`, `src/pwa.ts`, `src/portal/main.ts`, `src/worker/accounts.ts`, `vitest.config.mts`)**:
  - Replaced stale hardcoded version fallbacks (`0.2.0`, `0.6.1`, `0.6.2`, `v0.7.8`, `0.7.10`, `0.7.11`) with `0.0.0-dev` and deduplicated repeated `__APP_VERSION__` checks in `src/account.ts`.
- **Repository Hygiene (`.gitignore`, `CLAUDE.md`)**:
  - Added `output/` and `tmp/` to `.gitignore`, normalized restrictive permissions on `src/haptics.ts`, `src/layer.ts`, `src/map-const.ts`, and `src/tour.ts`, and added the CI-only compilation rule to `CLAUDE.md`.

## [0.7.20] - 2026-12-22

### Fixed
- **PWA Push Subscription Reliability (`src/pwa.ts`, `src/worker/accounts.ts`)**:
  - Awaited `navigator.serviceWorker.ready` before subscribing, retried after clearing stale subscriptions with mismatched VAPID keys, passed `Uint8Array<ArrayBuffer>` for `applicationServerKey`, and surfaced error details in both Settings and the Notices sheet.
  - Allowed same-origin push subscribe/unsubscribe requests when privacy browsers omit the `Origin` header (still blocking mismatched cross-origin `Origin` headers).

## [0.7.19] - 2026-12-22

### Added
- **PWA Web Push Notifications (`migrations/0008_push.sql`, `src/worker/web-push.ts`, `src/worker/accounts.ts`, `src/worker/sw.ts`, `src/pwa.ts`, `index.html`, `src/i18n.ts`)**:
  - Added D1 `push_subscriptions` table and zero-dependency Web Crypto implementation of VAPID (RFC 8292 ES256) and `aes128gcm` encryption (RFC 8291).
  - Added `GET /api/push/key`, `POST /api/push/subscribe`, `DELETE /api/push/subscribe`, and secret-gated `POST /api/push/send` (prunes `404`/`410` expired endpoints).
  - Added Service Worker `push` / `notificationclick` handlers and subscribe/unsubscribe buttons in both Settings (`.pwa-settings`) and the Notices modal header (`#announcements`).

## [0.7.18] - 2026-12-22

### Fixed
- **Anti-cheat False Positives (`src/anticheat.ts`, `src/worker/accounts.ts`)**:
  - Accounted for `exo`/`archon` boss summons in `computeWaveBounds` (fixes Wave 5 `kills_overflow` false bans) without inflating `minWaveTime`.
  - Only trigger `reinforce_forge` when the client claims more reinforcements/airdrops than the server armed (fixes early-finish/death mismatches).
  - Relaxed `speedhack_wallclock` tolerance and ignored instant resumed submits (`realWaveSec <= 5`), lowering severity to warning (`1`).
  - Unbanned all 16 falsely-banned accounts and cleared erroneous flags in production D1.

## [0.7.17] - 2026-12-20

### Changed
- **Tighter Camera FOV & Look-ahead (`src/render.ts`)**:
  - Substantially zoomed in camera scale on both desktop (`min(w/820, h/520)` clamped `[0.95, 1.55]`) and mobile (`min(w/720, h/450)` clamped `[0.78, 1.35]`) so the player character stays clearly readable.
  - Reduced aim look-ahead (`padAim`: `80/65`, mouse: `±105/±80`) to keep the player well centered.

## [0.7.16] - 2026-12-20

### Added
- **Heavy Firearms & Hostile Weapons Units (`src/data.ts`, `src/combat.ts`, `src/threats.ts`, `src/art.ts`, `src/input.ts`, `src/account-contract.ts`, `src/i18n.ts`)**:
  - Added 3 powerful firearms: **Viper-12 Auto** (drum auto-shotgun), **Breach RPG** (explosive rocket launcher with `blast: 118`), and **Vulcan Rotary** (140-round high-rate rotary cannon). Expanded number-key weapon switching to `1-9` and kept cloud checkpoint validation backward-compatible (`6-9` arms).
  - Added 2 firearm-equipped GOC enemies across mid/late waves, endless, reinforcements, and airdrops: **Heavy Gunner** (armored 7-round sweeping LMG bursts) and **Grenadier** (telegraphed explosive shells).

## [0.7.15] - 2026-12-20

### Added
- **In-game Announcements System (`migrations/0007_announcements.sql`, `src/worker/accounts.ts`, `src/announcements.ts`, `index.html`, `css/main.css`, `src/ui.ts`, `src/i18n.ts`)**:
  - Added D1 `announcements` table (bilingual title/body, level `info`/`event`/`maintenance`/`urgent`, pinning, active time window) and public read-only `GET /api/announcements`.
  - Added lobby Notices tab with unread badge, flat modal sheet, local read tracking (`s109_readAnnouncements`), and one-time auto-popup for unread pinned or urgent notices.

### Changed
- Restored the previous surveillance start screen (`#start`) and removed the atrium steel deck and recessed lights (`src/atrium.ts`), restoring the original floor Foundation seal stamp and patrol camera tour while keeping colored corridor wall light pools and radar improvements.

## [0.7.14] - 2026-12-20

### Changed
- Removed the desktop lobby floor plan and restored the previous lobby layout and metric card styling.
- Restored the CRT scanline overlay on touch devices and the blinking containment emergency indicator.

## [0.7.13] - 2026-12-13

### Changed
- Added selectable surveillance views of the atrium, Cell A and the original site patrol. The title screen and gameplay share a detailed steel deck with the Foundation seal and recessed lights.
- Added a desktop lobby floor plan with deployment, containment and entry markers drawn from the game map. Wall lights now cast colored pools onto nearby floors.
- Made the radar show the camera viewport, player facing and alerts at threatened doors. Removed duplicate co-op marker draws between radar updates.

## [0.7.12] - 2026-12-10

### Added
- **Comprehensive Vitest Suite & CI Quality Gate (`vitest.config.mts`, `tests/`, `.github/workflows/cloudflare.yml`)**:
  - Built a 14-file deterministic unit and integration test suite covering pure math/storage/anticheat contracts, `164x124` map & 21-point `N/W/E/S` navigation, tactical AI/combat/anomalies/allies simulation, procedural art/renderer/audio/input, UI/account/leaderboard/coop/share/PWA flows, and all three Cloudflare Workers (`accounts.ts`, `coop-room.ts`, `sw.ts`) using `happy-dom` and real `node:sqlite` (`DatabaseSync` with `migrations/0001..0006.sql`).
  - Configured V8 coverage enforcement (`lines >= 80%`, `functions >= 80%`, `branches >= 70%`, `statements >= 80%`) and integrated `npm run typecheck:test && npm run test:coverage` into `.github/workflows/cloudflare.yml`.

### Fixed
- **`src/audio.ts`**: Scoped fallback timer call explicitly via `window.setTimeout` for strict cross-environment TypeScript test compatibility.

## [0.7.11] - 2026-12-10

### Added
- **Share System & Co-op Deep Links (`src/share.ts`, `src/ui.ts`, `index.html`, `css/main.css`, `src/i18n.ts`)**:
  - Added lobby invite/record sharing (`#lobby-share`), co-op deep-link sharing (`#coop-share` with `?room=CODE` auto-join on launch), and battle report sharing (`#report-share`).
  - Added offscreen Canvas generator (`buildReportCardFile`) rendering a `1200x675` Site-109 tactical dossier PNG card shared via `navigator.share({ files })` on mobile or downloaded + copied on desktop.

## [0.7.10] - 2026-12-10

### Fixed
- **Lobby Layout & Responsive Typography (`css/main.css`, `src/i18n.ts`)**:
  - Switched `.lobby` and `.start-screen` outer layout containers from fixed-height CSS Grid (`auto 1fr auto`) to flex column layout, eliminating mobile Safari header/workspace overlap.
  - Prevented `.identity` brand wrapping on narrow mobile viewports, compacted mobile `.operator-card` into a sleek horizontal strip, balanced vertical alignment in desktop `.lobby-workspace`, and kept telemetry metric chips strictly single-line.

## [0.7.9] - 2026-12-09

### Changed
- **Surveillance Start Page & Mainstream Game Lobby (`index.html`, `css/main.css`, `src/ui.ts`, `src/session.ts`, `src/render.ts`, `src/pwa.ts`, `src/i18n.ts`)**:
  - Separated the live Site-109 corridor surveillance tour into a dedicated `'start'` title screen (`#start`) before entering the lobby.
  - Rebuilt `#menu` into a flat-layered Command Lobby hub with top navigation (`Lobby`, `Manual`, `Leaderboard`, `Changelog`, `Credits`, `Settings`, `Account`, `Surveillance`), left Operative & Guides column, center Sector Briefing stage, and right Deployment Console, adapted across desktop, mobile portrait, and mobile landscape.

## [0.7.8] - 2026-12-09

### Changed
- **Tactical FOV & Lighting Rebalance (`src/render.ts`)**:
  - Adjusted desktop (`min(w/1280, h/800)` clamped `[0.62, 1.15]`) and mobile (`min(w/1320, h/820)` clamped `[0.50, 1.05]`) camera zoom bounds to fit the `164x124` facility without cramping vision or making sprites too small.
  - Expanded player lighting aura (`210` -> `245`), flashlight cone range (`620` -> `700`), co-op peer cone (`420` -> `480`), and aim look-ahead distance (`125/90` -> `145/105`, mouse `[-175, 175]` / `[-130, 130]`).

### Added
- **Expanded GOC Invasion Vectors (`src/map.ts`, `src/data.ts`, `src/game.ts`)**:
  - Added `'S'` subterranean breach routes across **Vault Sector 9**, **Sub-Level Transit**, **Rail Maintenance**, **Lower Freight Bay**, and **Emergency Shelter**, plus additional perimeter shafts on `'W'` and `'E'` wings.
  - Enabled all 4 directional breach vectors (`N`, `W`, `E`, `S`) across standard waves 6+, Co-op Collective waves 3+, endless waves, and hunter squads.

## [0.7.7] - 2026-12-09

### Added
- **Far-East & Deep Sub-Level Site Expansion (`src/map.ts`, `src/map-const.ts`, `src/map-render.ts`, `src/render.ts`)**:
  - Expanded Site-109 from `128x98` to `164x124` (`5248x3968` px, preserving all existing coordinates) with 7 additional sectors: **AA Bastion H-02** (plus 2 new East intrusion lanes), **Bio-Containment 2**, **HV Substation**, **Armored Hangar**, **Vault Sector 9**, **Rail Maintenance**, and **Emergency Shelter**, raising tactical lockers from `10` to `15`.
  - Authored 3 matching floor materials (`FL.quarantine`, `FL.vault`, `FL.tarmac`) and 5 procedural industrial props (`PR.bioTank`, `PR.transformer`, `PR.aaTurret`, `PR.apc`, `PR.serverWall` with animated LED banks), plus geothermal cooling pool, rail maintenance tracks, H-02 taxi decals, and an extended attract tour.

## [0.7.6] - 2026-12-08

### Added
- **Site-109 Sector Expansion (`src/map.ts`, `src/map-const.ts`, `src/map-render.ts`, `src/render.ts`)**:
  - Expanded the facility layout from `96x76` to `128x98` while preserving all existing `(0..94, 0..74)` room and containment coordinates for seamless save compatibility.
  - Added 6 interconnected sectors: East **Helipad H-01** (with expanded East intrusion routes), **Cryo Annex**, **Reactor Core**, South **Backup Command**, **Sub-Level Transit** twin-rail station, and **Lower Freight Bay**, plus 4 new interactive ammo/armor lockers (10 total) and updated menu camera tour.
  - Authored matching procedural floor materials (`FL.helipad`, `FL.cryo`, `FL.reactor`) and 5 industrial props (`PR.turbine`, `PR.cryoPod`, `PR.console`, `PR.railCar`, `PR.radar`) built with the exact existing `block()`, `stripes()`, `screen()`, and deterministic wear/shadow styling.

## [0.7.5] - 2026-12-07

### Improved
- **Co-op Networking & Reconnect (`src/coop.ts`, `src/worker/coop-room.ts`, `src/coop-protocol.ts`)**:
  - Added automatic WebSocket reconnect (up to 3 backoff attempts) preserving mid-match run state and passing previous `cid` so DO rooms restore the operative's ID and color slot (`recentColors`).
  - Replaced absolute banner timestamps in `CoopWorldSnapshot` with relative remaining seconds (`rem`), eliminating cross-client clock skew on banners.
- **Co-op Simulation & Combat Synergy (`src/game.ts`, `src/combat.ts`, `src/render.ts`, `src/simulation.d.ts`)**:
  - Added per-frame 60fps exponential interpolation (`tx`/`ty`/`ta`) for peer enemies and anomalies, synced `this.def` on peer wave changes, and added immediate `broadcastWorld(true)` pushes on phase transitions and new member joins.
  - Symmetrized grenade/SCP-018/sentry throwables, explosion shockwaves (`boom`), peer ground-drop pickups (`pickup`), and team-wide defusal/recontainment credits (`credit` + `note`).
  - Added pulsing off-screen directional markers for downed teammates in `render.ts`.
- **Co-op Lobby & HUD Polish (`index.html`, `src/ui.ts`, `src/i18n.ts`, `css/main.css`)**:
  - Added live room config readout and host-only difficulty/endless/public controls inside `#coop-room`, `Enter` to join by room code, ready-count summary banners in both lobby and armory, and live reconnecting status in the HUD pill.

## [0.7.4] - 2026-12-07

### Improved
- **Controls & Movement (`src/input.ts`, `src/game.ts`, `css/main.css`)**:
  - Added touch aim-fire hysteresis (`AIM_FIRE_START = 30`, `AIM_FIRE_HOLD = 21`) with aligned inner stick ring (`52.1%`) so micro-adjustments during sustained fire no longer drop shots.
  - Lowered movement deadzone (`6px` / `30px` ramp) and aim deadzone (`5px`), sharpened walk start/stop damping (`36` / `48`), extended dash & fire input buffers (`0.18s`), and upgraded `cornerSlide` to smooth diagonal wall/doorframe clips.
- **Combat Hit Feedback (`src/combat.ts`, `src/audio.ts`, `src/render.ts`)**:
  - Added crit shock rings, micro hitstop + haptics on weak-point hits and lethal strikes (throttled by `hitstopCd`), directional kill sparks, brighter crosshair hitmarker pop scaling, and punchier low-mid/high layered `hitmarker` audio.

### Removed
- Removed the experimental `Auto-fire` setting (`index.html`, `src/core.ts`, `src/account-contract.ts`, `src/combat.ts`, `src/game.ts`, `src/ui.ts`, `src/i18n.ts`).

### Changed
- **Restored Manual PWA Updates (`src/worker/sw.ts`, `src/pwa.ts`)**:
  - Reverted temporary forced `skipWaiting()` / `win.navigate()` behavior back to normal user-triggered PWA update prompts in safe menu states.

## [0.7.3] - 2026-12-06

### Improved
- **Main Menu Layout & Hierarchy (`index.html`, `css/main.css`)**:
  - Grouped formation selector, difficulty selector, and launch actions into a unified flat `.deploy-console` panel with side-by-side desktop/landscape configuration grids and aligned 2-column action buttons (`:has(#resume-run:not([hidden]))` seamlessly adapts between 3-button and 4-button states).
  - Repositioned `.launch-guide` into a dedicated secondary column on wide screens, removed heavy left accent borders in favor of soft flat surface cards, and aligned mobile portrait footer navigation (`flex: 1 1 5.2rem`) and top `.record` strip.

## [0.7.2] - 2026-12-06

### Changed
- **Temporary Forced PWA Update (`src/worker/sw.ts`, `src/pwa.ts`)**:
  - Updated the Service Worker `install` and `activate` handlers to call `skipWaiting()` unconditionally, purge older offline caches, and trigger `win.navigate(win.url)` when upgrading existing cached clients so devices stuck on the crashed `0.7.0` bundle recover without requiring manual cache clearing or clicking the unreachable update button.

## [0.7.1] - 2026-12-06

### Fixed
- Fixed a startup `ReferenceError` in `src/ui.ts` where `defaultCallsign()` read `account.username` before `mountAccount()` initialized, which broke menu text and canvas startup in production.

### Changed
- **Auto-Fire Leaderboard Exclusion (`src/game.ts`, `src/ui.ts`, `src/account-contract.ts`, `src/worker/accounts.ts`, `src/i18n.ts`)**:
  - Tracked `autoFireUsed` monotonically across the run (from start, mid-run setting toggle, and resumed checkpoints). Once Auto-fire has been enabled during a run, D1 leaderboard submissions are excluded while normal run completion still succeeds.

## [0.7.0] - 2026-12-06

### Added
- **Durable Objects Co-op Joint Defense (`Beta`)**:
  - Added `DefenseRoom` Durable Object (`src/worker/coop-room.ts`, `cloudflare.config.ts`, `src/worker/accounts.ts`) using the WebSocket Hibernation API (`acceptWebSocket` + `serializeAttachment`), supporting public room discovery (`__lobby__`), 6-character invite codes, automatic host migration, RTT heartbeat, and 15-minute idle room cleanup.
  - Added client co-op protocol & transport (`src/coop-protocol.ts`, `src/coop.ts`), host-authoritative snapshot broadcasting and peer pose interpolation (`src/game.ts`, `src/combat.ts`, `src/threats.ts`, `src/tactics-shared.ts`, `src/enemy-ai.ts`, `src/render.ts`), plus downed teammate hold-to-revive and synchronized armory ready checks (`src/ui.ts`, `index.html`, `css/main.css`, `src/i18n.ts`).
  - Labeled Co-op Defense clearly as `BETA` across menu, lobby, HUD pill, and match report (excluded from solo D1 leaderboard).

## [0.6.8] - 2026-12-06

### Added
- **Auto-Fire Toggle (`autoFire`, default `false`)**:
  - Added `Auto-fire` checkbox in Settings (`src/core.ts`, `src/account-contract.ts`, `src/ui.ts`, `index.html`, `src/i18n.ts`), synced across local & cloud saves.
  - Added `CombatSystem.autoTarget` (`src/combat.ts`) and player integration (`src/game.ts`) so enabled players automatically engage vulnerable targets in line-of-sight weapon range (omni-directional on idle touch/gamepad aim; forward cone when manually aiming or on mouse) without interrupting manual reloads or world interactions.
- **Hide Non-Essential HUD Toggle (`cleanHud`, default `false`)**:
  - Added `Hide non-essential HUD` checkbox in Settings toggling `body.clean-hud` (`css/main.css`), hiding radar, score/req, combo bar, feed notifications, radio bar, hints, item chips, slot indicators, rotate pill, and redundant labels while keeping vitals, ammo, wave/hostile counters, containment alarms, boss bar, and pause controls visible.

## [0.6.7] - 2026-12-06

### Improved
- **Stick Responsiveness & Aim Assist (`src/input.ts`, `src/combat.ts`, `css/main.css`)**:
  - Lowered movement and aim stick deadzones (`7px` / `6px`), smoothed walk ramp curve (`(m - 7) / 35`), and added dynamic origin following beyond `66px` on the aim stick so rapid 180-degree flick turns never lag behind the previous origin.
  - Upgraded `CombatSystem.assist` with `640px` range, adaptive `0.26` rad max cone, threat-distance weighting, immunity bypass (`!e.warded`), and proportional aim pull (`0.86` outer cone / `1.0` target core).
  - Widened the primary bottom-right `dash` button share (`6/10` width) and aligned the inner aim ring (`58.6%`) to match the exact `34px` fire threshold.
- **Movement & Gunplay Flow (`src/game.ts`)**:
  - Added `cornerSlide` assist so grazing doorway frames or pillar corners during walking or dashing glides smoothly into open space instead of snagging.
  - Added instant fire-cancel during tactical reloads whenever `arm.mag >= 1`, letting players return fire immediately if surprised mid-reload.

## [0.6.6] - 2026-12-06

### Fixed & Improved
- **Aim vs Fire Decoupling (`src/input.ts`, `src/game.ts`, `css/main.css`)**:
  - Raised touch auto-fire threshold to `36px` outside the `60px` right-stick range and marked `input.aiming` whenever dragging the aim stick, so players can smoothly rotate their crosshair, gun, and flashlight without firing a shot until pushing past the dashed outer ring.
- **Anti-Misclick Grenade Isolation & Fixed Trajectory (`index.html`, `src/input.ts`, `src/combat.ts`, `src/render.ts`)**:
  - Split `.touch-utility` (`frag` + 4 consumables) clear out of the bottom-right fire-sweep zone into a translucent top-right strip in landscape / left-bottom bar in portrait, leaving only a compact 4-key `.touch-combat` cluster (`use`, `swap`, `reload`, `dash`).
  - Added hold-and-drag grenade aiming preview (with world trajectory line and blast radius ring, drag > `120px` to cancel, tap for controlled mid-range throw), clear-trace spawn offset away from walls, and separate-axis damped bounce (`-0.42` restitution / `0.72` friction) replacing erratic diagonal sliding oscillation.
- **Visibility, Incoming Fire Warnings & Mobile FPS (`css/main.css`, `src/render.ts`)**:
  - Reduced touch HUD and control opacity so bullets and enemies beneath controls stay clearly visible; hid redundant mobile labels (`figcaption`, `.containment > .hud-label`).
  - Expanded mobile zoom floor (`0.46`), increased touch aim look-ahead (`125px`), raised mobile ambient floor brightness (`[88, 94, 110]`), boosted hostile bullet core/glow visibility, and added 12-sector incoming bullet & off-screen lock-on threat indicators around the player.
  - Disabled full-screen CRT scanline overlay (`body::after`) on coarse/touch screens, capped mobile DPR at `1.25`, lowered mobile lightmap resolution (`0.36`), halved light ray counts, and replaced heavy `strokeText` calls with fast shadowed fills on mobile.

## [0.6.5] - 2026-12-06

### Improved
- **Mobile Touch Ergonomics & HUD (`css/main.css`, `src/input.ts`)**:
  - Restructured portrait and landscape touch HUD layouts: moved landscape vitals and weapon cards into compact centered capsules clear of both thumb zones, preserved compact site radar in mobile landscape, separated consumable items from primary combat actions (`dash`, `reload`, `frag`, `swap`, `use`), and kept `.hud-top` cleanly organized across narrow portrait viewports.
  - Added smooth dynamic origin following on the movement stick, firing ring visual feedback on the aim stick, direct touch support on `#interaction` prompt bars, early touch detection across menus, and automatic touch reset on `blur`/`visibilitychange`.
  - Hid PC keycap badges on mobile touch squad-order buttons while enlarging their hit targets.
- **Mobile Menus & Overlays (`css/main.css`)**:
  - Added a landscape two-column menu briefing layout for phones (`max-height: 540px`) and full-width segmented/grid action controls on portrait screens.
  - Upgraded modal sheets (Armory, Leaderboard, Settings, Manual, Account, Report) with sticky headers and action footers, 2x2 armory summary grids, single-column narrow shop cards, larger touch sliders and checkboxes, and clean full-width action buttons.

## [0.6.4] - 2026-12-06

### Performance
- **Navigation & Pathfinding (`src/map.ts`)**: Replaced tuple-allocating Dijkstra heaps with preallocated typed-array binary heaps (`heapDist`, `heapIdx`), upgraded the Dijkstra `routes` cache from 48 FIFO to 96 true LRU, added fast tile bailouts in `canWalk`, and introduced a `WeakMap` per-unit `waypoint` cache invalidated cleanly on `navEpoch` door changes.
- **AI, Target Selection & Projectile Broadphase (`src/threats.ts`, `src/enemy-ai.ts`, `src/allies.ts`, `src/combat.ts`)**: Added short-lived per-enemy target caching (`0.14–0.16s`), skipped trace raycasts beyond visual range (`1420 px`), capped `planPosition` defender crossfire checks to the 6 nearest threats, throttled Collective Ops squad visibility scans to `0.14s`, and hoisted target array allocation + AABB segment bounds checks out of the per-bullet loop.
- **Renderer & Particle Engine (`src/render.ts`, `src/fx.ts`)**: Added full off-screen viewport culling across actors, projectiles, decals, additive glows, overlays, and lights; pre-allocated reusable origin radial gradients (`auraGrad`, `coneGrad`, `allyConeGrad`, `beaconGrad`) via `fillPolyAt`; tuned downscaled `0.5x` lightmap `visPoly` ray density; and replaced particle `splice` shifts with zero-allocation `copyWithin` + cosmetic smoke/casing throttling above 700 particles.

## [0.6.3] - 2026-12-06

### Fixed
- **Strategic Airdrop Containment Cell Trap (`src/game.ts`)**:
  - Updated `findWeakestDefenseZones`, `inCellBounds`, `dropClear`, and `airdropSpot` so strategic airdrop beacons and pods land in open connected corridor space (using `r = 15`, `open(pt, 18)`, `canWalk` connectivity, and LOS preference) and stay strictly clear of containment cell interiors, blast door thresholds, and surrounding buffer tiles.
  - Added `evacuateCell` on field recontainment / armory cell repair and `ejectTrappedUnits` during combat so any unit caught inside a resealed cell or doorway is cleanly pushed out into the corridor instead of soft-locking wave clear.

## [0.6.2] - 2026-12-06

### Added & Fixed
- **Leaderboard Version Annotation (`migrations/0006_versioning.sql`, `src/worker/accounts.ts`, `src/leaderboard.ts`, `src/portal/main.ts`)**:
  - Added `app_version` to `leaderboard_entries` and `client_version` to `run_sessions`, tagging all newly ranked scores with their exact SemVer build (`v0.6.2+`, legacy rows marked `≤v0.6.1`) in both the in-game leaderboard table and the `www.site109.click` live leaderboard.
- **Anti-Cheat Stale-Client Protection & Account Unbans**:
  - `src/account.ts` now stamps `clientVersion` on every `/api/run/*` request. When `client_version !== SERVER_VERSION` (stale PWA cache or client mid-update), `src/worker/accounts.ts` skips version-dependent balance enforcement and **never triggers `anticheat_flags` or `account_bans`**, still saves personal records cleanly, and returns `versionOutdated: true` instead of penalizing players while requiring an up-to-date build for global ranking.
  - Changed stale `waveToken` mismatches (`verifyWaveToken`) from instant severity-3 account bans to safe `409 run_expired` responses, and widened wallclock jitter tolerance on long waves.
  - Cleared all 6 prior falsely banned accounts and 25 stale anti-cheat flags in production D1 (`site109-accounts`).

## [0.6.1] - 2026-12-05

### Improved
- **Open Battlefield Theatre (`src/portal/radar.ts`, `portal/index.html`, `css/portal.css`)**:
  - Replaced abstract radar dots with scaled real procedural `art.ts` top-down figures (Nu-7 Vanguard/Riflemen/Medic, GOC Troopers/Shields/Adepts/Hunters, SCP-173/SCP-106) engaging across the facility schematic in full view instead of hidden behind opaque panels.
  - Replaced the fixed admin sidebar with a centered floating spatial channel dock at the bottom, plus glitch glyph-scramble redaction reveals, pointer-aimable entity autopsy scope (`EntityScanner`), and live target dummy hit-popups in `WeaponBenchCanvas`.
- **Responsive Cross-Device Adaptation (`css/portal.css`)**:
  - Added dedicated safe-area responsive rules across tall desktops (`>=1100x760`), short laptops (`<760px` height unlocks smooth document scroll cleanly), tablets (`<=1060px`), and phones (`<=640px` fixed bottom mobile dock, 2x2 action grid, horizontal snap-scroll strips for Specimens/Weapons, truncated leaderboard columns).
  - Added `Safe / Euclid / Keter` difficulty switching on the live D1 leaderboard panel.

## [0.6.0] - 2026-12-05

### Added
- **Official SCiPNET Overwatch Website (`www.site109.click`)**:
  - Bound `www.site109.click` in `cloudflare.config.ts` and routed `www.site109.click/` cleanly to the multi-entry portal bundle (`portal/index.html`, `css/portal.css`, `src/portal/*`) via `src/worker/accounts.ts`, leaving `https://site109.click/` dedicated to the playable game and offline PWA cache.
  - Built a spatial 4-channel interactive surveillance console (`01` Redacted Briefing & Protocol Deck, `02` Live Procedural `art.ts` Entity Autopsy Lens, `03` Interactive `WEAPONS` Ballistics Firing Range, `04` Live D1 Telemetry & Release Chronicle).
  - Added a full-viewport 60fps Canvas 2D facility radar with sonar click pings, pointer spotlight reticle, and one-click `SIMULATE BREACH` three-way combat simulation, plus optional synthesized Web Audio soundscapes.
  - Added `GET /api/portal/stats` in `src/worker/accounts.ts` serving live cached operative, sortie, kill, and peak wave statistics from D1.

## [0.5.2] - 2026-12-05

### Changed & Fixed
- **Substantial Anomaly Buffs (`src/data.ts`, `src/combat.ts`, `src/threats.ts`)**:
  - Scaled anomaly health to `2600` (SCP-173) / `2200` (SCP-049) / `2400` (SCP-106) in Solo and `1.85x` (`4070–4810` HP) in Collective Ops via `anomalyMaxHealth`, restoring full scaled health on wake and upgrading `src/render.ts` anomaly HP bars to use dynamic `maxHealth`.
  - **SCP-173**: Strengthened non-piercing stone armor (`0.42x`), tightened ally gaze lock (`360 px`, `0.38 rad`), faster leaps (`74 px` every `0.075s`), and faster lethal snaps (`0.58s` CD, kinetic shockwave, can strike Boss units).
  - **SCP-049**: Boosted pursuit speed (`142–172`), touch rate (`0.48s`), elite zombie conversion (`up to 12` active per cell), and added periodic `5.2s` Pestilence Surge (`220 px` necrotic blast infecting felled GOC/allies).
  - **SCP-106**: Boosted wall-phasing speed (`122`), heavy piercing corrosion damage (`165–210` vs GOC), and added `5.5s` Corrosion Phase Ambush teleporting beside distant targets with a `95 px` splash.
- **Breach Rules of Engagement Fix (`src/allies.ts`)**: When any breached anomaly is present on site (`anomalies.length > 0`), MTF Nu-7 allies immediately cease targeting/locking onto GOC forces (allowing GOC to clash with anomalies uninterrupted) and focus exclusively on suppressing/recontaining breached anomalies (and handling `049` zombies) until every anomaly is sealed.
- **Anti-Cheat Headroom (`src/anticheat.ts`)**: Expanded `maxZombies` to accommodate SCP-049 Pestilence infections on fallen allies cleanly.

## [0.5.1] - 2026-12-05

### Changed
- **Fixed Ally Difficulty Scaling & Burst Protection**: `AllySystem.strikeAlly` (`src/allies.ts`) now applies `run.diff.dmg` (`0.6x` on Safe), `0.85x` elite resilience, and a `0.13s` post-hit invulnerability window (`invuln`) so crossfire volleys and shotgun blasts no longer delete allies in a single frame.
- **Stronger Durability & Sustain**: Increased base HP/armor/speed/range across all MTF Nu-7 roles (`src/data.ts`), upgraded Vanguard front shield (`damageTaken: 0.28`), added out-of-combat armor plate regeneration (`+6.5/s` after `4.2s` untouched), bumped elite promotion to `1.2x` (`+85%` wave-end recovery), and promoted reinforcements starting at wave 3.
- **Combat Medic & Firepower Buffs**: Upgraded Medic healing (`24–30` HP + `15` armor, `2.05s` CD) with a 2-target splash patch (`+10` HP / `+8` armor within `160 px`) and increased damage/fire rates for Rifleman (3-round burst), Vanguard (5 pellets), Medic, and Marksman (`85–102` beam dmg).

## [0.5.0] - 2026-12-05

### Added
- **Field Recontainment Mechanic**: Once any breached anomaly is suppressed into `dormant` state, Foundation players (holding `E` / Use within range) and autonomous MTF Nu-7 allies can deploy a field containment seal (`1.8s`) to permanently reseal the anomaly back into its cell (`40` structural HP restored) and purge its risen zombies.
- **GOC Hunter-Killer Squads**: Whenever a containment breach occurs (`breach(cell)`), GOC immediately dispatches an elite hunter squad (`4` elites in Solo, `7` elites in Collective Ops) from the nearest perimeter entries with distinctive tactical visual rings and radio intercepts.

### Fixed & Changed
- Fixed damage immunity and target filtering in `src/combat.ts`, `src/enemy-ai.ts`, `src/threats.ts`, and `src/allies.ts` so all three anomalies (`scp173`, `scp049`, `scp106`) can take damage, be suppressed into dormancy, and block `scp173` movement under ally gaze as well.
- Updated `src/threats.ts` and `src/enemy-ai.ts` so active breached anomalies become the absolute priority target for all GOC units on site.
- Updated `src/anticheat.ts` and `src/worker/accounts.ts` bounds to account for breach hunter squads and field recontainment rewards.

## [0.4.15] - 2026-12-05

### Changed
- Disabled page/pinch/keyboard zoom across `index.html` (`user-scalable=no`, `maximum-scale=1.0`), `css/main.css` (`touch-action`, `overscroll-behavior: none`), and `src/input.ts` (Ctrl/Meta wheel/key zoom and multi-touch gesture interception while preserving touch controls and normal wheel weapon swap).

## [0.4.14] - 2026-12-05

### Changed
- Restored Collective Operations `COLLECTIVE_MAX_ALLIES` to `16`, opening squad to `5`, wave-end reinforcements to `3–5`, and tuned ally survivability/suppression damage (`12.5` rifleman bursts, `64–74` marksman beams, `0.45/s` assist defusal) so squads hold the line against `2.65x` Coalition waves while keeping the player in the spotlight.

## [0.4.13] - 2026-12-05

### Changed
- Rebalanced Collective Operations allies (`COLLECTIVE_MAX_ALLIES = 8`, initial squad `4`, moderate reinforcement size, ~45%–55% lower damage output, `0.34/s` assist defusal speed, partial wave-end recovery) so the player remains the decisive carry.
- Upgraded `EnemyTactics` (`src/enemy-ai.ts`) with multi-defender crossfire exposure avoidance, corner peeking, riot-shield escort stacking, longer cover retreats under crossfire/low HP, and guard-aware sapper cell routing so hostiles no longer suicide straight into concentrated fire.

## [0.4.12] - 2026-12-05

### Changed
- The service worker no longer calls `skipWaiting()` as soon as its cache is filled, and it no longer reloads every open window on activate. A new build waits until the player sends `APPLY_UPDATE`. The old repair remains: a cached redirect of the game page still skips waiting, because that page cannot reach the update button.

## [0.4.11] - 2026-12-05

### Changed
- In Collective Ops, wave spawns and reinforcements score the north, west, and east breaches from the player, allies, and sentries with a shot. They commit to a softer gate for a few seconds and abandon it once that gate is clearly held.

## [0.4.10] - 2026-12-05

### Fixed
- Typecheck failed on the 0.4.8 and 0.4.9 deploys (`e.type !== 'drone'` was already excluded, and `targetScore` did not narrow `Player` away from `Ally`), so those builds never reached Cloudflare. The comparisons are fixed.

## [0.4.9] - 2026-12-05

### Fixed
- Strategic airdrop beacons no longer use the cell interior (`padY + 96` sat behind the blast door). Pods land in the corridor outside the door, skip tiles inside a containment rect, and only accept a spot that can path back to the beacon without standing on another unit.
- `airdropChance` is slightly lower: about 0.12 on wave 1 Euclid (was 0.16) and a cap of 0.28 (was 0.35).

## [0.4.8] - 2026-12-05

### Changed
- Hostile search now leads along the last seen velocity. Wounded units (except breachers, shields, drones, and bosses) hold longer in cover and sample lateral peeks. A sapper under fire on a watched cell abandons the plant. Troopers fire one lighter shot at a fresh lost contact they can still see.
- Target choice prefers a wounded friendly and an ally who is defusing. Aim lead is slightly longer.
- Collective squads share one priority target. Vanguards on Auto or Hold block a threat that closes on the player. Marksmen and hurt allies prefer a corner with a shot, and marksman beams lead the target.

## [0.4.7] - 2026-12-05

### Fixed
- The service worker now calls `skipWaiting()` as soon as its cache is filled and reloads every open window on activate. Crashed clients never post `APPLY_UPDATE`, so a waiting worker would stay stuck; `sw.js` and `version.json` are also sent with `Cache-Control: no-cache`.

## [0.4.6] - 2026-12-05

### Fixed
- Broke the `src/map.ts` / `src/map-render.ts` import cycle. Floor constants now live in `src/map-const.ts`, so the module graph no longer throws `Cannot access 'FL' before initialization` and the menu can boot.

## [0.4.5] - 2026-12-05

### Changed
- Split static tile, wall, prop, decor, and label rendering out of `src/map.ts` into `src/map-render.ts` (`createMapPainter`), separating procedural Canvas rendering from map geometry, collision, and Dijkstra navigation.
- Decomposed `Operation` (`constructor`, `update`, `updatePlayer`) in `src/game.ts` and `AllySystem.updateOne` in `src/allies.ts` into focused single-purpose helper methods.
- Extracted `src/ui-views.ts` (`renderManualView`, `renderChangelogView`, `renderStatsGrid`) and `core.renderTabStrip` / `core.createEl` to decouple view rendering from `src/ui.ts` and `src/leaderboard.ts`.
- Added `isAllyTarget`, `isHostileEntity`, and `strikeFriendly` in `src/tactics-shared.ts` to unify team-branched damage dispatch across `combat.ts` and `threats.ts`.

## [0.4.4] - 2026-12-05

### Changed
- Consolidated Worker auth/origin/ban preamble, wave token verification, D1 save/leaderboard queries, and wave-delta anti-cheat checks in `src/worker/accounts.ts`, and cleaned up dead contract exports (`GAME_MODES`, `CloudSavePatch`, `LeaderboardSubmission`, `sanitizeLeaderboardSubmission`) and `src/account.ts` / `src/leaderboard.ts` fetch duplication.
- Extracted `src/tactics-shared.ts` for shared `FRAG_DRAG`, line-of-sight, grenade danger evaluation, boid steering, armor absorption, railgun beam firing, and allocation-free nearest-target lookup across `allies.ts`, `enemy-ai.ts`, `threats.ts`, `combat.ts`, and `game.ts`.
- Consolidated `src/i18n.ts` `Object.assign` blocks with compile-time `en`/`zh` key parity, removed 14 unused keys and duplicate `man_tip`, and unified shared `core.byId`, `core.fetchJson`, `core.cloudSettingsSnapshot`, `core.FONT`, `core.drawHazardStripes`, `setI18nText`, `render.ts` laser drawing, and `map.ts` nav-cell lookup.

## [0.4.3] - 2026-12-05

### Added
- Coalition Strategic Airdrop Protocol in Collective Operations (`airdrop_armed` in `0005_airdrop.sql` and anti-cheat wave bounds), coexisting independently with Remote Reinforcement Delivery Protocol.
- Weak-sector defense scoring (`findWeakestDefenseZones`) to locate under-defended corridors or blind spots and drop large Coalition pod squads after a `1.8s` countdown beacon with minimap rings, radial shockwaves, sparks, and audio cues.

## [0.4.2] - 2026-12-05

### Added
- Lightweight tactical squad order bar in Collective Operations (`[Z]` / HUD buttons for `Auto`, `Hold`, `Push`) and `[V]` support waypoint ping beacon (`rallyBeacon`), guiding spare allies gently while preserving autonomous defusal, healing, evasion, and combat.

## [0.4.1] - 2026-12-05

### Fixed
- Excluded `collective` and `collective_endless` from global leaderboard brackets (`LEADERBOARD_MODES`) and backend `leaderboard_entries` writes.
- Fixed `updateInteract` wiping allied charge defusal progress when the player was not standing next to the containment door (`charge.allyDefusing` guard + relaxed `60 px` defuse reach).
- Prevented ally kills from adding player `score`, `credits`, `kills`, or `combo`.
- Reworked `AllySystem` so allies patrol `siteMap.patrol` across all sectors and push toward active enemies autonomously rather than trailing the player.

## [0.4.0] - 2026-12-05

### Added
- Collective Operations formation mode (`collective` / `collective_endless`) selectable from the main menu alongside Solo Operation (`operation` / `endless`), with D1 migration `0004_collective.sql`, dedicated leaderboard brackets, and anti-cheat wave bounds.
- Autonomous MTF Nu-7 allied squad (`src/allies.ts`, `src/art.ts`, `src/render.ts`) with four cooperative unit roles (`rifleman`, `vanguard`, `medic`, `marksman`): active charge defusal with shield escorting, nanite healing arcs, piercing sniper beams, tactical flashlights, grenade evasion, wave-end allied reinforcements, and veteran promotions.
- Greatly scaled Coalition wave counts, spawn cadence, and reinforcement volume in Collective Operations, with bidirectional hostile/ally targeting and high-contrast tracer lighting.

## [0.3.4] - 2026-12-05

### Changed
- Enabled sappers to aim and fire while advancing toward their target containment door prior to planting.

## [0.3.3] - 2026-12-05

### Changed
- Greatly increased `enemyRanges` across all Coalition infantry and bosses (`trooper: 480`, `breacher: 290`, `sapper: 410`, `marksman: 880`, `shield: 380`, `adept: 600`, `exo: 660`, `archon: 580`).
- Expanded `enemySight` (to `1350`) and gunshot detection radii (to `980`/`480`) along with hostile projectile lifetimes (`breacher`, `adept`, `archon`, `exo` missiles) so long-range fire remains effective.

## [0.3.2] - 2026-12-05

### Fixed
- Prevented cached `v0.2.x` clients sending legacy `PUT /api/save` (`records`/`checkpoint`) or `POST /api/leaderboard` requests from triggering automatic anti-cheat violations/bans while continuing to reject unverified writes.

## [0.3.1] - 2026-12-05

### Changed
- Lowered Coalition Remote Reinforcement Delivery Protocol trigger chance to 6%–20% per wave.
- Greatly increased reinforcement squad size (8–25+ extra hostiles) and drop cadence, synced with server anti-cheat wave bounds.

## [0.3.0] - 2026-12-05

### Added
- Server-issued `run_sessions` with chained HMAC `waveToken` verification across `/api/run/*` endpoints and HMAC-signed Armory checkpoints.
- Per-wave upper-bound physics & economy audits (`src/anticheat.ts`) covering score, credits, kills, fire rate, accuracy, Armory spending deltas, minimum clear duration, and wall-clock speedhack detection.
- Client-side `RunGuard` XOR shadow counters for score/credits/kills, attribute overflow guards, and `performance.now` vs `Date.now` clock drift checks.
- Violation auditing (`anticheat_flags`) and automatic leaderboard purge & suspension (`account_bans`), with direct `/api/leaderboard` POST and unverified `/api/save` record/checkpoint writes locked down.

## [0.2.1] - 2026-12-05

### Added
- Per-wave Coalition Remote Reinforcement Delivery Protocol with multi-lane drops and alerts.
- Mandatory per-change SemVer version bumping and synchronized changelog workflow in `CLAUDE.md`.

## [0.2.0] - 2026-12-05

### Added
- **Resource Update Flow & Release Notes**:
  - Active Service Worker update checks on visibility/online resume and manual check button in Settings.
  - Download/installing/ready/failure states, main menu update guide card, and uncached `version.json` build metadata.
  - In-game Release Notes (`#changelog`) viewer accessible from the main menu, Settings, and update prompts.
- **Accounts, Cloud Saves & Leaderboards**:
  - Username and password authentication backed by Cloudflare Workers + D1 (`account_users`, `account_sessions`).
  - Cloud sync for personal bests, settings, and between-wave Armory checkpoints (`account_saves`) with main menu resume support.
  - Mode and difficulty filtered global leaderboards (`leaderboard_entries`) with post-run rank submission.
  - Dismissible launch registration guide card for unauthenticated visitors.
- **Map & AI**:
  - Doubled Site-109 map scale with reworked floor finishes, wall occlusion, procedural props, and baked lighting.
  - Added southern service loop (Pump Station, Decontamination Hall, Transfer Dock), inner containment airlocks between Cells A/B and B/C, and pinch-free tactical cover.
  - Improved Coalition squad coordination AI, hit/kill markers, and menu surveillance tour.
- **PWA & Platform**:
  - Offline precaching Service Worker, dark tactical app icons, mobile landscape and install guides, and `site109.click` deployment.

## [0.1.0] - 2026-11-28

### Added
- Strict TypeScript runtime and Vite bundling with 10-wave Operation and Endless protocol modes.
- Procedural Canvas 2D visuals and Web Audio synthesis with keyboard/mouse, gamepad, and dual-stick touch controls.
- Automated static game ZIP GitHub Release workflow.
