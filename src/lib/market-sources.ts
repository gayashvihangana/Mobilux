// The supplier websites Market prices reads, and how to read each one.
//
// Most sites are read through their own search: one request per watched part.
// A site whose search doesn't work for us is read as a "catalogue" instead:
// its whole spare-parts section, once per refresh, matched to the watched
// parts here. Each site has a parser that turns a page (HTML, or the JSON a
// site's own search uses) into products; parsers are plain functions with no
// network or database, and lib/market-prices does the fetching and saving.
// When a site redesigns its pages a parser can stop finding anything; the
// refresh then marks that site "couldn't update" and keeps its last good
// prices rather than wiping them. Each site's robots.txt allows what's read.
//
// Not here, because they block automated visitors, and getting past that
// isn't something we do: cellparts.lk (a CAPTCHA "Bot Verification" page)
// and srmobile.lk (a firewall that answers 403 Forbidden).

export type ScrapedProduct = {
  url: string;
  name: string;
  category: string | null;
  price: number | null;
  inStock: boolean | null;
};

type SourceBase = {
  key: string;
  label: string;
  site: string;
  /** Products on one page (HTML or JSON text). */
  parse: (text: string, pageUrl: string) => ScrapedProduct[];
  /** Pages to read at most, and how many products a full page holds. */
  maxPages: number;
  pageSize: number;
  /** How long to wait for one page, for a slow site. Default 20 s. */
  timeoutMs?: number;
};

export type MarketSource =
  | (SourceBase & {
      mode: "search";
      /** Search results for one query (page counts from 1). */
      searchUrl: (query: string, page: number) => string;
    })
  | (SourceBase & {
      mode: "catalogue";
      /** One page of the site's spare-parts listing (page counts from 1). */
      catalogueUrl: (page: number) => string;
    });

// ── Small HTML helpers ──────────────────────────────────────────────
// Regexes rather than a DOM library: the pages are machine-made and regular,
// and this keeps the project free of an HTML-parser dependency.

const ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  "#039": "'",
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, code: string) => {
    if (code[0] === "#") {
      const n = code[1] === "x" || code[1] === "X" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[code.toLowerCase()] ?? m;
  });
}

export function stripTags(s: string): string {
  return decodeEntities(s.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim();
}

/** "Rs. 17,765.00" → 17765. The last amount wins, so a sale price beats the crossed-out one. */
export function parseLKR(text: string): number | null {
  const amounts = [...stripTags(text).matchAll(/(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?/g)]
    .map((m) => Number(m[1].replace(/,/g, "") + (m[2] ? `.${m[2]}` : "")))
    .filter((n) => Number.isFinite(n) && n > 0);
  return amounts.length > 0 ? amounts[amounts.length - 1] : null;
}

function absolute(href: string, base: string): string {
  try {
    return new URL(decodeEntities(href), base).toString();
  } catch {
    return href;
  }
}

/** Splits a page at each opening tag that matches `open`, one chunk per item. */
function chunks(html: string, open: RegExp): string[] {
  const starts = [...html.matchAll(new RegExp(open.source, open.flags.includes("g") ? open.flags : open.flags + "g"))].map(
    (m) => m.index ?? 0,
  );
  return starts.map((s, i) => html.slice(s, starts[i + 1] ?? Math.min(html.length, s + 8000)));
}

// ── TransAsia (transasia.lk) ────────────────────────────────────────
// Each product is an <article class="pcard"> with the category, name, price
// and an "In stock" label; out-of-stock items show a "Notify" button instead
// of Add to Cart. 12 per page.

export function parseTransAsia(html: string, pageUrl: string): ScrapedProduct[] {
  const out: ScrapedProduct[] = [];
  for (const card of chunks(html, /<article[^>]*class="[^"]*\bpcard\b[^"]*"/)) {
    const nameM = card.match(/class="pcard-name"[^>]*>\s*<a[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    if (!nameM) continue;
    const catM = card.match(/class="pcard-cat"[^>]*>([\s\S]*?)<\/span>/);
    const priceM = card.match(/class="pcard-price"[^>]*>([\s\S]*?)<\/div>/);
    const stockM = card.match(/class="stock[^"]*"[^>]*>([\s\S]*?)<\/span>/);
    let inStock: boolean | null = null;
    if (stockM) inStock = !/out|sold|notify/i.test(stripTags(stockM[1]));
    else if (/btn-cart ghost|Notify/i.test(card)) inStock = false;
    out.push({
      url: absolute(nameM[1], pageUrl),
      name: stripTags(nameM[2]),
      category: catM ? stripTags(catM[1]) || null : null,
      price: priceM ? parseLKR(priceM[1]) : null,
      inStock,
    });
  }
  return out;
}

// ── WooCommerce shops (mobileparts.lk) ──────────────────────────────
// The standard WooCommerce product list: each item carries the class
// "type-product", plus "instock" or "outofstock"; the title is a
// woocommerce-loop-product__title and the price a woocommerce-Price-amount
// (inside <ins> when on sale). A search with one result can land straight on
// that product's page, which is read from its schema.org data instead.

export function parseWooCommerce(html: string, pageUrl: string): ScrapedProduct[] {
  const out: ScrapedProduct[] = [];
  for (const item of chunks(html, /<(?:li|div)[^>]*class="[^"]*\btype-product\b[^"]*"/)) {
    const cls = item.match(/class="([^"]*)"/)?.[1] ?? "";
    const titleM =
      item.match(/class="[^"]*(?:woocommerce-loop-product__title|wd-entities-title|product-title|product-name)[^"]*"[^>]*>([\s\S]*?)<\/(?:h\d|a|div|p|span)>/) ??
      null;
    const linkM = item.match(/<a[^>]*href="([^"]*\/product\/[^"]*)"/) ?? item.match(/<a[^>]*href="([^"]+)"/);
    if (!titleM || !linkM) continue;
    // The price: the sale price in <ins> if there is one, else the first amount.
    const at = item.search(/class="price"/);
    const priceHtml = at >= 0 ? item.slice(at, at + 1500) : "";
    const scope = priceHtml.match(/<ins[^>]*>([\s\S]*?)<\/ins>/)?.[1] ?? priceHtml;
    const amount =
      scope.match(/<bdi>([\s\S]*?)<\/bdi>/)?.[1] ??
      scope.match(/woocommerce-Price-amount[^>]*>([\s\S]{0,200}?)<\/span>\s*<\/span>/)?.[1] ??
      "";
    out.push({
      url: absolute(linkM[1], pageUrl),
      name: stripTags(titleM[1]),
      category: cls.match(/product_cat-([\w-]+)/)?.[1]?.replace(/-/g, " ") ?? null,
      price: parseLKR(amount),
      inStock: /\boutofstock\b/.test(cls) ? false : /\binstock\b/.test(cls) ? true : null,
    });
  }
  if (out.length > 0) return out;
  const single = parseJsonLdProduct(html, pageUrl);
  return single ? [single] : [];
}

/** A single product page's schema.org Product data, if it has one. */
export function parseJsonLdProduct(html: string, pageUrl: string): ScrapedProduct | null {
  for (const m of html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
    let data: unknown;
    try {
      data = JSON.parse(m[1]);
    } catch {
      continue;
    }
    const nodes: unknown[] = [];
    const walk = (v: unknown) => {
      if (Array.isArray(v)) v.forEach(walk);
      else if (v && typeof v === "object") {
        nodes.push(v);
        const graph = (v as Record<string, unknown>)["@graph"];
        if (graph) walk(graph);
      }
    };
    walk(data);
    for (const n of nodes as Record<string, unknown>[]) {
      const type = n["@type"];
      if (type !== "Product" && !(Array.isArray(type) && type.includes("Product"))) continue;
      const offers = (Array.isArray(n.offers) ? n.offers[0] : n.offers) as Record<string, unknown> | undefined;
      const spec = (Array.isArray(offers?.priceSpecification) ? offers.priceSpecification[0] : offers?.priceSpecification) as
        | Record<string, unknown>
        | undefined;
      const raw = offers?.price ?? offers?.lowPrice ?? spec?.price;
      const price = raw == null ? null : Number(String(raw).replace(/,/g, ""));
      const availability = String(offers?.availability ?? "");
      return {
        url: typeof n.url === "string" ? absolute(n.url, pageUrl) : pageUrl,
        name: stripTags(String(n.name ?? "")),
        category: null,
        price: price != null && Number.isFinite(price) && price > 0 ? price : null,
        inStock: /InStock/i.test(availability) ? true : /OutOfStock/i.test(availability) ? false : null,
      };
    }
  }
  return null;
}

// ── WooCommerce Store API (displaysl.lk) ────────────────────────────
// The public JSON product list WooCommerce gives every shop's storefront
// (/wp-json/wc/store/v1/products). Prices come in minor units: "750000" with
// currency_minor_unit 2 is LKR 7,500.

export function parseWooStoreApi(text: string): ScrapedProduct[] {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  const out: ScrapedProduct[] = [];
  for (const p of data as Record<string, unknown>[]) {
    const prices = (p.prices ?? {}) as Record<string, unknown>;
    const minor = Number(prices.currency_minor_unit ?? 0);
    const raw = Number(prices.price);
    const cats = Array.isArray(p.categories) ? (p.categories as { name?: string }[]) : [];
    if (typeof p.name !== "string" || typeof p.permalink !== "string") continue;
    out.push({
      url: p.permalink,
      name: stripTags(p.name),
      category: cats.map((c) => stripTags(c.name ?? "")).filter(Boolean).join(" · ") || null,
      price: Number.isFinite(raw) && raw > 0 ? raw / 10 ** (Number.isFinite(minor) ? minor : 0) : null,
      inStock: typeof p.is_in_stock === "boolean" ? p.is_in_stock : null,
    });
  }
  return out;
}

// ── SP Electronics (spelectronics.lk) ───────────────────────────────
// Its own search feed, /api/v1/product/all?query=…: each item has a code,
// name, selling price, a discount percent and how many are in stock.

export function parseSpElectronics(text: string): ScrapedProduct[] {
  let data: { data?: { items?: Record<string, unknown>[] } };
  try {
    data = JSON.parse(text);
  } catch {
    return [];
  }
  const out: ScrapedProduct[] = [];
  for (const it of data.data?.items ?? []) {
    const name = typeof it.itmName === "string" ? stripTags(it.itmName) : "";
    if (!name || it.itmCode == null) continue;
    const selling = Number(it.selling);
    const off = Number(it.disPer) || 0;
    const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    out.push({
      url: `https://spelectronics.lk/product/${it.itmCode}/${slug}`,
      name,
      category: [it.catName, it.sCatName].filter((c) => typeof c === "string" && c).join(" · ") || null,
      price: Number.isFinite(selling) && selling > 0 ? Math.round(selling * (1 - off / 100) * 100) / 100 : null,
      inStock: it.inStock == null ? null : Number(it.inStock) > 0,
    });
  }
  return out;
}

// ── The list ────────────────────────────────────────────────────────

const q = encodeURIComponent;

export const MARKET_SOURCES: MarketSource[] = [
  {
    key: "transasia",
    label: "TransAsia",
    site: "transasia.lk",
    mode: "search",
    searchUrl: (query, page) => `https://transasia.lk/shop?q=${q(query)}${page > 1 ? `&page=${page}` : ""}`,
    parse: parseTransAsia,
    maxPages: 2,
    pageSize: 12,
  },
  {
    key: "displaylk",
    label: "Display.lk",
    site: "display.lk",
    mode: "search",
    searchUrl: (query, page) =>
      `https://display.lk/${page > 1 ? `page/${page}/` : ""}?s=${q(query)}&post_type=product`,
    parse: parseWooCommerce,
    maxPages: 2,
    pageSize: 24,
  },
  {
    key: "displaysl",
    label: "DisplaySL",
    site: "displaysl.lk",
    mode: "search",
    searchUrl: (query, page) =>
      `https://displaysl.lk/wp-json/wc/store/v1/products?search=${q(query)}&per_page=50&page=${page}`,
    parse: parseWooStoreApi,
    maxPages: 1,
    pageSize: 50,
  },
  {
    key: "spelectronics",
    label: "SP Electronics",
    site: "spelectronics.lk",
    mode: "search",
    searchUrl: (query, page) =>
      `https://spelectronics.lk/api/v1/product/all?query=${q(query)}&limit=50${page > 1 ? `&page=${page}` : ""}`,
    parse: parseSpElectronics,
    maxPages: 1,
    pageSize: 50,
  },
  {
    // Its search page ignores what's typed, so its Phone parts section (about
    // 300 items) is read whole and matched here.
    key: "mofo",
    label: "MOFO",
    site: "mofo.lk",
    mode: "catalogue",
    catalogueUrl: (page) =>
      `https://mofo.lk/product-category/phone-parts/${page > 1 ? `page/${page}/` : ""}?per_page=48`,
    parse: parseWooCommerce,
    maxPages: 10,
    pageSize: 48,
    // A page its server hasn't cached can take over 20 seconds.
    timeoutMs: 45_000,
  },
  {
    key: "mobileparts",
    label: "Mobile Parts",
    site: "mobileparts.lk",
    mode: "search",
    searchUrl: (query, page) =>
      `https://mobileparts.lk/${page > 1 ? `page/${page}/` : ""}?s=${q(query)}&post_type=product`,
    parse: parseWooCommerce,
    maxPages: 1,
    pageSize: 12,
  },
];

export function marketSource(key: string): MarketSource | undefined {
  return MARKET_SOURCES.find((s) => s.key === key);
}

// ── Matching names to searches ──────────────────────────────────────

/** Words sites use for the same part: a search for "display" also finds "LCD". */
const SAME_WORDS: string[][] = [
  ["display", "lcd", "oled", "amoled", "screen", "incell", "combo"],
  ["battery", "batt"],
  ["charging", "charge", "charger"],
  ["cover", "case"],
  ["galaxy", "samsung"],
];

/**
 * Words that make a listing something other than the part itself: "iPhone 11
 * battery" shouldn't match a battery connector or a battery repair cable,
 * unless the search asks for one.
 */
const NOT_THE_PART = [
  "connector", "fpc", "flex", "cable", "fixture", "sticker", "adhesive", "tape", "tool", "tester",
  "welding", "protector", "tempered", "ic", "chip", "holder", "bracket", "socket", "pin", "board",
];
const PART_WORDS = new Set(SAME_WORDS.flat().concat(["port", "flex", "back", "glass", "housing", "camera", "speaker", "touch"]));

/** Lower case, words only, and "13pro" split to "13 pro". */
function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/(\d)([a-z])/g, "$1 $2")
    .split(/[^a-z0-9+]+/)
    .filter(Boolean);
}

/**
 * Whether a product name is about the search: every word of the search shows
 * up in the name, allowing the usual other words for the same part
 * ("iPhone 13 display" ⇒ "Iphone 13 PRO DD LCD Display", "LCD for iPhone 13").
 * Site searches are loose and also return accessories and other models, so
 * the results page shows only these unless asked for everything.
 */
export function nameMatches(name: string, query: string): boolean {
  const nameWords = words(name);
  const queryWords = words(query);
  if (nameWords.some((w) => NOT_THE_PART.includes(w) && !queryWords.includes(w))) return false;
  const n = ` ${nameWords.join(" ")} `;
  return queryWords.every((w) => {
    const alts = SAME_WORDS.find((g) => g.includes(w)) ?? [w];
    return alts.some((a) => n.includes(` ${a}`));
  });
}

/** The search without part words ("iPhone 13 display" → "iPhone 13"), for sites whose search wants every word in the name. */
export function modelOnly(query: string): string {
  return query
    .split(/\s+/)
    .filter((w) => !PART_WORDS.has(w.toLowerCase()))
    .join(" ");
}
