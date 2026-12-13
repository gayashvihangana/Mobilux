import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { normaliseDevice } from "@/lib/devices";

// The shop's own photos of device models (the Phone pictures page). There is
// one row per model and only models the shop has photographed, so the whole
// table is read once per request and looked up in memory.

/**
 * The lookup key for a brand and model: lower case, spaces squashed, and the
 * brand dropped from the front of the model, so "Samsung" + "Galaxy A12" and
 * "samsung" + "Samsung Galaxy A12" find the same photo.
 */
export function devicePhotoKey(brand: string | null, model: string | null): string {
  const b = normaliseDevice(brand ?? "");
  let m = normaliseDevice(model ?? "");
  if (b && m.startsWith(`${b} `)) m = m.slice(b.length + 1);
  return `${b}|${m}`;
}

export type DevicePhotoLookup = (device: { brand: string | null; model: string | null }) => string | null;

/** Every photo, keyed by model, read once per request. */
export const devicePhotoMap = cache(async (): Promise<Map<string, string>> => {
  try {
    const rows = await prisma.devicePhoto.findMany({ select: { key: true, url: true } });
    return new Map(rows.map((r) => [r.key, r.url]));
  } catch (e) {
    // A missing table (migration not yet run) must not take every page down.
    console.error("Couldn't read device photos", e);
    return new Map();
  }
});

/**
 * A function that finds the photo for a device. A repair saved without a brand
 * still finds a photo when only one brand has that model name.
 */
export async function devicePhotos(): Promise<DevicePhotoLookup> {
  const map = await devicePhotoMap();
  if (map.size === 0) return () => null;
  const byModel = new Map<string, string | null>();
  for (const [key, url] of map) {
    const model = key.slice(key.indexOf("|") + 1);
    byModel.set(model, byModel.has(model) ? null : url);
  }
  return ({ brand, model }) => {
    if (!model?.trim()) return null;
    const key = devicePhotoKey(brand, model);
    const exact = map.get(key);
    if (exact) return exact;
    if (!brand?.trim()) return byModel.get(key.slice(1)) ?? null;
    return null;
  };
}
