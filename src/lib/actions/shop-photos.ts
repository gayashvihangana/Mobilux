"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionPermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { saveUploads } from "@/lib/uploads";

// The Website photos page: pictures of phones the shop has fixed, and of
// customers' feedback, shown on the home page. The same people who look after
// reviews look after these: both are what the public sees of the shop.

export type ShopPhotoResult = { ok: true } | { ok: false; error: string };

const IMAGE_TYPES = new Set(["image/png", "image/webp", "image/jpeg"]);
const MAX_PER_KIND = 40;

const addSchema = z.object({
  kind: z.enum(["WORK", "REVIEW"]),
  caption: z.string().trim().max(120).optional(),
});

export async function addShopPhotos(formData: FormData): Promise<ShopPhotoResult> {
  const actor = await actionPermission("review:moderate");
  if (!actor) return { ok: false, error: "You don't have permission to change website photos." };

  const parsed = addSchema.safeParse({
    kind: formData.get("kind"),
    caption: formData.get("caption") || undefined,
  });
  if (!parsed.success) return { ok: false, error: "Something about that upload wasn't right." };
  const { kind, caption } = parsed.data;

  const files = formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return { ok: false, error: "Choose a photo first." };
  if (files.some((f) => !IMAGE_TYPES.has(f.type))) return { ok: false, error: "Use PNG, JPG or WebP pictures." };

  const have = await prisma.shopPhoto.count({ where: { kind } });
  if (have + files.length > MAX_PER_KIND) {
    return { ok: false, error: `Up to ${MAX_PER_KIND} photos here. Remove some old ones first.` };
  }

  const uploaded = await saveUploads(files, "website", 8);
  if (uploaded.error || !uploaded.urls?.length) {
    return { ok: false, error: uploaded.error ?? "We couldn't save those photos." };
  }
  const urls = uploaded.urls;

  await prisma.$transaction(async (tx) => {
    for (const url of urls) {
      const photo = await tx.shopPhoto.create({ data: { kind, url, caption: caption || null } });
      await logAudit(tx, actor, "shopPhoto.add", "ShopPhoto", photo.id, { kind });
    }
  });
  revalidatePath("/");
  revalidatePath("/admin/website-photos");
  return { ok: true };
}

export async function removeShopPhoto(id: string): Promise<ShopPhotoResult> {
  const actor = await actionPermission("review:moderate");
  if (!actor) return { ok: false, error: "You don't have permission to change website photos." };
  await prisma.$transaction(async (tx) => {
    const photo = await tx.shopPhoto.findUnique({ where: { id } });
    if (!photo) return;
    await tx.shopPhoto.delete({ where: { id } });
    await logAudit(tx, actor, "shopPhoto.remove", "ShopPhoto", id, { kind: photo.kind });
  });
  revalidatePath("/");
  revalidatePath("/admin/website-photos");
  return { ok: true };
}
