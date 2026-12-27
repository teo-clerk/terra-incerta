# SOURCES.md — eoatlas source register

> **Deliverable of `P8-M0.3`** (see `docs/04_data_access_licences_and_attribution.md` §2).
> Every row was checked against the provider's own page, dataset card, live service or API on
> **2026-11-13**. The **Verified** column gives the URL that was read. **Status** is honest:
> `verified` means every cell in the row comes from the provider; `partly verified` means at least
> one cell does not (the gap is named); `could not verify` means the provider page could not be
> read. Text in "double quotes" is copied from the provider. Where the provider prescribes no
> attribution, the string we will use is marked "none prescribed — we use: …".

---

## 1. The register

| # | Source | Access route (exact URL / endpoint) | Auth | Licence (exact name) | Exact attribution string | Redistribution rule | Latency (acquisition → availability) | Verified (2026-11-13) | Status |
|---|---|---|---|---|---|---|---|---|---|
| 1 | **AlphaEarth Foundations Satellite Embedding** (Google / Google DeepMind) | Earth Engine: `ee.ImageCollection('GOOGLE/SATELLITE_EMBEDDING/V1/ANNUAL')`. Cloud Storage: `gs://alphaearth_foundations/satellite_embedding/v1/annual/{YEAR}/{UTM_ZONE}/*.tiff` (COG, 8192×8192 px, 64 int8 channels, NoData −128; dequantise with `((v/127.5)**2)*sign(v)`), index `…/annual/aef_index.parquet` (also `.gpkg`, `.csv`) and `…/annual/manifest.txt`. Bands `A00`…`A63`, 10 m, local UTM tiles of ≈163 840 m × 163 840 m, model v2.1, `DATASET_VERSION` 1.1 since 2025-11-17. | Earth Engine: a registered EE account / Cloud project. Bucket: the catalogue says "As of July 2026, this bucket is set up as "provider pays"." Anonymous listing and reads of the bucket worked on 2026-11-13. The README inside the bucket (dated 2026-01-29) still says "requester pays" and is out of date. | CC-BY 4.0 | "The AlphaEarth Foundations Satellite Embedding dataset is produced by Google and Google DeepMind." | Redistribute or adapt freely, giving the attribution above, a link to CC-BY 4.0 and a note of the changes made. | Annual, one image per calendar year. The 2025 layer appeared in the bucket by 2026-01-29 (directory created then; manifest updated 2026-02-27), so about 1–2 months after the year closes. **Years in the bucket: 2017–2025 inclusive** (9 years; 2025 has 34 155 tiles against 34 149 for 2024, and Italy's zones 32N/33N/34N are present). The EE catalogue's temporal extent reads "2017-01-01T00:00:00Z–2025-01-01T00:00:00Z", which under the catalogue's convention (WorldCover v200 = 2021-01-01–2022-01-01 for a single 2021 image) covers 2017–2024 only. | developers.google.com/earth-engine/datasets/catalog/GOOGLE_SATELLITE_EMBEDDING_V1_ANNUAL; developers.google.com/earth-engine/guides/aef_on_gcs_readme; storage.googleapis.com/earthengine-stac/catalog/GOOGLE/GOOGLE_SATELLITE_EMBEDDING_V1_ANNUAL.json; bucket listing via storage.googleapis.com/storage/v1/b/alphaearth_foundations/o | **verified**. One gap: whether the *EE ImageCollection* (as opposed to the bucket) already holds 2025 needs an EE login. |
| 2 | **Major TOM embeddings** (ESA Φ-lab + CloudFerro) | `https://huggingface.co/datasets/Major-TOM/{dataset}`, Parquet under `embeddings/*.parquet`. Families and widths are in §2 below. | none | **CC-BY-SA 4.0** on every embedding dataset in the org (SigLIP, DINOv2, SSL4EO, DeCUR, MMEarth, UniverSat, the 249k subsets). **Exception:** `Major-TOM/Core-AlphaEarth-Embeddings` is **CC-BY 4.0** (a prototype covering 62 489 grid cells). | None prescribed. Cards ask: "If this dataset was useful for you work, it can be cited as" Czerkawski, Kluczek, Bojanowski (2024), *Global and Dense Embeddings of Earth: Major TOM Floating in the Latent Space*, arXiv:2412.05600. None prescribed — we use: "Major TOM embeddings (ESA Φ-lab & CloudFerro), {dataset name}, CC BY-SA 4.0 — contains modified Copernicus Sentinel data [year]". | **Share-alike.** Adapted material we share must be CC-BY-SA 4.0 or a BY-SA-compatible licence (see the share-alike section). | A static release (Dec 2024; the 249k subsets and UniverSat were added in 2026). Each embedding comes from **one scene** (the `timestamp` field, e.g. `20230119T161811`), not a time series. | huggingface.co/api/datasets?author=Major-TOM; dataset cards `huggingface.co/datasets/Major-TOM/*/raw/main/README.md`; embedding widths measured from `datasets-server.huggingface.co/first-rows`; github.com/ESA-PhiLab/Major-TOM README | **verified**. Gaps: the Core-S1RTC-DeCUR width (the datasets-server job failed) and the full-resolution MMEarth product on CREODIAS were not checked. |
| 3 | **TerraMind 1.0 weights** (IBM + ESA Φ-lab) | `https://huggingface.co/ibm-esa-geospatial/TerraMind-1.0-{tiny,small,base,large}` (checkpoint `TerraMind_v1_base.pt` etc.). TerraTorch: `BACKBONE_REGISTRY.build("terramind_v1_base", …)`. | none | **Apache-2.0** (all TerraMind-1.0 models and tokenizers. `Llama3-MS-CLIP-base` in the same org is under the Llama 3 licence, which is not relevant here.) | None prescribed. Apache-2.0 requires keeping the LICENSE/NOTICE if the weights are redistributed. None prescribed — we use: "TerraMind 1.0 (IBM & ESA Φ-lab), Apache-2.0; Jakubik et al. 2025, arXiv:2504.11171". | We do not redistribute the weights. Embeddings we derive carry no Apache obligation, but they inherit the licence of the input imagery (Copernicus). | n/a (model) | huggingface.co/api/models?author=ibm-esa-geospatial; model cards; huggingface.co/api/models/ibm-esa-geospatial/TerraMind-1.0-*/tree/main; github.com/terrastackai/terratorch `terramind_register.py`; arxiv.org/html/2504.11171v4 | **partly verified**. **Parameter counts are not stated** on the cards or in the paper text. Architecture from TerraTorch: **base** = 12-layer encoder + 12-layer decoder, width 768, 12 heads (ViT-B scale); **large** = 24 + 24 layers, width 1024, 16 heads (ViT-L scale). Checkpoint sizes: base 1 518 713 958 B, large 3 787 890 978 B, which is ≈380 M and ≈947 M values if stored as fp32 (encoder + decoder + embeddings). Treat these as estimates. |
| 4 | **Copernicus Sentinel-1/-2/-3/-5P** via Copernicus Data Space Ecosystem | `https://dataspace.copernicus.eu` (Browser, OData/STAC/S3, Sentinel Hub APIs) | Free registration. API access needs an account (the Sentinel Hub dashboard issues OAuth clients). Monthly quotas apply (documentation.dataspace.copernicus.eu/Quotas.html). | "Legal notice on the use of Copernicus Sentinel Data and Service Information", based on Regulation (EU) No 377/2014 and Commission Delegated Regulation (EU) No 1159/2013. It grants "free, full and open access". The CDSE T&C add that other portal content is "intended for non-commercial use". | "Copernicus Sentinel data [Year]" for Sentinel data. Where the data were adapted or modified: "Contains modified Copernicus Sentinel data [Year]". | Reproduction, distribution, communication to the public, and adaptation/combination are all allowed. Whoever "communicates to the public or distributes" must give the notice above. The data come without warranty. | S-1: "quasi real-time or near real-time data, typically in less than 3 hours"; other products "within 24 hours from sensing" (SentiWiki S1). S-2/S-3/S-5P timeliness: not read. | sentinels.copernicus.eu/documents/247904/690755/Sentinel_Data_Legal_Notice (PDF); dataspace.copernicus.eu/terms-and-conditions; sentiwiki.copernicus.eu/web/s1-mission | **verified** (terms, attribution). **Partly verified** for the S-2/S-3/S-5P latency. |
| 5 | **EGMS** — European Ground Motion Service (Copernicus Land Monitoring Service) | EGMS Explorer `https://egms.land.copernicus.eu` (view + download). An **API** for machine-to-machine search and download arrived with the 2020–2024 release. A WCS for Ortho was announced "in the coming weeks" on 29.04.2026 (not checked). Levels in the Explorer: "BASIC (Level 2A)", "CALIBRATED (Level 2B)", "ORTHO (Level 3)". | **EU Login**. The Explorer says: "Log in with EU Login to access search of the product archive." | CLMS data policy: "full, open and free access … Commission Delegated Regulation (EU) No 1159/2013" | Derived product: "Generated using European Union's Copernicus Land Monitoring Service information; <insert all relevant DOI links here, if applicable>". Redistribution: "European Union's Copernicus Land Monitoring Service information; <DOIs>". DOIs: Basic 10.2909/cc459e76-a40f-4b8e-9a66-6da4acbbf239; Calibrated 10.2909/4137af9a-e3b6-405b-b714-e0cb5e9ca7d5; Ortho-Vertical 10.2909/4a14a29b-7db7-40e4-81ad-df3aa8dfbc6f; Ortho-East/West 10.2909/4778163b-23bb-4403-af70-7accbc56e7d3. | Users "shall inform the public of the source", "shall clearly state" any adaptation, and must not imply EU endorsement. **The product level must be stated** (our own rule). | Updated "annually", with five-year windows. Latest confirmed release: **2020–2024**, announced 29.04.2026, i.e. about 16 months after the window closed. The Explorer serves the two latest releases (2019–2023, 2020–2024). The Explorer's release selector also lists "2020-2025" on 2026-11-13, which no CLMS page explains (see "Could not verify"). | land.copernicus.eu/en/products/european-ground-motion-service (+ /egms-basic, /egms-calibrated, /egms-ortho); land.copernicus.eu/en/news/egms-annual-update-brings-new-data-improvements-to-egms-explorer; land.copernicus.eu/en/data-policy; egms.land.copernicus.eu | **verified**. Resolutions: **Basic 5×20 m, Calibrated 5×20 m** (point vectors, line of sight), **Ortho 100 m** (Vertical and East–West), projection EPSG:3035 for the mainland, position accuracy "Less than 10 m". The reference-point convention of Basic was not read. |
| 6 | **COMET LiCSAR** | Portal `https://comet.nerc.ac.uk/comet-lics-portal/`. Data at `https://gws-access.jasmin.ac.uk/public/nceo_geohazards/LiCSAR_products/` (HTTP 200, anonymous) and the CEDA archive `https://data.ceda.ac.uk/neodc/comet/data/licsar_products/`. | none | **No named licence.** The portal says: "All Sentinel-1 results that are available for download are Derived Works of Copernicus data … subject to the following use conditions: 'Terms and conditions for the use and distribution of sentinel data and service information'". | "LiCSAR contains modified Copernicus Sentinel data [Year of data used] analysed by the Centre for the Observation and Modelling of Earthquakes, Volcanoes and Tectonics (COMET). LiCSAR uses JASMIN, the UK's collaborative data analysis environment (http://jasmin.ac.uk)", plus the citations of Lazecký et al. 2020 (*Remote Sens.*) and Morishita et al. 2020. | Copernicus terms: free redistribution with the notice above. | "New interferograms should be available within 2 weeks of acquisition." Coverage centres on the Alpine–Himalayan belt and on volcanic/tectonic areas. External processing requests are not accepted. | comet.nerc.ac.uk/comet-lics-portal/ | **verified** (the absence of a separate licence is itself a finding). Any CEDA catalogue licence was not checked. |
| 7 | **CAMS forecasts** (Atmosphere Data Store, ECMWF) | Catalogue `https://ads.atmosphere.copernicus.eu/api/catalogue/v1/collections/cams-global-atmospheric-composition-forecasts` (and `…/cams-europe-air-quality-forecasts`). Retrieve: `https://ads.atmosphere.copernicus.eu/api/retrieve/v1/processes/{dataset}`. | ADS account and API token for retrieval. The catalogue API is public. Licence acceptance per dataset (`licences` widget: `cc-by`). | **CC-BY 4.0** (catalogue `"license": "CC-BY-4.0"`). On **2 July 2025** this replaced the "Licence to use Copernicus Products" across CDS, ADS and EWDS. | The ADS licence text only points to CC-BY 4.0, and ECMWF says to use "the References section on each dataset entry". None prescribed — we use: "Generated using Copernicus Atmosphere Monitoring Service information [Year]" (+ "Contains modified …" if regridded). | CC-BY: redistribute with attribution and a note of the changes. | **Global:** "forecasts … twice a day", base times **00:00 and 12:00 UTC**, five days ahead. **Europe:** an ensemble of eleven models at 0.1°, forecast "once a day for the next four days" (lead times 0–96 h, hourly steps). The delay from base time to availability was not read. | ADS catalogue JSON for both datasets; the form JSON (`time` = 00:00, 12:00); the cc-by licence markdown on object-store.os-api.cci2.ecmwf.int; forum.ecmwf.int/t/cc-by-licence-to-replace-licence-to-use-copernicus-products-on-02-july-2025/13464 | **partly verified**. Gaps: the auth wording was not re-read on an ADS how-to page; the delay to availability; the dataset References text. |
| 8 | **ESA WorldCover** | **Years: 2020 (v100) and 2021 (v200) only.** `s3://esa-worldcover` (eu-central-1, `--no-sign-request`); Zenodo 10.5281/zenodo.5571936 (2020), 10.5281/zenodo.7254221 (2021); GEE `ESA/WorldCover/v100`, `ESA/WorldCover/v200`. **Keyless WMTS (tested):** `https://wmts.terrascope.be/?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=esa-worldcover-map-10m-2021-v2_map&STYLE=default&TILEMATRIXSET=EPSG:3857&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/png&TIME=2021-01-01` → HTTP 200 `image/png`. The 2020 layer is `esa-worldcover-map-10m-2020-v1_map`. Capabilities: `https://wmts.terrascope.be/?service=WMTS&request=GetCapabilities`. WMS: `https://titiler.terrascope.be/wms?service=WMS&request=GetCapabilities` (listed, not tested). | None for S3 or the WMTS. Terrascope viewer and Python downloads need a login. | Creative Commons Attribution 4.0 International License | "© ESA WorldCover project [year] / Contains modified Copernicus Sentinel data ([year]) processed by ESA WorldCover consortium" (year 2020 or 2021). Datasets are cited as Zanaga et al. 2021 / 2022 with the DOIs above. | CC-BY 4.0: free with the string above. | Static. No product after 2021. | esa-worldcover.org/en/data-access; live WMTS capabilities and GetTile at wmts.terrascope.be | **verified**. Notes: the page's layer names (`WORLDCOVER_2021_MAP`) do not match the live capabilities. The RESTful template in the capabilities returned HTTP 400 ("Missing WMTS 'SERVICE' parameter"), so use KVP. Terrascope fair-use terms were not read. |
| 9 | **Copernicus DEM GLO-30** | `s3://copernicus-dem-30m` (eu-central-1, public, anonymous listing works; COG; STAC `https://copernicus-dem-30m-stac.s3.amazonaws.com/`). This is the 2021 release, "GLO-30 Public", with a few non-released tiles missing. Also on CDSE for registered users. | None on AWS; a CDSE account on CDSE | GLO-30 and GLO-90 are "available on a free basis for the general public under the terms and conditions of the Licence" (the Copernicus DEM licence linked from CDSE; the licence document itself was not opened) | "© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved". If adapted: "produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved". Cite DOI 10.5270/ESA-c5d3d65. | Free redistribution to the public with the notice above. | Static DSM (made available 2019, "maintained until 2026"). | raw.githubusercontent.com/awslabs/open-data-registry/main/datasets/copernicus-dem.yaml; copernicus-dem-30m.s3.amazonaws.com/readme.html; dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM | **verified**. The licence PDF was not opened. |
| 10 | **ESA CCI Open Data Portal** | `https://climate.esa.int/en/data/` (Open Data Portal; per-ECV providers, often CEDA) | Generally none. Providers "may request that users register" (policy §7). | **CCI Data Policy** v1.1 (CCI-PRGM-EOPS-TN-13-0019, 12 July 2013): "CCI data shall be made freely available without any restrictions on use". IPR stays with the producing organisations. Each dataset's own licence field (often CC-BY 4.0) was not checked. | "Data from ESA Climate Change Initiative <ECV> project, <acronym>, are provided via the <data provider name>". Example: "Data from ESA Climate Change Initiative Sea Surface Temperature project, SST CCI, are provided via the Centre for Environmental Data Archival (CEDA)." | Free redistribution with the acknowledgement. Cite the dataset DOI. | Per ECV. Public release "no more than 6 months after production". | climate.esa.int/en/data/; climate.esa.int/media/documents/CCI_Data_Policy_v1.1_NpCLUbi.pdf | **verified** (policy). Per-dataset licences: **partly verified**. |
| 11 | **GBIF occurrence downloads** | `POST https://api.gbif.org/v1/occurrence/download/request` (JSON predicate); status and DOI from `GET https://api.gbif.org/v1/occurrence/download/{key}` | **GBIF.org account**, HTTP Basic with the **username (not the email)**. Anonymous calls return 401/403. | Three accepted licences: **CC0 1.0, CC BY 4.0, CC BY-NC 4.0**. "In most cases records will still get their dataset-level license applied to them" (record-level only when parseable). For mixed datasets, publishers choose the most restrictive. Each download object carries a `license` field. | Cite the **download DOI**: "users who download data agree to cite a DOI" (GBIF data user agreement). Example: download `0005476-261110092616502` → DOI `10.15468/dl.bs47ak`, licence CC BY 4.0. The canonical citation format on gbif.org/citation-guidelines could not be read (HTTP 403 to automated fetch). | Per the download licence. CC BY-NC records forbid commercial reuse. | Downloads are asynchronous jobs. Record latency depends on the publisher. | techdocs.gbif.org/en/data-use/api-downloads; techdocs.gbif.org/en/data-use/citation; data-blog.gbif.org/post/gbif-occurrence-license-processing/; api.gbif.org (live queries) | **partly verified**. gbif.org pages (terms, licensing, citation guidelines) returned 403. The "download licence = most restrictive of its records" rule was seen only in a search snippet of gbif.org news 82868. |
| 12 | **OpenStreetMap** | Data: Geofabrik extracts / Overpass (not re-checked). Tiles: `https://tile.openstreetmap.org/{z}/{x}/{y}.png` (HTTP not permitted) | none | **Open Data Commons Open Database License (ODbL) 1.0**. Documentation is under CC BY-SA 2.0. | OSMF Attribution Guidelines: attribution "must be to 'OpenStreetMap'". The historical forms "© OpenStreetMap contributors" or "© OpenStreetMap" are acceptable. It must make clear the data are under ODbL, e.g. by making "OpenStreetMap" a link to `https://www.openstreetmap.org/copyright`. On interactive maps put it in a corner (lower-right is traditional). It may collapse after interaction or 5 s if it stays findable. We use: "© OpenStreetMap contributors" linked to /copyright. | **Share-alike for databases.** Derived databases distributed publicly must be ODbL. Produced works need the attribution notice. | Minutely diffs upstream; extract cadence depends on the mirror (not checked). | openstreetmap.org/copyright; osmfoundation.org/wiki/Licence/Attribution_Guidelines; operations.osmfoundation.org/policies/tiles/ | **verified** (licence, attribution, tile policy). Geofabrik/Overpass not re-checked. |
| 12b | **OSMF tile policy** (can a public site use `tile.openstreetmap.org`?) | as above | none | OSMF Tile Usage Policy | "Show OpenStreetMap licence attribution clearly on the map (typically bottom-right)." | The policy does not forbid websites. It requires: a valid `Referer` from browsers (no restrictive Referrer-Policy); a "clear, unique User-Agent" for non-browser clients (no library default); "**Honour server caching headers**" (≥ 7 days if the cache cannot read them); no no-cache headers; **no bulk download / prefetch**; "**Offline use is not permitted**". "Availability is **best-effort**: there is **no SLA or guarantee**". OSMF may block heavy use "without notice". | n/a | operations.osmfoundation.org/policies/tiles/ | **verified**. In short: allowed at low volume with attribution and caching, never as the guaranteed base of a public launch. |
| 13 | **EFFIS burnt areas** (JRC, Copernicus EMS) | WMS `https://maps.effis.emergency.copernicus.eu/effis?LAYERS=modis.ba.season` (also `modis.ba.today`, `modis.ba.week`, `modis.ba.month`). Burnt-area database as shapefile via `https://forest-fire.emergency.copernicus.eu/downloads-instructions` (`…/downloads/data.request.form/effis_layer.zip`). Historic data or raw perimeters via the **Data Request Form**. | None for WMS and downloads. A form for historic or raw extracts. | **CC BY 4.0**: "Copyright (C) European Union, 1995-2025 … content owned by the EU on this website is licensed under the Creative Commons Attribution 4.0 International (CC BY 4.0) licence" (Commission reuse decision of 12 December 2011) | None prescribed beyond "appropriate credit is given and changes are indicated". None prescribed — we use: "© European Union, 1995-2025, EFFIS — European Forest Fire Information System (JRC, Copernicus Emergency Management Service), CC BY 4.0". | Free with credit and an indication of changes. | Rapid Damage Assessment: perimeters updated "twice every day" from MODIS, "one more time, every day" from VIIRS (since 2016), and Sentinel-2 since 2018. **Minimum size:** "fires of about 30 ha or larger" (2003–2018). "Since 2018, the use of Sentinel-2 imagery allows the detection of fires below the 30 ha threshold". Mapped areas are "about 95% of the total area that burns in the EU every year". Purely agricultural fires are not mapped. | forest-fire.emergency.copernicus.eu/applications/data-and-services; …/about-effis/data-license; …/about-effis/technical-background/rapid-damage-assessment | **verified** |
| 14 | **CelesTrak GP orbital elements** | `https://celestrak.org/NORAD/elements/gp.php?CATNR={NORAD_ID}&FORMAT=JSON` (or `NAME=SENTINEL&FORMAT=JSON`, `GROUP=…`). FORMAT values: TLE/3LE, 2LE, XML, KVN, JSON, JSON-PRETTY, CSV. FORMAT "defaults to CSV" since 2026-05-09. Directory check: `https://celestrak.org/NORAD/elements/jsonDir.php` (query at most hourly). | none | **No licence stated.** The site says it "makes these resources freely available to all users". The CelesTrak Usage Policy (Dr T.S. Kelso, updated 2026-11-12) governs access. | None prescribed — we use: "Orbital elements: CelesTrak (celestrak.org), GP data; epoch shown per satellite". | Serve our cached copy. The browser never calls CelesTrak (docs/04 §7). | GP data "updates are once every 2 hours … only download data once per update". Repeats within the window get **HTTP 403**. More than **50 HTTP errors (301/403/404) in 2 h** sends the IP to the firewall. Element epochs observed: 2026-11-11T15:03Z to 2026-11-13T04:42Z, fetched ≈09:50Z. **5-digit catalogue numbers ran out on 2026-07-11.** New objects (e.g. Sentinel-3C = 100690) have **no TLE format**, so use JSON/OMM. | celestrak.org/NORAD/documentation/gp-data-formats.php; celestrak.org/usage-policy.php; one live query of gp.php?NAME=SENTINEL&FORMAT=JSON | **verified** (cadence and endpoint). The terms are a usage policy, not a licence. The fleet is in §3 below. |
| 14b | **CelesTrak GP groups: the satellite catalogue** (fusion phase 3) | `gp.php?GROUP={g}&FORMAT=JSON` for `stations`, `visual`, `gps-ops`, `glo-ops`, `galileo`, `beidou`, `geo`, `resource`, `weather`, `planet`, `sar`, `science`; not `starlink` (its points failed the frame gate, so its file is neither fetched nor published) | none | As row 14: no licence stated; CelesTrak's usage policy | "Orbital elements: CelesTrak (celestrak.org), GP data; each satellite's epoch is shown with it" | `eoatlas.feeds` joins the groups into `catalogue.json` (each object once, with its groups and newest elements), served by the site; a Starlink sample of 2026-11-22 is kept as a test fixture only (`web/src/catalogue/fixtures/`); the browser never calls CelesTrak. One fetcher and one cache serve these and the fleet's elements, so `resource` and `weather` are downloaded once for both. | One download per URL per two-hour update; a run stops at its first failure, keeping the last good answers (50 errors in 2 h is a firewall block). One query of each group on 2026-11-22 ≈07:13Z: 17, 157, 32, 27, 32, 37, 568, 167, 74, 136, 127, 45 objects, **1,340 unique**, 585 kB of JSON, median element age under a day; Starlink 11,203 objects, 4.7 MB. As served: 171 kB (62 kB gzipped). | celestrak.org/usage-policy.php; the queries above | **verified** (sizes and ages on the date; terms as row 14) |
| 15 | **Sentinel-1 orbit files** at `https://step.esa.int/auxdata/orbits/Sentinel-1/` | `…/POEORB/{S1A,S1B,S1C,S1D}/{YYYY}/{MM}/*.EOF.zip` and `…/RESORB/…`. Example: `S1C_OPER_AUX_POEORB_OPOD_20261112T070844_V20261022T225942_20261024T005942.EOF.zip`. | none | Copernicus Sentinel terms (row 4). Not stated on the mirror. | "Copernicus Sentinel data [Year]" (row 4) | as row 4 | **Requirements (SentiWiki):** AUX_PREORB 30 min / 1 m (2D RMS 1σ); **AUX_RESORB 45 min / 10 cm (2D RMS 1σ)**; AUX_MOEORB 31 h / 5 cm (3D RMS 1σ); **AUX_POEORB "timeliness of 20 days" / 5 cm (3D RMS 1σ)**, 26 h per file with 2 h overlap. **Observed on the mirror:** the newest POEORB (generated 2026-11-12) covers 2026-10-22/24, about 20 days old. The newest RESORB (generated 05:25Z) covers up to 05:15Z and was posted 07:00Z, so about 2–3 h on the mirror. **S1A files stop after June 2026.** | step.esa.int/auxdata/orbits/Sentinel-1/ (live directory listings); sentiwiki.copernicus.eu/web/s1-processing | **verified**. **Official?** The mirror is ESA-run (STEP / SNAP auxdata), but SentiWiki states: "The reference for accessing the Sentinel-1 orbit files is on the Copernicus Data Space Ecosystem." Treat step.esa.int as an ESA convenience mirror, not the reference distribution. |
| 16 | **EOX Sentinel-2 cloudless** (EOxCloudless; s2maps.eu now redirects to cloudless.eox.at) | WMTS capabilities `https://tiles.maps.eox.at/wmts/1.0.0/WMTSCapabilities.xml`. Tile (tested, keyless, HTTP 200 image/jpeg): `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/g/{z}/{y}/{x}.jpg`. Layers: `s2cloudless` (2016), `s2cloudless-2017` … `s2cloudless-2025` (each with a `_3857` variant). WMS `https://tiles.maps.eox.at/map?service=WMS&request=GetCapabilities`. | No key observed. Maximum request size 4096 px. | **2016: CC BY 4.0. 2017: CC BY 4.0** (WMTS layer abstract; the licence page names only 2016). **2018–2025: CC BY-NC-SA 4.0.** Commercial use needs the paid "EOX Commercial Attribution-RestrictedUse 1.2 License". | Per year, e.g. "EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2024)". For 2018 the bracket is "(Contains modified Copernicus Sentinel data 2017 & 2018)". For 2016 the licence page says "(… 2016 & 2017)" but the WMTS abstract says "(… 2016)". | 2016/2017: CC-BY. 2018–2025: **non-commercial and share-alike**. No sub-licensing or resale. No implied ESA/EC endorsement. | Annual mosaic, released some months after the year (2024 was announced 2025-03). | cloudless.eox.at/license-non-commercial; cloudless.eox.at/documentation/license; cloudless.eox.at/documentation/usage; live WMTS capabilities and tile | **verified**. **Base-layer decision:** only 2016/2017 are CC-BY. 2018+ would make an NC-SA layer the default view. |
| 17 | **CesiumJS** | npm `cesium` / github.com/CesiumGS/cesium (latest release 1.147, 2026-11-02) | None for the library. A **Cesium ion token** is needed only for ion services. The default `Viewer` base layer is `ImageryLayer.fromWorldImagery()` (ion). | **Apache License 2.0** ("Copyright 2011-2026 CesiumJS Contributors") | Apache NOTICE / LICENSE kept in the bundle. Natural Earth: "Public domain data from Natural Earth", so none required. None prescribed — we use: "Globe: CesiumJS (Apache-2.0); Natural Earth II imagery (public domain)". | Free. Natural Earth is public domain. | n/a | raw.githubusercontent.com/CesiumGS/cesium/main/LICENSE.md; packages/engine/Source/Core/Ion.js ("An ion access token is only required if you are using any ion related APIs. A default access token is provided for evaluation purposes only."); packages/engine/Source/Widget/CesiumWidget.js; Assets/Textures/NaturalEarthII/tilemapresource.xml | **verified**. **NaturalEarthII is usable with no token**: set `baseLayer` to a `TileMapServiceImageryProvider` on `buildModuleUrl("Assets/Textures/NaturalEarthII")`. But it holds **levels 0–2 only** (EPSG:4326, 0.176°/px ≈ 20 km), so it is a fallback, not a town-scale base. |
| 18 | **Mission handbook numbers** | SentiWiki mission pages | none | (Copernicus) | — | — | — | sentiwiki.copernicus.eu/web/s1-mission, /s2-mission, /s3-mission, /s5p-mission | **verified** (see §4) |
| 19 | **Italy area (ISTAT)** | ISTAT | none | — | "Fonte: Istat" | — | — | istat.it/it/files/2020/12/C01.pdf; istat.it/?p=20571; istat.it/non-categorizzato/principali-dimensioni-geostatistiche-e-grado-di-urbanizzazione-del-paese/ | **verified** (see §5) |
| 20 | FloodFusion live (not integrated yet) | github.com/teo-clerk/floodfusion | — | MIT for the code | — | its own trust panel | — | — | n/a |

---

## 2. Major TOM embedding families (resolves docs/01 §2, docs/05 §4, README storage table)

**Grid and fragment size, precisely.** The Major TOM grid has **~10 km spacing**. Each Core
grid cell is one product patch of **1 068 × 1 068 px at 10 m (≈10.7 km)**; Core-S2L2A has 2 245 886
cells. Embeddings are **not per pixel and not per grid cell**. Each is one vector per **fragment**,
cut from the cell with "target overlap: 10%, border_shift: True". The `pixel_bbox` and
`geometry` fields give each fragment's footprint inside its `grid_cell`.

| Dataset (HF `Major-TOM/…`) | Input | Encoder | Width (measured) | Fragment | ≈ per cell | # embeddings | Size | Licence |
|---|---|---|---|---|---|---|---|---|
| Core-S2RGB-SigLIP | S2 **L2A** RGB (×2.5, clipped 0–1) | SigLIP-SO400M-384 (has a text tower) | **1152** | **384×384 px = 3.84 km** | ≈9 | 20 212 974 | 41.3 GB | CC-BY-SA 4.0 |
| Core-S2RGB-DINOv2 | S2 L2A RGB | DINOv2 | **1024** | **224×224 px = 2.24 km** | ≈25 | 56 147 150 | 223.1 GB | CC-BY-SA 4.0 |
| Core-S2L1C-SSL4EO | S2 **L1C** multispectral | SSL4EO-ResNet50-DINO | **2048** | 224×224 px = 2.24 km | ≈25 | 56 147 150 | 252.9 GB | CC-BY-SA 4.0 |
| Core-S1RTC-SSL4EO | S1 RTC | SSL4EO-ResNet50-MOCO | **2048** | 224×224 px | — | 36 748 875 | 332.5 GB | CC-BY-SA 4.0 |
| Core-S2L1C-DeCUR | S2 L1C | DeCUR | **2048** | 224×224 px | ≈25 | 56 147 150 | 342.7 GB | CC-BY-SA 4.0 |
| Core-S1RTC-DeCUR | S1 RTC | DeCUR | not measured | 224×224 px | — | 36 748 875 | — | CC-BY-SA 4.0 |
| Core-S2L2A-MMEarth | S2 L2A | MMEarth | dense map (320, 133, 133), pooled on HF to (320, 13, 13) | whole cell, dense | 1 | — | full size on CREODIAS | CC-BY-SA 4.0 |
| Core-S2L2A-UniverSat (2026) | S2 L2A | UniverSat | **768** | **whole 1068 px cell ≈ 10.7 km**, "no tiling, no overlap" | 1 | 2 245 884 | 6.4 GB | CC-BY-SA 4.0 |
| Core-S1RTC-UniverSat (2026) | S1 RTC | UniverSat | not read | — | — | — | — | CC-BY-SA 4.0 |
| Core-S2*-249k-{SigLIP, DINOv2, FarSLIP, OlmoEarth-Base, Clay-v1_5, SatCLIP} (2026) | ~249k-chip subset, 384×384 px chips | various | SigLIP 1152; OlmoEarth 768; others not read | 384 px chip | subset | ~249k | — | CC-BY-SA 4.0 |
| Core-AlphaEarth-Embeddings (prototype) | AlphaEarth resampled into Major TOM cells | — | 64 | 1068×1068 per cell (+ cell mean `[1,64]`) | 1 | 62 489 cells | — | **CC-BY 4.0** |

(The "≈ per cell" figures are counts divided by 2 245 886 cells.)

---

## 3. Sentinel fleet today (CelesTrak GP JSON, one query 2026-11-13 ≈09:50Z; status from ESA/Copernicus)

| Satellite | NORAD | COSPAR | Element epoch (UTC) | Status today | Status source |
|---|---|---|---|---|---|
| Sentinel-1A | 39634 | 2014-016A | 2026-11-13T04:42 | **Ended operations 29 June 2026**; disposal phase. No orbit files after June 2026. | esa.int "Time to say goodbye to Sentinel-1A" (30 Jun 2026); step.esa.int listing |
| Sentinel-1B | 41456 | 2016-025A | 2026-11-13T03:26 | Not operational. ESA: "suffered a power-system failure in 2021". Mean motion is now 14.996 rev/day against 14.59 nominal, so its orbit has been lowered. | same ESA article; CelesTrak elements |
| Sentinel-1C | 62261 | 2024-235A | 2026-11-13T03:19 | **Operational** | ESA (30 Jun 2026): "Sentinel-1C and Sentinel-1D are performing very well" |
| Sentinel-1D | 66315 | 2025-251A | 2026-11-13T00:51 | **Operational** (launched 4 Nov 2025) | same |
| Sentinel-2A | 40697 | 2015-028A | 2026-11-11T15:03 | **Extension campaign** (tailored operations) "until 31 December 2026", 36° from 2B. Not part of the nominal pair. | sentinels.copernicus.eu (30 Apr 2026); SentiWiki S2 |
| Sentinel-2B | 42063 | 2017-013A | 2026-11-12T17:44 | **Operational** (nominal pair) | SentiWiki S2: "Sentinel-2B and Sentinel-2C are separated by 180°" |
| Sentinel-2C | 60989 | 2024-157A | 2026-11-13T04:38 | **Operational** (nominal pair) | same |
| Sentinel-3A | 41335 | 2016-011A | 2026-11-13T04:08 | **Operational** (OLCI calibration notice 9 Nov 2026) | CDSE news list; SentiWiki S3 |
| Sentinel-3B | 43437 | 2018-039A | 2026-11-13T03:29 | **Operational** | SentiWiki S3 |
| Sentinel-3C | **100690** | 2026-209B | 2026-11-12T03:55 | **Commissioning** (launched with FLEX on Vega-C, 15 Sep 2026). 6-digit ID, so **no TLE**. | SentiWiki S3 ("released into a sun-synchronous orbit at an altitude of approximately 820 km"); ESA press release N°50-2026 (seen in search, not opened) |
| Sentinel-5P | 42969 | 2017-064A | 2026-11-12T20:33 | **Operational** (product improvement switch news 12 Nov 2026) | CDSE news list |
| Sentinel-6A (Michael Freilich) | 46984 | 2020-086A | 2026-11-12T19:40 | **Operational** | CDSE/ESA news tags |
| Sentinel-6B | 66514 | 2025-264A | 2026-11-12T19:41 | Launched Nov 2025, in **tandem / cross-calibration** with 6A. Handover to reference mission **not confirmed**. | eumetsat.int returned 403; search results only |

Sentinel-4 (on MTG-S1) and Sentinel-5 (on MetOp-SG A1) are not catalogued under the name
SENTINEL and were not checked. **Footprint layer:** draw S1C, S1D, S2B, S2C (+ S2A while its
campaign runs), S3A, S3B, S5P. Show S3C as "commissioning".

---

## 4. Mission handbook numbers (resolves docs/03 §1 and Exercise 1)

| Quantity | Docs value | SentiWiki value | Verdict |
|---|---|---|---|
| Sentinel-2 mean altitude | 786 km | "786 km mean altitude", 98.62°, period 100.6 min, 10-day cycle, LTDN 10:30 | correct |
| Sentinel-2 MSI swath | 290 km | "The orbital swath width is 290 km" | correct |
| Sentinel-1 altitude | 693 km | 693 km, 98.18°, 98.6 min, 12-day cycle (per satellite), LTAN 18:00 | correct |
| Sentinel-1 IW swath | 250 km | "250 km" | correct |
| Sentinel-1 IW incidence | 29°–46° | "29.1° - 46.0°" | correct |
| C-band wavelength | 5.55 cm | "5.405 GHz (corresponding to a wavelength of ~5.55 cm)" | correct |
| Sentinel-3 | — | **814.5 km** reference altitude, 98.65°, 100.99 min, **27-day cycle** (385 orbits, 14 + 7/27 per day), LTDN 10:00; S3C ≈820 km at injection | for Exercise 1 |
| Sentinel-5P | — | **≈824 km**, "The orbital cycle is **16 days** (14 orbits per day, 227 orbits per cycle)", LTAN 13:30 | for Exercise 1 (**16 days, not 17**) |

---

## 5. Italy's area (resolves README, docs/01, docs/03, docs/05)

- **302 068 km²**, "esclusa la Repubblica di San Marino e lo Stato della Città del Vaticano"
  (ISTAT, *Annuario Statistico Italiano 2020*, ch. 1).
- **302 073 km²** in ISTAT tables up to the 2019 Annuario and the geostatistics page.
- **302 109.6 km²**: the latest ISTAT figure, the GIS sum of the 7 904 municipalities at
  31 Dec 2021 from the 2021 census *Basi Territoriali* (istat.it/?p=20571).

The docs' $3.02\times10^{5}$ km² is correct to three significant figures. Use 302 109.6 km²
(2021) when more precision is needed. Note that this is *territorial* area, inland waters
included. ISTAT did not give a separate "land only" figure on the pages read.

---

## Share-alike decisions needed (`P8-M0.4`) — facts only, no decision taken

1. **Major TOM (CC-BY-SA 4.0).** Every Major TOM embedding family we plan to use (SigLIP,
   DINOv2, SSL4EO, DeCUR, MMEarth, UniverSat) is CC-BY-SA 4.0. Under CC-BY-SA 4.0, *adapted
   material* we share must carry BY-SA 4.0 or a BY-SA-compatible licence. CC-BY material
   (AlphaEarth) may go *into* a BY-SA work, but not the other way round. A downloadable index or
   aggregated table built from Major TOM vectors is adapted material. The Major TOM
   **AlphaEarth prototype** (`Core-AlphaEarth-Embeddings`) is **CC-BY 4.0**, not SA. Each Major
   TOM vector covers 2.24–3.84 km (10.7 km for UniverSat). Any 100 m product "derived from" them is
   a resampling of a few vectors per cell, which matters for how much of a published layer is
   Major TOM-derived.
2. **OpenStreetMap (ODbL 1.0).** A derived database distributed publicly must be ODbL. A
   produced work needs the attribution notice. The planned 20-class label raster is a database
   derived from OSM. OSM tiles from `tile.openstreetmap.org` have no SLA and may be blocked under
   heavy use.
3. **GBIF CC BY-NC records.** GBIF accepts CC0, CC BY and CC BY-NC. Licences are applied mostly
   at dataset level, and each download carries one `license` value. **Italy today:**
   15 244 538 occurrence records with `country=IT`, of which **CC BY 7 713 528 (50.6 %)**,
   **CC BY-NC 6 380 317 (41.9 %)**, **CC0 1 150 693 (7.5 %)** (live API facet, 2026-11-13).
   Filtering to CC0 + CC BY would discard about 42 % of Italian records before species filtering.
4. **EOX Sentinel-2 cloudless (2018–2025: CC BY-NC-SA 4.0).** This is both non-commercial and
   share-alike. Only the 2016 and 2017 mosaics are CC BY 4.0. It matters only if EOX is the
   default base layer.
5. **Copernicus / CLMS / EFFIS / CAMS / WorldCover / AlphaEarth** are permissive
   (attribution-only), so they force no share-alike.

---

## Corrections to the docs

| Where | Docs say | Correct value | Source |
|---|---|---|---|
| docs/04 §2 row AlphaEarth; docs/04 §6 last bullet | Cloud Storage bucket is **requester pays**, billed to our project | The bucket is **"provider pays" since July 2026**. Anonymous reads work. The in-bucket README still says requester pays (stale). The budget-alert advice no longer applies to bucket reads. | EE catalogue page; live bucket listing |
| docs/04 §2 row AlphaEarth | licence `[NC]` | **CC-BY 4.0**, prescribed string "The AlphaEarth Foundations Satellite Embedding dataset is produced by Google and Google DeepMind." | EE catalogue |
| docs/00 §2, docs/01 §1–2 | AlphaEarth 64-d, 10 m, unit-length `[NC]` / `(verify)` | All three are **verified**: 64 bands A00–A63, 10 m, "The embeddings are unit-length". Inputs on the card: "optical, radar, LiDAR, and other sources" (climate is not named on the card). | EE catalogue |
| MILESTONES P8-M1.1 ("latest available year") | — | Bucket has **2017–2025**. The EE catalogue extent shows 2017–2024 (2025 in EE not confirmed). | bucket listing; EE STAC |
| docs/05 §4 | AlphaEarth "native tiling `(verify)`" | Local **UTM** per image, ≈163 840 m tiles in EE. In GCS, 8192×8192 px COGs per UTM zone. | EE catalogue; GCS README |
| docs/01 §2; README header and diagram | Major TOM "SSL4EO from the multispectral bands" / "Major TOM Core embeddings over Sentinel-2 L2A" | SSL4EO-S2 and DeCUR-S2 use **Sentinel-2 L1C**, not L2A. SSL4EO and DeCUR also exist for **S1 RTC**. Only SigLIP and DINOv2 (RGB), MMEarth and UniverSat use L2A. More families exist than the three named: DeCUR, MMEarth, UniverSat, the 249k subsets (FarSLIP, OlmoEarth, Clay v1.5, SatCLIP) and an AlphaEarth prototype. | HF cards (§2) |
| docs/01 §2, docs/05 §4, docs/07 §2 bridge, README storage row | Major TOM "on its own global grid"; bridge averages AlphaEarth "over each cell's footprint" | Grid cells are ~10 km (1068 px), but **vectors are per fragment: 2.24 km (224 px) or 3.84 km (384 px)**, with 10 % overlap, ≈25 or ≈9 per cell, one scene date each. The bridge must average AlphaEarth over the **fragment `geometry`**, not the grid cell. Widths: SigLIP 1152, DINOv2 1024, SSL4EO 2048. | HF cards, first-rows API |
| docs/04 §2 row TerraMind | licence `(verify)` | **Apache-2.0** | HF model cards |
| docs/04 §2 row CAMS; docs/04 §3 regime table | licence `(verify)` | **CC-BY 4.0** since 2 July 2025 (replaced the Licence to use Copernicus Products). CAMS moves to the "permissive attribution" regime. | ADS catalogue; ECMWF forum |
| docs/00 §9, docs/03 §5 (forecast label) | "look up forecast issue times" | Global CAMS base times **00 and 12 UTC**, 5 days. Europe ensemble once a day, 0–96 h. | ADS form JSON, ADS description |
| docs/04 §2 row EFFIS | auth / licence `(verify)` | **No auth** for WMS/shapefiles (form only for historic data). **CC BY 4.0** (© European Union, 1995-2025). | EFFIS data-license page |
| docs/06 §6 | EFFIS maps fires above a minimum size; "smaller burns are absent" | **≈30 ha** was the MODIS-era threshold (2003–2018). Since 2018 **Sentinel-2 maps fires below 30 ha**, and EFFIS covers ≈95 % of EU burnt area. Small fires are *incompletely* present, not absent. Purely agricultural fires are not mapped. | EFFIS RDA page |
| docs/06 §6, docs/06 §9 | "verify which WorldCover years exist" | **Only 2020 (v100) and 2021 (v200).** An "unchanged land-cover class" can only be tested between 2020 and 2021, not across an arbitrary AlphaEarth year pair. | esa-worldcover.org data access |
| docs/04 §2 row WorldCover | auth / licence `(verify)` | **None** for S3 and Terrascope WMTS. **CC BY 4.0** with the prescribed string. | same |
| docs/04 §2 row Copernicus DEM | auth / licence `(verify)` | **None** on `s3://copernicus-dem-30m`. Free licence. Prescribed "© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 …" string. | CDSE COP-DEM page |
| docs/04 §2 row EGMS; docs/00 §2; docs/03 §6 | EGMS Explorer `[NC]`, login `[NC]`, Ortho `[NC]` | **Verified:** EGMS Explorer, **EU Login**, plus a new **API**. Basic and Calibrated are **5×20 m** LOS points; **Ortho is 100 m**, Vertical + East–West, EPSG:3035. Latest release **2020–2024**. | CLMS EGMS pages |
| docs/05 §4 | EGMS "100 m pan-European grid `(verify its projection)`" | Only **Ortho** is 100 m. Projection **EPSG:3035** (plus UTM codes for outermost regions). Basic and Calibrated are not gridded at 100 m. | CLMS EGMS Ortho page |
| docs/03 §7 | "a year for EGMS updates and for annual embeddings" | EGMS: annual updates, but the newest data are **~16 months old at release** (window ended Dec 2024, release announced 29 Apr 2026). AlphaEarth: the 2025 layer was in GCS by **~29 Jan 2026** (~1 month after year end). | CLMS news; GCS object metadata |
| docs/04 §2 row LiCSAR | auth `(verify)`; licence "Derived works of Copernicus data `[NC]`" | **No auth** (public HTTP). The licence claim is **verified verbatim**. Prescribed acknowledgement string as in row 6. Latency ≤ 2 weeks. | COMET portal |
| docs/04 §2 row Orbital elements; docs/04 §7 | licence `(verify)`; "a few times a day at most" | No licence, only a **usage policy**. GP data are checked **every 2 h**. Download **once per update**. Repeats get 403. More than 50 errors in 2 h gets a firewall block. | CelesTrak usage policy |
| docs/08 §2 table (SGP4 in the browser), docs/03 §4 | elements implicitly TLE | **5-digit catalogue numbers ran out 2026-07-11.** Sentinel-3C is **NORAD 100690** and has no TLE. The API must fetch **JSON/OMM** and the browser SGP4 library must accept OMM with 6-digit IDs. | CelesTrak usage policy banner |
| docs/00 §3 "the Sentinel fleet" | (implicit S1A/S2A/S2B…) | Operational: **S1C, S1D, S2B, S2C, S3A, S3B, S5P, S6A**. S2A is on an extension campaign to 31 Dec 2026. **S1A ended 29 Jun 2026.** S1B is dead. **S3C is commissioning.** S6B is in tandem. | §3 |
| docs/03 §9 (precise orbit product) | accuracy and latency to look up | POEORB **5 cm 3D RMS, 20-day** timeliness. RESORB **10 cm 2D RMS, 45 min** (≈2–3 h on step.esa.int). The reference distribution is **CDSE**, not step.esa.int. | SentiWiki s1-processing |
| docs/03 Exercise 1 | S3/S5P from handbook | S3: 814.5 km, 27-day cycle. **S5P: ≈824 km, 16-day cycle (227 orbits)**, not the often-quoted 17 days. | SentiWiki |
| docs/04 §2 row GBIF ("per record") | licences "per record" | Mostly applied **per dataset** to every record ("In most cases records will still get their dataset-level license"). Each download has one licence field and one DOI. **Italy's NC share is 41.9 %.** | GBIF data blog; live API |
| docs/04 §6, docs/08 (globe base imagery) | hosted imagery needing a client token | CesiumJS's **default `Viewer` uses ion** World Imagery. The bundled **NaturalEarthII needs no token but stops at level 2 (~20 km/px)**. Keyless alternatives: EOX 2016/2017 (CC BY) and Terrascope WorldCover WMTS (CC BY). | Cesium source; EOX; Terrascope |
| docs/03 §1 table (S2, S1 numbers) | `(verify each …)` | **All correct**: 786 km, 290 km, 693 km, 250 km, 29.1–46.0°, 5.55 cm. | SentiWiki |
| README / docs 01, 03, 05 Italy | 3.02×10⁵ km² `(verify against ISTAT)` | **Correct**: 302 068 km² (ISTAT 2020), or 302 109.6 km² (GIS sum, 31 Dec 2021). | ISTAT |

---

## Could not verify

- **AlphaEarth 2025 in the Earth Engine collection.** The bucket has it. The EE catalogue extent
  stops at 2025-01-01 (= 2017–2024). Confirming needs an authenticated EE query.
- **TerraMind parameter counts.** Not stated by the provider. Only the architecture and checkpoint
  sizes are recorded (row 3).
- **Major TOM** Core-S1RTC-DeCUR width (datasets-server job failed). Widths of the 249k
  FarSLIP/DINOv2/Clay/SatCLIP subsets and of S1RTC-UniverSat were not read.
- **GBIF** pages on gbif.org (terms, licensing, citation guidelines) return HTTP 403 to automated
  fetch. The exact citation template and the "download licence = most restrictive" rule were not
  read on the provider page.
- **OSM extract routes** (Geofabrik, Overpass) were not re-checked. The licence, attribution
  guidelines and tile policy were.
- **EGMS "2020-2025" release.** It appears in the Explorer's release selector on 2026-11-13. No
  CLMS news or FAQ found explains it (the planned next window is 2021–2025, due Q4 2026). The EGMS
  reference-point convention for Basic was not read.
- **Sentinel-6B handover** to reference-mission status (eumetsat.int returned 403).
  **Sentinel-3C** launch date is taken from search results of ESA/EC pages and SentiWiki, not from
  the opened press release.
- **Sentinel-2, -3, -5P product timeliness** on CDSE (only Sentinel-1's was read).
- **CAMS** time from forecast base time to availability on ADS. The dataset "References"
  attribution text. The exact ADS token procedure.
- **Copernicus DEM licence document** (linked from CDSE, not opened).
- **Per-dataset CCI licences** (the policy was read; individual dataset records were not).
- **Terrascope** service terms / fair use. The EOX tile-service fair-use policy (none was stated
  on the usage page).
- **Destination Earth current scope** (docs/00 §2 `(verify current scope)`) was not in this
  register's brief and was not checked.
- **SGP4 error growth "predominantly along track"** (docs/03 §4) is a measurement for
  `P8-M3.2`, not a provider fact, so it was not checked here.

## Addendum, 2026-11-13 (found while building the globe)

- **EOX s2cloudless 2017 is not global.** Its `s2cloudless-2017_3857` tiles are blank white south of about 34° N
  (Lampedusa has data; the Libyan coast at zoom 6 returns a 668-byte blank tile; Kenya likewise). The 2016 edition
  (`s2cloudless_3857`, CC BY 4.0 per the WMTS capabilities) is global and is the page's base; 2017 is an optional
  Europe layer. Prescribed attribution, from the capabilities document: "EOxCloudless https://cloudless.eox.at by
  EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016)".
- **NASA GIBS, two layers** (read 2026-11-13 at <https://nasa-gibs.github.io/gibs-api-docs/#data-use-guidance-and-acknowledgements>).
  NASA's data policy is full and open sharing with no usage restriction; the docs ask for this acknowledgement,
  which both layers carry word for word: "We acknowledge the use of imagery provided by services from NASA's
  Global Imagery Browse Services (GIBS), part of NASA's Earth Science Data and Information System (ESDIS)."
  - `VIIRS_NOAA20_CorrectedReflectance_TrueColor`, `GoogleMapsCompatible_Level9`, daily. The browser asks for
    yesterday's UTC date, so the layer is never older than a day and has no fixed data date (`temporal: daily`).
    Seams between orbits and black gaps where the last passes have not arrived are part of the product.
  - `VIIRS_Black_Marble`, `GoogleMapsCompatible_Level8`, the 2016 composite (time `2016-01-01`). Drawn only on the
    night side, so the darkness is live and the lights are nine years old; the layer's caveat says so. Its tiles
    stop at zoom 8 (about 600 m per pixel at the equator), so it fades out between 700 and 350 km camera height,
    before one of its pixels covers more than about two of the screen's, and the night shading lifts over the same
    heights: closer in, a place at night shows the 10 m mosaic, not blurs of light on a black ground
    (`web/src/globe/closeIn.ts`; checked on a 2x screen over Barcelona, 2026-11-16).
  - Not Copernicus: no Sentinel gives a daily true-colour picture of the whole Earth, which is why a NASA product
    is the page's "yesterday" view.
- **Sentinel-2 Collection 1 Level-2A via Element 84 Earth Search, the point card's live 10 m picture**
  (collection metadata read 2026-11-14 at `https://earth-search.aws.element84.com/v1/collections/sentinel-2-c1-l2a`).
  Licence `proprietary`, linked to the Sentinel Data Legal Notice (free, full and open; "Contains modified
  Copernicus Sentinel data" is shown under the picture and in the globe's credits); cite as
  doi:10.5270/S2_-742ikth. Providers: ESA (producer), Sinergise and Element 84 (processors), AWS (host). No key.
  Checked from this machine on 2026-11-14: the STAC search answers a cross-origin POST with
  `Access-Control-Allow-Origin: *`; the files on `e84-earth-search-sentinel-data.s3.us-west-2.amazonaws.com`
  answer byte ranges with 206 and allow the `Range` header from any origin; they are GDAL cloud-optimised GeoTIFFs
  (deflate, predictor 2, nodata 0, every header in the first 16 kB, 1024 px tiles at 10 m and 512 px for the 20 m
  bands and overviews), which `web/src/sentinel2/tiff.ts` reads and refuses anything else.
  What leaves the browser, and only after the visitor presses "See it at 10 m": a box about 20 km across around
  the point, snapped outward to 0.05° (coarser than the old photo's 0.01°), with a 90-day window; then byte
  ranges of the files of that box's scenes (the scene classification layer at a coarse overview for up to six
  days of scenes, then the chosen scene's files for the view on screen: the true-colour file; red (B04) and
  near-infrared (B08) for the vegetation view; shortwave infrared (B12), narrow near-infrared (B8A) and red for the
  infrared view). The requests omit credentials and the referrer and go
  through one counter capped at 40 MB a place on a desktop, 15 MB on a touch screen and 8 MB with Save-Data, and at
  1,000 requests; the whole visit may read four places' worth (160, 60 or 32 MB) before the card asks for a reload.
  A place is searched only after the visitor has stayed on it for 0.4 s, so flicking through places sends nothing
  for those passed over. The consent then covers each place opened during the visit, which the card's privacy line
  states (with the IP address that any request carries), until the visitor presses "Stop sending places".
  "Wider view (60 km)" on the card sends a box three times across instead, only when pressed, and goes back to the
  20 km box for the next place. A box over the 180° meridian keeps its longitudes running on past 180° (UTM reads
  180.05° as −179.95°) and is asked for as two boxes, one each side, its scenes merged by id.
  Neighbouring tiles of one pass (the same `s2:datatake_id`, often in two UTM zones, as T33TTG and T32TQM meet at
  ESRIN) are judged and drawn as one picture: at each of the 48 × 48 mask samples the tile covering most of the box
  decides, the next fills in where it has no pixels, and the picture must still be 80 % clear over half the box.
  Each tile is drawn as its own layer, see-through where it has no pixels (its edge pixels carry their neighbour's
  colour, so the globe's texture filtering fades the edge rather than drawing it dark). A fire's pair is never
  joined: its two pictures must line up pixel for pixel on one tile. At most six tiles are joined and twelve masks
  read a day, and only on a pass name of ESA's form (`GS2C_20261031T100141_011246_N05.13`). Each Level-2A tile is
  corrected for the atmosphere on its own, so two tiles of one moment can differ in haze (at ESRIN on 31 October
  2026, T33TUG's blue is about 40 where T32TQM's is 70): the straight line where they meet is processing, and is
  left as ESA made it. The wider box asks for a page of 72 scenes, since a pass lays about three times as many
  tiles over it; and a day on which no pass covers half the box (the edge of a neighbouring orbit's swath, five of
  the fourteen days over ESRIN's wider box from 21 October) does not count as one of the six days screened, though
  no more than twelve days are looked at.
  Every answer is read no further than it should be (4 MB for a page of scenes, the range's own length for a file
  read, stopped mid-stream if it runs over, and a `Content-Range` naming other bytes is refused), a dropped
  connection is asked again twice, overviews must shrink and pixels must be 5 to 200 m on a plausible UTM grid, and
  no worker job may inflate past 96 MB, whatever the compressed bytes promise.
  Test data: `make s2-oracle` (NETWORK) keeps the first 16 kB and one small tile of the SCL, B12 and TCI files of
  `S2C_T33TTG_20261031T100136_L2A` with histograms decoded by zlib and numpy; `make s2-fixtures` writes the UTM
  reference points with pyproj (Taveuni's two sides each read in both zones, for the date line) and a planted 41 km
  scene over Rome in GDAL's layout for the end-to-end tests, with two one-colour tiles of one pass in zones 33 and
  32 that overlap by 4 km, for the seam.
  Earth Search has no service-level agreement: when it fails, the card says so and shows nothing.
  The views are computed in the browser from the bands' surface reflectance (value × 0.0001 − 0.1 from processing
  baseline 04.00, as each item's `raster:bands` states): NDVI = (B08 − B04) / (B08 + B04), the standard index
  (Rouse et al. 1974), drawn on a ramp from −0.2 to 0.9 that the key draws from the same stops; the infrared view
  is the common B12/B8A/B04 composite with a fixed stretch of reflectance 0 to 0.5 (gamma 1.2), and its key's
  swatches are that stretch of typical reflectances, marked "typical colours". The vegetation view hatches the
  pixels the scene classification layer marks saturated, cast shadow, cloud shadow, cloud (medium or high
  probability) or thin cirrus. Nothing about a view is tuned to the scene, so the same ground draws the same.
  A wildfire's card offers the same picture as a pair, after pressing "See before and after at 10 m": the newest
  clear scene taken since EONET's first report, and the newest clear one of the same tile (`grid:code`) taken 2 to
  60 days before that report (fires are often reported a day or two after they start). Two searches leave the
  browser, each with the same snapped box around the fire's last report and one of the two windows; the second also
  names the after picture's tile (`query: {"grid:code": {"eq": …}}`, which Earth Search honoured when checked on
  2026-11-16), so a box over two or three tiles still finds the one it needs. Then byte ranges of both scenes'
  files. Each answer is checked, not trusted: scenes outside the window asked for, or of another tile or
  projection, are dropped; a place beyond 85° asks nothing; one picture makes at most 1,000 requests. Burn severity is the drop in the normalised burn ratio, NBR = (B8A − B12) /
  (B8A + B12), between the two (dNBR, Key and Benson 2006, *Landscape Assessment*, USDA Forest Service
  RMRS-GTR-164-CD), sorted into their classes on dNBR × 1000 (regrowth below −100, unburned to 99, low from 100,
  moderate-low from 270, moderate-high from 440, high from 660) in the colours of the UN-SPIDER recommended practice.
  Pixels are hatched where either scene's mask has no evidence and left out over water, snow or no data. The burned
  area is counted once over the whole box at 500 × 500 evenly spread points on the 40 m overviews (about 1 to 2 MB
  in all); the card says so, and that the thresholds come from Landsat in western US forests.
  **How the picture is drawn, and what it costs** (measured 2026-11-16, `reports/s2_render.json`, made by
  `web/scripts/ledger/s2-ledger.mjs --repeat 3` on the real archive; NETWORK). Each file tile has one owner among
  the two to four background threads, the one holding the fewest inflated bytes when the tile is first asked for:
  it inflates the tile once, keeps it, and copies out the window each Cesium tile needs, which another thread lays
  into one dense array per file (8-bit for the true-colour file, 16-bit for the bands) and draws from. The value
  under the cursor is inflated ahead of tiles waiting to be drawn. A thread that stays silent for 20 s with work
  waiting is replaced and its work asked again once; after three replacements the card says the threads keep
  stopping, rather than wait for ever. Before this, a tile
  was inflated by whichever thread drew a Cesium tile that needed it, 2.3 to 3.9 times each (ESRIN's vegetation
  view: 37 file tiles, 144 inflations); now once. The true-colour file keeps 0 for no data band by band ("The
  reflectances are coded between 1 and 255, 0 being reserved for 'No Data'", Sentinel Online, *Sentinel-2 MSI
  Definitions*, quoted by ESA's support on forum.step.esa.int/t/38881), so a pixel with any band at 0 is drawn
  see-through. Two TCI files of 13 November 2026 over the coast west of Rome (T32TQL and T33TTF, 56 and 60 % no
  data) held no such partial pixels and no zeros in open water, and their pixels beside the swath's edge were no
  darker than those six pixels in, at every overview: the files have no dark fringe. The fringe was the globe's:
  Cesium mipmaps a 256 px imagery texture (`ImageryLayer._finalizeReprojectTexture`, `LINEAR_MIPMAP_LINEAR` for
  power-of-two textures), so zoomed out, the black of see-through pixels is averaged into the edge. Every
  see-through pixel now carries the colour of the nearest drawn one, its alpha still 0.
  The phone figures come from slowing every thread of the page four times (`duty.mjs`, which stops and resumes
  Chrome's renderer processes): Chrome's own throttle (`Emulation.setCPUThrottlingRate`) slows a page's main thread
  only and answers a worker with "Operation is only supported for pages, not workers" (Chromium 155). On a 5 ms
  task the stop-and-go makes the mean 4.1 to 4.6 times longer but the 95th percentile about 6 times, so the phone's
  tail is pessimistic; the GPU process is not slowed.
  A WebGL2 renderer in the worker (OffscreenCanvas) was built as a prototype (`web/scripts/ledger/gpu-bench.*`, not
  shipped) and drew the same made-up patches as the page's renderer, agreeing to within 1 in every channel of
  3.9 million pixels per view. 95th percentile per tile, CPU against GPU: true colour 3.9 against 3.3 ms on this
  desktop and 17.1 against 15.7 ms on the slowed phone; infrared 7.6 against 3.8 ms and 33.2 against 15.7 ms. The GPU
  spends nearly all its time uploading the patch and reading the tile back, which does not shrink with the view;
  and these are the drawing alone, while the page's own tile times (46 ms p95 for true colour on the slowed phone)
  also lay the pieces into patches, which a GPU would need as well.
  It is not shipped: it gains nothing in true colour, the view every picture opens in; it halves the multi-band
  views only narrowly, on a GPU that the phone emulation leaves at desktop speed; and a tile's drawing is about 1 %
  of the time to a picture (the slowed phone's first ESRIN tile came about 7 s after the press, nearly all of it the
  catalogue, the cloud masks and the network), so a visitor would not see the difference, while a second renderer
  would have to be kept in step with the first and brings its own failures (a lost context, software WebGL slower
  than the CPU path, sharing the GPU with the globe).
  Each case is run three times and each view's tiles pooled; a 95th percentile is given only from 21 tiles, since
  below that the rank it takes is the slowest tile (burn severity's single runs had given 20 and 54 ms over 18
  tiles; pooled over 54 it is 17.1 ms). Pooled p95 per tile, desktop: true colour 8.2 ms, vegetation 10.7,
  infrared 9.8, the fire's split 11.8, burn severity 17.1; slowed phone: 49 to 49.5 ms at ESRIN, 64 ms at
  Tamanrasset. The phone's fire views draw two tiles a run, too few for a percentile.
  Frames stay at the display's 16.7 ms (median) while tiles stream in. The only long tasks after the press are
  Cesium compiling and linking the globe's surface programs when the picture's layers are added, not the
  picture's own code. The ground under the picture used to be cleared by switching off the ground atmosphere and
  the fog, which are compile-time switches of that program, so every tile on screen needed a new one: laying
  ESRIN's true colour linked seven programs. It is now cleared with values the program reads each frame (the
  lighting's fade distances, which also gate the atmosphere, and the fog's density), with the same pixels, and
  laying the picture links three, the variants Cesium itself needs for a new imagery layer. Long tasks over all
  views, first run in a fresh browser against the single run before: 326 → 123 ms on this desktop (only ESRIN's
  first press is left) and 2.28 → 1.50 s on the slowed phone (1.47 and 1.30 s in the next two runs); switching to
  burn severity no longer makes any (127 and 102 ms before).
- **Natural Earth, names and borders drawn by the page** (terms read 2026-11-13 at
  <https://www.naturalearthdata.com/about/terms-of-use/>: "All versions of Natural Earth raster + vector map data
  found on this website are in the public domain"). Files from the project's GitHub mirror,
  `raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/`, fetched 2026-11-13:
  - `ne_10m_populated_places_simple.geojson` → `web/public/data/places.json` (`make places`): 7,342 towns with
    name, country, position (3 decimals) and population. It answers the search box and names clicked points; the
    search runs in the browser, so nothing typed leaves it.
  - `ne_50m_admin_0_boundary_lines_land`, `ne_110m_coastline`, `ne_110m_admin_0_countries` → `basemap.json`
    (`make basemap`): borders quantised to 0.01° (about 1 km) and delta-encoded, country names at Natural Earth's
    label points with its label rank (the long name when it is at most 22 characters). Ocean and sea names are
    placed by hand in `src/eoatlas/basemap.py` for legibility, not as boundaries. Borders are drawn where Natural
    Earth draws them, which the layer card says is not a statement about any dispute.
  - The 110 m coastline is kilometres off when zoomed in, so the page hides it below 3,000 km camera height, where
    the imagery shows the real coast.
- **GIBS reference overlays tried and dropped** (`Reference_Features_15m`, `Reference_Labels_15m`, 2026-11-13).
  Over one session the same tile URL came back as a transparent PNG, an opaque black PNG and HTTP 500 on
  successive requests from a browser, while `curl` got 200 each time. An opaque black tile over the whole Earth
  hides the picture underneath, so the page draws names and borders itself from Natural Earth (above).
- **Terrain Tiles, the 3D relief and clicked heights** (AWS Open Data, `s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png`,
  CORS open, no key; checked 2026-11-13). Terrarium PNGs: height = R·256 + G + B/256 − 32768 m. The page resamples
  them onto Cesium's geographic tiles (65 × 65 heights per tile, Terrarium zoom one finer than the tile, coarser
  towards the poles; no finer than level 12, beyond which Cesium refines the last heightmap). The 3D ground is drawn
  no lower than 0 m so the sea floor does not show through the sea; a clicked point's height is read raw at zoom 12
  (about 38 m per pixel), so the card can say "below sea level". Required attribution, from
  github.com/tilezen/joerd `docs/attribution.md`, is carried word for word in the page's credits (ArcticDEM;
  Geoscience Australia; DGM Österreich; Open Government Licence – Canada; Copernicus EU-DEM; NOAA ETOPO1; INEGI;
  LINZ; Kartverket; Environment Agency; USGS 3DEP, GMTED2010 and SRTM). Resolution is about 30 m on most land and
  about 2 km at sea (ETOPO1).
  - **Open-ocean artefacts at fine zooms** (found 2026-11-13). At 36.5° N 30° W the zoom-12 tile is mostly 0 m with
    vertical stripes down to −13,143 m, and zoom 11 is similar (median 0), while zoom 10 reads a sensible −3,169 m
    median (the real sea floor there is about 3 km down). A clicked point is therefore read at zoom 10 first; at sea
    (deeper than −50 m) that coarse value is kept, and on land or a coast the zoom-12 reading is used unless it
    puts the point more than 50 m under the sea. The point card's "How sure" says so.

- **The partner satellites' status** (read 2026-11-13; `src/eoatlas/orbits/fleet.py`):
  - Terra and Aqua: NASA, "Terra: The End of An Era" (science.nasa.gov, published 29 Dec 2025, updated 20 Mar
    2026): end-of-science activities projected "Terra in February 2027, Aqua in September 2027, and Aura in August
    2028", due to fuel and power; Terra stopped inclination adjustments in 2020 and crossed the equator at 10:15
    by late 2022 instead of 10:30. Both are listed as `extension`, with the projection in their notes.
  - Suomi NPP: NASA Earthdata notice "Suomi NPP Observations Cease November 2, 2026" (issued 7 Aug 2026, updated
    14 Oct 2026): delivery "will cease at 13:00 UTC on November 2, 2026", covering VIIRS, CrIS, ATMS, OMPS and
    CERES. NESDIS names NOAA-21 primary and NOAA-20 secondary. Listed as `ended`, so its footprint is never drawn.
  - Landsat 8 and 9: WMO OSCAR lists Landsat 8 operational (record updated 19 Jan 2026); NASA reports Landsat 9
    completed its five-year design life on 27 Sep 2026 and continues. Both `operational`.
  - Elements: CelesTrak `GROUP=resource` (Landsat 8 and 9, Terra, Aqua) and `GROUP=weather` (NOAA-20, NOAA-21,
    Suomi NPP); `CATNR` takes one number per query, so the job asks for the two groups and keeps fleet members only,
    each query at most once per two hours (answered queries are cached one by one).
- **NASA GIBS daily layers and their dates** (WMTS capabilities `epsg3857/best/1.0.0/WMTSCapabilities.xml`, read
  2026-11-13 ≈20:50Z). Each layer's identifier, matrix set (its deepest zoom) and the newest day then published:

  | Layer id | GIBS layer | Matrix set | Newest day | `lag_days` |
  |---|---|---|---|---|
  | `viirs_true_colour` | `VIIRS_NOAA20_CorrectedReflectance_TrueColor` | Level9 | 13 Nov (partial) | 1 |
  | `viirs_false_colour` | `VIIRS_NOAA20_CorrectedReflectance_BandsM11-I2-I1` | Level9 | 13 Nov (partial) | 1 |
  | `viirs_fires` | `VIIRS_NOAA20_Thermal_Anomalies_375m_All` (WMS; WMTS serves it as vector tiles only) | — | 13 Nov | 1 |
  | `aerosol_depth` | `MODIS_Combined_Value_Added_AOD` | Level6 | 12 Nov | 2 |
  | `sea_temperature` | `GHRSST_L4_MUR_Sea_Surface_Temperature` | Level7 | 12 Nov | 2 |
  | `sea_temperature_anomaly` | `GHRSST_L4_MUR_Sea_Surface_Temperature_Anomalies` | Level7 | 12 Nov | 2 |
  | `rain_rate` | `IMERG_Precipitation_Rate` (daily) | Level6 | 12 Nov | 2 |
  | `sea_ice` | `GHRSST_L4_MUR_Sea_Ice_Concentration` | Level7 | 12 Nov | 2 |
  | `snow_cover` | `VIIRS_NOAA20_NDSI_Snow_Cover` | Level8 | 14 Nov (listed) | 1 |

  A day not yet published answers **HTTP 404** (checked: MUR for 13 Nov and VIIRS for 20 Nov), so each layer holds
  at `today − lag_days`, with a day's margin for the products that arrive about a day late; the page says "latest
  published" whenever the clock is ahead of a layer. A day whose tiles fail is not shown under its name: the old day
  stays, labelled as itself. The fires WMS answered `image/png` with `Access-Control-Allow-Origin: *`, drawing hot
  spots as (240, 40, 40) pixels. Snow uses NOAA-20 rather than MODIS on Terra, which is drifting.
- **What each product is** (read 2026-11-13):
  - MUR v4.1 (PO.DAAC dataset page `MUR-JPL-L4-GLOB-v4.1`): blends nighttime GHRSST L2P SST from AMSR-E (Aqua),
    AMSR2 (GCOM-W1), MODIS (Aqua, Terra), WindSat, AVHRR (NOAA satellites) and in-situ iQuam on a 0.01° grid; ice
    from EUMETSAT OSI SAF. Citation: JPL MUR MEaSUREs Project, 2015, doi:10.5067/GHGMR-4FJ04. `made_by` lists only
    the fleet's Terra and Aqua; the rest are named in the description.
  - IMERG daily (Earthdata tutorial "View IMERG precipitation imagery in Worldview"): the 24-hour-average
    precipitation rate in mm/h; Worldview shows Final when available, else Early.
  - MODIS Combined Value-Added AOD (GIBS layer table): product MCDAODHD from Terra and Aqua, about 2 km imagery from
    10 km retrievals, by the Naval Research Laboratory and the University of North Dakota.
  - VIIRS NDSI snow: the number shown is the Normalised Difference Snow Index × 100 (1–100), not a percentage of
    cover; served on Level8 tiles (about 500 m).
- **GIBS colormaps** (`gibs.earthdata.nasa.gov/colormaps/v1.3/<name>.xml`, fetched by `make legends` into
  `web/public/data/legends.json`): `GHRSST_Sea_Surface_Temperature`, `GHRSST_Sea_Surface_Temperature_Anomalies`,
  `GPM_Precipitation_Rate` (rain and snow maps), `GHRSST_Sea_Ice_Concentration`, `MODIS_NDSI_Snow_Cover`,
  `MODIS_Combined_Value_Added_AOD`. Transparent entries (no data, cloud, night) are left out; a transparent pixel is
  an abstention with the layer's own reason. The value under the cursor matches a tile pixel to a key colour
  exactly (neighbouring bins differ by one level in places, so any tolerance would read a neighbour's label).
  Reading it fetches the tile around the point from GIBS, about 300 km across at zoom 7; the point card says so.
- **ESA WorldCover 2021 class colours** (verified 2026-11-13 against Terrascope WMTS tiles at zoom 11 around Rome:
  every sampled colour, `#006400`, `#ffff4c`, `#fa0000`, `#f096ff`, `#ffbb22`, `#b4b4b4`, `#0064c8`, is in the
  class table in `configs/layers.yaml`).
- **Live Earth events, NASA EONET v3** (docs read 2026-11-13 at <https://eonet.gsfc.nasa.gov/docs/v3>; CORS open, no
  key; the API answers JSON with an `application/rss+xml` content type, which the page ignores).
  - `status=open` alone returned 7,245 events on 2026-11-13, 7,175 of them fire incidents (mostly US IRWIN reports,
    many prescribed burns), most last reported months or years ago: "open" does not mean active. The page asks
    instead for `status=open&days=20&category=severeStorms,wildfires,seaLakeIce` (29 events, 90 kB: 3 storms with
    5–24-report tracks, 17 fires, 9 icebergs with tracks of up to 63 weekly positions) and, separately,
    `status=open&category=volcanoes` (32 eruptions, 22 kB). The docs define `days` as "Limit the number of prior
    days (including today) from which events will be returned"; tracks come back whole.
  - A volcano's single geometry date is the start of the eruption the Smithsonian Global Volcanism Program lists as
    ongoing (Fuego: 2002-01-04; Stromboli: 2022-08-07), so the card says "lists … as erupting since", not "active
    today". Storm magnitudes are `kts` ("Average Max Sustained Winds" in `/api/v3/magnitudes`), fire areas `acres`.
  - Source ids are said in words (`JTWC` → Joint Typhoon Warning Center, `NATICE` → US National Ice Center,
    `SIVolcano` → Smithsonian Global Volcanism Program, `IRWIN`, …); only https links are kept.
- **Live earthquakes, USGS** (`earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson`, CORS open,
  `cache-control: public, max-age=60`; checked 2026-11-13: 114 quakes, largest M 6.4, one with the tsunami flag).
  The summary page states the feeds are "Updated every minute". Only `type: earthquake` is drawn. The tsunami flag
  is described in the card as marking a large quake in an ocean region, not a warning: this is the USGS GeoJSON
  documentation's meaning as remembered, **not re-read this session** (the ComCat event-terms page, fetched without
  JavaScript, lists `tsunami: Integer` with no description).
- **Terms of the two event feeds** (read 2026-11-16). USGS, <https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits>:
  "USGS-authored or produced data and information are considered to be in the U.S. Public Domain", and "we ask that
  proper credit be given", e.g. "Credit: U.S. Geological Survey". NASA EONET, <https://eonet.gsfc.nasa.gov/what-is-eonet>:
  no licence, attribution or citation is stated; its disclaimer says "All EONET metadata and services are intended
  to be used for visualization and general information purposes only". The About page says both, in those words.
- **What the browser sends for events:** three GET requests per visit (two to `eonet.gsfc.nasa.gov`, one to
  `earthquake.usgs.gov`) with no cookies and no referrer, so they carry only the IP address, the user agent and the
  time. The event drawer says the feeds are read by the browser when the page opens.
- **"See it from orbit" timing:** NOAA-20 crosses the equator northbound at about 13:30 local solar time, so the
  daily VIIRS pictures of a place are taken in early afternoon there. The button sets the clock to 13:30 local solar
  time on the UTC day of the event's last report (the day before if that is still ahead of now; yesterday for an
  ongoing eruption), so the globe is lit where the event is and the daily layers show the day of the report.
- **Places worth a look** (`web/src/place/sights.ts`, checked 2026-11-13/14). Each card line is worded no stronger
  than these:
  - Campi Flegrei: a web search on 2026-11-14 returned INGV-based figures for the uplift at Pozzuoli's RITE GNSS
    station since 2005 of about 100 cm by October 2022, 119 cm by December 2023 and 139 cm by June 2024, quoted from
    2024–25 papers whose publisher pages refused automated reading, so the papers themselves were not opened. The
    card's "more than a metre" stays below every one of them. INGV's weekly bulletin was not read.
  - Venice: present ground sinking of about 1–2 mm a year (Lionello et al. and Zanchettin et al., NHESS 21, 2021);
    MOSE first raised on 3 October 2020.
  - Aral Sea: the Kok-Aral dike and dam were finished in 2005 and the North Aral rose sharply within a year (NASA
    Earth Observatory, "World of Change: Shrinking Aral Sea" and "North Aral Sea Recovery"). The globe shows the 2016
    mosaic, so the shore drawn is 2016's.
  - Salar de Uyuni: the ICESat laser altimeter was calibrated against a GPS survey of the salar, flat to within tens
    of centimetres (Bills et al., Remote Sensing of Environment, 2007); its use for checking optical sensors'
    brightness is from Lamparelli et al., "Characterization of the Salar de Uyuni for in-orbit satellite
    calibration", IEEE TGRS 41(6), 2003 (title remembered, not re-read this session).
  - Everest's 8,849 m is the 2020 China–Nepal survey (8,848.86 m). The 3D mesh stops at geographic level 12 with
    65 × 65 heights per tile, a height about every 75 m, so the card's summit reading (8,704 m at 27.988 N, 86.925 E
    on 2026-11-13) is lower than the summit; the card says so.
  - Mont Blanc (about 4,800 m; its height varies with the summit's ice cap), Etna (about 3,300 m; it changes with
    eruptions), the Richat Structure (about 40 km, an eroded dome, not an impact crater), the Nile valley and delta
    (most Egyptians on a few per cent of the land), Palm Jumeirah (built from 2001, about 5 km across) and Rondônia's
    "fishbone" clearing along roads opened from the 1970s are textbook facts; no single source was re-read for them.
  - Greenland's ice edge and an Amazon fire front, both in the plan, were left out: in mid-November the ice edge is
    in polar night or near it, and the Amazon's fire season (August–October) is over, so the daily layers would show
    nothing. Rondônia shows the Amazon's clearing instead, with ESA WorldCover 2021.
- **ESA WorldCover tiles start at zoom 6.** Terrascope's WMTS answered HTTP 400 for every tile at zoom 0–5 on
  2026-11-13 (14 of 14 requested) and 200 from zoom 6; the layer now starts at zoom 6 and is drawn only on terrain
  tiles that fine, so the whole-globe view asks for none of its tiles (checked: 0 requests at 24,500 km).

## Addendum, 2026-11-22 (the calm shell)

- **Inter**, the page's one typeface (phase 1 of docs/plans/2026-11-fusion.md), from the npm package
  `@fontsource-variable/inter` 5.3.0, bundled and served from the site itself: no font host is contacted. Licence:
  SIL Open Font License 1.1, "Copyright 2016 The Inter Project Authors (https://github.com/rsms/inter)" (read in the
  package's LICENSE file, 2026-11-22). The OFL lets the font be bundled with software and served on the web; it may
  not be sold on its own, and the name "Inter" stays the authors'. About credits it.
- **No sky photograph.** Cesium's stock star map, sun and moon are no longer drawn (the landing globe hangs in plain
  black); the real star sky planned for phase 2 will be listed here with its catalogue's terms.

## Addendum, 2026-11-22 (phase 2: ways of looking)

- **Stars: Yale Bright Star Catalogue**, 5th Revised Edition (Hoffleit & Warren 1991), CDS catalogue V/50
  (`https://cdsarc.cds.unistra.fr/ftp/V/50/catalog.gz`). The site serves God's Eye View's pack of it,
  `web/public/data/sky/bright_stars.json`: 9,096 stars (14 without a J2000 position dropped), J2000 RA/Dec to
  0.001°, V magnitude and B−V to 0.01, sha256 `8133cc27…b0` here; God's Eye View records the source file's sha256
  `3dc44b1e…7bed`, fetched 2026-10-19. Terms read at the source on 2026-11-22, the CDS General Terms (last updated
  7 January 2026): "Datasets containing only Public Information are distributed under an Open Licence or ODbL … or
  CC-BY", and datasets "must be cited in any work or product that uses them by including — if available — the DOI …
  as well as the source by mentioning the CDS service that supplied them", for example "CDS/VizieR". The same
  text's ban on commercial use without consent concerns the CDS logos. Credit on the site: "Stars: Yale Bright Star
  Catalogue, 5th Revised Ed. (Hoffleit & Warren 1991), CDS/VizieR V/50." The unit test checks that Sirius
  (101.287°, −16.716°, V −1.46) is the brightest entry.
- **Milky Way: ESO/S. Brunier**, the panorama eso0932a (`https://www.eso.org/public/images/eso0932a/`, 6000 × 3000).
  Licence read at the source on 2026-11-22: ESO's images are under CC BY 4.0 unless noted, photographer credits
  included, and the credit must be shown "in a clear and readable manner … with the wording unaltered". The site
  serves God's Eye View's six cube faces made from it (`milkyway_{px,nx,py,ny,pz,nz}.webp`, 1024² each, 61 kB in
  all). Changes, as CC BY 4.0 asks: resampled, stars removed, two images of Jupiter painted over, blurred (0.4°, 2°
  in the faint glow), reprojected to ICRF cube faces, black level at the median sky (God's Eye View's processing,
  `scripts/build-milky-way.mjs`). The glow stays at J2000; the stars are moved to the date (`sky/precession.ts`), and
  the 0.36° between the two is inside the glow's 0.4° blur. Credit on the site: "Milky Way: ESO/S. Brunier (CC BY
  4.0; stars removed, blurred and reprojected)." The page draws the glow at 40 % under the stars, composed in the
  browser into Cesium's sky box; both files are fetched from the site itself, only when the sky is switched on (the
  Layers list's "Stars and the Milky Way", or console mode), and credited in the globe's data attribution while it
  shows.
- **JetBrains Mono**, console mode's readouts, from the npm package `@fontsource-variable/jetbrains-mono` 5.3.0,
  bundled and served from the site itself, fetched only the first time console mode is turned on. Licence: SIL Open
  Font License 1.1, "Copyright 2020 The JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono)"
  (read in the package's LICENSE file, 2026-11-22). About credits it. Font files are never inlined as data: URIs (the
  page's `font-src 'self'` would block them; `vite.config.ts` keeps fonts as files).
- **Sensor looks** (thermal, night vision, CRT, noir) are styled pictures made from the globe's own colours. They
  measure nothing, show no figures, and the caption says so while one is on.
- **The measured thermal look: VIIRS brightness temperature, band I5** (layer `viirs_brightness_temperature`, checked
  2026-11-22). GIBS WMTS capabilities (`epsg3857/best/1.0.0/WMTSCapabilities.xml`): identifier
  `VIIRS_NOAA20_Brightness_Temp_BandI5_Day`, title "Brightness Temperature (Band I5, Day, VIIRS, NOAA-20)", PNG on
  `GoogleMapsCompatible_Level9`, daily, newest day 2026-11-22, colormap link `colormaps/v1.3/VIIRS_Brightness_Temp_BandI5.xml`.
  GIBS layer metadata (`layer-metadata/v1.0/VIIRS_NOAA20_Brightness_Temp_BandI5_Day.json`): daytime, ascending
  orbit tracks, products `VJ102IMG_NRT` ("VIIRS/JPSS1 Imagery Resolution 6 Min L1B Swath 375m NRT") and `VJ103IMG_NRT`
  from LANCE. NASA LAADS's VIIRS band table (`ladsweb.modaps.eosdis.nasa.gov/missions-and-measurements/viirs/`):
  I5 is an imagery band at 11.45 µm, 1.9 µm wide, used for clouds. The colormap has 255 visible colours, all
  different, for 180–340 K in bins of 0.6–0.7 K written open on the left, `(180.0,180.6]`, and one transparent
  no-data entry. Every colour used in four real tiles of 2026-11-21 (zoom 3 and 9) is one of them; a tile over the
  far north in November is wholly transparent (no daytime pass in the polar night). Licence and acknowledgement as
  the other GIBS layers. The look's plate and the layer's caveat say it is the brightness temperature the sensor
  sees, cloud tops where it is cloudy, not the air's or the ground's temperature.

## Addendum, 2026-11-22 (phase 3: a sky full of satellites)

- **The ISS model**, `web/public/models/iss.glb` (2.95 MB, sha256 `3389baff…`), God's Eye View's reduction of NASA's
  "International Space Station (ISS) (D) (IGOAL)" (`https://science.nasa.gov/3d-resources/international-space-station-iss-d-igoal/`,
  source line "NASA/JSC/Integrated Graphics, Operations, and Analysis Laboratory"; the page states no licence).
  Terms read at the source on 2026-11-22, NASA's Images and Media Usage Guidelines
  (`https://www.nasa.gov/nasa-brand-center/images-and-media/`): NASA material is "generally … not subject to copyright
  in the United States"; "you may use this material for educational or informational purposes"; "NASA should be
  acknowledged as the source of the material"; content "used in a factual manner that does not imply endorsement may
  be used without needing explicit permission". The guidelines do not speak to changes; God's Eye View's are listed in
  THIRD_PARTY_NOTICES.md. Credit on the site (the card while following, and About): "Model: NASA/JSC Integrated
  Graphics, Operations, and Analysis Laboratory, “International Space Station (ISS) (D) (IGOAL)”, reduced by God's Eye
  View; no endorsement by NASA is implied." Never used in a promotional image (og.png is made from the landing page).
- **The Tiangong model**, `web/public/models/tiangong.glb` (0.39 MB), God's Eye View's own work under its MIT licence,
  built in Blender from published dimensions. Credit on the site as above.
- Both files are Draco-compressed with WebP pictures, decoded by Cesium's own Draco worker and WebAssembly from this
  site (the page's `script-src 'wasm-unsafe-eval'` and `worker-src 'self' blob:` already allow it; no CSP change).
  A model is fetched only when its station's card says "Follow it" and it is pressed, never at landing or with the
  stations class switched on (`web/e2e/follow.spec.ts`). Measured on the built page under a `/eoatlas/` base path in
  Chromium on an Intel Arc, 2026-11-22: ready about 1 s (ISS) and 0.5 s (Tiangong) after the press, no
  `securitypolicyviolation`.

## Addendum, 2026-11-22 (phase 4: launches, fires, cyclones)

Each feed is made by the site's scheduled job (`.github/workflows/feeds.yml`, `eoatlas.feeds.cli`), served from the
site, and carries the time it is true for; visitors' browsers contact none of these sources (links in cards are
followed only when pressed). Terms read at the source on 2026-11-22, with a generic User-Agent, no key and no
personal detail in any request. Full gate results: `docs/plans/2026-11-fusion-phase4.md`.

| Feed | Source | Terms, as read | Credit on the site |
|---|---|---|---|
| `launches.json` | The Space Devs, Launch Library 2 (`ll.thespacedevs.com/2.3.0`), two calls a run (upcoming 30, previous 10) of its 15 anonymous calls an hour | FAQ: "You are free to use the data in any way, shape, or form, and share what you create with it. Please refrain from forwarding it without adding value." Attribution encouraged, not required. Images carry their own licences (CC BY-NC 2.0, "Unknown", NASA's guidelines seen): **no image is republished** | "Launch data: The Space Devs, Launch Library 2" |
| `perimeters.json` | NIFC WFIGS, `WFIGS_Interagency_Perimeters_Current` FeatureServer (GeoJSON, up to five pages; the 400 largest perimeters kept) | A liability disclaimer (as is, no warranty); no use restriction | "NIFC / WFIGS" |
| `fires.json` | NASA FIRMS near-real-time global 24-hour CSV files, no key: `firms.modaps.eosdis.nasa.gov/data/active_fire/{noaa-20-viirs-c2,noaa-21-viirs-c2,modis-c6.1}/csv/*_Global_24h.csv`. The Suomi NPP files have held a header only since 12 Nov 2026 and are not read | "NASA supports full and open sharing of data" | "Active fire data: NASA FIRMS (LANCE, ESDIS)" |
| `cyclones-nhc.json` | NOAA NHC `CurrentStorms.json` and the `NHC_tropical_weather_summary` MapServer (layers 5, 6, 7, 10), every run; the layers are asked only while a storm is active | U.S. public domain; NOAA asks that data "not be modified in content and then presented as official government material". The cone's outline is simplified for the globe, so the card and About say NHC's own advisory is the official one | "Tropical cyclone forecasts: NOAA/NWS National Hurricane Center and Central Pacific Hurricane Center" |
| `cyclones-gdacs.json` | GDACS event list and per-event geometry (`gdacs.org/gdacsapi`) | Automatic, "not reviewed by human experts", given as is. robots.txt: one request a minute, between 04:00 and 06:45 UTC; the job runs once a day at 04:07 UTC and its command refuses to ask outside that window | "GDACS (UN OCHA/UNOSAT, EC JRC/ECHO)" |

- **NHC is not yet verified live.** No storm was active on 2026-11-22 (the season ends 30 Nov); the storm layers are
  read as their published schemas describe them and tested with fixtures built from those schemas. The first run
  with an active storm must be looked at before this line is removed.
- **Code taken.** The NHC status and join rules are ported from God's Eye View 0.3.0's `server/providers/cyclones.js`
  (MIT; `docs/fusion/PORTING.md`), as are the FIRMS and perimeter rows listed there. GDACS's reader is new code.
  Nothing God's Eye View published under a non-commercial licence is used.

## Addendum, 2026-11-22 (phase 5, stage 1: clouds every ten minutes, rain every half hour)

Four registry rows read NASA GIBS, a host the site already uses: no new host, no CSP change, nothing at landing (all
four are off until switched on; `web/e2e/frames.spec.ts`). Read on 2026-11-22 with a generic User-Agent and no
personal detail in any request. Full gate results: `docs/plans/2026-11-fusion-phase5.md`.

| Layer id | GIBS layer | Frames | Terms, as read | Credit on the site |
|---|---|---|---|---|
| `goes_east_infrared` (the row; draws 106° W to 50° E) | `GOES-East_ABI_Band13_Clean_Infrared` | every 10 min, about 35–60 min late; no frame around 19:30 UTC most days | NOAA data, NASA GIBS rendering: "NASA supports an open data policy", the GIBS acknowledgement requested | GIBS acknowledgement, "GOES-East and GOES-West data from NOAA; Himawari-9 data from the Japan Meteorological Agency, distributed by NOAA" |
| `goes_west_infrared` (a part; 180° to 106° W) | `GOES-West_ABI_Band13_Clean_Infrared` | as above | as above | GIBS acknowledgement, "GOES-West data from NOAA" |
| `himawari_infrared` (a part; 50° E to 180°) | `Himawari_AHI_Band13_Clean_Infrared` | every 10 min; a frame missing about 02:40 and 14:40 UTC | AWS Open Data registry (`registry.opendata.aws/noaa-himawari`): "Himawari data is produced and managed by JMA. NOAA has rights to distribute this data freely and openly to the public"; attribution requested; no implied endorsement; modified data may not be called original | GIBS acknowledgement, "Himawari-9 data from the Japan Meteorological Agency, distributed by NOAA" |
| `rain_rate_30min` | `IMERG_Precipitation_Rate_30min` (GIBS metadata: the near-real-time product is `GPM_3IMERGHHE`, IMERG Early) | every 30 min, about 6–6.5 h late | NASA open data, the GIBS acknowledgement | GIBS acknowledgement, "GPM IMERG Early Precipitation Rate (half-hourly), NASA Precipitation Processing System" |

- **The frame rule** (`web/src/layers/frames.ts`, used by `globe/useImagery.ts`): the newest frame at or before the
  clock, never newer than now minus the layer's lag (60 min for the clouds, 420 min for the rain), never older than
  its age limit (3 h, 12 h). GIBS answers a missing frame, or one not yet published, with **HTTP 404**, and a time
  between steps with the frame before it. A frame whose tiles fail is marked missing and the one before it shows;
  the key says so ("Frame of 13:30 UTC, 1 h 4 min before the clock (no frame at 13:40)"). A new frame replaces the
  old one only once its tiles have loaded, and the next is asked for only then, so a clock playing fast moves the
  clouds as fast as they load.
- **One picture from three discs.** The three GIBS layers share one colour table (`Clean_Longwave_Infrared_Window_Band`,
  Band 13 brightness temperature in °C, −92 to 57: grey for warm ground and low cloud, colours for cold cloud tops),
  so they are drawn under one switch, one key and one row (`part_of` in `configs/layers.yaml`). Each disc is clipped
  to the longitudes where its satellite is the nearest of the three (`lon_band`: 106° W is halfway between GOES-East
  at 75.2° W and GOES-West at 137.2° W; 180° is within two degrees of halfway between GOES-West and Himawari at
  140.7° E), so no disc's slanted edge covers another's straight-down view. Measured live on 2026-11-22 at 14:50 UTC:
  the three discs met without a visible seam. Europe, Africa and the Indian Ocean are Meteosat's (stage 4).
- **The value under the cursor** reads the disc drawn at the point, by the same exact colour match as the other
  overlays (`layers/value.ts`).
- **GIBS colormaps** now also include `Clean_Longwave_Infrared_Window_Band` (`make legends`).

## Addendum, 2026-11-22 (phase 5, stage 2: the wind file)

| Feed | Source | Terms, as read | Credit on the site |
|---|---|---|---|
| `wind.json` | NOAA GFS 1° forecast on the NOAA Open Data Dissemination bucket `noaa-gfs-bdp-pds` (`gfs.YYYYMMDD/HH/atmos/gfs.tHHz.pgrb2.1p00.fNNN`): the newest cycle whose `f018` inventory exists (looking back up to a day), the `.idx` inventories of `f000` to `f018` three hours apart (seven), and one range request for each of `UGRD` and `VGRD` at "10 m above ground" (about 78 kB each; refused over 512 kB, and refused unless exactly the bytes asked arrive) | Registry page, read 2026-11-22: "NOAA data disseminated through NODD are open to the public and can be used as desired"; attribution requested; "If you modify NOAA data, you may not state or imply that it is original, unaltered NOAA data" | "Contains modified NOAA GFS data (wind rounded to 0.1 m/s)" |

- **Decoded here.** The messages are GRIB2 (grid template 3.0, complex packing with second-order spatial
  differencing, template 5.3). `src/eoatlas/feeds/grib2.py` reads exactly that form and refuses any other; ecCodes is
  not a dependency. It was used once, in a scratch environment, to write down the reference values the tests check.
- **Checked end to end.** The committed sample (`web/public/data/feeds/wind.json`, the 06Z cycle of 22 Nov 2026,
  fetched once at 15:13 UTC, its `f015` and `f018` at 15:28, and built from the saved answers) holds f000 and f006 values equal, point for point, to
  ecCodes' arrays rounded to 0.1 m/s. Row 0 is 90° N and column 0 is 0° E, as `web/src/wind/model.ts` reads them.
- **Eighteen hours ahead.** A cycle is complete about 3 h 40 min after it starts (the `Last-Modified` of the 00Z and
  06Z inventories of 22 Nov: 03:37–03:48 and 09:31–09:36 UTC), and the job runs at 41 minutes past every third hour.
  A file reaching twelve hours ahead would run out about an hour before the next cycle could replace it, and a
  skipped run would leave hours with no wind; eighteen hours keeps the clock's "now" inside the file through one
  skipped run.
- **The file.** 3.1 MB (1.0 MB gzipped): the grid, the cycle (`issued`, also `true_at`) and seven steps of `u` and `v`
  in whole decimetres a second. The job refuses more than 5 MB, a grid other than 360 × 181 from 90° N 0° E, a message
  from another cycle, step, component or height than its place says, and a cycle more than two days old. The
  publish check (`.github/workflows/feeds.yml`) checks the same shape again; `pages.yml` lays the file over the site.
- **Drawn** (stage 3). The page fetches the file only when "Wind at 10 m" is switched on, from this site (no new host;
  the CSP is unchanged), refuses it over 5 MB before parsing it, checks the grid, the steps' times and every value
  as the job does, and keeps the steps as fields of m/s. Between two steps the field is blended in a straight line at
  the clock's time; outside the steps nothing is drawn and the plate says what the forecast covers. While the wind
  shows, the data attribution carries "Wind: contains modified NOAA GFS data (rounded to 0.1 m/s)", and About lists
  the source.

## Addendum, 2026-11-22 (phase 5, stage 4: Meteosat behind its switch)

Two registry rows read **EUMETSAT's view service, EUMETView** (`view.eumetsat.int`, GeoServer WMS 1.3.0, GetMap tiles
in EPSG:3857). It is a **new host**, so each row is `ask_first` (`configs/layers.yaml`): the row names the host before
its switch is pressed, and the page asks the host nothing until the visitor turns a Meteosat row on, then for the rest
of the visit (`web/src/layers/ask.ts`; enforced where the tiles' provider is made and in the cursor's reading). The
CSP's `img-src` and `connect-src` gain `https://view.eumetsat.int`; About's privacy section says when it is asked.
`web/e2e/landing.spec.ts` lists every host the landing page may contact, written out, and fails on any other; it
also checks that the built CSP lets in every tile host in the registry. Read on 2026-11-22 with a generic
User-Agent and no personal detail in any request.

| Layer id | EUMETView layer and style | Frames | Credit on the site |
|---|---|---|---|
| `meteosat_0_infrared` | `mtg_fd:ir105_hrfi` (Meteosat-12, MTG-I1, FCI 10.5 µm, 1 km at nadir), style `mtg_fd_ir105_hrfi_grayscale` | every 10 min; the newest frame 20–30 min after its time (capabilities' `default` at 14:00, 16:17 and 16:28 UTC) | "EUMETSAT Meteosat product {year}, from EUMETView (view.eumetsat.int)", the year of the frame shown |
| `meteosat_iodc_infrared` | `msg_iodc:ir108` (Meteosat-9, SEVIRI 10.8 µm, 45.5° E, 3 km), its only style (`raster`, the bytes as they are) | every 15 min; the newest 28–32 min after its time | as above |

- **Terms.** EUMETSAT Data Policy, "Last amended on 25 November 2025" (the PDF posted in January 2026,
  `www-cdn.eumetsat.int/files/2026-01/45173 - Data_Policy.pdf`), read with its table's two columns apart: "All
  SEVIRI, FCI, IRS and LI Advanced Image Products" are **Core**; an Advanced Image Product includes "visualisations of
  individual channels (e.g. used in Web Map Services)"; Article 5.1: Core data and products are open "on a Free and
  Unrestricted basis under a CC-BY-4.0 licence, regardless of when and how these are made available"; Article 6.3:
  the credit "[Contains modified] EUMETSAT [Meteosat/Metop] [data/product] [Year of publication or distribution]".
  The pictures are shown as EUMETView draws them, so the credit does not say "modified". (The latency rule, Level 1
  data under an hour old being "Recommended", is about numerical data, not these pictures.)
- **Meteosat-12's key, in °C.** EUMETView's grey style maps the picture's 8-bit values linearly, 1 to `#fefefe` and
  255 to `#010101` (its style definition, GetStyles), and its legend (GetLegendGraphic, a picture) prints −80 °C at the
  white end and 30 °C at the black. Three other breakpoints fall on the same line: the colour styles' legends print
  −73, −32 and −22 °C where their definitions break at values 17, 111 and 135 (the line gives −73.1, −32.4, −22.0).
  `eoatlas-legends` derives the key from the style definition and refuses it if the style changes
  (`EUMETView_MTG_IR105_Grayscale` in `legends.json`). The PNGs hold about every other grey, so a reading is given in
  whole degrees; the ends read "≤ −80" and "≥ 30", because anything colder or warmer is drawn as the end (a desert
  at midday is often warmer than 30 °C). A real tile's palette (`web/e2e/fixtures/meteosat-ir105-edge.png`, EUMETSAT
  Meteosat product 2026, CC BY 4.0) holds only greys 1–254 as opaque colours, every one in the key; off the disc it
  is transparent.
- **Meteosat-9's picture has no key.** EUMETView gives `msg_iodc:ir108` only its default raster style, with no
  legend and no stated scale, so the row says only that brighter is colder (a key of typical greys) and reads nothing
  under the cursor.
- **Not one picture with NASA's clouds.** EUMETView draws in its own tables, not GIBS's colour table, so Meteosat's
  rows have their own keys and, like every overlay, replace the others while on.
- **What the service answers.** A time between steps: the nearest frame, with `Warning: 99 Nearest value used`
  (the page asks only whole steps; a frame missing from the archive would come back as its neighbour, and a browser
  cannot read that header, so such a gap shows the nearest frame under the asked time). A time after the newest: HTTP
  200 with an XML exception, which fails as a picture, so the frame is marked missing and the one before it shows.
  Lags in the registry: 35 min (10-min frames) and 40 min (15-min frames).
- **Live run** (2026-11-22, about 16:50 UTC, the built site against the real service): 16 to 75 tiles a view, none
  failed, median 0.3–1.0 s; readings over Europe −18 °C and −43 °C for the 16:10 frame. Again with the CSP scoped to
  `https://view.eumetsat.int/geoserver/`: 52 tiles, no CSP violation, one HTTP 503 from the service.

## Addendum, 2026-11-22 (phase 5, stage 5: what stares at a place, and until when the frames go)

- **The weather satellites staring at a place** ("What is watching this place?" in the point card,
  `web/src/watching/geostationary.ts`). For each geostationary satellite whose pictures the site draws (GOES-West
  137.2° W, GOES-East 75.2° W, Meteosat-12 0°, Meteosat-9 45.5° E, Himawari-9 140.7° E: the nominal longitudes their
  registry rows state, which a vitest checks against `layers.json`), the card gives its elevation in the place's sky,
  its direction and how far off the vertical it sees the place. Geometry on a round Earth (radius 6,371 km, orbit
  radius 42,164 km), good to about a degree (a round Earth's latitude differs from the map's by up to 0.2°, and the
  real radius by up to 21 km, which matters most near the horizon); nothing is fetched. Below 10° a view is called too slanted to use (the plan's
  threshold), judged on the whole degrees the line prints. Checked by hand for Rome: Meteosat-12 40.0° up at 198.4°
  (south-south-west), so 50° off the vertical.
- **Until when a frame layer has a picture** (`frameSpan` in `web/src/layers/frames.ts`): its newest publishable
  frame (now minus its lag, on its step) plus the age a frame may stand for. With a frame layer on and the clock past
  that, the clock's popover says so, as it does for the families ("Nothing at this time from the frames of …, which
  cover times up to 18:40 UTC, 22 Nov 2026"). The archives go back further than their start is known, so a span is
  open backwards. The wind's span (its cycle to 18 hours ahead) arrived with stage 3.

## Addendum, 2026-11-22 (phase 5 verified)

- **How the wind job reads NOAA's bucket, tightened after the phase's security review.** A range is accepted only as
  a 206 whose `Content-Range` names the bytes asked for. A whole-file 200 of the right length, or bytes from
  elsewhere, is refused before it is read. Requests ask for the bytes as stored (`Accept-Encoding: identity`), so
  the byte cap counts what arrives. Live at 18:33 UTC: the bucket answered every range in that form, and the file
  written equalled the one written at 17:17 (the 12Z cycle).
- **The publish check** refuses a feed whose source, licence or attribution is empty or over 500 characters, as the
  page does.

## Addendum, 2026-11-22 (phase 6: evidence stories)

- **No new source and no new host.** A story is built in the page from what the site already reads: NASA EONET's
  events, the FIRMS fire detections, the GDACS and NHC cyclone files, NASA GIBS's geostationary clouds (the one
  `goes_east_infrared` row), the GFS wind file, CelesTrak's orbit elements and Copernicus Sentinel-2 pictures. The
  CSP is unchanged. A story never lists a row that must be asked for first (the Meteosat rows): the story rules refuse
  one, with a test against `layers.json`. Every chapter names its sources and how sure it is (`reported`,
  `measured`, `estimated` or `forecast`), and the rules refuse a source that is not in the registry or the feeds.
- **The 10 m chapters** are the card's own search, box and consent (`web/src/stories/gate.ts`): nothing reaches
  Element 84 before the visitor's yes, and a story left at its question sends nothing (`web/e2e/sentinel2.spec.ts`).
- **Which disc sees a storm** (`web/src/stories/clouds.ts`): GOES-West (137.2° W), GOES-East (75.2° W) or Himawari-9
  (140.7° E), whichever has the storm within its registry band and at most 65° from its sub-satellite point, judged
  on a sphere. Past 65° the picture is too slanted to read, and over Europe, Africa and the Indian Ocean only Meteosat
  sees the storm, so the chapter says so in a sentence instead.
- **A storm's record** is found by the cards' own rule (`web/src/events/match.ts`: its name in the storm's title, its
  last position within 500 km), NHC's before GDACS's, then the nearer. The wind chapter says a tropical cyclone turns
  anticlockwise north of the equator and clockwise south of it, and that GFS's one-degree grid smooths the tightest
  winds near the eye.
- **One orbit** (`web/src/stories/satelliteStory.ts`): the period is the elements' own (2π over the mean motion,
  `web/src/fieldguide/facts.ts`), swept in 20 seconds; the next pass and its words are the card's
  (`web/src/fieldguide/departures.ts`), forecast from the same orbit data.
- **A story in the address** (`#/?story=wildfire:eonet-…`, `storm:eonet-…`, `satellite:<NORAD>`) names an event or a
  satellite, never the visitor's place. About's privacy section says so, and says what a story's 10 m chapter sends.
- **Ported from God's Eye View**: the seek and camera kernel only (`docs/fusion/PORTING.md`, phase 6 rows).

## Addendum, 2026-11-23 (phase 7, stage 1: ships around Finland and the Baltic)

- **Digitraffic marine traffic (AIS)**, Fintraffic. `https://meri.digitraffic.fi/api/ais/v1/locations` (GeoJSON, one
  feature per ship: `mmsi`, coordinates, and `sog`, `cog`, `heading`, `navStat`, `rot`, `posAcc`, `raim`, the report's
  second `timestamp` and `timestampExternal`, when Digitraffic received it, in ms). `?from=<ms>` returns only the
  ships that reported since then. `/api/ais/v1/vessels/{mmsi}` gives a ship's name, call sign, type, destination and
  draught (stage 2).
  - **Licence**, read 2026-11-23 at digitraffic.fi/en/terms-of-service: "Fintraffic's open data is licensed under the
    Creative Commons 4.0 By license. It gives the right to distribute, remix, tweak, and build upon our data, even
    commercially, as long as you credit the source". **Credit**, as the page asks: "Source: Fintraffic / digitraffic.fi,
    license CC 4.0 BY", with a link to the licence and, as the page requires of modified material, a note of the
    change: positions between two reports are drawn along the great circle, and values AIS marks as not available
    are left out. The credit is on screen while ships are drawn (Cesium's credits), and in About and the Layers row.
  - **Access.** The service answers browsers: its preflight allows any origin and the `Digitraffic-User` header.
    Digitraffic asks every client to send that header and has throttled requests without it since 3 Dec 2024 (HTTP
    429). The page sends a generic value that names no one using it. The site's own address goes with every request
    from one site to another (the Origin header), so Digitraffic sees which site asks. The answer carries
    `cache-control: max-age=60`. No limit is published.
  - **Measured 2026-11-23.** One request returned 781 ships, 15.9–32.5° E and 57.7–65.8° N, 326 kB. Reports were
    0.4 minutes old at the newest, 1.6 at the median, over 9 hours at the 90th percentile and 23 hours at the oldest;
    575 were under an hour old. `?from=` two minutes back returned 460 ships in 18 kB. In the sample, 10 ships
    reported 102.2 knots or more (AIS's "that or more"), 4 reported 58–90 knots while moored or at anchor, 2 were
    search-and-rescue aircraft (MMSI 111…, speed in whole knots, 184 for one), 66 gave course 360 and 100 heading 511
    (both "not available"), and 26 gave a seconds field of 60–63: 20 no time, 1 dead reckoning, 5 positioning system
    inoperative.
  - **How it is read** (`web/src/ships/ais.ts`). A record without a 9-digit MMSI, a position on the Earth and a
    received time is skipped and counted, never the whole answer. A vessel's speed of 102.2 knots or more, or over
    60, is unknown; an aircraft's from 1022. Course 360 and heading 511 are unknown, and so is status 15. A ship
    silent for over an hour is not drawn and is let go.
  - **The host.** `meri.digitraffic.fi` is a new host for the browser, so it is asked only while the ships' switch is
    on. The row names it beside the switch before it is pressed. The CSP lets in only its AIS path
    (`https://meri.digitraffic.fi/api/ais/v1/`), and `landing.spec` checks that the landing page never contacts it.
    About's privacy section says what it sees.
- **Not used.** aisstream.io, the world's ships: its page states no terms, licence or rule on republishing, says
  "Direct browser connections are not permitted", and needs a key from an account. OpenSky Network, the world's
  aircraft: its terms page refused to be read (HTTP 403), and its API documentation says it is for research and
  non-commercial purposes.
- **Ported from God's Eye View**: the motion between fixes only (`docs/fusion/PORTING.md`, phase 7 row).

## Addendum, 2026-11-23 (phase 7, stage 2: a ship's card, and following it)

- **A ship's details.** Opening a ship's card asks `https://meri.digitraffic.fi/api/ais/v1/vessels/{mmsi}` once a
  visit, behind the same switch and under the same CSP path, so Digitraffic sees which ship was opened. Its name, call
  sign, destination and the rest are typed in by each ship's crew: they are cleaned of control characters, cut to 40
  characters and shown as text, never as markup. The IMO number is kept only with seven digits, the draught only
  between 0.1 and 25.4 m, the arrival only with a month and a day, and length and beam only from antenna distances
  above zero. A 404 means Digitraffic does not know the ship; the card then shows its MMSI alone.
- **The ring.** The selected ship's ring is as wide as its reported speed times the age of its newest report: how far
  it could have gone since, not where it went, drawn in a pale wash of the ship ink. Between two reports there is no
  ring, since both are known.
- **The link.** `#/?ship=<mmsi>`, nine digits or nothing. Opened while ships are off, it loads only the ships' code from
  this site; the card says ships are off and names meri.digitraffic.fi beside "Turn ships on". Nothing is asked of
  Digitraffic before that press.

## Addendum, 2026-11-23 (phase 7, stage 3: the air scan and the interference map's file)

- **adsb.lol** (`https://api.adsb.lol/v2/lat/{lat}/lon/{lon}/dist/250`), aircraft heard by its community's receivers
  within 250 nautical miles of a point. **Licence**, on its open-data page: "license: ODbL 1.0". `gnss.json` is a
  derived database and is offered under ODbL 1.0, credited "Aircraft data: adsb.lol contributors, ODbL 1.0".
  - **Access.** Without a key, 500 requests a day per address, counted from 00:00 UTC (`x-ratelimit-limit: 500,
    500;w=86400`). There is also a burst limit its headers do not announce: twelve requests a second apart drew a 429
    with `Retry-After: 37` (2026-11-23). It sends no CORS header, so only the job asks it, never a browser. The job
    sends a generic User-Agent (`globe-feed-job/1.0`) that names no person and no project.
  - **The scan.** 18 circles, 8 s apart, every three hours in `feeds.yml` (144 requests a day; at most 432 if it ran
    hourly). They cover 10.59 million km² of Europe and its hot areas (`src/eoatlas/feeds/adsblol.py`).
  - **The classifier**, ported from God's Eye View (`gnss.py`). An aircraft counts as degraded if it reports NIC
    under 7 (unless NIC 0, unknown, with NACp 10 or more), or NACp under 8, or readsb's `gpsOkBefore` flag. Only
    ADS-B versions 1–2, from `adsb_icao` or `mlat`, airborne, with a position at most 60 s old, and only fields the
    aircraft reported itself (not TIS-B or MLAT-derived) count. The NIC and NACp thresholds come from the US ADS-B Out
    minima (14 CFR 91.227(c)), which are not an interference classifier. The rule is God's Eye View's, not validated
    against known events.
  - **The cells.** gpsjam.org's formula and bands: 100 × max(0, degraded − 1) / aircraft, under 2 % low, 2–10 %
    medium, over 10 % high. They are the job's own equal-area hexagons, not H3, and each aircraft is counted once
    across the scan. What the cells show first is low navigation accuracy reported by aircraft. Interference is a
    second, unvalidated reading, since avionics faults report low values too.
  - **Measured, night of 2026-11-23** (01:29 UTC, 12 circles). 226 qualifying aircraft, 17 degraded, along
    north-eastern Turkey's coast, Georgia and near the Syrian border. The median cell held one aircraft at every size
    tried, so the cell size is settled only from a daytime scan.
  - **Measured, day of 2026-11-23, and the cell size** (11:12 UTC, all 18 circles; a first try at 11:10 stopped after
    4 circles on a failed name lookup, so adsb.lol had 22 requests that day). 2,707 qualifying aircraft, 86 degraded.
    The rule, written in the phase 7 plan before the scan was looked at: the smallest of the sizes tried at night at
    which the median occupied cell holds at least 3 aircraft, the fewest with which a cell can leave low without every
    aircraft in it degraded.

    | Edge | Median aircraft per cell | Cells under 3 aircraft |
    |---|---|---|
    | 25 km | 1 | 85 % |
    | 50 km | 2 | 57 % |
    | **75 km (shipped, about 14,600 km²)** | **4** | **38 %** |
    | 100 km | 6 | 26 % |

    At 75 km the night's eastern Black Sea answer still gives two high cells off north-eastern Turkey and Georgia
    (`tests/test_feeds_gnss.py`). The day scan gives 477 cells: 458 low, 9 medium, 10 high. 58 of its 86 degraded
    aircraft report NACp 0, accuracy unknown. An aircraft losing GPS to jamming reports that, and so do avionics that
    give no figure, so one scan cannot tell the two apart. Read with that in mind:
    - Eight high cells run from the Gulf of Finland and Estonia over the Baltic Sea and Poland to Romania, with 2 to
      8 aircraft each. The northern ones sit where interference is widely reported, and five aircraft in four of
      them carry readsb's `gpsOkBefore` flag (a good position lost moments before), the heavy-jamming sign.
    - The two high cells in Germany, near Frankfurt (41 aircraft, 6 degraded) and north of Berlin (7, 2), have only
      NACp 0 among their degraded aircraft and no `gpsOkBefore`. The nine medium cells, over England, Scotland, the
      Netherlands, northern Germany and Bavaria, mix NACp 0 with low integrity figures (NIC 3 to 6, some with NACp
      9–10). Those are more likely avionics than jamming, and none is called a positive. The map says "low
      navigation accuracy reported", and its cell card says an aircraft's own equipment can report low values too.
    - Counting NACp 0 as degraded is God's Eye View's rule (NACp under 8), kept. Whether a cell made only of NACp 0
      should be set apart is written down in the phase 7 plan, not decided from one scan.
    Gathering aircraft across scans, so that a cell's band rests on more than one scan, stays open: one scan cannot
    check it, so it is not built.
  - **The still picture of air traffic** (`aircraft.json`, `src/eoatlas/feeds/aircraft.py`), from the same answers.
    Each aircraft is kept once, with its newest report, and only in the air: `alt_baro` "ground" and every emitter
    category of set C (surface vehicles and obstacles; the night sample's airport vehicles and towers) are left
    out, as is an aircraft with no barometric altitude (not known to be in the air). So are, by readsb's database
    flags, aircraft whose owners asked not to be shown (a privacy ICAO address, or the FAA's LADD list) and military
    ones; they still count, unnamed, in the map. What is kept is what its card says: callsign, ICAO type, barometric
    altitude, ground speed, track, position (to 3 decimals, about 110 m), the report's time, and where the position
    came from (the aircraft's own ADS-B, multilateration or TIS-B). The registration is not kept. A value that does not read as expected (a callsign
    beyond `[A-Z0-9]{1,8}`, a type beyond `[A-Z0-9]{2,4}`) is left out, not published. It is refused, as the map
    is, under half the circles or with answers outside the scan's time; offered under ODbL 1.0 with the same credit.
    The committed sample is the day scan: 2,761 aircraft (55 on the LADD list and 99 military left out), 172.8 kB;
    its map file, at 75 km, is 103.4 kB. The night scan (223 aircraft, 14.6 kB) was the sample before it.
  - **A shorter scan** replaces neither file when the last one is under two hours old and covered more circles (a
    rerun by hand); the two files always come from the same scan.
    Two hours is under the job's three between runs, so the last scheduled file never holds back a fresh scan,
    which the page stops drawing six hours after it.

## Addendum, 2026-11-23 (phase 7, stage 4: the aircraft and the interference map on the globe)

- **No new host.** The page reads `aircraft.json` and `gnss.json` from this site, only once their switch is on or a
  link names an aircraft or a cell (`#/?aircraft=…`, `#/?cell=…`). The CSP is unchanged, and the landing page's list
  of hosts (`web/e2e/landing.spec.ts`) is unchanged.
- **Checked as the publish check does** (`web/src/aircraft/file.ts`, `web/src/gnss/file.ts`): sizes capped before
  parsing (3 MB and 2 MB), every column and cell typed and placed over Europe, ids unique, counts adding up. A file
  that fails is refused whole, and the switch says it did not load.
- **When they are drawn.** The map for six hours after its scan, the aircraft for the job's three, each fading by
  the shared rule for a report that ages; a clock ahead of now counts as now. Outside those hours the clock says
  there is nothing at its time.
- **The credit** "Aircraft: adsb.lol contributors, ODbL 1.0" is on screen while the aircraft are drawn, in the Layers
  rows and cards, and on About.
- **Words.** A cell's card gives what was measured first (aircraft heard, how many reported low accuracy, when),
  then gpsjam.org's band, then the reading as suspected interference, never as fact. An aircraft's card gives what
  its own report said and how far it would have flown since: the mark is where it was heard.

## Addendum, 2026-11-23 (phase 8, stage 1: Finland's road cameras, the list)

- **Source.** Fintraffic's road weather cameras, from Digitraffic's station list
  (`tie.digitraffic.fi/api/weathercam/v1/stations`), one request each run of `feeds.yml` (every three hours), with a
  generic `Digitraffic-User` and User-Agent. **Licence:** CC BY 4.0, credited "Source: Fintraffic / digitraffic.fi,
  license CC 4.0 BY", as for the ships.
- **What is kept** (`cameras.json`, `src/eoatlas/feeds/cameras.py`): each camera's id, its place and road taken from
  its name (`kt51_Inkoo` is road 51, Inkoo; the rest of the station's details would need one request per station),
  its position to 4 decimals, and the ids of the views it takes. Cameras that are not gathering, whose name starts
  "TEST", that lie outside Finland or that take no view are left out. On 2026-11-23: 808 of 810 stations, 2,264
  views, 65 kB.
- **No picture.** The job never fetches a picture; a camera's card asks `weathercam.digitraffic.fi` for the newest
  one when it opens (stage 2). The privacy review is in `docs/plans/2026-11-fusion-phase8.md`.
- **Checks.** Under 200 cameras kept is refused (the last file stays). The publish check types every column, keeps
  each camera in Finland, and lets a view's id be only `C` and seven digits beginning with its camera's id, since it
  is the only part of a picture's address.


## Addendum, 2026-11-23 (phase 8, stages 2 and 3: road cameras on the globe, street photos near a point)

- **A road camera's picture.** A camera's card asks `weathercam.digitraffic.fi/{view id}.jpg` for the view's newest
  picture when it opens, when another view is chosen and when "Newest picture" is pressed; a card opened from a
  shared link waits for a press first. No cookie, no referrer, no cache, a 1 MB cap while it arrives, a JPEG or
  nothing; shown from a blob URL that is let go once off the screen. The request carries no header of its own, so the
  browser sends no preflight: the picture host's GET allows any origin, but its preflight answered with no
  `Access-Control-Allow-Origin` (seen 2026-11-23), and an earlier `Digitraffic-User` header left every card blank.
  Digitraffic says it may throttle requests without that header (HTTP 429); a refused picture is said on the card
  and can be asked again. The time shown is the server's `Last-Modified`
  (held at now if ahead of it, none if before 2000). Nothing asks again on a timer. Same licence and credit as the
  list. The point card names the nearest camera within 15 km from the list, with no request.
- **Street photos.** [Panoramax](https://panoramax.fr), the federation of open street-photo servers.
  - **Search.** `api.panoramax.xyz/api/search?place_position={lon},{lat}&place_distance=0-40&limit=12`, asked by the
    browser only by the point card's "Find street photos" press, the point rounded to 4 decimals. It answers browsers
    (it echoes the `Origin`).
  - **Which pictures are shown.** Only from instances whose terms say faces and number plates are blurred before a
    photo is published (`web/src/streetPhotos/instances.ts`, each entry with its terms' address, the day read and
    the quote). Today that is IGN's (`panoramax.ign.fr`): its terms, read 2026-11-23 at
    `panoramax.ign.fr/api/pages/terms-of-service/fr`, say "Les photos envoyées à Panoramax peuvent comporter des
    visages et des plaques d'immatriculation. Ces données personnelles sont automatiquement floutées lors de l'envoi
    et préalablement à leur diffusion." OpenStreetMap France's terms (English and French, read the same day) say
    nothing about blurring, so its photos, and every other instance's, are links to the photo on its instance.
  - **Pictures.** IGN's thumbnails and screen-sized pictures, from
    `panoramax-storage-public-fast.s3.gra.perf.cloud.ovh.net/derivates/` (it answers browsers with
    `access-control-allow-origin: *`), read by fetch like the cameras' (no cookie, no referrer, no cache, capped, a
    JPEG or nothing) and only at the address worked out from the photo's id; the full-size picture is never asked
    for. One photo per pass (a sequence) is kept, the nearest.
  - **Licences and credit.** Each photo's own: IGN's are under the Licence Ouverte 2.0 (Etalab), many others under
    CC BY-SA 4.0. Each shown photo names its authors (display names only, at most three, as text) and its licence.
  - **Not done.** No face or plate processing of any kind; no photo is kept; no author's other photos or sequence;
    360° photos are shown flat. God's Eye View's street-level and camera code gave ideas only; nothing was ported.

## Addendum, 2026-11-28 (the Layers drawer's small pictures)

- **What they are.** Each row of the Layers drawer shows a 38 px picture of what that row draws: a photograph of this
  app's own globe, taken by `make thumbs` (`web/scripts/layer-thumbs.mjs`) from a local build with that row on and
  whatever would cover it off. The files ship with the site (`web/public/data/thumbs/`, each under 12 kB), are asked for
  only while the Layers drawer is open, and ask no other host; the CSP is unchanged. The drawer names the day they were
  made (`web/src/layers/thumbs.json`) and says the globe shows the newest data.
- **What they show.** The picture rows show the clock's instant 2026-11-25 12:00 UTC (the daily pictures' day). The
  ships are Digitraffic's live AIS at the moment of the run, asked for once from the maintainer's machine as the app
  itself asks; aircraft, the GPS interference cells and the road cameras come from the committed sample feeds, so no
  adsb.lol scan and no camera picture was asked for. The script bars the browser from adsb.lol, OpenStreetMap's tiles,
  every Panoramax host, Element 84 and Digitraffic's camera pictures: a request to one stops the run.
- **Credits.** Each picture is a reduced view of its row's own sources and carries that row's credit and licence, which
  the row names one press deeper, under "What it is, and how sure" (NASA and NOAA open data; CC BY 4.0 for ESA WorldCover, EOX's cloudless mosaics, EUMETSAT
  Meteosat with its year, Digitraffic's ships, Fintraffic's cameras and the sky's ESO/S. Brunier Milky Way and Yale
  Bright Star Catalogue; Natural Earth in the public domain; adsb.lol's ODbL 1.0 data as a produced work). About's
  sources list says the same in one line.
- **The street map's is a drawing.** OpenStreetMap's tile policy forbids keeping or bulk-downloading its tiles, and the
  licence on the tiles' cartography was not checked, so the row's picture is a small drawing in the app's own colours
  (`osm_reference.svg`), not a tile, and the drawer says so.

## Addendum, 2026-12-25 (the close-up detail: Esri World Imagery)

- **Why.** The base mosaic is Sentinel-2 at 10 m and its tiles stop at zoom 15, so coming closer only stretched it.
- **Service.** `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}`, keyless,
  256 px JPEG, `Access-Control-Allow-Origin: *`. The layer asks zooms up to 19, only when the camera is below 16 km.
- **What it serves (checked 2026-12-25).** A real picture at zoom 19 over Barcelona, Rome, Tokyo, Nairobi and rural
  Spain; zoom 17 or 18 over Svalbard, Siberia, the Amazon, the Sahara, Tibet, the Australian outback, Borneo and
  Alaska; zoom 13 over open sea, Greenland's ice and Antarctica. Where it has nothing it answers HTTP 200 with a grey
  "Map data not yet available" picture (2,521 bytes), which the page drops in favour of the level above
  (`web/src/globe/cesium.ts`). The service's description gives 0.3 m in select cities, 0.5 m across the United States
  and parts of western Europe, 1 m elsewhere and 15 m at small scales. Capture dates vary by place and are not shown.
- **Terms: not an open licence.** Esri Master License Agreement. Esri's summary for its ArcGIS Online items
  (<https://www.esri.com/content/dam/arcgisonline/docs/tou_summary.pdf>, "Last Updated: April 21, 2025", read
  2026-12-25): provide attribution to Esri and its data providers; "Use with Esri software and comply with its terms of
  use. If you do not have Esri software, you must purchase an ArcGIS Online subscription" (developers: ArcGIS Location
  Platform); no harvesting, redistributing or self-hosting of basemap tiles; no commercial use of Living Atlas content.
  **This site has no ArcGIS account and uses no key, so its use is outside that condition.** Removing
  the `esri_world_imagery` row (and its code in `web/src/globe/detail.ts`) removes the source.
- **Attribution.** The service's `copyrightText`, read 2026-12-25: "Source: Esri, Vantor, Earthstar Geographics, and
  the GIS User Community" (Vantor is the provider formerly named Maxar), shown on screen with "Powered by Esri" while
  the imagery is drawn.
- **Kept.** Nothing: no tile is committed, cached by the site or photographed for the drawer (its picture is a drawing,
  `esri_world_imagery.svg`).

## Addendum, 2026-12-27 (the close-up detail, asked with an ArcGIS key)

- **What changed.** A site built with `VITE_ARCGIS_API_KEY` asks the same World Imagery at Esri's address for accounts,
  `https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=…`, and never
  at `server.arcgisonline.com`. The registry row's `with_key` holds that address and the caveat that is true of it.
  **A site built without the variable is as the addendum of 2026-12-25 says: no account, no key, outside Esri's
  condition**, and its card and About say so. Which one a site is can be read in its About page.
- **Why this address.** It is the one CesiumJS 1.146 itself uses for World Imagery (`ArcGisMapService.js`), with the key
  as `token`. Esri's pricing page counts its tiles (<https://location.arcgis.com/pricing/>, read 2026-12-27): 2,000,000
  basemap tiles a month free, then $0.15 per 1,000 if pay-as-you-go is on.
- **The key.** Esri: API keys are "typically embedded directly into client applications" and "valid for up to one year"
  (<https://developers.arcgis.com/documentation/security-and-authentication/api-key-authentication/>, read 2026-12-27);
  its best practices ask for allowed referrers, few privileges and a short expiry.
- **When Esri refuses it (checked 2026-12-27 with a wrong token).** HTTP **200** with JSON, `{"error":{"code":498,
  "message":"Token Invalid."…}}`, and code 499 with no token. The picture cannot be read, so the mosaic stays on view and
  is what the plate names, and the row says its tiles are failing. The keyless address is not tried instead.
- **Not checked yet.** Nothing was asked with a real key when this was written: that the zooms, the "Map data not yet
  available" picture and the credit are the same at this address is expected (one service), not measured.

## Addendum, 2026-12-27 (observed flood extents: Copernicus EMS Rapid Mapping)

- **What.** `floods.json`: the areas Copernicus EMS mapped as flooded, one extent per area of interest, from images of
  the last 90 days. Made by the scheduled job (`src/eoatlas/feeds/floods.py`), served from the site; a visitor's browser
  contacts neither EMS nor the mirror (the card's link to the activation is followed only when pressed).
- **Source.** EMS's own vector packages, read through the Portolan mirror on Source Cooperative
  (<https://source.coop/portolan-mirrors/copernicus-ems-rapid-mapping>), which joins them into one GeoParquet file and
  says it follows EMS daily. The page gives the day the mirror was last built beside the time the job last checked it.
- **Coverage: recent activations, not an archive.** The mirror begins at EMSR656 (March 2023) and names packages it
  lacks. EMS itself maps only where an authorised user asked for it, so a flood absent here is not a flood that did not
  happen.
- **Terms.** Free, full and open access, with the source named (Regulation (EU) No 377/2014, Delegated Regulation (EU)
  No 1159/2013). Credit on the site: "Copernicus Emergency Management Service (© European Union)" with the activation's
  id, in the drawer, on the card and in About; the card also gives EMS's own long form.
- **What is read (measured 2026-12-27).** The combined file is 5.77 GB and 4.3 million rows; the job never downloads it.
  It asks for the attributes of recent activations by byte range (about 1.6 MB), the list of areas of interest, and
  then each recent activation's own small file for its shapes. While the mirror's `updated` is unchanged a run asks for
  one 18 kB description and nothing more, except once a day, when it reads everything again.
- **Which rows.** `source_layer` `observedEventA`, product type `DEL`, notation "Flooded area" in either case, image
  after the event. `source_layer` matters: modelled and maximum extents carry the same notation in layers of their own.
- **One extent per area, never added up.** Monitoring products map the same place again, so only the highest
  `monitoring_number` of an area is kept. If that newest delineation maps no flood, the older one is not drawn in its
  place, and the file counts how many areas that is. A later grading (GRA) or first estimate (FEP) is told, not drawn.
- **Trimmed, and it says so.** At most 40 areas (latest images first), 600 patches and 3,000 vertices an area, 60,000 in
  all; the largest patches first, outlines simplified (Douglas-Peucker, a tolerance raised until the area fits) and rounded
  to four decimals. Every area carries its mapped and its drawn hectares and how far an edge may have moved, and the
  card gives the share and that distance. Six areas on 2026-12-27: 155 kB.
- **Not a live measurement.** An extent is what one image showed at one moment. The card gives the image's date and its
  age, an image over 7 days old is drawn fainter with "The water may have gone or moved since", nothing is drawn 90 days
  after its image, and nothing at all once the job has not reached the mirror for 7 days.
- **Not checked yet.** The mirror had not made a scheduled run of its own when this was written (built 2026-12-26,
  05:06 UTC): that it follows EMS daily is what it says, not something measured here.
