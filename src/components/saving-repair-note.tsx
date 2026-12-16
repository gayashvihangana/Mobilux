import { BookmarkPlus } from "lucide-react";
import { findByToken } from "@/lib/track";

// On the sign-in and sign-up pages when they were opened from a repair's
// tracking page: says which repair will be saved to the account.
export async function SavingRepairNote({ token }: { token: string }) {
  const ticket = await findByToken(token);
  if (!ticket) return null;
  const device = [ticket.brand, ticket.model].filter(Boolean).join(" ");
  return (
    <div className="mb-5 flex items-start gap-3 rounded-xl border border-primary/25 bg-primary/[0.06] px-4 py-3 text-sm">
      <BookmarkPlus className="mt-0.5 size-4 shrink-0 text-primary" />
      <p>
        Your repair <span className="font-mono font-bold">{ticket.ticketNumber}</span>
        {device ? <> ({device})</> : null} will be saved to your account, so you can
        follow it any time.
      </p>
    </div>
  );
}
