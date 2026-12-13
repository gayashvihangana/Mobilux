"use client";

import { useEffect, useId, useRef, useState } from "react";
import { cn, formatLKR } from "@/lib/utils";
import type { ChartBucket } from "./reports-chart";
import { smoothPath } from "./smooth-path";

type Metric = "revenue" | "profit" | "finished";

const H = 280;
const PAD = { top: 36, right: 16, bottom: 30, left: 48 };

function niceStep(range: number) {
  const raw = range / 4;
  const mag = 10 ** Math.floor(Math.log10(raw || 1));
  for (const s of [1, 2, 2.5, 5, 10]) if (raw <= s * mag) return s * mag;
  return 10 * mag;
}

function compact(n: number, money: boolean) {
  if (!money) return String(Math.round(n));
  const a = Math.abs(n);
  if (a >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (a >= 1_000) return `${Math.round(n / 1_000)}k`;
  return String(Math.round(n));
}

// Money as a smooth line with a glow and a soft fill under it; counts as
// rounded bars. Both draw themselves in when the metric or period changes.
// Point anywhere over the chart: a guide snaps to the nearest period and a
// card shows all three figures for it. The highest point and the latest one
// carry their value. Arrow keys move the guide when the chart has focus.
export function LineChart({
  buckets,
  metric,
  money,
  unit,
  color,
  kind,
}: {
  buckets: ChartBucket[];
  metric: Metric;
  money: boolean;
  unit: "day" | "week" | "month" | "year";
  /** The metric's colour, a CSS colour such as var(--primary). */
  color: string;
  kind: "line" | "bars";
}) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const [active, setActive] = useState<number | null>(null);
  const gradId = useId().replace(/:/g, "");

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(280, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const values = buckets.map((b) => b[metric]);
  const lo = Math.min(0, ...values);
  const hi = Math.max(0, ...values);
  const step = niceStep(hi - lo || 1);
  const yMin = Math.floor(lo / step) * step;
  const yMax = Math.max(step, Math.ceil(hi / step) * step);
  const ticks: number[] = [];
  for (let t = yMin; t <= yMax + step / 2; t += step) ticks.push(t);

  const plotW = width - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;
  const n = buckets.length;
  const x = (i: number) => PAD.left + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const y = (v: number) => PAD.top + (1 - (v - yMin) / (yMax - yMin)) * plotH;

  // Bars sit in slots; a line runs edge to edge.
  const slot = plotW / Math.max(1, n);
  const bx = (i: number) => PAD.left + slot * (i + 0.5);
  const cx = kind === "bars" ? bx : x;
  const barW = Math.max(3, Math.min(36, slot * 0.62));

  const line = smoothPath(values.map((v, i) => ({ x: x(i), y: y(v) })));
  const base = y(Math.max(0, yMin));
  const area = `${line} L${x(n - 1).toFixed(1)},${base.toFixed(1)} L${x(0).toFixed(1)},${base.toFixed(1)} Z`;
  const light = `color-mix(in oklch, ${color}, white 40%)`;

  const peak = values.reduce((best, v, i) => (v > values[best] ? i : best), 0);
  const last = n - 1;
  const labelled = [...new Set([peak, last])].filter((i) => values[i] > 0);
  const labelEvery = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 64))));

  const pick = (clientX: number) => {
    const rect = wrap.current!.getBoundingClientRect();
    const px = clientX - rect.left;
    const i =
      kind === "bars"
        ? Math.floor((px - PAD.left) / slot)
        : n === 1
          ? 0
          : Math.round(((px - PAD.left) / plotW) * (n - 1));
    setActive(Math.min(n - 1, Math.max(0, i)));
  };

  const a = active !== null ? buckets[active] : null;
  const tipLeft = active !== null ? Math.min(Math.max(cx(active) - 96, 4), width - 196) : 0;

  return (
    <div
      ref={wrap}
      className="relative mt-3 touch-pan-y select-none"
      onPointerMove={(e) => pick(e.clientX)}
      onPointerDown={(e) => pick(e.clientX)}
      onPointerLeave={() => setActive(null)}
    >
      <svg
        width={width}
        height={H}
        role="img"
        aria-label={`Line chart by ${unit}. Use Show as table for every figure.`}
        tabIndex={0}
        onFocus={() => setActive((v) => v ?? last)}
        onBlur={() => setActive(null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") setActive((v) => Math.max(0, (v ?? last) - 1));
          if (e.key === "ArrowRight") setActive((v) => Math.min(last, (v ?? last) + 1));
        }}
        className="block overflow-visible outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl"
      >
        <defs>
          <linearGradient id={`${gradId}-fill`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.32" />
            <stop offset="70%" stopColor={color} stopOpacity="0.06" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
          <linearGradient id={`${gradId}-stroke`} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0%" stopColor={light} />
            <stop offset="100%" stopColor={color} />
          </linearGradient>
          <linearGradient id={`${gradId}-bar`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} />
            <stop offset="100%" stopColor={light} />
          </linearGradient>
          <filter id={`${gradId}-glow`} x="-10%" y="-40%" width="120%" height="180%">
            <feGaussianBlur stdDeviation="5" />
          </filter>
        </defs>

        {/* Grid and axis values */}
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={PAD.left}
              x2={width - PAD.right}
              y1={y(t)}
              y2={y(t)}
              stroke="var(--border)"
              strokeDasharray={t === 0 ? undefined : "3 4"}
            />
            <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end" fontSize="11" fill="var(--muted-foreground)">
              {compact(t, money)}
            </text>
          </g>
        ))}

        {/* Period labels */}
        {buckets.map((b, i) =>
          i % labelEvery === last % labelEvery ? (
            <text
              key={b.key}
              x={cx(i)}
              y={H - 8}
              textAnchor="middle"
              fontSize="11"
              fontWeight={i === active ? 700 : 400}
              fill={i === active ? "var(--foreground)" : "var(--muted-foreground)"}
            >
              {b.short}
            </text>
          ) : null,
        )}

        {kind === "bars" ? (
          <>
            {active !== null ? (
              <rect
                x={bx(active) - slot / 2 + 2}
                y={PAD.top - 8}
                width={slot - 4}
                height={plotH + 8}
                rx="10"
                fill={color}
                fillOpacity="0.07"
              />
            ) : null}
            {values.map((v, i) => {
              const top = y(Math.max(v, 0));
              const h = Math.max(0, base - top);
              return h > 0 ? (
                <rect
                  key={buckets[i].key}
                  x={bx(i) - barW / 2}
                  y={top}
                  width={barW}
                  height={h}
                  rx={Math.min(8, barW / 2)}
                  fill={`url(#${gradId}-bar)`}
                  fillOpacity={active === null || active === i ? 1 : 0.45}
                  className="report-grow-y transition-[fill-opacity] duration-200"
                  style={{ animationDelay: `${Math.min(i * 25, 600)}ms` }}
                />
              ) : null;
            })}
          </>
        ) : (
          <>
            <path d={area} fill={`url(#${gradId}-fill)`} className="report-fade" />
            {/* A soft glow under the line, then the line itself. */}
            <path
              d={line}
              fill="none"
              stroke={color}
              strokeOpacity="0.35"
              strokeWidth="6"
              filter={`url(#${gradId}-glow)`}
              className="report-fade"
            />
            <path
              d={line}
              fill="none"
              stroke={`url(#${gradId}-stroke)`}
              strokeWidth="3.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              pathLength={1}
              className="report-draw"
            />
          </>
        )}

        {/* Peak and latest values, as little pills */}
        {labelled.map((i) => {
          const text = compact(values[i], money);
          const w = text.length * 7 + 16;
          const px = Math.min(Math.max(cx(i), PAD.left + w / 2), width - PAD.right - w / 2);
          const py = y(values[i]) - 22;
          return (
            <g key={i} className="report-fade" style={{ animationDelay: "500ms" }}>
              {kind === "line" ? (
                <circle cx={cx(i)} cy={y(values[i])} r="5" fill={color} stroke="var(--card)" strokeWidth="2.5" />
              ) : null}
              <rect x={px - w / 2} y={py - 10} width={w} height="20" rx="10" fill={i === peak ? color : "var(--foreground)"} />
              <text x={px} y={py + 4} textAnchor="middle" fontSize="11.5" fontWeight="800" fill="var(--card)">
                {text}
              </text>
            </g>
          );
        })}

        {/* Guide line on hover */}
        {active !== null && kind === "line" ? (
          <g>
            <line
              x1={x(active)}
              x2={x(active)}
              y1={PAD.top - 8}
              y2={PAD.top + plotH}
              stroke={color}
              strokeOpacity="0.5"
              strokeDasharray="4 4"
            />
            <circle cx={x(active)} cy={y(values[active])} r="11" fill={color} fillOpacity="0.18" />
            <circle cx={x(active)} cy={y(values[active])} r="6" fill={color} stroke="var(--card)" strokeWidth="2.5" />
          </g>
        ) : null}
      </svg>

      {a ? (
        <div
          role="status"
          className="pointer-events-none absolute top-0 w-48 rounded-2xl bg-popover/95 p-3 text-popover-foreground shadow-xl ring-1 ring-border backdrop-blur"
          style={{ left: tipLeft, transform: "translateY(-0.5rem)" }}
        >
          <p className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground">
            <span className="size-2 rounded-full" style={{ background: color }} />
            {a.long}
          </p>
          <dl className="mt-1.5 space-y-1 text-sm">
            {(
              [
                ["Money in", formatLKR(a.revenue), "revenue"],
                ["Profit", formatLKR(a.profit), "profit"],
                ["Finished", String(a.finished), "finished"],
              ] as const
            ).map(([label, value, key]) => (
              <div key={key} className="flex items-baseline justify-between gap-3">
                <dd className={cn("tabular-nums", key === metric ? "font-extrabold" : "font-semibold")}>{value}</dd>
                <dt className="text-xs text-muted-foreground">{label}</dt>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
    </div>
  );
}
