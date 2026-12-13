import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { Document, Image, Page, StyleSheet, Text, View, renderToBuffer } from "@react-pdf/renderer";
import { computeQuote, DEFAULT_QUOTE_NOTE, quoteFileName, rupees, type Quote } from "@/lib/quote";
import { internationalDigits } from "@/lib/phone";
import { formatDate, formatPhoneIntl } from "@/lib/utils";
import type { ShopInfo } from "@/lib/settings";

// The price quote as a PDF, laid out like the picture (QuoteCard in
// app/admin/quotes/quote-card.tsx). A change to one should be made to the
// other. A5, because a quote is short and is mostly read on a phone.

const C = {
  navy: "#0B3160",
  ink: "#0f172a",
  text: "#475569",
  muted: "#64748b",
  faint: "#94a3b8",
  line: "#e2e8f0",
  soft: "#f1f5f9",
  green: "#15803d",
  greenSoft: "#dcfce7",
};

const s = StyleSheet.create({
  page: { fontFamily: "Helvetica", fontSize: 10, color: C.ink, lineHeight: 1.35 },
  row: { flexDirection: "row" },
  between: { flexDirection: "row", justifyContent: "space-between" },
  bold: { fontFamily: "Helvetica-Bold" },
  label: { fontFamily: "Helvetica-Bold", fontSize: 7, letterSpacing: 1, color: C.muted, textTransform: "uppercase" },
  small: { fontSize: 8.5, color: C.text },
  box: { backgroundColor: C.soft, borderRadius: 8, paddingHorizontal: 11, paddingVertical: 9 },
});

/** The shop's logo for the PDF: its uploaded PNG/JPG, or the Mobilux mark. */
async function logoBytes(logoUrl: string): Promise<Buffer | null> {
  const fallback = () => readFile(path.join(process.cwd(), "public", "brand", "mobilux-mark.png")).catch(() => null);
  if (!logoUrl || !/\.(png|jpe?g)(\?|$)/i.test(logoUrl)) return fallback();
  try {
    if (logoUrl.startsWith("/")) {
      const file = path.normalize(path.join(process.cwd(), "public", logoUrl.split("?")[0]));
      if (!file.startsWith(path.join(process.cwd(), "public"))) return fallback();
      return await readFile(file);
    }
    if (logoUrl.startsWith("https://")) {
      const res = await fetch(logoUrl, { signal: AbortSignal.timeout(5000) });
      if (res.ok) return Buffer.from(await res.arrayBuffer());
    }
  } catch {
    // Fall through to the Mobilux mark.
  }
  return fallback();
}

function Price({ line, big = false }: { line: { price: number; discount: number; final: number }; big?: boolean }) {
  return (
    <View style={{ alignItems: "flex-end", marginLeft: 12 }}>
      {line.discount > 0 ? (
        <Text style={{ fontSize: 8.5, color: C.faint, textDecoration: "line-through" }}>LKR {rupees(line.price)}</Text>
      ) : null}
      <Text style={[s.bold, { fontSize: big ? 13 : 10 }]}>LKR {rupees(line.final)}</Text>
      {line.discount > 0 ? (
        <Text
          style={[
            s.bold,
            { fontSize: 7.5, color: C.green, backgroundColor: C.greenSoft, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1.5, marginTop: 2 },
          ]}
        >
          Save {rupees(line.discount)}
        </Text>
      ) : null}
    </View>
  );
}

function QuotePdf({ quote, shop, logo }: { quote: Quote; shop: ShopInfo; logo: Buffer | null }) {
  const c = computeQuote(quote);
  const options = quote.mode === "options";
  const whatsapp = shop.whatsapp && shop.whatsapp !== internationalDigits(shop.phone) ? shop.whatsapp : "";
  const who = quote.customerName || quote.customerPhone;

  return (
    <Document title={`Price quote ${quote.number}`} author={shop.name} subject={quote.device || "Repair quote"}>
      <Page size="A5" style={s.page}>
        {/* Header */}
        <View style={{ backgroundColor: C.navy, paddingHorizontal: 24, paddingTop: 22, paddingBottom: 18 }}>
          <View style={s.between}>
            <View style={[s.row, { alignItems: "center", flex: 1, paddingRight: 10 }]}>
              {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt */}
              {logo ? <Image src={logo} style={{ width: 40, height: 40, borderRadius: 9, marginRight: 10 }} /> : null}
              <View style={{ flex: 1 }}>
                <Text style={[s.bold, { fontSize: 14, color: "#ffffff" }]}>{shop.name}</Text>
                {shop.tagline ? <Text style={{ fontSize: 8.5, color: "#c7d2e4", marginTop: 1 }}>{shop.tagline}</Text> : null}
              </View>
            </View>
            <View style={{ alignItems: "flex-end" }}>
              <Text style={[s.bold, { fontSize: 7, letterSpacing: 1.5, color: "#a5b4cf" }]}>PRICE QUOTE</Text>
              <Text style={[s.bold, { fontSize: 9, color: "#ffffff", marginTop: 3 }]}>{quote.number}</Text>
              <Text style={{ fontSize: 9, color: "#c7d2e4" }}>{formatDate(quote.date)}</Text>
            </View>
          </View>
        </View>

        <View style={{ paddingHorizontal: 24, paddingTop: 16, paddingBottom: 20 }}>
          {/* Who and what */}
          {who || quote.device ? (
            <View style={s.row}>
              {who ? (
                <View style={[s.box, { flex: 1, marginRight: quote.device ? 8 : 0 }]}>
                  <Text style={s.label}>Prepared for</Text>
                  <Text style={[s.bold, { marginTop: 2 }]}>{who}</Text>
                  {quote.customerName && quote.customerPhone ? <Text style={s.small}>{quote.customerPhone}</Text> : null}
                </View>
              ) : null}
              {quote.device ? (
                <View style={[s.box, { flex: 1 }]}>
                  <Text style={s.label}>Phone</Text>
                  <Text style={[s.bold, { marginTop: 2 }]}>{quote.device}</Text>
                </View>
              ) : null}
            </View>
          ) : null}

          {/* Lines */}
          <Text style={[s.label, { marginTop: 16, marginBottom: 5 }]}>
            {options ? "Choose the one that suits you" : "The repair"}
          </Text>
          {options ? (
            c.lines.map((l, i) => (
              <View
                key={i}
                wrap={false}
                style={[s.between, { borderWidth: 0.75, borderColor: C.line, borderRadius: 8, padding: 10, marginBottom: 6 }]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={s.label}>Option {i + 1}</Text>
                  <Text style={[s.bold, { marginTop: 1 }]}>{l.name}</Text>
                  {l.note ? <Text style={s.small}>{l.note}</Text> : null}
                </View>
                <Price line={l} big />
              </View>
            ))
          ) : (
            <View style={{ borderTopWidth: 0.75, borderTopColor: C.line }}>
              {c.lines.map((l, i) => (
                <View key={i} wrap={false} style={[s.between, { borderBottomWidth: 0.75, borderBottomColor: C.line, paddingVertical: 7 }]}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.bold}>{l.name}</Text>
                    {l.note ? <Text style={s.small}>{l.note}</Text> : null}
                  </View>
                  <Price line={l} />
                </View>
              ))}
            </View>
          )}

          {/* Totals */}
          {!options ? (
            <View style={{ marginTop: 9 }} wrap={false}>
              {c.saved > 0 ? (
                <>
                  <View style={[s.between, { marginBottom: 3 }]}>
                    <Text style={{ color: C.text }}>Price</Text>
                    <Text style={{ color: C.text }}>LKR {rupees(c.subtotal)}</Text>
                  </View>
                  {c.lineDiscounts > 0 ? (
                    <View style={[s.between, { marginBottom: 3 }]}>
                      <Text style={[s.bold, { color: C.green }]}>Discounts on items</Text>
                      <Text style={[s.bold, { color: C.green }]}>– LKR {rupees(c.lineDiscounts)}</Text>
                    </View>
                  ) : null}
                  {c.extraAmount > 0 ? (
                    <View style={[s.between, { marginBottom: 3 }]}>
                      <Text style={[s.bold, { color: C.green }]}>{c.extraLabel}</Text>
                      <Text style={[s.bold, { color: C.green }]}>– LKR {rupees(c.extraAmount)}</Text>
                    </View>
                  ) : null}
                </>
              ) : null}
              <View
                style={[
                  s.between,
                  { alignItems: "center", backgroundColor: C.navy, borderRadius: 8, paddingHorizontal: 13, paddingVertical: 10, marginTop: 4 },
                ]}
              >
                <Text style={[s.bold, { color: "#ffffff" }]}>Total</Text>
                <Text style={[s.bold, { color: "#ffffff", fontSize: 16 }]}>LKR {rupees(c.total)}</Text>
              </View>
              {c.saved > 0 ? (
                <Text style={[s.bold, { color: C.green, textAlign: "right", marginTop: 4 }]}>
                  You save LKR {rupees(c.saved)}
                </Text>
              ) : null}
            </View>
          ) : null}

          {/* Valid until, notes */}
          <View style={[s.box, { marginTop: 13 }]} wrap={false}>
            <Text style={s.bold}>Valid until {formatDate(c.validUntil)}</Text>
            <Text style={[s.small, { marginTop: 3 }]}>{quote.notes.trim() || DEFAULT_QUOTE_NOTE}</Text>
          </View>

          {/* Footer */}
          <View style={{ marginTop: 13, paddingTop: 9, borderTopWidth: 0.75, borderTopColor: C.line }} wrap={false}>
            <Text style={s.small}>
              {[shop.address, shop.phone, whatsapp ? `WhatsApp ${formatPhoneIntl(whatsapp)}` : ""].filter(Boolean).join("  ·  ")}
            </Text>
            <Text style={[s.bold, { fontSize: 9, marginTop: 4 }]}>Thank you for asking us. Reply to go ahead.</Text>
          </View>
        </View>
      </Page>
    </Document>
  );
}

/** The quote as PDF bytes, plus its file name. */
export async function renderQuotePdf(quote: Quote, shop: ShopInfo): Promise<{ data: Buffer; filename: string }> {
  const logo = await logoBytes(shop.logoUrl);
  const data = await renderToBuffer(<QuotePdf quote={quote} shop={shop} logo={logo} />);
  return { data, filename: quoteFileName(quote, "pdf") };
}
