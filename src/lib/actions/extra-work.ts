"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma, type ExtraWorkStatus } from "@prisma/client";
import { actionPermission, actionUser } from "@/lib/auth-guard";
import { can } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import { after } from "next/server";
import { emailConfigured, sendEmail } from "@/lib/email";
import { SITE_URL } from "@/lib/config";
import {
  parseParts,
  partsSummary,
  partsTotalCost,
  partsWithFallback,
  suppliersSummary,
  type PartEntry,
} from "@/lib/parts";
import { normaliseItems, type BillLineItem } from "@/lib/bill";
import {
  EXTRA_WORK_STATUSES,
  OPEN_EXTRA_WORK,
  extraWorkBillLabel,
  inspectionBillLabel,
  inspectionCharged,
  extraWorkWhatsApp,
  partNames,
  toExtraWorkView,
} from "@/lib/extra-work";
import { whatsappHref } from "@/lib/phone";
import { getShopInfo } from "@/lib/settings";
import { trackUrl } from "@/lib/track-qr";
import { formatLKR } from "@/lib/utils";
import type { TicketFormState } from "@/lib/actions/tickets";

// Server side of the extra-work flow (see lib/extra-work.ts): report a fault
// we found (asking to inspect it, or quoting a fix straight away), quote it
// after inspecting, close it as unfixable, the customer's answers, and
// taking a report back.

type Tx = Prisma.TransactionClient;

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

const problemField = z
  .string()
  .trim()
  .min(5, "Describe the problem you found (at least 5 characters).")
  .max(2000);
const solutionField = z.string().trim().min(3, "Say how you would fix it.").max(2000);
const priceField = z.coerce
  .number({ invalid_type_error: "Enter the extra price." })
  .positive("Enter the extra price.")
  .max(10_000_000);
const findingField = z.string().trim().max(2000).optional().or(z.literal(""));
const feeField = z
  .union([z.literal(""), z.coerce.number().min(0, "The fee can't be below 0.").max(10_000_000)])
  .optional()
  .transform((v) => (typeof v === "number" && v > 0 ? v : null));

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

// What "Ask the customer" and "Send fix and price" answer with: besides
// success, how the customer heard (their account, email) and the WhatsApp
// message written out for staff to send.
export type ExtraWorkSentState =
  | (NonNullable<TicketFormState> & {
      whatsapp?: string | null;
      notified?: boolean;
      emailed?: boolean;
    })
  | null;

// wa.me link to the customer's number with the question written out; null
// when the repair has no phone number.
async function whatsappLink(workId: string): Promise<string | null> {
  const work = await prisma.extraWork.findUnique({
    where: { id: workId },
    include: {
      ticket: {
        select: {
          id: true,
          ticketNumber: true,
          customerId: true,
          customerName: true,
          customerPhone: true,
          trackToken: true,
          brand: true,
          model: true,
          customer: { select: { name: true, phone: true } },
        },
      },
    },
  });
  if (!work) return null;
  const t = work.ticket;
  const phone = t.customerPhone || t.customer?.phone || null;
  if (!phone) return null;
  const shop = await getShopInfo();
  const name = t.customer?.name ?? t.customerName ?? "";
  const text = extraWorkWhatsApp({
    work: toExtraWorkView(work),
    firstName: name.trim().split(/\s+/)[0] || "there",
    deviceName: deviceNameOf(t),
    ticketNumber: t.ticketNumber,
    shopName: shop.name,
    link: t.customerId ? `${SITE_URL}/repairs/${t.id}` : trackUrl(t.trackToken),
  });
  return text ? whatsappHref(phone, text) : null;
}

// Money the customer agreed to joins the repair's own price, so the board,
// reports, profit and pickup balance count it without knowing of extra work.
// An itemised bill that already exists gets it as a line of its own.
async function addToRepairPrice(tx: Tx, ticketId: string, amount: number, label: string) {
  const t = await tx.repairTicket.findUniqueOrThrow({
    where: { id: ticketId },
    select: { estimatedCost: true, finalCost: true, billItems: true },
  });
  const items = normaliseItems(t.billItems as BillLineItem[] | null);
  await tx.repairTicket.update({
    where: { id: ticketId },
    data: {
      estimatedCost: (t.estimatedCost !== null ? Number(t.estimatedCost) : 0) + amount,
      ...(t.finalCost !== null ? { finalCost: Number(t.finalCost) + amount } : {}),
      ...(items.length > 0
        ? {
            billItems: [
              ...(t.billItems as BillLineItem[]),
              { label, amount, qty: 1, unitPrice: amount },
            ] as Prisma.InputJsonValue,
          }
        : {}),
    },
  });
}

// Parts of approved work join the repair's parts (and their cost its parts
// cost), so profit stays right.
async function addToRepairParts(tx: Tx, ticketId: string, workParts: PartEntry[]) {
  if (workParts.length === 0) return;
  const t = await tx.repairTicket.findUniqueOrThrow({
    where: { id: ticketId },
    select: { parts: true, partsUsed: true, partsSupplier: true, partsCost: true },
  });
  const merged = [...partsWithFallback(t.parts, t.partsUsed, t.partsSupplier), ...workParts];
  const partsCost = (t.partsCost !== null ? Number(t.partsCost) : 0) + partsTotalCost(workParts);
  await tx.repairTicket.update({
    where: { id: ticketId },
    data: {
      parts: merged as Prisma.InputJsonValue,
      partsUsed: partsSummary(merged),
      partsSupplier: suppliersSummary(merged),
      partsCost: partsCost > 0 ? partsCost : null,
    },
  });
}

async function notifyAdmins(tx: Tx, title: string, body: string, ticketId: string) {
  const admins = await tx.user.findMany({ where: { role: "ADMIN" }, select: { id: true } });
  if (admins.length === 0) return;
  await tx.notification.createMany({
    data: admins.map((a) => ({ userId: a.id, title, body, href: `/admin/tickets/${ticketId}` })),
  });
}

// ── Report ───────────────────────────────────────────────────────────

const reportSchema = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("inspect"),
    ticketId: z.string().min(1),
    problem: problemField,
    inspectionFee: feeField,
  }),
  z.object({
    mode: z.literal("quote"),
    ticketId: z.string().min(1),
    problem: problemField,
    solution: solutionField,
    price: priceField,
  }),
]);

export async function reportExtraWork(
  _prev: ExtraWorkSentState,
  formData: FormData,
): Promise<ExtraWorkSentState> {
  const actor = await actionPermission("repair:issue");
  if (!actor) return { error: "Not authorized." };

  const parsed = reportSchema.safeParse({
    mode: formData.get("mode"),
    ticketId: formData.get("ticketId"),
    problem: formData.get("problem"),
    inspectionFee: formData.get("inspectionFee") ?? "",
    solution: formData.get("solution"),
    price: formData.get("price"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  }
  const input = parsed.data;
  const parts = input.mode === "quote" ? parsePartsJson(formData.get("partsJson")) : [];

  const ticket = await prisma.repairTicket.findUnique({
    where: { id: input.ticketId },
    select: {
      id: true,
      status: true,
      ticketNumber: true,
      customerId: true,
      brand: true,
      model: true,
      customer: { select: { name: true, email: true } },
      issues: { where: { status: "PENDING" }, take: 1, select: { id: true } },
      extraWork: { where: { status: { in: OPEN_EXTRA_WORK } }, take: 1, select: { id: true } },
    },
  });
  if (!ticket) return { error: "Repair not found." };
  if (!EXTRA_WORK_STATUSES.includes(ticket.status)) {
    return { error: "Extra work can only be added while the device is at the shop." };
  }
  // One question to the customer at a time.
  if (ticket.extraWork.length > 0) {
    return { error: "Finish the other problem you found first." };
  }
  if (ticket.issues.length > 0) {
    return { error: "An issue is waiting for the customer's decision. Settle it first." };
  }

  const deviceName = deviceNameOf(ticket);
  const inspect = input.mode === "inspect";
  const fee = inspect ? input.inspectionFee : null;
  const title = inspect
    ? `We found another problem on your ${deviceName} (${ticket.ticketNumber}): can we inspect it?`
    : `We found another problem on your ${deviceName} (${ticket.ticketNumber}): your approval needed`;
  const body = inspect
    ? `${input.problem} We'd like to inspect it to find the cause, then tell you the fix and price before doing anything. ${fee ? `Inspection fee ${formatLKR(fee)}.` : "Checking it is free."} The repair is on hold until you answer.`
    : `${input.problem} We suggest: ${input.solution}. Extra cost ${formatLKR(input.price)}. We won't do it unless you approve, and the repair is on hold until you answer.`;

  const createdId = await prisma.$transaction(async (tx) => {
    const created = await tx.extraWork.create({
      data: {
        ticketId: ticket.id,
        problem: input.problem,
        ...(inspect
          ? { status: "INSPECT_ASKED" as const, inspection: true, inspectionFee: fee }
          : {
              status: "PENDING" as const,
              solution: input.solution,
              price: input.price,
              quotedAt: new Date(),
              parts: parts.length > 0 ? (parts as Prisma.InputJsonValue) : Prisma.DbNull,
            }),
      },
    });
    if (ticket.customerId) {
      await tx.notification.create({
        data: { userId: ticket.customerId, title, body, href: `/repairs/${ticket.id}` },
      });
    }
    await logAudit(tx, actor, "extraWork.report", "ExtraWork", created.id, {
      ticketNumber: ticket.ticketNumber,
      ...(inspect ? { inspectionFee: fee ?? 0 } : { price: input.price }),
    });
    return created.id;
  });

  const emailed = !!ticket.customer?.email && emailConfigured();
  if (ticket.customer?.email) {
    const mail: Parameters<typeof sendEmail>[0] = {
      to: ticket.customer.email,
      subject: title,
      heading: `We found another problem on your ${deviceName}.`,
      details: [
        { label: "Repair", value: ticket.ticketNumber },
        { label: "What we found", value: input.problem },
        ...(input.mode === "inspect"
          ? [{ label: "Inspection fee", value: fee ? formatLKR(fee) : "Free" }]
          : [
              { label: "What we suggest", value: input.solution },
              ...(parts.length > 0 ? [{ label: "Parts", value: partNames(parts) }] : []),
              { label: "Extra cost", value: formatLKR(input.price) },
            ]),
      ],
      lines: [
        `Hi ${ticket.customer.name},`,
        `While repairing your ${deviceName}, we found a problem that isn't part of the repair you asked for: ${input.problem}`,
        inspect
          ? "We'd like to inspect it to find the cause. We'll tell you the fix and price before doing anything. Your repair is on hold until you answer."
          : "We won't fix it without your approval. Your repair is on hold until you tell us: approve it, or decline and we'll finish only the original repair.",
      ],
      cta: { label: inspect ? "Allow or decline" : "Approve or decline", url: `${SITE_URL}/repairs/${ticket.id}` },
    };
    // Sent after the reply: a slow mail server must never hold the button.
    after(async () => {
      await sendEmail(mail);
    });
  }

  revalidateRepair(ticket.id);
  return {
    success: true,
    whatsapp: await whatsappLink(createdId),
    notified: !!ticket.customerId,
    emailed,
  };
}

// ── After inspecting ────────────────────────────────────────────────

const loadForStaff = (workId: string) =>
  prisma.extraWork.findUnique({
    where: { id: workId },
    include: {
      ticket: {
        select: {
          id: true,
          ticketNumber: true,
          customerId: true,
          brand: true,
          model: true,
          customer: { select: { name: true, email: true } },
        },
      },
    },
  });

const quoteSchema = z.object({
  workId: z.string().min(1),
  finding: findingField,
  solution: solutionField,
  price: priceField,
});

// Inspected: send what we found, the fix, the parts and the price.
export async function quoteExtraWork(
  _prev: ExtraWorkSentState,
  formData: FormData,
): Promise<ExtraWorkSentState> {
  const actor = await actionPermission("repair:issue");
  if (!actor) return { error: "Not authorized." };

  const parsed = quoteSchema.safeParse({
    workId: formData.get("workId"),
    finding: formData.get("finding") ?? "",
    solution: formData.get("solution"),
    price: formData.get("price"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const { workId, solution, price } = parsed.data;
  const finding = parsed.data.finding || null;
  const parts = parsePartsJson(formData.get("partsJson"));

  const work = await loadForStaff(workId);
  if (!work) return { error: "Not found." };
  if (work.status !== "INSPECTING") {
    return { error: "This isn't waiting for an inspection." };
  }
  const ticket = work.ticket;
  const deviceName = deviceNameOf(ticket);
  const title = `We checked the other problem on your ${deviceName} (${ticket.ticketNumber}): your approval needed`;

  await prisma.$transaction(async (tx) => {
    await tx.extraWork.update({
      where: { id: workId },
      data: {
        status: "PENDING",
        finding,
        solution,
        price,
        quotedAt: new Date(),
        parts: parts.length > 0 ? (parts as Prisma.InputJsonValue) : Prisma.DbNull,
      },
    });
    if (ticket.customerId) {
      await tx.notification.create({
        data: {
          userId: ticket.customerId,
          title,
          body: `${finding ? `${finding} ` : ""}We suggest: ${solution}. Extra cost ${formatLKR(price)}. We won't do it unless you approve.`,
          href: `/repairs/${ticket.id}`,
        },
      });
    }
    await logAudit(tx, actor, "extraWork.quote", "ExtraWork", workId, {
      ticketNumber: ticket.ticketNumber,
      price,
    });
  });

  const emailed = !!ticket.customer?.email && emailConfigured();
  if (ticket.customer?.email) {
    const mail: Parameters<typeof sendEmail>[0] = {
      to: ticket.customer.email,
      subject: title,
      heading: `We checked the other problem on your ${deviceName}.`,
      details: [
        { label: "Repair", value: ticket.ticketNumber },
        ...(finding ? [{ label: "What we found", value: finding }] : []),
        { label: "What we suggest", value: solution },
        ...(parts.length > 0 ? [{ label: "Parts", value: partNames(parts) }] : []),
        { label: "Extra cost", value: formatLKR(price) },
      ],
      lines: [
        `Hi ${ticket.customer.name},`,
        "We won't fix it without your approval. Your repair is on hold until you tell us: approve it, or decline and we'll finish only the original repair.",
      ],
      cta: { label: "Approve or decline", url: `${SITE_URL}/repairs/${ticket.id}` },
    };
    // Sent after the reply: a slow mail server must never hold the button.
    after(async () => {
      await sendEmail(mail);
    });
  }

  revalidateRepair(ticket.id);
  return {
    success: true,
    whatsapp: await whatsappLink(workId),
    notified: !!ticket.customerId,
    emailed,
  };
}

const unfixableSchema = z.object({
  workId: z.string().min(1),
  finding: z.string().trim().min(5, "Say what you found (at least 5 characters).").max(2000),
});

// Inspected, and it can't be fixed: tell the customer, finish the original.
export async function closeExtraWorkUnfixable(
  _prev: TicketFormState,
  formData: FormData,
): Promise<TicketFormState> {
  const actor = await actionPermission("repair:issue");
  if (!actor) return { error: "Not authorized." };

  const parsed = unfixableSchema.safeParse({
    workId: formData.get("workId"),
    finding: formData.get("finding"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const { workId, finding } = parsed.data;

  const work = await loadForStaff(workId);
  if (!work) return { error: "Not found." };
  if (work.status !== "INSPECTING") {
    return { error: "This isn't waiting for an inspection." };
  }
  const ticket = work.ticket;

  await prisma.$transaction(async (tx) => {
    await tx.extraWork.update({
      where: { id: workId },
      data: { status: "UNFIXABLE", finding, resolvedAt: new Date() },
    });
    if (ticket.customerId) {
      await tx.notification.create({
        data: {
          userId: ticket.customerId,
          title: `We checked the other problem on your ${deviceNameOf(ticket)}: it can't be fixed`,
          body: `${finding} We'll carry on with the repair you asked for.`,
          href: `/repairs/${ticket.id}`,
        },
      });
    }
    await logAudit(tx, actor, "extraWork.unfixable", "ExtraWork", workId, {
      ticketNumber: ticket.ticketNumber,
    });
  });

  revalidateRepair(ticket.id);
  return { success: true };
}

// ── The customer's answer ───────────────────────────────────────────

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
        select: { id: true, status: true, ticketNumber: true, customerId: true, brand: true, model: true },
      },
    },
  });
  if (!work) return { error: "Not found." };

  const ticket = work.ticket;
  const onBehalf = can(user, "repair:issue-resolve");
  if (!onBehalf && ticket.customerId !== user.id) {
    return { error: "Not authorized." };
  }
  if (work.status !== "INSPECT_ASKED" && work.status !== "PENDING") {
    return { error: "This has already been answered." };
  }
  if (ticket.status === "CANCELLED" || ticket.status === "PICKED_UP") {
    return { error: "This repair is closed." };
  }

  const approve = decision === "approve";
  const askingToInspect = work.status === "INSPECT_ASKED";
  const deviceName = deviceNameOf(ticket);
  const fee = work.inspectionFee !== null ? Number(work.inspectionFee) : 0;
  const price = work.price !== null ? Number(work.price) : 0;
  const byStaff = onBehalf && ticket.customerId !== user.id;
  const who = byStaff ? " (recorded by staff)" : "";

  const next: ExtraWorkStatus = askingToInspect
    ? approve
      ? "INSPECTING"
      : "INSPECT_DECLINED"
    : approve
      ? "APPROVED"
      : "DECLINED";

  await prisma.$transaction(async (tx) => {
    await tx.extraWork.update({
      where: { id: workId },
      data: { status: next, ...(next === "INSPECTING" ? {} : { resolvedAt: new Date() }) },
    });

    if (next === "INSPECTING" && fee > 0) {
      await addToRepairPrice(tx, ticket.id, fee, inspectionBillLabel(work));
    }
    if (next === "APPROVED") {
      await addToRepairPrice(tx, ticket.id, price, extraWorkBillLabel(work));
      await addToRepairParts(tx, ticket.id, parseParts(work.parts));
    }

    const adminTitle = {
      INSPECTING: `${ticket.ticketNumber}: customer allowed the inspection${who}. Inspect it and send the fix and price.`,
      INSPECT_DECLINED: `${ticket.ticketNumber}: customer doesn't want it inspected${who}. Finish the original repair only.`,
      APPROVED: `${ticket.ticketNumber}: customer approved the extra work${who}. Carry on.`,
      DECLINED: `${ticket.ticketNumber}: customer declined the extra work${who}. Finish the original repair only.`,
    }[next as "INSPECTING" | "INSPECT_DECLINED" | "APPROVED" | "DECLINED"];
    await notifyAdmins(
      tx,
      adminTitle,
      askingToInspect ? work.problem : `${work.solution ?? ""} (${formatLKR(price)})`,
      ticket.id,
    );

    if (ticket.customerId && byStaff) {
      const customer = {
        INSPECTING: [
          `Thanks: we'll inspect the other problem on your ${deviceName}`,
          `We'll send you the fix and price before doing anything.${fee > 0 ? ` The inspection fee of ${formatLKR(fee)} is added to your bill.` : ""}`,
        ],
        INSPECT_DECLINED: [
          `Noted: we won't inspect the other problem on your ${deviceName}`,
          "We'll finish only the repair you asked for.",
        ],
        APPROVED: [
          `Approved: we'll also fix the problem we found on your ${deviceName}`,
          `${work.solution ?? ""}. ${formatLKR(price)} is added to your bill.`,
        ],
        DECLINED: [
          `Noted: we'll finish only the repair you asked for on your ${deviceName}`,
          `We won't touch the other problem we found: ${work.problem}`,
        ],
      }[next as "INSPECTING" | "INSPECT_DECLINED" | "APPROVED" | "DECLINED"];
      await tx.notification.create({
        data: {
          userId: ticket.customerId,
          title: customer[0],
          body: customer[1],
          href: `/repairs/${ticket.id}`,
        },
      });
    }

    await logAudit(
      tx,
      user,
      {
        INSPECTING: "extraWork.inspectAllowed",
        INSPECT_DECLINED: "extraWork.inspectDeclined",
        APPROVED: "extraWork.approved",
        DECLINED: "extraWork.declined",
      }[next as "INSPECTING" | "INSPECT_DECLINED" | "APPROVED" | "DECLINED"],
      "ExtraWork",
      workId,
      {
        ticketNumber: ticket.ticketNumber,
        ...(askingToInspect ? { inspectionFee: fee } : { price }),
        onBehalf: byStaff,
      },
    );
  });

  revalidateRepair(ticket.id);
  return { success: true };
}

// ── Take back ───────────────────────────────────────────────────────

// Take back extra work that was added in error, or that turned out to be
// nothing. Deleted outright; the customer is told, since they may already
// have seen it. Not once an inspection fee has been charged: that money is
// on the repair, so close it as "can't be fixed" or quote it instead.
export async function withdrawExtraWork(
  _prev: TicketFormState,
  formData: FormData,
): Promise<TicketFormState> {
  const actor = await actionPermission("repair:issue-resolve");
  if (!actor) return { error: "Not authorized." };

  const workId = formData.get("workId");
  if (typeof workId !== "string") return { error: "Invalid request." };

  const work = await loadForStaff(workId);
  if (!work) return { error: "Not found." };
  if (!OPEN_EXTRA_WORK.includes(work.status)) {
    return { error: "This is already settled, so it can't be taken back." };
  }
  if (inspectionCharged(work) && work.inspectionFee !== null && Number(work.inspectionFee) > 0) {
    return { error: "The inspection fee is already on the bill. Send the fix and price, or close it as can't be fixed." };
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
