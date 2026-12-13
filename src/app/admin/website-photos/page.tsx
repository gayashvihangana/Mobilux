import type { Metadata } from "next";
import Link from "next/link";
import { requirePermission } from "@/lib/auth-guard";
import { prisma } from "@/lib/prisma";
import { getShopInfo } from "@/lib/settings";
import { WebsitePhotosView } from "./website-photos-view";

export const metadata: Metadata = {
  title: "Website photos",
};

// Photos on the home page: phones the shop has fixed, and customers'
// feedback. They show where a customer decides whether to send a request.
export default async function WebsitePhotosPage() {
  await requirePermission("review:moderate");
  const [photos, shop] = await Promise.all([
    prisma.shopPhoto.findMany({
      orderBy: { createdAt: "desc" },
      select: { id: true, kind: true, url: true, caption: true },
    }),
    getShopInfo(),
  ]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">Website photos</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Shown on the home page, so customers can see your work before they send a request. Newest first.
        </p>
        <p className="mt-2 text-sm">
          {shop.facebookUrl ? (
            <>
              Facebook page linked:{" "}
              <a href={shop.facebookUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-primary hover:underline">
                {shop.facebookUrl.replace(/^https:\/\/(www\.)?/, "")}
              </a>
              .{" "}
            </>
          ) : (
            "No Facebook page linked yet. "
          )}
          <Link href="/admin/settings" className="font-semibold text-primary hover:underline">
            Change it in Settings
          </Link>
        </p>
      </div>
      <WebsitePhotosView
        work={photos.filter((p) => p.kind === "WORK")}
        reviews={photos.filter((p) => p.kind === "REVIEW")}
      />
    </div>
  );
}
