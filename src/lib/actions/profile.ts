"use server";

import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { updateSession } from "@/auth";
import { actionUser } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import { saveUploads } from "@/lib/uploads";
import { DEMO_MODE } from "@/lib/config";

export type ProfileFormState = {
  error?: string;
  fieldErrors?: Record<string, string[]>;
  success?: boolean;
} | null;

const profileSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters"),
  phone: z
    .string()
    .trim()
    .regex(/^(\+94|0)?[0-9]{9}$/, "Enter a valid Sri Lankan phone number")
    .optional()
    .or(z.literal("")),
});

export async function updateProfile(
  _prev: ProfileFormState,
  formData: FormData,
): Promise<ProfileFormState> {
  const user = await actionUser();
  if (!user) return { error: "Not signed in." };

  const parsed = profileSchema.safeParse({
    name: formData.get("name"),
    phone: formData.get("phone"),
  });
  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }

  // The photo has its own editor and actions below.
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      name: parsed.data.name,
      phone: parsed.data.phone || null,
    },
    select: { name: true, avatarUrl: true },
  });

  await updateSession({
    user: { name: updated.name, image: updated.avatarUrl },
  });

  revalidatePath("/profile");
  revalidatePath("/admin/profile");
  revalidatePath("/dashboard");

  return { success: true };
}

// ── Profile photo ────────────────────────────────────────────────────
// Set from the photo editor, which crops in the browser and sends one small
// square picture; saved on its own, not with the rest of the profile.

export type AvatarResult = { ok: true; url: string | null } | { ok: false; error: string };

async function setAvatar(userId: string, avatarUrl: string | null): Promise<AvatarResult> {
  const updated = await prisma.user.update({
    where: { id: userId },
    data: { avatarUrl },
    select: { name: true, avatarUrl: true },
  });
  // The menus read the photo from the session, so refresh it there too.
  await updateSession({ user: { name: updated.name, image: updated.avatarUrl } });
  revalidatePath("/", "layout");
  return { ok: true, url: updated.avatarUrl };
}

export async function updateAvatar(formData: FormData): Promise<AvatarResult> {
  const user = await actionUser();
  if (!user) return { ok: false, error: "Not signed in." };
  const photo = formData.get("avatar");
  if (!(photo instanceof File) || photo.size === 0) return { ok: false, error: "Choose a photo first." };
  if (!["image/jpeg", "image/png", "image/webp"].includes(photo.type)) {
    return { ok: false, error: "Use a JPG, PNG or WebP picture." };
  }
  const uploaded = await saveUploads([photo], "avatars", 1);
  if (uploaded.error || !uploaded.urls?.length) {
    return { ok: false, error: uploaded.error ?? "We couldn't save that photo." };
  }
  return setAvatar(user.id, uploaded.urls[0]);
}

export async function removeAvatar(): Promise<AvatarResult> {
  const user = await actionUser();
  if (!user) return { ok: false, error: "Not signed in." };
  return setAvatar(user.id, null);
}

const passwordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password"),
    newPassword: z.string().min(8, "New password must be at least 8 characters"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "Passwords don't match",
    path: ["confirmPassword"],
  });

export async function changePassword(
  _prev: ProfileFormState,
  formData: FormData,
): Promise<ProfileFormState> {
  const user = await actionUser();
  if (!user) return { error: "Not signed in." };

  // One visitor changing the demo owner's password would lock out the
  // one-click login button for everyone after — see demo-login-buttons.tsx.
  if (DEMO_MODE) return { error: "Password changes are disabled in the demo." };

  const parsed = passwordSchema.safeParse({
    currentPassword: formData.get("currentPassword"),
    newPassword: formData.get("newPassword"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }

  const account = await prisma.user.findUnique({
    where: { id: user.id },
    select: { passwordHash: true },
  });
  if (!account) return { error: "Account not found." };

  const valid = await bcrypt.compare(
    parsed.data.currentPassword,
    account.passwordHash,
  );
  if (!valid) {
    return { fieldErrors: { currentPassword: ["Current password is incorrect"] } };
  }

  const passwordHash = await bcrypt.hash(parsed.data.newPassword, 12);
  // Changing a password is how someone reacts to a device being stolen, so it
  // has to end the sessions on that device. sessionsValidFrom invalidates
  // every token issued before now; re-issuing this one keeps the person who
  // just typed their old password correctly signed in. (If the re-issue
  // doesn't carry a fresh timestamp they simply sign in again with the new
  // password — the revocation is what matters.)
  await prisma.user.update({
    where: { id: user.id },
    data: { passwordHash, sessionsValidFrom: new Date() },
  });
  await updateSession({ user: { name: user.name } });

  return { success: true };
}
