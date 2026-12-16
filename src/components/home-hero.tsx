import { ArrowDown, Check, ShieldCheck, Star } from "lucide-react";
import { Button } from "@/components/ui/button";
import { WhatsAppIcon } from "@/components/whatsapp";
import type { SiteImage } from "@/lib/site-images";
import { cn } from "@/lib/utils";

// The first thing a visitor sees. Built on what repair-shop landing pages that
// convert have in common: a plain promise in the headline, one big button
// (here: a free price) and WhatsApp beside it. Kept short on purpose: the
// proof (reviews, warranty) lives in the picture, not in more text.
// On a phone and tablet it is one block: the video with the headline laid
// over it and the two buttons underneath. Wide screens keep the words beside
// the picture, with the short description.

export type HeroProof = {
  /** Approved reviews: shown when there are at least three. */
  rating: { average: number; count: number } | null;
  /** Finished repairs: shown once there are enough to be worth saying. */
  fixed: number;
};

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
  chat,
  warrantyDays,
  proof,
  image,
}: {
  chat: string | null;
  warrantyDays: number;
  proof: HeroProof;
  image: SiteImage;
}) {
  return (
    <section aria-labelledby="hero-title" className="hero-motion relative">
      {/* ── Phones and tablets: one block ─────────────────── */}
      <div className="rounded-[32px] bg-card p-2 lg:hidden">
        <div className="relative">
          <HeroVisual
            image={image}
            warrantyDays={warrantyDays}
            rating={proof.rating}
            bare
            className="min-h-[30rem] rounded-[26px] sm:min-h-[36rem]"
          />
          {/* Dark at the bottom so the headline reads on any frame. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 rounded-[26px] bg-gradient-to-t from-black/85 via-black/30 via-45% to-transparent"
          />
          <h1
            id="hero-title"
            className="font-display absolute inset-x-0 bottom-0 p-5 text-[2.4rem] leading-[1.03] font-extrabold tracking-tight text-balance text-white animate-fade-up sm:p-8 sm:text-6xl"
          >
            Broken phone? Don&apos;t worry.{" "}
            <span className="text-[oklch(0.82_0.11_var(--brand-hue))]">We are here for you.</span>
          </h1>
        </div>
        <div className={cn("grid gap-2 px-1 pt-3 pb-1 animate-fade-up [animation-delay:200ms]", chat && "grid-cols-2")}>
          <Button asChild size="lg" className="group h-13 rounded-2xl px-3 text-[15px] shadow-lg shadow-primary/25">
            <a href="#get-a-price">
              Get a free price
              <ArrowDown className="transition-transform group-hover:translate-y-0.5" />
            </a>
          </Button>
          {chat ? (
            <Button asChild size="lg" variant="secondary" className="h-13 rounded-2xl px-3 text-[15px]">
              <a href={chat} target="_blank" rel="noopener noreferrer">
                <WhatsAppIcon className="size-5 text-success" /> WhatsApp us
              </a>
            </Button>
          ) : null}
        </div>
      </div>

      {/* ── Wide screens: words beside the picture ──────────── */}
      <div className="hidden gap-5 lg:grid lg:grid-cols-[1.3fr_1fr] lg:items-stretch">
        {/* ── Words and buttons ─────────────────────────────── */}
        <div className="relative flex flex-col justify-center overflow-hidden rounded-[32px] bg-card px-5 py-8 sm:px-12 sm:py-14">
          {/* A soft glow behind the headline */}
          <div
            aria-hidden
            className="pointer-events-none absolute -top-24 -left-20 size-72 rounded-full bg-primary/15 blur-3xl animate-glow-pulse"
          />

          {/* The same headline as above; only one of the two is ever shown. */}
          <h1
            className="font-display relative text-[2.55rem] leading-[1.02] font-extrabold tracking-tight text-balance animate-fade-up sm:text-6xl lg:text-[3.35rem] xl:text-[3.75rem]"
          >
            Broken phone? Don&apos;t worry. <span className="text-gradient">We are here for you.</span>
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
          </p>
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

// The shop's own photo or video, shown bare. Without one: a navy panel with a
// phone showing the live repair tracker and small cards floating around it
// (pickup, rating, warranty).
function HeroVisual({
  image,
  warrantyDays,
  rating,
  bare = false,
  className,
}: {
  image: SiteImage;
  warrantyDays: number;
  rating: HeroProof["rating"];
  /** Leave off the floating cards, for when a headline sits on top. */
  bare?: boolean;
  className?: string;
}) {
  return (
    <div
      aria-hidden
      className={cn(
        "relative isolate min-h-[27rem] overflow-hidden rounded-[32px] bg-[linear-gradient(150deg,oklch(0.24_0.06_var(--brand-hue)),oklch(0.33_0.13_var(--brand-hue))_55%,oklch(0.5_0.235_var(--brand-hue)))] sm:min-h-[34rem]",
        className,
      )}
    >
      {image.src ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={image.src} alt="" className="absolute inset-0 -z-10 size-full object-cover" />
          {image.video ? (
            // Muted and inline, so phones play it by themselves; hidden for
            // visitors who ask for less motion, who see the still above.
            <video
              src={image.video}
              poster={image.src}
              autoPlay
              muted
              loop
              playsInline
              preload="auto"
              className="absolute inset-0 -z-10 size-full object-cover motion-reduce:hidden"
            />
          ) : null}
          {/* A light tint in the shop's colour over the picture. */}
          <div
            className={cn(
              "absolute inset-0 -z-10 bg-[linear-gradient(150deg,oklch(0.24_0.06_var(--brand-hue)),transparent)]",
              image.video ? "opacity-45" : "opacity-80",
            )}
          />
        </>
      ) : null}
      {/* Grid lines, only on the drawing */}
      {image.src ? null : (
        <div className="absolute inset-0 -z-10 opacity-[0.12] [background-image:linear-gradient(white_1px,transparent_1px),linear-gradient(90deg,white_1px,transparent_1px)] [background-size:36px_36px] [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" />
      )}
      {/* On the drawing only: a glow and a phone showing the repair tracker.
          A photo or video is the picture itself, so nothing covers it. */}
      {image.src ? null : (
        <>
          <div className="absolute top-1/2 left-1/2 -z-10 size-80 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/20 blur-3xl animate-glow-pulse" />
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
        </>
      )}

      {/* Floating cards, on the drawing only: a photo or video shows bare. */}
      {image.src || bare ? null : (
        <>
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
        </>
      )}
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
