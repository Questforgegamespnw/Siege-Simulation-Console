# Hold Until Dawn — UI v0.2A

Read-only engine integration. Run `npm.cmd start` from repository root on Windows (or `npm start` on other platforms) and visit http://127.0.0.1:3000. Node 20+; no additional packages. Stop with Ctrl+C. `PORT` may override the default port. Direct file opening is no longer supported. The server listens only on loopback.

## Authority
The server loads the existing scenario JSON and calls `createInitialState`. The adapter exposes the actual roster, position state from `positionState`, and East/West condition from `getEastWestSectorCondition`. Base CP is archetype CP, not engaged or effective CP; missing stats remain unspecified. The initial scenario has 124 Host formations and 30 Coalition formations, all at their respective reserve nodes. All 34 defensive positions are Coalition-controlled and empty. No phase is resolved and no combat power totals or narrative events are invented. Other condition mappings remain unrated. The UI fetches topology instead of loading the old static topology.js (which may remain in the repository unused).

## API
- GET / serves the existing dashboard layout.
- GET /api/state returns a read-only state projection.
- GET /api/topology returns fortress, Host and macro topology.
- All non-GET methods are rejected with HTTP 405. Only listed static assets are served.

Selection, expandable groups, sector inspection and route inspection work. The order button and right-click explain the pending integration; no fake orders are registered. Review shows current phase only; save is disabled; no previous phase briefing exists yet. Refresh refetches the starting state. Live order registration (0.2B), phase resolution (0.2C), event processing, narrative and save/load remain deferred. This milestone is not a general projection of all future movement/transit and override states; these need integration as their corresponding features are enabled.

## Installation
Overlay the supplied patch ZIP at the repository root, preserving existing engine files and data. It contains only the server, adapter, new tests, updated package.json, and revised UI files. Review package.json if you have changed it locally; the only intended change is adding the `start` script. Run `npm.cmd test` before launch. No changes to core simulation files, scenario JSON or existing tests.

## Validation
On the uploaded v0.8.1 repository plus accepted UI v0.1 shell: 152 baseline tests and 3 new tests passed (155 total). Browser interaction smoke checks used real adapter output injected as fetch responses because the sandbox blocked browser navigation; actual HTTP endpoints were independently tested with Node fetch. Verify full browser-to-localhost workflow on your desktop before committing.
