"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

// A thin bar across the top of the window that starts the moment a link is
// tapped or a search is sent, and finishes when the new page is on screen.
// Without it a tap on a page that takes a second to build looked like a dead
// button: nothing moved until the whole next page was ready.
//
// It listens to the whole document, so every <Link>, plain same-site <a> and
// GET search form gets it with no change of its own. Code that moves with
// router.push() calls startNavProgress() first.

const START = "mobilux:nav-start";

/** Call just before router.push() / router.replace() to a new page. */
export function startNavProgress() {
  window.dispatchEvent(new Event(START));
}

/** Same site, not a file, not a hash jump on this page. */
function isPageNavigation(url: URL) {
  if (url.origin !== window.location.origin) return false;
  // Downloads and exports: the page never changes, so the bar would hang.
  if (/\/(pdf|export)(\/|$)|\.[a-z0-9]{2,4}$/i.test(url.pathname)) return false;
  const here = window.location;
  if (url.pathname === here.pathname && url.search === here.search) return false;
  return true;
}

export function NavProgress() {
  const pathname = usePathname();
  const search = useSearchParams();
  const [width, setWidth] = useState(0);
  const [visible, setVisible] = useState(false);
  const active = useRef(false);
  const shown = useRef("");
  const trickle = useRef<ReturnType<typeof setInterval>>(undefined);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clear = () => {
    clearInterval(trickle.current);
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };

  const start = useCallback(() => {
    clear();
    active.current = true;
    setVisible(true);
    setWidth(8);
    // Jump forward at once so it is plainly moving, then creep toward 90%.
    timers.current.push(setTimeout(() => setWidth(30), 30));
    trickle.current = setInterval(() => {
      setWidth((w) => (w < 90 ? w + (90 - w) * 0.08 : w));
    }, 250);
    // Never hang: if nothing arrives (a cancelled tap, a dropped request),
    // fade away rather than sit at 90% for ever.
    timers.current.push(setTimeout(() => finish(), 15000));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finish = useCallback(() => {
    if (!active.current) return;
    active.current = false;
    clear();
    setWidth(100);
    timers.current.push(setTimeout(() => setVisible(false), 200));
    timers.current.push(setTimeout(() => setWidth(0), 450));
  }, []);

  // The new page is in: finish.
  useEffect(() => {
    const qs = search.toString();
    shown.current = pathname + (qs ? `?${qs}` : "");
    finish();
  }, [pathname, search, finish]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a");
      if (!a || !a.href || a.hasAttribute("download")) return;
      const target = a.getAttribute("target");
      if (target && target !== "_self") return;
      let url: URL;
      try {
        url = new URL(a.href);
      } catch {
        return;
      }
      if (isPageNavigation(url)) start();
    };
    const onSubmit = (e: SubmitEvent) => {
      const form = e.target as HTMLFormElement;
      // Only searches and filters (GET). Saving goes through a server
      // action, and its own button shows that it is busy.
      if ((form.getAttribute("method") ?? "get").toLowerCase() !== "get") return;
      const action = form.getAttribute("action");
      if (typeof action !== "string") return;
      try {
        const url = new URL(action, window.location.href);
        if (url.origin === window.location.origin) start();
      } catch {
        // not a page address
      }
    };
    const onStart = () => start();
    const onPop = () => {
      // location already holds the address being gone back to.
      if (window.location.pathname + window.location.search !== shown.current) start();
    };
    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    window.addEventListener(START, onStart);
    // Back and forward buttons.
    window.addEventListener("popstate", onPop);
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
      window.removeEventListener(START, onStart);
      window.removeEventListener("popstate", onPop);
      clear();
    };
  }, [start]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-[100] h-[3px]"
      style={{ opacity: visible ? 1 : 0, transition: "opacity 250ms ease" }}
    >
      <div
        className="h-full rounded-r-full bg-primary"
        style={{
          width: `${width}%`,
          transition: width === 0 ? "none" : "width 300ms ease-out",
        }}
      />
    </div>
  );
}
