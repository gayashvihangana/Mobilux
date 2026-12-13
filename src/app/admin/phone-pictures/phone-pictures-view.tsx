"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { Camera, ImagePlus, Loader2, MoreHorizontal, Search, Trash2 } from "lucide-react";
import type { DeviceType } from "@prisma/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { DeviceArt } from "@/components/device-art";
import { normaliseDevice } from "@/lib/devices";
import { tidyDevicePhoto, type TidiedPhoto } from "@/lib/device-photo-image";
import { removeDevicePhoto, saveDevicePhoto } from "@/lib/actions/device-photos";
import { cn } from "@/lib/utils";

export type PictureItem = {
  key: string;
  brand: string;
  model: string;
  deviceType: DeviceType;
  /** How many repairs of this model the shop has booked. */
  repairs: number;
  photo: string | null;
};

type Show = "repaired" | "all" | "photos" | "drawings";

const SHOWS: { id: Show; label: string }[] = [
  { id: "repaired", label: "Repaired here" },
  { id: "all", label: "All models" },
  { id: "photos", label: "With a photo" },
  { id: "drawings", label: "Drawing only" },
];

const PAGE = 60;

export function PhonePicturesView({ items: initial, initialQuery }: { items: PictureItem[]; initialQuery: string }) {
  const [items, setItems] = useState(initial);
  const [q, setQ] = useState(initialQuery);
  const [show, setShow] = useState<Show>(
    initialQuery || !initial.some((i) => i.repairs > 0) ? "all" : "repaired",
  );
  const [brand, setBrand] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const [editing, setEditing] = useState<PictureItem | null>(null);
  const [source, setSource] = useState<File | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const brands = useMemo(() => {
    const count = new Map<string, number>();
    for (const i of items) count.set(i.brand, (count.get(i.brand) ?? 0) + (i.repairs || 0.001));
    return [...count.entries()].sort((a, b) => b[1] - a[1]).map(([b]) => b);
  }, [items]);

  const shown = useMemo(() => {
    const words = normaliseDevice(q).split(" ").filter(Boolean);
    return items.filter((i) => {
      if (brand && i.brand !== brand) return false;
      if (show === "repaired" && i.repairs === 0) return false;
      if (show === "photos" && !i.photo) return false;
      if (show === "drawings" && i.photo) return false;
      const name = normaliseDevice(`${i.brand} ${i.model}`);
      return words.every((w) => name.includes(w));
    });
  }, [items, q, show, brand]);

  const withPhoto = items.filter((i) => i.photo).length;

  function choose(item: PictureItem) {
    setEditing(item);
    if (fileRef.current) {
      fileRef.current.value = "";
      fileRef.current.click();
    }
  }

  function saved(key: string, url: string | null) {
    setItems((list) => list.map((i) => (i.key === key ? { ...i, photo: url } : i)));
  }

  return (
    <div className="space-y-4">
      <div className="min-w-0">
        <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">Phone pictures</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          One front-view picture per model, shown on every repair of it. A model with no photo gets a drawing.
          {withPhoto > 0 ? ` ${withPhoto} ${withPhoto === 1 ? "model has" : "models have"} a photo.` : ""}
        </p>
      </div>

      <section className="flex gap-4 rounded-[1.75rem] bg-card p-4 sm:p-5">
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary">
          <Camera className="size-5" />
        </span>
        <div className="min-w-0 text-sm">
          <p className="font-extrabold">For pictures that match</p>
          <p className="text-muted-foreground">
            Photograph the phone from the front, standing upright, screen facing you, on a plain white or
            single-colour background. The background is cleared and the edges trimmed for you, so every
            phone fills its picture the same way.
          </p>
        </div>
      </section>

      <div className="flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative md:w-80">
          <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setLimit(PAGE);
            }}
            placeholder="Search a model"
            aria-label="Search models"
            className="h-12 rounded-2xl border-transparent bg-card pl-11"
          />
        </div>
        <nav aria-label="Show" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
          {SHOWS.map((s) => (
            <Chip
              key={s.id}
              on={show === s.id}
              onClick={() => {
                setShow(s.id);
                setLimit(PAGE);
              }}
            >
              {s.label}
            </Chip>
          ))}
        </nav>
      </div>

      <nav aria-label="Brand" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
        <Chip on={!brand} onClick={() => setBrand(null)}>
          All brands
        </Chip>
        {brands.map((b) => (
          <Chip
            key={b}
            on={brand === b}
            onClick={() => {
              setBrand(brand === b ? null : b);
              setLimit(PAGE);
            }}
          >
            {b}
          </Chip>
        ))}
      </nav>

      {shown.length === 0 ? (
        <p className="rounded-[1.75rem] bg-card p-8 text-center text-sm text-muted-foreground">
          {show === "repaired" && !q
            ? "No repairs with a brand and model yet. Choose All models to add pictures ahead of time."
            : "No models match. Try another name, or choose All models."}
        </p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {shown.slice(0, limit).map((item) => (
            <PictureCard key={item.key} item={item} onChoose={() => choose(item)} onRemoved={() => saved(item.key, null)} />
          ))}
        </ul>
      )}
      {shown.length > limit ? (
        <div className="flex justify-center">
          <Button variant="secondary" size="lg" onClick={() => setLimit((l) => l + PAGE * 2)}>
            Show more ({shown.length - limit} left)
          </Button>
        </div>
      ) : null}

      <input
        ref={fileRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) setSource(file);
        }}
      />

      {editing && source ? (
        <PhotoDialog
          key={`${editing.key}-${source.name}-${source.lastModified}`}
          item={editing}
          source={source}
          onClose={() => setSource(null)}
          onSaved={(url) => {
            saved(editing.key, url);
            setSource(null);
          }}
          onPickAnother={() => choose(editing)}
        />
      ) : null}
    </div>
  );
}

function PictureCard({
  item,
  onChoose,
  onRemoved,
}: {
  item: PictureItem;
  onChoose: () => void;
  onRemoved: () => void;
}) {
  const [pending, start] = useTransition();
  const device = { deviceType: item.deviceType, brand: item.brand, model: item.model };

  function remove() {
    start(async () => {
      const res = await removeDevicePhoto({ brand: item.brand, model: item.model });
      if (!res.ok) toast.error(res.error);
      else {
        onRemoved();
        toast.success(`${item.model} is back to the drawing.`);
      }
    });
  }

  return (
    <li className="flex flex-col rounded-[1.5rem] bg-card p-3">
      <button
        type="button"
        onClick={onChoose}
        aria-label={`${item.photo ? "Change" : "Add"} the photo of ${item.brand} ${item.model}`}
        className="group relative grid aspect-square place-items-center rounded-2xl bg-secondary/70 transition-colors hover:bg-accent"
      >
        <DeviceArt device={device} photo={item.photo} className="h-[78%]" screen="fill-primary/45" />
        <span className="absolute right-2 bottom-2 grid size-9 place-items-center rounded-xl bg-card text-foreground opacity-0 shadow-sm transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100 pointer-coarse:opacity-100">
          <ImagePlus className="size-4" />
        </span>
      </button>
      <div className="mt-2.5 flex items-start gap-1">
        <div className="min-w-0 flex-1 px-1">
          <p className="truncate text-[15px] leading-snug font-extrabold" title={`${item.brand} ${item.model}`}>
            {item.model}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {item.brand}
            {item.repairs > 0 ? ` · ${item.repairs} ${item.repairs === 1 ? "repair" : "repairs"}` : ""}
          </p>
          <p className={cn("mt-1 text-xs font-bold", item.photo ? "text-success" : "text-muted-foreground")}>
            {item.photo ? "Photo" : "Drawing"}
          </p>
        </div>
        {item.photo ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={`More for ${item.model}`}
              disabled={pending}
              className="grid size-9 shrink-0 place-items-center rounded-xl text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              {pending ? <Loader2 className="size-4 animate-spin" /> : <MoreHorizontal className="size-4" />}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={onChoose}>
                <ImagePlus /> Change photo
              </DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onSelect={remove}>
                <Trash2 /> Use the drawing
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
    </li>
  );
}

function PhotoDialog({
  item,
  source,
  onClose,
  onSaved,
  onPickAnother,
}: {
  item: PictureItem;
  source: File;
  onClose: () => void;
  onSaved: (url: string | null) => void;
  onPickAnother: () => void;
}) {
  const [clear, setClear] = useState(true);
  const [result, setResult] = useState<TidiedPhoto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, start] = useTransition();

  // Tidy the photo when it opens and whenever the switch changes.
  useEffect(() => {
    let live = true;
    let made: string | null = null;
    tidyDevicePhoto(source, { clear })
      .then((r) => {
        made = r.previewUrl;
        if (live) {
          setResult(r);
          setError(null);
        } else URL.revokeObjectURL(r.previewUrl);
      })
      .catch((e: unknown) => {
        if (live) setError(e instanceof Error ? e.message : "Couldn't open that picture.");
      });
    return () => {
      live = false;
      if (made) URL.revokeObjectURL(made);
    };
  }, [source, clear]);

  function save() {
    if (!result) return;
    start(async () => {
      const form = new FormData();
      form.set("brand", item.brand);
      form.set("model", item.model);
      form.set("photo", result.file);
      const res = await saveDevicePhoto(form);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Saved. Every ${item.model} repair now shows this photo.`);
      onSaved(res.url);
    });
  }

  const device = { deviceType: item.deviceType, brand: item.brand, model: item.model };

  return (
    <Dialog open onOpenChange={(o) => (!o && !saving ? onClose() : undefined)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {item.brand} {item.model}
          </DialogTitle>
          <DialogDescription>How it will look in lists and on each repair.</DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-3 gap-2.5">
          {[
            { tile: "bg-secondary", label: "Lists" },
            { tile: "bg-primary", label: "Repair page" },
            { tile: "bg-ink", label: "Dark" },
          ].map((t) => (
            <figure key={t.label} className="space-y-1.5">
              <div className={cn("grid aspect-square place-items-center rounded-2xl", t.tile)}>
                {result ? (
                  <DeviceArt device={device} photo={result.previewUrl} className="h-[84%]" />
                ) : error ? null : (
                  <Loader2 className="size-6 animate-spin text-muted-foreground" />
                )}
              </div>
              <figcaption className="text-center text-xs text-muted-foreground">{t.label}</figcaption>
            </figure>
          ))}
        </div>

        {error ? <p className="text-sm font-semibold text-destructive">{error}</p> : null}

        <label className="flex items-center justify-between gap-3 rounded-2xl bg-secondary/60 p-3">
          <span className="text-sm">
            <span className="block font-bold">Clear the background</span>
            <span className="text-muted-foreground">Turn off if parts of the phone go missing.</span>
          </span>
          <Switch
            checked={clear}
            onCheckedChange={(on) => {
              setClear(on);
              setResult(null);
            }}
            disabled={saving}
          />
        </label>

        <DialogFooter className="gap-2 sm:justify-between">
          <Button type="button" variant="secondary" onClick={onPickAnother} disabled={saving}>
            Choose another photo
          </Button>
          <Button type="button" onClick={save} disabled={!result || saving}>
            {saving ? <Loader2 className="animate-spin" /> : null} Save photo
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "inline-flex h-10 shrink-0 items-center rounded-full px-3.5 text-sm font-bold whitespace-nowrap transition-colors",
        on ? "bg-ink text-ink-foreground" : "bg-card text-foreground hover:bg-accent",
      )}
    >
      {children}
    </button>
  );
}
