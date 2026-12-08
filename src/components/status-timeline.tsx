import type { TicketStatus } from "@prisma/client";
import {
  BadgeCheck,
  CalendarCheck,
  Check,
  CircleX,
  Globe,
  Handshake,
  Inbox,
  type LucideIcon,
  Package,
  Pause,
  ScanSearch,
  TriangleAlert,
  Wrench,
} from "lucide-react";
import type { ReactNode } from "react";
import type { IssueSummary } from "@/lib/repair-issue";

// Only what the timeline actually renders — deliberately not Prisma's full
// StatusUpdate. The public tracker queries a narrow column list that has no
// `note` or `photo` at all, and typing it this way means the compiler proves
// those columns never reach a signed-out page rather than trusting a flag.
export type TimelineUpdate = {
  id: string;
  status: TicketStatus;
  createdAt: Date;
  note?: string | null;
  photo?: string | null;
};
import {
  milestoneDescription,
  pickupNote,
  REPAIR_STEPS,
  repairStepIndex,
  STATUS_META,
  statusLabel,
  type MilestoneContext,
} from "@/lib/status";

const TERMINAL: TicketStatus[] = ["PICKED_UP", "CANCELLED"];
import { cn, formatDateTime } from "@/lib/utils";

// Every status a repair passes through, in order — the vertical timeline
// lists the ones still to come above the dated history.
const TIMELINE_PIPELINE: TicketStatus[] = [
  "SUBMITTED",
  "CONFIRMED",
  "RECEIVED",
  "DIAGNOSING",
  "AWAITING_PARTS",
  "IN_PROGRESS",
  "COMPLETED",
  "PICKED_UP",
];

/**
 * Newest first. Two entries saved at the same moment (common in imported or
 * demo data) fall back to the order of the steps, so "Received" sits above
 * "Waiting for device" instead of flipping at random.
 */
export function newestFirst(
  a: { at: Date; update?: { status: TicketStatus } },
  b: { at: Date; update?: { status: TicketStatus } },
) {
  const byTime = b.at.getTime() - a.at.getTime();
  if (byTime !== 0 || !a.update || !b.update) return byTime;
  return TIMELINE_PIPELINE.indexOf(b.update.status) - TIMELINE_PIPELINE.indexOf(a.update.status);
}

// ── One row of the timeline ──────────────────────────────────────────
// An icon tile in the step's colour (the same colours as the Repairs list),
// a thin line down to the next row, then the step, its date and the note.
// The step happening now gets a solid tile and a "Now" tag.

type Tone = "neutral" | "warning" | "primary" | "success" | "destructive";

const TILE: Record<Tone, string> = {
  neutral: "bg-secondary text-foreground/70",
  warning: "bg-warning-soft text-warning",
  primary: "bg-primary/10 text-primary",
  success: "bg-success/12 text-success",
  destructive: "bg-destructive/10 text-destructive",
};
const SOLID: Record<Tone, string> = {
  neutral: "bg-ink text-ink-foreground",
  warning: "bg-warning text-white",
  primary: "bg-primary text-primary-foreground",
  success: "bg-success text-white",
  destructive: "bg-destructive text-white",
};

const STEP_LOOK: Record<TicketStatus, { icon: LucideIcon; tone: Tone }> = {
  SUBMITTED: { icon: Globe, tone: "warning" },
  CONFIRMED: { icon: CalendarCheck, tone: "warning" },
  RECEIVED: { icon: Inbox, tone: "neutral" },
  DIAGNOSING: { icon: ScanSearch, tone: "neutral" },
  AWAITING_PARTS: { icon: Package, tone: "warning" },
  IN_PROGRESS: { icon: Wrench, tone: "primary" },
  COMPLETED: { icon: BadgeCheck, tone: "success" },
  READY_FOR_PICKUP: { icon: BadgeCheck, tone: "success" },
  PICKED_UP: { icon: Handshake, tone: "neutral" },
  CANCELLED: { icon: CircleX, tone: "destructive" },
};

export function stepLook(status: TicketStatus) {
  return STEP_LOOK[status];
}

export function TimelineItem({
  icon: Icon,
  tone,
  title,
  date,
  badge,
  actions,
  current = false,
  upcoming = false,
  withLine = true,
  titleClassName,
  children,
}: {
  icon: LucideIcon;
  tone: Tone;
  title: ReactNode;
  date?: Date;
  badge?: ReactNode;
  /** e.g. the shop's edit / delete menu. */
  actions?: ReactNode;
  /** The step happening now: solid tile. */
  current?: boolean;
  /** A step still to come: dashed, faint tile. */
  upcoming?: boolean;
  withLine?: boolean;
  titleClassName?: string;
  children?: ReactNode;
}) {
  return (
    <li className="relative flex gap-3.5 pb-5 last:pb-0">
      {withLine ? (
        <span aria-hidden className="absolute top-11 bottom-0 left-5 w-px -translate-x-1/2 bg-border" />
      ) : null}
      <span
        aria-hidden
        className={cn(
          "relative grid size-10 shrink-0 place-items-center rounded-xl",
          upcoming
            ? "border border-dashed border-border bg-card text-muted-foreground/60"
            : current
              ? cn(SOLID[tone], "shadow-sm")
              : TILE[tone],
        )}
      >
        <Icon className="size-[18px]" />
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p
              className={cn(
                "flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] leading-snug font-bold",
                upcoming && "font-semibold text-muted-foreground",
                titleClassName,
              )}
            >
              {title}
              {badge}
            </p>
            {date ? <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">{formatDateTime(date)}</p> : null}
          </div>
          {actions}
        </div>
        {children ? <div className="mt-1.5 space-y-1 text-sm leading-relaxed text-foreground/75">{children}</div> : null}
      </div>
    </li>
  );
}

function Tag({ tone, children }: { tone: Tone | "muted"; children: ReactNode }) {
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-xs font-bold",
        tone === "muted" ? "bg-secondary text-muted-foreground" : TILE[tone],
      )}
    >
      {children}
    </span>
  );
}

// The dated rows the issues contribute to the vertical timeline, ready to be
// merged with the real status updates by date. (A declined issue adds no
// "resolved" row of its own — the CANCELLED status update tells that part.)
type IssueEvent = {
  key: string;
  variant: "reported" | "accepted";
  at: Date;
  issue: IssueSummary;
};

function issueEvents(issues?: IssueSummary[] | null): IssueEvent[] {
  if (!issues?.length) return [];
  const events: IssueEvent[] = [];
  for (const issue of issues) {
    events.push({
      key: `issue-${issue.id}-reported`,
      variant: "reported",
      at: issue.reportedAt,
      issue,
    });
    if (issue.status === "ACCEPTED" && issue.resolvedAt) {
      events.push({
        key: `issue-${issue.id}-accepted`,
        variant: "accepted",
        at: issue.resolvedAt,
        issue,
      });
    }
  }
  return events;
}

// One issue row in the vertical timeline — amber for the report itself,
// green once the free fix was agreed.
function IssueRow({
  variant,
  at,
  issue,
  withLine,
}: {
  variant: "reported" | "accepted";
  at: Date;
  issue: IssueSummary;
  withLine: boolean;
}) {
  const reported = variant === "reported";
  return (
    <TimelineItem
      icon={reported ? TriangleAlert : Check}
      tone={reported ? "warning" : "success"}
      title={reported ? "Issue reported" : "Free fix agreed"}
      titleClassName={reported ? "text-warning" : "text-success"}
      date={at}
      withLine={withLine}
    >
      {reported ? (
        <>
          <p className="whitespace-pre-wrap">{issue.note}</p>
          <p>
            {issue.solution
              ? `Proposed fix (free of charge): ${issue.solution}`
              : "No fix was possible — a cancellation with a refund was offered."}
          </p>
        </>
      ) : (
        <p>The fix goes ahead free of charge — the repair continues.</p>
      )}
    </TimelineItem>
  );
}

// The six steps of a repair as a row of bars, with the step it is on now
// highlighted (the approved "steps" design). `status` is what is happening
// now, so the current bar IS the status; everything before it is done.
// Phones have no room for six names, so they get the current step in words.
export function StatusStepper({
  status,
  cancelledFrom,
  issuePending = false,
}: {
  status: TicketStatus;
  /** For cancelled tickets: the last real step reached before the
   * cancellation (from the timeline), so the bars still show how far the
   * repair got. */
  cancelledFrom?: TicketStatus | null;
  /** An issue is waiting on the customer's decision — the current bar turns
   * amber to show the repair is paused there. */
  issuePending?: boolean;
}) {
  const cancelled = status === "CANCELLED";
  const pickedUp = status === "PICKED_UP";
  const current = cancelled
    ? -1
    : pickedUp
      ? REPAIR_STEPS.length
      : repairStepIndex(status);
  const reached = cancelled
    ? cancelledFrom
      ? repairStepIndex(cancelledFrom)
      : -1
    : current;

  const summary = cancelled
    ? "Cancelled"
    : issuePending
      ? "Paused — waiting for the customer to decide"
      : statusLabel(status);

  return (
    <div className="space-y-3">
      {cancelled ? (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          This repair was cancelled. The crossed-out steps never happened.
        </div>
      ) : null}
      <p className="text-sm font-bold md:hidden">
        {summary}
        {current >= 0 && current < REPAIR_STEPS.length ? (
          <span className="font-medium text-muted-foreground">
            {" "}
            · step {current + 1} of {REPAIR_STEPS.length}
          </span>
        ) : null}
      </p>
      <ol className="grid grid-cols-6 gap-1.5 md:gap-2">
        {REPAIR_STEPS.map((step, index) => {
          const isCurrent = index === current;
          const done = cancelled ? index <= reached : index < current;
          return (
            <li key={step} aria-current={isCurrent ? "step" : undefined}>
              <span
                aria-hidden
                className={cn(
                  "block h-1.5 rounded-full",
                  isCurrent
                    ? issuePending
                      ? "bg-warning"
                      : "bg-primary"
                    : done
                      ? "bg-foreground"
                      : cancelled
                        ? "bg-destructive/20"
                        : "bg-border",
                )}
              />
              <span
                className={cn(
                  "mt-2 hidden text-xs leading-tight md:block",
                  isCurrent
                    ? issuePending
                      ? "font-bold text-warning"
                      : "font-bold text-primary"
                    : done
                      ? "text-foreground"
                      : "text-muted-foreground",
                  cancelled && !done && "line-through",
                )}
              >
                {statusLabel(step)}
              </span>
              <span className="sr-only md:hidden">{statusLabel(step)}</span>
              <span className="sr-only">
                {isCurrent ? " (now)" : done ? " (done)" : ""}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// Shown at the top of the timeline while a reported issue waits for the
// customer's decision: the repair is on hold until then. Nothing is shown
// otherwise — the newest dated entry already says what is happening now.
export function PendingRow({ issuePending = false }: { issuePending?: boolean }) {
  if (!issuePending) return null;
  return (
    <TimelineItem
      icon={Pause}
      tone="warning"
      current
      title="Paused — issue reported"
      titleClassName="text-warning"
      badge={<Tag tone="warning">Decision needed</Tag>}
    >
      <p>Work is on hold until the reported issue is decided.</p>
    </TimelineItem>
  );
}

/** Timeline text for an entry with no note. The newest entry of a repair
 * that is ready to collect gets the full "come and collect" message. */
export function entryDescription(
  status: TicketStatus,
  isNow: boolean,
  ctx?: MilestoneContext,
) {
  if (isNow && (status === "COMPLETED" || status === "READY_FOR_PICKUP")) {
    return pickupNote(ctx);
  }
  return milestoneDescription(status, ctx);
}

// A step that hasn't happened yet — shown faint with a hollow dot and a
// "Waiting" tag, so the customer can see the whole road ahead.
function UpcomingRow({ status }: { status: TicketStatus }) {
  return (
    <TimelineItem
      icon={STEP_LOOK[status].icon}
      tone={STEP_LOOK[status].tone}
      upcoming
      title={STATUS_META[status].label}
      badge={<Tag tone="muted">Waiting</Tag>}
    />
  );
}

// Vertical history for the customer. Top to bottom: the steps still to come
// (faint "Waiting" rows), the step happening now (blue), then every finished
// step newest-first. `status` is the ticket's current status; `ctx` lets the
// pickup note name the device and the shop's collection details.
export function StatusHistory({
  updates,
  status,
  ctx,
  issues,
  publicView = false,
}: {
  updates: TimelineUpdate[];
  status?: TicketStatus;
  ctx?: MilestoneContext;
  issues?: IssueSummary[] | null;
  /**
   * Rendering for the signed-out tracker, where the only credential is a link
   * that may have been forwarded on. Milestones and dates still show — that is
   * the whole point of the page — but the shop's free-text notes and handover
   * photos do not. Admins write those notes for themselves and they routinely
   * carry the customer's passcode, phone number or address; a photo taken at
   * collection can show the customer. The signed-in owner sees everything on
   * /repairs/[id].
   */
  publicView?: boolean;
}) {
  // Steps after the one happening now — shown furthest-away first (top).
  let upcoming: TicketStatus[] = [];
  if (status) {
    const ci = TIMELINE_PIPELINE.indexOf(
      status === "READY_FOR_PICKUP" ? "COMPLETED" : status,
    );
    if (ci !== -1) {
      // `status` is the step happening now, so the ones still to come start
      // right after it. Reversed so the finish line is at the top.
      upcoming = TIMELINE_PIPELINE.slice(ci + 1).reverse();
    }
  }

  // The dated part of the timeline: real status updates plus the issues'
  // own rows, woven together newest-first.
  const rows = [
    ...updates.map((u) => ({
      key: u.id,
      at: u.createdAt,
      kind: "update" as const,
      update: u,
    })),
    // Issue rows quote what went wrong verbatim ("we cracked the back glass
    // on this one"). The stepper still signals that a decision is pending, so
    // a signed-out visitor learns the repair needs their attention without
    // the dispute itself being readable from a forwarded link.
    ...(publicView ? [] : issueEvents(issues)).map((e) => ({
      key: e.key,
      at: e.at,
      kind: "issue" as const,
      variant: e.variant,
      issue: e.issue,
    })),
  ].sort(newestFirst);

  const issuePending = !!issues?.some((i) => i.status === "PENDING");
  // The top status entry as shown (ties already put in step order).
  const topUpdateId = rows.find((r) => r.kind === "update")?.key;

  return (
    <ol className="space-y-0">
      {upcoming.map((step) => (
        <UpcomingRow key={`upcoming-${step}`} status={step} />
      ))}
      <PendingRow issuePending={issuePending} />
      {rows.map((row, index) => {
        const withLine = index < rows.length - 1;
        if (row.kind === "issue") {
          return (
            <IssueRow
              key={row.key}
              variant={row.variant}
              at={row.at}
              issue={row.issue}
              withLine={withLine}
            />
          );
        }
        const update = row.update;
        const look = STEP_LOOK[update.status];
        const isNow = update.id === topUpdateId && update.status === status;
        return (
          <TimelineItem
            key={row.key}
            icon={look.icon}
            tone={look.tone}
            current={index === 0 && !issuePending}
            title={statusLabel(update.status)}
            date={update.createdAt}
            badge={isNow && !TERMINAL.includes(update.status) ? <Tag tone="primary">Now</Tag> : null}
            withLine={withLine}
          >
            <p className="whitespace-pre-wrap">
              {publicView
                ? entryDescription(update.status, isNow, ctx)
                : (update.note ?? entryDescription(update.status, isNow, ctx))}
            </p>
            {update.photo && !publicView ? (
              <a
                href={update.photo}
                target="_blank"
                rel="noreferrer"
                className="mt-2 block w-fit overflow-hidden rounded-xl border border-border"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={update.photo}
                  alt="Handover photo"
                  className="h-32 w-auto object-cover transition-transform hover:scale-105"
                />
              </a>
            ) : null}
          </TimelineItem>
        );
      })}
    </ol>
  );
}

// Re-exported for the admin's editable timeline, which merges the same
// issue rows between its editable status entries.
export { issueEvents, IssueRow, Tag };
