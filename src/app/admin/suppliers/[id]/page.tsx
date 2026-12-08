import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  CalendarDays,
  ChevronRight,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  Receipt,
  Store,
  User,
  Wrench,
} from "lucide-react";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/auth-guard";
import { can } from "@/lib/permissions";
import { partPurchases, type PartPurchase } from "@/lib/supplier-usage";
import { sameName } from "@/lib/suppliers";
import { telHref, whatsappHref } from "@/lib/phone";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { cn, formatDate, formatLKR } from "@/lib/utils";
import { SupplierPageActions } from "./supplier-page-actions";

export const metadata: Metadata = {
  title: "Supplier",
};

// One supplier: how to reach them, the parts they sell, and every repair
// the shop bought parts from them for, newest first.
export default async function SupplierPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requirePermission("repair:write");
  const { id } = await params;
  const supplier = await prisma.supplier.findUnique({
    where: { id },
    include: { offers: { orderBy: [{ part: "asc" }, { price: "asc" }] } },
  });
  if (!supplier) notFound();

  const bought = (await partPurchases()).filter((p) => sameName(p.supplier, supplier.name));

  // One row per repair, with the parts bought from this shop for it.
  const repairs = new Map<string, { first: PartPurchase; parts: PartPurchase[] }>();
  for (const b of bought) {
    const r = repairs.get(b.ticketId);
    if (r) r.parts.push(b);
    else repairs.set(b.ticketId, { first: b, parts: [b] });
  }
  const rows = [...repairs.values()];
  const spent = bought.reduce((s, b) => s + (b.cost ?? 0), 0);
  const unpriced = bought.filter((b) => b.cost == null).length;
  const last = rows[0]?.first.date ?? null;

  const view = {
    ...supplier,
    updatedAt: supplier.updatedAt.toISOString(),
    offers: supplier.offers.map((o) => ({ ...o, price: o.price == null ? null : Number(o.price) })),
  };
  const chat = whatsappHref(supplier.whatsapp || supplier.phone || "", `Hi ${supplier.name}, `);

  return (
    <div className="space-y-4">
      <Link
        href="/admin/suppliers"
        className="inline-flex min-h-11 items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> All suppliers
      </Link>

      {/* ── Who they are ─────────────────────────────────────────── */}
      <section className="rounded-[28px] bg-card p-5 sm:p-6">
        <div className="flex items-start gap-3.5 sm:gap-5">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary sm:size-16 sm:rounded-[20px]">
            <Store className="size-6 sm:size-8" />
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="font-display text-2xl leading-tight font-extrabold tracking-tight break-words sm:text-3xl">
              {supplier.name}
            </h1>
            <ul className="mt-1.5 space-y-1 text-sm text-muted-foreground">
              <li className="flex items-center gap-2">
                <User className="size-4 shrink-0" />
                <span className="truncate">{supplier.contactName || "No contact person saved"}</span>
              </li>
              <li className="flex items-center gap-2">
                <Phone className="size-4 shrink-0" />
                <span className="truncate">
                  {[
                    supplier.phone,
                    supplier.whatsapp && supplier.whatsapp !== supplier.phone ? `WhatsApp ${supplier.whatsapp}` : null,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "No phone saved"}
                </span>
              </li>
              {supplier.address ? (
                <li className="flex items-start gap-2">
                  <MapPin className="mt-0.5 size-4 shrink-0" /> <span>{supplier.address}</span>
                </li>
              ) : null}
            </ul>
          </div>
          <SupplierPageActions supplier={view} canDelete={can(user, "repair:delete")} />
        </div>
        {supplier.notes ? (
          <p className="mt-4 rounded-2xl bg-secondary/60 px-3 py-2 text-sm whitespace-pre-wrap">{supplier.notes}</p>
        ) : null}
        {supplier.phone || chat ? (
          <div className="mt-4 flex gap-2 sm:max-w-md">
            {supplier.phone ? (
              <Button asChild variant="secondary" size="lg" className="flex-1">
                <a href={telHref(supplier.phone)}>
                  <Phone /> Call
                </a>
              </Button>
            ) : null}
            {chat ? (
              <Button asChild variant="secondary" size="lg" className="flex-1 text-success">
                <a href={chat} target="_blank" rel="noreferrer">
                  <MessageCircle /> WhatsApp
                </a>
              </Button>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* ── Numbers ──────────────────────────────────────────────── */}
      <dl className="grid grid-cols-3 divide-x divide-border rounded-3xl bg-card py-4">
        <Stat icon={Wrench} label="Repairs" value={String(rows.length)} />
        <Stat icon={Receipt} label="Spent" value={spent > 0 ? formatLKR(spent) : "—"} />
        <Stat icon={CalendarDays} label="Last bought" value={last ? formatDate(last) : "—"} />
      </dl>

      <div className="grid gap-4 lg:grid-cols-5">
        {/* ── Repairs ────────────────────────────────────────────── */}
        <section className="min-w-0 rounded-3xl bg-card p-4 sm:p-6 lg:col-span-3">
          <h2 className="font-display text-lg font-extrabold">Repairs with this shop</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Every repair you bought parts from {supplier.name} for. Tap one to open it.
            {unpriced > 0 ? ` ${unpriced} part${unpriced === 1 ? " has" : "s have"} no price saved.` : ""}
          </p>
          {rows.length === 0 ? (
            <p className="mt-4 rounded-2xl bg-secondary/50 px-4 py-8 text-center text-sm text-muted-foreground">
              No repairs name this shop yet. Pick it as the supplier when you add a part to a repair.
            </p>
          ) : (
            <ul className="mt-4 space-y-2">
              {rows.map(({ first, parts }) => (
                <li key={first.ticketId}>
                  <Link
                    href={`/admin/tickets/${first.ticketId}`}
                    className="group flex items-center gap-3 rounded-2xl bg-secondary/50 p-3 transition-colors hover:bg-accent"
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-card text-muted-foreground">
                      <Package className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-x-2 font-bold">
                        <span className="truncate">{first.device}</span>
                        <span className="text-xs font-semibold text-muted-foreground">
                          {first.ticketNumber} · {formatDate(first.date)}
                        </span>
                      </p>
                      <div className="mt-1 flex flex-wrap gap-1.5">
                        {parts.map((p, i) => (
                          <span
                            key={i}
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold",
                              p.forIssue ? "bg-warning/15 text-warning" : "bg-card",
                            )}
                          >
                            {p.part === "Parts" ? "Parts (not named)" : p.part}
                            <span className="tabular-nums text-muted-foreground">
                              {p.cost != null ? formatLKR(p.cost) : "no price"}
                            </span>
                            {p.forIssue ? " · our fix" : ""}
                          </span>
                        ))}
                      </div>
                    </div>
                    <StatusBadge status={first.status} className="hidden sm:inline-flex" />
                    <ChevronRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* ── What they sell ─────────────────────────────────────── */}
        <section className="min-w-0 rounded-3xl bg-card p-4 sm:p-6 lg:col-span-2">
          <h2 className="font-display text-lg font-extrabold">Parts they sell</h2>
          {view.offers.length === 0 ? (
            <p className="mt-4 rounded-2xl bg-secondary/50 px-4 py-6 text-center text-sm text-muted-foreground">
              No parts saved yet. Use Edit to add what they sell.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-border rounded-2xl bg-secondary/50 px-3">
              {view.offers.map((o) => (
                <li key={o.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-2.5 text-sm">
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
          )}
        </section>
      </div>
    </div>
  );
}

function Stat({ icon: Icon, label, value }: { icon: typeof Wrench; label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-1 px-2 text-center sm:flex-row sm:justify-center sm:gap-3 sm:text-left">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
        <Icon className="size-[18px]" />
      </span>
      <div className="min-w-0">
        <dt className="truncate text-xs text-muted-foreground">{label}</dt>
        <dd className="font-display text-sm font-extrabold tabular-nums sm:text-lg">{value}</dd>
      </div>
    </div>
  );
}
