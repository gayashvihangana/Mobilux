"use client";

import { useActionState, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { CalendarDays, Check, Loader2, MoreHorizontal, Pencil, Trash2, TriangleAlert } from "lucide-react";
import type { StatusUpdate } from "@prisma/client";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { changeStatusDate, deleteStatusUpdate, updateStatusNote } from "@/lib/actions/tickets";
import { colomboDay, colomboToday, dayLabel } from "@/lib/step-dates";
import {
  entryDescription,
  IssueRow,
  issueEvents,
  newestFirst,
  PendingRow,
  stepLook,
  Tag,
  TimelineItem,
} from "@/components/status-timeline";
import type { IssueSummary } from "@/lib/repair-issue";
import { statusLabel, milestoneDescription } from "@/lib/status";
import type { TicketStatus } from "@prisma/client";


function NoteEditor({
  update,
  onClose,
}: {
  update: StatusUpdate;
  onClose: () => void;
}) {
  const [state, formAction, pending] = useActionState(updateStatusNote, null);

  useEffect(() => {
    if (state?.success) {
      toast.success("Note updated.");
      onClose();
    } else if (state?.error) {
      toast.error(state.error);
    }
  }, [state, onClose]);

  return (
    <form action={formAction} className="mt-2 space-y-2">
      <input type="hidden" name="updateId" value={update.id} />
      <Textarea
        name="note"
        rows={2}
        defaultValue={update.note ?? ""}
        placeholder={milestoneDescription(update.status)}
        className="resize-none text-sm"
        autoFocus
      />
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Check className="size-3.5" />
          )}
          Save
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

// Moves an entry to another day, for a step saved on the wrong one. The day
// can't go before the step before it or after the step after it.
function DateEditor({
  update,
  min,
  max,
  onClose,
}: {
  update: StatusUpdate;
  min: string | null;
  max: string;
  onClose: () => void;
}) {
  const [day, setDay] = useState(colomboDay(update.createdAt));
  const [pending, start] = useTransition();
  const current = colomboDay(update.createdAt);

  return (
    <form
      className="mt-2 space-y-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (day === current) return onClose();
        start(async () => {
          const res = await changeStatusDate({ updateId: update.id, day });
          if (res?.error) toast.error(res.error);
          else {
            toast.success(`Moved to ${dayLabel(day)}.`);
            onClose();
          }
        });
      }}
    >
      <Input
        type="date"
        aria-label="Day this step happened"
        value={day}
        min={min ?? undefined}
        max={max}
        onChange={(e) => e.target.value && setDay(e.target.value)}
        className="h-10 w-auto"
        autoFocus
      />
      <p className="text-xs text-muted-foreground">
        {min ? `Between ${dayLabel(min)} and ${dayLabel(max)}, ` : `Up to ${dayLabel(max)}, `}
        so the steps stay in order. The customer isn&apos;t sent a message.
      </p>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
          Save
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

// Deleting the newest entry rewinds the repair; deleting an older one just
// removes that row and leaves the status alone. The two outcomes are very
// different, so the dialog spells out which one is about to happen.
function DeleteConfirm({
  update,
  isNewest,
  rollbackTo,
  onClose,
}: {
  update: StatusUpdate;
  isNewest: boolean;
  rollbackTo: TicketStatus | null;
  onClose: () => void;
}) {
  const [state, formAction, pending] = useActionState(deleteStatusUpdate, null);

  useEffect(() => {
    if (state?.success) {
      toast.success(
        isNewest ? "Entry deleted — repair rolled back." : "Timeline entry deleted.",
      );
      onClose();
    } else if (state?.error) {
      toast.error(state.error);
    }
  }, [state, onClose, isNewest]);

  return (
    <Dialog open onOpenChange={(open) => (open ? null : onClose())}>
      <DialogContent>
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="updateId" value={update.id} />
          <DialogHeader>
            <DialogTitle>
              Delete the “{statusLabel(update.status)}” entry?
            </DialogTitle>
            <DialogDescription>
              {isNewest && rollbackTo
                ? `This is the latest entry, so the repair will roll back to “${statusLabel(rollbackTo)}” — the status card and the pipeline bar will follow.`
                : "This removes the entry and its note from the timeline. The steps after it stay exactly as they are, so the repair will NOT roll back to this step."}
            </DialogDescription>
          </DialogHeader>
          {!isNewest ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning/10 px-3 py-2.5 text-xs text-warning">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" />
              To move the repair back to this step, use “Go back to…” in the
              status card instead — that rewinds the timeline properly.
            </div>
          ) : null}
          <p className="text-xs text-muted-foreground">
            The note on this entry is deleted for good and can&apos;t be
            recovered.
          </p>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Keep it
            </Button>
            <Button type="submit" variant="destructive" disabled={pending}>
              {pending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Trash2 className="size-4" />
              )}
              Delete entry
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// Same rows as the customer's StatusHistory, plus a ⋯ menu on each entry so
// the shop can fix or remove what the customer sees on the timeline.
// Clearing the text reverts the entry to its default status description;
// deleting removes only the history entry, never the ticket's status.
export function EditableStatusHistory({
  updates,
  status,
  issues,
}: {
  updates: StatusUpdate[];
  status?: TicketStatus;
  issues?: IssueSummary[] | null;
}) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [datingId, setDatingId] = useState<string | null>(null);

  const closeAll = () => {
    setEditingId(null);
    setDeletingId(null);
    setDatingId(null);
  };

  // Each entry's day limits: no earlier than the one before it, no later
  // than the one after it (or today). `updates` arrives newest-first.
  const today = colomboToday();
  const limits = (id: string) => {
    const i = updates.findIndex((u) => u.id === id);
    const newer = updates[i - 1];
    const older = updates[i + 1];
    return {
      min: older ? colomboDay(older.createdAt) : null,
      max: newer ? colomboDay(newer.createdAt) : today,
    };
  };

  // Same newest-first merge as StatusHistory: real (editable) status
  // entries interleaved with the issue's own (read-only) rows.
  const rows = [
    ...updates.map((u) => ({
      key: u.id,
      at: u.createdAt,
      kind: "update" as const,
      update: u,
    })),
    ...issueEvents(issues).map((e) => ({
      key: e.key,
      at: e.at,
      kind: "issue" as const,
      variant: e.variant,
      issue: e.issue,
    })),
  ].sort(newestFirst);

  // `updates` arrives newest-first. Only the newest entry can rewind the
  // repair, and the last remaining entry can't be deleted at all — a ticket
  // with no history has nothing to derive its status from.
  const newestUpdateId = updates[0]?.id ?? null;
  const rollbackTo = updates[1]?.status ?? null;
  const canDelete = updates.length > 1;
  // The top status entry as shown (ties already put in step order).
  const topUpdateId = rows.find((r) => r.kind === "update")?.key;
  const issuePending = !!issues?.some((i) => i.status === "PENDING");

  return (
    <ol className="space-y-0">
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
        const look = stepLook(update.status);
        const isNow = update.id === topUpdateId && update.status === status;
        const editing = editingId === update.id;
        const deleting = deletingId === update.id;
        const dating = datingId === update.id;
        return (
          <TimelineItem
            key={row.key}
            icon={look.icon}
            tone={look.tone}
            current={index === 0 && !issuePending}
            title={statusLabel(update.status)}
            date={update.createdAt}
            badge={isNow && update.status !== "PICKED_UP" && update.status !== "CANCELLED" ? <Tag tone="primary">Now</Tag> : null}
            withLine={withLine}
            actions={
              editing || dating ? null : (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    aria-label={`More for the ${statusLabel(update.status)} entry`}
                    className="-mt-1 grid size-9 shrink-0 place-items-center rounded-xl text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                  >
                    <MoreHorizontal className="size-5" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="min-w-40">
                    <DropdownMenuItem
                      onSelect={() => {
                        closeAll();
                        setEditingId(update.id);
                      }}
                    >
                      <Pencil /> Edit note
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onSelect={() => {
                        closeAll();
                        setDatingId(update.id);
                      }}
                    >
                      <CalendarDays /> Change date
                    </DropdownMenuItem>
                    {canDelete ? (
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() => {
                          setEditingId(null);
                          setDeletingId(update.id);
                        }}
                      >
                        <Trash2 /> Delete entry
                      </DropdownMenuItem>
                    ) : null}
                  </DropdownMenuContent>
                </DropdownMenu>
              )
            }
          >
            {editing ? (
              <NoteEditor update={update} onClose={closeAll} />
            ) : dating ? (
              <DateEditor update={update} {...limits(update.id)} onClose={closeAll} />
            ) : (
              <>
                <p className="whitespace-pre-wrap">
                  {update.note ?? entryDescription(update.status, isNow)}
                </p>
                {update.photo ? (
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
              </>
            )}
            {deleting ? (
              <DeleteConfirm
                update={update}
                isNewest={update.id === newestUpdateId}
                rollbackTo={rollbackTo}
                onClose={closeAll}
              />
            ) : null}
          </TimelineItem>
        );
      })}
    </ol>
  );
}
