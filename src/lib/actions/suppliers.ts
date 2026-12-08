"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionPermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { parseParts } from "@/lib/parts";
import { getSetting, setSetting } from "@/lib/settings";
import {
  partMatches,
  sameName,
  type RepairShop,
  type ShopForPart,
  type SupplierInput,
  type SupplierView,
} from "@/lib/suppliers";

// The shop's list of parts suppliers. Technicians and managers (anyone who
// can work on repairs) add and edit them; only managers can delete one.

const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((v) => v || null);

const offerSchema = z.object({
  part: z.string().trim().min(1, "Each part needs a name").max(80),
  grade: text(40),
  price: z.coerce.number().min(0).max(100_000_000).nullish(),
  warranty: text(40),
  delivery: text(40),
  notes: text(200),
});

const supplierSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2, "Enter the shop's name").max(120),
  contactName: text(120),
  phone: text(30),
  whatsapp: text(30),
  address: text(300),
  notes: text(1000),
  offers: z.array(offerSchema).max(60),
});

export type SupplierResult =
  | { ok: true; supplier: SupplierView }
  | { ok: false; error: string };

function toView(s: {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  whatsapp: string | null;
  address: string | null;
  notes: string | null;
  updatedAt: Date;
  offers: {
    id: string;
    part: string;
    grade: string | null;
    price: unknown;
    warranty: string | null;
    delivery: string | null;
    notes: string | null;
  }[];
}): SupplierView {
  return {
    ...s,
    updatedAt: s.updatedAt.toISOString(),
    offers: s.offers.map((o) => ({ ...o, price: o.price == null ? null : Number(o.price) })),
  };
}

const OFFER_ORDER = [{ part: "asc" as const }, { price: "asc" as const }];

export async function listSuppliers(): Promise<SupplierView[]> {
  if (!(await actionPermission("repair:write"))) return [];
  const rows = await prisma.supplier.findMany({
    orderBy: { name: "asc" },
    include: { offers: { orderBy: OFFER_ORDER } },
  });
  return rows.map(toView);
}

/** Creates a supplier, or updates one (its parts list is replaced). */
export async function saveSupplier(input: SupplierInput): Promise<SupplierResult> {
  const actor = await actionPermission("repair:write");
  if (!actor) return { ok: false, error: "Not authorized." };
  const parsed = supplierSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the details." };
  }
  const { id, offers, ...fields } = parsed.data;

  // One shop, one entry: stop "Pettah Mobile" being added twice.
  const clash = await prisma.supplier.findMany({ select: { id: true, name: true } });
  if (clash.some((c) => c.id !== id && sameName(c.name, fields.name))) {
    return { ok: false, error: `${fields.name} is already on the list.` };
  }

  const saved = await prisma.$transaction(async (tx) => {
    const supplier = id
      ? await tx.supplier.update({ where: { id }, data: fields })
      : await tx.supplier.create({ data: fields });
    await tx.supplierOffer.deleteMany({ where: { supplierId: supplier.id } });
    if (offers.length > 0) {
      await tx.supplierOffer.createMany({
        data: offers.map((o) => ({ ...o, price: o.price ?? null, supplierId: supplier.id })),
      });
    }
    await logAudit(tx, actor, id ? "supplier.update" : "supplier.create", "Supplier", supplier.id, {
      name: supplier.name,
    });
    return tx.supplier.findUniqueOrThrow({
      where: { id: supplier.id },
      include: { offers: { orderBy: OFFER_ORDER } },
    });
  });

  revalidatePath("/admin/suppliers");
  return { ok: true, supplier: toView(saved) };
}

export async function deleteSupplier(id: string): Promise<{ ok: boolean; error?: string }> {
  const actor = await actionPermission("repair:delete");
  if (!actor) return { ok: false, error: "Only a manager can delete a supplier." };
  const supplier = await prisma.supplier.findUnique({ where: { id }, select: { name: true } });
  if (!supplier) return { ok: false, error: "Supplier not found." };
  await prisma.$transaction(async (tx) => {
    await tx.supplier.delete({ where: { id } });
    await logAudit(tx, actor, "supplier.delete", "Supplier", id, { name: supplier.name });
  });
  revalidatePath("/admin/suppliers");
  return { ok: true };
}

/** Names of the suppliers on the list, to spot a new one being typed. */
export async function supplierListNames(): Promise<string[]> {
  if (!(await actionPermission("repair:write"))) return [];
  const [rows, hidden] = await Promise.all([
    prisma.supplier.findMany({ select: { name: true }, orderBy: { name: "asc" } }),
    hiddenRepairShops(),
  ]);
  // Shops someone removed from "Shops from your repairs" count as known, so
  // typing one again doesn't ask to add it.
  return [...rows.map((r) => r.name), ...hidden];
}

/** Shops that sell the parts a repair needs, cheapest first within each part. */
export async function shopsForParts(parts: string[]): Promise<ShopForPart[]> {
  if (!(await actionPermission("repair:write"))) return [];
  const needed = parts.map((p) => p.trim()).filter(Boolean).slice(0, 10);
  if (needed.length === 0) return [];
  const offers = await prisma.supplierOffer.findMany({
    include: { supplier: { select: { name: true, phone: true, whatsapp: true } } },
  });
  const out: ShopForPart[] = [];
  for (const need of needed) {
    for (const o of offers) {
      if (!partMatches(o.part, need)) continue;
      out.push({
        supplierId: o.supplierId,
        supplierName: o.supplier.name,
        phone: o.supplier.phone,
        whatsapp: o.supplier.whatsapp,
        part: o.part,
        grade: o.grade,
        price: o.price == null ? null : Number(o.price),
        warranty: o.warranty,
        delivery: o.delivery,
      });
    }
  }
  // Same offer matched by two needed parts: keep one.
  const seen = new Set<string>();
  return out
    .filter((o) => {
      const k = `${o.supplierId}|${o.part}|${o.grade}|${o.price}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => a.part.localeCompare(b.part) || (a.price ?? Infinity) - (b.price ?? Infinity));
}

// ── Shops already named on repairs ──────────────────────────────────

// Shops removed from "Shops from your repairs", so they aren't offered again.
const HIDDEN_KEY = "suppliers_hidden_from_repairs";

async function hiddenRepairShops(): Promise<string[]> {
  try {
    const list = JSON.parse((await getSetting(HIDDEN_KEY)) ?? "[]");
    return Array.isArray(list) ? list.filter((n): n is string => typeof n === "string") : [];
  } catch {
    return [];
  }
}

/** Removes a shop from "Shops from your repairs" (or, with hide false, brings it back). */
export async function hideRepairShop(name: string, hide = true): Promise<{ ok: boolean; error?: string }> {
  if (!(await actionPermission("repair:write"))) return { ok: false, error: "Not authorized." };
  const clean = name.trim().slice(0, 120);
  if (!clean) return { ok: false, error: "No shop name." };
  const list = (await hiddenRepairShops()).filter((n) => !sameName(n, clean));
  if (hide) list.push(clean);
  await setSetting(HIDDEN_KEY, JSON.stringify(list.slice(-1000)));
  revalidatePath("/admin/suppliers");
  return { ok: true };
}

/** Shop names typed on repairs that someone removed, to leave out of suggestions. */
export async function hiddenSupplierNames(): Promise<string[]> {
  if (!(await actionPermission("repair:write"))) return [];
  return hiddenRepairShops();
}

// Every shop typed on a repair's parts that isn't on the list yet, with the
// parts it supplied and the last price paid for each. Newest repairs first,
// so the first price seen for a part is the latest one.
async function shopsOnRepairs(): Promise<RepairShop[]> {
  const [listed, hidden, tickets, issues] = await Promise.all([
    prisma.supplier.findMany({ select: { name: true } }),
    hiddenRepairShops(),
    prisma.repairTicket.findMany({
      where: { OR: [{ parts: { not: Prisma.DbNull } }, { partsSupplier: { not: null } }] },
      select: { parts: true, partsSupplier: true },
      orderBy: { createdAt: "desc" },
      take: 5000,
    }),
    prisma.repairIssue.findMany({
      where: { parts: { not: Prisma.DbNull } },
      select: { parts: true },
      orderBy: { createdAt: "desc" },
      take: 2000,
    }),
  ]);

  const shops = new Map<string, RepairShop & { partKeys: Set<string> }>();
  const shopFor = (raw: string | null | undefined) => {
    const name = raw?.trim();
    if (!name || name.length < 2) return null;
    if (listed.some((l) => sameName(l.name, name))) return null;
    if (hidden.some((h) => sameName(h, name))) return null;
    const key = name.toLowerCase();
    let s = shops.get(key);
    if (!s) {
      s = { name, repairs: 0, parts: [], partKeys: new Set() };
      shops.set(key, s);
    }
    return s;
  };
  const addPart = (s: RepairShop & { partKeys: Set<string> }, part: string, cost: number | undefined) => {
    const label = part.trim();
    const k = label.toLowerCase();
    if (!label || s.partKeys.has(k)) return;
    s.partKeys.add(k);
    s.parts.push({ part: label, price: cost != null && Number.isFinite(cost) && cost > 0 ? cost : null });
  };

  const readParts = (value: Prisma.JsonValue) => {
    const touched = new Set<RepairShop>();
    for (const p of parseParts(value)) {
      const s = shopFor(p.supplier);
      if (!s) continue;
      touched.add(s);
      addPart(s, p.part, p.cost);
    }
    return touched;
  };

  for (const t of tickets) {
    const list = parseParts(t.parts);
    const touched =
      list.length > 0
        ? readParts(t.parts)
        : new Set(
            (t.partsSupplier ?? "")
              .split(",")
              .map(shopFor)
              .filter((s): s is NonNullable<typeof s> => s !== null),
          );
    touched.forEach((s) => (s.repairs += 1));
  }
  for (const i of issues) readParts(i.parts);

  return [...shops.values()]
    .map(({ partKeys: _unused, ...s }) => s)
    .sort((a, b) => b.repairs - a.repairs || a.name.localeCompare(b.name));
}

/** Shops named on past repairs that aren't on the Suppliers list yet. */
export async function suppliersFromRepairs(): Promise<RepairShop[]> {
  if (!(await actionPermission("repair:write"))) return [];
  return shopsOnRepairs();
}

/**
 * Adds shops named on past repairs to the list, each with the parts it
 * supplied and the last price paid. Contact details are added later with Edit.
 */
export async function addSuppliersFromRepairs(
  names: string[],
): Promise<{ ok: true; added: SupplierView[] } | { ok: false; error: string }> {
  const actor = await actionPermission("repair:write");
  if (!actor) return { ok: false, error: "Not authorized." };
  const wanted = names.slice(0, 200);
  const shops = (await shopsOnRepairs()).filter((s) => wanted.some((n) => sameName(n, s.name)));
  if (shops.length === 0) return { ok: true, added: [] };

  const added = await prisma.$transaction(async (tx) => {
    const out = [];
    for (const shop of shops) {
      const supplier = await tx.supplier.create({
        data: {
          name: shop.name.slice(0, 120),
          offers: {
            create: shop.parts.slice(0, 60).map((p) => ({
              part: p.part.slice(0, 80),
              price: p.price,
              notes: "Last price paid on a repair",
            })),
          },
        },
        include: { offers: { orderBy: OFFER_ORDER } },
      });
      await logAudit(tx, actor, "supplier.create", "Supplier", supplier.id, {
        name: supplier.name,
        from: "repairs",
      });
      out.push(toView(supplier));
    }
    return out;
  });

  revalidatePath("/admin/suppliers");
  return { ok: true, added };
}
