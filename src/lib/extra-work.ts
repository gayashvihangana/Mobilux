import type { ExtraWorkStatus, Prisma, TicketStatus } from "@prisma/client";
import { parseParts, type PartEntry } from "@/lib/parts";
import { formatLKR } from "@/lib/utils";

// Extra work: another fault found during the repair that the shop didn't
// cause and the customer didn't ask us to fix (the battery is replaced, the
// phone turns on, and now it won't charge). We never touch it without asking.
//
// Two ways in:
//   inspect first:  INSPECT_ASKED → INSPECTING → PENDING → APPROVED / DECLINED
//                        ↘ INSPECT_DECLINED      ↘ UNFIXABLE
//   fix known:      PENDING → APPROVED / DECLINED
//
// While it's open (asked, inspecting or quoted) the repair is paused.

// The device has to be at the shop, with the repair not yet handed back.
export const EXTRA_WORK_STATUSES: TicketStatus[] = [
  "RECEIVED",
  "DIAGNOSING",
  "AWAITING_PARTS",
  "IN_PROGRESS",
  "COMPLETED",
  "READY_FOR_PICKUP",
];

/** Not settled yet: the repair waits while any of these is open. */
export const OPEN_EXTRA_WORK: ExtraWorkStatus[] = ["INSPECT_ASKED", "INSPECTING", "PENDING"];

/** Waiting on the customer (rather than on the shop). */
export const AWAITING_CUSTOMER: ExtraWorkStatus[] = ["INSPECT_ASKED", "PENDING"];

/** The customer allowed the inspection, so any fee is owed. */
export function inspectionCharged(w: {
  inspection: boolean;
  status: ExtraWorkStatus;
}): boolean {
  return w.inspection && w.status !== "INSPECT_ASKED" && w.status !== "INSPECT_DECLINED";
}

/** An ExtraWork row as the pages use it: money as numbers, parts parsed. */
export type ExtraWorkView = {
  id: string;
  status: ExtraWorkStatus;
  problem: string;
  inspection: boolean;
  inspectionFee: number | null;
  finding: string | null;
  solution: string | null;
  parts: PartEntry[];
  price: number | null;
  reportedAt: Date;
  quotedAt: Date | null;
  resolvedAt: Date | null;
};

type Money = Prisma.Decimal | number | string | null;
const num = (v: Money) => (v === null ? null : Number(v));

export function toExtraWorkView(row: {
  id: string;
  status: ExtraWorkStatus;
  problem: string;
  inspection: boolean;
  inspectionFee: Money;
  finding: string | null;
  solution: string | null;
  parts: Prisma.JsonValue | null;
  price: Money;
  reportedAt: Date;
  quotedAt: Date | null;
  resolvedAt: Date | null;
}): ExtraWorkView {
  return {
    id: row.id,
    status: row.status,
    problem: row.problem,
    inspection: row.inspection,
    inspectionFee: num(row.inspectionFee),
    finding: row.finding,
    solution: row.solution,
    parts: parseParts(row.parts),
    price: num(row.price),
    reportedAt: row.reportedAt,
    quotedAt: row.quotedAt,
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

const feeText = (fee: number | null) =>
  fee && fee > 0 ? `Inspection fee: ${formatLKR(fee)}` : "Checking it is free of charge.";

// The WhatsApp message staff send at whichever step is waiting on the
// customer. Written to read well on a phone, ending with how to answer.
export function extraWorkWhatsApp(input: {
  work: ExtraWorkView;
  firstName: string;
  deviceName: string;
  ticketNumber: string;
  shopName: string;
  /** The repair page (account holders) or tracking link (walk-ins). */
  link: string;
}): string | null {
  const { work } = input;
  const opening = `While repairing your ${input.deviceName} (${input.ticketNumber}), we found another problem that is not part of the repair you asked for:`;
  let body: string[];
  if (work.status === "INSPECT_ASKED") {
    body = [
      opening,
      work.problem,
      "",
      "We'd like to inspect it to find the cause. After that we'll tell you what's wrong, how to fix it and the price, before doing anything.",
      feeText(work.inspectionFee),
      "",
      "Can we inspect it? Reply YES, or NO and we'll finish only the original repair. The repair is on hold until you answer.",
    ];
  } else if (work.status === "PENDING") {
    body = [
      ...(work.inspection
        ? [`We inspected the other problem on your ${input.deviceName} (${input.ticketNumber}).`]
        : [opening, work.problem]),
      ...(work.finding ? [`What we found: ${work.finding}`] : []),
      "",
      `What we suggest: ${work.solution ?? ""}`,
      ...(work.parts.length > 0 ? [`Parts: ${partNames(work.parts)}`] : []),
      `Extra cost: ${formatLKR(work.price ?? 0)}`,
      "",
      "We won't do this without your OK, and the repair is on hold until you answer. Reply YES to go ahead, or NO and we'll finish only the original repair.",
    ];
  } else {
    return null;
  }
  return [
    `Hi ${input.firstName},`,
    "",
    ...body,
    "",
    input.link,
    "",
    `Thank you, ${input.shopName}`,
  ].join("\n");
}

// The line approved work adds to an itemised bill.
export function extraWorkBillLabel(work: { solution: string | null }): string {
  const label = (work.solution ?? "Extra repair").trim();
  return label.length > 120 ? `${label.slice(0, 117)}…` : label;
}

// The line an allowed inspection adds to an itemised bill. Kept short: what
// was inspected is written on the repair page and in the messages.
export function inspectionBillLabel(_work: { problem: string }): string {
  return "Inspection fee";
}
