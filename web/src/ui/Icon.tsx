// The page's icons: one 24-unit grid, one light stroke (1.75), round caps and joins.

type Name = "arrow" | "locate" | "play" | "pause" | "previous" | "next" | "close" | "camera" | "chevron" | "now" | "satellite" | "plus"
  | "minus" | "back" | "search" | "layers" | "pin" | "eye" | "follow" | "pulse" | "console";

const PATHS: Record<Name, string> = {
  arrow: "M4 12h14M12 5l7 7-7 7",
  locate: "M12 3v4M12 17v4M3 12h4M17 12h4M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8",
  play: "M7 4.5v15l12-7.5z",
  previous: "M18 6v12l-9-6zM6 6v12",
  next: "M6 6v12l9-6zM18 6v12",
  pause: "M7 5v14M17 5v14",
  close: "M5 5l14 14M19 5L5 19",
  camera: "M3 8h4l2-3h6l2 3h4v11H3zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 1 0 0-7",
  chevron: "M6 9l6 6 6-6",
  now: "M12 4a8 8 0 1 0 0 16 8 8 0 1 0 0-16M12 8v4l3 2",
  satellite: "M9.5 9.5h5v5h-5zM2 9.5h5v5H2zM17 9.5h5v5h-5zM7 12h2.5M14.5 12H17M12 9.5V5M10 5h4",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  back: "M19 12H5M12 5l-7 7 7 7",
  search: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 1 0 0-13M15.5 15.5L20 20",
  layers: "M12 4l8 4-8 4-8-4zM4 12l8 4 8-4M4 16l8 4 8-4",
  pin: "M12 21s-6-6.2-6-11a6 6 0 1 1 12 0c0 4.8-6 11-6 11zM12 8a2 2 0 1 0 0 4 2 2 0 1 0 0-4",
  eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6",
  follow: "M12 3v4M12 17v4M3 12h4M17 12h4M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6",
  pulse: "M2 12h5l2.5-6 5 12 2.5-6h5",
  // A viewfinder's corners round a readout line: console mode.
  console: "M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5M8.5 12h7",
};

const FILLED: ReadonlySet<Name> = new Set(["play"]);

export function Icon({ name, size = 20, className }: { name: Name; size?: number; className?: string }) {
  const filled = FILLED.has(name);
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false"
      fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={filled ? 0 : 1.75}
      strokeLinecap="round" strokeLinejoin="round">
      <path d={PATHS[name]} />
    </svg>
  );
}
