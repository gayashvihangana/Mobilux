"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionPermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { saveUploads } from "@/lib/uploads";
import { devicePhotoKey } from "@/lib/device-photos";

// Photos of device models, from the Phone pictures page. Anyone who works on
// repairs can add or remove one: it is a picture of a phone model, nothing
// about a customer, and it shows on every repair of that model.

export type DevicePhotoResult = { ok: true; url: string | null } | { ok: false; error: string };

const deviceSchema = z.object({
  brand: z.string().trim().min(1, "Choose a brand").max(80),
  model: z.string().trim().min(1, "Choose a model").max(120),
});

const IMAGE_TYPES = new Set(["image/png", "image/webp", "image/jpeg"]);

export async function saveDevicePhoto(formData: FormData): Promise<DevicePhotoResult> {
  const actor = await actionPermission("repair:write");
  if (!actor) return { ok: false, error: "You don't have permission to change phone pictures." };

  const parsed = deviceSchema.safeParse({
    brand: formData.get("brand"),
    model: formData.get("model"),
  });
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  const { brand, model } = parsed.data;

  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "Choose a photo first." };
  if (!IMAGE_TYPES.has(file.type)) return { ok: false, error: "Use a PNG, JPG or WebP picture." };

  const uploaded = await saveUploads([file], "devices", 1);
  if (uploaded.error || !uploaded.urls?.[0]) {
    return { ok: false, error: uploaded.error ?? "We couldn't save that picture." };
  }
  const url = uploaded.urls[0];
  const key = devicePhotoKey(brand, model);

  await prisma.$transaction(async (tx) => {
    const photo = await tx.devicePhoto.upsert({
      where: { key },
      create: { key, brand, model, url },
      update: { brand, model, url },
    });
    await logAudit(tx, actor, "devicePhoto.save", "DevicePhoto", photo.id, { brand, model });
  });
  // The picture shows on every page that lists repairs.
  revalidatePath("/", "layout");
  return { ok: true, url };
}

export async function removeDevicePhoto(input: { brand: string; model: string }): Promise<DevicePhotoResult> {
  const actor = await actionPermission("repair:write");
  if (!actor) return { ok: false, error: "You don't have permission to change phone pictures." };
  const parsed = deviceSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };

  const key = devicePhotoKey(parsed.data.brand, parsed.data.model);
  await prisma.$transaction(async (tx) => {
    const photo = await tx.devicePhoto.findUnique({ where: { key } });
    if (!photo) return;
    await tx.devicePhoto.delete({ where: { key } });
    await logAudit(tx, actor, "devicePhoto.remove", "DevicePhoto", photo.id, {
      brand: photo.brand,
      model: photo.model,
    });
  });
  revalidatePath("/", "layout");
  return { ok: true, url: null };
}
