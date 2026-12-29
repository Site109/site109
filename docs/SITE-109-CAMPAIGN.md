# Site-109: Worldbuilding & Campaign Design

Consolidated lore dossier and gameplay transition blueprint for **Site-109 Lockdown**.

---

## 1. Site-109 Dossier

- **Designation:** Site-109
- **Codename:** "Custodial Blade"
- **Authorization:** O5 Council Direct
- **Classification:** Global Distributed Contingency Custody Network / Non-Permanent Containment Facility

### Overview
Site-109 is not a single-coordinate Foundation facility, but a distributed network of contingency sites directly authorized by the O5 Council worldwide. Its core doctrine is *"held in custody during peace, activated in crisis."* Under normal conditions, Site-109 branches do not maintain permanent heavy Foundation garrisons. Instead, host-nation governments and armed forces handle daily administration, maintenance, perimeter security, logistics, and civilian cover through liaison frameworks. The Foundation embeds only an Oversight Committee, liaison officers, and a small technical advisory staff for secrecy enforcement, anomaly risk review, and protocol compliance.

Branches are embedded inside local administrative and military structures under non-anomalous cover names such as *Civil Defense Emergency Center*, *Strategic Facilities Directorate*, or *Regional Disaster Response Office*. Only senior host-government officials, relevant command staff, and cleared Foundation personnel know the true mandate. Lower-tier staff receive compartmentalized briefings and undergo standard amnestic treatment and information isolation if exposed to anomalous material.

### Dual-Key Custody
Site-109 operates under a **Dual-Key Custody** model. In peacetime, host authorities run the facility shell (recruitment, supply routing, perimeter watch, infrastructure upkeep), while the Foundation retains veto power over protocol, technical oversight, and emergency takeover authority. Branches do not proactively hold high-risk anomalies; they serve as global redundancy. When conventional sites go dark, containment breaches escalate, O5 communications fail, or a K-Class scenario emerges, Site-109 converts into a temporary command node, containment transfer hub, personnel shelter, logistics depot, and communications relay.

### Activation Protocol
Full activation requires majority O5 Council authorization or an emergency O5 consensus trigger. Upon activation, branches enter **Custody Reversal**: local armed forces shift to contingency tactical coordination under Foundation liaisons, opening facilities to Mobile Task Forces, transfer teams, and emergency command staff. If the host government becomes unresponsive, the Oversight Committee may execute a localized takeover under standing protocol and call for nearby branches or rapid-response forces.

### Security Note
Site-109 is not a standard containment facility and must never be treated as permanent storage for anomalies. Any request to use a branch for routine containment requires separate O5 Council review. Personnel are reminded: *the value of Site-109 lies not in its peacetime presence, but in its ability to exist instantly—legally, distributed, and immune to single-point destruction—the moment the Foundation needs it most.*

---

## 2. Incident File: Site-109-SU Contingency Lockdown

- **Theater:** Russian territory / legacy Soviet-era defense sector
- **Hostile Coalition:** Global Occult Coalition (GOC) and aligned state forces (including the Russian government)

### Outbreak & Loss of Site-109-RU
The GOC, acting in concert with aligned nations, launched an unannounced coordinated strike against the SCP Foundation, inflicting catastrophic losses across conventional sites and global defense lines. The Russian government openly aligned with the hostile coalition and seized the active dual-key branch **Site-109-RU**, rendering its custody framework compromised.

With conventional sites falling and the active branch turned, the Foundation executed an emergency transfer of three high-risk anomalies—**SCP-173**, **SCP-049**, and **SCP-106**—into a decommissioned, Cold War-era branch whose control keys remained solely in Foundation hands: **Site-109-SU**. Though dilapidated and outside standard containment policy, it was the only usable node in the sector beyond Russian government control.

### The Thaumaturgical Sweep
Substantial Foundation armed forces initially garrisoned Site-109-SU during transfer. Before full defensive posture could be established, the GOC executed a targeted **thaumaturgical strike** that eradicated all conventional organic life inside the facility. The garrison perished instantly, while every inorganic asset—bunkers, blast doors, power grids, armories, resupply lockers, and automated sentry systems—remained intact.

Because the three anomalous entities (**SCP-173**, **SCP-049**, **SCP-106**) and the site's stored anomalous items (**SCP-500**, **SCP-018**, **SCP-207**) fell outside the strike's organic targeting parameters, the sweep failed to neutralize them. The GOC therefore deployed Strike Team "Albino," heavy exoskeleton unit **Exo**, and high-output Type-Blue thaumaturge **Archon** to storm the facility and destroy the three temporary cells directly.

### Over-the-Horizon Insertion Protocol
With all on-site personnel dead and overland/air corridors sealed, the Foundation triggered the **Over-the-Horizon Insertion Protocol**, dropping an operative from MTF Nu-7 "Hammer Down" (the player) directly into Site-109-SU. Due to power draw and reality-anchor limits, **each insertion window permits only a single operative**. Once anchors recalibrate and stabilize, subsequent windows allow batch reinforcements or parallel multi-anchor drops (explaining Collective Operations and Co-op mode).

---

## 3. Gameplay Transition Blueprint

To match the tone of a cold, emptied Soviet bunker and a desperate solo insertion, the primary experience shifts from pure *"1–10 wave standing defense"* to **chapter-based Tactical Clear + Node Repair + Endgame Lockdown**.

### Design Principles
- **Campaign First, Arcade Preserved:** Make **Campaign** the centerpiece of the main menu. Keep existing Standard, Endless, Collective, and Co-op modes available as standalone *Defense Drill / Endless Protocol / Joint Defense* options so leaderboards and legacy gameplay stay intact.
- **Quiet Before the Storm:** Leverage the inorganic-only aftermath. Open missions with brief, tense quiet space (dim lighting, intact lockers, patrolling GOC scouts) so players initiate contact rather than spawning straight into four-way wave timers.
- **Maximum Code Reuse:** Avoid rewriting core combat or AI. Build directly on `src/enemy-ai.ts` (sight/gunfire perception, search, flanking, cover), `E` interactions, `src/game.ts` `radioQueue`, and the two existing maps.

### Three-Act Campaign Structure

#### Act I — Snowstorm Blackout (`src/map-outskirts.ts`)
- **Context:** Solo over-the-horizon drop into the snowbound valley perimeter outside Site-109-SU. Restore comms and break the surface blockade.
- **Opening State:** Low-alert GOC scouting patrols; intact perimeter supplies available before first contact.
- **Objectives:**
  1. **A · Comms Relay (`RELAY`):** Clear sentries and hold `E` to reboot the relay, re-establishing contact with the Oversight Committee. Intercepted radio reveals **Site-109-RU has fallen to Russian control** and hostile teams carry old sector blueprints.
  2. **B · Helipad (`LZ-02`):** Sabotage/capture the hostile beacon and hold through a short timer to cut off external GOC drops (triggers one localized counter-push).
  3. **C · AA Ridge (`AA-01`):** Clear heavy resistance at the anti-air position (optional stop at the field med station `FL.med`) to open access to the underground bunker.
- **Completion:** All three perimeter objectives resolved; transition to Act II.

#### Act II — Isolated Containment Wing (`Site-109-SU`, First Half)
- **Context:** Inside the silent Cold War bunker left intact by the thaumaturgical sweep. All garrison personnel are gone; SCP-173, SCP-049, and SCP-106 remain sealed in the wing.
- **Opening State:** Scattered GOC "Albino" scouts and sapper teams sweeping dark corridors for cell doors; player holds initiative.
- **Objectives:**
  1. **Restore Power / Reality Anchor:** Interact (`E`) with key power or anchor terminals to bring blast-door telemetry and automated resupply online.
  2. **Defeat Initial Breach Teams:** Intercept `sapper` and `shield` escorts targeting the three cells. If a cell is breached, the anomaly hunts both sides and can be field-recontained (`E`) during suppression windows.
  3. **Mid-Act Boss — `exo`:** Activating the anchor triggers a heavy GOC breakthrough led by the Exo unit. Destroying it yields intercepted orders confirming deployment of a Type-Blue asset.

#### Act III — Type-Blue Reckoning (`Site-109-SU`, Second Half & Finale)
- **Context:** The O5 Council delivers a blunt directive: *"Site-109 is expendable. The anomalies are not."* External lockdown tightens as the insertion anchor destabilizes.
- **Objectives:**
  1. **High-Pressure Lockdown:** Sustained multi-vector assault featuring `adept`, `grenadier`, and `drone` swarms alongside strategic airdrops and reinforcements.
  2. **Final Boss — `archon`:** Confront the GOC Type-Blue commander breaching the core wing. Eliminating `archon` and remaining hostiles ends the operation.

---

## 4. Ending Branches

Resolved cleanly on the post-mission debrief screen using run `storyFlags` (no mid-combat modal interruptions):

| Ending | Condition | Debrief Tone |
| --- | --- | --- |
| **Total Containment** | All 3 cells intact; zero breaches occurred | Site held and anomalies preserved for transfer; O5 warns the war has only begun |
| **Scorched Compensation** | 1–2 cells lost (or breached then recontained); at least 1 remains intact | Heavy structural cost, containment barely restored under emergency seal |
| **Grey Protocol** | Breach triggered, anomaly eliminated significant GOC forces, then recontained | Oversight Committee logs unauthorized weaponization of anomalies; inquiry deferred |
| **Site Lost** | Operative KIA or all 3 cells destroyed | Site-109-SU struck from the registry; Russian sector link severed |

---

## 5. Narrative Hooks & Architecture

- **Dynamic Radio (Non-Blocking):** Reuse `radioQueue` (`c_site`, `c_goc`, `c_o5`) in `src/game.ts`. Add a lightweight `storyFlags: Set<string>` to `Operation` to queue short contextual lines on key beats (first terminal reboot, first demolition threat, field recontainment, `exo`/`archon` kill, final cell warning).
- **Field Black Boxes (Optional Collectibles):** Place 1–2 glowing legacy terminals/comms recorders per map. Pressing `E` awards minor requisition funds and unlocks dossier fragments detailing the final moments of the thaumaturgical sweep and the fall of Site-109-RU.
- **Out-of-Run Dossier Drawer:** Add a compact Dossier panel to the main menu backed by `s109_` local storage, progressively unlocking fragments and ending stamps. All user-facing strings stay bilingual (`en` / `zh`) in `src/i18n.ts`.

---

## 6. Phased Rollout

1. **P0 — Minimal Playable Spine:** Define `mode: 'campaign'`, objective node state machine, and `storyFlags` in `src/data.ts` and `src/game.ts`. Wire Act I (3 outskirts nodes) -> Act II/III (SU anchor reboot, breach defense, `exo`/`archon`) -> ending debrief.
2. **P1 — Narrative Polish:** Add bilingual campaign radio lines in `src/i18n.ts`, black-box pickup entities, and the main-menu Dossier drawer.
3. **P2 — Mode Unification:** Surface the insertion-anchor cooldown concept inside Collective and Co-op mission briefings so reinforcement drops and multiplayer align seamlessly with the lore.
