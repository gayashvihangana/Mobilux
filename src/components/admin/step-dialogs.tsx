"use client";

import { useEffect, useState } from "react";
import { Loader2, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { pickupBalance, stepContext, type StepBillItem, type StepContext } from "@/lib/actions/tickets";
import { PAYMENT_METHODS } from "@/lib/bill";
import type { PartEntry } from "@/lib/parts";
import { cn, formatLKR } from "@/lib/utils";
import { SUPPLIER_LIST_ID, SupplierList } from "@/components/forms/supplier-list";
import { ShopsForParts } from "@/components/suppliers/shops-for-parts";
import { SupplierDialog } from "@/components/suppliers/supplier-dialog";
import { supplierListNames } from "@/lib/actions/suppliers";
import { sameName } from "@/lib/suppliers";

// The windows behind the Diagnosed, Part arrived and Mark ready buttons.
// Each collects what that step needs (what was found, what the parts cost,
// the final price) and hands it to the button, which saves and moves on.

const round = (n: number) => Math.round(n);

/** Loads the repair's parts and prices when a window opens. */
function useStepContext(ticketId: string, open: boolean) {
  const [ctx, setCtx] = useState<StepContext | null>(null);
  useEffect(() => {
    if (!open) return;
    let live = true;
    setCtx(null);
    stepContext(ticketId).then((c) => live && setCtx(c));
    return () => {
      live = false;
    };
  }, [ticketId, open]);
  return ctx;
}

function Shell({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  onSubmit,
  wide,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  children: React.ReactNode;
  footer: React.ReactNode;
  onSubmit: () => void;
  wide?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={cn("max-h-[92dvh] overflow-y-auto", wide && "sm:max-w-2xl")}>
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            onSubmit();
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {children}
          <DialogFooter className="gap-2 sm:gap-2">{footer}</DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Optional() {
  return <span className="font-normal text-muted-foreground">(optional)</span>;
}

function money(v: string) {
  const n = Number(v);
  return v.trim() !== "" && Number.isFinite(n) && n >= 0 ? n : null;
}

/** A price box that reads as the one to fill in: LKR in front, tinted. */
function PriceInput({
  id,
  label,
  value,
  onChange,
  placeholder,
}: {
  id?: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-xs font-bold text-primary">LKR</span>
      <Input
        id={id}
        aria-label={label}
        type="number"
        inputMode="numeric"
        min={0}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        onFocus={(e) => e.currentTarget.select()}
        className={cn(NUMBER, "border-primary/50 bg-primary/5 pl-11 font-bold dark:bg-primary/10")}
      />
    </div>
  );
}

const NUMBER =
  "[appearance:textfield] text-right tabular-nums [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

// ── Diagnosed ────────────────────────────────────────────────────────

export const DIAGNOSED_DEFAULT = "Checked the device and found the problem.";

export type DiagnosedResult = {
  comment: string;
  needsParts: boolean;
  /** Named parts (keeping any cost already saved for the same name), or undefined to leave them. */
  parts?: PartEntry[];
  price?: number;
};

export function DiagnosedDialog({
  open,
  onOpenChange,
  ticketId,
  deviceName,
  pending,
  onSave,
  when,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ticketId: string;
  deviceName: string;
  pending: boolean;
  onSave: (result: DiagnosedResult) => void;
  /** The "When did this happen?" line, for a repair caught up late. */
  when?: React.ReactNode;
}) {
  const ctx = useStepContext(ticketId, open);
  const [comment, setComment] = useState(DIAGNOSED_DEFAULT);
  const [needsParts, setNeedsParts] = useState(false);
  const [names, setNames] = useState<string[]>([""]);
  const [price, setPrice] = useState("");

  useEffect(() => {
    if (!open) return;
    setComment(DIAGNOSED_DEFAULT);
    setNeedsParts(false);
    setNames([""]);
    setPrice("");
  }, [open]);
  useEffect(() => {
    if (!ctx) return;
    if (ctx.quoted != null) setPrice(String(round(ctx.quoted)));
    if (ctx.parts.length > 0) {
      setNeedsParts(true);
      setNames(ctx.parts.map((p) => p.part));
    }
  }, [ctx]);

  const priceValue = money(price);
  const priceBad = price.trim() !== "" && priceValue === null;

  return (
    <Shell
      open={open}
      onOpenChange={onOpenChange}
      title={`Diagnosed: ${deviceName}`}
      description="What you found goes on the Diagnosing step of the timeline, which the customer sees."
      onSubmit={() => {
        if (priceBad) return;
        const named = needsParts ? names.map((n) => n.trim()).filter(Boolean) : [];
        onSave({
          comment,
          needsParts,
          parts:
            named.length > 0
              ? named.map(
                  (name) =>
                    ctx?.parts.find((p) => p.part.toLowerCase() === name.toLowerCase()) ?? { part: name },
                )
              : undefined,
          price: priceValue ?? undefined,
        });
      }}
      footer={
        <>
          <Button type="button" variant="secondary" size="lg" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" size="lg" disabled={pending || priceBad}>
            {pending ? <Loader2 className="animate-spin" /> : null}
            {needsParts ? "Diagnosed · wait for parts" : "Diagnosed · start repair"}
          </Button>
        </>
      }
    >
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-3">
          <Label htmlFor="dx-comment">
            What you found <Optional />
          </Label>
          {comment !== DIAGNOSED_DEFAULT ? (
            <button type="button" onClick={() => setComment(DIAGNOSED_DEFAULT)} className="text-xs font-bold text-primary hover:underline">
              Use the usual message
            </button>
          ) : null}
        </div>
        <Textarea
          id="dx-comment"
          rows={3}
          maxLength={500}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          className="resize-none"
        />
      </div>

      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">Parts</legend>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              [false, "No parts needed"],
              [true, "Needs parts"],
            ] as const
          ).map(([v, text]) => (
            <button
              key={text}
              type="button"
              aria-pressed={needsParts === v}
              onClick={() => setNeedsParts(v)}
              className={cn(
                "h-11 rounded-xl text-sm font-bold",
                needsParts === v ? "bg-primary/10 text-primary ring-2 ring-primary" : "bg-secondary",
              )}
            >
              {text}
            </button>
          ))}
        </div>
        {needsParts ? (
          <div className="space-y-2 pt-1">
            <p className="text-xs text-muted-foreground">
              Name the parts if you know them <Optional />. You add what they cost when they arrive.
            </p>
            {names.map((n, i) => (
              <div key={i} className="flex gap-2">
                <Input
                  aria-label={`Part ${i + 1}`}
                  value={n}
                  onChange={(e) => setNames((list) => list.map((x, j) => (j === i ? e.target.value : x)))}
                  placeholder="e.g. Display"
                />
                {names.length > 1 ? (
                  <Button type="button" variant="ghost" size="icon" aria-label="Remove part" onClick={() => setNames((l) => l.filter((_, j) => j !== i))}>
                    <X />
                  </Button>
                ) : null}
              </div>
            ))}
            <button type="button" onClick={() => setNames((l) => [...l, ""])} className="inline-flex min-h-9 items-center gap-1 text-sm font-bold text-primary">
              <Plus className="size-4" /> Another part
            </button>
            <ShopsForParts parts={names} deviceName={deviceName} />
          </div>
        ) : null}
      </fieldset>

      <div className="space-y-1.5 sm:max-w-xs">
        <Label htmlFor="dx-price">
          Price for the customer (LKR) <Optional />
        </Label>
        <Input
          id="dx-price"
          type="number"
          inputMode="numeric"
          min={0}
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          placeholder="Or set it at Mark ready"
          aria-invalid={priceBad || undefined}
        />
      </div>
      {when}
    </Shell>
  );
}

// ── Part arrived ─────────────────────────────────────────────────────

type PartRow = { part: string; cost: string; supplier: string };

export function PartArrivedDialog({
  open,
  onOpenChange,
  ticketId,
  deviceName,
  pending,
  defaultComment,
  onSave,
  when,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ticketId: string;
  deviceName: string;
  pending: boolean;
  defaultComment: string;
  onSave: (result: { comment: string; parts: PartEntry[] }) => void;
  /** The "When did this happen?" line, for a repair caught up late. */
  when?: React.ReactNode;
}) {
  const ctx = useStepContext(ticketId, open);
  const [rows, setRows] = useState<PartRow[]>([]);
  const [comment, setComment] = useState(defaultComment);
  // Suppliers on the list, to spot a new name; and the new ones still to ask about.
  const [known, setKnown] = useState<string[]>([]);
  const [askQueue, setAskQueue] = useState<{ name: string; part: string; price: number | null }[]>([]);
  const [pendingSave, setPendingSave] = useState<{ comment: string; parts: PartEntry[] } | null>(null);

  useEffect(() => {
    if (open) setComment(defaultComment);
  }, [open, defaultComment]);
  useEffect(() => {
    if (!open) return;
    let live = true;
    supplierListNames().then((n) => live && setKnown(n));
    return () => {
      live = false;
    };
  }, [open]);

  // Ask about the next new supplier, or save once none are left.
  const nextAsk = () => {
    const rest = askQueue.slice(1);
    setAskQueue(rest);
    if (rest.length === 0 && pendingSave) {
      const result = pendingSave;
      setPendingSave(null);
      onSave(result);
    }
  };
  useEffect(() => {
    if (!ctx) return;
    setRows(
      ctx.parts.length > 0
        ? ctx.parts.map((p) => ({ part: p.part, cost: p.cost != null ? String(p.cost) : "", supplier: p.supplier ?? "" }))
        : [{ part: "", cost: "", supplier: "" }],
    );
  }, [ctx]);

  const set = (i: number, patch: Partial<PartRow>) =>
    setRows((list) => list.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const bad = rows.some((r) => r.cost.trim() !== "" && money(r.cost) === null);
  const total = rows.reduce((s, r) => s + (money(r.cost) ?? 0), 0);

  return (
    <Shell
      open={open}
      onOpenChange={onOpenChange}
      title={`Part arrived: ${deviceName}`}
      description="Add what each part cost you. It's saved with the repair's parts and never shown to the customer."
      wide
      onSubmit={() => {
        if (bad) return;
        const result = {
          comment,
          parts: rows
            .filter((r) => r.part.trim())
            .map((r) => ({
              part: r.part.trim(),
              ...(r.supplier.trim() ? { supplier: r.supplier.trim() } : {}),
              ...(money(r.cost) != null ? { cost: money(r.cost)! } : {}),
            })),
        };
        // A supplier that isn't on the list yet: offer to add their details
        // first (each one can be skipped), then save.
        const fresh: { name: string; part: string; price: number | null }[] = [];
        for (const p of result.parts) {
          if (!p.supplier) continue;
          if (known.some((k) => sameName(k, p.supplier!))) continue;
          if (fresh.some((f) => sameName(f.name, p.supplier!))) continue;
          fresh.push({ name: p.supplier, part: p.part, price: p.cost ?? null });
        }
        if (fresh.length > 0) {
          setPendingSave(result);
          setAskQueue(fresh);
          return;
        }
        onSave(result);
      }}
      footer={
        <>
          <Button type="button" variant="secondary" size="lg" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" size="lg" disabled={pending || bad || !ctx}>
            {pending ? <Loader2 className="animate-spin" /> : null}
            Part arrived · start repair
          </Button>
        </>
      }
    >
      {!ctx ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading the parts…
        </p>
      ) : (
        <div className="space-y-2">
          <SupplierList />
          <div className="hidden grid-cols-[1fr_8rem_1fr_2.5rem] gap-2 text-xs font-bold text-muted-foreground sm:grid">
            <span>Part</span>
            <span className="text-right">Cost (LKR)</span>
            <span>Supplier (optional)</span>
            <span />
          </div>
          {rows.map((r, i) => (
            <div key={i} className="grid grid-cols-[1fr_7rem_2.5rem] gap-2 sm:grid-cols-[1fr_8rem_1fr_2.5rem]">
              <Input aria-label="Part" value={r.part} onChange={(e) => set(i, { part: e.target.value })} placeholder="e.g. Display" />
              <Input
                aria-label={`Cost of ${r.part || "part"}`}
                type="number"
                inputMode="numeric"
                min={0}
                value={r.cost}
                onChange={(e) => set(i, { cost: e.target.value })}
                placeholder="Cost"
                className={NUMBER}
                autoFocus={i === 0}
              />
              <Input
                aria-label="Supplier"
                list={SUPPLIER_LIST_ID}
                autoComplete="off"
                value={r.supplier}
                onChange={(e) => set(i, { supplier: e.target.value })}
                placeholder="Supplier"
                className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto"
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Remove part"
                className="col-start-3 row-start-1 sm:col-start-auto sm:row-start-auto"
                onClick={() => setRows((l) => (l.length > 1 ? l.filter((_, j) => j !== i) : [{ part: "", cost: "", supplier: "" }]))}
              >
                <X />
              </Button>
            </div>
          ))}
          <div className="flex items-center justify-between gap-3">
            <button type="button" onClick={() => setRows((l) => [...l, { part: "", cost: "", supplier: "" }])} className="inline-flex min-h-9 items-center gap-1 text-sm font-bold text-primary">
              <Plus className="size-4" /> Add a part
            </button>
            <span className="text-sm text-muted-foreground">
              Parts total <b className="text-foreground tabular-nums">{formatLKR(total)}</b>
            </span>
          </div>
        </div>
      )}

      {ctx ? <ShopsForParts parts={rows.map((r) => r.part)} deviceName={deviceName} /> : null}

      <div className="space-y-1.5">
        <Label htmlFor="pa-comment">
          Comment <Optional />
        </Label>
        <Textarea id="pa-comment" rows={2} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} className="resize-none" />
      </div>

      <SupplierDialog
        key={askQueue[0]?.name ?? "none"}
        open={askQueue.length > 0}
        onOpenChange={() => {}}
        newFromRepair
        prefill={askQueue[0]}
        onSaved={(sup) => {
          setKnown((k) => [...k, sup.name]);
          nextAsk();
        }}
        onSkip={nextAsk}
      />
      {when}
    </Shell>
  );
}

// ── Mark ready: price calculator ─────────────────────────────────────

type PriceRow = {
  part: string;
  cost: number;
  percent: string;
  price: string;
  touched: boolean;
  /** "" for none, else "1 month" etc. */
  warranty: string;
  /** Displays: warranty on touch only. */
  touchOnly: boolean;
};

export type ReadyResult = {
  comment: string;
  finalCost?: number;
  billItems: StepBillItem[];
  /** How long the repair took; undefined leaves it as it was. */
  duration?: string;
  /** Parts left out; undefined leaves it as it was. */
  forgottenParts?: string;
  /** What was done; undefined leaves it as it was. */
  solution?: string;
};

const DURATIONS = ["30 minutes", "1 hour", "2 hours", "3 hours", "1 day", "2 days"];

// Displays usually carry a touch-only warranty.
const isDisplay = (part: string) => /display|screen|lcd|oled|touch/i.test(part);

/**
 * Where Mark ready starts: each part at cost + the usual markup, then moved
 * so the total is the last price agreed (the final price if one is saved,
 * else the quote). One part takes the whole price; with several, the rest
 * goes on Labour, or the parts are scaled down when they come to more.
 */
function startingPrices(
  parts: { part: string; cost: number }[],
  markup: number,
  agreed: number | null,
): { prices: number[]; labour: number | null } {
  const fromMarkup = parts.map((p) => round(p.cost * (1 + markup / 100)));
  if (agreed == null || agreed <= 0) return { prices: fromMarkup, labour: null };
  if (parts.length === 0) return { prices: [], labour: round(agreed) };
  if (parts.length === 1) return { prices: [round(agreed)], labour: null };
  const sum = fromMarkup.reduce((a, b) => a + b, 0);
  if (sum <= agreed) return { prices: fromMarkup, labour: agreed - sum > 0 ? round(agreed - sum) : null };
  const scaled = fromMarkup.map((v) => Math.floor((v * agreed) / sum));
  scaled[scaled.length - 1] += round(agreed) - scaled.reduce((a, b) => a + b, 0);
  return { prices: scaled, labour: null };
}

/** The markup a price works out to over its cost. */
const markupOf = (cost: number, price: number, fallback: number) =>
  cost > 0 ? String(round((price / cost - 1) * 100)) : String(fallback);

export function MarkReadyDialog({
  open,
  onOpenChange,
  ticketId,
  deviceName,
  pending,
  defaultComment,
  onSave,
  when,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ticketId: string;
  deviceName: string;
  pending: boolean;
  defaultComment: string;
  onSave: (result: ReadyResult) => void;
  /** The "When did this happen?" line, for a repair caught up late. */
  when?: React.ReactNode;
}) {
  const ctx = useStepContext(ticketId, open);
  const [rows, setRows] = useState<PriceRow[]>([]);
  const [labour, setLabour] = useState("");
  const addonFor = (warranty: string) => ctx?.warrantyAddons.find((a) => a.label === warranty)?.percent ?? 0;
  // Cost, plus markup, plus the hidden extra for any warranty.
  const priceOf = (cost: number, percent: string, warranty: string) =>
    String(round(cost * (1 + (Number(percent) || 0) / 100) * (1 + addonFor(warranty) / 100)));
  const [comment, setComment] = useState(defaultComment);
  const [duration, setDuration] = useState("");
  const [forgotten, setForgotten] = useState("");
  const [solution, setSolution] = useState("");

  useEffect(() => {
    if (open) setComment(defaultComment);
  }, [open, defaultComment]);
  useEffect(() => {
    if (!ctx) return;
    setDuration(ctx.duration ?? "");
    setForgotten(ctx.forgottenParts ?? "");
    setSolution(ctx.solution ?? "");
  }, [ctx]);
  // The last price agreed with the customer: the final price if one was
  // saved before, else the quote.
  const agreed = ctx ? (ctx.finalCost ?? ctx.quoted) : null;

  /** Prices back to the agreed price, keeping each part's warranty choice. */
  const resetToAgreed = (keep?: PriceRow[]) => {
    if (!ctx) return;
    const pct = ctx.markupPercent;
    const costed = ctx.parts.filter((p) => p.part).map((p) => ({ part: p.part, cost: p.cost ?? 0 }));
    const start = startingPrices(costed, pct, ctx.finalCost ?? ctx.quoted);
    setRows(
      costed.map((p, i) => ({
        part: p.part,
        cost: p.cost,
        percent: markupOf(p.cost, start.prices[i], pct),
        price: String(start.prices[i]),
        touched: false,
        warranty: keep?.[i]?.warranty ?? "",
        touchOnly: keep?.[i]?.touchOnly ?? isDisplay(p.part),
      })),
    );
    setLabour(start.labour != null ? String(start.labour) : "");
  };
  useEffect(() => {
    resetToAgreed();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx]);

  const setPercent = (i: number, percent: string) =>
    setRows((list) =>
      list.map((r, j) =>
        j === i
          ? { ...r, percent, price: priceOf(r.cost, percent, r.warranty), touched: false }
          : r,
      ),
    );
  const setAll = (percent: number) =>
    setRows((list) =>
      list.map((r) => ({ ...r, percent: String(percent), price: priceOf(r.cost, String(percent), r.warranty), touched: false })),
    );
  const setWarranty = (i: number, warranty: string) =>
    setRows((list) =>
      list.map((r, j) => (j === i ? { ...r, warranty, price: priceOf(r.cost, r.percent, warranty), touched: false } : r)),
    );

  const partsCost = rows.reduce((s, r) => s + r.cost, 0);
  const partsPrice = rows.reduce((s, r) => s + (money(r.price) ?? 0), 0);
  const labourValue = money(labour) ?? 0;
  const total = partsPrice + labourValue;
  const bad = rows.some((r) => money(r.price) === null) || (labour.trim() !== "" && money(labour) === null);

  return (
    <Shell
      open={open}
      onOpenChange={onOpenChange}
      title={`Mark ready: ${deviceName}`}
      description="Work out the final price from your costs. It becomes the bill, and the customer's ready message says the amount to collect."
      wide
      onSubmit={() => {
        if (bad) return;
        const billItems = [
          ...rows.map((r) => ({
            label: r.part,
            qty: 1,
            unitPrice: money(r.price) ?? 0,
            ...(r.warranty ? { warranty: r.warranty, ...(r.touchOnly ? { cover: "Touch only" } : {}) } : {}),
          })),
          ...(labourValue > 0 ? [{ label: rows.length > 0 ? "Labour" : "Repair", qty: 1, unitPrice: labourValue }] : []),
        ];
        onSave({
          comment,
          finalCost: total > 0 ? total : undefined,
          billItems: total > 0 ? billItems : [],
          duration: duration.trim() !== (ctx?.duration ?? "") ? duration.trim() : undefined,
          forgottenParts: forgotten.trim() !== (ctx?.forgottenParts ?? "") ? forgotten.trim() : undefined,
          solution: solution.trim() !== (ctx?.solution ?? "") ? solution.trim() : undefined,
        });
      }}
      footer={
        <>
          <Button type="button" variant="secondary" size="lg" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" size="lg" disabled={pending || bad || !ctx}>
            {pending ? <Loader2 className="animate-spin" /> : null}
            {total > 0 ? `Mark ready · ${formatLKR(total)}` : "Mark ready"}
          </Button>
        </>
      }
    >
      {!ctx ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading the costs…
        </p>
      ) : (
        <div className="space-y-4">
          <WhatWasDone
            value={solution}
            onChange={setSolution}
            choices={fixChoices(rows.map((r) => r.part), ctx.commonFixes)}
          />
          <dl className="grid grid-cols-2 gap-3 rounded-2xl bg-secondary/60 p-3 text-sm">
            <div>
              <dt className="text-muted-foreground">Quoted to customer</dt>
              <dd className="font-bold tabular-nums">{ctx.quoted != null ? formatLKR(ctx.quoted) : "No quote"}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Your parts cost</dt>
              <dd className="font-bold tabular-nums">{formatLKR(partsCost)}</dd>
            </div>
          </dl>

          {rows.length > 0 ? (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold">Price for each part</p>
                <div className="flex gap-1.5">
                  {[30, 50, 100].map((p) => (
                    <button key={p} type="button" onClick={() => setAll(p)} className="h-8 rounded-full bg-secondary px-3 text-xs font-bold hover:bg-accent">
                      All +{p}%
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-[1fr_5.5rem_9rem] gap-2 px-2 text-xs font-bold text-muted-foreground" aria-hidden>
                <span>Part and your cost</span>
                <span className="text-right">Markup</span>
                <span className="text-right text-primary">Customer pays</span>
              </div>
              {rows.map((r, i) => (
                <div key={i} className="space-y-2 rounded-xl border border-border p-2">
                  <div className="grid grid-cols-[1fr_5.5rem_9rem] items-center gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-bold">{r.part}</p>
                      <p className="text-xs text-muted-foreground tabular-nums">Cost {formatLKR(r.cost)}</p>
                    </div>
                    <div className="relative">
                      <Input
                        aria-label={`Markup on ${r.part}`}
                        type="number"
                        inputMode="decimal"
                        min={0}
                        value={r.percent}
                        onChange={(e) => setPercent(i, e.target.value)}
                        className={cn(NUMBER, "pr-7")}
                      />
                      <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">%</span>
                    </div>
                    <PriceInput
                      label={`Customer pays for ${r.part}`}
                      value={r.price}
                      onChange={(v) => setRows((l) => l.map((x, j) => (j === i ? { ...x, price: v, touched: true } : x)))}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="mr-1 text-xs font-medium text-muted-foreground">Warranty</span>
                    {["", ...ctx.warrantyAddons.map((a) => a.label)].map((w) => (
                      <button
                        key={w || "none"}
                        type="button"
                        aria-pressed={r.warranty === w}
                        onClick={() => setWarranty(i, w)}
                        className={cn(
                          "h-7 rounded-full px-2.5 text-xs font-bold transition-colors",
                          r.warranty === w ? "bg-ink text-ink-foreground" : "bg-secondary hover:bg-accent",
                        )}
                      >
                        {w || "None"}
                      </button>
                    ))}
                    {r.warranty ? (
                      <>
                        <span className="text-xs text-muted-foreground tabular-nums">+{addonFor(r.warranty)}% in price</span>
                        <label className="ml-auto flex items-center gap-1.5 text-xs font-medium">
                          <input
                            type="checkbox"
                            checked={r.touchOnly}
                            onChange={(e) =>
                              setRows((l) => l.map((x, j) => (j === i ? { ...x, touchOnly: e.target.checked } : x)))
                            }
                            className="size-4 accent-current"
                          />
                          Touch only
                        </label>
                      </>
                    ) : null}
                  </div>
                </div>
              ))}
              {rows.some((r) => r.warranty) ? (
                <p className="text-xs text-muted-foreground">
                  The bill shows each part's warranty and its end date. The extra % is only in the price.
                </p>
              ) : null}
            </div>
          ) : null}

          <div className="grid grid-cols-[1fr_9rem] items-center gap-2 px-2">
            <Label htmlFor="mr-labour" className="font-bold">
              {rows.length > 0 ? "Labour" : "Repair price"}
              {rows.length > 0 ? <span className="font-normal text-muted-foreground"> · customer pays</span> : null}
            </Label>
            <PriceInput id="mr-labour" label={rows.length > 0 ? "Labour" : "Repair price"} value={labour} onChange={setLabour} placeholder="0" />
          </div>

          <div className="flex items-center justify-between rounded-2xl bg-ink px-4 py-3 text-ink-foreground">
            <span className="font-bold">Final price</span>
            <span className="font-display text-2xl font-extrabold tabular-nums">{formatLKR(total)}</span>
          </div>
          {agreed != null && agreed > 0 ? (
            round(total) === round(agreed) ? (
              <p className="text-xs text-muted-foreground">
                Same as the {ctx.finalCost != null ? "price saved before" : "quoted price"}. Change any price above to charge differently.
              </p>
            ) : (
              <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                {ctx.finalCost != null ? "Price saved before" : "Quoted"}: {formatLKR(agreed)}.
                <button type="button" onClick={() => resetToAgreed(rows)} className="font-bold text-primary hover:underline">
                  Use {formatLKR(agreed)}
                </button>
              </p>
            )
          ) : null}
          {total > 0 && partsCost > 0 ? (
            <p className="text-xs text-muted-foreground">
              Profit {formatLKR(total - partsCost)} · only you see this.
              {ctx.hasBill ? " This replaces the items on the saved bill." : ""}
            </p>
          ) : ctx.hasBill && total > 0 ? (
            <p className="text-xs text-muted-foreground">This replaces the items on the saved bill.</p>
          ) : null}
        </div>
      )}

      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-bold">
          How long did the repair take? <Optional />
        </legend>
        <div className="flex flex-wrap gap-1.5">
          {DURATIONS.map((d) => (
            <button
              key={d}
              type="button"
              aria-pressed={duration === d}
              onClick={() => setDuration(duration === d ? "" : d)}
              className={cn(
                "h-9 rounded-full px-3 text-xs font-bold",
                duration === d ? "bg-ink text-ink-foreground" : "bg-secondary hover:bg-accent",
              )}
            >
              {d}
            </button>
          ))}
        </div>
        <Input
          aria-label="Time taken"
          value={duration}
          maxLength={60}
          onChange={(e) => setDuration(e.target.value)}
          placeholder="Or type it, e.g. 45 minutes"
          className="sm:max-w-xs"
        />
      </fieldset>

      <div className="space-y-1.5">
        <Label htmlFor="mr-forgotten">
          Forgotten parts <Optional />
        </Label>
        <Input
          id="mr-forgotten"
          value={forgotten}
          maxLength={200}
          onChange={(e) => setForgotten(e.target.value)}
          placeholder="Anything left out when closing it up, e.g. 3 screws"
        />
        <p className="text-xs text-muted-foreground">Only you see this.</p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="mr-comment">
          Comment <Optional />
        </Label>
        <Textarea id="mr-comment" rows={2} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} className="resize-none" />
      </div>
      {when}
    </Shell>
  );
}

/** "Display replaced" for each part used, then the shop's common fixes. */
function fixChoices(parts: string[], common: string[]): string[] {
  const out: string[] = [];
  const add = (v: string) => {
    if (v && !out.some((o) => o.toLowerCase() === v.toLowerCase())) out.push(v);
  };
  parts.forEach((p) => add(`${p.trim()} replaced`));
  common.forEach(add);
  return out.slice(0, 12);
}

/** "What did you do?": tap ready-made answers to add them, or type. */
function WhatWasDone({
  value,
  onChange,
  choices,
}: {
  value: string;
  onChange: (value: string) => void;
  choices: string[];
}) {
  const parts = value
    .split(/,\s*/)
    .map((p) => p.trim())
    .filter(Boolean);
  const has = (c: string) => parts.some((p) => p.toLowerCase() === c.toLowerCase());
  return (
    <div className="space-y-2">
      <Label htmlFor="mr-solution" className="font-bold">
        What did you do?
      </Label>
      <div className="flex flex-wrap gap-1.5">
        {choices.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={has(c)}
            onClick={() =>
              onChange(
                has(c)
                  ? parts.filter((p) => p.toLowerCase() !== c.toLowerCase()).join(", ")
                  : [...parts, c].join(", "),
              )
            }
            className={cn(
              "h-9 rounded-full px-3 text-xs font-bold",
              has(c) ? "bg-ink text-ink-foreground" : "bg-secondary hover:bg-accent",
            )}
          >
            {c}
          </button>
        ))}
      </div>
      <Textarea
        id="mr-solution"
        rows={2}
        maxLength={2000}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Tap above or type what you did"
        className="resize-none"
      />
      <p className="text-xs text-muted-foreground">Shown in the repair details and to the customer on their repair page.</p>
    </div>
  );
}

// ── Picked up ────────────────────────────────────────────────────────

export type PickupPayment = { amount: number; method: (typeof PAYMENT_METHODS)[number]; change: number };

export type PickedUpResult = {
  comment: string;
  /** Added to the repair's private notes & lessons. */
  note?: string;
  /** What they paid at handover; undefined when nothing was taken now. */
  payment?: PickupPayment;
};

type PaidChoice = "exact" | "other" | "none";

export function PickedUpDialog({
  open,
  onOpenChange,
  ticketId,
  deviceName,
  pending,
  defaultComment,
  onSave,
  when,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ticketId: string;
  deviceName: string;
  pending: boolean;
  defaultComment: string;
  onSave: (result: PickedUpResult) => void;
  /** The "When did this happen?" line, for a repair caught up late. */
  when?: React.ReactNode;
}) {
  const [owed, setOwed] = useState<{
    total: number;
    paid: number;
    balance: number;
    canRecord: boolean;
    notes: string | null;
  } | null>(null);
  const [note, setNote] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [choice, setChoice] = useState<PaidChoice>("exact");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<(typeof PAYMENT_METHODS)[number]>("Cash");
  const [comment, setComment] = useState(defaultComment);
  // Paid more than owed: give the difference back (usual) or keep it.
  const [giveChange, setGiveChange] = useState(true);

  useEffect(() => {
    if (!open) return;
    setGiveChange(true);
    let live = true;
    setLoaded(false);
    setOwed(null);
    setChoice("exact");
    setAmount("");
    setMethod("Cash");
    setComment(defaultComment);
    setNote("");
    pickupBalance(ticketId).then((b) => {
      if (!live) return;
      setOwed(b);
      setLoaded(true);
    });
    return () => {
      live = false;
    };
  }, [open, ticketId, defaultComment]);

  const balance = owed?.balance ?? 0;
  const asking = !!owed?.canRecord && balance > 0;
  const other = money(amount);
  const value = choice === "exact" ? balance : choice === "other" ? (other ?? 0) : 0;
  const over = Math.max(0, Math.round((value - balance) * 100) / 100);
  const bad = asking && choice === "other" && !(other != null && other > 0);

  return (
    <Shell
      open={open}
      onOpenChange={onOpenChange}
      title={`Picked up: ${deviceName}`}
      description="The customer has collected the device."
      onSubmit={() => {
        if (bad || !loaded) return;
        onSave({
          comment,
          note: note.trim() || undefined,
          payment: asking && value > 0 ? { amount: value, method, change: giveChange ? over : 0 } : undefined,
        });
      }}
      footer={
        <>
          <Button type="button" variant="secondary" size="lg" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="submit" size="lg" disabled={pending || bad || !loaded}>
            {pending ? <Loader2 className="animate-spin" /> : null}
            {asking && value > 0 ? `Picked up · paid ${formatLKR(value)}` : "Picked up"}
          </Button>
        </>
      }
    >
      {!loaded ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading the bill…
        </p>
      ) : !owed || owed.total <= 0 ? (
        <p className="rounded-2xl bg-secondary/60 p-3 text-sm text-muted-foreground">
          No price on this repair yet, so there&apos;s no payment to take here.
        </p>
      ) : balance <= 0 ? (
        <p className="rounded-2xl bg-success/12 p-3 text-sm font-bold text-success">
          Already paid in full ({formatLKR(owed.total)}).
        </p>
      ) : !owed.canRecord ? (
        <p className="rounded-2xl bg-warning-soft p-3 text-sm">
          {formatLKR(balance)} still to pay. A manager records the payment on the bill.
        </p>
      ) : (
        <fieldset className="space-y-3">
          <legend className="mb-2 text-sm font-bold">How much did the customer pay?</legend>
          <div className="grid gap-2 sm:grid-cols-3">
            {(
              [
                ["exact", `Exact price · ${formatLKR(balance)}`],
                ["other", "Another amount"],
                ["none", "Nothing now"],
              ] as const
            ).map(([v, text]) => (
              <button
                key={v}
                type="button"
                aria-pressed={choice === v}
                onClick={() => {
                  setChoice(v);
                  if (v === "other") setTimeout(() => document.getElementById("pu-amount")?.focus(), 0);
                }}
                className={cn(
                  "min-h-11 rounded-xl px-3 text-sm font-bold",
                  choice === v ? "bg-primary/10 text-primary ring-2 ring-primary" : "bg-secondary",
                )}
              >
                {text}
              </button>
            ))}
          </div>
          {owed.paid > 0 ? (
            <p className="text-xs text-muted-foreground">
              Bill {formatLKR(owed.total)}, {formatLKR(owed.paid)} paid before.
            </p>
          ) : null}
          {choice === "other" ? (
            <div className="space-y-1.5 sm:max-w-xs">
              <Label htmlFor="pu-amount">Amount paid (LKR)</Label>
              <Input
                id="pu-amount"
                type="number"
                inputMode="decimal"
                min={0}
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className={cn(NUMBER, "font-bold")}
              />
              {other != null && other > 0 ? (
                <p className="text-xs text-muted-foreground">
                  {over > 0
                    ? `That's ${formatLKR(over)} more than the bill.`
                    : other < balance
                      ? `${formatLKR(balance - other)} will still be owed.`
                      : "Pays the bill in full."}
                </p>
              ) : null}
            </div>
          ) : choice === "none" ? (
            <p className="text-xs text-muted-foreground">{formatLKR(balance)} will still be owed on the bill.</p>
          ) : null}
          {choice === "other" && over > 0 ? (
            <div className="grid grid-cols-2 gap-2 sm:max-w-sm">
              {(
                [
                  [true, `Give ${formatLKR(over)} change`],
                  [false, "Keep as appreciation"],
                ] as const
              ).map(([v, text]) => (
                <button
                  key={String(v)}
                  type="button"
                  aria-pressed={giveChange === v}
                  onClick={() => setGiveChange(v)}
                  className={cn(
                    "min-h-11 rounded-xl px-3 text-sm font-bold",
                    giveChange === v ? "bg-primary/10 text-primary ring-2 ring-primary" : "bg-secondary",
                  )}
                >
                  {text}
                </button>
              ))}
            </div>
          ) : null}
          {choice !== "none" ? (
            <div className="flex flex-wrap gap-2">
              {PAYMENT_METHODS.map((m) => (
                <button
                  key={m}
                  type="button"
                  aria-pressed={method === m}
                  onClick={() => setMethod(m)}
                  className={cn(
                    "h-9 rounded-full px-3 text-xs font-bold",
                    method === m ? "bg-ink text-ink-foreground" : "bg-secondary hover:bg-accent",
                  )}
                >
                  {m}
                </button>
              ))}
            </div>
          ) : null}
        </fieldset>
      )}

      <div className="space-y-1.5">
        <Label htmlFor="pu-comment">
          Comment <Optional />
        </Label>
        <Textarea id="pu-comment" rows={2} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} className="resize-none" />
      </div>

      <div className="space-y-1.5 rounded-2xl bg-secondary/60 p-3">
        <Label htmlFor="pu-note" className="font-bold">
          Notes & lessons <Optional />
        </Label>
        <p className="text-xs text-muted-foreground">
          What went well or wrong, what you&apos;d do differently. Only you see this, on the Notes & Lessons page.
        </p>
        {owed?.notes ? (
          <p className="line-clamp-3 rounded-xl bg-card px-3 py-2 text-xs whitespace-pre-wrap text-muted-foreground">
            Already saved: {owed.notes}
          </p>
        ) : null}
        <Textarea
          id="pu-note"
          rows={3}
          maxLength={2000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={owed?.notes ? "Add to the notes" : "e.g. Check the flex cable before closing next time"}
          className="resize-none bg-card"
        />
      </div>
      {when}
    </Shell>
  );
}
