import Link from "next/link";
import { auth } from "@/auth";
import { Logo } from "@/components/logo";
import { getShopInfo } from "@/lib/settings";
import { FacebookIcon } from "@/components/shop-photos";

// The landing-page anchors only work for signed-out visitors — anyone with a
// session is redirected off "/" — so the footer swaps to their own links.
const guestLinks = [
  { href: "/#get-a-price", label: "Get a price" },
  { href: "/track", label: "Track repair" },
  { href: "/shop", label: "Shop" },
  { href: "/#find-us", label: "Find us" },
];

const customerLinks = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/repairs", label: "My repairs" },
  { href: "/shop", label: "Shop" },
  { href: "/repairs/new", label: "Start a repair" },
  { href: "/track", label: "Track my device" },
];

const adminLinks = [
  { href: "/admin", label: "Today" },
  { href: "/admin/tickets", label: "Repairs" },
  { href: "/shop", label: "Shop" },
  { href: "/admin/tickets/new", label: "New repair" },
  { href: "/track", label: "Track a device" },
];

export async function SiteFooter() {
  const [session, shop] = await Promise.all([auth(), getShopInfo()]);
  const user = session?.user;
  const links = user
    ? user.role === "ADMIN"
      ? adminLinks
      : customerLinks
    : guestLinks;

  // Tagline and address both come from Settings and either can be blank, so
  // build the strapline from whatever is actually set.
  const strapline = [shop.tagline, shop.address].filter(Boolean).join(" — ");

  return (
    <footer className="border-t border-border">
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-6 px-4 pt-10 pb-28 sm:flex-row sm:justify-between sm:pb-10">
        <div className="flex flex-col items-center gap-2 sm:items-start">
          <Logo
            brand={{
              name: shop.name,
              logoUrl: shop.logoUrl,
              logoEmoji: shop.logoEmoji,
            }}
            href={user ? (user.role === "ADMIN" ? "/admin" : "/dashboard") : "/"}
          />
          {strapline ? (
            <p className="text-sm text-muted-foreground">{strapline}</p>
          ) : null}
        </div>
        <nav className="flex flex-wrap items-center justify-center gap-x-2 text-sm text-muted-foreground">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className="inline-flex min-h-11 items-center px-2 transition-colors hover:text-foreground"
            >
              {link.label}
            </Link>
          ))}
          {shop.facebookUrl ? (
            <a
              href={shop.facebookUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center gap-1.5 px-2 transition-colors hover:text-foreground"
            >
              <FacebookIcon className="size-4" /> Facebook
            </a>
          ) : null}
        </nav>
        <p className="text-xs text-muted-foreground">
          © {new Date().getFullYear()} {shop.name}
        </p>
      </div>
    </footer>
  );
}
