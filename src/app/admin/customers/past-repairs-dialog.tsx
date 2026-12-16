"use client";

import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";
import { History, Link2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { addRepairsToAccount } from "@/lib/actions/tickets";

export type PastRepair = {
  id: string;
  ticketNumber: string;
  device: string;
  issueTitle: string;
  status: string;
  nameOnRepair: string | null;
  date: string;
};

// Repairs with no account that carry this customer's phone number: probably
// theirs from before they signed up. All ticked to start with; the shop
// unticks anything that isn't really this person's, then adds the rest.
export function PastRepairsDialog({
  customer,
  repairs,
}: {
  customer: { id: string; name: string; phone: string };
  repairs: PastRepair[];
}) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(repairs.map((r) => r.id)));
  const [state, formAction, pending] = useActionState(addRepairsToAccount, null);

  useEffect(() => {
    if (state?.success) {
      toast.success(`Added to ${customer.name}'s account.`);
      setOpen(false);
    } else if (state?.error) {
      toast.error(state.error);
    }
  }, [state, customer.name]);

  const toggle = (id: string) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm" variant="secondary" className="h-8 gap-1.5 rounded-full px-3 text-xs">
          <History className="size-3.5" />
          {repairs.length} past repair{repairs.length === 1 ? "" : "s"} found
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add past repairs to {customer.name}&apos;s account</DialogTitle>
          <DialogDescription>
            These repairs have no account and the same phone number as this
            customer ({customer.phone}). Untick any that aren&apos;t theirs.
          </DialogDescription>
        </DialogHeader>
        <form action={formAction} className="space-y-4">
          <input type="hidden" name="userId" value={customer.id} />
          <ul className="max-h-80 space-y-2 overflow-y-auto">
            {repairs.map((r) => (
              <li key={r.id}>
                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3 transition-colors has-[:checked]:border-primary/40 has-[:checked]:bg-primary/[0.05]">
                  <input
                    type="checkbox"
                    name="ticketId"
                    value={r.id}
                    checked={picked.has(r.id)}
                    onChange={() => toggle(r.id)}
                    className="mt-1 size-4 accent-[var(--primary)]"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline justify-between gap-x-2">
                      <span className="font-semibold">
                        {r.device} <span className="font-mono text-xs text-muted-foreground">{r.ticketNumber}</span>
                      </span>
                      <span className="text-xs text-muted-foreground">{r.date}</span>
                    </span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {r.issueTitle} · {r.status}
                      {r.nameOnRepair ? ` · name given: ${r.nameOnRepair}` : ""}
                    </span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
          <DialogFooter>
            <Button type="submit" disabled={pending || picked.size === 0}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />}
              Add {picked.size} to account
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
