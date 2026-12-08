import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth-guard";
import { can } from "@/lib/permissions";
import { listSuppliers, suppliersFromRepairs } from "@/lib/actions/suppliers";
import { partPurchases } from "@/lib/supplier-usage";
import { sameName } from "@/lib/suppliers";
import { SuppliersView } from "./suppliers-view";

export const metadata: Metadata = {
  title: "Suppliers",
};

// The shop's parts suppliers: who sells which part, at what quality, price,
// warranty and delivery time, and how to reach them. Technicians and
// managers keep it up to date; only managers can delete a supplier.
export default async function SuppliersPage() {
  const user = await requirePermission("repair:write");
  const [suppliers, fromRepairs, purchases] = await Promise.all([
    listSuppliers(),
    suppliersFromRepairs(),
    partPurchases(),
  ]);
  // How many repairs each supplier sold parts for, and when they last did.
  const usage: Record<string, { repairs: number; last: string | null }> = {};
  for (const s of suppliers) {
    const mine = purchases.filter((p) => sameName(p.supplier, s.name));
    usage[s.id] = { repairs: new Set(mine.map((p) => p.ticketId)).size, last: mine[0]?.date ?? null };
  }
  return (
    <SuppliersView
      initial={suppliers}
      fromRepairs={fromRepairs}
      usage={usage}
      canDelete={can(user, "repair:delete")}
    />
  );
}
