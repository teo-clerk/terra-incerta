// A launch's card (fusion phase 4, stage 1): what flies, from where, when (only as precisely as it is known) and its
// status in words; the mission in a sentence; the webcast and the provider's page as plain links the visitor chooses
// to follow. Everything is from Launch Library 2's file of the job's last run, and the card says how old that is.

import { ageSentence } from "../feeds/state";
import type { FeedFile } from "../feeds/load";
import { Card, Deeper } from "../ui/Card";
import { relativeWords, statusOf, whenWords, type Launch, type LaunchRecord } from "./launch";

type Props = {
  launch: Launch;
  file: FeedFile<LaunchRecord[]>;
  at: Date;
  now: Date;
  onBack: (() => void) | null;
  onClose: () => void;
};

const hhmm = (iso: string) => iso.slice(11, 16);

export function LaunchCard({ launch: l, file, at, now, onBack, onClose }: Props) {
  const status = statusOf(l);
  const relative = relativeWords(l, at.getTime());
  const site = [l.pad, l.site].filter(Boolean).join(", ");
  return (
    <Card cardKey={`launch-${l.id}`} kicker={["Launch", l.provider].filter(Boolean).join(" · ")} title={l.name} onBack={onBack} onClose={onClose}
      sub={<><span className={`status-word tone-${status.tone}`}>{status.word}</span> {whenWords(l)}{relative ? `, ${relative}` : ""}.</>}>
      {l.mission_text && <p className="card-plain">{l.mission_text}</p>}
      <dl className="readout">
        {l.rocket && <div><dt>Rocket</dt><dd>{l.rocket}</dd></div>}
        {l.orbit && <div><dt>Orbit</dt><dd>{l.orbit}</dd></div>}
        {l.window && <div><dt>Window (UTC)</dt><dd>{hhmm(l.window[0])} to {hhmm(l.window[1])}</dd></div>}
        {l.probability !== null && <div><dt>Weather go</dt><dd>{l.probability} %</dd></div>}
        {site && <div className="readout-wide"><dt>From</dt><dd>{site}</dd></div>}
      </dl>
      {l.fail_reason && <p>{l.fail_reason}</p>}
      {(l.webcast || l.info) && (
        <p className="card-links">
          {/* Launch Library 2's links are edited by its community: each says which site it opens. */}
          {l.webcast && <><a href={l.webcast} target="_blank" rel="noopener noreferrer">Watch the webcast</a> (opens {new URL(l.webcast).hostname})</>}
          {l.webcast && l.info && " · "}
          {l.info && <><a href={l.info} target="_blank" rel="noopener noreferrer">The provider&rsquo;s page</a> (opens {new URL(l.info).hostname})</>}
        </p>
      )}
      <Deeper title="How sure">
        <p>
          The time is Launch Library 2&rsquo;s &ldquo;not earlier than&rdquo;, given {l.precision ? "as precisely as it says it is known" : "without a stated precision"};
          {" "}launch times slip, often by days, until the last hours.
          {l.status_text ? ` Its status: ${l.status_text}.` : ""}
        </p>
        <p>
          {file.attribution}, by The Space Devs&rsquo; volunteers from providers&rsquo; announcements; the file is {ageSentence(file.trueAt, now)}.
          {file.partial.length > 0 ? ` Not refreshed in the last run: ${file.partial.join(", ")}.` : ""}
          {" "}Its pictures are not shown: their licences vary.
        </p>
      </Deeper>
    </Card>
  );
}
