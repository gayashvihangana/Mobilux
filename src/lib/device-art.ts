import type { DeviceType } from "@prisma/client";
import { normaliseDevice } from "@/lib/devices";

// What a device looks like from the front, worked out from its brand and model
// name, so every repair gets a drawing in one style without anyone uploading
// anything. Only the things you notice at a glance are told apart: the
// cut-out at the top of the screen, a home button, a fold, and whether it is
// a phone, tablet, laptop or watch. A model this doesn't know still gets the
// closest likely look for its brand and range.

/** What sits at the top of a phone's screen. */
export type PhoneTop =
  | "island" // pill-shaped Dynamic Island (iPhone 14 Pro and later)
  | "notch" // wide notch (iPhone X to 14, some older Android)
  | "punch" // round hole in the middle
  | "punch-left" // round hole in the corner
  | "drop" // small waterdrop notch
  | "home" // thick top and bottom bezels with a home button
  | "bezel"; // plain top bezel, no cut-out (Sony)

export type DeviceShape =
  | { kind: "phone"; top: PhoneTop; square?: boolean }
  | { kind: "fold" }
  | { kind: "flip" }
  | { kind: "keypad" }
  | { kind: "tablet"; home?: boolean }
  | { kind: "laptop" }
  | { kind: "watch" }
  | { kind: "other" };

export type DeviceRef = {
  deviceType: DeviceType;
  brand: string | null;
  model: string | null;
};

const LAPTOP_WORDS =
  /\b(macbook|matebook|ideapad|thinkpad|legion|vivobook|zenbook|tuf|pavilion|elitebook|probook|victus|omen|inspiron|latitude|vostro|xps|alienware|aspire|nitro|swift|predator|laptop|notebook|chromebook)\b/;
const TABLET_WORDS = /\b(ipad|tab|pad|matepad|tablet)\b/;
const LAPTOP_BRANDS = new Set(["hp", "dell", "acer"]);

/** The number after a name, e.g. 14 in "iPhone 14 Pro". */
function numberAfter(text: string, word: string): number | null {
  const m = text.match(new RegExp(`${word}\\s*(\\d+)`));
  return m ? Number(m[1]) : null;
}

function applePhone(m: string): DeviceShape {
  if (/\bse\b/.test(m) || /iphone\s*[678]\b/.test(m) || /iphone\s*[678]\s*plus/.test(m)) {
    return { kind: "phone", top: "home" };
  }
  if (/\b(x|xs|xr|xs max)\b/.test(m) || /iphone\s*x/.test(m)) return { kind: "phone", top: "notch" };
  const n = numberAfter(m, "iphone");
  if (n == null) return { kind: "phone", top: "island" };
  if (n >= 15) return /\b16e\b/.test(m) ? { kind: "phone", top: "notch" } : { kind: "phone", top: "island" };
  if (n === 14 && /pro/.test(m)) return { kind: "phone", top: "island" };
  if (n >= 10) return { kind: "phone", top: "notch" };
  return { kind: "phone", top: "home" };
}

function androidPhone(brand: string, m: string): DeviceShape {
  const all = `${brand} ${m}`;
  if (/\bfold\b/.test(all)) return { kind: "fold" };
  if (/\bflip\b/.test(all) || /razr/.test(all)) return { kind: "flip" };

  // Keypad phones.
  if (brand === "nokia" && /^(105|106|110|130|150|215|225|2660|3310|8210)\b/.test(m)) {
    return { kind: "keypad" };
  }

  // Samsung: the budget A and M ranges have a waterdrop, the rest a hole.
  if (brand === "samsung" || /galaxy/.test(m)) {
    const ultra = /ultra/.test(m) && /\bs2[2-9]/.test(m);
    const a = m.match(/\b[am]\s*(\d{2})/);
    if (a && Number(a[1]) < 30) return { kind: "phone", top: "drop" };
    return { kind: "phone", top: "punch", square: ultra || /note/.test(m) };
  }

  if (brand === "apple" || /iphone/.test(m)) return applePhone(m);

  if (brand === "sony" || /xperia/.test(m)) return { kind: "phone", top: "bezel", square: true };

  // Budget ranges across brands, nearly all with a waterdrop.
  const budget =
    /\bredmi\s*(\d+[ac]|a\d|9)\b/.test(m) ||
    (brand === "oppo" && /^a\d/.test(m)) ||
    (brand === "vivo" && /^y\d/.test(m)) ||
    (brand === "realme" && /^c\d/.test(m)) ||
    (brand === "huawei" && /^y\d/.test(m)) ||
    (brand === "tecno" && /\b(spark|pop)\b/.test(m)) ||
    (brand === "infinix" && /\bsmart\b/.test(m)) ||
    brand === "nokia" ||
    brand === "itel" ||
    /\bmoto e/.test(m);
  if (budget) return { kind: "phone", top: "drop" };

  // Older flagships from before hole-punch screens.
  if (/\b(p20|nova 3i|mate 20)\b/.test(m)) return { kind: "phone", top: "notch" };
  if (/\b(p30|7t)\b/.test(m)) return { kind: "phone", top: "drop" };
  if (brand === "oneplus" && /\b(8|9)\b/.test(m)) return { kind: "phone", top: "punch-left" };

  // Hole in the corner: Huawei Nova/P40, Realme, Honor X, Infinix, Tecno.
  if (
    (brand === "huawei" && /\b(nova|p40|p50)\b/.test(m)) ||
    brand === "realme" ||
    brand === "honor" ||
    brand === "infinix"
  ) {
    return { kind: "phone", top: "punch-left" };
  }

  return { kind: "phone", top: "punch" };
}

/** The drawing to use for a device. */
export function deviceShape({ deviceType, brand, model }: DeviceRef): DeviceShape {
  const b = normaliseDevice(brand ?? "");
  const m = normaliseDevice(model ?? "");
  const all = `${b} ${m}`;

  if (deviceType === "SMARTWATCH" || /\bwatch\b/.test(all)) return { kind: "watch" };
  if (deviceType === "LAPTOP" || LAPTOP_WORDS.test(all) || (LAPTOP_BRANDS.has(b) && deviceType !== "PHONE")) {
    return { kind: "laptop" };
  }
  if (deviceType === "TABLET" || TABLET_WORDS.test(all)) {
    // iPad (9th gen) and older, and the base iPad before the 10th, have a home button.
    const gen = m.match(/(\d+)(st|nd|rd|th)\s*gen/);
    const home = /ipad/.test(all) && !/(pro|air|mini)/.test(m) && gen != null && Number(gen[1]) < 10;
    return { kind: "tablet", home };
  }
  if (deviceType === "OTHER" && !m) return { kind: "other" };
  if (b === "apple" || /iphone/.test(m)) return applePhone(m);
  return androidPhone(b, m);
}

/** The small brand mark in the middle of a drawn screen. */
export type BrandMark = { kind: "apple" } | { kind: "text"; text: string };

// How each brand writes its own name, e.g. SAMSUNG in capitals and vivo in
// lower case. A brand not listed is shown as typed.
const WORDMARKS: Record<string, string> = {
  samsung: "SAMSUNG",
  xiaomi: "Xiaomi",
  redmi: "Redmi",
  poco: "POCO",
  huawei: "HUAWEI",
  honor: "HONOR",
  oneplus: "OnePlus",
  google: "Google",
  nokia: "NOKIA",
  oppo: "OPPO",
  vivo: "vivo",
  realme: "realme",
  motorola: "motorola",
  sony: "SONY",
  tecno: "TECNO",
  infinix: "Infinix",
  itel: "itel",
  nothing: "Nothing",
  asus: "ASUS",
  lenovo: "Lenovo",
  dell: "DELL",
  hp: "hp",
  acer: "acer",
  msi: "MSI",
  microsoft: "Microsoft",
  zte: "ZTE",
  lg: "LG",
};

export function brandMark({ brand, model }: DeviceRef): BrandMark | null {
  const b = normaliseDevice(brand ?? "");
  const m = normaliseDevice(model ?? "");
  if (b === "apple" || /\b(iphone|ipad|macbook|imac)\b/.test(m)) return { kind: "apple" };
  // Xiaomi's sub-brands carry their own name on the phone.
  if ((b === "xiaomi" || !b) && /^redmi\b/.test(m)) return { kind: "text", text: "Redmi" };
  if ((b === "xiaomi" || !b) && /^poco\b/.test(m)) return { kind: "text", text: "POCO" };
  if (!b) {
    if (/^galaxy\b/.test(m)) return { kind: "text", text: "SAMSUNG" };
    if (/^pixel\b/.test(m)) return { kind: "text", text: "Google" };
    return null;
  }
  const key = b.replace(/\s+/g, "");
  return { kind: "text", text: WORDMARKS[key] ?? (brand ?? "").trim() };
}
