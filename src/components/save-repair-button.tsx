"use client";

import { useActionState } from "react";
import { BookmarkPlus, Loader2, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { saveRepairToMyAccount } from "@/lib/actions/tickets";

// For a signed-in customer on a tracking page whose repair has no account yet.
export function SaveRepairButton({ token }: { token: string }) {
  const [state, formAction, pending] = useActionState(saveRepairToMyAccount, null);
  return (
    <form action={formAction} className="space-y-2">
      <input type="hidden" name="token" value={token} />
      <Button type="submit" disabled={pending}>
        {pending ? <Loader2 className="size-4 animate-spin" /> : <BookmarkPlus className="size-4" />}
        {pending ? "Saving…" : "Save to my account"}
      </Button>
      {state?.error ? (
        <p className="flex items-center gap-1.5 text-sm text-destructive">
          <TriangleAlert className="size-4 shrink-0" /> {state.error}
        </p>
      ) : null}
    </form>
  );
}
