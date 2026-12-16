"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Camera, ImagePlus, Loader2, RotateCw, Trash2, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { removeAvatar, updateAvatar } from "@/lib/actions/profile";

// The profile photo: shown large, with Change and Remove. Changing opens an
// editor like the big sites have — drag to place, zoom, rotate, with live
// previews of how it will look — and nothing is saved until "Save photo".
// The crop happens here in the browser, so only a small square goes up.

const OUTPUT = 512; // pixels, square
const MAX_ZOOM = 4;
const CIRCLE = 0.88; // the crop circle's share of the editing box (inset 6% each side)
const TYPES = "image/jpeg,image/png,image/webp";

export function ProfilePhoto({ name, url }: { name: string; url: string | null }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [current, setCurrent] = useState(url);
  const [editing, setEditing] = useState<string | null>(null); // object URL of the picked file
  const [pending, start] = useTransition();

  useEffect(() => setCurrent(url), [url]);

  const initials = name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  function pick(file: File | undefined) {
    if (!file) return;
    if (!TYPES.split(",").includes(file.type)) {
      toast.error("Use a JPG, PNG or WebP picture.");
      return;
    }
    setEditing(URL.createObjectURL(file));
  }

  function closeEditor() {
    if (editing) URL.revokeObjectURL(editing);
    setEditing(null);
    if (input.current) input.current.value = "";
  }

  function save(blob: Blob) {
    const data = new FormData();
    data.append("avatar", new File([blob], "profile.jpg", { type: "image/jpeg" }));
    start(async () => {
      const res = await updateAvatar(data);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setCurrent(res.url);
      closeEditor();
      toast.success("Profile photo updated.");
      router.refresh();
    });
  }

  function remove() {
    if (!window.confirm("Remove your profile photo? Your initials will show instead.")) return;
    start(async () => {
      const res = await removeAvatar();
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      setCurrent(null);
      toast.success("Profile photo removed.");
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={pending}
        className="group relative size-32 shrink-0 overflow-hidden rounded-full bg-primary/15 ring-4 ring-background outline-none focus-visible:ring-ring/60 sm:size-36"
        aria-label={current ? "Change profile photo" : "Add a profile photo"}
      >
        {current ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={current} alt={name} className="size-full object-cover" />
        ) : (
          <span className="grid size-full place-items-center font-display text-4xl font-extrabold text-primary">
            {initials}
          </span>
        )}
        <span className="absolute inset-0 grid place-items-center bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
          {pending ? <Loader2 className="size-7 animate-spin" /> : <Camera className="size-7" />}
        </span>
      </button>

      <div className="space-y-3 text-center sm:text-left">
        <div>
          <p className="font-bold">Profile photo</p>
          <p className="text-sm text-muted-foreground">
            Shown on your account and to the shop. JPG, PNG or WebP.
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2 sm:justify-start">
          <Button type="button" size="sm" onClick={() => input.current?.click()} disabled={pending}>
            <ImagePlus className="size-4" /> {current ? "Change photo" : "Add photo"}
          </Button>
          {current ? (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={remove}
              disabled={pending}
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            >
              <Trash2 className="size-4" /> Remove
            </Button>
          ) : null}
        </div>
      </div>

      <input
        ref={input}
        type="file"
        accept={TYPES}
        className="sr-only"
        tabIndex={-1}
        onChange={(e) => pick(e.target.files?.[0])}
      />

      <Dialog open={!!editing} onOpenChange={(open) => (!open && !pending ? closeEditor() : null)}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto rounded-[28px] p-0 sm:max-w-[38rem]">
          <div className="px-5 pt-5 sm:px-6 sm:pt-6">
            <DialogTitle className="font-display text-xl font-extrabold">Edit your photo</DialogTitle>
            <DialogDescription>Drag to move it, zoom to fit. The round part is what people see.</DialogDescription>
          </div>
          {editing ? (
            <Cropper
              src={editing}
              name={name}
              busy={pending}
              onCancel={closeEditor}
              onChoose={() => input.current?.click()}
              onSave={save}
            />
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── The editor ───────────────────────────────────────────────────────
// State is kept in the picture's own pixels — the point at the centre of
// the circle and the zoom — so it doesn't care how big the box is drawn.

type View = { cx: number; cy: number; zoom: number };

function Cropper({
  src,
  name,
  busy,
  onCancel,
  onChoose,
  onSave,
}: {
  src: string;
  name: string;
  busy: boolean;
  onCancel: () => void;
  onChoose: () => void;
  onSave: (blob: Blob) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [turns, setTurns] = useState(0); // quarter turns clockwise
  const [view, setView] = useState<View>({ cx: 0, cy: 0, zoom: 1 });
  const [size, setSize] = useState(0);
  const [failed, setFailed] = useState(false);

  // Load the picture.
  useEffect(() => {
    const el = new Image();
    el.onload = () => setImg(el);
    el.onerror = () => setFailed(true);
    el.src = src;
    setImg(null);
    setFailed(false);
    setTurns(0);
  }, [src]);

  // The rotated picture's size.
  const w = img ? (turns % 2 ? img.naturalHeight : img.naturalWidth) : 1;
  const h = img ? (turns % 2 ? img.naturalWidth : img.naturalHeight) : 1;
  const short = Math.min(w, h);

  // Start centred whenever the picture or its turn changes.
  useEffect(() => {
    if (img) setView({ cx: w / 2, cy: h / 2, zoom: 1 });
  }, [img, w, h]);

  // Track the box size.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Keep the circle covered by the picture.
  const clamp = useCallback(
    (v: View): View => {
      const zoom = Math.min(MAX_ZOOM, Math.max(1, v.zoom));
      const half = short / (2 * zoom);
      return {
        zoom,
        cx: Math.min(w - half, Math.max(half, v.cx)),
        cy: Math.min(h - half, Math.max(half, v.cy)),
      };
    },
    [short, w, h],
  );

  // Dragging and pinching.
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);
  // Screen pixels per picture pixel; the circle is 88% of the box.
  const circle = size * CIRCLE;
  const scale = size > 0 ? (circle / short) * view.zoom : 1;

  function onPointerDown(e: React.PointerEvent) {
    (e.target as Element).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      pinch.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), zoom: view.zoom };
    }
  }
  function onPointerMove(e: React.PointerEvent) {
    const last = pointers.current.get(e.pointerId);
    if (!last) return;
    const now = { x: e.clientX, y: e.clientY };
    pointers.current.set(e.pointerId, now);
    if (pointers.current.size === 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const zoom = (pinch.current.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.current.dist;
      setView((v) => clamp({ ...v, zoom }));
      return;
    }
    const dx = now.x - last.x;
    const dy = now.y - last.y;
    setView((v) => clamp({ ...v, cx: v.cx - dx / scale, cy: v.cy - dy / scale }));
  }
  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
  }

  // Mouse wheel zooms; listened to directly so the page doesn't scroll.
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setView((v) => clamp({ ...v, zoom: v.zoom * Math.exp(-e.deltaY * 0.0015) }));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [clamp]);

  // Arrow keys move, + and - zoom, for keyboard users.
  function onKeyDown(e: React.KeyboardEvent) {
    const step = 12 / scale;
    const moves: Record<string, Partial<View>> = {
      ArrowLeft: { cx: view.cx - step },
      ArrowRight: { cx: view.cx + step },
      ArrowUp: { cy: view.cy - step },
      ArrowDown: { cy: view.cy + step },
      "+": { zoom: view.zoom * 1.1 },
      "=": { zoom: view.zoom * 1.1 },
      "-": { zoom: view.zoom / 1.1 },
    };
    const m = moves[e.key];
    if (!m) return;
    e.preventDefault();
    setView(clamp({ ...view, ...m }));
  }

  function save() {
    if (!img) return;
    const canvas = document.createElement("canvas");
    canvas.width = OUTPUT;
    canvas.height = OUTPUT;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingQuality = "high";
    ctx.fillStyle = "#ffffff"; // see-through PNGs get white, not black
    ctx.fillRect(0, 0, OUTPUT, OUTPUT);
    const side = short / view.zoom;
    const k = OUTPUT / side;
    // Move the chosen centre to the middle, then turn and draw the picture.
    ctx.translate(OUTPUT / 2, OUTPUT / 2);
    ctx.scale(k, k);
    ctx.translate(-view.cx, -view.cy);
    ctx.translate(w / 2, h / 2);
    ctx.rotate((turns * Math.PI) / 2);
    ctx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);
    canvas.toBlob((blob) => (blob ? onSave(blob) : toast.error("Couldn't prepare that photo.")), "image/jpeg", 0.9);
  }

  const zoomPct = Math.round(((view.zoom - 1) / (MAX_ZOOM - 1)) * 100);

  return (
    <div className="space-y-5 p-5 sm:p-6">
      <div className="grid gap-5 sm:grid-cols-[minmax(0,1fr)_7.5rem] sm:items-start">
        {/* The big editing box. */}
        <div
          ref={box}
          tabIndex={0}
          role="application"
          aria-label="Photo position. Drag, or use the arrow keys to move and plus or minus to zoom."
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onKeyDown={onKeyDown}
          className="relative mx-auto aspect-square w-full max-w-[min(100%,calc(100dvh-19rem))] cursor-grab touch-none overflow-hidden rounded-3xl bg-[repeating-conic-gradient(#e5e7eb_0_25%,#f9fafb_0_50%)] bg-[length:20px_20px] outline-none select-none focus-visible:ring-4 focus-visible:ring-ring/40 active:cursor-grabbing dark:bg-[repeating-conic-gradient(#1f2937_0_25%,#111827_0_50%)]"
        >
          {img && size > 0 ? (
            <Placed img={img} turns={turns} w={w} h={h} view={view} circle={circle} center={size / 2} />
          ) : (
            <div className="grid size-full place-items-center text-sm text-muted-foreground">
              {failed ? "That picture couldn't be opened. Try another." : <Loader2 className="size-6 animate-spin" />}
            </div>
          )}
          {/* Darken outside the circle; a fine ring marks its edge. */}
          <div
            className="pointer-events-none absolute inset-[6%] rounded-full"
            style={{ boxShadow: "0 0 0 2px rgb(255 255 255 / 0.9), 0 0 0 100vmax rgb(0 0 0 / 0.55)" }}
          />
          {/* Thirds, as a guide to centre a face. */}
          <div className="pointer-events-none absolute inset-[6%] overflow-hidden rounded-full opacity-35">
            <div className="absolute inset-y-0 left-1/3 w-px bg-white" />
            <div className="absolute inset-y-0 left-2/3 w-px bg-white" />
            <div className="absolute inset-x-0 top-1/3 h-px bg-white" />
            <div className="absolute inset-x-0 top-2/3 h-px bg-white" />
          </div>
        </div>

        {/* How it will look. */}
        <div className="flex items-center justify-center gap-4 sm:flex-col sm:gap-3 sm:pt-1">
          <p className="hidden text-xs font-bold tracking-wide text-muted-foreground uppercase sm:block">Preview</p>
          {[96, 56, 36].map((px) => (
            <div key={px} className="flex flex-col items-center gap-1">
              <div
                className="relative overflow-hidden rounded-full bg-secondary ring-2 ring-border"
                style={{ width: px, height: px }}
              >
                {img ? <Placed img={img} turns={turns} w={w} h={h} view={view} circle={px} center={px / 2} /> : null}
              </div>
            </div>
          ))}
          <p className="max-w-[7rem] text-center text-[11px] leading-tight text-muted-foreground sm:block">
            {name}
          </p>
        </div>
      </div>

      {/* Zoom and turn. */}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setView((v) => clamp({ ...v, zoom: v.zoom / 1.2 }))}
          className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
          aria-label="Zoom out"
        >
          <ZoomOut className="size-5" />
        </button>
        <input
          type="range"
          min={1}
          max={MAX_ZOOM}
          step={0.01}
          value={view.zoom}
          onChange={(e) => setView((v) => clamp({ ...v, zoom: Number(e.target.value) }))}
          aria-label="Zoom"
          aria-valuetext={`${zoomPct}%`}
          className="h-2 min-w-0 flex-1 cursor-pointer accent-primary"
        />
        <button
          type="button"
          onClick={() => setView((v) => clamp({ ...v, zoom: v.zoom * 1.2 }))}
          className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
          aria-label="Zoom in"
        >
          <ZoomIn className="size-5" />
        </button>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => setTurns((t) => (t + 1) % 4)}
          disabled={!img}
          className="shrink-0"
        >
          <RotateCw className="size-4" /> Rotate
        </Button>
      </div>

      <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:items-center">
        <Button type="button" variant="ghost" onClick={onChoose} disabled={busy} className="sm:mr-auto">
          <ImagePlus className="size-4" /> Choose another
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button type="button" onClick={save} disabled={busy || !img}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : null} Save photo
        </Button>
      </div>
    </div>
  );
}

/**
 * Draws the picture so that the view's centre sits at `center` (pixels from
 * the container's top-left, both ways) and a circle `circle` pixels across
 * shows exactly what will be saved.
 */
function Placed({
  img,
  turns,
  w,
  h,
  view,
  circle,
  center,
}: {
  img: HTMLImageElement;
  turns: number;
  /** The turned picture's size. */
  w: number;
  h: number;
  view: View;
  circle: number;
  center: number;
}) {
  const s = (circle / Math.min(w, h)) * view.zoom;
  // The turned picture's centre, in the container.
  const midX = center + (w / 2 - view.cx) * s;
  const midY = center + (h / 2 - view.cy) * s;
  const iw = img.naturalWidth * s;
  const ih = img.naturalHeight * s;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={img.src}
      alt=""
      draggable={false}
      className="pointer-events-none absolute max-w-none origin-center"
      style={{
        width: iw,
        height: ih,
        left: midX - iw / 2,
        top: midY - ih / 2,
        transform: `rotate(${turns * 90}deg)`,
      }}
    />
  );
}
