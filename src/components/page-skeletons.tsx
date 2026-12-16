import { cn } from "@/lib/utils";

// Grey stand-ins shown the instant a page is opened, while the server builds
// the real one (the route's loading.tsx). They follow the shape of the page
// they stand for, so nothing jumps when it arrives. Each one is a <div> with
// role="status" so a screen reader hears "Loading" once.

function Bar({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-lg bg-accent motion-reduce:animate-none", className)} />;
}

function Card({ className, children }: { className?: string; children?: React.ReactNode }) {
  return <div className={cn("rounded-3xl bg-card p-5 sm:p-6", className)}>{children}</div>;
}

function Loading({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div role="status" aria-live="polite" className={cn("space-y-4", className)}>
      <span className="sr-only">Loading…</span>
      {children}
    </div>
  );
}

function Heading({ action = true }: { action?: boolean }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="space-y-2.5">
        <Bar className="h-4 w-28" />
        <Bar className="h-8 w-56 sm:h-9" />
      </div>
      {action ? <Bar className="h-12 w-36 rounded-xl" /> : null}
    </div>
  );
}

function Rows({ count = 5 }: { count?: number }) {
  return (
    <Card className="space-y-1 p-3 sm:p-3">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-2xl p-2">
          <Bar className="size-12 shrink-0 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-2">
            <Bar className="h-4 w-2/5" />
            <Bar className="h-3.5 w-3/5" />
          </div>
          <Bar className="hidden h-9 w-24 rounded-xl sm:block" />
        </div>
      ))}
    </Card>
  );
}

/** Any admin page: a heading, a row of figures and a list. */
export function AdminPageSkeleton() {
  return (
    <Loading>
      <Heading />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Card key={i} className="space-y-3">
            <Bar className="h-3.5 w-20" />
            <Bar className="h-7 w-24" />
          </Card>
        ))}
      </div>
      <Rows />
    </Loading>
  );
}

/** Admin "Today": the big next-on-the-bench card and the lists beside it. */
export function TodaySkeleton() {
  return (
    <Loading>
      <Heading />
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="flex min-h-72 flex-col justify-center gap-4 rounded-[2rem] bg-ink p-6 sm:p-8 lg:col-span-2">
          <div className="h-6 w-36 animate-pulse rounded-full bg-ink-foreground/15 motion-reduce:animate-none" />
          <div className="h-10 w-3/5 animate-pulse rounded-lg bg-ink-foreground/15 motion-reduce:animate-none" />
          <div className="h-4 w-2/5 animate-pulse rounded-lg bg-ink-foreground/15 motion-reduce:animate-none" />
          <div className="h-12 w-44 animate-pulse rounded-xl bg-ink-foreground/15 motion-reduce:animate-none" />
        </div>
        <Card className="space-y-3">
          <Bar className="h-5 w-32" />
          <Bar className="h-12 w-full rounded-xl" />
          <Bar className="h-12 w-full rounded-xl" />
          <Bar className="h-12 w-full rounded-xl" />
        </Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Rows count={4} />
        <Rows count={4} />
      </div>
    </Loading>
  );
}

/** Admin "Repairs": tabs, search, step chips and the list. */
export function RepairsBoardSkeleton() {
  return (
    <Loading>
      <Heading />
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Bar className="h-12 w-full rounded-2xl lg:w-96" />
        <Bar className="h-12 w-full rounded-2xl lg:w-80" />
      </div>
      <div className="flex gap-2 overflow-hidden">
        {Array.from({ length: 6 }, (_, i) => (
          <Bar key={i} className="h-10 w-28 shrink-0 rounded-full" />
        ))}
      </div>
      <Rows count={7} />
    </Loading>
  );
}

/** One repair: the blue header card, the steps, customer and money. */
export function RepairPageSkeleton() {
  return (
    <Loading>
      <Bar className="h-5 w-28" />
      <div className="flex gap-6 rounded-[28px] bg-primary p-5 sm:p-6">
        <div className="hidden size-40 shrink-0 animate-pulse rounded-[22px] bg-black/15 motion-reduce:animate-none sm:block" />
        <div className="flex flex-1 flex-col justify-center gap-3">
          <div className="h-4 w-32 animate-pulse rounded-lg bg-primary-foreground/25 motion-reduce:animate-none" />
          <div className="h-9 w-3/5 animate-pulse rounded-lg bg-primary-foreground/25 motion-reduce:animate-none" />
          <div className="h-4 w-2/5 animate-pulse rounded-lg bg-primary-foreground/25 motion-reduce:animate-none" />
          <div className="mt-2 flex gap-2.5">
            <div className="h-11 w-40 animate-pulse rounded-lg bg-primary-foreground/25 motion-reduce:animate-none" />
            <div className="h-11 w-20 animate-pulse rounded-lg bg-black/15 motion-reduce:animate-none" />
          </div>
        </div>
      </div>
      <Card className="p-4 sm:p-5">
        <div className="flex gap-2 overflow-hidden">
          {Array.from({ length: 6 }, (_, i) => (
            <Bar key={i} className="h-10 flex-1 rounded-xl" />
          ))}
        </div>
      </Card>
      <div className="grid gap-4 md:grid-cols-2">
        {Array.from({ length: 2 }, (_, i) => (
          <Card key={i} className="space-y-3">
            <Bar className="h-5 w-24" />
            <div className="flex items-center gap-3">
              <Bar className="size-12 rounded-full" />
              <div className="flex-1 space-y-2">
                <Bar className="h-4 w-2/5" />
                <Bar className="h-3.5 w-1/3" />
              </div>
            </div>
            <Bar className="h-4 w-full" />
            <Bar className="h-4 w-4/5" />
          </Card>
        ))}
      </div>
      <Card className="space-y-3">
        <Bar className="h-5 w-32" />
        <Bar className="h-14 w-full rounded-2xl" />
        <Bar className="h-14 w-full rounded-2xl" />
      </Card>
    </Loading>
  );
}

/** A form page: New repair, Settings, Profile, the bill builder. */
export function FormPageSkeleton() {
  return (
    <Loading>
      <Heading action={false} />
      <Card className="space-y-5">
        {Array.from({ length: 5 }, (_, i) => (
          <div key={i} className="space-y-2">
            <Bar className="h-4 w-28" />
            <Bar className="h-12 w-full rounded-xl" />
          </div>
        ))}
        <Bar className="h-12 w-40 rounded-xl" />
      </Card>
    </Loading>
  );
}

/** The customer's pages: dashboard, my repairs, orders. */
export function CustomerPageSkeleton() {
  return (
    <Loading className="space-y-6">
      <div className="space-y-2.5">
        <Bar className="h-8 w-56" />
        <Bar className="h-4 w-72 max-w-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Card key={i} className="space-y-3">
            <Bar className="h-3.5 w-24" />
            <Bar className="h-7 w-16" />
          </Card>
        ))}
      </div>
      <Rows count={4} />
    </Loading>
  );
}

/** A public page (shop, tracking): centred, inside the site header. */
export function PublicPageSkeleton() {
  return (
    <Loading className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:py-14">
      <div className="space-y-3">
        <Bar className="h-9 w-64 max-w-full" />
        <Bar className="h-4 w-96 max-w-full" />
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <Card key={i} className="space-y-3">
            <Bar className="aspect-[4/3] w-full rounded-2xl" />
            <Bar className="h-4 w-3/5" />
            <Bar className="h-4 w-1/3" />
          </Card>
        ))}
      </div>
    </Loading>
  );
}

/** A bill or invoice page. */
export function DocumentSkeleton() {
  return (
    <Loading className="mx-auto max-w-3xl px-4 py-8">
      <Card className="space-y-5 sm:p-10">
        <div className="flex justify-between gap-4">
          <Bar className="h-10 w-40" />
          <Bar className="h-10 w-28" />
        </div>
        <Bar className="h-4 w-1/2" />
        <div className="space-y-3 pt-4">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="flex justify-between gap-4">
              <Bar className="h-4 w-1/2" />
              <Bar className="h-4 w-20" />
            </div>
          ))}
        </div>
        <Bar className="ml-auto h-7 w-40" />
      </Card>
    </Loading>
  );
}
