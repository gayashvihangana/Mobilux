import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth-guard";
import { getShopInfo } from "@/lib/settings";
import { DEVICE_CATALOG } from "@/lib/devices";
import { QuoteMaker } from "./quote-maker";

export const metadata: Metadata = {
  title: "Price quote",
};

// "How much for an S21 display?" Make a quote with the shop's logo, add
// discounts, and send it as a picture or a PDF.
export default async function QuotesPage() {
  await requirePermission("bill:write");
  const shop = await getShopInfo();

  // "Samsung Galaxy S21", or "Apple iPhone 13" for a model named without its brand.
  const devices = Object.entries(DEVICE_CATALOG).flatMap(([brand, models]) =>
    models.map((m) => (m.toLowerCase().startsWith(brand.toLowerCase()) ? m : `${brand} ${m}`)),
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">Price quote</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          When someone asks what a repair costs, fill this in and send them the quote as a picture or a PDF.
        </p>
      </div>
      <QuoteMaker
        shop={{
          name: shop.name,
          tagline: shop.tagline,
          phone: shop.phone,
          whatsapp: shop.whatsapp,
          address: shop.address,
          logo: shop.logoUrl || "/brand/mobilux-mark.png",
        }}
        devices={devices}
      />
    </div>
  );
}
