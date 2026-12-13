import { z } from "zod";

// A price quote: what a repair will cost, made in the admin and sent to a
// customer as a picture or a PDF ("How much for an S21 display?"). Nothing is
// saved; the quote lives in the maker until it is downloaded.
//
// Two shapes:
//  - "total": the lines add up (display + labour), with an optional discount
//    on the whole quote.
//  - "options": the customer picks one line (original display, or a copy).
//    Each line keeps its own price and discount, and there is no total.

export const QUOTE_MODES = ["total", "options"] as const;
export type QuoteMode = (typeof QUOTE_MODES)[number];

export const VALID_DAYS = [3, 7, 14, 30] as const;

const money = z.coerce.number().min(0).max(10_000_000);

export const quoteLineSchema = z.object({
  name: z.string().trim().min(1, "Name each line").max(80),
  note: z.string().trim().max(120).default(""),
  price: money,
  /** Off this line, in rupees. Never more than the line's price. */
  discount: money.default(0),
});

export const quoteSchema = z.object({
  number: z.string().trim().min(1).max(30),
  /** ISO date the quote was made. */
  date: z.string().datetime(),
  validDays: z.coerce.number().int().min(1).max(90),
  mode: z.enum(QUOTE_MODES),
  customerName: z.string().trim().max(60).default(""),
  customerPhone: z.string().trim().max(20).default(""),
  device: z.string().trim().max(60).default(""),
  lines: z.array(quoteLineSchema).min(1, "Add at least one line").max(12),
  /** A discount on the whole quote ("total" mode only). */
  extra: z.object({
    kind: z.enum(["amount", "percent"]),
    value: z.coerce.number().min(0).max(10_000_000),
    label: z.string().trim().max(40).default(""),
  }),
  notes: z.string().trim().max(400).default(""),
});

export type QuoteLine = z.infer<typeof quoteLineSchema>;
export type Quote = z.infer<typeof quoteSchema>;

export type ComputedLine = QuoteLine & { discount: number; final: number };

export type ComputedQuote = {
  lines: ComputedLine[];
  /** Before any discount. */
  subtotal: number;
  /** Off the lines themselves. */
  lineDiscounts: number;
  /** Off the whole quote, in rupees. */
  extraAmount: number;
  extraLabel: string;
  total: number;
  /** Everything taken off, for the "You save" line. */
  saved: number;
  validUntil: Date;
};

const round = (n: number) => Math.round(n * 100) / 100;

export function computeQuote(q: Pick<Quote, "lines" | "extra" | "mode" | "date" | "validDays">): ComputedQuote {
  const lines = q.lines.map((l) => {
    const price = Math.max(0, Number(l.price) || 0);
    const discount = Math.min(price, Math.max(0, Number(l.discount) || 0));
    return { ...l, price, discount, final: round(price - discount) };
  });
  const subtotal = round(lines.reduce((sum, l) => sum + l.price, 0));
  const lineDiscounts = round(lines.reduce((sum, l) => sum + l.discount, 0));
  const afterLines = round(subtotal - lineDiscounts);

  let extraAmount = 0;
  if (q.mode === "total") {
    const value = Math.max(0, Number(q.extra.value) || 0);
    extraAmount = q.extra.kind === "percent" ? (afterLines * Math.min(value, 100)) / 100 : value;
    extraAmount = round(Math.min(afterLines, extraAmount));
  }
  const percent = Math.min(Number(q.extra.value) || 0, 100);
  const extraLabel =
    (q.extra.label.trim() || "Discount") + (q.extra.kind === "percent" ? ` (${percent}%)` : "");

  const validUntil = new Date(q.date);
  validUntil.setDate(validUntil.getDate() + q.validDays);

  return {
    lines,
    subtotal,
    lineDiscounts,
    extraAmount,
    extraLabel,
    total: round(afterLines - extraAmount),
    saved: round(lineDiscounts + extraAmount),
    validUntil,
  };
}

/** "Q-261213-1705": the date and time it was made, so it needs no counter. */
export function quoteNumber(at = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Colombo",
    year: "2-digit",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `Q-${get("year")}${get("month")}${get("day")}-${get("hour")}${get("minute")}`;
}

/** Rupees without the currency code: "24,500" or "24,500.50". */
export function rupees(n: number): string {
  return n.toLocaleString("en-LK", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

/** A file name like "Quote Q-261213-1705 Samsung Galaxy S21". */
export function quoteFileName(q: Pick<Quote, "number" | "device">, ext: "png" | "pdf"): string {
  // Plain letters only: the name goes into a download header.
  const device = q.device.replace(/[^A-Za-z0-9 +()-]/g, "").replace(/\s+/g, " ").trim();
  return `Quote ${q.number}${device ? ` ${device}` : ""}.${ext}`;
}

/** The note printed when the owner leaves Notes empty. */
export const DEFAULT_QUOTE_NOTE =
  "Price includes fitting and testing. If we find other damage once the phone is open, we'll tell you before doing anything more.";
