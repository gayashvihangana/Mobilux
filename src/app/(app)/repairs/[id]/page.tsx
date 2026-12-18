import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft, CheckCircle2, Receipt } from "lucide-react";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { DONE_TICKET_STATUSES } from "@/lib/completed-repairs";
import { StatusBadge } from "@/components/status-badge";
import { FeedbackPrompt } from "@/components/feedback-prompt";
import { StatusHistory, StatusStepper } from "@/components/status-timeline";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { discountForCount } from "@/lib/loyalty";
import { devicePhotos } from "@/lib/device-photos";
import { DeviceArt } from "@/components/device-art";
import { getShopInfo } from "@/lib/settings";
import { DEVICE_TYPES } from "@/lib/status";
import { formatDate } from "@/lib/utils";
import { PaymentCard } from "./payment-card";
import { RepairIssueCard } from "./issue-card";
import { ExtraWorkCard } from "./extra-work-card";
import { OPEN_EXTRA_WORK, forCustomer, toExtraWorkView } from "@/lib/extra-work";

export const metadata: Metadata = {
  title: "Repair details",
};

export default async function RepairDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string; saved?: string }>;
}) {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const [{ id }, { created, saved }] = await Promise.all([params, searchParams]);

  const ticket = await prisma.repairTicket.findUnique({
    where: { id },
    include: {
      statusUpdates: { orderBy: { createdAt: "desc" } },
      issues: { orderBy: { reportedAt: "asc" } },
      extraWork: { orderBy: { reportedAt: "desc" } },
      payments: { orderBy: { createdAt: "desc" }, take: 1 },
      customer: { select: { completedRepairs: true } },
    },
  });
  if (!ticket || ticket.customerId !== session.user.id) notFound();

  const discountRules = await prisma.discountRule.findMany({
    where: { active: true },
  });
  // An admin-built itemised bill is the final word — its own discount is
  // already baked into finalCost, so loyalty is not applied again.
  const isItemized =
    Array.isArray(ticket.billItems) && ticket.billItems.length > 0;
  const discountPercent = isItemized
    ? 0
    : ticket.discountPercent !== null
      ? Number(ticket.discountPercent)
      : discountForCount(discountRules, ticket.customer?.completedRepairs ?? 0);

  const deviceLabel =
    DEVICE_TYPES.find((d) => d.value === ticket.deviceType)?.label ?? "Device";

  const [shopInfo, photoOf] = await Promise.all([getShopInfo(), devicePhotos()]);
  const timelineCtx = {
    deviceName:
      [ticket.brand, ticket.model].filter(Boolean).join(" ") || deviceLabel,
    location: shopInfo.address,
    hours: shopInfo.hours,
    shopName: shopInfo.name,
  };

  // Newest first in the cards — the one that needs a decision sits on top.
  const issueCards = [...ticket.issues].reverse();
  const extraWork = ticket.extraWork.map((w) => forCustomer(toExtraWorkView(w)));
  const issuePending =
    ticket.issues.some((i) => i.status === "PENDING") ||
    extraWork.some((w) => OPEN_EXTRA_WORK.includes(w.status));

  // Ask for a review once the repair is done — but only the first time.
  const done = DONE_TICKET_STATUSES.includes(ticket.status);
  const alreadyReviewed = done
    ? (await prisma.testimonial.count({
        where: { userId: session.user.id, ticketId: ticket.id },
      })) > 0
    : false;

  return (
    <div className="space-y-4">
      <Link
        href="/repairs"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="size-4" /> All repairs
      </Link>

      {created ? (
        <div className="flex items-center gap-2.5 rounded-2xl bg-success/10 px-4 py-3 text-sm font-semibold text-success">
          <CheckCircle2 className="size-4 shrink-0" />
          Repair request submitted! We&apos;ll start the diagnosis shortly — you
          can follow every step right here.
        </div>
      ) : null}
      {saved ? (
        <div className="flex items-center gap-2.5 rounded-2xl bg-success/10 px-4 py-3 text-sm font-semibold text-success">
          <CheckCircle2 className="size-4 shrink-0" />
          Saved to your account. You&apos;ll find this repair under My repairs
          from now on.
        </div>
      ) : null}

      <section className="flex gap-6 rounded-[28px] bg-primary p-5 text-primary-foreground sm:p-6">
        <div className="hidden size-40 shrink-0 place-items-end justify-center overflow-hidden rounded-[22px] bg-black/15 sm:grid">
          <DeviceArt
            device={ticket}
            photo={photoOf(ticket)}
            className="-mb-8 h-44"
            body="fill-ink"
            screen="fill-primary-foreground"
          />
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5">
          <p className="text-sm font-semibold text-primary-foreground/85">
            {ticket.ticketNumber} · sent {formatDate(ticket.createdAt)}
          </p>
          <h1 className="font-display text-3xl leading-tight font-extrabold tracking-tight sm:text-4xl">
            {[ticket.brand, ticket.model].filter(Boolean).join(" ") || "Your device"}
          </h1>
          <p className="text-base text-primary-foreground/85">{ticket.issueTitle}</p>
          <div className="flex flex-wrap gap-2 pt-1">
            <StatusBadge
              status={ticket.status}
              className="border-transparent bg-primary-foreground text-foreground"
            />
          </div>
          {ticket.finalCost ? (
            <div className="mt-3 flex flex-wrap gap-2.5">
              <Button
                asChild
                size="lg"
                className="bg-black/15 text-primary-foreground hover:bg-black/25"
              >
                <Link href={`/bill/${ticket.id}`} target="_blank">
                  <Receipt /> View bill
                </Link>
              </Button>
            </div>
          ) : null}
        </div>
      </section>

      {/* Issues during repair — any decision the customer owes us first */}
      {issueCards.map((issue) => (
        <RepairIssueCard
          key={issue.id}
          ticketStatus={ticket.status}
          issue={issue}
        />
      ))}

      {/* Other problems we found — the one waiting for an answer on top */}
      {extraWork.map((work) => (
        <ExtraWorkCard key={work.id} ticketStatus={ticket.status} work={work} />
      ))}

      {/* How did we do? — only on finished repairs not yet reviewed */}
      {done && !alreadyReviewed && !issuePending ? (
        <FeedbackPrompt ticketId={ticket.id} />
      ) : null}

      {/* Pipeline stepper */}
      <section className="rounded-3xl bg-card p-4 sm:p-5">
          <StatusStepper
            status={ticket.status}
            cancelledFrom={
              ticket.statusUpdates.find((u) => u.status !== "CANCELLED")
                ?.status ?? null
            }
            issuePending={issuePending}
          />
      </section>

      <div className="grid gap-4 lg:grid-cols-5">
        {/* Timeline */}
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle className="font-display text-lg font-extrabold">Repair timeline</CardTitle>
          </CardHeader>
          <CardContent>
            <StatusHistory
              updates={ticket.statusUpdates}
              status={ticket.status}
              ctx={timelineCtx}
              issues={ticket.issues}
            />
          </CardContent>
        </Card>

        <div className="space-y-4 lg:col-span-2">
          {/* Cost & payment */}
          <PaymentCard
            ticket={ticket}
            latestPayment={ticket.payments[0] ?? null}
            discountPercent={discountPercent}
          />

          {/* Device details */}
          <Card>
            <CardHeader>
              <CardTitle className="font-display text-lg font-extrabold">Device details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Type</span>
                <span className="font-medium">{deviceLabel}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Brand</span>
                <span className="font-medium">{ticket.brand ?? "—"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Model</span>
                <span className="font-medium">{ticket.model ?? "—"}</span>
              </div>
              <Separator />
              <div>
                <p className="text-muted-foreground">Reported issue</p>
                <p className="mt-1 leading-relaxed whitespace-pre-wrap">
                  {ticket.issueDescription ?? ticket.issueTitle}
                </p>
              </div>
              {ticket.solution ? (
                <>
                  <Separator />
                  <div>
                    <p className="text-muted-foreground">What we did</p>
                    <p className="mt-1 leading-relaxed font-medium whitespace-pre-wrap">
                      {ticket.solution}
                    </p>
                  </div>
                </>
              ) : null}
            </CardContent>
          </Card>

          {/* Photos */}
          {ticket.photos.length > 0 ? (
            <Card>
              <CardHeader>
                <CardTitle className="font-display text-lg font-extrabold">Photos</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-3">
                  {ticket.photos.map((photo) => (
                    <a
                      key={photo}
                      href={photo}
                      target="_blank"
                      rel="noreferrer"
                      className="group relative aspect-square overflow-hidden rounded-2xl bg-secondary"
                    >
                      <Image
                        src={photo}
                        alt="Device photo"
                        fill
                        sizes="(max-width: 1024px) 45vw, 220px"
                        className="object-cover transition-transform group-hover:scale-105"
                      />
                    </a>
                  ))}
                </div>
              </CardContent>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
