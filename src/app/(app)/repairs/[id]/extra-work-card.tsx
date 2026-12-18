"use client";

import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { toast } from "sonner";
import { CheckCircle2, Loader2, ScanSearch, SearchCheck } from "lucide-react";
import type { TicketStatus } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { respondExtraWork } from "@/lib/actions/extra-work";
import type { TicketFormState } from "@/lib/actions/tickets";
import { partNames, type ExtraWorkView } from "@/lib/extra-work";
import { cn, formatLKR } from "@/lib/utils";

// The customer's side of "we found another problem". Either we ask to
// inspect it first (then quote), or we quote a fix straight away; they
// answer here, and the repair waits until they do. Afterwards the card
// stays as a record of what was agreed.

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</p>
      <div className="mt-1 whitespace-pre-wrap">{children}</div>
    </div>
  );
}

function Amount({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 rounded-2xl bg-card px-4 py-3">
      <span className="font-semibold">{label}</span>
      <span className="font-display text-xl font-extrabold tabular-nums">{value}</span>
    </div>
  );
}

function Settled({
  tone,
  title,
  children,
}: {
  tone: "success" | "muted" | "primary";
  title: string;
  children: ReactNode;
}) {
  return (
    <Card
      className={cn(
        tone === "success" && "border-success/40 bg-success/5",
        tone === "primary" && "border-primary/30 bg-primary/[0.04]",
        tone === "muted" && "bg-muted/40",
      )}
    >
      <CardHeader>
        <CardTitle
          className={cn(
            "font-display flex items-center gap-2 text-lg",
            tone === "success" && "text-success",
            tone === "primary" && "text-primary",
          )}
        >
          {tone === "success" ? <CheckCircle2 className="size-5" /> : null}
          {tone === "primary" ? <ScanSearch className="size-5" /> : null}
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm text-muted-foreground">{children}</CardContent>
    </Card>
  );
}

export function ExtraWorkCard({
  ticketStatus,
  work,
}: {
  ticketStatus: TicketStatus;
  work: ExtraWorkView;
}) {
  const [state, formAction, pending] = useActionState(respondExtraWork, null);
  const last = useRef<TicketFormState>(null);
  useEffect(() => {
    if (state !== last.current && state?.error) toast.error(state.error);
    last.current = state;
  }, [state]);

  const closed = ticketStatus === "CANCELLED" || ticketStatus === "PICKED_UP";
  const fee = work.inspectionFee && work.inspectionFee > 0 ? work.inspectionFee : null;

  switch (work.status) {
    case "APPROVED":
      return (
        <Settled tone="success" title="You approved the extra repair">
          <p>
            {work.solution}. {formatLKR(work.price ?? 0)} is added to your bill.
          </p>
        </Settled>
      );
    case "DECLINED":
      return (
        <Settled tone="muted" title="Not repaired, as you asked">
          <p className="whitespace-pre-wrap">{work.problem}</p>
          <p>We&apos;ll only do the repair you asked for. Tell us any time if you change your mind.</p>
        </Settled>
      );
    case "INSPECT_DECLINED":
      return (
        <Settled tone="muted" title="Not inspected, as you asked">
          <p className="whitespace-pre-wrap">{work.problem}</p>
          <p>We&apos;ll only do the repair you asked for. Tell us any time if you change your mind.</p>
        </Settled>
      );
    case "UNFIXABLE":
      return (
        <Settled tone="muted" title="We checked the other problem: it can't be fixed">
          <p className="whitespace-pre-wrap">{work.finding}</p>
          <p>We&apos;re carrying on with the repair you asked for.</p>
        </Settled>
      );
    case "INSPECTING":
      return closed ? null : (
        <Settled tone="primary" title="We're inspecting the other problem">
          <p className="whitespace-pre-wrap">{work.problem}</p>
          <p>
            We&apos;ll tell you what&apos;s wrong, the fix and the price before doing anything.
            {fee ? ` The inspection fee of ${formatLKR(fee)} is on your bill.` : ""}
          </p>
        </Settled>
      );
  }

  if (closed) return null;
  const asking = work.status === "INSPECT_ASKED";

  return (
    <Card className="border-warning/50 bg-warning/5">
      <CardHeader>
        <CardTitle className="font-display flex items-center gap-2 text-lg text-warning">
          <SearchCheck className="size-5" />
          {asking
            ? "We found another problem: can we inspect it?"
            : work.inspection
              ? "We checked the other problem: your approval needed"
              : "We found another problem: your approval needed"}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          This isn&apos;t part of the repair you asked for, so we won&apos;t do anything without your
          OK. Your repair is on hold until you answer.
        </p>
        <div className="space-y-3">
          <Field label="What we noticed">{work.problem}</Field>
          {asking ? (
            <>
              <p>
                We&apos;d like to inspect it to find the cause. Then we&apos;ll tell you the fix and
                the price, and you decide.
              </p>
              <Amount label="Inspection fee" value={fee ? formatLKR(fee) : "Free"} />
            </>
          ) : (
            <>
              {work.finding ? <Field label="What we found">{work.finding}</Field> : null}
              <Field label="How we'd fix it">
                {work.solution}
                {work.parts.length > 0 ? (
                  <p className="mt-1 text-muted-foreground">Parts: {partNames(work.parts)}</p>
                ) : null}
              </Field>
              <Amount label="Extra cost" value={formatLKR(work.price ?? 0)} />
            </>
          )}
        </div>
        <form action={formAction} className="space-y-2">
          <input type="hidden" name="workId" value={work.id} />
          <Button type="submit" name="decision" value="approve" className="w-full" disabled={pending}>
            {pending ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
            {asking
              ? fee
                ? `Yes, inspect it for ${formatLKR(fee)}`
                : "Yes, inspect it"
              : `Approve: fix it for ${formatLKR(work.price ?? 0)}`}
          </Button>
          <Button
            type="submit"
            name="decision"
            value="decline"
            variant="ghost"
            className="w-full"
            disabled={pending}
          >
            No thanks, only the original repair
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
