"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Loader2, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { saveSupplier } from "@/lib/actions/suppliers";
import { PART_GRADES, PART_KINDS, type SupplierView } from "@/lib/suppliers";
import { cn } from "@/lib/utils";

// Add or edit a supplier: who they are, how to reach them, and every part
// they sell with its quality, usual price, warranty and delivery time.
// Also opened from a repair when a supplier name is typed that isn't on the
// list yet ("New supplier: add their details?"), where it can be skipped.

type OfferRow = {
  key: number;
  part: string;
  grade: string;
  price: string;
  warranty: string;
  delivery: string;
};

let seq = 0;
const blankOffer = (part = "", price = ""): OfferRow => ({
  key: seq++,
  part,
  grade: "",
  price,
  warranty: "",
  delivery: "",
});

const WARRANTIES = ["No warranty", "7 days", "14 days", "1 month", "3 months", "6 months", "1 year"];
const DELIVERIES = ["Same day", "Next day", "2-3 days", "1 week", "Order only"];

const NUMBER =
  "[appearance:textfield] text-right tabular-nums [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none";

export function SupplierDialog({
  open,
  onOpenChange,
  supplier,
  prefill,
  newFromRepair = false,
  onSaved,
  onSkip,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Edit this supplier; leave out to add a new one. */
  supplier?: SupplierView | null;
  /** For a new one: name and a first part (e.g. from a repair). */
  prefill?: { name?: string; part?: string; price?: number | null };
  /** Opened because a new name was typed on a repair: shows Skip. */
  newFromRepair?: boolean;
  onSaved?: (supplier: SupplierView) => void;
  onSkip?: () => void;
}) {
  const [saving, start] = useTransition();
  const [name, setName] = useState("");
  const [contactName, setContactName] = useState("");
  const [phone, setPhone] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");
  const [offers, setOffers] = useState<OfferRow[]>([blankOffer()]);

  // Fill the form each time it opens.
  useEffect(() => {
    if (!open) return;
    setName(supplier?.name ?? prefill?.name ?? "");
    setContactName(supplier?.contactName ?? "");
    setPhone(supplier?.phone ?? "");
    setWhatsapp(supplier?.whatsapp ?? "");
    setAddress(supplier?.address ?? "");
    setNotes(supplier?.notes ?? "");
    setOffers(
      supplier && supplier.offers.length > 0
        ? supplier.offers.map((o) => ({
            key: seq++,
            part: o.part,
            grade: o.grade ?? "",
            price: o.price != null ? String(o.price) : "",
            warranty: o.warranty ?? "",
            delivery: o.delivery ?? "",
          }))
        : [blankOffer(prefill?.part ?? "", prefill?.price != null ? String(prefill.price) : "")],
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, supplier]);

  const setOffer = (key: number, patch: Partial<OfferRow>) =>
    setOffers((list) => list.map((o) => (o.key === key ? { ...o, ...patch } : o)));

  function submit() {
    const filled = offers.filter((o) => o.part.trim());
    const badPrice = filled.some((o) => o.price.trim() !== "" && !(Number(o.price) >= 0));
    if (badPrice) {
      toast.error("Prices must be 0 or more.");
      return;
    }
    start(async () => {
      const res = await saveSupplier({
        id: supplier?.id,
        name,
        contactName,
        phone,
        whatsapp,
        address,
        notes,
        offers: filled.map((o) => ({
          part: o.part,
          grade: o.grade || null,
          price: o.price.trim() === "" ? null : Number(o.price),
          warranty: o.warranty || null,
          delivery: o.delivery || null,
        })),
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(supplier ? `${res.supplier.name} updated.` : `${res.supplier.name} added to suppliers.`);
      onSaved?.(res.supplier);
      onOpenChange(false);
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (!o && newFromRepair) onSkip?.();
        onOpenChange(o);
      }}
    >
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            // Opened from inside a repair form: don't let this submit it too.
            e.stopPropagation();
            submit();
          }}
        >
          <datalist id="mbx-part-kinds">
            {PART_KINDS.map((k) => (
              <option key={k} value={k} />
            ))}
          </datalist>
          <datalist id="mbx-warranties">
            {WARRANTIES.map((k) => (
              <option key={k} value={k} />
            ))}
          </datalist>
          <datalist id="mbx-deliveries">
            {DELIVERIES.map((k) => (
              <option key={k} value={k} />
            ))}
          </datalist>

          <DialogHeader>
            <DialogTitle>
              {supplier ? `Edit ${supplier.name}` : newFromRepair ? `New supplier: ${prefill?.name ?? ""}` : "Add a supplier"}
            </DialogTitle>
            <DialogDescription>
              {newFromRepair
                ? "This shop isn't on your suppliers list yet. Add their details now so the team can order from them, or skip and add them later."
                : "Who they are, how to reach them, and the parts they sell. Only staff see this."}
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="sup-name">Shop name</Label>
              <Input id="sup-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Pettah Mobile" required autoFocus={!newFromRepair} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sup-contact">
                Contact person <Opt />
              </Label>
              <Input id="sup-contact" value={contactName} onChange={(e) => setContactName(e.target.value)} placeholder="e.g. Nimal" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sup-phone">
                Phone <Opt />
              </Label>
              <Input id="sup-phone" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="07X XXX XXXX" autoFocus={newFromRepair} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sup-wa">
                WhatsApp <Opt />
              </Label>
              <Input id="sup-wa" type="tel" inputMode="tel" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} placeholder="Leave empty if same as phone" />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="sup-address">
                Address <Opt />
              </Label>
              <Input id="sup-address" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="e.g. 2nd Cross Street, Pettah" />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-sm font-medium">Parts they sell</p>
              <p className="text-xs text-muted-foreground">Add a row per quality grade if they sell more than one.</p>
            </div>
            <div className="hidden grid-cols-[1.4fr_1fr_0.9fr_1fr_1fr_2.25rem] gap-2 px-1 text-xs font-bold text-muted-foreground md:grid">
              <span>Part</span>
              <span>Quality</span>
              <span className="text-right">Usual price</span>
              <span>Warranty</span>
              <span>Delivery</span>
              <span />
            </div>
            {offers.map((o) => (
              <div
                key={o.key}
                className="grid grid-cols-2 gap-2 rounded-2xl border border-border p-2 md:grid-cols-[1.4fr_1fr_0.9fr_1fr_1fr_2.25rem] md:rounded-xl md:border-0 md:p-0"
              >
                <Input aria-label="Part" list="mbx-part-kinds" autoComplete="off" value={o.part} onChange={(e) => setOffer(o.key, { part: e.target.value })} placeholder="e.g. Display" className="col-span-2 md:col-span-1" />
                <select
                  aria-label="Quality"
                  value={o.grade}
                  onChange={(e) => setOffer(o.key, { grade: e.target.value })}
                  className={cn("h-11 min-w-0 rounded-xl border border-input bg-background px-3 text-sm", !o.grade && "text-muted-foreground")}
                >
                  <option value="">Quality</option>
                  {PART_GRADES.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
                <Input aria-label="Usual price (LKR)" type="number" inputMode="numeric" min={0} value={o.price} onChange={(e) => setOffer(o.key, { price: e.target.value })} placeholder="LKR" className={NUMBER} />
                <Input aria-label="Warranty" list="mbx-warranties" autoComplete="off" value={o.warranty} onChange={(e) => setOffer(o.key, { warranty: e.target.value })} placeholder="Warranty" />
                <Input aria-label="Delivery time" list="mbx-deliveries" autoComplete="off" value={o.delivery} onChange={(e) => setOffer(o.key, { delivery: e.target.value })} placeholder="Delivery" />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Remove part"
                  className="col-span-2 w-full md:col-span-1 md:w-auto"
                  onClick={() => setOffers((l) => (l.length > 1 ? l.filter((x) => x.key !== o.key) : [blankOffer()]))}
                >
                  <X />
                </Button>
              </div>
            ))}
            <button type="button" onClick={() => setOffers((l) => [...l, blankOffer()])} className="inline-flex min-h-9 items-center gap-1 text-sm font-bold text-primary">
              <Plus className="size-4" /> Add a part
            </button>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sup-notes">
              Notes <Opt />
            </Label>
            <Textarea id="sup-notes" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Best for Samsung displays. Closed Sundays." className="resize-none" />
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="secondary"
              size="lg"
              onClick={() => {
                if (newFromRepair) onSkip?.();
                onOpenChange(false);
              }}
            >
              {newFromRepair ? "Skip for now" : "Cancel"}
            </Button>
            <Button type="submit" size="lg" disabled={saving}>
              {saving ? <Loader2 className="animate-spin" /> : null}
              {supplier ? "Save changes" : "Save supplier"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Opt() {
  return <span className="font-normal text-muted-foreground">(optional)</span>;
}
