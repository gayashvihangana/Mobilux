"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  Ban,
  Ellipsis,
  Link2,
  ListChecks,
  Pencil,
  Trash2,
  Undo2,
  type LucideIcon,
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
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { NextStepButton } from "@/components/admin/next-step-button";
import { undoTicketMove } from "@/lib/actions/tickets";
import { NEXT_STEP_ACTION, statusLabel } from "@/lib/status";
import { cn } from "@/lib/utils";
import {
  CancelRepairDialog,
  DeleteTicketDialog,
  MarkReceivedDialog,
  StatusUpdateForm,
} from "./ticket-admin-forms";

const TERMINAL: TicketStatus[] = ["PICKED_UP", "CANCELLED"];

// The repair's one main action. Most steps are the same one-tap button as
// the Board; receiving a device asks what came in with it, and an online
// request is accepted in its own card further down.
export function MainAction({
  ticketId,
  status,
  deviceName,
  estimatedCost,
  tone,
  className,
  paused = false,
}: {
  ticketId: string;
  status: TicketStatus;
  deviceName: string;
  estimatedCost: number | null;
  tone: "onPrimary" | "primary";
  className?: string;
  /** Extra work is waiting for the customer's answer: no next step yet. */
  paused?: boolean;
}) {
  const label = NEXT_STEP_ACTION[status];
  if (!label || TERMINAL.includes(status)) return null;
  const toneClass =
    tone === "onPrimary"
      ? "bg-primary-foreground text-primary hover:bg-primary-foreground/90"
      : undefined;

  if (paused) {
    return (
      <Button asChild size="lg" className={cn(toneClass, className)}>
        <a href="#extra-work">Paused: waiting for customer</a>
      </Button>
    );
  }

  if (status === "SUBMITTED") {
    return (
      <Button asChild size="lg" className={cn(toneClass, className)}>
        <a href="#accept">{label}</a>
      </Button>
    );
  }
  if (status === "CONFIRMED") {
    return (
      <MarkReceivedDialog
        ticketId={ticketId}
        trigger={
          <Button type="button" size="lg" className={cn(toneClass, className)}>
            {label}
          </Button>
        }
      />
    );
  }
  return (
    <NextStepButton
      ticketId={ticketId}
      status={status}
      deviceName={deviceName}
      estimatedCost={estimatedCost}
      tone={tone}
      size="lg"
      className={className}
    />
  );
}

// "⋯": everything that is not the main action, kept out of the way so the
// screen has one obvious button. Each choice has an icon tile and a line
// saying what it does; the two that can't be taken back sit apart in red.

type Tone = "neutral" | "primary" | "warning" | "destructive";
const TILE: Record<Tone, string> = {
  neutral: "bg-secondary text-foreground/70",
  primary: "bg-primary/10 text-primary",
  warning: "bg-warning-soft text-warning",
  destructive: "bg-destructive/10 text-destructive",
};

function MenuChoice({
  icon: Icon,
  tone,
  title,
  hint,
  danger = false,
}: {
  icon: LucideIcon;
  tone: Tone;
  title: string;
  hint: string;
  danger?: boolean;
}) {
  return (
    <>
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", TILE[tone])}>
        <Icon className={cn("size-[18px]", tone === "destructive" ? "text-destructive" : "text-current")} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block font-bold leading-tight", danger && "text-destructive")}>{title}</span>
        <span className="mt-0.5 block truncate text-xs font-normal text-muted-foreground">{hint}</span>
      </span>
    </>
  );
}

const CHOICE = "min-h-14 gap-3 py-2";

export function RepairMenu({
  ticketId,
  ticketNumber,
  status,
  previous,
  deviceName,
  trackLink,
  canDelete,
  className,
}: {
  ticketId: string;
  ticketNumber: string;
  status: TicketStatus;
  /** The step the repair was at before this one, from its timeline. */
  previous: TicketStatus | null;
  deviceName: string;
  /** The customer's tracking link, to copy. */
  trackLink: string;
  /** Managers only: deleting a repair. */
  canDelete: boolean;
  className?: string;
}) {
  const [dialog, setDialog] = useState<
    null | "status" | "back" | "cancel" | "delete"
  >(null);
  const [pending, startTransition] = useTransition();
  const prev = status === "CANCELLED" ? null : previous;
  const open = !TERMINAL.includes(status);
  const close = (open: boolean) => {
    if (!open) setDialog(null);
  };

  const goBack = () =>
    startTransition(async () => {
      if (!prev) return;
      const result = await undoTicketMove({ ticketId, to: prev });
      if (result.ok) {
        toast.success(`${deviceName}: back to ${statusLabel(prev)}`);
        setDialog(null);
      } else {
        toast.error(result.error);
      }
    });

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(trackLink);
      toast.success("Tracking link copied. Paste it to the customer.");
    } catch {
      toast.error("Couldn't copy. Use the tracking link card further down.");
    }
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="icon-lg" className={className} aria-label="More actions">
            <Ellipsis />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" sideOffset={8} className="w-[min(20rem,calc(100vw-2rem))]">
          <DropdownMenuLabel className="px-2.5 pt-1.5 pb-2">
            <span className="block truncate text-sm font-extrabold">{deviceName}</span>
            <span className="block text-xs font-medium text-muted-foreground">{ticketNumber}</span>
          </DropdownMenuLabel>

          <DropdownMenuItem asChild className={CHOICE}>
            <Link href={`/admin/tickets/${ticketId}?edit=1#edit`}>
              <MenuChoice icon={Pencil} tone="primary" title="Edit details" hint="Device, problem, parts and costs" />
            </Link>
          </DropdownMenuItem>
          {open ? (
            <DropdownMenuItem className={CHOICE} onSelect={() => setDialog("status")}>
              <MenuChoice icon={ListChecks} tone="primary" title="Change step or add a note" hint="Skip ahead, or update the customer" />
            </DropdownMenuItem>
          ) : null}
          {prev ? (
            <DropdownMenuItem className={CHOICE} onSelect={() => setDialog("back")}>
              <MenuChoice icon={Undo2} tone="warning" title={`Back to ${statusLabel(prev)}`} hint="Undo the last step, no message sent" />
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem className={CHOICE} onSelect={copyLink}>
            <MenuChoice icon={Link2} tone="neutral" title="Copy tracking link" hint="The customer's page for this repair" />
          </DropdownMenuItem>

          {open || canDelete ? <DropdownMenuSeparator className="my-1.5" /> : null}
          {open ? (
            <DropdownMenuItem className={CHOICE} onSelect={() => setDialog("cancel")}>
              <MenuChoice icon={Ban} tone="destructive" title="Cancel repair" hint="Stop the work and tell the customer" danger />
            </DropdownMenuItem>
          ) : null}
          {canDelete ? (
            <DropdownMenuItem className={CHOICE} onSelect={() => setDialog("delete")}>
              <MenuChoice icon={Trash2} tone="destructive" title="Delete repair" hint="Removes it for good" danger />
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={dialog === "status"} onOpenChange={close}>
        <DialogContent className="max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Change status</DialogTitle>
            <DialogDescription>
              Move on with a note for the customer, skip a step, or go back.
            </DialogDescription>
          </DialogHeader>
          <StatusUpdateForm ticketId={ticketId} currentStatus={status} />
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "back"} onOpenChange={close}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Go back to {prev ? statusLabel(prev) : ""}?</DialogTitle>
            <DialogDescription>
              The &ldquo;{statusLabel(status)}&rdquo; step and its note are
              removed from the timeline. The customer is not sent a message.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="ghost" onClick={() => setDialog(null)}>
              Keep it
            </Button>
            <Button type="button" onClick={goBack} disabled={pending}>
              <Undo2 /> Go back
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <CancelRepairDialog
        ticketId={ticketId}
        open={dialog === "cancel"}
        onOpenChange={close}
      />
      <DeleteTicketDialog
        ticketId={ticketId}
        ticketNumber={ticketNumber}
        open={dialog === "delete"}
        onOpenChange={close}
      />
    </>
  );
}
