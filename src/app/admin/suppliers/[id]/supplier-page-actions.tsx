"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SupplierDialog } from "@/components/suppliers/supplier-dialog";
import { startNavProgress } from "@/components/nav-progress";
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
      startNavProgress();
      router.push("/admin/suppliers");
    });
  };

  return (
    <>
      <div className="flex shrink-0 gap-1.5">
        <Button variant="secondary" className="px-3" onClick={() => setOpen(true)} aria-label={`Edit ${supplier.name}`}>
          <Pencil /> <span className="hidden sm:inline">Edit</span>
        </Button>
        {canDelete ? (
          <Button
            variant="ghost"
            className="px-3 text-destructive hover:bg-destructive/10 hover:text-destructive"
            disabled={pending}
            onClick={remove}
            aria-label={`Delete ${supplier.name}`}
          >
            {pending ? <Loader2 className="animate-spin" /> : <Trash2 />} <span className="hidden sm:inline">{pending ? "Deleting…" : "Delete"}</span>
          </Button>
        ) : null}
      </div>
      <SupplierDialog open={open} onOpenChange={setOpen} supplier={supplier} onSaved={() => router.refresh()} />
    </>
  );
}
