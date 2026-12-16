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
import { SITE_IMAGES } from "@/lib/site-images";
import { telHref } from "@/lib/phone";
import { Button } from "@/components/ui/button";
import { WhatsAppIcon } from "@/components/whatsapp";
import { TestimonialsSection } from "@/components/testimonials-section";
import { jsonLdScript } from "@/lib/utils";
import { devicePhotoMap } from "@/lib/device-photos";
import { popularModels } from "@/lib/popular-models";
import { FixFlow } from "@/components/fix-flow/fix-flow";
import { FacebookButton, PhotoGallery } from "@/components/shop-photos";
import { prisma } from "@/lib/prisma";
import { HomeHero, type HeroProof } from "@/components/home-hero";
import { RepairStories, type RepairStoryItem } from "@/components/repair-stories";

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
  const [shop, photoMap, popular, shopPhotos, proof, storyRows] = await Promise.all([
    getShopInfo(),
    devicePhotoMap(),
    popularModels(),
    readShopPhotos(),
    readHeroProof(),
    readRepairStories(),
  ]);
  const workPhotos = shopPhotos.filter((p) => p.kind === "WORK").map(({ kind: _, ...p }) => p);
  const stories: RepairStoryItem[] = storyRows.map((s) => ({
    ...s,
    when: MONTH.format(s.createdAt),
    ask: shopWhatsappLink(shop, `Hi ${shop.name}! I saw your ${s.device} repair on the website. Can you help with my phone?`),
  }));
  // The quick "our work" strip beside the price form: repair covers first.
  const proofPhotos = [
    ...stories.map((s) => ({ id: s.id, url: s.photos[0], caption: s.device })),
    ...workPhotos,
  ];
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
          chat={chat}
          warrantyDays={shop.warrantyDays}
          proof={proof}
          image={SITE_IMAGES.hero}
        />

        {/* ── Fix my phone: one question at a time ─────────────── */}
        <section id="get-a-price" aria-labelledby="get-a-price-title" className="scroll-mt-24 space-y-3 pt-6 sm:pt-10">
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-1 px-1">
            <h2 id="get-a-price-title" className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
              Get your free price
            </h2>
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
            workPhotos={proofPhotos}
            aside={<TalkButtons shop={shop} chat={chat} />} />
          {/* Wide screens show these in the side card. */}
          <div className="rounded-[24px] bg-card p-4 lg:hidden">
            <p className="mb-3 px-1 text-sm font-bold">Rather talk to us?</p>
            <TalkButtons shop={shop} chat={chat} />
          </div>
        </section>

        {/* ── Our work and what customers say ──────────────────── */}
        {stories.length > 0 || workPhotos.length > 0 || reviewPhotos.length > 0 || shop.facebookUrl ? (
          <section id="our-work" aria-labelledby="our-work-title" className="scroll-mt-24 space-y-5 pt-6 sm:pt-10">
            <div className="flex flex-wrap items-end justify-between gap-4 px-1">
              <div>
                <p className="text-sm font-bold tracking-wide text-primary uppercase">Fresh from our bench</p>
                <h2 id="our-work-title" className="mt-1 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
                  Phones we&apos;ve brought back
                </h2>
                <p className="mt-1 text-base text-muted-foreground">
                  Real repairs from our shop{town ? ` in ${town}` : ""}. Tap one to see the photos.
                </p>
              </div>
              {shop.facebookUrl ? <FacebookButton href={shop.facebookUrl} className="bg-card" /> : null}
            </div>
            {stories.length > 0 ? <RepairStories stories={stories} /> : null}
            {workPhotos.length > 0 ? (
              <div className="space-y-3 rounded-[28px] bg-card p-5 sm:p-6">
                <h3 className="text-lg font-extrabold">{stories.length > 0 ? "More from our bench" : "Phones we've fixed"}</h3>
                <PhotoGallery photos={workPhotos} label="Phones we've fixed" />
              </div>
            ) : null}
            {reviewPhotos.length > 0 ? (
              <div className="space-y-3 rounded-[28px] bg-card p-5 sm:p-6">
                <h3 className="text-lg font-extrabold">What customers say</h3>
                <PhotoGallery photos={reviewPhotos} label="What customers say" />
              </div>
            ) : null}
          </section>
        ) : null}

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

      {/* Shown once a review is approved, unless switched off in admin. */}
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

const MONTH = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric", timeZone: "Asia/Colombo" });

// Repairs the shop has posted, newest first. Like the photos, a missing table
// just leaves the section out.
async function readRepairStories() {
  try {
    const rows = await prisma.repairStory.findMany({
      orderBy: { createdAt: "desc" },
      take: 24,
      select: { id: true, device: true, issue: true, solution: true, photos: true, createdAt: true },
    });
    return rows.filter((r) => r.photos.length > 0);
  } catch (e) {
    console.error("Couldn't read repair stories", e);
    return [];
  }
}
