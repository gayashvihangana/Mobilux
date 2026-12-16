import nodemailer, { type Transporter } from "nodemailer";
import { DEMO_MODE, SITE_URL } from "@/lib/config";
import { getShopInfo, type ShopInfo } from "@/lib/settings";

// Transactional email, sent one of two ways:
//
//   Gmail   — GMAIL_USER + GMAIL_APP_PASSWORD. For a shop without a domain
//             of its own: mail goes out from that Gmail account (about 500
//             a day). The password is a Google "App password", never the
//             account's real one. Wins when both are set.
//   Resend  — RESEND_API_KEY (+ EMAIL_FROM on a domain verified in Resend).
//
// Silently disabled when neither is set, so every call site can
// fire-and-forget without caring whether email is configured. Never on in
// the demo, which must not email strangers whatever its settings say.
//
// Staying out of spam: every email carries a plain-text copy beside the
// HTML (HTML-only mail is a classic spam sign), loads nothing from other
// sites, and replies go to the shop's own address when Settings has one.
// The rest is the sending account's reputation — see docs/OPERATIONS.md.
//
// The shop's name, tagline and contact line are read from Settings on every
// send (cached, so it costs nothing) rather than baked in at build time — an
// owner who renames their shop expects the next email to say the new name.

type EmailInput = {
  to: string;
  subject: string;
  heading: string;
  lines: string[];
  // Optional "topics" table shown above the body — e.g. Repair / Device /
  // Status — so the important facts are scannable at a glance.
  details?: { label: string; value: string }[];
  cta?: { label: string; url: string };
};

function gmailCredentials() {
  const user = process.env.GMAIL_USER?.trim();
  // Google shows app passwords in groups of four ("abcd efgh ijkl mnop");
  // pasted as shown, the spaces aren't part of it.
  const pass = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, "");
  return user && pass ? { user, pass } : null;
}

export function emailConfigured() {
  if (DEMO_MODE) return false;
  return !!gmailCredentials() || !!process.env.RESEND_API_KEY;
}

// One connection setup per server instance, not per email.
let gmail: Transporter | null = null;
function gmailTransport(auth: { user: string; pass: string }) {
  gmail ??= nodemailer.createTransport({
    service: "gmail",
    auth,
    // Fail in seconds, not nodemailer's two minutes: someone is waiting on
    // "Sending code…", and a blocked mail port should become a clear error.
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  return gmail;
}

// Returns whether the email was accepted for delivery. Callers that only
// notify can ignore the result; flows that depend on delivery (OTP) check it.
export async function sendEmail({
  to,
  subject,
  heading,
  lines,
  details,
  cta,
}: EmailInput): Promise<boolean> {
  if (!emailConfigured()) return false;

  const shop = await getShopInfo();
  const html = renderHtml({ heading, lines, details, cta }, shop);
  const text = renderText({ heading, lines, details, cta }, shop);

  const gmailAuth = gmailCredentials();
  if (gmailAuth) {
    try {
      await gmailTransport(gmailAuth).sendMail({
        // Gmail always sends as the signed-in account; only the name shown
        // beside it is ours to choose.
        from: { name: shop.name, address: gmailAuth.user },
        to,
        replyTo: replyTo(shop, gmailAuth.user),
        subject,
        text,
        html,
      });
      return true;
    } catch (error) {
      // Email must never break the action that triggered it.
      console.error("sendEmail (Gmail) failed:", error);
      return false;
    }
  }

  const apiKey = process.env.RESEND_API_KEY!;
  const from = process.env.EMAIL_FROM ?? `${shop.name} <onboarding@resend.dev>`;

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [to],
        reply_to: replyTo(shop, from),
        subject,
        text,
        html,
      }),
    });
    if (!res.ok) {
      console.error("sendEmail failed:", res.status, await res.text());
      return false;
    }
    return true;
  } catch (error) {
    // Email must never break the action that triggered it.
    console.error("sendEmail error:", error);
    return false;
  }
}

// Replies reach the shop's own inbox when it has one other than the sender.
function replyTo(shop: ShopInfo, sender: string) {
  const own = shop.email?.trim();
  return own && !sender.toLowerCase().includes(own.toLowerCase()) ? own : undefined;
}

// The same email as plain text, for mail apps (and spam filters) that read it.
function renderText(
  { heading, lines, details, cta }: Pick<EmailInput, "heading" | "lines" | "details" | "cta">,
  shop: ShopInfo,
) {
  const facts = (details ?? []).filter((d) => d.value?.trim()).map((d) => `${d.label}: ${d.value}`);
  return [
    heading,
    "",
    ...(facts.length ? [...facts, ""] : []),
    ...lines.flatMap((l) => [l, ""]),
    ...(cta ? [`${cta.label}: ${cta.url}`, ""] : []),
    "--",
    [shop.name, shop.address, shop.phone, shop.email].filter(Boolean).join(" · "),
    SITE_URL,
  ].join("\n");
}

function escapeHtml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderHtml(
  {
    heading,
    lines,
    details,
    cta,
  }: Pick<EmailInput, "heading" | "lines" | "details" | "cta">,
  shop: ShopInfo,
) {
  // Serif everywhere to match the printed bill. Fonts already on the reader's
  // device only: fetching one from another site counts against the email.
  const serif = "Georgia, 'Times New Roman', serif";

  const paragraphs = lines
    .map(
      (line) =>
        `<p style="margin:0 0 14px;font-size:15px;line-height:1.65;color:#374151;font-family:${serif};">${escapeHtml(line)}</p>`,
    )
    .join("");

  // "Topics" table — the key facts, scannable at a glance.
  const detailRows = (details ?? [])
    .filter((d) => d.value?.trim())
    .map(
      (d) => `
        <tr>
          <td style="padding:7px 0;font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#9ca3af;font-family:${serif};white-space:nowrap;vertical-align:top;">${escapeHtml(d.label)}</td>
          <td style="padding:7px 0 7px 16px;font-size:14px;color:#111827;font-weight:600;font-family:${serif};">${escapeHtml(d.value)}</td>
        </tr>`,
    )
    .join("");

  const detailsBlock = detailRows
    ? `<table style="width:100%;border-collapse:collapse;margin:0 0 20px;border-top:1px solid #e5e7eb;border-bottom:1px solid #e5e7eb;">${detailRows}</table>`
    : "";

  const button = cta
    ? `<a href="${cta.url}" style="display:inline-block;margin-top:6px;padding:11px 24px;background:#111827;color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;font-family:${serif};">${escapeHtml(cta.label)}</a>`
    : "";

  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
  </head>
  <body style="margin:0;padding:24px;background:#f3f4f6;font-family:${serif};">
    <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;overflow:hidden;">
      <div style="padding:24px 32px;border-bottom:2px solid #111827;">
        <p style="margin:0;font-size:24px;font-weight:700;color:#111827;font-family:${serif};letter-spacing:-0.5px;">${escapeHtml(shop.name)}</p>
        <p style="margin:2px 0 0;font-size:12px;font-style:italic;color:#6b7280;font-family:${serif};">${escapeHtml(shop.tagline)}</p>
      </div>
      <div style="padding:28px 32px;">
        <h1 style="margin:0 0 18px;font-size:20px;line-height:1.35;color:#111827;font-weight:700;font-family:${serif};">${escapeHtml(heading)}</h1>
        ${detailsBlock}
        ${paragraphs}
        ${button}
      </div>
      <div style="padding:18px 32px;border-top:1px solid #e5e7eb;background:#fafafa;">
        <p style="margin:0;font-size:11px;line-height:1.6;color:#9ca3af;font-family:${serif};">${escapeHtml(
          [shop.name, shop.address, shop.phone, shop.email]
            .filter(Boolean)
            .join(" · "),
        )}<br/>
        <a href="${SITE_URL}" style="color:#111827;text-decoration:none;">${SITE_URL.replace(/^https?:\/\//, "")}</a></p>
      </div>
    </div>
  </body>
</html>`;
}
