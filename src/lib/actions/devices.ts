"use server";

import { actionUser } from "@/lib/auth-guard";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parseParts } from "@/lib/parts";
import { hiddenSupplierNames } from "@/lib/actions/suppliers";

// The brands and models this shop has saved on repairs, so a model typed in
// once (a new "Galaxy S27") is offered in the Model box next time. Only the
// two device names are returned, never anything about who owned the device.
export async function deviceSuggestions(): Promise<
  { brand: string; model: string | null }[]
> {
  const user = await actionUser();
  if (!user) return [];
  const rows = await prisma.repairTicket.findMany({
    where: { brand: { not: null } },
    distinct: ["brand", "model"],
    select: { brand: true, model: true },
    orderBy: { createdAt: "desc" },
    take: 2000,
  });
  return rows.map((r) => ({ brand: r.brand ?? "", model: r.model }));
}

// Suppliers the shop has typed on parts before, for the Supplier box's
// suggestions. Read from each repair's parts list and from the parts used to
// fix bench errors. Staff only; nothing about customers is returned.
export async function supplierSuggestions(): Promise<string[]> {
  const user = await actionUser();
  if (!user || user.role === "CUSTOMER") return [];
  const [listed, hidden, tickets, issues] = await Promise.all([
    prisma.supplier.findMany({ select: { name: true } }),
    hiddenSupplierNames(),
    prisma.repairTicket.findMany({
      where: { OR: [{ parts: { not: Prisma.DbNull } }, { partsSupplier: { not: null } }] },
      select: { parts: true, partsSupplier: true },
      orderBy: { createdAt: "desc" },
      take: 3000,
    }),
    prisma.repairIssue.findMany({
      where: { parts: { not: Prisma.DbNull } },
      select: { parts: true },
      take: 1000,
    }),
  ]);
  const seen = new Map<string, string>();
  const removed = new Set(hidden.map((h) => h.trim().toLowerCase()));
  const add = (name: string | null | undefined) => {
    const v = name?.trim();
    if (v && !removed.has(v.toLowerCase()) && !seen.has(v.toLowerCase())) seen.set(v.toLowerCase(), v);
  };
  // The Suppliers page list first, then names typed on past repairs.
  listed.forEach((s) => add(s.name));
  for (const t of tickets) {
    const list = parseParts(t.parts);
    if (list.length > 0) list.forEach((p) => add(p.supplier));
    else t.partsSupplier?.split(",").forEach(add);
  }
  for (const i of issues) parseParts(i.parts).forEach((p) => add(p.supplier));
  return [...seen.values()].sort((a, b) => a.localeCompare(b));
}
