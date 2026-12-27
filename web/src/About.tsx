import { TERRAIN_NOTICES } from "./globe/terrainCredits";
import type { Loaded } from "./lib/data";
import type { ElementsFile, LayerRegistry } from "./lib/types";
import { esriHost } from "./layers/arcgis";
import { withYear } from "./layers/ask";
import { CREDIT } from "./sentinel2/credit";
import { ARCGIS_KEY, REPO_URL } from "./site";
import { OriginBadge } from "./ui/OriginBadge";

const API_ON = Boolean(import.meta.env.VITE_API_URL);
/** An attribution that already names its licence as a whole phrase ("… (public domain)") is not followed by it again. */
const named = (attribution: string, licence: string) =>
  new RegExp(`(^|[^\\w])${licence.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^\\w])`, "i").test(attribution);

type Props = { registry: Loaded<LayerRegistry>; elements: Loaded<ElementsFile> };

export default function About({ registry, elements }: Props) {
  return (
    <div className="page">
      <header>
        <h1>About this observatory</h1>
        <p className="lede">
          A public globe of Earth-observation layers, and estimates of its own, in which nothing is shown as more
          certain, more recent or more official than its evidence. Where the evidence is thin, it says
          "not enough evidence here" and shows nothing.
        </p>
        <p>
          New to the globe, or back after a while? The guided tour points at its controls in five short steps.
        </p>
        <a className="tile-button page-action" href="#/?tutorial=1">Replay the guided tour</a>
      </header>

      <h2>How to read a layer</h2>
      <ul>
        <li><OriginBadge origin="official" /> An agency's product as released. Its accuracy is the agency's statement, linked from the layer.</li>
        <li><OriginBadge origin="own-model" /> Estimated here. It carries a trust panel generated from a pre-registered evaluation on held-out places; the panel's numbers are tested against their source.</li>
        <li><OriginBadge origin="forecast" /> A prediction, shown with the time it was issued and the time it is for.</li>
      </ul>
      <p>
        Every layer also states its producer, licence and data date. A layer older than its refresh interval is
        marked stale. Satellite swaths are drawn only while their orbital elements are young enough that the drawing
        is within a tenth of the swath's width of the truth; past that, the swath is withdrawn and the reason shown.
      </p>

      <h2>What is here today, and what is not</h2>
      <p>
        Live today: the globe, the fleet from current orbital elements, the official layers below, live events, each
        place's next satellite passes, its newest clear Sentinel-2 picture read at 10 m from the archive in your
        browser (and a fire's before and after, with how badly it burned), weather in motion (clouds every ten or
        fifteen minutes from five weather satellites, Meteosat's only once you ask; rain every half hour; the wind as
        NOAA's forecast), what is watching any place (the weather satellites staring at it, Galileo overhead, tonight's
        passes), The Lab, and the Arena run on a synthetic world whose answers are planted. Not yet: the embedding
        search, habitat and change layers on real data. They need data exports that have not been made, and each will
        appear only with its trust panel.
      </p>

      <h2>Sources and licences</h2>
      <ul>
        {registry.status === "ready" ? (
          registry.data.layers.map((l) => (
            <li key={l.id}><strong>{l.title}</strong>: {withYear(l.attribution, "")}{named(l.attribution, l.licence) ? "" : ` (${l.licence})`}</li>
          ))
        ) : (
          <li className="muted">{registry.status === "error" ? "The layers' sources could not be loaded; each layer names its own on the globe." : "Loading the layers' sources…"}</li>
        )}
        {elements.status === "ready" && <li><strong>Orbital elements</strong>: {elements.data.attribution}</li>}
        <li>
          <strong>The close-up detail is not open data.</strong> Esri&rsquo;s World Imagery stays Esri&rsquo;s and its
          providers&rsquo;. Esri&rsquo;s terms (<a href="https://www.esri.com/content/dam/arcgisonline/docs/tou_summary.pdf" target="_blank" rel="noopener noreferrer">its
          summary</a>) ask for credit, forbid commercial use and redistributing its tiles, and expect an ArcGIS account
          or Esri software. This site is non-commercial, credits it on screen while it is drawn and keeps none of its
          tiles, {ARCGIS_KEY ? "and asks Esri’s basemap service with the key of an ArcGIS account." : "but asks Esri’s tile service without an account or a key."}
        </li>
        <li>
          <strong>The satellite catalogue</strong>: orbital elements from CelesTrak (celestrak.org), GP data, from twelve
          of its groups, fetched by a scheduled job at most once per two-hour update and served by
          this site. CelesTrak states no licence; its usage policy governs the downloads.
        </li>
        <li>
          <strong>The live 10 m pictures</strong>: {CREDIT} Sentinel data are free, full and open under the Sentinel
          Data Legal Notice; cite as doi:10.5270/S2_-742ikth.
        </li>
        <li>
          <strong>Relief and clicked heights</strong>: <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noopener noreferrer">Terrain
          Tiles</a> on AWS Open Data, with the notices of the elevation data in it (below).
        </li>
        <li>
          <strong>Live events</strong>: NASA's Earth Observatory Natural Event Tracker (EONET). NASA states no licence for
          it; its services are &ldquo;intended to be used for visualization and general information purposes only&rdquo;.
        </li>
        <li><strong>Earthquakes</strong>: the U.S. Geological Survey's earthquake feed, in the U.S. public domain. Credit: U.S. Geological Survey.</li>
        <li>
          <strong>Launches</strong>: Launch data: The Space Devs, Launch Library 2, which asks only that its data be shared with
          something added. Its images carry their own licences and are not shown here.
        </li>
        <li>
          <strong>Fire perimeters</strong>: NIFC / WFIGS, the U.S. interagency wildland fire perimeters, given as they are,
          without warranty.
        </li>
        <li>
          <strong>Observed flood extents</strong>: the delineation maps of the Copernicus Emergency Management Service&rsquo;s Rapid
          Mapping, read from the Portolan mirror on Source Cooperative (data.source.coop), not from EMS itself. Free, full and
          open access, with the source named. Credit: Copernicus Emergency Management Service (© European Union), with each
          extent&rsquo;s activation id, for example EMSR936. Recent activations only, not a complete archive: the source begins at
          EMSR656 (March 2023) and some packages are missing. Operational reference extents, not a live measurement. Changed
          here: each area&rsquo;s newest delineation only, from the last 90 days, its largest patches, outlines simplified.
        </li>
        <li>
          <strong>Fire detections</strong>: Active fire data: NASA FIRMS (LANCE, ESDIS), from VIIRS on NOAA-20 and NOAA-21 and
          MODIS on Terra and Aqua. NASA supports full and open sharing of its data.
        </li>
        <li>
          <strong>Tropical cyclones</strong>: NOAA/NWS National Hurricane Center and Central Pacific Hurricane Center (U.S. public
          domain; drawn here from their files, so not official material: their own advisories are), and GDACS (UN OCHA/UNOSAT,
          EC JRC/ECHO), made automatically and not reviewed by human experts.
        </li>
        <li>
          <strong>Ships</strong>: Source: Fintraffic / digitraffic.fi, license{" "}
          <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC 4.0 BY</a>: the
          AIS reports Digitraffic's coastal receivers hear around Finland and the Baltic. Changed here: positions between
          two reports are drawn along the great circle, and values AIS marks as not available are left out.
        </li>
        <li>
          <strong>Aircraft, and navigation reported by aircraft</strong>: Aircraft data: adsb.lol contributors,{" "}
          <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noopener noreferrer">ODbL 1.0</a>: the
          aircraft adsb.lol's community receivers hear within 250 nautical miles of 18 points over Europe, asked by this
          site's scheduled job every three hours. The two files made from each scan are derived databases, offered under
          the same licence. Changed here: each aircraft once, in the air only, without military aircraft or those whose
          owners asked not to be shown, no registration, positions rounded to about 110 m; for the map, counted into the
          job's own equal-area hexagons in gpsjam.org's bands, with the classifier ported from God's Eye View.
        </li>
        <li>
          <strong>Road cameras</strong>: Source: Fintraffic / digitraffic.fi, license{" "}
          <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC 4.0 BY</a>: the list
          of Fintraffic&rsquo;s road weather cameras in Finland, taken by this site&rsquo;s scheduled job (where each camera is
          and which views it has; its road and place from its name), and each camera&rsquo;s newest picture, asked by your
          browser when its card opens. This site keeps no picture.
        </li>
        <li>
          <strong>Street photos</strong>: Panoramax, the federation of open street-photo servers, asked by your browser when
          you press &ldquo;Find street photos&rdquo; on a point. Each photo is under its own licence (Licence Ouverte 2.0 for
          IGN&rsquo;s, CC BY-SA 4.0 for many others), credited to its authors as its licence asks. Pictures are shown only from
          instances whose terms say faces and number plates are blurred before a photo is published, today IGN&rsquo;s; any
          other photo is a link to it on its instance. This site keeps no photo and does no face or plate processing of its
          own.
        </li>
        <li>
          <strong>Wind</strong>: NOAA's Global Forecast System, through the NOAA Open Data Dissemination program, open to the
          public with attribution requested. Contains modified NOAA GFS data: the wind is rounded to 0.1 m/s, and between
          the forecast's steps it is blended here.
        </li>
        <li>
          <strong>The small pictures in the Layers drawer</strong>: examples photographed from this globe, so from the
          sources above and under their credits; they ship with the site and ask no other host. The street map&rsquo;s and
          the close-up detail&rsquo;s are drawings, not copies of their tiles. The globe itself always shows the newest data.
        </li>
      </ul>
      <p className="small faint">
        Launches, perimeters, flood extents, fire detections, cyclones and the wind are fetched by the site&rsquo;s scheduled jobs and served from this
        site, each file with the time it is true for; your browser never contacts those sources. GDACS is asked once a day,
        in the hours its robots.txt asks for.
      </p>
      <p className="small faint">Terrain Tiles notices: {TERRAIN_NOTICES.join(" ")}</p>
      <p className="small faint">
        Globe: CesiumJS (Apache-2.0), with no Cesium ion services. Propagation: satellite.js (MIT), checked in tests
        against the Vallado-verified Python sgp4 package. Type: Inter (SIL Open Font License 1.1, © The Inter Project
        Authors), and JetBrains Mono for console mode's readouts (SIL Open Font License 1.1, © The JetBrains Mono Project
        Authors), both served from this site. The full source register, with the dates each was read, is
        SOURCES.md in the repository.
      </p>
      <p className="small faint">
        Sensor looks, the star sky's packing, the pass search behind Sky tonight and the two stations&rsquo; models are
        taken from God's Eye View 0.3.0 by Bilawal Sidhu (MIT; <a href="THIRD_PARTY_NOTICES.txt">the licence and what
        was taken</a>). Stars: Yale Bright Star Catalogue, 5th Revised Ed. (Hoffleit &amp; Warren 1991), CDS/VizieR V/50.
        Milky Way: ESO/S. Brunier (CC BY 4.0; stars removed, blurred and reprojected). The ISS model: NASA/JSC Integrated
        Graphics, Operations, and Analysis Laboratory, &ldquo;International Space Station (ISS) (D) (IGOAL)&rdquo;, reduced
        by God&rsquo;s Eye View; no endorsement by NASA is implied. The Tiangong model is God&rsquo;s Eye View&rsquo;s own.
        Each is fetched from this site only when you follow its station.
      </p>

      <h2>This site's code</h2>
      <p>
        The code is free software under the MIT licence; the files it publishes are drawn from the sources above and
        keep their licences.{" "}
        {REPO_URL ? (
          <>The source, the methods and the evaluation protocol are in <a href={REPO_URL} target="_blank" rel="noopener noreferrer">its
          repository</a>.</>
        ) : (
          <>The source, the methods and the evaluation protocol are in its repository, with LICENSE.</>
        )}
      </p>

      <h2>Privacy</h2>
      <p>
        This site sets no cookies and runs no analytics. It keeps a few notes in your browser&rsquo;s own storage, and
        sends them nowhere: that your first visit is over, that the guided tour has ended, which of the
        day&rsquo;s stories you dismissed, whether console mode is on, and, until the tab is closed, that a page reloaded
        itself because its code had not arrived. Clearing this site&rsquo;s data in your browser removes them.
      </p>
      <p>
        GitHub, which serves the site, sees your IP address, as any host does. Opening it, your browser fetches the map
        tiles in view from the layers' hosts (EOX, Terrascope, OpenStreetMap, NASA GIBS) and the relief from Amazon's
        servers, and reads the live events from NASA EONET and the U.S. Geological Survey; each sees your IP address,
        your browser and this site's address, and the tile hosts see which part of the world you look at. Coming closer
        than 16 km over the Sentinel-2 mosaic, your browser also asks Esri ({esriHost(ARCGIS_KEY)}) for sharper
        pictures, without a press, and Esri sees the same{ARCGIS_KEY ? ", with this site’s key, which is the same for every visitor" : ""}; switching &ldquo;Close-up detail&rdquo; off stops that. Meteosat's
        clouds come from EUMETSAT's view service (view.eumetsat.int), which your browser asks only once you turn one
        of Meteosat's rows on, and then for the rest of the visit; it sees the same, and the clock's time you look at.
        Ships come from Digitraffic (meri.digitraffic.fi), which your browser asks only while their switch is on, about
        once a minute while the page is shown; it sees your IP address, the time and this site's address (every request
        from one site to another carries it), but no cookie and nothing of where you look. Opening a ship's card asks it
        for that ship's name and type (once a visit), so it sees which ship you opened. The aircraft and the navigation
        map are this site's own files, made by a scheduled job: turning them on asks no one else. So is the road
        cameras&rsquo; list; opening a camera&rsquo;s card asks Digitraffic (weathercam.digitraffic.fi) for that camera&rsquo;s
        newest picture, and so does choosing another of its views or pressing &ldquo;Newest picture&rdquo;, with no cookie and no
        referrer, so it sees your IP address and which camera and view. A card opened from a shared link waits for a press
        first. Nothing asks it again by itself, and the picture is not kept. &ldquo;Find street photos&rdquo; on a point sends
        that point, rounded to about 10 m, to Panoramax&rsquo;s catalogue (api.panoramax.xyz), which sees it with 40 m around it
        and your IP address; each press is one search, and none is remembered. The photos shown are then read from
        IGN&rsquo;s picture storage, which sees which photos you look at. Links to a photo on its instance open with no
        referrer.
        Clicking a point computes its passes in your browser; its height and the reading of a layer under the cursor come from
        the tiles around it (about 10 km across for the height, narrower away from the equator), so those hosts can
        tell the area, though the point itself is not sent{API_ON ? " to them" : ""}. &ldquo;Use my location&rdquo;
        asks your browser where you are and keeps the answer in the page.
      </p>
      {API_ON && (
        <p>
          This copy of the site uses the observatory's API: opening a point sends its coordinates there, rounded to
          about 1 km first, and they are logged no finer.
        </p>
      )}
      <p>
        {API_ON ? "Beyond that, a" : "A"} place leaves the page only when you ask for its 10 m picture and agree: a box about 20 km across (60 km if
        you widen it), snapped to 0.05°, goes to Element 84 Earth Search, and the parts of the picture you look at are
        read from Amazon's archive. For a fire it is the box around NASA's report of it, a public point. &ldquo;Stop sending places&rdquo; on the card ends that for the visit.
      </p>
      <p>
        A wildfire's story stops at its 10 m chapter and asks the same question in the same words; its yes is the card's,
        for the rest of the visit, and the story's own &ldquo;Stop sending places&rdquo; ends it as the card's does. A yes
        given on a card covers a story's 10 m chapter too: it then shows its pictures without asking again, and says what
        it sent. A story left at its question sends nothing. The storm and satellite stories send no place at all. While a story plays, the
        address names it (its event, or its satellite's number), never your place, so copying the address shares only
        the story.
      </p>
    </div>
  );
}
