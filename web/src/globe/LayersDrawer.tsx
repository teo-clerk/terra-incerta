// The Layers drawer's contents, fetched the first time the drawer opens: the registry's rows, then the sky's and the
// wind's. Kept off the landing page, whose own script has a budget (e2e/landing.spec.ts).

import type { ComponentProps } from "react";
import { SkyRow } from "../sky/SkyRow";
import { WindRow } from "../wind/WindRow";
import { LayerList } from "./LayerList";

type Props = Omit<ComponentProps<typeof LayerList>, "children"> & {
  sky: ComponentProps<typeof SkyRow>;
  wind: ComponentProps<typeof WindRow>;
};

export default function LayersDrawer({ sky, wind, ...list }: Props) {
  return (
    <LayerList {...list}>
      <SkyRow {...sky} />
      <WindRow {...wind} />
    </LayerList>
  );
}
