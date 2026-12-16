// The supplier websites Market prices reads, and how to read each one.
//
// Each site has a search URL and a parser that turns the search results page
// into products. The parsers only look at the page's HTML, so they're plain
// functions with no network or database: lib/market-prices does the fetching
// and saving. When a site redesigns its pages a parser can stop finding
// anything; the refresh then marks that site "couldn't update" and keeps its
// last good prices rather than wiping them.
//
// Not here: cellparts.lk. It puts every automated visitor behind a CAPTCHA
// ("Bot Verification") page, and getting past that isn't something we do.

export type ScrapedProduct = {
  url: string;
  name: string;
  category: string | null;
  price: number | null;
  inStock: boolean | null;
};

export type MarketSource = {
  key: string;
  label: string;
  site: string;
  /** Search results page for one query (page counts from 1). */
  searchUrl: (query: string, page: number) => string;
  /** Products listed on that page. */
  parse: (html: string, pageUrl: string) => ScrapedProduct[];
  /** Pages to read per search at most, and how many products a full page holds. */
  maxPages: number;
  pageSize: number;
};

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
      item.match(/class="[^"]*(?:woocommerce-loop-product__title|product-title|product-name)[^"]*"[^>]*>([\s\S]*?)<\/(?:h\d|a|div|p|span)>/) ??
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

// ── The list ────────────────────────────────────────────────────────

export const MARKET_SOURCES: MarketSource[] = [
  {
    key: "transasia",
    label: "TransAsia",
    site: "transasia.lk",
    searchUrl: (q, page) =>
      `https://transasia.lk/shop?q=${encodeURIComponent(q)}${page > 1 ? `&page=${page}` : ""}`,
    parse: parseTransAsia,
    maxPages: 2,
    pageSize: 12,
  },
  {
    key: "mobileparts",
    label: "Mobile Parts",
    site: "mobileparts.lk",
    searchUrl: (q, page) =>
      `https://mobileparts.lk/${page > 1 ? `page/${page}/` : ""}?s=${encodeURIComponent(q)}&post_type=product`,
    parse: parseWooCommerce,
    maxPages: 1,
    pageSize: 12,
  },
];

export function marketSource(key: string): MarketSource | undefined {
  return MARKET_SOURCES.find((s) => s.key === key);
}

/**
 * Whether a product name is about the search: every word of the search shows
 * up in the name ("iphone 13 display" ⇒ "Iphone 13 PRO DD LCD Display").
 * Site searches are loose and also return accessories and other models, so
 * the results page shows only these unless asked for everything.
 */
export function nameMatches(name: string, query: string): boolean {
  const n = ` ${name.toLowerCase().replace(/[^a-z0-9]+/g, " ")} `;
  return query
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .every((w) => n.includes(` ${w}`));
}
