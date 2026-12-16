import "server-only";
import { prisma } from "@/lib/prisma";
import { getSetting, setSetting } from "@/lib/settings";
import { hit } from "@/lib/rate-limit";
import { DEMO_MODE } from "@/lib/config";
import { popularModels } from "@/lib/popular-models";
import { MARKET_SOURCES, modelOnly, nameMatches, type MarketSource, type ScrapedProduct } from "@/lib/market-sources";

// Reading part prices off supplier websites. Runs once every morning (Vercel
// Cron → /api/cron/market-prices) and when someone taps Refresh on Market
// prices; never when a page is opened. It goes politely: one request at a
// time, a pause between them, a couple of pages per search at most.

export const MAX_WATCHES = 30;

/** How long a manual Refresh blocks the next one, so the button can't hammer the sites. */
const REFRESH_GAP_MS = 3 * 60_000;
/** The scheduled run skips if prices were already refreshed this recently. */
const SCHEDULE_GAP_MS = 20 * 60 * 60_000;
/** Pause between two requests to the same site. */
const PAUSE_MS = 800;
const REQUEST_TIMEOUT_MS = 20_000;
/** Stop starting new requests after this long, to finish inside the function limit. */
const TIME_BUDGET_MS = 240_000;
/** Products no site has listed for this long are forgotten. */
const FORGET_AFTER_MS = 30 * 24 * 60 * 60_000;

const STATUS_KEY = "market_prices_status";
const USER_AGENT = "Mozilla/5.0 (compatible; MobiluxPriceCheck/1.0; once-a-day part price check)";

export type SourceStatus = {
  /** The last run's outcome for this site. */
  ok: boolean;
  at: string;
  count: number;
  error: string | null;
  /** When this site last updated fine: its prices are from then. */
  lastOkAt: string | null;
};

export type MarketStatus = {
  lastRunAt: string | null;
  lastRunBy: string | null;
  sources: Record<string, SourceStatus>;
};

export async function getMarketStatus(): Promise<MarketStatus> {
  try {
    const s = JSON.parse((await getSetting(STATUS_KEY)) ?? "null");
    if (s && typeof s === "object") return { lastRunAt: null, lastRunBy: null, sources: {}, ...s };
  } catch {}
  return { lastRunAt: null, lastRunBy: null, sources: {} };
}

export type RefreshResult =
  | { ok: true; status: MarketStatus }
  | { ok: false; error: string; status?: MarketStatus };

/**
 * Searches every site for every watched part and saves what they list.
 * `by` is who asked: "schedule" for the daily run, else a staff member's name.
 */
export async function refreshMarketPrices(by: string): Promise<RefreshResult> {
  if (DEMO_MODE) return { ok: false, error: "The demo doesn't contact supplier websites." };

  const before = await getMarketStatus();
  if (by === "schedule" && before.lastRunAt && Date.now() - Date.parse(before.lastRunAt) < SCHEDULE_GAP_MS) {
    return { ok: false, error: "Already refreshed today.", status: before };
  }
  // One run at a time, and at most one every few minutes from any button.
  const gate = await hit("market-prices:refresh", 1, REFRESH_GAP_MS);
  if (!gate.ok) {
    const mins = Math.ceil(gate.retryAfter / 60);
    return {
      ok: false,
      error: `Prices were just refreshed. Try again in ${mins === 1 ? "a minute" : `${mins} minutes`}.`,
      status: before,
    };
  }

  // Nothing to look up yet: start with the parts this shop needs most.
  if ((await prisma.priceWatch.count()) === 0) {
    await prisma.priceWatch.createMany({ data: (await starterWatches()).map((query) => ({ query })), skipDuplicates: true });
  }

  const watches = await prisma.priceWatch.findMany({ orderBy: { createdAt: "asc" }, take: MAX_WATCHES });
  const queries = watches.map((w) => w.query);
  const started = Date.now();
  const now = new Date();
  const sources: Record<string, SourceStatus> = { ...before.sources };

  // Every site at once, each one at its own polite pace.
  await Promise.all(
    MARKET_SOURCES.map(async (source) => {
      const prev = before.sources[source.key];
      if (queries.length === 0) {
        sources[source.key] = { ok: true, at: now.toISOString(), count: 0, error: null, lastOkAt: prev?.lastOkAt ?? null };
        return;
      }
      const { found, error } =
        source.mode === "catalogue"
          ? await readCatalogue(source, queries, started)
          : await readSearches(source, queries, started);
      if (found.size > 0) await save(source.key, found, now);
      // lastOkAt moves only on a complete run: products it didn't see are then
      // gone from the site. After a partial one, the older prices still show.
      sources[source.key] = {
        ok: !error,
        at: now.toISOString(),
        count: found.size,
        error,
        lastOkAt: error ? (prev?.lastOkAt ?? null) : now.toISOString(),
      };
    }),
  );

  await prisma.marketPrice.deleteMany({ where: { lastSeenAt: { lt: new Date(Date.now() - FORGET_AFTER_MS) } } });

  const status: MarketStatus = { lastRunAt: now.toISOString(), lastRunBy: by, sources };
  await setSetting(STATUS_KEY, JSON.stringify(status));
  return { ok: true, status };
}

const STARTERS = 8;
const FALLBACK_STARTERS = [
  "iPhone 11 display",
  "iPhone 12 display",
  "iPhone 13 display",
  "Galaxy A12 display",
  "Redmi Note 12 display",
  "iPhone 11 battery",
];

/**
 * The first parts to watch: displays for the models this shop repairs most
 * (taking each brand's top model in turn), or a common list for a new shop.
 */
async function starterWatches(): Promise<string[]> {
  const byBrand = Object.values(await popularModels());
  const out: string[] = [];
  for (let i = 0; out.length < STARTERS && byBrand.some((list) => list[i]); i++) {
    for (const list of byBrand) if (list[i] && out.length < STARTERS) out.push(`${list[i]} display`);
  }
  return out.length > 0 ? out : FALLBACK_STARTERS;
}

type Found = Map<string, { product: ScrapedProduct; query: string }>;

/** Keeps a product under the search it's really about, when two found it. */
function keep(found: Found, p: ScrapedProduct, query: string) {
  if (!p.name || !p.url) return;
  const had = found.get(p.url);
  if (!had || (!nameMatches(had.product.name, had.query) && nameMatches(p.name, query))) {
    found.set(p.url, { product: p, query });
  }
}

/** One page, with the pause before it; null if the time is up. */
async function readPage(source: MarketSource, url: string, first: boolean, started: number) {
  if (Date.now() - started > TIME_BUDGET_MS) return null;
  if (!first) await sleep(PAUSE_MS);
  return source.parse(await fetchPage(url, source.timeoutMs ?? REQUEST_TIMEOUT_MS), url);
}

const OUT_OF_TIME = "Ran out of time before every part was checked.";
const NOTHING_READ = "No products could be read from the site. Its pages may have changed.";

async function readSearches(
  source: Extract<MarketSource, { mode: "search" }>,
  queries: string[],
  started: number,
): Promise<{ found: Found; error: string | null }> {
  const found: Found = new Map();
  let failures = 0;
  let lastError: string | null = null;
  let pagesRead = 0;
  let listed = 0;

  for (const query of queries) {
    // Some sites want every word in the name, so "iPhone 13 display" finds
    // nothing where "iPhone 13" finds its "LCD for iPhone 13": try that next.
    const tries = [query, modelOnly(query)].filter((t, i, all) => t.trim() && all.indexOf(t) === i);
    try {
      for (const t of tries) {
        let got = 0;
        for (let page = 1; page <= source.maxPages; page++) {
          const products = await readPage(source, source.searchUrl(t, page), pagesRead === 0, started);
          if (!products) return { found, error: lastError ?? OUT_OF_TIME };
          pagesRead++;
          got += products.length;
          for (const p of products) keep(found, p, query);
          if (products.length < source.pageSize) break;
        }
        listed += got;
        if (got > 0) break;
      }
    } catch (e) {
      failures++;
      lastError = describe(e);
      // A site that won't answer at all: don't keep knocking for every part.
      if (pagesRead === 0 && failures >= 2) return { found, error: lastError };
    }
  }
  if (pagesRead === 0) return { found, error: lastError };
  // Pages came back but nothing on any of them could be read, across several
  // searches: more likely the site changed than that it sells none of them.
  if (listed === 0 && pagesRead >= 4 && found.size === 0) return { found, error: NOTHING_READ };
  return { found, error: null };
}

async function readCatalogue(
  source: Extract<MarketSource, { mode: "catalogue" }>,
  queries: string[],
  started: number,
): Promise<{ found: Found; error: string | null }> {
  const found: Found = new Map();
  let listed = 0;
  try {
    for (let page = 1; page <= source.maxPages; page++) {
      const products = await readPage(source, source.catalogueUrl(page), page === 1, started);
      if (!products) return { found, error: OUT_OF_TIME };
      listed += products.length;
      for (const p of products) {
        const query = queries.find((q) => nameMatches(p.name, q));
        if (query) keep(found, p, query);
      }
      if (products.length < source.pageSize) break;
    }
  } catch (e) {
    return { found, error: describe(e) };
  }
  return { found, error: listed === 0 ? NOTHING_READ : null };
}

async function save(source: string, found: Found, now: Date) {
  const urls = [...found.keys()];
  const existing = await prisma.marketPrice.findMany({
    where: { source, url: { in: urls } },
    select: { url: true, price: true, previousPrice: true, priceChangedAt: true },
  });
  const byUrl = new Map(existing.map((e) => [e.url, e]));
  const writes = [];
  for (const [url, { product: p, query }] of found) {
    const old = byUrl.get(url);
    const oldPrice = old?.price == null ? null : Number(old.price);
    const changed = old != null && oldPrice != null && p.price != null && oldPrice !== p.price;
    const fields = {
      name: p.name.slice(0, 300),
      category: p.category?.slice(0, 200) ?? null,
      price: p.price,
      inStock: p.inStock,
      query,
      lastSeenAt: now,
    };
    writes.push(
      old
        ? prisma.marketPrice.update({
            where: { source_url: { source, url } },
            data: changed ? { ...fields, previousPrice: oldPrice, priceChangedAt: now } : fields,
          })
        : prisma.marketPrice.create({ data: { ...fields, source, url, firstSeenAt: now } }),
    );
  }
  // In batches, so a big run doesn't hold one long transaction.
  for (let i = 0; i < writes.length; i += 50) await prisma.$transaction(writes.slice(i, i + 50));
}

async function fetchPage(url: string, timeoutMs: number): Promise<string> {
  try {
    return await fetchOnce(url, timeoutMs);
  } catch (e) {
    // A slow moment on the site's side: one more try.
    if (e instanceof Error && e.name === "TimeoutError") return fetchOnce(url, timeoutMs);
    throw e;
  }
}

async function fetchOnce(url: string, timeoutMs: number): Promise<string> {
  const res = await fetch(url, {
    headers: { "user-agent": USER_AGENT, accept: "text/html,application/json;q=0.9", "accept-language": "en" },
    redirect: "follow",
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!res.ok) throw new Error(`The site answered ${res.status}${res.status === 403 ? " (blocked)" : ""}.`);
  const html = await res.text();
  if (/<title>\s*(Bot Verification|Just a moment|Attention Required)/i.test(html)) {
    throw new Error("The site showed a bot check instead of the page.");
  }
  return html;
}

function describe(e: unknown): string {
  if (e instanceof Error) {
    if (e.name === "TimeoutError" || e.name === "AbortError") return "The site took too long to answer.";
    const cause = (e as { cause?: { code?: string } }).cause?.code;
    if (cause === "ECONNRESET" || /TLS|socket/i.test(e.message + (cause ?? ""))) {
      return "The site closed the connection. It may block visitors from outside Sri Lanka, or be down.";
    }
    if (cause === "ENOTFOUND") return "The site's address couldn't be found.";
    if (/^The site/.test(e.message)) return e.message;
    return `Couldn't reach the site (${cause ?? e.message}).`;
  }
  return "Couldn't reach the site.";
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

// ── What the Market prices page shows ───────────────────────────────

export type MarketItem = {
  id: string;
  source: string;
  url: string;
  name: string;
  category: string | null;
  price: number | null;
  previousPrice: number | null;
  priceChangedAt: string | null;
  inStock: boolean | null;
  query: string;
  lastSeenAt: string;
};

export type MarketView = {
  watches: { id: string; query: string }[];
  items: MarketItem[];
  status: MarketStatus;
  sources: { key: string; label: string; site: string }[];
  demo: boolean;
};

export async function loadMarketView(): Promise<MarketView> {
  const [watches, rows, status] = await Promise.all([
    prisma.priceWatch.findMany({ orderBy: { createdAt: "asc" }, select: { id: true, query: true } }),
    prisma.marketPrice.findMany({ orderBy: [{ query: "asc" }, { price: "asc" }] }),
    getMarketStatus(),
  ]);
  const watched = new Set(watches.map((w) => w.query));
  const items = rows
    // Only what each site still listed on its last complete check (a site
    // that failed keeps showing its last good prices).
    .filter((r) => {
      if (!watched.has(r.query)) return false;
      const okAt = status.sources[r.source]?.lastOkAt;
      return !okAt || r.lastSeenAt.getTime() >= Date.parse(okAt) - 10 * 60_000;
    })
    .map((r) => ({
      id: r.id,
      source: r.source,
      url: r.url,
      name: r.name,
      category: r.category,
      price: r.price == null ? null : Number(r.price),
      previousPrice: r.previousPrice == null ? null : Number(r.previousPrice),
      priceChangedAt: r.priceChangedAt?.toISOString() ?? null,
      inStock: r.inStock,
      query: r.query,
      lastSeenAt: r.lastSeenAt.toISOString(),
    }));
  return {
    watches,
    items,
    status,
    sources: MARKET_SOURCES.map(({ key, label, site }) => ({ key, label, site })),
    demo: DEMO_MODE,
  };
}
