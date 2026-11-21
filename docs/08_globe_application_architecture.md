# 08.08 — The Globe Application: Architecture, Contracts and Budgets for a Public Endpoint

> **Track**: Project 08 · **Est. time**: 5 h · **Difficulty**: 3 · **Milestone**: `P8-M3`, `P8-M6`
>
> **Prerequisites**: [`07_search_index_habitat_heads_and_change_scoring.md`](07_search_index_habitat_heads_and_change_scoring.md);
> working fluency in TypeScript, React and FastAPI is **assumed** and not taught.
> **Learning objectives** — after this you can:
>
> 1. Justify the choice of CesiumJS for a time-dynamic globe and name what it costs.
> 2. Write the layer registry schema and state which fields are mandatory for each origin class.
> 3. Specify the place-dossier and search contracts, including input bounds and the error
>    envelope.
> 4. Derive the frame-time budget and state the latency budgets for the dossier and search.
> 5. Apply the security and privacy checklist for a public endpoint that receives visitors'
>    clicked coordinates.
>
> **Deliverable**: the application shell of `P8-M3` and the deployed observatory of `P8-M6`.

---

## 1. The claim, and why it is not enough

"Pick a 3D library and add layers" produces a globe in an afternoon. It also produces the four
defects that this document exists to prevent: layers that carry no provenance, a backend that
relays every click to a third party, a frame rate that collapses when the third layer is
switched on, and a log file full of visitors' home coordinates.

## 2. The stack

| Layer of the system   | Choice                              | Why                                                                                         |
| --------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------- |
| Globe rendering       | CesiumJS                            | Time-dynamic entities, a WGS84 ellipsoid, terrain and imagery layers, open source           |
| Application shell     | Vite, React, TypeScript             | Your existing stack (SciNet); fast development builds                                       |
| Orbit propagation     | An SGP4 library in the browser      | Propagation is cheap; elements come from your API, never from the provider directly          |
| API                   | FastAPI on Python 3.12              | Same interpreter and package as the store, the indices and the Arena                         |
| Visual tiles          | Static hosting with range requests  | PMTiles and COG need nothing more (doc 05 §5)                                               |

The alternatives — a globe projection in a 2D map library, or an experimental globe view in a
data-visualisation library — render static layers well and handle a clock, an ellipsoid and
moving satellites less directly. **The cost of CesiumJS is bundle size and a steeper API**,
which you accept because the satellite layer is the first thing a visitor sees.

## 3. Process boundaries and layout

Three processes, with no overlap in responsibility:

1. **The browser** renders, propagates orbits, and calls the API.
2. **The API** serves search, the dossier, the layer registry and cached orbital elements. It
   reads the store; it never writes it.
3. **The batch jobs** — ingest, store, Arena — run offline on the development machine and
   publish files.

```
web/
├── index.html
├── src/
│   ├── globe/            Viewer setup, terrain, clock, camera.
│   ├── layers/           One module per layer kind; all read the registry.
│   ├── satellites/       Element fetch, propagation, swath drawing, age gate.
│   ├── dossier/          The place panel and its sections.
│   ├── search/           Query box, results list, calibrated scores, abstention state.
│   ├── trust/            Trust panels rendered from generated JSON.
│   └── attribution/      The sources panel, generated from SOURCES.md.
└── vite.config.ts
```

## 4. The layer registry

Every layer is declared once, in `configs/layers.yaml`, and the UI renders nothing that is not
declared. Unknown keys are an error, as in every config of this repository.

```yaml
- id: egms_ortho_vertical
  title: Ground motion (vertical)
  origin: official            # official | own-model | forecast
  kind: retrieval             # observation | retrieval | forecast | model
  producer: Copernicus Land Monitoring Service
  licence: Copernicus terms
  attribution: "<exact string from SOURCES.md>"
  data_date: "<ISO 8601 date of the newest data>"
  refresh_interval_days: 365
  tiles: "<URL template>"
  legend: mm_per_year_diverging
  sensitive: false
  trust_panel: null           # required, and non-null, when origin is own-model
```

**Rules.** `trust_panel` is required for `own-model` and must point at a generated file.
`forecast` layers add `issue_time` and `valid_time`. A layer whose `data_date` is older than
`refresh_interval_days` renders as stale. `sensitive: true` routes the layer through the policy
of doc 02 §7.

## 5. API contracts

Every response uses one envelope: `{"success": bool, "data": ..., "error": str | null}`.

**Dossier.** `GET /dossier?lat=<float>&lon=<float>`. Latitude in $[-90, 90]$, longitude in
$[-180, 180]$, and the point inside the store region; anything else is a `400` with a message.

```json
{
  "success": true,
  "data": {
    "cell": {"id": "<grid id>", "homogeneity": 0.93},
    "sections": [
      {"key": "land_cover", "value": "Tree cover", "source": "worldcover",
       "origin": "official", "data_date": "<date>"},
      {"key": "ground_motion", "value": -2.1, "unit": "mm/yr", "source": "egms_ortho_vertical",
       "origin": "official", "data_date": "<date>"},
      {"key": "change", "value": null, "abstained": true,
       "reason": "below the abstention threshold", "source": "change_alphaearth",
       "origin": "own-model", "trust_panel": "<path>"}
    ]
  },
  "error": null
}
```

An abstained section is returned with its reason, never omitted: the visitor must see that the
page does not know.

**Search.** `POST /search` with `{"mode": "text" | "example" | "species" | "change", "query":
..., "k": <int, at most 200>, "bbox": <optional>}`. Text queries are capped in length; example
queries take a cell ID, not a vector, so clients cannot probe the embedding space directly.
Results carry calibrated scores (doc 07 §4) and the abstention state.

**Elements.** `GET /elements` returns the cached orbital elements with their epochs and the age
limit $t^{*}$ for each satellite (doc 03 §4). The browser applies the gate; the API states it.

## 6. Budgets

**Frame time.** At 60 Hz the frame budget is $1/60\ \mathrm{s} = 16.7$ ms. With three layers
active and the orbit animation running, the median frame time must be within 16.7 ms and the
95th percentile within $1/30\ \mathrm{s} = 33.3$ ms on the development machine (`R6`). Measure
it with the browser's performance tools over ten seconds (`P8-M3.6`).

**Latency.** The dossier and every search mode must answer within 1 s at the 95th percentile
(`R5`), the limit beyond which an interaction stops feeling continuous `(look up the response-time
limits cited below)`. A request that will exceed it shows progress within 0.1 s.

**Memory.** Activate imagery layers only when the visitor turns them on, cap the number of
simultaneously active imagery layers, and bound the tile cache. Measure the browser's memory
after five minutes of use with every layer toggled once.

## 7. Time

All times are stored and transmitted in UTC as ISO 8601. The globe clock runs in UTC and
displays local time with its zone. Annual layers snap the time slider to their year and say so.
Forecast layers display issue and valid time. Data dates come from the registry, never from the
request time.

## 8. Security and privacy

- **No credential in the client bundle.** Search the built bundle for every key name in
  `.env.example` as part of the launch checklist.
- **Every route validates bounds** (§5) and caps sizes: `k`, text length, bounding-box area,
  request body size.
- **Rate limiting per client** on every route, with a stricter limit on search.
- **No arbitrary URL fetching.** Any tile proxy fetches only from an allowlist of hosts.
- **CORS allowlist** of your own origins; security headers including a content security policy.
- **Clicked coordinates are personal data.** Visitors click on their homes. Do not log
  coordinates at full precision: round to the store cell, or to a coarser grid, before anything
  is written, and state this in a short privacy notice.
- **Dependencies pinned** in both the Python and JavaScript lockfiles, and audited before launch.

## 9. Mobile and accessibility

Reduce the default layer count on small screens, make the dossier readable as text without the
globe, support keyboard navigation for search and the dossier, and use colour scales that
remain distinguishable under common colour-vision deficiencies.

---

## 10. Exercises

1. **The registry, validated.** Write the schema as a typed model that rejects unknown keys and
   enforces the `own-model` and `forecast` rules of §4. List three invalid entries it must reject.
2. **Your frame budget.** Measure median and 95th-percentile frame time with one, three and five
   layers. State which layer costs most and why.
3. **Abuse cases.** For each route of §5, write the request that would be most expensive for the
   server, and the limit that stops it.
4. **The privacy notice.** Write it in under one hundred words, stating what is logged, at what
   precision, and for how long.
5. **The interview question.** In under two minutes, out loud, without notes: _"What happens on
   your server when a visitor clicks on their house?"_ Your answer must contain validation, the
   cache, abstention and the logging precision.

---

## 11. Where to look things up

- **CesiumJS documentation and licence** — look up the clock, time-dynamic entities, imagery
  and terrain providers, and the tile-cache settings, before `P8-M3.1`.
- **The documentation of the SGP4 library you choose** — look up its licence and its agreement
  with the test vectors of Vallado et al. (2006).
- **FastAPI documentation** — look up request validation and dependency-based rate limiting.
- **Nielsen, "Response Times: The 3 Important Limits"** — look up the 0.1 s and 1 s limits that
  §6 adopts.
- **OWASP API Security Top 10** — look up the categories §8 covers, and the ones it does not.

---

**Next**: [`09_evaluation_launch_and_report.md`](09_evaluation_launch_and_report.md)
