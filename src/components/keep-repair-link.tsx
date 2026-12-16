"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Check, Copy, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";

// "Keep this link" on a customer's own tracking page: copy it, or share it
// (to their own WhatsApp, notes, email…) so it isn't lost with the tab.
export function KeepRepairLink({ path, ticketNumber }: { path: string; ticketNumber: string }) {
  const [url, setUrl] = useState(path);
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);

  // The address they are actually on, so a copied link always works from
  // wherever the page was opened.
  useEffect(() => {
    setUrl(new URL(path, window.location.origin).toString());
    setCanShare(typeof navigator.share === "function");
  }, [path]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success("Link copied. Paste it somewhere safe.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy. Press and hold the address bar to copy the link.");
    }
  }

  async function share() {
    try {
      await navigator.share({ title: `My repair ${ticketNumber}`, url });
    } catch {
      // Closing the share sheet lands here too; nothing to say.
    }
  }

  const text = `My repair ${ticketNumber}: ${url}`;
  return (
    <div className="mt-4 flex flex-wrap gap-2">
      <Button type="button" size="sm" variant={copied ? "outline" : "default"} onClick={copy}>
        {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
        {copied ? "Copied" : "Copy link"}
      </Button>
      {canShare ? (
        <Button type="button" size="sm" variant="outline" onClick={share}>
          <Share2 className="size-4" /> Share
        </Button>
      ) : (
        <Button asChild size="sm" variant="outline">
          {/* wa.me with no number opens WhatsApp's own chat picker, so they
              can send it to themselves or whoever is dropping the phone off. */}
          <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
            <Share2 className="size-4" /> Send to WhatsApp
          </a>
        </Button>
      )}
    </div>
  );
}
