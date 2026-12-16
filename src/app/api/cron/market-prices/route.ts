import { NextResponse } from "next/server";
import { refreshMarketPrices } from "@/lib/market-prices";

// Vercel Cron calls this every morning (vercel.json) to refresh Market prices.
//
// A real shop's project has no CRON_SECRET (see docs/INSTALL-RUNBOOK.md §5),
// so this route can't insist on one. It doesn't need to: all it can do is
// read public prices, and refreshMarketPrices() skips a run when prices were
// refreshed in the last 20 hours, so a stranger calling it can't make it do
// more than the schedule already does. Where CRON_SECRET is set, it's checked.

export const maxDuration = 300;
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const res = await refreshMarketPrices("schedule");
  return NextResponse.json(res.ok ? { ok: true, status: res.status } : { ok: false, error: res.error });
}
