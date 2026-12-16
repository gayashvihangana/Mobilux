"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Camera, ClipboardPaste, ImagePlus, Loader2, Pencil, Star, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FileInput } from "@/components/forms/file-input";
import { addRepairStory, removeRepairStory, updateRepairStory } from "@/lib/actions/repair-stories";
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

/**
 * Reads a post written the Facebook way:
 *   Device: OnePlus Nord N200 5G
 *   Issue: Display damage & slight water damage.
 *   Solution: Display replacement and water damage treatment ✅
 * "Model", "Problem", "Fix" and "Repair" work as labels too. Emoji are
 * dropped, and so is a full stop at the end.
 */
function parsePost(text: string): Partial<Fields> {
  const labels: [keyof Fields, RegExp][] = [
    ["device", /^(?:device|phone|model)\s*[:\-–]\s*(.+)$/i],
    ["issue", /^(?:issue|problem|fault)\s*[:\-–]\s*(.+)$/i],
    ["solution", /^(?:solution|fix|fixed|repair|done)\s*[:\-–]\s*(.+)$/i],
  ];
  const clean = (v: string) =>
    v
      .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "")
      .replace(/\s+/g, " ")
      .trim()
      .replace(/\.$/, "");
  const out: Partial<Fields> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/^[\s\p{Extended_Pictographic}\u{FE0F}•*-]+/u, "");
    for (const [key, re] of labels) {
      const m = line.match(re);
      if (m && !out[key]) out[key] = clean(m[1]);
    }
  }
  return out;
}

export function RepairStoriesAdmin({ stories }: { stories: AdminRepairStory[] }) {
  return (
    <section className="rounded-3xl bg-card p-5 sm:p-6">
      <h2 className="font-display text-lg font-extrabold">Repair stories</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        A phone you fixed, like your Facebook posts: the model, what was wrong, what you did, and a few photos.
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

function AddStory() {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  const [fields, setFields] = useState<Fields>(EMPTY);
  const [post, setPost] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [cover, setCover] = useState(0);
  const [previews, setPreviews] = useState<string[]>([]);

  useEffect(() => {
    const urls = files.map((f) => URL.createObjectURL(f));
    setPreviews(urls);
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, [files]);

  function readPost(text: string) {
    setPost(text);
    const found = parsePost(text);
    if (Object.keys(found).length > 0) setFields((f) => ({ ...f, ...found }));
  }

  function submit(formData: FormData) {
    // The chosen cover goes first; the rest keep the order they were picked in.
    const ordered = files.length ? [files[cover], ...files.filter((_, i) => i !== cover)] : [];
    formData.delete("photos");
    for (const f of ordered) formData.append("photos", f);
    start(async () => {
      const res = await addRepairStory(formData);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Posted on the home page.");
      formRef.current?.reset();
      setFields(EMPTY);
      setPost("");
      setFiles([]);
      setCover(0);
      router.refresh();
    });
  }

  return (
    <form ref={formRef} action={submit} className="space-y-3 rounded-2xl bg-secondary p-4">
      <div className="space-y-2">
        <Label htmlFor="story-post" className="flex items-center gap-2">
          <ClipboardPaste className="size-4 text-muted-foreground" /> Paste your Facebook post{" "}
          <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Textarea
          id="story-post"
          value={post}
          onChange={(e) => readPost(e.target.value)}
          rows={3}
          placeholder={"Device: OnePlus Nord N200 5G\nIssue: Display damage\nSolution: Display replacement ✅"}
          className="bg-background"
        />
        <p className="text-xs text-muted-foreground">The boxes below fill themselves in. Check them before posting.</p>
      </div>
      <StoryFields fields={fields} onChange={setFields} idPrefix="new" />
      <div className="space-y-2">
        <Label htmlFor="story-photos" className="flex items-center gap-2">
          <ImagePlus className="size-4 text-muted-foreground" /> Photos (1 to 6)
        </Label>
        <FileInput
          id="story-photos"
          name="photos"
          accept="image/jpeg,image/png,image/webp"
          multiple
          required
          onFilesChanged={(f) => {
            setFiles(f.slice(0, 6));
            setCover(0);
          }}
          className="h-11 cursor-pointer bg-background pt-2.5 file:text-primary"
        />
        {files.length > 6 ? <p className="text-sm text-destructive">Only the first 6 photos will be used.</p> : null}
        {previews.length > 0 ? (
          <>
            <ul className="grid grid-cols-3 gap-2">
              {previews.map((url, i) => (
                <li key={url}>
                  <button
                    type="button"
                    onClick={() => setCover(i)}
                    className={cn(
                      "relative block aspect-square w-full overflow-hidden rounded-xl ring-2 transition",
                      i === cover ? "ring-primary" : "ring-transparent hover:ring-border",
                    )}
                    aria-label={i === cover ? "Cover photo" : "Make this the cover photo"}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={url} alt="" className="size-full object-cover" />
                    {i === cover ? (
                      <span className="absolute inset-x-1 bottom-1 inline-flex items-center justify-center gap-1 rounded-lg bg-primary py-0.5 text-[11px] font-bold text-primary-foreground">
                        <Star className="size-3" /> Cover
                      </span>
                    ) : null}
                  </button>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">Tap a photo to make it the cover. A finished, working phone looks best.</p>
          </>
        ) : null}
      </div>
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
        Post to the home page
      </Button>
    </form>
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
      <div className="relative">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={story.photos[0]} alt="" className="aspect-[16/10] w-full object-cover" />
        <span className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-xs font-bold text-white">
          <Camera className="size-3" /> {story.photos.length}
        </span>
      </div>
      {editing ? (
        <form action={save} className="space-y-3 p-3">
          <StoryFields fields={fields} onChange={setFields} idPrefix={`edit-${story.id}`} />
          <div className="flex gap-2">
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? <Loader2 className="size-4 animate-spin" /> : null} Save
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={pending}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <div className="space-y-1 p-3">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold">{story.device}</p>
              <p className="text-xs text-muted-foreground">{story.when}</p>
            </div>
            <Button
              type="button"
              size="icon"
              variant="ghost"
              onClick={() => setEditing(true)}
              disabled={pending}
              className="size-8 shrink-0"
              aria-label="Edit the text"
            >
              <Pencil className="size-4" />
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
        </div>
      )}
    </li>
  );
}
