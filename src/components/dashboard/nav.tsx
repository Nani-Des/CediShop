"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

const LINKS: { href: string; label: string; icon: string; soon?: string; ownerOnly?: boolean }[] = [
  { href: "/", label: "Home", icon: "🏠" },
  { href: "/products", label: "Products", icon: "📦" },
  { href: "/design", label: "Design", icon: "🎨", ownerOnly: true },
  { href: "/orders", label: "Orders", icon: "🧾" },
  { href: "/bookings", label: "Bookings", icon: "📅" },
  { href: "/sales", label: "Sales", icon: "📈", ownerOnly: true },
  { href: "/discounts", label: "Discounts", icon: "🏷️", ownerOnly: true },
  { href: "/settings", label: "Settings", icon: "⚙️", ownerOnly: true },
  { href: "/staff", label: "Staff", icon: "👥", ownerOnly: true },
  { href: "/plan", label: "Plan", icon: "⭐", ownerOnly: true },
];

export function NavLinks({ isOwner }: { isOwner: boolean }) {
  // Normalise in case the internal (rewritten) path is reported.
  const pathname = usePathname().replace(/^\/app(?=\/|$)/, "") || "/";
  return <NavList pathname={pathname} isOwner={isOwner} />;
}

/**
 * Same links with nothing highlighted. Used as the <Suspense> fallback: on
 * dynamic routes (/products/[id]) the current path is only known at request time.
 */
export function NavLinksFallback() {
  return <NavList pathname={null} isOwner={false} />;
}

function NavList({ pathname, isOwner }: { pathname: string | null; isOwner: boolean }) {
  return (
    <nav className="space-y-1">
      {LINKS.filter((l) => isOwner || !l.ownerOnly).map((l) => {
        const active = pathname !== null && (l.href === "/" ? pathname === "/" : pathname.startsWith(l.href));
        if (l.soon) {
          return (
            <span key={l.href} className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-400" title={`Coming in ${l.soon}`}>
              <span aria-hidden>{l.icon}</span>
              {l.label}
              <span className="ml-auto rounded bg-slate-100 px-1.5 py-0.5 text-[10px] uppercase">Soon</span>
            </span>
          );
        }
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition ${
              active ? "bg-emerald-50 font-medium text-emerald-800" : "text-slate-700 hover:bg-slate-100"
            }`}
          >
            <span aria-hidden>{l.icon}</span>
            {l.label}
          </Link>
        );
      })}
    </nav>
  );
}

export function CopyButton({ text, label = "Copy link" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
      className="inline-flex h-10 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium hover:bg-slate-50"
    >
      {copied ? "Copied ✓" : label}
    </button>
  );
}
