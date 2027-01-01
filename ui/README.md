# Hold Until Dawn — UI v0.2C: Authoritative phase resolution

## Installation
Overlay this patch at the repository root on top of accepted UI v0.2B and engine v0.8.1. Stop the previous server before replacing files. No dependencies, package.json changes or scenario data changes are required. Run `npm.cmd test` and then `npm.cmd start` (or `npm test`, `npm start` outside Windows). Open http://127.0.0.1:3000. Node 20+; PORT may override the default. The server listens on loopback. Directly opening index.html is unsupported.

## Scope and authority
- The server loads the complete scenario and canonical rules configuration; UI phase execution delegates to `resolveOrderedSiegePhase`. No independent UI movement, combat, attrition or capture implementation exists.
- The phase adapter produces a presentation-only report from authoritative pre/post state and engine combat results. It preserves the most recent resolved report on the server until the next phase. Orders can be registered or cancelled without advancing phase or changing that report.
- Both factions retain Hold; Host Swarmers support Assault East Wall; Coalition supports Reinforce, Withdraw and explicit two-company Rotate. All previously supported selection and order workflows remain.
- A bounded fix to the existing Host dispatcher scopes candidate selection to the actually assigned Swarmers. The previous dispatcher proposed moves for roster-first units, then filtered those moves by assignment; a later unit could remain idle. Multiple standing assault orders share the existing three-company-per-phase Nexus dispatch budget, accounting for prior lane reservations. No frontage/capacity or CP rule changes.
- Engine defaults for optional Swarmer replacement and blind volley remain OFF. They are canonical opt-in switches, not new UI tuning choices. This milestone does not rebalance the scenario.
- The engine's existing timing is unchanged: macro zone departure creates EN_ROUTE, followed by arrival on the next resolution; local routes and Host approach/climbing follow engine rules. Blocked orders can remain active; a block diagnostic is not a cancellation.
- East/West condition mappings are engine-derived; other sectors remain unrated until their condition rules are implemented. Base CP on a company card is not effective CP; last-phase melee CP is read from actual engagement results.

## Operator workflow
1. Select companies from reserve or position cards via single click, Shift-click or Ctrl-click. Right-click or use Issue order to register intent. Choose an actual target position where required. Valid destination syntax does not guarantee legal movement.
2. Inspect standing orders to replace selected companies or cancel the assignment. New individual instructions supersede their previous batch assignment. Only active instructions count toward active orders.
3. Click **Resolve phase**, then **Resolve one phase** in the confirmation dialog. The engine advances exactly one siege phase. Commands are not reissued each round.
4. The dashboard refreshes phase counter, reserve pool counts, transit and destination/arrival phase, physical position occupants, cohesion, control, contested/denial state, and standing-order status. Active instructions with a reported blockage show the reason and company ID. Waiting units without a blockage diagnostic are not automatically marked blocked.
5. The resolution summary opens with actual movement, cohesion changes, control changes, melee/exterior fire, order outcomes and current command blockages. Close it and inspect the board. **Review last phase** reopens the report.
6. The battle log exposes accumulated actual engine events and a filter. The narrative panel shows a mechanical phase digest; thematic narration remains deferred, rather than fabricating a narrative.
7. Refresh state preserves the current server session. Restarting the server resets the scenario. Save/load, undo, multi-GM concurrency, dynamic narrative and richer event presentation are future milestones. Do not rely on this build for durable session storage.

## Local API
- GET /, /api/state, /api/topology: unchanged read surfaces, with state now also including pendingOrders, commandBlockages and lastPhase.
- POST /api/orders: unchanged JSON command registration/cancellation contract.
- POST /api/phase/resolve with JSON `{"expectedPhase":0}` (substitute currently visible phase): returns the next authoritative projection and lastPhase report. Missing/noninteger expectedPhase is 400; stale phase is 409. Concurrent duplicate requests for the same phase commit at most once. Failed resolution returns 500 without committing state/report. Request bodies require JSON, are limited to 64 KiB, and reject cross-origin requests when Origin is supplied.
- The phase guard protects against duplicate advancement, not concurrent order edits from multiple browser tabs. Single GM use is the current scope. On a failed/interrupted request, refresh state before trying again.

## Validation and desktop acceptance
Baseline: 160 tests passed from the archived v0.8.1 repository with the v0.1 shell and v0.2A/B patches. After v0.2C: 166 tests pass (6 new tests), including engine equivalence, subset dispatch with shared Nexus budget, full four-phase HTTP scenario, capture, duplicate prevention and atomic failure rollback. A lightweight DOM-stub runtime check using the actual application JS and HTTP server passed after four phases, including transit, occupancy and summary. A real browser visual check could not run here because Chromium's executable was unavailable. Perform the following native browser checks before committing:
- At phase 00: choose one Men-at-Arms (CO_MAA_01), Reinforce EWOP_1. Select six Swarmers (HO_SWM_25 through HO_SWM_30) and Assault East Wall. Confirm no movement before Resolve.
- Phase 01: three selected Swarmers leave the Nexus, and MAA is shown in transit to EWMP, arrival phase 02.
- Phase 02: MAA arrives at muster; first Swarmers climb; second batch approaches.
- Phase 03: Swarmers crest; MAA may be temporarily blocked (inspect readout). Orders remain active when blocked.
- Phase 04: MAA reaches EWOP_1 and the Coalition order is fulfilled; Host assault stays active. Actual contact, cohesion and last-phase melee results appear.
- Refresh mid-run and observe that phase, locations and last-phase summary persist. Inspect orders; confirm cancelling one does not advance the phase. Inspect filtered battle log. Restart only when you intend to reset.

## Next milestone
v0.2D: richer event and combat reporting, then v0.2E narrative phase briefing and v0.2F durable save/load. No change to underlying siege balance is intended until the UI foundation has been shake-tested.

---

# UI v0.2D — Battlefield event reporting

Overlay this patch at the repository root on top of accepted v0.2C. Stop the server first, run `npm.cmd test` (172 passing expected), then `npm.cmd start`. No dependencies, scenario/rule data, or core engine changes. The previous v0.2C installation and command/phase workflow still applies.

## Operator changes

- **Previous phase · Battlefield events** displays a compact digest of movement/cohesion/blockages, followed by attention-worthy events (contact, combat, capture/challenge/contestation changes, broken/depleted/rallied companies, assignment outcomes, and obstruction transitions). If none require attention, routine movement is shown instead. The digest is mechanical GM reporting, not thematic narration.
- **Key events** opens the event log filtered to attention events from the latest phase. **Review last phase** retains the original summary, with **Phase events** providing the full latest-phase log.
- **Battle log** opens newest-first structured history. Combine phase, category (movement, combat, control, cohesion, orders, replacements, other), sector, priority, and text search. Search includes original IDs and facts, not just the display title. Enable **Recorded facts** for expandable source data. **Raw engine log** preserves the original searchable chronological engine events.
- A blocked standing assignment displays a compact diagnostic code/count. Inspect the assignment to read the explanation and company ID. Descriptions reflect only the resolver's actual diagnostic, not a guessed obstruction. A delayed transit arrival without a specific reason explicitly says that. Replacing/cancelling an assignment does not inherit its obsolete diagnostic; the phase planner remains the only movement authority.
- Cohesion and control snapshot entries are net state comparisons, not additional resolver actions. Assault contact is distinct from capture. A control challenge is distinct from physical contestation. Clearing a recorded blockage is not a guarantee of movement or order completion.
- Thematic narration and GM acknowledgment workflow remain v0.2E; the separate log window and durable save/load are not introduced here.

## Reporting boundary and API

`src/adapters/ui-event-adapter.js` translates authoritative raw events and phase snapshot differences into presentation-only records. Each has a stable in-session phase/index ID, phase, kind, category, priority, title, detail, affected unit/position/sector/faction references where known, optional order ID, source (engine or snapshot), and recorded facts. Unknown engine events are retained under Other. Priority is an editorial display classification, not a mechanical severity score. Routine movement records can coexist with contact/capture declarations describing the same physical movement; do not interpret event totals as company movement totals.

GET /api/state and successful command/phase responses include `eventFeed` (session history), `lastPhase.feed` (latest phase), and `blockageDetails` (current diagnostics attached to still-active assignments). Raw `events`, `commandBlockages` and the existing phase report fields remain available; phase report blockages now include explanations. Feed history commits only with a successfully serialized next phase; stale or failed phase requests and order registration do not append events. Browser refresh preserves the running server's feed; server restart resets it. No persistence format changes.

The rollback tests now capture and assert their expected server diagnostic using an injected logger, rather than printing a misleading error on an otherwise green run. The live server still uses its normal console logger.

## Acceptance checks

1. Issue Reinforce EWOP_1 to CO_MAA_01 and Assault East Wall to HO_SWM_25–30. Resolve four phases.
2. Confirm departures/arrivals in the log and compare phase 3 obstruction with phase 4 cleared/fulfilled diagnostics. Verify the previous-phase panel highlights contact and combat, not fabricated narration.
3. Filter the battle log to Phase 1 and Movement; then All phases and Combat. Search for CO_MAA_01 or EWOP_1, toggle Recorded facts, and inspect underlying numbers. Switch to Raw engine log and back. Try an unmatched search to confirm the empty state.
4. Review last phase, click Phase events, and check the filter defaults to that phase. Advance again and ensure the latest feed updates without duplicating prior IDs. Refresh the browser and confirm history is retained.
5. If an assignment is blocked, inspect its reason and replace it if desired; verify the warning does not follow the new instruction. Check the existing position and movement views still work.

Validation: all 166 accepted v0.2C tests remain green; six additional tests cover exact engine equivalence/raw event preservation, capture/contest distinction, projected cohesion threshold, stale warning isolation, transactional HTTP feed persistence, and frontend interaction using a DOM stub with the live HTTP server. The actual Chromium executable is unavailable in this execution environment, so native browser layout/interaction shake testing remains a desktop acceptance step.

---

# UI v0.2E — Thematic narrative briefing

Overlay on top of accepted UI v0.2D. Stop the server, extract into the root, run `npm.cmd test` (179 passing expected) and `npm.cmd start`. The existing engine, scenario rules, event history, phase summary and order workflows are unchanged.

## GM workflow

- Resolve a phase. The bottom-center **Narrative brief** shows a mechanical digest and up to two suggested read-aloud passages. It never advances time, issues orders, or calculates combat.
- Click the checkbox beside a passage after presenting it. Acknowledgment is reversible, is scoped to the current resolved phase and server session, and is stored in browser-tab session storage when available. It does not alter simulation or narrative eligibility.
- **Expand brief** opens all eligible passages, including additional descriptions. **Alternative** cycles between two authored versions of a given beat without modifying the underlying facts. The selection is shared with the compact panel. Enable **GM context** to see the exact event descriptions supporting a passage. Turn it off for a clean read-aloud view.
- At the end-of-phase summary, **Narrative briefing** opens the same view. **Phase events** and **Battle log** retain the structured mechanical reporting and raw inspection from v0.2D.
- An idle phase, unsupported event, or purely administrative/blocked-order phase may produce no narrative. The mechanical summary and event log remain available. There is no forced atmospheric filler.

## Presentation architecture

The approved `dev/NARRATION_NOTES.md` design is implemented as an initial deterministic offline passage bank:
- `data/narration/phase-passages.json`: 24 authored two-variant families, with limited sector and position substitution. No runtime AI service, additional dependencies, or grammar-generation system.
- `src/adapters/ui-narration-adapter.js`: eligibility based on current engine event feed and projected facts. Related events are grouped by passage family and sector. It prioritizes confirmed capture, failed capture, cohesion threshold transitions, contact, arrival and other developments. Continuing melee requires the same cluster and overlapping participants on both sides in the immediately preceding phase.
- Each beat records its source event IDs, prior event IDs if applicable, implicated units/positions, GM context, alternatives and the template identity. Capture requires final ownership confirmation. Cohesion depletion describes loss of company fighting effectiveness, not individual deaths. Sustained combat and replacement narration need actual matching evidence. Orders, condition ratings and blockage codes remain GM-only mechanical descriptions.
- Narrative memory is stored with the last resolved phase's briefing, not in authoritative siege state. Per-family/sector variant selection rotates deterministically across phases. Only the newest briefing is projected; previous engine events stay searchable. Browser preferences (read acknowledgments and selected alternate text) are separate from this memory and never sent to the server.
- GET /api/state and successful phase/command responses now expose `lastPhase.briefing` (phase, session ID, passage bank version, primary IDs, eligible entries and memory). A refresh preserves the latest briefing during the server session. Server restart resets the scenario, narration and acknowledgment scope. Durable persistence remains v0.2F.

### Desktop acceptance

1. Register CO_MAA_01 Reinforce EWOP_1 and HO_SWM_25–30 Assault East Wall. Resolve through phases 1–6.
2. Check Phase 1 approach/departure, Phase 2 climbing/arrival, Phase 3 contact without automatic capture, Phase 4 partial capture/failed capture, Phase 5 inner advance/continuing melee, Phase 6 varied continuing-melee text. These depend on the specified starting orders and unchanged baseline.
3. Open the expanded briefing, toggle GM context, use Alternative, and acknowledge one passage. Verify the compact panel matches. Refresh and verify the latest phase's same passage choices and acknowledgments remain.
4. Resolve the next phase and confirm new passages start unacknowledged. Verify that the structured event log, summary, and standing order cards remain correct.
5. Try an idle phase from a fresh server. Confirm that no unsupported events or invented narration appear.

Validation: 172 previous tests plus seven new tests, covering deterministic seven-phase selection and source traceability, administrative/idle safety, capture authority, net cohesion/replacement boundaries, continuity eligibility, browser-tab acknowledgment/alternative workflow using actual HTTP state and a DOM stub, and ranged eligibility/variant variation. Full native visual inspection is still a desktop acceptance task; the Chromium executable is unavailable in this workspace. The initial bank intentionally omits specific ballista, dragon, hero, and other unimplemented engine outcomes; later authored families can be added once the requisite authoritative events exist.

---

# UI v0.2F — Durable siege sessions

Overlay on top of accepted UI v0.2E. Stop the running server first, extract this patch at the repository root, run `npm.cmd test` (186 passing expected), then `npm.cmd start`. No new dependencies, changes to combat rules, or changes to unit/order capabilities.

## Save / Load

The dashboard now exposes **Save / Load**. The live server automatically creates a local checkpoint on initial startup and on every successful order registration/cancellation and phase resolution. Each automatic update retains the previous valid checkpoint. Checkpoint metadata includes the phase and local timestamp.

- **Save manual checkpoint** writes an independent snapshot (confirm before overwriting an existing manual save).
- **Restore manual** returns to the manual snapshot. **Restore previous** returns to the prior automatic checkpoint. Both require confirmation and preserve the current state as the new previous recovery, allowing one reversal. The previous automatic checkpoint is the most recent committed state, which may be an order edit in the same phase—not necessarily the previous phase.
- **Start fresh siege** starts at phase zero, clears active assignments, event history and narrative memory, and creates a new briefing session. It retains the previous automatic checkpoint and does not overwrite the manual checkpoint.
- Refresh still reloads server state. Closing the tab or restarting the server no longer resets the siege. An interrupted HTTP response can be reconciled by refreshing state.

All session files live under the repository's ignored `.siege-saves/` directory by default. Use `$env:HUD_SAVE_DIR = 'D:\\path\\to\\saves'` in PowerShell before startup to use a different directory. The directory contains `recovery.json`, `recovery.previous.json`, and (after manual save) `manual.json`. Copy the entire directory with the server stopped to make an external backup. The browser does not download or upload arbitrary file paths; the server is local and single-operator.

## Persistence boundary

The version 1 JSON envelope stores the entire authoritative runtime state (including positions, units, cohesion, control, transit, pending movements, standing orders, command overrides, blockage diagnostics, and raw engine history), the latest phase report, complete structured event feed, narrative memory, and briefing session identity. The canonical rules, scenario data, topology and unit definitions remain external; their fingerprint must match when restoring. This is intentionally fail-closed; future rule changes may require a deliberate save migration. There is no migration of older or different rule sets in this release.

The payload has a SHA-256 integrity checksum and shape/identity checks. Temporary files are flushed and atomically renamed into place; checkpoint failure rejects order, phase or restore mutation instead of publishing an unsaved authoritative state. Each successful mutation rotates the previous valid recovery; a damaged current file is never copied over a good previous recovery. Startup prefers current, then previous, then manual; the server console reports the recovered source and phase. If no valid checkpoint remains but damaged files exist, startup fails rather than silently clearing the siege. Back up the files before troubleshooting. This is local crash recovery, not protection against disk failure or a guarantee against sudden power loss. Run only one server per save directory.

Narrative briefing and alternate passage text are restored. GM acknowledgments and selected alternative are tab-local convenience preferences, not portable save data; explicit restores clear them to avoid carrying acknowledgment across a different branch of the siege.

`GET /api/saves` returns checkpoint availability, phase/time and session revision. `POST /api/save` accepts the manual slot and current revision. `POST /api/load` accepts manual, previous or new and current revision, returning the full authoritative projection. Stale checkpoint menus are rejected. The existing phase/order endpoints retain their contract; test servers explicitly inject a store, whereas `npm start` enables persistence by default.

## Desktop acceptance

1. Start a fresh siege if appropriate. Register Reinforce EWOP_1 for CO_MAA_01 and Assault East Wall for HO_SWM_25–30. Save a manual checkpoint at phase zero.
2. Resolve one phase. Verify the company in transit, active orders and the approach/departure briefing. Stop the server with Ctrl+C; run `npm.cmd start` again. Verify console says current / phase 1 and the refreshed dashboard has identical units, orders, transit, latest briefing and log.
3. Resolve additional phases to confirm the restored movement completes and the expected engagement proceeds. Save a new manual checkpoint if desired (confirm overwrite).
4. Restore previous from Save / Load; verify phase and state match the prior committed action. Restore previous again to reverse the rollback. Test Restore manual and verify its earlier state. Cancel a restore confirmation and verify nothing changed.
5. Start fresh siege with confirmation. Verify phase zero, no active orders or previous-phase report. Restore manual and confirm the earlier session returns.
6. Stop the server and confirm `.siege-saves/` is present and ignored by Git. Do not delete or edit active checkpoint files during live play.

Validation: 179 accepted tests plus seven persistence tests (restart/continuation with in-transit unit, independent manual/previous/new recovery, corrupt-file fallback, checksum and scenario mismatch, failed writes/stale revisions, six-phase combat and narration round trip, and dashboard interactions against live HTTP using a DOM stub). Native Windows/browser acceptance is still required.

---

# UI v0.3A — Generalized sector assault

Overlay on top of accepted UI v0.2F. Stop the server, extract at the repository root, run `npm.cmd test` (194 passing expected), then `npm.cmd start`. No dependency or scenario data changes; saved v0.2F checkpoints remain readable under the same configuration fingerprint.

## Operator workflow

Select Host Swarmer companies and choose **Assault**, then choose East Wall, West Wall, Gatehouse, Residential, Dawnstone or Deep Barracks. Registering the assignment does not advance time. The target is a macro-sector objective, not a single position command. New explicit assignments still supersede the selected companies' previous assignment only. The card and log identify the target sector. Assault persists until cancelled, superseded, or exhausted; it does not silently become Hold when one position falls.

| Sector | Current legal access |
| --- | --- |
| East Wall | Three approach/climbing lanes; three mapped inner positions and muster. |
| West Wall | Three approach/climbing lanes; three mapped inner positions and muster. |
| Gatehouse | Four approach/climbing lanes. Outer-to-inner local access remains unmapped. |
| Residential | Two approach/climbing lanes. Outer-to-inner local access remains unmapped. |
| Dawnstone | Existing interior macro routes; no exterior climbing lane. Single defensive line now resolves normal direct melee and phase-committed capture. |
| Deep Barracks | Existing tunnel entrance via macro route; physical defense includes present Coalition companies. No direct exterior route. |

An assignment to Dawnstone or Deep Barracks from the Host Nexus reports `no-exterior-access` and waits; first establish a legal interior foothold using another assignment, then retarget. The planner does not choose an unrelated front as a strategic attack on the GM's behalf. Gatehouse/Residential companies at a breached outer position report `local-access-unmapped`; no geometric connection is invented. East/West inner positions 4–5 remain outside the approved three-position local network. Muster and DB remain neutral occupancy/defense locations under the existing control model; no invented tunnel spaces or new ownership mechanics.

## Engine boundary

`assault-sector` takes a fortress sector ID. Existing `assault-east-wall` orders (including saved sessions and headless fixtures) still execute East Wall using the same generalized persistent planner. The older East-specific standalone dispatcher/coordinator remain available for historical experiments and tests; the live persistent executor no longer calls them. Target validation is in the engine. `src/engine/sector-assault-planner.js` discovers exterior edges from Host topology, uses the existing local graph and macro route candidates, and submits candidates through the full provisional movement batch validator. It does not change state or calculate CP. It prioritizes capture commitment, local follow-through, and exterior approach/climb; it balances exterior lanes by current and projected occupancy across all three stages. The existing shared three-company nexus dispatch budget is preserved across all simultaneous assignments; newest explicit orders still have priority. Capacity, frontage, contact vs. capture, and phase timing remain authoritative in the movement/phase resolvers. A company on an incorrect exterior lane can return via actual reverse edges to the nexus, then approach its new target in subsequent phases. Cross-sector movement continues using the existing macro resolver (including physical departure access and pending arrival). The previously discussed sector-condition threshold for ground exits is not added in this release; that requires a separate rules alignment, especially in sectors with no defined condition mapping.

The ordinary Host capture action now also accepts Coalition-controlled single defensive line positions such as Dawnstone; it still requires physical presence, no effective defenders, a full phase commitment and post-combat confirmation. The combat discovery includes single defensive lines without requiring an exterior ranged-fire coverage zone. Tunnel/muster combat remains the existing direct-compartment defense model. No additional melee, ranged, replacement, flight, special-unit, or siege-equipment CP changes. Host assault automation is still Swarmer-only; expansion to the rest of the roster is v0.3B.

## Desktop acceptance

1. Save a manual checkpoint or start a fresh test siege. Assign six Swarmers to West Wall and six different Swarmers to East Wall. Resolve phases. Verify the two batches approach only their own fronts, wait if the shared nexus dispatch budget is full, then climb and contact.
2. Issue separate Gatehouse and Residential assaults. Verify the correct outer lanes, frontage, and capture commitments. With no defenders on the outer line, observe the explicit unmapped inner-access blockage rather than teleporting.
3. Retarget a company currently climbing East Wall to West Wall; verify it returns to approach, then Nexus, then the new approach.
4. Issue Dawnstone or Deep Barracks assault for a Nexus company; verify a no-exterior-access report. After an interior foothold is established, assign an interior company to one of those destinations and inspect en-route movement, arrival and actual defense.
5. Verify old East Wall assignments, Coalition hold/reinforce/withdraw/rotate and Save / Load still work. The existing six-phase benchmark and all previous tests remain green.

Validation: 186 accepted tests plus eight new tests for six destinations, four exterior fronts with mapped lane counts and capture, parallel assignments and precedence, reverse traversal, Dawnstone and DB route/contact, Dawnstone capture, checkpoint compatibility, and dashboard target selection via live HTTP with a DOM stub. Native browser and Windows acceptance remain desktop tasks.

---

# UI v0.3B — Formation deployment and roster order coverage

Overlay on the accepted UI v0.3A. Stop the actual server (check port 3000 for stale processes if necessary), extract at repository root, run `npm.cmd test` (206 passing expected) and `npm.cmd start`. Refresh the dashboard. No new dependencies or topology changes.

## Coalition formations

Select three Archer companies and choose Reinforce. Single selection defaults to Exact position; selecting multiple regular companies defaults to Fill defensive line. The mode is explicit in the submitted order. Choose EWOP_2 as the anchor, for example. On the first resolved phase the engine reserves EWOP_2, EWOP_1 and EWOP_3 (assuming available), and retains one batch assignment in the order panel. Click that card to inspect individual reserved destinations and waiting companies. Exact mode continues to specify one position for all selected units. Withdraw and Rotate retain their precise existing behavior.

- Restrict formation destinations to the same sector and defensive line (outer, inner, or single). Fill by distance in the scenario's ordered positional line, not fabricated movement edges. Already-occupied eligible positions of selected companies are retained before allocating the remaining slots.
- Only Coalition-controlled, uncontested, mapped or already-occupied positions are eligible for automatic allocation. Unmapped inner 4/5 are not freely reachable just because their numbers are adjacent. The underlying route resolver validates each actual movement against the full provisional batch. An explicit exact order still uses existing route/assault/rally behavior.
- Do not displace a unit, overwrite a different company's Hold, or claim a slot reserved by another formation. New explicit orders override their selected companies only; removing a company from a formation releases its reservation without cancelling the rest.
- Reservations persist across phases and checkpoint restoration. Occupied slots, pending arrivals, explicit target intents and other formations are considered when allocating. A blocked assigned company waits rather than silently changing its destination. No new local edge or extra movement action is introduced.
- The two-space muster capacity is respected. Formation traffic queues for the shortest route rather than taking avoidable detours around traffic. Unallocated overflow waits in the current safe position until the assigned companies arrive; then one overflow company may stage at a safe muster, preserving one slot for new arrivals. If other assignments still require that sector's staging access, excess companies wait further back. Once a slot becomes vacant, an active overflow company can reserve it. The order completes only when all surviving members reach reserved destinations.
- Regular Coalition movement capacity now excludes depleted units and support teams consistently. Brazier Keepers use exact deployment and can share a friendly regular-company position without consuming its regular slot; their separate support effects and unresolved AR are not calibrated here.

## Host ordinary orders

The state projection advertises the allowed ordinary commands for each actual roster member, and the UI offers only commands shared by all selected units.

| Unit | Ordinary orders |
| --- | --- |
| Swarmers, Wraiths, Black Knights, Chevron Commander | Hold, Assault sector, Deploy to approach, Return to Nexus |
| Harpies | Hold, Deploy to approach, Return to Nexus |
| Shroud Archer aggregate | Hold, Deploy to approach, Return to Nexus |
| Dragon | Hold, Deploy to approach (blocked pending AR), Return to Nexus |

Deploy to approach uses only the four mapped exterior fronts, no implicit climb, attack or flight. It stops in an approach lane and fulfills when all selected living units are staged. Approach staging is exposed to ordinary Coalition exterior fire. A missing CP or AR profile blocks staging explicitly rather than inventing a stat or crashing an exposed combat calculation. The documented Shroud Archer contingent has 15 CP **total**, not per individual archer, and existing 35% AR; the canonical data now activates that known aggregate CP. Its ranged suppression/mark actions are still separate and unimplemented. Dragon AR remains unspecified, so the deployment instruction is accepted but reports combat-profile-incomplete and stays at reserve. Harpies do not acquire a flight state or grounded modifier yet. Siege Beasts, Thurible Priests and Shroud Ballistae exist in the type catalog but have no instantiated runtime companies in the current deployment roster; no invented counts or unit IDs are introduced.

Ordinary ground assault uses the same validated topology and phase sequence as the Swarmers. Wraiths do not gain leap and Black Knights do not gain the ballista-vault ability. Single-entity status comes from the archetype's existing tag (or a legacy explicit flag); it exempts those entities from conventional combat frontage, not physical muster/DB/passage capacity. Global three-company Nexus dispatch remains. Return to Nexus follows existing reverse assault-entry, climb and approach edges; an interior unit can move to a secured reachable outer exit first. No exterior exit is invented for disconnected compartments or unmapped sectors. Interior macro route rules and sector-condition threshold follow-up remain as before.

## Persistence / compatibility

The version 1 snapshot still stores full runtime state; formation targets are optional members of the standing order object. Validation checks their assignment membership and defensive line. The one canonical configuration change is the already documented 15 CP aggregate Shroud Archer. Checkpoints from the identical old configuration with only that CP field unset are allowed by a narrow compatibility check; no unrelated fingerprint mismatch is accepted. The next save uses the current fingerprint. Existing v0.3A assignments are still executable. Keep an external backup for rollbacks across versions.

## Live acceptance

1. Save a checkpoint, select three Archers from DB, Reinforce / Fill defensive line / EWOP_2. Resolve several phases. Inspect the one batch card and verify three distinct outer positions and no overcrowded muster. In an undefended test, that example fills by phase five.
2. Select a fourth or fifth company in a new batch. Confirm occupied positions are not displaced and overflow reports a waiting slot. Free a line position by explicit withdrawal and verify the waiting formation fills it. Reassign one company with Hold or exact Reinforce; verify other members retain their destinations.
3. Try a mixed ground assault of Swarmers, Wraiths and Black Knights. Inspect actual approach/climb/contact and separate conventional frontage. Issue Deploy to approach to Harpies and Shroud Archer, then Return to Nexus. Check actual exterior fire if defenders are present.
4. Issue a Dragon deployment. Confirm the unresolved-profile diagnostic and no crash; the dragon remains in reserve.
5. Save and restart mid-formation, then confirm reserved slots, active/fulfilled orders and transit all resume. Native Windows and browser checks remain desktop acceptance tasks.

Validation: 194 accepted regression tests (the unknown CP fixture now uses the still-uncalibrated Ballista archetype instead of the calibrated Shroud Archer), plus 12 new tests covering formation allocation, staged overflow, occupancy and contestation, parallel reservation, exact-order conflict, live roster capability projection, mixed ground assault/frontage, staged fire/return, Brazier support movement, legacy/current save support, live HTTP dashboard interaction via DOM stub, and interior-to-exterior return. Total 206 passing.

---

# UI v0.3C1 — Aerial movement and harassment

First incremental patch of v0.3C (specialist orders), overlay on v0.3B. No new dependencies, roster counts, fortress geometry, or ground route edges. Run `npm.cmd test` (215 expected) then restart the actual Node process and refresh.

## Flight rules

- Harpies and the dragon have a derived Flying/Grounded state. Existing units at ordinary locations, including Nexus, begin grounded. Air coordinates are runtime locations `AIR:<anchor>`, not physical positions. No false occupancy, contest, denial, capture, or tunnel access.
- **Take flight** changes the state in place in one phase. **Fly / harass** is a persistent command aimed at an exact surface position (outer/inner/single) or Nexus; if grounded, the first phase takes off and the next flies. Already-flying units reach a new target in one phase. No ground macro hop or source-condition requirement applies to flight. The selected defensive position defines which local defenders are engaged; no automatic spreading across a sector. **Land here** spends a phase landing on the current anchor, subject to conventional ground frontage (dragon single-entity exception). No automatic capture. Tunnel musters and DB are not airborne targets. Takeoff/landing are possible at an exterior approach, but there is no free air relocation into a ground-only transit node.
- A successful flight order fulfills on arrival. The air contact remains until the GM issues a different order; Hold retains current posture. Fly to Nexus, then Land to return to grounded reserve. Multiple selected fliers can receive the same order. No new airborne stack cap or Nexus launch quota is imposed yet; test aerial balance separately. Landing into a full conventional Host frontage waits.
- Airborne Harpy CP is 100% of base × cohesion; grounded Harpy CP is 70% of that value (15 → 10.5 at full cohesion). The rule sits in `data/rules/modifiers.json`, and applies to grounded CP including exterior exposure mass. Coalition archers contacted by fliers use their existing 60% melee CP and ordinary attrition mode, not a harpy penalty. All local air contacts enter the existing unified sector engagement; no duplicate archer exterior fire or independent bonus attrition. Other defenders at the attacked position use normal CP on the assumption that dive harassment allows retaliation; no new aerial retaliation restriction is introduced.
- **Capture current ground** is available after landing at a defensive position. It invokes existing capture commitment, waits if effective enemy defenders prevent the action, and changes ownership only after the existing post-combat check. Landing can establish physical contact but is not ownership. Landed fliers do not yet gain automated ground Assault sector pathfinding; use these dedicated commands or take off to redeploy.
- Dragon shares flight machinery, but its canonical CP 50 / AR unresolved profile prevents actual flight deployment and combat. A fixture with explicitly supplied AR verifies the shared flight code; no production AR is invented.

## Dashboard and save behavior

The Host reserve cards show flight state, and each surface position has an independent airborne section if applicable. Airborne cards remain selectable. The ground occupancy and denial facts are unchanged. Phase event feed records takeoff, flight and landing. The read-aloud bank adds air arrivals, landings and air engagement; it does not present mere flight as capture. The exact prior v0.3B configuration fingerprint (without the grounded modifier) is accepted alongside the previously supported Shroud Archer legacy fingerprint. Current airborne coordinates round-trip through checkpoint validation; old saves keep their existing phase and positions.

## Live acceptance

1. Start a fresh test siege or save your existing checkpoint. Pick three Harpies, Fly / harass, East Wall inner position 1. Resolve one phase: flying at Nexus, order remains active. Resolve another: separate air stack at EWIP_1, order fulfilled. Ground ownership and denial remain unchanged.
2. Deploy an Archer to that inner position and resolve. Check unified engagement and aerial narrative. Full-cohesion Harpies contribute 15 each before losses; the contacted Archer uses 60% CP. If outer melee is present, there should be one sector ratio, not two.
3. Retarget the Harpies straight to a West Wall or Dawnstone defensive position: one phase, no ground route. Land at an open position: one phase, ground occupancy without capture. Use Capture current ground: another phase, subject to denial. Try landing where three conventional Host formations already occupy the ground; the landing assignment waits. Take flight again and confirm ground occupancy clears.
4. Save/restart mid-flight and confirm air anchor and standing orders restore. Try the Dragon: unresolved-profile blockage, no phase crash.
5. Confirm Coalition formation batches and other existing commands still work.

Native Windows/browser interaction still requires the desktop acceptance run. Automated tests include real local HTTP with a DOM stub, not a native browser.

## Remaining v0.3C specialist slices (not implemented in C1)

| Slice | Scope | Known values / open decisions |
| --- | --- | --- |
| C2 | Shroud Archer direct ranged pressure and mark; Wraith leap to valid marked positions | Existing 15 aggregate Archer CP, Wraith 20 CP; establish mark lifetime and access/capture distinction; no Ballista suppression inherited by Archer |
| C3 | Shroud Ballista deployment, target selection, screening and suppression, Black Knight vault access | ~20 planned equipment; confirm roster granularity, CP/AR or independent durability, barrage duration and coverage; screen penalty must align with the previously discussed Archer-only 20% penalty (current generic suppression rule is 0.5, not changed here) |
| C4 | Siege Beast movement, gate assault, demolition, structural integrity | Existing 35 CP / 35% AR; count and structural damage rate open; gate integrity is independent of defender cohesion |
| C5 | Thurible Priest support, sigil profanation, Chevron and commander threat effects | Existing 20 CP / 40% AR and configured +10% Host buff; count, stacking/coverage and profanation timing need confirmation; commander-only corruption |
| C6 | Integrated combined-arms regression and power balance | Test flight, ground frontage, marks, equipment, structural damage, priest modifiers and threat without double-counting |

The specialist archetypes for Ballista, Beast and Priest remain catalog-only until their deployment counts and unit identity granularity are confirmed. No invented counts or unit IDs. Ground macro breakout condition is a separate pending rules alignment, not bypassed by land movement.

Validation: 206 prior regressions (two Harpy fixture expectations updated for 70% grounded CP), plus 9 new automated tests covering flight phase timing, cross-sector air access, unified CP and attrition, ground isolation, landing frontage, capture denial, missing dragon profile, narration and checkpoint compatibility, and live HTTP dashboard command/render. Expected total: 215 passing.

---

# UI v0.3C2 — Shroud Arrows and Wraith Leap

Overlay on the accepted C1 flight patch. No new dependency or topology changes. The existing 15 CP aggregate Shroud Archer and 20 CP/35% AR Wraith companies are used; no new roster counts. Run `npm.cmd test` (224 expected), restart Node and refresh. No reset required; C1 saves remain compatible and existing units without leap/mark fields remain ordinary.

## Commands and authoritative resolution

- **Fire Shroud Arrow:** select a Shroud Archer and an identified living Coalition defender. First deploy the Archer to an exterior approach in that defender's sector. This is a persistent firing assignment that waits for coverage or ends when the target is depleted. The C2 provisional range includes that sector's outer and inner defensive positions, not tunnels/DB, not arbitrary cross-sector attacks. No automatic staging or invented firing lane. Actual coverage is rechecked after phase movement. Incomplete shooter/target CP or AR blocks the shot rather than inventing statistics.
- Direct fire uses the existing one-sided ranged ratio bands and target attrition resistance, with effective attacker CP and target mass after cohesion adjustment. A shot has no generic suppression effect and does not lower Coalition ranged CP. An exposed Shroud Archer can still receive exterior fire while shooting (incoming fire does not consume the Archer's offensive CP). Multiple directed shots at the same defender are aggregated once. A defender fighting in melee can also suffer distinct arrow attrition: both loss sources calculate from the same pre-combat snapshot, then commit together; no additional melee CP, no duplicated ordinary engagement, no suppressive penalty.
- Successful nonfatal hit (positive arrow loss and surviving after all simultaneous combat) creates a mark tied to the struck defender and surface position. Empty positions and fatal hits do not produce marks. For C2, the mark is usable in the following phase only, unless refreshed by continued fire; no same-phase leap from a newly created mark. Moving away before that phase or depletion invalidates it. Phase-start eligibility is frozen: if the marked defender moves in the leap phase, the Wraith still arrives at the marked spot, but disruption cannot follow the defender.
- **Wraith Leap:** select Wraiths and a surface position. The command may be registered before a mark exists; waits with a reason. On a valid existing mark, reserve/approach/climbing/surface Wraiths enter in a single phase without a ground route or frontage requirement, including when conventional contact slots are full. No tunnel/muster leap, no automatic capture. Multiple assigned Wraiths can use the same mark during that phase; no new leap cap imposed. Wraiths entered by leap do not consume conventional slots while staying in that position; ordinary subsequent moves use normal frontage and tunnel capacity. They join the normal physical contest and sector engagement, not a separate engagement. Ground Assault sector remains available afterward, including ordinary post-combat capture commitment.
- Existing `data/units/abilities.json` rule is authoritative: 20% CP disruption for the marked defender in the arrival exchange only. Applied after ordinary combat mode (an engaged Archer's 60% CP becomes 48% of cohesion-adjusted base); independent of the Shroud Arrow damage; no repeated stacking for multiple arrivals, other defenders unaffected. No continuing disruption once the arrival exchange ends. Wraiths continue engaging normally.
- Marks and leap footprints persist. Dashboard displays marked target IDs on position cards, marks in the leap dropdown, direct fire in phase review, and factual Shroud Arrow/Leap narrative. Old saves without optional fields are compatible.

## Live acceptance

1. Deploy one Coalition Archer to EWIP_1. Deploy HO_SHA_01 to East Wall approach. After both arrive, select Shroud Archer > Fire Shroud Arrow > the deployed Archer. Resolve a phase. Review the direct fire and mark on EWIP_1. No ground contest or suppression.
2. Select multiple Wraiths from Nexus, choose Wraith Leap > EWIP_1 (marked). Resolve one phase. Wraiths should physically appear beside the Archer, and the unified sector CP should include arrival disruption. Ownership remains Coalition until captured.
3. Verify a subsequent phase has normal Wraith combat CP, with no repeat arrival effect. Try another leap at an unmarked position or after cancelling the shot and allowing the mark to expire; the order waits. Test clicking into a full frontage if desired: leap bypasses conventional slots only.
4. Save after a mark, restart, and confirm the mark remains available for the next phase. Verify the narrative and event report.
5. Existing Coalition formation deployment, ground assault and flight orders still operate.

Validation: 215 prior tests, 9 new tests covering actual direct fire and nonfatal marks, delayed leap, one-phase CP disruption, full frontage and nonstacking, later ordinary frontage, fatal/expired/relocated marks, direct fire simultaneous with melee, illegal coverage/unit/tunnel, save and narrative, plus real HTTP dashboard with DOM stub. Total 224 expected. Native Windows/browser acceptance is still local.

Next: v0.3C3 Shroud Ballistae — instantiate equipment roster after count/granularity confirmation; suppression, screening and Black Knight access. Siege Beasts (C4) and Thurible Priests/Chevron (C5) remain explicitly scheduled and not yet instantiated.

---

# UI v0.3C2a — East/West Wall capture completion hotfix

Overlay on v0.3C2. A live test showed the Host could capture six out of eight East Wall positions, but assault orders stopped with two inner positions still Coalition-owned. This was an existing local-graph gap, not a Shroud Mark or Wraith Leap failure: fortress data defined five inner positions and scenario routes listed muster access to all five, while the shared local graph connected only the first three.

The graph now reads configured inner/single-to-muster connections from `routes.localAccess`, including East/West inner positions 4 and 5; legacy fortress-only callers derive the equivalent links from muster and defensive-line metadata. The nine direct outer-to-inner links (outer 1–3 to inner 1–3) are unchanged. No direct outer-to-inner 4/5 connection is invented. Movement, formation allocation, and macro departure entrance validation use the shared graph and passed scenario route data.

East/West persistent Assault now prioritizes uncaptured positions rather than repeatedly filling already-held frontage. Units can reach inner 4/5 via the existing local path through muster without committing a separate phase to occupy muster. Effective defenders in any intermediate compartment still deny passage; if the muster is the obstacle, the planner can engage it physically, and a defender at or below the existing 25% threshold does not deny transit. Capture remains a separate commitment after physical entry; frontage, ownership and cohesion thresholds are unchanged. With all defensive positions taken, units stop seeking additional defensive ground. The planner can also work back toward uncaptured outer positions from a legal interior path. Gatehouse/Residential outer-to-inner access remains deferred.

No configuration/roster fingerprint changes; restart and continue the current saved siege. Active assault assignments remain valid, so no reissue is normally required. If a desired Wraith is on another order, reassign Assault / East Wall as usual. User-reported exact live save was not supplied; the 2/8 state was reproduced in automated tests with the same scenario data.

Acceptance: `npm.cmd test` (231 passing expected). Restart Node and refresh. Check existing East Wall assault, advance phases, observe movement to EWIP_4/5 and subsequent capture. A reconstructed test with one Wraith in EWIP_1 progresses 2/8 → 2/8 (move) → 1/8 (capture) → 1/8 (move) → 0/8 (capture); batch may complete sooner. Test the mirror West Wall, existing Coalition orders and defended muster. No reset needed.

Validation: 224 prior tests (one renamed/extended to assert all five configured muster links and no new direct outer links) plus 7 regressions for the exact stalled state, West Wall batch, effective/broken muster defense, complete eight-position assault from Nexus, existing mid-assault checkpoint recovery, and omitted-edge authority. This supersedes previous development notes marking inner positions 4/5 as unmapped for local movement, while retaining the direct outer-entry restriction.

## v0.3C2b — Contested muster and formation staging hotfix

Cumulative with v0.3C2a (wall completion); may be applied over C2 or C2a.

- Exact orders and line formations can deploy from Deep Barracks to an enemy-occupied muster. If enemies appear or leave during tunnel transit, contact is determined at arrival rather than by the stale departure assault flag. The arriving force participates in ordinary local combat that phase; control does not change by arrival alone.
- Capacity is still two regular companies per faction at a muster. Newly arrived companies cannot progress through a muster into a local position while effective enemies remain there (>25% cohesion). Surface macro arrival rules remain unchanged.
- Formation line reservations remain restricted to eligible Coalition-controlled defensive positions. When the entire line is lost, a batch with no reservations may still send up to two companies to fight at an occupied muster; additional companies wait. No automatic counterattack/reclaim of the fallen defensive line is introduced. Ordinary overflow retains its previous staging reserve.
- A company withdrawing toward Deep Barracks through a defended local muster can first assault that entrance. Explicit retreat from the muster down its tunnel remains possible.
- Checkpoints remain compatible; no configuration or save schema change.

Acceptance: select three Coalition formations in Deep Barracks, Reinforce / Fill defensive line / an East Wall inner anchor, with all East inner positions Host-held and Wraiths in EWMP. Advance to departure then arrival. The first two enter and fight at EWMP; the third waits. Inspect phase combat for the muster engagement. No Host-held defensive slot is silently reclaimed. Repeat with Exact position and with Wraiths arriving after the tunnel deployment is already underway.

## v0.3C2c — Embedded specialist frontage

Cumulative with C2a wall completion and C2b muster contact. Wraiths and Shroud Archers join the existing single-entity archetypes as frontage-exempt specialists. "Single entity" is a formation/occupancy abstraction, not a change in creature count, CP, AR or roster size.

- Conventional Host frontage remains three regular formations per defensive position, two per muster, and the configured approach/passage capacity wherever present. Specialists can coexist with those formations without consuming their slots, including after a Wraith leaves its original leap position. This supersedes C2's leap-footprint-only exemption and C2b's all-Host muster count. Existing Black Knight and other single-entity archetypes also use the same capacity rule.
- Route validity, physical contact, defender denial, faction-specific staging, and the existing Nexus dispatch budget remain separate and unchanged. No automatic Shroud Archer assault order is introduced. Shroud Arrow still requires the current exterior coverage and a valid target. Wraith leap still requires a valid mark and does not leap into tunnels/musters.
- Autonomous assault load balancing considers all living Host units when selecting a destination, independently of conventional capacity, to avoid specialist dogpiles on a single unclaimed position. Specialists participate only through existing combat eligibility and take independent attrition, never donating or receiving Swarmer replacement cohesion.
- Wraith leap disruption remains 20% of the marked defender's CP for the arrival exchange only; multiple leapers do not stack the debuff. Example at full cohesion: 45 Swarmer + 50 Black Knight + 20 Wraith = 115 CP against 150 Men-at-Arms x 0.8 = 120 CP. No automatic bonus is granted simply for sharing a node.
- Checkpoints from the previous rule set are accepted via an exact two-tag fingerprint migration; location, cohesion and standing orders remain unchanged. The next save adopts the current fingerprint. No independent specialist stacking cap is introduced.

## v0.3C3 — Shroud Ballista batteries and Black Knight vault

Four batteries of five engines (HO_BAL_01–04) are available at Nexus. They are equipment, not ordinary melee or exterior target mass: no automatic CP, attrition or numeric AR has been invented. Their condition is manually set to 0–100 via **GM: Set battery condition**. Zero disables the battery; a positive condition permits a barrage. Condition edits are immediate, checkpointed GM corrections; they do not advance the siege phase. Previously fired bolts remain usable for their one-phase window even if their battery is subsequently disabled.

- Deploy to approach, then issue **Barrage position** against an outer position in that sector. A persistent barrage reduces eligible Coalition Archer ranged CP to 80% in that sector during the firing phase. Multiple batteries/positions do not stack; Archer melee, melee formations and Host CP are unaffected. Existing eligible inner support uses its ordinary 80% factor multiplied by the 80% barrage factor (64% at full cohesion). Legacy explicit suppression fixtures retain their original 50% modifier; no automatic direct damage is added.
- A barrage leaves a bolt anchor on precisely the targeted outer position, available during the next phase. Select a Black Knight staged in that sector's approach/climb and **Vault battlements** at the anchored outer position. It advances directly to contact, skipping remaining climb steps, and fills no conventional frontage. It cannot vault from Nexus or another sector, use a fresh same-phase barrage, leap into inner/muster spaces, or automatically capture. A persistent barrage refreshes the anchor each firing phase. This is an explicit command, not a silent change to ordinary assault.
- Event feed and narration describe actual barrage/vault events; anchors appear in the target selector and position facts. No gate structural damage, general Shroud Mantle or siege beast/Thurible effects are introduced.
- Previous supported checkpoints migrate by exact legacy fingerprint and roster verification, appending four full-condition batteries at Nexus once; old battlefield locations, orders and historical reports are retained.

Acceptance: stage one battery and Black Knight at East Wall, issue barrage EWOP_1 and vault EWOP_1. First firing phase must create anchor; next phase Knight vaults and joins any actual defenders. Archer exterior CP is reduced 20% while barrage active, battery remains at its condition. Disable via GM condition 0; new barrages stop. Existing bolts expire normally. Repeat with multiple batteries and confirm suppression does not stack.

Next priority requested by GM: **Heroic intervention** — select a Host formation and temporarily suspend its CP contribution while heroes engage it; queue manually adjudicated cohesion changes from player rolls for the next siege phase. Establish precise application order and interaction with movement, attrition, replacements, and capture separately from equipment condition. Then resume Siege Beast / Thurible Priest specialist work.

## v0.3C4 — Heroic intervention

Select one living Host combat unit and click **Heroic intervention** (also available in its command menu). For single-entity specialists, toggle full suspension; for mass formations such as Swarmers and Harpies, enter a GM-adjudicated CP reduction of 0–99%. No default reduction or player-roll conversion is imposed. Ballista equipment continues to use its separate GM condition control.

- Full suspension is persistent until released. The unit retains its physical location, standing orders, occupied frontage and existing cohesion-based denial. It contributes zero automated CP, takes no ordinary automated attrition, cannot advance, capture, execute abilities or participate in Swarmer replacement chains while suspended. It resumes its existing orders when released. This does not itself capture or clear a position.
- Partial CP reduction persists until explicitly reset to 0. It affects offensive CP, not physical target mass, movement, ordinary attrition or position control. Example: a 45 CP Swarmer at 80% cohesion with a 30% heroic reduction contributes 25.2 CP but retains 36 CP of ordinary target mass.
- Enter the projected absolute cohesion percentage after adjudicating a player action. This is queued, editable, and applied once at the beginning of the next siege phase before route planning and combat. To cancel a pending adjustment, set the projected value back to the current cohesion. Normal attrition can still follow, if eligible. Zero cohesion removes the unit from combat; the intervention does not replace standing orders.
- Suspension, reduction and pending cohesion are checkpointed, shown on unit cards, and included in mechanical phase events. No automatic player DC, damage conversion, bonus holding CP or narrative passage is introduced in this increment.

Acceptance: select a Black Knight and suspend it; verify the card is marked HERO-ENGAGED and its existing order remains. Advance and inspect combat, then release and advance. Select a Swarmer or Harpy; verify the percentage control replaces the suspension control. Enter 30% and queue a lower projected cohesion; verify the card displays both separately, then advance, inspect effective CP and ordinary attrition, and verify the pending value clears. Save/load before advancing and confirm the pending value and ongoing status are retained. Confirm the UI cannot fully suspend a mass formation or use Heroic intervention on a Ballista.

Next: Siege Beast and Thurible Priest mechanics, followed by coordinated scenario testing and further player-action conveniences.

## v0.3C5 — Siege Beasts and the Gatehouse clock

Two confirmed Siege Beasts (HO_SBE_01–02), CP 35 / AR 35%, are now staged at the Nexus. **Batter gate** is a persistent order: it stages the beast, then attacks on subsequent phases. **Stage at gate** places grounded Host combat units (including Black Knights and the current Chevron Commander) at the same approach without obliging them to climb or attack. The shared three-unit Nexus dispatch budget still applies.

- Structural integrity is separate from position ownership, cohesion, and the sector condition. One active beast occupies the demolition slot, and inflicts a fixed 8 integrity points per eligible phase, regardless of its surviving positive cohesion. The gate takes 13 uninterrupted attack phases from 100 to 0. No automatic damage to ordinary units or other structures.
- Hero suspension retains the assigned demolition slot and prevents structural damage. A second beast cannot bypass it. Releasing the first resumes its order. Cancellation, new commands away from demolition, or depletion release the slot. Ordinary ranged attrition still applies to an unsuspended exposed beast. Damage and normal combat use the same pre-combat snapshot, so a beast destroyed by ordinary archery during an eligible attack phase still lands that phase's blow.
- The provisional topology maps GHOP_2_APP (gate approach) to GHIP_2 (inner position) with a breach-only edge. Existing wall climb routes are unchanged. When the gate breaches, Host assault orders can cross this new route beginning the following phase; entering a staffed defense produces normal melee, not capture. Further access uses the existing mapped local and macro networks. The full Gatehouse wall-to-inner topology remains a separate QC item.
- Gate percentage and condition appear in the sector overview and Gatehouse detail. Actual gate damage and breach events are included in the mechanical log and narrative briefing. Checkpoints persist gate integrity and the active slot; exact legacy saves append two reserve beasts once and start the gate intact.

Acceptance: select both beasts, Batter gate. First phase stages; second phase reduces integrity to 92. Suspend the active beast, advance, and confirm the second does not replace it. Release and verify 84. Stage an escort at the gate and Hold. After the gate reaches zero, issue Assault Gatehouse to the escort, which may enter GHIP_2 on the next phase without automatically claiming it. Confirm checkpoint reload. Commander label/abilities and additional Gatehouse local connections remain for subsequent QC.

## v0.3C6 — Thurible support and Black Chevron

Four provisional ordinary Thurible Priests (HO_THP_01–04; 20 CP, 40% AR) are instantiated at Nexus. The existing unique HO_CHV_01 (100 CP, 50% AR, provisional stats) is labeled **Thurible Commander** in the dashboard without renaming its saved identifier or archetype. Priest quantity and whether the Commander shares the ordinary blessing are pending GM confirmation. For this patch the Commander has separate Chevron capabilities, and ordinary priests supply the aura.

- A living, unsuspended Priest physically located in a macro sector supplies a passive +10% offensive Host CP blessing to that sector (including its own CP if engaged). Approach, climb, ground, and muster locations count by sector; Nexus and in-transit units do not. Multiple priests do not stack. Ordinary movement, contact, attrition and target mass are unchanged; the multiplier applies to existing melee and Shroud Arrow CP, not structural gate damage. Sources are resolved from the post-movement/pre-combat snapshot.
- Priest orders include ordinary assault, deploy, gate staging, hold, return, and single-entity heroic intervention. The sector overview/detail and actual phase briefings indicate blessing sources and combat contributions. No generic Shroud propagation, light cancellation or Dawnstone profanation is introduced yet.
- Black Chevron: all five living, unsuspended Black Knights and the unique Commander must participate together in the same actual defensive position. Their local effective CP must be at least three times the opposing participating defenders physically at that position. On success only that position gains +3 Threat (cap 4). This is a local check on the same combat exchange; it adds no duplicate CP/attrition. Threat is displayed as a GM alert, including at 4. Automatic threat-based ownership loss or retreat is not enabled because those transitions need reconciliation with the current position-authority rules. Ordinary cohesion-based denial and capture remain authoritative.
- The gate breach edge is also excluded from Swarmer replacement chain calculations until legally open. Legacy checkpoints migrate only exact known configuration variants, preserving existing units, gate state, orders and event history while adding any missing newly instantiated reserve units.

Acceptance: stage a Priest and a Swarmer in the same sector, engage a defender with the Swarmer, verify base 45 CP becomes 49.5 at full cohesion. Stage another Priest, confirm no stacking. Suspend both priests and confirm the blessing disappears. Assemble five Knights and the Commander at the same defended position, inspect the +3 threat event only if local CP ratio is >=3; suspend one Knight to prevent the special. Checkpoint/reload.

## v0.3C7 — Dawnstone strategic objective

The Dawnstone has its own objective panel in the Dawnstone sector and a result indicator in the sector overview. State persists in checkpoints; existing saves initialize a pristine objective. It never derives objective victory from sector condition or mere capture of defensive spaces.

- **Profane ward:** ordinary Thurible Priests or the unique Commander can profane one local ward in a phase from its secured Host-owned DSP_1–5 position. This records local compromise only, not automatic tower corruption, CP alteration, or a network-failure trigger. Five ward markers correspond provisionally to the five existing defensive nodes, not a new physical map.
- **Corrupt Dawnstone:** only HO_CHV_01 can channel from a secured, physically uncontested Host-held Dawnstone position. Issue Assault Dawnstone, allow legal travel and capture, then select the exact current position for the special order. Two successful work phases complete corruption and resolve Host victory. Hero suspension pauses the ritual; losing secure access, death, leaving or replacing its order resets unfinished progress at the next resolution. No teleport, bonus CP, or simultaneous movement/corruption.
- **Damage Dawnstone base:** Siege Beast uses one phase at a secured Dawnstone defensive position, recording base damage. As requested earlier, no separate structural HP track is invented. Three consecutive eligible demolition phases by the same beast disable the base and resolve Host victory. Hero suspension, skipped work, loss of access, reassignment, or departure resets unfinished demolition progress. Previously recorded base damage remains as a narrative fact, not a separate HP track. GM may still explicitly adjudicate an exceptional disabling outcome.
- **Declare first light** is an explicit GM action by default. It immediately awakens the Golden Barrier and records Coalition victory if the objective has not already failed, without spending another movement/combat phase. No automatic casualties are invented on activation. GM can also declare the base disabled or network disrupted; these immediately resolve Host victory. Those GM actions have a confirmation dialog and persistent objective history; phase-driven outcomes also appear in the phase log and narrative briefing. Immediate manual outcomes have read-aloud in the objective panel, not a fabricated extra phase.
- Restoring a prior checkpoint or starting anew is the undo path after terminal outcome; further automated phase resolution is blocked. A network of local wards is not automatically inferred to be the entire Dawnstone network. Sunrise timing, ritual duration and damage-to-disable calibration are in data/rules/dawnstone.json, confirmed by the GM. Consecrated light numerical interactions are the next milestone.

Acceptance: move a Commander into a secured DSP position and set Corrupt Dawnstone; check progress 1/2. Suspend it through a phase and verify unchanged progress. Release and advance one eligible phase; verify Host victory. Fresh siege: use the Dawnstone panel to declare first light and verify Coalition victory without phase advancement. A Priest can profane but not corrupt; beast damage never alters gate integrity. Checkpoint/load preserves pending and final objective state.

## v0.3C7a — Confirmed objective timings

Manual first light; corruption two phases with suspension pausing; demolition three uninterrupted phases with interruption resetting the counter. Objective panel now shows both progress tracks. Existing C7 saves retain their objective history; revised thresholds apply at the next eligible action.

### v0.3C8 — Brazier Keepers and consecrated light

- Deploy a Brazier Keeper using the normal exact Reinforce command. Living,
  lit teams illuminate their occupied defensive position and its immediately
  preceding/following positions on the same sector/line. They do not illuminate
  transit, the reserve, or the opposite wall line. Coverage follows the team;
  depletion removes it. The same position can have multiple sources but only
  one light penalty.
- The **Light** button on each defensive position allows GM relighting or
  extinguishing a present living Keeper, or setting/clearing a separate
  qualifying magical (e.g. Daylight) source for 1–100 upcoming siege phases.
  Extinguishing a team's brazier follows that team until explicitly relit.
- Existing light CP penalties: Swarmers and Harpies −10%, Black Knights −15%,
  Wraiths −30%, Shroud Archers −20%. Only offensive contribution is reduced;
  no reduction in exposed mass, structural damage, or unrelated units.
  Light and the existing Thurible blessing combine multiplicatively, with
  neither effect stacking with itself. Ballista smoke suppression remains
  separate.
- Shroud arrows still inflict ordinary ranged attrition with the light penalty
  at their target, but cannot create a mark in light. Existing covered marks
  are unusable, and a Keeper arriving in the same movement phase blocks a
  leap into its new coverage. No new light-derived auto-capture or damage.
- Keeper teams retain 10 CP only on direct contact. 10% AR is a provisional
  calibration to allow ordinary attrition and avoid the earlier null AR.
  Broken-but-living teams still provide light until extinguished or depleted.
- Checkpoints preserve temporary lights and extinguished team flags; the
  prior exact scenario fingerprint is accepted. The sector overview reports
  light separately from territorial ownership; manual edits are immediately
  visible in the raw log, normal changes appear in the phase briefing.

### v0.3C8a — Physical roster alignment

The Coalition starts with six Men-at-Arms, six Spearmen, nine Archers and ten
Brazier Keepers. Existing five-Spearman saves gain exactly one full-cohesion
reserve formation (CO_SPR_06) in Deep Barracks, with all earlier state retained.
