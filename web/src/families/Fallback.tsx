// What a phase 4 family shows before its code has arrived, or when its code or file failed (fusion phase 4): its
// drawer section's heading with one status line kept mounted (so each change is announced) and "Try again"; and, for
// a link to one of its records, a card that says the record could not be shown and why, rather than nothing.

import { Card } from "../ui/Card";

type Load = { state: "loading" } | { state: "failed"; message: string };

export function FamilyDrawerStub({ id, title, what = title.toLowerCase(), load, onRetry }: {
  id: string; title: string; what?: string; load: Load; onRetry: () => void;
}) {
  return (
    <section aria-labelledby={id}>
      <div className="event-group-head">
        <span aria-hidden="true" />
        <h3 id={id} className="drawer-h">{title}</h3>
      </div>
      <p className="drawer-note" role="status">
        {load.state === "loading" ? `Loading the ${what} from this site…` : `The ${what} did not load (${load.message}).`}
      </p>
      {load.state === "failed" && <div className="card-actions"><button type="button" className="tile-button" onClick={onRetry}>Try again</button></div>}
    </section>
  );
}

export function FamilyUnavailable({ kicker, message, onRetry, onBack, onClose }: {
  kicker: string; message: string; onRetry: () => void; onBack: (() => void) | null; onClose: () => void;
}) {
  return (
    <Card cardKey={`unavailable-${kicker}`} kicker={kicker} title="Not shown" onBack={onBack} onClose={onClose}
      sub={`The file this link needs did not load (${message}), so what it names cannot be shown yet.`}>
      <div className="card-actions"><button type="button" className="tile-button" onClick={onRetry}>Try again</button></div>
    </Card>
  );
}
