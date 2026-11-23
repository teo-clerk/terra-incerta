// The street photos found for one press (fusion phase 8, stage 3), loaded as its own chunk: one search of
// Panoramax's catalogue, then the photos whose pictures this site shows (instances.ts) as thumbnails, one of them
// larger when chosen, and the others as lines with a link, their pictures not loaded. The full-size picture is
// never asked for, no photo is kept, and nothing asks again by itself.

import { useCallback, useEffect, useRef, useState } from "react";
import { Deeper } from "../ui/Card";
import { usePrefersReducedMotion } from "../ui/motion";
import { useBlobPicture } from "../ui/useBlobPicture";
import { SHOWN_INSTANCES } from "./instances";
import { fetchPhotoPicture } from "./picture";
import { photosOf, searchPhotos, type Found, type Licence, type StreetPhoto } from "./search";
import { ASKING_WORDS, authorsWords, distanceWords, foundWords, photoAlt, photoWords, takenDay, thumbCaption } from "./words";

type Props = {
  lat: number;
  lon: number;
  onSettled: (found: boolean, words: string) => void;
  onStatus: (words: string) => void;
};

type State = { kind: "asking" } | { kind: "found"; found: Found } | { kind: "failed"; error: string };

function searchFailure(e: unknown): string {
  if (e instanceof TypeError) return "Panoramax's catalogue did not answer.";
  return e instanceof Error ? e.message : "The search did not finish.";
}

function pictureFailure(e: unknown): string {
  if (e instanceof TypeError) return "The photo's host did not answer.";
  return e instanceof Error ? e.message : "The picture did not come.";
}

function LicenceName({ licence }: { licence: Licence }) {
  if (!licence.url) return <>Licence {licence.name}</>;
  return <a href={licence.url} target="_blank" rel="noopener noreferrer">{licence.name}</a>;
}

function Thumb({ photo, index, n, open, onOpen }: { photo: StreetPhoto; index: number; n: number; open: boolean; onOpen: () => void }) {
  const { state } = useBlobPicture(photo.pictures!.thumb, fetchPhotoPicture, pictureFailure);
  // The one shown larger is the current one, not a toggle: pressing it again does not close it.
  return (
    <button type="button" className="street-thumb" aria-current={open ? "true" : undefined}
      aria-label={`${photoAlt(photo, index, n)}${state.error ? " Its picture did not load." : ""} ${open ? "Shown larger below." : "Show it larger."}`} onClick={onOpen}>
      {state.shown ? <img src={state.shown.url} alt="" /> : <span className="street-thumb-empty">{state.error ? "Not loaded" : ""}</span>}
      <span className="street-thumb-day">{thumbCaption(photo)}</span>
      {open && <span className="street-thumb-shown">Shown larger</span>}
    </button>
  );
}

/** The chosen photo's screen-sized picture, with when, how far, whose and under which licence. */
function Larger({ photo, label, onStatus, onFailed }: { photo: StreetPhoto; label: string; onStatus: (words: string) => void; onFailed: (failed: boolean) => void }) {
  const pictures = photo.pictures!;
  const { state } = useBlobPicture(pictures.sd, fetchPhotoPicture, pictureFailure);
  const [broken, setBroken] = useState<string | null>(null);
  const shown = state.shown && state.shown.url !== broken ? state.shown : null;
  const error = state.error ?? (state.shown && !shown ? "The picture could not be shown." : null);
  const status = state.loading ? "Loading the larger picture…" : error ? `${error} Choose its thumbnail again to try again.` : "The larger picture is shown.";
  useEffect(() => onStatus(status), [status, onStatus]);
  const failed = !state.loading && error !== null;
  useEffect(() => onFailed(failed), [failed, onFailed]);
  // Brought into view when chosen (on a phone it may sit below the fold); the keyboard's focus stays on the thumbnail.
  const figure = useRef<HTMLElement>(null);
  const still = usePrefersReducedMotion();
  useEffect(() => { figure.current?.scrollIntoView?.({ block: "nearest", behavior: still ? "auto" : "smooth" }); }, [still]);
  return (
    <figure ref={figure} className="street-larger" aria-busy={state.loading}>
      {/* A short name: the caption below says when, how far and whose. */}
      {shown && <img src={shown.url} alt={label} onError={() => setBroken(shown.url)} />}
      {!shown && <p className={error ? "street-failed" : "drawer-note"} aria-hidden="true">{status}</p>}
      <figcaption>
        <span className="street-when">{photoWords(photo)}</span>
        <span className="small">{authorsWords(photo.authors, photo.moreAuthors)} · <LicenceName licence={photo.licence} /> · {pictures.instance.name}</span>
        {photo.page && <a className="small" href={photo.page} target="_blank" rel="noopener noreferrer">Open it on {photo.instanceHost}</a>}
      </figcaption>
    </figure>
  );
}

function Listed({ photos }: { photos: StreetPhoto[] }) {
  return (
    <>
      <p className="small faint">
        Not shown here: their instance&rsquo;s terms do not say faces and number plates are blurred before a photo is
        published, or the catalogue&rsquo;s answer did not say where their pictures are, or under which licence, as this
        site needs. Each link opens the photo on its instance.
      </p>
      <ul className="street-lines" role="list">
        {photos.map((p) => (
          <li key={p.id}>
            <span>{takenDay(p.takenMs)} · {distanceWords(p.distanceM)} · {authorsWords(p.authors, p.moreAuthors)} · <LicenceName licence={p.licence} /></span>
            {p.page && <a href={p.page} target="_blank" rel="noopener noreferrer">View it on {p.instanceHost}</a>}
          </li>
        ))}
      </ul>
    </>
  );
}

function HowSure() {
  return (
    <Deeper title="How sure">
      <p>
        Panoramax&rsquo;s catalogue finds photos taken within 40 m that look towards the point. One photo from each pass (a
        run of photos taken as someone travelled) is kept, the nearest. Pictures are shown only from instances whose terms
        say faces and number plates are blurred before a photo is published:
      </p>
      <ul>
        {SHOWN_INSTANCES.map((i) => (
          <li key={i.via}>
            {i.name}, whose <a href={i.terms.url} target="_blank" rel="noopener noreferrer">terms</a> (read {i.terms.read}) say:{" "}
            <q lang="fr">{i.terms.quote}</q>
          </li>
        ))}
      </ul>
      <p>
        This site does not blur, detect or recognise anything: where an instance&rsquo;s blurring missed a face or a plate,
        it can still show. It keeps no photo, asks again only when pressed, and never loads a photo&rsquo;s full-size
        picture. A 360° photo is shown flat, the whole sphere unrolled.
      </p>
      <p className="small faint">Street photos: Panoramax, each photo under its own licence and credited to its authors.</p>
    </Deeper>
  );
}

function Results({ found, onStatus }: { found: Found; onStatus: (words: string) => void }) {
  // Choosing a thumbnail opens it larger; choosing the open one again asks afresh (`n` changes) only when its larger
  // picture failed, which is how a failed one is asked again.
  const [open, setOpen] = useState<{ id: string; n: number } | null>(null);
  const [largerFailed, setLargerFailed] = useState(false);
  const onFailed = useCallback((failed: boolean) => setLargerFailed(failed), []);
  const choose = (id: string) => setOpen((o) => (o?.id === id && !largerFailed ? o : { id, n: (o?.n ?? 0) + 1 }));
  const chosen = found.shown.find((p) => p.id === open?.id) ?? null;
  return (
    <>
      <p className="card-plain">{foundWords(found)}</p>
      {found.shown.length > 0 && (
        <ul className="street-grid" role="list" aria-label="Street photos shown here">
          {found.shown.map((p, i) => (
            <li key={p.id}>
              <Thumb photo={p} index={i} n={found.shown.length} open={open?.id === p.id}
                onOpen={() => choose(p.id)} />
            </li>
          ))}
        </ul>
      )}
      {chosen && open && <Larger key={`${chosen.id}-${open.n}`} photo={chosen} onStatus={onStatus} onFailed={onFailed}
        label={`Street photo ${found.shown.indexOf(chosen) + 1} of ${found.shown.length}, larger.`} />}
      {found.listed.length > 0 && <Listed photos={found.listed} />}
    </>
  );
}

export default function StreetPhotosBody({ lat, lon, onSettled, onStatus }: Props) {
  const [state, setState] = useState<State>({ kind: "asking" });
  useEffect(() => {
    const stop = new AbortController();
    searchPhotos(lat, lon, stop.signal)
      .then((answer) => {
        if (stop.signal.aborted) return;
        const found = photosOf(answer, lat, lon, Date.now());
        setState({ kind: "found", found });
        onSettled(true, foundWords(found));
      })
      .catch((e: unknown) => {
        if (stop.signal.aborted) return;
        const error = searchFailure(e);
        setState({ kind: "failed", error });
        onSettled(false, error);
      });
    return () => stop.abort();
  }, [lat, lon, onSettled]);
  return (
    <div className="street-photos">
      {state.kind === "asking" && <p className="drawer-note" aria-hidden="true">{ASKING_WORDS}</p>}
      {state.kind === "failed" && <p className="street-failed">{state.error}</p>}
      {state.kind === "found" && <Results found={state.found} onStatus={onStatus} />}
      {state.kind === "found" && state.found.total > 0 && <HowSure />}
    </div>
  );
}
