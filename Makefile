# eoatlas — every target is offline unless its comment says otherwise.
PY      := uv run --no-sync
WEB     := cd web &&

.PHONY: help install test lint cov synth arena-synth lab registry places basemap legends elements feeds event-feeds gdacs-feed s2-fixtures s2-oracle s2-ledger web-install web-test web-build e2e bundle-audit check wind-feed air-feed cameras-feed floods-feed refresh thumbs

help:            ## list targets
	@grep -E '^[a-z0-9-]+:.*##' $(MAKEFILE_LIST) | sed 's/:.*## /\t/'

install:         ## Python env (uv) and web deps (npm ci)
	uv sync --frozen --extra dev
	$(WEB) npm ci

test:            ## offline Python tests
	$(PY) pytest -q

lint:            ## ruff
	$(PY) ruff check src tests

cov:             ## Python tests with coverage (fails under 80 %)
	$(PY) pytest -q --cov=eoatlas --cov-branch --cov-report=term-missing --cov-fail-under=80

synth:           ## build the planted-truth store, correlogram and frozen split in data/synthetic
	$(PY) eoatlas-synth --out data/synthetic

arena-synth:     ## all 14 rows on the synthetic world, then the paired comparisons (needs a committed protocol)
	$(PY) eoatlas-arena run --world synthetic
	$(PY) eoatlas-arena compare --world synthetic

lab:             ## the data behind The Lab and the Arena page (needs data/synthetic and the Arena results)
	$(PY) eoatlas-lab all

registry:        ## validate configs/layers.yaml and compile it for the browser
	$(PY) eoatlas-registry

places:          ## NETWORK: download Natural Earth populated places and write the search index places.json
	$(PY) eoatlas-places

basemap:         ## NETWORK: download Natural Earth borders, coastlines and countries and write basemap.json
	$(PY) eoatlas-basemap

legends:         ## NETWORK: fetch the GIBS colormaps the registry names into web/public/data/legends.json
	$(PY) eoatlas-legends

thumbs:          ## NETWORK: photograph each Layers row on a running build (THUMBS_FROM, default 127.0.0.1:4173; ONLY=id,id retakes some)
	$(WEB) node scripts/layer-thumbs.mjs

s2-fixtures:     ## UTM vectors (pyproj) and the end-to-end COGs for the in-browser Sentinel-2 reader
	$(PY) eoatlas-s2fixtures utm
	$(PY) eoatlas-s2fixtures cogs

s2-oracle:       ## NETWORK: the headers and one tile of three real Sentinel-2 COGs, decoded by zlib and numpy
	$(PY) eoatlas-s2fixtures oracle

s2-ledger: web-build  ## NETWORK: time the live Sentinel-2 picture on the real archive, and the GPU prototype, into reports/s2_render.json
	$(WEB) node scripts/ledger/s2-ledger.mjs --label final --repeat 3
	$(WEB) node scripts/ledger/gpu-bench.mjs

elements:        ## NETWORK: fetch CelesTrak elements (at most once per 2 h) and publish elements.json
	$(PY) eoatlas-elements fetch
	$(PY) eoatlas-elements publish

feeds:           ## NETWORK: ask CelesTrak (each URL at most once per 2 h), write the catalogue feeds and elements.json
	$(PY) python -m eoatlas.feeds.cli celestrak
	$(PY) python -m eoatlas.feeds.cli catalogue
	$(PY) eoatlas-elements publish

event-feeds:     ## NETWORK: ask Launch Library 2 (two calls), NIFC (one to five pages), FIRMS (three files) and NHC; write their feeds
	$(PY) python -m eoatlas.feeds.cli launches
	$(PY) python -m eoatlas.feeds.cli perimeters
	$(PY) python -m eoatlas.feeds.cli fires
	$(PY) python -m eoatlas.feeds.cli nhc

wind-feed:       ## NETWORK: ask NOAA's GFS bucket (seven inventories, fourteen ranges of about 78 kB) and write wind.json
	$(PY) python -m eoatlas.feeds.cli wind

air-feed:        ## NETWORK: ask adsb.lol for 18 circles over Europe, 8 s apart (18 of its 500 keyless requests a day), and write gnss.json and aircraft.json
	$(PY) python -m eoatlas.feeds.cli air
cameras-feed:    ## NETWORK: ask Digitraffic for Finland's road camera list (one request) and write cameras.json; no picture is fetched
	$(PY) python -m eoatlas.feeds.cli cameras

floods-feed:     ## NETWORK: ask the Copernicus EMS mirror whether it was built again; if so read its newest flood extents by byte range and write floods.json
	$(PY) python -m eoatlas.feeds.cli floods

gdacs-feed:      ## NETWORK: ask GDACS, a minute between requests, only between 04:00 and 06:45 UTC (it refuses otherwise)
	$(PY) python -m eoatlas.feeds.cli gdacs

refresh:         ## NETWORK: all the feed targets in one run (feeds, event-feeds, wind, air, cameras, floods, gdacs), then the site's build; on past any failure, one summary row per feed, exit 1 if any failed (GDACS outside its hours is skipped; SKIP=air,gdacs leaves feeds out)
	$(PY) python -m eoatlas.feeds.refresh $(if $(SKIP),--skip '$(SKIP)'); s=$$?; $(WEB) npm run build && exit $$s

web-test:        ## web unit tests and typecheck
	$(WEB) npm run typecheck && npm test

web-build:       ## production bundle in web/dist
	$(WEB) npm run build

e2e: web-build   ## Playwright: the first thirty seconds, the honesty rules, The Lab, the Arena; then a build with a made-up ArcGIS key
	$(WEB) npx playwright test && npm run e2e:key

bundle-audit: web-build  ## fail if any credential name or value from env.template/.env reached web/dist
	$(PY) python scripts/bundle_audit.py web/dist env.template

check: lint cov web-test bundle-audit  ## everything CI runs except e2e
