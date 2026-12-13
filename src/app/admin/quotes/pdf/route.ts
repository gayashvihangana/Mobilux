import { currentUser } from "@/lib/auth-guard";
import { can } from "@/lib/permissions";
import { getShopInfo } from "@/lib/settings";
import { quoteSchema } from "@/lib/quote";
import { renderQuotePdf } from "@/lib/quote-pdf";
import { pdfResponse } from "@/lib/bill-pdf";

// Makes the price quote PDF from what is in the quote maker. Nothing is saved:
// the quote comes in, the file goes out. Same access as making bills.
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user || !can(user, "bill:write")) return new Response("Not allowed", { status: 403 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return new Response("Bad quote", { status: 400 });
  }
  const parsed = quoteSchema.safeParse(body);
  if (!parsed.success) {
    return new Response(parsed.error.issues[0]?.message ?? "Bad quote", { status: 400 });
  }

  const shop = await getShopInfo();
  return pdfResponse(await renderQuotePdf(parsed.data, shop));
}
