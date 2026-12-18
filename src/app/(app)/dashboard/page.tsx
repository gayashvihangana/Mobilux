import { AWAITING_CUSTOMER } from "@/lib/extra-work";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, BadgePercent, Plus, Wrench } from "lucide-react";
import type { TicketStatus } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { DONE_TICKET_STATUSES } from "@/lib/completed-repairs";
import { REPAIR_STEPS, STATUS_META, repairStepIndex, statusLabel, statusRank } from "@/lib/status";
import { devicePhotos } from "@/lib/device-photos";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { DeviceArt } from "@/components/device-art";
import { TicketCard } from "@/components/ticket-card";

export const metadata: Metadata = {
  title: "Home",
};

const ACTIVE_STATUSES: TicketStatus[] = [
  "SUBMITTED",
  "CONFIRMED",
  "RECEIVED",
  "DIAGNOSING",
  "AWAITING_PARTS",
  "IN_PROGRESS",
  "COMPLETED",
  "READY_FOR_PICKUP",
];
const READY: TicketStatus[] = ["COMPLETED", "READY_FOR_PICKUP"];

const STEP_NAMES = ["In", "Checking", "Part", "Repairing", "Ready", "Collected"];

function deviceName(t: { brand: string | null; model: string | null }) {
  return [t.brand, t.model].filter(Boolean).join(" ") || "Your device";
}

function greeting(now: Date) {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Asia/Colombo" }).format(now),
  );
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export default async function DashboardPage() {
  const session = await auth();
  if (!session?.user) redirect("/login");

  const [user, tickets, discountRules, liveCompleted, photoOf] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: { name: true, completedRepairs: true },
    }),
    prisma.repairTicket.findMany({
      where: { customerId: session.user.id },
      orderBy: { createdAt: "desc" },
      include: {
        issues: { where: { status: "PENDING" }, select: { id: true } },
        extraWork: { where: { status: { in: AWAITING_CUSTOMER } }, select: { id: true } },
      },
    }),
    prisma.discountRule.findMany({
      where: { active: true },
      orderBy: { minRepairs: "asc" },
    }),
    prisma.repairTicket.count({
      where: { customerId: session.user.id, status: { in: DONE_TICKET_STATUSES } },
    }),
    devicePhotos(),
  ]);
  if (!user) redirect("/login");

  // Heal counters that drifted before syncCompletedRepairs existed —
  // the loyalty discount at payment time reads the stored counter.
  if (liveCompleted !== user.completedRepairs) {
    await prisma.user.update({
      where: { id: session.user.id },
      data: { completedRepairs: liveCompleted },
    });
  }

  const active = tickets.filter((t) => ACTIVE_STATUSES.includes(t.status));
  // A damage issue or extra work the customer hasn't answered yet.
  const needsAnswer = (t: (typeof tickets)[number]) =>
    t.issues.length > 0 || t.extraWork.length > 0;
  const readyCount = tickets.filter((t) => READY.includes(t.status)).length;

  // The repair to put first: one waiting on the customer's answer, then one
  // ready to collect, then whichever is furthest along.
  const lead =
    active.find(needsAnswer) ??
    active.find((t) => READY.includes(t.status)) ??
    [...active].sort((a, b) => statusRank(b.status) - statusRank(a.status))[0] ??
    null;
  const leadLabel = !lead
    ? null
    : needsAnswer(lead)
      ? "Needs your answer"
      : READY.includes(lead.status)
        ? "Ready to collect"
        : "Your repair right now";

  const completed = liveCompleted;
  const currentRule = [...discountRules].reverse().find((r) => completed >= r.minRepairs);
  const nextRule = discountRules.find((r) => completed < r.minRepairs);

  const now = new Date();
  const today = new Intl.DateTimeFormat("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Asia/Colombo",
  }).format(now);
  const firstName = user.name.split(" ")[0];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">{today}</p>
          <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
            {greeting(now)}, {firstName}
          </h1>
        </div>
        <Button asChild size="lg" className="hidden sm:inline-flex">
          <Link href="/repairs/new">
            <Plus /> New repair
          </Link>
        </Button>
      </div>

      {/* ── Row 1: the repair that matters now, and the reward ───── */}
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="relative flex min-h-72 flex-col justify-center gap-3 overflow-hidden rounded-[2rem] bg-ink p-6 text-ink-foreground sm:p-8 lg:col-span-2">
          {lead ? (
            <>
              <span
                className={cn(
                  "self-start rounded-full px-3 py-1.5 text-xs font-bold",
                  needsAnswer(lead) ? "bg-warning text-white" : "bg-ink-foreground text-ink",
                )}
              >
                {leadLabel}
              </span>
              <h2 className="font-display max-w-[11ch] text-3xl leading-[1.05] font-extrabold tracking-tight sm:max-w-[14ch] sm:text-5xl">
                {deviceName(lead)}
              </h2>
              <p className="max-w-[30ch] text-base text-ink-foreground/80 sm:max-w-[38ch]">
                {needsAnswer(lead)
                  ? "We found something during the repair. Open it to choose what happens next."
                  : STATUS_META[lead.status].description}
              </p>
              <StepBar status={lead.status} />
              <div className="mt-2 flex flex-wrap gap-2.5">
                <Button asChild size="lg">
                  <Link href={`/repairs/${lead.id}`}>
                    Open repair <ArrowRight />
                  </Link>
                </Button>
                {active.length > 1 ? (
                  <Button
                    asChild
                    size="lg"
                    className="bg-ink-foreground/15 text-ink-foreground hover:bg-ink-foreground/25"
                  >
                    <Link href="/repairs?filter=active">All {active.length} in progress</Link>
                  </Button>
                ) : null}
              </div>
              <DeviceArt
                device={lead}
                photo={photoOf(lead)}
                body="fill-ink-foreground"
                screen="fill-primary"
                className="pointer-events-none absolute -right-6 -bottom-16 hidden h-72 rotate-[10deg] sm:block"
              />
            </>
          ) : (
            <>
              <span className="self-start rounded-full bg-ink-foreground px-3 py-1.5 text-xs font-bold text-ink">
                All quiet
              </span>
              <h2 className="font-display max-w-[13ch] text-3xl leading-[1.05] font-extrabold tracking-tight sm:text-5xl">
                Something broken?
              </h2>
              <p className="max-w-[34ch] text-base text-ink-foreground/80">
                Tell us what&apos;s wrong and get a price. You can follow every step from here.
              </p>
              <div className="mt-2">
                <Button asChild size="lg">
                  <Link href="/repairs/new">
                    <Plus /> Start a repair
                  </Link>
                </Button>
              </div>
              <DeviceArt
                device={{ deviceType: "PHONE", brand: null, model: null }}
                body="fill-ink-foreground"
                screen="fill-primary"
                className="pointer-events-none absolute -right-6 -bottom-16 hidden h-72 rotate-[10deg] sm:block"
              />
            </>
          )}
        </section>

        <div className="flex flex-col gap-4">
          <section className="flex flex-1 flex-col justify-between gap-4 rounded-[1.75rem] bg-primary p-5 text-primary-foreground">
            <div className="flex items-start justify-between gap-3">
              <span className="flex items-center gap-2 text-sm font-bold">
                <BadgePercent className="size-4" /> Loyalty reward
              </span>
              <span className="font-display text-5xl leading-[0.9] font-extrabold">
                {currentRule ? Number(currentRule.discountPercent) : 0}
                <span className="text-2xl">% off</span>
              </span>
            </div>
            {nextRule ? (
              <div className="space-y-2">
                <div className="flex gap-1.5" aria-hidden>
                  {Array.from({ length: nextRule.minRepairs }, (_, i) => (
                    <span
                      key={i}
                      className={cn(
                        "h-2 flex-1 rounded-full",
                        i < completed ? "bg-primary-foreground" : "bg-primary-foreground/25",
                      )}
                    />
                  ))}
                </div>
                <p className="text-sm font-semibold text-primary-foreground/90">
                  {nextRule.minRepairs - completed} more repair{nextRule.minRepairs - completed > 1 ? "s" : ""} to{" "}
                  {Number(nextRule.discountPercent)}% off every repair
                </p>
              </div>
            ) : (
              <p className="text-sm font-semibold text-primary-foreground/90">
                {discountRules.length > 0 ? "You've reached our top reward. Thank you!" : "Rewards are coming soon."}
              </p>
            )}
          </section>

          <div className="grid grid-cols-2 gap-4">
            <Link
              href="/repairs?filter=active"
              className="flex flex-col gap-1 rounded-[1.75rem] bg-card p-5 transition-colors hover:bg-accent"
            >
              <span className="text-sm font-semibold text-muted-foreground">In progress</span>
              <span className="font-display text-4xl leading-none font-extrabold">{active.length}</span>
            </Link>
            <Link
              href="/repairs?filter=completed"
              className={cn(
                "flex flex-col gap-1 rounded-[1.75rem] p-5 transition-opacity hover:opacity-90",
                readyCount > 0 ? "bg-success text-white dark:text-background" : "bg-card hover:bg-accent",
              )}
            >
              <span className={cn("text-sm font-semibold", readyCount > 0 ? "text-white/85 dark:text-background/80" : "text-muted-foreground")}>
                {readyCount > 0 ? "Ready to collect" : "Finished"}
              </span>
              <span className="font-display text-4xl leading-none font-extrabold">
                {readyCount > 0 ? readyCount : completed}
              </span>
            </Link>
          </div>
        </div>
      </div>

      {/* ── Row 2: the repairs themselves ─────────────────────────── */}
      <section className="rounded-[2rem] bg-card p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-display text-xl font-extrabold tracking-tight">Your repairs</h2>
          {tickets.length > 0 ? (
            <Link href="/repairs" className="inline-flex items-center gap-1 text-sm font-bold text-primary hover:underline">
              See all <ArrowRight className="size-4" />
            </Link>
          ) : null}
        </div>
        {tickets.length === 0 ? (
          <div className="grid place-items-center gap-3 rounded-3xl bg-secondary px-6 py-10 text-center">
            <span className="grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
              <Wrench className="size-5" />
            </span>
            <div>
              <h3 className="font-bold">No repairs yet</h3>
              <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
                When you send a repair, it shows up here and you can follow it live.
              </p>
            </div>
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {tickets.slice(0, 4).map((ticket) => (
              <TicketCard key={ticket.id} ticket={ticket} href={`/repairs/${ticket.id}`} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/** The six steps of a repair as a row of bars, filled up to where it is. */
function StepBar({ status }: { status: TicketStatus }) {
  const at = repairStepIndex(status);
  if (at < 0) {
    return (
      <p className="text-sm font-semibold text-ink-foreground/70">
        {statusLabel(status)} · the steps start once your phone is with us
      </p>
    );
  }
  return (
    <div className="max-w-sm space-y-1.5 sm:max-w-[22rem]" aria-label={`Step ${at + 1} of ${REPAIR_STEPS.length}: ${statusLabel(status)}`}>
      <div className="flex gap-1.5">
        {REPAIR_STEPS.map((s, i) => (
          <span
            key={s}
            className={cn("h-1.5 flex-1 rounded-full", i <= at ? "bg-ink-foreground" : "bg-ink-foreground/20")}
          />
        ))}
      </div>
      {/* A phone has no room for six names: just say where it is. */}
      <p className="text-xs font-semibold text-ink-foreground/70 sm:hidden">
        Step {at + 1} of {REPAIR_STEPS.length} · <span className="text-ink-foreground">{STEP_NAMES[at]}</span>
      </p>
      <div className="hidden text-[11px] font-semibold text-ink-foreground/60 sm:flex">
        {STEP_NAMES.map((n, i) => (
          <span key={n} className={cn("flex-1", i === at && "text-ink-foreground")}>
            {n}
          </span>
        ))}
      </div>
    </div>
  );
}
