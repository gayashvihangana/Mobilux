import type { ExtraWorkStatus, Prisma, TicketStatus } from "@prisma/client";
import { parseParts, type PartEntry } from "@/lib/parts";
import { formatLKR } from "@/lib/utils";

// Extra work: another fault found during the repair that the shop didn't
// cause and the customer didn't ask us to fix (the battery is replaced, the
// phone turns on, and now it won't charge). We never fix it without asking:
// the shop quotes a fix, its parts and a price, the repair pauses, and the
// customer approves or declines. See the ExtraWork model.

// The device has to be at the shop, with the repair not yet handed back.
export const EXTRA_WORK_STATUSES: TicketStatus[] = [
  "RECEIVED",
  "DIAGNOSING",
  "AWAITING_PARTS",
  "IN_PROGRESS",
  "COMPLETED",
  "READY_FOR_PICKUP",
];

/** An ExtraWork row as the pages use it: price as a number, parts parsed. */
export type ExtraWorkView = {
  id: string;
  status: ExtraWorkStatus;
  problem: string;
  solution: string;
  parts: PartEntry[];
  price: number;
  reportedAt: Date;
  resolvedAt: Date | null;
};

export function toExtraWorkView(row: {
  id: string;
  status: ExtraWorkStatus;
  problem: string;
  solution: string;
  parts: Prisma.JsonValue | null;
  price: Prisma.Decimal | number | string;
  reportedAt: Date;
  resolvedAt: Date | null;
}): ExtraWorkView {
  return {
    id: row.id,
    status: row.status,
    problem: row.problem,
    solution: row.solution,
    parts: parseParts(row.parts),
    price: Number(row.price),
    reportedAt: row.reportedAt,
    resolvedAt: row.resolvedAt,
  };
}

/** What the customer may see of an ExtraWorkView: no suppliers or part costs. */
export function forCustomer(work: ExtraWorkView): ExtraWorkView {
  return { ...work, parts: work.parts.map((p) => ({ part: p.part })) };
}

/** Part names only, for the customer: "Charging port, Flex cable". */
export function partNames(parts: PartEntry[]): string {
  return parts.map((p) => p.part).join(", ");
}

// The WhatsApp message staff send with the quote. Written to read well on a
// phone: what we found, what we'd do, the price, and how to answer.
export function extraWorkWhatsApp(input: {
  firstName: string;
  deviceName: string;
  ticketNumber: string;
  problem: string;
  solution: string;
  parts: PartEntry[];
  price: number;
  shopName: string;
  /** The repair page (account holders) or tracking link (walk-ins). */
  link: string;
}): string {
  const lines = [
    `Hi ${input.firstName},`,
    "",
    `While repairing your ${input.deviceName} (${input.ticketNumber}), we found another problem that is not part of the repair you asked for:`,
    input.problem,
    "",
    `What we suggest: ${input.solution}`,
    ...(input.parts.length > 0 ? [`Parts: ${partNames(input.parts)}`] : []),
    `Extra cost: ${formatLKR(input.price)}`,
    "",
    "We won't do this without your OK, and the repair is on hold until you answer. Reply YES to go ahead, or NO and we'll finish only the original repair.",
    "",
    input.link,
    "",
    `Thank you, ${input.shopName}`,
  ];
  return lines.join("\n");
}

// The line the approved work adds to an itemised bill.
export function extraWorkBillLabel(work: { solution: string }): string {
  const label = work.solution.trim();
  return label.length > 120 ? `${label.slice(0, 117)}…` : label;
}
