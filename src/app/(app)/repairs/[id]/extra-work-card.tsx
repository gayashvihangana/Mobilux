"use client";

import { useActionState, useEffect, useRef } from "react";
import { toast } from "sonner";
import { CheckCircle2, Loader2, SearchCheck } from "lucide-react";
import type { TicketStatus } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { respondExtraWork } from "@/lib/actions/extra-work";
import type { TicketFormState } from "@/lib/actions/tickets";
import { partNames, type ExtraWorkView } from "@/lib/extra-work";
import { formatLKR } from "@/lib/utils";

// The customer's side of "we found another problem": what we found, how
// we'd fix it and the extra price. They approve or decline here; until they
// do, the repair waits. Afterwards it stays as a record of what was agreed.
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

  const details = (
    <div className="space-y-3">
      <div>
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          What we found
        </p>
        <p className="mt-1 whitespace-pre-wrap">{work.problem}</p>
      </div>
      <div>
        <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          How we&apos;d fix it
        </p>
        <p className="mt-1 whitespace-pre-wrap">{work.solution}</p>
        {work.parts.length > 0 ? (
          <p className="mt-1 text-muted-foreground">Parts: {partNames(work.parts)}</p>
        ) : null}
      </div>
      <div className="flex items-baseline justify-between gap-3 rounded-2xl bg-card px-4 py-3">
        <span className="font-semibold">Extra cost</span>
        <span className="font-display text-xl font-extrabold tabular-nums">
          {formatLKR(work.price)}
        </span>
      </div>
    </div>
  );

  if (work.status === "APPROVED") {
    return (
      <Card className="border-success/40 bg-success/5">
        <CardHeader>
          <CardTitle className="font-display flex items-center gap-2 text-lg text-success">
            <CheckCircle2 className="size-5" /> You approved the extra repair
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p className="text-muted-foreground">
            {work.solution}. {formatLKR(work.price)} is added to your bill.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (work.status === "DECLINED") {
    return (
      <Card className="bg-muted/40">
        <CardHeader>
          <CardTitle className="font-display text-lg">
            Not repaired, as you asked
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-sm text-muted-foreground">
          <p className="whitespace-pre-wrap">{work.problem}</p>
          <p>We&apos;ll only do the repair you asked for. Tell us any time if you change your mind.</p>
        </CardContent>
      </Card>
    );
  }

  if (closed) return null;

  return (
    <Card className="border-warning/50 bg-warning/5">
      <CardHeader>
        <CardTitle className="font-display flex items-center gap-2 text-lg text-warning">
          <SearchCheck className="size-5" /> We found another problem: your approval needed
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          This isn&apos;t part of the repair you asked for, so we won&apos;t fix it without your OK.
          Your repair is on hold until you answer.
        </p>
        {details}
        <form action={formAction} className="space-y-2">
          <input type="hidden" name="workId" value={work.id} />
          <Button type="submit" name="decision" value="approve" className="w-full" disabled={pending}>
            {pending ? <Loader2 className="size-4 animate-spin" /> : <CheckCircle2 className="size-4" />}
            Approve: fix it for {formatLKR(work.price)}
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
