import { smoothPath } from "./smooth-path";

// Small drawings for the Reports page that need no interaction: the profit
// trend on the dark headline card, and the device-type donut.

/** The profit trend, drawn soft and light on the dark card. */
export function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2 || values.every((v) => v === 0)) return null;
  const W = 300;
  const H = 64;
  const lo = Math.min(0, ...values);
  const hi = Math.max(...values, lo + 1);
  const pts = values.map((v, i) => ({
    x: (i / (values.length - 1)) * W,
    y: 6 + (1 - (v - lo) / (hi - lo)) * (H - 12),
  }));
  const line = smoothPath(pts);
  const area = `${line} L${W},${H} L0,${H} Z`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-16 w-full overflow-visible" aria-hidden>
      <defs>
        <linearGradient id="spark-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--amber)" stopOpacity="0.35" />
          <stop offset="100%" stopColor="var(--amber)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#spark-fill)" className="report-fade" />
      <path
        d={line}
        fill="none"
        stroke="var(--amber)"
        strokeWidth="2.5"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        pathLength={1}
        className="report-draw"
      />
    </svg>
  );
}

const DONUT_COLOURS = [
  "var(--primary)",
  "var(--amber)",
  "var(--success)",
  "var(--info)",
  "color-mix(in oklch, var(--primary), white 45%)",
  "var(--muted-foreground)",
];

/** Device types as a donut with a legend: share at a glance, count in words. */
export function DonutCard({ title, items }: { title: string; items: { label: string; count: number }[] }) {
  const total = items.reduce((s, i) => s + i.count, 0);
  const R = 52;
  const C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <section className="rounded-[1.75rem] bg-card p-5 sm:p-6">
      <h2 className="font-display mb-3 text-lg font-extrabold">{title}</h2>
      {total === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">No repairs booked in this period.</p>
      ) : (
        <div className="flex flex-col items-center gap-5 sm:flex-row lg:flex-col">
          <div className="relative size-36 shrink-0">
            <svg viewBox="0 0 140 140" className="size-full -rotate-90" aria-hidden>
              <circle cx="70" cy="70" r={R} fill="none" stroke="var(--secondary)" strokeWidth="18" />
              {items.map((item, i) => {
                const len = (item.count / total) * C;
                // A hairline gap between slices, unless it's the only one.
                const gap = items.length > 1 ? Math.min(3, len / 3) : 0;
                const dash = `${Math.max(0, len - gap)} ${C}`;
                const el = (
                  <circle
                    key={item.label}
                    cx="70"
                    cy="70"
                    r={R}
                    fill="none"
                    stroke={DONUT_COLOURS[i % DONUT_COLOURS.length]}
                    strokeWidth="18"
                    strokeDasharray={dash}
                    strokeDashoffset={-offset}
                    strokeLinecap={items.length > 1 ? "butt" : "round"}
                    className="report-fade"
                    style={{ animationDelay: `${i * 90}ms` }}
                  />
                );
                offset += len;
                return el;
              })}
            </svg>
            <span className="absolute inset-0 grid place-items-center text-center">
              <span>
                <span className="font-display block text-2xl leading-none font-extrabold tabular-nums">{total}</span>
                <span className="text-xs font-semibold text-muted-foreground">repairs</span>
              </span>
            </span>
          </div>
          <ul className="w-full min-w-0 flex-1 space-y-2">
            {items.map((item, i) => (
              <li key={item.label} className="flex items-center gap-2.5 text-sm">
                <span
                  className="size-3 shrink-0 rounded-full"
                  style={{ background: DONUT_COLOURS[i % DONUT_COLOURS.length] }}
                />
                <span className="min-w-0 flex-1 truncate font-bold">{item.label}</span>
                <span className="shrink-0 text-muted-foreground tabular-nums">
                  {item.count} · {Math.round((item.count / total) * 100)}%
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
