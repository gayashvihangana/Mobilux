"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { MessageCircle, Phone, Store } from "lucide-react";
import { shopsForParts } from "@/lib/actions/suppliers";
import type { ShopForPart } from "@/lib/suppliers";
import { telHref, whatsappHref } from "@/lib/phone";
import { formatLKR } from "@/lib/utils";

// "Where to get it": the suppliers that sell the parts a repair needs, with
// their quality, usual price, warranty and delivery time, and one tap to
// call or WhatsApp them. Shown in the Diagnosed and Part arrived windows.
export function ShopsForParts({ parts, deviceName }: { parts: string[]; deviceName: string }) {
  const key = parts.map((p) => p.trim().toLowerCase()).filter(Boolean).join("|");
  const [shops, setShops] = useState<ShopForPart[] | null>(null);

  useEffect(() => {
    if (!key) {
      setShops([]);
      return;
    }
    let live = true;
    const t = setTimeout(() => {
      shopsForParts(key.split("|")).then((s) => live && setShops(s));
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [key]);

  if (!key || shops === null) return null;

  return (
    <div className="space-y-2 rounded-2xl bg-secondary/50 p-3">
      <p className="flex items-center gap-1.5 text-sm font-bold">
        <Store className="size-4 text-muted-foreground" /> Where to get it
      </p>
      {shops.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No supplier on your list sells this yet.{" "}
          <Link href="/admin/suppliers" target="_blank" className="font-bold text-primary hover:underline">
            Add suppliers
          </Link>
        </p>
      ) : (
        <ul className="max-h-60 space-y-1.5 overflow-y-auto">
          {shops.map((s, i) => {
            const chat = whatsappHref(
              s.whatsapp || s.phone || "",
              `Hi ${s.supplierName}, do you have a ${s.part.toLowerCase()}${s.grade ? ` (${s.grade})` : ""} for a ${deviceName}? Price and when can I get it?`,
            );
            return (
              <li key={`${s.supplierId}-${i}`} className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl bg-card px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold">
                    {s.supplierName}
                    <span className="font-normal text-muted-foreground">
                      {" "}
                      · {s.part}
                      {s.grade ? ` · ${s.grade}` : ""}
                    </span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {[
                      s.price != null ? formatLKR(s.price) : null,
                      s.warranty ? `${s.warranty} warranty` : null,
                      s.delivery,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "No price or warranty saved"}
                  </p>
                </div>
                <div className="flex gap-1.5">
                  {s.phone ? (
                    <a href={telHref(s.phone)} aria-label={`Call ${s.supplierName}`} className="inline-flex h-9 items-center gap-1 rounded-lg bg-secondary px-2.5 text-xs font-bold hover:bg-accent">
                      <Phone className="size-3.5" /> Call
                    </a>
                  ) : null}
                  {chat ? (
                    <a href={chat} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${s.supplierName}`} className="inline-flex h-9 items-center gap-1 rounded-lg bg-success/12 px-2.5 text-xs font-bold text-success hover:bg-success/20">
                      <MessageCircle className="size-3.5" /> WhatsApp
                    </a>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
