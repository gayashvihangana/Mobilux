"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { FileDown, ImageDown, Loader2, Plus, RotateCcw, Share2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { WhatsAppIcon } from "@/components/whatsapp";
import { whatsappHref } from "@/lib/phone";
import {
  computeQuote,
  DEFAULT_QUOTE_NOTE,
  quoteFileName,
  quoteNumber,
  rupees,
  VALID_DAYS,
  type Quote,
  type QuoteMode,
} from "@/lib/quote";
import { formatDate, cn } from "@/lib/utils";
import { QuoteCard, QUOTE_CARD_WIDTH, type QuoteShop } from "./quote-card";

// The quote maker: a form on one side and the finished quote on the other,
// updating as you type. The quote is kept in this browser until "New quote",
// so a refresh or a trip to another page doesn't lose it.

const STORAGE_KEY = "quote-draft";

/** One tap adds a line with this name. */
const QUICK_LINES = [
  "Display replacement",
  "Battery replacement",
  "Charging port",
  "Back glass",
  "Camera glass",
  "Speaker",
  "Software & unlock",
  "Service charge",
];

type DraftLine = { id: string; name: string; note: string; price: string; discount: string };
type Draft = {
  number: string;
  date: string;
  validDays: number;
  mode: QuoteMode;
  customerName: string;
  customerPhone: string;
  device: string;
  lines: DraftLine[];
  extra: { kind: "amount" | "percent"; value: string; label: string };
  notes: string;
};

let nextId = 0;
const lineId = () => `l${Date.now().toString(36)}${(nextId++).toString(36)}`;
const blankLine = (name = ""): DraftLine => ({ id: lineId(), name, note: "", price: "", discount: "" });

function freshDraft(): Draft {
  const now = new Date();
  return {
    number: quoteNumber(now),
    date: now.toISOString(),
    validDays: 7,
    mode: "total",
    customerName: "",
    customerPhone: "",
    device: "",
    lines: [blankLine()],
    extra: { kind: "amount", value: "", label: "" },
    notes: "",
  };
}

const num = (v: string) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};

/** The draft as a quote. Empty lines are left out. */
function toQuote(d: Draft): Quote {
  return {
    number: d.number,
    date: d.date,
    validDays: d.validDays,
    mode: d.mode,
    customerName: d.customerName.trim(),
    customerPhone: d.customerPhone.trim(),
    device: d.device.trim(),
    lines: d.lines
      .filter((l) => l.name.trim() || num(l.price))
      .map((l) => ({
        name: l.name.trim() || "Repair",
        note: l.note.trim(),
        price: num(l.price),
        discount: num(l.discount),
      })),
    extra: { kind: d.extra.kind, value: num(d.extra.value), label: d.extra.label.trim() },
    notes: d.notes.trim(),
  };
}

/** What's missing before the quote can be sent, or null. */
function problem(d: Draft): string | null {
  const used = d.lines.filter((l) => l.name.trim() || num(l.price));
  if (used.length === 0) return "Add a line with a price first.";
  if (used.some((l) => !l.name.trim())) return "Give every line a name.";
  if (used.some((l) => !num(l.price))) return "Give every line a price.";
  return null;
}

/** A short WhatsApp message to go with the picture. */
function message(q: Quote): string {
  const c = computeQuote(q);
  const hi = q.customerName ? `Hi ${q.customerName.split(" ")[0]}! ` : "Hi! ";
  const lines = c.lines.map((l) => `• ${l.name}: LKR ${rupees(l.final)}`).join("\n");
  const end =
    q.mode === "total"
      ? `Total: LKR ${rupees(c.total)}${c.saved > 0 ? ` (you save LKR ${rupees(c.saved)})` : ""}`
      : "Let us know which one you'd like.";
  return `${hi}Here is the price${q.device ? ` for your ${q.device}` : ""}:\n${lines}\n${end}\nValid until ${formatDate(c.validUntil)}. Reply to go ahead.`;
}

function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function QuoteMaker({ shop, devices }: { shop: QuoteShop; devices: string[] }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState<"image" | "pdf" | "share" | null>(null);
  const [canShare, setCanShare] = useState(false);
  const [showWho, setShowWho] = useState(false);
  const cardRef = useRef<HTMLDivElement>(null);

  // Made in the browser, so the quote number and date are the visitor's now.
  useEffect(() => {
    let start = freshDraft();
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) start = { ...start, ...(JSON.parse(saved) as Draft) };
    } catch {
      // A broken saved copy just means a new quote.
    }
    if (!start.lines?.length) start.lines = [blankLine()];
    setDraft(start);
    setShowWho(!!(start.customerName || start.customerPhone));
    try {
      const probe = new File([""], "x.png", { type: "image/png" });
      setCanShare(!!navigator.canShare?.({ files: [probe] }));
    } catch {
      setCanShare(false);
    }
  }, []);

  useEffect(() => {
    if (!draft) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
    } catch {
      // Storage can be full or blocked; the maker still works.
    }
  }, [draft]);

  if (!draft) {
    return (
      <div className="grid place-items-center rounded-[28px] bg-card py-24 text-muted-foreground">
        <Loader2 className="size-6 animate-spin" />
      </div>
    );
  }

  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const setLine = (id: string, patch: Partial<DraftLine>) =>
    setDraft((d) => (d ? { ...d, lines: d.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) } : d));

  function addLine(name = "") {
    setDraft((d) => {
      if (!d) return d;
      // Fill an empty last line rather than leaving it behind.
      const last = d.lines[d.lines.length - 1];
      if (name && last && !last.name.trim() && !last.price) {
        return { ...d, lines: d.lines.map((l) => (l.id === last.id ? { ...l, name } : l)) };
      }
      if (d.lines.length >= 12) return d;
      return { ...d, lines: [...d.lines, blankLine(name)] };
    });
  }

  function removeLine(id: string) {
    setDraft((d) => {
      if (!d) return d;
      const lines = d.lines.filter((l) => l.id !== id);
      return { ...d, lines: lines.length ? lines : [blankLine()] };
    });
  }

  function newQuote() {
    setDraft(freshDraft());
    setShowWho(false);
    toast.success("New quote started.");
  }

  const quote = toQuote(draft);
  const computed = computeQuote(quote);

  async function pngBlob(): Promise<Blob> {
    const { toBlob } = await import("html-to-image");
    const node = cardRef.current;
    if (!node) throw new Error("No quote to save.");
    const blob = await toBlob(node, { pixelRatio: 2, backgroundColor: "#ffffff", cacheBust: true });
    if (!blob) throw new Error("Couldn't make the picture.");
    return blob;
  }

  async function run(kind: "image" | "pdf" | "share") {
    const missing = problem(draft!);
    if (missing) {
      toast.error(missing);
      return;
    }
    setBusy(kind);
    try {
      if (kind === "image") {
        saveBlob(await pngBlob(), quoteFileName(quote, "png"));
        toast.success("Picture saved. Attach it in WhatsApp.");
      } else if (kind === "pdf") {
        const res = await fetch("/admin/quotes/pdf", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(quote),
        });
        if (!res.ok) throw new Error((await res.text()) || "Couldn't make the PDF.");
        saveBlob(await res.blob(), quoteFileName(quote, "pdf"));
        toast.success("PDF saved.");
      } else {
        const file = new File([await pngBlob()], quoteFileName(quote, "png"), { type: "image/png" });
        await navigator.share({ files: [file], text: message(quote) });
      }
    } catch (err) {
      // Closing the share sheet is not an error.
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        toast.error(err instanceof Error ? err.message : "Something went wrong.");
      }
    } finally {
      setBusy(null);
    }
  }

  const chat = draft.customerPhone ? whatsappHref(draft.customerPhone, message(quote)) : null;
  const options = draft.mode === "options";

  return (
    <div className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1fr)_auto] xl:items-start">
      {/* The form */}
      <div className="min-w-0 space-y-5">
        <Section title="Which phone?" hint="Optional. Just a quote: no customer account or details needed.">
          <Field label="Phone model" id="q-device" optional>
            <Input
              id="q-device"
              list="q-devices"
              value={draft.device}
              onChange={(e) => set({ device: e.target.value })}
              placeholder="e.g. Samsung Galaxy S21"
              maxLength={60}
              autoComplete="off"
            />
            <datalist id="q-devices">
              {devices.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
          </Field>
          {showWho ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Their name" id="q-name" optional>
                <Input
                  id="q-name"
                  value={draft.customerName}
                  onChange={(e) => set({ customerName: e.target.value })}
                  placeholder="e.g. Kasun"
                  maxLength={60}
                />
              </Field>
              <Field label="Their number" id="q-phone" optional>
                <Input
                  id="q-phone"
                  type="tel"
                  inputMode="tel"
                  value={draft.customerPhone}
                  onChange={(e) => set({ customerPhone: e.target.value })}
                  placeholder="07X XXX XXXX"
                  maxLength={20}
                />
              </Field>
              <p className="text-xs text-muted-foreground sm:col-span-2">
                Shown on the quote. The number also lets you open a WhatsApp chat with them.
              </p>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowWho(true)}
              className="flex items-center gap-1.5 text-sm font-semibold text-primary hover:underline"
            >
              <Plus className="size-4" /> Add their name (optional)
            </button>
          )}
        </Section>

        <Section title="Prices">
          <div className="grid grid-cols-2 gap-1 rounded-2xl bg-secondary p-1" role="radiogroup" aria-label="How the prices work">
            <Toggle on={!options} onClick={() => set({ mode: "total" })}>
              Add up to a total
            </Toggle>
            <Toggle on={options} onClick={() => set({ mode: "options" })}>
              Options to pick from
            </Toggle>
          </div>
          <p className="text-sm text-muted-foreground">
            {options
              ? "Each line is a choice, like an original display or a copy. The customer picks one."
              : "Every line is part of the repair, and they add up to one total."}
          </p>

          <div className="space-y-3">
            {draft.lines.map((l, i) => (
              <div key={l.id} className="rounded-2xl border bg-background/50 p-3.5 sm:p-4">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-bold tracking-wide text-muted-foreground uppercase">
                    {options ? `Option ${i + 1}` : `Line ${i + 1}`}
                  </p>
                  <button
                    type="button"
                    onClick={() => removeLine(l.id)}
                    className="-mr-1.5 grid size-9 place-items-center rounded-full text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive"
                    aria-label={`Remove line ${i + 1}`}
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
                <div className="mt-1 grid grid-cols-2 gap-3">
                  <Field label="What" id={`q-n-${l.id}`} className="col-span-2">
                    <Input
                      id={`q-n-${l.id}`}
                      value={l.name}
                      onChange={(e) => setLine(l.id, { name: e.target.value })}
                      placeholder={options ? "e.g. Original display" : "e.g. Display replacement"}
                      maxLength={80}
                    />
                  </Field>
                  <Field label="Price (LKR)" id={`q-p-${l.id}`}>
                    <Input
                      id={`q-p-${l.id}`}
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      value={l.price}
                      onChange={(e) => setLine(l.id, { price: e.target.value })}
                      placeholder="0"
                    />
                  </Field>
                  <Field label="Discount (LKR)" id={`q-d-${l.id}`}>
                    <Input
                      id={`q-d-${l.id}`}
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      value={l.discount}
                      onChange={(e) => setLine(l.id, { discount: e.target.value })}
                      placeholder="0"
                    />
                  </Field>
                  <Field label="Small note" id={`q-x-${l.id}`} optional className="col-span-2">
                    <Input
                      id={`q-x-${l.id}`}
                      value={l.note}
                      onChange={(e) => setLine(l.id, { note: e.target.value })}
                      placeholder="e.g. Original Samsung part · 3 months warranty"
                      maxLength={120}
                    />
                  </Field>
                </div>
                {num(l.discount) > num(l.price) && num(l.price) > 0 ? (
                  <p className="mt-2 text-sm text-warning">The discount is more than the price, so it&apos;s free.</p>
                ) : null}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            {QUICK_LINES.map((name) => (
              <button
                key={name}
                type="button"
                onClick={() => addLine(name)}
                className="rounded-full bg-secondary px-3 py-1.5 text-sm font-semibold transition hover:bg-primary/10 hover:text-primary active:scale-95"
              >
                + {name}
              </button>
            ))}
          </div>
          <Button type="button" variant="outline" onClick={() => addLine()} disabled={draft.lines.length >= 12}>
            <Plus /> Add a line
          </Button>
        </Section>

        {!options ? (
          <Section title="Discount on the whole quote" hint="Optional. Comes off after the line discounts.">
            <div className="grid gap-3 sm:grid-cols-[auto_9rem_minmax(0,1fr)] sm:items-end">
              <div className="space-y-1.5">
                <Label>Type</Label>
                <div className="grid h-11 grid-cols-2 gap-1 rounded-xl bg-secondary p-1">
                  <Toggle small on={draft.extra.kind === "amount"} onClick={() => set({ extra: { ...draft.extra, kind: "amount" } })}>
                    LKR
                  </Toggle>
                  <Toggle small on={draft.extra.kind === "percent"} onClick={() => set({ extra: { ...draft.extra, kind: "percent" } })}>
                    %
                  </Toggle>
                </div>
              </div>
              <Field label={draft.extra.kind === "percent" ? "Percent off" : "Amount off"} id="q-extra">
                <Input
                  id="q-extra"
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={draft.extra.kind === "percent" ? 100 : undefined}
                  step="any"
                  value={draft.extra.value}
                  onChange={(e) => set({ extra: { ...draft.extra, value: e.target.value } })}
                  placeholder="0"
                />
              </Field>
              <Field label="Name it" id="q-extra-label" optional>
                <Input
                  id="q-extra-label"
                  value={draft.extra.label}
                  onChange={(e) => set({ extra: { ...draft.extra, label: e.target.value } })}
                  placeholder="e.g. Avurudu offer, Regular customer"
                  maxLength={40}
                />
              </Field>
            </div>
          </Section>
        ) : null}

        <Section title="Valid for, and notes">
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Valid for">
            {VALID_DAYS.map((days) => (
              <button
                key={days}
                type="button"
                role="radio"
                aria-checked={draft.validDays === days}
                onClick={() => set({ validDays: days })}
                className={cn(
                  "h-10 rounded-full px-4 text-sm font-bold transition active:scale-95",
                  draft.validDays === days ? "bg-primary text-primary-foreground" : "bg-secondary hover:bg-secondary/70",
                )}
              >
                {days} days
              </button>
            ))}
          </div>
          <Field label="Notes on the quote" id="q-notes" optional>
            <Textarea
              id="q-notes"
              value={draft.notes}
              onChange={(e) => set({ notes: e.target.value })}
              placeholder={DEFAULT_QUOTE_NOTE}
              rows={3}
              maxLength={400}
            />
          </Field>
          <p className="text-xs text-muted-foreground">Left empty, the grey text above is printed.</p>
        </Section>
      </div>

      {/* The quote, and what to do with it */}
      <div className="min-w-0 space-y-4 xl:sticky xl:top-6 xl:w-[540px]">
        <div className="rounded-[28px] bg-card p-3 sm:p-4">
          <Scaled>
            <QuoteCard ref={cardRef} quote={quote} shop={shop} />
          </Scaled>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <Button type="button" size="lg" className="h-12 rounded-2xl" onClick={() => run("image")} disabled={!!busy}>
            {busy === "image" ? <Loader2 className="animate-spin" /> : <ImageDown />} Save picture
          </Button>
          <Button type="button" size="lg" variant="outline" className="h-12 rounded-2xl" onClick={() => run("pdf")} disabled={!!busy}>
            {busy === "pdf" ? <Loader2 className="animate-spin" /> : <FileDown />} Save PDF
          </Button>
          {canShare ? (
            <Button
              type="button"
              size="lg"
              variant="secondary"
              className="h-12 rounded-2xl sm:col-span-2"
              onClick={() => run("share")}
              disabled={!!busy}
            >
              {busy === "share" ? <Loader2 className="animate-spin" /> : <Share2 />} Share picture (WhatsApp…)
            </Button>
          ) : null}
          {chat ? (
            <Button asChild size="lg" variant="secondary" className="h-12 rounded-2xl sm:col-span-2">
              <a href={chat} target="_blank" rel="noopener noreferrer">
                <WhatsAppIcon className="size-5 text-success" /> Open WhatsApp chat with them
              </a>
            </Button>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
          <span>
            {quote.number}
            {!options && computed.total > 0 ? ` · LKR ${rupees(computed.total)}` : ""}
          </span>
          <button
            type="button"
            onClick={newQuote}
            className="flex items-center gap-1.5 rounded-full px-2 py-1 font-semibold hover:bg-secondary hover:text-foreground"
          >
            <RotateCcw className="size-4" /> New quote
          </button>
        </div>
        {chat ? (
          <p className="text-xs text-muted-foreground">
            The chat opens with the prices typed in. Save the picture first, then attach it there.
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** Shrinks the 540px quote to fit a phone screen, without changing the saved picture. */
function Scaled({ children }: { children: ReactNode }) {
  const outer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [height, setHeight] = useState<number | undefined>(undefined);

  useLayoutEffect(() => {
    const o = outer.current;
    const i = inner.current;
    if (!o || !i) return;
    const measure = () => {
      const s = Math.min(1, o.clientWidth / QUOTE_CARD_WIDTH);
      setScale(s);
      setHeight(i.offsetHeight * s);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(o);
    ro.observe(i);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={outer} className="overflow-hidden rounded-[20px] shadow-sm ring-1 ring-black/5" style={{ height }}>
      <div ref={inner} style={{ width: QUOTE_CARD_WIDTH, transform: `scale(${scale})`, transformOrigin: "top left" }}>
        {children}
      </div>
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="space-y-3.5 rounded-[28px] bg-card p-5 sm:p-6">
      <div>
        <h2 className="text-lg font-bold">{title}</h2>
        {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Field({
  label,
  id,
  optional = false,
  className,
  children,
}: {
  label: string;
  id: string;
  optional?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={id}>
        {label}
        {optional ? <span className="font-normal text-muted-foreground">(optional)</span> : null}
      </Label>
      {children}
    </div>
  );
}

function Toggle({
  on,
  onClick,
  small = false,
  children,
}: {
  on: boolean;
  onClick: () => void;
  small?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onClick}
      className={cn(
        "rounded-xl text-sm font-bold transition",
        small ? "px-3" : "min-h-10 px-3 py-2",
        on ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}
