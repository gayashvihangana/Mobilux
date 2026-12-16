import "server-only";
import type { TicketStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { internationalDigits } from "@/lib/phone";
import { syncCompletedRepairs } from "@/lib/completed-repairs";

// Moving repairs that were sent without an account onto one.
//
// Two ways, with different proof:
//
//  - The customer themself, holding the repair's tracking link. The link's
//    random token is the proof it is theirs (the same proof the tracker
//    already accepts to show it), so they may save it to the account they are
//    signed in to. Never a repair that is already on someone else's account.
//
//  - The shop, which knows its customers. Staff pick the account; the phone
//    match below only *suggests* which repairs belong to whom. Phone numbers
//    are not verified, so a match is never acted on without a person deciding.

export type ClaimResult =
  | { ok: true; ticketId: string }
  | { ok: false; error: string };

/** Save the repair behind `token` to `userId`'s account. Idempotent. */
export async function claimRepairByToken(userId: string, token: string): Promise<ClaimResult> {
  const trimmed = token.trim();
  if (!trimmed) return { ok: false, error: "That tracking link isn't valid." };

  const ticket = await prisma.repairTicket.findUnique({
    where: { trackToken: trimmed },
    select: { id: true, customerId: true },
  });
  if (!ticket) return { ok: false, error: "That tracking link isn't valid." };
  if (ticket.customerId === userId) return { ok: true, ticketId: ticket.id };
  if (ticket.customerId) {
    return { ok: false, error: "This repair is already saved to another account." };
  }

  await prisma.$transaction(async (tx) => {
    // Only if still unclaimed: two accounts racing for one link can't both win.
    const { count } = await tx.repairTicket.updateMany({
      where: { id: ticket.id, customerId: null },
      data: { customerId: userId },
    });
    if (count > 0) await syncCompletedRepairs(tx, userId);
  });

  const after = await prisma.repairTicket.findUnique({
    where: { id: ticket.id },
    select: { customerId: true },
  });
  return after?.customerId === userId
    ? { ok: true, ticketId: ticket.id }
    : { ok: false, error: "This repair is already saved to another account." };
}

/** A phone number reduced to one comparable form ("0771234567" = "+94 77 123 4567"). */
export function phoneKey(phone: string | null | undefined): string | null {
  return phone ? internationalDigits(phone) : null;
}

/**
 * Repairs with no account whose phone number matches one of `phones`,
 * grouped by that number's phoneKey. For suggestions only (see above).
 */
export async function unlinkedRepairsByPhone(phones: (string | null | undefined)[]) {
  const keys = new Set(phones.map(phoneKey).filter((k): k is string => !!k));
  const byKey = new Map<string, UnlinkedRepair[]>();
  if (keys.size === 0) return byKey;

  const rows = await prisma.repairTicket.findMany({
    where: { customerId: null, customerPhone: { not: null } },
    select: {
      id: true,
      ticketNumber: true,
      brand: true,
      model: true,
      issueTitle: true,
      status: true,
      customerName: true,
      customerPhone: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
  });
  for (const row of rows) {
    const key = phoneKey(row.customerPhone);
    if (!key || !keys.has(key)) continue;
    const list = byKey.get(key) ?? [];
    list.push(row);
    byKey.set(key, list);
  }
  return byKey;
}

export type UnlinkedRepair = {
  id: string;
  ticketNumber: string;
  brand: string | null;
  model: string | null;
  issueTitle: string;
  status: TicketStatus;
  customerName: string | null;
  customerPhone: string | null;
  createdAt: Date;
};
