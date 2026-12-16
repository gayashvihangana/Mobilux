import type { Metadata } from "next";
import { Suspense } from "react";
import { Plus_Jakarta_Sans, Newsreader } from "next/font/google";
import { ThemeProvider } from "@/components/theme-provider";
import { Toaster } from "@/components/ui/sonner";
import { DemoBanner } from "@/components/demo-banner";
import { NavProgress } from "@/components/nav-progress";
import { DEMO_MODE, SITE_URL } from "@/lib/config";
import { getShopInfo } from "@/lib/settings";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
});

// Warm editorial serif used for the printed/downloaded bill.
const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin"],
  style: ["normal", "italic"],
});

// Async, not a static export, so the browser tab title and social previews
// follow the name saved under Admin → Settings. A static `metadata` object is
// evaluated once at build time, which is why renaming a shop used to change
// the bill but not the tab.
export async function generateMetadata(): Promise<Metadata> {
  const shop = await getShopInfo();
  const city = shop.address;
  // The town is the last part of the address ("…, Depanama, Pannipitiya").
  const town =
    city
      .split(",")
      .map((p) => p.trim())
      .filter((p) => p && !/^sri lanka$/i.test(p))
      .pop() ?? "";

  const title = `${shop.name} — Phone Repair & Accessories${
    town ? ` in ${town}` : ""
  }`;
  const description = `Phone repair you can watch happen — submit repairs online, track live status, pay securely in LKR, and shop hand-checked accessories${
    city ? ` in ${city}` : ""
  }.`;

  return {
    metadataBase: new URL(SITE_URL),
    title: {
      default: title,
      template: `%s | ${shop.name}`,
    },
    description,
    applicationName: shop.name,
    keywords: [
      "phone repair",
      "mobile repair",
      "screen replacement",
      "battery replacement",
      "phone accessories",
      "repair tracking",
      ...(city ? [`phone repair ${city.split(",")[0]}`] : []),
    ],
    openGraph: {
      type: "website",
      siteName: shop.name,
      title,
      description,
      url: "/",
      locale: "en_LK",
    },
    twitter: {
      card: "summary",
      title,
      description,
    },
    robots: { index: true, follow: true },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const shop = await getShopInfo();

  return (
    <html
      lang="en"
      suppressHydrationWarning
      // Every branded token in globals.css is expressed as a rotation of this
      // hue, so one inline value re-colours the whole app. Inline beats both
      // `:root` and `.dark`, which is what makes it work in either theme.
      style={{ "--brand-hue": shop.accentHue } as React.CSSProperties}
    >
      <body
        className={`${jakarta.variable} ${newsreader.variable} min-h-dvh font-sans antialiased`}
      >
        <ThemeProvider>
          <Suspense fallback={null}>
            <NavProgress />
          </Suspense>
          {DEMO_MODE ? <DemoBanner /> : null}
          {children}
          <Toaster richColors position="top-center" />
        </ThemeProvider>
      </body>
    </html>
  );
}
