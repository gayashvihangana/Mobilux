"use client";

import { useState, type ComponentProps, type MouseEvent, type ReactNode } from "react";
import { Loader2 } from "lucide-react";

// A download (PDF bill, CSV export) that shows it is working. A plain
// <a download> gives no sign at all while the server builds the file, which
// for a PDF is a second or two: the tap looked ignored and got tapped again.
// This fetches the file with a spinner on the button, then saves it. If the
// fetch fails for any reason it falls back to the plain link.
export function DownloadLink({
  href,
  icon,
  busyLabel = "Preparing…",
  children,
  onClick,
  ...rest
}: Omit<ComponentProps<"a">, "href" | "download"> & {
  href: string;
  /** The icon shown when idle; a spinner takes its place while busy. */
  icon?: ReactNode;
  busyLabel?: string;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);

  const handle = async (e: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(href, { credentials: "same-origin" });
      const type = res.headers.get("content-type") ?? "";
      // An HTML answer is a redirect to sign in or an error page: let the
      // browser open it as a page instead of saving it as a file.
      if (!res.ok || type.includes("text/html")) throw new Error(String(res.status));
      const blob = await res.blob();
      const name =
        /filename="?([^";]+)"?/i.exec(res.headers.get("content-disposition") ?? "")?.[1] ??
        href.split("/").filter(Boolean).pop() ??
        "download";
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch {
      window.location.href = href;
    } finally {
      setBusy(false);
    }
  };

  return (
    <a href={href} download onClick={handle} aria-busy={busy || undefined} {...rest}>
      {busy ? <Loader2 className="animate-spin" /> : icon}
      {busy ? busyLabel : children}
    </a>
  );
}
