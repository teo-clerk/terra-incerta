"""``python -m eoatlas.feeds.refresh``: every feed the site serves, refreshed in one run (``make refresh``).

Each step asks its source exactly as its own command does (``eoatlas.feeds.cli``) and runs alone: a step that fails
keeps that feed's last file, and the run goes on. At the end one row per step says ok, partial, failed or skipped, and
the exit code is 1 if any step failed or was partial. A step is ok when its command wrote its files; a feed that wrote
a file with some of its sources missing says so in its own warning above the rows (only CelesTrak's step is partial).

    celestrak   every CelesTrak URL due (each at most once per 2 h); partial when one is refused
    catalogue   catalogue.json from the shared cache
    elements    elements.json, the curated satellites with their measured error
    launches, perimeters, fires, nhc, wind
    air         adsb.lol, 18 of its 500 keyless requests a day; ``--skip air`` spares them
    cameras     Finland's road camera list; no picture is fetched
    floods      the Copernicus EMS mirror; one small request while it has not been built again
    gdacs       only between 04:00 and 06:45 UTC; skipped at any other hour, which is not a failure
"""

from __future__ import annotations

import argparse
import logging
import time
from collections.abc import Callable, Collection, Sequence
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal, NamedTuple

from eoatlas.feeds import cli, gdacs
from eoatlas.orbits import elements

State = Literal["ok", "partial", "failed", "skipped"]
STATES: tuple[State, ...] = ("ok", "partial", "failed", "skipped")
STEPS = ("celestrak", "catalogue", "elements", "launches", "perimeters", "fires", "nhc", "wind", "air", "cameras",
         "floods", "gdacs")
ELEMENTS = Path("web/public/data/elements.json")
NOT_REFRESHED = "not refreshed; its last file is kept (the warning above says why)"
log = logging.getLogger("eoatlas.feeds")


class Step(NamedTuple):
    name: str
    go: Callable[[], tuple[State, str]]


class Outcome(NamedTuple):
    name: str
    state: State
    note: str
    seconds: float


def run(steps: Sequence[Step], *, skip: Collection[str] = (),
        clock: Callable[[], float] = time.monotonic) -> list[Outcome]:
    """Every step in order; one that raises or exits is a failure, and the next still runs. Ctrl-C stops the run,
    after the rows of the steps already done."""
    done: list[Outcome] = []
    for s in steps:
        try:
            outcome = Outcome(s.name, "skipped", "skipped on request", 0.0) if s.name in skip else _run_one(s, clock)
        except KeyboardInterrupt:
            log.warning("refresh: stopped by Ctrl-C during %s", s.name)
            for line in summary(done) if done else ():
                log.info("%s", line)
            raise
        done = [*done, outcome]
    return done


def _run_one(step: Step, clock: Callable[[], float]) -> Outcome:
    log.info("refresh: %s", step.name)
    started = clock()
    try:
        state, note = step.go()
    except SystemExit as exc:  # an argparse error or sys.exit inside a step ends that step, not the run
        state, note = ("ok", "") if exc.code in (0, None) else ("failed", f"exit code {exc.code}")
    except Exception as exc:  # any failure of one source keeps its last file and must not stop the others
        state, note = "failed", f"{type(exc).__name__}: {exc}"
    if state in ("failed", "partial"):
        log.warning("refresh: %s %s (%s)", step.name, state, note)
    return Outcome(step.name, state, note, clock() - started)


def exit_code(outcomes: Sequence[Outcome]) -> int:
    return 1 if any(o.state in ("failed", "partial") for o in outcomes) else 0


def summary(outcomes: Sequence[Outcome]) -> list[str]:
    """A head line with the counts, then one row per step: name, state, seconds, note."""
    counts = [f"{n} {state}" for state in STATES if (n := sum(o.state == state for o in outcomes))]
    total = sum(o.seconds for o in outcomes)
    head = f"refresh: {len(outcomes)} steps in {total:.0f} s: {', '.join(counts) or 'nothing to do'}"
    return [head, *map(_row, outcomes)]


def _row(o: Outcome) -> str:
    took = "-" if o.state == "skipped" else f"{o.seconds:.1f} s"
    return f"{o.name:<11} {o.state:<8} {took:>8}  {o.note}".rstrip()


def default_steps(*, out: Path, elements_out: Path, cache: Path, now: Callable[[], datetime]) -> list[Step]:
    """The steps of ``STEPS``, writing feeds into ``out``, the curated elements to ``elements_out``, CelesTrak's answers to
    ``cache``. ``now`` is read when GDACS's turn comes, so a long run is judged at that moment."""
    by_name = {"celestrak": lambda: _celestrak(cache),
               "catalogue": lambda: _command(["catalogue", "--cache", str(cache), "--out", str(out)]),
               "elements": lambda: _elements(cache, elements_out),
               "gdacs": lambda: _gdacs(out, now())}
    feeds = {name: _feed(name, out) for name in STEPS if name not in by_name}
    return [Step(name, by_name.get(name) or feeds[name]) for name in STEPS]


def _command(argv: list[str]) -> tuple[State, str]:
    return ("ok", "") if cli.main(argv) == 0 else ("failed", NOT_REFRESHED)


def _feed(name: str, out: Path) -> Callable[[], tuple[State, str]]:
    return lambda: _command([name, "--out", str(out)])


def _celestrak(cache: Path) -> tuple[State, str]:
    got = cli.ask_celestrak(cache)
    answered, failed = len(got.answered), len(got.failed)
    if not answered and not failed:
        return "ok", "nothing due: every URL was asked under 2 h ago"
    if not failed:
        return "ok", f"{answered} answered"
    reason = f" ({type(got.error).__name__}: {got.error})" if got.error is not None else ""
    # CelesTrak's ask stops at the first refusal, so the URLs after it were never asked.
    return ("partial" if answered else "failed"), (f"{answered} answered, then one refused{reason}; the URLs after it "
                                                   "were not asked and wait for the next run")


def _elements(cache: Path, out: Path) -> tuple[State, str]:
    fleet = cache.with_name(cli.FLEET_CACHE.name)
    code = elements.main(["publish", "--cache", str(fleet), "--out", str(out)])
    return ("ok", "") if code == 0 else ("failed", NOT_REFRESHED)


def _gdacs(out: Path, at: datetime) -> tuple[State, str]:
    if not gdacs.in_window(at):
        opens, closes = (f"{h:02d}:{m:02d}" for h, m in (gdacs.WINDOW_FROM, gdacs.WINDOW_TO))
        return "skipped", f"GDACS asks to be visited only between {opens} and {closes} UTC; it is {at:%H:%M} UTC"
    return _command(["gdacs", "--out", str(out)])


def _step_names(text: str) -> frozenset[str]:
    names = frozenset(n.strip() for n in text.split(",") if n.strip())
    if unknown := sorted(names - set(STEPS)):
        raise argparse.ArgumentTypeError(f"no step named {', '.join(unknown)}; the steps are {', '.join(STEPS)}")
    return names


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--skip", type=_step_names, default=frozenset(), help="steps to leave out, comma-separated")
    parser.add_argument("--out", type=Path, default=cli.OUT, help="the folder for the feed files")
    parser.add_argument("--elements", type=Path, default=ELEMENTS, help="where elements.json goes")
    parser.add_argument("--cache", type=Path, default=cli.CACHE, help="CelesTrak's shared cache")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    steps = default_steps(out=args.out, elements_out=args.elements, cache=args.cache, now=lambda: datetime.now(UTC))
    outcomes = run(steps, skip=args.skip)
    for line in summary(outcomes):
        log.info("%s", line)
    return exit_code(outcomes)


if __name__ == "__main__":  # pragma: no cover
    raise SystemExit(main())
