import type { Metadata } from "next";
import type { DeviceType } from "@prisma/client";
import { requirePermission } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import { DEVICE_CATALOG } from "@/lib/devices";
import { devicePhotoKey } from "@/lib/device-photos";
import { PhonePicturesView, type PictureItem } from "./phone-pictures-view";

export const metadata: Metadata = {
  title: "Phone pictures",
};

// One front-view picture per device model, shown on every repair of that
// model: the shop's own photo where one has been added, otherwise a drawing.
// Models the shop has repaired come first, then the rest of the catalogue.
export default async function PhonePicturesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  await requirePermission("repair:write");
  const { q } = await searchParams;

  const [groups, photos] = await Promise.all([
    prisma.repairTicket.groupBy({
      by: ["brand", "model", "deviceType"],
      where: { brand: { not: null }, model: { not: null } },
      _count: { _all: true },
    }),
    prisma.devicePhoto.findMany({ select: { key: true, brand: true, model: true, url: true } }),
  ]);

  const items = new Map<string, PictureItem>();
  const add = (brand: string, model: string, deviceType: DeviceType, repairs: number) => {
    const b = brand.trim();
    const m = model.trim();
    if (!b || !m) return;
    const key = devicePhotoKey(b, m);
    const found = items.get(key);
    if (found) {
      found.repairs += repairs;
      if (found.deviceType === "PHONE" && deviceType !== "OTHER") found.deviceType = deviceType;
    } else {
      items.set(key, { key, brand: b, model: m, deviceType, repairs, photo: null });
    }
  };

  // Catalogue names first, so its spelling wins over a repair's "iphone 13".
  for (const [brand, models] of Object.entries(DEVICE_CATALOG)) {
    for (const model of models) add(brand, model, "PHONE", 0);
  }
  for (const g of groups) add(g.brand!, g.model!, g.deviceType, g._count._all);
  for (const p of photos) {
    const item = items.get(p.key);
    if (item) item.photo = p.url;
    else items.set(p.key, { key: p.key, brand: p.brand, model: p.model, deviceType: "PHONE", repairs: 0, photo: p.url });
  }

  // Most-repaired first; the rest keep the catalogue's order (newest first).
  const list = [...items.values()];
  const order = new Map(list.map((it, i) => [it.key, i]));
  list.sort((a, b) => b.repairs - a.repairs || order.get(a.key)! - order.get(b.key)!);

  return <PhonePicturesView items={list} initialQuery={typeof q === "string" ? q.slice(0, 80) : ""} />;
}
