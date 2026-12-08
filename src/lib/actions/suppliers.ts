"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionPermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import {
  partMatches,
  sameName,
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
  const rows = await prisma.supplier.findMany({ select: { name: true }, orderBy: { name: "asc" } });
  return rows.map((r) => r.name);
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
