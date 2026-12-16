"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CircleAlert,
  CircleCheck,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Store,
  TrendingUp,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  addPriceWatch,
  refreshMarketNow,
  removePriceWatch,
  saveMarketPriceAsOffer,
} from "@/lib/actions/market-prices";
import type { MarketItem, MarketView as View } from "@/lib/market-prices";
import { nameMatches } from "@/lib/market-sources";
import { cn, formatDate, formatLKR, formatTime } from "@/lib/utils";

/** "6:02 am today", "yesterday 6:02 am" or "14 Dec 2026". */
function when(iso: string): string {
  const d = new Date(iso);
  const day = (x: Date) => formatDate(x);
  if (day(d) === day(new Date())) return `${formatTime(d)} today`;
  if (day(d) === day(new Date(Date.now() - 86_400_000))) return `yesterday ${formatTime(d)}`;
  return formatDate(d);
}

export function MarketView({ initial }: { initial: View }) {
  const [view, setView] = useState(initial);
  const [refreshing, setRefreshing] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [site, setSite] = useState<string | null>(null);
  const [inStockOnly, setInStockOnly] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [, start] = useTransition();

  const label = (key: string) => view.sources.find((s) => s.key === key)?.label ?? key;

  const refresh = () => {
    setRefreshing(true);
    start(async () => {
      try {
        const res = await refreshMarketNow();
        if (res.view) setView(res.view);
        if (!res.ok) toast.error(res.error);
        else {
          const failed = Object.entries(res.view.status.sources).filter(([, s]) => !s.ok);
          if (failed.length > 0) toast.warning(`Updated, but ${failed.map(([k]) => label(k)).join(" and ")} couldn't be read.`);
          else toast.success("Prices updated.");
        }
      } catch {
        toast.error("Refresh didn't finish. Try again in a few minutes.");
      } finally {
        setRefreshing(false);
      }
    });
  };

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    setBusy("add");
    start(async () => {
      const res = await addPriceWatch(draft);
      setBusy(null);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setView(res.view);
      setDraft("");
      toast.success("Added. Its prices come with the next refresh.", {
        action: { label: "Refresh now", onClick: refresh },
      });
    });
  };

  const remove = (id: string) => {
    setBusy(id);
    start(async () => {
      const res = await removePriceWatch(id);
      setBusy(null);
      if (res.ok) setView(res.view);
      else toast.error(res.error);
    });
  };

  const save = (item: MarketItem) => {
    setBusy(item.id);
    start(async () => {
      const res = await saveMarketPriceAsOffer(item.id);
      setBusy(null);
      if (res.ok) toast.success(res.message, { action: { label: "Open", onClick: () => (location.href = "/admin/suppliers") } });
      else toast.error(res.message);
    });
  };

  // Results, grouped under the part they were found for, cheapest first.
  const groups = useMemo(() => {
    const words = q.trim().toLowerCase();
    const shown = view.items.filter(
      (i) =>
        (showAll || nameMatches(i.name, i.query)) &&
        (!site || i.source === site) &&
        (!inStockOnly || i.inStock !== false) &&
        (!words || nameMatches(i.name, words)),
    );
    return view.watches
      .map((w) => ({
        watch: w,
        items: shown
          .filter((i) => i.query === w.query)
          .sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity)),
        hidden: view.items.filter((i) => i.query === w.query).length,
      }))
      .filter((g) => !words || g.items.length > 0);
  }, [view, q, site, inStockOnly, showAll]);

  const never = !view.status.lastRunAt;

  return (
    <div className="space-y-4">
      <Link
        href="/admin/suppliers"
        className="inline-flex items-center gap-1.5 text-sm font-bold text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> Suppliers
      </Link>

      <div className="flex items-start justify-between gap-3 sm:items-end">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">Market prices</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Part prices from supplier websites, checked every morning at 6:00 or when you tap Refresh. Website prices
            are retail; your trade price may be lower.
          </p>
        </div>
        <Button
          size="lg"
          className="shrink-0 px-4"
          disabled={refreshing || view.demo}
          onClick={refresh}
        >
          <RefreshCw className={cn(refreshing && "animate-spin")} /> {refreshing ? "Checking…" : "Refresh"}
        </Button>
      </div>

      {view.demo ? (
        <p className="rounded-2xl bg-warning/15 px-4 py-3 text-sm font-bold text-warning">
          The demo doesn't contact supplier websites, so Refresh is off here.
        </p>
      ) : null}

      {refreshing ? (
        <p className="flex items-center gap-2 rounded-2xl bg-primary/10 px-4 py-3 text-sm font-bold text-primary">
          <Loader2 className="size-4 animate-spin" /> Checking {view.sources.length} websites
          {view.watches.length > 0 ? ` for ${view.watches.length === 1 ? "1 part" : `${view.watches.length} parts`}` : ""}. This
          can take a minute or two.
        </p>
      ) : null}

      {/* Each website: did its last check work, and how fresh are its prices. */}
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {view.sources.map((s) => {
          const st = view.status.sources[s.key];
          const count = view.items.filter((i) => i.source === s.key && nameMatches(i.name, i.query)).length;
          return (
            <div key={s.key} className="flex items-start gap-3 rounded-[1.5rem] bg-card p-4">
              <span
                className={cn(
                  "grid size-10 shrink-0 place-items-center rounded-2xl",
                  !st ? "bg-secondary text-muted-foreground" : st.ok ? "bg-success/15 text-success" : "bg-warning/15 text-warning",
                )}
              >
                {!st || st.ok ? <CircleCheck className="size-5" /> : <CircleAlert className="size-5" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-extrabold">
                  {s.label}{" "}
                  <a
                    href={`https://${s.site}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-sm font-bold text-muted-foreground hover:text-primary hover:underline"
                  >
                    {s.site}
                  </a>
                </p>
                <p className="text-sm text-muted-foreground">
                  {!st
                    ? "Not checked yet"
                    : st.ok
                      ? `${count} ${count === 1 ? "price" : "prices"} · updated ${when(st.at)}`
                      : st.error}
                </p>
                {st && !st.ok ? (
                  <p className="text-xs text-muted-foreground">
                    {st.lastOkAt ? `Showing its prices from ${when(st.lastOkAt)}.` : "No prices from this site yet."}{" "}
                    Tried {when(st.at)}.
                  </p>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>

      {/* What to look up. */}
      <section className="rounded-[1.75rem] bg-card p-4 sm:p-5">
        <h2 className="font-extrabold">Parts to watch</h2>
        <p className="text-sm text-muted-foreground">
          Each one is searched on every website. Be specific: <span className="font-bold">iPhone 13 display</span>,{" "}
          <span className="font-bold">Redmi Note 12 battery</span>.
        </p>
        {view.watches.length > 0 ? (
          <ul className="mt-3 flex flex-wrap gap-2">
            {view.watches.map((w) => (
              <li key={w.id} className="inline-flex h-9 items-center gap-1 rounded-full bg-secondary pr-1 pl-3.5 text-sm font-bold">
                {w.query}
                <button
                  type="button"
                  aria-label={`Stop watching ${w.query}`}
                  disabled={busy !== null || refreshing}
                  onClick={() => remove(w.id)}
                  className="grid size-7 place-items-center rounded-full text-muted-foreground hover:bg-card hover:text-destructive disabled:opacity-50"
                >
                  {busy === w.id ? <Loader2 className="size-3.5 animate-spin" /> : <X className="size-3.5" />}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        <form onSubmit={add} className="mt-3 flex gap-2 sm:max-w-md">
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Add a part, e.g. iPhone 13 display"
            aria-label="Part to watch"
            maxLength={60}
            className="h-11 rounded-2xl"
          />
          <Button type="submit" variant="secondary" className="h-11 shrink-0" disabled={busy !== null || !draft.trim()}>
            {busy === "add" ? <Loader2 className="animate-spin" /> : <Plus />} Add
          </Button>
        </form>
      </section>

      {view.watches.length === 0 ? (
        <div className="rounded-[1.75rem] bg-card px-6 py-14 text-center">
          <TrendingUp className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-3 font-bold">No parts watched yet</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Tap <span className="font-bold text-foreground">Refresh</span> to start with displays for the phones you
            repair most, or add your own parts above. After that, prices update every morning.
          </p>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <div className="relative md:w-80">
              <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Filter, e.g. pro max"
                aria-label="Filter prices"
                className="h-12 rounded-2xl border-transparent bg-card pl-11"
              />
            </div>
            <nav aria-label="Filters" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
              <Chip on={!site} onClick={() => setSite(null)}>
                All sites
              </Chip>
              {view.sources.map((s) => (
                <Chip key={s.key} on={site === s.key} onClick={() => setSite(site === s.key ? null : s.key)}>
                  {s.label}
                </Chip>
              ))}
              <Chip on={inStockOnly} onClick={() => setInStockOnly((v) => !v)}>
                In stock
              </Chip>
              <Chip on={showAll} onClick={() => setShowAll((v) => !v)}>
                Close matches too
              </Chip>
            </nav>
          </div>

          {never ? (
            <p className="rounded-[1.75rem] bg-card px-6 py-10 text-center text-muted-foreground">
              Tap <span className="font-bold text-foreground">Refresh</span> to get the first prices.
            </p>
          ) : groups.length === 0 ? (
            <p className="rounded-[1.75rem] bg-card px-6 py-10 text-center text-muted-foreground">Nothing matches.</p>
          ) : (
            <div className="space-y-4">
              {groups.map(({ watch, items, hidden }) => (
                <section key={watch.id} className="rounded-[1.75rem] bg-card p-4 sm:p-5">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                    <h2 className="text-lg font-extrabold">{watch.query}</h2>
                    {items[0]?.price != null ? (
                      <p className="text-sm text-muted-foreground">
                        {items.length} {items.length === 1 ? "price" : "prices"} · from{" "}
                        <span className="font-bold text-foreground">{formatLKR(items[0].price)}</span>
                      </p>
                    ) : null}
                  </div>
                  {items.length === 0 ? (
                    <p className="mt-2 rounded-2xl bg-secondary/50 px-3 py-2.5 text-sm text-muted-foreground">
                      {hidden > 0
                        ? `No exact matches. Tap "Close matches too" to see ${hidden} related ${hidden === 1 ? "item" : "items"}.`
                        : "No website listed this on the last check. Try different words, e.g. the model without the brand."}
                    </p>
                  ) : (
                    <ul className="mt-3 divide-y divide-border rounded-2xl bg-secondary/50 px-3">
                      {items.map((i) => (
                        <PriceRow key={i.id} item={i} site={label(i.source)} busy={busy === i.id} onSave={() => save(i)} />
                      ))}
                    </ul>
                  )}
                </section>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}

function PriceRow({ item: i, site, busy, onSave }: { item: MarketItem; site: string; busy: boolean; onSave: () => void }) {
  const change = i.price != null && i.previousPrice != null ? i.price - i.previousPrice : 0;
  return (
    <li className="flex items-center gap-3 py-2.5">
      <div className="min-w-0 flex-1">
        <a
          href={i.url}
          target="_blank"
          rel="noreferrer"
          className="group inline text-sm leading-snug font-bold hover:text-primary hover:underline"
        >
          {i.name}
          <ExternalLink className="ml-1 inline size-3.5 align-[-2px] text-muted-foreground group-hover:text-primary" />
        </a>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
          <span className="rounded-full bg-card px-2 py-0.5 font-bold">{site}</span>
          {i.inStock === false ? (
            <span className="font-bold text-destructive">Out of stock</span>
          ) : i.inStock ? (
            <span className="font-bold text-success">In stock</span>
          ) : null}
          {i.category ? <span className="hidden truncate sm:inline">{i.category}</span> : null}
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className="font-extrabold tabular-nums">{i.price != null ? formatLKR(i.price) : "No price"}</p>
        {change !== 0 && i.priceChangedAt ? (
          <p
            className={cn(
              "flex items-center justify-end gap-0.5 text-xs font-bold tabular-nums",
              change > 0 ? "text-destructive" : "text-success",
            )}
            title={`Was ${formatLKR(i.previousPrice!)} until ${formatDate(i.priceChangedAt)}`}
          >
            {change > 0 ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />}
            {formatLKR(Math.abs(change))}
          </p>
        ) : null}
      </div>
      <button
        type="button"
        onClick={onSave}
        disabled={busy || i.price == null}
        title="Save this price on your Suppliers list"
        aria-label={`Save ${i.name} to suppliers`}
        className="grid size-9 shrink-0 place-items-center rounded-xl text-muted-foreground hover:bg-card hover:text-primary disabled:opacity-40"
      >
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Store className="size-4" />}
      </button>
    </li>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex h-10 shrink-0 items-center rounded-full px-3.5 text-sm font-bold whitespace-nowrap transition-colors",
        on ? "bg-ink text-ink-foreground" : "bg-card text-foreground hover:bg-accent",
      )}
    >
      {children}
    </button>
  );
}
