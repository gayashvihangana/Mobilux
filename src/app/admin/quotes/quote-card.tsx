import { forwardRef } from "react";
import { CalendarClock, MapPin, Phone, Smartphone, Tag, User } from "lucide-react";
import { computeQuote, DEFAULT_QUOTE_NOTE, rupees, type Quote } from "@/lib/quote";
import { internationalDigits } from "@/lib/phone";
import { formatDate, formatPhoneIntl } from "@/lib/utils";
import { WhatsAppIcon } from "@/components/whatsapp";

// The quote as the customer sees it. This element is what "Save image"
// turns into a picture, so it uses fixed colours (the same in light and dark
// mode) and a fixed width: 540px, saved at 2x for a sharp 1080px image that
// WhatsApp shows nicely. lib/quote-pdf.tsx draws the same quote as a PDF; a
// change to one should be made to the other.

export const QUOTE_CARD_WIDTH = 540;

export type QuoteShop = {
  name: string;
  tagline: string;
  phone: string;
  whatsapp: string;
  address: string;
  logo: string;
};

const NAVY = "#0B3160";

export const QuoteCard = forwardRef<HTMLDivElement, { quote: Quote; shop: QuoteShop }>(function QuoteCard(
  { quote, shop },
  ref,
) {
  const c = computeQuote(quote);
  const options = quote.mode === "options";
  // WhatsApp is shown only when it isn't the same number as the phone.
  const whatsapp = shop.whatsapp && shop.whatsapp !== internationalDigits(shop.phone) ? shop.whatsapp : "";

  return (
    <div
      ref={ref}
      style={{ width: QUOTE_CARD_WIDTH }}
      className="overflow-hidden bg-white text-[15px] leading-snug text-[#0f172a] antialiased"
    >
      {/* Header: the shop, in its own navy */}
      <div style={{ backgroundColor: NAVY }} className="px-7 pt-7 pb-6 text-white">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3.5">
            {/* eslint-disable-next-line @next/next/no-img-element -- captured into the image as is */}
            <img src={shop.logo} alt="" className="size-14 shrink-0 rounded-2xl object-cover ring-1 ring-white/15" />
            <div className="min-w-0">
              <p className="font-display text-[21px] leading-tight font-extrabold tracking-tight">{shop.name}</p>
              {shop.tagline ? <p className="mt-0.5 text-[13px] text-white/70">{shop.tagline}</p> : null}
            </div>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-[11px] font-bold tracking-[0.18em] text-white/60 uppercase">Price quote</p>
            <p className="mt-1 text-[13px] font-semibold">{quote.number}</p>
            <p className="text-[13px] text-white/70">{formatDate(quote.date)}</p>
          </div>
        </div>
      </div>

      <div className="px-7 pt-6 pb-7">
        {/* Who and what */}
        {quote.customerName || quote.customerPhone || quote.device ? (
          <div className="grid grid-cols-2 gap-3">
            {quote.customerName || quote.customerPhone ? (
              <Fact icon={<User className="size-4" />} label="Prepared for">
                <p className="font-bold">{quote.customerName || quote.customerPhone}</p>
                {quote.customerName && quote.customerPhone ? (
                  <p className="text-[13px] text-[#475569]">{quote.customerPhone}</p>
                ) : null}
              </Fact>
            ) : null}
            {quote.device ? (
              <Fact
                icon={<Smartphone className="size-4" />}
                label="Phone"
                className={quote.customerName || quote.customerPhone ? "" : "col-span-2"}
              >
                <p className="font-bold">{quote.device}</p>
              </Fact>
            ) : null}
          </div>
        ) : null}

        {/* The lines */}
        <p className="mt-6 mb-2 text-[11px] font-bold tracking-[0.14em] text-[#64748b] uppercase">
          {options ? "Choose the one that suits you" : "The repair"}
        </p>
        {options ? (
          <div className="space-y-2.5">
            {c.lines.map((l, i) => (
              <div key={i} className="rounded-2xl border border-[#e2e8f0] px-4 py-3.5">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold tracking-wider text-[#64748b] uppercase">Option {i + 1}</p>
                    <p className="mt-0.5 font-bold">{l.name}</p>
                    {l.note ? <p className="mt-0.5 text-[13px] text-[#475569]">{l.note}</p> : null}
                  </div>
                  <Price line={l} big />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="divide-y divide-[#e2e8f0] border-y border-[#e2e8f0]">
            {c.lines.map((l, i) => (
              <div key={i} className="flex items-start justify-between gap-4 py-3">
                <div className="min-w-0">
                  <p className="font-bold">{l.name}</p>
                  {l.note ? <p className="mt-0.5 text-[13px] text-[#475569]">{l.note}</p> : null}
                </div>
                <Price line={l} />
              </div>
            ))}
          </div>
        )}

        {/* Totals */}
        {!options ? (
          <div className="mt-4 space-y-1.5">
            {c.saved > 0 ? (
              <>
                <Row label="Price" value={`LKR ${rupees(c.subtotal)}`} />
                {c.lineDiscounts > 0 ? (
                  <Row label="Discounts on items" value={`– LKR ${rupees(c.lineDiscounts)}`} green />
                ) : null}
                {c.extraAmount > 0 ? <Row label={c.extraLabel} value={`– LKR ${rupees(c.extraAmount)}`} green /> : null}
              </>
            ) : null}
            <div
              style={{ backgroundColor: NAVY }}
              className="mt-3 flex items-center justify-between rounded-2xl px-5 py-4 text-white"
            >
              <span className="text-[15px] font-bold">Total</span>
              <span className="font-display text-[28px] leading-none font-extrabold tracking-tight">
                LKR {rupees(c.total)}
              </span>
            </div>
            {c.saved > 0 ? (
              <p className="flex items-center justify-end gap-1.5 pt-1 text-[14px] font-bold text-[#15803d]">
                <Tag className="size-4" /> You save LKR {rupees(c.saved)}
              </p>
            ) : null}
          </div>
        ) : null}

        {/* Valid until, and notes */}
        <div className="mt-5 rounded-2xl bg-[#f1f5f9] px-4 py-3.5 text-[13px] text-[#475569]">
          <p className="flex items-center gap-1.5 font-bold text-[#0f172a]">
            <CalendarClock className="size-4" /> Valid until {formatDate(c.validUntil)}
          </p>
          <p className="mt-1.5 whitespace-pre-line">{quote.notes.trim() || DEFAULT_QUOTE_NOTE}</p>
        </div>

        {/* Footer: how to reach the shop */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-[#e2e8f0] pt-4 text-[13px] text-[#475569]">
          {shop.address ? (
            <span className="flex items-center gap-1.5">
              <MapPin className="size-3.5" /> {shop.address}
            </span>
          ) : null}
          <span className="flex items-center gap-3 font-semibold text-[#0f172a]">
            {shop.phone ? (
              <span className="flex items-center gap-1.5">
                <Phone className="size-3.5" /> {shop.phone}
              </span>
            ) : null}
            {whatsapp ? (
              <span className="flex items-center gap-1.5">
                <WhatsAppIcon className="size-3.5 text-[#16a34a]" /> {formatPhoneIntl(whatsapp)}
              </span>
            ) : null}
          </span>
        </div>
        <p className="mt-2 text-[13px] font-semibold text-[#0f172a]">Thank you for asking us. Reply to go ahead.</p>
      </div>
    </div>
  );
});

function Fact({
  icon,
  label,
  className = "",
  children,
}: {
  icon: React.ReactNode;
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={`rounded-2xl bg-[#f1f5f9] px-4 py-3 ${className}`}>
      <p className="mb-1 flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-[#64748b] uppercase">
        {icon}
        {label}
      </p>
      {children}
    </div>
  );
}

function Price({ line, big = false }: { line: { price: number; discount: number; final: number }; big?: boolean }) {
  return (
    <div className="shrink-0 text-right">
      {line.discount > 0 ? (
        <p className="text-[13px] text-[#94a3b8] line-through">LKR {rupees(line.price)}</p>
      ) : null}
      <p className={big ? "font-display text-[20px] font-extrabold tracking-tight" : "font-bold"}>
        LKR {rupees(line.final)}
      </p>
      {line.discount > 0 ? (
        <p className="mt-1 inline-block rounded-full bg-[#dcfce7] px-2 py-0.5 text-[12px] font-bold text-[#15803d]">
          Save {rupees(line.discount)}
        </p>
      ) : null}
    </div>
  );
}

function Row({ label, value, green = false }: { label: string; value: string; green?: boolean }) {
  return (
    <div className={`flex justify-between text-[14px] ${green ? "font-semibold text-[#15803d]" : "text-[#475569]"}`}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}
