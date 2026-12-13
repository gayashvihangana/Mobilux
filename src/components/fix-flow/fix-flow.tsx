"use client";

import {
  useActionState,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Activity,
  Aperture,
  BatteryCharging,
  BatteryLow,
  BatteryWarning,
  Bluetooth,
  Bug,
  CameraOff,
  Camera,
  CardSim,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Droplets,
  EyeOff,
  Fingerprint,
  Flashlight,
  Focus,
  Hand,
  Headphones,
  Hourglass,
  ImagePlus,
  Layers,
  Loader2,
  Lock,
  Mic,
  Palette,
  Pencil,
  PhoneCall,
  Plug,
  PlugZap,
  Power,
  PowerOff,
  RefreshCw,
  RotateCw,
  Search,
  ShieldCheck,
  Signal,
  Smartphone,
  SquareSplitVertical,
  SunDim,
  Thermometer,
  TriangleAlert,
  Unplug,
  Vibrate,
  Volume2,
  VolumeX,
  Wifi,
  RotateCcw,
  Wrench,
  Zap,
  Ear,
  Download,
  DatabaseBackup,
  ArrowDownUp,
  Snail,
  SlidersVertical,
  ScanFace,
  type LucideIcon,
} from "lucide-react";
import type { DeviceType } from "@prisma/client";
import { createTicket } from "@/lib/actions/tickets";
import {
  DEVICE_CATALOG,
  devicePhotoKey,
  matchOptions,
  normaliseDevice,
} from "@/lib/devices";
import { deviceShape } from "@/lib/device-art";
import {
  adviceFor,
  findProblem,
  PROBLEM_GROUPS,
  problemText,
  type ProblemIcon,
} from "@/lib/repair-problems";
import { DeviceArt } from "@/components/device-art";
import { ShopProof, type ShopPhotoItem } from "@/components/shop-photos";
import { WhatsAppIcon } from "@/components/whatsapp";
import { FileInput } from "@/components/forms/file-input";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

// The home page's "fix my phone" steps: one question per screen, big tiles to
// tap, and a back button. The problem comes first (a broad group, then the
// closer match), then the phone (brand, then model), then a name and number.
// It ends in the same createTicket action as the signed-in form, so the
// request lands in Repairs as SUBMITTED, waiting for the shop to confirm it.

const ICONS: Record<ProblemIcon, LucideIcon> = {
  screen: Smartphone,
  crack: Zap,
  line: SquareSplitVertical,
  palette: Palette,
  "eye-off": EyeOff,
  touch: Hand,
  flicker: Activity,
  spot: Aperture,
  "sun-dim": SunDim,
  power: Power,
  "battery-low": BatteryLow,
  "battery-warning": BatteryWarning,
  "battery-charging": BatteryCharging,
  "drop-phone": ArrowDownUp,
  thermometer: Thermometer,
  "power-off": PowerOff,
  restart: RefreshCw,
  "logo-loop": RotateCw,
  lock: Lock,
  slow: Hourglass,
  update: Download,
  bug: Bug,
  backup: DatabaseBackup,
  water: Droplets,
  rain: Droplets,
  plug: Plug,
  "plug-angle": Unplug,
  "slow-charge": Snail,
  wireless: PlugZap,
  sound: Volume2,
  ear: Ear,
  "speaker-off": VolumeX,
  mic: Mic,
  headphones: Headphones,
  camera: Camera,
  "camera-off": CameraOff,
  selfie: ScanFace,
  blur: Focus,
  shake: Vibrate,
  flash: Flashlight,
  buttons: SlidersVertical,
  "volume-buttons": SlidersVertical,
  "back-glass": Smartphone,
  bent: Wrench,
  "face-id": Fingerprint,
  vibrate: Vibrate,
  signal: Signal,
  sim: CardSim,
  wifi: Wifi,
  bluetooth: Bluetooth,
  "phone-call": PhoneCall,
  data: ArrowDownUp,
  other: CircleHelp,
  question: CircleHelp,
  layers: Layers,
  pencil: Pencil,
};

// The brands people bring in most, in the order they are tapped most.
const POPULAR_BRANDS = [
  "Apple",
  "Samsung",
  "Xiaomi",
  "Huawei",
  "Oppo",
  "Vivo",
  "Realme",
  "Honor",
  "OnePlus",
  "Google",
  "Tecno",
];
const BRANDS = Object.keys(DEVICE_CATALOG);
const NOT_SURE_MODEL = "Not sure of the model";

type Step = "group" | "choice" | "describe" | "brand" | "model" | "advice" | "you";

type Answers = {
  groupId: string | null;
  choiceId: string | null;
  ownWords: string;
  brand: string;
  model: string;
  name: string;
  phone: string;
  note: string;
};

const EMPTY: Answers = {
  groupId: null,
  choiceId: null,
  ownWords: "",
  brand: "",
  model: "",
  name: "",
  phone: "",
  note: "",
};

const STORAGE_KEY = "fix-flow";

/** The kind of device, worked out from its name: an iPad is a tablet. */
function deviceTypeOf(brand: string, model: string): DeviceType {
  const shape = deviceShape({ deviceType: "OTHER", brand, model });
  if (shape.kind === "laptop") return "LAPTOP";
  if (shape.kind === "tablet") return "TABLET";
  if (shape.kind === "watch") return "SMARTWATCH";
  return "PHONE";
}

/** The catalogue's spelling of a brand someone typed, or what they typed. */
function brandName(typed: string): string {
  const t = normaliseDevice(typed);
  return BRANDS.find((b) => normaliseDevice(b) === t) ?? typed.trim();
}

export function FixFlow({
  photos,
  popular,
  whatsapp,
  facebookUrl,
  workPhotos,
  aside,
}: {
  /** The shop's own model photos, by devicePhotoKey. */
  photos: Record<string, string>;
  /** The models this shop repairs most, by brand. */
  popular: Record<string, string[]>;
  /** Shown under the summary on wide screens: contact buttons. */
  aside?: ReactNode;
  /** The shop's WhatsApp number, digits only; blank hides the button. */
  whatsapp: string;
  /** The shop's Facebook page; blank hides the link. */
  facebookUrl: string;
  /** Photos of phones the shop has fixed, shown before they send. */
  workPhotos: ShopPhotoItem[];
}) {
  const [state, formAction, pending] = useActionState(createTicket, null);
  const [step, setStep] = useState<Step>("group");
  const [history, setHistory] = useState<Step[]>([]);
  const [direction, setDirection] = useState<"forward" | "back">("forward");
  const [a, setA] = useState<Answers>(EMPTY);
  const [tapped, setTapped] = useState<string | null>(null);
  const restored = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  const { group, choice } = findProblem(a.groupId, a.choiceId);
  const describe = !!choice?.describe;

  // Pick up where they left off after a refresh or a trip to another page.
  useEffect(() => {
    try {
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as { a: Answers; step: Step; history: Step[] };
        setA({ ...EMPTY, ...parsed.a });
        setStep(parsed.step);
        setHistory(parsed.history ?? []);
      }
    } catch {
      // A broken saved copy just means starting again.
    }
    restored.current = true;
  }, []);

  useEffect(() => {
    if (!restored.current) return;
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ a, step, history }));
    } catch {
      // Private browsing can refuse storage; the steps still work.
    }
  }, [a, step, history]);

  // A new question: move focus to it (for screen readers and keyboards), and
  // bring the card back into view if the page had scrolled past its top.
  useEffect(() => {
    if (!moved.current) return;
    headingRef.current?.focus({ preventScroll: true });
    const top = cardRef.current?.getBoundingClientRect().top ?? 0;
    if (top < 96) {
      cardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [step]);

  // A submit error about the phone or problem sends them back to that step.
  useEffect(() => {
    const errors = state?.fieldErrors;
    if (!errors) return;
    if (errors.brand) go("brand");
    else if (errors.model) go("model");
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  function go(next: Step) {
    moved.current = true;
    setDirection("forward");
    setHistory((h) => [...h, step]);
    setStep(next);
    setTapped(null);
  }

  function back() {
    moved.current = true;
    setDirection("back");
    const prev = history[history.length - 1];
    if (!prev) return;
    setStep(prev);
    setHistory(history.slice(0, -1));
    setTapped(null);
  }

  /** Show the tap for a moment before moving on, so it feels answered. */
  function pick(id: string, then: () => void) {
    setTapped(id);
    window.setTimeout(then, 160);
  }

  function startOver() {
    moved.current = true;
    setDirection("back");
    setA(EMPTY);
    setHistory([]);
    setStep("group");
    setTapped(null);
  }

  const deviceType = deviceTypeOf(a.brand, a.model === NOT_SURE_MODEL ? "" : a.model);
  const modelForArt = a.model === NOT_SURE_MODEL ? null : a.model || null;
  const photoOf = (brand: string, model: string | null) =>
    model ? (photos[devicePhotoKey(brand, model)] ?? null) : null;

  // Progress: three parts, each filling as its questions are answered.
  const problemSteps: Step[] = describe ? ["group", "choice", "describe"] : ["group", "choice"];
  const phases = [
    { label: "Problem", steps: problemSteps },
    { label: "Phone", steps: ["brand", "model"] as Step[] },
    { label: "Advice", steps: ["advice"] as Step[] },
    { label: "Send", steps: ["you"] as Step[] },
  ];
  const order = phases.flatMap((p) => p.steps);
  const at = Math.max(0, order.indexOf(step));

  const text = group && choice ? problemText(group, choice, { ownWords: a.ownWords, note: a.note }) : null;
  const generalErrors = Object.entries(state?.fieldErrors ?? {})
    .filter(([k]) => !["customerName", "customerPhone"].includes(k))
    .map(([, v]) => v[0]);

  let body: ReactNode;
  let question = "";
  let lead: ReactNode = null;

  if (step === "group") {
    question = "What happened to your phone?";
    lead = "Pick the closest one. Asking is free, and you can tell us more later.";
    body = (
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3">
        {PROBLEM_GROUPS.map((g) => (
          <BigTile
            key={g.id}
            icon={ICONS[g.icon]}
            label={g.label}
            hint={g.hint}
            selected={tapped === g.id || (!tapped && a.groupId === g.id)}
            tone={g.id === "water" ? "water" : undefined}
            wide={g.id === "other"}
            onClick={() =>
              pick(g.id, () => {
                setA((x) => ({ ...x, groupId: g.id, choiceId: x.groupId === g.id ? x.choiceId : null }));
                go("choice");
              })
            }
          />
        ))}
      </div>
    );
  } else if (step === "choice" && group) {
    question = group.question;
    lead = group.tip ? null : "Tap the one that sounds most like it.";
    body = (
      <>
        {group.tip ? (
          <p className="mb-4 flex items-start gap-3 rounded-2xl bg-info/10 p-4 text-sm font-semibold text-info">
            <Droplets className="mt-0.5 size-5 shrink-0" />
            {group.tip}
          </p>
        ) : null}
        <div className="grid gap-2.5 sm:grid-cols-2 sm:gap-3">
          {group.choices.map((c) => (
            <RowTile
              key={c.id}
              icon={ICONS[c.icon]}
              label={c.label}
              hint={c.hint}
              selected={tapped === c.id || (!tapped && a.choiceId === c.id)}
              onClick={() =>
                pick(c.id, () => {
                  setA((x) => ({ ...x, choiceId: c.id }));
                  go(c.describe ? "describe" : "brand");
                })
              }
            />
          ))}
        </div>
      </>
    );
  } else if (step === "describe" && group) {
    question = "Tell us in your own words";
    lead = "A few words is enough, like you'd say it at the counter.";
    const ready = a.ownWords.trim().length >= 4;
    body = (
      <div className="space-y-4">
        <Textarea
          autoFocus
          value={a.ownWords}
          onChange={(e) => setA((x) => ({ ...x, ownWords: e.target.value }))}
          maxLength={500}
          rows={4}
          placeholder="e.g. The screen goes black when I make a call"
          className="min-h-32 resize-none rounded-2xl text-base"
        />
        <Button type="button" size="lg" className="h-14 w-full rounded-2xl text-base sm:w-auto sm:px-10" disabled={!ready} onClick={() => go("brand")}>
          Next <ChevronRight />
        </Button>
      </div>
    );
  } else if (step === "brand") {
    question = "Which phone is it?";
    lead = "Pick the brand, or search for your model.";
    body = (
      <BrandStep
        photoOf={photoOf}
        current={a.brand}
        tapped={tapped}
        onBrand={(brand) =>
          pick(brand, () => {
            setA((x) => ({ ...x, brand, model: normaliseDevice(x.brand) === normaliseDevice(brand) ? x.model : "" }));
            go("model");
          })
        }
        onModel={(brand, model) => {
          setA((x) => ({ ...x, brand, model }));
          go("advice");
        }}
      />
    );
  } else if (step === "model") {
    question = `Which ${a.brand} model?`;
    lead = "Not sure? It's in Settings › About phone. Or just skip it.";
    body = (
      <ModelStep
        brand={a.brand}
        popular={popular}
        current={a.model}
        tapped={tapped}
        photoOf={photoOf}
        onModel={(model) =>
          pick(model, () => {
            setA((x) => ({ ...x, model }));
            go("advice");
          })
        }
      />
    );
  } else if (step === "advice" && group && choice) {
    const advice = adviceFor(group.id, choice.id);
    const phoneName = `${a.brand} ${a.model === NOT_SURE_MODEL ? "" : a.model}`.trim();
    const chatHref = whatsapp
      ? `https://wa.me/${whatsapp}?text=${encodeURIComponent(
          `Hi! My ${phoneName} has a problem: ${text?.title ?? group.label}. Can you help?`,
        )}`
      : null;
    question = "Here's what we think";
    lead = `For your ${phoneName}. We'll confirm it once we see the phone.`;
    body = (
      <div className="space-y-4">
        <div className="flex gap-4 rounded-2xl bg-secondary p-4 sm:p-5">
          <DeviceArt
            device={{ deviceType, brand: a.brand, model: modelForArt }}
            photo={photoOf(a.brand, modelForArt)}
            className="hidden h-28 shrink-0 sm:block"
          />
          <div className="min-w-0 space-y-4">
            <div>
              <p className="text-xs font-bold tracking-wide text-muted-foreground uppercase">Probably</p>
              <p className="mt-1 text-lg leading-snug font-bold">{advice.likely}</p>
            </div>
            <div>
              <p className="text-xs font-bold tracking-wide text-muted-foreground uppercase">We suggest</p>
              <p className="mt-1 flex items-start gap-2 text-lg leading-snug font-extrabold text-primary">
                <Wrench className="mt-1 size-5 shrink-0" />
                {advice.fix}
              </p>
            </div>
          </div>
        </div>

        {advice.urgent ? (
          <p className="flex items-start gap-3 rounded-2xl bg-warning-soft p-4 text-sm font-semibold text-warning">
            <TriangleAlert className="mt-0.5 size-5 shrink-0" />
            {advice.urgent}
          </p>
        ) : null}

        <FreeNote />

        {workPhotos.length > 0 || facebookUrl ? (
          <ShopProof photos={workPhotos} facebookUrl={facebookUrl} />
        ) : null}

        <div className="grid gap-2.5 sm:grid-cols-2">
          <Button type="button" size="lg" className="h-14 rounded-2xl text-base" onClick={() => go("you")}>
            Yes, send a free request <ChevronRight />
          </Button>
          {chatHref ? (
            <Button asChild size="lg" variant="secondary" className="h-14 rounded-2xl text-base">
              <a href={chatHref} target="_blank" rel="noopener noreferrer">
                <WhatsAppIcon className="size-5" /> Ask on WhatsApp first
              </a>
            </Button>
          ) : null}
        </div>
      </div>
    );
  } else if (step === "you" && group && choice) {
    question = "Where can we reach you?";
    lead = "We'll call or WhatsApp you to talk it through. Nothing starts until you say OK.";
    body = (
      <div className="space-y-5">
        {/* What they picked, with a way back to each part. */}
        <div className="flex items-center gap-4 rounded-2xl bg-secondary p-4">
          <DeviceArt
            device={{ deviceType, brand: a.brand, model: modelForArt }}
            photo={photoOf(a.brand, modelForArt)}
            className="h-20 shrink-0"
          />
          <div className="min-w-0 flex-1 space-y-1">
            <p className="truncate font-extrabold">
              {a.brand} {a.model === NOT_SURE_MODEL ? "" : a.model}
            </p>
            <p className="text-sm text-muted-foreground">{text?.title}</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-sm font-semibold">
              <button type="button" className="text-primary underline-offset-4 hover:underline" onClick={() => go("group")}>
                Change problem
              </button>
              <button type="button" className="text-primary underline-offset-4 hover:underline" onClick={() => go("brand")}>
                Change phone
              </button>
            </div>
          </div>
        </div>

        {state?.error || generalErrors.length > 0 ? (
          <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            <span>{state?.error ?? generalErrors[0]}</span>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="customerName" className="text-base">Your name</Label>
            <Input
              id="customerName"
              name="customerName"
              value={a.name}
              onChange={(e) => setA((x) => ({ ...x, name: e.target.value }))}
              autoComplete="name"
              required
              maxLength={120}
              aria-invalid={!!state?.fieldErrors?.customerName}
              className="h-14 rounded-2xl text-base"
            />
            <SmallError errors={state?.fieldErrors?.customerName} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="customerPhone" className="text-base">Phone number</Label>
            <Input
              id="customerPhone"
              name="customerPhone"
              type="tel"
              inputMode="tel"
              value={a.phone}
              onChange={(e) => setA((x) => ({ ...x, phone: e.target.value }))}
              autoComplete="tel"
              placeholder="07X XXX XXXX"
              required
              maxLength={30}
              aria-invalid={!!state?.fieldErrors?.customerPhone}
              className="h-14 rounded-2xl text-base"
            />
            <SmallError errors={state?.fieldErrors?.customerPhone} />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="note" className="text-base">
            Anything else? <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <Textarea
            id="note"
            value={a.note}
            onChange={(e) => setA((x) => ({ ...x, note: e.target.value }))}
            maxLength={500}
            rows={2}
            placeholder="When did it start? Did it fall or get wet?"
            className="resize-none rounded-2xl text-base"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="photos" className="flex items-center gap-2 text-base">
            <ImagePlus className="size-4 text-muted-foreground" />
            A photo of the problem <span className="font-normal text-muted-foreground">(optional)</span>
          </Label>
          <FileInput
            id="photos"
            name="photos"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="h-12 cursor-pointer rounded-2xl pt-3 file:text-primary"
          />
        </div>

        {/* What the shop receives. */}
        <input type="hidden" name="guest" value="1" />
        <input type="hidden" name="deviceType" value={deviceType} />
        <input type="hidden" name="brand" value={a.brand} />
        <input type="hidden" name="model" value={a.model} />
        <input type="hidden" name="issueTitle" value={text?.title ?? ""} />
        <input type="hidden" name="issueDescription" value={text?.description ?? ""} />
        {/* Left empty by people; filled in by bots. */}
        <div aria-hidden className="absolute -left-[9999px] h-0 overflow-hidden">
          <label>
            Website
            <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
          </label>
        </div>

        <Button type="submit" size="lg" disabled={pending} className="h-14 w-full rounded-2xl text-base sm:w-auto sm:px-10">
          {pending ? <Loader2 className="animate-spin" /> : <Check />}
          {pending ? "Sending…" : "Send my request"}
        </Button>
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" />
          Free, and no obligation. We only start if you say OK. You&apos;ll get a link to follow your request.
        </p>
      </div>
    );
  } else {
    // A saved step that no longer makes sense (say, the problem list changed).
    question = "What happened to your phone?";
    body = (
      <Button type="button" size="lg" onClick={startOver}>
        Start again
      </Button>
    );
  }

  return (
    <div className="grid gap-4 sm:gap-5 lg:grid-cols-[minmax(0,1fr)_20rem] lg:items-start">
      <div ref={cardRef} className="scroll-mt-24 rounded-[28px] bg-card p-5 sm:p-8">
        {/* Back and progress */}
        <div className="flex items-center gap-3">
          {history.length > 0 ? (
            <button
              type="button"
              onClick={back}
              className="-ml-1.5 flex h-10 shrink-0 items-center gap-0.5 rounded-full pr-3 pl-1.5 text-sm font-bold text-foreground transition hover:bg-secondary active:scale-95"
            >
              <ChevronLeft className="size-5" /> Back
            </button>
          ) : (
            <span className="shrink-0 rounded-full bg-primary/10 px-3 py-1.5 text-sm font-bold text-primary">
              <span className="sm:hidden">Free</span>
              <span className="hidden sm:inline">Free · 1 minute</span>
            </span>
          )}
          <ol className="flex flex-1 gap-1.5" aria-label={`Step ${at + 1} of ${order.length}`}>
            {phases.map((p) => {
              const first = order.indexOf(p.steps[0]);
              const done = Math.min(Math.max(at - first, 0), p.steps.length);
              const current = at >= first && at < first + p.steps.length;
              return (
                <li key={p.label} className="min-w-0 flex-1">
                  <span className="block h-2 overflow-hidden rounded-full bg-secondary">
                    <span
                      className="block h-full rounded-full bg-primary transition-[width] duration-500 ease-out"
                      style={{ width: `${(done / p.steps.length) * 100}%` }}
                    />
                  </span>
                  <span
                    className={cn(
                      "mt-1.5 block truncate text-xs font-semibold",
                      current ? "text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {p.label}
                  </span>
                </li>
              );
            })}
          </ol>
          {history.length > 0 ? (
            <button
              type="button"
              onClick={startOver}
              className="-mr-1.5 hidden h-10 shrink-0 items-center gap-1.5 rounded-full px-3 text-sm font-bold text-muted-foreground transition hover:bg-secondary hover:text-foreground active:scale-95 sm:flex"
            >
              <RotateCcw className="size-4" /> Start over
            </button>
          ) : null}
        </div>

        {/* The problem picked so far, on narrow screens (wide ones have the side card). */}
        {group && step !== "group" && step !== "you" ? (
          <p className="mt-4 flex flex-wrap items-center gap-1.5 text-sm lg:hidden">
            <Chip icon={ICONS[group.icon]}>{group.label}</Chip>
            {choice && step !== "choice" ? <Chip>{choice.label}</Chip> : null}
            {a.brand && step === "model" ? <Chip>{a.brand}</Chip> : null}
          </p>
        ) : null}

        <form action={formAction} onSubmit={() => sessionStorage.removeItem(STORAGE_KEY)}>
          <div
            key={step}
            className={cn(
              "animate-in fade-in duration-300 ease-out",
              direction === "forward" ? "slide-in-from-right-6" : "slide-in-from-left-6",
            )}
          >
            <h2
              ref={headingRef}
              tabIndex={-1}
              className="font-display mt-5 text-[1.9rem] leading-[1.08] font-extrabold tracking-tight text-balance outline-none sm:mt-6 sm:text-4xl"
            >
              {question}
            </h2>
            {lead ? <p className="mt-2 text-base text-muted-foreground">{lead}</p> : null}
            <div className="mt-5 sm:mt-6">{body}</div>
          </div>
        </form>

        {step === "group" ? (
          <p className="mt-5 flex items-start gap-2 text-sm text-muted-foreground">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-success" />
            Free to ask, no account needed. We only start if you say OK.
          </p>
        ) : null}

        {/* On a phone the top row has no room, so Start over sits here. */}
        {history.length > 0 ? (
          <button
            type="button"
            onClick={startOver}
            className="mt-6 flex h-11 w-full items-center justify-center gap-2 rounded-2xl border text-sm font-bold text-muted-foreground transition hover:bg-secondary hover:text-foreground active:scale-[0.98] sm:hidden"
          >
            <RotateCcw className="size-4" /> Start over
          </button>
        ) : null}
      </div>

      {/* Side card on wide screens: the phone taking shape as they answer. */}
      <aside className="hidden space-y-4 lg:sticky lg:top-24 lg:block">
        <div className="overflow-hidden rounded-[28px] bg-primary p-6 text-primary-foreground">
          <div className="grid h-44 place-items-center rounded-[20px] bg-primary-foreground/10">
            {a.brand ? (
              <DeviceArt
                key={`${a.brand}|${a.model}`}
                device={{ deviceType, brand: a.brand, model: modelForArt }}
                photo={photoOf(a.brand, modelForArt)}
                className="h-36 animate-in zoom-in-90 fade-in duration-300"
              />
            ) : (
              <Smartphone className="size-20 opacity-40" strokeWidth={1.25} />
            )}
          </div>
          <dl className="mt-5 space-y-3 text-sm">
            <SummaryRow label="Problem">
              {group ? (text && (!describe || a.ownWords.trim()) ? text.title : group.label) : null}
            </SummaryRow>
            <SummaryRow label="Phone">
              {a.brand ? `${a.brand} ${a.model === NOT_SURE_MODEL ? "" : a.model}`.trim() : null}
            </SummaryRow>
          </dl>
        </div>
        <div className="rounded-[28px] bg-card p-6">
          <p className="font-display text-lg font-extrabold">What happens next</p>
          <ol className="mt-3 space-y-3 text-sm">
            {[
              "We call or WhatsApp you with a price.",
              "Only if you say OK, bring the phone in.",
              "Follow the repair from your phone.",
            ].map((t, i) => (
              <li key={t} className="flex items-start gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-extrabold text-primary">
                  {i + 1}
                </span>
                <span className="pt-0.5">{t}</span>
              </li>
            ))}
          </ol>
          {aside ? <div className="mt-5">{aside}</div> : null}
        </div>
      </aside>
    </div>
  );
}

// ── Brand ──────────────────────────────────────────────────────────

function BrandStep({
  current,
  tapped,
  photoOf,
  onBrand,
  onModel,
}: {
  current: string;
  tapped: string | null;
  photoOf: (brand: string, model: string | null) => string | null;
  onBrand: (brand: string) => void;
  onModel: (brand: string, model: string) => void;
}) {
  const [q, setQ] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const typed = q.trim();

  // Searching finds brands and models together: "note 13" finds the Redmi.
  const brands = useMemo(() => (typed ? matchOptions(BRANDS, typed, 4) : []), [typed]);
  const models = useMemo(() => {
    if (typed.length < 2) return [];
    const all = Object.entries(DEVICE_CATALOG).flatMap(([b, ms]) =>
      ms.map((m) => ({ brand: b, model: m, label: `${b} ${m}` })),
    );
    const labels = matchOptions(
      all.map((x) => x.label),
      typed,
      6,
    );
    // Also match the model name alone, so "galaxy a12" finds Samsung's.
    const byModel = matchOptions(
      all.map((x) => x.model),
      typed,
      6,
    );
    const picked = new Map<string, { brand: string; model: string }>();
    for (const l of labels) {
      const hit = all.find((x) => x.label === l);
      if (hit) picked.set(l, hit);
    }
    for (const m of byModel) {
      const hit = all.find((x) => x.model === m);
      if (hit && picked.size < 6) picked.set(hit.label, hit);
    }
    return [...picked.values()].slice(0, 6);
  }, [typed]);

  function enter() {
    if (models[0]) onModel(models[0].brand, models[0].model);
    else if (brands[0]) onBrand(brands[0]);
    else if (typed.length >= 2) onBrand(brandName(typed));
  }

  return (
    <div className="space-y-4">
      <SearchBox
        inputRef={inputRef}
        value={q}
        onChange={setQ}
        onEnter={enter}
        placeholder="Search, e.g. Redmi Note 13"
      />

      {typed ? (
        <div className="grid gap-2.5 sm:grid-cols-2">
          {models.map((m) => (
            <RowTile
              key={`${m.brand}|${m.model}`}
              art={
                <DeviceArt
                  device={{ deviceType: deviceTypeOf(m.brand, m.model), brand: m.brand, model: m.model }}
                  photo={photoOf(m.brand, m.model)}
                  className="h-11"
                />
              }
              label={m.model}
              hint={m.brand}
              onClick={() => onModel(m.brand, m.model)}
            />
          ))}
          {brands.map((b) => (
            <RowTile
              key={b}
              art={<DeviceArt device={{ deviceType: "PHONE", brand: b, model: null }} className="h-11" />}
              label={b}
              hint="Pick the model next"
              onClick={() => onBrand(b)}
            />
          ))}
          {models.length === 0 && brands.length === 0 ? (
            typed.length >= 2 ? (
              <RowTile
                icon={Pencil}
                label={`Use “${typed}”`}
                hint="We'll check the rest when you come in"
                onClick={() => onBrand(brandName(typed))}
              />
            ) : (
              <p className="text-sm text-muted-foreground">Keep typing…</p>
            )
          ) : null}
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 sm:gap-3">
          {POPULAR_BRANDS.map((b) => (
            <button
              key={b}
              type="button"
              onClick={() => onBrand(b)}
              className={tileClass(tapped === b || (!tapped && current === b), "flex flex-col items-center gap-2 px-2 pt-4 pb-3")}
            >
              <DeviceArt device={{ deviceType: "PHONE", brand: b, model: null }} className="h-14" />
              <span className="text-sm font-bold">{b}</span>
            </button>
          ))}
          <button
            type="button"
            onClick={() => inputRef.current?.focus()}
            className={tileClass(false, "flex flex-col items-center justify-center gap-2 px-2 py-3 text-muted-foreground")}
          >
            <span className="grid size-14 place-items-center">
              <Search className="size-7" />
            </span>
            <span className="text-sm font-bold">Other brand</span>
          </button>
        </div>
      )}
    </div>
  );
}

// ── Model ──────────────────────────────────────────────────────────

function ModelStep({
  brand,
  popular,
  current,
  tapped,
  photoOf,
  onModel,
}: {
  brand: string;
  popular: Record<string, string[]>;
  current: string;
  tapped: string | null;
  photoOf: (brand: string, model: string | null) => string | null;
  onModel: (model: string) => void;
}) {
  const [q, setQ] = useState("");
  const typed = q.trim();
  const key = BRANDS.find((b) => normaliseDevice(b) === normaliseDevice(brand));
  const models = key ? DEVICE_CATALOG[key] : [];
  // Before typing: the models this shop sees most, topped up with the newest.
  const common = useMemo(
    () => [...new Set([...(key ? (popular[key] ?? []) : []), ...models])].slice(0, 8),
    [key, popular, models],
  );
  const results = useMemo(() => (typed ? matchOptions(models, typed, 12) : common), [models, typed, common]);
  const exact = results.some((m) => normaliseDevice(m) === normaliseDevice(typed));

  function enter() {
    if (results[0] && typed) onModel(results[0]);
    else if (typed.length >= 1) onModel(typed);
  }

  return (
    <div className="space-y-4">
      {models.length > 0 ? (
        <SearchBox value={q} onChange={setQ} onEnter={enter} placeholder={`Search ${brand} models`} />
      ) : (
        <SearchBox value={q} onChange={setQ} onEnter={enter} placeholder="Type the model, e.g. Spark 20" />
      )}

      {!typed && models.length > 0 ? (
        <p className="text-sm font-semibold text-muted-foreground">Common models</p>
      ) : null}

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
        {results.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => onModel(m)}
            className={tileClass(tapped === m || (!tapped && current === m), "flex flex-col items-center gap-2 px-2 pt-4 pb-3 text-center")}
          >
            <DeviceArt
              device={{ deviceType: deviceTypeOf(brand, m), brand, model: m }}
              photo={photoOf(brand, m)}
              className="h-16"
            />
            <span className="text-sm leading-tight font-bold">{m}</span>
          </button>
        ))}
      </div>

      <div className="grid gap-2.5 sm:grid-cols-2">
        {typed && !exact ? (
          <RowTile
            icon={Pencil}
            label={`Use “${typed}”`}
            hint="Exactly as you typed it"
            onClick={() => onModel(typed)}
          />
        ) : null}
        <RowTile
          icon={CircleHelp}
          label="I'm not sure"
          hint="That's fine, we'll check"
          selected={tapped === NOT_SURE_MODEL}
          onClick={() => onModel(NOT_SURE_MODEL)}
        />
      </div>
    </div>
  );
}

// ── Pieces ─────────────────────────────────────────────────────────

function tileClass(selected: boolean, extra?: string) {
  return cn(
    "relative rounded-2xl border-2 bg-card text-left transition duration-150",
    "hover:-translate-y-0.5 hover:border-primary/40 hover:bg-primary/[0.03] active:translate-y-0 active:scale-[0.97]",
    "focus-visible:ring-4 focus-visible:ring-ring/30 focus-visible:outline-none",
    selected ? "border-primary bg-primary/[0.06]" : "border-border",
    extra,
  );
}

function BigTile({
  icon: Icon,
  label,
  hint,
  selected,
  tone,
  wide = false,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  hint: string;
  selected: boolean;
  tone?: "water";
  /** The last tile: a slim full-width row where three columns leave it alone. */
  wide?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={tileClass(
        selected,
        cn(
          "flex min-h-28 flex-col gap-2.5 p-3.5 sm:min-h-36 sm:gap-3 sm:p-4",
          wide && "sm:col-span-3 sm:min-h-0 sm:flex-row sm:items-center sm:gap-4",
        ),
      )}
    >
      <span
        className={cn(
          "grid size-11 place-items-center rounded-2xl transition sm:size-12",
          selected
            ? "bg-primary text-primary-foreground"
            : tone === "water"
              ? "bg-info/10 text-info"
              : "bg-primary/10 text-primary",
        )}
      >
        <Icon className="size-6" />
      </span>
      <span className="space-y-0.5">
        <span className="block text-base leading-tight font-extrabold">{label}</span>
        <span className="block text-xs leading-snug text-muted-foreground sm:text-sm">{hint}</span>
      </span>
      {selected ? <TickBadge /> : null}
    </button>
  );
}

function RowTile({
  icon: Icon,
  art,
  label,
  hint,
  selected = false,
  onClick,
}: {
  icon?: LucideIcon;
  art?: ReactNode;
  label: string;
  hint?: string;
  selected?: boolean;
  onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick} className={tileClass(selected, "flex min-h-16 items-center gap-3.5 p-3 pr-4")}>
      {art ?? (
        <span
          className={cn(
            "grid size-11 shrink-0 place-items-center rounded-xl transition",
            selected ? "bg-primary text-primary-foreground" : "bg-primary/10 text-primary",
          )}
        >
          {Icon ? <Icon className="size-5" /> : null}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block leading-tight font-bold">{label}</span>
        {hint ? <span className="mt-0.5 block text-sm leading-snug text-muted-foreground">{hint}</span> : null}
      </span>
      {selected ? (
        <Check className="size-5 shrink-0 text-primary" />
      ) : (
        <ChevronRight className="size-5 shrink-0 text-muted-foreground/60" />
      )}
    </button>
  );
}

function TickBadge() {
  return (
    <span className="absolute top-3 right-3 grid size-6 animate-in place-items-center rounded-full bg-primary text-primary-foreground zoom-in-50">
      <Check className="size-4" strokeWidth={3} />
    </span>
  );
}

function SearchBox({
  value,
  onChange,
  onEnter,
  placeholder,
  inputRef,
}: {
  value: string;
  onChange: (v: string) => void;
  onEnter: () => void;
  placeholder: string;
  inputRef?: React.Ref<HTMLInputElement>;
}) {
  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-4 size-5 -translate-y-1/2 text-muted-foreground" />
      <Input
        ref={inputRef}
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          // Enter picks the top match instead of sending the form.
          if (e.key === "Enter") {
            e.preventDefault();
            onEnter();
          }
        }}
        placeholder={placeholder}
        autoComplete="off"
        enterKeyHint="go"
        className="h-14 rounded-2xl pl-12 text-base"
      />
    </div>
  );
}

function Chip({ icon: Icon, children }: { icon?: LucideIcon; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-3 py-1 font-semibold">
      {Icon ? <Icon className="size-3.5 text-primary" /> : null}
      {children}
    </span>
  );
}

function SummaryRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold tracking-wide uppercase opacity-70">{label}</dt>
      <dd className="mt-0.5 font-bold">{children ?? <span className="opacity-50">Not picked yet</span>}</dd>
    </div>
  );
}

/** Said where they decide: asking costs nothing and commits them to nothing. */
function FreeNote() {
  return (
    <ul className="space-y-2 rounded-2xl bg-success/10 p-4 text-sm font-semibold">
      {[
        "Sending a request is free. So is picking the problem and phone.",
        "We call or WhatsApp you to talk it through and give you a price.",
        "Only if you're OK with it do we start. No pressure.",
      ].map((t) => (
        <li key={t} className="flex items-start gap-2.5">
          <span className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-full bg-success text-white">
            <Check className="size-3.5" strokeWidth={3} />
          </span>
          {t}
        </li>
      ))}
    </ul>
  );
}

function SmallError({ errors }: { errors?: string[] }) {
  if (!errors?.length) return null;
  return <p className="text-sm font-medium text-destructive">{errors[0]}</p>;
}

