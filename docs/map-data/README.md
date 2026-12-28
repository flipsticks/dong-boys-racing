# Belvoir Park (Sumsion Gardens) Map Data

Real vector geometry extracted from **OpenStreetMap** (ODbL 1.0) for **Belvoir Park / Sumsion Gardens** in Wodonga, Victoria (`VVPQ+5H`).

- **File:** [`belvoir-park-osm.json`](./belvoir-park-osm.json) (~112 KB)
- **Origin (`[0, 0]`):** Plus Code `VVPQ+5H` — `lat: -36.114563`, `lon: 146.888938`
- **Bounding Box:** `[146.8840, -36.1170, 146.8925, -36.1098]` (`[west, south, east, north]`)
- **Projection:** Local equirectangular metric plane (1 unit = 1 meter before `WORLD_SCALE`)
  - `+X` = East
  - `-Z` = North (`+Z` = South)
  - `+Y` = Up (height is added by `agent-map`)
- **Attribution:** Data © OpenStreetMap contributors, ODbL 1.0 (`https://www.openstreetmap.org/copyright`)

## Feature Counts

| Layer | Count | Notes |
|---|---:|---|
| `water` | 8 | Belvoir Lake (`rel/454734`, `rel/3901925`, `rel/10228485`), Belvoir Lagoon (`rel/3901906` with 2 inner island rings), House Creek, Wodonga Creek, and 2 ponds |
| `paths` | 90 | Lakeside walking/cycling tracks, concrete pathways, and boardwalk bridges (`bridge: "boardwalk"`) |
| `areas` | 219 | `park`, `playground`, `dog_park`, `pitch` (AFL oval), `parking`, `shelter`, `toilets`, `wood`, `scrub`, `building`, `fence`, `place_of_worship` |
| `pois` | 79 | `bbq`, `bench`, `bicycle_parking`, `drinking_water`, `fitness_station`, `parking`, `picnic_table`, `shelter`, `toilets`, `tree`, `waste_basket` |
| `roads` | 73 | Surrounding frame: Church St, Huon St, Reuss Rd, High St, Hume Fwy, Stock Route, Osburn St, Dick St, Wodonga St, Bank St, Batt Ave |

## Usage Notes for `agent-map`

- Some water multipolygons overlap in OSM (e.g., `Belvoir Lake` and `Belvoir Lagoon`). Visually inspect all rings in `client/map-viewer.html` and deduplicate or merge into one crisp primary lake surface + inner island(s).
- Coordinates are rounded to `0.01 m`. Multiply by `WORLD_SCALE` from [`packages/shared/src/config.ts`](../../packages/shared/src/config.ts) at build time so the team can easily tweak world-vs-car scale later without regenerating the JSON.
- OSM does not include exact playground equipment heights or roof styles — pair the footprint polygons with the modular Belvoir Park props from `agent-models`.
