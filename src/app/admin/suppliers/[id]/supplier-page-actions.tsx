"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SupplierDialog } from "@/components/suppliers/supplier-dialog";
import { deleteSupplier } from "@/lib/actions/suppliers";
import type { SupplierView } from "@/lib/suppliers";

// Edit and Delete on a supplier's own page.
export function SupplierPageActions({ supplier, canDelete }: { supplier: SupplierView; canDelete: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();

  const remove = () => {
    if (!window.confirm(`Delete ${supplier.name} and the parts saved for them? This can't be undone.`)) return;
    start(async () => {
      const res = await deleteSupplier(supplier.id);
      if (!res.ok) {
        toast.error(res.error ?? "Couldn't delete it.");
        return;
      }
      toast.success(`${supplier.name} deleted.`);
      router.push("/admin/suppliers");
    });
  };

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <Pencil /> Edit
      </Button>
      {canDelete ? (
        <Button variant="ghost" className="text-destructive" disabled={pending} onClick={remove}>
          <Trash2 /> Delete
        </Button>
      ) : null}
      <SupplierDialog open={open} onOpenChange={setOpen} supplier={supplier} onSaved={() => router.refresh()} />
    </>
  );
}
