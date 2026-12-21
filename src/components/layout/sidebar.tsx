"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import clsx from "clsx";
import {
  BarChart3,
  BookOpen,
  Building2,
  Camera,
  MapPinCheck,
  Warehouse,
  Wrench,
  ClipboardList,
  FileText,
  IndianRupee,
  Landmark,
  LayoutDashboard,
  Menu,
  PackageCheck,
  Receipt,
  Settings,
  ShieldCheck,
  ShoppingCart,
  SunMedium,
  UserCog,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { t } from "@/i18n/en";
import type { NavItem } from "@/lib/nav";

const ICONS: Record<string, LucideIcon> = {
  CameraCheck: Camera,
  BarChart3,
  BookOpen,
  Building2,
  Camera,
  MapPinCheck,
  Warehouse,
  Wrench,
  ClipboardList,
  FileText,
  IndianRupee,
  Landmark,
  LayoutDashboard,
  PackageCheck,
  Receipt,
  Settings,
  ShieldCheck,
  ShoppingCart,
  SunMedium,
  UserCog,
  Users,
};

export function Sidebar({ sections }: { sections: { title?: string; items: NavItem[] }[] }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");

  const nav = (
    <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4">
      {sections.map((s, i) => (
        <div key={i}>
          {s.title && (
            <div className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-wider text-white/40">{s.title}</div>
          )}
          <ul className="space-y-0.5">
            {s.items.map((item) => {
              const Icon = ICONS[item.icon] ?? LayoutDashboard;
              const active = isActive(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => setOpen(false)}
                    className={clsx(
                      "flex items-center gap-2.5 rounded-md px-3 py-2 text-[13px] transition-colors",
                      active ? "bg-white/10 font-semibold text-white" : "text-white/70 hover:bg-white/5 hover:text-white",
                    )}
                  >
                    <Icon size={16} className={active ? "text-sun" : ""} />
                    <span className="flex-1">{t(item.label)}</span>
                    {!item.ready && <span className="rounded bg-white/10 px-1.5 text-[9px] uppercase text-white/50">Soon</span>}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );

  const brand = (
    <Link href="/" className="flex h-[72px] shrink-0 items-center justify-center border-b border-white/10 px-5">
      <Image
        src="/logo-light.png"
        alt="Padmanaabh Solar Solutions"
        width={1200}
        height={276}
        priority
        className="h-auto w-full max-w-[196px]"
      />
    </Link>
  );

  return (
    <>
      {/* Mobile menu button (shown in the top bar area) */}
      <button
        type="button"
        aria-label="Open menu"
        onClick={() => setOpen(true)}
        className="fixed left-3 top-3 z-30 flex h-8 w-8 items-center justify-center rounded-md border border-line bg-surface text-ink lg:hidden"
      >
        <Menu size={18} />
      </button>

      {/* Desktop */}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-60 flex-col bg-navy lg:flex">
        {brand}
        {nav}
      </aside>

      {/* Mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 flex w-64 flex-col bg-navy">
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setOpen(false)}
              className="absolute right-1.5 top-1.5 z-10 rounded p-1 text-white/70 hover:bg-white/10"
            >
              <X size={18} />
            </button>
            {brand}
            {nav}
          </aside>
        </div>
      )}
    </>
  );
}
