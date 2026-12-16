"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { actionPermission } from "@/lib/auth-guard";
import { logAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { saveUploads } from "@/lib/uploads";

// Repair stories: a phone the shop fixed, posted the way it goes on Facebook
// (device, what was wrong, what was done, a few photos) and shown on the home
// page. Looked after by the same people as reviews and website photos.

export type RepairStoryResult = { ok: true } | { ok: false; error: string };

const IMAGE_TYPES = new Set(["image/png", "image/webp", "image/jpeg"]);
const MAX_PHOTOS = 6;
const MAX_STORIES = 60;

const textSchema = z.object({
  device: z.string().trim().min(2, "Add the phone model.").max(80),
  issue: z.string().trim().min(2, "Say what was wrong.").max(200),
  solution: z.string().trim().min(2, "Say what you did.").max(200),
});

function readText(formData: FormData) {
  return textSchema.safeParse({
    device: formData.get("device") ?? "",
    issue: formData.get("issue") ?? "",
    solution: formData.get("solution") ?? "",
  });
}

function refresh() {
  revalidatePath("/");
  revalidatePath("/admin/website-photos");
}

const NO_PERMISSION = "You don't have permission to change the website.";

export async function addRepairStory(formData: FormData): Promise<RepairStoryResult> {
  const actor = await actionPermission("review:moderate");
  if (!actor) return { ok: false, error: NO_PERMISSION };

  const text = readText(formData);
  if (!text.success) return { ok: false, error: text.error.issues[0]?.message ?? "Check the details." };

  const files = formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return { ok: false, error: "Add at least one photo." };
  if (files.length > MAX_PHOTOS) return { ok: false, error: `Up to ${MAX_PHOTOS} photos per repair.` };
  if (files.some((f) => !IMAGE_TYPES.has(f.type))) return { ok: false, error: "Use PNG, JPG or WebP pictures." };

  if ((await prisma.repairStory.count()) >= MAX_STORIES) {
    return { ok: false, error: `Up to ${MAX_STORIES} repairs here. Remove some old ones first.` };
  }

  const uploaded = await saveUploads(files, "website", MAX_PHOTOS);
  if (uploaded.error || !uploaded.urls?.length) {
    return { ok: false, error: uploaded.error ?? "We couldn't save those photos." };
  }
  const photos = uploaded.urls;

  await prisma.$transaction(async (tx) => {
    const story = await tx.repairStory.create({ data: { ...text.data, photos } });
    await logAudit(tx, actor, "repairStory.add", "RepairStory", story.id, { device: story.device });
  });
  refresh();
  return { ok: true };
}

export async function updateRepairStory(id: string, formData: FormData): Promise<RepairStoryResult> {
  const actor = await actionPermission("review:moderate");
  if (!actor) return { ok: false, error: NO_PERMISSION };

  const text = readText(formData);
  if (!text.success) return { ok: false, error: text.error.issues[0]?.message ?? "Check the details." };

  const done = await prisma.$transaction(async (tx) => {
    const updated = await tx.repairStory.updateMany({ where: { id }, data: text.data });
    if (updated.count === 0) return false;
    await logAudit(tx, actor, "repairStory.edit", "RepairStory", id, { device: text.data.device });
    return true;
  });
  if (!done) return { ok: false, error: "That repair was already removed." };
  refresh();
  return { ok: true };
}

export async function removeRepairStory(id: string): Promise<RepairStoryResult> {
  const actor = await actionPermission("review:moderate");
  if (!actor) return { ok: false, error: NO_PERMISSION };
  await prisma.$transaction(async (tx) => {
    const story = await tx.repairStory.findUnique({ where: { id }, select: { device: true } });
    if (!story) return;
    await tx.repairStory.delete({ where: { id } });
    await logAudit(tx, actor, "repairStory.remove", "RepairStory", id, { device: story.device });
  });
  refresh();
  return { ok: true };
}

// ── A posted story's photos ──────────────────────────────────────────
// The first photo is the cover, so "make this the cover" moves it to the
// front. Each change is saved at once, like the rest of this page.

async function changePhotos(
  id: string,
  change: (photos: string[]) => string[] | string,
  action: string,
): Promise<RepairStoryResult> {
  const actor = await actionPermission("review:moderate");
  if (!actor) return { ok: false, error: NO_PERMISSION };
  const result = await prisma.$transaction(async (tx) => {
    const story = await tx.repairStory.findUnique({ where: { id }, select: { photos: true } });
    if (!story) return "That repair was already removed.";
    const next = change(story.photos);
    if (typeof next === "string") return next;
    await tx.repairStory.update({ where: { id }, data: { photos: next } });
    await logAudit(tx, actor, action, "RepairStory", id, { photos: next.length });
    return null;
  });
  if (result) return { ok: false, error: result };
  refresh();
  return { ok: true };
}

export async function setRepairStoryCover(id: string, url: string): Promise<RepairStoryResult> {
  return changePhotos(
    id,
    (photos) => (photos.includes(url) ? [url, ...photos.filter((p) => p !== url)] : "That photo is no longer on this repair."),
    "repairStory.cover",
  );
}

export async function removeRepairStoryPhoto(id: string, url: string): Promise<RepairStoryResult> {
  return changePhotos(
    id,
    (photos) =>
      photos.length <= 1
        ? "A repair needs at least one photo. Add another before removing this one."
        : photos.filter((p) => p !== url),
    "repairStory.removePhoto",
  );
}

export async function addRepairStoryPhotos(id: string, formData: FormData): Promise<RepairStoryResult> {
  const actor = await actionPermission("review:moderate");
  if (!actor) return { ok: false, error: NO_PERMISSION };

  const files = formData.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return { ok: false, error: "Choose a photo first." };
  if (files.some((f) => !IMAGE_TYPES.has(f.type))) return { ok: false, error: "Use PNG, JPG or WebP pictures." };

  const story = await prisma.repairStory.findUnique({ where: { id }, select: { photos: true } });
  if (!story) return { ok: false, error: "That repair was already removed." };
  const room = MAX_PHOTOS - story.photos.length;
  if (files.length > room) {
    return {
      ok: false,
      error: room > 0 ? `Only ${room} more photo${room === 1 ? "" : "s"} fit (${MAX_PHOTOS} at most).` : `This repair already has ${MAX_PHOTOS} photos.`,
    };
  }

  const uploaded = await saveUploads(files, "website", MAX_PHOTOS);
  if (uploaded.error || !uploaded.urls?.length) {
    return { ok: false, error: uploaded.error ?? "We couldn't save those photos." };
  }
  const added = uploaded.urls;
  return changePhotos(id, (photos) => [...photos, ...added].slice(0, MAX_PHOTOS), "repairStory.addPhotos");
}
