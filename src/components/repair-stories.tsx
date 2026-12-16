"use client";

import { useState } from "react";
import { Camera, Check, ChevronLeft, ChevronRight, Wrench, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { WhatsAppIcon } from "@/components/whatsapp";
import { cn } from "@/lib/utils";

// Repairs the shop has done, on the home page: the cover photo, the phone,
// what was wrong and what was done. Tapping one opens all its photos.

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
  const [open, setOpen] = useState<RepairStoryItem | null>(null);
  const [all, setAll] = useState(false);
  const shown = all ? stories : stories.slice(0, FIRST_SHOWN);

  return (
    <>
      <ul className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-3 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-4 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3">
        {shown.map((s) => (
          <li key={s.id} className="w-[82%] shrink-0 snap-start sm:w-auto">
            <StoryCard story={s} onOpen={() => setOpen(s)} />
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
      <StoryViewer story={open} onClose={() => setOpen(null)} />
    </>
  );
}

function StoryCard({ story, onOpen }: { story: RepairStoryItem; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group relative block aspect-[4/5] w-full overflow-hidden rounded-[24px] bg-ink text-left shadow-[0_1px_2px_rgb(11_27_51/0.06)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_22px_44px_-18px_rgb(11_27_51/0.45)] focus-visible:ring-4 focus-visible:ring-ring/40 focus-visible:outline-none"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={story.photos[0]}
        alt={`${story.device}, repaired`}
        loading="lazy"
        className="absolute inset-0 size-full object-cover transition duration-700 group-hover:scale-[1.04]"
      />
      {/* Dark at the bottom so the words read on any photo. */}
      <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 via-45% to-transparent to-75%" />

      <span className="absolute top-3 left-3 inline-flex items-center gap-1 rounded-full bg-success px-2.5 py-1 text-xs font-bold text-white shadow-sm">
        <Check className="size-3.5" strokeWidth={3} /> Fixed
      </span>
      {story.photos.length > 1 ? (
        <span className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-xs font-bold text-white backdrop-blur">
          <Camera className="size-3.5" /> {story.photos.length}
        </span>
      ) : null}

      <div className="absolute inset-x-0 bottom-0 space-y-3 p-4">
        <div>
          <p className="text-xs font-semibold text-white/70">{story.when}</p>
          <h3 className="font-display text-xl leading-tight font-extrabold text-white">{story.device}</h3>
        </div>
        <dl className="space-y-2 rounded-2xl bg-white/12 p-3 ring-1 ring-white/15 backdrop-blur-md">
          <PhotoLine tone="problem" label="Problem" text={story.issue} />
          <PhotoLine tone="fix" label="We did" text={story.solution} />
        </dl>
      </div>
    </button>
  );
}

/** A problem or fix line laid over the photo: white text on the dark glass. */
function PhotoLine({ tone, label, text }: { tone: "problem" | "fix"; label: string; text: string }) {
  const Icon = tone === "fix" ? Check : Wrench;
  return (
    <div className="flex items-start gap-2.5">
      <span
        className={cn(
          "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full text-white",
          tone === "fix" ? "bg-success" : "bg-warning",
        )}
      >
        <Icon className="size-3" strokeWidth={3} />
      </span>
      <div className="min-w-0">
        <dt className="sr-only">{label}</dt>
        <dd className="line-clamp-2 text-sm leading-snug font-semibold text-white">{text}</dd>
      </div>
    </div>
  );
}

function Line({
  tone,
  label,
  text,
  full,
}: {
  tone: "problem" | "fix";
  label: string;
  text: string;
  full?: boolean;
}) {
  const Icon = tone === "fix" ? Check : Wrench;
  return (
    <div className="flex items-start gap-2.5">
      <span
        className={cn(
          "mt-0.5 grid size-6 shrink-0 place-items-center rounded-full",
          tone === "fix" ? "bg-success/15 text-success" : "bg-warning/15 text-warning",
        )}
      >
        <Icon className="size-3.5" strokeWidth={2.75} />
      </span>
      <div className="min-w-0">
        <dt className="text-[11px] font-bold tracking-wide text-muted-foreground uppercase">{label}</dt>
        <dd className={cn("text-sm leading-snug font-semibold", !full && "line-clamp-2")}>{text}</dd>
      </div>
    </div>
  );
}

function StoryViewer({ story, onClose }: { story: RepairStoryItem | null; onClose: () => void }) {
  const [index, setIndex] = useState(0);
  const [shownId, setShownId] = useState<string | null>(null);
  // Every opening starts on the first (cover) photo.
  const id = story?.id ?? null;
  if (id !== shownId) {
    setShownId(id);
    setIndex(0);
  }
  const count = story?.photos.length ?? 0;
  const step = (d: number) => count > 1 && setIndex((i) => (i + d + count) % count);

  return (
    <Dialog open={story != null} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] max-w-[min(64rem,calc(100%-2rem))] gap-0 overflow-y-auto rounded-[28px] border-0 p-0 sm:max-w-[min(64rem,calc(100%-2rem))] md:grid md:grid-cols-[1.35fr_1fr] md:overflow-hidden"
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") step(1);
          if (e.key === "ArrowLeft") step(-1);
        }}
      >
        {story ? (
          <>
            <div className="relative flex flex-col bg-ink">
              <div className="relative grid min-h-0 flex-1 place-items-center">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={story.photos[index]}
                  alt={`${story.device}, photo ${index + 1} of ${count}`}
                  className="max-h-[52dvh] w-full object-contain md:max-h-[78dvh]"
                />
                {count > 1 ? (
                  <>
                    <button
                      type="button"
                      onClick={() => step(-1)}
                      className="absolute top-1/2 left-3 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-white backdrop-blur hover:bg-black/70"
                      aria-label="Previous photo"
                    >
                      <ChevronLeft className="size-6" />
                    </button>
                    <button
                      type="button"
                      onClick={() => step(1)}
                      className="absolute top-1/2 right-3 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-white backdrop-blur hover:bg-black/70"
                      aria-label="Next photo"
                    >
                      <ChevronRight className="size-6" />
                    </button>
                  </>
                ) : null}
              </div>
              {count > 1 ? (
                <div className="flex justify-center gap-2 overflow-x-auto p-3 [scrollbar-width:none]">
                  {story.photos.map((url, i) => (
                    <button
                      key={url}
                      type="button"
                      onClick={() => setIndex(i)}
                      aria-label={`Photo ${i + 1}`}
                      aria-current={i === index}
                      className={cn(
                        "size-14 shrink-0 overflow-hidden rounded-xl ring-2 transition",
                        i === index ? "ring-white" : "opacity-55 ring-transparent hover:opacity-90",
                      )}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={url} alt="" className="size-full object-cover" />
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="relative flex flex-col gap-5 bg-card p-6 sm:p-7 md:overflow-y-auto">
              <button
                type="button"
                onClick={onClose}
                className="absolute top-4 right-4 grid size-10 place-items-center rounded-full bg-secondary text-foreground hover:bg-secondary/70"
                aria-label="Close"
              >
                <X className="size-5" />
              </button>
              <div className="pr-12">
                <span className="inline-flex items-center gap-1 rounded-full bg-success/15 px-2.5 py-1 text-xs font-bold text-success">
                  <Check className="size-3.5" strokeWidth={3} /> Fixed in our shop · {story.when}
                </span>
                <DialogTitle className="mt-3 font-display text-2xl leading-tight font-extrabold tracking-tight">
                  {story.device}
                </DialogTitle>
                <DialogDescription className="sr-only">
                  Problem: {story.issue}. What we did: {story.solution}.
                </DialogDescription>
              </div>
              <dl className="space-y-4 rounded-2xl bg-secondary p-4">
                <Line tone="problem" label="Problem" text={story.issue} full />
                <Line tone="fix" label="What we did" text={story.solution} full />
              </dl>
              <div className="mt-auto space-y-2.5">
                <p className="text-sm font-semibold text-muted-foreground">Same problem with your phone?</p>
                <div className="grid gap-2.5 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
                  <Button asChild size="lg" className="h-12 rounded-2xl">
                    <a href="#get-a-price" onClick={onClose}>
                      Get a free price
                    </a>
                  </Button>
                  {story.ask ? (
                    <Button asChild size="lg" variant="secondary" className="h-12 rounded-2xl">
                      <a href={story.ask} target="_blank" rel="noopener noreferrer">
                        <WhatsAppIcon className="size-5" /> Ask on WhatsApp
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
