"use client";

import { useState } from "react";
import { SearchCheck, TriangleAlert, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { AddExtraWorkDialog } from "./extra-work-panel";
import { ReportIssueDialog } from "./ticket-admin-forms";

// "Problem": beside the main step button, so a problem found at the bench is
// one tap away. Either another fault we didn't cause (ask the customer before
// touching it), or our own mistake (the damage-issue flow).

function Choice({
  icon: Icon,
  tone,
  title,
  hint,
}: {
  icon: LucideIcon;
  tone: "primary" | "warning";
  title: string;
  hint: string;
}) {
  return (
    <>
      <span
        className={cn(
          "grid size-9 shrink-0 place-items-center rounded-xl",
          tone === "primary" ? "bg-primary/10 text-primary" : "bg-warning-soft text-warning",
        )}
      >
        <Icon className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block leading-tight font-bold">{title}</span>
        <span className="mt-0.5 block text-xs font-normal whitespace-normal text-muted-foreground">
          {hint}
        </span>
      </span>
    </>
  );
}

export function ProblemMenu({
  ticketId,
  extraWorkBlocked,
  issueBlocked,
  className,
}: {
  ticketId: string;
  /** Why "Found another problem" can't be used now; null when it can. */
  extraWorkBlocked: string | null;
  /** Why "Report an issue" can't be used now; null when it can. */
  issueBlocked: string | null;
  className?: string;
}) {
  const [dialog, setDialog] = useState<null | "extra" | "issue">(null);
  const close = (open: boolean) => {
    if (!open) setDialog(null);
  };

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="lg" className={className}>
            <TriangleAlert /> Problem
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" sideOffset={8} className="w-[min(20rem,calc(100vw-2rem))]">
          <DropdownMenuItem
            className="min-h-14 gap-3 py-2"
            disabled={!!extraWorkBlocked}
            onSelect={() => setDialog("extra")}
          >
            <Choice
              icon={SearchCheck}
              tone="primary"
              title="Found another problem"
              hint={extraWorkBlocked ?? "Not our doing, not part of the job. Ask the customer first."}
            />
          </DropdownMenuItem>
          <DropdownMenuItem
            className="min-h-14 gap-3 py-2"
            disabled={!!issueBlocked}
            onSelect={() => setDialog("issue")}
          >
            <Choice
              icon={TriangleAlert}
              tone="warning"
              title="Report an issue (our mistake)"
              hint={issueBlocked ?? "The device was harmed or damaged at the shop."}
            />
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <AddExtraWorkDialog ticketId={ticketId} open={dialog === "extra"} onOpenChange={close} />
      <ReportIssueDialog ticketId={ticketId} open={dialog === "issue"} onOpenChange={close} />
    </>
  );
}
