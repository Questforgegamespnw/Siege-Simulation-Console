# Hold Until Dawn — UI shell v0.1

Open `index.html` directly in a desktop browser after extracting the entire folder. No npm install or server is needed. For repository placement, copy the folder into `ui/` (or `prototypes/ui-v0.1/`). No engine files are modified.

## Try it
- Click a sector header, then expand position groups. Click a company; Ctrl-click adds/removes, Shift-click selects a range within the visible group. Right-click opens the order dialog; the Issue order button is an alternative. Mixed-faction selection is prevented.
- Preview and register an illustrative command. Existing assignments for affected companies are replaced in the demo; physical positions do not change. Rotate requires a selected company and partner, but legality is not evaluated.
- Inspect, replace, or cancel persistent orders. Assigned reserves remain physically at their reserve location, but their availability is distinguished.
- Check off narration, toggle mechanical context, open the expanded briefing, inspect routes, or filter the separate technical log dialog.
- Review phase displays a fixed sample report, not a simulation. Save UI stores demo orders and acknowledgments locally where browser storage is available; Reset demo restores the fixture.

## Boundaries
This is a standalone design prototype, not engine integration. Topology is copied from the uploaded v0.8.1 repository's fortress, host-topology and macro-topology JSON. Company identifiers, deployments, cohesion, event log, CP, narrative and orders are illustrative fixtures. Roster counts for the displayed unit types follow planned counts in the repository; not all special enemy types are represented. Non-wall condition scores are deliberately unrated because their engine mappings are TBD. Route display is topology only; no legality, CP, attrition, movement, state advancement, player intelligence, or real save/load is implemented. The phase 08 narrative and review report are fixed sample content. No dependencies or network calls.
