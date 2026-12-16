"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FileInput } from "@/components/forms/file-input";
import { addShopPhotos, removeShopPhoto } from "@/lib/actions/shop-photos";

type Photo = { id: string; url: string; caption: string | null };

export function WebsitePhotosView({ work, reviews }: { work: Photo[]; reviews: Photo[] }) {
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <Section
        kind="WORK"
        title="More photos of your work"
        note="Single photos with a short caption, shown under the repair stories. Also shown just before a customer sends a request."
        captionHint="e.g. iPhone 13: new screen, same day"
        photos={work}
      />
      <Section
        kind="REVIEW"
        title="Customer feedback"
        note="A happy customer with their phone, or a screenshot of a kind message or review. Ask before showing a face."
        captionHint="e.g. Nimali, Samsung A54"
        photos={reviews}
      />
    </div>
  );
}

function Section({
  kind,
  title,
  note,
  captionHint,
  photos,
}: {
  kind: "WORK" | "REVIEW";
  title: string;
  note: string;
  captionHint: string;
  photos: Photo[];
}) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  const [removing, setRemoving] = useState<string | null>(null);

  function upload(formData: FormData) {
    start(async () => {
      const res = await addShopPhotos(formData);
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Added to the website.");
      formRef.current?.reset();
      router.refresh();
    });
  }

  function remove(id: string) {
    setRemoving(id);
    start(async () => {
      const res = await removeShopPhoto(id);
      setRemoving(null);
      if (!res.ok) toast.error(res.error);
      else {
        toast.success("Taken off the website.");
        router.refresh();
      }
    });
  }

  return (
    <section className="rounded-3xl bg-card p-5 sm:p-6">
      <h2 className="font-display text-lg font-extrabold">{title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{note}</p>

      <form ref={formRef} action={upload} className="mt-4 space-y-3 rounded-2xl bg-secondary p-4">
        <input type="hidden" name="kind" value={kind} />
        <div className="space-y-2">
          <Label htmlFor={`photos-${kind}`} className="flex items-center gap-2">
            <ImagePlus className="size-4 text-muted-foreground" /> Photos (up to 8 at once)
          </Label>
          <FileInput
            id={`photos-${kind}`}
            name="photos"
            accept="image/jpeg,image/png,image/webp"
            multiple
            required
            className="h-11 cursor-pointer bg-background pt-2.5 file:text-primary"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`caption-${kind}`}>
            Caption <span className="text-muted-foreground">(optional, for all of them)</span>
          </Label>
          <Input id={`caption-${kind}`} name="caption" maxLength={120} placeholder={captionHint} className="bg-background" />
        </div>
        <Button type="submit" disabled={pending}>
          {pending && !removing ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
          Add to website
        </Button>
      </form>

      {photos.length === 0 ? (
        <p className="mt-4 rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          No photos yet. The home page leaves this part out until you add some.
        </p>
      ) : (
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {photos.map((p) => (
            <li key={p.id} className="overflow-hidden rounded-2xl bg-secondary">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p.url} alt={p.caption ?? ""} className="aspect-square w-full object-cover" />
              <div className="flex items-center gap-2 p-2 pl-3">
                <p className="min-w-0 flex-1 truncate text-xs font-semibold">
                  {p.caption || <span className="text-muted-foreground">No caption</span>}
                </p>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => remove(p.id)}
                  className="size-8 shrink-0 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  aria-label="Remove from website"
                >
                  {removing === p.id ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
