// The Layers drawer's contents, fetched the first time the drawer opens: the registry's rows, then the sky's, the
// wind's, the ships', the air's and the road cameras'. Kept off the landing page, whose own script has a budget
// (e2e/landing.spec.ts).

import type { ComponentProps } from "react";
import { CamerasRow } from "../cameras/CamerasRow";
import { AirRows } from "../gnss/AirRows";
import { ShipsRow } from "../ships/ShipsRow";
import { SkyRow } from "../sky/SkyRow";
import { listed } from "../layers/choice";
import { jumpsFor } from "../layers/jumps";
import { WindRow } from "../wind/WindRow";
import { LayerJumps } from "./LayerJumps";
import { LayerList } from "./LayerList";

type Props = Omit<ComponentProps<typeof LayerList>, "children"> & {
  sky: ComponentProps<typeof SkyRow>;
  wind: ComponentProps<typeof WindRow>;
  ships: ComponentProps<typeof ShipsRow>;
  jobs: ComponentProps<typeof AirRows> & { cameras: ComponentProps<typeof CamerasRow> };
};

export default function LayersDrawer({ sky, wind, ships, jobs, ...list }: Props) {
  // The bar comes first, a direct child of the scrolling drawer, so it sticks over the whole list.
  return (
    <>
      <LayerJumps jumps={jumpsFor(listed(list.layers).map((l) => l.id))} />
      <LayerList {...list}>
        <SkyRow {...sky} />
        <WindRow {...wind} />
        <ShipsRow {...ships} />
        <AirRows aircraft={jobs.aircraft} gnss={jobs.gnss} />
        <CamerasRow {...jobs.cameras} />
      </LayerList>
    </>
  );
}
