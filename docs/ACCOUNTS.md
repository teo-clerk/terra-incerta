# Accounts: what to create, when, and why

Phases 0–3 (everything that runs today) need **no account**. The real-data phases need a few, and each one is
needed only for the step named. All facts below were read on 2026-11-13 and are in `SOURCES.md` with their
sources. Credentials go in `.env` only (`cp env.template .env`). That file is gitignored and read only by
server-side commands. `make bundle-audit` fails the build if any key name or value reaches `web/dist`.

## Needed before Phase 4 (P8-M1 ingest)

| # | Account | Needed for | Cost | Time |
|---|---------|------------|------|------|
| 1 | **GBIF.org** | Species occurrence downloads with a citable DOI (P8-M1.4) | free | 2 min |
| 2 | **Google Cloud project**, *only if* the anonymous bucket read fails | AlphaEarth embeddings (P8-M1.1) | free tier; set a budget alert | 10 min |

### 1. GBIF (required)

1. Sign up at <https://www.gbif.org/user/profile>. Use a username, because the download API authenticates with
   the **username, not the e-mail address**.
2. Put it in `.env`:
   ```
   GBIF_USER=your_username
   GBIF_PWD=your_password
   GBIF_EMAIL=the address GBIF should notify when a download is ready
   ```
3. Nothing else. Downloads are requested with `POST https://api.gbif.org/v1/occurrence/download/request`, and
   each gets a DOI that the habitat layer will cite.

There is one decision to make when the first download arrives. About 42 % of Italy's records are
**CC BY-NC**. Either filter them out (the public page stays fully permissive) or keep them and mark the habitat
layer non-commercial. `SOURCES.md` §6 has the trade-off.

### 2. AlphaEarth: probably no account at all

The AlphaEarth bucket `gs://alphaearth_foundations/satellite_embedding/v1/annual/{YEAR}/{UTM_ZONE}/` has been
**provider-pays since July 2026, and anonymous reads work** (its in-bucket README still says requester-pays;
that README is stale). Phase 4 tries the anonymous read first.

Only if that fails, fall back to Earth Engine:

1. Register a Cloud project for non-commercial Earth Engine use at
   <https://code.earthengine.google.com/register>.
2. In the Cloud console, enable the **Earth Engine API** for that project and **set a budget alert**
   (Billing → Budgets & alerts), so an export can never surprise you.
3. Authenticate on this machine. In this session, type:
   ```
   ! gcloud auth login
   ! gcloud auth application-default login
   ```
4. Put the project id in `.env`: `EE_PROJECT=your-project-id`.

## Optional, later

| Account | Needed for | When |
|---------|------------|------|
| **Copernicus Data Space Ecosystem**, <https://dataspace.copernicus.eu> | Sentinel scenes through CDSE APIs; precise orbits from the reference distributor | Only if a public mirror fails. Today the orbit check uses `step.esa.int` anonymously, and Sentinel-2 scenes come from credential-free mirrors. |
| **Copernicus Atmosphere Data Store**, <https://ads.atmosphere.copernicus.eu> | The CAMS forecast layer (CC BY 4.0 since July 2025) | When that layer is built. Accept the dataset licence on its page, then put the API key in `ADS_API_KEY`. |
| **EU Login**, for EGMS | Ground-motion layer (EGMS Ortho, 100 m, EPSG:3035) | When the InSAR layer is built. |

## Deliberately not needed

- **No Cesium ion token.** The globe uses no ion service: imagery comes from the registry's keyless sources and
  terrain is the ellipsoid. A token in the browser would be public (doc 04 §6).
- **No CelesTrak account.** Elements are fetched by a scheduled job at most once per CelesTrak update (every two
  hours) and committed. Visitors' browsers never contact CelesTrak.
- **No Hugging Face token.** The Major TOM embeddings and TerraMind weights are public.

## After you have them

Tell me, and Phase 4 starts: the AlphaEarth export for Italy, Major TOM subsets, OSM classes, the GBIF downloads
and the EFFIS burn perimeters, each recorded in a manifest with checksums. Then the real correlogram, block size
and frozen split.
