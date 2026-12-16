// Every photo on the public website, in one place, so the shop can swap in
// its own pictures without touching the pages.
//
// To use a photo: put the file in `public/photos/` and set `src` below to its
// path (for example "/photos/bench.jpg"). Use your own photos, or free-licence
// stock (Unsplash, Pexels) with no faces and no other shop's name or signs.
// While `src` is null, the page shows a simple drawing instead.
//
// A slot can also play a short video (muted, looping, like a moving photo):
// put the MP4 in `public/videos/`, set `video` to it and `src` to a still from
// it, which shows while the video loads and for visitors who turn motion off.

export type SiteImage = {
  /** Path under /public, e.g. "/photos/bench.jpg". null shows the drawing. */
  src: string | null;
  /** Describes the photo for screen readers. */
  alt: string;
  /** Optional muted, looping MP4 under /public that plays over the photo. */
  video?: string;
};

export const SITE_IMAGES = {
  /** The big blue card beside the headline. A phone on the bench works well. */
  hero: {
    src: "/videos/hero-bench-poster.jpg",
    video: "/videos/hero-bench.mp4",
    alt: "Phones with cracked backs on the repair bench, then the same phones repaired",
  },
  /** Services: chip-level board repair, e.g. a board under the microscope. */
  boardRepair: { src: null, alt: "A phone circuit board being repaired" },
  /** Services: screens and batteries. */
  screens: { src: null, alt: "A phone screen being replaced" },
  /** Services: water damage. */
  waterDamage: { src: null, alt: "A water-damaged phone being cleaned" },
} satisfies Record<string, SiteImage>;
