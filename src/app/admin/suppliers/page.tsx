import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth-guard";
import { can } from "@/lib/permissions";
import { listSuppliers } from "@/lib/actions/suppliers";
import { SuppliersView } from "./suppliers-view";

export const metadata: Metadata = {
  title: "Suppliers",
};

// The shop's parts suppliers: who sells which part, at what quality, price,
// warranty and delivery time, and how to reach them. Technicians and
// managers keep it up to date; only managers can delete a supplier.
export default async function SuppliersPage() {
  const user = await requirePermission("repair:write");
  const suppliers = await listSuppliers();
  return <SuppliersView initial={suppliers} canDelete={can(user, "repair:delete")} />;
}
