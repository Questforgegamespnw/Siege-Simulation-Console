window.TOPOLOGY = {
  "fortress": {
    "scenario": "hold-until-dawn",
    "sectors": [
      {
        "id": "east-wall",
        "label": "East Wall",
        "positionIds": [
          "EWOP_1",
          "EWOP_2",
          "EWOP_3",
          "EWIP_1",
          "EWIP_2",
          "EWIP_3",
          "EWIP_4",
          "EWIP_5"
        ],
        "musterPointId": "EWMP",
        "conditionMapping": "eastWest"
      },
      {
        "id": "west-wall",
        "label": "West Wall",
        "positionIds": [
          "WWOP_1",
          "WWOP_2",
          "WWOP_3",
          "WWIP_1",
          "WWIP_2",
          "WWIP_3",
          "WWIP_4",
          "WWIP_5"
        ],
        "musterPointId": "WWMP",
        "conditionMapping": "eastWest"
      },
      {
        "id": "gatehouse",
        "label": "Gatehouse",
        "positionIds": [
          "GHOP_1",
          "GHOP_2",
          "GHOP_3",
          "GHOP_4",
          "GHIP_1",
          "GHIP_2",
          "GHIP_3",
          "GHIP_4"
        ],
        "musterPointId": "GHMP",
        "conditionMapping": null
      },
      {
        "id": "residential",
        "label": "Residential",
        "positionIds": [
          "RDOP_1",
          "RDOP_2",
          "RDIP_1",
          "RDIP_2",
          "RDIP_3"
        ],
        "musterPointId": "RDMP",
        "conditionMapping": null
      },
      {
        "id": "dawnstone",
        "label": "Dawnstone",
        "positionIds": [
          "DSP_1",
          "DSP_2",
          "DSP_3",
          "DSP_4",
          "DSP_5"
        ],
        "musterPointId": "DSMP",
        "conditionMapping": null
      }
    ],
    "positions": [
      {
        "id": "EWOP_1",
        "sectorId": "east-wall",
        "zone": "outer",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "East Wall Outer Position 1"
      },
      {
        "id": "EWOP_2",
        "sectorId": "east-wall",
        "zone": "outer",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "East Wall Outer Position 2"
      },
      {
        "id": "EWOP_3",
        "sectorId": "east-wall",
        "zone": "outer",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "East Wall Outer Position 3"
      },
      {
        "id": "EWIP_1",
        "sectorId": "east-wall",
        "zone": "inner",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "East Wall Inner Position 1"
      },
      {
        "id": "EWIP_2",
        "sectorId": "east-wall",
        "zone": "inner",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "East Wall Inner Position 2"
      },
      {
        "id": "EWIP_3",
        "sectorId": "east-wall",
        "zone": "inner",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "East Wall Inner Position 3"
      },
      {
        "id": "EWIP_4",
        "sectorId": "east-wall",
        "zone": "inner",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "East Wall Inner Position 4"
      },
      {
        "id": "EWIP_5",
        "sectorId": "east-wall",
        "zone": "inner",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "East Wall Inner Position 5"
      },
      {
        "id": "EWMP",
        "sectorId": "east-wall",
        "zone": "muster",
        "capacity": 2,
        "countsForSectorCondition": false,
        "label": "East Wall Muster Point"
      },
      {
        "id": "WWOP_1",
        "sectorId": "west-wall",
        "zone": "outer",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "West Wall Outer Position 1"
      },
      {
        "id": "WWOP_2",
        "sectorId": "west-wall",
        "zone": "outer",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "West Wall Outer Position 2"
      },
      {
        "id": "WWOP_3",
        "sectorId": "west-wall",
        "zone": "outer",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "West Wall Outer Position 3"
      },
      {
        "id": "WWIP_1",
        "sectorId": "west-wall",
        "zone": "inner",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "West Wall Inner Position 1"
      },
      {
        "id": "WWIP_2",
        "sectorId": "west-wall",
        "zone": "inner",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "West Wall Inner Position 2"
      },
      {
        "id": "WWIP_3",
        "sectorId": "west-wall",
        "zone": "inner",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "West Wall Inner Position 3"
      },
      {
        "id": "WWIP_4",
        "sectorId": "west-wall",
        "zone": "inner",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "West Wall Inner Position 4"
      },
      {
        "id": "WWIP_5",
        "sectorId": "west-wall",
        "zone": "inner",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "West Wall Inner Position 5"
      },
      {
        "id": "WWMP",
        "sectorId": "west-wall",
        "zone": "muster",
        "capacity": 2,
        "countsForSectorCondition": false,
        "label": "West Wall Muster Point"
      },
      {
        "id": "GHOP_1",
        "sectorId": "gatehouse",
        "zone": "outer",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "Gatehouse Outer Position 1"
      },
      {
        "id": "GHOP_2",
        "sectorId": "gatehouse",
        "zone": "outer",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "Gatehouse Outer Position 2"
      },
      {
        "id": "GHOP_3",
        "sectorId": "gatehouse",
        "zone": "outer",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "Gatehouse Outer Position 3"
      },
      {
        "id": "GHOP_4",
        "sectorId": "gatehouse",
        "zone": "outer",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "Gatehouse Outer Position 4"
      },
      {
        "id": "GHIP_1",
        "sectorId": "gatehouse",
        "zone": "inner",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "Gatehouse Inner Position 1"
      },
      {
        "id": "GHIP_2",
        "sectorId": "gatehouse",
        "zone": "inner",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "Gatehouse Inner Position 2"
      },
      {
        "id": "GHIP_3",
        "sectorId": "gatehouse",
        "zone": "inner",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "Gatehouse Inner Position 3"
      },
      {
        "id": "GHIP_4",
        "sectorId": "gatehouse",
        "zone": "inner",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "Gatehouse Inner Position 4"
      },
      {
        "id": "GHMP",
        "sectorId": "gatehouse",
        "zone": "muster",
        "capacity": 2,
        "countsForSectorCondition": false,
        "label": "Gatehouse Muster Point"
      },
      {
        "id": "RDOP_1",
        "sectorId": "residential",
        "zone": "outer",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "Residential Outer Position 1"
      },
      {
        "id": "RDOP_2",
        "sectorId": "residential",
        "zone": "outer",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "Residential Outer Position 2"
      },
      {
        "id": "RDIP_1",
        "sectorId": "residential",
        "zone": "inner",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "Residential Inner Position 1"
      },
      {
        "id": "RDIP_2",
        "sectorId": "residential",
        "zone": "inner",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "Residential Inner Position 2"
      },
      {
        "id": "RDIP_3",
        "sectorId": "residential",
        "zone": "inner",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "Residential Inner Position 3"
      },
      {
        "id": "RDMP",
        "sectorId": "residential",
        "zone": "muster",
        "capacity": 2,
        "countsForSectorCondition": false,
        "label": "Residential Muster Point"
      },
      {
        "id": "DSP_1",
        "sectorId": "dawnstone",
        "zone": "single",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "Dawnstone Single Position 1"
      },
      {
        "id": "DSP_2",
        "sectorId": "dawnstone",
        "zone": "single",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "Dawnstone Single Position 2"
      },
      {
        "id": "DSP_3",
        "sectorId": "dawnstone",
        "zone": "single",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "Dawnstone Single Position 3"
      },
      {
        "id": "DSP_4",
        "sectorId": "dawnstone",
        "zone": "single",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "Dawnstone Single Position 4"
      },
      {
        "id": "DSP_5",
        "sectorId": "dawnstone",
        "zone": "single",
        "capacity": 1,
        "countsForSectorCondition": true,
        "label": "Dawnstone Single Position 5"
      },
      {
        "id": "DSMP",
        "sectorId": "dawnstone",
        "zone": "muster",
        "capacity": 2,
        "countsForSectorCondition": false,
        "label": "Dawnstone Muster Point"
      },
      {
        "id": "DB",
        "sectorId": "deep-barracks",
        "zone": "reserve",
        "capacity": 50,
        "countsForSectorCondition": false,
        "label": "Deep Barracks"
      },
      {
        "id": "HN",
        "sectorId": "host-nexus",
        "zone": "host-reserve",
        "capacity": null,
        "countsForSectorCondition": false,
        "label": "Host Nexus",
        "faction": "host"
      }
    ],
    "notes": [
      "Position definitions are immutable; controller, occupants, cohesion, threat and route compromise are runtime state.",
      "Dawnstone has a single defensive line; its five positions use DSP_1..DSP_5.",
      "Sector Condition thresholds outside East and West Walls are not yet calibrated.",
      "Host Nexus HN is a reserve, not a defensive position; capacity is unbounded for the finite Host roster."
    ]
  },
  "host": {
    "scenario": "hold-until-dawn",
    "nexusId": "HN",
    "nodes": [
      {
        "id": "HN",
        "kind": "host-reserve",
        "sectorId": null,
        "capacity": null
      },
      {
        "id": "EWOP_1_APP",
        "kind": "approach",
        "sectorId": "east-wall",
        "capacity": null
      },
      {
        "id": "EWOP_1_CLM",
        "kind": "climbing",
        "sectorId": "east-wall",
        "capacity": null
      },
      {
        "id": "EWOP_2_APP",
        "kind": "approach",
        "sectorId": "east-wall",
        "capacity": null
      },
      {
        "id": "EWOP_2_CLM",
        "kind": "climbing",
        "sectorId": "east-wall",
        "capacity": null
      },
      {
        "id": "EWOP_3_APP",
        "kind": "approach",
        "sectorId": "east-wall",
        "capacity": null
      },
      {
        "id": "EWOP_3_CLM",
        "kind": "climbing",
        "sectorId": "east-wall",
        "capacity": null
      },
      {
        "id": "WWOP_1_APP",
        "kind": "approach",
        "sectorId": "west-wall",
        "capacity": null
      },
      {
        "id": "WWOP_1_CLM",
        "kind": "climbing",
        "sectorId": "west-wall",
        "capacity": null
      },
      {
        "id": "WWOP_2_APP",
        "kind": "approach",
        "sectorId": "west-wall",
        "capacity": null
      },
      {
        "id": "WWOP_2_CLM",
        "kind": "climbing",
        "sectorId": "west-wall",
        "capacity": null
      },
      {
        "id": "WWOP_3_APP",
        "kind": "approach",
        "sectorId": "west-wall",
        "capacity": null
      },
      {
        "id": "WWOP_3_CLM",
        "kind": "climbing",
        "sectorId": "west-wall",
        "capacity": null
      },
      {
        "id": "GHOP_1_APP",
        "kind": "approach",
        "sectorId": "gatehouse",
        "capacity": null
      },
      {
        "id": "GHOP_1_CLM",
        "kind": "climbing",
        "sectorId": "gatehouse",
        "capacity": null
      },
      {
        "id": "GHOP_2_APP",
        "kind": "approach",
        "sectorId": "gatehouse",
        "capacity": null
      },
      {
        "id": "GHOP_2_CLM",
        "kind": "climbing",
        "sectorId": "gatehouse",
        "capacity": null
      },
      {
        "id": "GHOP_3_APP",
        "kind": "approach",
        "sectorId": "gatehouse",
        "capacity": null
      },
      {
        "id": "GHOP_3_CLM",
        "kind": "climbing",
        "sectorId": "gatehouse",
        "capacity": null
      },
      {
        "id": "GHOP_4_APP",
        "kind": "approach",
        "sectorId": "gatehouse",
        "capacity": null
      },
      {
        "id": "GHOP_4_CLM",
        "kind": "climbing",
        "sectorId": "gatehouse",
        "capacity": null
      },
      {
        "id": "RDOP_1_APP",
        "kind": "approach",
        "sectorId": "residential",
        "capacity": null
      },
      {
        "id": "RDOP_1_CLM",
        "kind": "climbing",
        "sectorId": "residential",
        "capacity": null
      },
      {
        "id": "RDOP_2_APP",
        "kind": "approach",
        "sectorId": "residential",
        "capacity": null
      },
      {
        "id": "RDOP_2_CLM",
        "kind": "climbing",
        "sectorId": "residential",
        "capacity": null
      },
      {
        "id": "EW_PASS_1",
        "kind": "interior-passage",
        "sectorId": "east-wall",
        "capacity": 3,
        "provisional": true
      },
      {
        "id": "EW_PASS_2",
        "kind": "interior-passage",
        "sectorId": "east-wall",
        "capacity": 3,
        "provisional": true
      },
      {
        "id": "EW_PASS_3",
        "kind": "interior-passage",
        "sectorId": "east-wall",
        "capacity": 3,
        "provisional": true
      }
    ],
    "edges": [
      {
        "from": "HN",
        "to": "EWOP_1_APP",
        "kind": "exterior-approach",
        "bidirectional": true
      },
      {
        "from": "EWOP_1_APP",
        "to": "EWOP_1_CLM",
        "kind": "climb",
        "bidirectional": true
      },
      {
        "from": "EWOP_1_CLM",
        "to": "EWOP_1",
        "kind": "assault-entry",
        "bidirectional": true
      },
      {
        "from": "HN",
        "to": "EWOP_2_APP",
        "kind": "exterior-approach",
        "bidirectional": true
      },
      {
        "from": "EWOP_2_APP",
        "to": "EWOP_2_CLM",
        "kind": "climb",
        "bidirectional": true
      },
      {
        "from": "EWOP_2_CLM",
        "to": "EWOP_2",
        "kind": "assault-entry",
        "bidirectional": true
      },
      {
        "from": "HN",
        "to": "EWOP_3_APP",
        "kind": "exterior-approach",
        "bidirectional": true
      },
      {
        "from": "EWOP_3_APP",
        "to": "EWOP_3_CLM",
        "kind": "climb",
        "bidirectional": true
      },
      {
        "from": "EWOP_3_CLM",
        "to": "EWOP_3",
        "kind": "assault-entry",
        "bidirectional": true
      },
      {
        "from": "HN",
        "to": "WWOP_1_APP",
        "kind": "exterior-approach",
        "bidirectional": true
      },
      {
        "from": "WWOP_1_APP",
        "to": "WWOP_1_CLM",
        "kind": "climb",
        "bidirectional": true
      },
      {
        "from": "WWOP_1_CLM",
        "to": "WWOP_1",
        "kind": "assault-entry",
        "bidirectional": true
      },
      {
        "from": "HN",
        "to": "WWOP_2_APP",
        "kind": "exterior-approach",
        "bidirectional": true
      },
      {
        "from": "WWOP_2_APP",
        "to": "WWOP_2_CLM",
        "kind": "climb",
        "bidirectional": true
      },
      {
        "from": "WWOP_2_CLM",
        "to": "WWOP_2",
        "kind": "assault-entry",
        "bidirectional": true
      },
      {
        "from": "HN",
        "to": "WWOP_3_APP",
        "kind": "exterior-approach",
        "bidirectional": true
      },
      {
        "from": "WWOP_3_APP",
        "to": "WWOP_3_CLM",
        "kind": "climb",
        "bidirectional": true
      },
      {
        "from": "WWOP_3_CLM",
        "to": "WWOP_3",
        "kind": "assault-entry",
        "bidirectional": true
      },
      {
        "from": "HN",
        "to": "GHOP_1_APP",
        "kind": "exterior-approach",
        "bidirectional": true
      },
      {
        "from": "GHOP_1_APP",
        "to": "GHOP_1_CLM",
        "kind": "climb",
        "bidirectional": true
      },
      {
        "from": "GHOP_1_CLM",
        "to": "GHOP_1",
        "kind": "assault-entry",
        "bidirectional": true
      },
      {
        "from": "HN",
        "to": "GHOP_2_APP",
        "kind": "exterior-approach",
        "bidirectional": true
      },
      {
        "from": "GHOP_2_APP",
        "to": "GHOP_2_CLM",
        "kind": "climb",
        "bidirectional": true
      },
      {
        "from": "GHOP_2_CLM",
        "to": "GHOP_2",
        "kind": "assault-entry",
        "bidirectional": true
      },
      {
        "from": "HN",
        "to": "GHOP_3_APP",
        "kind": "exterior-approach",
        "bidirectional": true
      },
      {
        "from": "GHOP_3_APP",
        "to": "GHOP_3_CLM",
        "kind": "climb",
        "bidirectional": true
      },
      {
        "from": "GHOP_3_CLM",
        "to": "GHOP_3",
        "kind": "assault-entry",
        "bidirectional": true
      },
      {
        "from": "HN",
        "to": "GHOP_4_APP",
        "kind": "exterior-approach",
        "bidirectional": true
      },
      {
        "from": "GHOP_4_APP",
        "to": "GHOP_4_CLM",
        "kind": "climb",
        "bidirectional": true
      },
      {
        "from": "GHOP_4_CLM",
        "to": "GHOP_4",
        "kind": "assault-entry",
        "bidirectional": true
      },
      {
        "from": "HN",
        "to": "RDOP_1_APP",
        "kind": "exterior-approach",
        "bidirectional": true
      },
      {
        "from": "RDOP_1_APP",
        "to": "RDOP_1_CLM",
        "kind": "climb",
        "bidirectional": true
      },
      {
        "from": "RDOP_1_CLM",
        "to": "RDOP_1",
        "kind": "assault-entry",
        "bidirectional": true
      },
      {
        "from": "HN",
        "to": "RDOP_2_APP",
        "kind": "exterior-approach",
        "bidirectional": true
      },
      {
        "from": "RDOP_2_APP",
        "to": "RDOP_2_CLM",
        "kind": "climb",
        "bidirectional": true
      },
      {
        "from": "RDOP_2_CLM",
        "to": "RDOP_2",
        "kind": "assault-entry",
        "bidirectional": true
      },
      {
        "from": "EWOP_1",
        "to": "EW_PASS_1",
        "kind": "captured-wall-exit",
        "bidirectional": true,
        "provisional": true
      },
      {
        "from": "EW_PASS_1",
        "to": "EWIP_1",
        "kind": "interior-assault-entry",
        "bidirectional": true,
        "provisional": true
      },
      {
        "from": "EWOP_2",
        "to": "EW_PASS_2",
        "kind": "captured-wall-exit",
        "bidirectional": true,
        "provisional": true
      },
      {
        "from": "EW_PASS_2",
        "to": "EWIP_2",
        "kind": "interior-assault-entry",
        "bidirectional": true,
        "provisional": true
      },
      {
        "from": "EWOP_3",
        "to": "EW_PASS_3",
        "kind": "captured-wall-exit",
        "bidirectional": true,
        "provisional": true
      },
      {
        "from": "EW_PASS_3",
        "to": "EWIP_3",
        "kind": "interior-assault-entry",
        "bidirectional": true,
        "provisional": true
      }
    ],
    "innerAccessCandidates": [
      {
        "sectorId": "east-wall",
        "outerPositionIds": [
          "EWOP_1",
          "EWOP_2",
          "EWOP_3"
        ],
        "innerPositionIds": [
          "EWIP_1",
          "EWIP_2",
          "EWIP_3",
          "EWIP_4",
          "EWIP_5"
        ],
        "status": "provisional-east-wall-lanes-1-to-3",
        "note": "Provisional 1:1 outer\u2192passage\u2192inner edges for legal traversal testing. Inner positions 4/5 and Dawnstone unresolved; NOT finalized map geography."
      },
      {
        "sectorId": "west-wall",
        "outerPositionIds": [
          "WWOP_1",
          "WWOP_2",
          "WWOP_3"
        ],
        "innerPositionIds": [
          "WWIP_1",
          "WWIP_2",
          "WWIP_3",
          "WWIP_4",
          "WWIP_5"
        ],
        "status": "unresolved-access-edges",
        "note": "Physical entry edges require a later layout ruling; do not treat all-to-all as traversable."
      },
      {
        "sectorId": "gatehouse",
        "outerPositionIds": [
          "GHOP_1",
          "GHOP_2",
          "GHOP_3",
          "GHOP_4"
        ],
        "innerPositionIds": [
          "GHIP_1",
          "GHIP_2",
          "GHIP_3",
          "GHIP_4"
        ],
        "status": "unresolved-access-edges",
        "note": "Physical entry edges require a later layout ruling; do not treat all-to-all as traversable."
      },
      {
        "sectorId": "residential",
        "outerPositionIds": [
          "RDOP_1",
          "RDOP_2"
        ],
        "innerPositionIds": [
          "RDIP_1",
          "RDIP_2",
          "RDIP_3"
        ],
        "status": "unresolved-access-edges",
        "note": "Physical entry edges require a later layout ruling; do not treat all-to-all as traversable."
      }
    ],
    "dawnstoneAccess": "unresolved",
    "notes": [
      "Approach and climb are physical stages; neither conveys fortress control.",
      "Exterior spaces are Host approach staging, not Coalition defensive positions.",
      "Host reinforcement requires contiguous Host-controlled and uncontested traversable spaces from HN.",
      "Host-controlled but contested destination cannot receive free reinforcements; stage at nearest eligible rear node.",
      "Host assault against Coalition positions is distinct from free reinforcement and requires eligible physical access.",
      "No independent Host muster or route-compromise system."
    ]
  },
  "macro": {
    "scenario": "hold-until-dawn",
    "travelPhasesPerEdge": 1,
    "zones": [
      "west-wall",
      "gatehouse",
      "east-wall",
      "residential",
      "dawnstone",
      "deep-barracks"
    ],
    "surfaceEdges": [
      [
        "west-wall",
        "gatehouse"
      ],
      [
        "gatehouse",
        "east-wall"
      ],
      [
        "west-wall",
        "residential"
      ],
      [
        "gatehouse",
        "residential"
      ],
      [
        "gatehouse",
        "dawnstone"
      ],
      [
        "east-wall",
        "dawnstone"
      ],
      [
        "residential",
        "dawnstone"
      ]
    ],
    "tunnelHub": "deep-barracks",
    "tunnelSpokes": [
      "west-wall",
      "gatehouse",
      "east-wall",
      "residential",
      "dawnstone"
    ],
    "notes": "Surface travel anchors to inner compartments, not muster. Tunnel travel anchors to muster points and Deep Barracks. Tunnel compartment capacity deferred."
  }
};
