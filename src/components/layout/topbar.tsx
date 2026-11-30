import Link from "next/link";
import { Bell, LogOut, Search } from "lucide-react";
import { signOut } from "@/app/auth-actions";
import type { CurrentUser } from "@/lib/auth";

export function Topbar({ user, unread }: { user: CurrentUser; unread: number }) {
  const initials = user.fullName
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <header className="sticky top-0 z-10 flex h-14 items-center gap-3 border-b border-line bg-surface/95 px-4 pl-14 backdrop-blur lg:pl-6">
      <form action="/search" className="relative max-w-md flex-1">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subtle" />
        <input
          name="q"
          placeholder="Search by customer, mobile, Project ID or serial…"
          className="input h-9 pl-9"
          aria-label="Global search"
        />
      </form>

      <div className="ml-auto flex items-center gap-1">
        <Link
          href="/notifications"
          className="relative flex h-9 w-9 items-center justify-center rounded-md text-subtle hover:bg-muted"
          aria-label="Notifications"
        >
          <Bell size={18} />
          {unread > 0 && (
            <span className="absolute right-1 top-1 min-w-4 rounded-full bg-danger px-1 text-center text-[10px] font-semibold leading-4 text-white">
              {unread > 99 ? "99+" : unread}
            </span>
          )}
        </Link>

        <div className="ml-2 hidden text-right leading-tight sm:block">
          <div className="text-[13px] font-semibold text-ink">{user.fullName}</div>
          <div className="text-[11px] text-subtle">{user.roles.map((r) => r.name).join(", ") || "No role yet"}</div>
        </div>
        <div className="ml-2 flex h-8 w-8 items-center justify-center rounded-full bg-primary text-[12px] font-semibold text-white">
          {initials}
        </div>
        <form action={signOut}>
          <button
            type="submit"
            className="ml-1 flex h-9 w-9 items-center justify-center rounded-md text-subtle hover:bg-muted"
            aria-label="Sign out"
            title="Sign out"
          >
            <LogOut size={16} />
          </button>
        </form>
      </div>
    </header>
  );
}
