import { lazy, Suspense, useEffect, useState } from "react";
import { isElements, isRegistry, useJson } from "./lib/data";
import { ErrorBoundary } from "./ui/ErrorBoundary";

const GlobeView = lazy(() => import("./globe/GlobeView"));
const Lab = lazy(() => import("./lab/Lab"));
const Arena = lazy(() => import("./arena/Arena"));
const About = lazy(() => import("./About"));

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
  const registry = useJson("layers.json", isRegistry);
  const elements = useJson("elements.json", isElements);

  useEffect(() => {
    const onHash = () => setRoute(currentRoute());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  return (
    <div className="app">
      <header className="topbar">
        <a className="brand" href="#/" aria-label="Terra Incerta, home">
          <svg className="brand-mark" viewBox="0 0 24 24" width="26" height="26" aria-hidden="true">
            <rect width="24" height="24" rx="2" fill="var(--accent)" />
            <path d="M12 4.5L19.5 12 12 19.5 4.5 12z" fill="var(--on-accent)" />
          </svg>
          <span className="brand-name">Terra Incerta</span>
          <span className="brand-sub">an observatory that says how sure it is</span>
        </a>
        <nav aria-label="Sections">
          {ROUTES.map((r) => (
            <a key={r.hash} href={r.hash} aria-current={route === r.hash ? "page" : undefined}>
              {r.label}
            </a>
          ))}
        </nav>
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
