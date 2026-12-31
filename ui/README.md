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
