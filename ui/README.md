# Hold Until Dawn — UI v0.2B: Command Authority

## Install and run
Overlay the v0.2B patch ZIP at the repository root, on top of accepted v0.2A. Stop the previous server first. No dependencies, package.json changes, core engine changes or scenario data changes are required. Run `npm.cmd test`, then `npm.cmd start` (or `npm test`, `npm start` outside Windows). Open http://127.0.0.1:3000. Node 20+; `PORT` may override the default. The server listens on loopback. Directly opening index.html is not supported.

## Scope and authority
The server initializes the real scenario; the existing state adapter provides the actual roster, position state and East/West sector conditions. Base CP is not effective CP. The 154 initial formations (124 Host and 30 Coalition) remain in reserves until phase resolution is implemented. The new command adapter delegates command registration and cancellation to `issueStandingOrder` and `cancelStandingOrder` in the existing persistent-order system. No frontend movement, combat, control or attrition rules have been added.

### Supported commands
- Both factions: Hold current positions.
- Host Swarmers only: Assault East Wall (the existing assault executor is specific to that sector and unit type).
- Coalition: Reinforce or Withdraw to an actual fortress position (including muster or barracks). A listed destination is not guaranteed reachable; the engine evaluates route legality during phase planning.
- Coalition: Rotate exactly two selected companies. This UI registers one explicit exchange pair; the engine can represent more than one pair, but that workflow is deferred.
- New single-company and batch standing orders use the engine's latest-explicit-command precedence. A one-company instruction is represented as a one-company standing order, not a raw low-level company override. Unselected members retain their previous assignments.
- Inspect an assignment and select its companies to replace it, or cancel the entire assignment. To remove an individual from a batch while retaining a command, issue a replacement to that company.

## Operator workflow
1. Expand a reserve group, select one company, Shift-click a contiguous range or Ctrl-click individual companies. Selection is faction-specific.
2. Right-click a selected company or click Issue order. Choose the order type; supply a destination where required. The menu lists supported commands only.
3. Register order. The server validates the instruction and returns a fresh authoritative projection. The matching reserve/company card and persistent-order list update. Active assignments have not yet been executed.
4. Click an existing order to inspect, replace or cancel it. Cancel applies to the entire assignment.
5. Use Refresh state to reload the server's in-memory state; assignments remain while that server process runs. Restarting the server resets to the initial scenario. No save/load yet.
6. Review state shows the number of active assignments. Phase stays at 00. No actual movement, combat, narrative or phase resolution is enabled.

## Local API
- `GET /`: dashboard (allowlisted static assets only).
- `GET /api/state`: authoritative projected state and standing orders.
- `GET /api/topology`: existing fortress, Host and macro topology.
- `POST /api/orders`: JSON command, returning updated state projection on success. Example issue body: `{ "action":"issue", "faction":"host", "unitIds":["actual-unit-id"], "verb":"assault-east-wall", "targetId":"east-wall" }`. Cancel body: `{ "action":"cancel", "id":"actual-assignment-id" }`. IDs for assignments are generated server-side. Invalid structural commands return 400 without mutating state. Requests require JSON; cross-origin requests are rejected when Origin is supplied. Request body limited to 64 KiB.
- `POST /api/phase/resolve`: rejected with 405. Other unsupported mutation requests are also rejected.

The order endpoint validates command structure and engine-supported combinations. It does not promise that a registered order can be executed on a future phase; blocked routes, capacity, pairing legality and combat are evaluated by the engine during phase planning. The current UI is still not a general projection of all future transit or low-level override states. This milestone is single-GM, local, in-memory; multi-client synchronization and durable persistence are deferred.

## Validation
Reconstructed from the uploaded v0.8.1 repository, UI v0.1 package and the accepted v0.2A patch. The original 155-test baseline passed before changes; all 160 tests passed after changes (5 additional command tests, and the old HTTP read-only test adjusted for the newly enabled endpoint). Tests cover batch Host assault, Coalition reinforcement, individual replacement, subsequent batch replacement, cancellation, explicit rotation pair, malformed/unsupported commands, cross-origin rejection, authoritative HTTP readback and unchanged physical state/phase.

Browser smoke checks passed for Shift/Ctrl selection, right-click, assault registration, reinforcement registration, individual replacement, cancellation and server readback, with no page errors. The environment blocks browser navigation to localhost, so the real HTML/CSS/JS was injected in Chromium and its fetch calls relayed to the actual running HTTP server. Native browser-to-localhost navigation and refresh should be verified on the desktop. No phase resolution or special-unit mechanics were tested through the UI.

## Next milestone
v0.2C: connect Resolve Phase to `resolveOrderedSiegePhase`, project actual occupancy/transit and effective results, retain active assignments and display fulfilled/blocked instructions without reissuing commands. Event processing, narration and save/load follow in later milestones.
