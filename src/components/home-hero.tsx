import Link from "next/link";
import { ArrowDown, BadgeCheck, Check, Clock3, Phone, ShieldCheck, Star, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WhatsAppIcon } from "@/components/whatsapp";
import { telHref } from "@/lib/phone";
import type { SiteImage } from "@/lib/site-images";
import { cn } from "@/lib/utils";

// The first thing a visitor sees. Built on what repair-shop landing pages that
// convert have in common: a plain promise in the headline, one big button
// (here: a free price), the quickest other ways in (WhatsApp, call) right
// beside it, and proof next to the button: reviews, phones fixed, warranty.
// On a phone the words and the button come first; the picture follows.

export type HeroProof = {
  /** Approved reviews: shown when there are at least three. */
  rating: { average: number; count: number } | null;
  /** Finished repairs: shown once there are enough to be worth saying. */
  fixed: number;
};

/** "1,200+" / "80+": rounded down, so the number is never an overstatement. */
function plus(n: number) {
  const step = n >= 1000 ? 100 : 10;
  return `${(Math.floor(n / step) * step).toLocaleString("en-LK")}+`;
}

/** Phone brands we fix, for the strip under the hero (names only, no logos). */
export const HERO_BRANDS = [
  "Apple",
  "Samsung",
  "Xiaomi",
  "Redmi",
  "Oppo",
  "Vivo",
  "Huawei",
  "Honor",
  "Realme",
  "OnePlus",
  "Google Pixel",
  "Nokia",
  "Tecno",
  "Infinix",
];

export function HomeHero({
  town,
  open,
  hours,
  phone,
  chat,
  warrantyDays,
  proof,
  image,
}: {
  town: string;
  open: boolean;
  hours: string;
  phone: string;
  chat: string | null;
  warrantyDays: number;
  proof: HeroProof;
  image: SiteImage;
}) {
  const showFixed = proof.fixed >= 20;

  return (
    <section aria-labelledby="hero-title" className="hero-motion relative">
      <div className="grid gap-4 sm:gap-5 lg:grid-cols-[1.3fr_1fr] lg:items-stretch">
        {/* ── Words and buttons ─────────────────────────────── */}
        <div className="relative flex flex-col justify-center overflow-hidden rounded-[32px] bg-card px-5 py-8 sm:px-12 sm:py-14">
          {/* A soft glow behind the headline */}
          <div
            aria-hidden
            className="pointer-events-none absolute -top-24 -left-20 size-72 rounded-full bg-primary/15 blur-3xl animate-glow-pulse"
          />

          <p className="relative flex flex-wrap items-center gap-2 animate-fade-up">
            <span
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-bold",
                open ? "bg-success/12 text-success" : "bg-secondary text-muted-foreground",
              )}
            >
              <span className="relative flex size-2">
                {open ? (
                  <span className="absolute inline-flex size-full animate-ping rounded-full bg-success opacity-60" />
                ) : null}
                <span className={cn("relative inline-flex size-2 rounded-full", open ? "bg-success" : "bg-muted-foreground")} />
              </span>
              {open ? "Open now" : "Closed now"}
            </span>
            {town ? (
              <span className="rounded-full bg-primary/10 px-3 py-1.5 text-sm font-bold text-primary">
                Phone repair in {town}
              </span>
            ) : null}
          </p>

          <h1
            id="hero-title"
            className="font-display relative mt-5 text-[2.55rem] leading-[1.02] font-extrabold tracking-tight text-balance animate-fade-up [animation-delay:80ms] sm:text-6xl lg:text-[3.35rem] xl:text-[3.75rem]"
          >
            Broken phone? <span className="text-gradient">Fixed right,</span> often the same day.
          </h1>

          <p className="relative mt-5 max-w-xl text-base leading-relaxed text-muted-foreground animate-fade-up [animation-delay:160ms] sm:text-lg">
            Screens, batteries, charging, water damage and chip-level board repair. Tell us what happened and get a
            free price in a minute. Nothing starts until you say OK.
          </p>

          <div className="relative mt-7 flex flex-col gap-3 animate-fade-up [animation-delay:240ms] sm:flex-row sm:items-center">
            <Button asChild size="lg" className="group h-14 rounded-2xl px-7 text-base shadow-lg shadow-primary/25">
              <a href="#get-a-price">
                Get a free price
                <ArrowDown className="transition-transform group-hover:translate-y-0.5" />
              </a>
            </Button>
            {chat ? (
              <Button asChild size="lg" variant="secondary" className="h-14 rounded-2xl px-6 text-base">
                <a href={chat} target="_blank" rel="noopener noreferrer">
                  <WhatsAppIcon className="size-5 text-success" /> WhatsApp us
                </a>
              </Button>
            ) : null}
          </div>
          <p className="relative mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground animate-fade-up [animation-delay:280ms]">
            <span className="flex items-center gap-1.5">
              <Check className="size-4 text-success" /> Free, no account needed
            </span>
            {phone ? (
              <a href={telHref(phone)} className="flex items-center gap-1.5 font-semibold text-foreground hover:underline">
                <Phone className="size-4" /> {phone}
              </a>
            ) : null}
            <Link href="/track" className="font-semibold text-foreground underline-offset-4 hover:underline">
              Track my repair
            </Link>
          </p>

          {/* Proof, right under the buttons */}
          <ul className="relative mt-8 grid grid-cols-2 gap-2.5 animate-fade-up [animation-delay:340ms] sm:grid-cols-4 lg:grid-cols-2">
            {proof.rating ? (
              <Proof
                icon={<Star className="size-4 fill-amber text-amber" />}
                big={proof.rating.average.toFixed(1)}
                small={`${proof.rating.count} reviews`}
              />
            ) : null}
            {showFixed ? (
              <Proof icon={<Wrench className="size-4 text-primary" />} big={plus(proof.fixed)} small="phones fixed" />
            ) : null}
            {warrantyDays > 0 ? (
              <Proof icon={<ShieldCheck className="size-4 text-success" />} big={`${warrantyDays} days`} small="warranty" />
            ) : null}
            <Proof icon={<BadgeCheck className="size-4 text-primary" />} big="Price first" small="before any work" />
            {!proof.rating || !showFixed ? (
              <Proof icon={<Clock3 className="size-4 text-primary" />} big="Same day" small="for most screens" />
            ) : null}
          </ul>
          {hours ? <p className="relative mt-4 text-xs text-muted-foreground">{hours}</p> : null}
        </div>

        {/* ── The picture: a phone following its own repair ─── */}
        <HeroVisual image={image} warrantyDays={warrantyDays} rating={proof.rating} />
      </div>

      {/* ── Brands we fix ───────────────────────────────────── */}
      <div className="mt-4 overflow-hidden rounded-[24px] bg-card py-4 sm:mt-5">
        <p className="mb-2.5 px-5 text-center text-xs font-bold tracking-[0.16em] text-muted-foreground uppercase">
          We fix every major brand
        </p>
        <div className="group relative [mask-image:linear-gradient(90deg,transparent,black_8%,black_92%,transparent)]">
          <div className="flex w-max animate-marquee-left gap-8 pr-8 [--marquee-duration:38s] group-hover:[animation-play-state:paused] motion-reduce:animate-none">
            {[...HERO_BRANDS, ...HERO_BRANDS].map((b, i) => (
              <span
                key={i}
                aria-hidden={i >= HERO_BRANDS.length}
                className="font-display text-lg font-extrabold tracking-tight whitespace-nowrap text-foreground/45"
              >
                {b}
              </span>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function Proof({ icon, big, small }: { icon: React.ReactNode; big: string; small: string }) {
  return (
    <li className="rounded-2xl bg-secondary/70 px-3.5 py-3">
      <p className="flex items-center gap-1.5 text-base font-extrabold tracking-tight">
        {icon}
        {big}
      </p>
      <p className="mt-0.5 text-xs font-medium text-muted-foreground">{small}</p>
    </li>
  );
}

// A navy panel with a phone showing the live repair tracker, and small cards
// floating around it. The shop's own photo, when set, goes behind it.
function HeroVisual({
  image,
  warrantyDays,
  rating,
}: {
  image: SiteImage;
  warrantyDays: number;
  rating: HeroProof["rating"];
}) {
  return (
    <div
      aria-hidden
      className="relative isolate min-h-[27rem] overflow-hidden rounded-[32px] bg-[linear-gradient(150deg,oklch(0.24_0.06_var(--brand-hue)),oklch(0.33_0.13_var(--brand-hue))_55%,oklch(0.5_0.235_var(--brand-hue)))] sm:min-h-[34rem]"
    >
      {image.src ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image.src} alt="" className="absolute inset-0 -z-10 size-full object-cover" />
          <div className="absolute inset-0 -z-10 bg-[linear-gradient(150deg,oklch(0.24_0.06_var(--brand-hue)),transparent)] opacity-80" />
        </>
      ) : null}
      {/* Grid lines and a glow */}
      <div className="absolute inset-0 -z-10 opacity-[0.12] [background-image:linear-gradient(white_1px,transparent_1px),linear-gradient(90deg,white_1px,transparent_1px)] [background-size:36px_36px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" />
      <div className="absolute top-1/2 left-1/2 -z-10 size-80 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/20 blur-3xl animate-glow-pulse" />

      {/* The phone */}
      <div className="absolute top-1/2 left-1/2 w-[13.5rem] -translate-x-1/2 -translate-y-1/2 animate-fade-up [animation-delay:200ms] sm:w-[15.5rem]">
        <div className="animate-float">
          <div className="rounded-[2.6rem] bg-[oklch(0.17_0.02_260)] p-2.5 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.65)] ring-1 ring-white/10">
            <div className="relative overflow-hidden rounded-[2.1rem] bg-card px-4 pt-3 pb-5">
              <div className="mx-auto h-5 w-20 rounded-full bg-[oklch(0.17_0.02_260)]" />
              <p className="mt-4 text-[10px] font-bold tracking-[0.14em] text-muted-foreground uppercase">Your repair</p>
              <p className="mt-0.5 text-[15px] leading-tight font-extrabold">iPhone 13 · Screen</p>
              <p className="text-[11px] text-muted-foreground">REP-0142 · Price agreed</p>

              <ol className="mt-4 space-y-2.5">
                {[
                  { label: "Received", done: true },
                  { label: "Checked, price OK'd", done: true },
                  { label: "Repairing", now: true },
                  { label: "Ready for pickup" },
                ].map((s) => (
                  <li key={s.label} className="flex items-center gap-2.5 text-[12px] font-semibold">
                    <span
                      className={cn(
                        "grid size-5 shrink-0 place-items-center rounded-full",
                        s.done
                          ? "bg-success text-white"
                          : s.now
                            ? "bg-primary text-primary-foreground"
                            : "border-2 border-border bg-card",
                      )}
                    >
                      {s.done ? <Check className="size-3" strokeWidth={3} /> : null}
                      {s.now ? <span className="size-1.5 animate-ping rounded-full bg-white" /> : null}
                    </span>
                    <span className={cn(!s.done && !s.now && "text-muted-foreground")}>{s.label}</span>
                  </li>
                ))}
              </ol>

              <div className="mt-4 h-2 overflow-hidden rounded-full bg-secondary">
                <div className="h-full w-2/3 rounded-full bg-[linear-gradient(90deg,var(--success),var(--primary))]" />
              </div>
              <p className="mt-2 text-[11px] font-semibold text-muted-foreground">Ready by 4:30 pm today</p>
            </div>
          </div>
        </div>
      </div>

      {/* Floating cards */}
      <Float className="top-6 left-4 sm:top-10 sm:left-8" delay="350ms">
        <span className="grid size-8 place-items-center rounded-xl bg-success/15 text-success">
          <Check className="size-4" strokeWidth={3} />
        </span>
        <span>
          <span className="block text-[13px] font-extrabold">Ready for pickup</span>
          <span className="block text-[11px] text-muted-foreground">Galaxy S21 · Battery</span>
        </span>
      </Float>

      {rating ? (
        <Float className="top-1/2 right-6 hidden -translate-y-1/2 sm:block" delay="500ms" slow>
          <span className="grid size-8 place-items-center rounded-xl bg-amber/15">
            <Star className="size-4 fill-amber text-amber" />
          </span>
          <span>
            <span className="block text-[13px] font-extrabold">{rating.average.toFixed(1)} / 5</span>
            <span className="block text-[11px] text-muted-foreground">{rating.count} reviews</span>
          </span>
        </Float>
      ) : null}

      <Float className="right-4 bottom-6 sm:right-8 sm:bottom-10" delay="650ms">
        <span className="grid size-8 place-items-center rounded-xl bg-primary/12 text-primary">
          <ShieldCheck className="size-4" />
        </span>
        <span>
          <span className="block text-[13px] font-extrabold">
            {warrantyDays > 0 ? `${warrantyDays}-day warranty` : "Warranty on parts"}
          </span>
          <span className="block text-[11px] text-muted-foreground">On our repairs</span>
        </span>
      </Float>
    </div>
  );
}

function Float({
  className,
  delay,
  slow = false,
  children,
}: {
  className: string;
  delay: string;
  slow?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("absolute z-10", className)}>
      <div className="animate-fade-up" style={{ animationDelay: delay }}>
        <div
          className={cn(
            "flex items-center gap-2.5 rounded-2xl bg-card/95 py-2.5 pr-4 pl-2.5 text-foreground shadow-xl shadow-black/20 backdrop-blur",
            slow ? "animate-[float-y_7s_ease-in-out_infinite]" : "animate-[float-y_5.5s_ease-in-out_infinite]",
          )}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
