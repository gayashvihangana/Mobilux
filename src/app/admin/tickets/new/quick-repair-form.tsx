"use client";

import { useActionState, useRef, useState } from "react";
import { ChevronDown, Loader2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FieldError } from "@/components/forms/field-error";
import { FormAutosave } from "@/components/forms/form-autosave";
import { adminCreateTicket } from "@/lib/actions/tickets";
import { DEVICE_TYPES } from "@/lib/status";
import { cn } from "@/lib/utils";
import { DeviceFields } from "@/components/forms/device-fields";
import { CustomerFields } from "@/components/forms/customer-fields";

// Fields that render their own error message below.
const SHOWN_FIELDS = new Set([
  "customerName",
  "customerPhone",
  "issueTitle",
  "estimatedCost",
  "receivedAt",
]);

/** Today and yesterday in Colombo, as YYYY-MM-DD. */
function colomboDay(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Colombo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

// Booking a device in: who, what it is, what is wrong and the day it came
// in (today, or earlier when it is entered late), with optional problem
// details. Parts, notes and the rest are added on the repair's own page.
// `compact` is the short version on the Today screen.
export function QuickRepairForm({
  compact = false,
  problems = [],
  openDetails = false,
}: {
  compact?: boolean;
  /** One-tap problems, from Settings > Repairs. */
  problems?: string[];
  /** Start with the Problem details box open. */
  openDetails?: boolean;
}) {
  const [state, formAction, pending] = useActionState(adminCreateTicket, null);
  const problemRef = useRef<HTMLInputElement>(null);
  // Two copies of this form can be on screen at once (the Today card and a
  // dialog), so ids are prefixed to keep each label tied to its own input.
  const id = (name: string) => `${compact ? "quick" : "new"}-${name}`;

  const today = colomboDay();
  const yesterday = colomboDay(-1);
  const [deviceType, setDeviceType] = useState("PHONE");
  const [received, setReceived] = useState(today);
  const [picking, setPicking] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(openDetails);

  // The save action validates the full schema. An error on a field this form
  // does not show would otherwise fail the save without a word.
  const hiddenFieldError = Object.keys(state?.fieldErrors ?? {}).some(
    (field) => !SHOWN_FIELDS.has(field),
  );
  const message =
    state?.error ??
    (hiddenFieldError ? "The repair could not be saved. Try again." : null);

  const chip = (on: boolean) =>
    cn(
      "inline-flex h-10 items-center rounded-full px-4 text-sm font-bold transition-colors",
      on ? "bg-ink text-ink-foreground" : "bg-secondary hover:bg-accent",
    );

  return (
    <form action={formAction} className={cn(compact ? "space-y-3" : "space-y-5")}>
      <FormAutosave
        storageKey={compact ? "quick-repair" : "new-repair-admin"}
        signal={state}
      />
      <input type="hidden" name="deviceType" value={compact ? "PHONE" : deviceType} />
      <input type="hidden" name="status" value="RECEIVED" />
      <input type="hidden" name="receivedAt" value={compact ? "" : received} />

      {message ? (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          <TriangleAlert className="size-4 shrink-0" />
          {message}
        </div>
      ) : null}

      <CustomerFields
        name={{
          id: id("customerName"),
          placeholder: compact ? "Customer name" : "Type a name or pick a customer",
          invalid: !!state?.fieldErrors?.customerName,
        }}
        phone={{
          id: id("customerPhone"),
          placeholder: compact ? "Phone (optional)" : "07X XXX XXXX",
          invalid: !!state?.fieldErrors?.customerPhone,
        }}
      >
        {(fields) => (
          <div className={cn("grid gap-3", !compact && "gap-5 sm:grid-cols-2")}>
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor={id("customerName")} className={cn(compact && "sr-only")}>
                Customer
              </Label>
              {fields.customer}
              <FieldError errors={state?.fieldErrors?.customerName} />
            </div>
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor={id("customerPhone")} className={cn(compact && "sr-only")}>
                Phone number <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              {fields.phone}
              <FieldError errors={state?.fieldErrors?.customerPhone} />
            </div>
          </div>
        )}
      </CustomerFields>

      {compact ? null : (
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">Device type</legend>
          <div className="flex flex-wrap gap-2">
            {DEVICE_TYPES.map((d) => (
              <button
                key={d.value}
                type="button"
                aria-pressed={deviceType === d.value}
                onClick={() => setDeviceType(d.value)}
                className={chip(deviceType === d.value)}
              >
                {d.label}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      <DeviceFields
        brand={{ id: id("brand"), placeholder: compact ? "Brand" : "Type or pick, e.g. Samsung" }}
        model={{ id: id("model"), placeholder: compact ? "Model" : "e.g. Galaxy A32" }}
      >
        {(fields) => (
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor={id("brand")} className={cn(compact && "sr-only")}>
                Brand
              </Label>
              {fields.brand}
            </div>
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor={id("model")} className={cn(compact && "sr-only")}>
                Model
              </Label>
              {fields.model}
            </div>
          </div>
        )}
      </DeviceFields>

      <div className="space-y-2">
        <Label htmlFor={id("issueTitle")} className={cn(compact && "sr-only")}>
          Problem
        </Label>
        <Input
          ref={problemRef}
          id={id("issueTitle")}
          name="issueTitle"
          required
          minLength={3}
          autoComplete="off"
          placeholder={compact ? "Problem" : "e.g. No power after water damage"}
        />
        <FieldError errors={state?.fieldErrors?.issueTitle} />
        {compact ? null : detailsOpen ? (
          <Textarea
            id={id("issueDescription")}
            name="issueDescription"
            rows={3}
            aria-label="Problem details"
            placeholder="Problem details (optional)"
            className="resize-none"
            autoFocus={!openDetails}
          />
        ) : (
          <button
            type="button"
            onClick={() => setDetailsOpen(true)}
            className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
          >
            Problem details (optional) <ChevronDown className="size-4" />
          </button>
        )}
        {compact || problems.length === 0 ? null : (
          <div className="flex flex-wrap gap-2">
            {problems.map((problem) => (
              <Button
                key={problem}
                type="button"
                variant="secondary"
                className="rounded-full"
                onClick={() => {
                  if (problemRef.current) {
                    problemRef.current.value = problem;
                    problemRef.current.focus();
                  }
                }}
              >
                {problem}
              </Button>
            ))}
          </div>
        )}
      </div>

      {compact ? null : (
        <>
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor={id("estimatedCost")}>
                Quoted price (LKR) <span className="text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id={id("estimatedCost")}
                name="estimatedCost"
                type="number"
                inputMode="numeric"
                min={0}
                step="1"
                placeholder="Add after diagnosis"
              />
              <FieldError errors={state?.fieldErrors?.estimatedCost} />
            </div>

            {/* The day it came in: a repair entered late keeps its real date. */}
            <fieldset className="space-y-1.5">
              <legend className="mb-1.5 text-sm font-medium">Received</legend>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  aria-pressed={!picking && received === today}
                  onClick={() => {
                    setPicking(false);
                    setReceived(today);
                  }}
                  className={chip(!picking && received === today)}
                >
                  Today
                </button>
                <button
                  type="button"
                  aria-pressed={!picking && received === yesterday}
                  onClick={() => {
                    setPicking(false);
                    setReceived(yesterday);
                  }}
                  className={chip(!picking && received === yesterday)}
                >
                  Yesterday
                </button>
                {picking ? (
                  <Input
                    id={id("receivedAt")}
                    type="date"
                    aria-label="Day the device came in"
                    max={today}
                    value={received}
                    onChange={(e) => setReceived(e.target.value || today)}
                    className="h-10 w-auto"
                    autoFocus
                  />
                ) : (
                  <button type="button" onClick={() => setPicking(true)} className={chip(false)}>
                    Pick a date
                  </button>
                )}
              </div>
              <FieldError errors={state?.fieldErrors?.receivedAt} />
            </fieldset>
          </div>
        </>
      )}

      <Button
        type="submit"
        variant="ink"
        size="lg"
        className={cn("w-full", !compact && "sm:w-auto sm:px-8")}
        disabled={pending}
      >
        {pending ? <Loader2 className="size-4 animate-spin" /> : null}
        {pending ? "Saving…" : "Save repair"}
      </Button>
    </form>
  );
}
