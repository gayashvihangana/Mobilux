import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth-guard";
import { loadMarketView } from "@/lib/market-prices";
import { MarketView } from "./market-view";

export const metadata: Metadata = {
  title: "Market prices",
};

// Refresh (a server action on this page) reads every site for every part,
// which can take a couple of minutes.
export const maxDuration = 300;

// Part prices from supplier websites, refreshed every morning or on Refresh.
// Opening the page reads only what's saved; it never contacts the sites.
export default async function MarketPricesPage() {
  await requirePermission("repair:write");
  return <MarketView initial={await loadMarketView()} />;
}
