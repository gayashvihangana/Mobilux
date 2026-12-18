"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Loader2, MessageCircle, Plus, SearchCheck, TriangleAlert, Undo2, XCircle } from "lucide-react";
import type { TicketStatus } from "@prisma/client";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PartsEditor } from "@/components/forms/parts-editor";
import { reportExtraWork, respondExtraWork, withdrawExtraWork } from "@/lib/actions/extra-work";
import type { TicketFormState } from "@/lib/actions/tickets";
import { EXTRA_WORK_STATUSES, partNames, type ExtraWorkView } from "@/lib/extra-work";
import { formatDateTime, formatLKR } from "@/lib/utils";

// "Found another problem": a fault we didn't cause and weren't asked to fix.
// Staff quote it here, send it on WhatsApp, and record the customer's answer.
// The repair can't move to the next step until there is one.

function useResultToast(state: TicketFormState, message: string, onSuccess?: () => void) {
  const last = useRef<TicketFormState>(null);
  useEffect(() => {
    if (state !== last.current) {
      if (state?.success) {
        toast.success(message);
        onSuccess?.();
      } else if (state?.error) toast.error(state.error);
    }
    last.current = state;
  }, [state, message, onSuccess]);
}

function FormError({ state }: { state: TicketFormState }) {
  if (!state?.error) return null;
  return (
    <div className="flex items-center gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
      <TriangleAlert className="size-4 shrink-0" />
      {state.error}
    </div>
  );
}

function AddExtraWorkDialog({ ticketId, another }: { ticketId: string; another: boolean }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(reportExtraWork, null);
  useResultToast(state, "Sent to the customer. The repair is paused until they answer.", () =>
    setOpen(false),
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {another ? (
          <Button type="button" variant="outline" size="sm" className="w-full">
            <Plus className="size-3.5" /> Found another problem
          </Button>
        ) : (
          <Button
            type="button"
            variant="outline"
            className="h-auto w-full flex-col items-start gap-0.5 py-3 text-left whitespace-normal"
          >
            <span className="flex items-center gap-1.5 text-sm font-semibold">
              <SearchCheck className="size-4 text-primary" /> Found another problem
            </span>
            <span className="text-xs font-normal text-muted-foreground">
              Something else is faulty that the customer didn&apos;t ask us to fix. Quote it and ask them first.
            </span>
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="ticketId" value={ticketId} />
          <DialogHeader>
            <DialogTitle>Found another problem</DialogTitle>
            <DialogDescription>
              The customer sees what you write, the parts names and the price. They approve or
              decline, and the repair waits until they do.
            </DialogDescription>
          </DialogHeader>
          <FormError state={state} />
          <div className="space-y-2">
            <Label htmlFor="xw-problem">What you found</Label>
            <Textarea
              id="xw-problem"
              name="problem"
              rows={3}
              required
              placeholder="e.g. After the new battery, the phone turns on but won't charge. The charging port is faulty."
              className="resize-none"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="xw-solution">How you&apos;d fix it</Label>
            <Textarea
              id="xw-solution"
              name="solution"
              rows={2}
              required
              placeholder="e.g. Replace the charging port"
              className="resize-none"
            />
          </div>
          <PartsEditor
            initial={[]}
            label="Parts needed"
            hint="The customer sees the part names. Supplier and cost stay with the shop."
            partPlaceholder="e.g. Charging port"
          />
          <div className="space-y-2">
            <Label htmlFor="xw-price">Extra price to the customer (LKR)</Label>
            <Input
              id="xw-price"
              name="price"
              type="number"
              inputMode="numeric"
              min={1}
              step="any"
              required
              placeholder="e.g. 4500"
            />
            <p className="text-xs text-muted-foreground">
              Parts and labour together. Added to the bill if they approve.
            </p>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : null}
              Send to customer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// Staff record the customer's answer: walk-ins have no account, and most
// customers will simply reply on WhatsApp.
function RecordAnswer({ workId }: { workId: string }) {
  const [state, formAction, pending] = useActionState(respondExtraWork, null);
  useResultToast(state, "Answer recorded.");
  return (
    <form action={formAction} className="space-y-2">
      <input type="hidden" name="workId" value={workId} />
      <FormError state={state} />
      <p className="text-xs text-muted-foreground">Customer answered on WhatsApp or the phone? Record it:</p>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" name="decision" value="approve" size="sm" disabled={pending}>
          {pending ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCircle2 className="size-3.5" />}
          Approved
        </Button>
        <Button
          type="submit"
          name="decision"
          value="decline"
          variant="outline"
          size="sm"
          disabled={pending}
        >
          <XCircle className="size-3.5" /> Declined
        </Button>
      </div>
    </form>
  );
}

function TakeBack({ workId }: { workId: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(withdrawExtraWork, null);
  useResultToast(state, "Taken back. The customer was told.", () => setOpen(false));
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" size="sm" className="text-muted-foreground">
          <Undo2 className="size-3.5" /> Take back
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="workId" value={workId} />
          <DialogHeader>
            <DialogTitle>Take back this extra work?</DialogTitle>
            <DialogDescription>
              It&apos;s deleted, the repair is no longer paused, and the customer is told there&apos;s
              nothing to decide.
            </DialogDescription>
          </DialogHeader>
          <FormError state={state} />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Keep it
            </Button>
            <Button type="submit" variant="destructive" disabled={pending}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : <Undo2 className="size-4" />}
              Take back
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Details({ work }: { work: ExtraWorkView }) {
  return (
    <>
      <p className="whitespace-pre-wrap">{work.problem}</p>
      <p className="text-muted-foreground">
        <span className="font-semibold text-foreground">Fix:</span> {work.solution}
      </p>
      {work.parts.length > 0 ? (
        <p className="text-muted-foreground">
          <span className="font-semibold text-foreground">Parts:</span> {partNames(work.parts)}
        </p>
      ) : null}
    </>
  );
}

function Entry({
  work,
  whatsapp,
  open,
}: {
  work: ExtraWorkView;
  /** wa.me link with the quote written out; null when there's no phone. */
  whatsapp: string | null;
  /** The repair is still open (not cancelled or collected). */
  open: boolean;
}) {
  const head = (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="font-semibold">{formatLKR(work.price)}</p>
      <p className="text-xs text-muted-foreground">{formatDateTime(work.reportedAt)}</p>
    </div>
  );

  if (work.status === "PENDING") {
    return (
      <div className="space-y-3">
        <div className="space-y-2 rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm">
          <p className="font-semibold text-warning">
            {open ? "Repair paused: waiting for the customer to approve" : "Never answered"}
          </p>
          {head}
          <Details work={work} />
        </div>
        {open ? (
          <>
            {whatsapp ? (
              <Button asChild variant="secondary" className="w-full">
                <a href={whatsapp} target="_blank" rel="noreferrer">
                  <MessageCircle /> Send on WhatsApp
                </a>
              </Button>
            ) : (
              <p className="text-xs font-semibold text-warning">
                No phone number on this repair. Add one under Customer to send it on WhatsApp.
              </p>
            )}
            <RecordAnswer workId={work.id} />
          </>
        ) : null}
        <TakeBack workId={work.id} />
      </div>
    );
  }

  if (work.status === "APPROVED") {
    return (
      <div className="space-y-2 rounded-xl border border-success/40 bg-success/10 p-3 text-sm">
        <p className="font-semibold text-success">Approved: price and parts added to the repair</p>
        {head}
        <Details work={work} />
      </div>
    );
  }

  return (
    <div className="space-y-2 rounded-xl border border-border bg-muted/40 p-3 text-sm">
      <p className="font-semibold">Declined: finish only the original repair</p>
      {head}
      <Details work={work} />
      <p className="text-xs text-muted-foreground">Printed on the bill as found and not repaired.</p>
    </div>
  );
}

export function ExtraWorkPanel({
  ticketId,
  status,
  items,
  whatsapp,
  issuePending,
}: {
  ticketId: string;
  status: TicketStatus;
  items: ExtraWorkView[];
  /** wa.me links by extra-work id, for the ones still waiting. */
  whatsapp: Record<string, string | null>;
  /** A damage issue is waiting on the customer: one question at a time. */
  issuePending: boolean;
}) {
  const canAdd = EXTRA_WORK_STATUSES.includes(status);
  const open = status !== "CANCELLED" && status !== "PICKED_UP";
  const waiting = items.some((w) => w.status === "PENDING");

  return (
    <div className="space-y-4">
      {items.map((work) => (
        <Entry key={work.id} work={work} whatsapp={whatsapp[work.id] ?? null} open={open} />
      ))}
      {waiting ? null : !canAdd ? (
        items.length === 0 ? (
          <p className="rounded-lg bg-muted/50 px-3 py-2.5 text-xs text-muted-foreground">
            Extra work can be added while the device is at the shop.
          </p>
        ) : null
      ) : issuePending ? (
        <p className="text-xs text-muted-foreground">
          Settle the issue waiting for the customer before adding extra work.
        </p>
      ) : (
        <AddExtraWorkDialog ticketId={ticketId} another={items.length > 0} />
      )}
    </div>
  );
}
