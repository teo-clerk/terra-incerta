import { isAnyObject, useJson } from "../lib/data";
import { fixed, signed } from "../lib/format";
import { comparisonRows, METRICS, metricName, verdictWords } from "./words";

type Interval = { point: number; lower: number; upper: number; n_blocks?: number };
type Row = {
  row: number; title: string; question: string; family: string | null; level: string | null; skipped: string | null;
  metrics: Record<string, Interval>; protocol_committed: boolean | null;
};
type ComparisonMetric = { available: boolean; point?: number | null; lower?: number | null; upper?: number | null; verdict?: string; n_blocks?: number };

const maybeSigned = (v: number | null | undefined): string => (v == null || !Number.isFinite(v) ? "—" : signed(v));
const comparisonTitle = (name: string): string => {
  const rows = comparisonRows(name);
  return rows ? `Row ${rows[0]} − row ${rows[1]}` : name;
};
type ArenaFile = { world: string; generated: string; protocol: string | null; rows: Row[]; comparisons: Record<string, { meaning: string; metrics: Record<string, ComparisonMetric> }>; disclaimer: string };

const isArena = (v: unknown): v is ArenaFile => isAnyObject(v) && Array.isArray(v.rows) && isAnyObject(v.comparisons);

// On a phone the tables become stacked cards (styles/narrow.css), so every cell carries its column's name as data-label,
// and the table roles are stated outright: a table whose display is changed can lose them in some browsers.

function Cell({ m, label }: { m?: Interval; label: string }) {
  if (!m) return <td role="cell" className="num faint" data-label={label}>—</td>;
  return (
    <td role="cell" className="num" data-label={label}>
      {fixed(m.point)}
      <span className="ci">[{fixed(m.lower)}, {fixed(m.upper)}]</span>
    </td>
  );
}

/** Pre-registered only if every run row says its protocol was committed: a missing flag is not a yes. */
const preRegistered = (a: ArenaFile): boolean => a.rows.filter((r) => !r.skipped).every((r) => r.protocol_committed === true);

export default function Arena() {
  const loaded = useJson("arena.json", isArena);
  const registered = loaded.status === "ready" && preRegistered(loaded.data);
  return (
    <div className="page">
      <header>
        <h1>The Embedding Arena</h1>
        <p className="lede">
          Fourteen ways of answering three questions (find places like this, map where a species can live, find what
          changed), tried so far on a synthetic world, not on the Earth: scored on the same frozen spatial blocks with the same exclusion radius, with 95 % block-bootstrap
          intervals.{" "}
          {registered
            ? "The predictions were committed before any row ran."
            : "The predictions are written in the protocol below; these runs were made before it was committed, so they are not yet pre-registered."}
        </p>
      </header>
      {loaded.status === "loading" && <p className="muted">Loading…</p>}
      {loaded.status === "error" && <p className="error-box">The Arena results are not published in this build ({loaded.message}).</p>}
      {loaded.status === "ready" && <ArenaBody a={loaded.data} />}
    </div>
  );
}

function ArenaBody({ a }: { a: ArenaFile }) {
  const uncommitted = !preRegistered(a);
  return (
    <>
      <p className="banner" role="note">
        <strong>{a.world === "synthetic" ? "Synthetic world." : a.world}</strong> {a.disclaimer}
        {uncommitted && " These are dry-run results: the protocol was not yet committed when they ran, so they are not pre-registered."}
      </p>
      <details className="arena-how" open>
        <summary>How to read the table</summary>
        <p>
          Each row is one way of answering the questions. Higher is better in every column. The number in brackets
          under each score is its 95 % interval: where two rows' intervals overlap, the table alone cannot say which is
          better, so the comparisons further down test the differences directly. A dash means the row does not
          answer that question.
        </p>
        <dl className="arena-key">
          {METRICS.map((m) => (
            <div key={m.id}>
              <dt>{m.name} <span className="small faint">{m.question}</span></dt>
              <dd>{m.plain}</dd>
            </div>
          ))}
        </dl>
      </details>
      <div className="table-wrap">
        <table className="arena-table" role="table">
          <caption className="visually-hidden">Arena rows with point estimates and 95 % intervals</caption>
          <thead role="rowgroup">
            <tr role="row">
              <th role="columnheader" scope="col">Row</th>
              <th role="columnheader" scope="col">Method</th>
              {METRICS.map((m) => <th role="columnheader" key={m.id} scope="col">{m.name}</th>)}
            </tr>
          </thead>
          <tbody role="rowgroup">
            {a.rows.map((r) => (
              <tr role="row" key={r.row} className={r.skipped ? "skipped" : undefined}>
                <td role="cell" className="num row-n" data-label="Row">{r.row}</td>
                <td role="cell" className="row-method">
                  <div>{r.title}</div>
                  <div className="small faint">{r.skipped ? `Skipped: ${r.skipped}` : r.question}</div>
                </td>
                {METRICS.map((m) => <Cell key={m.id} m={r.metrics[m.id]} label={m.name} />)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2 style={{ marginTop: 28 }}>{uncommitted ? "The planned comparisons (dry run)" : "The pre-registered comparisons"}</h2>
      <p className="muted">Paired block bootstrap: both rows are resampled on the same blocks, so the interval is of the difference itself.</p>
      <div className="table-wrap">
        <table className="arena-table" role="table">
          <thead role="rowgroup">
            <tr role="row">
              <th role="columnheader" scope="col">Comparison</th><th role="columnheader" scope="col">Metric</th>
              <th role="columnheader" scope="col">Difference [95 %]</th><th role="columnheader" scope="col">Verdict</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {Object.entries(a.comparisons).flatMap(([name, c]) =>
              Object.entries(c.metrics).filter(([, m]) => m.available).map(([metric, m]) => (
                <tr role="row" key={`${name}-${metric}`}>
                  <td role="cell" className="row-method"><div>{comparisonTitle(name)}</div><div className="small faint">{c.meaning}</div></td>
                  <td role="cell" data-label="Metric">{metricName(metric)}</td>
                  <td role="cell" className="num" data-label="Difference">{maybeSigned(m.point)} <span className="ci">[{maybeSigned(m.lower)}, {maybeSigned(m.upper)}]</span></td>
                  <td role="cell" data-label="Verdict">{verdictWords(name, m.verdict)}</td>
                </tr>
              )),
            )}
          </tbody>
        </table>
      </div>
      {a.protocol && (
        <details style={{ marginTop: 24 }}>
          <summary>The protocol these rows were scored under</summary>
          <pre className="protocol">{a.protocol}</pre>
        </details>
      )}
      <p className="small faint" style={{ marginTop: 16 }}>Generated {a.generated}.</p>
    </>
  );
}
