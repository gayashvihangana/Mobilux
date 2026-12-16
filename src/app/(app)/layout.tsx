import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth-guard";
import { isShopStaff } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { getShopInfo } from "@/lib/settings";
import { SIDEBAR_COOKIE } from "@/lib/ui-prefs";
import { Logo } from "@/components/logo";
import { UserMenu } from "@/components/user-menu";
import { Notifications } from "@/components/notifications";
import { ThemeToggle } from "@/components/theme-toggle";
import { AdminBottomBar, AdminFrame, type ShellGroup, type ShellLink } from "@/components/admin-shell";

// The customer's side, in the same frame as the shop's: a navy sidebar on a
// laptop, and a bottom bar (Home, Repairs, +, Orders, More) on a phone.

const PRIMARY: ShellLink[] = [
  { href: "/dashboard", label: "Home", icon: "today" },
  { href: "/repairs", label: "My repairs", icon: "repairs" },
  { href: "/orders", label: "My orders", icon: "orders" },
];

const GROUPS: ShellGroup[] = [
  {
    label: "Shop with us",
    links: [
      { href: "/shop", label: "Shop", icon: "shop" },
      { href: "/feedback", label: "Feedback", icon: "feedback" },
    ],
  },
  {
    label: "Account",
    links: [{ href: "/profile", label: "Profile", icon: "profile" }],
  },
];

// Repairs that are still with the shop, or waiting on the customer.
const OPEN_STATUSES = [
  "SUBMITTED",
  "CONFIRMED",
  "RECEIVED",
  "DIAGNOSING",
  "AWAITING_PARTS",
  "IN_PROGRESS",
  "COMPLETED",
  "READY_FOR_PICKUP",
] as const;

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Database-checked, so a blocked customer is out on their next request.
  const user = await requireUser();
  // The shop team has its own workspace; this one is the customer's.
  if (isShopStaff(user)) redirect("/admin");

  const [shop, openRepairs] = await Promise.all([
    getShopInfo(),
    prisma.repairTicket.count({
      where: { customerId: user.id, status: { in: [...OPEN_STATUSES] } },
    }),
  ]);
  const brand = {
    name: shop.name,
    logoUrl: shop.logoUrl,
    logoEmoji: shop.logoEmoji,
  };
  const primary = PRIMARY.map((l) => (l.href === "/repairs" ? { ...l, count: openRepairs } : l));
  const places = {
    home: "/dashboard",
    navLabel: "Your account",
  };

  return (
    <div className="min-h-dvh">
      <AdminFrame
        initialCollapsed={(await cookies()).get(SIDEBAR_COOKIE)?.value === "collapsed"}
        sidebar={{
          ...places,
          newAction: { href: "/repairs/new", label: "New repair" },
          search: null,
          brand: <Logo brand={brand} href="/dashboard" />,
          primary,
          groups: GROUPS,
          tools: (
            <>
              <Notifications userId={user.id} />
              <ThemeToggle />
            </>
          ),
          account: (
            <UserMenu
              variant="sidebar"
              name={user.name}
              email={user.email}
              image={user.image ?? undefined}
              roleLabel="Customer"
              isAdmin={false}
            />
          ),
        }}
      >
        {/* Phone and tablet: a slim top bar; the menu is at the bottom. */}
        <header className="sticky top-0 z-30 border-b border-border bg-card lg:hidden">
          <div className="mx-auto flex h-16 max-w-6xl items-center gap-1 px-3 sm:px-4">
            <div className="min-w-0 flex-1">
              <Logo brand={brand} href="/dashboard" />
            </div>
            <ThemeToggle />
            <Notifications userId={user.id} />
            <UserMenu name={user.name} email={user.email} image={user.image ?? undefined} isAdmin={false} />
          </div>
        </header>

        <main className="mx-auto max-w-6xl px-4 pt-6 pb-28 sm:pt-8 lg:px-8 lg:pt-10 lg:pb-12">{children}</main>
      </AdminFrame>

      <AdminBottomBar
        {...places}
        newHref="/repairs/new"
        bar={[
          { href: "/dashboard", label: "Home", icon: "today" },
          { href: "/repairs", label: "Repairs", icon: "repairs" },
          { href: "/orders", label: "Orders", icon: "orders" },
        ]}
        groups={GROUPS}
      />
    </div>
  );
}
