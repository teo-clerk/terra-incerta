import type { Loaded } from "../lib/data";
import type { ElementsFile } from "../lib/types";
import { AnimalsObservers } from "./toys/AnimalsObservers";
import { CheatMode } from "./toys/CheatMode";
import { FringeCounter } from "./toys/FringeCounter";
import { KappaDial } from "./toys/KappaDial";
import { NoiseSearch } from "./toys/NoiseSearch";
import { StaleOrbit } from "./toys/StaleOrbit";
import { VanishingGreenhouse } from "./toys/VanishingGreenhouse";

type Props = { elements: Loaded<ElementsFile> };

export default function Lab({ elements }: Props) {
  const measured = elements.status === "ready" && elements.data.error_model.source === "measured";
  return (
    <div className="page">
      <header>
        <h1>The Lab</h1>
        <p className="lede">
          Seven toys, one for each way a map can claim more than it knows. Each runs the same formula the
          observatory's tests check, so every number you push around here is the number the globe uses.
        </p>
        {!measured && <p className="small faint">Orbit error model: provisional until it is measured.</p>}
      </header>
      <div className="lab-grid">
        <NoiseSearch />
        <VanishingGreenhouse />
        <KappaDial />
        <CheatMode />
        <AnimalsObservers />
        <StaleOrbit />
        <FringeCounter />
      </div>
    </div>
  );
}
