"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

// The shop's own photos on the website: phones it has fixed, and customers'
// feedback. Tapping one opens it big, with arrows to the next.

export type ShopPhotoItem = { id: string; url: string; caption: string | null };

/** The Facebook "f", drawn so it needs no icon set that carries brand logos. */
export function FacebookIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className={cn("size-5", className)} fill="currentColor">
      <path d="M13.5 22v-8.2h2.8l.4-3.2h-3.2V8.6c0-.9.3-1.6 1.6-1.6H17V4.1c-.3 0-1.3-.1-2.5-.1-2.4 0-4.1 1.5-4.1 4.2v2.4H7.6v3.2h2.8V22h3.1Z" />
    </svg>
  );
}

export function FacebookButton({ href, className }: { href: string; className?: string }) {
  return (
    <Button asChild size="lg" variant="secondary" className={cn("h-12 rounded-2xl", className)}>
      <a href={href} target="_blank" rel="noopener noreferrer">
        <FacebookIcon className="text-[#1877F2]" /> See our Facebook page
        <ExternalLink className="size-4 opacity-50" />
      </a>
    </Button>
  );
}

function Viewer({
  photos,
  index,
  onIndex,
  label,
}: {
  photos: ShopPhotoItem[];
  index: number | null;
  onIndex: (i: number | null) => void;
  label: string;
}) {
  const photo = index == null ? null : photos[index];
  const step = (d: number) => index != null && onIndex((index + d + photos.length) % photos.length);
  return (
    <Dialog open={photo != null} onOpenChange={(open) => !open && onIndex(null)}>
      <DialogContent
        showCloseButton={false}
        className="max-w-[min(56rem,calc(100%-2rem))] gap-0 overflow-hidden rounded-[24px] border-0 bg-ink p-0 sm:max-w-[min(56rem,calc(100%-2rem))]"
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") step(1);
          if (e.key === "ArrowLeft") step(-1);
        }}
      >
        <DialogTitle className="sr-only">{photo?.caption || label}</DialogTitle>
        {photo ? (
          <div className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.url} alt={photo.caption ?? ""} className="max-h-[78dvh] w-full object-contain" />
            <button
              type="button"
              onClick={() => onIndex(null)}
              className="absolute top-3 right-3 grid size-10 place-items-center rounded-full bg-black/50 text-white backdrop-blur hover:bg-black/70"
              aria-label="Close"
            >
              <X className="size-5" />
            </button>
            {photos.length > 1 ? (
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
            {photo.caption ? (
              <p className="bg-ink px-5 py-3 text-sm font-semibold text-ink-foreground">{photo.caption}</p>
            ) : null}
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function Thumb({
  photo,
  onOpen,
  className,
}: {
  photo: ShopPhotoItem;
  onOpen: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onOpen}
      className={cn(
        "group relative overflow-hidden rounded-[18px] bg-secondary focus-visible:ring-4 focus-visible:ring-ring/30 focus-visible:outline-none",
        className,
      )}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={photo.url}
        alt={photo.caption ?? ""}
        loading="lazy"
        className="size-full object-cover transition duration-500 group-hover:scale-105"
      />
      {photo.caption ? (
        <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-3 pt-8 pb-2.5 text-left text-xs font-semibold text-white sm:text-sm">
          {photo.caption}
        </span>
      ) : null}
    </button>
  );
}

/** A small strip for the moment someone decides: our work, and Facebook. */
export function ShopProof({ photos, facebookUrl }: { photos: ShopPhotoItem[]; facebookUrl: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const shown = photos.slice(0, 4);
  return (
    <div className="space-y-3 rounded-2xl border-2 border-border p-4">
      {shown.length > 0 ? (
        <>
          <p className="text-sm font-bold">Phones we&apos;ve fixed</p>
          <div className="grid grid-cols-4 gap-2">
            {shown.map((p, i) => (
              <Thumb key={p.id} photo={{ ...p, caption: null }} onOpen={() => setOpen(i)} className="aspect-square" />
            ))}
          </div>
          <Viewer photos={photos} index={open} onIndex={setOpen} label="Phones we've fixed" />
        </>
      ) : null}
      {facebookUrl ? <FacebookButton href={facebookUrl} className="w-full" /> : null}
    </div>
  );
}

/** A full gallery for the home page. */
export function PhotoGallery({ photos, label }: { photos: ShopPhotoItem[]; label: string }) {
  const [open, setOpen] = useState<number | null>(null);
  return (
    <>
      <div className="-mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none] sm:mx-0 sm:grid sm:grid-cols-3 sm:overflow-visible sm:px-0 lg:grid-cols-4">
        {photos.map((p, i) => (
          <Thumb
            key={p.id}
            photo={p}
            onOpen={() => setOpen(i)}
            className="aspect-[4/5] w-[70%] shrink-0 snap-start sm:w-auto"
          />
        ))}
      </div>
      <Viewer photos={photos} index={open} onIndex={setOpen} label={label} />
    </>
  );
}
