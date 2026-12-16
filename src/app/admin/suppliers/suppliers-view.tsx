"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  ChevronRight,
  History,
  Loader2,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Pencil,
  Phone,
  Plus,
  Search,
  Store,
  Trash2,
  TrendingUp,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SupplierDialog } from "@/components/suppliers/supplier-dialog";
import { addSuppliersFromRepairs, deleteSupplier, hideRepairShop } from "@/lib/actions/suppliers";
import { partMatches, type RepairShop, type SupplierView } from "@/lib/suppliers";
import { telHref, whatsappHref } from "@/lib/phone";
import { cn, formatDate, formatLKR } from "@/lib/utils";

export function SuppliersView({
  initial,
  fromRepairs,
  usage,
  canDelete,
}: {
  initial: SupplierView[];
  fromRepairs: RepairShop[];
  usage: Record<string, { repairs: number; last: string | null }>;
  canDelete: boolean;
}) {
  const [suppliers, setSuppliers] = useState(initial);
  const [waiting, setWaiting] = useState(fromRepairs);
  const [adding, setAdding] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [part, setPart] = useState<string | null>(null);
  const [editing, setEditing] = useState<SupplierView | null>(null);
  const [open, setOpen] = useState(false);
  const [, start] = useTransition();

  // Part chips: every part any supplier sells, most common first.
  const parts = useMemo(() => {
    const count = new Map<string, { label: string; n: number }>();
    for (const s of suppliers)
      for (const o of s.offers) {
        const k = o.part.trim().toLowerCase();
        const e = count.get(k);
        if (e) e.n += 1;
        else count.set(k, { label: o.part.trim(), n: 1 });
      }
    return [...count.values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
  }, [suppliers]);

  const shown = useMemo(() => {
    const text = q.trim().toLowerCase();
    return suppliers
      .filter((s) => !part || s.offers.some((o) => partMatches(o.part, part)))
      .filter(
        (s) =>
          !text ||
          [s.name, s.contactName, s.phone, s.address, s.notes, ...s.offers.map((o) => o.part)]
            .filter(Boolean)
            .join(" ")
            .toLowerCase()
            .includes(text),
      );
  }, [suppliers, q, part]);

  const upsert = (s: SupplierView) =>
    setSuppliers((list) =>
      [...list.filter((x) => x.id !== s.id), s].sort((a, b) => a.name.localeCompare(b.name)),
    );

  // Put shops named on past repairs on the list ("*" adds them all).
  const addFromRepairs = (names: string[], key: string) => {
    setAdding(key);
    start(async () => {
      const res = await addSuppliersFromRepairs(names);
      setAdding(null);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setSuppliers((list) => [...list, ...res.added].sort((a, b) => a.name.localeCompare(b.name)));
      setWaiting((list) => list.filter((w) => !res.added.some((a) => a.name.toLowerCase() === w.name.toLowerCase())));
      toast.success(
        res.added.length === 1
          ? `${res.added[0].name} added. Use Edit to add their phone and details.`
          : `${res.added.length} suppliers added. Use Edit to add their phone and details.`,
      );
    });
  };

  // Take an unwanted shop off "Shops from your repairs", with Undo.
  const dismiss = (shop: RepairShop) => {
    const before = waiting;
    setWaiting((list) => list.filter((w) => w !== shop));
    start(async () => {
      const res = await hideRepairShop(shop.name);
      if (!res.ok) {
        setWaiting(before);
        toast.error(res.error ?? "Couldn't remove it.");
        return;
      }
      toast.success(`${shop.name} removed. It won't be suggested again.`, {
        action: {
          label: "Undo",
          onClick: () =>
            start(async () => {
              const back = await hideRepairShop(shop.name, false);
              if (back.ok) setWaiting((list) => (list.includes(shop) ? list : [...list, shop]));
            }),
        },
      });
    });
  };

  const remove = (s: SupplierView) => {
    if (!window.confirm(`Delete ${s.name} and the parts saved for them? This can't be undone.`)) return;
    start(async () => {
      const res = await deleteSupplier(s.id);
      if (!res.ok) {
        toast.error(res.error ?? "Couldn't delete it.");
        return;
      }
      setSuppliers((list) => list.filter((x) => x.id !== s.id));
      toast.success(`${s.name} deleted.`);
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3 sm:items-end">
        <div className="min-w-0">
          <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">Suppliers</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Where to get each part<span className="hidden sm:inline">: quality, price, warranty and delivery</span>. Only staff see this.
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          <Button asChild size="lg" variant="secondary" className="px-4">
            <Link href="/admin/market-prices" aria-label="Market prices">
              <TrendingUp /> <span className="hidden sm:inline">Market prices</span>
            </Link>
          </Button>
          <Button
            size="lg"
            className="px-4"
            onClick={() => {
              setEditing(null);
              setOpen(true);
            }}
          >
            <Plus /> Add<span className="hidden sm:inline"> supplier</span>
          </Button>
        </div>
      </div>

      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative md:w-80">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search shop, part or area"
            aria-label="Search suppliers"
            className="h-12 rounded-2xl border-transparent bg-card pl-11"
          />
        </div>
        {parts.length > 0 ? (
          <nav aria-label="Part" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
            <Chip on={!part} onClick={() => setPart(null)}>
              All parts
            </Chip>
            {parts.slice(0, 12).map((p) => (
              <Chip key={p.label} on={part?.toLowerCase() === p.label.toLowerCase()} onClick={() => setPart(p.label)}>
                {p.label}
              </Chip>
            ))}
          </nav>
        ) : null}
      </div>

      {waiting.length > 0 ? (
        <section className="rounded-[1.75rem] bg-card p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-warning/15 text-warning">
                <History className="size-5" />
              </span>
              <div>
                <h2 className="font-extrabold">Shops from your repairs</h2>
                <p className="text-sm text-muted-foreground">
                  {waiting.length === 1 ? "1 shop" : `${waiting.length} shops`} named on past repairs, not on this list
                  yet. Adding one saves the parts it supplied and the last price you paid. Tap ✕ to remove one you don't want.
                </p>
              </div>
            </div>
            {waiting.length > 1 ? (
              <Button
                variant="secondary"
                disabled={adding !== null}
                onClick={() => addFromRepairs(waiting.map((w) => w.name), "*")}
              >
                {adding === "*" ? <Loader2 className="animate-spin" /> : <Plus />} Add all {waiting.length}
              </Button>
            ) : null}
          </div>
          <ul className="mt-4 divide-y divide-border rounded-2xl bg-secondary/50 px-3">
            {waiting.map((w) => (
              <li key={w.name} className="flex items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="font-bold">{w.name}</p>
                  <p className="truncate text-xs text-muted-foreground">
                    {w.repairs === 1 ? "1 repair" : `${w.repairs} repairs`}
                    {w.parts.length > 0
                      ? ` · ${w.parts.map((p) => (p.price != null ? `${p.part} ${formatLKR(p.price)}` : p.part)).join(", ")}`
                      : ""}
                  </p>
                </div>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={adding !== null}
                  onClick={() => addFromRepairs([w.name], w.name)}
                >
                  {adding === w.name ? <Loader2 className="animate-spin" /> : <Plus />} Add
                </Button>
                <button
                  type="button"
                  aria-label={`Remove ${w.name}`}
                  title="Not a supplier: remove"
                  disabled={adding !== null}
                  onClick={() => dismiss(w)}
                  className="grid size-9 shrink-0 place-items-center rounded-xl text-muted-foreground hover:bg-card hover:text-destructive disabled:opacity-50"
                >
                  <X className="size-4" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {suppliers.length === 0 ? (
        waiting.length > 0 ? null : (
        <div className="rounded-[1.75rem] bg-card px-6 py-14 text-center">
          <Store className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-3 font-bold">No suppliers yet</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Add the shops you buy parts from, with what they sell, so anyone can order quickly.
          </p>
        </div>
        )
      ) : shown.length === 0 ? (
        <p className="rounded-[1.75rem] bg-card px-6 py-14 text-center text-muted-foreground">No suppliers match.</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {shown.map((s) => {
            const chat = whatsappHref(s.whatsapp || s.phone || "", `Hi ${s.name}, `);
            const offers = part ? s.offers.filter((o) => partMatches(o.part, part)) : s.offers;
            return (
              <article key={s.id} className="flex flex-col gap-3 rounded-[1.75rem] bg-card p-4 sm:p-5">
                <div className="flex items-start gap-3">
                  <Link
                    href={`/admin/suppliers/${s.id}`}
                    aria-hidden
                    tabIndex={-1}
                    className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary"
                  >
                    <Store className="size-5" />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-lg leading-snug font-extrabold">
                      <Link href={`/admin/suppliers/${s.id}`} className="hover:underline">
                        {s.name}
                      </Link>
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      {[s.contactName, s.phone].filter(Boolean).join(" · ") || "No contact saved"}
                    </p>
                    {usage[s.id]?.last ? (
                      <p className="text-xs text-muted-foreground">Last bought {formatDate(usage[s.id].last!)}</p>
                    ) : null}
                    {s.address ? (
                      <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                        <MapPin className="size-3.5 shrink-0" /> {s.address}
                      </p>
                    ) : null}
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      aria-label={`More for ${s.name}`}
                      className="grid size-10 shrink-0 place-items-center rounded-xl text-muted-foreground hover:bg-secondary hover:text-foreground"
                    >
                      <MoreHorizontal className="size-5" />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="min-w-40">
                      <DropdownMenuItem
                        onSelect={() => {
                          setEditing(s);
                          setOpen(true);
                        }}
                      >
                        <Pencil /> Edit
                      </DropdownMenuItem>
                      {canDelete ? (
                        <DropdownMenuItem variant="destructive" onSelect={() => remove(s)}>
                          <Trash2 /> Delete
                        </DropdownMenuItem>
                      ) : null}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>

                {offers.length > 0 ? (
                  <ul className="divide-y divide-border rounded-2xl bg-secondary/50 px-3">
                    {offers.map((o) => (
                      <li key={o.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2 text-sm">
                        <span className="font-bold">{o.part}</span>
                        {o.grade ? (
                          <span className="rounded-full bg-card px-2 py-0.5 text-xs font-bold text-muted-foreground">{o.grade}</span>
                        ) : null}
                        <span className="ml-auto font-bold tabular-nums">{o.price != null ? formatLKR(o.price) : "No price"}</span>
                        <span className="w-full text-xs text-muted-foreground">
                          {[o.warranty ? `${o.warranty} warranty` : "Warranty not saved", o.delivery].filter(Boolean).join(" · ")}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="rounded-2xl bg-secondary/50 px-3 py-2.5 text-sm text-muted-foreground">No parts saved yet.</p>
                )}

                {s.notes ? <p className="text-sm whitespace-pre-wrap text-foreground/75">{s.notes}</p> : null}

                <div className="mt-auto flex gap-2">
                  <Button asChild variant="secondary" className="min-w-0 flex-1">
                    <Link href={`/admin/suppliers/${s.id}`}>
                      {usage[s.id]?.repairs
                        ? `${usage[s.id].repairs} repair${usage[s.id].repairs === 1 ? "" : "s"}`
                        : "Details"}
                      <ChevronRight />
                    </Link>
                  </Button>
                  {s.phone ? (
                    <Button asChild variant="secondary" className="shrink-0 px-3 sm:flex-1">
                      <a href={telHref(s.phone)} aria-label={`Call ${s.name}`}>
                        <Phone /> <span className="hidden sm:inline">Call</span>
                      </a>
                    </Button>
                  ) : null}
                  {chat ? (
                    <Button asChild variant="secondary" className="shrink-0 px-3 text-success sm:flex-1">
                      <a href={chat} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${s.name}`}>
                        <MessageCircle /> <span className="hidden sm:inline">WhatsApp</span>
                      </a>
                    </Button>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <SupplierDialog open={open} onOpenChange={setOpen} supplier={editing} onSaved={upsert} />
    </div>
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
