"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Camera, ImagePlus, Loader2, Pencil, Plus, Star, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FileInput } from "@/components/forms/file-input";
import {
  addRepairStory,
  addRepairStoryPhotos,
  removeRepairStory,
  removeRepairStoryPhoto,
  setRepairStoryCover,
  updateRepairStory,
} from "@/lib/actions/repair-stories";
import { cn } from "@/lib/utils";

export type AdminRepairStory = {
  id: string;
  device: string;
  issue: string;
  solution: string;
  photos: string[];
  when: string;
};

type Fields = { device: string; issue: string; solution: string };
const EMPTY: Fields = { device: "", issue: "", solution: "" };

export function RepairStoriesAdmin({ stories }: { stories: AdminRepairStory[] }) {
  return (
    <section className="rounded-3xl bg-card p-5 sm:p-6">
      <h2 className="font-display text-lg font-extrabold">Repair stories</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        A phone you fixed: the model, what was wrong, what you did, and a few photos.
        These are the first thing in &ldquo;Phones we&apos;ve brought back&rdquo; on the home page.
      </p>
      <div className="mt-4 grid gap-5 xl:grid-cols-[minmax(0,26rem)_1fr]">
        <AddStory />
        {stories.length === 0 ? (
          <p className="grid place-items-center rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
            No repair stories yet. Your first one shows up on the home page straight away.
          </p>
        ) : (
          <ul className="grid content-start gap-3 sm:grid-cols-2">
            {stories.map((s) => (
              <StoryRow key={s.id} story={s} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

type Picked = { key: string; file: File; url: string };

// Keys for picked photos; only need to be unique on this page.
let pickCount = 0;

const MAX_PHOTOS = 6;
// The server takes one upload of at most 4 MB; photos are already shrunk
// when picked, so this only bites with six large ones.
const MAX_TOTAL_BYTES = 4 * 1024 * 1024;

function AddStory() {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  const [fields, setFields] = useState<Fields>(EMPTY);
  const [picked, setPicked] = useState<Picked[]>([]);
  // The cover is kept by key, so removing another photo never moves it.
  const [coverKey, setCoverKey] = useState<string | null>(null);

  // Let go of the preview images when the form goes away.
  const pickedRef = useRef(picked);
  pickedRef.current = picked;
  useEffect(() => () => pickedRef.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  const cover = picked.find((p) => p.key === coverKey) ?? picked[0] ?? null;
  const ordered = cover ? [cover, ...picked.filter((p) => p !== cover)] : [];

  function addFiles(files: File[]) {
    const room = MAX_PHOTOS - picked.length;
    if (files.length > room) toast.error(`Up to ${MAX_PHOTOS} photos per repair. Added the first ${Math.max(room, 0)}.`);
    const next = files.slice(0, Math.max(room, 0)).map((file) => ({
      key: `p${(pickCount += 1)}`,
      file,
      url: URL.createObjectURL(file),
    }));
    setPicked((p) => [...p, ...next]);
  }

  function removePicked(key: string) {
    setPicked((list) => {
      const gone = list.find((p) => p.key === key);
      if (gone) URL.revokeObjectURL(gone.url);
      return list.filter((p) => p.key !== key);
    });
  }

  function submit(formData: FormData) {
    if (ordered.length === 0) {
      toast.error("Add at least one photo.");
      return;
    }
    if (ordered.reduce((n, p) => n + p.file.size, 0) > MAX_TOTAL_BYTES) {
      toast.error("These photos are too big together. Remove one, then post.");
      return;
    }
    // The cover goes first: the first photo is the one shown on the card.
    formData.delete("photos");
    for (const p of ordered) formData.append("photos", p.file);
    start(async () => {
      const res = await addRepairStory(formData);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Posted on the home page.");
      formRef.current?.reset();
      setFields(EMPTY);
      picked.forEach((p) => URL.revokeObjectURL(p.url));
      setPicked([]);
      setCoverKey(null);
      router.refresh();
    });
  }

  return (
    <form ref={formRef} action={submit} className="space-y-3 rounded-2xl bg-secondary p-4">
      <StoryFields fields={fields} onChange={setFields} idPrefix="new" />
      <div className="space-y-2">
        <p className="flex items-center gap-2 text-sm font-medium">
          <ImagePlus className="size-4 text-muted-foreground" /> Photos (1 to {MAX_PHOTOS})
        </p>
        <PhotoTiles
          inputId="story-photos"
          photos={ordered.map((p) => ({ key: p.key, url: p.url }))}
          busy={pending}
          canAdd={picked.length < MAX_PHOTOS}
          onAdd={addFiles}
          onMakeCover={setCoverKey}
          onRemove={removePicked}
        />
      </div>
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
        Post to the home page
      </Button>
    </form>
  );
}

/**
 * A repair's photos: the cover large on the left, the rest beside it. Tap a
 * photo to make it the cover, ✕ to remove it, + to add more. Used for a new
 * repair (nothing saved until Post) and for a posted one (saved at once).
 */
function PhotoTiles({
  inputId,
  photos,
  busy,
  canAdd,
  onAdd,
  onMakeCover,
  onRemove,
  canRemoveLast = true,
}: {
  inputId: string;
  /** In order; the first is the cover. */
  photos: { key: string; url: string }[];
  busy: boolean;
  canAdd: boolean;
  onAdd: (files: File[]) => void;
  onMakeCover: (key: string) => void;
  onRemove: (key: string) => void;
  /** A posted repair keeps at least one photo. */
  canRemoveLast?: boolean;
}) {
  // A fresh input after every pick, so picking the same photo again works.
  const [inputKey, setInputKey] = useState(0);
  const [cover, ...rest] = photos;
  const canRemove = canRemoveLast || photos.length > 1;

  const picker = (
    <FileInput
      key={inputKey}
      id={inputId}
      accept="image/jpeg,image/png,image/webp"
      multiple
      disabled={busy || !canAdd}
      onFilesChanged={(files) => {
        if (files.length > 0) onAdd(files);
        setInputKey((k) => k + 1);
      }}
      className="sr-only"
    />
  );

  if (!cover) {
    return (
      <div>
        <label
          htmlFor={inputId}
          className="flex cursor-pointer flex-col items-center gap-1.5 rounded-2xl border-2 border-dashed border-border bg-background px-4 py-7 text-center transition-colors hover:border-primary/50"
        >
          <span className="grid size-11 place-items-center rounded-full bg-primary/10 text-primary">
            <ImagePlus className="size-5" />
          </span>
          <span className="font-bold">Add photos</span>
          <span className="text-xs text-muted-foreground">Up to {MAX_PHOTOS}. You choose the cover next.</span>
        </label>
        {picker}
      </div>
    );
  }

  return (
    // Cover beside the others where there's room; above them where there isn't.
    <div className="@container space-y-2">
      <div className="grid gap-2.5 @sm:grid-cols-[minmax(0,8.5rem)_1fr]">
        <figure className="relative overflow-hidden rounded-2xl ring-[3px] ring-primary">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={cover.url} alt="Cover photo" className="aspect-[16/10] w-full object-cover @sm:aspect-[4/5]" />
          <figcaption className="absolute inset-x-1.5 bottom-1.5 inline-flex items-center justify-center gap-1 rounded-lg bg-primary py-1 text-xs font-bold text-primary-foreground">
            <Star className="size-3 fill-current" /> Cover
          </figcaption>
          {canRemove ? <RemoveButton onClick={() => onRemove(cover.key)} disabled={busy} /> : null}
        </figure>
        <ul className="grid grid-cols-4 content-start gap-2 @sm:grid-cols-3">
          {rest.map((p) => (
            <li key={p.key} className="relative">
              <button
                type="button"
                onClick={() => onMakeCover(p.key)}
                disabled={busy}
                className="group relative block aspect-square w-full overflow-hidden rounded-xl"
                aria-label="Make this the cover"
                title="Make this the cover"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.url} alt="" className="size-full object-cover" />
                <span className="absolute inset-0 grid place-items-center bg-black/45 text-[11px] font-bold text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                  Make cover
                </span>
              </button>
              <RemoveButton onClick={() => onRemove(p.key)} disabled={busy} />
            </li>
          ))}
          {canAdd ? (
            <li>
              <label
                htmlFor={inputId}
                className={cn(
                  "flex aspect-square cursor-pointer flex-col items-center justify-center gap-0.5 rounded-xl border-2 border-dashed border-border bg-background text-xs font-bold text-muted-foreground transition-colors hover:border-primary/50 hover:text-primary",
                  busy && "pointer-events-none opacity-50",
                )}
              >
                {busy ? <Loader2 className="size-5 animate-spin" /> : <Plus className="size-5" />}
                Add
              </label>
            </li>
          ) : null}
        </ul>
      </div>
      {picker}
      <p className="text-xs text-muted-foreground">
        {rest.length > 0
          ? "The cover is what people see first. Tap another photo to make it the cover."
          : "This photo is the cover. Add more and tap one to change it."}
      </p>
    </div>
  );
}

function RemoveButton({ onClick, disabled }: { onClick: () => void; disabled: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label="Remove this photo"
      title="Remove this photo"
      className="absolute top-1 right-1 grid size-6 place-items-center rounded-full bg-black/60 text-white transition-colors hover:bg-destructive disabled:opacity-50"
    >
      <X className="size-3.5" />
    </button>
  );
}

function StoryFields({
  fields,
  onChange,
  idPrefix,
}: {
  fields: Fields;
  onChange: (f: Fields) => void;
  idPrefix: string;
}) {
  const set = (key: keyof Fields) => (e: React.ChangeEvent<HTMLInputElement>) =>
    onChange({ ...fields, [key]: e.target.value });
  return (
    <>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-device`}>Phone model</Label>
        <Input
          id={`${idPrefix}-device`}
          name="device"
          value={fields.device}
          onChange={set("device")}
          required
          maxLength={80}
          placeholder="OnePlus Nord N200 5G"
          className="bg-background"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-issue`}>What was wrong</Label>
        <Input
          id={`${idPrefix}-issue`}
          name="issue"
          value={fields.issue}
          onChange={set("issue")}
          required
          maxLength={200}
          placeholder="Display damage & slight water damage"
          className="bg-background"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-solution`}>What you did</Label>
        <Input
          id={`${idPrefix}-solution`}
          name="solution"
          value={fields.solution}
          onChange={set("solution")}
          required
          maxLength={200}
          placeholder="Display replacement and water damage treatment"
          className="bg-background"
        />
      </div>
    </>
  );
}

function StoryRow({ story }: { story: AdminRepairStory }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [fields, setFields] = useState<Fields>({
    device: story.device,
    issue: story.issue,
    solution: story.solution,
  });

  // Photo changes on a posted repair are saved straight away.
  function photoChange(run: () => Promise<{ ok: true } | { ok: false; error: string }>, done: string) {
    start(async () => {
      const res = await run();
      if (!res.ok) toast.error(res.error);
      else {
        toast.success(done);
        router.refresh();
      }
    });
  }

  function save(formData: FormData) {
    start(async () => {
      const res = await updateRepairStory(story.id, formData);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Saved.");
      setEditing(false);
      router.refresh();
    });
  }

  function remove() {
    if (!window.confirm(`Take the ${story.device} repair off the website?`)) return;
    start(async () => {
      const res = await removeRepairStory(story.id);
      if (!res.ok) toast.error(res.error);
      else {
        toast.success("Taken off the website.");
        router.refresh();
      }
    });
  }

  return (
    <li className="overflow-hidden rounded-2xl bg-secondary">
      {editing ? (
        <div className="space-y-4 p-3">
          <div className="space-y-2">
            <p className="text-sm font-medium">Photos</p>
            <PhotoTiles
              inputId={`photos-${story.id}`}
              photos={story.photos.map((url) => ({ key: url, url }))}
              busy={pending}
              canAdd={story.photos.length < MAX_PHOTOS}
              canRemoveLast={false}
              onAdd={(files) => {
                const data = new FormData();
                for (const f of files) data.append("photos", f);
                photoChange(() => addRepairStoryPhotos(story.id, data), files.length === 1 ? "Photo added." : "Photos added.");
              }}
              onMakeCover={(url) => photoChange(() => setRepairStoryCover(story.id, url), "Cover changed.")}
              onRemove={(url) => {
                if (!window.confirm("Remove this photo from the repair?")) return;
                photoChange(() => removeRepairStoryPhoto(story.id, url), "Photo removed.");
              }}
            />
          </div>
          <form action={save} className="space-y-3">
            <StoryFields fields={fields} onChange={setFields} idPrefix={`edit-${story.id}`} />
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={pending}>
                {pending ? <Loader2 className="size-4 animate-spin" /> : null} Save text
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={pending}>
                Done
              </Button>
            </div>
          </form>
        </div>
      ) : (
        <>
          <div className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={story.photos[0]} alt="" className="aspect-[16/10] w-full object-cover" />
            <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-primary px-2 py-0.5 text-xs font-bold text-primary-foreground">
              <Star className="size-3 fill-current" /> Cover
            </span>
            <span className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-xs font-bold text-white">
              <Camera className="size-3" /> {story.photos.length}
            </span>
          </div>
          <div className="space-y-1 p-3">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{story.device}</p>
                <p className="text-xs text-muted-foreground">{story.when}</p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setEditing(true)}
                disabled={pending}
                className="h-8 shrink-0 px-2.5"
              >
                <Pencil className="size-4" /> Edit
              </Button>
              <Button
                type="button"
                size="icon"
                variant="ghost"
                disabled={pending}
                onClick={remove}
                className="size-8 shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
                aria-label="Remove from website"
              >
                {pending ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
              </Button>
            </div>
            <p className="line-clamp-2 text-sm">
              <span className="font-semibold text-warning">Problem:</span> {story.issue}
            </p>
            <p className="line-clamp-2 text-sm">
              <span className="font-semibold text-success">We did:</span> {story.solution}
            </p>
            <p className="pt-1 text-xs text-muted-foreground">Edit to change the cover, or add and remove photos.</p>
          </div>
        </>
      )}
    </li>
  );
}
