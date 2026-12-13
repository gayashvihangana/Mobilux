import { cache } from "react";
import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";
import { BANK_DETAILS, SHOP, WARRANTY_DAYS } from "@/lib/config";
import {
  DEFAULT_COMMON_FIXES,
  DEFAULT_COMMON_PROBLEMS,
  DEFAULT_MSG_LINK,
  DEFAULT_MSG_READY,
  parseWeekHours,
  type DayHours,
} from "@/lib/settings-shared";

export * from "@/lib/settings-shared";
import { DEFAULT_BILL_SHOW, resolveBillShow, type BillShow } from "@/lib/bill";

export const PHONES_VISIBLE_KEY = "phones_storefront_visible";

// Whether the home-page testimonial rail is shown. Defaults to on — the
// section hides itself anyway when there is nothing approved to show.
export const TESTIMONIALS_VISIBLE_KEY = "testimonials_section_visible";

// The bill field show/hide choices carried over to the NEXT bill — saved
// every time a bill is generated, so the shop sets its layout once and new
// bills open the same way. A bill that already has its own billShow keeps it.
export const BILL_SHOW_DEFAULT_KEY = "bill_show_default";

export async function getDefaultBillShow(): Promise<BillShow> {
  const raw = await getSetting(BILL_SHOW_DEFAULT_KEY);
  if (!raw) return { ...DEFAULT_BILL_SHOW };
  try {
    return resolveBillShow(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_BILL_SHOW };
  }
}

// ── Shop identity ────────────────────────────────────────────────────
// This is the shop's identity everywhere: header logo, footer, browser tab,
// emails, bills, the public tracker. Editable under Admin → Settings; each
// field falls back to the `NEXT_PUBLIC_SHOP_*` build-time value, which in turn
// falls back to a neutral placeholder.
//
// The env vars exist so a fresh install looks right before an owner has saved
// anything. Once they save, the database wins — with no redeploy.
export const SHOP_INFO_KEYS = {
  name: "shop_name",
  tagline: "shop_tagline",
  phone: "shop_phone",
  email: "shop_email",
  address: "shop_address",
  hours: "shop_hours",
  whatsapp: "shop_whatsapp",
  facebookUrl: "shop_facebook_url",
  logoEmoji: "shop_logo_emoji",
  logoUrl: "shop_logo_url",
  accentHue: "shop_accent_hue",
  // Settings page sections added in the UI rebuild (step 6). Read with the
  // rest so they share one cached query.
  weekHours: "shop_hours_week",
  warrantyDays: "repair_warranty_days",
  markupPercent: "repair_markup_percent",
  warrantyAddon1: "repair_warranty_addon_1m",
  warrantyAddon2: "repair_warranty_addon_2m",
  warrantyAddon3: "repair_warranty_addon_3m",
  ticketPrefix: "repair_ticket_prefix",
  commonProblems: "repair_common_problems",
  commonFixes: "repair_common_fixes",
  billMessage: "bill_message",
  msgReady: "msg_ready_for_pickup",
  msgLink: "msg_tracking_link",
} as const;

export type ShopInfo = {
  name: string;
  tagline: string;
  phone: string;
  email: string;
  address: string;
  hours: string;
  /** Digits only, international format. Blank hides every WhatsApp button. */
  whatsapp: string;
  /** The shop's Facebook page, a full https link. Blank hides the links. */
  facebookUrl: string;
  /** A single emoji used as the logo mark when there's no uploaded image. */
  logoEmoji: string;
  /** Uploaded logo image. Takes precedence over the emoji. */
  logoUrl: string;
  /**
   * Brand colour as an OKLCH hue angle, 0–360. Only the hue is configurable:
   * lightness and chroma stay tuned per theme, so an owner cannot pick a
   * colour that fails contrast in dark mode. See DEFAULT_ACCENT_HUE.
   */
  accentHue: number;
  /** Opening hours per day, Monday first. `hours` is their one-line summary. */
  weekHours: DayHours[];
  /** Standard warranty on repairs, in days. */
  warrantyDays: number;
  /** Usual markup on a part's cost, used to start the Mark ready price. */
  markupPercent: number;
  /** Hidden % added to a part's price for 1, 2 or 3 months of warranty. */
  warrantyAddon1: number;
  warrantyAddon2: number;
  warrantyAddon3: number;
  /** New repairs are numbered PREFIX-001, PREFIX-002… */
  ticketPrefix: string;
  /** One-tap problems on the new-repair form. */
  commonProblems: string[];
  /** One-tap answers to "What did you do?" at Mark ready. */
  commonFixes: string[];
  /** The thank-you line printed on bills. */
  billMessage: string;
  /** WhatsApp text for "ready for pickup" reminders. */
  msgReady: string;
  /** WhatsApp text for sending the tracking link. */
  msgLink: string;
};

/** The blue the app ships with — matches `--primary` in globals.css. */
export const DEFAULT_ACCENT_HUE = 262;

export function normalizeHue(value: string | number | null | undefined): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return DEFAULT_ACCENT_HUE;
  // Wrap rather than clamp — hue is an angle, so 370 is 10.
  return ((Math.round(n) % 360) + 360) % 360;
}

/** Cache tag for everything derived from the shop-identity settings. */
export const SHOP_INFO_TAG = "shop-info";

// Six settings rows on every render of every page is not acceptable, and this
// is now read by the root layout, the header, the footer, page metadata and
// every email. Two layers:
//
//   unstable_cache — survives across requests, dropped by revalidateTag when
//                    an admin saves (see lib/actions/settings.ts).
//   React cache    — dedupes the repeat calls inside a single render.
const readShopInfo = unstable_cache(
  async (): Promise<ShopInfo> => {
    const rows = await prisma.setting.findMany({
      where: { key: { in: Object.values(SHOP_INFO_KEYS) } },
    });
    const map = new Map(rows.map((r) => [r.key, r.value]));
    return {
      name: map.get(SHOP_INFO_KEYS.name) || SHOP.name,
      tagline: map.get(SHOP_INFO_KEYS.tagline) || SHOP.tagline,
      phone: map.get(SHOP_INFO_KEYS.phone) || SHOP.phone,
      email: map.get(SHOP_INFO_KEYS.email) || SHOP.email,
      address: map.get(SHOP_INFO_KEYS.address) || SHOP.city,
      hours: map.get(SHOP_INFO_KEYS.hours) || SHOP.hours,
      whatsapp: (
        map.get(SHOP_INFO_KEYS.whatsapp) ?? SHOP.whatsapp
      ).replace(/\D/g, ""),
      facebookUrl: map.get(SHOP_INFO_KEYS.facebookUrl) || "",
      logoEmoji: map.get(SHOP_INFO_KEYS.logoEmoji) || "",
      logoUrl: map.get(SHOP_INFO_KEYS.logoUrl) || "",
      accentHue: normalizeHue(
        map.get(SHOP_INFO_KEYS.accentHue) || DEFAULT_ACCENT_HUE,
      ),
      weekHours: parseWeekHours(map.get(SHOP_INFO_KEYS.weekHours)),
      warrantyDays:
        Number.parseInt(map.get(SHOP_INFO_KEYS.warrantyDays) ?? "", 10) ||
        WARRANTY_DAYS,
      markupPercent: (() => {
        const n = Number.parseFloat(map.get(SHOP_INFO_KEYS.markupPercent) ?? "");
        return Number.isFinite(n) && n >= 0 ? n : 50;
      })(),
      warrantyAddon1: percentSetting(map.get(SHOP_INFO_KEYS.warrantyAddon1), 10),
      warrantyAddon2: percentSetting(map.get(SHOP_INFO_KEYS.warrantyAddon2), 15),
      warrantyAddon3: percentSetting(map.get(SHOP_INFO_KEYS.warrantyAddon3), 20),
      ticketPrefix: map.get(SHOP_INFO_KEYS.ticketPrefix) || "REP",
      commonProblems: (() => {
        const list = (map.get(SHOP_INFO_KEYS.commonProblems) ?? "")
          .split("\n")
          .map((p) => p.trim())
          .filter(Boolean);
        return list.length > 0 ? list : DEFAULT_COMMON_PROBLEMS;
      })(),
      commonFixes: (() => {
        const list = (map.get(SHOP_INFO_KEYS.commonFixes) ?? "")
          .split("\n")
          .map((p) => p.trim())
          .filter(Boolean);
        return list.length > 0 ? list : DEFAULT_COMMON_FIXES;
      })(),
      billMessage: map.get(SHOP_INFO_KEYS.billMessage) || "",
      msgReady: map.get(SHOP_INFO_KEYS.msgReady) || DEFAULT_MSG_READY,
      msgLink: map.get(SHOP_INFO_KEYS.msgLink) || DEFAULT_MSG_LINK,
    };
  },
  ["shop-info"],
  { tags: [SHOP_INFO_TAG] },
);

export const getShopInfo = cache(readShopInfo);

/**
 * A wa.me link for the shop's saved number, or null when they haven't set one
 * — callers render nothing rather than a button that opens an empty wa.me/.
 */
export function shopWhatsappLink(
  shop: Pick<ShopInfo, "whatsapp">,
  message?: string,
): string | null {
  if (!shop.whatsapp) return null;
  const base = `https://wa.me/${shop.whatsapp}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}

// Shop bank details — the default "pay to" account shown on unpaid bills.
// Editable by admins under Admin → Settings; falls back to config defaults.
export const SHOP_PAYTO_KEYS = {
  bankName: "shop_bank_name",
  branch: "shop_bank_branch",
  accountName: "shop_account_name",
  accountNumber: "shop_account_number",
} as const;

export type ShopPayTo = {
  bankName: string;
  branch: string;
  accountName: string;
  accountNumber: string;
};

// Full list of the shop's bank accounts. Stored as a JSON array under a
// single setting key; the first account is the default shown on bills.
export const SHOP_BANK_ACCOUNTS_KEY = "shop_bank_accounts";

export type BankAccount = ShopPayTo & { id: string };

// The legacy single-account keys, used as the seed for the accounts list the
// first time an admin hasn't saved any accounts yet (and as the ultimate
// fallback to the config defaults).
async function getLegacyPayTo(): Promise<ShopPayTo> {
  const rows = await prisma.setting.findMany({
    where: { key: { in: Object.values(SHOP_PAYTO_KEYS) } },
  });
  const map = new Map(rows.map((r) => [r.key, r.value]));
  return {
    bankName: map.get(SHOP_PAYTO_KEYS.bankName) || BANK_DETAILS.bankName,
    branch: map.get(SHOP_PAYTO_KEYS.branch) || BANK_DETAILS.branch,
    accountName: map.get(SHOP_PAYTO_KEYS.accountName) || BANK_DETAILS.accountName,
    accountNumber:
      map.get(SHOP_PAYTO_KEYS.accountNumber) || BANK_DETAILS.accountNumber,
  };
}

export async function getShopBankAccounts(): Promise<BankAccount[]> {
  const raw = await getSetting(SHOP_BANK_ACCOUNTS_KEY);
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed
          .filter((a) => a && typeof a === "object")
          .map((a) => ({
            id: String(a.id ?? crypto.randomUUID()),
            bankName: String(a.bankName ?? ""),
            branch: String(a.branch ?? ""),
            accountName: String(a.accountName ?? ""),
            accountNumber: String(a.accountNumber ?? ""),
          }));
      }
    } catch {
      // fall through to the legacy default
    }
  }
  const legacy = await getLegacyPayTo();
  return [{ id: "default", ...legacy }];
}

// The default "pay to" account used on bills — the first account in the list.
export async function getShopPayTo(): Promise<ShopPayTo> {
  const [primary] = await getShopBankAccounts();
  const { bankName, branch, accountName, accountNumber } = primary;
  return { bankName, branch, accountName, accountNumber };
}

export async function getSetting(key: string): Promise<string | null> {
  const row = await prisma.setting.findUnique({ where: { key } });
  return row?.value ?? null;
}

export async function setSetting(key: string, value: string) {
  await prisma.setting.upsert({
    where: { key },
    update: { value },
    create: { key, value },
  });
}

export async function phonesVisible(): Promise<boolean> {
  return (await getSetting(PHONES_VISIBLE_KEY)) === "true";
}

// Unlike phones, this one is opt-out: only an explicit "false" hides it.
export async function testimonialsVisible(): Promise<boolean> {
  return (await getSetting(TESTIMONIALS_VISIBLE_KEY)) !== "false";
}

// A saved percentage, or the fallback when it is missing or not a number.
function percentSetting(raw: string | undefined, fallback: number): number {
  const n = Number.parseFloat(raw ?? "");
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}
