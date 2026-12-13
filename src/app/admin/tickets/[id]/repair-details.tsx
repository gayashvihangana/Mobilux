import Image from "next/image";
import Link from "next/link";
import type { DeviceType } from "@prisma/client";
import {
  Briefcase,
  CalendarCheck,
  CalendarDays,
  Camera,
  CircleAlert,
  Clock,
  NotebookPen,
  Package,
  Pencil,
  ScanSearch,
  ShieldCheck,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { JournalNote } from "@/components/journal-note";
import { DeviceArt } from "@/components/device-art";
import type { PartEntry } from "@/lib/parts";
import type { ReceivedItem } from "@/lib/received-items";
import { cn, formatDate, formatLKR } from "@/lib/utils";

// "Repair details": everything about the job in one card beside the
// timeline, each part under its own icon tile (the same tiles the timeline
// uses) so it reads at a glance: the device, what was wrong, what was
// found, what was done, the parts and where they came from, the warranty.

type Tone = "neutral" | "warning" | "primary" | "success" | "destructive";

const TILE: Record<Tone, string> = {
  neutral: "bg-secondary text-foreground/70",
  warning: "bg-warning-soft text-warning",
  primary: "bg-primary/10 text-primary",
  success: "bg-success/12 text-success",
  destructive: "bg-destructive/10 text-destructive",
};

export type WarrantyLine = { item: string; period: string; cover: string | null; until: Date | null };

export function RepairDetails({
  deviceType,
  brand,
  model,
  photo,
  deviceLabel,
  deviceName,
  ticketNumber,
  receivedAt,
  finishedAt,
  duration,
  issueTitle,
  issueDescription,
  diagnosis,
  solution,
  parts,
  supplierIds,
  receivedItems,
  warranty,
  photos,
  adminNotes,
  editHref,
}: {
  deviceType: DeviceType;
  brand: string | null;
  model: string | null;
  /** The shop's photo of this model, if it has one. */
  photo: string | null;
  deviceLabel: string;
  deviceName: string;
  ticketNumber: string;
  receivedAt: Date;
  finishedAt: Date | null;
  duration: string | null;
  issueTitle: string;
  issueDescription: string | null;
  diagnosis: string | null;
  solution: string | null;
  parts: PartEntry[];
  /** Supplier name (lower case) → its page, for suppliers on the list. */
  supplierIds: Record<string, string>;
  receivedItems: ReceivedItem[];
  warranty: WarrantyLine[];
  photos: string[];
  adminNotes: string | null;
  editHref: string;
}) {
  const partsTotal = parts.reduce((s, p) => s + (p.cost ?? 0), 0);

  return (
    <section className="min-w-0 rounded-3xl bg-card p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-display text-lg font-extrabold">Repair details</h2>
        <Link
          href={editHref}
          className="inline-flex min-h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-bold text-primary hover:bg-primary/10"
        >
          <Pencil className="size-4" /> Edit
        </Link>
      </div>

      {/* The device */}
      <div className="mt-4 flex items-center gap-3.5 rounded-2xl bg-secondary/60 p-3">
        <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-card">
          <DeviceArt device={{ deviceType, brand, model }} photo={photo} className="h-12" screen="fill-primary/45" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-[15px] font-extrabold">{deviceName}</p>
          <p className="text-xs text-muted-foreground">
            {deviceLabel} · {ticketNumber}
          </p>
        </div>
      </div>

      {/* Key dates and numbers */}
      <dl className="mt-3 grid grid-cols-2 gap-2">
        <Fact icon={CalendarDays} label="Received" value={formatDate(receivedAt)} />
        <Fact icon={CalendarCheck} label="Finished" value={finishedAt ? formatDate(finishedAt) : "Not yet"} muted={!finishedAt} />
        <Fact icon={Clock} label="Time taken" value={duration || "Not saved"} muted={!duration} />
        <Fact
          icon={ShieldCheck}
          label="Warranty"
          value={warranty.length === 0 ? "None" : warranty.length === 1 ? warranty[0].period : `${warranty.length} parts`}
          muted={warranty.length === 0}
        />
      </dl>

      <ol className="mt-5">
        <Row icon={CircleAlert} tone="destructive" label="Problem">
          <p className="font-semibold text-foreground">{issueTitle}</p>
          {issueDescription ? <p className="whitespace-pre-wrap">{issueDescription}</p> : null}
        </Row>

        <Row icon={ScanSearch} tone="warning" label="What we found" empty={!diagnosis} emptyText="No findings written">
          {diagnosis ? <p className="whitespace-pre-wrap">{diagnosis}</p> : null}
        </Row>

        <Row icon={Wrench} tone="success" label="What we did" empty={!solution} emptyText="No fix written yet">
          {solution ? <p className="whitespace-pre-wrap">{solution}</p> : null}
        </Row>

        <Row icon={Package} tone="primary" label="Parts" empty={parts.length === 0} emptyText="No parts used">
          {parts.length > 0 ? (
            <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border">
              {parts.map((p, i) => {
                const supplierId = p.supplier ? supplierIds[p.supplier.trim().toLowerCase()] : undefined;
                return (
                  <li key={`${p.part}-${i}`} className="flex items-center gap-3 px-3 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-foreground">{p.part}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {p.supplier ? (
                          supplierId ? (
                            <Link href={`/admin/suppliers/${supplierId}`} className="font-semibold text-primary hover:underline">
                              {p.supplier}
                            </Link>
                          ) : (
                            p.supplier
                          )
                        ) : (
                          "Supplier not saved"
                        )}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-bold text-foreground tabular-nums">
                      {p.cost != null ? formatLKR(p.cost) : "—"}
                    </span>
                  </li>
                );
              })}
              {parts.length > 1 && partsTotal > 0 ? (
                <li className="flex items-center justify-between bg-secondary/50 px-3 py-2 text-sm">
                  <span className="text-muted-foreground">Parts cost</span>
                  <span className="font-bold text-foreground tabular-nums">{formatLKR(partsTotal)}</span>
                </li>
              ) : null}
            </ul>
          ) : null}
        </Row>

        {warranty.length > 0 ? (
          <Row icon={ShieldCheck} tone="success" label="Warranty">
            <ul className="space-y-1">
              {warranty.map((w, i) => (
                <li key={i}>
                  <span className="font-semibold text-foreground">{w.item}</span> · {w.period}
                  {w.cover ? ` · ${w.cover.toLowerCase()}` : ""}
                  {w.until ? <span className="text-muted-foreground"> · until {formatDate(w.until)}</span> : null}
                </li>
              ))}
            </ul>
          </Row>
        ) : null}

        {receivedItems.length > 0 ? (
          <Row icon={Briefcase} tone="neutral" label="Came in with">
            <div className="flex flex-wrap gap-1.5">
              {receivedItems.map((item, index) => (
                <span
                  key={`${item.label}-${index}`}
                  className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-1 text-xs"
                >
                  <span className="font-semibold text-foreground">{item.label}</span>
                  {item.detail ? <span className="text-muted-foreground">· {item.detail}</span> : null}
                </span>
              ))}
            </div>
          </Row>
        ) : null}

        {photos.length > 0 ? (
          <Row icon={Camera} tone="neutral" label="Photos">
            <div className="grid grid-cols-3 gap-2">
              {photos.map((photo) => (
                <a
                  key={photo}
                  href={photo}
                  target="_blank"
                  rel="noreferrer"
                  className="relative aspect-square overflow-hidden rounded-xl"
                >
                  <Image src={photo} alt="Device photo" fill sizes="120px" className="object-cover" />
                </a>
              ))}
            </div>
          </Row>
        ) : null}

        <Row icon={NotebookPen} tone="neutral" label="Notes · only you see these" last>
          {adminNotes ? (
            <JournalNote text={adminNotes} />
          ) : (
            <Link href={editHref} className="font-bold text-primary underline-offset-4 hover:underline">
              Add a note
            </Link>
          )}
        </Row>
      </ol>
    </section>
  );
}

function Fact({
  icon: Icon,
  label,
  value,
  muted = false,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  muted?: boolean;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2.5 rounded-2xl border border-border px-3 py-2.5">
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0">
        <dt className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{label}</dt>
        <dd className={cn("truncate text-sm font-bold", muted && "font-semibold text-muted-foreground")}>{value}</dd>
      </div>
    </div>
  );
}

function Row({
  icon: Icon,
  tone,
  label,
  empty = false,
  emptyText,
  last = false,
  children,
}: {
  icon: LucideIcon;
  tone: Tone;
  label: string;
  empty?: boolean;
  emptyText?: string;
  last?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <li className={cn("relative flex gap-3.5", !last && "pb-5")}>
      {!last ? <span aria-hidden className="absolute top-11 bottom-0 left-5 w-px -translate-x-1/2 bg-border" /> : null}
      <span
        aria-hidden
        className={cn(
          "relative grid size-10 shrink-0 place-items-center rounded-xl",
          empty ? "border border-dashed border-border bg-card text-muted-foreground/60" : TILE[tone],
        )}
      >
        <Icon className="size-[18px]" />
      </span>
      <div className="min-w-0 flex-1 pt-0.5">
        <p className="text-[11px] font-bold tracking-wide text-muted-foreground uppercase">{label}</p>
        <div className="mt-1 space-y-1 text-sm leading-relaxed text-foreground/75">
          {empty ? <p className="text-muted-foreground">{emptyText}</p> : children}
        </div>
      </div>
    </li>
  );
}
