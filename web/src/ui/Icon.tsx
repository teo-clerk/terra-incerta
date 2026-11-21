// Pictograms in the grammar of airport wayfinding: one 24-unit grid, square caps, a single heavy stroke.

type Name = "arrow" | "locate" | "play" | "pause" | "close" | "camera" | "chevron" | "now" | "satellite" | "plus" | "minus"
  | "back" | "search" | "layers" | "pin" | "eye" | "follow" | "pulse";

const PATHS: Record<Name, string> = {
  arrow: "M4 12h14M12 5l7 7-7 7",
  locate: "M12 3v4M12 17v4M3 12h4M17 12h4M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8",
  play: "M7 4.5v15l12-7.5z",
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
};

const FILLED: ReadonlySet<Name> = new Set(["play"]);

export function Icon({ name, size = 20, className }: { name: Name; size?: number; className?: string }) {
  const filled = FILLED.has(name);
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false"
      fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth={filled ? 0 : 2.4}
      strokeLinecap="square" strokeLinejoin="miter">
      <path d={PATHS[name]} />
    </svg>
  );
}
