# Third-party notices

Terra Incerta's own code is MIT-licensed (see LICENSE). This file records the code and assets it takes
from other projects, each under its own licence. Data sources and their terms are listed in
SOURCES.md and on the site's About page.

## God's Eye View

- **What:** source code ported module by module into TypeScript. Each ported file starts with a header naming the
  original path; docs/fusion/PORTING.md lists every port and what changed.
- **Version:** 0.3.0, copied on 2026-11-21. The copy had no git history, so no commit can be named.
- **Licence:** MIT, below. It covers the source code only. God's Eye View's bundled data sets keep their own
  terms, and none of them is used here unless listed under "Assets" with its licence.
- **Name:** "God's Eye View" is a trademark of Metaversity LLC. Terra Incerta does not use the name or its logo
  for itself; it appears here only to credit the source of the code.

```
MIT License

Copyright (c) 2026 Bilawal Sidhu

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Assets taken from God's Eye View

Each one is listed with its own licence and credit (copied 2026-11-22; terms read at their sources, SOURCES.md):

| Asset | Licence | Credit |
|---|---|---|
| `web/public/data/sky/bright_stars.json`: God's Eye View's pack of the Yale Bright Star Catalogue, 5th Revised Ed. (9,096 stars) | The catalogue: CDS public-information terms (open licence, ODbL or CC BY, with citation); the packing: MIT, above | "Yale Bright Star Catalogue, 5th Revised Ed. (Hoffleit & Warren 1991), CDS/VizieR V/50" |
| `web/public/data/sky/milkyway_{px,nx,py,ny,pz,nz}.webp`: six cube faces of the Milky Way glow | CC BY 4.0 (ESO); changes: resampled, stars removed, two images of Jupiter painted over, blurred, reprojected to ICRF cube faces | "Milky Way: ESO/S. Brunier (CC BY 4.0; stars removed, blurred and reprojected)" |
| `web/public/models/iss.glb` (copied 2026-11-22): NASA's model of the International Space Station, reduced by God's Eye View (Draco geometry, WebP pictures; the mirror image in NASA's file undone) | NASA's media usage guidelines: NASA content is "generally … not subject to copyright in the United States", may be used for informational purposes with NASA acknowledged as the source, and must not imply endorsement; God's Eye View's reduction: MIT, above | "Model: NASA/JSC Integrated Graphics, Operations, and Analysis Laboratory, “International Space Station (ISS) (D) (IGOAL)”, reduced by God's Eye View; no endorsement by NASA is implied." The model shows the agencies' marks as NASA drew them; they imply no endorsement by NASA or any partner. Never used in promotional images (og.png). |
| `web/public/models/tiangong.glb` (copied 2026-11-22): God's Eye View's own model of the Tiangong station, built in Blender from published dimensions | MIT, above | "Model: God's Eye View's own model of Tiangong, built from published dimensions (MIT)." |

## Data files published with the code

The MIT licence covers the code. These files keep their sources' terms (each feed file also carries its own `source`,
`licence` and `attribution`):

| Files | Terms | Credit |
|---|---|---|
| `web/public/data/feeds/gnss.json`, `web/public/data/feeds/aircraft.json` | **Open Database License (ODbL) 1.0**, https://opendatacommons.org/licenses/odbl/1-0/. Both are databases derived from adsb.lol's and are offered under the same licence: a database made from them and shared must be ODbL too | Aircraft data: adsb.lol contributors, ODbL 1.0 |
| `web/public/data/elements.json`, `web/public/data/feeds/catalogue.json`, `web/src/catalogue/fixtures/starlink.json` | No licence is stated by the source, which "makes these resources freely available to all users" under its usage policy (https://celestrak.org/usage-policy.php). Ask CelesTrak, not this repository, for current elements | Orbital elements: CelesTrak (celestrak.org), GP data |
| `web/public/data/feeds/launches.json` | Free to use in any form, by the provider's FAQ | Launch data: The Space Devs, Launch Library 2 |
| `web/public/data/feeds/perimeters.json` | As is, without warranty; no restriction on use stated | NIFC / WFIGS |
| `web/public/data/feeds/fires.json` | NASA: full and open sharing of data | Active fire data: NASA FIRMS (LANCE, ESDIS) |
| `web/public/data/feeds/cyclones-nhc.json`, `web/public/data/feeds/wind.json` | U.S. public domain; modified here (simplified outlines, rounded winds) | NOAA/NWS National Hurricane Center; NOAA Global Forecast System |
| `web/public/data/feeds/cyclones-gdacs.json` | As is, automatic, not reviewed by human experts | GDACS (UN OCHA/UNOSAT, EC JRC/ECHO) |
| `web/public/data/feeds/cameras.json` | CC BY 4.0 | Source: Fintraffic / digitraffic.fi, license CC 4.0 BY |
| `web/src/sentinel2/fixtures/real/*` | Copernicus Sentinel terms: free, full and open, with the credit | Contains modified Copernicus Sentinel data 2026 |
| `web/public/data/places.json`, `web/public/data/basemap.json` | Public domain | Made with Natural Earth |
| `web/public/og.png` | The imagery in it: NASA GIBS, open; EOxCloudless 2016, CC BY 4.0 | written in the picture |

## Fonts

The built site serves Inter (Copyright 2016 The Inter Project Authors, https://github.com/rsms/inter) and JetBrains
Mono (Copyright 2020 The JetBrains Mono Project Authors, https://github.com/JetBrains/JetBrainsMono), both unmodified
from their npm packages under the SIL Open Font License 1.1, https://openfontlicense.org. The font files are not in
the repository.
