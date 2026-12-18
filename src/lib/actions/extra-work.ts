"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { actionPermission, actionUser } from "@/lib/auth-guard";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { sendEmail } from "@/lib/email";
import { SITE_URL } from "@/lib/config";
import {
  parseParts,
  partsSummary,
  partsTotalCost,
  partsWithFallback,
  suppliersSummary,
  type PartEntry,
} from "@/lib/parts";
import { normaliseItems } from "@/lib/bill";
import type { BillLineItem } from "@/lib/bill";
import { EXTRA_WORK_STATUSES, extraWorkBillLabel, partNames } from "@/lib/extra-work";
import { formatLKR } from "@/lib/utils";
import type { TicketFormState } from "@/lib/actions/tickets";

// Server side of the extra-work flow (see lib/extra-work.ts): report a fault
// we found and quote it, the customer's answer, and taking a report back.

const partEntrySchema = z.object({
  part: z.string().trim().min(1).max(120),
  supplier: z.string().trim().max(120).optional().or(z.literal("")),
  cost: z.coerce.number().min(0).optional(),
});

function parsePartsJson(raw: FormDataEntryValue | null): PartEntry[] {
  if (typeof raw !== "string" || !raw) return [];
  try {
    const parsed = z.array(partEntrySchema).max(40).safeParse(JSON.parse(raw));
    if (!parsed.success) return [];
    return parsed.data.map((p) => ({
      part: p.part,
      ...(p.supplier ? { supplier: p.supplier } : {}),
      ...(p.cost !== undefined ? { cost: p.cost } : {}),
    }));
  } catch {
    return [];
  }
}

const reportSchema = z.object({
  ticketId: z.string().min(1),
  problem: z
    .string()
    .trim()
    .min(5, "Describe the problem you found (at least 5 characters).")
    .max(2000),
  solution: z
    .string()
    .trim()
    .min(3, "Say how you would fix it.")
    .max(2000),
  price: z.coerce
    .number({ invalid_type_error: "Enter the extra price." })
    .positive("Enter the extra price.")
    .max(10_000_000),
});

const deviceNameOf = (t: { brand: string | null; model: string | null }) =>
  [t.brand, t.model].filter(Boolean).join(" ") || "device";

function revalidateRepair(ticketId: string) {
  revalidatePath(`/admin/tickets/${ticketId}`);
  revalidatePath(`/admin/tickets/${ticketId}/bill`);
  revalidatePath("/admin/tickets");
  revalidatePath("/admin");
  revalidatePath(`/repairs/${ticketId}`);
  revalidatePath("/dashboard");
  revalidatePath("/track");
}

export async function reportExtraWork(
  _prev: TicketFormState,
  formData: FormData,
): Promise<TicketFormState> {
  const actor = await actionPermission("repair:issue");
  if (!actor) return { error: "Not authorized." };

  const parsed = reportSchema.safeParse({
    ticketId: formData.get("ticketId"),
    problem: formData.get("problem"),
    solution: formData.get("solution"),
    price: formData.get("price"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  }
  const { ticketId, problem, solution, price } = parsed.data;
  const parts = parsePartsJson(formData.get("partsJson"));

  const ticket = await prisma.repairTicket.findUnique({
    where: { id: ticketId },
    select: {
      id: true,
      status: true,
      ticketNumber: true,
      customerId: true,
      brand: true,
      model: true,
      customer: { select: { name: true, email: true } },
      issues: { where: { status: "PENDING" }, take: 1, select: { id: true } },
      extraWork: { where: { status: "PENDING" }, take: 1, select: { id: true } },
    },
  });
  if (!ticket) return { error: "Repair not found." };
  if (!EXTRA_WORK_STATUSES.includes(ticket.status)) {
    return { error: "Extra work can only be added while the device is at the shop." };
  }
  // One question to the customer at a time.
  if (ticket.extraWork.length > 0) {
    return { error: "The customer hasn't answered the last extra work yet." };
  }
  if (ticket.issues.length > 0) {
    return { error: "An issue is waiting for the customer's decision. Settle it first." };
  }

  const deviceName = deviceNameOf(ticket);
  const title = `We found another problem on your ${deviceName} (${ticket.ticketNumber}): your approval needed`;
  const body = `${problem} We suggest: ${solution}. Extra cost ${formatLKR(price)}. We won't do it unless you approve, and the repair is on hold until you answer.`;

  await prisma.$transaction(async (tx) => {
    const created = await tx.extraWork.create({
      data: {
        ticketId,
        problem,
        solution,
        price,
        parts: parts.length > 0 ? (parts as Prisma.InputJsonValue) : Prisma.DbNull,
      },
    });
    if (ticket.customerId) {
      await tx.notification.create({
        data: { userId: ticket.customerId, title, body, href: `/repairs/${ticketId}` },
      });
    }
    await logAudit(tx, actor, "extraWork.report", "ExtraWork", created.id, {
      ticketNumber: ticket.ticketNumber,
      price,
    });
  });

  if (ticket.customer?.email) {
    await sendEmail({
      to: ticket.customer.email,
      subject: title,
      heading: `We found another problem on your ${deviceName}.`,
      details: [
        { label: "Repair", value: ticket.ticketNumber },
        { label: "What we found", value: problem },
        { label: "What we suggest", value: solution },
        ...(parts.length > 0 ? [{ label: "Parts", value: partNames(parts) }] : []),
        { label: "Extra cost", value: formatLKR(price) },
      ],
      lines: [
        `Hi ${ticket.customer.name},`,
        `While repairing your ${deviceName}, we found a problem that isn't part of the repair you asked for: ${problem}`,
        "We won't fix it without your approval. Your repair is on hold until you tell us: approve it, or decline and we'll finish only the original repair.",
      ],
      cta: { label: "Approve or decline", url: `${SITE_URL}/repairs/${ticketId}` },
    });
  }

  revalidateRepair(ticketId);
  return { success: true };
}

const respondSchema = z.object({
  workId: z.string().min(1),
  decision: z.enum(["approve", "decline"]),
});

export async function respondExtraWork(
  _prev: TicketFormState,
  formData: FormData,
): Promise<TicketFormState> {
  const user = await actionUser();
  if (!user) return { error: "Not authorized." };

  const parsed = respondSchema.safeParse({
    workId: formData.get("workId"),
    decision: formData.get("decision"),
  });
  if (!parsed.success) return { error: "Invalid request." };
  const { workId, decision } = parsed.data;

  const work = await prisma.extraWork.findUnique({
    where: { id: workId },
    include: {
      ticket: {
        select: {
          id: true,
          status: true,
          ticketNumber: true,
          customerId: true,
          brand: true,
          model: true,
          estimatedCost: true,
          finalCost: true,
          partsCost: true,
          parts: true,
          partsUsed: true,
          partsSupplier: true,
          billItems: true,
        },
      },
    },
  });
  if (!work) return { error: "Not found." };

  const ticket = work.ticket;
  const onBehalf = can(user, "repair:issue-resolve");
  if (!onBehalf && ticket.customerId !== user.id) {
    return { error: "Not authorized." };
  }
  if (work.status !== "PENDING") {
    return { error: "This has already been answered." };
  }
  if (ticket.status === "CANCELLED" || ticket.status === "PICKED_UP") {
    return { error: "This repair is closed." };
  }

  const deviceName = deviceNameOf(ticket);
  const price = Number(work.price);
  const workParts = parseParts(work.parts);
  const admins = await prisma.user.findMany({
    where: { role: "ADMIN" },
    select: { id: true },
  });
  const who = onBehalf && ticket.customerId !== user.id ? " (recorded by staff)" : "";

  await prisma.$transaction(async (tx) => {
    await tx.extraWork.update({
      where: { id: workId },
      data: { status: decision === "approve" ? "APPROVED" : "DECLINED", resolvedAt: new Date() },
    });

    if (decision === "approve") {
      // The price joins the repair's price (and the bill, if one is made),
      // the parts join the repair's parts — so the board, reports, profit
      // and pickup balance all count the extra work without knowing of it.
      const quoted = ticket.estimatedCost !== null ? Number(ticket.estimatedCost) : 0;
      const billItems = normaliseItems(ticket.billItems as BillLineItem[] | null);
      const merged = [
        ...partsWithFallback(ticket.parts, ticket.partsUsed, ticket.partsSupplier),
        ...workParts,
      ];
      const partsCost =
        (ticket.partsCost !== null ? Number(ticket.partsCost) : 0) + partsTotalCost(workParts);
      await tx.repairTicket.update({
        where: { id: ticket.id },
        data: {
          estimatedCost: quoted + price,
          ...(ticket.finalCost !== null ? { finalCost: Number(ticket.finalCost) + price } : {}),
          ...(workParts.length > 0
            ? {
                parts: merged as Prisma.InputJsonValue,
                partsUsed: partsSummary(merged),
                partsSupplier: suppliersSummary(merged),
                partsCost: partsCost > 0 ? partsCost : null,
              }
            : {}),
          ...(billItems.length > 0
            ? {
                billItems: [
                  ...(ticket.billItems as BillLineItem[]),
                  {
                    label: extraWorkBillLabel(work),
                    amount: price,
                    qty: 1,
                    unitPrice: price,
                  },
                ] as Prisma.InputJsonValue,
              }
            : {}),
        },
      });
    }

    if (admins.length > 0) {
      await tx.notification.createMany({
        data: admins.map((a) => ({
          userId: a.id,
          title:
            decision === "approve"
              ? `${ticket.ticketNumber}: customer approved the extra work${who}. Carry on.`
              : `${ticket.ticketNumber}: customer declined the extra work${who}. Finish the original repair only.`,
          body: `${work.solution} (${formatLKR(price)})`,
          href: `/admin/tickets/${ticket.id}`,
        })),
      });
    }
    if (ticket.customerId && onBehalf && ticket.customerId !== user.id) {
      await tx.notification.create({
        data: {
          userId: ticket.customerId,
          title:
            decision === "approve"
              ? `Approved: we'll also fix the problem we found on your ${deviceName}`
              : `Noted: we'll finish only the repair you asked for on your ${deviceName}`,
          body:
            decision === "approve"
              ? `${work.solution}. ${formatLKR(price)} is added to your bill.`
              : `We won't touch the other problem we found: ${work.problem}`,
          href: `/repairs/${ticket.id}`,
        },
      });
    }
    await logAudit(
      tx,
      user,
      decision === "approve" ? "extraWork.approved" : "extraWork.declined",
      "ExtraWork",
      workId,
      { ticketNumber: ticket.ticketNumber, price, onBehalf },
    );
  });

  revalidateRepair(ticket.id);
  return { success: true };
}

// Take back extra work the customer hasn't answered: added in error, or the
// problem turned out to be nothing. Deleted outright; the customer is told,
// since they may already have seen the request.
export async function withdrawExtraWork(
  _prev: TicketFormState,
  formData: FormData,
): Promise<TicketFormState> {
  const actor = await actionPermission("repair:issue-resolve");
  if (!actor) return { error: "Not authorized." };

  const workId = formData.get("workId");
  if (typeof workId !== "string") return { error: "Invalid request." };

  const work = await prisma.extraWork.findUnique({
    where: { id: workId },
    include: {
      ticket: { select: { id: true, ticketNumber: true, customerId: true, brand: true, model: true } },
    },
  });
  if (!work) return { error: "Not found." };
  if (work.status !== "PENDING") {
    return { error: "Only extra work still waiting for an answer can be taken back." };
  }
  const ticket = work.ticket;

  await prisma.$transaction(async (tx) => {
    await tx.extraWork.delete({ where: { id: workId } });
    if (ticket.customerId) {
      await tx.notification.create({
        data: {
          userId: ticket.customerId,
          title: `Update on your ${deviceNameOf(ticket)} (${ticket.ticketNumber}): no decision needed`,
          body: "Please ignore our earlier message about another problem. Your repair carries on as normal.",
          href: `/repairs/${ticket.id}`,
        },
      });
    }
    await logAudit(tx, actor, "extraWork.withdraw", "ExtraWork", workId, {
      ticketNumber: ticket.ticketNumber,
    });
  });

  revalidateRepair(ticket.id);
  return { success: true };
}
