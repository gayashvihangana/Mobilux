"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma, type TicketStatus } from "@prisma/client";
import { actionPermission, actionUser } from "@/lib/auth-guard";
import { can, isShopStaff } from "@/lib/permissions";
import { limitByIp, waitMessage } from "@/lib/rate-limit";
import { logAudit } from "@/lib/audit";
import { prisma } from "@/lib/prisma";
import {
  computeBill,
  parseBillPayments,
  PAYMENT_METHODS,
  resolveBillShow,
  type BillPaymentEntry,
} from "@/lib/bill";
import { fetchBillTicket } from "@/lib/bill-data";
import { saveUploads } from "@/lib/uploads";
import { sendEmail } from "@/lib/email";
import { SITE_URL } from "@/lib/config";
import {
  statusLabel,
  isRewind,
  milestoneDescription,
  pickupNote,
  statusHeadline,
  statusRank,
} from "@/lib/status";
import { receivedItemsNote, type ReceivedItem } from "@/lib/received-items";
import {
  issuePartsCostOf,
  parseParts,
  partsSummary,
  partsTotalCost,
  suppliersSummary,
  type PartEntry,
} from "@/lib/parts";
import { ISSUE_REPORTABLE_STATUSES } from "@/lib/repair-issue";
import { OPEN_EXTRA_WORK } from "@/lib/extra-work";
import {
  BILL_SHOW_DEFAULT_KEY,
  getShopInfo,
  setSetting,
} from "@/lib/settings";
import {
  DONE_TICKET_STATUSES,
  syncCompletedRepairs,
} from "@/lib/completed-repairs";
import { nextTicketNumber } from "@/lib/next-ticket-number";
import { claimRepairByToken } from "@/lib/repair-claim";
import { colomboDay, colomboToday, dayLabel, instantOnDay, isDay } from "@/lib/step-dates";

export type TicketFormState = {
  error?: string;
  fieldErrors?: Record<string, string[]>;
  success?: boolean;
} | null;

const TICKET_STATUSES = [
  "SUBMITTED",
  "CONFIRMED",
  "RECEIVED",
  "DIAGNOSING",
  "AWAITING_PARTS",
  "IN_PROGRESS",
  "COMPLETED",
  "READY_FOR_PICKUP",
  "PICKED_UP",
  "CANCELLED",
] as const;

const DEVICE_TYPES = ["PHONE", "TABLET", "LAPTOP", "SMARTWATCH", "OTHER"] as const;

// Both helpers accept null: formData.get() returns null for a field the form
// does not render at all, and several forms share one schema (the quick
// new-repair form sends five fields of the long one). Rejecting null failed
// those saves with errors for fields nobody could see.
function optionalText(max: number) {
  return z
    .string()
    .trim()
    .max(max)
    .nullish()
    .or(z.literal(""))
    .transform((v) => v || undefined);
}

function optionalMoney() {
  return z
    .union([z.literal(""), z.coerce.number().min(0)])
    .nullish()
    .transform((v) => (v === "" || v == null ? undefined : v));
}

// ── Customer self-service submission ─────────────────────────────

const createTicketSchema = z.object({
  deviceType: z.enum(DEVICE_TYPES),
  brand: z.string().trim().min(2, "Brand is required"),
  model: z.string().trim().min(1, "Model is required"),
  issueTitle: z.string().trim().min(5, "Give the issue a short title (min 5 characters)").max(120),
  issueDescription: z
    .string()
    .trim()
    .min(20, "Describe the issue in at least 20 characters")
    .max(2000)
    // Browsers send a form's line breaks as \r\n.
    .transform((v) => v.replace(/\r\n?/g, "\n")),
  // Only asked of visitors without an account (the home page's step-by-step
  // form); a signed-in customer's name and number are on their account.
  customerName: optionalText(120),
  customerPhone: optionalText(30),
});

/**
 * A repair request from the website: a signed-in customer's own form
 * (/repairs/new), or the home page's "What happened to your phone?" steps,
 * where a visitor without an account leaves a name and phone number instead.
 * Either way it arrives as SUBMITTED and waits for the shop to confirm it.
 */
export async function createTicket(
  _prev: TicketFormState,
  formData: FormData,
): Promise<TicketFormState> {
  const user = await actionUser();
  // The shop team trying the public form should not file repairs under
  // their own staff account; theirs is treated like any visitor's.
  const customer = user && !isShopStaff(user) ? user : null;
  const guest = formData.get("guest") === "1";
  if (!customer && !guest) redirect("/login");

  // A hidden box people never see or fill in; bots fill in everything.
  if (formData.get("website")) return { error: "Couldn't send that. Please call us instead." };

  const parsed = createTicketSchema.safeParse({
    deviceType: formData.get("deviceType"),
    brand: formData.get("brand"),
    model: formData.get("model"),
    issueTitle: formData.get("issueTitle"),
    issueDescription: formData.get("issueDescription"),
    customerName: formData.get("customerName"),
    customerPhone: formData.get("customerPhone"),
  });
  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }
  const { customerName, customerPhone, ...device } = parsed.data;

  if (!customer) {
    const fieldErrors: Record<string, string[]> = {};
    if (!customerName || customerName.length < 2) fieldErrors.customerName = ["Tell us your name."];
    const badPhone = customerPhone ? phoneError(customerPhone) : "Add a phone number we can call.";
    if (badPhone) fieldErrors.customerPhone = [badPhone];
    if (Object.keys(fieldErrors).length > 0) return { fieldErrors };

    // Anyone can send this, and every request notifies the whole shop.
    const throttle = await limitByIp("repairRequest");
    if (!throttle.ok) {
      return {
        error: `That's a lot of requests from here. Please try again in ${waitMessage(
          throttle.retryAfter,
        )}, or call us.`,
      };
    }
  }

  const photos = formData
    .getAll("photos")
    .filter((f): f is File => f instanceof File);
  const uploaded = await saveUploads(photos, "tickets");
  if (uploaded.error) return { error: uploaded.error };

  const ticket = await prisma.$transaction(async (tx) => {
    const ticketNumber = await nextTicketNumber(tx);
    const created = await tx.repairTicket.create({
      data: {
        ...device,
        ...(customer
          ? { customerId: customer.id, customerPhone: customerPhone ?? null }
          : { customerName, customerPhone }),
        photos: uploaded.urls ?? [],
        ticketNumber,
        // Online submissions wait for shop acceptance before entering the
        // normal pipeline — see acceptTicket.
        status: "SUBMITTED",
      },
    });
    await tx.statusUpdate.create({
      data: {
        ticketId: created.id,
        status: "SUBMITTED",
        note: "Repair request submitted online. Our team will review and confirm shortly.",
      },
    });
    return created;
  });

  const admins = await prisma.user.findMany({
    where: { role: "ADMIN" },
    select: { id: true },
  });
  if (admins.length > 0) {
    const who = customer ? "" : ` (${customerName}, ${customerPhone})`;
    await prisma.notification.createMany({
      data: admins.map((a) => ({
        userId: a.id,
        title: `New repair request ${ticket.ticketNumber} — needs confirmation`,
        body: `${device.brand} ${device.model} — ${device.issueTitle}${who}`,
        href: `/admin/tickets/${ticket.id}`,
      })),
    });
  }

  revalidatePath("/dashboard");
  revalidatePath("/admin");
  if (customer) redirect(`/repairs/${ticket.id}?created=1`);
  // No account to show it in: the tracking link is theirs to keep.
  redirect(`/track/${ticket.trackToken}?sent=1#sent`);
}

// A phone number that cannot be dialled is worse than none: the tracker's
// "last 4 digits" check and the Call / WhatsApp buttons both rely on it.
function phoneError(phone: string | undefined): string | null {
  if (!phone) return null;
  const digitCount = phone.replace(/\D/g, "").length;
  return digitCount < 9 || digitCount > 15 ? "Enter a full phone number." : null;
}

// ── Admin: manual repair log ─────────────────────────────────────

const adminTicketSchema = z.object({
  customerId: optionalText(50),
  customerName: optionalText(120),
  customerPhone: optionalText(30),
  deviceType: z.enum(DEVICE_TYPES),
  brand: optionalText(60),
  model: optionalText(80),
  issueTitle: z.string().trim().min(3, "Issue is required"),
  issueDescription: optionalText(2000),
  solution: optionalText(2000),
  status: z.enum(TICKET_STATUSES),
  completedAt: optionalText(20),
  /** The day the device came in (YYYY-MM-DD); empty means now. */
  receivedAt: optionalText(20),
  estimatedCost: optionalMoney(),
  finalCost: optionalMoney(),
  paidAmount: optionalMoney(),
  duration: optionalText(60),
  adminNotes: optionalText(4000),
  forgottenParts: optionalText(200),
});

// The parts list arrives as JSON from <PartsEditor>. Anything unparseable is
// treated as "no parts" rather than failing the whole save — the flat legacy
// columns are then cleared alongside it.
const partEntrySchema = z.object({
  part: z.string().trim().min(1).max(120),
  supplier: z.string().trim().max(120).optional().or(z.literal("")),
  cost: z.coerce.number().min(0).optional(),
});

function parsePartsField(formData: FormData, field = "partsJson"): PartEntry[] {
  const raw = formData.get(field);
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

// The edit form submits one parts list per issue, keyed `issueParts:<id>`.
function parseIssuePartsFields(
  formData: FormData,
): { issueId: string; parts: PartEntry[] }[] {
  const out: { issueId: string; parts: PartEntry[] }[] = [];
  for (const key of formData.keys()) {
    if (!key.startsWith("issueParts:")) continue;
    const issueId = key.slice("issueParts:".length);
    if (!issueId) continue;
    if (out.some((e) => e.issueId === issueId)) continue;
    out.push({ issueId, parts: parsePartsField(formData, key) });
  }
  return out;
}

// Every parts column moves together: the JSON list is the source of truth,
// the two flat strings are derived summaries, and partsCost is the sum of all
// the part costs — the repair's own parts plus whatever the shop had to buy to
// put its own mistakes right. Derived rather than typed, so the money figure
// can never disagree with the parts log behind it.
function partsColumns(
  parts: PartEntry[],
  opts?: { issuePartsCost?: number; existingPartsCost?: number | null },
) {
  const total = partsTotalCost(parts) + (opts?.issuePartsCost ?? 0);
  return {
    parts: parts.length > 0 ? parts : Prisma.DbNull,
    partsUsed: partsSummary(parts),
    partsSupplier: suppliersSummary(parts),
    // A repair logged before per-part costs existed has a hand-typed total and
    // nothing to add up — keep it instead of zeroing the books.
    partsCost: total > 0 ? total : (opts?.existingPartsCost ?? null),
  };
}

function parseAdminTicketForm(formData: FormData) {
  return adminTicketSchema.safeParse({
    customerId: formData.get("customerId"),
    customerName: formData.get("customerName"),
    customerPhone: formData.get("customerPhone") ?? "",
    deviceType: formData.get("deviceType"),
    brand: formData.get("brand"),
    model: formData.get("model"),
    issueTitle: formData.get("issueTitle"),
    issueDescription: formData.get("issueDescription"),
    solution: formData.get("solution"),
    status: formData.get("status"),
    completedAt: formData.get("completedAt"),
    receivedAt: formData.get("receivedAt"),
    estimatedCost: formData.get("estimatedCost") ?? "",
    finalCost: formData.get("finalCost") ?? "",
    paidAmount: formData.get("paidAmount") ?? "",
    duration: formData.get("duration"),
    adminNotes: formData.get("adminNotes"),
    forgottenParts: formData.get("forgottenParts"),
  });
}

// Same shape as adminTicketSchema minus customerId/customerName —
// the edit-details form doesn't render those fields (customer linking
// is handled separately by linkTicketCustomer), so requiring them here
// made formData.get() return null and fail validation silently.
const ticketDetailsSchema = adminTicketSchema.omit({
  customerId: true,
  customerName: true,
});

function parseTicketDetailsForm(formData: FormData) {
  return ticketDetailsSchema.safeParse({
    deviceType: formData.get("deviceType"),
    brand: formData.get("brand"),
    model: formData.get("model"),
    issueTitle: formData.get("issueTitle"),
    issueDescription: formData.get("issueDescription"),
    solution: formData.get("solution"),
    status: formData.get("status"),
    completedAt: formData.get("completedAt"),
    receivedAt: formData.get("receivedAt"),
    estimatedCost: formData.get("estimatedCost") ?? "",
    finalCost: formData.get("finalCost") ?? "",
    paidAmount: formData.get("paidAmount") ?? "",
    duration: formData.get("duration"),
    adminNotes: formData.get("adminNotes"),
    forgottenParts: formData.get("forgottenParts"),
  });
}

// Interpret a `datetime-local` value ("2026-07-24T15:30", no zone) as
// Asia/Colombo wall-clock time and return the matching UTC instant. Colombo
// is a fixed UTC+5:30 with no DST, so a plain offset subtraction is exact —
// this keeps a custom bill date landing on the day/time the admin picked,
// regardless of the server's own timezone (Vercel runs in UTC).
const COLOMBO_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function parseColomboLocal(input: string): Date | null {
  const m = input.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!m) return null;
  const [, y, mo, d, h, mi] = m;
  const utcMs =
    Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi)) -
    COLOMBO_OFFSET_MS;
  const date = new Date(utcMs);
  return Number.isNaN(date.getTime()) ? null : date;
}

// The day a device came in, from a YYYY-MM-DD picked on the form. A repair
// entered late ("it came in yesterday") keeps the time it is entered, moved
// to that day, so repairs from the same day stay in order. Today or empty
// means right now. Returns an error message for a future or nonsense date.
function resolveReceivedAt(input: string | undefined): Date | { error: string } {
  const now = new Date();
  if (!input) return now;
  const m = input.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return { error: "Pick the day the device came in." };
  const clock = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Colombo",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(now);
  const at = parseColomboLocal(`${m[1]}-${m[2]}-${m[3]}T${clock}`);
  if (!at) return { error: "Pick the day the device came in." };
  if (at.getTime() > now.getTime() + 60_000) {
    return { error: "The received date can't be in the future." };
  }
  if (at.getUTCFullYear() < 2000) return { error: "Pick the day the device came in." };
  return at;
}

function resolveCompletedAt(
  status: TicketStatus,
  completedAtInput: string | undefined,
): Date | null {
  const done = status === "COMPLETED" || status === "PICKED_UP";
  if (!done) return null;
  if (completedAtInput) {
    const d = new Date(completedAtInput);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return new Date();
}

export async function adminCreateTicket(
  _prev: TicketFormState,
  formData: FormData,
): Promise<TicketFormState> {
  if (!(await actionPermission("repair:write"))) {
    return { error: "Not authorized." };
  }

  const parsed = parseAdminTicketForm(formData);
  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }
  const data = parsed.data;
  const customerId = data.customerId === "none" ? undefined : data.customerId;
  if (!customerId && !data.customerName) {
    return { error: "Pick a customer account or enter a customer name." };
  }
  const badPhone = phoneError(data.customerPhone);
  if (badPhone) return { fieldErrors: { customerPhone: [badPhone] } };

  const receivedAt = resolveReceivedAt(data.receivedAt);
  if (!(receivedAt instanceof Date)) return { fieldErrors: { receivedAt: [receivedAt.error] } };
  let completedAt = resolveCompletedAt(data.status, data.completedAt);
  // Finished before it came in can't be right: the same day at the earliest.
  if (completedAt && completedAt < receivedAt) completedAt = receivedAt;

  const ticket = await prisma.$transaction(async (tx) => {
    const ticketNumber = await nextTicketNumber(tx);
    const created = await tx.repairTicket.create({
      data: {
        ticketNumber,
        customerId: customerId ?? null,
        customerName: data.customerName ?? null,
        customerPhone: data.customerPhone ?? null,
        deviceType: data.deviceType,
        brand: data.brand ?? null,
        model: data.model ?? null,
        issueTitle: data.issueTitle,
        issueDescription: data.issueDescription ?? null,
        solution: data.solution ?? null,
        status: data.status,
        estimatedCost: data.estimatedCost,
        finalCost: data.finalCost,
        paidAmount: data.paidAmount,
        duration: data.duration ?? null,
        ...partsColumns(parsePartsField(formData)),
        adminNotes: data.adminNotes ?? null,
        forgottenParts: data.forgottenParts ?? null,
        completedAt,
        createdAt: receivedAt,
      },
    });
    // The timeline starts on the day it came in. A repair entered at a later
    // step (or already finished) gets a second entry for where it is now.
    await tx.statusUpdate.create({
      data: { ticketId: created.id, status: "RECEIVED", createdAt: receivedAt },
    });
    if (data.status !== "RECEIVED") {
      await tx.statusUpdate.create({
        data: {
          ticketId: created.id,
          status: data.status,
          note: "Added by the shop.",
          createdAt: completedAt ?? new Date(),
        },
      });
    }
    if (customerId) {
      await syncCompletedRepairs(tx, customerId);
    }
    return created;
  });

  revalidatePath("/admin/tickets");
  revalidatePath("/admin");
  // ?created=1 highlights the customer tracking link on the detail page —
  // for a walk-in with no account, sending that link is the last step of
  // booking the device in.
  redirect(`/admin/tickets/${ticket.id}?created=1`);
}

// ── Admin: edit full repair details ──────────────────────────────

export async function updateTicketDetails(
  _prev: TicketFormState,
  formData: FormData,
): Promise<TicketFormState> {
  if (!(await actionPermission("repair:write"))) {
    return { error: "Not authorized." };
  }

  const ticketId = formData.get("ticketId");
  if (typeof ticketId !== "string") return { error: "Invalid ticket." };

  const parsed = parseTicketDetailsForm(formData);
  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }
  const data = parsed.data;

  const existing = await prisma.repairTicket.findUnique({
    where: { id: ticketId },
    select: {
      id: true,
      completedAt: true,
      partsCost: true,
      billPayments: true,
      issues: { select: { id: true, parts: true } },
    },
  });
  if (!existing) return { error: "Ticket not found." };
  // Once payments are recorded on the bill, they own the paid amount; the
  // edit form's "Customer paid" box is then only a read-out.
  const keepsPaid = parseBillPayments(existing.billPayments).length > 0;

  // The form edits the parts bought to fix each bench error alongside the
  // repair's own parts, so both are saved — and costed — together.
  const issueIds = new Set(existing.issues.map((i) => i.id));
  const issueParts = parseIssuePartsFields(formData).filter((e) =>
    issueIds.has(e.issueId),
  );
  const issueCost = existing.issues.reduce((sum, issue) => {
    const submitted = issueParts.find((e) => e.issueId === issue.id);
    return (
      sum +
      partsTotalCost(submitted ? submitted.parts : parseParts(issue.parts))
    );
  }, 0);

  await prisma.$transaction(async (tx) => {
    for (const entry of issueParts) {
      await tx.repairIssue.update({
        where: { id: entry.issueId },
        data: { parts: entry.parts.length > 0 ? entry.parts : Prisma.DbNull },
      });
    }

    await tx.repairTicket.update({
      where: { id: ticketId },
      data: {
        deviceType: data.deviceType,
        brand: data.brand ?? null,
        model: data.model ?? null,
        issueTitle: data.issueTitle,
        issueDescription: data.issueDescription ?? null,
        solution: data.solution ?? null,
        estimatedCost: data.estimatedCost ?? null,
        finalCost: data.finalCost ?? null,
        ...(keepsPaid ? {} : { paidAmount: data.paidAmount ?? null }),
        duration: data.duration ?? null,
        ...partsColumns(parsePartsField(formData), {
          issuePartsCost: issueCost,
          existingPartsCost: existing.partsCost
            ? Number(existing.partsCost)
            : null,
        }),
        adminNotes: data.adminNotes ?? null,
        forgottenParts: data.forgottenParts ?? null,
        ...(data.completedAt
          ? { completedAt: resolveCompletedAt("COMPLETED", data.completedAt) }
          : {}),
      },
    });
  });

  revalidatePath(`/admin/tickets/${ticketId}`);
  revalidatePath("/admin/tickets");
  revalidatePath("/admin/errors");
  revalidatePath("/admin/reports");
  revalidatePath("/admin");
  revalidatePath(`/repairs/${ticketId}`);
  return { success: true };
}

// ── Admin: bill notes (customer-facing, shown on the invoice) ────

export async function updateBillNotes(
  _prev: TicketFormState,
  formData: FormData,
): Promise<TicketFormState> {
  if (!(await actionPermission("bill:write"))) {
    return { error: "Not authorized." };
  }

  const ticketId = formData.get("ticketId");
  if (typeof ticketId !== "string") return { error: "Invalid ticket." };

  const parsed = z
    .string()
    .trim()
    .max(2000)
    .optional()
    .or(z.literal(""))
    .safeParse(formData.get("billNotes") ?? "");
  if (!parsed.success) return { error: "Notes are too long (max 2000)." };

  await prisma.repairTicket.update({
    where: { id: ticketId },
    data: { billNotes: parsed.data || null },
  });

  revalidatePath(`/admin/tickets/${ticketId}`);
  revalidatePath(`/bill/${ticketId}`);
  return { success: true };
}

// ── Admin: build & generate the itemised bill ────────────────────

// A line arrives as { label, qty, unitPrice }; older clients send only
// { label, amount }. The saved line always carries all four.
const billItemSchema = z
  .object({
    label: z.string().trim().min(1).max(100),
    qty: z.coerce.number().int().min(1).max(999).optional(),
    unitPrice: z.coerce.number().min(0).max(100_000_000).optional(),
    amount: z.coerce.number().min(0).max(100_000_000).optional(),
    warranty: z.string().trim().max(40).nullish(),
    cover: z.string().trim().max(80).nullish(),
  })
  .transform((i) => {
    const qty = i.qty ?? 1;
    const unitPrice = i.unitPrice ?? (i.amount ?? 0) / qty;
    const warranty = i.warranty || null;
    return {
      label: i.label,
      qty,
      unitPrice: Math.round(unitPrice * 100) / 100,
      amount: Math.round(qty * unitPrice * 100) / 100,
      // Each item carries its own warranty; "what it covers" only with one.
      warranty,
      cover: (warranty && i.cover) || null,
    };
  });

const generateBillSchema = z.object({
  ticketId: z.string().min(1),
  technician: optionalText(120),
  issueTitle: optionalText(200),
  solution: optionalText(2000),
  warrantyPeriod: optionalText(60),
  warrantyParts: optionalText(200),
  issueWarranty: optionalText(200),
  discountMode: z.enum(["none", "percent", "amount"]),
  discountValue: optionalMoney(),
  billDate: optionalText(40),
  payBankName: optionalText(120),
  payBranch: optionalText(120),
  payAccountName: optionalText(120),
  payAccountNumber: optionalText(60),
});

export async function generateBill(
  _prev: TicketFormState,
  formData: FormData,
): Promise<TicketFormState> {
  if (!(await actionPermission("bill:write"))) {
    return { error: "Not authorized." };
  }

  const parsed = generateBillSchema.safeParse({
    ticketId: formData.get("ticketId"),
    technician: formData.get("technician"),
    issueTitle: formData.get("issueTitle"),
    solution: formData.get("solution"),
    warrantyPeriod: formData.get("warrantyPeriod"),
    warrantyParts: formData.get("warrantyParts"),
    issueWarranty: formData.get("issueWarranty"),
    discountMode: formData.get("discountMode"),
    discountValue: formData.get("discountValue") ?? "",
    billDate: formData.get("billDate"),
    payBankName: formData.get("payBankName"),
    payBranch: formData.get("payBranch"),
    payAccountName: formData.get("payAccountName"),
    payAccountNumber: formData.get("payAccountNumber"),
  });
  if (!parsed.success) {
    return { error: "Some bill fields are invalid — please check and retry." };
  }
  const data = parsed.data;

  // Field-visibility toggles arrive as a JSON object of booleans.
  let showRaw: unknown = {};
  try {
    showRaw = JSON.parse((formData.get("billShowJson") as string) || "{}");
  } catch {
    showRaw = {};
  }
  const billShow = resolveBillShow(showRaw);

  // Line items arrive as a JSON string from the client builder.
  let rawItems: unknown;
  try {
    rawItems = JSON.parse((formData.get("itemsJson") as string) || "[]");
  } catch {
    return { error: "Couldn't read the bill items." };
  }
  const itemsParsed = z.array(billItemSchema).max(40).safeParse(rawItems);
  if (!itemsParsed.success) {
    return { error: "One or more line items are invalid." };
  }
  const items = itemsParsed.data.filter((i) => i.label.length > 0);
  if (items.length === 0) {
    return { error: "Add at least one line item before generating the bill." };
  }

  const discountPercent =
    data.discountMode === "percent" ? (data.discountValue ?? null) : null;
  const discountAmount =
    data.discountMode === "amount" ? (data.discountValue ?? null) : null;

  // Mirror the bill total into finalCost so the online-payment amount
  // (repairs/[id] payment card) matches the itemised bill exactly. This
  // uses the same rounding as computeBill's itemised branch.
  const subtotal =
    Math.round(items.reduce((s, i) => s + i.amount, 0) * 100) / 100;
  const disc =
    discountAmount != null
      ? Math.min(discountAmount, subtotal)
      : discountPercent != null
        ? Math.round(subtotal * (discountPercent / 100) * 100) / 100
        : 0;
  const total = Math.round((subtotal - disc) * 100) / 100;

  // Only persist bank details that differ from blank — computeBill falls
  // back to the shop default (config) for any field left empty.
  const payTo = {
    bankName: data.payBankName ?? "",
    branch: data.payBranch ?? "",
    accountName: data.payAccountName ?? "",
    accountNumber: data.payAccountNumber ?? "",
  };
  const hasPayTo = Object.values(payTo).some((v) => v !== "");

  // Invoice date: set on first generation and frozen thereafter, unless the
  // admin explicitly re-issues with today's date.
  const existing = await prisma.repairTicket.findUnique({
    where: { id: data.ticketId },
    select: {
      billGeneratedAt: true,
      paidAmount: true,
      paidAt: true,
      billPayments: true,
      payments: { where: { status: "PAID" }, select: { amount: true } },
    },
  });
  // A new total can settle a part-paid bill, or reopen a paid one.
  const paidSoFar =
    Number(existing?.paidAmount ?? 0) +
    (existing?.payments ?? []).reduce((sum, p) => sum + Number(p.amount), 0);
  const recorded = parseBillPayments(existing?.billPayments);
  const paidAt =
    paidSoFar > 0 && paidSoFar >= total - 0.005
      ? (existing?.paidAt ??
        (recorded.length > 0 ? new Date(recorded[recorded.length - 1].at) : new Date()))
      : null;
  // A custom date the admin picked wins over everything. Otherwise: re-issue
  // (or a first-ever generation) stamps now; a plain update keeps the frozen
  // original invoice date.
  const reissue = formData.get("reissue") === "true";
  const customBillDate = data.billDate ? parseColomboLocal(data.billDate) : null;
  if (data.billDate && !customBillDate) {
    return { error: "That bill date & time couldn't be read." };
  }
  const billGeneratedAt =
    customBillDate ??
    (reissue || !existing?.billGeneratedAt ? new Date() : existing.billGeneratedAt);

  await prisma.repairTicket.update({
    where: { id: data.ticketId },
    data: {
      technician: data.technician ?? null,
      billItems: items,
      billDiscountPercent: discountPercent ?? null,
      billDiscountAmount: discountAmount ?? null,
      billPayTo: hasPayTo ? payTo : undefined,
      billGeneratedAt,
      finalCost: total,
      paidAt,
      // Only overwrite the ticket's issue when a value is supplied (it's a
      // required field); solution/warranty clear to null when blank.
      ...(data.issueTitle ? { issueTitle: data.issueTitle } : {}),
      solution: data.solution ?? null,
      warrantyPeriod: data.warrantyPeriod ?? null,
      warrantyParts: data.warrantyParts ?? null,
      issueWarranty: data.issueWarranty ?? null,
      billShow,
    },
  });

  // Carry this bill's show/hide layout over as the default for the next one.
  await setSetting(BILL_SHOW_DEFAULT_KEY, JSON.stringify(billShow));

  revalidatePath(`/admin/tickets/${data.ticketId}/bill`);
  revalidatePath(`/admin/tickets/${data.ticketId}`);
  revalidatePath(`/bill/${data.ticketId}`);
  revalidatePath(`/repairs/${data.ticketId}`);
  return { success: true };
}

// ── Admin: record / remove payments on the bill ──────────────────
//
// A bill can be paid in parts (a deposit at drop-off, the rest at pickup).
// Each payment is one entry in the ticket's `billPayments` list; paidAmount
// is kept as their sum so the reports and the Board keep reading one number,
// and paidAt is set only once nothing is left to pay.

const recordPaymentSchema = z.object({
  ticketId: z.string().min(1),
  amount: z.coerce.number().positive().max(100_000_000),
  method: z.enum(PAYMENT_METHODS),
  date: optionalText(40),
  /** Cash handed back when they paid more than was owed. */
  change: z.coerce.number().min(0).max(100_000_000).optional(),
});

function paymentRollup(entries: BillPaymentEntry[], total: number, online: number) {
  // What the shop kept: each payment less any change handed back.
  const sum =
    Math.round(entries.reduce((s, e) => s + e.amount - (e.change ?? 0), 0) * 100) / 100;
  const methods = [...new Set(entries.map((e) => e.method))];
  const settled = entries.length > 0 && sum + online >= total - 0.005;
  const last = entries[entries.length - 1];
  return {
    billPayments: entries.length > 0 ? entries : Prisma.DbNull,
    paidAmount: entries.length > 0 ? sum : null,
    paidMethod: methods.length > 0 ? methods.join(" + ") : null,
    paidAt: settled && last ? new Date(last.at) : null,
  };
}

function revalidateBill(ticketId: string) {
  revalidatePath(`/admin/tickets/${ticketId}/bill`);
  revalidatePath(`/admin/tickets/${ticketId}`);
  revalidatePath("/admin/tickets");
  revalidatePath("/admin");
  revalidatePath(`/bill/${ticketId}`);
  revalidatePath(`/repairs/${ticketId}`);
}

export async function recordBillPayment(input: {
  ticketId: string;
  amount: string | number;
  method: string;
  date?: string;
  change?: number;
}): Promise<TicketFormState> {
  const actor = await actionPermission("bill:write");
  if (!actor) return { error: "Not authorized." };

  const parsed = recordPaymentSchema.safeParse(input);
  if (!parsed.success) {
    return { error: "Enter an amount above zero and pick how they paid." };
  }
  const { ticketId, amount, method, date } = parsed.data;
  const change = Math.round((parsed.data.change ?? 0) * 100) / 100;
  if (change >= amount) return { error: "The change can't be as much as what they paid." };
  const at = date ? parseColomboLocal(date) : new Date();
  if (!at) return { error: "That date couldn't be read." };

  const result = await fetchBillTicket(ticketId);
  if (!result) return { error: "Repair not found." };
  const bill = computeBill(result.bill);

  // Start from the recorded list; an old hand-entered "Customer paid" becomes
  // the first entry so it is not lost.
  const entries: BillPaymentEntry[] = [...result.bill.billPayments];
  if (entries.length === 0 && result.bill.paidAmount && Number(result.bill.paidAmount) > 0) {
    entries.push({
      id: crypto.randomUUID(),
      amount: Number(result.bill.paidAmount),
      method: result.bill.paidMethod ?? "Cash",
      at: (result.bill.paidAt ?? new Date()).toISOString(),
      by: null,
    });
  }
  entries.push({
    id: crypto.randomUUID(),
    amount: Math.round(amount * 100) / 100,
    ...(change > 0 ? { change } : {}),
    method,
    at: at.toISOString(),
    by: actor.name,
  });
  entries.sort((a, b) => a.at.localeCompare(b.at));

  const online = bill.payments
    .filter((p) => p.online)
    .reduce((s, p) => s + p.amount, 0);

  await prisma.$transaction(async (tx) => {
    await tx.repairTicket.update({
      where: { id: ticketId },
      data: paymentRollup(entries, bill.total, online),
    });
    await logAudit(tx, actor, "bill.payment", "RepairTicket", ticketId, {
      ticketNumber: result.bill.ticketNumber,
      amount,
      change,
      method,
    });
  });

  revalidateBill(ticketId);
  return { success: true };
}

export async function removeBillPayment(input: {
  ticketId: string;
  paymentId: string;
}): Promise<TicketFormState> {
  const actor = await actionPermission("bill:write");
  if (!actor) return { error: "Not authorized." };

  const result = await fetchBillTicket(input.ticketId);
  if (!result) return { error: "Repair not found." };
  const bill = computeBill(result.bill);

  // "legacy" is the old single hand-entered paid amount.
  const removed =
    input.paymentId === "legacy"
      ? bill.payments.find((p) => p.id === "legacy")
      : result.bill.billPayments.find((p) => p.id === input.paymentId);
  if (!removed) return { error: "That payment is already gone." };

  const entries = result.bill.billPayments.filter((p) => p.id !== input.paymentId);
  const online = bill.payments
    .filter((p) => p.online)
    .reduce((s, p) => s + p.amount, 0);

  await prisma.$transaction(async (tx) => {
    await tx.repairTicket.update({
      where: { id: input.ticketId },
      data: paymentRollup(entries, bill.total, online),
    });
    await logAudit(tx, actor, "bill.paymentRemoved", "RepairTicket", input.ticketId, {
      ticketNumber: result.bill.ticketNumber,
      amount: removed.amount,
      method: removed.method,
    });
  });

  revalidateBill(input.ticketId);
  return { success: true };
}

// ── Admin: link / unlink a customer account ──────────────────────

export async function linkTicketCustomer(
  _prev: TicketFormState,
  formData: FormData,
): Promise<TicketFormState> {
  if (!(await actionPermission("repair:write"))) {
    return { error: "Not authorized." };
  }

  const ticketId = formData.get("ticketId");
  const userId = formData.get("userId");
  if (typeof ticketId !== "string" || typeof userId !== "string") {
    return { error: "Invalid request." };
  }

  const ticket = await prisma.repairTicket.findUnique({
    where: { id: ticketId },
    include: { customer: { select: { name: true } } },
  });
  if (!ticket) return { error: "Ticket not found." };

  const previousCustomerId = ticket.customerId;

  if (userId === "none") {
    await prisma.$transaction(async (tx) => {
      // Unlink — keep a name on record so the ticket still shows an owner
      await tx.repairTicket.update({
        where: { id: ticketId },
        data: {
          customerId: null,
          customerName: ticket.customerName ?? ticket.customer?.name ?? null,
        },
      });
      if (previousCustomerId) {
        await syncCompletedRepairs(tx, previousCustomerId);
      }
    });
  } else {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return { error: "User not found." };
    await prisma.$transaction(async (tx) => {
      await tx.repairTicket.update({
        where: { id: ticketId },
        data: { customerId: userId },
      });
      await syncCompletedRepairs(tx, userId);
      if (previousCustomerId && previousCustomerId !== userId) {
        await syncCompletedRepairs(tx, previousCustomerId);
      }
      await tx.notification.create({
        data: {
          userId,
          title: `Repair ${ticket.ticketNumber} added to your account`,
          body: `${[ticket.brand, ticket.model].filter(Boolean).join(" ") || "A repair"} — ${ticket.issueTitle}`,
          href: `/repairs/${ticketId}`,
        },
      });
    });
  }

  revalidatePath(`/admin/tickets/${ticketId}`);
  revalidatePath("/admin/tickets");
  revalidatePath("/dashboard");
  return { success: true };
}

// ── Admin: add several repairs with no account to one ───────────
//
// For a customer's earlier repairs, found by the phone number on their
// account. Only repairs still without an account move: this never takes a
// repair off somebody else's.

export async function addRepairsToAccount(
  _prev: TicketFormState,
  formData: FormData,
): Promise<TicketFormState> {
  if (!(await actionPermission("repair:write"))) {
    return { error: "Not authorized." };
  }
  const userId = formData.get("userId");
  const ticketIds = formData.getAll("ticketId").filter((v): v is string => typeof v === "string" && !!v);
  if (typeof userId !== "string" || !userId) return { error: "Invalid request." };
  if (ticketIds.length === 0) return { error: "Tick at least one repair." };

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
  if (!user || user.role !== "CUSTOMER") return { error: "Customer not found." };

  const moved = await prisma.$transaction(async (tx) => {
    const { count } = await tx.repairTicket.updateMany({
      where: { id: { in: ticketIds }, customerId: null },
      data: { customerId: userId },
    });
    if (count > 0) {
      await syncCompletedRepairs(tx, userId);
      await tx.notification.create({
        data: {
          userId,
          title:
            count === 1
              ? "A past repair was added to your account"
              : `${count} past repairs were added to your account`,
          body: "You can see them, with their bills and warranties, under My repairs.",
          href: "/repairs",
        },
      });
    }
    return count;
  });
  if (moved === 0) return { error: "Those repairs are already on an account." };

  revalidatePath("/admin/customers");
  revalidatePath("/admin/tickets");
  revalidatePath("/dashboard");
  revalidatePath("/repairs");
  return { success: true };
}

// ── Customer: save a repair sent without an account ──────────────
//
// From the tracking page, by someone signed in who holds its link.

export async function saveRepairToMyAccount(
  _prev: TicketFormState,
  formData: FormData,
): Promise<TicketFormState> {
  const user = await actionUser();
  if (!user) return { error: "Sign in first." };
  if (isShopStaff(user)) return { error: "Shop accounts can't save customers' repairs." };

  const token = formData.get("token");
  if (typeof token !== "string") return { error: "Invalid request." };

  const result = await claimRepairByToken(user.id, token);
  if (!result.ok) return { error: result.error };

  revalidatePath("/dashboard");
  revalidatePath("/repairs");
  revalidatePath(`/admin/tickets/${result.ticketId}`);
  redirect(`/repairs/${result.ticketId}?saved=1`);
}

// ── Admin: edit a timeline note ──────────────────────────────────

const updateNoteSchema = z.object({
  updateId: z.string().min(1),
  note: z.string().trim().max(500).optional().or(z.literal("")),
});

export async function updateStatusNote(
  _prev: TicketFormState,
  formData: FormData,
): Promise<TicketFormState> {
  if (!(await actionPermission("repair:write"))) {
    return { error: "Not authorized." };
  }

  const parsed = updateNoteSchema.safeParse({
    updateId: formData.get("updateId"),
    note: formData.get("note"),
  });
  if (!parsed.success) return { error: "Invalid note." };

  const update = await prisma.statusUpdate.findUnique({
    where: { id: parsed.data.updateId },
    select: { id: true, ticketId: true },
  });
  if (!update) return { error: "Timeline entry not found." };

  // Empty note falls back to the status's default description everywhere
  // the timeline renders.
  await prisma.statusUpdate.update({
    where: { id: update.id },
    data: { note: parsed.data.note || null },
  });

  revalidatePath(`/admin/tickets/${update.ticketId}`);
  revalidatePath(`/repairs/${update.ticketId}`);
  revalidatePath("/track");
  return { success: true };
}

/**
 * For the step windows: the day of the repair's latest timeline entry and
 * today, both in shop time. A step window offers other days only when the
 * latest entry is from before today.
 */
export async function stepTiming(ticketId: string): Promise<{ lastDay: string; today: string } | null> {
  if (!(await actionPermission("repair:write"))) return null;
  const last = await prisma.statusUpdate.findFirst({
    where: { ticketId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { createdAt: true },
  });
  const today = colomboToday();
  return { lastDay: last ? colomboDay(last.createdAt) : today, today };
}

/**
 * Moves a timeline entry to another day, for a step saved on the wrong one.
 * It keeps its time of day and its place: no earlier than the step before it
 * and no later than the step after it. Moving the first entry moves the day
 * the repair came in; moving the step that finished it moves the finished day.
 */
export async function changeStatusDate(input: { updateId: string; day: string }): Promise<TicketFormState> {
  const actor = await actionPermission("repair:write");
  if (!actor) return { error: "Not authorized." };
  if (!isDay(input.day)) return { error: "Pick a day." };
  if (input.day > colomboToday()) return { error: "The date can't be in the future." };

  const entry = await prisma.statusUpdate.findUnique({
    where: { id: input.updateId },
    select: { id: true, ticketId: true, createdAt: true },
  });
  if (!entry) return { error: "Timeline entry not found." };
  const [entries, ticket] = await Promise.all([
    prisma.statusUpdate.findMany({
      where: { ticketId: entry.ticketId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, status: true, createdAt: true },
    }),
    prisma.repairTicket.findUnique({
      where: { id: entry.ticketId },
      select: { completedAt: true, ticketNumber: true },
    }),
  ]);
  if (!ticket) return { error: "Repair not found." };
  const i = entries.findIndex((e) => e.id === entry.id);
  const prev = entries[i - 1];
  const next = entries[i + 1];
  if (prev && input.day < colomboDay(prev.createdAt)) {
    return { error: `Pick ${dayLabel(colomboDay(prev.createdAt))} or later: the step before it was on that day.` };
  }
  if (next && input.day > colomboDay(next.createdAt)) {
    return { error: `Pick ${dayLabel(colomboDay(next.createdAt))} or earlier: the step after it was on that day.` };
  }
  const when = instantOnDay(input.day, {
    after: prev?.createdAt,
    before: next?.createdAt,
    clockOf: entry.createdAt,
  });
  if (!when) return { error: "There's no room on that day between the steps around it." };

  const firstDone = entries.find((e) => DONE_TICKET_STATUSES.includes(e.status));
  await prisma.$transaction(async (tx) => {
    await tx.statusUpdate.update({ where: { id: entry.id }, data: { createdAt: when } });
    await tx.repairTicket.update({
      where: { id: entry.ticketId },
      data: {
        ...(i === 0 ? { createdAt: when } : {}),
        ...(firstDone?.id === entry.id && ticket.completedAt ? { completedAt: when } : {}),
      },
    });
    await logAudit(tx, actor, "statusUpdate.date", "RepairTicket", entry.ticketId, {
      ticket: ticket.ticketNumber,
      step: entries[i].status,
      from: colomboDay(entry.createdAt),
      to: input.day,
    });
  });

  revalidatePath(`/admin/tickets/${entry.ticketId}`);
  revalidatePath("/admin/tickets");
  revalidatePath(`/repairs/${entry.ticketId}`);
  revalidatePath("/track");
  return { success: true };
}

export async function deleteStatusUpdate(
  _prev: TicketFormState,
  formData: FormData,
): Promise<TicketFormState> {
  const actor = await actionPermission("repair:delete");
  if (!actor) return { error: "Not authorized." };

  const updateId = formData.get("updateId");
  if (typeof updateId !== "string" || !updateId) {
    return { error: "Invalid request." };
  }

  const update = await prisma.statusUpdate.findUnique({
    where: { id: updateId },
    select: { id: true, ticketId: true, status: true },
  });
  if (!update) return { error: "Timeline entry not found." };

  const ticket = await prisma.repairTicket.findUnique({
    where: { id: update.ticketId },
    select: {
      id: true,
      ticketNumber: true,
      customerId: true,
      statusUpdates: {
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: { id: true, status: true },
      },
    },
  });
  if (!ticket) return { error: "Ticket not found." };

  const updates = ticket.statusUpdates;
  // A ticket with no history at all would have nothing to derive its status
  // from, and the timeline would render empty.
  if (updates.length <= 1) {
    return {
      error:
        "This is the only timeline entry — a repair can't be left with no history.",
    };
  }

  // Deleting the newest entry rewinds the repair to the one beneath it, so
  // the timeline, the stepper and the status card stay in agreement. Deleting
  // anything older only removes that row: the steps after it really did
  // happen, so the ticket's status is left where it is.
  const isNewest = updates[0].id === update.id;
  const rollbackTo = isNewest ? updates[1].status : null;

  await prisma.$transaction(async (tx) => {
    await tx.statusUpdate.delete({ where: { id: update.id } });
    if (rollbackTo) {
      await tx.repairTicket.update({
        where: { id: ticket.id },
        data: {
          status: rollbackTo,
          ...(DONE_TICKET_STATUSES.includes(rollbackTo)
            ? {}
            : { completedAt: null }),
        },
      });
      if (ticket.customerId) {
        await syncCompletedRepairs(tx, ticket.customerId);
      }
    }
    await logAudit(
      tx,
      actor,
      "ticket.statusUpdate.delete",
      "StatusUpdate",
      update.id,
      { ticketNumber: ticket.ticketNumber, deletedStatus: update.status, rollbackTo },
    );
  });

  revalidatePath(`/admin/tickets/${update.ticketId}`);
  revalidatePath("/admin/tickets");
  revalidatePath("/admin");
  revalidatePath(`/repairs/${update.ticketId}`);
  revalidatePath("/dashboard");
  revalidatePath("/track");
  return { success: true };
}

// ── Admin: status pipeline updates ───────────────────────────────

/**
 * When a step entered late goes on the timeline: on the picked day (shop
 * time), after the step before it. Null means now (no day, or today).
 */
async function stepInstant(ticketId: string, at: string | undefined): Promise<{ when: Date | null } | { error: string }> {
  const today = colomboToday();
  if (!at || at === today) return { when: null };
  if (!isDay(at)) return { error: "Pick the day this step happened." };
  if (at > today) return { error: "The step's date can't be in the future." };
  const last = await prisma.statusUpdate.findFirst({
    where: { ticketId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { createdAt: true },
  });
  if (last && at < colomboDay(last.createdAt)) {
    return { error: `Pick ${dayLabel(colomboDay(last.createdAt))} or later: the step before it was on that day.` };
  }
  const when = instantOnDay(at, { after: last?.createdAt });
  if (!when) return { error: "There's no room for another step on that day. Pick a later day." };
  return { when };
}

const updateStatusSchema = z.object({
  ticketId: z.string().min(1),
  status: z.enum(TICKET_STATUSES),
  // nullish: the one-tap buttons send no note field at all.
  note: z.string().trim().max(500).nullish().or(z.literal("")).transform((v) => v || undefined),
  // The day the step happened (YYYY-MM-DD, shop time) when it is entered
  // late. Empty or today means now.
  at: z.string().nullish().transform((v) => v || undefined),
});

// Items logged by the Mark-as-Received dialog ("what did the customer hand
// over?") — phone, SIM, back cover…, each with an optional short detail.
const receivedItemsSchema = z
  .array(
    z.object({
      label: z.string().trim().min(1).max(60),
      detail: z
        .string()
        .trim()
        .max(120)
        .optional()
        .or(z.literal(""))
        .transform((v) => v || undefined),
    }),
  )
  .max(20);

// Roll a ticket back to an earlier milestone, deleting every timeline entry
// that came after it. Notes on those entries go with them — that's the point
// of a rewind, and it's why the UI asks first.
async function rewindTicketStatus(
  ticket: { id: string; status: TicketStatus; customerId: string | null },
  target: TicketStatus,
  note: string | undefined,
): Promise<TicketFormState> {
  const updates = await prisma.statusUpdate.findMany({
    where: { ticketId: ticket.id },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, status: true },
  });

  // Land on the milestone's own entry when it exists, so the timeline keeps
  // the original note and date instead of gaining a duplicate row.
  const targetIndex = updates.findIndex((u) => u.status === target);
  const doomed =
    targetIndex >= 0
      ? // Everything newer than it — the entries it contradicts.
        updates.slice(0, targetIndex)
      : // The step was skipped on the way up and has no entry: drop whatever
        // sits ahead of it and write the milestone in.
        updates.filter((u) => statusRank(u.status) > statusRank(target));

  const stillDone = DONE_TICKET_STATUSES.includes(target);

  await prisma.$transaction(async (tx) => {
    if (doomed.length > 0) {
      await tx.statusUpdate.deleteMany({
        where: { id: { in: doomed.map((u) => u.id) } },
      });
    }
    if (targetIndex === -1) {
      await tx.statusUpdate.create({
        data: { ticketId: ticket.id, status: target, note: note || null },
      });
    } else if (note) {
      // The admin explained the rollback — keep it on the entry they landed on.
      await tx.statusUpdate.update({
        where: { id: updates[targetIndex].id },
        data: { note },
      });
    }
    await tx.repairTicket.update({
      where: { id: ticket.id },
      data: {
        status: target,
        // A repair that's back in progress can't keep claiming a finish date.
        ...(stillDone ? {} : { completedAt: null }),
      },
    });
    if (ticket.customerId) {
      await syncCompletedRepairs(tx, ticket.customerId);
    }
  });

  revalidatePath(`/admin/tickets/${ticket.id}`);
  revalidatePath("/admin/tickets");
  revalidatePath("/admin");
  revalidatePath(`/repairs/${ticket.id}`);
  revalidatePath("/dashboard");
  revalidatePath("/track");
  return { success: true };
}

// While the customer hasn't answered a quote for extra work, the repair is
// paused: steps can't move forward (going back, or cancelling, still can).
async function pausedForExtraWork(ticketId: string): Promise<boolean> {
  const pending = await prisma.extraWork.count({
    where: { ticketId, status: { in: OPEN_EXTRA_WORK } },
  });
  return pending > 0;
}
const PAUSED_MESSAGE =
  "Paused: finish the other problem you found first (the customer's answer, or your inspection).";

export async function updateTicketStatus(
  _prev: TicketFormState,
  formData: FormData,
): Promise<TicketFormState> {
  if (!(await actionPermission("repair:write"))) {
    return { error: "Not authorized." };
  }

  const parsed = updateStatusSchema.safeParse({
    ticketId: formData.get("ticketId"),
    status: formData.get("status"),
    note: formData.get("note"),
    at: formData.get("at"),
  });
  if (!parsed.success) return { error: "Invalid status update." };

  const { ticketId, status, note, at } = parsed.data;
  const ticket = await prisma.repairTicket.findUnique({
    where: { id: ticketId },
    select: {
      id: true,
      status: true,
      ticketNumber: true,
      customerId: true,
      completedAt: true,
      brand: true,
      model: true,
      issueTitle: true,
      customer: { select: { name: true, email: true } },
      finalCost: true,
      paidAmount: true,
      payments: { where: { status: "PAID" }, select: { amount: true } },
    },
  });
  if (!ticket) return { error: "Ticket not found." };
  if (ticket.status === status) return { error: "Ticket is already in this status." };

  // ── Rewind ───────────────────────────────────────────────────────
  // Stepping BACK is a correction, not progress: the timeline rewinds to
  // that milestone rather than growing a new entry on top of the ones it
  // contradicts. Everything newer is deleted, and the customer isn't
  // notified — a rollback is the shop fixing its own mistake, and
  // "ready for pickup" followed by "being repaired" reads as chaos.
  if (isRewind(ticket.status, status as TicketStatus)) {
    return rewindTicketStatus(ticket, status as TicketStatus, note);
  }
  if (status !== "CANCELLED" && (await pausedForExtraWork(ticketId))) {
    return { error: PAUSED_MESSAGE };
  }

  // Entered late: the step goes on the day it really happened, after the
  // step before it. Catching up on the past is not news, so the customer
  // gets no message for it.
  const resolved = await stepInstant(ticketId, at);
  if ("error" in resolved) return { error: resolved.error };
  const when = resolved.when;
  const backdated = when !== null;

  // Items handed over with the device — only sent by the Mark-as-Received
  // dialog, so they're ignored for any other transition.
  let receivedItems: ReceivedItem[] = [];
  if (status === "RECEIVED") {
    const rawItems = formData.get("receivedItemsJson");
    if (typeof rawItems === "string" && rawItems) {
      let json: unknown;
      try {
        json = JSON.parse(rawItems);
      } catch {
        return { error: "Couldn't read the received items." };
      }
      const itemsParsed = receivedItemsSchema.safeParse(json);
      if (!itemsParsed.success) {
        return { error: "One or more received items are invalid." };
      }
      receivedItems = itemsParsed.data;
    }
  }
  const itemsNote = receivedItemsNote(receivedItems);

  // Optional image attached to this entry — e.g. a handover photo when the
  // device is collected. Best-effort: a failed/oversized upload is surfaced.
  let photoUrl: string | null = null;
  const photoFile = formData.get("photo");
  if (photoFile instanceof File && photoFile.size > 0) {
    const uploaded = await saveUploads([photoFile], "tickets", 1);
    if (uploaded.error) return { error: uploaded.error };
    photoUrl = uploaded.urls?.[0] ?? null;
  }

  // Context so the pickup note names the device and the shop's collection
  // details in the notification + email the customer receives.
  const shopInfo = await getShopInfo();
  const joinedDevice = [ticket.brand, ticket.model].filter(Boolean).join(" ");
  const hasDevice = joinedDevice.length > 0;
  const deviceName = joinedDevice || "device";
  const milestoneCtx = {
    deviceName: joinedDevice || undefined,
    location: shopInfo.address,
    hours: shopInfo.hours,
    shopName: shopInfo.name,
  };

  // Human-readable copy shared by the in-app notification and the email:
  // "Your iPhone 13 (REP-044) is diagnosed." Marking a repair COMPLETED means
  // it's ready for pickup, so — absent a custom note — the customer gets the
  // full "come and collect" message even though the timeline entry itself
  // keeps a plain "repair done" note.
  const headline = statusHeadline(status as TicketStatus);
  // Ready: say what is left to pay, so the customer brings the right amount.
  const toCollect = ticket.finalCost
    ? Math.round(
        Number(ticket.finalCost) -
          Number(ticket.paidAmount ?? 0) -
          ticket.payments.reduce((sum, p) => sum + Number(p.amount), 0),
      )
    : 0;
  const defaultMessage =
    status === "COMPLETED"
      ? toCollect > 0
        ? // The amount goes before the closing "Thank you for choosing…".
          `${pickupNote({ ...milestoneCtx, shopName: undefined })} Amount to collect: LKR ${toCollect.toLocaleString("en-LK")}.${milestoneCtx.shopName?.trim() ? ` Thank you for choosing ${milestoneCtx.shopName.trim()}!` : ""}`
        : pickupNote(milestoneCtx)
      : milestoneDescription(status as TicketStatus, milestoneCtx);
  const message = note || itemsNote || defaultMessage;
  const notifTitle = `Your ${deviceName} (${ticket.ticketNumber}) is ${headline}`;
  const notifBody =
    !note && ticket.issueTitle ? `${message} · Issue: ${ticket.issueTitle}` : message;

  // Reaching any done status marks the repair completed — statuses often
  // jump straight to READY_FOR_PICKUP without passing through COMPLETED.
  const becameDone =
    DONE_TICKET_STATUSES.includes(status as TicketStatus) &&
    !DONE_TICKET_STATUSES.includes(ticket.status);

  await prisma.$transaction(async (tx) => {
    await tx.repairTicket.update({
      where: { id: ticketId },
      data: {
        status: status as TicketStatus,
        ...(receivedItems.length > 0 ? { receivedItems } : {}),
        ...(becameDone && !ticket.completedAt
          ? { completedAt: when ?? new Date() }
          : {}),
      },
    });
    await tx.statusUpdate.create({
      data: {
        ticketId,
        status: status as TicketStatus,
        note: note || itemsNote || null,
        photo: photoUrl,
        ...(when ? { createdAt: when } : {}),
      },
    });
    if (ticket.customerId) {
      await syncCompletedRepairs(tx, ticket.customerId);
    }
    if (ticket.customerId && !backdated) {
      await tx.notification.create({
        data: {
          userId: ticket.customerId,
          title: notifTitle,
          body: notifBody,
          href: `/repairs/${ticketId}`,
        },
      });
    }
  });

  // Email is best-effort — sendEmail never throws and no-ops when
  // email isn't configured (no Gmail or Resend settings).
  if (ticket.customer?.email && !backdated) {
    await sendEmail({
      to: ticket.customer.email,
      subject: notifTitle,
      heading: `Your ${deviceName} is ${headline}.`,
      details: [
        { label: "Repair", value: ticket.ticketNumber },
        { label: "Device", value: hasDevice ? deviceName : "" },
        { label: "Issue", value: ticket.issueTitle },
        { label: "Status", value: statusLabel(status as TicketStatus) },
      ],
      lines: [`Hi ${ticket.customer.name},`, message],
      cta: {
        label: "Track your repair",
        url: `${SITE_URL}/repairs/${ticketId}`,
      },
    });
  }

  revalidatePath(`/admin/tickets/${ticketId}`);
  revalidatePath("/admin/tickets");
  revalidatePath("/admin");
  revalidatePath(`/repairs/${ticketId}`);
  revalidatePath("/dashboard");
  return { success: true };
}

// ── Admin: one-tap next step, and its undo ───────────────────────

export type MoveResult =
  | { ok: true; from: TicketStatus; to: TicketStatus }
  | { ok: false; error: string };

/**
 * The Board and Today buttons: move a repair to `status` in one tap, going
 * through the same path as the status form (timeline entry, customer
 * notification and email). Returns the status it came from so the button can
 * offer Undo. "Send price" also saves the quoted price.
 */
const stepPartsSchema = z.array(partEntrySchema).max(40);
const stepBillItemsSchema = z
  .array(
    z.object({
      label: z.string().trim().min(1).max(100),
      qty: z.coerce.number().int().min(1).max(999),
      unitPrice: z.coerce.number().min(0).max(100_000_000),
      warranty: z.string().trim().max(40).optional(),
      cover: z.string().trim().max(40).optional(),
    }),
  )
  .max(40);

/** A bill line from Mark ready, with the part's warranty if it has one. */
export type StepBillItem = { label: string; qty: number; unitPrice: number; warranty?: string; cover?: string };

/** What the step windows need to show: the repair's parts, prices and the usual markup. */
export type StepContext = {
  parts: PartEntry[];
  quoted: number | null;
  finalCost: number | null;
  markupPercent: number;
  /** Time taken, if already saved (e.g. "2 hours"). */
  duration: string | null;
  /** Parts left out when putting the device back together, e.g. "3 screws". */
  forgottenParts: string | null;
  /** What was done, if already written. */
  solution: string | null;
  /** One-tap answers to "What did you do?", from Settings. */
  commonFixes: string[];
  /** Warranty choices for a part and the hidden % each adds to its price. */
  warrantyAddons: { label: string; percent: number }[];
  hasBill: boolean;
};

export async function stepContext(ticketId: string): Promise<StepContext | null> {
  if (!(await actionPermission("repair:write"))) return null;
  const [ticket, shop] = await Promise.all([
    prisma.repairTicket.findUnique({
      where: { id: ticketId },
      select: { parts: true, estimatedCost: true, finalCost: true, billItems: true, duration: true, forgottenParts: true, solution: true },
    }),
    getShopInfo(),
  ]);
  if (!ticket) return null;
  return {
    parts: parseParts(ticket.parts),
    quoted: ticket.estimatedCost ? Number(ticket.estimatedCost) : null,
    finalCost: ticket.finalCost ? Number(ticket.finalCost) : null,
    markupPercent: shop.markupPercent,
    duration: ticket.duration,
    forgottenParts: ticket.forgottenParts,
    solution: ticket.solution,
    commonFixes: shop.commonFixes,
    warrantyAddons: [
      { label: "1 month", percent: shop.warrantyAddon1 },
      { label: "2 months", percent: shop.warrantyAddon2 },
      { label: "3 months", percent: shop.warrantyAddon3 },
    ],
    hasBill: Array.isArray(ticket.billItems) && ticket.billItems.length > 0,
  };
}

/**
 * For the Picked up window: what the bill comes to, what has been paid and
 * what is still owed, so the shop can record the payment at handover.
 */
export async function pickupBalance(
  ticketId: string,
): Promise<{ total: number; paid: number; balance: number; canRecord: boolean; notes: string | null } | null> {
  const user = await actionPermission("repair:write");
  if (!user) return null;
  const [result, ticket] = await Promise.all([
    fetchBillTicket(ticketId),
    prisma.repairTicket.findUnique({ where: { id: ticketId }, select: { adminNotes: true } }),
  ]);
  if (!result) return null;
  const bill = computeBill(result.bill);
  return {
    total: bill.total,
    paid: bill.paidTotal,
    balance: bill.balance,
    canRecord: can(user, "bill:write"),
    notes: ticket?.adminNotes ?? null,
  };
}

export async function moveTicket(input: {
  ticketId: string;
  status: TicketStatus;
  estimatedCost?: number;
  /** Comment for the timeline and the customer; empty keeps the usual message. */
  note?: string;
  /** Replaces the repair's own parts list (names, costs, suppliers). */
  parts?: PartEntry[];
  /** The price worked out at Mark ready. */
  finalCost?: number;
  /** Bill lines from Mark ready; saved as the repair's bill. */
  billItems?: StepBillItem[];
  /** Diagnosed: what was found, written on the Diagnosing step. */
  diagnosis?: string;
  /** The day the step happened (YYYY-MM-DD) when entered late; empty means now. */
  at?: string;
  /** Mark ready: how long the repair took, e.g. "2 hours". */
  duration?: string;
  /** Mark ready: parts left out, e.g. "3 screws"; empty clears it. */
  forgottenParts?: string;
  /** Picked up: added to the repair's private notes & lessons. */
  addNote?: string;
  /** Mark ready: what was done; empty clears it. */
  solution?: string;
}): Promise<MoveResult> {
  if (!(await actionPermission("repair:write"))) {
    return { ok: false, error: "Not authorized." };
  }
  const ticket = await prisma.repairTicket.findUnique({
    where: { id: input.ticketId },
    select: { status: true },
  });
  if (!ticket) return { ok: false, error: "Repair not found." };
  if (isRewind(ticket.status, input.status)) {
    return { ok: false, error: "This repair has already moved on. Refresh the page." };
  }
  if (input.status !== "CANCELLED" && (await pausedForExtraWork(input.ticketId))) {
    return { ok: false, error: PAUSED_MESSAGE };
  }
  // Check a late step's day before saving anything else.
  const timing = await stepInstant(input.ticketId, input.at);
  if ("error" in timing) return { ok: false, error: timing.error };

  if (input.estimatedCost !== undefined) {
    const price = Number(input.estimatedCost);
    if (!Number.isFinite(price) || price < 0) {
      return { ok: false, error: "Enter a price of 0 or more." };
    }
    await prisma.repairTicket.update({
      where: { id: input.ticketId },
      data: { estimatedCost: Math.round(price) },
    });
  }

  if (input.parts !== undefined) {
    const parts = stepPartsSchema.safeParse(input.parts);
    if (!parts.success) return { ok: false, error: "Check the parts: each needs a name, and costs must be 0 or more." };
    const existing = await prisma.repairTicket.findUnique({
      where: { id: input.ticketId },
      select: { partsCost: true, issues: { select: { parts: true } } },
    });
    await prisma.repairTicket.update({
      where: { id: input.ticketId },
      data: partsColumns(
        parts.data.map((p) => ({
          part: p.part,
          ...(p.supplier ? { supplier: p.supplier } : {}),
          ...(p.cost !== undefined ? { cost: p.cost } : {}),
        })),
        {
          issuePartsCost: issuePartsCostOf(existing?.issues ?? []),
          existingPartsCost: null,
        },
      ),
    });
  }

  if (input.solution !== undefined) {
    const solution = input.solution.trim().slice(0, 2000);
    await prisma.repairTicket.update({
      where: { id: input.ticketId },
      data: { solution: solution || null },
    });
  }

  if (input.forgottenParts !== undefined) {
    const forgottenParts = input.forgottenParts.trim().slice(0, 200);
    await prisma.repairTicket.update({
      where: { id: input.ticketId },
      data: { forgottenParts: forgottenParts || null },
    });
  }

  const addNote = input.addNote?.trim().slice(0, 2000);
  if (addNote) {
    const current = await prisma.repairTicket.findUnique({
      where: { id: input.ticketId },
      select: { adminNotes: true },
    });
    const before = current?.adminNotes?.trim();
    await prisma.repairTicket.update({
      where: { id: input.ticketId },
      // The edit form allows 4,000 characters, so stay within that.
      data: { adminNotes: (before ? `${before}\n\n${addNote}` : addNote).slice(0, 4000) },
    });
  }

  if (input.duration !== undefined) {
    const duration = input.duration.trim().slice(0, 60);
    await prisma.repairTicket.update({
      where: { id: input.ticketId },
      data: { duration: duration || null },
    });
  }

  if (input.finalCost !== undefined) {
    const finalCost = Number(input.finalCost);
    if (!Number.isFinite(finalCost) || finalCost < 0) return { ok: false, error: "Enter a price of 0 or more." };
    const items = stepBillItemsSchema.safeParse(input.billItems ?? []);
    if (!items.success) return { ok: false, error: "Check the price lines." };
    await prisma.repairTicket.update({
      where: { id: input.ticketId },
      data: {
        finalCost: Math.round(finalCost * 100) / 100,
        ...(items.data.length > 0
          ? {
              billItems: items.data.map((i) => ({
                label: i.label,
                qty: i.qty,
                unitPrice: Math.round(i.unitPrice * 100) / 100,
                amount: Math.round(i.qty * i.unitPrice * 100) / 100,
                ...(i.warranty ? { warranty: i.warranty, ...(i.cover ? { cover: i.cover } : {}) } : {}),
              })),
            }
          : {}),
      },
    });
  }

  const form = new FormData();
  form.set("ticketId", input.ticketId);
  form.set("status", input.status);
  if (input.note?.trim()) form.set("note", input.note.trim().slice(0, 500));
  if (input.at) form.set("at", input.at);
  const result = await updateTicketStatus(null, form);
  if (!result?.success) {
    return { ok: false, error: result?.error ?? "Could not update the repair." };
  }
  // Diagnosed: the Diagnosing step on the timeline now says what was found.
  const diagnosis = input.diagnosis?.trim().slice(0, 500);
  if (diagnosis && ticket.status === "DIAGNOSING") {
    const entry = await prisma.statusUpdate.findFirst({
      where: { ticketId: input.ticketId, status: "DIAGNOSING" },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });
    if (entry) {
      await prisma.statusUpdate.update({ where: { id: entry.id }, data: { note: diagnosis } });
    }
  }
  return { ok: true, from: ticket.status, to: input.status };
}

/**
 * Undo for a one-tap move: steps the repair back to `to`. Uses the rewind
 * path, so the timeline entry just added is removed and the customer gets no
 * new message (an email that already went out cannot be recalled).
 */
export async function undoTicketMove(input: {
  ticketId: string;
  to: TicketStatus;
}): Promise<MoveResult> {
  if (!(await actionPermission("repair:write"))) {
    return { ok: false, error: "Not authorized." };
  }
  const ticket = await prisma.repairTicket.findUnique({
    where: { id: input.ticketId },
    select: { status: true },
  });
  if (!ticket) return { ok: false, error: "Repair not found." };
  if (!isRewind(ticket.status, input.to)) {
    return { ok: false, error: "Nothing to undo — the repair has changed since." };
  }
  const form = new FormData();
  form.set("ticketId", input.ticketId);
  form.set("status", input.to);
  const result = await updateTicketStatus(null, form);
  if (!result?.success) {
    return { ok: false, error: result?.error ?? "Could not undo." };
  }
  return { ok: true, from: ticket.status, to: input.to };
}

// ── Admin: the customer's name and phone on a repair ─────────────

const contactSchema = z.object({
  ticketId: z.string().min(1),
  customerName: optionalText(120),
  customerPhone: optionalText(30),
});

export async function updateTicketContact(
  _prev: TicketFormState,
  formData: FormData,
): Promise<TicketFormState> {
  if (!(await actionPermission("repair:write"))) {
    return { error: "Not authorized." };
  }
  const parsed = contactSchema.safeParse({
    ticketId: formData.get("ticketId"),
    customerName: formData.get("customerName"),
    customerPhone: formData.get("customerPhone"),
  });
  if (!parsed.success) {
    return { fieldErrors: parsed.error.flatten().fieldErrors };
  }
  const { ticketId, customerName, customerPhone } = parsed.data;

  const ticket = await prisma.repairTicket.findUnique({
    where: { id: ticketId },
    select: { customerId: true },
  });
  if (!ticket) return { error: "Repair not found." };
  // A walk-in is known only by the name typed here, so it cannot be blank.
  if (!ticket.customerId && !customerName) {
    return { fieldErrors: { customerName: ["Enter the customer's name."] } };
  }
  const badPhone = phoneError(customerPhone);
  if (badPhone) return { fieldErrors: { customerPhone: [badPhone] } };

  await prisma.repairTicket.update({
    where: { id: ticketId },
    data: {
      ...(ticket.customerId ? {} : { customerName: customerName ?? null }),
      customerPhone: customerPhone ?? null,
    },
  });

  revalidatePath(`/admin/tickets/${ticketId}`);
  revalidatePath("/admin/tickets");
  revalidatePath("/admin");
  return { success: true };
}

// ── Admin: delete a repair record ────────────────────────────────

export async function deleteTicket(
  _prev: TicketFormState,
  formData: FormData,
): Promise<TicketFormState> {
  const actor = await actionPermission("repair:delete");
  if (!actor) return { error: "Not authorized." };

  const ticketId = formData.get("ticketId");
  if (typeof ticketId !== "string") return { error: "Invalid ticket." };

  const ticket = await prisma.repairTicket.findUnique({
    where: { id: ticketId },
    select: {
      id: true,
      ticketNumber: true,
      customerId: true,
      brand: true,
      model: true,
      finalCost: true,
      paidAmount: true,
    },
  });
  if (!ticket) return { error: "Ticket not found." };

  await prisma.$transaction(async (tx) => {
    await tx.repairTicket.delete({ where: { id: ticketId } });
    if (ticket.customerId) {
      await syncCompletedRepairs(tx, ticket.customerId);
    }
    await logAudit(tx, actor, "ticket.delete", "RepairTicket", ticket.id, {
      ticketNumber: ticket.ticketNumber,
      deviceName: [ticket.brand, ticket.model].filter(Boolean).join(" ") || null,
      customerId: ticket.customerId,
      finalCost: ticket.finalCost ? Number(ticket.finalCost) : null,
      paidAmount: ticket.paidAmount ? Number(ticket.paidAmount) : null,
    });
  });

  revalidatePath("/admin/tickets");
  revalidatePath("/admin");
  revalidatePath("/admin/notes");
  redirect("/admin/tickets");
}

// ── Issue during repair (damage/dispute flow) ────────────────────
//
// The shop reports that something went wrong while the device was in its
// hands ("we cracked the back glass"), together with an optional fix it can
// do free of charge. The customer then decides:
//   accept + fix exists  → repair continues at no extra charge
//   decline (or no fix)  → repair is cancelled with a refund for the damage
// An admin can record the decision on the customer's behalf (walk-ins,
// phone calls).

const reportIssueSchema = z.object({
  ticketId: z.string().min(1),
  note: z
    .string()
    .trim()
    .min(5, "Describe what happened (at least 5 characters).")
    .max(2000),
  solution: z
    .string()
    .trim()
    .max(2000)
    .optional()
    .or(z.literal(""))
    .transform((v) => v || undefined),
});

export async function reportRepairIssue(
  _prev: TicketFormState,
  formData: FormData,
): Promise<TicketFormState> {
  if (!(await actionPermission("repair:issue"))) {
    return { error: "Not authorized." };
  }

  const parsed = reportIssueSchema.safeParse({
    ticketId: formData.get("ticketId"),
    note: formData.get("note"),
    solution: formData.get("solution"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }
  const { ticketId, note, solution } = parsed.data;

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
      extraWork: { where: { status: { in: OPEN_EXTRA_WORK } }, take: 1, select: { id: true } },
    },
  });
  if (!ticket) return { error: "Ticket not found." };
  if (ticket.extraWork.length > 0) {
    return { error: "Finish the other problem you found (on this repair) first." };
  }
  if (!ISSUE_REPORTABLE_STATUSES.includes(ticket.status)) {
    return { error: "Issues can only be reported while the device is at the shop." };
  }
  // Only one open question at a time — otherwise the customer would face two
  // competing accept/decline choices on the same repair.
  if (ticket.issues.length > 0) {
    return { error: "An issue is already awaiting the customer's decision." };
  }

  const deviceName = [ticket.brand, ticket.model].filter(Boolean).join(" ") || "device";
  const decisionLine = solution
    ? `We can fix it free of charge: ${solution} — accept to continue, or decline to cancel the repair with a refund for the damage.`
    : "Unfortunately there is no way to fix this. We're sorry — we'll cancel the repair and refund you for the damage.";

  await prisma.$transaction(async (tx) => {
    await tx.repairIssue.create({
      data: {
        ticketId,
        status: "PENDING",
        note,
        solution: solution ?? null,
      },
    });
    // A fresh issue reopens the question of a refund.
    await tx.repairTicket.update({
      where: { id: ticketId },
      data: { refunded: false },
    });
    if (ticket.customerId) {
      await tx.notification.create({
        data: {
          userId: ticket.customerId,
          title: `Issue with your ${deviceName} (${ticket.ticketNumber}) — your decision needed`,
          body: `${note} ${decisionLine}`,
          href: `/repairs/${ticketId}`,
        },
      });
    }
  });

  if (ticket.customer?.email) {
    await sendEmail({
      to: ticket.customer.email,
      subject: `Issue with your ${deviceName} (${ticket.ticketNumber}) — your decision needed`,
      heading: `An issue occurred with your ${deviceName}.`,
      details: [
        { label: "Repair", value: ticket.ticketNumber },
        { label: "What happened", value: note },
        ...(solution
          ? [{ label: "Proposed fix (free of charge)", value: solution }]
          : []),
      ],
      lines: [
        `Hi ${ticket.customer.name},`,
        `While working on your ${deviceName}, something went wrong on our side: ${note}`,
        decisionLine,
        "Please open your repair page to make your choice.",
      ],
      cta: { label: "Review & decide", url: `${SITE_URL}/repairs/${ticketId}` },
    });
  }

  revalidatePath(`/admin/tickets/${ticketId}`);
  revalidatePath("/admin/tickets");
  revalidatePath(`/repairs/${ticketId}`);
  revalidatePath("/dashboard");
  return { success: true };
}

// Reverse a decision that was recorded by mistake (wrong button, customer
// changed their mind before the device left, a phone-call decision logged
// against the wrong ticket). The issue goes back to PENDING so the choice
// is the customer's again; undoing a cancellation also reopens the repair
// at the step it was cancelled from. Admin-only — the customer's own
// confirmation dialog tells them their decision is final.
export async function undoRepairIssueDecision(
  _prev: TicketFormState,
  formData: FormData,
): Promise<TicketFormState> {
  const actor = await actionPermission("repair:issue-resolve");
  if (!actor) return { error: "Not authorized." };

  const issueId = formData.get("issueId");
  if (typeof issueId !== "string") return { error: "Invalid issue." };

  const issue = await prisma.repairIssue.findUnique({
    where: { id: issueId },
    include: {
      ticket: {
        select: {
          id: true,
          ticketNumber: true,
          customerId: true,
          brand: true,
          model: true,
          statusUpdates: {
            orderBy: { createdAt: "desc" },
            select: { id: true, status: true },
          },
          issues: {
            where: { status: "PENDING" },
            select: { id: true },
          },
        },
      },
    },
  });
  if (!issue) return { error: "Issue not found." };
  if (issue.status !== "ACCEPTED" && issue.status !== "DECLINED") {
    return { error: "There's no decision to undo." };
  }
  // Reopening this one would leave two issues awaiting a decision.
  if (issue.ticket.issues.some((i) => i.id !== issueId)) {
    return {
      error: "Another issue is already awaiting the customer's decision.",
    };
  }

  const ticket = issue.ticket;
  const wasDeclined = issue.status === "DECLINED";
  // Undoing a decline reopens the repair: drop the cancellation entry and
  // restore the milestone the ticket sat at before it (same "how far did we
  // get" logic the stepper uses for cancelled tickets).
  const cancelEntry = wasDeclined
    ? ticket.statusUpdates.find((u) => u.status === "CANCELLED")
    : null;
  const restoreStatus = wasDeclined
    ? (ticket.statusUpdates.find((u) => u.status !== "CANCELLED")?.status ??
      "RECEIVED")
    : null;

  const deviceName =
    [ticket.brand, ticket.model].filter(Boolean).join(" ") || "device";

  await prisma.$transaction(async (tx) => {
    await tx.repairIssue.update({
      where: { id: issueId },
      data: { status: "PENDING", resolvedAt: null },
    });
    await tx.repairTicket.update({
      where: { id: ticket.id },
      data: {
        ...(wasDeclined ? { refunded: false } : {}),
        ...(restoreStatus ? { status: restoreStatus } : {}),
      },
    });
    if (cancelEntry) {
      await tx.statusUpdate.delete({ where: { id: cancelEntry.id } });
    }
    if (ticket.customerId) {
      await syncCompletedRepairs(tx, ticket.customerId);
      await tx.notification.create({
        data: {
          userId: ticket.customerId,
          title: `The decision on your ${deviceName} (${ticket.ticketNumber}) has been reopened`,
          body: wasDeclined
            ? "We've reversed the cancellation — please review the issue and choose again."
            : "We've reversed the recorded decision — please review the issue and choose again.",
          href: `/repairs/${ticket.id}`,
        },
      });
    }
    await logAudit(
      tx,
      actor,
      "repairIssue.undoDecision",
      "RepairIssue",
      issueId,
      { ticketNumber: ticket.ticketNumber, wasDeclined },
    );
  });

  revalidatePath(`/admin/tickets/${ticket.id}`);
  revalidatePath("/admin/tickets");
  revalidatePath("/admin");
  revalidatePath(`/repairs/${ticket.id}`);
  revalidatePath("/dashboard");
  revalidatePath("/track");
  return { success: true };
}

// Withdraw an issue that's still awaiting the customer — reported in error,
// or sorted out in person before they answered. The record is deleted
// outright so it also leaves the timeline; the customer is told, since they
// may already have seen the alert and be worrying about their device.
export async function withdrawRepairIssue(
  _prev: TicketFormState,
  formData: FormData,
): Promise<TicketFormState> {
  const actor = await actionPermission("repair:issue-resolve");
  if (!actor) return { error: "Not authorized." };

  const issueId = formData.get("issueId");
  if (typeof issueId !== "string") return { error: "Invalid issue." };

  const issue = await prisma.repairIssue.findUnique({
    where: { id: issueId },
    include: {
      ticket: {
        select: {
          id: true,
          ticketNumber: true,
          customerId: true,
          brand: true,
          model: true,
        },
      },
    },
  });
  if (!issue) return { error: "Issue not found." };
  if (issue.status !== "PENDING") {
    return {
      error: "Only an issue still awaiting the customer can be withdrawn.",
    };
  }

  const ticket = issue.ticket;
  const deviceName =
    [ticket.brand, ticket.model].filter(Boolean).join(" ") || "device";

  await prisma.$transaction(async (tx) => {
    await tx.repairIssue.delete({ where: { id: issueId } });
    if (ticket.customerId) {
      await tx.notification.create({
        data: {
          userId: ticket.customerId,
          title: `Update on your ${deviceName} (${ticket.ticketNumber}) — the reported issue has been withdrawn`,
          body: "Please disregard our earlier message: there's no decision for you to make, and your repair continues as normal.",
          href: `/repairs/${ticket.id}`,
        },
      });
    }
    await logAudit(tx, actor, "repairIssue.withdraw", "RepairIssue", issueId, {
      ticketNumber: ticket.ticketNumber,
    });
  });

  revalidatePath(`/admin/tickets/${ticket.id}`);
  revalidatePath("/admin/tickets");
  revalidatePath("/admin");
  revalidatePath(`/repairs/${ticket.id}`);
  revalidatePath("/dashboard");
  revalidatePath("/track");
  return { success: true };
}

const respondIssueSchema = z.object({
  issueId: z.string().min(1),
  decision: z.enum(["accept", "decline"]),
});

export async function respondRepairIssue(
  _prev: TicketFormState,
  formData: FormData,
): Promise<TicketFormState> {
  const user = await actionUser();
  if (!user) return { error: "Not authorized." };

  const parsed = respondIssueSchema.safeParse({
    issueId: formData.get("issueId"),
    decision: formData.get("decision"),
  });
  if (!parsed.success) return { error: "Invalid request." };
  const { issueId, decision } = parsed.data;

  const issue = await prisma.repairIssue.findUnique({
    where: { id: issueId },
    include: {
      ticket: {
        select: {
          id: true,
          status: true,
          ticketNumber: true,
          customerId: true,
          brand: true,
          model: true,
        },
      },
    },
  });
  if (!issue) return { error: "Issue not found." };

  const ticket = issue.ticket;
  const onBehalf = can(user, "repair:issue-resolve");
  if (!onBehalf && ticket.customerId !== user.id) {
    return { error: "Not authorized." };
  }
  if (issue.status !== "PENDING") {
    return { error: "This issue has already been decided." };
  }

  const deviceName = [ticket.brand, ticket.model].filter(Boolean).join(" ") || "device";
  // "Accept" only continues the repair when there IS a fix to accept —
  // with no fix on the table, the only outcome is cancellation + refund.
  const continueRepair = decision === "accept" && !!issue.solution;

  const admins = await prisma.user.findMany({
    where: { role: "ADMIN" },
    select: { id: true },
  });

  if (continueRepair) {
    await prisma.$transaction(async (tx) => {
      await tx.repairIssue.update({
        where: { id: issueId },
        data: { status: "ACCEPTED", resolvedAt: new Date() },
      });
      if (admins.length > 0) {
        await tx.notification.createMany({
          data: admins.map((a) => ({
            userId: a.id,
            title: `${ticket.ticketNumber}: customer accepted the free fix — continue the repair`,
            body: issue.solution ?? "",
            href: `/admin/tickets/${ticket.id}`,
          })),
        });
      }
      if (ticket.customerId) {
        await tx.notification.create({
          data: {
            userId: ticket.customerId,
            title: `We're fixing the issue on your ${deviceName} (${ticket.ticketNumber}) — free of charge`,
            body: "Thanks for your patience — the repair continues at no extra cost to you.",
            href: `/repairs/${ticket.id}`,
          },
        });
      }
    });
  } else {
    await prisma.$transaction(async (tx) => {
      await tx.repairIssue.update({
        where: { id: issueId },
        data: { status: "DECLINED", resolvedAt: new Date() },
      });
      await tx.repairTicket.update({
        where: { id: ticket.id },
        data: { refunded: true, status: "CANCELLED" },
      });
      await tx.statusUpdate.create({
        data: {
          ticketId: ticket.id,
          status: "CANCELLED",
          note: `Cancelled due to an issue during the repair — a refund for the damage will be issued. Issue: ${issue.note}`.slice(
            0,
            500,
          ),
        },
      });
      if (ticket.customerId) {
        await syncCompletedRepairs(tx, ticket.customerId);
        await tx.notification.create({
          data: {
            userId: ticket.customerId,
            title: `Your ${deviceName} (${ticket.ticketNumber}) repair was cancelled — refund on its way`,
            body: "We're sorry about the issue. We'll refund you for the damage.",
            href: `/repairs/${ticket.id}`,
          },
        });
      }
      if (admins.length > 0) {
        await tx.notification.createMany({
          data: admins.map((a) => ({
            userId: a.id,
            title: `${ticket.ticketNumber}: repair cancelled over the issue — refund the customer`,
            body: issue.note,
            href: `/admin/tickets/${ticket.id}`,
          })),
        });
      }
      // Logged regardless of who declined — the customer on their own issue,
      // or staff recording it on their behalf — because "where's the refund"
      // has to stay answerable either way.
      await logAudit(tx, user, "repairIssue.declined", "RepairIssue", issueId, {
        ticketNumber: ticket.ticketNumber,
        onBehalf,
      });
    });
  }

  revalidatePath(`/admin/tickets/${ticket.id}`);
  revalidatePath("/admin/tickets");
  revalidatePath("/admin");
  revalidatePath(`/repairs/${ticket.id}`);
  revalidatePath("/dashboard");
  revalidatePath("/track");
  return { success: true };
}

/**
 * Hides repairs from the active list (a device never collected, a job the
 * customer walked away from) or brings them back. Archived repairs keep their
 * step, bill and history, and are listed under Repairs > Archived.
 */
export async function setTicketsArchived(input: {
  ticketIds: string[];
  archived: boolean;
}): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  const actor = await actionPermission("repair:write");
  if (!actor) return { ok: false, error: "Not authorized." };
  const ids = [...new Set(input.ticketIds)].filter((id) => typeof id === "string").slice(0, 200);
  if (ids.length === 0) return { ok: false, error: "Pick at least one repair." };

  const count = await prisma.$transaction(async (tx) => {
    const res = await tx.repairTicket.updateMany({
      where: { id: { in: ids }, archivedAt: input.archived ? null : { not: null } },
      data: { archivedAt: input.archived ? new Date() : null },
    });
    for (const id of ids) {
      await logAudit(tx, actor, input.archived ? "ticket.archive" : "ticket.unarchive", "RepairTicket", id, {});
    }
    return res.count;
  });
  revalidatePath("/admin/tickets");
  revalidatePath("/admin");
  return { ok: true, count };
}
