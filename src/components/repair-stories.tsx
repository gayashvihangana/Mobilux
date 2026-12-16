"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowRight, Check, ChevronLeft, ChevronRight, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { WhatsAppIcon } from "@/components/whatsapp";
import { cn } from "@/lib/utils";

// Repairs the shop has done, on the home page: the photos (sliding by on
// their own, cover first), the phone, what was wrong and what was done.
// Tapping one opens all its photos.

export type RepairStoryItem = {
  id: string;
  device: string;
  issue: string;
  solution: string;
  photos: string[];
  /** "Dec 2026" */
  when: string;
  /** A WhatsApp link that asks about this repair, when the shop has WhatsApp. */
  ask: string | null;
};

const FIRST_SHOWN = 6;

export function RepairStories({ stories }: { stories: RepairStoryItem[] }) {
  const [open, setOpen] = useState<{ story: RepairStoryItem; at: number } | null>(null);
  const [all, setAll] = useState(false);
  const shown = all ? stories : stories.slice(0, FIRST_SHOWN);

  return (
    <>
      <ul className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-3 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3">
        {shown.map((s, i) => (
          <li key={s.id} className="w-[82%] shrink-0 snap-start sm:w-auto">
            <StoryCard story={s} offset={(i % 3) * 1100} onOpen={(at) => setOpen({ story: s, at })} />
          </li>
        ))}
      </ul>
      {stories.length > FIRST_SHOWN ? (
        <div className="hidden justify-center sm:flex">
          <Button variant="secondary" size="lg" className="rounded-2xl bg-card" onClick={() => setAll((v) => !v)}>
            {all ? "Show fewer" : `See all ${stories.length} repairs`}
          </Button>
        </div>
      ) : null}
      <StoryViewer story={open?.story ?? null} start={open?.at ?? 0} onClose={() => setOpen(null)} />
    </>
  );
}

// How long each photo shows on a card before the next slides in.
const SLIDE_MS = 3500;

/**
 * Moves a card through its photos while it is on screen. Stops while the
 * pointer rests on it (so a photo can be looked at), and never moves for
 * people who have asked their device for less motion. `offset` delays the
 * first change, so cards side by side don't all turn at once.
 */
function useSlides(count: number, offset: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const [visible, setVisible] = useState(false);
  const [hover, setHover] = useState(false);
  const [still, setStill] = useState(false);
  const [first, setFirst] = useState(true);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const read = () => setStill(mq.matches);
    read();
    mq.addEventListener("change", read);
    return () => mq.removeEventListener("change", read);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el || count < 2) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.5 });
    io.observe(el);
    return () => io.disconnect();
  }, [count]);

  const playing = count > 1 && visible && !hover && !still;
  const duration = first ? SLIDE_MS + offset : SLIDE_MS;

  useEffect(() => {
    if (!playing) return;
    const t = window.setTimeout(() => {
      setFirst(false);
      setIndex((i) => (i + 1) % count);
    }, duration);
    return () => window.clearTimeout(t);
  }, [playing, index, count, duration]);

  // Stepping by hand (the arrows) ends the delayed first turn too.
  const go = (d: number) => {
    setFirst(false);
    setIndex((i) => (i + d + count) % count);
  };

  return {
    ref,
    index,
    go,
    playing,
    duration,
    still,
    hoverProps: { onPointerEnter: () => setHover(true), onPointerLeave: () => setHover(false) },
  };
}

function StoryCard({
  story,
  offset,
  onOpen,
}: {
  story: RepairStoryItem;
  offset: number;
  /** Opens the photos, on the one the card is showing. */
  onOpen: (at: number) => void;
}) {
  const count = story.photos.length;
  const { ref, index, go, playing, duration, still, hoverProps } = useSlides(count, offset);

  return (
    // A box, not a button: the open button and the arrows sit side by side
    // inside it, as buttons can't hold buttons.
    <div
      ref={ref}
      {...hoverProps}
      className="group relative aspect-[4/5] w-full overflow-hidden rounded-[24px] bg-ink shadow-[0_1px_2px_rgb(11_27_51/0.06)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_22px_44px_-18px_rgb(11_27_51/0.45)]"
    >
      {story.photos.map((url, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={url}
          src={url}
          alt={i === index ? `${story.device}, repaired` : ""}
          aria-hidden={i !== index}
          loading="lazy"
          draggable={false}
          className="absolute inset-0 size-full object-cover"
          style={{
            opacity: i === index ? 1 : 0,
            // A slow push-in on the photo on show; none when motion is off.
            transform: i === index && !still ? "scale(1.07)" : "scale(1)",
            transition: still ? "none" : `opacity 600ms ease, transform ${SLIDE_MS + 1500}ms linear`,
          }}
        />
      ))}
      {/* Dark at the top and bottom so the labels read on any photo. */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 via-35% to-black/25" />

      {count > 1 ? (
        // One bar per photo; the one on show fills while it shows.
        <div className="absolute inset-x-3 top-2.5 flex gap-1" aria-hidden>
          {story.photos.map((url, i) => (
            <span key={url} className="h-[3px] flex-1 overflow-hidden rounded-full bg-white/35">
              {i < index || (i === index && !playing) ? (
                <span className="block size-full bg-white" />
              ) : i === index ? (
                <span
                  key={`${index}-${duration}`}
                  className="block size-full origin-left bg-white"
                  style={{ animation: `story-fill ${duration}ms linear forwards` }}
                />
              ) : null}
            </span>
          ))}
        </div>
      ) : null}

      {count > 1 ? (
        <span className="absolute top-5 right-3.5 text-[11px] font-semibold text-white/90 tabular-nums [text-shadow:0_1px_3px_rgb(0_0_0/0.6)]">
          {index + 1}/{count}
        </span>
      ) : null}

      <div className="absolute inset-x-0 bottom-0 p-4">
        <p className="text-xs font-semibold text-white/70">{story.when}</p>
        <h3 className="font-display text-xl leading-tight font-extrabold text-white">{story.device}</h3>
      </div>

      {/* The whole card opens the repair. */}
      <button
        type="button"
        onClick={() => onOpen(index)}
        className="absolute inset-0 z-10 rounded-[24px] outline-none focus-visible:ring-4 focus-visible:ring-ring/50 focus-visible:ring-inset"
        aria-label={`See the ${story.device} repair`}
      />

      {count > 1 ? (
        <>
          <CardArrow side="left" onClick={() => go(-1)} />
          <CardArrow side="right" onClick={() => go(1)} />
        </>
      ) : null}
    </div>
  );
}

/** Previous / next on a card; shows when the pointer is over the card. */
function CardArrow({ side, onClick }: { side: "left" | "right"; onClick: () => void }) {
  const Icon = side === "left" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={side === "left" ? "Previous photo" : "Next photo"}
      className={cn(
        "absolute top-1/2 z-20 grid size-10 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-ink shadow-lg transition duration-200 hover:scale-105 hover:bg-white",
        "opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
        side === "left" ? "left-3 -translate-x-1 group-hover:translate-x-0" : "right-3 translate-x-1 group-hover:translate-x-0",
      )}
    >
      <Icon className="size-5" strokeWidth={2.5} />
    </button>
  );
}

// ── The opened repair ────────────────────────────────────────────────

function StoryViewer({
  story,
  start,
  onClose,
}: {
  story: RepairStoryItem | null;
  /** The photo to open on: the one its card was showing. */
  start: number;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(0);
  const [shownId, setShownId] = useState<string | null>(null);
  // Every opening starts on the photo its card was showing.
  const id = story?.id ?? null;
  if (id !== shownId) {
    setShownId(id);
    setIndex(story ? Math.min(start, story.photos.length - 1) : 0);
  }
  const count = story?.photos.length ?? 0;
  const step = (d: number) => count > 1 && setIndex((i) => (i + d + count) % count);

  // Swipe between photos on touch screens.
  const swipe = useRef<number | null>(null);

  return (
    <Dialog open={story != null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100dvh-1.5rem)] max-w-[min(68rem,calc(100%-1.5rem))] gap-0 overflow-y-auto rounded-[32px] border-0 bg-card p-0 shadow-2xl max-md:flex max-md:flex-col sm:max-w-[min(68rem,calc(100%-2rem))] md:grid md:grid-cols-[minmax(0,1.5fr)_minmax(20rem,1fr)] md:overflow-hidden"
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") step(1);
          if (e.key === "ArrowLeft") step(-1);
        }}
      >
        {story ? (
          <>
            {/* Photos */}
            <div
              className="relative h-[min(62dvh,125vw)] w-full shrink-0 touch-pan-y overflow-hidden bg-black select-none md:h-[min(46rem,calc(100dvh-1.5rem))]"
              onPointerDown={(e) => (swipe.current = e.clientX)}
              onPointerUp={(e) => {
                if (swipe.current == null) return;
                const dx = e.clientX - swipe.current;
                swipe.current = null;
                if (Math.abs(dx) > 40) step(dx < 0 ? 1 : -1);
              }}
            >
              {/* The same photo, blurred, fills the space around it. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                key={`bg-${index}`}
                src={story.photos[index]}
                alt=""
                aria-hidden
                className="absolute inset-0 size-full scale-110 object-cover opacity-60 blur-2xl"
              />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                key={story.photos[index]}
                src={story.photos[index]}
                alt={`${story.device}, photo ${index + 1} of ${count}`}
                draggable={false}
                className="relative size-full animate-fade-in object-contain"
              />

              {count > 1 ? (
                <>
                  <span className="absolute top-4 left-4 text-xs font-semibold text-white/90 tabular-nums [text-shadow:0_1px_3px_rgb(0_0_0/0.6)]">
                    {index + 1}/{count}
                  </span>
                  <ViewerArrow side="left" onClick={() => step(-1)} />
                  <ViewerArrow side="right" onClick={() => step(1)} />
                  <div className="absolute inset-x-0 bottom-4 flex justify-center">
                    <div className="flex gap-1.5 rounded-full bg-black/35 p-1.5 ring-1 ring-white/10 backdrop-blur-md">
                      {story.photos.map((url, i) => (
                        <button
                          key={url}
                          type="button"
                          onClick={() => setIndex(i)}
                          aria-label={`Photo ${i + 1}`}
                          aria-current={i === index}
                          className={cn(
                            "h-2 rounded-full transition-all duration-300",
                            i === index ? "w-6 bg-white" : "w-2 bg-white/45 hover:bg-white/75",
                          )}
                        />
                      ))}
                    </div>
                  </div>
                </>
              ) : null}

              {/* Close, on the photo on phones. */}
              <button
                type="button"
                onClick={onClose}
                className="absolute top-3 right-3 grid size-10 place-items-center rounded-full bg-black/45 text-white ring-1 ring-white/15 backdrop-blur-md hover:bg-black/65 md:hidden"
                aria-label="Close"
              >
                <X className="size-5" />
              </button>
            </div>

            {/* Details */}
            <div className="flex flex-col p-6 sm:p-8 md:overflow-y-auto">
              <div className="flex items-start justify-between gap-4">
                <span className="pt-1 text-sm font-semibold text-muted-foreground">{story.when}</span>
                <button
                  type="button"
                  onClick={onClose}
                  className="-mt-1 -mr-2 hidden size-10 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground md:grid"
                  aria-label="Close"
                >
                  <X className="size-5" />
                </button>
              </div>
              <DialogTitle className="mt-4 font-display text-3xl leading-[1.1] font-extrabold tracking-tight">
                {story.device}
              </DialogTitle>
              <DialogDescription className="mt-1.5 text-sm text-muted-foreground">
                Repaired at our shop
              </DialogDescription>

              {/* Problem, then fix, joined like two steps. */}
              <ol className="relative mt-7 space-y-6">
                <span aria-hidden className="absolute top-9 bottom-9 left-[1.1875rem] w-0.5 rounded-full bg-gradient-to-b from-rose-500/50 to-success/50" />
                <Step tone="problem" label="The problem" text={story.issue} />
                <Step tone="fix" label="What we did" text={story.solution} />
              </ol>

              <div className="mt-8 rounded-3xl bg-secondary p-5 md:mt-auto">
                <p className="font-bold">Same problem with your phone?</p>
                <p className="mt-0.5 text-sm text-muted-foreground">Send it to us. Prices are free and take a minute.</p>
                <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                  <Button asChild size="lg" className="h-12 rounded-2xl">
                    <a href="#get-a-price" onClick={onClose}>
                      Get a free price <ArrowRight className="size-4" />
                    </a>
                  </Button>
                  {story.ask ? (
                    <Button asChild size="lg" variant="outline" className="h-12 rounded-2xl bg-card">
                      <a href={story.ask} target="_blank" rel="noopener noreferrer">
                        <WhatsAppIcon className="size-5" /> WhatsApp
                      </a>
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function ViewerArrow({ side, onClick }: { side: "left" | "right"; onClick: () => void }) {
  const Icon = side === "left" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      onClick={onClick}
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
      aria-label={side === "left" ? "Previous photo" : "Next photo"}
      className={cn(
        "absolute top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white/90 text-ink shadow-lg transition hover:scale-105 hover:bg-white",
        side === "left" ? "left-4" : "right-4",
      )}
    >
      <Icon className="size-6" strokeWidth={2.5} />
    </button>
  );
}

function Step({ tone, label, text }: { tone: "problem" | "fix"; label: string; text: string }) {
  const Icon = tone === "fix" ? Check : TriangleAlert;
  return (
    <li className="relative flex gap-4">
      <span
        className={cn(
          "relative grid size-10 shrink-0 place-items-center rounded-2xl ring-4 ring-card",
          tone === "fix" ? "bg-success text-white" : "bg-rose-500 text-white",
        )}
      >
        <Icon className="size-5" strokeWidth={2.5} />
      </span>
      <div className="min-w-0 pt-0.5">
        <p className="text-xs font-bold tracking-wide text-muted-foreground uppercase">{label}</p>
        <p className="mt-1 text-base leading-snug font-semibold">{text}</p>
      </div>
    </li>
  );
}
