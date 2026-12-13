import type { Metadata } from "next";
import Link from "next/link";
import { Check, MessageCircle, SearchX } from "lucide-react";
import { getShopInfo, shopWhatsappLink } from "@/lib/settings";
import { findByToken } from "@/lib/track";
import { invoicePath } from "@/lib/bill";
import { prisma } from "@/lib/prisma";
import { limitByIp } from "@/lib/rate-limit";
import { TrackResult } from "@/components/track-result";
import { Button } from "@/components/ui/button";

// A tracking link is a credential. Keep it out of search results and out of
// the Referer header of anything the page links to.
export const metadata: Metadata = {
  title: "Your repair",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function TrackByTokenPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ sent?: string }>;
}) {
  const [{ token }, { sent }] = await Promise.all([params, searchParams]);

  // The token is unguessable, so this is not really brute-forceable — the
  // limit is here so a flood of bad links can't be used to hammer the
  // database for free.
  const throttle = await limitByIp("track");
  const [ticket, shop] = await Promise.all([
    throttle.ok ? findByToken(token) : null,
    getShopInfo(),
  ]);

  const helpHref = shopWhatsappLink(
    shop,
    `Hi ${shop.name}! My repair tracking link isn't working.`,
  );

  if (!ticket) {
    return (
      <div className="mx-auto max-w-3xl px-4 pt-32 pb-20">
        <div className="mx-auto max-w-md rounded-2xl border border-dashed border-border bg-card/50 p-10 text-center">
          <span className="mx-auto grid size-12 place-items-center rounded-2xl border border-warning/25 bg-warning/10">
            <SearchX className="size-5 text-warning" />
          </span>
          <h1 className="mt-4 font-semibold">This tracking link doesn&apos;t work</h1>
          <p className="mx-auto mt-1 text-sm text-muted-foreground">
            It may have been mistyped or cut short when it was copied. Message
            us with your ticket number and we&apos;ll send you a fresh link.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {helpHref ? (
              <Button asChild variant="outline" size="sm">
                <a
                  href={helpHref}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MessageCircle className="size-4" /> Chat on WhatsApp
                </a>
              </Button>
            ) : null}
            <Button asChild size="sm" variant="ghost">
              <Link href="/track">Look up by ticket number</Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 pt-32 pb-20">
      <div className="text-center">
        <p className="text-sm font-semibold tracking-widest text-primary uppercase">
          Repair tracker
        </p>
        <h1 className="font-display mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
          Where is my device?
        </h1>
      </div>
      {/* Just sent from the home page's "What happened to your phone?" steps. */}
      {sent ? (
        <div id="sent" className="mt-8 flex scroll-mt-32 items-start gap-4 rounded-2xl bg-success/10 p-5 text-left">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-success text-white">
            <Check className="size-5" strokeWidth={3} />
          </span>
          <div>
            <p className="font-extrabold">Got it! We&apos;ll call you soon with a price.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Keep this page: bookmark it or add it to your home screen to
              follow your repair.
            </p>
          </div>
        </div>
      ) : null}
      <TrackResult ticket={ticket} />
      <BillLink token={token} />
    </div>
  );
}

// Once the repair has a price, the tracker links to the customer's bill.
async function BillLink({ token }: { token: string }) {
  const priced = await prisma.repairTicket.findUnique({
    where: { trackToken: token.trim() },
    select: { finalCost: true, estimatedCost: true },
  });
  if (!priced || (priced.finalCost === null && priced.estimatedCost === null)) return null;
  return (
    <div className="mt-6 flex flex-col items-center justify-between gap-3 rounded-2xl bg-card p-5 sm:flex-row">
      <p className="font-semibold">See your bill and how to pay.</p>
      <Button asChild>
        <Link href={invoicePath(token.trim())}>View your bill</Link>
      </Button>
    </div>
  );
}
