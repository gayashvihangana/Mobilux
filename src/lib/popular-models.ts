import "server-only";
import { prisma } from "@/lib/prisma";
import { DEVICE_CATALOG, devicePhotoKey, normaliseDevice } from "@/lib/devices";

// The models this shop repairs most, per brand, for the "Common models" tiles
// on the home page's steps. Only names from the catalogue are returned, in the
// catalogue's spelling: whatever else was typed on a repair stays private.

const PER_BRAND = 8;

export async function popularModels(): Promise<Record<string, string[]>> {
  try {
    const rows = await prisma.repairTicket.groupBy({
      by: ["brand", "model"],
      where: { brand: { not: null }, model: { not: null } },
      _count: { id: true },
      orderBy: { _count: { id: "desc" } },
      take: 500,
    });

    const brandOf = new Map(Object.keys(DEVICE_CATALOG).map((b) => [normaliseDevice(b), b]));
    const modelOf = new Map<string, string>();
    for (const [brand, models] of Object.entries(DEVICE_CATALOG)) {
      for (const m of models) modelOf.set(devicePhotoKey(brand, m), m);
    }

    const out: Record<string, string[]> = {};
    for (const row of rows) {
      const brand = brandOf.get(normaliseDevice(row.brand ?? ""));
      if (!brand) continue;
      const model = modelOf.get(devicePhotoKey(brand, row.model));
      if (!model) continue;
      const list = (out[brand] ??= []);
      if (list.length < PER_BRAND && !list.includes(model)) list.push(model);
    }
    return out;
  } catch (e) {
    // The page still works on the catalogue's own order.
    console.error("Couldn't read popular models", e);
    return {};
  }
}
