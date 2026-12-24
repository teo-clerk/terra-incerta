// "Search a place": a combobox over the bundled Natural Earth index. Typing never leaves the browser.

import { useId, useMemo, useState, type KeyboardEvent } from "react";
import { Icon } from "../ui/Icon";
import type { Place } from "./PlaceFinder";
import { searchPlaces, type PlaceIndex } from "./search";

type Props = { index: PlaceIndex | null; failed: boolean; onPick: (p: Place) => void };

const fmtPop = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} million` : n >= 1e3 ? `${Math.round(n / 1e3)} thousand` : "");

export function SearchBox({ index, failed, onPick }: Props) {
  const id = useId();
  const listId = `${id}-results`;
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const hits = useMemo(() => (index ? searchPlaces(index, query) : []), [index, query]);
  const showList = open && hits.length > 0;

  const choose = (i: number) => {
    const h = hits[i];
    if (!h) return;
    onPick({ lat: h.lat, lon: h.lon, name: h.name });
    setQuery(`${h.name}, ${h.country}`);
    setOpen(false);
  };

  // Arrows open a closed list without moving; Enter and Escape act on the list only while it is showing, so
  // Escape otherwise reaches the page (closing the card) as it does everywhere else.
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!showList) { setOpen(true); return; }
      setActive((a) => (e.key === "ArrowDown" ? Math.min(hits.length - 1, a + 1) : Math.max(0, a - 1)));
    } else if (e.key === "Enter" && showList) { e.preventDefault(); choose(active); }
    else if (e.key === "Escape" && showList) { e.preventDefault(); setOpen(false); }
  };

  let status: string | null = null;
  if (query.trim().length >= 2) {
    if (failed) status = "The place index could not be loaded.";
    else if (!index) status = "Loading the place index…";
    else if (!hits.length) status = `No place called "${query.trim()}" in the index of about 7,300 towns.`;
  }

  return (
    <div className="search" role="search">
      <label htmlFor={id} className="visually-hidden">Search a place</label>
      {/* The field is its own piece of the material; the list and the status are its siblings, so each blurs the globe. */}
      <div className="search-field">
        <Icon name="search" size={18} className="search-icon" />
        <input id={id} type="text" role="combobox" autoComplete="off" spellCheck={false} placeholder="Search a place"
          aria-expanded={showList} aria-controls={listId} aria-autocomplete="list"
          aria-activedescendant={showList ? `${listId}-${active}` : undefined}
          value={query} onChange={(e) => { setQuery(e.target.value); setActive(0); setOpen(true); }}
          onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={onKey} />
      </div>
      {showList && (
        <ul id={listId} role="listbox" className="search-results" aria-label="Places">
          {hits.map((h, i) => (
            <li key={`${h.name}-${h.country}-${h.lat}`} id={`${listId}-${i}`} role="option" aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()} onClick={() => choose(i)} onMouseEnter={() => setActive(i)}>
              <span className="result-name">{h.name}</span>
              <span className="result-where">{h.country}{h.population ? ` · ${fmtPop(h.population)}` : ""}</span>
            </li>
          ))}
        </ul>
      )}
      <p className={status && open ? "search-status" : "visually-hidden"} role="status">
        {status ?? (showList ? `${hits.length} ${hits.length === 1 ? "place" : "places"} found` : "")}
      </p>
    </div>
  );
}
