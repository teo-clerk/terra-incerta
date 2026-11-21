# 08.04 — Data Access, Licences and Attribution: "Open" Under Whose Terms

> **Track**: Project 08 · **Est. time**: 4 h · **Difficulty**: 2 · **Milestone**: `P8-M0`, `P8-M1`
>
> **Prerequisites**: [`03_orbits_swaths_and_the_physics_of_each_live_layer.md`](03_orbits_swaths_and_the_physics_of_each_live_layer.md);
> `00_FOUNDATIONS/07_cloud_native_eo_stac_cog_zarr.md`, where STAC search and byte-range reads are
> **assumed** and not re-derived.
> **Learning objectives** — after this you can:
>
> 1. Build a source register that records, for every layer, its access route, authentication,
>    licence, attribution string, redistribution rule and latency.
> 2. Distinguish permissive-attribution, share-alike, non-commercial and Copernicus terms, and
>    state which of your published artefacts each one constrains.
> 3. Name the two share-alike traps in this project and resolve each before an artefact exists.
> 4. Record download provenance so that every habitat map can be traced to a citable dataset.
> 5. State the credential and fair-use rules that keep the observatory online.
>
> **Deliverable**: `SOURCES.md` of `P8-M0.3` and the share-alike decision of `P8-M0.4`.

---

## 1. The claim, and why it is not enough

Every source in this project is described somewhere as "open". That word covers at least four
different legal regimes, two of which attach conditions to what you publish downstream. A
public observatory is a redistribution of everything it shows, so the regime of each source is
a design input, not a footnote. This document is the checklist; `SOURCES.md` is the record.

## 2. The source register

Copy this table into `SOURCES.md` and complete every cell from the provider's own page, with the
date you read it. Every entry below is a starting point, not a verified fact.

| Source                         | Access route                                   | Auth                         | Licence (to verify)                         | Redistribution note                                |
| ------------------------------ | ---------------------------------------------- | ---------------------------- | ------------------------------------------- | -------------------------------------------------- |
| AlphaEarth annual embeddings   | Earth Engine; Cloud Storage bucket `[NC]`      | Earth Engine account; billing project for the bucket (requester pays) `[NC]` | CC-BY 4.0 with a prescribed attribution `[NC]` | Attribution string exactly as prescribed           |
| Major TOM embeddings           | Hugging Face datasets                          | none for download            | CC-BY-SA 4.0 `[NC]`                         | **Share-alike** — §4                               |
| TerraMind weights              | Hugging Face                                   | none for download            | `(verify)`                                  | Weights not redistributed; embeddings derived      |
| Sentinel-1/-2/-3/-5P products  | Copernicus Data Space Ecosystem                | account; OAuth for APIs      | Copernicus free, full and open terms        | Credit Copernicus and the year                     |
| EGMS                           | EGMS Explorer `[NC]`                           | login `[NC]`                 | Copernicus terms; inform the public of the source `[NC]` | Product level must be stated            |
| COMET LiCSAR                   | COMET portal                                   | none `(verify)`              | Derived works of Copernicus data `[NC]`     | Credit COMET and Copernicus                        |
| CAMS                           | Atmosphere Data Store                          | account and API key          | `(verify)`                                  | Forecast times displayed                           |
| ESA WorldCover                 | ESA WorldCover distribution                    | none `(verify)`              | `(verify)`                                  | Product year displayed                             |
| Copernicus DEM GLO-30          | Copernicus Data Space / public buckets         | `(verify)`                   | `(verify)`                                  | Attribution as prescribed                          |
| ESA CCI layers                 | CCI Open Data Portal                           | none `[NC]`                  | open licence per dataset `[NC]`             | Per-dataset citation                               |
| GBIF occurrences               | GBIF API download                              | account for downloads        | **per record**: CC0, CC-BY or CC-BY-NC      | Cite the download DOI — §5                         |
| OpenStreetMap                  | Geofabrik extracts or Overpass                 | none                         | ODbL                                        | **Share-alike for databases** — §4                 |
| EFFIS burnt areas              | EFFIS data request or download                 | `(verify)`                   | `(verify)`                                  | Credit JRC                                         |
| Orbital elements               | CelesTrak                                      | none                         | `(verify)`                                  | Respect update cadence — §7                        |
| Project 01 floodfusion live    | your repository                                | —                            | your licence                                | Its own trust panel                                |

Add three columns in `SOURCES.md` that do not fit here: the **exact attribution string**, the
**latency** (acquisition to availability), and the **date verified**.

## 3. The four regimes

| Regime                   | Examples here                      | What it constrains                                                                 |
| ------------------------ | ---------------------------------- | ---------------------------------------------------------------------------------- |
| Permissive attribution   | CC-BY 4.0, CC0                     | You must attribute (CC-BY); nothing else                                           |
| Share-alike              | CC-BY-SA 4.0, ODbL                 | Adapted material you publish must carry the same licence                           |
| Non-commercial           | CC-BY-NC                           | No commercial use; contaminates any output you license more permissively           |
| Copernicus terms         | Sentinel products, EGMS, LiCSAR    | Free use with source acknowledgement; no implied endorsement                       |

**Your code and your data are licensed separately.** The code can be MIT, as floodfusion is.
Each published data artefact carries the most restrictive licence among its inputs, and the
observatory's attribution panel (`R9`) lists them all.

## 4. The two share-alike traps

**Major TOM (CC-BY-SA).** Any index, aggregated table or derived embedding you publish that is
built from Major TOM vectors is adapted material and must be released under CC-BY-SA. Search
*results* displayed on a page are a lesser concern than a downloadable index. Decide in
`P8-M0.4` whether you publish the Major TOM-derived index at all; if you do, license it CC-BY-SA
and keep it in a separate artefact from the AlphaEarth-derived one.

**OpenStreetMap (ODbL).** The twenty-class label raster of `P8-M1.4` is a derivative database
of OSM. If you publish it, it is ODbL. A rendered map image is a produced work with lighter
obligations, but the label raster is not an image. Either publish the raster under ODbL with
"© OpenStreetMap contributors", or publish only the scores computed against it.

**GBIF non-commercial records.** A habitat map fitted on CC-BY-NC records cannot honestly be
offered under CC-BY. Filter downloads to CC0 and CC-BY records, record how many NC records that
discards per species, and report it; or license habitat outputs as non-commercial. Choose once.

## 5. Download provenance

Every GBIF download receives a DOI. Record it in the store manifest beside the species, the
filter, the date and the record count, and cite it on the habitat layer's trust panel. A
habitat map without its DOI is not reproducible and is not citable. The same rule applies to
every bulk export: the Earth Engine asset ID and export parameters, the Hugging Face dataset
revision, the OSM extract date.

## 6. Credentials

- Every key and token lives in `.env`, which is gitignored, and is loaded only by server-side
  code. The root `.env.example` gains one line per new credential, with no value.
- **Anything shipped to the browser is public.** If the globe uses a hosted terrain or imagery
  service that requires a client token, that token is visible to every visitor; use a token
  scoped to that single use and to your domain, or self-host the terrain.
- The requester-pays bucket bills **your** project for every byte read. Set a budget alert
  before the first export, and prefer Earth Engine export for the region over bucket reads.

## 7. Fair use

Respect each provider's request cadence. Orbital elements change a few times a day at most, so
the API fetches them on a schedule and serves its cached copy to every visitor; no visitor's
browser ever calls the element provider directly. GBIF and Earth Engine jobs are submitted
once and polled at long intervals. A public page that relays each visitor's click to a
third-party API will be rate-limited off the air at the first spike of traffic.

---

## 8. Exercises

1. **Complete the register.** Fill every `(verify)` and `[NC]` cell of §2 from the provider's
   own page. Record any cell whose terms surprised you and what it changes.
2. **Licence propagation.** For each artefact you intend to publish — code, AlphaEarth-derived
   index, Major TOM-derived index, label raster, habitat maps, Arena results — state its
   licence and the input that forces it.
3. **The NC fraction.** For five species, report the fraction of GBIF records you would discard
   by excluding CC-BY-NC, and whether it changes the habitat map visibly.
4. **The interview question.** In under two minutes, out loud, without notes: _"Can you publish
   your solar-farm search index?"_ Your answer must contain share-alike, the separation of the
   two indices, and attribution.

---

## 9. Where to look things up

- **Creative Commons legal code for CC-BY 4.0 and CC-BY-SA 4.0** — look up the definition of
  "adapted material", which decides §4.
- **Open Data Commons ODbL 1.0 and the OSMF licence guidance** — look up "derivative database"
  versus "produced work", before publishing the label raster.
- **GBIF data user agreement and citation guidelines** — look up how download DOIs must be
  cited.
- **Copernicus data terms of use and the Commission Delegated Regulation (EU) No 1159/2013** —
  look up the acknowledgement requirement and the no-endorsement clause.
- **The Earth Engine terms of service** — look up the conditions for non-commercial use, before
  the observatory is described as anything else.

---

**Next**: [`05_layer_store_tiling_and_the_storage_budget.md`](05_layer_store_tiling_and_the_storage_budget.md)
