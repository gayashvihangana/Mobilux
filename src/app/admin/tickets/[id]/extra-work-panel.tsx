"use client";

import { useActionState, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  CheckCircle2,
  Loader2,
  MessageCircle,
  Plus,
  ScanSearch,
  SearchCheck,
  Send,
  TriangleAlert,
  Undo2,
  Wrench,
  XCircle,
} from "lucide-react";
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
import {
  closeExtraWorkUnfixable,
  quoteExtraWork,
  reportExtraWork,
  respondExtraWork,
  withdrawExtraWork,
} from "@/lib/actions/extra-work";
import type { TicketFormState } from "@/lib/actions/tickets";
import {
  EXTRA_WORK_STATUSES,
  OPEN_EXTRA_WORK,
  inspectionCharged,
  partNames,
  type ExtraWorkView,
} from "@/lib/extra-work";
import { cn, formatDateTime, formatLKR } from "@/lib/utils";

// "Found another problem": a fault we didn't cause and weren't asked to fix.
// Staff either ask to inspect it first (optionally for a fee) or quote a fix
// straight away, send it on WhatsApp, and record the customer's answers. The
// repair can't move to the next step until it's settled.

function useResultToast(state: TicketFormState, message: string, onSuccess?: () => void) {
  const last = useRef<TicketFormState>(null);
  const done = useRef(onSuccess);
  done.current = onSuccess;
  useEffect(() => {
    if (state !== last.current) {
      if (state?.success) {
        toast.success(message);
        done.current?.();
      } else if (state?.error) toast.error(state.error);
    }
    last.current = state;
  }, [state, message]);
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

function PriceField({ id, hint }: { id: string; hint: string }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>Extra price to the customer (LKR)</Label>
      <Input
        id={id}
        name="price"
        type="number"
        inputMode="numeric"
        min={1}
        step="any"
        required
        placeholder="e.g. 4500"
      />
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

function FixFields({ prefix }: { prefix: string }) {
  return (
    <>
      <div className="space-y-2">
        <Label htmlFor={`${prefix}-solution`}>How you&apos;d fix it</Label>
        <Textarea
          id={`${prefix}-solution`}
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
      <PriceField
        id={`${prefix}-price`}
        hint="Parts and labour together. Added to the bill if they approve."
      />
    </>
  );
}

/**
 * The "Found another problem" form. Uncontrolled with its own button, or
 * controlled (open / onOpenChange, no button) when opened from a menu.
 */
export function AddExtraWorkDialog({
  ticketId,
  another = false,
  open: openProp,
  onOpenChange,
}: {
  ticketId: string;
  another?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [ownOpen, setOwnOpen] = useState(false);
  const controlled = openProp !== undefined;
  const open = controlled ? openProp : ownOpen;
  const setOpen = (v: boolean) => (controlled ? onOpenChange?.(v) : setOwnOpen(v));
  const [mode, setMode] = useState<"inspect" | "quote">("inspect");
  const [state, formAction, pending] = useActionState(reportExtraWork, null);
  useResultToast(state, "Sent to the customer. The repair is paused until it's settled.", () =>
    setOpen(false),
  );

  const trigger = controlled ? null : another ? (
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
        Something else is faulty that the customer didn&apos;t ask us to fix. Ask them first.
      </span>
    </Button>
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger ? <DialogTrigger asChild>{trigger}</DialogTrigger> : null}
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="ticketId" value={ticketId} />
          <input type="hidden" name="mode" value={mode} />
          <DialogHeader>
            <DialogTitle>Found another problem</DialogTitle>
            <DialogDescription>
              The customer sees what you write. Nothing is done without their OK, and the repair
              waits until it&apos;s settled.
            </DialogDescription>
          </DialogHeader>
          <FormError state={state} />
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="What to ask">
            {(
              [
                ["inspect", ScanSearch, "Ask to inspect first", "Find the cause, then send the price"],
                ["quote", Wrench, "I know the fix", "Send the fix and price now"],
              ] as const
            ).map(([value, Icon, title, hint]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={mode === value}
                onClick={() => setMode(value)}
                className={cn(
                  "rounded-2xl border p-3 text-left transition-colors",
                  mode === value
                    ? "border-primary bg-primary/[0.06] ring-1 ring-primary"
                    : "border-border hover:bg-muted/50",
                )}
              >
                <span className="flex items-center gap-1.5 text-sm font-bold">
                  <Icon className="size-4 text-primary" /> {title}
                </span>
                <span className="mt-0.5 block text-xs text-muted-foreground">{hint}</span>
              </button>
            ))}
          </div>
          <div className="space-y-2">
            <Label htmlFor="xw-problem">What you found</Label>
            <Textarea
              id="xw-problem"
              name="problem"
              rows={3}
              required
              placeholder="e.g. After charging the battery the phone turns on, but it won't charge when the charger is plugged in."
              className="resize-none"
            />
          </div>
          {mode === "inspect" ? (
            <div className="space-y-2">
              <Label htmlFor="xw-fee">
                Inspection fee (LKR) <span className="text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id="xw-fee"
                name="inspectionFee"
                type="number"
                inputMode="numeric"
                min={0}
                step="any"
                placeholder="Leave empty if checking is free"
              />
              <p className="text-xs text-muted-foreground">
                Goes on the bill once they allow the inspection, even if they don&apos;t take the fix.
              </p>
            </div>
          ) : (
            <FixFields prefix="xw" />
          )}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              {mode === "inspect" ? "Ask the customer" : "Send to customer"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// After inspecting: what we found, the fix, parts and price.
function QuoteDialog({ workId }: { workId: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(quoteExtraWork, null);
  useResultToast(state, "Fix and price sent to the customer.", () => setOpen(false));
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" className="w-full">
          <Wrench /> Send fix and price
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="workId" value={workId} />
          <DialogHeader>
            <DialogTitle>Send the fix and price</DialogTitle>
            <DialogDescription>
              The customer sees what you found, the fix, the part names and the price, and approves
              or declines.
            </DialogDescription>
          </DialogHeader>
          <FormError state={state} />
          <div className="space-y-2">
            <Label htmlFor="xq-finding">
              What the inspection found <span className="text-muted-foreground">(optional)</span>
            </Label>
            <Textarea
              id="xq-finding"
              name="finding"
              rows={2}
              placeholder="e.g. The charging port pins are corroded."
              className="resize-none"
            />
          </div>
          <FixFields prefix="xq" />
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
              Send to customer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// After inspecting: nothing can be done. The original repair carries on.
function UnfixableDialog({ workId }: { workId: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(closeExtraWorkUnfixable, null);
  useResultToast(state, "Closed. The customer was told.", () => setOpen(false));
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" className="w-full">
          <XCircle /> Can&apos;t be fixed
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="workId" value={workId} />
          <DialogHeader>
            <DialogTitle>It can&apos;t be fixed</DialogTitle>
            <DialogDescription>
              The customer is told what you found, and the repair carries on with the original job.
              It&apos;s noted on the bill.
            </DialogDescription>
          </DialogHeader>
          <FormError state={state} />
          <div className="space-y-2">
            <Label htmlFor="xu-finding">What the inspection found</Label>
            <Textarea
              id="xu-finding"
              name="finding"
              rows={3}
              required
              placeholder="e.g. The board is damaged by water; the charging circuit can't be repaired."
              className="resize-none"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : null}
              Tell the customer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// Staff record the customer's answer: walk-ins have no account, and most
// customers will simply reply on WhatsApp.
function RecordAnswer({ workId, inspect }: { workId: string; inspect: boolean }) {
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
          {inspect ? "Allowed the inspection" : "Approved"}
        </Button>
        <Button type="submit" name="decision" value="decline" variant="outline" size="sm" disabled={pending}>
          <XCircle className="size-3.5" /> {inspect ? "Said no" : "Declined"}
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
            <DialogTitle>Take this back?</DialogTitle>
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
  const fee = inspectionCharged(work) && work.inspectionFee ? work.inspectionFee : null;
  return (
    <>
      <p className="whitespace-pre-wrap">{work.problem}</p>
      {work.inspection && work.status === "INSPECT_ASKED" ? (
        <p className="text-muted-foreground">
          <span className="font-semibold text-foreground">Inspection fee:</span>{" "}
          {work.inspectionFee ? formatLKR(work.inspectionFee) : "free"}
        </p>
      ) : null}
      {fee ? (
        <p className="text-muted-foreground">
          <span className="font-semibold text-foreground">Inspection fee (on the bill):</span>{" "}
          {formatLKR(fee)}
        </p>
      ) : null}
      {work.finding ? (
        <p className="text-muted-foreground">
          <span className="font-semibold text-foreground">Found:</span> {work.finding}
        </p>
      ) : null}
      {work.solution ? (
        <p className="text-muted-foreground">
          <span className="font-semibold text-foreground">Fix:</span> {work.solution}
        </p>
      ) : null}
      {work.parts.length > 0 ? (
        <p className="text-muted-foreground">
          <span className="font-semibold text-foreground">Parts:</span> {partNames(work.parts)}
        </p>
      ) : null}
    </>
  );
}

function Box({
  tone,
  title,
  work,
  children,
}: {
  tone: "warning" | "primary" | "success" | "muted";
  title: string;
  work: ExtraWorkView;
  children?: ReactNode;
}) {
  const styles = {
    warning: ["border-warning/40 bg-warning/10", "text-warning"],
    primary: ["border-primary/40 bg-primary/[0.06]", "text-primary"],
    success: ["border-success/40 bg-success/10", "text-success"],
    muted: ["border-border bg-muted/40", ""],
  }[tone];
  return (
    <div className={cn("space-y-2 rounded-xl border p-3 text-sm", styles[0])}>
      <p className={cn("font-semibold", styles[1])}>{title}</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">{work.price !== null ? formatLKR(work.price) : "No price yet"}</p>
        <p className="text-xs text-muted-foreground">{formatDateTime(work.reportedAt)}</p>
      </div>
      <Details work={work} />
      {children}
    </div>
  );
}

function Entry({
  work,
  whatsapp,
  open,
}: {
  work: ExtraWorkView;
  /** wa.me link with the message written out; null when there's no phone. */
  whatsapp: string | null;
  /** The repair is still open (not cancelled or collected). */
  open: boolean;
}) {
  const feeCharged = inspectionCharged(work) && (work.inspectionFee ?? 0) > 0;
  const whatsappButton = whatsapp ? (
    <Button asChild variant="secondary" className="w-full">
      <a href={whatsapp} target="_blank" rel="noreferrer">
        <MessageCircle /> Send on WhatsApp
      </a>
    </Button>
  ) : (
    <p className="text-xs font-semibold text-warning">
      No phone number on this repair. Add one under Customer to send it on WhatsApp.
    </p>
  );

  switch (work.status) {
    case "INSPECT_ASKED":
      return (
        <div className="space-y-3">
          <Box
            tone="warning"
            work={work}
            title={open ? "Repair paused: waiting for the customer to allow the inspection" : "Never answered"}
          />
          {open ? (
            <>
              {whatsappButton}
              <RecordAnswer workId={work.id} inspect />
            </>
          ) : null}
          <TakeBack workId={work.id} />
        </div>
      );
    case "INSPECTING":
      return (
        <div className="space-y-3">
          <Box
            tone="primary"
            work={work}
            title={
              open
                ? "Customer allowed the inspection. Inspect it, then send the fix and price."
                : "Allowed, never inspected"
            }
          />
          {open ? (
            <div className="grid gap-2 sm:grid-cols-2">
              <QuoteDialog workId={work.id} />
              <UnfixableDialog workId={work.id} />
            </div>
          ) : null}
          {feeCharged ? null : <TakeBack workId={work.id} />}
        </div>
      );
    case "PENDING":
      return (
        <div className="space-y-3">
          <Box
            tone="warning"
            work={work}
            title={open ? "Repair paused: waiting for the customer to approve the fix" : "Never answered"}
          />
          {open ? (
            <>
              {whatsappButton}
              <RecordAnswer workId={work.id} inspect={false} />
            </>
          ) : null}
          {feeCharged ? null : <TakeBack workId={work.id} />}
        </div>
      );
    case "APPROVED":
      return <Box tone="success" work={work} title="Approved: price and parts added to the repair" />;
    case "DECLINED":
      return (
        <Box tone="muted" work={work} title="Fix declined: finish only the original repair">
          <p className="text-xs text-muted-foreground">Printed on the bill as found and not repaired.</p>
        </Box>
      );
    case "INSPECT_DECLINED":
      return (
        <Box tone="muted" work={work} title="Inspection declined: finish only the original repair">
          <p className="text-xs text-muted-foreground">Printed on the bill as found and not repaired.</p>
        </Box>
      );
    case "UNFIXABLE":
      return (
        <Box tone="muted" work={work} title="Inspected: can't be fixed">
          <p className="text-xs text-muted-foreground">Printed on the bill as found and not repaired.</p>
        </Box>
      );
  }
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
  /** wa.me links by extra-work id, for the ones waiting on the customer. */
  whatsapp: Record<string, string | null>;
  /** A damage issue is waiting on the customer: one question at a time. */
  issuePending: boolean;
}) {
  const canAdd = EXTRA_WORK_STATUSES.includes(status);
  const repairOpen = status !== "CANCELLED" && status !== "PICKED_UP";
  const busy = items.some((w) => OPEN_EXTRA_WORK.includes(w.status));

  return (
    <div className="space-y-4">
      {items.map((work) => (
        <Entry key={work.id} work={work} whatsapp={whatsapp[work.id] ?? null} open={repairOpen} />
      ))}
      {busy ? null : !canAdd ? (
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
