import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Plus, Wrench } from "lucide-react";
import type { TicketStatus } from "@prisma/client";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { DONE_TICKET_STATUSES } from "@/lib/completed-repairs";
import { Button } from "@/components/ui/button";
import { FilterMenu } from "@/components/filter-menu";
import { TicketCard } from "@/components/ticket-card";
import { getShopInfo } from "@/lib/settings";

export const metadata: Metadata = {
  title: "My repairs",
};

// Same "active" set the dashboard card counts, so the deep-links match.
const ACTIVE_STATUSES: TicketStatus[] = [
  "SUBMITTED",
  "CONFIRMED",
  "RECEIVED",
  "DIAGNOSING",
  "AWAITING_PARTS",
  "IN_PROGRESS",
  "COMPLETED",
  "READY_FOR_PICKUP",
];

const FILTERS = [
  { key: "all", label: "All" },
  { key: "active", label: "Active" },
  { key: "completed", label: "Completed" },
] as const;

type FilterKey = (typeof FILTERS)[number]["key"];

export default async function RepairsPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const [session, shop] = await Promise.all([auth(), getShopInfo()]);
  if (!session?.user) redirect("/login");

  const { filter } = await searchParams;
  const active: FilterKey = FILTERS.some((f) => f.key === filter)
    ? (filter as FilterKey)
    : "all";

  const statusWhere =
    active === "active"
      ? { status: { in: ACTIVE_STATUSES } }
      : active === "completed"
        ? { status: { in: DONE_TICKET_STATUSES } }
        : {};

  const [tickets, allCount, activeCount, completedCount] = await Promise.all([
    prisma.repairTicket.findMany({
      where: { customerId: session.user.id, ...statusWhere },
      orderBy: { createdAt: "desc" },
    }),
    prisma.repairTicket.count({ where: { customerId: session.user.id } }),
    prisma.repairTicket.count({
      where: { customerId: session.user.id, status: { in: ACTIVE_STATUSES } },
    }),
    prisma.repairTicket.count({
      where: {
        customerId: session.user.id,
        status: { in: DONE_TICKET_STATUSES },
      },
    }),
  ]);

  const counts: Record<string, number> = {
    all: allCount,
    active: activeCount,
    completed: completedCount,
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
            My repairs
          </h1>
          <p className="mt-1 text-muted-foreground">
            Every repair you&apos;ve done with {shop.name}, past and present.
          </p>
        </div>
        <Button asChild size="lg" className="hidden sm:inline-flex">
          <Link href="/repairs/new">
            <Plus /> New repair
          </Link>
        </Button>
      </div>

      <FilterMenu
        basePath="/repairs"
        params={{ filter }}
        groups={[
          {
            param: "filter",
            label: "Show",
            defaultValue: "all",
            value: active,
            options: FILTERS.map((f) => ({
              value: f.key,
              label: f.label,
              count: counts[f.key],
            })),
          },
        ]}
      />

      <section className="rounded-[2rem] bg-card p-4 sm:p-6">
        {tickets.length === 0 ? (
          <div className="grid place-items-center gap-3 rounded-3xl bg-secondary px-6 py-12 text-center">
            <span className="grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary">
              <Wrench className="size-5" />
            </span>
            <div>
              <h3 className="font-bold">
                {active === "all" ? "No repairs yet" : `No ${active} repairs`}
              </h3>
              <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
                {active === "all"
                  ? "When you send a repair, it shows up here and you can follow it live."
                  : "Nothing here right now. Try another filter."}
              </p>
            </div>
            {active === "all" ? (
              <Button asChild size="lg" className="mt-1">
                <Link href="/repairs/new">
                  <Plus /> Start your first repair
                </Link>
              </Button>
            ) : null}
          </div>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {tickets.map((ticket) => (
              <TicketCard key={ticket.id} ticket={ticket} href={`/repairs/${ticket.id}`} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
