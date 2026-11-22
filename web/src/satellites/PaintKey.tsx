// What the painted strips on the globe mean: what each Sentinel imaged in the last 12 hours, by its kind of
// instrument. Shown wherever the paint is: in the corner over the globe, and at the top of the Satellites list,
// because the corner hides while a drawer is open.

export function PaintKey({ className }: { className: string }) {
  return (
    <div className={`legend ${className}`} role="note" aria-label="Painted stripes: what each satellite imaged in the last 12 hours">
      <span className="plate-label">Painted in the last 12 hours</span>
      <span className="legend-row"><span className="ink ink-optical" aria-hidden="true" />Camera, daylight only</span>
      <span className="legend-row"><span className="ink ink-wide" aria-hidden="true" />Wide camera</span>
      <span className="legend-row"><span className="ink ink-radar" aria-hidden="true" />Radar, day and night</span>
    </div>
  );
}
