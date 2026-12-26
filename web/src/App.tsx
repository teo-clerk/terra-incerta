import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { withKey } from "./layers/arcgis";
import { isElements, isRegistry, useJson } from "./lib/data";
import { ARCGIS_KEY } from "./site";
import { setConsoleMode, useConsoleMode } from "./ui/consoleMode";
import { ErrorBoundary } from "./ui/ErrorBoundary";
import { Icon } from "./ui/Icon";
import { pageChunk } from "./ui/pageChunk";

const GlobeView = lazy(() => pageChunk(() => import("./globe/GlobeView")));
const Lab = lazy(() => pageChunk(() => import("./lab/Lab")));
const Arena = lazy(() => pageChunk(() => import("./arena/Arena")));
const About = lazy(() => pageChunk(() => import("./About")));

const ROUTES = [
  { hash: "#/", label: "Globe" },
  { hash: "#/lab", label: "The Lab" },
  { hash: "#/arena", label: "Arena" },
  { hash: "#/about", label: "About" },
] as const;

type Route = (typeof ROUTES)[number]["hash"];

function currentRoute(): Route {
  const hash = window.location.hash.split("?")[0];
  return (ROUTES.find((r) => r.hash === hash)?.hash ?? "#/") as Route;
}

export function App() {
  const [route, setRoute] = useState<Route>(currentRoute);
  const compiled = useJson("layers.json", isRegistry);
  const registry = useMemo(() => (compiled.status === "ready" ? { ...compiled, data: withKey(compiled.data, ARCGIS_KEY) } : compiled), [compiled]);
  const elements = useJson("elements.json", isElements);
  const consoleOn = useConsoleMode();

  useEffect(() => {
    const onHash = () => setRoute(currentRoute());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="#/" aria-label="Terra Incerta, home">
          {/* The Earth half in sunlight and half in night, as the globe is drawn. */}
          <svg className="brand-mark" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
            <circle cx="12" cy="12" r="9.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
            <path d="M12 2.75a9.25 9.25 0 0 1 0 18.5z" fill="currentColor" />
          </svg>
          <span className="brand-name">Terra Incerta</span>
          <span className="brand-sub">an observatory that says how sure it is</span>
        </a>
        <div className="topbar-end">
          {route === "#/" && (
            <button type="button" className="mode-toggle" aria-pressed={consoleOn} onClick={() => setConsoleMode(!consoleOn)}
              title="Console mode: readouts and the sensor looks">
              <Icon name="console" size={18} />
              <span className="mode-label">Console</span>
            </button>
          )}
          <nav aria-label="Sections">
            {ROUTES.map((r) => (
              <a key={r.hash} href={r.hash} aria-current={route === r.hash ? "page" : undefined}>
                {r.label}
              </a>
            ))}
          </nav>
        </div>
      </header>
      <main className={route === "#/" ? "main main-globe" : "main main-page"}>
        <ErrorBoundary key={route}>
          <Suspense fallback={<p className="loading">Loading…</p>}>
            {route === "#/" && <GlobeView registry={registry} elements={elements} />}
            {route === "#/lab" && <Lab elements={elements} />}
            {route === "#/arena" && <Arena />}
            {route === "#/about" && <About registry={registry} elements={elements} />}
          </Suspense>
        </ErrorBoundary>
      </main>
    </div>
  );
}
