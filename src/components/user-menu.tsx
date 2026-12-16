"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ChevronsUpDown,
  LayoutDashboard,
  Loader2,
  LogOut,
  ShieldCheck,
  UserRound,
  Wrench,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { logout } from "@/lib/actions/auth";
import { cn } from "@/lib/utils";

export function UserMenu({
  name,
  email,
  image,
  isAdmin,
  variant = "avatar",
  roleLabel,
}: {
  name: string;
  email: string;
  image?: string | null;
  isAdmin: boolean;
  /**
   * "avatar": just the round picture (top bars).
   * "sidebar": the picture, name and role as one wide button for the foot of
   * the admin sidebar, with an up/down mark so it plainly opens a menu.
   */
  variant?: "avatar" | "sidebar";
  /** Shown under the name in the sidebar, e.g. "Owner". */
  roleLabel?: string;
}) {
  const initials = name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  // Signing out takes a round trip; say so, or the tap looks ignored.
  const [leaving, setLeaving] = useState(false);
  const sidebar = variant === "sidebar";

  const avatar = (
    <Avatar
      className={cn(
        "size-9 shrink-0",
        sidebar ? "ring-2 ring-ink-foreground/25" : "border border-border",
      )}
    >
      {image ? <AvatarImage src={image} alt="" /> : null}
      <AvatarFallback
        className={cn(
          "text-sm font-bold",
          sidebar ? "bg-primary text-primary-foreground" : "bg-primary/15 text-primary",
        )}
      >
        {initials}
      </AvatarFallback>
    </Avatar>
  );

  return (
    <DropdownMenu>
      {sidebar ? (
        <DropdownMenuTrigger
          aria-label={`Account: ${name}. Open for your profile or to sign out`}
          title="Your profile and sign out"
          className={cn(
            "group/acct flex w-full min-w-0 items-center gap-2.5 rounded-2xl bg-ink-foreground/[0.07] p-2 text-left text-ink-foreground outline-none transition-colors",
            "hover:bg-ink-foreground/15 focus-visible:ring-2 focus-visible:ring-ink-foreground/40 data-[state=open]:bg-ink-foreground/20",
            // Folded sidebar: only the picture.
            "group-data-[collapsed]/side:w-auto group-data-[collapsed]/side:justify-center group-data-[collapsed]/side:bg-transparent group-data-[collapsed]/side:p-1",
          )}
        >
          {avatar}
          <span className="min-w-0 flex-1 group-data-[collapsed]/side:hidden">
            <span className="block truncate text-sm font-bold leading-tight">{name}</span>
            <span className="block truncate text-xs leading-tight text-ink-foreground/65">
              {roleLabel ?? email}
            </span>
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-ink-foreground/60 transition-colors group-hover/acct:text-ink-foreground group-data-[collapsed]/side:hidden" />
        </DropdownMenuTrigger>
      ) : (
        <DropdownMenuTrigger
          aria-label={`Account: ${name}`}
          className="rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {avatar}
        </DropdownMenuTrigger>
      )}
      <DropdownMenuContent
        align={sidebar ? "start" : "end"}
        side={sidebar ? "top" : "bottom"}
        sideOffset={sidebar ? 8 : 4}
        className="w-60"
      >
        <DropdownMenuLabel className="flex items-center gap-2.5 py-2">
          <Avatar className="size-10 shrink-0 border border-border">
            {image ? <AvatarImage src={image} alt="" /> : null}
            <AvatarFallback className="bg-primary/15 text-sm font-bold text-primary">
              {initials}
            </AvatarFallback>
          </Avatar>
          <span className="min-w-0">
            <span className="block truncate text-sm font-bold">{name}</span>
            <span className="block truncate text-xs font-normal text-muted-foreground">
              {email}
            </span>
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {isAdmin ? (
          <>
            <DropdownMenuItem asChild>
              <Link href="/admin/profile">
                <UserRound className="size-4" /> My profile
              </Link>
            </DropdownMenuItem>
            {sidebar ? null : (
              <DropdownMenuItem asChild>
                <Link href="/admin">
                  <ShieldCheck className="size-4" /> Admin panel
                </Link>
              </DropdownMenuItem>
            )}
          </>
        ) : (
          <>
            <DropdownMenuItem asChild>
              <Link href="/dashboard">
                <LayoutDashboard className="size-4" /> Dashboard
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/repairs">
                <Wrench className="size-4" /> My repairs
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link href="/profile">
                <UserRound className="size-4" /> My profile
              </Link>
            </DropdownMenuItem>
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          disabled={leaving}
          onSelect={(e) => {
            e.preventDefault();
            if (leaving) return;
            setLeaving(true);
            logout().catch(() => setLeaving(false));
          }}
        >
          {leaving ? <Loader2 className="size-4 animate-spin" /> : <LogOut className="size-4" />}
          {leaving ? "Signing out…" : "Sign out"}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
