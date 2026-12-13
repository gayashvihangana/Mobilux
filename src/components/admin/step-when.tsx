"use client";

import { useEffect, useState } from "react";
import { CalendarDays } from "lucide-react";
import { Input } from "@/components/ui/input";
import { stepTiming } from "@/lib/actions/tickets";
import { dayLabel } from "@/lib/step-dates";
import { cn } from "@/lib/utils";

// "When did this happen?" in a step window. Shown only when the repair's
// last step is from before today, which is when a step may be getting
// entered late (an old repair caught up today). `value` is a YYYY-MM-DD day,
// or "" for today; an earlier day puts the step on that day and sends the
// customer no message.
export function StepWhen({
  ticketId,
  open,
  value,
  onChange,
}: {
  ticketId: string;
  open: boolean;
  value: string;
  onChange: (day: string) => void;
}) {
  const [timing, setTiming] = useState<{ lastDay: string; today: string } | null>(null);

  useEffect(() => {
    if (!open) return;
    let live = true;
    setTiming(null);
    stepTiming(ticketId).then((t) => live && setTiming(t));
    return () => {
      live = false;
    };
  }, [ticketId, open]);

  if (!timing || timing.lastDay >= timing.today) return null;
  const { lastDay, today } = timing;
  const day = value || today;
  const choices = [
    { day: today, label: "Today" },
    { day: lastDay, label: `Same day as last step · ${dayLabel(lastDay)}` },
  ];

  return (
    <fieldset className="space-y-2 rounded-2xl bg-secondary/60 p-3">
      <legend className="sr-only">When did this happen?</legend>
      <p className="flex items-center gap-1.5 text-sm font-bold">
        <CalendarDays className="size-4 text-muted-foreground" /> When did this happen?
      </p>
      <div className="flex flex-wrap gap-2">
        {choices.map((c) => (
          <button
            key={c.label}
            type="button"
            aria-pressed={day === c.day}
            onClick={() => onChange(c.day === today ? "" : c.day)}
            className={cn(
              "h-10 rounded-xl px-3 text-sm font-bold",
              day === c.day ? "bg-primary/10 text-primary ring-2 ring-primary" : "bg-card",
            )}
          >
            {c.label}
          </button>
        ))}
        <Input
          type="date"
          aria-label="Another day"
          min={lastDay}
          max={today}
          value={day}
          onChange={(e) => {
            const v = e.target.value;
            if (v && v >= lastDay && v <= today) onChange(v === today ? "" : v);
          }}
          className="h-10 w-auto bg-card"
        />
      </div>
      <p className="text-xs text-muted-foreground">
        {day === today
          ? "The customer gets the usual message."
          : `Goes on the timeline on ${dayLabel(day)}. The customer isn't sent a message for a past step.`}
      </p>
    </fieldset>
  );
}
