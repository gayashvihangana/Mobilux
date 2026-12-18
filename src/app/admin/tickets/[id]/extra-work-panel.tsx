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
  type ExtraWorkSentState,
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

function useResultToast(
  state: TicketFormState,
  message: string | null,
  onSuccess?: () => void,
) {
  const last = useRef<TicketFormState>(null);
  const done = useRef(onSuccess);
  done.current = onSuccess;
  useEffect(() => {
    if (state !== last.current) {
      if (state?.success) {
        if (message) toast.success(message);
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

function PriceField({ id }: { id: string }) {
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
        hint=""
        partPlaceholder="e.g. Charging port"
      />
      <PriceField id={`${prefix}-price`} />
    </>
  );
}

/**
 * The "Found another problem" form. Uncontrolled with its own button, or
 * controlled (open / onOpenChange, no button) when opened from a menu.
 */
// Shown in place of the form once the question has gone out: how the
// customer was told, and the WhatsApp message ready to send to their number.
function SentStep({
  state,
  onDone,
}: {
  state: NonNullable<ExtraWorkSentState>;
  onDone: () => void;
}) {
  return (
    <div className="space-y-4">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2">
          <CheckCircle2 className="size-5 text-success" /> Sent to the customer
        </DialogTitle>
      </DialogHeader>
      <ul className="space-y-1.5 text-sm">
        <li className="flex items-start gap-2">
          {state.notified ? (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" />
          ) : (
            <XCircle className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          )}
          {state.notified ? "Notification sent" : "No account, no notification"}
        </li>
        {state.emailed ? (
          <li className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" /> Email sent
          </li>
        ) : null}
      </ul>
      {state.whatsapp ? (
        <Button asChild size="lg" className="w-full bg-[#25D366] text-white hover:bg-[#1fb857]">
          <a href={state.whatsapp} target="_blank" rel="noreferrer">
            <MessageCircle /> Send on WhatsApp
          </a>
        </Button>
      ) : (
        <p className="text-sm font-semibold text-warning">No phone number</p>
      )}
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          Done
        </Button>
      </DialogFooter>
    </div>
  );
}

export function AddExtraWorkDialog({
  ticketId,
  another = false,
  hideTrigger = false,
  open: openProp,
  onOpenChange,
}: {
  ticketId: string;
  another?: boolean;
  /** Stay mounted without a button (so the "sent" step survives the refresh). */
  hideTrigger?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [ownOpen, setOwnOpen] = useState(false);
  const controlled = openProp !== undefined;
  const open = controlled ? openProp : ownOpen;
  const [mode, setMode] = useState<"inspect" | "quote">("inspect");
  const [state, formAction, pending] = useActionState(reportExtraWork, null);
  const [sent, setSent] = useState<NonNullable<ExtraWorkSentState> | null>(null);
  const setOpen = (v: boolean) => {
    if (!v) setSent(null);
    if (controlled) onOpenChange?.(v);
    else setOwnOpen(v);
  };
  useResultToast(state, null, () => setSent(state));

  const trigger = controlled || hideTrigger ? null : another ? (
    <Button type="button" variant="outline" size="sm" className="w-full">
      <Plus className="size-3.5" /> Found another problem
    </Button>
  ) : (
    <Button type="button" variant="outline" className="w-full">
      <SearchCheck className="size-4 text-primary" /> Found another problem
    </Button>
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {trigger ? <DialogTrigger asChild>{trigger}</DialogTrigger> : null}
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        {sent ? (
          <SentStep state={sent} onDone={() => setOpen(false)} />
        ) : (
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="ticketId" value={ticketId} />
          <input type="hidden" name="mode" value={mode} />
          <DialogHeader>
            <DialogTitle>Found another problem</DialogTitle>
          </DialogHeader>
          <FormError state={state} />
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="What to ask">
            {(
              [
                ["inspect", ScanSearch, "Ask to inspect first"],
                ["quote", Wrench, "I know the fix"],
              ] as const
            ).map(([value, Icon, title]) => (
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
                placeholder="Empty = free"
              />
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
        )}
      </DialogContent>
    </Dialog>
  );
}

// After inspecting: what we found, the fix, parts and price.
// Controlled by Entry, which outlives the switch from "inspecting" to
// "waiting for approval", so the sent step stays on screen.
function QuoteDialog({
  workId,
  open,
  onOpenChange,
}: {
  workId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [state, formAction, pending] = useActionState(quoteExtraWork, null);
  const [sent, setSent] = useState<NonNullable<ExtraWorkSentState> | null>(null);
  const setOpen = (v: boolean) => {
    if (!v) setSent(null);
    onOpenChange(v);
  };
  useResultToast(state, null, () => setSent(state));
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        {sent ? (
          <SentStep state={sent} onDone={() => setOpen(false)} />
        ) : (
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="workId" value={workId} />
          <DialogHeader>
            <DialogTitle>Send the fix and price</DialogTitle>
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
        )}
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
      <p className="text-xs font-semibold text-muted-foreground">Customer&apos;s answer</p>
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
  const [quoting, setQuoting] = useState(false);
  return (
    <>
      <EntryBody work={work} whatsapp={whatsapp} open={open} onQuote={() => setQuoting(true)} />
      {open ? <QuoteDialog workId={work.id} open={quoting} onOpenChange={setQuoting} /> : null}
    </>
  );
}

function EntryBody({
  work,
  whatsapp,
  open,
  onQuote,
}: {
  work: ExtraWorkView;
  whatsapp: string | null;
  open: boolean;
  onQuote: () => void;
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
      No phone number
    </p>
  );

  switch (work.status) {
    case "INSPECT_ASKED":
      return (
        <div className="space-y-3">
          <Box
            tone="warning"
            work={work}
            title={open ? "Waiting for customer: inspect?" : "Never answered"}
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
            title={open ? "Inspection allowed" : "Allowed, never inspected"}
          />
          {open ? (
            <div className="grid gap-2 sm:grid-cols-2">
              <Button type="button" className="w-full" onClick={onQuote}>
                <Wrench /> Send fix and price
              </Button>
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
            title={open ? "Waiting for customer: approve fix?" : "Never answered"}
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
      return <Box tone="success" work={work} title="Approved" />;
    case "DECLINED":
      return (
        <Box tone="muted" work={work} title="Fix declined" />
      );
    case "INSPECT_DECLINED":
      return (
        <Box tone="muted" work={work} title="Inspection declined" />
      );
    case "UNFIXABLE":
      return (
        <Box tone="muted" work={work} title="Can't be fixed" />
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
      {!busy && canAdd && issuePending ? (
        <p className="text-xs text-muted-foreground">Settle the issue first.</p>
      ) : null}
      {/* Mounted while busy too, without its button: right after sending, its
          "sent" step (with the WhatsApp message) is still on screen. */}
      {canAdd && !issuePending ? (
        <AddExtraWorkDialog
          ticketId={ticketId}
          another={items.length > 0}
          hideTrigger={busy}
        />
      ) : null}
    </div>
  );
}
