// Places worth a look: each with one line on why, what to look for once there, an oblique view that shows its
// shape (the 3D relief only shows when the camera looks across the ground), the layers that show it best, and the
// local time to see it at (early afternoon in daylight; night for city lights).
//
// Every claim here is a well-established fact about the place, worded no stronger than the sources (SOURCES.md).

import type { Mode } from "../sentinel2/bands";

export interface Sight {
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** Height of the ground the camera looks at, so mountains are framed from their middle, not sea level. */
  groundM: number;
  why: string;
  look: string;
  /** Where the camera looks from: heading (0 = looking north), pitch (negative = down) and distance. */
  view: { headingDeg: number; pitchDeg: number; rangeKm: number };
  /** Layers switched on when the place is opened (the default sharp mosaic is on already). */
  layers: string[];
  /** Local solar time to set the clock to: 13.5 is early afternoon, when the daily pictures are taken. */
  localHour: number;
  /** The live 10 m picture's view that shows it best, when not true colour. */
  picture?: Mode;
}

const AFTERNOON = 13.5;
const NIGHT = 22;

export const SIGHTS: readonly Sight[] = [
  {
    id: "campi-flegrei", name: "Campi Flegrei", lat: 40.827, lon: 14.139, groundM: 0,
    why: "A volcanic caldera under the western suburbs of Naples. Since 2005 the ground at Pozzuoli has risen by more than a metre, and radar satellites such as Sentinel-1 measure it month by month.",
    look: "The ring of hills is the caldera's rim. Inside it are the round crater lake of Averno and the Solfatara crater, with Pozzuoli on the bay.",
    view: { headingDeg: 290, pitchDeg: -32, rangeKm: 28 }, layers: [], localHour: AFTERNOON,
  },
  {
    id: "etna", name: "Etna", lat: 37.751, lon: 14.994, groundM: 1500,
    why: "Europe's most active volcano, about 3,300 m high. Its lava flows, ash plumes and the swelling of its flanks before an eruption are all watched from orbit.",
    look: "The dark tongues on its flanks are lava flows of different ages, the youngest the blackest. The Valle del Bove is the great horseshoe-shaped scar on its eastern side.",
    view: { headingDeg: 270, pitchDeg: -22, rangeKm: 48 }, layers: [], localHour: AFTERNOON, picture: "infrared",
  },
  {
    id: "venice", name: "Venice lagoon", lat: 45.437, lon: 12.335, groundM: 0,
    why: "A city on more than a hundred islands in a lagoon. It sinks by a millimetre or two a year while the sea rises, and since 2020 the MOSE barriers close its inlets against high tides.",
    look: "Venice is the fish-shaped island in the middle. The long sand barriers of the Lido and Pellestrina keep out the sea, broken by the three inlets where the barriers stand.",
    view: { headingDeg: 10, pitchDeg: -50, rangeKm: 62 }, layers: [], localHour: AFTERNOON,
  },
  {
    id: "mont-blanc", name: "Mont Blanc", lat: 45.833, lon: 6.865, groundM: 2500,
    why: "The highest mountain of the Alps, about 4,800 m, on the border of France and Italy. The snow layer shows where snow lay on the newest whole day of pictures.",
    look: "The Mer de Glace is the long glacier on the north side, flowing down towards Chamonix. Where the newest day saw snow through the clouds, the snow layer lays its 500 m squares over the sharp summer mosaic; under cloud it shows nothing.",
    view: { headingDeg: 160, pitchDeg: -20, rangeKm: 70 }, layers: ["snow_cover"], localHour: AFTERNOON,
  },
  {
    id: "everest", name: "Everest", lat: 27.988, lon: 86.925, groundM: 5500,
    why: "The highest point on Earth, 8,849 m. The 3D relief here is drawn from heights sampled about every 75 m, so the summit pyramid's shape is real but smoothed: the card reads its top a little lower than it is.",
    look: "Everest's summit pyramid stands with Lhotse just to the south. The Khumbu Glacier curls out from between them and runs south-west past Everest Base Camp.",
    view: { headingDeg: 20, pitchDeg: -16, rangeKm: 55 }, layers: [], localHour: AFTERNOON,
  },
  {
    id: "aral-sea", name: "Aral Sea", lat: 45.0, lon: 59.6, groundM: 0,
    why: "Once the world's fourth-largest lake, it has lost most of its water since the 1960s, when the rivers that fed it were diverted to irrigate cotton.",
    look: "The pale ground around the water that is left is the old sea bed, now a desert. The North Aral, behind a dam built in 2005, has partly refilled.",
    view: { headingDeg: 0, pitchDeg: -70, rangeKm: 720 }, layers: [], localHour: AFTERNOON,
  },
  {
    id: "richat", name: "Eye of the Sahara", lat: 21.124, lon: -11.402, groundM: 400,
    why: "Rings about 40 km across in the Mauritanian desert, long taken for an impact crater. It is a worn-down dome of layered rock.",
    look: "The rings are ridges of harder rock left standing as the softer rock between them wore away.",
    view: { headingDeg: 0, pitchDeg: -72, rangeKm: 120 }, layers: [], localHour: AFTERNOON,
  },
  {
    id: "nile-delta", name: "Nile delta at night", lat: 30.6, lon: 31.2, groundM: 0,
    why: "Most of Egypt's people live on the narrow green ribbon of the Nile and its delta, a few per cent of the country's land. At night their lights draw the river.",
    look: "The lights fan out from Cairo to the Mediterranean between the delta's two branches; the desert on either side is dark. The lights are the 2016 night mosaic, not tonight's.",
    view: { headingDeg: 0, pitchDeg: -62, rangeKm: 850 }, layers: [], localHour: NIGHT,
  },
  {
    id: "palm-jumeirah", name: "Palm Jumeirah", lat: 25.112, lon: 55.138, groundM: 0,
    why: "A palm-shaped island about 5 km across, built off Dubai from 2001 with sand dredged from the sea floor.",
    look: "The trunk, the fronds and the crescent breakwater around them. Further out to sea, the islands of The World form a rough map of the continents.",
    view: { headingDeg: 330, pitchDeg: -52, rangeKm: 36 }, layers: [], localHour: AFTERNOON,
  },
  {
    id: "uyuni", name: "Salar de Uyuni", lat: -20.13, lon: -67.49, groundM: 3650,
    why: "The largest salt flat on Earth, high in the Bolivian Andes. It is so flat and so bright that it is used to check satellite instruments: altimeters measure its height, cameras its brightness.",
    look: "The white plain is a crust of salt over brine; the dark patches are islands and the volcanoes around its rim.",
    view: { headingDeg: 0, pitchDeg: -45, rangeKm: 260 }, layers: [], localHour: AFTERNOON,
  },
  {
    id: "rondonia", name: "Rondônia", lat: -10.4, lon: -62.6, groundM: 200,
    why: "Roads were cut into the Amazon rainforest here from the 1970s, and farms spread out from each one: from orbit the cleared land makes a fishbone pattern.",
    look: "With land cover on, tree cover is dark green, grassland yellow and cropland pink: the cleared ground lines the roads.",
    view: { headingDeg: 0, pitchDeg: -60, rangeKm: 420 }, layers: ["worldcover_2021"], localHour: AFTERNOON, picture: "vegetation",
  },
];

export const sightById = (id: string): Sight | undefined => SIGHTS.find((s) => s.id === id);

const DAY_MS = 86_400_000;

/** The latest moment, no later than ``now``, when the local solar time at ``lon`` was ``hour``. */
export function lastLocalTime(now: number, lon: number, hour: number): number {
  const utcHour = (((hour - lon / 15) % 24) + 24) % 24;
  const dayStart = now - (((now % DAY_MS) + DAY_MS) % DAY_MS);
  const today = dayStart + Math.round(utcHour * 60) * 60_000;
  return today <= now ? today : today - DAY_MS;
}

