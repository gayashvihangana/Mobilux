// Shared by the Suppliers page, its server actions and the repair windows.

/** Part types offered as suggestions; any other name can be typed. */
export const PART_KINDS = [
  "Display",
  "Battery",
  "Charging port",
  "Back cover",
  "Back glass",
  "Camera",
  "Speaker",
  "Microphone",
  "Housing",
  "Other",
] as const;

/** Quality grades a part can come in. */
export const PART_GRADES = ["Original", "OEM", "High copy", "Copy"] as const;

export type SupplierOfferInput = {
  part: string;
  grade?: string | null;
  price?: number | null;
  warranty?: string | null;
  delivery?: string | null;
  notes?: string | null;
};

export type SupplierInput = {
  id?: string;
  name: string;
  contactName?: string | null;
  phone?: string | null;
  whatsapp?: string | null;
  address?: string | null;
  notes?: string | null;
  offers: SupplierOfferInput[];
};

/** A supplier as the browser sees it (prices as numbers). */
export type SupplierView = {
  id: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  whatsapp: string | null;
  address: string | null;
  notes: string | null;
  updatedAt: string;
  offers: {
    id: string;
    part: string;
    grade: string | null;
    price: number | null;
    warranty: string | null;
    delivery: string | null;
    notes: string | null;
  }[];
};

/** One shop that sells a part a repair needs, for the order list. */
export type ShopForPart = {
  supplierId: string;
  supplierName: string;
  phone: string | null;
  whatsapp: string | null;
  part: string;
  grade: string | null;
  price: number | null;
  warranty: string | null;
  delivery: string | null;
};

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * Does a part a supplier sells match a part a repair needs? "Display" matches
 * "Display", "iPhone 13 display" and "Display (OLED)"; a shop listing
 * "Other" is never a match.
 */
export function partMatches(offerPart: string, needed: string): boolean {
  const a = norm(offerPart);
  const b = norm(needed);
  if (!a || !b || a === "other") return false;
  return a === b || b.includes(a) || a.includes(b);
}

export function sameName(a: string, b: string) {
  return norm(a) === norm(b);
}

/** A shop named on past repairs but not on the Suppliers list yet. */
export type RepairShop = {
  name: string;
  /** How many repairs it supplied parts for. */
  repairs: number;
  /** Parts it supplied, with the last price paid (null when none was saved). */
  parts: { part: string; price: number | null }[];
};
