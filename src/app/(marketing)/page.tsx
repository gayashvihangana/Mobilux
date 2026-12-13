import Link from "next/link";
import { Clock, MapPin, Navigation, Phone } from "lucide-react";
import {
  getShopInfo,
  isOpenNow,
  shopWhatsappLink,
  testimonialsVisible,
  type ShopInfo,
} from "@/lib/settings";
import { SITE_URL } from "@/lib/config";
import { SITE_IMAGES, type SiteImage } from "@/lib/site-images";
import { telHref } from "@/lib/phone";
import { Button } from "@/components/ui/button";
import { WhatsAppIcon } from "@/components/whatsapp";
import { TestimonialsSection } from "@/components/testimonials-section";
import { cn, jsonLdScript } from "@/lib/utils";
import { devicePhotoMap } from "@/lib/device-photos";
import { popularModels } from "@/lib/popular-models";
import { FixFlow } from "@/components/fix-flow/fix-flow";
import { FacebookButton, PhotoGallery } from "@/components/shop-photos";
import { prisma } from "@/lib/prisma";
import { HomeHero, type HeroProof } from "@/components/home-hero";

/** "Pannipitiya" from "12 Temple Road, Pannipitiya" — the last part names the town. */
function townOf(address: string) {
  const parts = address
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  // "Colombo 03"-style and "…, Sri Lanka" endings: skip the country.
  const useful = parts.filter((p) => !/^sri lanka$/i.test(p));
  return useful[useful.length - 1] ?? "";
}

// LocalBusiness rich-result data so Google shows shop info in search.
// Built per request from Settings — this is the shop's public identity, and
// publishing a stale name and address to Google is worse than most places a
// wrong name can appear.
function buildJsonLd(shop: ShopInfo, town: string) {
  return {
    "@context": "https://schema.org",
    "@type": "ElectronicsStore",
    name: shop.name,
    url: SITE_URL,
    telephone: shop.phone,
    email: shop.email,
    address: {
      "@type": "PostalAddress",
      ...(town ? { addressLocality: town } : {}),
      addressCountry: "LK",
    },
    description: `Phone repair${
      town ? ` in ${town}` : ""
    } — chip-level board repair, screens, batteries and water damage, with a price before work starts and live repair tracking.`,
  };
}

export default async function HomePage() {
  const [shop, photoMap, popular, shopPhotos, proof] = await Promise.all([
    getShopInfo(),
    devicePhotoMap(),
    popularModels(),
    readShopPhotos(),
    readHeroProof(),
  ]);
  const workPhotos = shopPhotos.filter((p) => p.kind === "WORK").map(({ kind: _, ...p }) => p);
  const reviewPhotos = shopPhotos.filter((p) => p.kind === "REVIEW").map(({ kind: _, ...p }) => p);
  const photos = Object.fromEntries(photoMap);
  const town = townOf(shop.address);
  const open = isOpenNow(shop.weekHours);
  const chat = shopWhatsappLink(shop, `Hi ${shop.name}! I have a question.`);
  const directions = shop.address
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        `${shop.name}, ${shop.address}`,
      )}`
    : null;

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdScript(buildJsonLd(shop, town)) }}
      />

      <div className="mx-auto max-w-6xl space-y-4 px-4 pt-20 pb-16 sm:space-y-5 sm:pt-28">
        {/* ── Hero: the promise, one button, proof ─────────────── */}
        <HomeHero
          town={town}
          open={open}
          hours={shop.hours}
          phone={shop.phone}
          chat={chat}
          warrantyDays={shop.warrantyDays}
          proof={proof}
          image={SITE_IMAGES.hero}
        />

        {/* ── Fix my phone: one question at a time ─────────────── */}
        <section id="get-a-price" aria-labelledby="get-a-price-title" className="scroll-mt-24 space-y-3 pt-6 sm:pt-10">
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 px-1">
            <div>
              <p className="text-sm font-bold text-primary">Free, no obligation · about 1 minute</p>
              <h2 id="get-a-price-title" className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
                Get your free price
              </h2>
            </div>
            <Link
              href="/track"
              className="shrink-0 text-sm font-bold text-foreground underline-offset-4 hover:underline"
            >
              Track my repair
            </Link>
          </div>
          <FixFlow
            photos={photos}
            popular={popular}
            whatsapp={shop.whatsapp}
            facebookUrl={shop.facebookUrl}
            workPhotos={workPhotos}
            aside={<TalkButtons shop={shop} chat={chat} />} />
          {/* Wide screens show these in the side card. */}
          <div className="rounded-[24px] bg-card p-4 lg:hidden">
            <p className="mb-3 px-1 text-sm font-bold">Rather talk to us?</p>
            <TalkButtons shop={shop} chat={chat} />
          </div>
        </section>

        {/* ── Our work and what customers say ──────────────────── */}
        {workPhotos.length > 0 || reviewPhotos.length > 0 || shop.facebookUrl ? (
          <section id="our-work" className="scroll-mt-24 space-y-6 rounded-[28px] bg-card p-5 sm:p-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
                  See our work
                </h2>
                <p className="mt-1 text-base text-muted-foreground">
                  Real phones, fixed in our shop. Tap a photo to see it big.
                </p>
              </div>
              {shop.facebookUrl ? <FacebookButton href={shop.facebookUrl} /> : null}
            </div>
            {workPhotos.length > 0 ? (
              <div className="space-y-3">
                <h3 className="text-lg font-extrabold">Phones we&apos;ve fixed</h3>
                <PhotoGallery photos={workPhotos} label="Phones we've fixed" />
              </div>
            ) : null}
            {reviewPhotos.length > 0 ? (
              <div className="space-y-3">
                <h3 className="text-lg font-extrabold">What customers say</h3>
                <PhotoGallery photos={reviewPhotos} label="What customers say" />
              </div>
            ) : null}
          </section>
        ) : null}

        {/* ── Services ─────────────────────────────────────────── */}
        <section id="services" className="scroll-mt-24">
          <div className="mt-6 mb-4 px-1 sm:mt-10 sm:mb-5">
            <h2 className="font-display text-2xl font-extrabold tracking-tight text-balance sm:text-4xl">
              We fix the board, not just the screen.
            </h2>
            <p className="mt-2 max-w-2xl text-base text-muted-foreground">
              Chip-level repair for phones other shops send back. You get a
              price before any work starts.
            </p>
          </div>
          <div className="grid gap-4 sm:gap-5 md:grid-cols-3">
            <ServiceCard
              title="Chip-level board repair"
              note="No power, no charging, no signal"
              image={SITE_IMAGES.boardRepair}
              tileClass="bg-ink"
              art={<ChipArt />}
            />
            <ServiceCard
              title="Screens and batteries"
              note="Most done the same day"
              image={SITE_IMAGES.screens}
              tileClass="bg-primary/10"
              art={<CrackedPhoneArt />}
            />
            <ServiceCard
              title="Water damage"
              note="Bring it in switched off, fast"
              image={SITE_IMAGES.waterDamage}
              tileClass="bg-primary"
              art={<DropArt />}
            />
          </div>
        </section>

        {/* ── Find us ──────────────────────────────────────────── */}
        <section
          id="find-us"
          className="grid scroll-mt-24 gap-6 rounded-[28px] bg-card p-6 sm:p-10 md:grid-cols-[1fr_auto] md:items-center"
        >
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
                Find us
              </h2>
              {open ? (
                <span className="rounded-full bg-success/15 px-3 py-1 text-sm font-bold text-success">
                  Open now
                </span>
              ) : (
                <span className="rounded-full bg-secondary px-3 py-1 text-sm font-bold text-muted-foreground">
                  Closed now
                </span>
              )}
            </div>
            {shop.address ? (
              <p className="flex items-start gap-2.5 text-base">
                <MapPin className="mt-0.5 size-5 shrink-0 text-primary" />
                {shop.address}
              </p>
            ) : null}
            {shop.hours ? (
              <p className="flex items-start gap-2.5 text-base">
                <Clock className="mt-0.5 size-5 shrink-0 text-primary" />
                {shop.hours}
              </p>
            ) : null}
            {shop.phone ? (
              <p className="flex items-start gap-2.5 text-base">
                <Phone className="mt-0.5 size-5 shrink-0 text-primary" />
                {shop.phone}
              </p>
            ) : null}
          </div>
          <div className="grid gap-3 sm:grid-cols-3 md:grid-cols-1">
            {shop.phone ? (
              <Button asChild size="lg" variant="ink">
                <a href={telHref(shop.phone)}>
                  <Phone /> Call
                </a>
              </Button>
            ) : null}
            {chat ? (
              <Button asChild size="lg">
                <a href={chat} target="_blank" rel="noopener noreferrer">
                  <WhatsAppIcon className="size-5" /> WhatsApp
                </a>
              </Button>
            ) : null}
            {directions ? (
              <Button asChild size="lg" variant="secondary">
                <a href={directions} target="_blank" rel="noopener noreferrer">
                  <Navigation /> Directions
                </a>
              </Button>
            ) : null}
          </div>
        </section>
      </div>

      {/* Hidden until there are at least three real reviews. */}
      <TestimonialsSection />
    </>
  );
}

function TalkButtons({ shop, chat }: { shop: ShopInfo; chat: string | null }) {
  return (
    <div className="grid grid-cols-2 gap-2.5">
      {chat ? (
        <Button asChild size="lg" variant="secondary" className="h-12 rounded-2xl">
          <a href={chat} target="_blank" rel="noopener noreferrer">
            <WhatsAppIcon className="size-5" /> WhatsApp
          </a>
        </Button>
      ) : null}
      {shop.phone ? (
        <Button asChild size="lg" variant="secondary" className="h-12 rounded-2xl">
          <a href={telHref(shop.phone)}>
            <Phone /> Call
          </a>
        </Button>
      ) : null}
    </div>
  );
}

function ServiceCard({
  title,
  note,
  image,
  tileClass,
  art,
}: {
  title: string;
  note: string;
  image: SiteImage;
  tileClass: string;
  art: React.ReactNode;
}) {
  return (
    <article className="rounded-[24px] bg-card p-3">
      <div
        className={cn(
          "relative grid h-36 place-items-center overflow-hidden rounded-[18px] sm:h-40",
          tileClass,
        )}
      >
        {image.src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image.src} alt={image.alt} className="absolute inset-0 size-full object-cover" />
        ) : (
          art
        )}
      </div>
      <h3 className="mt-4 px-2 text-lg font-extrabold">{title}</h3>
      <p className="px-2 pb-2 text-sm text-muted-foreground">{note}</p>
    </article>
  );
}

function ChipArt() {
  return (
    <svg viewBox="0 0 100 80" className="h-20" aria-hidden>
      <g className="stroke-primary" strokeWidth="3" strokeLinecap="round">
        {[30, 40, 50, 60].map((y) => (
          <g key={y}>
            <line x1="18" y1={y - 5} x2="32" y2={y - 5} />
            <line x1="68" y1={y - 5} x2="82" y2={y - 5} />
          </g>
        ))}
        {[40, 47, 54, 61].map((x) => (
          <g key={x}>
            <line x1={x - 2} y1="8" x2={x - 2} y2="22" />
            <line x1={x - 2} y1="58" x2={x - 2} y2="72" />
          </g>
        ))}
      </g>
      <rect x="30" y="20" width="40" height="40" rx="6" className="fill-primary" />
    </svg>
  );
}

function CrackedPhoneArt() {
  return (
    <svg viewBox="0 0 60 100" className="h-24" aria-hidden>
      <rect x="4" y="4" width="52" height="92" rx="10" className="fill-card stroke-ink" strokeWidth="6" />
      <path d="M24 26 L36 46 L26 58 L36 76" className="fill-none stroke-primary" strokeWidth="3" strokeLinejoin="round" />
    </svg>
  );
}

function DropArt() {
  return (
    <svg viewBox="0 0 60 80" className="h-20" aria-hidden>
      <path d="M30 4 C30 4 6 34 6 50 a24 24 0 0 0 48 0 C54 34 30 4 30 4 Z" className="fill-primary-foreground" />
      <path d="M20 52 a10 10 0 0 0 10 10" className="fill-none stroke-primary" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}

// Numbers for the hero: the average of approved reviews (only once there are
// three, the same rule as the reviews section) and how many repairs are done.
// A database hiccup just means the hero shows less, never a broken page.
async function readHeroProof(): Promise<HeroProof> {
  try {
    const [visible, reviews, fixed] = await Promise.all([
      testimonialsVisible(),
      prisma.testimonial.aggregate({ where: { status: "APPROVED" }, _avg: { rating: true }, _count: true }),
      prisma.repairTicket.count({ where: { status: { in: ["COMPLETED", "PICKED_UP"] } } }),
    ]);
    const rating =
      visible && reviews._count >= 3 && reviews._avg.rating
        ? { average: reviews._avg.rating, count: reviews._count }
        : null;
    return { rating, fixed };
  } catch (e) {
    console.error("Couldn't read hero numbers", e);
    return { rating: null, fixed: 0 };
  }
}

// The shop's own website photos. A missing table (migration not yet run) must
// not take the home page down with it.
async function readShopPhotos() {
  try {
    return await prisma.shopPhoto.findMany({
      orderBy: { createdAt: "desc" },
      take: 40,
      select: { id: true, kind: true, url: true, caption: true },
    });
  } catch (e) {
    console.error("Couldn't read website photos", e);
    return [];
  }
}
