"use client";

import { useEffect, useState } from "react";
import { supplierSuggestions } from "@/lib/actions/devices";

// The suppliers the shop has used before, as a browser suggestion list.
// Any Supplier box with list={SUPPLIER_LIST_ID} drops these down as you type,
// and still accepts a new name. Loaded once per page and shared.

export const SUPPLIER_LIST_ID = "mbx-suppliers";

let loaded: Promise<string[]> | null = null;

export function SupplierList() {
  const [names, setNames] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    loaded ??= supplierSuggestions().catch(() => []);
    loaded.then((n) => live && setNames(n));
    return () => {
      live = false;
    };
  }, []);
  return (
    <datalist id={SUPPLIER_LIST_ID}>
      {names.map((n) => (
        <option key={n} value={n} />
      ))}
    </datalist>
  );
}
