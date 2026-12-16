"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionPermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { sameName } from "@/lib/suppliers";
import { marketSource } from "@/lib/market-sources";
import { MAX_WATCHES, loadMarketView, refreshMarketPrices, type MarketView } from "@/lib/market-prices";

// Market prices: the parts the shop watches, the Refresh button, and copying
// a website price onto the Suppliers list. Same people as Suppliers.

const PATH = "/admin/market-prices";

type Result = { ok: true; view: MarketView } | { ok: false; error: string; view?: MarketView };

export async function refreshMarketNow(): Promise<Result> {
  const actor = await actionPermission("repair:write");
  if (!actor) return { ok: false, error: "Not authorized." };
  const res = await refreshMarketPrices(actor.name);
  revalidatePath(PATH);
  const view = await loadMarketView();
  return res.ok ? { ok: true, view } : { ok: false, error: res.error, view };
}

const querySchema = z
  .string()
  .trim()
  .min(2, "Type a part, e.g. iPhone 13 display")
  .max(60, "Keep it short, e.g. iPhone 13 display")
  .transform((q) => q.replace(/\s+/g, " "));

export async function addPriceWatch(input: string): Promise<Result> {
  const actor = await actionPermission("repair:write");
  if (!actor) return { ok: false, error: "Not authorized." };
  const parsed = querySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the part." };
  const query = parsed.data;
  const all = await prisma.priceWatch.findMany({ select: { query: true } });
  if (all.some((w) => w.query.toLowerCase() === query.toLowerCase())) {
    return { ok: false, error: `"${query}" is already on the list.` };
  }
  if (all.length >= MAX_WATCHES) {
    return { ok: false, error: `Up to ${MAX_WATCHES} parts. Remove one you don't need first.` };
  }
  await prisma.priceWatch.create({ data: { query } });
  revalidatePath(PATH);
  return { ok: true, view: await loadMarketView() };
}

export async function removePriceWatch(id: string): Promise<Result> {
  const actor = await actionPermission("repair:write");
  if (!actor) return { ok: false, error: "Not authorized." };
  const watch = await prisma.priceWatch.findUnique({ where: { id } });
  if (watch) {
    await prisma.$transaction([
      prisma.marketPrice.deleteMany({ where: { query: watch.query } }),
      prisma.priceWatch.delete({ where: { id } }),
    ]);
  }
  revalidatePath(PATH);
  return { ok: true, view: await loadMarketView() };
}

/** A best guess at the part type from a website's product name. */
function partKind(name: string): string | null {
  const n = name.toLowerCase();
  if (/\b(lcd|oled|display|screen|touch)\b/.test(n)) return "Display";
  if (/\bbattery\b/.test(n)) return "Battery";
  if (/charg(ing|e)?\s*(port|flex|board)|\bcharging\b/.test(n)) return "Charging port";
  if (/back\s*glass/.test(n)) return "Back glass";
  if (/back\s*(cover|panel|door)/.test(n)) return "Back cover";
  if (/\bhousing\b/.test(n)) return "Housing";
  if (/\bcamera\b/.test(n)) return "Camera";
  if (/\b(speaker|buzzer|ringer)\b/.test(n)) return "Speaker";
  if (/\b(mic|microphone)\b/.test(n)) return "Microphone";
  return null;
}

/**
 * Puts a website price on the Suppliers list: under that website's supplier
 * (added if it isn't there yet), as a part with the price and the product
 * name in its notes. Saving the same product again updates its price.
 */
export async function saveMarketPriceAsOffer(id: string): Promise<{ ok: boolean; message: string }> {
  const actor = await actionPermission("repair:write");
  if (!actor) return { ok: false, message: "Not authorized." };
  const item = await prisma.marketPrice.findUnique({ where: { id } });
  if (!item) return { ok: false, message: "That price is no longer listed. Refresh and try again." };
  const source = marketSource(item.source);
  if (!source) return { ok: false, message: "Unknown website." };

  const notes = `${item.name} (${source.site})`.slice(0, 200);
  const part = (partKind(item.name) ?? item.name).slice(0, 80);
  const grade = /\boriginal\b/i.test(item.name) ? "Original" : null;

  const { supplierName, updated } = await prisma.$transaction(async (tx) => {
    const suppliers = await tx.supplier.findMany({ select: { id: true, name: true, notes: true } });
    let supplier =
      suppliers.find((s) => sameName(s.name, source.label)) ??
      suppliers.find((s) => (s.notes ?? "").toLowerCase().includes(source.site));
    if (!supplier) {
      supplier = await tx.supplier.create({
        data: { name: source.label, notes: `Website: https://${source.site}` },
        select: { id: true, name: true, notes: true },
      });
      await logAudit(tx, actor, "supplier.create", "Supplier", supplier.id, { name: supplier.name, from: "market prices" });
    }
    const same = await tx.supplierOffer.findFirst({ where: { supplierId: supplier.id, notes } });
    if (same) {
      await tx.supplierOffer.update({ where: { id: same.id }, data: { price: item.price, part, grade } });
    } else {
      await tx.supplierOffer.create({ data: { supplierId: supplier.id, part, grade, price: item.price, notes } });
    }
    await logAudit(tx, actor, "supplier.update", "Supplier", supplier.id, { name: supplier.name, part: item.name });
    return { supplierName: supplier.name, updated: !!same };
  });

  revalidatePath("/admin/suppliers");
  return {
    ok: true,
    message: updated ? `Price updated under ${supplierName}.` : `Saved under ${supplierName} on your Suppliers list.`,
  };
}
