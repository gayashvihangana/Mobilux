import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { DeviceType, TicketStatus } from "@prisma/client";
import { StatusBadge } from "@/components/status-badge";
import { DeviceArt } from "@/components/device-art";
import { devicePhotos } from "@/lib/device-photos";
import { REPAIR_STEPS, repairStepIndex } from "@/lib/status";
import { cn, formatDate } from "@/lib/utils";

// One of the customer's repairs, as a tile: the phone, what's wrong, where it
// is, and the six repair steps as a row of bars. Sits on a card section, so
// it's the secondary tone.
export async function TicketCard({
  ticket,
  href,
}: {
  ticket: {
    id: string;
    ticketNumber: string;
    deviceType: DeviceType;
    brand: string | null;
    model: string | null;
    issueTitle: string;
    status: TicketStatus;
    createdAt: Date;
  };
  href: string;
}) {
  const photo = (await devicePhotos())(ticket);
  const at = repairStepIndex(ticket.status);
  const cancelled = ticket.status === "CANCELLED";
  const deviceName = [ticket.brand, ticket.model].filter(Boolean).join(" ") || "Device";

  return (
    <Link
      href={href}
      className="group flex flex-col gap-4 rounded-3xl bg-secondary p-4 transition-colors hover:bg-accent sm:p-5"
    >
      <div className="flex items-start gap-3.5">
        <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-2xl bg-card">
          <DeviceArt device={ticket} photo={photo} className="h-11" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-bold">{deviceName}</p>
          <p className="truncate text-sm text-muted-foreground">{ticket.issueTitle}</p>
          <StatusBadge status={ticket.status} className="mt-2" />
        </div>
        <ChevronRight className="mt-1 size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
      </div>
      <div className="space-y-2">
        <div className="flex gap-1" aria-hidden>
          {REPAIR_STEPS.map((s, i) => (
            <span
              key={s}
              className={cn(
                "h-1.5 flex-1 rounded-full",
                cancelled ? "bg-destructive/25" : i <= at ? "bg-primary" : "bg-border",
              )}
            />
          ))}
        </div>
        <div className="flex items-center justify-between text-xs font-semibold text-muted-foreground">
          <span className="font-mono">{ticket.ticketNumber}</span>
          <span>{formatDate(ticket.createdAt)}</span>
        </div>
      </div>
    </Link>
  );
}
