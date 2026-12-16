import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, BookmarkCheck, BookmarkPlus, Check, MessageCircle, SearchX } from "lucide-react";
import { getShopInfo, shopWhatsappLink } from "@/lib/settings";
import { findByToken } from "@/lib/track";
import { invoicePath } from "@/lib/bill";
import { prisma } from "@/lib/prisma";
import { limitByIp } from "@/lib/rate-limit";
import { currentUser } from "@/lib/auth-guard";
import { isShopStaff } from "@/lib/permissions";
import { TrackResult } from "@/components/track-result";
import { KeepRepairLink } from "@/components/keep-repair-link";
import { SaveRepairButton } from "@/components/save-repair-button";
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
  const [ticket, shop, viewer, owner] = await Promise.all([
    throttle.ok ? findByToken(token) : null,
    getShopInfo(),
    currentUser(),
    throttle.ok
      ? prisma.repairTicket.findUnique({
          where: { trackToken: token.trim() },
          select: { id: true, customerId: true },
        })
      : null,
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
          <div className="min-w-0">
            <p className="font-extrabold">Got it! We&apos;ll call you soon with a price.</p>
            <p className="mt-3 text-sm text-muted-foreground">Your repair number</p>
            <p className="font-mono text-3xl font-extrabold tracking-tight">{ticket.ticketNumber}</p>
            <p className="mt-2 text-sm text-muted-foreground">
              Keep this link to follow your repair: copy it, or send it to
              yourself on WhatsApp. Lost it? Use Track repair with this number
              and the last 4 digits of your phone.
            </p>
            <KeepRepairLink path={`/track/${encodeURIComponent(token.trim())}`} ticketNumber={ticket.ticketNumber} />
          </div>
        </div>
      ) : null}
      <SaveToAccount
        token={token.trim()}
        ticketNumber={ticket.ticketNumber}
        repairId={owner?.id ?? null}
        ownerId={owner?.customerId ?? null}
        viewer={viewer}
      />
      <TrackResult
        ticket={ticket}
        hideSignIn={!viewer || (!isShopStaff(viewer) && (!owner?.customerId || owner.customerId === viewer.id))}
        signInHref={
          viewer && owner?.customerId === viewer.id
            ? `/repairs/${owner.id}`
            : `/login?save=${encodeURIComponent(token.trim())}`
        }
      />
      <BillLink token={token} />
    </div>
  );
}

// Saving the repair to an account, so it can be found again without the link:
// an invitation to sign in or sign up when signed out, one button when signed
// in to a customer account, and a way through once it's saved. Nothing for the
// shop's own accounts, or when it already belongs to somebody else.
function SaveToAccount({
  token,
  ticketNumber,
  repairId,
  ownerId,
  viewer,
}: {
  token: string;
  ticketNumber: string;
  repairId: string | null;
  ownerId: string | null;
  viewer: Awaited<ReturnType<typeof currentUser>>;
}) {
  if (viewer && isShopStaff(viewer)) return null;

  if (viewer && ownerId === viewer.id && repairId) {
    return (
      <div className="mt-8 flex flex-col items-start justify-between gap-3 rounded-2xl border border-success/30 bg-success/10 p-5 sm:flex-row sm:items-center">
        <p className="flex items-center gap-2.5 font-semibold">
          <BookmarkCheck className="size-5 shrink-0 text-success" />
          {ticketNumber} is saved to your account.
        </p>
        <Button asChild size="sm">
          <Link href={`/repairs/${repairId}`}>
            Open full details <ArrowRight className="size-4" />
          </Link>
        </Button>
      </div>
    );
  }
  if (ownerId) return null;

  const save = encodeURIComponent(token);
  return (
    <div className="mt-8 rounded-2xl border border-primary/25 bg-primary/[0.05] p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
          <BookmarkPlus className="size-5" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-extrabold">Save this repair to your account</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Follow it any time without this link, see our technicians&apos; notes
            and photos, and keep your bill and warranty in one place.
          </p>
          <div className="mt-4">
            {viewer ? (
              <SaveRepairButton token={token} />
            ) : (
              <div className="flex flex-wrap gap-2">
                <Button asChild size="sm">
                  <Link href={`/register?save=${save}`}>Create a free account</Link>
                </Button>
                <Button asChild size="sm" variant="outline">
                  <Link href={`/login?save=${save}`}>I have an account: sign in</Link>
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>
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
