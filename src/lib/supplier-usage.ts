import "server-only";
import { Prisma, type TicketStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parseParts, partsWithCosts } from "@/lib/parts";

// Every part bought for a repair, with the shop it came from: the rows the
// Suppliers page reads to offer shops named on repairs and to show what was
// bought from each shop. Newest repairs first.

export type PartPurchase = {
  ticketId: string;
  ticketNumber: string;
  device: string;
  status: TicketStatus;
  /** When the repair came in (ISO). */
  date: string;
  part: string;
  supplier: string;
  cost: number | null;
  /** Bought to fix the shop's own mistake on the repair. */
  forIssue: boolean;
};

const split = (s: string | null | undefined) =>
  (s ?? "")
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);

export async function partPurchases(): Promise<PartPurchase[]> {
  const tickets = await prisma.repairTicket.findMany({
    where: {
      OR: [{ parts: { not: Prisma.DbNull } }, { partsSupplier: { not: null } }, { issues: { some: {} } }],
    },
    select: {
      id: true,
      ticketNumber: true,
      brand: true,
      model: true,
      status: true,
      createdAt: true,
      parts: true,
      partsUsed: true,
      partsSupplier: true,
      partsCost: true,
      issues: { select: { parts: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 5000,
  });

  const out: PartPurchase[] = [];
  for (const t of tickets) {
    const base = {
      ticketId: t.id,
      ticketNumber: t.ticketNumber,
      device: [t.brand, t.model].filter(Boolean).join(" ") || "Device",
      status: t.status,
      date: t.createdAt.toISOString(),
    };
    const push = (part: string, supplier: string | undefined, cost: number | undefined, forIssue = false) => {
      const name = supplier?.trim();
      if (!name) return;
      out.push({ ...base, part, supplier: name, cost: cost != null && cost > 0 ? cost : null, forIssue });
    };

    if (parseParts(t.parts).length > 0) {
      for (const p of partsWithCosts(t)) push(p.part, p.supplier, p.cost);
    } else {
      // Repairs from before the parts list: one "parts used" line and one
      // "suppliers" line. Pair them up when the counts match.
      const parts = split(t.partsUsed);
      const shops = split(t.partsSupplier);
      const total = t.partsCost == null ? undefined : Number(t.partsCost);
      if (shops.length === 1) {
        if (parts.length === 0) push("Parts", shops[0], total);
        else parts.forEach((p) => push(p, shops[0], parts.length === 1 ? total : undefined));
      } else if (shops.length === parts.length) {
        shops.forEach((s, i) => push(parts[i], s, undefined));
      } else {
        shops.forEach((s) => push("Parts", s, undefined));
      }
    }
    for (const issue of t.issues) {
      for (const p of parseParts(issue.parts)) push(p.part, p.supplier, p.cost, true);
    }
  }
  return out;
}
